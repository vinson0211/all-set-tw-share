<script lang="ts">
  import {
    Check,
    ChevronRight,
    CreditCard,
    Droplets,
    Minus,
  } from "@lucide/svelte";
  import { formatCurrency } from "@/shared/format/financial";
  import {
    type BudgetPotMonth,
    chargeDay,
    upcomingCharges,
    potProgress,
  } from "@taiwan-fin-hub/shared";
  import InsuranceBudgetLink from "./InsuranceBudgetLink.svelte";

  /** 固定要付的逐項打勾；一個月花好幾次的（雜支、訂閱）改看還剩多少。 */
  let {
    title,
    total,
    share,
    rows,
    planned,
    connected,
    unknownText,
    month,
    today,
    chargesFrom,
    onOpenPot,
    openInsurance,
  }: {
    title: string;
    /** 這一類分配的合計與占收入的比例；沒有分配的月份為空字串。 */
    total: string;
    share: string;
    rows: BudgetPotMonth[];
    planned: boolean;
    /** 有接上帳戶，才知道是真的還沒付，還是看不到。 */
    connected: boolean;
    /** 看不到這個人的帳戶時，沒有紀錄的項目怎麼說。 */
    unknownText: string;
    month: string;
    today: string;
    /** 從哪天開始找下一筆扣款；過去的月份為 null。 */
    chargesFrom: string | null;
    onOpenPot: (row: BudgetPotMonth) => void;
    openInsurance?: () => void;
  } = $props();
  const money = (value: number) => formatCurrency(Math.round(value));

  function describe(row: BudgetPotMonth) {
    const { pot } = row;
    const { moves, amount, paid, reserve, done, due, ...rest } = potProgress(
      row,
      { planned, month, today },
    );
    const late = connected && rest.late;
    const next = chargesFrom
      ? upcomingCharges(
          pot.charges.filter((charge) => !charge.paidFrom),
          chargesFrom,
        )[0]
      : undefined;
    const over =
      planned &&
      (pot.bucket === "fixed" || pot.bucket === "daily") &&
      Math.round(row.remaining) < 0;
    const unknown = !connected && paid <= 0;
    const last = row.entries.find(
      (entry) =>
        entry.amount > 0 && (pot.bucket !== "family" || entry.transfer),
    )?.date;
    const lastDay = last ? `${chargeDay(last)} ` : "";
    const verb = moves ? "轉" : "扣";

    const day = due && chargeDay(due);

    let status: string;
    if (unknown) status = unknownText;
    else if (reserve)
      status = next
        ? `下一筆：${next.name} ${chargeDay(next.next)}`
        : planned
          ? `已花 ${money(paid)}`
          : paid > 0
            ? "這個月已花"
            : "還沒有花費";
    else if (over) status = `${lastDay}已扣，超過 ${money(-row.remaining)}`;
    else if (done) status = `${lastDay}已${verb}`;
    else if (late) status = `過了 ${day}，還沒${verb}`;
    else if (paid > 0) status = `已${verb} ${money(paid)}，還沒轉完`;
    else if (!moves && pot.bucket === "saving") status = "留在原帳戶";
    else if (!planned && !chargesFrom) status = "沒有紀錄";
    else if (day && (planned || due >= today))
      status = `${day} ${moves ? "要轉" : "會扣"}`;
    else status = `還沒${verb}`;

    // 右邊的大字：備用金看還剩、扣完的看實際扣了多少、其他看預計金額。
    let value = money(amount);
    let note = "";
    if (!planned) {
      value = paid > 0 ? money(paid) : "";
      if (reserve && next && paid > 0) note = "這個月已花";
    } else if (
      !unknown &&
      (reserve || (pot.bucket === "saving" && pot.target))
    ) {
      value = `${over ? "超過" : "還剩"} ${money(Math.abs(row.remaining))}`;
      note = `共 ${money(pot.target ?? row.ready)}`;
    } else if (!moves && done && Math.round(paid) !== Math.round(amount)) {
      value = money(paid);
      note = `預計 ${money(amount)}`;
    }
    return {
      row,
      reserve,
      done,
      unknown,
      over,
      alert: late || (over && !reserve),
      status,
      value,
      note,
      level:
        planned && !unknown && reserve && row.ready > 0
          ? Math.max(0, Math.min(1, row.remaining / row.ready))
          : null,
    };
  }
  const items = $derived(rows.map(describe));
  /** 只有整類都能打勾時，才數還有幾項。 */
  const waiting = $derived(
    planned && connected && items.every((item) => !item.reserve)
      ? items.filter((item) => !item.done).length
      : null,
  );
  /** 不是從這裡的錢扣的（例如美國帳戶），各自列出下一筆。 */
  const elsewhere = $derived.by(() => {
    if (!chargesFrom) return [];
    const all = upcomingCharges(
      rows.flatMap((row) =>
        row.pot.charges.filter((charge) => charge.paidFrom),
      ),
      chargesFrom,
    );
    return all.filter(
      (charge, index) =>
        all.findIndex((other) => other.paidFrom === charge.paidFrom) === index,
    );
  });
</script>

<section class="min-w-0 border-t border-ink/10 pt-5" aria-label={title}>
  <div class="flex items-baseline justify-between gap-3">
    <h2 class="flex items-baseline gap-2 text-base font-semibold">
      {title}
      {#if waiting !== null}
        <span class="text-caption font-normal text-subtle"
          >{waiting === 0 ? "都完成了" : `還有 ${waiting} 項`}</span
        >
      {/if}
    </h2>
    <span class="flex items-baseline gap-3 tabular-nums max-md:pr-5">
      <span class="text-caption text-subtle max-md:hidden">{share}</span>
      <span class="text-base font-semibold">{total}</span>
    </span>
  </div>
  <ul class="mt-1 divide-y divide-ink/10">
    {#each items as item (item.row.pot.id)}
      <li class="flex items-center gap-2">
        <button
          type="button"
          class="flex min-w-0 flex-1 items-center gap-3 py-3 text-left hover:bg-ink/3"
          onclick={() => onOpenPot(item.row)}
        >
          {#if item.reserve}
            <Droplets
              class={`size-5 shrink-0 ${item.over ? "text-coral" : "text-steel"}`}
              aria-hidden="true"
            />
          {:else}
            <span
              class={`flex size-5 shrink-0 items-center justify-center rounded-full border ${item.done ? "border-steel-solid bg-steel-solid text-white" : item.alert ? "border-coral" : "border-ink/30"}`}
            >
              {#if item.done}<Check
                  class="size-3.5"
                  strokeWidth={3}
                  aria-hidden="true"
                /><span class="sr-only">完成</span>{:else if item.unknown}<Minus
                  class="size-3 text-subtle"
                  aria-hidden="true"
                />{/if}
            </span>
          {/if}
          <span class="min-w-0 flex-1">
            <span class="flex items-start justify-between gap-3">
              <span class="min-w-0">
                <span class="block truncate text-sm font-medium"
                  >{item.row.pot.name}</span
                >
                <span
                  class={`mt-0.5 block text-caption tabular-nums ${item.alert ? "font-medium text-coral" : "text-subtle"}`}
                  >{item.status}</span
                >
              </span>
              <span class="shrink-0 text-right">
                <span
                  class={`block text-sm font-semibold tabular-nums ${item.over ? "text-coral" : ""}`}
                  >{item.value}</span
                >
                {#if item.note}
                  <span
                    class="mt-0.5 block text-caption tabular-nums text-subtle"
                    >{item.note}</span
                  >
                {/if}
              </span>
            </span>
            {#if item.level !== null}
              <!-- 和上面的水位一樣，有顏色的是還剩的。 -->
              <span
                aria-hidden="true"
                class="mt-2 block h-1.5 overflow-hidden rounded-full bg-ink/10"
              >
                <span
                  class="block h-full rounded-full bg-steel opacity-75"
                  style:width={`${item.level * 100}%`}
                ></span>
              </span>
            {/if}
          </span>
          <ChevronRight
            class="-ml-1 -mr-1 size-4 shrink-0 text-ink/30 md:hidden"
            aria-hidden="true"
          />
        </button>
        <InsuranceBudgetLink name={item.row.pot.name} onOpen={openInsurance} />
      </li>
    {/each}
    {#each elsewhere as charge (charge.paidFrom)}
      <li class="flex items-center gap-3 py-3">
        <CreditCard class="size-5 shrink-0 text-subtle" aria-hidden="true" />
        <span class="min-w-0">
          <span class="block text-sm font-medium"
            >從 {charge.paidFrom} 付的，不算在上面</span
          >
          <span class="mt-0.5 block text-caption tabular-nums text-subtle"
            >下一筆：{charge.name} {chargeDay(charge.next)}</span
          >
        </span>
      </li>
    {/each}
  </ul>
</section>
