<script lang="ts">
  /**
   * 保險公司標誌；圖檔在 `public/insurers`，找不到或載入失敗時改顯示字首徽章。
   * 外觀沿用銀行標誌：白底圓盤、同樣大小與留白，深色主題仍用淺底。
   */
  import {
    insurerFallbackColor,
    insurerLogoMatch,
    insurerMonogram,
  } from "./insurer-logo";

  let {
    name,
    compact = false,
  }: {
    name: string;
    compact?: boolean;
  } = $props();
  const match = $derived(insurerLogoMatch(name));
  const file = $derived(match?.file ?? null);
  const monogram = $derived(match?.monogram ?? insurerMonogram(name));
  const color = $derived(match?.color ?? insurerFallbackColor(name));
  let failed = $state<string | null>(null);
</script>

<span
  class="grid size-full place-items-center overflow-hidden rounded-full border border-ink/12 bg-logo dark:border-transparent"
>
  {#if file && failed !== file}
    <img
      src={`/insurers/${file}`}
      alt=""
      width="192"
      height="192"
      draggable="false"
      class="size-full object-cover mix-blend-multiply"
      onerror={() => (failed = file)}
    />
  {:else}
    <span
      class={`grid size-full place-items-center font-bold leading-none text-white ${compact ? "text-[10px]" : "text-xs"}`}
      style:background={color}>{monogram}</span
    >
  {/if}
</span>
