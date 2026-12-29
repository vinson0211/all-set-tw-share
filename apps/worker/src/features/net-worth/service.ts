import {
  calculateBankDepositValue,
  findBankHistoryDateBounds,
  listNetWorthChartHistory,
  listTaiwanStockChartHistory,
  loadDepositHistoryInput,
  loadBrokerHoldings,
  loadStockCostInputs,
  listNetWorthHistory,
  upsertBankDepositHistory,
  type NetWorthPageCursor,
} from "./repository";
import { BANK_SYNC_MONTHS } from "../../sources/sync-window";
import {
  buildAccountHistory,
  buildDepositHistory,
  createBrokerValuation,
  extendStockTotals,
  splitBrokerHistory,
} from "./reconstruct";

// 刪除資料來源時，存款歷史的重算須與刪除位於同一個 batch，因此提供 statements 給呼叫端組合。
export { bankDepositHistoryRebuildStatements } from "./repository";

type StockCostInputs = Awaited<ReturnType<typeof loadStockCostInputs>>;

/**
 * 投入成本中市值還沒進入走勢的部分（台幣），也就是回補的海外成本。前端算未實現損益時從成本扣除，
 * 只比較市值線涵蓋的持股；前端 `apps/web/src/features/overview/model/net-worth-chart.ts` 依同一個值讀取。
 */
export const STOCK_COST_UNVALUED_ASSET_TYPE = "stock_cost_unvalued";

/**
 * 海外市值進入走勢以前的海外成本（台幣，以目前匯率換算）：依海外成交累加買進金額，每個成交日一點；
 * 第一筆買進以前沒有點，視為 0。成交要能完整解釋海外市值第一個點的成本（容許 1% 內的四捨五入與
 * 手續費差距）才回補；海外賣出沒有原始成本、缺金額或匯率，或有成交以外取得的持股時回傳空陣列，
 * 維持從海外市值進入走勢那天起計入，不猜測買進時間。
 */
function backfillForeignCost(
  start: [string, number] | undefined,
  trades: StockCostInputs["foreignTrades"],
  ratesToTwd: StockCostInputs["ratesToTwd"],
): Array<[string, number]> {
  if (!start) return [];
  const [startDate, startCost] = start;
  const buys: Array<[string, number]> = [];
  for (const trade of trades) {
    if (trade.date > startDate) continue;
    const rate = trade.currency === "TWD" ? 1 : ratesToTwd[trade.currency];
    if (trade.code !== "B" || trade.amount === null || rate === undefined)
      return [];
    buys.push([trade.date, Math.abs(trade.amount) * rate]);
  }
  buys.sort(([a], [b]) => a.localeCompare(b));
  const byDate = new Map<string, number>();
  let cost = 0;
  for (const [date, amount] of buys) {
    cost += amount;
    // 第一個點當天的成交已含在快照成本裡，只回補之前的日期。
    if (date < startDate) byDate.set(date, cost);
  }
  if (Math.abs(startCost - cost) > Math.max(1, startCost * 0.01)) return [];
  return [...byDate];
}

/**
 * 股票投入成本走勢（台幣），供走勢圖與股票市值比較，差距即未實現損益。
 * 台股以最新券商快照的成本為基準，依成交往回推：扣掉之後的買進金額、加回之後賣出部位的原始成本；
 * 輸出為階梯序列（每個成交日一點），最早一筆成交之前沿用回推到的成本（涵蓋查詢年限以前的持股）。
 * 賣出缺少原始成本（缺漏或 0）時不再往前推。海外成本取快照日的來源成本，以目前匯率換算，從海外
 * 市值進入走勢那天起計入；更早的日期依海外成交回推到買進日（`backfillForeignCost`），並另外輸出
 * 其中尚無市值的海外成本（`STOCK_COST_UNVALUED_ASSET_TYPE`）。成本無法與市值線對應時回傳空陣列，不畫出誤導的差距：
 * 集保有不屬於直接券商的持股、最新快照有缺成本的持倉，或外幣缺少匯率。
 */
export function buildStockCostHistory(inputs: StockCostInputs) {
  if (inputs.uncoveredTdccHoldings > 0) return [];
  const anchorDate = inputs.positions.at(-1)?.date;
  if (!anchorDate) return [];
  const anchor = inputs.positions.filter((row) => row.date === anchorDate);
  if (anchor.some((row) => row.missing > 0)) return [];

  const toTwd = (row: StockCostInputs["positions"][number]) => {
    if (row.currency === "TWD") return row.cost;
    const rate = inputs.ratesToTwd[row.currency];
    return rate === undefined ? (row.cost === 0 ? 0 : null) : row.cost * rate;
  };

  const taiwan: Array<[string, number]> = [];
  const taiwanAnchor = anchor.filter((row) => !row.foreign_market);
  let cost: number | undefined;
  for (const row of taiwanAnchor) {
    const value = toTwd(row);
    if (value === null) return [];
    cost = (cost ?? 0) + value;
  }
  if (cost !== undefined) {
    const byDate = new Map<string, { buys: number; sold: number | null }>();
    for (const trade of inputs.trades) {
      if (trade.date > anchorDate) continue;
      const day = byDate.get(trade.date) ?? { buys: 0, sold: 0 };
      if (trade.code === "B") {
        if (trade.amount === null) day.sold = null;
        else day.buys += Math.abs(trade.amount);
      } else if (
        // 券商查不到買進成本的賣出會回 0，與缺漏同樣視為未知。
        trade.realizedCost === null ||
        trade.realizedCost <= 0 ||
        day.sold === null
      ) {
        day.sold = null;
      } else {
        day.sold += trade.realizedCost;
      }
      byDate.set(trade.date, day);
    }
    taiwan.push([anchorDate, cost]);
    let complete = true;
    for (const [date, day] of [...byDate].sort(([a], [b]) =>
      b.localeCompare(a),
    )) {
      taiwan.push([date, cost]);
      if (day.sold === null) {
        complete = false;
        break;
      }
      cost = cost - day.buys + day.sold;
    }
    if (complete) taiwan.push(["1900-01-01", cost]);
    taiwan.reverse();
  }

  const foreign = new Map<string, number>();
  if (inputs.foreignStartDate) {
    for (const row of inputs.positions) {
      if (!row.foreign_market || row.date < inputs.foreignStartDate) continue;
      if (row.missing > 0) return [];
      const value = toTwd(row);
      if (value === null) return [];
      foreign.set(row.date, (foreign.get(row.date) ?? 0) + value);
    }
  }

  const foreignSeries = [...foreign].sort(([a], [b]) => a.localeCompare(b));
  const foreignValueStart = foreignSeries[0]?.[0];
  const foreignBackfill = backfillForeignCost(
    foreignSeries[0],
    inputs.foreignTrades,
    inputs.ratesToTwd,
  );
  const taiwanByDate = new Map(taiwan);
  const foreignByDate = new Map([...foreignBackfill, ...foreignSeries]);
  const dates = [
    ...new Set([...taiwanByDate.keys(), ...foreignByDate.keys()]),
  ].sort();
  // 依日期合併兩條階梯序列。台股回推中斷時，仍須保留較早的海外成本供後續日期沿用。
  let taiwanCost = taiwan.length > 0 ? undefined : 0;
  let foreignCost = 0;
  return dates.flatMap((date) => {
    taiwanCost = taiwanByDate.get(date) ?? taiwanCost;
    foreignCost = foreignByDate.get(date) ?? foreignCost;
    if (taiwanCost === undefined) return [];
    const cost = {
      date,
      netWorth: Math.round(taiwanCost + foreignCost),
      assetType: "stock_cost",
      source: "cost",
    };
    if (foreignBackfill.length === 0 || foreignValueStart === undefined)
      return [cost];
    // 與成本同樣逐點輸出，海外市值進入走勢那天起為 0；前端依日期沿用前值。
    return [
      cost,
      {
        date,
        netWorth: date < foreignValueStart ? Math.round(foreignCost) : 0,
        assetType: STOCK_COST_UNVALUED_ASSET_TYPE,
        source: "cost",
      },
    ];
  });
}

/** mine 不含標記為只追蹤的帳戶；all 包含全部帳戶。 */
export type NetWorthChartScope = "mine" | "all";

type ChartRow = {
  date: string;
  netWorth: number;
  assetType: string;
  source: string;
};

/** 走勢的起點：能倒推存款的最早日期。沒有存款帳戶時為 null。 */
export async function getNetWorthHistoryStart(db: D1Database) {
  return (
    buildDepositHistory(
      await loadDepositHistoryInput(db),
      BANK_SYNC_MONTHS,
      true,
    )?.start ?? null
  );
}

/** 在集保最早的總市值以前，接上由庫存與收盤價算出的市值。 */
function withEarlierStock(
  rows: Awaited<ReturnType<typeof listTaiwanStockChartHistory>>,
  holdings: Awaited<ReturnType<typeof loadBrokerHoldings>>,
  start: string | null | undefined,
) {
  const first = rows[0];
  if (!first?.fromTdcc || !holdings || !start || first.date <= start)
    return { rows, complete: true };
  const earlier = extendStockTotals(first.date, start, holdings);
  return {
    complete: earlier.complete,
    rows: [
      ...earlier.points.map(({ date, value }) => ({
        ...first,
        date,
        netWorth: value,
      })),
      ...rows,
    ],
  };
}

/** 集保總市值扣掉只追蹤的券商帳戶；缺少收盤價而算不出來的日期不輸出。 */
function excludeTrackedBrokers(
  rows: Awaited<ReturnType<typeof listTaiwanStockChartHistory>>,
  holdings: Awaited<ReturnType<typeof loadBrokerHoldings>>,
) {
  if (!holdings) return rows;
  const trackedValue = createBrokerValuation(holdings);
  return rows.flatMap((row) => {
    if (!row.fromTdcc) return [row];
    const value = trackedValue(row.date);
    return value === null
      ? []
      : [{ ...row, netWorth: Math.round(row.netWorth - value) }];
  });
}

/** 各序列從同一天開始：起點以前的紀錄收合成起點當天的一點。 */
function startSeriesAt(rows: ChartRow[], start: string) {
  const opening = new Map<string, ChartRow>();
  const result: ChartRow[] = [];
  for (const row of rows) {
    const key = `${row.source}|${row.assetType}`;
    if (row.date > start) result.push(row);
    else opening.set(key, { ...row, date: start });
  }
  return [...opening.values(), ...result];
}

export async function getNetWorthChartHistory(
  db: D1Database,
  scope: NetWorthChartScope = "mine",
) {
  const [
    stored,
    taiwanStock,
    costInputs,
    depositInput,
    holdings,
    trackedHoldings,
  ] = await Promise.all([
    listNetWorthChartHistory(db, scope === "mine"),
    listTaiwanStockChartHistory(db),
    loadStockCostInputs(db),
    loadDepositHistoryInput(db),
    loadBrokerHoldings(db, false),
    scope === "mine" ? loadBrokerHoldings(db, true) : null,
  ]);
  const deposits = buildDepositHistory(
    depositInput,
    BANK_SYNC_MONTHS,
    scope === "all",
  );
  const isDeposit = (row: ChartRow) =>
    row.source === "bank" && row.assetType === "deposit";
  const stock = withEarlierStock(taiwanStock, holdings, deposits?.start);
  const stockRows: ChartRow[] = excludeTrackedBrokers(
    stock.rows,
    trackedHoldings,
  ).map(({ fromTdcc: _fromTdcc, ...row }) => row);
  const rows: ChartRow[] = [
    // 已倒推的期間改用逐帳戶計算的存款；更早的既有紀錄保留。
    ...stored.filter(
      (row) => !isDeposit(row) || !deposits || row.date < deposits.start,
    ),
    ...(deposits?.points ?? []).map(({ date, value }) => ({
      date,
      netWorth: value,
      assetType: "deposit",
      source: "bank",
    })),
    ...stockRows,
    ...buildStockCostHistory(costInputs),
  ].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.source.localeCompare(b.source) ||
      a.assetType.localeCompare(b.assetType),
  );
  // 只有股票有較早的紀錄時，存款加入那天會像突然增加資產，因此一律從存款的起點開始。
  const depositStart = rows.find(isDeposit)?.date;
  if (!depositStart) return rows;
  // 反過來，匯入較早的明細後收盤價還沒補齊時，存款會比股票早開始；先從兩者都有的那天開始，
  // 補齊後自動往前延伸。沒有匯入時的範圍不受影響。
  const stockStart = stock.complete ? undefined : stockRows[0]?.date;
  if (!stockStart || !deposits) return startSeriesAt(rows, depositStart);
  const ready = stockStart < deposits.synced ? stockStart : deposits.synced;
  return startSeriesAt(rows, ready > depositStart ? ready : depositStart);
}

/** 逐帳戶的存款走勢，供資產頁依選取的金融機構加總。 */
export async function getAccountHistory(db: D1Database) {
  return buildAccountHistory(
    await loadDepositHistoryInput(db),
    BANK_SYNC_MONTHS,
  );
}

/** 逐證券戶的台股市值走勢，從存款的起點開始；只有集保的總市值可以拆。 */
export async function getBrokerHistory(db: D1Database) {
  const [totals, holdings, start] = await Promise.all([
    listTaiwanStockChartHistory(db),
    loadBrokerHoldings(db, false),
    getNetWorthHistoryStart(db),
  ]);
  if (!holdings?.largest) return [];
  return splitBrokerHistory(
    withEarlierStock(totals, holdings, start)
      .rows.filter((row) => row.fromTdcc && (!start || row.date >= start))
      .map((row) => ({ date: row.date, value: row.netWorth })),
    holdings,
    holdings.largest,
  );
}

export async function getNetWorthPage(
  db: D1Database,
  limit: number,
  cursor?: NetWorthPageCursor,
) {
  const rows = await listNetWorthHistory(db, limit + 1, cursor);
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    hasMore,
    last,
    history: page.map(({ id: _id, ...row }) => row).reverse(),
  };
}

export function dateFromIso(iso: string) {
  return iso.slice(0, 10);
}

export async function rebuildBankDepositHistory(
  db: D1Database,
  dates: string[],
) {
  if (dates.length === 0) return;
  const points = [];
  for (const date of dates) {
    points.push({ date, netWorth: await calculateBankDepositValue(db, date) });
  }
  await upsertBankDepositHistory(db, points, new Date().toISOString());
}

export async function rebuildBankDepositHistoryRange(
  db: D1Database,
  from?: string,
  to?: string,
) {
  const bounds = await findBankHistoryDateBounds(db);
  if (!bounds?.minDate || !bounds.maxDate) return { dates: 0 };
  const resolvedFrom = from ?? bounds.minDate;
  const resolvedTo = to ?? bounds.maxDate;
  if (resolvedFrom > resolvedTo) return { dates: 0 };
  const dates = enumerateDates(resolvedFrom, resolvedTo);
  await rebuildBankDepositHistory(db, dates);
  return { dates: dates.length, from: resolvedFrom, to: resolvedTo };
}

function enumerateDates(from: string, to: string) {
  const dates: string[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date);
  return dates;
}

export function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
