<script lang="ts">
  import type {
    BudgetAccount,
    BudgetCard,
    BudgetOwner,
  } from "@taiwan-fin-hub/shared";
  import {
    budgetCardImage,
    createBudgetCard,
    deleteBudgetCard,
    updateBudgetCard,
  } from "@/data/budget/queries";
  import type { ApiClient } from "@/shared/api/client";
  import Button from "@/shared/ui/Button.svelte";
  import Input from "@/shared/ui/Input.svelte";
  import Select from "@/shared/ui/Select.svelte";
  import { createBudgetAction } from "../model/action.svelte";
  import { readCardImage } from "../model/card-image";
  import SheetDialog from "@/shared/ui/SheetDialog.svelte";
  import CardFace from "./CardFace.svelte";

  let {
    api,
    owner,
    accounts,
    card,
    draft,
    onClose,
  }: {
    api: ApiClient;
    owner: BudgetOwner;
    /** 這個分頁接上的信用卡帳戶。 */
    accounts: BudgetAccount[];
    /** 編輯既有的卡；新增時沒有。 */
    card?: BudgetCard;
    /** 自動列出的帳戶第一次編輯時，先帶入名稱與帳戶。 */
    draft?: { name: string; accountId: string };
    onClose: () => void;
  } = $props();

  // 開啟時才掛載，因此以初始值建立表單。
  // svelte-ignore state_referenced_locally
  const initial = card ?? draft;
  let name = $state(initial?.name ?? "");
  let accountId = $state(initial?.accountId ?? "");
  // svelte-ignore state_referenced_locally
  let last4 = $state(card?.last4 ?? "");
  // svelte-ignore state_referenced_locally
  let billAmount = $state<string | number>(card?.bill?.amount ?? "");
  // svelte-ignore state_referenced_locally
  let billCurrency = $state<"TWD" | "USD">(card?.bill?.currency ?? "TWD");
  // svelte-ignore state_referenced_locally
  let billDue = $state(card?.bill?.dueDate ?? "");
  // svelte-ignore state_referenced_locally
  let color = $state(card?.color ?? null);
  /** undefined 是沒有動過，沿用原圖。 */
  let image = $state<string | null | undefined>(undefined);
  let imageError = $state("");
  let confirming = $state(false);
  const action = createBudgetAction();
  const preview = $derived(
    image !== undefined
      ? image
      : card?.imageVersion
        ? budgetCardImage(card.id, card.imageVersion)
        : null,
  );
  const institution = $derived(
    accounts
      .find((account) => account.id === accountId)
      ?.name.replace(/\s*信用卡$/, "") ?? name,
  );

  /** 帳戶沒有餘額時，網站不知道這期要繳多少，帳單自己填。 */
  const fillsBill = $derived(
    accounts.find((account) => account.id === accountId)?.balance == null,
  );

  async function pick(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    imageError = "";
    try {
      image = await readCardImage(file);
    } catch {
      imageError = "這個檔案打不開，請換一張 JPG 或 PNG 圖片。";
    }
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const input = {
      owner,
      name: name.trim(),
      accountId: accountId || null,
      last4: last4.trim() || null,
      bill:
        fillsBill && billAmount !== "" && billAmount != null && billDue
          ? {
              amount: Number(billAmount),
              currency: billCurrency,
              dueDate: billDue,
            }
          : null,
      color,
      ...(image === undefined ? {} : { image }),
    };
    const saved = await action.run(() =>
      card
        ? updateBudgetCard(api, card.id, input)
        : createBudgetCard(api, input),
    );
    if (saved) onClose();
  }

  async function remove() {
    if (card && (await action.run(() => deleteBudgetCard(api, card.id))))
      onClose();
  }
</script>

<SheetDialog title={card ? `編輯${card.name}` : "新增卡片"} {onClose}>
  <form class="grid gap-4" onsubmit={save}>
    <div class="flex flex-wrap items-center gap-4">
      <div class="w-44 shrink-0">
        <CardFace
          name={name || "卡片名稱"}
          last4={last4 || null}
          {institution}
          image={preview}
          {color}
          tone={0}
        />
      </div>
      <div class="min-w-0 flex-1 basis-40">
        <label
          class="inline-flex min-h-10 cursor-pointer items-center text-sm font-medium text-steel focus-within:underline"
          >{preview ? "換一張圖片" : "放卡面圖片"}<input
            type="file"
            accept="image/*"
            class="sr-only"
            onchange={pick}
          /></label
        >
        {#if preview}
          <button
            type="button"
            class="ml-4 min-h-10 text-sm font-medium text-subtle"
            onclick={() => (image = null)}>拿掉圖片</button
          >
        {/if}
        {#if !preview}
          <label class="flex min-h-10 items-center gap-2 text-sm font-medium"
            >底色<input
              type="color"
              class="h-8 w-12 cursor-pointer rounded border border-ink/15 bg-card"
              bind:value={() => color ?? "#3d6f7d", (value) => (color = value)}
            /></label
          >
        {/if}
        <p class="text-caption text-subtle">
          用銀行網站的卡面圖，或拍卡片沒有卡號的那一面。不要拍到完整卡號和背面三碼。
        </p>
      </div>
    </div>
    {#if imageError}
      <p role="alert" class="text-caption text-coral">{imageError}</p>
    {/if}
    <div class="grid grid-cols-2 gap-3">
      <label class="text-sm font-medium"
        >名稱<Input
          required
          maxlength="30"
          placeholder="例如：日常卡"
          class="mt-1 text-base"
          bind:value={name}
        /></label
      >
      <label class="text-sm font-medium"
        >末四碼<Input
          inputmode="numeric"
          pattern="[0-9][0-9][0-9][0-9]"
          maxlength="4"
          placeholder="只填末四碼"
          class="mt-1 text-base"
          bind:value={last4}
        /></label
      >
      <label class="col-span-2 text-sm font-medium"
        >對應網站上的哪個帳戶<Select
          class="mt-1 text-base"
          bind:value={accountId}
        >
          <option value="">沒有接上</option>
          {#each accounts as account (account.id)}
            <option value={account.id}>{account.name}</option>
          {/each}
        </Select></label
      >
    </div>
    {#if fillsBill}
      <fieldset>
        <legend class="text-sm font-medium">這期帳單，可以不填</legend>
        <div
          class="mt-1 grid grid-cols-[minmax(0,1fr)_5rem_minmax(0,1.2fr)] gap-2"
        >
          <Input
            type="number"
            inputmode="decimal"
            min="0.01"
            step="0.01"
            aria-label="帳單金額"
            placeholder="金額"
            class="text-base"
            bind:value={billAmount}
          />
          <Select
            aria-label="幣別"
            class="text-base"
            bind:value={
              () => billCurrency,
              (value) => (billCurrency = value as "TWD" | "USD")
            }
          >
            <option value="TWD">台幣</option>
            <option value="USD">美金</option>
          </Select>
          <Input
            type="date"
            aria-label="繳款期限"
            class="text-base"
            bind:value={billDue}
          />
        </div>
      </fieldset>
    {/if}
    {#if action.error}
      <p role="alert" class="text-caption text-coral">{action.error}</p>
    {/if}
    <div class="flex items-center justify-between gap-3 pt-1">
      {#if card && confirming}
        <span class="text-caption text-subtle">刷卡紀錄不會受影響。</span>
        <span class="flex gap-2">
          <Button variant="outline" onclick={() => (confirming = false)}
            >不刪</Button
          >
          <Button variant="destructive" disabled={action.busy} onclick={remove}
            >確定刪除</Button
          >
        </span>
      {:else}
        {#if card}
          <button
            type="button"
            class="min-h-10 text-sm font-medium text-coral"
            onclick={() => (confirming = true)}>刪除這張卡</button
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
