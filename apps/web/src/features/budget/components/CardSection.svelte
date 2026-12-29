<script lang="ts">
  import { formatCurrency } from "@/shared/format/financial";
  import { budgetCardImage } from "@/data/budget/queries";
  import type { CardBill, CardView } from "../model/cards";
  import { chargeDay } from "@taiwan-fin-hub/shared";
  import CardFace from "./CardFace.svelte";

  /** 信用卡專區：每張卡這個月刷了多少，下面是各家還沒繳的帳單。 */
  let {
    cards,
    bills,
    month,
    editable,
    onOpen,
    onAdd,
  }: {
    cards: CardView[];
    bills: CardBill[];
    month: string;
    editable: boolean;
    onOpen: (card: CardView) => void;
    onAdd: () => void;
  } = $props();
  const money = (value: number) => formatCurrency(Math.round(value));
</script>

<section class="min-w-0 border-t border-ink/10 pt-5" aria-label="信用卡">
  <div class="flex min-h-8 items-center justify-between gap-3">
    <h2 class="text-base font-semibold">信用卡</h2>
    {#if editable}
      <button
        type="button"
        class="min-h-8 text-caption font-medium text-steel"
        onclick={onAdd}>新增卡片</button
      >
    {/if}
  </div>
  <ul class="mt-3 grid grid-cols-2 gap-x-4 gap-y-5">
    {#each cards as card, index (card.id)}
      <li class="min-w-0">
        <button
          type="button"
          class="block w-full rounded-xl text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          onclick={() => onOpen(card)}
        >
          <CardFace
            name={card.name}
            last4={card.last4}
            institution={card.institution}
            image={card.card?.imageVersion
              ? budgetCardImage(card.card.id, card.card.imageVersion)
              : null}
            color={card.card?.color ?? null}
            tone={index}
            lift
          />
          <span class="mt-2 block truncate text-sm font-medium"
            >{card.name}{#if card.last4}<span
                class="ml-1.5 text-caption font-normal tabular-nums text-subtle"
                >{card.last4}</span
              >{/if}</span
          >
          <span
            class="mt-0.5 block text-base font-semibold tabular-nums lg:text-lg"
            >{card.linked ? money(card.spent) : "還沒接上"}</span
          >
          <span class="block text-caption tabular-nums text-subtle"
            >{card.linked
              ? `${Number(month.slice(5))} 月刷 ${card.charges.length} 筆`
              : card.next
                ? `${card.next.name} ${chargeDay(card.next.next)} 會扣`
                : "看不到刷了什麼"}</span
          >
          {#if card.linked && card.next}
            <span class="block text-caption tabular-nums text-subtle"
              >{card.next.name} {chargeDay(card.next.next)} 會扣</span
            >
          {/if}
        </button>
      </li>
    {/each}
  </ul>
  {#if bills.length}
    <h3 class="mt-6 text-sm font-semibold">帳單</h3>
    <ul class="mt-1 divide-y divide-ink/10">
      {#each bills as bill (bill.id)}
        <li class="flex items-center justify-between gap-3 py-2.5 text-sm">
          <span class="min-w-0">
            <span class="block truncate font-medium">{bill.label}</span>
            <span class="block text-caption tabular-nums text-subtle"
              >{bill.amount < 0
                ? "多繳的，之後刷卡會先抵"
                : bill.dueDate
                  ? `${chargeDay(bill.dueDate)} 前繳`
                  : "還沒繳"}</span
            >
          </span>
          <span
            class={`shrink-0 font-semibold tabular-nums ${bill.amount < 0 ? "text-subtle" : ""}`}
            >{bill.amount < 0 ? "多繳 " : ""}{formatCurrency(
              Math.abs(bill.amount),
              bill.currency,
            )}</span
          >
        </li>
      {/each}
    </ul>
    <p class="mt-1 text-caption text-subtle">
      刷卡當天就已經算進雜支、訂閱等各項，繳卡費時不會再扣一次。
    </p>
  {/if}
</section>
