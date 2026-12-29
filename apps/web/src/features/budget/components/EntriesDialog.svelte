<script lang="ts">
  import {
    type BudgetCharge,
    type BudgetEntry,
    type BudgetPotMonth,
    chargeDay,
    chargeInterval,
    chargesLeft,
    monthlyCost,
    monthlyCosts,
    upcomingCharges,
    spendingKind,
  } from "@taiwan-fin-hub/shared";
  import { createQuery } from "@tanstack/svelte-query";
  import { exchangeRatesQuery } from "@/data/assets/queries";
  import { assignBudgetEntry } from "@/data/budget/queries";
  import type { ApiClient } from "@/shared/api/client";
  import { formatCurrency } from "@/shared/format/financial";
  import Button from "@/shared/ui/Button.svelte";
  import Checkbox from "@/shared/ui/Checkbox.svelte";
  import Input from "@/shared/ui/Input.svelte";
  import Select from "@/shared/ui/Select.svelte";
  import { createBudgetAction } from "../model/action.svelte";
  import { bucketLabels, ownerLabels } from "../model/labels";
  import SheetDialog from "@/shared/ui/SheetDialog.svelte";

  let {
    api,
    title,
    description = "",
    charges = [],
    left = null,
    month,
    today,
    entries,
    potId = null,
    pots,
    editable,
    category = null,
    onClose,
    onEditPot,
  }: {
    /** 雜支可以只看某一種花費；空字串是全部，null 是不提供篩選。 */
    category?: string | null;
    api: ApiClient;
    title: string;
    description?: string;
    /** 這個項目固定會扣的，列在明細前面。 */
    charges?: BudgetCharge[];
    /** 這個項目還剩多少，用來看夠不夠扣；沒有分配時為 null。 */
    left?: number | null;
    month: string;
    today: string;
    entries: BudgetEntry[];
    /** 目前所屬的項目；未歸類清單為 null。 */
    potId?: string | null;
    /** 可以改歸的項目。 */
    pots: BudgetPotMonth[];
    editable: boolean;
    onClose: () => void;
    onEditPot?: () => void;
  } = $props();
  const action = createBudgetAction();
  const chargesFrom = $derived(today > `${month}-01` ? today : `${month}-01`);
  const stillToPay = $derived(chargesLeft(charges, month, chargesFrom));
  // 只有美金的扣款才需要匯率；看不到匯率的人就不顯示平均。
  const rates = createQuery(() => ({
    ...exchangeRatesQuery(() => api),
    enabled: charges.some((charge) => charge.currency === "USD"),
  }));
  const usdRate = $derived(
    rates.data?.find((row) => row.currency === "USD")?.rateTwd ?? null,
  );
  const average = $derived(monthlyCosts(charges, usdRate));
  const price = (charge: BudgetCharge) =>
    charge.amount == null
      ? ""
      : formatCurrency(charge.amount, charge.currency ?? "TWD");
  // svelte-ignore state_referenced_locally
  let shownCategory = $state(category ?? "");
  const categories = $derived.by(() => {
    if (category === null) return [];
    const totals = new Map<string, number>();
    for (const entry of entries)
      totals.set(
        spendingKind(entry),
        (totals.get(spendingKind(entry)) ?? 0) + entry.amount,
      );
    return [...totals].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  });
  const shown = $derived(
    category === null
      ? entries
      : entries
          .filter(
            (entry) => !shownCategory || spendingKind(entry) === shownCategory,
          )
          .sort((a, b) => b.date.localeCompare(a.date)),
  );
  let selected = $state<string | null>(null);
  let choice = $state("");
  let remember = $state(true);
  let keyword = $state("");
  const groups = $derived.by(() => {
    const byLabel = new Map<string, BudgetPotMonth[]>();
    for (const row of pots) {
      const label = `${ownerLabels[row.pot.owner]}・${bucketLabels[row.pot.bucket]}`;
      byLabel.set(label, [...(byLabel.get(label) ?? []), row]);
    }
    return [...byLabel];
  });

  function open(entry: BudgetEntry) {
    if (selected === entry.id) {
      selected = null;
      return;
    }
    selected = entry.id;
    choice = potId ?? "";
    keyword = entry.keyword;
    remember = entry.keyword.length >= 2;
  }

  async function save(entry: BudgetEntry) {
    const text = keyword.trim();
    const isPot = choice !== "auto" && choice !== "ignore";
    const saved = await action.run(() =>
      assignBudgetEntry(api, {
        transactionId: entry.id,
        target: isPot ? { potId: choice } : (choice as "auto" | "ignore"),
        ...(isPot && remember && text.length >= 2 ? { keyword: text } : {}),
      }),
    );
    if (saved) selected = null;
  }
</script>

<SheetDialog {title} {description} {onClose}>
  {#if onEditPot}
    <button
      type="button"
      class="mb-1 min-h-10 text-sm font-medium text-steel"
      onclick={onEditPot}>編輯這個項目</button
    >
  {/if}
  {#if action.error}
    <p role="alert" class="mb-2 text-caption text-coral">{action.error}</p>
  {/if}
  {#if charges.length}
    <div class="flex items-baseline justify-between gap-3">
      <h3 class="text-sm font-semibold">接下來會扣</h3>
      {#if average && charges.length > 1}
        <span class="text-sm font-semibold tabular-nums"
          >平均每月約 {formatCurrency(Math.round(average.total))}</span
        >
      {/if}
    </div>
    {#if average && charges.length > 1 && average.fee >= 1}
      <p class="mt-1 text-right text-caption tabular-nums text-subtle">
        含國外手續費約 {formatCurrency(Math.round(average.fee))}
      </p>
    {/if}
    {#if stillToPay !== null && stillToPay > 0}
      <p
        class={`mt-1 text-caption ${left !== null && left < stillToPay ? "font-medium text-coral" : "text-subtle"}`}
      >
        這個月還會扣 {formatCurrency(stillToPay)}{left === null
          ? ""
          : left < stillToPay
            ? `，還剩 ${formatCurrency(Math.round(left))}，預算不夠扣`
            : `，還剩 ${formatCurrency(Math.round(left))}，預算夠扣`}。
      </p>
    {/if}
    <ul class="mt-2 border-t border-ink/10">
      {#each upcomingCharges(charges, chargesFrom) as charge, index (index)}
        {@const cost = monthlyCost(charge, usdRate)}
        <li
          class="flex items-start justify-between gap-3 border-b border-ink/10 py-2.5 text-sm"
        >
          <span class="min-w-0">
            <span class="block font-medium">{charge.name}</span>
            <span class="block text-caption tabular-nums text-subtle"
              >{chargeInterval(charge.everyMonths)}，下次 {charge.everyMonths ===
              12
                ? `${charge.next.slice(0, 4)}/`
                : ""}{chargeDay(charge.next)}</span
            >
            {#if charge.payment || charge.paidFrom}
              <span class="block text-caption text-subtle"
                >{charge.payment ?? `從 ${charge.paidFrom} 扣`}</span
              >
            {/if}
          </span>
          <span class="shrink-0 text-right tabular-nums">
            <span class="block font-semibold">{price(charge)}</span>
            {#if cost && (charge.everyMonths > 1 || charge.currency === "USD")}
              <span class="block text-caption text-subtle"
                >每月約 {formatCurrency(Math.round(cost.total))}</span
              >
            {/if}
          </span>
        </li>
      {/each}
    </ul>
    <h3 class="mb-2 mt-5 text-sm font-semibold">已經扣的</h3>
  {/if}
  {#if categories.length}
    <div class="mb-3 flex flex-wrap gap-2" role="group" aria-label="看哪一種">
      {#each ["", ...categories] as name (name)}
        <button
          type="button"
          aria-pressed={shownCategory === name}
          class={`h-9 rounded-md px-3 text-sm font-semibold ${shownCategory === name ? "bg-steel-solid text-white" : "bg-ink/5 text-subtle hover:text-ink"}`}
          onclick={() => (shownCategory = name)}>{name || "全部"}</button
        >
      {/each}
    </div>
    <p class="mb-2 flex justify-between text-sm">
      <span class="text-subtle">{shown.length} 筆</span>
      <span class="font-semibold tabular-nums"
        >{formatCurrency(
          Math.round(shown.reduce((sum, entry) => sum + entry.amount, 0)),
        )}</span
      >
    </p>
  {/if}
  <ul class="border-t border-ink/10">
    {#each shown as entry (entry.id)}
      <li class="border-b border-ink/10 py-3">
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0">
            <p class="truncate text-sm font-medium">{entry.title}</p>
            <p class="mt-0.5 text-caption text-subtle">
              {entry.date.slice(5).replace("-", "/")}　{categories.length
                ? `${spendingKind(entry)}　`
                : ""}{entry.accountName}
            </p>
          </div>
          <div class="shrink-0 text-right">
            <p class="text-sm font-semibold tabular-nums">
              {formatCurrency(Math.round(entry.amount))}
            </p>
            {#if editable}
              <button
                type="button"
                class="min-h-8 text-caption font-medium text-steel"
                aria-expanded={selected === entry.id}
                onclick={() => open(entry)}
                >{potId ? "改歸別項" : "歸類"}</button
              >
            {/if}
          </div>
        </div>
        {#if selected === entry.id}
          <div class="mt-2 grid gap-3 rounded-lg bg-ink/5 p-3">
            <label class="text-sm font-medium"
              >算在哪一項<Select class="mt-1 text-base" bind:value={choice}>
                <option value="" disabled>請選擇</option>
                {#each groups as [label, rows] (label)}
                  <optgroup {label}>
                    {#each rows as row (row.pot.id)}
                      <option value={row.pot.id}>{row.pot.name}</option>
                    {/each}
                  </optgroup>
                {/each}
                <optgroup label="其他">
                  <option value="ignore">不算進預算</option>
                  {#if potId}<option value="auto">交回自動判斷</option>{/if}
                </optgroup>
              </Select></label
            >
            {#if choice && choice !== "ignore" && choice !== "auto"}
              <div class="grid gap-2">
                <label class="flex items-center gap-2 text-sm"
                  ><Checkbox
                    checked={remember}
                    onchange={() => (remember = !remember)}
                  />以後明細有這些字，也算在這一項</label
                >
                {#if remember}
                  <Input
                    aria-label="辨認用的文字"
                    maxlength="40"
                    class="text-base"
                    bind:value={keyword}
                  />
                {/if}
              </div>
            {/if}
            <Button
              variant="primary"
              disabled={action.busy || !choice}
              onclick={() => save(entry)}>確定</Button
            >
          </div>
        {/if}
      </li>
    {:else}
      <li class="py-8 text-center text-caption text-subtle">
        {potId ? "這個月還沒有紀錄。" : "都歸類好了。"}
      </li>
    {/each}
  </ul>
</SheetDialog>
