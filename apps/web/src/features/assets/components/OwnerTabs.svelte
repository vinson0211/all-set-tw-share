<script lang="ts">
  import { useQueryClient } from "@tanstack/svelte-query";
  import type { BudgetOwner, BudgetOwnerTab } from "@taiwan-fin-hub/shared";
  import { createOwnerTab, renameOwnerTab } from "@/data/assets/owners";
  import type { ApiClient } from "@/shared/api/client";
  import Button from "@/shared/ui/Button.svelte";
  import TabsList from "@/shared/ui/TabsList.svelte";
  import TabsTrigger from "@/shared/ui/TabsTrigger.svelte";

  let {
    api,
    tabs,
    owner,
    label,
    onSelect,
  }: {
    api: ApiClient;
    tabs: BudgetOwnerTab[];
    owner: BudgetOwner;
    label: string;
    onSelect: (owner: BudgetOwner) => void;
  } = $props();

  const queryClient = useQueryClient();
  const showTabs = $derived(tabs.length > 1);
  let adding = $state(false);
  let renaming = $state(false);
  let name = $state("");
  let currentName = $state("");
  let shared = $state(false);
  let error = $state<string | null>(null);
  let pending = $state(false);

  async function refresh() {
    await queryClient.invalidateQueries();
  }

  async function add() {
    const next = name.trim();
    const current = currentName.trim();
    if (!next || (tabs.length === 1 && !current)) {
      error =
        tabs.length === 1 ? "請填目前分頁與新分頁的名稱。" : "請填分頁名稱。";
      return;
    }
    pending = true;
    error = null;
    try {
      if (tabs.length === 1) await renameOwnerTab(api, tabs[0]!.id, current);
      const created = await createOwnerTab(api, {
        name: next,
        kind: shared ? "shared" : "personal",
      });
      adding = false;
      name = "";
      currentName = "";
      shared = false;
      await refresh();
      onSelect(created.id);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "新增分頁失敗。";
    } finally {
      pending = false;
    }
  }

  async function rename() {
    const next = name.trim();
    if (!next) {
      error = "請填分頁名稱。";
      return;
    }
    pending = true;
    error = null;
    try {
      await renameOwnerTab(api, owner, next);
      renaming = false;
      name = "";
      await refresh();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "改名失敗。";
    } finally {
      pending = false;
    }
  }
</script>

<div class="grid gap-2">
  <div class="flex flex-wrap items-center gap-2">
    {#if showTabs}
      <TabsList
        aria-label={label}
        class="grid h-11 auto-cols-fr grid-flow-col gap-1 rounded-lg border-0 bg-ink/5 p-0.5"
      >
        {#each tabs as tab (tab.id)}
          <TabsTrigger
            class={`h-10 cursor-pointer rounded-md px-4 text-sm font-semibold shadow-none ${owner === tab.id ? "bg-steel-solid text-white" : "text-subtle hover:bg-ink/5 hover:text-ink"}`}
            active={owner === tab.id}
            onclick={() => onSelect(tab.id)}>{tab.name}</TabsTrigger
          >
        {/each}
      </TabsList>
      <Button
        variant="outline"
        onclick={() => {
          renaming = true;
          adding = false;
          name = tabs.find((tab) => tab.id === owner)?.name ?? "";
          error = null;
        }}>改名</Button
      >
    {/if}
    <Button
      variant="outline"
      onclick={() => {
        adding = true;
        renaming = false;
        name = "";
        currentName = "";
        error = null;
      }}>新增分頁</Button
    >
  </div>
  {#if adding || renaming}
    <form
      class="flex flex-wrap items-end gap-2"
      onsubmit={(event) => {
        event.preventDefault();
        void (adding ? add() : rename());
      }}
    >
      {#if adding && tabs.length === 1}
        <label class="grid gap-1 text-caption text-subtle">
          目前分頁名稱
          <input
            class="h-10 rounded-md border border-border bg-card px-3 text-sm text-ink"
            bind:value={currentName}
            maxlength="20"
          />
        </label>
      {/if}
      <label class="grid gap-1 text-caption text-subtle">
        {adding ? "新分頁名稱" : "分頁名稱"}
        <input
          class="h-10 rounded-md border border-border bg-card px-3 text-sm text-ink"
          bind:value={name}
          maxlength="20"
        />
      </label>
      {#if adding}
        <label class="flex h-10 items-center gap-2 text-sm text-ink">
          <input type="checkbox" bind:checked={shared} />
          共用分頁，接收其他分頁轉進來的錢
        </label>
      {/if}
      <Button type="submit" disabled={pending}
        >{adding ? "新增" : "儲存"}</Button
      >
      <Button
        type="button"
        variant="outline"
        onclick={() => {
          adding = false;
          renaming = false;
          error = null;
        }}>取消</Button
      >
    </form>
  {/if}
  {#if error}
    <p class="text-caption text-coral" role="alert">{error}</p>
  {/if}
</div>
