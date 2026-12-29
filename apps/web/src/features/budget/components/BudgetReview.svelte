<script lang="ts">
  import type {
    BudgetOwnerMonth,
    BudgetPotMonth,
  } from "@taiwan-fin-hub/shared";
  import { Plus } from "@lucide/svelte";
  import { saveBudgetPlan } from "@/data/budget/queries";
  import type { ApiClient } from "@/shared/api/client";
  import { formatCurrency } from "@/shared/format/financial";
  import Button from "@/shared/ui/Button.svelte";
  import Input from "@/shared/ui/Input.svelte";
  import { createBudgetAction } from "../model/action.svelte";
  import { bucketLabels } from "../model/labels";
  import InsuranceBudgetLink from "./InsuranceBudgetLink.svelte";

  let {
    api,
    month,
    nextMonth,
    data,
    connected,
    next,
    onAddWish,
    onOpenPot,
    onSaved,
    openInsurance,
  }: {
    api: ApiClient;
    month: string;
    nextMonth: string;
    data: BudgetOwnerMonth;
    /** 有接上帳戶，才看得到實際花費。 */
    connected: boolean;
    /** 下個月的資料，用來顯示與修改分配；載入中為 undefined。 */
    next: BudgetOwnerMonth | undefined;
    onAddWish: () => void;
    onOpenPot: (row: BudgetPotMonth) => void;
    onSaved: () => void;
    openInsurance?: () => void;
  } = $props();
  const action = createBudgetAction();
  const money = (value: number) => formatCurrency(Math.round(value));
  const label = (value: string) => `${Number(value.slice(5))} 月`;
  const editable = $derived(data.access === "edit");
  const rows = $derived(
    data.pots.filter(
      ({ pot }) => pot.bucket === "daily" || pot.bucket === "fixed",
    ),
  );
  const wishes = $derived(
    data.pots.filter(({ pot }) => pot.bucket === "saving" && pot.target),
  );
  const over = $derived(
    rows
      // 沒有分配的月份沒有「超過」可言。
      .filter((row) => data.planned && Math.round(row.remaining) < 0)
      .sort((a, b) => a.remaining - b.remaining),
  );
  const barWidth = (row: BudgetPotMonth) =>
    row.ready > 0
      ? Math.min(100, Math.max(0, (row.used / row.ready) * 100))
      : row.used > 0
        ? 100
        : 0;
  const total = (key: "ready" | "used" | "remaining") =>
    rows.reduce((sum, row) => sum + row[key], 0);

  let drafts = $state<Record<string, string | number>>({});
  const nextRow = (id: string) => next?.pots.find((row) => row.pot.id === id);
  const valueOf = (row: BudgetPotMonth) =>
    drafts[row.pot.id] ?? nextRow(row.pot.id)?.allocated ?? row.allocated ?? "";

  async function save() {
    // 下個月還沒分配時，其他項目一併沿用這個月的金額。
    const amounts = (next?.pots ?? data.pots).map((row) => ({
      potId: row.pot.id,
      amount: Math.max(
        0,
        Math.round(
          Number(
            drafts[row.pot.id] ??
              row.allocated ??
              data.pots.find((item) => item.pot.id === row.pot.id)?.allocated,
          ) || 0,
        ),
      ),
    }));
    const saved = await action.run(() =>
      saveBudgetPlan(api, { month: nextMonth, amounts }),
    );
    if (saved) onSaved();
  }
</script>

<section aria-label={`${label(month)}回顧`}>
  <h2 class="text-base font-semibold">
    {label(month)}
  </h2>
  <p
    class={`mt-2 text-4xl font-medium tabular-nums ${data.planned && total("remaining") < 0 ? "text-coral" : ""}`}
  >
    {#if data.planned}
      {total("remaining") < 0 ? "超過" : "剩"}
      {money(Math.abs(total("remaining")))}
    {:else if !connected && total("used") <= 0}
      看不到花費
    {:else}
      花了 {money(total("used"))}
    {/if}
  </p>
  <p class="mt-2 flex flex-wrap gap-x-4 text-caption tabular-nums text-subtle">
    {#if data.planned}
      <span>可用 {money(total("ready"))}</span>
      <span>花了 {money(total("used"))}</span>
      <span>日常花費和固定要扣的一起算</span>
    {:else}
      <span
        >{label(month)}沒有分配預算，只列出{connected
          ? "實際花了多少"
          : "看得到的；帳戶那時還沒接上"}{data.kind === "personal"
          ? "，不含轉給其他分頁的"
          : ""}</span
      >
    {/if}
    {#if data.unsorted.length}
      <span class="text-amber-700">另有 {data.unsorted.length} 筆還沒歸類</span>
    {/if}
  </p>
</section>

<div
  class="mt-6 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:gap-8"
>
  <section class="min-w-0 border-t border-ink/10 pt-5" aria-label="各類花費">
    <div class="flex items-center justify-between gap-3">
      <h2 class="text-base font-semibold">各類花費</h2>
      <span class="text-caption text-subtle"
        >右邊是 {label(nextMonth)}的分配</span
      >
    </div>
    {#each rows as row (row.pot.id)}
      {@const isOver = data.planned && Math.round(row.remaining) < 0}
      <div
        class="grid grid-cols-[minmax(0,1fr)_7.5rem] items-center gap-x-4 gap-y-1 border-b border-ink/10 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)_8.5rem]"
      >
        <button
          type="button"
          class="truncate text-left text-sm font-semibold hover:text-steel"
          onclick={() => onOpenPot(row)}
          >{row.pot.name}<span class="sr-only"
            >，{bucketLabels[row.pot.bucket]}，看明細</span
          ></button
        >
        <InsuranceBudgetLink name={row.pot.name} onOpen={openInsurance} />
        <div class="max-md:col-start-1 max-md:row-start-2">
          <p class="truncate text-caption tabular-nums text-subtle">
            {connected || row.used > 0
              ? `花 ${money(row.used)}`
              : "看不到"}{data.planned
              ? `／${money(row.ready).replace("NT$", "")}`
              : ""}
          </p>
          <div
            class={`mt-1.5 h-2 overflow-hidden rounded-full bg-ink/10 ${data.planned ? "" : "hidden"}`}
          >
            <div
              class={`h-full rounded-full ${isOver ? "bg-coral" : "bg-steel"}`}
              style:width={`${barWidth(row)}%`}
            ></div>
          </div>
        </div>
        <p
          class={`text-caption font-semibold tabular-nums max-md:col-start-1 md:text-right md:text-sm ${isOver ? "text-coral" : "text-steel"}`}
        >
          {#if data.planned}
            {isOver ? "超過" : "剩"}
            {money(Math.abs(row.remaining))}
          {/if}
        </p>
        <Input
          type="number"
          inputmode="numeric"
          min="0"
          step="1"
          placeholder="0"
          disabled={!editable || !next}
          aria-label={`${row.pot.name} ${label(nextMonth)}的分配`}
          class="bg-card text-right text-base font-semibold tabular-nums max-md:col-start-2 max-md:row-span-2 max-md:row-start-1"
          bind:value={
            () => valueOf(row), (value) => (drafts[row.pot.id] = value ?? "")
          }
        />
      </div>
    {:else}
      <p class="py-8 text-caption text-subtle">
        還沒有固定支出或日常花費項目。
      </p>
    {/each}
  </section>

  <div
    class="grid min-w-0 content-start gap-6 lg:border-t lg:border-ink/10 lg:pt-5"
  >
    <section aria-label="要控制的">
      <h2 class="text-base font-semibold">花太多，要控制的</h2>
      <ul class="mt-1">
        {#each over as row (row.pot.id)}
          <li
            class="flex items-center justify-between gap-3 border-b border-ink/10 py-3"
          >
            <div>
              <p class="text-sm font-medium">{row.pot.name}</p>
              {#if row.overspentStreak > 1}
                <p class="mt-0.5 text-caption text-subtle">
                  連續 {row.overspentStreak} 個月超過
                </p>
              {/if}
            </div>
            <p class="text-sm font-semibold tabular-nums text-coral">
              超過 {money(-row.remaining)}
            </p>
          </li>
        {:else}
          <li class="py-3 text-caption text-subtle">
            {data.planned
              ? "這個月沒有超過的項目。"
              : "沒有分配預算，看不出有沒有超過。"}
          </li>
        {/each}
      </ul>
    </section>
    <section aria-label="想買的">
      <h2 class="text-base font-semibold">想增加、想買的</h2>
      <ul class="mt-1">
        {#each wishes as row (row.pot.id)}
          <li class="border-b border-ink/10 py-3">
            <div class="flex justify-between gap-3 text-sm">
              <span class="font-medium">{row.pot.name}</span>
              <span class="font-semibold tabular-nums text-steel"
                >{money(row.remaining)}／{money(row.pot.target!).replace(
                  "NT$",
                  "",
                )}</span
              >
            </div>
          </li>
        {/each}
      </ul>
      {#if editable}
        <button
          type="button"
          class="mt-1 inline-flex min-h-10 items-center gap-1 text-sm font-medium text-steel"
          onclick={onAddWish}><Plus class="size-4" />加一個想買的</button
        >
      {/if}
    </section>
    {#if action.error}
      <p role="alert" class="text-caption text-coral">{action.error}</p>
    {/if}
    {#if editable && rows.length}
      <Button
        class="justify-self-start"
        variant="primary"
        disabled={action.busy || !next}
        onclick={save}>套用到 {label(nextMonth)}的分配</Button
      >
    {/if}
  </div>
</div>
