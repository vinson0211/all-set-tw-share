<script lang="ts">
  import type { ManualAssetRow } from "@/data/assets/types";
  import {
    manualAssetRoutingNumber,
    manualAssetTaiwanBankCode,
  } from "../model/account-number";
  import CopyAccountButton from "./CopyAccountButton.svelte";

  let { asset }: { asset: ManualAssetRow } = $props();

  const taiwanBankCode = $derived(manualAssetTaiwanBankCode(asset));
  const routingNumber = $derived(manualAssetRoutingNumber(asset));
  const accountNumber = $derived(asset.accountNumber?.trim() || null);
</script>

{#if taiwanBankCode || accountNumber || routingNumber}
  <div class="mt-1 grid gap-1">
    {#if accountNumber}
      <div class="flex flex-nowrap items-center gap-x-1.5">
        {#if taiwanBankCode}
          <span class="shrink-0 text-caption text-subtle"
            >銀行代碼 {taiwanBankCode}</span
          >
        {/if}
        <span
          class="shrink-0 select-all whitespace-nowrap text-sm font-semibold tabular-nums"
          >{accountNumber}</span
        >
        <CopyAccountButton text={accountNumber} label={`${asset.name}帳號`} />
      </div>
    {:else if taiwanBankCode}
      <p class="text-caption text-subtle">銀行代碼 {taiwanBankCode}</p>
    {/if}
    {#if routingNumber}
      <div class="flex flex-nowrap items-center gap-x-1.5">
        <span class="shrink-0 text-caption text-subtle"
          >Routing {routingNumber}</span
        >
        <CopyAccountButton
          text={routingNumber}
          label={`${asset.name} Routing Number`}
          copyTitle="複製 Routing Number"
        />
      </div>
    {/if}
  </div>
{/if}
