<script lang="ts">
  import {
    type BudgetAccount,
    type BudgetOwnerMonth,
    potProgress,
  } from "@taiwan-fin-hub/shared";
  import { Check } from "@lucide/svelte";
  import { formatCurrency } from "@/shared/format/financial";
  import {
    buildBudgetFlow,
    buildPlanFlow,
    layoutBudgetFlow,
    type FlowGroup,
    type FlowGroupId,
    type FlowItem,
    flowShare,
    REST_GROUP,
  } from "../model/flow";
  import FlowColumn from "./FlowColumn.svelte";
  import FlowCurrents from "./FlowCurrents.svelte";
  import WaterSurface from "./WaterSurface.svelte";

  let {
    data,
    month,
    today,
    accounts,
    plan,
    home,
    tabs = [],
    onPlan,
    onOpenPot,
  }: {
    data: BudgetOwnerMonth;
    month: string;
    today: string;
    accounts: BudgetAccount[];
    /** 要畫的分配；沒有時改畫這個月實際花掉的。 */
    plan?: { data: BudgetOwnerMonth; month: string };
    /** 大家把家用轉進去的帳戶。 */
    home?: string;
    tabs?: { id: string; name: string }[];
    /** 不能改分配的人沒有這個按鈕。 */
    onPlan?: () => void;
    onOpenPot: (potId: string) => void;
  } = $props();

  const MIN_WIDTH = 600;
  const uid = $props.id();
  let width = $state(0);
  const tabNames = $derived(
    Object.fromEntries(tabs.map((tab) => [tab.id, tab.name])),
  );
  const flow = $derived(
    plan
      ? buildPlanFlow(plan.data, accounts, home, tabNames)
      : buildBudgetFlow(data, accounts, tabNames),
  );
  const chartWidth = $derived(Math.max(MIN_WIDTH, width));
  const layout = $derived(layoutBudgetFlow(flow, chartWidth));
  const money = (value: number) => formatCurrency(Math.round(value));

  /** 滑到或聚焦在某一類、某一項時，只留下它的那條水流。 */
  let focus = $state<{ group: FlowGroupId; itemId?: string } | null>(null);
  const dimmed = (group: FlowGroupId, itemId?: string) =>
    focus !== null &&
    (focus.group !== group ||
      (itemId !== undefined &&
        focus.itemId !== undefined &&
        focus.itemId !== itemId));

  /** 分配地圖每個帳戶一種顏色；實際花掉的三大類沿用固定的顏色。 */
  const palette = ["text-steel", "text-plum", "text-moss", "text-ochre"];
  const spendTones: Record<FlowGroupId, string> = {
    fixed: "text-steel",
    personal: "text-ochre",
    saving: "text-plum",
    advance: "text-coral",
  };
  const tones: Record<FlowGroupId, string> = $derived(
    Object.fromEntries(
      flow.groups.map((group, index) => [
        group.id,
        group.id === REST_GROUP
          ? "text-ink/50"
          : ((plan ? palette[index] : spendTones[group.id]) ?? "text-subtle"),
      ]),
    ),
  );
  /** 分類名稱有空白，不能直接當成 SVG 的 ID。 */
  const gradientId = (index: number) => `${uid}-${index}`;
  const connected = $derived(data.visible);
  const received = $derived(
    flow.total > 0 ? Math.min(1, flow.received / flow.total) : 0,
  );
  const sourceTitle = $derived(
    flow.sources.length === 1
      ? flow.sources[0]!.name
      : flow.sources.length
        ? plan?.data.kind === "shared"
          ? "每月轉進來"
          : "收入合計"
        : "每月要放的錢",
  );
  /** 只有一個收入項目，而且設定了日子時才寫幾號進來。 */
  const sourceDay = $derived.by(() => {
    const days = data.pots
      .filter((row) => row.pot.bucket === "income")
      .map((row) => row.pot.dayOfMonth);
    return received < 1 && days.length === 1 && days[0]
      ? `${Number(month.slice(5))}/${days[0]} `
      : "";
  });
  /** 分配地圖寫每月幾號進來，不寫進來了沒。 */
  const payday = $derived.by(() => {
    const day = plan?.data.pots.find((row) => row.pot.bucket === "income")?.pot
      .dayOfMonth;
    return `${day ? `每月 ${day} 日` : ""}進到${flow.hub}`;
  });
  const sourceStatus = $derived(
    received >= 1
      ? data.kind === "shared"
        ? "已經轉進去"
        : "已經進帳"
      : received > 0
        ? `已進帳 ${money(flow.received)}`
        : connected
          ? "還沒進帳"
          : "帳戶沒接上，看不到進帳了沒",
  );
  const finished = (item: FlowItem) =>
    !plan &&
    flow.planned &&
    item.to !== null &&
    Math.round(item.done) >= Math.round(item.amount);
  /** 家庭的錢只看得到一部分時要說清楚，才不會以為對方沒出。 */
  const unseen = $derived(
    data.contributions
      .filter((row) => !row.connected && row.transferred <= 0)
      .map((row) => (row.owner === "me" ? "我" : "其他分頁")),
  );
  const progress = $derived(
    new Map(
      data.pots.map((row) => [
        row.pot.id,
        potProgress(row, { planned: data.planned, month, today }),
      ]),
    ),
  );
  const late = (item: FlowItem) =>
    !plan && connected && (progress.get(item.id)?.late ?? false);
  /** 不用轉出去的項目，花掉的比分配的多。 */
  const over = (item: FlowItem) =>
    !plan &&
    flow.planned &&
    item.to === null &&
    Math.round(item.actual - item.amount) > 0;
  const alert = (item: FlowItem) => late(item) || over(item);
  /** 收入減掉上面各項的那一塊，說清楚它不是可以花的預算。 */
  const restNote = $derived(
    flow.planned
      ? "還沒決定要用在哪裡"
      : connected
        ? "收入減掉上面的，不是可以花的預算"
        : "帳戶還沒接上，不知道花到哪裡",
  );
  function status(item: FlowItem) {
    if (plan)
      return item.day
        ? `每月 ${item.day} 日${item.to === null ? "扣" : "轉"}`
        : "";
    if (!flow.planned || item.direct) return "";
    if (over(item))
      return `花了 ${money(item.actual)}，超過 ${money(item.actual - item.amount)}`;
    if (!connected && item.actual <= 0) return "看不到";
    if (item.to === null)
      return item.actual > 0 ? `已花 ${money(item.actual)}` : "還沒花";
    if (finished(item)) return "已轉";
    if (late(item)) return `過了 ${Number(month.slice(5))}/${item.day}，還沒轉`;
    if (item.done > 0) return `已轉 ${money(item.done)}`;
    return item.day ? `${Number(month.slice(5))}/${item.day} 要轉` : "還沒轉";
  }
  /** 手機寬度有限，「台新銀行 1234」寫成「台新 1234」。 */
  const short = (text: string) => text.replaceAll("銀行 ", " ");
  function place(item: FlowItem) {
    if (plan) return item.to ?? "";
    if (item.direct) return "用自己的帳戶付掉";
    if (item.to === null)
      return item.actual > 0
        ? flow.planned
          ? `從${flow.hub} 付`
          : "已經花掉"
        : `留在${flow.hub}`;
    return `轉到${item.to}`;
  }
  const summary = $derived(
    `${sourceTitle} ${money(flow.total)}，分成${flow.groups
      .map((group) => `${group.name} ${money(group.amount)}`)
      .join("、")}`,
  );
</script>

{#snippet tank()}
  <!-- 與「水位」相同的水箱：淺色是預計，進帳後水色變深。 -->
  <span class="absolute inset-0 text-steel" aria-hidden="true">
    <span class="absolute inset-x-0 bottom-0 top-3 opacity-25">
      <WaterSurface edge="top" />
    </span>
    {#if received > 0}
      <span
        class="absolute inset-x-0 bottom-0 bg-current opacity-30"
        style:height={`calc((100% - 0.75rem) * ${received})`}
      ></span>
    {/if}
  </span>
{/snippet}

{#snippet itemRow(group: FlowGroup, item: FlowItem, thickness: number)}
  <span
    aria-hidden="true"
    class={`w-1 shrink-0 bg-current ${tones[group.id]}`}
    style:height={`${Math.max(4, thickness)}px`}
  ></span>
  <span class="min-w-0 flex-1 pl-3">{@render itemText(item)}</span>
{/snippet}

{#snippet itemText(item: FlowItem)}
  <span class="flex items-baseline justify-between gap-3">
    <span class="truncate text-sm font-semibold">{item.name}</span>
    <span class="shrink-0 text-sm font-semibold tabular-nums"
      >{money(item.amount)}</span
    >
  </span>
  {#if place(item) || status(item)}<span
      class={`flex items-center justify-between gap-3 text-caption ${alert(item) ? "font-medium text-coral" : "text-subtle"}`}
    >
      <span class="truncate">{alert(item) ? "" : place(item)}</span>
      <span class="flex shrink-0 items-center gap-1 tabular-nums">
        {#if finished(item)}<Check
            class="size-3.5 text-steel"
            aria-hidden="true"
          />{/if}{status(item)}
      </span>
    </span>{/if}
{/snippet}

{#snippet swatch(tone: string)}
  <!-- 三種顏色都有深淺，圖例不能只畫一種顏色。 -->
  <span
    aria-hidden="true"
    class={`flex h-2.5 w-5 overflow-hidden rounded-sm ${tone}`}
    ><span class="flex-1 bg-steel"></span><span class="flex-1 bg-ochre"
    ></span><span class="flex-1 bg-plum"></span></span
  >
{/snippet}

{#snippet groupHead(group: FlowGroup)}
  <span class="block truncate text-sm font-semibold">{group.name}</span>
  <span class="block whitespace-nowrap text-sm tabular-nums"
    >{money(group.amount)}
    <span class="text-caption">{flowShare(group, flow.total)}</span></span
  >
{/snippet}

<section aria-label="錢的流向" class="min-w-0">
  <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
    <div>
      <h2 class="text-base font-semibold">
        {plan
          ? plan.month === month
            ? "每月的錢怎麼分"
            : `${Number(plan.month.slice(5))} 月起每月的錢怎麼分`
          : flow.planned || flow.groups.length === 0
            ? "錢的流向"
            : "這個月的錢實際去了哪裡"}
      </h2>
      {#if !plan && unseen.length > 0 && flow.groups.length > 0}
        <p class="mt-0.5 text-caption text-subtle">
          {unseen.join("、")}的帳戶沒接上，看不到放了多少進來。
        </p>
      {/if}
      {#if flow.groups.length > 0}
        <p class="mt-0.5 text-caption text-subtle">
          <span class="md:hidden">從上往下流</span><span class="max-md:hidden"
            >從左往右流</span
          >，越寬代表錢越多。
        </p>
      {/if}
    </div>
    {#if plan && onPlan}
      <button
        type="button"
        class="min-h-10 text-sm font-semibold text-steel"
        onclick={onPlan}>改分配</button
      >
    {:else if flow.groups.length > 0 && flow.planned}
      <ul class="flex gap-4 text-caption text-subtle">
        <li class="flex items-center gap-1.5">
          {@render swatch("opacity-40")}預計
        </li>
        <li class="flex items-center gap-1.5">
          {@render swatch("md:opacity-70")}已轉或已花
        </li>
      </ul>
    {/if}
  </div>
  {#if flow.shortfall > 0 && flow.groups.length > 0}
    <p class="mt-2 text-caption text-coral">
      {plan
        ? `分配的比進來的多 ${money(flow.shortfall)}。`
        : `收入不夠 ${money(flow.shortfall)}。`}
    </p>
  {/if}

  {#if flow.groups.length === 0}
    <div class="py-12">
      <p class="text-sm font-medium">
        {month < today.slice(0, 7) ? "這個月沒有紀錄" : "這個月還沒有分配"}
      </p>
      {#if onPlan && month >= today.slice(0, 7)}
        <p class="mt-1 text-caption text-subtle">
          分配好以後，這裡會畫出錢從哪裡來、轉到哪裡去。
        </p>
        <button
          type="button"
          class="mt-3 min-h-10 text-sm font-semibold text-steel"
          onclick={onPlan}>開始分配</button
        >
      {/if}
    </div>
  {:else}
    <div
      class="mt-5 hidden min-w-0 overflow-x-auto pb-1 md:block"
      bind:clientWidth={width}
    >
      <div
        class="relative"
        style:width={`${chartWidth}px`}
        style:height={`${layout.height + 12}px`}
      >
        <svg
          role="img"
          aria-label={summary}
          width={chartWidth}
          height={layout.height}
          class="absolute left-0 top-3"
        >
          <defs>
            {#each flow.groups as group, index (group.id)}
              <linearGradient
                id={gradientId(index)}
                gradientUnits="userSpaceOnUse"
                x1={layout.tank.width}
                x2={layout.blockX}
                y1="0"
                y2="0"
                class={tones[group.id]}
              >
                <stop offset="0" stop-color="var(--color-steel)" />
                <stop offset="0.85" stop-color="currentColor" />
              </linearGradient>
            {/each}
          </defs>
          {#each layout.bands as item, index (item.id)}
            {@const fill = item.fromSource
              ? `url(#${gradientId(flow.groups.findIndex((group) => group.id === item.group))})`
              : "currentColor"}
            <g
              class={`transition-opacity duration-200 motion-reduce:transition-none ${tones[item.group]} ${dimmed(item.group, item.itemId) ? "opacity-25" : ""}`}
            >
              <path d={item.path} {fill} opacity="0.25" />
              {#if item.donePath}
                <path d={item.donePath} {fill} opacity="0.45" />
              {/if}
              <FlowCurrents paths={item.currents} seed={index} />
            </g>
          {/each}
        </svg>

        <div
          class="absolute left-0 flex flex-col justify-center overflow-hidden rounded-l-lg px-3 pt-3 lg:px-4"
          style:top={`${layout.tank.y}px`}
          style:width={`${layout.tank.width}px`}
          style:height={`${layout.tank.height + 12}px`}
        >
          {@render tank()}
          <div class="relative">
            <p class="text-sm font-semibold">{sourceTitle}</p>
            <p class="mt-0.5 text-lg font-semibold tabular-nums lg:text-xl">
              {money(flow.total)}
            </p>
            {#if flow.sources.length > 1}
              <ul class="mt-2 grid gap-1 text-caption">
                {#each flow.sources as source (source.id)}
                  <li>
                    {source.name}
                    <span class="tabular-nums">{money(source.amount)}</span>
                  </li>
                {/each}
              </ul>
            {/if}
            {#if flow.shortfall > 0}<p
                class="mt-1 text-caption font-medium text-coral"
              >
                不夠 {money(flow.shortfall)}
              </p>{/if}
            {#if plan}
              <p class="mt-2 text-caption">{payday}</p>
            {:else}
              <p class="mt-2 text-caption">進到{flow.hub}</p>
              <p class="text-caption">{sourceStatus}</p>
            {/if}
          </div>
        </div>

        {#each layout.blocks as block (block.group.id)}
          {@const group = block.group}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class={`absolute flex flex-col justify-center overflow-hidden rounded-md px-3 transition-opacity duration-200 motion-reduce:transition-none ${dimmed(group.id) ? "opacity-40" : ""}`}
            style:left={`${layout.blockX}px`}
            style:top={`${block.y + 12}px`}
            style:width={`${layout.blockWidth}px`}
            style:height={`${block.height}px`}
            onmouseenter={() => (focus = { group: group.id })}
            onmouseleave={() => (focus = null)}
          >
            <span
              aria-hidden="true"
              class={`absolute inset-0 bg-current ${tones[group.id]} ${group.id === REST_GROUP ? "opacity-15" : "opacity-35"}`}
            ></span>
            {#if group.done > 0}
              <span
                aria-hidden="true"
                class={`absolute inset-x-0 top-0 bg-current opacity-30 ${tones[group.id]}`}
                style:height={`${Math.min(100, (group.done / group.amount) * 100)}%`}
              ></span>
            {/if}
            <div class="relative">
              {@render groupHead(group)}
            </div>
          </div>
          {#if group.id === REST_GROUP}
            <p
              class="absolute flex items-center text-caption text-subtle"
              style:left={`${layout.blockX + layout.blockWidth + 12}px`}
              style:top={`${block.y + 12}px`}
              style:height={`${block.height}px`}
            >
              {restNote}
            </p>
          {/if}
          {#each block.items as row (row.item.id)}
            {@const target = { group: group.id, itemId: row.item.id }}
            <!-- 分配地圖只看不點；實際花掉的可以點開看明細。 -->
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <svelte:element
              this={plan ? "div" : "button"}
              type={plan ? undefined : "button"}
              class={`absolute flex items-center rounded-md text-left transition-opacity duration-200 focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none ${plan ? "" : "cursor-pointer"} ${dimmed(group.id, row.item.id) ? "opacity-40" : ""}`}
              style:left={`${layout.itemX}px`}
              style:top={`${row.y + 12}px`}
              style:width={`${layout.itemWidth}px`}
              style:height={`${row.height}px`}
              onclick={plan ? undefined : () => onOpenPot(row.item.id)}
              onmouseenter={() => (focus = target)}
              onmouseleave={() => (focus = null)}
              onfocus={() => (focus = target)}
              onblur={() => (focus = null)}
            >
              {@render itemRow(group, row.item, row.thickness)}
            </svelte:element>
          {/each}
        {/each}
      </div>
    </div>

    <div class="mt-5 md:hidden">
      <FlowColumn
        {flow}
        {summary}
        {sourceTitle}
        sourceStatus={plan
          ? payday
          : `${sourceDay}進${short(flow.hub)}，${sourceStatus}`}
        longStatus={false}
        {tones}
        {status}
        {finished}
        {alert}
        {restNote}
        place={(item) => short(place(item))}
        onOpenPot={plan ? undefined : onOpenPot}
      />
    </div>
  {/if}
</section>
