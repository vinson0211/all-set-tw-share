<script lang="ts">
  import type { InsuranceUpcomingPayment } from "@taiwan-fin-hub/shared";
  import { formatCurrency } from "@/shared/format/financial";
  import InsurerLogo from "@/shared/ui/InsurerLogo.svelte";
  import {
    countdownLabel,
    formatDueMonthDay,
    payerLabels,
  } from "../model/labels";

  let { payments }: { payments: InsuranceUpcomingPayment[] } = $props();
</script>

<section
  class="min-w-0 rounded-xl border border-border bg-card px-4 py-4 md:px-5"
>
  <h2 class="text-sm font-semibold">即將扣款</h2>
  {#if payments.length === 0}
    <p class="mt-3 text-caption text-subtle">目前沒有可推算的下次扣款。</p>
  {:else}
    <ol class="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3">
      {#each payments as payment (payment.policyId)}
        <li class="flex items-start gap-3">
          <span
            class="mt-0.5 shrink-0 rounded-full bg-steel/10 px-2 py-0.5 text-caption font-medium text-steel"
            >{countdownLabel(payment.daysUntil)}</span
          >
          <span class="size-8 shrink-0"
            ><InsurerLogo name={payment.insurer} compact /></span
          >
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium"
              >{payment.insurer} · {payment.policyName}</span
            >
            <span class="mt-0.5 block text-caption text-subtle">
              {formatDueMonthDay(payment.dueDate)}
              {payerLabels[payment.payer ?? "me"]}
              {#if payment.paymentAccount}
                · {payment.paymentAccount}
              {/if}
            </span>
          </span>
          <span class="shrink-0 text-sm font-semibold tabular-nums"
            >{formatCurrency(payment.amount)}</span
          >
        </li>
      {/each}
    </ol>
  {/if}
</section>
