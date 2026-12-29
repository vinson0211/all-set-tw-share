<script lang="ts">
  import {
    BUDGET_CHARGE_INTERVALS,
    type BudgetAccount,
    type BudgetCharge,
    type BudgetPot,
    type BudgetPotInput,
    chargeInterval,
  } from "@taiwan-fin-hub/shared";
  import { X } from "@lucide/svelte";
  import { createQuery } from "@tanstack/svelte-query";
  import {
    createBudgetPots,
    deleteBudgetPot,
    updateBudgetPot,
  } from "@/data/budget/queries";
  import { classificationCategoriesQuery } from "@/data/classification/queries";
  import type { ApiClient } from "@/shared/api/client";
  import { todayStr } from "@/shared/format/financial";
  import Button from "@/shared/ui/Button.svelte";
  import Checkbox from "@/shared/ui/Checkbox.svelte";
  import Input from "@/shared/ui/Input.svelte";
  import Select from "@/shared/ui/Select.svelte";
  import { createBudgetAction } from "../model/action.svelte";
  import { bucketLabels, bucketsFor, potInput } from "../model/labels";
  import SheetDialog from "@/shared/ui/SheetDialog.svelte";

  let {
    api,
    accounts,
    pot,
    draft,
    onClose,
  }: {
    api: ApiClient;
    accounts: BudgetAccount[];
    /** 編輯既有項目；新增時只給 draft。 */
    pot?: BudgetPot;
    draft: BudgetPotInput;
    onClose: () => void;
  } = $props();

  // 開啟時才掛載，因此以初始值建立表單。
  // svelte-ignore state_referenced_locally
  const initial = pot ? potInput(pot) : draft;
  let name = $state(initial.name);
  let bucket = $state(initial.bucket);
  let accountId = $state(initial.accountId ?? "");
  const OUTSIDE = "outside";
  let destination = $state(
    initial.toAccountId ?? (initial.toLabel ? OUTSIDE : ""),
  );
  let toLabel = $state(initial.toLabel ?? "");
  let day = $state<string | number>(initial.dayOfMonth ?? "");
  let target = $state<string | number>(initial.target ?? "");
  let categoryIds = $state([...initial.categoryIds]);
  let keywords = $state(initial.keywords.join("、"));
  let charges = $state(
    initial.charges.map((charge) => ({
      ...charge,
      amount: (charge.amount ?? "") as string | number,
      currency: charge.currency ?? "TWD",
      paidFrom: charge.paidFrom ?? "",
      payment: charge.payment ?? "",
      foreignFee: charge.foreignFee ?? false,
    })),
  );
  let confirming = $state(false);
  const action = createBudgetAction();
  const categories = createQuery(() =>
    classificationCategoriesQuery(() => api),
  );

  const deposits = $derived(
    accounts.filter((row) => row.accountType !== "credit"),
  );
  const movable = $derived(
    bucket === "fixed" || bucket === "saving" || bucket === "family",
  );
  const selectable = $derived(
    (categories.data ?? []).filter((row) => row.id !== "transfer"),
  );

  function toggleCategory(id: string) {
    categoryIds = categoryIds.includes(id)
      ? categoryIds.filter((value) => value !== id)
      : [...categoryIds, id];
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const input: BudgetPotInput = {
      owner: initial.owner,
      bucket,
      name: name.trim(),
      accountId: accountId || null,
      toAccountId:
        movable && destination && destination !== OUTSIDE ? destination : null,
      toLabel:
        movable && destination === OUTSIDE ? toLabel.trim() || null : null,
      dayOfMonth: day === "" || day == null ? null : Number(day),
      target:
        bucket !== "saving" || target === "" || target == null
          ? null
          : Number(target),
      categoryIds,
      keywords: [
        ...new Set(
          keywords
            .split(/[、,，\n]/)
            .map((value) => value.trim())
            .filter((value) => value.length >= 2),
        ),
      ],
      charges:
        bucket === "fixed"
          ? charges.map((charge) => ({
              ...charge,
              name: charge.name.trim(),
              amount:
                charge.amount === "" || charge.amount == null
                  ? null
                  : Number(charge.amount),
              paidFrom: charge.paidFrom.trim() || null,
              payment: charge.payment.trim() || null,
            }))
          : [],
    };
    const saved = await action.run(() =>
      pot
        ? updateBudgetPot(api, pot.id, input)
        : createBudgetPots(api, [input]),
    );
    if (saved) onClose();
  }

  async function remove() {
    if (!pot) return;
    if (await action.run(() => deleteBudgetPot(api, pot.id))) onClose();
  }
</script>

<SheetDialog title={pot ? `編輯${pot.name}` : "新增項目"} {onClose}>
  <form class="grid gap-4" onsubmit={save}>
    <div class="grid grid-cols-2 gap-3">
      <label class="text-sm font-medium"
        >名稱<Input
          required
          maxlength="30"
          class="mt-1 text-base"
          bind:value={name}
        /></label
      >
      <label class="text-sm font-medium"
        >種類<Select
          class="mt-1 text-base"
          bind:value={
            () => bucket, (value) => (bucket = value as typeof bucket)
          }
        >
          {#each bucketsFor(initial.owner) as option (option)}
            <option value={option}>{bucketLabels[option]}</option>
          {/each}
        </Select></label
      >
      <label class="text-sm font-medium"
        >{bucket === "income" ? "進到哪個帳戶" : "從哪個帳戶出"}<Select
          class="mt-1 text-base"
          bind:value={accountId}
        >
          <option value="">不指定</option>
          {#each deposits as account (account.id)}
            <option value={account.id}>{account.name}</option>
          {/each}
        </Select></label
      >
      {#if bucket !== "daily"}
        <label class="text-sm font-medium"
          >{bucket === "income" ? "每月幾號進來" : "每月幾號扣款"}<Input
            type="number"
            inputmode="numeric"
            min="1"
            max="31"
            placeholder="不固定"
            class="mt-1 text-base"
            bind:value={day}
          /></label
        >
      {/if}
      {#if movable}
        <label class="col-span-2 text-sm font-medium"
          >發薪後要轉去哪裡<Select
            class="mt-1 text-base"
            bind:value={destination}
          >
            <option value="">不用轉，留在原帳戶</option>
            {#each deposits.filter((row) => row.id !== accountId) as account (account.id)}
              <option value={account.id}>{account.name}</option>
            {/each}
            <option value={OUTSIDE}>別人，或沒有接上的帳戶</option>
          </Select></label
        >
        {#if destination === OUTSIDE}
          <label class="col-span-2 text-sm font-medium"
            >對方名稱<Input
              required
              maxlength="30"
              placeholder="例如：爸媽、國泰 1234"
              class="mt-1 text-base"
              bind:value={toLabel}
            /></label
          >
        {/if}
      {/if}
      {#if bucket === "saving"}
        <label class="col-span-2 text-sm font-medium"
          >目標金額<Input
            type="number"
            inputmode="numeric"
            min="1"
            placeholder="沒有目標可以留空"
            class="mt-1 text-base"
            bind:value={target}
          /></label
        >
      {/if}
    </div>

    {#if bucket === "fixed"}
      <fieldset>
        <legend class="text-sm font-medium">固定會扣的</legend>
        <p class="mt-1 text-caption text-subtle">
          填任何一次的扣款日，之後的日期會自動推算。
        </p>
        <ul>
          {#each charges as charge, index (charge)}
            <li
              class="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_2.5rem] gap-2 border-b border-ink/10 py-3"
            >
              <Input
                required
                maxlength="30"
                aria-label="扣款名稱"
                placeholder="名稱"
                class="text-base"
                bind:value={charge.name}
              />
              <Input
                required
                type="date"
                aria-label="扣款日"
                class="text-base"
                bind:value={charge.date}
              />
              <button
                type="button"
                aria-label={`移除${charge.name || "這一筆"}`}
                class="flex size-10 items-center justify-center rounded-full text-subtle hover:bg-ink/5"
                onclick={() => charges.splice(index, 1)}
                ><X class="size-4" /></button
              >
              <Select
                aria-label="多久扣一次"
                class="text-base"
                bind:value={
                  () => String(charge.everyMonths),
                  (value) =>
                    (charge.everyMonths = Number(
                      value,
                    ) as BudgetCharge["everyMonths"])
                }
              >
                {#each BUDGET_CHARGE_INTERVALS as interval (interval)}
                  <option value={String(interval)}
                    >{chargeInterval(interval)}</option
                  >
                {/each}
              </Select>
              <div class="flex gap-2">
                <Input
                  type="number"
                  inputmode="decimal"
                  min="0.01"
                  step="0.01"
                  aria-label="每次金額"
                  placeholder="金額"
                  class="min-w-0 flex-1 text-base"
                  bind:value={charge.amount}
                />
                <Select
                  aria-label="幣別"
                  class="w-20 shrink-0 text-base"
                  bind:value={
                    () => charge.currency,
                    (value) => (charge.currency = value as "TWD" | "USD")
                  }
                >
                  <option value="TWD">台幣</option>
                  <option value="USD">美金</option>
                </Select>
              </div>
              <Input
                maxlength="40"
                aria-label="怎麼扣"
                placeholder="怎麼扣，例如 Apple，玉山 1234"
                class="col-span-2 text-base"
                bind:value={charge.payment}
              />
              <label class="col-span-2 flex items-center gap-2 text-sm"
                ><Checkbox
                  checked={charge.foreignFee}
                  onchange={() => (charge.foreignFee = !charge.foreignFee)}
                />另收國外手續費 1.5%</label
              >
              <Input
                maxlength="30"
                aria-label="從別的帳戶付"
                placeholder="從別的帳戶付才填，例如 Chase"
                class="col-span-2 text-base"
                bind:value={charge.paidFrom}
              />
            </li>
          {/each}
        </ul>
        <button
          type="button"
          class="mt-1 min-h-10 text-sm font-medium text-steel"
          onclick={() =>
            charges.push({
              name: "",
              date: todayStr(),
              everyMonths: 1,
              amount: "",
              currency: "TWD",
              paidFrom: "",
              payment: "",
              foreignFee: false,
            })}>加一筆</button
        >
      </fieldset>
    {/if}

    <fieldset>
      <legend class="text-sm font-medium">自動算進來的交易分類</legend>
      <div class="mt-2 grid grid-cols-3 gap-x-3 gap-y-2.5">
        {#each selectable as category (category.id)}
          <label class="flex min-w-0 items-center gap-2 text-sm">
            <Checkbox
              checked={categoryIds.includes(category.id)}
              onchange={() => toggleCategory(category.id)}
            /><span class="truncate">{category.label}</span></label
          >
        {/each}
      </div>
    </fieldset>
    <label class="text-sm font-medium"
      >明細含有這些字也算<Input
        class="mt-1 text-base"
        placeholder="用頓號分開，例如：Netflix、1234"
        bind:value={keywords}
      />
      <span class="mt-1 block text-caption font-normal text-subtle"
        >轉帳可以填對方帳號末幾碼。</span
      ></label
    >

    {#if action.error}
      <p role="alert" class="text-caption text-coral">{action.error}</p>
    {/if}
    <div class="flex items-center justify-between gap-3 pt-1">
      {#if pot && confirming}
        <span class="text-caption text-subtle">各月分配也會一起刪除。</span>
        <span class="flex gap-2">
          <Button variant="outline" onclick={() => (confirming = false)}
            >不刪</Button
          >
          <Button variant="destructive" disabled={action.busy} onclick={remove}
            >確定刪除</Button
          >
        </span>
      {:else}
        {#if pot}
          <button
            type="button"
            class="min-h-10 text-sm font-medium text-coral"
            onclick={() => (confirming = true)}>刪除項目</button
          >
        {:else}<span></span>{/if}
        <Button
          type="submit"
          variant="primary"
          disabled={action.busy || !name.trim()}>儲存</Button
        >
      {/if}
    </div>
  </form>
</SheetDialog>
