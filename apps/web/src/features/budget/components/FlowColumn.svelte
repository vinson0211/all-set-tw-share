<script lang="ts">
  import { Check, ChevronRight } from "@lucide/svelte";
  import { formatCurrency } from "@/shared/format/financial";
  import FlowCurrents from "./FlowCurrents.svelte";
  import {
    layoutFlowColumn,
    type BudgetFlow,
    type FlowGroupId,
    type FlowItem,
    flowShare,
  } from "../model/flow";

  /** 手機版的流向：左邊一根水柱，每一道水流到自己那一列文字。 */
  const AIR = `M0 0V4Q11 0 22 4${"T44 4T66 4T88 4T110 4T132 4T154 4T176 4T198 4T220 4"}V0Z`;
  let {
    flow,
    summary,
    sourceTitle,
    sourceStatus,
    longStatus,
    tones,
    status,
    finished,
    alert,
    restNote,
    place,
    onOpenPot,
  }: {
    flow: BudgetFlow;
    summary: string;
    sourceTitle: string;
    sourceStatus: string;
    /** 進帳說明會折成兩行。 */
    longStatus: boolean;
    tones: Record<FlowGroupId, string>;
    status: (item: FlowItem) => string;
    finished: (item: FlowItem) => boolean;
    /** 過了日子還沒轉，或花超過。 */
    alert: (item: FlowItem) => boolean;
    restNote: string;
    place: (item: FlowItem) => string;
    /** 沒有時各列只看不點。 */
    onOpenPot?: (potId: string) => void;
  } = $props();
  const layout = $derived(
    layoutFlowColumn(flow, (longStatus ? 1 : 0) + (flow.shortfall > 0 ? 1 : 0)),
  );
  const textX = $derived(layout.end + 12);
  const money = (value: number) => formatCurrency(Math.round(value));
</script>

<div class="relative" style:height={`${layout.height}px`}>
  <svg
    role="img"
    aria-label={summary}
    width={layout.end}
    height={layout.height}
    class="absolute left-0 top-0"
  >
    {#each layout.rows as row, index (`${row.kind}-${row.y}`)}
      {#if row.kind === "item"}
        <g class={tones[row.group.id]} fill="currentColor">
          <path d={row.stripe.path} opacity="0.4" />
          {#if row.stripe.donePath}<path d={row.stripe.donePath} />{/if}
        </g>
        <FlowCurrents paths={row.stripe.currents} seed={index} />
      {/if}
    {/each}
    <!-- 用底色蓋掉水柱頂端的波形，看起來就是會動的水面。 -->
    <path class="air" fill="var(--color-paper)" d={AIR} />
  </svg>

  {#each layout.rows as row (`${row.kind}-${row.y}`)}
    <div
      class="absolute right-0 flex items-center"
      style:top={`${row.y}px`}
      style:left={`${textX}px`}
      style:height={`${row.height}px`}
    >
      {#if row.kind === "income"}
        <div class="w-full self-start pr-4 pt-0.5">
          <p class="flex items-baseline justify-between gap-3">
            <span class="text-sm font-semibold">{sourceTitle}</span>
            <span class="text-lg font-semibold tabular-nums"
              >{money(flow.total)}</span
            >
          </p>
          {#if flow.sources.length > 1}
            <ul class="text-caption leading-5 text-subtle">
              {#each flow.sources as source (source.id)}
                <li class="flex justify-between gap-3">
                  <span class="truncate">{source.name}</span>
                  <span class="tabular-nums">{money(source.amount)}</span>
                </li>
              {/each}
            </ul>
          {/if}
          <p class="text-caption text-subtle">{sourceStatus}</p>
          {#if flow.shortfall > 0}
            <p class="text-caption font-medium text-coral">
              不夠 {money(flow.shortfall)}
            </p>
          {/if}
        </div>
      {:else if row.kind === "group"}
        <h3
          class="flex w-full items-baseline justify-between gap-2 self-end whitespace-nowrap border-b border-ink/10 pb-1.5 pr-4"
        >
          <span class="flex items-baseline gap-2 text-base font-semibold"
            ><span class={tones[row.group.id]}>{row.group.name}</span><span
              class="text-caption font-normal tabular-nums text-subtle"
              >{flowShare(row.group, flow.total)}</span
            ></span
          >
          <span class="text-base font-semibold tabular-nums"
            >{money(row.group.amount)}</span
          >
        </h3>
      {:else if row.item}
        {@const item = row.item}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <svelte:element
          this={onOpenPot ? "button" : "div"}
          type={onOpenPot ? "button" : undefined}
          class={`flex h-full w-full items-center gap-1 rounded-md text-left focus-visible:outline-2 focus-visible:outline-ring ${onOpenPot ? "" : "pr-4"}`}
          onclick={onOpenPot ? () => onOpenPot(item.id) : undefined}
        >
          <span class="min-w-0 flex-1">
            <span class="flex items-baseline justify-between gap-2 text-sm">
              <span class="truncate font-medium">{item.name}</span>
              <span class="shrink-0 font-semibold tabular-nums"
                >{money(item.amount)}</span
              >
            </span>
            {#if place(item) || status(item)}<span
                class={`flex items-center justify-between gap-2 text-caption ${alert(item) ? "font-medium text-coral" : "text-subtle"}`}
              >
                <!-- 不用轉出去的只寫花了多少；要提醒的整行都留給提醒。 -->
                <span class="truncate"
                  >{(item.to && !alert(item)) || !status(item)
                    ? place(item)
                    : status(item)}</span
                >
                <span class="flex shrink-0 items-center gap-1 tabular-nums"
                  >{#if finished(item)}<Check
                      class="size-3.5 text-steel"
                      aria-hidden="true"
                    />{/if}{item.to && !alert(item) ? status(item) : ""}</span
                >
              </span>{/if}
          </span>
          {#if onOpenPot}<ChevronRight
              class="-mr-1 size-4 shrink-0 text-ink/30"
              aria-hidden="true"
            />{/if}
        </svelte:element>
      {:else}
        <div class="w-full pr-4">
          <p class="flex items-baseline justify-between gap-2 font-semibold">
            <span class="truncate">{row.group.name}</span>
            <span class="tabular-nums">{money(row.group.amount)}</span>
          </p>
          <p class="text-caption text-subtle">{restNote}</p>
        </div>
      {/if}
    </div>
  {/each}
</div>

<style>
  .air {
    animation: drift 5s linear infinite;
  }
  @keyframes drift {
    to {
      transform: translateX(-44px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .air {
      animation: none;
    }
  }
</style>
