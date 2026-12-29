<script lang="ts">
  import { useQueryClient } from "@tanstack/svelte-query";
  import {
    isValidAccountNumber,
    normalizeAccountNumber,
  } from "@taiwan-fin-hub/shared";
  import type { ApiClient } from "@/shared/api/client";
  import { queryKeys } from "@/shared/api/query-keys";
  import Button from "@/shared/ui/Button.svelte";
  import Input from "@/shared/ui/Input.svelte";

  let {
    api,
    accountId,
    label,
  }: {
    api: ApiClient;
    accountId: string;
    label: string;
  } = $props();

  const queryClient = useQueryClient();
  let value = $state("");
  let error = $state("");
  let pending = $state(false);

  async function save() {
    const accountNumber = normalizeAccountNumber(value);
    if (!accountNumber || !isValidAccountNumber(accountNumber)) {
      error = "請輸入 8 到 32 位英數字帳號。";
      return;
    }
    pending = true;
    error = "";
    try {
      await api.put(`/api/bank/accounts/${accountId}/account-number`, {
        accountNumber,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bankAccounts });
      await queryClient.invalidateQueries({ queryKey: queryKeys.bank });
      value = "";
    } catch {
      error = "無法儲存完整帳號。";
    } finally {
      pending = false;
    }
  }
</script>

<form
  class="mt-2 grid gap-1"
  onsubmit={(event) => {
    event.preventDefault();
    void save();
  }}
>
  <label class="grid gap-1 text-caption text-subtle">
    補填完整帳號
    <span class="flex flex-wrap items-center gap-2">
      <Input
        class="h-9 min-w-0 flex-1"
        autocomplete="off"
        spellcheck="false"
        aria-label={`${label}完整帳號`}
        bind:value
      />
      <Button size="sm" disabled={pending} type="submit"
        >{pending ? "儲存中…" : "儲存"}</Button
      >
    </span>
  </label>
  {#if error}
    <p class="text-caption text-coral" role="alert">{error}</p>
  {/if}
</form>
