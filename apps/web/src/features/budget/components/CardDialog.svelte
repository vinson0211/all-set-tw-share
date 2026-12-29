<script lang="ts">
  import { formatCurrency } from "@/shared/format/financial";
  import type { CardView } from "../model/cards";
  import { chargeDay } from "@taiwan-fin-hub/shared";
  import SheetDialog from "@/shared/ui/SheetDialog.svelte";

  /** 這張卡這個月刷了什麼、各算在哪一項。 */
  let {
    card,
    month,
    onClose,
    onEdit,
  }: {
    card: CardView;
    month: string;
    onClose: () => void;
    onEdit?: () => void;
  } = $props();
  const money = (value: number) => formatCurrency(Math.round(value));
  let place = $state("");
  const places = $derived.by(() => {
    const totals = new Map<string, number>();
    for (const row of card.charges)
      totals.set(row.place, (totals.get(row.place) ?? 0) + row.entry.amount);
    return [...totals].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  });
  const shown = $derived(
    card.charges.filter((row) => !place || row.place === place),
  );
</script>

<SheetDialog
  title={[card.name, card.last4].filter(Boolean).join(" ")}
  description={`${Number(month.slice(5))} 月刷的，刷卡當天就算進各項`}
  {onClose}
>
  {#if onEdit}
    <button
      type="button"
      class="mb-1 min-h-10 text-sm font-medium text-steel"
      onclick={onEdit}>換卡面圖片、改名稱</button
    >
  {/if}
  {#if places.length > 1}
    <div class="mb-3 flex flex-wrap gap-2" role="group" aria-label="看哪一項">
      {#each ["", ...places] as name (name)}
        <button
          type="button"
          aria-pressed={place === name}
          class={`h-9 rounded-md px-3 text-sm font-semibold ${place === name ? "bg-steel-solid text-white" : "bg-ink/5 text-subtle hover:text-ink"}`}
          onclick={() => (place = name)}>{name || "全部"}</button
        >
      {/each}
    </div>
  {/if}
  {#if card.linked}
    <p class="mb-2 flex justify-between text-sm">
      <span class="text-subtle">{shown.length} 筆</span>
      <span class="font-semibold tabular-nums"
        >{money(shown.reduce((sum, row) => sum + row.entry.amount, 0))}</span
      >
    </p>
  {/if}
  <ul class="border-t border-ink/10">
    {#each shown as { entry, place: name } (entry.id)}
      <li
        class="flex items-center justify-between gap-3 border-b border-ink/10 py-3"
      >
        <span class="min-w-0">
          <span class="block truncate text-sm font-medium">{entry.title}</span>
          <span class="mt-0.5 block text-caption text-subtle"
            >{chargeDay(entry.date)}　算在{name}</span
          >
        </span>
        <span class="shrink-0 text-sm font-semibold tabular-nums"
          >{money(entry.amount)}</span
        >
      </li>
    {:else}
      <li class="py-8 text-center text-caption text-subtle">
        {card.linked
          ? "這個月還沒有刷卡紀錄。"
          : "這張卡還沒接上網站，看不到刷了什麼。"}
      </li>
    {/each}
  </ul>
</SheetDialog>
