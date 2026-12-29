<script lang="ts">
  import type { InvestmentRow } from "@/data/investments/types";
  import { formatCurrency } from "@/shared/format/financial";
  import {
    groupInvestmentPositions,
    holdingTitle,
    listInvestmentHoldings,
    type InvestmentHolding,
  } from "@/data/investments/holding-groups";
  import {
    formatPositionQuantity,
    formatInvestmentCurrency,
    formatUnrealizedPnlPercent,
    hasInvestmentPerformance,
    pnlClass,
    positionAssetTypeLabel,
  } from "../model/investment-display";

  let {
    positions,
    rates,
    grouped = false,
  }: {
    positions: InvestmentRow[];
    rates: Readonly<Record<string, number>>;
    /** 依資料來源分區（加密貨幣依交易所）；否則單一清單依市值排序。 */
    grouped?: boolean;
  } = $props();

  // 分區一律展開：使用者已從資產明細選了這個大類，不再多一層點擊。
  const institutions = $derived(
    grouped ? groupInvestmentPositions(positions, rates) : [],
  );
  const flat = $derived(
    grouped ? undefined : listInvestmentHoldings(positions, rates),
  );

  function holdingDetail({ row }: InvestmentHolding) {
    if (row.assetType === "crypto") {
      if (row.sourceId.startsWith("futures-"))
        return "合約 · 帳戶總額，含未實現損益";
      if (row.sourceId.startsWith("wallet-")) return "帳戶總值";
      if (row.quantity == null) return "";
      return `${formatPositionQuantity(row)} ${row.symbol ?? ""}`.trim();
    }
    if (row.quantity == null) return positionAssetTypeLabel(row.assetType);
    return `${positionAssetTypeLabel(row.assetType)} · ${formatPositionQuantity(row)} 單位`;
  }
</script>

{#snippet holdingList(holdings: InvestmentHolding[])}
  <div class="divide-y divide-ink/8">
    {#each holdings as holding (holding.row.id)}
      <div
        class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5"
      >
        <div class="min-w-0">
          <p class="break-words text-sm font-semibold">
            {holdingTitle(holding.row)}
          </p>
          <p class="mt-0.5 text-caption text-subtle">
            {holdingDetail(holding)}
          </p>
          {#if holding.row.costSource === "outdated"}
            <p class="mt-1 text-caption text-coral">股數有變動，成本要重填</p>
          {:else if holding.row.connectorId === "statement" && holding.row.costBasis == null}
            <p class="mt-1 text-caption text-subtle">未提供成本</p>
          {/if}
          <!-- 集保不提供成本，兩個都沒有時整行不列。 -->
          {#if hasInvestmentPerformance(holding.row) && (holding.row.costBasis != null || holding.row.unrealizedPnl != null)}
            <p class="mt-1 text-caption text-subtle">
              {holding.row.costSource === "estimated" ? "約略成本" : "成本"}
              {formatInvestmentCurrency(
                holding.row.costBasis,
                holding.row.currency,
              )}
              <span aria-hidden="true"> · </span>
              <span class={pnlClass(holding.row.unrealizedPnl)}>
                未實現損益 {formatInvestmentCurrency(
                  holding.row.unrealizedPnl,
                  holding.row.currency,
                )}{formatUnrealizedPnlPercent(holding.row)}
              </span>
            </p>
          {/if}
        </div>
        <p
          class={`text-right text-sm font-medium tabular-nums ${holding.valueTwd !== null && holding.valueTwd < 0 ? "text-coral" : "text-steel"}`}
        >
          {holding.row.marketValue == null && holding.row.cashBalance == null
            ? "算不出市值"
            : formatInvestmentCurrency(
                (holding.row.marketValue ?? 0) + (holding.row.cashBalance ?? 0),
                holding.row.currency,
              )}
        </p>
      </div>
    {/each}
  </div>
{/snippet}

{#if flat}
  {#if flat.holdings.length === 0 && flat.hiddenCount === 0}
    <p class="py-8 text-center text-sm text-subtle">目前沒有持股。</p>
  {:else}
    {@render holdingList(flat.holdings)}
  {/if}
  {#if flat.hiddenCount}
    <p class="border-t border-ink/8 py-3 text-caption text-subtle">
      另有 {flat.hiddenCount} 筆低於 NT$10 的沒有列出，仍計入市值。
    </p>
  {/if}
{:else}
  <div class="divide-y divide-ink/10">
    {#each institutions as institution (institution.key)}
      <section aria-label={institution.label} class="pt-4 pb-1">
        <div class="flex items-start justify-between gap-3 pb-1">
          <div class="min-w-0">
            <h3 class="truncate text-sm font-semibold">{institution.label}</h3>
            <p class="mt-0.5 truncate text-caption text-subtle">
              {institution.visibleCount
                ? `${institution.visibleCount} 筆持股${institution.hiddenCount ? ` · 另有 ${institution.hiddenCount} 筆小額未顯示` : ""}`
                : institution.hiddenCount
                  ? `${institution.hiddenCount} 筆小額未顯示`
                  : "目前沒有持股"}
            </p>
          </div>
          <strong
            class={`shrink-0 text-right text-sm tabular-nums ${institution.totalTwd < 0 ? "text-coral" : "text-steel"}`}
          >
            {formatCurrency(institution.totalTwd)}
          </strong>
        </div>
        {#if institution.holdings.length === 0}
          <p class="py-2 text-sm text-subtle">
            {institution.hiddenCount
              ? "所有持股都低於 NT$10，未列出。"
              : "目前沒有持股。"}
          </p>
        {:else}
          {@render holdingList(institution.holdings)}
        {/if}
      </section>
    {/each}
  </div>
{/if}
