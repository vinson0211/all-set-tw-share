<script lang="ts">
  import { Area, LineChart } from "layerchart";
  import {
    ChartContainer,
    ChartTooltip,
    type ChartConfig,
  } from "@/shared/ui/chart";
  import { formatCompactTwd, formatCurrency } from "@/shared/format/financial";
  import { moneyState } from "@/shared/state/money-visibility.svelte";
  import {
    TREND_RANGES,
    trendInRange,
    type TrendPoint,
    type TrendRange,
  } from "../model/asset-chart";

  /** 選中的那一家（或全部資產）過去的變化。 */
  let {
    points,
    label,
    today,
    color,
    loading = false,
    failed = false,
  }: {
    points: TrendPoint[];
    label: string;
    today: string;
    color: string;
    loading?: boolean;
    failed?: boolean;
  } = $props();

  const uid = $props.id();
  const gradientId = `asset-trend-${uid.replace(/:/g, "")}`;
  let range = $state<TrendRange>(3);
  const shown = $derived(trendInRange(points, range, today));
  const first = $derived(shown[0]);
  const last = $derived(shown.at(-1));
  const change = $derived(first && last ? last.value - first.value : 0);
  const config: ChartConfig = $derived({ value: { label, color } });
  const day = (date: string) =>
    `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
  /** 從哪一天開始比；紀錄比期間短時寫實際的日期。 */
  const xValue = (point: TrendPoint) => new Date(`${point.date}T00:00:00`);
  const axisDate = (value: unknown) => {
    const date = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(date.getTime())
      ? ""
      : `${date.getMonth() + 1}/${date.getDate()}`;
  };
</script>

<div class="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
  <div class="min-w-0">
    <p class="truncate text-sm font-semibold">{label}</p>
    <p class="mt-0.5 text-caption tabular-nums text-subtle">
      {#if first && last && shown.length > 1}
        {day(first.date)} 到今天
        <span
          class={`ml-1 text-sm font-semibold ${moneyState.hidden || Math.round(change) === 0 ? "text-subtle" : change > 0 ? "text-moss" : "text-coral"}`}
        >
          {#if moneyState.hidden}
            {formatCurrency(change)}
          {:else if Math.round(change) === 0}
            沒有變化
          {:else}
            {change > 0 ? "+" : "−"}{formatCurrency(
              Math.abs(change),
            )}{first.value > 0
              ? `（${change > 0 ? "+" : "−"}${Math.abs((change / first.value) * 100).toFixed(1)}%）`
              : ""}
          {/if}
        </span>
      {:else}
        過去的變化
      {/if}
    </p>
  </div>
  <div
    role="group"
    aria-label="走勢期間"
    class="flex rounded-lg bg-ink/5 p-0.5 max-sm:w-full"
  >
    {#each TREND_RANGES as option (option.label)}
      <button
        type="button"
        aria-pressed={range === option.months}
        onclick={() => (range = option.months)}
        class={`min-h-9 flex-1 cursor-pointer rounded-md px-3 text-caption font-medium whitespace-nowrap ${range === option.months ? "bg-card text-ink shadow-xs" : "text-subtle hover:text-ink"}`}
        >{option.label}</button
      >
    {/each}
  </div>
</div>

{#if loading || failed || shown.length < 2}
  <p class="mt-3 grid h-52 place-items-center text-center text-sm text-subtle">
    {loading
      ? "載入走勢中…"
      : failed
        ? "走勢暫時無法載入。"
        : "還沒有過去的紀錄，之後每次同步會慢慢累積。"}
  </p>
{:else}
  <ChartContainer {config} class="mt-3 h-52 min-h-52 w-full min-w-0 md:h-60">
    <LineChart
      data={shown}
      x={xValue}
      series={[{ key: "value", label, value: "value", color }]}
      padding={{ top: 12, right: 14, bottom: 24, left: 44 }}
      yBaseline={null}
      yNice={true}
      axis={true}
      grid={false}
      props={{
        xAxis: { format: axisDate, tickSpacing: 90, tickMarks: false },
        yAxis: {
          format: (value: unknown) => formatCompactTwd(Number(value)),
          ticks: 3,
          tickMarks: false,
          grid: { opacity: 0.35 },
        },
        highlight: { points: true, lines: true },
      }}
    >
      {#snippet tooltip()}
        <ChartTooltip
          titleFormatter={(point) =>
            (point as TrendPoint).date.replaceAll("-", "/")}
          valueFormatter={(value) => formatCurrency(Number(value))}
        />
      {/snippet}
      {#snippet marks({ context })}
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color={color} stop-opacity="0.22" />
            <stop offset="100%" stop-color={color} stop-opacity="0.01" />
          </linearGradient>
        </defs>
        <Area
          seriesKey="value"
          fill={`url(#${gradientId})`}
          line={{
            strokeWidth: 2.5,
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
          }}
        />
        {#if last}
          <circle
            cx={context.xScale(xValue(last))}
            cy={context.yScale(last.value)}
            r="4.5"
            fill={color}
            stroke="var(--color-paper)"
            stroke-width="2"
            pointer-events="none"
          />
        {/if}
      {/snippet}
    </LineChart>
  </ChartContainer>
{/if}
