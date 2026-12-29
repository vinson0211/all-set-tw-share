<script lang="ts">
  import { Check } from "@lucide/svelte";
  import {
    type BudgetPotMonth,
    type ChecklistBlock,
    type ChecklistLine,
    chargeDay,
  } from "@taiwan-fin-hub/shared";
  import { formatCurrency } from "@/shared/format/financial";
  import InsuranceBudgetLink from "./InsuranceBudgetLink.svelte";

  /** 固定會扣的：扣了沒有、扣到哪裡、下一筆是什麼。 */
  let {
    blocks,
    month,
    planned,
    connected,
    onOpenPot,
    openInsurance,
  }: {
    blocks: ChecklistBlock[];
    month: string;
    planned: boolean;
    /** 帳戶沒接上時，看不到扣了沒有。 */
    connected: boolean;
    onOpenPot: (row: BudgetPotMonth) => void;
    openInsurance?: () => void;
  } = $props();
  const money = (value: number) => formatCurrency(Math.round(value));

  function noteOf(block: ChecklistBlock) {
    if (block.saving) {
      const amount = block.rows.reduce(
        (sum, row) => sum + (row.allocated ?? 0) + row.moved,
        0,
      );
      return amount > 0 ? `這個月存 ${money(amount)}` : "";
    }
    const parts: string[] = [];
    if (block.extra.count)
      parts.push(`清單外 ${block.extra.count} 筆 ${money(block.extra.amount)}`);
    if (planned && block.ready > 0 && block.total !== null) {
      const rest = Math.round(
        block.ready - (block.total - block.outside) - block.extra.amount,
      );
      parts.push(
        `放 ${money(block.ready)}，${rest < 0 ? `不夠 ${money(-rest)}` : `扣完還剩 ${money(rest)}`}`,
      );
    }
    return parts.join("；");
  }
  function dayOf(line: ChecklistLine) {
    if (line.done)
      return line.paidOn ? `${chargeDay(line.paidOn)} 已扣` : "已扣";
    if (!line.date) return connected ? "還沒扣" : "";
    if (line.late) return `過了 ${chargeDay(line.date)}，還沒看到`;
    return line.date.startsWith(month.slice(0, 4)) ||
      line.date < `${Number(month.slice(0, 4)) + 1}-${month.slice(5)}`
      ? chargeDay(line.date)
      : `${line.date.slice(0, 4)}/${chargeDay(line.date)}`;
  }
</script>

{#snippet heading(block: ChecklistBlock)}
  <span class="flex items-baseline justify-between gap-3">
    <span class="flex items-baseline gap-2 text-sm font-semibold"
      >{block.title}
      {#if block.saving || block.due}
        <span class="text-caption font-normal tabular-nums text-subtle"
          >{block.saving
            ? "存到下一筆"
            : `已扣 ${block.done}／${block.due} 筆`}</span
        >
      {/if}</span
    >
    <span class="text-sm font-semibold tabular-nums"
      >{money(block.current)}{#if block.total}<span
          class="font-normal text-subtle">／{money(block.total)}</span
        >{/if}</span
    >
  </span>
  {#if block.total}
    <span
      aria-hidden="true"
      class="mt-2 block h-1.5 overflow-hidden rounded-full bg-ink/10"
    >
      <span
        class="block h-full rounded-full bg-steel opacity-75"
        style:width={`${Math.max(0, Math.min(100, (block.current / block.total) * 100))}%`}
      ></span>
    </span>
  {/if}
  {@const note = noteOf(block)}
  {#if note}
    <span class="mt-1.5 block text-caption tabular-nums text-subtle"
      >{note}</span
    >
  {/if}
{/snippet}

{#snippet content(line: ChecklistLine)}
  <span
    class={`flex size-5 shrink-0 items-center justify-center rounded-full border ${line.done ? "border-steel-solid bg-steel-solid text-white" : line.late ? "border-coral" : "border-ink/30"}`}
  >
    {#if line.done}<Check
        class="size-3.5"
        strokeWidth={3}
        aria-hidden="true"
      />{/if}
  </span>
  <span class={`min-w-0 truncate ${line.done ? "text-subtle" : "font-medium"}`}
    >{line.name}</span
  >
  {#if line.next}
    <span
      class="shrink-0 rounded bg-steel/10 px-1.5 py-0.5 text-caption font-medium text-steel"
      >下一筆</span
    >
  {/if}
  <span
    class={`ml-auto shrink-0 text-caption tabular-nums ${line.late ? "text-coral" : "text-subtle"}`}
    >{dayOf(line)}</span
  >
  <span class="w-20 shrink-0 text-right tabular-nums"
    >{line.amount === null ? "不固定" : money(line.amount)}</span
  >
{/snippet}

<section class="min-w-0 border-t border-ink/10 pt-5" aria-label="固定扣款">
  <h2 class="flex min-h-8 items-center text-base font-semibold">固定扣款</h2>
  {#each blocks as block (block.title)}
    <div class="mt-3">
      {#if block.rows.length === 1}
        <div class="flex items-start gap-2">
          <button
            type="button"
            class="block min-w-0 flex-1 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            onclick={() => onOpenPot(block.rows[0]!)}
            >{@render heading(block)}</button
          >
          <InsuranceBudgetLink
            name={block.rows[0]!.pot.name}
            onOpen={openInsurance}
          />
        </div>
      {:else}
        {@render heading(block)}
      {/if}
      <ul class="mt-1">
        {#each block.lines as line, index (index)}
          <li class="flex items-center gap-2">
            <button
              type="button"
              class="flex min-h-9 min-w-0 flex-1 items-center gap-2.5 text-left text-sm hover:bg-ink/3"
              onclick={() => onOpenPot(line.row)}
              >{@render content(line)}</button
            >
            <InsuranceBudgetLink
              name={line.row.pot.name}
              onOpen={openInsurance}
            />
          </li>
        {/each}
      </ul>
    </div>
  {/each}
</section>
