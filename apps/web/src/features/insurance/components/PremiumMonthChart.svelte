<script lang="ts">
  import type { InsuranceMonthDistribution } from "@taiwan-fin-hub/shared";
  import { formatCurrency } from "@/shared/format/financial";
  import { moneyState } from "@/shared/state/money-visibility.svelte";

  let {
    months,
    currentMonth,
    selectedMonth,
    labels = {},
    onSelect,
  }: {
    months: InsuranceMonthDistribution[];
    currentMonth: number;
    selectedMonth: number | null;
    labels?: Record<string, string>;
    onSelect: (month: number | null) => void;
  } = $props();

  /** 保費差一兩千就有意義，萬元以上保留一位小數。 */
  function barLabel(amount: number) {
    return amount >= 10_000
      ? `${Number((amount / 10_000).toFixed(1))}萬`
      : amount.toLocaleString("en-US");
  }
  const payers = $derived([
    ...new Set(months.flatMap((item) => Object.keys(item.byPayer ?? {}))),
  ]);
  const colors = ["bg-steel", "bg-ochre", "bg-moss", "bg-plum"];
  const maxPremium = $derived(
    Math.max(0, ...months.map((item) => item.totalPremium)),
  );
</script>

<section
  class="min-w-0 max-w-full rounded-xl border border-border bg-card px-4 py-4 md:px-5"
>
  <div class="flex items-baseline justify-between gap-3">
    <h2 class="text-sm font-semibold">哪個月要繳</h2>
    {#if selectedMonth}
      <button
        type="button"
        class="text-caption font-medium text-steel"
        onclick={() => onSelect(null)}>清除 {selectedMonth} 月</button
      >
    {/if}
  </div>
  <div
    class="mt-4 grid h-40 grid-cols-12 items-end gap-0.5 sm:gap-1.5"
    role="group"
    aria-label="十二個月保費"
  >
    {#each months as item (item.month)}
      {@const height =
        maxPremium > 0
          ? Math.max(6, (item.totalPremium / maxPremium) * 100)
          : 6}
      {@const selected = selectedMonth === item.month}
      {@const current = currentMonth === item.month}
      <button
        type="button"
        class="flex h-full min-w-0 flex-col items-center justify-end gap-1"
        aria-pressed={selected}
        aria-label={`${item.month} 月，${item.count} 張，${moneyState.hidden ? "金額已隱藏" : formatCurrency(item.totalPremium)}`}
        onclick={() => onSelect(selected ? null : item.month)}
      >
        <span
          class="whitespace-nowrap text-center text-[10px] tabular-nums text-subtle sm:text-caption"
          >{item.totalPremium > 0 && !moneyState.hidden
            ? barLabel(item.totalPremium)
            : ""}</span
        >
        <span
          class={`flex w-full max-w-7 flex-col overflow-hidden rounded-t-md ${item.totalPremium > 0 ? "" : "bg-ink/10"} ${selectedMonth && !selected ? "opacity-40" : ""}`}
          style:height={`${height}%`}
        >
          {#if item.totalPremium > 0}
            {#each payers as payer, index (payer)}
              {#if item.byPayer?.[payer]}<span
                  class={`block w-full ${colors[index % colors.length]}`}
                  style:flex-grow={item.byPayer[payer]}
                ></span>{/if}
            {/each}
          {/if}
        </span>
        <span
          class={`text-[10px] tabular-nums sm:text-caption ${current || selected ? "font-semibold text-ink" : "text-subtle"}`}
          >{item.month}</span
        >
      </button>
    {/each}
  </div>
  {#if payers.length > 1}
    <p class="mt-3 flex flex-wrap gap-4 text-caption text-subtle">
      {#each payers as payer, index (payer)}
        <span class="flex items-center gap-1.5"
          ><span
            class={`size-2.5 rounded-full ${colors[index % colors.length]}`}
          ></span>{labels[payer] ?? "要繳的"}</span
        >
      {/each}
    </p>
  {/if}
</section>
