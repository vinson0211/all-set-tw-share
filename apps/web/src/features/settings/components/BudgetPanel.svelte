<script lang="ts">
  import type {
    BudgetAccess,
    BudgetOwner,
    BudgetSettingsInput,
  } from "@taiwan-fin-hub/shared";
  import { createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { budgetQuery, saveBudgetSettings } from "@/data/budget/queries";
  import { messageFromError, type ApiClient } from "@/shared/api/client";
  import { queryKeys } from "@/shared/api/query-keys";
  import { todayStr } from "@/shared/format/financial";
  import Button from "@/shared/ui/Button.svelte";
  import Input from "@/shared/ui/Input.svelte";
  import Select from "@/shared/ui/Select.svelte";
  import Switch from "@/shared/ui/Switch.svelte";
  import TabsList from "@/shared/ui/TabsList.svelte";
  import TabsTrigger from "@/shared/ui/TabsTrigger.svelte";

  let { api, demoMode }: { api: ApiClient; demoMode: boolean } = $props();
  const queryClient = useQueryClient();
  const budget = createQuery(() =>
    budgetQuery(() => api, todayStr().slice(0, 7)),
  );
  const settings = $derived(budget.data?.settings);
  let busy = $state(false);
  let error = $state<string | null>(null);
  let email = $state<string | null>(null);
  const emailValue = $derived(email ?? settings?.partnerEmail ?? "");

  const levels: [BudgetAccess, string][] = [
    ["none", "看不到"],
    ["view", "可以看"],
    ["edit", "可以改"],
  ];
  const tabs = $derived(budget.data?.tabs ?? []);
  const partnerTab = $derived(settings?.partnerOwnerId ?? null);
  const pages = $derived(
    tabs.map((tab) => [
      tab.id,
      tab.name,
      tab.id === partnerTab ? "我對這頁" : "另一位使用者對這頁",
    ]) as [BudgetOwner, string, string][],
  );

  async function save(input: BudgetSettingsInput) {
    busy = true;
    error = null;
    try {
      await saveBudgetSettings(api, input);
      email = null;
      await queryClient.invalidateQueries({ queryKey: queryKeys.budget });
    } catch (cause) {
      error = messageFromError(cause);
    } finally {
      busy = false;
    }
  }
</script>

{#if settings}
  <div class="grid min-w-0 gap-4 lg:grid-cols-2">
    <section
      aria-label="花費提醒"
      class="min-w-0 rounded-xl border border-border bg-card p-5 shadow-xs"
    >
      <h3 class="text-base font-bold">花費提醒</h3>
      <div class="mt-3 grid gap-4">
        <label class="text-sm font-medium"
          >快用完時提醒<Select
            class="mt-1 text-base"
            disabled={busy || demoMode}
            bind:value={
              () => String(settings.warnPercent),
              (value) => void save({ warnPercent: Number(value) })
            }
          >
            {#each [10, 20, 30, 50] as percent (percent)}
              <option value={String(percent)}>剩不到 {percent}% 時</option>
            {/each}
            <option value="0">只在用完時</option>
          </Select></label
        >
        <div class="flex items-center justify-between gap-3">
          <div>
            <p class="text-sm font-medium">傳到手機</p>
            <p class="mt-0.5 text-caption text-subtle">
              同步後檢查，同一類一個月最多提醒兩次。
            </p>
          </div>
          <Switch
            aria-label="預算提醒傳到手機"
            disabled={busy || demoMode}
            bind:checked={
              () => settings.push, (value) => void save({ push: value })
            }
          />
        </div>
        <label class="text-sm font-medium"
          >花超過又沒有調撥<Select
            class="mt-1 text-base"
            disabled={busy || demoMode}
            bind:value={
              () => settings.overspend,
              (value) =>
                void save({
                  overspend: value === "reset" ? "reset" : "carry",
                })
            }
          >
            <option value="carry">下個月同一類先扣掉</option>
            <option value="reset">不影響下個月</option>
          </Select></label
        >
      </div>
    </section>

    <section
      aria-label="分頁權限"
      class="min-w-0 rounded-xl border border-border bg-card p-5 shadow-xs"
    >
      <h3 class="text-base font-bold">分頁權限</h3>
      <form
        class="mt-3"
        onsubmit={(event) => {
          event.preventDefault();
          void save({ partnerEmail: emailValue.trim() || null });
        }}
      >
        <label class="text-sm font-medium" for="budget-partner-email"
          >另一位使用者登入用的 email</label
        >
        <div class="mt-1 flex gap-2">
          <Input
            id="budget-partner-email"
            type="email"
            placeholder="還沒設定"
            class="text-base"
            disabled={busy || demoMode || budget.data?.viewer === "partner"}
            bind:value={() => emailValue, (value) => (email = String(value))}
          />
          <Button
            type="submit"
            variant="outline"
            disabled={busy ||
              demoMode ||
              emailValue.trim() === (settings.partnerEmail ?? "")}>儲存</Button
          >
        </div>
        <p class="mt-1 text-caption text-subtle">
          Cloudflare 的登入名單也要加這個 email，對方才進得來。
        </p>
      </form>
      {#if tabs.length > 1}
        <label class="mt-3 block text-sm font-medium"
          >另一位使用者的分頁<Select
            class="mt-1 text-base"
            disabled={busy || demoMode || budget.data?.viewer === "partner"}
            bind:value={
              () => settings.partnerOwnerId ?? "",
              (value) =>
                void save({ partnerOwnerId: value ? String(value) : null })
            }
          >
            <option value="">還沒指定</option>
            {#each tabs.filter((tab) => tab.id !== "me") as tab (tab.id)}
              <option value={tab.id}>{tab.name}</option>
            {/each}
          </Select></label
        >
      {/if}
      <ul class="mt-3">
        {#if tabs.length > 1}
          {#each pages as [owner, name, who] (owner)}
            {@const locked =
              budget.data?.viewer === "partner"
                ? owner !== partnerTab
                : owner === partnerTab && Boolean(settings.partnerEmail)}
            <li
              class="flex flex-wrap items-center justify-between gap-2 border-t border-border py-3"
            >
              <div>
                <p class="text-sm font-medium">{name}</p>
                <p class="text-caption text-subtle">
                  {who}{locked ? "，由對方設定" : ""}
                </p>
              </div>
              <TabsList
                aria-label={`${name}的權限`}
                class="h-9 gap-1 rounded-lg border-0 bg-ink/5 p-0.5"
              >
                {#each levels as [level, text] (level)}
                  <TabsTrigger
                    class={`h-8 rounded-md px-2.5 py-0.5 text-sm font-semibold shadow-none ${settings.access[owner] === level ? "bg-steel-solid text-white" : "text-subtle hover:bg-ink/5 hover:text-ink"}`}
                    active={settings.access[owner] === level}
                    disabled={busy || demoMode || locked}
                    onclick={() =>
                      void save({
                        access: { ...settings.access, [owner]: level },
                      })}>{text}</TabsTrigger
                  >
                {/each}
              </TabsList>
            </li>
          {/each}
        {/if}
        {#if budget.data?.viewer === "owner"}
          <li
            class="flex items-center justify-between gap-3 border-t border-border pt-3"
          >
            <div>
              <p class="text-sm font-medium">總覽、資產、活動等其他頁</p>
              <p class="text-caption text-subtle">
                開啟後另一位使用者看得到全部資產，但不能改。
              </p>
            </div>
            <Switch
              aria-label="另一位使用者可以看其他頁"
              disabled={busy || demoMode}
              bind:checked={
                () => settings.partnerOtherPages === "view",
                (value) =>
                  void save({ partnerOtherPages: value ? "view" : "none" })
              }
            />
          </li>
        {/if}
      </ul>
    </section>
    {#if error}
      <p role="alert" class="text-sm text-coral lg:col-span-2">{error}</p>
    {/if}
  </div>
{:else if budget.isError}
  <p role="alert" class="text-sm text-coral">預算設定載入失敗，請稍後再試。</p>
{:else}
  <p class="text-sm text-muted-foreground">載入預算設定中…</p>
{/if}
