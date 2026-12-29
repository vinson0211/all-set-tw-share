<script lang="ts">
  import {
    budgetLevel,
    shiftBudgetMonth,
    type BudgetAccount,
    type BudgetEntry,
    type BudgetOwnerMonth,
    type BudgetPotMonth,
    type BudgetSettings,
    chargesLeft,
    isReserve,
    buildChecklist,
    spendingKind,
    potProgress,
  } from "@taiwan-fin-hub/shared";
  import { ArrowLeftRight } from "@lucide/svelte";
  import { createQuery } from "@tanstack/svelte-query";
  import { exchangeRatesQuery } from "@/data/assets/queries";
  import type { ApiClient } from "@/shared/api/client";
  import { formatCurrency } from "@/shared/format/financial";
  import { spendingIcon } from "../model/spending-icon";
  import type { CardBill, CardView } from "../model/cards";
  import FixedChecklist from "./FixedChecklist.svelte";
  import Button from "@/shared/ui/Button.svelte";
  import CardSection from "./CardSection.svelte";
  import DailyLevel from "./DailyLevel.svelte";
  import WaterSurface from "./WaterSurface.svelte";

  let {
    api,
    data,
    month,
    today,
    accounts,
    cards,
    settings,
    next,
    tabName,
    onPlanNext,
    onOpenPot,
    onOpenCard,
    onAddCard,
    onMove,
    onUnsorted,
    onUnsortedIncome,
    onPlan,
    openInsurance,
  }: {
    api: ApiClient;
    data: BudgetOwnerMonth;
    month: string;
    today: string;
    accounts: BudgetAccount[];
    cards: { cards: CardView[]; bills: CardBill[] };
    settings: BudgetSettings;
    /** 下個月的資料；這個月沒有分配時拿它的金額來比。 */
    next?: BudgetOwnerMonth;
    /** 這個分頁的名稱；只有一個分頁時畫面不顯示。 */
    tabName?: string;
    /** 月底而且下個月還沒分配時才有。 */
    onPlanNext?: () => void;
    onOpenPot: (row: BudgetPotMonth, category?: string) => void;
    onOpenCard: (card: CardView) => void;
    onAddCard: () => void;
    onMove: (row?: BudgetPotMonth) => void;
    onUnsorted: () => void;
    onUnsortedIncome: () => void;
    onPlan: () => void;
    openInsurance?: () => void;
  } = $props();
  const money = (value: number) => formatCurrency(Math.round(value));
  const editable = $derived(data.access === "edit");
  const isCurrent = $derived(today.startsWith(month));
  const isPast = $derived(month < today.slice(0, 7));
  const isFuture = $derived(month > today.slice(0, 7));
  const buckets = true;
  /** 沒有設定分類、也沒有錢的項目是空的，不用列。 */
  const daily = $derived(
    data.pots.filter(
      (row) =>
        row.pot.bucket === "daily" &&
        (row.pot.categoryIds.length > 0 ||
          row.pot.keywords.length > 0 ||
          [row.allocated, row.ready, row.used].some((value) =>
            Math.round(value ?? 0),
          )),
    ),
  );
  /** 日常只有一整桶時，花費照種類看。 */
  const single = $derived(buckets && daily.length === 1 ? daily[0] : undefined);
  const reference = $derived.by(() => {
    if (data.planned || isPast || !next?.planned || daily.length === 0)
      return null;
    const amount = next.dailyReady;
    return amount ? { month: shiftBudgetMonth(month, 1), amount } : null;
  });
  const alerts = $derived(
    data.planned && !isPast
      ? data.pots
          .map((row) => ({
            row,
            level: budgetLevel(row, settings),
            /** 這個月接下來還會扣的，例如還沒扣的訂閱。 */
            coming: chargesLeft(row.pot.charges, month, chargesFrom!) ?? 0,
          }))
          .filter(
            ({ row, level, coming }) =>
              (isReserve(row.pot.charges) &&
                Math.round(row.remaining) < coming) ||
              (level !== "ok" &&
                // 好幾個籃子時只是記錄花在哪裡，超過與否看上面的總水位。
                ((row.pot.bucket === "daily" && !!single) ||
                  // 固定支出剛好扣完是正常的，超過才提醒。
                  (row.pot.bucket === "fixed" &&
                    Math.round(row.remaining) < 0))),
          )
      : [],
  );
  /** 日子過了還沒轉、還沒扣的。 */
  const late = $derived(
    data.pots.filter(
      (row) =>
        row.pot.bucket !== "income" &&
        // 帳戶沒接上就看不到，不能說還沒付。
        data.visible &&
        potProgress(row, { planned: data.planned, month, today }).late,
    ),
  );
  const carried = $derived(daily.reduce((sum, row) => sum + row.carried, 0));

  const chargesFrom = $derived(
    isPast ? null : isCurrent ? today : `${month}-01`,
  );
  /**
   * 錢花到哪裡去；水桶的高度是占已花的比例。
   * 日常分成好幾個籃子又有分配時，改成每個籃子還剩多少。
   */
  const spending = $derived.by(() => {
    const kinds = new Map<string, BudgetEntry[]>();
    for (const entry of single?.entries ?? []) {
      const kind = spendingKind(entry);
      kinds.set(kind, [...(kinds.get(kind) ?? []), entry]);
    }
    const rows = single
      ? [...kinds].map(([name, entries]) => ({
          id: name,
          name,
          amount: entries.reduce((sum, entry) => sum + entry.amount, 0),
          entries,
          left: null as number | null,
          ready: 0,
          onclick: () => onOpenPot(single, name),
        }))
      : daily.map((row) => ({
          id: row.pot.id,
          name: row.pot.name,
          amount: row.used,
          entries: row.entries,
          left: data.planned ? row.remaining : null,
          ready: row.ready,
          onclick: () => onOpenPot(row),
        }));
    if (data.unsortedSpend >= 1)
      rows.push({
        id: "unsorted",
        name: "還沒歸類",
        amount: data.unsortedSpend,
        entries: data.unsorted,
        left: null,
        ready: 0,
        onclick: onUnsorted,
      });
    return rows
      .filter((row) => Math.round(row.amount) > 0 || row.ready > 0)
      .sort((a, b) =>
        data.planned && !single ? b.ready - a.ready : b.amount - a.amount,
      );
  });
  const spent = $derived(spending.reduce((sum, row) => sum + row.amount, 0));

  // 只有美金的扣款才需要匯率。
  const rates = createQuery(() => ({
    ...exchangeRatesQuery(() => api),
    enabled: data.pots.some((row) =>
      row.pot.charges.some((charge) => charge.currency === "USD"),
    ),
  }));
  const blocks = $derived(
    buckets
      ? buildChecklist(data.pots, {
          month,
          today,
          connected: data.visible,
          usdRate:
            rates.data?.find((row) => row.currency === "USD")?.rateTwd ?? null,
        })
      : [],
  );
  const ownAccounts = $derived(
    accounts.filter((account) => account.owner === data.owner),
  );
  /** 還沒分配或不夠的錢。 */
  const free = $derived(data.unassigned);
  /** 籃子下面的位置窄，不重複寫幣別。 */
  const plain = (value: number) => money(value).replace("NT$", "");
  const section = "min-w-0 border-t border-ink/10 pt-5";
  const noticeClass =
    "min-h-11 text-left text-sm font-medium text-steel max-md:w-full max-md:rounded-lg max-md:border max-md:border-ink/10 max-md:bg-card max-md:px-4";
</script>

{#if !data.planned && !isPast && !reference}
  <div
    class="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-ink/10 bg-card px-4 py-3"
  >
    <p class="text-sm font-medium">
      {Number(month.slice(5))} 月還沒分配{isCurrent && daily.length
        ? "，下面先列出實際花費"
        : ""}。
    </p>
    {#if editable}
      <button
        type="button"
        class="min-h-8 text-sm font-semibold text-steel"
        onclick={onPlan}>開始分配</button
      >
    {/if}
  </div>
{/if}

{#if !data.visible && !(isFuture && ownAccounts.length)}
  <p class="mb-5 text-sm text-subtle">
    {tabName ? `${tabName}的` : ""}帳戶{ownAccounts.length === 0
      ? "還沒接上"
      : "這個月沒有紀錄"}，只看得到從你的帳戶付的錢。
  </p>
{/if}

{#if daily.length > 0}
  <DailyLevel
    {data}
    name={single?.pot.name ?? "日常"}
    {month}
    {today}
    {isCurrent}
    {reference}
    {carried}
    connected={data.visible || (data.planned && ownAccounts.length > 0)}
    warnPercent={settings.warnPercent}
    steady={buckets}
  />
{:else}
  <section aria-label="這個月進來的錢">
    <h2 class="text-base font-semibold">這個月進來的錢</h2>
    <p
      class="mt-1 text-4xl font-medium tracking-tight tabular-nums md:mt-2 md:text-5xl"
    >
      {money(data.income.received + data.income.other)}
    </p>
    <p
      class="mt-2 flex flex-wrap gap-x-4 text-caption tabular-nums text-subtle"
    >
      {#if data.income.expected > 0}<span
          >預計 {money(data.income.expected)}</span
        >{/if}
    </p>
  </section>
{/if}

{#if alerts.length || late.length}
  <div class="mt-5 grid gap-3">
    {#each late as row (row.pot.id)}
      <button
        type="button"
        class="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-left"
        onclick={() => onOpenPot(row)}
      >
        <span class="text-sm font-medium"
          >{row.pot.name}
          {money((row.allocated ?? 0) + row.moved)} 過了日子還沒{row.pot
            .bucket === "fixed" &&
          !row.pot.toLabel &&
          !row.pot.toAccountId
            ? "扣"
            : "轉"}</span
        >
        <span class="shrink-0 text-sm font-semibold text-steel">看一下</span>
      </button>
    {/each}
    {#each alerts as { row, level, coming } (row.pot.id)}
      <div
        role="status"
        class="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 py-1.5 pl-4 pr-2"
      >
        <p class="min-w-0 text-sm font-medium">
          {row.remaining >= 0 && coming > row.remaining
            ? `${row.pot.name}剩 ${money(row.remaining)}，還會扣 ${money(coming)}，不夠 ${money(coming - row.remaining)}`
            : level === "low"
              ? `${row.pot.name}只剩 ${money(row.remaining)}`
              : row.remaining < 0
                ? `${row.pot.name}超過 ${money(-row.remaining)}${coming ? `，到月底會超過 ${money(coming - row.remaining)}` : ""}${single ? "" : "，已算進去"}`
                : `${row.pot.name}用完了`}
        </p>
        <span class="flex shrink-0 text-sm font-semibold text-steel">
          <button
            type="button"
            class="min-h-10 px-2"
            onclick={() => onOpenPot(row)}>看明細</button
          >
          {#if editable}
            <button
              type="button"
              class="min-h-10 px-2"
              onclick={() => onMove(row)}>調撥</button
            >
          {/if}
        </span>
      </div>
    {/each}
  </div>
{/if}

{#if data.unsorted.length || data.unsortedIncome.length || onPlanNext}
  <div class="mt-5 flex flex-wrap gap-x-5 gap-y-2">
    {#if onPlanNext}
      <button type="button" class={noticeClass} onclick={onPlanNext}
        >{Number(shiftBudgetMonth(month, 1).slice(5))} 月還沒分配，現在分配 ›</button
      >
    {/if}
    {#if data.unsorted.length}
      <button type="button" class={noticeClass} onclick={onUnsorted}
        >{data.unsorted.length} 筆還沒歸類{data.unsortedSpend >= 1
          ? `，其中消費 ${money(data.unsortedSpend)} 已先扣掉`
          : ""} ›</button
      >
    {/if}
    {#if data.unsortedIncome.length}
      <button type="button" class={noticeClass} onclick={onUnsortedIncome}
        >{data.unsortedIncome.length} 筆轉進來的錢要確認 ›</button
      >
    {/if}
  </div>
{/if}

{#if data.planned && Math.abs(Math.round(free)) >= 1}
  <section aria-label={free < 0 ? "收入不夠" : "還沒分配"} class="mt-6">
    <p class="text-caption text-subtle">
      {free < 0 ? "收入不夠" : "還沒分配"}
    </p>
    <p
      class={`mt-1 text-xl font-semibold tabular-nums ${free < 0 ? "text-coral" : ""}`}
    >
      {money(Math.abs(free))}
    </p>
    {#if editable}
      <button
        type="button"
        class="mt-1 min-h-8 text-caption font-medium text-steel"
        onclick={onPlan}>調整分配</button
      >
    {/if}
  </section>
{/if}

{#snippet spendingSection(title: string)}
  <section class={section} aria-label={title}>
    <div class="flex min-h-8 items-center justify-between gap-3">
      <h2 class="text-base font-semibold">{title}</h2>
      {#if editable && data.planned && !isPast}
        <button
          type="button"
          class="inline-flex min-h-8 items-center gap-1.5 text-caption font-medium text-steel"
          onclick={() => onMove()}
          ><ArrowLeftRight class="size-4" />調撥預算</button
        >
      {/if}
    </div>
    {#if spending.length}
      <!-- 水只代表還剩的錢；花掉的用底色推出來的顏色、沒有波浪，才不會看成另一種水。 -->
      <div
        class={`buckets mt-4 grid items-start gap-x-3 gap-y-5 ${spending.length < 3 || spending.length === 4 ? "grid-cols-2" : "grid-cols-3"} ${spending.length < 3 || (!single && data.planned) ? "" : "md:grid-cols-[repeat(auto-fill,minmax(6.25rem,1fr))]"}`}
      >
        {#each spending as row (row.id)}
          {@const Icon = spendingIcon(row.name)}
          {@const largest = Math.max(
            0,
            ...row.entries.map((entry) => entry.amount),
          )}
          <button
            type="button"
            class="group min-w-0 rounded-lg text-left transition duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring motion-safe:hover:-translate-y-1"
            onclick={row.onclick}
          >
            <span class="flex items-center gap-1.5">
              <Icon
                class="size-4 shrink-0 text-spent-ink transition-transform duration-200 motion-safe:group-hover:scale-125"
                aria-hidden="true"
              />
              <span class="truncate text-sm font-medium">{row.name}</span>
            </span>
            <span
              aria-hidden="true"
              class="relative mt-2 block h-24 overflow-hidden rounded-lg border border-ink/15 bg-card transition duration-200 group-hover:border-spent-ink/50 group-hover:shadow-md md:h-44"
            >
              {#if row.left === null}
                <span
                  class="absolute inset-x-0 bottom-0 bg-spent transition-colors duration-200 group-hover:bg-spent-deep group-focus-visible:bg-spent-deep"
                  style:height={`max(4%, ${Math.min(100, (row.amount / spent) * 100)}%)`}
                ></span>
              {:else if row.left > 0}
                <span
                  class="absolute inset-x-0 bottom-0 text-steel"
                  style:height={`max(4%, ${Math.min(100, (row.left / row.ready) * 100)}%)`}
                >
                  <span class="absolute inset-0 opacity-75">
                    <WaterSurface edge="top" />
                  </span>
                </span>
              {/if}
              <!-- 游標移上去才出現；觸控直接點開看明細。 -->
              {#if row.entries.length}
                <span
                  class="absolute inset-0 flex flex-col items-center justify-center text-caption tabular-nums opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
                >
                  <span class="text-base font-semibold"
                    >{row.entries.length} 筆</span
                  >
                  {#if row.entries.length > 1}
                    <span class="mt-1 max-md:hidden">最大一筆</span>
                    <span class="font-medium">{money(largest)}</span>
                  {/if}
                </span>
              {/if}
            </span>
            {#if row.left === null}
              <span
                class="mt-2 block text-base font-semibold tabular-nums lg:text-lg"
                >{money(row.amount)}</span
              >
              <span class="mt-0.5 block text-caption tabular-nums text-subtle"
                >占已花 {Math.round((row.amount / spent) * 100)}%</span
              >
            {:else}
              <span
                class={`mt-2 block text-base font-semibold tabular-nums lg:text-lg ${row.left < 0 ? "text-subtle" : ""}`}
                >{row.left < 0 ? "超過" : "剩"}
                {money(Math.abs(row.left))}</span
              >
              <span class="mt-0.5 block text-caption tabular-nums text-subtle"
                >已花 {plain(row.amount)}／{plain(row.ready)}</span
              >
            {/if}
          </button>
        {/each}
      </div>
      {#if single?.entries.length}
        <Button
          class="mt-5 h-11 w-full"
          variant="outline"
          onclick={() => onOpenPot(single)}>看更多{single.pot.name}明細</Button
        >
      {/if}
    {:else}
      <p class="mt-3 text-caption text-subtle">
        {!data.visible
          ? "看不到花在哪裡。"
          : isPast
            ? "這個月沒有花費。"
            : "這個月還沒有花費。"}
      </p>
    {/if}
  </section>
{/snippet}

<div class="mt-7 grid min-w-0 gap-x-8 gap-y-7 md:grid-cols-2">
  {#if buckets}
    <div class="grid min-w-0 content-start gap-y-7">
      {#if daily.length}
        {@render spendingSection(
          !single && data.planned
            ? "各籃子還剩多少"
            : `${single?.pot.name ?? "日常"}花在哪裡`,
        )}
      {/if}
      {#if cards.cards.length || (data.owner === "me" && editable)}
        <CardSection
          {...cards}
          {month}
          {editable}
          onOpen={onOpenCard}
          onAdd={onAddCard}
        />
      {/if}
    </div>
    <div class="grid min-w-0 content-start gap-y-7">
      {#if blocks.length}
        <FixedChecklist
          {blocks}
          {month}
          planned={data.planned}
          connected={data.visible}
          {onOpenPot}
          {openInsurance}
        />
      {/if}
    </div>
  {/if}
</div>

<style>
  /* 指到其中一桶時，其他桶退淡。 */
  @media (hover: hover) {
    .buckets:has(> button:hover) > button:not(:hover) {
      opacity: 0.55;
    }
  }
</style>
