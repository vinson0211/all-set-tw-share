<script lang="ts">
  import {
    Bitcoin,
    ChartNoAxesColumnIncreasing,
    ChartNoAxesCombined,
    House,
    Layers,
  } from "@lucide/svelte";
  import { bankLogoFile, shortInstitutionName } from "@/shared/ui/bank-logo";
  import BankLogo from "@/shared/ui/BankLogo.svelte";

  /**
   * 銀行與證券戶用標誌，其他類別用同樣白底圓盤的圖示；大小由外層決定。
   * 證券戶和同一家的銀行共用標誌，右下角加投資的標記區分。
   */
  let {
    kind,
    name,
    bankCode = null,
    large = false,
  }: {
    kind: string;
    name: string;
    bankCode?: string | null;
    large?: boolean;
  } = $props();
  const Icon = $derived(
    kind === "all"
      ? Layers
      : kind === "investments"
        ? ChartNoAxesCombined
        : kind === "crypto"
          ? Bitcoin
          : House,
  );
  const logo = $derived(
    kind === "institution" ||
      kind === "manual-bank" ||
      (kind === "investments" && bankLogoFile(name) !== null),
  );
</script>

{#if logo}
  <span class="relative block size-full">
    <BankLogo
      {name}
      {bankCode}
      fallback={shortInstitutionName(name)}
      compact={!large}
    />
    {#if kind === "investments"}
      <span
        class="absolute -right-[8%] -bottom-[6%] grid size-[40%] place-items-center rounded-full bg-[#6574cd] text-white ring-2 ring-paper"
      >
        <ChartNoAxesColumnIncreasing
          class="size-[62%]"
          strokeWidth={3}
          aria-hidden="true"
        />
      </span>
    {/if}
  </span>
{:else}
  <span
    class="grid size-full place-items-center rounded-full border border-ink/12 bg-logo text-[#3e6f7c] dark:border-transparent"
  >
    <Icon class="size-[48%]" aria-hidden="true" />
  </span>
{/if}
