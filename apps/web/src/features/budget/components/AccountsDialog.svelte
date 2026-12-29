<script lang="ts">
  import {
    type BudgetAccount,
    type BudgetOwner,
    type BudgetOwnerTab,
  } from "@taiwan-fin-hub/shared";
  import { saveBudgetAccounts } from "@/data/budget/queries";
  import type { ApiClient } from "@/shared/api/client";
  import Button from "@/shared/ui/Button.svelte";
  import Input from "@/shared/ui/Input.svelte";
  import Select from "@/shared/ui/Select.svelte";
  import { createBudgetAction } from "../model/action.svelte";
  import SheetDialog from "@/shared/ui/SheetDialog.svelte";

  let {
    api,
    accounts,
    onClose,
    tabs,
  }: {
    api: ApiClient;
    accounts: BudgetAccount[];
    tabs: BudgetOwnerTab[];
    onClose: () => void;
  } = $props();
  const action = createBudgetAction();
  // 開啟時才掛載，以目前設定建立表單。
  let rows = $state(
    // svelte-ignore state_referenced_locally
    accounts.map((account) => ({
      id: account.id,
      name: account.name,
      currency: account.currency,
      owner: (account.owner ?? "") as BudgetOwner | "",
      purpose: account.purpose ?? "",
    })),
  );

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const changed = rows.filter((row) => {
      const account = accounts.find((item) => item.id === row.id);
      return (
        (account?.owner ?? "") !== row.owner ||
        (account?.purpose ?? "") !== row.purpose.trim()
      );
    });
    if (changed.length === 0) return onClose();
    const saved = await action.run(() =>
      saveBudgetAccounts(
        api,
        changed.map((row) => ({
          accountId: row.id,
          owner: row.owner || null,
          purpose: row.owner ? row.purpose.trim() || null : null,
        })),
      ),
    );
    if (saved) onClose();
  }
</script>

<SheetDialog
  title="帳戶屬於誰"
  description="選好以後，那個帳戶的花費和收入就會算在對應的分頁。"
  {onClose}
>
  <form onsubmit={save}>
    <ul class="border-t border-ink/10">
      {#each rows as row (row.id)}
        <li
          class="grid grid-cols-[minmax(0,1fr)_6.5rem] items-center gap-x-3 gap-y-2 border-b border-ink/10 py-3"
        >
          <p class="truncate text-sm font-medium">
            {row.name}{row.currency === "TWD" ? "" : ` ${row.currency}`}
          </p>
          <Select aria-label={`${row.name}屬於誰`} bind:value={row.owner}>
            {#each tabs as tab (tab.id)}
              <option value={tab.id}>{tab.name}</option>
            {/each}
          </Select>
          {#if row.owner}
            <Input
              class="col-span-2"
              aria-label={`${row.name}的用途`}
              maxlength="40"
              placeholder="用途，例如：薪水、買股票"
              bind:value={row.purpose}
            />
          {/if}
        </li>
      {/each}
    </ul>
    {#if action.error}
      <p role="alert" class="mt-3 text-caption text-coral">{action.error}</p>
    {/if}
    <div class="mt-4 flex justify-end">
      <Button type="submit" variant="primary" disabled={action.busy}
        >儲存</Button
      >
    </div>
  </form>
</SheetDialog>
