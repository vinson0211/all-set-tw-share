<script lang="ts">
  /**
   * 金融機構的標誌；沒有圖檔時顯示文字。
   * 圖檔在 `public/banks`，以銀行代碼命名，已統一成白底、同樣大小與留白。
   */
  import { bankLogoFile } from "./bank-logo";

  let {
    name,
    bankCode = null,
    fallback = name,
    compact = false,
  }: {
    name: string;
    bankCode?: string | null;
    fallback?: string;
    /** 用在清單裡的小標誌。 */
    compact?: boolean;
  } = $props();
  const file = $derived(bankLogoFile(name, bankCode));
  let failed = $state<string | null>(null);
</script>

<span
  class="grid size-full place-items-center overflow-hidden rounded-full border border-ink/12 bg-logo dark:border-transparent"
>
  {#if file && failed !== file}
    <img
      src={`/banks/${file}`}
      alt=""
      width="192"
      height="192"
      draggable="false"
      class="size-full object-cover mix-blend-multiply"
      onerror={() => (failed = file)}
    />
  {:else}
    <span
      class={`px-1 text-center font-bold leading-tight text-[#3d4a55] ${compact ? "text-xs" : "text-base"}`}
      >{fallback}</span
    >
  {/if}
</span>
