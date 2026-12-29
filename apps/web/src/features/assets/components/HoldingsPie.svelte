<script lang="ts">
  import { formatCompactTwd, formatCurrency } from "@/shared/format/financial";
  import { moneyState } from "@/shared/state/money-visibility.svelte";
  import {
    arcPath,
    PIE_OUTER,
    PIE_SIZE,
    pieSlices,
    sharePercent,
    type PieItem,
  } from "../model/asset-chart";

  /** 一個證券戶（或全部）的完整持股；圓餅與清單互相連動。 */
  let { items, label }: { items: PieItem[]; label: string } = $props();

  let picked = $state<string>();
  const slices = $derived(pieSlices(items));
  const shareOf = $derived(
    new Map(slices.map((item) => [item.key, item.share])),
  );
  const total = $derived(slices.reduce((sum, item) => sum + item.value, 0));
  const current = $derived(slices.find((item) => item.key === picked));
  const toggle = (key: string) =>
    (picked = key === current?.key ? undefined : key);
</script>

{#if items.length === 0}
  <p class="grid h-72 place-items-center text-sm text-subtle">目前沒有持股。</p>
{:else}
  <div
    class="grid items-center gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]"
  >
    {#if moneyState.hidden}
      <p class="grid h-40 place-items-center text-sm text-subtle">
        金額已隱藏，不顯示比例。
      </p>
    {:else}
      <div class="relative mx-auto aspect-square w-full max-w-64 lg:max-w-72">
        <svg
          viewBox={`30 30 ${PIE_SIZE - 60} ${PIE_SIZE - 60}`}
          class="size-full"
          role="img"
          aria-label={`${label}的持股組合，明細見清單`}
        >
          {#each slices as slice (slice.key)}
            <!-- 清單可以用鍵盤做同樣的選取。 -->
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
            <path
              d={arcPath(
                slice.start,
                slice.end,
                slice.key === current?.key ? PIE_OUTER + 8 : PIE_OUTER,
              )}
              fill={slice.color}
              stroke="var(--color-paper)"
              stroke-width="2"
              stroke-linejoin="round"
              class={`cursor-pointer transition-opacity duration-200 motion-reduce:transition-none ${current && slice.key !== current.key ? "opacity-30 hover:opacity-50" : ""}`}
              onclick={() => toggle(slice.key)}
            />
          {/each}
        </svg>
        <div
          class="pointer-events-none absolute inset-0 grid place-content-center text-center"
          aria-live="polite"
        >
          {#if current}
            <p class="mx-auto max-w-28 text-caption leading-snug font-semibold">
              {current.label}
            </p>
            <p class="text-3xl leading-tight font-semibold tabular-nums">
              {sharePercent(current.share)}
            </p>
          {:else}
            <p class="mx-auto max-w-28 text-caption leading-snug text-subtle">
              {label}
            </p>
            <p class="text-xl font-semibold tabular-nums">
              {formatCompactTwd(total)}
            </p>
            <p class="text-caption text-subtle">{items.length} 檔</p>
          {/if}
        </div>
      </div>
    {/if}
    <ul class="min-w-0 divide-y divide-border">
      {#each items as item (item.key)}
        {@const share = shareOf.get(item.key)}
        {@const selected = item.key === current?.key}
        <li>
          <button
            type="button"
            aria-pressed={selected}
            onclick={() => toggle(item.key)}
            class={`flex min-h-11 w-full cursor-pointer items-center gap-3 py-2 text-left text-sm transition-opacity duration-200 motion-reduce:transition-none ${current && !selected ? "opacity-45" : ""}`}
          >
            <span
              class="size-3 shrink-0 rounded-sm"
              style:background-color={item.color}
              aria-hidden="true"
            ></span>
            <span
              class={`min-w-0 flex-1 truncate ${selected ? "font-semibold" : ""}`}
              >{item.label}</span
            >
            <span class="shrink-0 tabular-nums text-subtle"
              >{item.value > 0 ? formatCurrency(item.value) : "沒有市價"}</span
            >
            <span class="w-14 shrink-0 text-right font-semibold tabular-nums"
              >{share === undefined || moneyState.hidden
                ? ""
                : sharePercent(share)}</span
            >
          </button>
        </li>
      {/each}
    </ul>
  </div>
{/if}
