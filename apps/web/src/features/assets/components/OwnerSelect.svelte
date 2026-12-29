<script lang="ts">
  import { useQueryClient } from "@tanstack/svelte-query";
  import type {
    AssetOwnerInput,
    BudgetOwner,
    BudgetOwnerTab,
    TrackedOnlyTarget,
  } from "@taiwan-fin-hub/shared";
  import type { ApiClient } from "@/shared/api/client";

  let {
    api,
    targets,
    owner,
    label,
    tabs,
  }: {
    api: ApiClient;
    targets: TrackedOnlyTarget[];
    owner: BudgetOwner | null;
    /** 帳戶名稱，讓螢幕報讀器分辨各個選單。 */
    label: string;
    tabs: BudgetOwnerTab[];
  } = $props();

  const queryClient = useQueryClient();
  let pending = $state<string | null>(null);
  let error = $state<string | null>(null);

  async function change(value: string) {
    pending = value;
    error = null;
    try {
      await api.put("/api/asset-owners", {
        targets,
        owner: value,
      } satisfies AssetOwnerInput);
      // 淨資產、走勢、收支、預算與同步報告都會改變，目前畫面用到的查詢一起更新。
      await queryClient.invalidateQueries();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "設定儲存失敗。";
    } finally {
      pending = null;
    }
  }
</script>

{#if tabs.length > 1}
  <div class="flex min-w-0 flex-wrap items-center justify-end gap-x-2">
    <select
      aria-label={`${label}是誰的`}
      class="h-9 cursor-pointer rounded-md border border-border bg-card px-2 text-caption text-subtle focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
      disabled={pending !== null}
      value={pending ?? owner ?? "me"}
      onchange={(event) => void change(event.currentTarget.value)}
    >
      {#each tabs as tab (tab.id)}
        <option value={tab.id}>{tab.name}</option>
      {/each}
    </select>
    {#if error}
      <p class="w-full text-caption text-coral" role="alert">{error}</p>
    {/if}
  </div>
{/if}
