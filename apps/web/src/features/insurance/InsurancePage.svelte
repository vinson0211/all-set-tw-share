<script lang="ts">
  import {
    compareInsuranceMembers,
    countsTowardCoverage,
    dueMonthsForCycle,
    summarizeInsurancePolicies,
    taipeiToday,
    type InsurancePolicy,
    type InsurancePolicyInput,
  } from "@taiwan-fin-hub/shared";
  import { Plus } from "@lucide/svelte";
  import {
    createMutation,
    createQuery,
    useQueryClient,
  } from "@tanstack/svelte-query";
  import {
    createInsurancePolicy,
    deleteInsurancePolicy,
    insurancePoliciesQuery,
    updateInsurancePolicy,
  } from "@/data/insurance/queries";
  import { ownerName, ownerTabsQuery } from "@/data/assets/owners";
  import { messageFromError, type ApiClient } from "@/shared/api/client";
  import { isFailedWithoutData } from "@/shared/api/query-state";
  import { formatCurrency } from "@/shared/format/financial";
  import { queryKeys } from "@/shared/api/query-keys";
  import Button from "@/shared/ui/Button.svelte";
  import EmptyState from "@/shared/ui/EmptyState.svelte";
  import CoverageMatrix from "./components/CoverageMatrix.svelte";
  import PolicyCard from "./components/PolicyCard.svelte";
  import PolicyEditor from "./components/PolicyEditor.svelte";
  import PremiumMonthChart from "./components/PremiumMonthChart.svelte";
  import UpcomingTimeline from "./components/UpcomingTimeline.svelte";

  let {
    api,
    editable = true,
  }: {
    api: ApiClient;
    editable?: boolean;
  } = $props();

  const client = useQueryClient();
  const query = createQuery(() => insurancePoliciesQuery(() => api));
  const ownerTabs = createQuery(() => ownerTabsQuery(() => api));
  const tabs = $derived(ownerTabs.data ?? []);
  const today = taipeiToday();
  const currentMonth = Number(today.slice(5, 7));

  let member = $state("all");
  let selectedMonth = $state<number | null>(null);
  let expandedId = $state<string | null>(null);
  let editor = $state<InsurancePolicy | "new" | null>(null);
  let editorError = $state("");
  let pendingDelete = $state<InsurancePolicy | null>(null);

  const policies = $derived(query.data?.policies ?? []);
  const members = $derived(
    [...new Set(policies.map((policy) => policy.insuredMember))].sort(
      compareInsuranceMembers,
    ),
  );
  const filtered = $derived(
    policies.filter((policy) => {
      if (member !== "all" && policy.insuredMember !== member) return false;
      if (
        selectedMonth &&
        !dueMonthsForCycle(policy.dueMonth, policy.billingCycle).includes(
          selectedMonth,
        )
      )
        return false;
      return true;
    }),
  );
  const summary = $derived(summarizeInsurancePolicies(filtered, today));
  const memberCounts = $derived(
    members
      .map((item) => ({
        member: item,
        count: filtered.filter(
          (policy) =>
            policy.insuredMember === item && countsTowardCoverage(policy),
        ).length,
      }))
      .filter((item) => item.count > 0),
  );

  async function refresh() {
    await client.invalidateQueries({ queryKey: queryKeys.insurancePolicies });
  }

  const save = createMutation(() => ({
    mutationFn: async (input: InsurancePolicyInput) => {
      if (editor && editor !== "new")
        return updateInsurancePolicy(api, editor.id, input);
      return createInsurancePolicy(api, input);
    },
    onSuccess: async () => {
      editor = null;
      editorError = "";
      await refresh();
    },
    onError: (error) => {
      editorError = messageFromError(error);
    },
  }));

  const remove = createMutation(() => ({
    mutationFn: (id: string) => deleteInsurancePolicy(api, id),
    onSuccess: async () => {
      pendingDelete = null;
      expandedId = null;
      await refresh();
    },
  }));
</script>

<div class="grid min-w-0 max-w-full gap-5 overflow-x-hidden pt-3 md:pt-0">
  <div class="flex min-w-0 flex-wrap items-center justify-between gap-3">
    <div class="flex flex-wrap gap-2" role="group" aria-label="被保險人">
      <button
        type="button"
        class={`rounded-full border px-3 py-1.5 text-sm ${member === "all" ? "border-steel bg-steel/12 font-semibold" : "border-border text-subtle"}`}
        aria-pressed={member === "all"}
        onclick={() => (member = "all")}>全部</button
      >
      {#each members as item (item)}
        <button
          type="button"
          class={`rounded-full border px-3 py-1.5 text-sm ${member === item ? "border-steel bg-steel/12 font-semibold" : "border-border text-subtle"}`}
          aria-pressed={member === item}
          onclick={() => (member = item)}>{item}</button
        >
      {/each}
    </div>
    {#if editable}
      <Button variant="primary" onclick={() => (editor = "new")}
        ><Plus class="size-4" aria-hidden="true" />新增保單</Button
      >
    {/if}
  </div>

  {#if isFailedWithoutData(query)}
    <EmptyState
      alert
      title="保單載入失敗"
      body={messageFromError(query.error)}
    />
    <Button variant="outline" onclick={() => query.refetch()}>再試一次</Button>
  {:else if query.isPending && !query.data}
    <EmptyState title="載入保單中" body="正在整理保障與保費。" />
  {:else if policies.length === 0}
    <section class="rounded-xl border border-dashed border-border px-5 py-12">
      <h2 class="text-base font-semibold">還沒有保單</h2>
      <p class="mt-2 max-w-prose text-caption text-subtle">
        先新增第一張保單，就能看到年繳合計、月份分佈與保障缺口。
      </p>
      {#if editable}
        <Button class="mt-4" variant="primary" onclick={() => (editor = "new")}
          >新增第一張保單</Button
        >
      {/if}
    </section>
  {:else}
    <div class="grid min-w-0 gap-3 sm:grid-cols-3">
      {#each Object.entries(summary.byPayer) as [payer, total] (payer)}
        <div class="rounded-xl border border-steel/40 bg-steel/8 px-4 py-3">
          <p class="text-caption text-subtle">
            {tabs.length > 1
              ? `${ownerName(payer, tabs)}繳的`
              : "要繳的"}，平均每月
          </p>
          <p class="mt-1 text-2xl font-semibold tabular-nums">
            {formatCurrency(total.monthlyAveragePremium)}
          </p>
          <p class="mt-1 text-caption tabular-nums text-subtle">
            {total.count} 張，一年 {formatCurrency(total.annualPremium)}
          </p>
        </div>
      {/each}
      <div class="rounded-xl border border-border bg-card px-4 py-3">
        <p class="text-caption text-subtle">有效保單</p>
        <p class="mt-1 text-2xl font-semibold tabular-nums">
          {summary.activeCount} 張
        </p>
        <p class="mt-1 text-caption tabular-nums text-subtle">
          {memberCounts
            .map((item) => `${item.member} ${item.count}`)
            .join("、")}
        </p>
      </div>
    </div>

    <CoverageMatrix policies={filtered} />
    <div class="grid min-w-0 gap-5 lg:grid-cols-2">
      <PremiumMonthChart
        months={summary.monthlyDistribution}
        {currentMonth}
        {selectedMonth}
        labels={Object.fromEntries(
          tabs.map((tab) => [
            tab.id,
            tabs.length > 1 ? `${tab.name}繳` : "要繳的",
          ]),
        )}
        onSelect={(month) => (selectedMonth = month)}
      />
      <UpcomingTimeline payments={summary.upcomingPayments} />
    </div>

    <section class="grid gap-3">
      <h2 class="text-sm font-semibold">
        保單清單{#if selectedMonth}<span class="font-normal text-subtle">
            · {selectedMonth} 月扣款</span
          >{/if}
      </h2>
      {#if filtered.length === 0}
        <p class="text-caption text-subtle">這個篩選條件下沒有保單。</p>
      {:else}
        {#each filtered as policy (policy.id)}
          <PolicyCard
            {policy}
            expanded={expandedId === policy.id}
            {editable}
            onToggle={() =>
              (expandedId = expandedId === policy.id ? null : policy.id)}
            onEdit={() => (editor = policy)}
            onDelete={() => (pendingDelete = policy)}
          />
        {/each}
      {/if}
    </section>
  {/if}
</div>

{#if editor}
  {#key editor === "new" ? "new" : editor.id}
    <PolicyEditor
      {api}
      policy={editor === "new" ? undefined : editor}
      busy={save.isPending}
      error={editorError}
      onClose={() => {
        editor = null;
        editorError = "";
      }}
      onSave={(input) => save.mutate(input)}
    />
  {/key}
{/if}

{#if pendingDelete}
  <div
    class="fixed inset-0 z-[70] flex items-end justify-center bg-inverse/45 p-4 md:items-center"
  >
    <div class="w-full max-w-sm rounded-2xl bg-paper p-5 shadow-2xl">
      <h2 class="text-base font-semibold">刪除這張保單？</h2>
      <p class="mt-2 text-caption text-subtle">
        {pendingDelete.insurer} · {pendingDelete.policyName} 刪除後無法復原。
      </p>
      {#if remove.error}
        <p role="alert" class="mt-2 text-caption text-coral">
          {messageFromError(remove.error)}
        </p>
      {/if}
      <div class="mt-4 flex justify-end gap-2">
        <Button variant="outline" onclick={() => (pendingDelete = null)}
          >取消</Button
        >
        <Button
          variant="destructive"
          disabled={remove.isPending}
          onclick={() => pendingDelete && remove.mutate(pendingDelete.id)}
          >刪除</Button
        >
      </div>
    </div>
  </div>
{/if}
