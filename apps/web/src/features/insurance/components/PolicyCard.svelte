<script lang="ts">
  import {
    countsTowardOngoingPremium,
    policyPayer,
    type InsurancePolicy,
  } from "@taiwan-fin-hub/shared";
  import { formatCurrency } from "@/shared/format/financial";
  import Badge from "@/shared/ui/Badge.svelte";
  import Button from "@/shared/ui/Button.svelte";
  import InsurerLogo from "@/shared/ui/InsurerLogo.svelte";
  import {
    billingCycleLabels,
    payerLabels,
    statusLabels,
  } from "../model/labels";

  let {
    policy,
    expanded,
    editable,
    onToggle,
    onEdit,
    onDelete,
  }: {
    policy: InsurancePolicy;
    expanded: boolean;
    editable: boolean;
    onToggle: () => void;
    onEdit: () => void;
    onDelete: () => void;
  } = $props();

  const ongoing = $derived(countsTowardOngoingPremium(policy));
  const payer = $derived(policyPayer(policy));
  const dueLabel = $derived(
    policy.dueMonth && policy.dueDay
      ? `${policy.dueMonth}/${policy.dueDay}`
      : policy.dueDay
        ? `每月 ${policy.dueDay} 日`
        : "",
  );
</script>

<article class="min-w-0 max-w-full rounded-xl border border-border bg-card">
  <button
    type="button"
    class="flex w-full items-start gap-3 px-4 py-4 text-left"
    aria-expanded={expanded}
    onclick={onToggle}
  >
    <span class="size-10 shrink-0"
      ><InsurerLogo name={policy.insurer} compact /></span
    >
    <span class="min-w-0 flex-1">
      <span class="flex flex-wrap items-center gap-2">
        <span class="text-sm font-semibold">{policy.insurer}</span>
        <Badge variant="secondary">{policy.insuredMember}</Badge>
        <Badge
          variant={policy.status === "active"
            ? "success"
            : policy.status === "expired"
              ? "destructive"
              : "outline"}>{statusLabels[policy.status]}</Badge
        >
      </span>
      <span class="mt-1 block text-sm"
        >{policy.policyName}{#if policy.policyNumberLast4}<span
            class="text-subtle"
          >
            · {policy.policyNumberLast4}</span
          >{/if}</span
      >
      <span class="mt-1 block text-caption text-subtle">
        {billingCycleLabels[policy.billingCycle]}
        {#if dueLabel}
          · {payer === "other" ? "繳費" : "扣款"} {dueLabel}
        {/if}
        {#if policy.paymentAccount}
          · {policy.paymentAccount}
        {/if}
      </span>
      {#if policy.coverageSummary}
        <span class="mt-1 block text-caption">{policy.coverageSummary}</span>
      {/if}
      {#if policy.categories.length}
        <span class="mt-2 flex flex-wrap gap-1.5">
          {#each policy.categories as category (category)}
            <span
              class="rounded-full bg-ink/5 px-2 py-0.5 text-caption text-subtle"
              >{category}</span
            >
          {/each}
        </span>
      {/if}
    </span>
    <span class="shrink-0 text-right">
      {#if ongoing}
        <span class="block text-sm font-semibold tabular-nums"
          >{formatCurrency(policy.annualPremium)}</span
        >
        <span
          class={`mt-0.5 block text-caption ${payer === "me" ? "font-medium text-steel" : "text-subtle"}`}
          >{payerLabels[payer]}</span
        >
      {:else}
        <span class="block text-caption text-subtle">不用再繳</span>
      {/if}
    </span>
  </button>
  {#if expanded}
    <div class="border-t border-ink/10 px-4 py-4">
      {#if policy.riders.length}
        <div class="max-w-full overflow-x-auto">
          <table class="w-max min-w-full text-caption">
            <thead>
              <tr class="text-left text-subtle">
                <th class="py-1 pr-3 font-medium">項目</th>
                <th class="py-1 pr-3 font-medium">類型</th>
                <th class="py-1 pr-3 font-medium">保障</th>
                <th class="py-1 text-right font-medium">年繳</th>
              </tr>
            </thead>
            <tbody>
              {#each policy.riders as rider, index (`${rider.name}-${index}`)}
                <tr class="border-t border-ink/10">
                  <td class="py-2 pr-3">{rider.name}</td>
                  <td class="py-2 pr-3"
                    >{rider.role === "main" ? "主約" : "附約"}</td
                  >
                  <td class="py-2 pr-3">{rider.coverage ?? "—"}</td>
                  <td class="py-2 text-right tabular-nums"
                    >{rider.annualPremium == null
                      ? "—"
                      : formatCurrency(rider.annualPremium)}</td
                  >
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
      <dl class="mt-3 grid gap-1 text-caption text-subtle">
        {#if policy.policyholder}
          <div>要保人：{policy.policyholder}</div>
        {/if}
        {#if policy.effectiveDate}
          <div>生效日：{policy.effectiveDate}</div>
        {/if}
        {#if policy.maturityDate}
          <div>滿期日：{policy.maturityDate}</div>
        {/if}
        {#if policy.notes}
          <div>備註：{policy.notes}</div>
        {/if}
      </dl>
      {#if editable}
        <div class="mt-4 flex gap-2">
          <Button size="sm" variant="outline" onclick={onEdit}>編輯</Button>
          <Button size="sm" variant="destructive" onclick={onDelete}
            >刪除</Button
          >
        </div>
      {/if}
    </div>
  {/if}
</article>
