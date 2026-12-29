import {
  holdingTitle,
  listInvestmentHoldings,
} from "@/data/investments/holding-groups";
import type { InvestmentRow } from "@/data/investments/types";
import type {
  AccountHistoryRow,
  BrokerHistoryRow,
  NetWorthHistoryRow,
} from "@/data/assets/types";

export type TrendPoint = { date: string; value: number };
type SeriesRow = { series: string; date: string; value: number };

/** 各序列只有變動的日期；逐日沿用前值後加總。 */
export function sumSeries(rows: readonly SeriesRow[]): TrendPoint[] {
  const current = new Map<string, number>();
  const points: TrendPoint[] = [];
  for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    current.set(row.series, row.value);
    const value = [...current.values()].reduce((sum, item) => sum + item, 0);
    const last = points.at(-1);
    if (last?.date === row.date) last.value = value;
    else points.push({ date: row.date, value });
  }
  return points;
}

/** 某一類資產的走勢；`all` 為全部資產，不含負債。 */
export function categoryTrend(
  rows: readonly NetWorthHistoryRow[],
  category: "all" | "investments" | "crypto",
) {
  const matches = (row: NetWorthHistoryRow) => {
    // 投入成本不是資產。
    if (row.assetType.startsWith("stock_cost")) return false;
    if (category === "all") return true;
    if (row.source === "manual") return false;
    return category === "crypto"
      ? row.assetType === "crypto"
      : row.assetType === "stock" || row.assetType === "fund";
  };
  const series = rows.filter(matches).map((row) => ({
    series: `${row.source}|${row.assetType}`,
    date: row.date,
    value: row.netWorth,
  }));
  if (category !== "all") return sumSeries(series);
  // 手動資產（房子、車子）登錄以前就有了，沿用第一筆，合計才不會在登錄那天跳升。
  const start = series.reduce(
    (first, row) => (first && first < row.date ? first : row.date),
    "",
  );
  const opening = new Map<string, SeriesRow>();
  for (const row of series) {
    const first = opening.get(row.series);
    if (row.series.startsWith("manual|") && (!first || row.date < first.date))
      opening.set(row.series, row);
  }
  return sumSeries([
    ...[...opening.values()].map((row) => ({ ...row, date: start })),
    ...series,
  ]);
}

/** 指定手動資產的走勢；每筆資產是一個序列。 */
export function manualTrend(
  rows: readonly NetWorthHistoryRow[],
  assets: readonly { id: string }[],
) {
  const ids = new Set(assets.map((asset) => asset.id));
  return sumSeries(
    rows
      .filter((row) => row.source === "manual" && ids.has(row.assetType))
      .map((row) => ({
        series: row.assetType,
        date: row.date,
        value: row.netWorth,
      })),
  );
}

/** 某位家人的全部資產：存款、證券戶與手動資產逐日加總。 */
export function householdTrend(input: {
  accounts: readonly AccountHistoryRow[];
  accountIds: readonly string[];
  brokers: readonly BrokerHistoryRow[];
  brokerKeys: readonly string[];
  history: readonly NetWorthHistoryRow[];
  manualAssets: readonly { id: string }[];
}) {
  const parts = [
    accountsTrend(input.accounts, input.accountIds),
    brokersTrend(input.brokers, input.brokerKeys),
    manualTrend(input.history, input.manualAssets),
  ].filter((points) => points.length);
  const start = parts.map((points) => points[0]!.date).sort()[0];
  return sumSeries(
    parts.flatMap((points, index) => [
      // 較晚才開始記錄的沿用第一筆，合計才不會在那天跳升。
      { series: String(index), date: start!, value: points[0]!.value },
      ...points.map((point) => ({ series: String(index), ...point })),
    ]),
  );
}

/** 對帳單持股走勢只取有完整收盤價的日子；缺值不補 0，也不往前補。 */
export function statementTrendPoints(
  points: readonly { date: string; value: number | null }[],
): TrendPoint[] {
  return points.flatMap((point) =>
    point.value == null ? [] : [{ date: point.date, value: point.value }],
  );
}

export function brokersTrend(
  rows: readonly BrokerHistoryRow[],
  brokerKeys: readonly string[],
) {
  const keys = new Set(brokerKeys);
  return sumSeries(
    rows
      .filter((row) => keys.has(row.broker))
      .map((row) => ({
        series: row.broker,
        date: row.date,
        value: row.netWorth,
      })),
  );
}

export function accountsTrend(
  rows: readonly AccountHistoryRow[],
  accountIds: readonly string[],
) {
  const ids = new Set(accountIds);
  return sumSeries(
    rows
      .filter((row) => ids.has(row.accountId))
      .map((row) => ({
        series: row.accountId,
        date: row.date,
        value: row.netWorth,
      })),
  );
}

export const TREND_RANGES = [
  { months: 1, label: "1 個月" },
  { months: 3, label: "3 個月" },
  { months: 12, label: "1 年" },
  { months: null, label: "全部" },
] as const;
export type TrendRange = (typeof TREND_RANGES)[number]["months"];

/** 只留期間內的點；期間起點沿用前一筆，線才會從起點開始畫，並延伸到今天。 */
export function trendInRange(
  points: readonly TrendPoint[],
  months: TrendRange,
  today: string,
): TrendPoint[] {
  const last = points.at(-1);
  if (!last) return [];
  const extended =
    last.date < today
      ? [...points, { date: today, value: last.value }]
      : points;
  if (months === null) return [...extended];
  const [year, month, day] = today.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year!, month! - months, 0)).getUTCDate();
  const from = new Date(
    Date.UTC(year!, month! - 1 - months, Math.min(day!, lastDay)),
  )
    .toISOString()
    .slice(0, 10);
  const before = extended.filter((point) => point.date <= from).at(-1);
  return [
    ...(before ? [{ date: from, value: before.value }] : []),
    ...extended.filter((point) => point.date > from),
  ];
}

export type PieItem = {
  key: string;
  label: string;
  value: number;
  color: string;
};
export type PieSlice = PieItem & { share: number; start: number; end: number };

/** 依金額排出圓餅的角度（弧度，由正上方順時針）；沒有金額的不畫。 */
export function pieSlices(items: readonly PieItem[]): PieSlice[] {
  const shown = items.filter((item) => item.value > 0);
  const total = shown.reduce((sum, item) => sum + item.value, 0);
  let angle = 0;
  return shown.map((item) => {
    const share = item.value / total;
    const start = angle;
    angle += share * Math.PI * 2;
    return { ...item, share, start, end: angle };
  });
}

export const PIE_SIZE = 300;
const PIE_CENTER = PIE_SIZE / 2;
const PIE_INNER = 66;
export const PIE_OUTER = 104;

export const pointAt = (radius: number, angle: number) =>
  [
    PIE_CENTER + radius * Math.sin(angle),
    PIE_CENTER - radius * Math.cos(angle),
  ] as const;

/** 圓環上的一塊。 */
export function arcPath(start: number, end: number, outer: number) {
  // 整圈時起訖點重合，畫不出來，留一點點縫。
  const stop = Math.min(end, start + Math.PI * 2 - 0.0001);
  const large = stop - start > Math.PI ? 1 : 0;
  const [x0, y0] = pointAt(outer, start);
  const [x1, y1] = pointAt(outer, stop);
  const [x2, y2] = pointAt(PIE_INNER, stop);
  const [x3, y3] = pointAt(PIE_INNER, start);
  return `M${x0} ${y0}A${outer} ${outer} 0 ${large} 1 ${x1} ${y1}L${x2} ${y2}A${PIE_INNER} ${PIE_INNER} 0 ${large} 0 ${x3} ${y3}Z`;
}

export const sharePercent = (share: number) =>
  share > 0 && share < 0.01 ? "不到 1%" : `${Math.round(share * 100)}%`;

/** 持股組合：同一檔放在不同證券戶時合併，依市值由大到小；前八檔各有顏色，其餘灰色。 */
export function holdingItems(
  rows: readonly InvestmentRow[],
  rates: Readonly<Record<string, number>>,
): PieItem[] {
  const merged = new Map<string, { label: string; value: number }>();
  for (const { row, valueTwd } of listInvestmentHoldings(rows, rates)
    .holdings) {
    const key = row.symbol || row.name;
    const item = merged.get(key) ?? { label: holdingTitle(row), value: 0 };
    item.value += valueTwd ?? 0;
    merged.set(key, item);
  }
  return [...merged]
    .map(([key, item]) => ({ key, ...item }))
    .sort((a, b) => b.value - a.value)
    .map((item, index) => ({
      ...item,
      color:
        index < 8
          ? `var(--holding-${index + 1})`
          : "color-mix(in oklab, var(--color-ink) 35%, var(--color-paper))",
    }));
}
