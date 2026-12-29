<script lang="ts">
  import { ChevronRight } from "@lucide/svelte";
  import { formatCurrency } from "@/shared/format/financial";

  /** 花費由多到少，長條是占全部花費的比例。 */
  let {
    rows,
    empty,
  }: {
    rows: { id: string; name: string; amount: number; onclick?: () => void }[];
    empty: string;
  } = $props();
  const sorted = $derived([...rows].sort((a, b) => b.amount - a.amount));
  const total = $derived(
    Math.max(
      1,
      rows.reduce((sum, row) => sum + Math.max(0, row.amount), 0),
    ),
  );
  const percent = (amount: number) =>
    Math.max(0, Math.min(100, (amount / total) * 100));
</script>

{#snippet body(row: (typeof rows)[number])}
  <span class="flex items-center justify-between gap-3">
    <span class="truncate font-medium">{row.name}</span>
    <span class="flex items-center gap-1 font-semibold tabular-nums"
      ><span class="mr-2 text-caption font-normal text-subtle"
        >{percent(row.amount) < 1
          ? "不到 1"
          : Math.round(percent(row.amount))}%</span
      >{formatCurrency(Math.round(row.amount))}{#if row.onclick}<ChevronRight
          class="-mr-1 size-4 text-ink/30"
          aria-hidden="true"
        />{/if}</span
    >
  </span>
  <span
    aria-hidden="true"
    class="mt-2 block h-1.5 overflow-hidden rounded-full bg-ink/10"
  >
    <span
      class="block h-full rounded-full bg-ink/35"
      style:width={`${percent(row.amount)}%`}
    ></span>
  </span>
{/snippet}

<ul class="mt-1 divide-y divide-ink/10">
  {#each sorted as row (row.id)}
    <li class="text-sm">
      {#if row.onclick}
        <button
          type="button"
          class="block w-full py-3 text-left hover:bg-ink/3"
          onclick={row.onclick}>{@render body(row)}</button
        >
      {:else}
        <div class="py-3">{@render body(row)}</div>
      {/if}
    </li>
  {:else}
    <li class="py-3 text-caption text-subtle">
      {empty}
    </li>
  {/each}
</ul>
