<script lang="ts">
  import { useQueryClient } from "@tanstack/svelte-query";
  import type { UsStockHoldingInput } from "@taiwan-fin-hub/shared";
  import type { InvestmentRow } from "@/data/investments/types";
  import type { ApiClient } from "@/shared/api/client";
  import Button from "@/shared/ui/Button.svelte";
  import Input from "@/shared/ui/Input.svelte";
  import SheetDialog from "@/shared/ui/SheetDialog.svelte";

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
  const blank = () => ({ held: false, symbol: "", quantity: "", cost: "" });
  // 開啟時才掛載，以目前的持股建立表單，最後留一列給新的。
  let rows = $state([
    // svelte-ignore state_referenced_locally
    ...positions.map((row) => ({
      held: true,
      symbol: row.symbol!,
      quantity: String(row.quantity ?? ""),
      cost: String(row.costBasis ?? ""),
    })),
    blank(),
  ]);
  let busy = $state(false);
  let error = $state<string | null>(null);

  const numberOf = (text: string) => Number(text.replaceAll(",", "").trim());

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const holdings: UsStockHoldingInput["holdings"] = [];
    for (const row of rows) {
      const symbol = row.symbol.trim().toUpperCase();
      if (!symbol) {
        if (!row.quantity.trim() && !row.cost.trim()) continue;
        error = "請填股票代號，例如 AAPL。";
        return;
      }
      const quantity = numberOf(row.quantity);
      const cost = numberOf(row.cost);
      if (row.held && quantity === 0) {
        holdings.push({ symbol, quantity: 0, cost: 0 });
        continue;
      }
      if (!(quantity > 0) || !(cost > 0)) {
        error = `${symbol} 的股數和總成本都要填大於 0 的數字。`;
        return;
      }
      holdings.push({ symbol, quantity, cost });
    }
    if (holdings.length === 0) return onClose();
    busy = true;
    error = null;
    try {
      await api.put("/api/us-stocks", {
        ...broker,
        holdings,
      } satisfies UsStockHoldingInput);
      await queryClient.invalidateQueries();
      onClose();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "美股儲存失敗。";
    } finally {
      busy = false;
    }
  }
</script>

<SheetDialog
  title="複委託美股"
  description="照券商 App 的複委託庫存填，股價會自動更新。之後有買賣再回來改；全部賣掉就把股數改成 0。"
  {onClose}
>
  <form onsubmit={save}>
    <div class="grid gap-3">
      {#each rows as row, index (index)}
        <fieldset class="grid grid-cols-3 gap-2 border-t border-ink/10 pt-3">
          <legend class="sr-only">{row.symbol || "新的美股"}</legend>
          <label class="grid gap-1 text-caption text-subtle">
            代號
            <Input
              class="uppercase"
              autocomplete="off"
              autocapitalize="characters"
              placeholder="AAPL"
              readonly={row.held}
              bind:value={row.symbol}
            />
          </label>
          <label class="grid gap-1 text-caption text-subtle">
            股數
            <Input
              class="text-right tabular-nums"
              inputmode="decimal"
              autocomplete="off"
              bind:value={row.quantity}
            />
          </label>
          <label class="grid gap-1 text-caption text-subtle">
            總成本（美元）
            <Input
              class="text-right tabular-nums"
              inputmode="decimal"
              autocomplete="off"
              bind:value={row.cost}
            />
          </label>
        </fieldset>
      {/each}
    </div>
    {#if error}
      <p role="alert" class="mt-3 text-caption text-coral">{error}</p>
    {/if}
    <div class="mt-4 flex justify-end">
      <Button type="submit" variant="primary" disabled={busy}>儲存</Button>
    </div>
  </form>
</SheetDialog>
