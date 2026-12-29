<script lang="ts">
  import { formatCompactTwd, formatCurrency } from "@/shared/format/financial";
  import { moneyState } from "@/shared/state/money-visibility.svelte";
  import AssetMark from "./AssetMark.svelte";
  import {
    arcPath,
    PIE_OUTER,
    PIE_SIZE,
    pieSlices,
    pointAt,
    sharePercent,
    type PieItem,
  } from "../model/asset-chart";

  /** 每一家占全部資產多少；選中的突出、其餘變淡，點圓餅也會切換下方的明細。 */
  let {
    items,
    active,
    activeLabel,
    onselect,
  }: {
    items: (PieItem & { kind: string; bankCode: string | null })[];
    /** 選中的項目；null 表示看全部。 */
    active: string | null;
    activeLabel: string;
    onselect: (key: string | null) => void;
  } = $props();

  const slices = $derived(pieSlices(items));
  const total = $derived(slices.reduce((sum, item) => sum + item.value, 0));
  const current = $derived(slices.find((item) => item.key === active));
  const itemOf = $derived(new Map(items.map((item) => [item.key, item])));

  /** 標誌放在圓環外側。 */
  const LOGO = 128;
  /** 太小的一塊放不下標誌，選到時才出現。 */
  const labelled = $derived(
    slices.filter((item) => item.share >= 0.05 || item.key === active),
  );
</script>

{#if moneyState.hidden}
  <p class="grid h-72 place-items-center text-sm text-subtle">
    金額已隱藏，不顯示比例。
  </p>
{:else if slices.length === 0}
  <p class="grid h-72 place-items-center text-sm text-subtle">
    還沒有可以顯示的資產。
  </p>
{:else}
  <div class="relative mx-auto aspect-square w-full max-w-75">
    <svg
      viewBox={`0 0 ${PIE_SIZE} ${PIE_SIZE}`}
      class="size-full"
      role="img"
      aria-label={`資產比例：${slices.map((item) => `${item.label} ${sharePercent(item.share)}`).join("、")}`}
    >
      {#each slices as slice (slice.key)}
        <!-- 下方的標誌列可以用鍵盤做同樣的切換。 -->
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <path
          d={arcPath(
            slice.start,
            slice.end,
            slice.key === active ? PIE_OUTER + 8 : PIE_OUTER,
          )}
          fill={slice.key === active &&
          itemOf.get(slice.key)?.kind === "institution"
            ? "var(--color-steel)"
            : slice.color}
          stroke="var(--color-paper)"
          stroke-width="2.5"
          stroke-linejoin="round"
          class={`cursor-pointer transition-opacity duration-200 motion-reduce:transition-none ${active !== null && slice.key !== active ? "opacity-30 hover:opacity-50" : ""}`}
          onclick={() => onselect(slice.key === active ? null : slice.key)}
        />
      {/each}
    </svg>
    {#each labelled as slice (slice.key)}
      {@const item = itemOf.get(slice.key)!}
      {@const [x, y] = pointAt(LOGO, (slice.start + slice.end) / 2)}
      <span
        aria-hidden="true"
        class={`pointer-events-none absolute size-8 -translate-1/2 transition-opacity duration-200 motion-reduce:transition-none ${active !== null && slice.key !== active ? "opacity-35" : ""}`}
        style:left={`${(x / PIE_SIZE) * 100}%`}
        style:top={`${(y / PIE_SIZE) * 100}%`}
      >
        <AssetMark
          kind={item.kind}
          name={item.label}
          bankCode={item.bankCode}
        />
      </span>
    {/each}
    <div
      class="pointer-events-none absolute inset-0 grid place-content-center text-center"
      aria-live="polite"
    >
      {#if active === null}
        <p class="text-caption text-subtle">全部資產</p>
        <p class="text-xl font-semibold tabular-nums">
          {formatCompactTwd(total)}
        </p>
      {:else}
        <p class="mx-auto max-w-28 truncate text-sm font-semibold">
          {activeLabel}
        </p>
        {#if current}
          <p class="text-3xl leading-tight font-semibold tabular-nums">
            {sharePercent(current.share)}
          </p>
          <p class="text-caption tabular-nums text-subtle">
            {formatCurrency(current.value)}
          </p>
        {:else}
          <p class="mt-1 text-caption text-subtle">沒有算在資產裡</p>
        {/if}
      {/if}
    </div>
  </div>
{/if}
