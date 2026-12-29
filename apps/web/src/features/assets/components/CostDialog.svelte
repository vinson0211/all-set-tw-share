<script lang="ts">
  import { useQueryClient } from "@tanstack/svelte-query";
  import type { InvestmentCostInput } from "@taiwan-fin-hub/shared";
  import { holdingTitle } from "@/data/investments/holding-groups";
  import type { InvestmentRow } from "@/data/investments/types";
  import type { ApiClient } from "@/shared/api/client";
  import { formatDate } from "@/shared/format/financial";
  import Button from "@/shared/ui/Button.svelte";
  import Input from "@/shared/ui/Input.svelte";
  import SheetDialog from "@/shared/ui/SheetDialog.svelte";
  import { formatPositionQuantity } from "../model/investment-display";

  let {
    api,
    broker,
    positions,
    onClose,
  }: {
    api: ApiClient;
    broker: { brokerNo: string; brokerAccount: string };
    positions: InvestmentRow[];
    onClose: () => void;
  } = $props();

  const queryClient = useQueryClient();
  const average = (row: InvestmentRow) =>
    row.costBasis != null && row.quantity
      ? String(Number((row.costBasis / row.quantity).toFixed(4)))
      : "";
  // 開啟時才掛載，以目前的成本建立表單。
  let rows = $state(
    // svelte-ignore state_referenced_locally
    positions.map((row) => ({
      row,
      original: row.costSource === "entered" ? average(row) : "",
      value: row.costSource === "entered" ? average(row) : "",
      hint:
        row.costSource === "estimated"
          ? `約 ${Number(average(row)).toFixed(2)}`
          : "還沒填",
    })),
  );
  let busy = $state(false);
  let error = $state<string | null>(null);

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const costs: InvestmentCostInput["costs"] = [];
    for (const { row, original, value } of rows) {
      const text = value.replaceAll(",", "").trim();
      if (text === original) continue;
      const averageCost = text === "" ? null : Number(text);
      if (averageCost !== null && !(averageCost > 0)) {
        error = `${row.name}的成本要填大於 0 的數字。`;
        return;
      }
      costs.push({ symbol: row.symbol!, averageCost });
    }
    if (costs.length === 0) return onClose();
    busy = true;
    error = null;
    try {
      await api.put("/api/investment-costs", {
        ...broker,
        costs,
      } satisfies InvestmentCostInput);
      await queryClient.invalidateQueries();
      onClose();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "成本儲存失敗。";
    } finally {
      busy = false;
    }
  }
</script>

<SheetDialog
  title="每股平均成本"
  description="照券商 App 庫存頁的「成本均價」填。填一次就好，之後的買賣會自己接著算。"
  {onClose}
>
  <form onsubmit={save}>
    <ul class="border-t border-ink/10">
      {#each rows as item (item.row.id)}
        <li
          class="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-3 border-b border-ink/10 py-3"
        >
          <div class="min-w-0">
            <p class="truncate text-sm font-medium">{holdingTitle(item.row)}</p>
            <p class="mt-0.5 text-caption text-subtle">
              {formatPositionQuantity(item.row)} 股，{formatDate(
                item.row.asOfDate,
              )}
            </p>
          </div>
          <Input
            class="text-right tabular-nums"
            inputmode="decimal"
            autocomplete="off"
            aria-label={`${item.row.name}每股平均成本`}
            placeholder={item.hint}
            bind:value={item.value}
          />
        </li>
      {/each}
    </ul>
    {#if error}
      <p role="alert" class="mt-3 text-caption text-coral">{error}</p>
    {/if}
    <div class="mt-4 flex justify-end">
      <Button type="submit" variant="primary" disabled={busy}>儲存</Button>
    </div>
  </form>
</SheetDialog>
