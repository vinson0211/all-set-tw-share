<script module lang="ts">
  import {
    type BudgetOwner,
    shiftBudgetMonth,
    type BudgetPot,
    type BudgetPotInput,
    type BudgetPotMonth,
  } from "@taiwan-fin-hub/shared";

  type Mode = "water" | "flow" | "plan" | "review";
  // 切到其他頁再回來時，保留上次看的分頁與檢視。
  let last: { owner: BudgetOwner; view: "water" | "flow" } = {
    owner: "me",
    view: "water",
  };
</script>

<script lang="ts">
  import { ChevronLeft, ChevronRight } from "@lucide/svelte";
  import { createQuery } from "@tanstack/svelte-query";
  import { budgetQuery, createBudgetPots } from "@/data/budget/queries";
  import { messageFromError, type ApiClient } from "@/shared/api/client";
  import { todayStr } from "@/shared/format/financial";
  import Button from "@/shared/ui/Button.svelte";
  import EmptyState from "@/shared/ui/EmptyState.svelte";
  import TabsList from "@/shared/ui/TabsList.svelte";
  import TabsTrigger from "@/shared/ui/TabsTrigger.svelte";
  import AccountsDialog from "./components/AccountsDialog.svelte";
  import BudgetFlow from "./components/BudgetFlow.svelte";
  import BudgetPlan from "./components/BudgetPlan.svelte";
  import BudgetReview from "./components/BudgetReview.svelte";
  import BudgetWater from "./components/BudgetWater.svelte";
  import CardDialog from "./components/CardDialog.svelte";
  import CardForm from "./components/CardForm.svelte";
  import EntriesDialog from "./components/EntriesDialog.svelte";
  import MoveDialog from "./components/MoveDialog.svelte";
  import PotDialog from "./components/PotDialog.svelte";
  import { createBudgetAction } from "./model/action.svelte";
  import { buildCards, type CardView } from "./model/cards";
  import { ADVANCE_LABEL, DIRECT_ITEM, UNSORTED_ITEM } from "./model/flow";
  import { emptyPot, starterPotsFor } from "./model/labels";
  import OwnerTabs from "@/features/assets/components/OwnerTabs.svelte";

  let { api, openInsurance }: { api: ApiClient; openInsurance: () => void } =
    $props();

  let owner = $state<BudgetOwner>(last.owner);
  let mode = $state<Mode>(last.view);
  let month = $state(todayStr().slice(0, 7));
  const budget = createQuery(() => budgetQuery(() => api, month));
  const nextMonth = $derived(shiftBudgetMonth(month, 1));
  const nextBudget = createQuery(() => ({
    ...budgetQuery(() => api, nextMonth),
    // 這個月沒有分配時，水位拿下個月的金額來比；月底也要知道下個月排好了沒。
    enabled:
      mode === "review" ||
      (!!budget.data && budget.data.today.startsWith(month)),
  }));
  const tabs = $derived(budget.data?.tabs ?? []);
  const owners = $derived(tabs.map((tab) => tab.id));
  const shownOwner = $derived(
    owners.includes(owner) ? owner : (owners[0] ?? "me"),
  );
  const shownTab = $derived(tabs.find((tab) => tab.id === shownOwner));
  // 切換月份時畫面暫時保留上個月的資料；分配畫面不能把它存到新的月份。
  const current = $derived(budget.data?.month === month);
  const data = $derived(budget.data?.owners[shownOwner] ?? undefined);
  const nextData = $derived(
    nextBudget.data?.month === nextMonth
      ? (nextBudget.data.owners[shownOwner] ?? undefined)
      : undefined,
  );
  /** 流向畫的是每月的分配；這個月沒有分配而下個月排好了，就先看下個月的。 */
  const flowPlan = $derived(
    data?.planned
      ? { data, month: budget.data!.month }
      : nextData?.planned && budget.data?.today.startsWith(month)
        ? { data: nextData, month: nextMonth }
        : undefined,
  );
  /** 家用轉進哪個帳戶：看轉給家庭的項目，金額最大的那一筆為準。 */
  const familyHome = $derived.by(() => {
    const source =
      flowPlan?.month === nextMonth ? nextBudget.data : budget.data;
    const row = Object.values(source?.owners ?? {})
      .flatMap((entry) => entry?.pots ?? [])
      .filter((entry) => entry.pot.bucket === "family")
      .sort((a, b) => (b.allocated ?? 0) - (a.allocated ?? 0))[0];
    return (
      source?.accounts.find((entry) => entry.id === row?.pot.toAccountId)
        ?.name ??
      row?.pot.toLabel ??
      undefined
    );
  });
  const editable = $derived(data?.access === "edit");
  const cards = $derived(
    budget.data
      ? buildCards(budget.data, shownOwner)
      : { cards: [], bills: [] },
  );
  const ownerAccounts = $derived(
    (budget.data?.accounts ?? []).filter((row) => row.owner !== null),
  );
  // 可改歸的項目：自己能編輯的所有分頁。
  const assignable = $derived(
    owners
      .flatMap((key) => {
        const row = budget.data?.owners[key];
        return row?.access === "edit" ? row.pots : [];
      })
      .sort(
        (a, b) =>
          Number(b.pot.owner === shownOwner) -
          Number(a.pot.owner === shownOwner),
      ),
  );

  type OpenDialog =
    | { kind: "pot"; pot?: BudgetPot; draft: BudgetPotInput }
    | { kind: "entries"; potId: string; advances?: boolean; category?: string }
    | { kind: "unsorted" }
    | { kind: "unsorted-income" }
    | { kind: "move"; potId?: string }
    | { kind: "card"; cardId: string }
    | { kind: "card-form"; view?: CardView }
    | { kind: "accounts" };
  let dialog = $state<OpenDialog | null>(null);
  const close = () => (dialog = null);
  const potRow = (id: string) => data?.pots.find((row) => row.pot.id === id);

  function selectOwner(next: BudgetOwner) {
    owner = next;
    last.owner = next;
  }
  function selectView(next: "water" | "flow") {
    mode = next;
    last.view = next;
  }
  // 從分配或回顧返回時，回到原本在看的月份。
  let returnMonth: string | null = null;
  /** 手機的按鈕在頁尾，換畫面後要從頭開始看。 */
  const toTop = () => window.scrollTo({ top: 0 });
  function leave() {
    mode = last.view;
    if (returnMonth) month = returnMonth;
    returnMonth = null;
    toTop();
  }
  function finish(saved: string) {
    returnMonth = null;
    month = saved;
    mode = last.view;
    toTop();
  }
  /** 月底或這個月已分配時，直接排下個月；否則先排目前這個月。 */
  const planMonth = $derived.by(() => {
    const today = budget.data?.today ?? todayStr();
    const isCurrentMonth = today.startsWith(month);
    return data?.planned || (isCurrentMonth && Number(today.slice(8, 10)) >= 20)
      ? nextMonth
      : month;
  });
  function startPlan(target: string) {
    returnMonth = month;
    month = target;
    mode = "plan";
    toTop();
  }
  /** 20 號以前回顧上個月，之後回顧這個月。 */
  const reviewMonth = $derived.by(() => {
    const today = budget.data?.today ?? todayStr();
    return today.startsWith(month) && Number(today.slice(8, 10)) < 20
      ? shiftBudgetMonth(month, -1)
      : month;
  });
  function startReview() {
    returnMonth = month;
    month = reviewMonth;
    mode = "review";
    toTop();
  }
  const browsing = $derived(mode === "water" || mode === "flow");
  /** 月底了，下個月還沒分配。 */
  const nextUnplanned = $derived(
    !!budget.data &&
      budget.data.today.startsWith(month) &&
      Number(budget.data.today.slice(8, 10)) >= 20 &&
      editable &&
      // 這個月自己也沒分配時，頁面上已經有提醒了。
      data?.planned === true &&
      nextData?.planned === false,
  );
  const label = (value: string) => `${Number(value.slice(5))} 月`;
  const starter = createBudgetAction();
</script>

{#snippet views()}
  <TabsList
    aria-label="檢視方式"
    class="grid h-11 grid-cols-2 gap-1 rounded-lg border-0 bg-ink/5 p-0.5"
  >
    {#each [["water", "水位"], ["flow", "流向"]] as const as [key, text] (key)}
      <TabsTrigger
        class={`h-10 cursor-pointer rounded-md px-4 text-sm font-semibold shadow-none ${mode === key ? "bg-steel-solid text-white" : "text-subtle hover:bg-ink/5 hover:text-ink"}`}
        active={mode === key}
        onclick={() => selectView(key)}>{text}</TabsTrigger
      >
    {/each}
  </TabsList>
{/snippet}

{#snippet actions(size: string)}
  {#if data?.visible}
    <Button class={size} variant="outline" onclick={startReview}
      >回顧 {label(reviewMonth)}</Button
    >
  {/if}
  {#if editable && planMonth >= (budget.data?.today ?? "").slice(0, 7)}
    <Button class={size} variant="primary" onclick={() => startPlan(planMonth)}
      >分配 {label(planMonth)}</Button
    >
  {/if}
{/snippet}

<div class="min-w-0 pt-3 md:pt-0">
  <div
    class="flex flex-col gap-2 pb-5 md:gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between"
  >
    <div class="flex flex-col gap-3 md:flex-row md:items-center">
      <OwnerTabs
        {api}
        {tabs}
        owner={shownOwner}
        label="誰的預算"
        onSelect={selectOwner}
      />
      {#if browsing}<div class="max-md:hidden">{@render views()}</div>{/if}
    </div>
    <div class="flex items-center gap-2">
      <div class="-ml-2 flex items-center max-lg:mr-auto lg:ml-0">
        <button
          type="button"
          aria-label="上個月"
          class="flex size-10 items-center justify-center rounded-full hover:bg-ink/5"
          onclick={() => (month = shiftBudgetMonth(month, -1))}
          ><ChevronLeft class="size-4" /></button
        >
        <span
          class="min-w-24 whitespace-nowrap text-center text-sm font-semibold tabular-nums"
          aria-live="polite"
          >{mode === "plan"
            ? "分配 "
            : mode === "review"
              ? "回顧 "
              : ""}{month.slice(0, 4)} 年 {label(month)}</span
        >
        <button
          type="button"
          aria-label="下個月"
          class="flex size-10 items-center justify-center rounded-full hover:bg-ink/5"
          onclick={() => (month = nextMonth)}
          ><ChevronRight class="size-4" /></button
        >
      </div>
      {#if !browsing}
        {#if mode === "plan" && editable}
          <Button
            variant="outline"
            onclick={() => (dialog = { kind: "accounts" })}>設定帳戶</Button
          >
        {/if}
        <Button variant="outline" onclick={leave}>返回</Button>
      {:else}
        <!-- 手機把每天會看的切換留在上面，每月才用一次的按鈕移到頁尾。 -->
        <div class="md:hidden">{@render views()}</div>
        {#if data?.pots.length}
          <div class="flex gap-2 max-md:hidden">{@render actions("")}</div>
        {/if}
      {/if}
    </div>
  </div>

  {#if budget.isError && !budget.data}
    <EmptyState
      alert
      title="預算載入失敗"
      body={messageFromError(budget.error)}
    />
    <Button variant="outline" onclick={() => budget.refetch()}>再試一次</Button>
  {:else if !budget.data}
    <EmptyState title="載入預算中" body="正在整理這個月的交易。" />
  {:else if !data}
    <EmptyState title="沒有可以看的分頁" body="請對方在設定裡開放權限。" />
  {:else if data.pots.length === 0}
    <section class="py-10">
      <h2 class="text-base font-semibold">
        {tabs.length > 1
          ? `${shownTab?.name ?? ""}還沒有預算項目`
          : "還沒有預算項目"}
      </h2>
      <p class="mt-2 max-w-prose text-caption text-subtle">
        可以先帶入建議的項目，名稱和分類之後都能改；金額由你自己分配。
      </p>
      {#if starter.error}
        <p role="alert" class="mt-2 text-caption text-coral">{starter.error}</p>
      {/if}
      {#if editable}
        <div class="mt-4 flex flex-wrap gap-2">
          <Button
            variant="primary"
            disabled={starter.busy}
            onclick={() =>
              starter.run(() =>
                createBudgetPots(
                  api,
                  starterPotsFor(shownOwner, shownTab?.kind === "shared"),
                ),
              )}>帶入建議項目</Button
          >
          <Button
            variant="outline"
            onclick={() =>
              (dialog = { kind: "pot", draft: emptyPot(shownOwner, "daily") })}
            >自己新增</Button
          >
          <Button
            variant="outline"
            onclick={() => (dialog = { kind: "accounts" })}>設定帳戶</Button
          >
        </div>
      {/if}
    </section>
  {:else}
    <div
      class={current ? "" : "pointer-events-none opacity-60"}
      aria-busy={!current}
    >
      {#if mode === "plan"}
        {#key `${month}|${shownOwner}|${current}`}
          <BudgetPlan
            {api}
            {month}
            today={budget.data.today}
            {data}
            accounts={budget.data.accounts}
            {tabs}
            onSaved={() => finish(month)}
            onAddPot={(bucket) =>
              (dialog = { kind: "pot", draft: emptyPot(shownOwner, bucket) })}
            onEditPot={(pot) => (dialog = { kind: "pot", pot, draft: pot })}
            {openInsurance}
          />
        {/key}
      {:else if mode === "review"}
        {#key `${month}|${shownOwner}|${current}`}
          <BudgetReview
            {api}
            {month}
            {nextMonth}
            {data}
            connected={data.visible}
            next={nextData}
            onAddWish={() =>
              (dialog = { kind: "pot", draft: emptyPot(shownOwner, "saving") })}
            onOpenPot={(row) =>
              (dialog = { kind: "entries", potId: row.pot.id })}
            onSaved={() => finish(nextMonth)}
            {openInsurance}
          />
        {/key}
      {:else if mode === "flow"}
        <BudgetFlow
          {data}
          month={budget.data.month}
          today={budget.data.today}
          accounts={ownerAccounts}
          plan={flowPlan}
          home={familyHome}
          {tabs}
          onPlan={editable
            ? () => startPlan(flowPlan?.month ?? month)
            : undefined}
          onOpenPot={(potId) =>
            (dialog =
              potId === UNSORTED_ITEM
                ? { kind: "unsorted" }
                : {
                    kind: "entries",
                    potId: potId.replace(DIRECT_ITEM, ""),
                    advances: potId.startsWith(DIRECT_ITEM),
                  })}
        />
      {:else}
        <BudgetWater
          {api}
          {data}
          month={budget.data.month}
          today={budget.data.today}
          accounts={budget.data.accounts}
          settings={budget.data.settings}
          next={nextData}
          tabName={tabs.length > 1 ? shownTab?.name : undefined}
          onPlanNext={nextUnplanned ? () => startPlan(nextMonth) : undefined}
          onOpenPot={(row: BudgetPotMonth, category?: string) =>
            (dialog = { kind: "entries", potId: row.pot.id, category })}
          {cards}
          onOpenCard={(card: CardView) =>
            (dialog = { kind: "card", cardId: card.id })}
          onAddCard={() => (dialog = { kind: "card-form" })}
          onMove={(row?: BudgetPotMonth) =>
            (dialog = { kind: "move", potId: row?.pot.id })}
          onUnsorted={() => (dialog = { kind: "unsorted" })}
          onUnsortedIncome={() => (dialog = { kind: "unsorted-income" })}
          onPlan={() => startPlan(month)}
          {openInsurance}
        />
      {/if}
      {#if browsing}
        <div class="mt-8 grid grid-flow-col auto-cols-fr gap-3 md:hidden">
          {@render actions("h-11")}
        </div>
      {/if}
    </div>
  {/if}
</div>

{#if dialog && budget.data}
  {#if dialog.kind === "pot"}
    <PotDialog
      {api}
      accounts={budget.data.accounts}
      pot={dialog.pot}
      draft={dialog.draft}
      onClose={close}
    />
  {:else if dialog.kind === "entries"}
    {@const row = potRow(dialog.potId)}
    {#if row}
      <EntriesDialog
        {api}
        charges={row.pot.charges}
        left={data?.planned ? row.remaining : null}
        month={budget.data.month}
        today={budget.data.today}
        title={dialog.advances ? ADVANCE_LABEL : row.pot.name}
        description={`${label(budget.data.month)}的紀錄`}
        entries={dialog.advances
          ? row.entries.filter((entry) => !entry.transfer)
          : row.entries}
        potId={row.pot.id}
        category={row.pot.bucket === "daily" ? (dialog.category ?? "") : null}
        pots={assignable}
        editable={editable ?? false}
        onClose={close}
        onEditPot={editable
          ? () => (dialog = { kind: "pot", pot: row.pot, draft: row.pot })
          : undefined}
      />
    {/if}
  {:else if dialog.kind === "unsorted"}
    <EntriesDialog
      {api}
      month={budget.data.month}
      today={budget.data.today}
      title="還沒歸類的"
      description="消費會先從還能花的錢扣掉；轉帳不會，歸類後才算。"
      entries={data?.unsorted ?? []}
      pots={assignable.filter((row) => row.pot.bucket !== "income")}
      editable={editable ?? false}
      onClose={close}
    />
  {:else if dialog.kind === "unsorted-income"}
    <EntriesDialog
      {api}
      month={budget.data.month}
      today={budget.data.today}
      title="轉進來的錢"
      description="是收入就選收入項目；自己帳戶轉來的選「不算進預算」。"
      entries={data?.unsortedIncome ?? []}
      pots={assignable}
      editable={editable ?? false}
      onClose={close}
    />
  {:else if dialog.kind === "card"}
    {@const { cardId } = dialog}
    {@const view = cards.cards.find((row) => row.id === cardId)}
    {#if view}
      <CardDialog
        card={view}
        month={budget.data.month}
        onClose={close}
        onEdit={editable
          ? () => (dialog = { kind: "card-form", view })
          : undefined}
      />
    {/if}
  {:else if dialog.kind === "card-form"}
    {@const { view } = dialog}
    <CardForm
      {api}
      owner={shownOwner}
      accounts={budget.data.accounts.filter(
        (row) => row.owner === shownOwner && row.accountType === "credit",
      )}
      card={view?.card ?? undefined}
      draft={view && !view.card
        ? { name: view.name, accountId: view.id }
        : undefined}
      onClose={close}
    />
  {:else if dialog.kind === "move"}
    <MoveDialog
      {api}
      budget={budget.data}
      owner={shownOwner}
      potId={dialog.potId}
      onClose={close}
    />
  {:else}
    <AccountsDialog
      {api}
      accounts={budget.data.accounts}
      {tabs}
      onClose={close}
    />
  {/if}
{/if}
