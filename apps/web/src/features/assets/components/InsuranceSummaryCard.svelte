<script lang="ts">
  import { createQuery } from "@tanstack/svelte-query";
  import { ChevronRight, Shield } from "@lucide/svelte";
  import { insurancePoliciesQuery } from "@/data/insurance/queries";
  import type { ApiClient } from "@/shared/api/client";
  import { formatCurrency } from "@/shared/format/financial";
  import { moneyState } from "@/shared/state/money-visibility.svelte";
  import InsurerLogo from "@/shared/ui/InsurerLogo.svelte";

  let {
    api,
    onOpen,
  }: {
    api: ApiClient;
    onOpen: () => void;
  } = $props();

  const query = createQuery(() => insurancePoliciesQuery(() => api));
  const summary = $derived(query.data?.summary);
  const next = $derived(summary?.upcomingPayments[0]);
  const nextLabel = $derived(
    next
      ? `下次扣款：${Number(next.dueDate.slice(5, 7))}/${next.dueDate.slice(8, 10)} ${next.insurer}`
      : "",
  );
</script>

<button
  type="button"
  class="mt-8 flex w-full cursor-pointer items-center gap-3 rounded-xl border border-border bg-card px-4 py-4 text-left shadow-xs hover:bg-ink/3"
  onclick={onOpen}
>
  <span
    class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-steel/10 text-steel"
  >
    <Shield class="size-5" aria-hidden="true" />
  </span>
  <span class="min-w-0 flex-1">
    <span class="block text-sm font-semibold">保單管理</span>
    {#if query.isPending && !summary}
      <span class="mt-0.5 block text-caption text-subtle"
        >正在讀取保單摘要。</span
      >
    {:else if query.isError && !summary}
      <span class="mt-0.5 block text-caption text-subtle"
        >保單摘要暫時無法載入。</span
      >
    {:else if !summary || summary.totalCount === 0}
      <span class="mt-0.5 block text-caption text-subtle"
        >尚未登錄保單，點進去新增。</span
      >
      >
    {:else}
      <span class="mt-0.5 block text-caption tabular-nums text-subtle">
        有效 {summary.activeCount} 張 · 要繳的每月約 {formatCurrency(
          summary.byPayer?.me.monthlyAveragePremium ??
            summary.monthlyAveragePremium,
        )}
      </span>
      {#if next}
        <span class="mt-1 flex items-center gap-1.5 text-caption text-subtle">
          {#if !moneyState.hidden}
            <span class="size-5 shrink-0"
              ><InsurerLogo name={next.insurer} compact /></span
            >
          {/if}
          <span class="truncate"
            >{moneyState.hidden ? "下次扣款：••••" : nextLabel}</span
          >
        </span>
      {/if}
    {/if}
  </span>
  <ChevronRight class="size-4 shrink-0 text-ink/30" aria-hidden="true" />
</button>
