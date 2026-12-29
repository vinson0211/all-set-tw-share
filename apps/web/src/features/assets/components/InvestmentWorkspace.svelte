<script lang="ts">
  import type {
    InvestmentRow,
    InvestmentTransactionRow,
  } from "@/data/investments/types";
  import { formatCurrency, formatDateTime } from "@/shared/format/financial";
  import {
    formatInvestmentCurrency,
    pnlClass,
    tradeAmountText,
    tradeRealizedPnl,
    tradeSummary,
  } from "../model/investment-display";
  import { dayMovement, investmentPerformance } from "@taiwan-fin-hub/shared";
  import CostDialog from "./CostDialog.svelte";
  import UsStockDialog from "./UsStockDialog.svelte";
  import type { BudgetOwnerTab } from "@taiwan-fin-hub/shared";
  import PerformanceText from "./PerformanceText.svelte";
  import InvestmentHoldings from "./InvestmentHoldings.svelte";
  import OwnerSelect from "./OwnerSelect.svelte";
  import BankLogo from "@/shared/ui/BankLogo.svelte";
  import { moneyState } from "@/shared/state/money-visibility.svelte";
  import { brokerLabel } from "@/data/investments/brokers";
  import { groupHoldingsByBroker } from "@/data/investments/holding-groups";
  import type { ApiClient } from "@/shared/api/client";

  let {
    api,
    positions,
    rates,
    trades,
    tradesPending = false,
    tradesError = false,
    tabs = [],
  }: {
    api: ApiClient;
    positions: InvestmentRow[];
    rates: Readonly<Record<string, number>>;
    trades: InvestmentTransactionRow[];
    tradesPending?: boolean;
    tradesError?: boolean;
    tabs?: BudgetOwnerTab[];
  } = $props();

  let tab = $state<"holdings" | "transactions">("holdings");

  const brokerGroups = $derived(groupHoldingsByBroker(positions, rates));
  const countedTotal = $derived(
    brokerGroups.reduce((sum, group) => sum + group.totalTwd, 0),
  );

  /** 集保沒有成本，可以自己填；券商直接給成本的不用。 */
  const fillable = (rows: InvestmentRow[]) =>
    rows.filter(
      (row) => row.symbol && row.quantity && row.costSource !== "provided",
    );
  let editingKey = $state<string | null>(null);
  const editing = $derived(
    brokerGroups.find((group) => group.key === editingKey && group.broker),
  );

  let usKey = $state<string | null>(null);
  const usEditing = $derived(
    brokerGroups.find((group) => group.key === usKey && group.broker),
  );
  const usRows = (rows: InvestmentRow[]) =>
    rows.filter((row) => row.connectorId === "us-stock");

  const tradePnlClass = {
    gain: "text-coral",
    loss: "text-moss",
    unknown: "text-subtle",
  };
</script>

<div class="grid gap-4">
  <div
    class="flex gap-1 border-b border-ink/10"
    role="tablist"
    aria-label="投資組合"
  >
    <button
      class={`min-h-10 border-b-2 px-3 text-sm font-semibold ${tab === "holdings" ? "border-steel text-ink" : "border-transparent text-subtle"}`}
      type="button"
      role="tab"
      aria-selected={tab === "holdings"}
      onclick={() => (tab = "holdings")}>持股</button
    >
    <button
      class={`min-h-10 border-b-2 px-3 text-sm font-semibold ${tab === "transactions" ? "border-steel text-ink" : "border-transparent text-subtle"}`}
      type="button"
      role="tab"
      aria-selected={tab === "transactions"}
      onclick={() => (tab = "transactions")}>交易紀錄</button
    >
  </div>

  <div>
    {#if tab === "holdings"}
      {#if positions.length === 0}
        <p class="py-8 text-center text-sm text-subtle">還沒有持股。</p>
      {:else if !brokerGroups.some((group) => group.broker)}
        <div class="rounded-xl border border-border bg-card px-4 pb-1 md:px-5">
          <InvestmentHoldings {positions} {rates} />
        </div>
      {:else}
        <!-- 一個證券戶一塊，看得出每檔股票放在哪裡。 -->
        <div
          class={`grid items-start gap-4 lg:gap-6 ${brokerGroups.length > 1 ? "lg:grid-cols-2" : ""}`}
        >
          {#each brokerGroups as group (group.key)}
            {@const last4 = group.broker?.brokerAccount.slice(-4)}
            {@const performance = investmentPerformance(group.positions, rates)}
            {@const day = dayMovement(group.positions)}
            {@const missing = group.broker ? fillable(group.positions) : []}
            <section
              aria-label={group.name}
              class="rounded-xl border border-border bg-card px-4 pt-4 pb-1 md:px-5"
            >
              <div class="flex items-start gap-3 border-b border-ink/10 pb-4">
                {#if group.broker}
                  <span class="size-11 shrink-0">
                    <BankLogo
                      name={group.name}
                      fallback={group.name.slice(0, 2)}
                      compact
                    />
                  </span>
                {/if}
                <div class="min-w-0 flex-1">
                  <h3 class="break-words text-base font-semibold">
                    {group.name}
                  </h3>
                  <p class="mt-0.5 text-caption text-subtle">
                    {last4
                      ? last4.includes("*")
                        ? `帳號 ${group.broker!.brokerAccount} · `
                        : `末四碼 ${last4} · `
                      : ""}{group.visibleCount} 檔
                  </p>
                  {#if day}
                    <p class="mt-0.5 text-caption tabular-nums text-subtle">
                      {formatDateTime(day.quotedAt)} 股價，當天
                      <span class={pnlClass(day.change)}
                        >{day.change > 0 ? "+" : ""}{formatInvestmentCurrency(
                          day.change,
                        )}</span
                      >
                    </p>
                  {/if}
                </div>
                <div class="grid shrink-0 justify-items-end gap-0.5">
                  <strong class="text-base font-semibold tabular-nums"
                    >{formatCurrency(group.totalTwd)}</strong
                  >
                  {#if brokerGroups.length > 1 && countedTotal > 0 && !moneyState.hidden}
                    <span class="text-caption tabular-nums text-subtle"
                      >占投資 {Math.round(
                        (group.totalTwd / countedTotal) * 100,
                      )}%</span
                    >
                  {/if}
                  {#if group.broker}
                    <div class="mt-1">
                      <OwnerSelect
                        {api}
                        targets={[{ kind: "broker", ...group.broker }]}
                        owner={group.positions[0]!.owner ?? "me"}
                        label={`${group.name} ${last4} `}
                        {tabs}
                      />
                    </div>
                  {/if}
                </div>
              </div>
              {#if performance || missing.length}
                <div
                  class="flex min-h-12 items-center justify-between gap-3 border-b border-ink/10 py-2"
                >
                  <div class="min-w-0">
                    <p class="text-sm font-medium">
                      未實現損益
                      {#if performance}<PerformanceText {performance} />{/if}
                    </p>
                    {#if performance}
                      <p class="mt-0.5 text-caption tabular-nums text-subtle">
                        本金 {formatCurrency(performance.cost)}
                      </p>
                    {/if}
                    {#if performance ? performance.counted < performance.total : missing.length}
                      <p class="mt-0.5 text-caption text-subtle">
                        {performance
                          ? `只算有成本的 ${performance.counted} 檔，還有 ${performance.total - performance.counted} 檔沒填`
                          : "集保沒有買進價格，填一次成本就能算"}
                      </p>
                    {/if}
                  </div>
                  {#if missing.length}
                    <button
                      type="button"
                      class="min-h-10 shrink-0 cursor-pointer text-sm font-semibold text-steel hover:text-steel/80"
                      onclick={() => (editingKey = group.key)}
                      >{missing.every((row) => row.costSource === "entered")
                        ? "改成本"
                        : "填成本"}</button
                    >
                  {/if}
                </div>
              {/if}
              <div>
                <InvestmentHoldings positions={group.positions} {rates} />
              </div>
              {#if group.broker}
                <div class="border-t border-ink/10 py-1">
                  <button
                    type="button"
                    class="min-h-10 cursor-pointer text-sm font-semibold text-steel hover:text-steel/80"
                    onclick={() => (usKey = group.key)}
                    aria-label={`${group.name} ${last4} ${usRows(group.positions).length ? "改美股" : "加美股"}`}
                    >{usRows(group.positions).length
                      ? "改美股"
                      : "加美股"}</button
                  >
                </div>
              {/if}
            </section>
          {/each}
        </div>
      {/if}
    {:else}
      {#if tradesPending}
        <p class="py-8 text-center text-sm text-subtle">正在載入交易紀錄。</p>
      {:else if tradesError}
        <p class="py-8 text-center text-sm text-coral">
          交易紀錄暫時無法載入。
        </p>
      {:else if trades.length === 0}
        <p class="py-8 text-center text-sm text-subtle">尚無交易紀錄。</p>
      {:else}
        <div
          class="divide-y divide-border rounded-xl border border-border bg-card px-4 pb-1 md:px-5"
        >
          {#each trades.slice(0, 100) as trade (trade.id)}
            {@const pnl = tradeRealizedPnl(trade)}
            <div
              class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3"
            >
              <div class="min-w-0">
                <p class="break-words text-sm font-semibold">
                  {trade.name ?? trade.symbol ?? "投資交易"}
                </p>
                <p class="mt-1 text-caption text-subtle">
                  {trade.brokerNo
                    ? `${brokerLabel(trade.brokerNo, trade.brokerName)} · `
                    : ""}{tradeSummary(trade)}
                </p>
              </div>
              <div class="text-right">
                <p class="text-sm font-semibold tabular-nums">
                  {tradeAmountText(trade)}
                </p>
                {#if pnl}
                  <p
                    class={`mt-1 text-caption tabular-nums ${tradePnlClass[pnl.tone]}`}
                  >
                    {pnl.text}
                  </p>
                {/if}
              </div>
            </div>
          {/each}
        </div>
      {/if}
    {/if}
  </div>
</div>

{#if editing?.broker}
  <CostDialog
    {api}
    broker={editing.broker}
    positions={fillable(editing.positions)}
    onClose={() => (editingKey = null)}
  />
{/if}

{#if usEditing?.broker}
  <UsStockDialog
    {api}
    broker={usEditing.broker}
    positions={usRows(usEditing.positions)}
    onClose={() => (usKey = null)}
  />
{/if}
