<script lang="ts">
  import {
    type BudgetOwner,
    type BudgetPotMonth,
    type BudgetResponse,
    chargesLeft,
  } from "@taiwan-fin-hub/shared";
  import { createBudgetMove, deleteBudgetMove } from "@/data/budget/queries";
  import type { ApiClient } from "@/shared/api/client";
  import { formatCurrency } from "@/shared/format/financial";
  import Button from "@/shared/ui/Button.svelte";
  import Input from "@/shared/ui/Input.svelte";
  import Select from "@/shared/ui/Select.svelte";
  import { createBudgetAction } from "../model/action.svelte";
  import SheetDialog from "@/shared/ui/SheetDialog.svelte";

  let {
    api,
    budget,
    owner,
    potId,
    onClose,
  }: {
    api: ApiClient;
    budget: BudgetResponse;
    /** 目前看的分頁，選單會排在最前面。 */
    owner: BudgetOwner;
    /** 從提醒開啟時，先選好要補的項目。 */
    potId?: string;
    onClose: () => void;
  } = $props();
  const action = createBudgetAction();
  const money = (value: number) => formatCurrency(Math.round(value));
  const FREE = "free:";
  const tabName = (id: string) =>
    budget.tabs.find((tab) => tab.id === id)?.name ?? id;

  const tabs = $derived(
    budget.tabs
      .flatMap((tab) => {
        const key = tab.id;
        const data = budget.owners[key];
        if (!data) return [];
        return {
          owner: key,
          editable: data.access === "edit",
          free: Math.floor(data.unassigned),
          // 轉給家庭的金額會跟著調撥自動增減，不直接選它。
          rows: data.pots.filter(
            ({ pot }) => pot.bucket !== "income" && pot.bucket !== "family",
          ),
        };
      })
      .sort((a, b) => Number(b.owner === owner) - Number(a.owner === owner)),
  );
  const editableTabs = $derived(tabs.filter((tab) => tab.editable));
  const potOf = (id: string) =>
    tabs.flatMap((tab) => tab.rows).find((row) => row.pot.id === id);

  // 對話框每次開啟都重新建立，只需要取一次初始值。
  // svelte-ignore state_referenced_locally
  const preset = potId ? potOf(potId) : undefined;
  let from = $state("");
  let to = $state(preset?.pot.id ?? "");
  /** 要補到月底夠用：除了已經超過的，也算進還會扣的。 */
  // svelte-ignore state_referenced_locally
  const coming = preset
    ? (chargesLeft(
        preset.pot.charges,
        budget.month,
        budget.today > `${budget.month}-01`
          ? budget.today
          : `${budget.month}-01`,
      ) ?? 0)
    : 0;
  const needed = preset ? Math.ceil(coming - preset.remaining) : 0;
  let amount = $state<string | number>(needed > 0 ? needed : "");

  const fromOwner = $derived(
    from.startsWith(FREE)
      ? (from.slice(FREE.length) as BudgetOwner)
      : potOf(from)?.pot.owner,
  );
  const limit = $derived(
    from.startsWith(FREE)
      ? (tabs.find((tab) => tab.owner === fromOwner)?.free ?? 0)
      : Math.floor(potOf(from)?.remaining ?? 0),
  );
  const target = $derived(potOf(to));
  const crossing = $derived(
    fromOwner && target && fromOwner !== target.pot.owner
      ? { from: tabName(fromOwner), to: tabName(target.pot.owner) }
      : null,
  );
  const left = (row: BudgetPotMonth) =>
    row.remaining < -0.5
      ? `超過 ${money(-row.remaining)}`
      : `剩 ${money(row.remaining)}`;

  const nameOf = (id: string | null, tab: BudgetOwner | null) => {
    if (id === null)
      return tab ? `${tabName(tab)}還沒分配的錢` : "還沒分配的錢";
    const row = potOf(id);
    return row ? `${tabName(row.pot.owner)}・${row.pot.name}` : "其他項目";
  };

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const free = from.startsWith(FREE);
    const saved = await action.run(() =>
      createBudgetMove(api, {
        month: budget.month,
        fromPotId: free ? null : from,
        fromOwner: free ? (fromOwner ?? null) : null,
        toPotId: to,
        amount: Math.round(Number(amount)),
      }),
    );
    if (saved) onClose();
  }
</script>

<SheetDialog
  title="調撥預算"
  description={`只改 ${Number(budget.month.slice(5))} 月的預算，不會動到銀行的錢，隨時可以取消`}
  {onClose}
>
  <form class="grid gap-4" onsubmit={save}>
    <label class="text-sm font-medium"
      >從哪裡拿<Select required class="mt-1 text-base" bind:value={from}>
        <option value="" disabled>請選擇</option>
        {#each editableTabs as tab (tab.owner)}
          {@const rows = tab.rows.filter(
            (row) => row.remaining >= 1 && row.pot.id !== to,
          )}
          {#if rows.length || tab.free >= 1}
            <optgroup label={tabName(tab.owner)}>
              {#if tab.free >= 1}
                <option value={`${FREE}${tab.owner}`}
                  >還沒分配的錢（{money(tab.free)}）</option
                >
              {/if}
              {#each rows as row (row.pot.id)}
                <option value={row.pot.id}>{row.pot.name}（{left(row)}）</option
                >
              {/each}
            </optgroup>
          {/if}
        {/each}
      </Select></label
    >
    <label class="text-sm font-medium"
      >撥到哪一項<Select required class="mt-1 text-base" bind:value={to}>
        <option value="" disabled>請選擇</option>
        {#each editableTabs as tab (tab.owner)}
          {@const rows = tab.rows.filter((row) => row.pot.id !== from)}
          {#if rows.length}
            <optgroup label={tabName(tab.owner)}>
              {#each rows as row (row.pot.id)}
                <option value={row.pot.id}>{row.pot.name}（{left(row)}）</option
                >
              {/each}
            </optgroup>
          {/if}
        {/each}
      </Select></label
    >
    <label class="text-sm font-medium"
      >多少錢<Input
        required
        type="number"
        inputmode="numeric"
        min="1"
        max={from ? limit : undefined}
        class="mt-1 text-base"
        bind:value={amount}
      />{#if from}<span class="mt-1 block text-caption font-normal text-subtle"
          >最多 {money(limit)}</span
        >{:else if coming >= 1}<span
          class="mt-1 block text-caption font-normal text-subtle"
          >已經算進這個月還會扣的 {money(coming)}</span
        >{/if}</label
    >
    {#if crossing}
      <p class="rounded-lg bg-ink/5 px-3 py-2 text-caption">
        這裡只改預算。{crossing.from}帳戶的錢也要記得實際轉到{crossing.to}帳戶。
      </p>
    {/if}
    {#if action.error}
      <p role="alert" class="text-caption text-coral">{action.error}</p>
    {/if}
    <Button
      type="submit"
      variant="primary"
      disabled={action.busy || !from || !to || !(Number(amount) >= 1)}
      >調撥</Button
    >
  </form>
  {#if budget.moves.length}
    <h3 class="mt-6 text-sm font-semibold">這個月調撥過的</h3>
    <ul class="mt-1">
      {#each budget.moves as move (move.id)}
        <li
          class="flex items-center justify-between gap-3 border-b border-ink/10 py-2.5 text-sm"
        >
          <span class="min-w-0"
            >{nameOf(move.fromPotId, move.fromOwner)} → {nameOf(
              move.toPotId,
              null,
            )}
            <span class="block font-semibold tabular-nums"
              >{money(move.amount)}</span
            ></span
          >
          <button
            type="button"
            class="min-h-10 shrink-0 text-caption font-medium text-coral"
            disabled={action.busy}
            onclick={() => action.run(() => deleteBudgetMove(api, move.id))}
            >取消</button
          >
        </li>
      {/each}
    </ul>
  {/if}
</SheetDialog>
