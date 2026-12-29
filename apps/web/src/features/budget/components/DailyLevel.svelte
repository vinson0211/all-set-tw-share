<script lang="ts">
  import { ChevronRight } from "@lucide/svelte";
  import { formatCurrency } from "@/shared/format/financial";
  import { type BudgetOwnerMonth, budgetPace } from "@taiwan-fin-hub/shared";
  import WaterSurface from "./WaterSurface.svelte";

  /** 日常花費的合計水位；線的位置是照天數應該剩下的水位。 */
  let {
    data,
    name,
    month,
    today,
    isCurrent,
    warnPercent,
    reference,
    carried,
    connected,
    steady,
    onclick,
  }: {
    data: BudgetOwnerMonth;
    /** 雜支，或好幾類合計時的「日常」。 */
    name: string;
    month: string;
    today: string;
    isCurrent: boolean;
    warnPercent: number;
    /** 這個月沒有分配時，拿來比較的下個月金額。 */
    reference: { month: string; amount: number } | null;
    /** 上個月留下的，花超過時是負數。 */
    carried: number;
    /** 帳戶沒接上時看不到花費，只能列出預算。 */
    connected: boolean;
    /** 每天都會花一點的才能照天數平均；含有一個月付一次的（托嬰費）就不行。 */
    steady: boolean;
    /** 只有一個項目時，點了看明細。 */
    onclick?: () => void;
  } = $props();
  const money = (value: number) => formatCurrency(Math.round(value));
  const monthName = (value: string) => `${Number(value.slice(5))} 月`;
  const spent = $derived(data.dailyUsed + data.unsortedSpend);
  const ready = $derived(
    data.planned ? data.dailyReady : (reference?.amount ?? 0),
  );
  const left = $derived(data.planned ? data.dailyLeft : ready - spent);
  const measured = $derived(connected && (data.planned || reference !== null));
  const percent = $derived(
    ready > 0 ? Math.max(0, Math.min(100, (left / ready) * 100)) : 0,
  );
  const over = $derived(measured && Math.round(left) < 0);
  const low = $derived(spent > 0 && left * 100 < ready * warnPercent);
  const pace = $derived(
    steady && isCurrent && ready > 0 && left > 0
      ? budgetPace(ready, left, today)
      : null,
  );
  const behind = $derived(pace !== null && Math.round(pace.ahead) < 0);
  const daysLeft = $derived.by(() => {
    const [year, value, day] = today.split("-").map(Number);
    return new Date(Date.UTC(year!, value!, 0)).getUTCDate() - day! + 1;
  });
  /** 帳戶沒接上、也沒有預算時，沒有數字可以說。 */
  const unseen = $derived(!connected && !data.planned && spent < 1);
  const facts = $derived([
    { label: "已經花了", value: money(spent), alert: false },
    ...(pace
      ? [
          {
            label: `剩 ${daysLeft} 天，每天可花`,
            value: money(pace.perDay),
            alert: false,
          },
          {
            label: behind ? "比平均多花" : "比平均省",
            value: money(Math.abs(pace.ahead)),
            alert: behind,
          },
        ]
      : !steady
        ? isCurrent
          ? [{ label: "這個月還有", value: `${daysLeft} 天`, alert: false }]
          : []
        : month > today.slice(0, 7)
          ? [
              {
                label: "平均每天可花",
                value: money(budgetPace(ready, left, `${month}-01`).perDay),
                alert: false,
              },
            ]
          : over && isCurrent
            ? [
                {
                  label: `剩 ${daysLeft} 天，每天可花`,
                  value: money(0),
                  alert: false,
                },
              ]
            : []),
  ]);
</script>

{#snippet content()}
  <span class="flex items-center justify-between gap-3">
    <span class="text-base font-semibold"
      >{name}{over
        ? "花超過了"
        : measured
          ? "還能花"
          : !connected && data.planned
            ? "預算"
            : month < today.slice(0, 7)
              ? "花了"
              : "已經花了"}</span
    >
    {#if onclick}<span
        class="flex items-center text-caption font-medium text-steel"
        >看明細<ChevronRight class="size-4" aria-hidden="true" /></span
      >{/if}
  </span>
  <span class="mt-1 flex flex-wrap items-baseline gap-x-3 md:mt-2">
    <span
      class={`text-4xl font-medium tracking-tight tabular-nums md:text-5xl ${over ? "text-coral" : ""}`}
      >{unseen
        ? "看不到"
        : money(
            measured
              ? Math.abs(left)
              : !connected && data.planned
                ? data.dailyReady
                : spent,
          )}</span
    >
    {#if measured}
      <span class="text-sm tabular-nums text-subtle"
        >共 {money(ready)}{data.planned && Math.round(carried)
          ? `，含上月${carried > 0 ? "留下" : "超過"} ${money(Math.abs(carried))}`
          : ""}</span
      >
    {/if}
  </span>
  {#if measured}
    <span aria-hidden="true" class={`relative block ${pace ? "mt-9" : "mt-4"}`}>
      <span
        class={`relative block h-12 overflow-hidden rounded-lg border bg-card md:h-14 ${left <= 0 && spent > 0 ? "border-coral/60" : "border-ink/15"}`}
      >
        {#if percent > 0}
          <span
            class={`absolute inset-y-0 left-0 transition-[width] duration-500 motion-reduce:transition-none ${low ? "text-coral" : "text-steel"}`}
            style:width={`max(1.5%, ${percent}%)`}
          >
            <!-- 波浪與水體共用外層透明度，交界處才不會出現深色線。 -->
            <span class="absolute inset-0 opacity-75">
              <WaterSurface edge={percent < 100 ? "right" : null} />
            </span>
          </span>
        {/if}
        <!-- 直接標在水上，不會把還剩的看成花掉的。 -->
        {#if percent <= 0 && spent > 0}
          <span
            class="absolute inset-y-0 left-3 flex items-center text-sm font-semibold text-coral"
            >花完了</span
          >
        {:else if percent >= 18}
          <span
            class="absolute inset-y-0 left-3 flex items-center text-sm font-semibold text-inverse"
            >還剩</span
          >
        {/if}
        {#if percent <= 82 && percent > 0 && spent > 0}
          <span
            class="absolute inset-y-0 right-3 flex items-center text-sm text-subtle"
            >已花</span
          >
        {/if}
      </span>
      {#if pace}
        <span
          class="absolute -inset-y-1.5 w-0.5 -translate-x-1/2 rounded-full bg-ink"
          style:left={`${pace.share * 100}%`}
        ></span>
        <span
          class="absolute bottom-full mb-2 whitespace-nowrap text-caption text-subtle"
          style:left={`${pace.share * 100}%`}
          style:transform={`translateX(-${pace.share * 100}%)`}
          >平均花的話，今天該剩 {money(ready * pace.share)}</span
        >
      {/if}
    </span>
    <span
      class={`mt-4 flex whitespace-nowrap md:justify-start md:gap-10 ${facts.length > 2 ? "justify-between gap-3" : "gap-10"}`}
    >
      {#each facts as fact (fact.label)}
        <span class="min-w-0">
          <span class="block text-caption text-subtle">{fact.label}</span>
          <span
            class={`mt-0.5 block text-base font-semibold tabular-nums ${fact.alert ? "text-coral" : ""}`}
            >{fact.value}</span
          >
        </span>
      {/each}
    </span>
    {#if reference && !data.planned}
      <span class="mt-3 block text-caption text-subtle"
        >{monthName(month)}沒有先定雜支預算，這裡用 {monthName(
          reference.month,
        )}的 {money(reference.amount)} 來算。</span
      >
    {/if}
  {/if}
{/snippet}

<section aria-label={`${name}還能花`}>
  {#if onclick}
    <button
      type="button"
      class="block w-full rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      {onclick}>{@render content()}</button
    >
  {:else}
    {@render content()}
  {/if}
</section>
