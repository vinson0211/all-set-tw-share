<script lang="ts">
  import {
    sentHome,
    type BudgetAccount,
    type BudgetBucket,
    type BudgetOwnerMonth,
    type BudgetPot,
    type BudgetPotMonth,
  } from "@taiwan-fin-hub/shared";
  import { Plus } from "@lucide/svelte";
  import { saveBudgetPlan } from "@/data/budget/queries";
  import type { ApiClient } from "@/shared/api/client";
  import { formatCurrency } from "@/shared/format/financial";
  import Button from "@/shared/ui/Button.svelte";
  import Input from "@/shared/ui/Input.svelte";
  import { createBudgetAction } from "../model/action.svelte";
  import { contributionLabel, flowGroupNames, groupOf } from "../model/flow";
  import InsuranceBudgetLink from "./InsuranceBudgetLink.svelte";

  let {
    api,
    month,
    today,
    data,
    accounts,
    tabs = [],
    onSaved,
    onAddPot,
    onEditPot,
    openInsurance,
  }: {
    api: ApiClient;
    month: string;
    today: string;
    data: BudgetOwnerMonth;
    accounts: BudgetAccount[];
    tabs?: { id: string; name: string }[];
    onSaved: () => void;
    onAddPot: (bucket: BudgetBucket) => void;
    onEditPot: (pot: BudgetPot) => void;
    openInsurance?: () => void;
  } = $props();
  const action = createBudgetAction();
  const editable = $derived(data.access === "edit");
  const money = (value: number) => formatCurrency(Math.round(value));
  const monthLabel = $derived(`${Number(month.slice(5))} 月`);

  // 只保存使用者改過的欄位，其餘沿用已存的分配或上個月的金額。
  let drafts = $state<Record<string, string | number>>({});
  const suggested = (row: BudgetPotMonth) =>
    row.allocated ?? row.previous.allocated ?? "";
  const valueOf = (row: BudgetPotMonth) => drafts[row.pot.id] ?? suggested(row);
  const amountOf = (row: BudgetPotMonth) =>
    Math.max(0, Math.round(Number(valueOf(row)) || 0));
  const inBucket = (bucket: BudgetBucket) =>
    data.pots.filter((row) => row.pot.bucket === bucket);
  /** 和「水位」「流向」用同樣的三大類，加一項時各用最常見的種類。 */
  const sections = $derived.by(() => {
    const personal = data.kind !== "shared";
    const names = flowGroupNames(personal);
    const income = {
      id: "income",
      title: "預計進來的錢",
      bucket: "income" as BudgetBucket,
      rows: inBucket("income"),
    };
    return [
      income,
      ...(
        [
          ["fixed", "fixed"],
          ["personal", "daily"],
          ["saving", "saving"],
        ] as const
      ).map(([id, bucket]) => ({
        id,
        title: names[id],
        bucket: bucket as BudgetBucket,
        rows: data.pots.filter(
          (row) => row.pot.bucket !== "income" && groupOf(row, personal) === id,
        ),
      })),
    ];
  });
  const totalOf = (rows: BudgetPotMonth[]) =>
    rows.reduce((sum, row) => sum + amountOf(row), 0);
  const spending = $derived(
    totalOf(data.pots.filter((row) => row.pot.bucket !== "income")),
  );
  // 以後端算好的待分配為準，只加減畫面上還沒存的改動。
  const rest = $derived(
    data.pots.reduce((sum, row) => {
      const saved = row.allocated ?? 0;
      const draft = amountOf(row);
      if (row.pot.bucket === "income")
        return sum + Math.max(row.used, draft) - Math.max(row.used, saved);
      if (row.pot.bucket === "family")
        return (
          sum -
          Math.max(sentHome(row), draft + row.moved) +
          Math.max(sentHome(row), saved + row.moved)
        );
      return sum - draft + saved;
    }, data.unassigned),
  );
  const contributed = $derived(
    data.contributions.reduce(
      (sum, row) => sum + Math.max(row.planned, row.transferred),
      0,
    ),
  );
  /** 共用分頁的錢來自其他分頁轉進來；還沒排就不知道有多少可以分。 */
  const waitingFor = $derived(
    data.kind === "shared" && contributed + totalOf(inBucket("income")) === 0
      ? data.contributions.map(
          (row) =>
            `「${tabs.find((tab) => tab.id === row.owner)?.name ?? "其他分頁"}」`,
        )
      : [],
  );
  const available = $derived(rest + spending);
  const accountName = $derived(
    new Map(accounts.map((row) => [row.id, row.name])),
  );
  // 沒有指定從哪裡出時，視為從收入進來的帳戶轉。
  const payday = $derived(
    inBucket("income")
      .map((row) => accountName.get(row.pot.accountId ?? ""))
      .find(Boolean) ?? "",
  );
  const transfers = $derived.by(() => {
    const groups = new Map<
      string,
      { from: string; to: string; names: string[]; amount: number }
    >();
    for (const row of data.pots) {
      const { pot } = row;
      const to = pot.toAccountId
        ? accountName.get(pot.toAccountId)
        : (pot.toLabel ?? undefined);
      const amount = amountOf(row);
      if (!to || amount === 0) continue;
      const from = accountName.get(pot.accountId ?? "") ?? payday;
      const key = `${from}|${to}`;
      const group = groups.get(key) ?? { from, to, names: [], amount: 0 };
      group.names.push(pot.name);
      group.amount += amount;
      groups.set(key, group);
    }
    return [...groups.values()];
  });

  function hint(row: BudgetPotMonth) {
    const parts: string[] = [];
    if (
      row.average !== null &&
      // 之前的入帳有獎金、補發，和預計的薪水不能比。
      row.pot.bucket !== "saving" &&
      row.pot.bucket !== "income"
    )
      parts.push(`最近每月平均花 ${money(row.average)}`);
    // 上個月還沒過完時，剩下的還會變。
    const last = Number(month.slice(5)) === 1 ? 12 : Number(month.slice(5)) - 1;
    const when = month > today.slice(0, 7) ? `${last} 月到今天` : "上月";
    if (Math.round(row.carried) > 0)
      parts.push(
        row.pot.bucket === "saving"
          ? `已經累積 ${money(row.carried)}`
          : month > today.slice(0, 7)
            ? `${last} 月沒用完的會另外加上去`
            : `${when}剩 ${money(row.carried)}，會加進來`,
      );
    if (Math.round(row.carried) < 0)
      parts.push(
        `${when}超過 ${money(-row.carried)}，會先扣掉，實際能用 ${money(amountOf(row) + row.carried)}`,
      );
    return parts.join("，");
  }

  async function save() {
    const saved = await action.run(() =>
      saveBudgetPlan(api, {
        month,
        amounts: data.pots.map((row) => ({
          potId: row.pot.id,
          amount: amountOf(row),
        })),
      }),
    );
    if (saved) {
      drafts = {};
      onSaved();
    }
  }
</script>

{#snippet potRow(row: BudgetPotMonth)}
  <div
    class="flex items-center justify-between gap-3 border-b border-ink/10 py-2.5"
  >
    <div class="min-w-0">
      {#if editable}
        <button
          type="button"
          class="max-w-full truncate text-left text-sm font-medium hover:text-steel"
          onclick={() => onEditPot(row.pot)}>{row.pot.name}</button
        >
      {:else}<p class="truncate text-sm font-medium">{row.pot.name}</p>{/if}
      <InsuranceBudgetLink name={row.pot.name} onOpen={openInsurance} />
      <p class="text-caption text-subtle">{hint(row)}</p>
    </div>
    <Input
      type="number"
      inputmode="numeric"
      min="0"
      step="1"
      placeholder="0"
      disabled={!editable}
      aria-label={`${row.pot.name} ${monthLabel}的金額`}
      class="w-32 shrink-0 bg-card text-right text-base font-semibold tabular-nums md:w-36"
      bind:value={
        () => valueOf(row), (value) => (drafts[row.pot.id] = value ?? "")
      }
    />
  </div>
{/snippet}

<div
  class="flex min-w-0 flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:gap-8"
>
  <div class="grid min-w-0 content-start gap-6">
    {#if editable && !data.planned && !waitingFor.length}
      <p
        class="rounded-lg border border-ink/10 bg-card px-4 py-3 text-sm font-medium"
      >
        先照上次的金額填好了，看過沒問題就按儲存。
      </p>
    {/if}
    {#if waitingFor.length}
      <p
        class="rounded-lg border border-ink/10 bg-card px-4 py-3 text-sm font-medium"
      >
        先到{waitingFor.join("和")}分配 {monthLabel}要轉過來的錢並儲存，再回來這裡分。
      </p>
    {/if}
    {#each sections as { id, title, bucket, rows } (id)}
      <section aria-label={title}>
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-base font-semibold">
            {title}
          </h2>
          <span class="text-sm font-semibold tabular-nums"
            >{money(totalOf(rows) + (id === "income" ? contributed : 0))}</span
          >
        </div>
        <div class="mt-1 border-t border-ink/10">
          {#if bucket === "income"}
            {#each data.contributions as row (row.owner)}
              <div
                class="flex items-center justify-between gap-3 border-b border-ink/10 py-3 text-sm"
              >
                <span class="font-medium">{contributionLabel(row.owner)}</span>
                <span class="font-semibold tabular-nums"
                  >{money(Math.max(row.planned, row.transferred))}</span
                >
              </div>
            {/each}
          {/if}
          {#each rows as row (row.pot.id)}
            {@render potRow(row)}
          {/each}
        </div>
        {#if editable}
          <button
            type="button"
            class="mt-1 inline-flex min-h-10 items-center gap-1 text-sm font-medium text-steel"
            onclick={() => onAddPot(bucket)}
            ><Plus class="size-4" />加一項</button
          >
        {/if}
      </section>
    {/each}
  </div>

  <div class="min-w-0 content-start gap-6 max-lg:contents lg:grid">
    <section
      aria-label="分配結果"
      class="sticky bottom-20 z-10 order-last flex items-center gap-3 rounded-lg border border-ink/10 bg-card p-3 shadow-lg md:bottom-4 lg:static lg:order-none lg:block lg:p-5 lg:shadow-none"
    >
      <dl
        class={`hidden gap-1.5 text-caption text-subtle ${waitingFor.length ? "" : "lg:grid"}`}
      >
        <div class="flex justify-between gap-3">
          <dt>可以分配</dt>
          <dd class="tabular-nums">{money(available)}</dd>
        </div>
        {#if Math.abs(Math.round(data.unassignedBefore)) >= 1}
          <div class="flex justify-between gap-3">
            <dt>其中之前{data.unassignedBefore > 0 ? "還沒分配" : "多分配"}</dt>
            <dd class="tabular-nums">{money(data.unassignedBefore)}</dd>
          </div>
        {/if}
        <div class="flex justify-between gap-3">
          <dt>已分配</dt>
          <dd class="tabular-nums">{money(spending)}</dd>
        </div>
      </dl>
      <div
        class={`min-w-0 flex-1 lg:flex lg:items-center lg:justify-between ${waitingFor.length ? "" : "lg:mt-3 lg:border-t lg:border-ink/10 lg:pt-3"}`}
        aria-live="polite"
      >
        <span class="block text-caption font-semibold lg:text-sm"
          >{waitingFor.length
            ? "先定好的"
            : rest < 0
              ? "分配超過"
              : "還沒分配"}</span
        >
        <span
          class={`block text-lg font-semibold tabular-nums lg:text-2xl ${waitingFor.length ? "" : rest < 0 ? "text-coral" : Math.round(rest) === 0 ? "text-moss" : ""}`}
          >{money(waitingFor.length ? spending : Math.abs(rest))}</span
        >
      </div>
      {#if action.error}
        <p role="alert" class="mt-2 text-caption text-coral">{action.error}</p>
      {/if}
      {#if editable}
        <Button
          class="lg:mt-4 lg:w-full"
          variant="primary"
          disabled={action.busy || data.pots.length === 0}
          onclick={save}
          >儲存<span class="hidden lg:inline">{` ${monthLabel}的分配`}</span
          ></Button
        >
      {/if}
    </section>
    {#if transfers.length}
      <section aria-label="要轉的帳">
        <h2 class="text-base font-semibold">錢進來後要轉的</h2>
        <p class="mt-0.5 text-caption text-subtle">
          照這張表自己轉，這裡不會動到銀行的錢。
        </p>
        <ul class="mt-1 border-t border-ink/10">
          {#each transfers as row (`${row.from}|${row.to}`)}
            <li
              class="flex items-center justify-between gap-3 border-b border-ink/10 py-3"
            >
              <div class="min-w-0">
                <p class="text-sm font-medium">
                  {row.from ? `${row.from} ` : ""}→ {row.to}
                </p>
                <p class="mt-0.5 text-caption text-subtle">
                  {row.names.join("、")}
                </p>
              </div>
              <p class="text-sm font-semibold tabular-nums text-steel">
                {money(row.amount)}
              </p>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  </div>
</div>
