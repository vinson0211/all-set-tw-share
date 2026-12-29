<script lang="ts">
  import {
    INSURANCE_BILLING_CYCLES,
    INSURANCE_COVERAGE_CATEGORIES,
    INSURANCE_POLICY_STATUSES,
    type InsurancePolicy,
    type InsurancePolicyInput,
    type InsuranceRider,
  } from "@taiwan-fin-hub/shared";
  import Button from "@/shared/ui/Button.svelte";
  import Input from "@/shared/ui/Input.svelte";
  import Select from "@/shared/ui/Select.svelte";
  import SheetDialog from "@/shared/ui/SheetDialog.svelte";
  import Textarea from "@/shared/ui/Textarea.svelte";
  import { billingCycleLabels, statusLabels } from "../model/labels";
  import { ownerTabsQuery } from "@/data/assets/owners";
  import { createQuery } from "@tanstack/svelte-query";
  import type { ApiClient } from "@/shared/api/client";

  let {
    api,
    policy,
    busy = false,
    error = "",
    onClose,
    onSave,
  }: {
    api: ApiClient;
    policy?: InsurancePolicy;
    busy?: boolean;
    error?: string;
    onClose: () => void;
    onSave: (input: InsurancePolicyInput) => void;
  } = $props();
  const ownerTabs = createQuery(() => ownerTabsQuery(() => api));
  const tabs = $derived(ownerTabs.data ?? []);

  function emptyRider(): InsuranceRider {
    return { name: "", role: "rider" };
  }

  // 開啟時才掛載，因此以初始值建立表單。
  // svelte-ignore state_referenced_locally
  const initial = policy;
  let insurer = $state(initial?.insurer ?? "");
  let policyName = $state(initial?.policyName ?? "");
  let policyNumberLast4 = $state(initial?.policyNumberLast4 ?? "");
  let insuredMember = $state(initial?.insuredMember ?? "");
  let policyholder = $state(initial?.policyholder ?? "");
  let categories = $state<string[]>([...(initial?.categories ?? [])]);
  let annualPremium = $state(String(initial?.annualPremium ?? 0));
  let billingCycle = $state(initial?.billingCycle ?? "annual");
  let dueMonth = $state(initial?.dueMonth ? String(initial.dueMonth) : "");
  let dueDay = $state(initial?.dueDay ? String(initial.dueDay) : "");
  let paymentAccount = $state(initial?.paymentAccount ?? "");
  let payer = $state(initial?.payer ?? "me");
  let status = $state(initial?.status ?? "active");
  let effectiveDate = $state(initial?.effectiveDate ?? "");
  let maturityDate = $state(initial?.maturityDate ?? "");
  let coverageSummary = $state(initial?.coverageSummary ?? "");
  let notes = $state(initial?.notes ?? "");
  let riders = $state<InsuranceRider[]>(
    initial?.riders.length
      ? initial.riders.map((rider) => ({ ...rider }))
      : [{ name: "", role: "main" }],
  );

  function toggleCategory(category: string) {
    categories = categories.includes(category)
      ? categories.filter((item) => item !== category)
      : [...categories, category];
  }

  function submit() {
    const premium = Number(annualPremium);
    onSave({
      insurer: insurer.trim(),
      policyName: policyName.trim(),
      policyNumberLast4: policyNumberLast4.trim() || null,
      insuredMember: insuredMember.trim(),
      policyholder: policyholder.trim() || null,
      categories,
      annualPremium: Number.isFinite(premium) ? Math.round(premium) : 0,
      billingCycle,
      dueMonth: dueMonth ? Number(dueMonth) : null,
      dueDay: dueDay ? Number(dueDay) : null,
      paymentAccount: paymentAccount.trim() || null,
      payer,
      status,
      effectiveDate: effectiveDate || null,
      maturityDate: maturityDate || null,
      coverageSummary: coverageSummary.trim() || null,
      riders: riders
        .filter((rider) => rider.name.trim())
        .map((rider) => ({
          ...rider,
          name: rider.name.trim(),
          coverage: rider.coverage?.trim() || undefined,
          category: rider.category?.trim() || undefined,
        })),
      notes: notes.trim() || null,
    });
  }
</script>

<SheetDialog
  title={policy ? "編輯保單" : "新增保單"}
  description="只保存末四碼或遮罩識別，不要填完整保單號碼。"
  {onClose}
>
  <form
    class="grid gap-3 pb-4"
    onsubmit={(event) => {
      event.preventDefault();
      submit();
    }}
  >
    <label class="grid gap-1 text-sm"
      >保險公司<Input bind:value={insurer} required maxlength={80} /></label
    >
    <label class="grid gap-1 text-sm"
      >主約／方案名稱<Input
        bind:value={policyName}
        required
        maxlength={120}
      /></label
    >
    <div class="grid grid-cols-2 gap-3">
      <label class="grid gap-1 text-sm"
        >被保險人<Input
          bind:value={insuredMember}
          required
          maxlength={40}
        /></label
      >
      <label class="grid gap-1 text-sm"
        >要保人<Input bind:value={policyholder} maxlength={40} /></label
      >
    </div>
    <label class="grid gap-1 text-sm"
      >保單末四碼或遮罩<Input
        bind:value={policyNumberLast4}
        maxlength={16}
      /></label
    >
    <fieldset class="grid gap-2">
      <legend class="text-sm">保障分類</legend>
      <div class="flex flex-wrap gap-2">
        {#each INSURANCE_COVERAGE_CATEGORIES as category (category)}
          <button
            type="button"
            class={`rounded-full border px-2.5 py-1 text-caption ${categories.includes(category) ? "border-steel bg-steel/12 font-semibold text-ink" : "border-border text-subtle"}`}
            aria-pressed={categories.includes(category)}
            onclick={() => toggleCategory(category)}>{category}</button
          >
        {/each}
      </div>
    </fieldset>
    <div class="grid grid-cols-2 gap-3">
      <label class="grid gap-1 text-sm"
        >年繳保費<Input
          type="number"
          min="0"
          step="1"
          bind:value={annualPremium}
        /></label
      >
      <label class="grid gap-1 text-sm"
        >繳費週期
        <Select bind:value={billingCycle}>
          {#each INSURANCE_BILLING_CYCLES as cycle (cycle)}
            <option value={cycle}>{billingCycleLabels[cycle]}</option>
          {/each}
        </Select>
      </label>
    </div>
    <div class="grid grid-cols-3 gap-3">
      <label class="grid gap-1 text-sm"
        >扣款月<Input
          type="number"
          min="1"
          max="12"
          bind:value={dueMonth}
        /></label
      >
      <label class="grid gap-1 text-sm"
        >扣款日<Input
          type="number"
          min="1"
          max="31"
          bind:value={dueDay}
        /></label
      >
      <label class="grid gap-1 text-sm"
        >狀態
        <Select bind:value={status}>
          {#each INSURANCE_POLICY_STATUSES as item (item)}
            <option value={item}>{statusLabels[item]}</option>
          {/each}
        </Select>
      </label>
    </div>
    <div class="grid grid-cols-2 gap-3">
      {#if tabs.length > 1}
        <label class="grid gap-1 text-sm"
          >誰繳
          <Select bind:value={payer}>
            {#each tabs as tab (tab.id)}
              <option value={tab.id}>{tab.name}繳</option>
            {/each}
          </Select>
        </label>
      {/if}
      <label class="grid gap-1 text-sm"
        >扣款帳戶<Input bind:value={paymentAccount} maxlength={80} /></label
      >
    </div>
    <div class="grid grid-cols-2 gap-3">
      <label class="grid gap-1 text-sm"
        >生效日<Input type="date" bind:value={effectiveDate} /></label
      >
      <label class="grid gap-1 text-sm"
        >滿期日<Input type="date" bind:value={maturityDate} /></label
      >
    </div>
    <label class="grid gap-1 text-sm"
      >保障重點<Textarea bind:value={coverageSummary} maxlength={500} /></label
    >
    <div class="grid gap-2">
      <div class="flex items-center justify-between">
        <p class="text-sm font-medium">主約／附約</p>
        <button
          type="button"
          class="text-caption font-medium text-steel"
          onclick={() => (riders = [...riders, emptyRider()])}>新增一列</button
        >
      </div>
      {#each riders as rider, index (index)}
        <div class="grid gap-2 rounded-lg border border-border p-3">
          <div class="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
            <Input placeholder="名稱" bind:value={rider.name} maxlength={120} />
            <Select bind:value={rider.role}>
              <option value="main">主約</option>
              <option value="rider">附約</option>
            </Select>
          </div>
          <Input
            placeholder="保障內容"
            bind:value={rider.coverage}
            maxlength={200}
          />
          <div class="grid grid-cols-2 gap-2">
            <Input
              placeholder="分類"
              bind:value={rider.category}
              maxlength={40}
            />
            <Input
              type="number"
              min="0"
              placeholder="年繳保費"
              bind:value={rider.annualPremium}
            />
          </div>
          <div class="grid grid-cols-2 gap-2">
            <Input type="date" bind:value={rider.paymentEndDate} />
            <Input type="date" bind:value={rider.coverageEndDate} />
          </div>
          <button
            type="button"
            class="justify-self-start text-caption text-coral"
            onclick={() =>
              (riders = riders.filter((_, itemIndex) => itemIndex !== index))}
            >移除此列</button
          >
        </div>
      {/each}
    </div>
    <label class="grid gap-1 text-sm"
      >備註<Textarea bind:value={notes} maxlength={1000} /></label
    >
    {#if error}
      <p role="alert" class="text-caption text-coral">{error}</p>
    {/if}
    <div class="flex justify-end gap-2 pt-2">
      <Button variant="outline" onclick={onClose}>取消</Button>
      <Button variant="primary" type="submit" disabled={busy}
        >{busy ? "儲存中" : "儲存"}</Button
      >
    </div>
  </form>
</SheetDialog>
