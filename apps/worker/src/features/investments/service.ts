import {
  estimatedSellCost,
  taipeiDateKey,
  type InvestmentCostInput,
  type InvestmentCostSource,
} from "@taiwan-fin-hub/shared";
import { listStockQuotes, type StockQuote } from "../stock-quotes/repository";
import { getUsStockPositions } from "../us-stocks/service";
import { holdingCost } from "./cost";
import {
  listBrokerNames,
  listInvestmentTransactions,
  listInvestmentTransactionsInRange,
  listLatestInvestmentPositions,
  listTdccQuantities,
  loadCostInputs,
  saveCosts,
  type CostMovement,
  type InvestmentPageCursor,
  type TransactionPageCursor,
} from "./repository";
import type { MonthDateRange } from "../../platform/month-range";

export async function getInvestmentPage(
  db: D1Database,
  limit: number,
  cursor?: InvestmentPageCursor,
) {
  const [rows, brokerNames, quotes] = await Promise.all([
    listLatestInvestmentPositions(db, limit + 1, cursor),
    listBrokerNames(db),
    listStockQuotes(db),
  ]);
  const hasMore = rows.length > limit;
  const positions = await withCosts(
    db,
    rows.slice(0, limit).map((row) => ({
      ...withQuote(row, quotes),
      brokerName: (row.brokerNo && brokerNames.get(row.brokerNo)) || null,
    })),
  );
  const last = positions.at(-1);
  // 自己填的美股不在持倉表，接在最後一頁。
  const usStocks = hasMore ? [] : await getUsStockPositions(db, quotes);
  return {
    hasMore,
    last,
    positions: [
      ...positions,
      ...usStocks.map((row) => ({
        ...row,
        brokerName: brokerNames.get(row.brokerNo) ?? null,
      })),
    ],
  };
}

type PositionRow = Awaited<
  ReturnType<typeof listLatestInvestmentPositions>
>[number];

/** 盤中股價的日期比集保庫存新時，改用它換算市值；股數仍以集保為準。 */
function withQuote(row: PositionRow, quotes: StockQuote[]) {
  const quote =
    row.connectorId === "tdcc" && row.quantity
      ? quotes.find((item) => item.symbol === row.symbol)
      : undefined;
  if (
    !quote ||
    taipeiDateKey(new Date(quote.quotedAt)) <= row.asOfDate.slice(0, 10)
  )
    return { ...row, quotedAt: null, dayChange: null };
  return {
    ...row,
    marketValue: row.quantity! * quote.price,
    quotedAt: quote.quotedAt,
    /** 跟前一個交易日收盤比，這檔漲跌多少錢。 */
    dayChange:
      quote.previousClose === null
        ? null
        : row.quantity! * (quote.price - quote.previousClose),
  };
}

/** 集保的持股沒有成本，以使用者填的成本加上之後的買賣算出來。 */
async function withCosts<T extends PositionRow>(
  db: D1Database,
  rows: T[],
): Promise<(T & { costSource: InvestmentCostSource | null })[]> {
  const needsCost = (row: T) =>
    row.connectorId === "tdcc" &&
    row.costBasis === null &&
    (row.assetType === "stock" || row.assetType === "etf") &&
    Boolean(row.symbol && row.brokerNo && row.brokerAccount && row.quantity);
  const inputs = rows.some(needsCost) ? await loadCostInputs(db) : null;
  const keyOf = (row: {
    brokerNo: string | null;
    brokerAccount: string | null;
    symbol: string | null;
  }) => `${row.brokerNo}|${row.brokerAccount}|${row.symbol}`;
  const anchors = new Map(inputs?.anchors.map((row) => [keyOf(row), row]));
  const movements = new Map<string, CostMovement[]>();
  for (const row of inputs?.movements ?? []) {
    const list = movements.get(keyOf(row));
    if (list) list.push(row);
    else movements.set(keyOf(row), [row]);
  }
  return rows.map((row) => {
    if (!needsCost(row))
      return { ...row, costSource: row.costBasis === null ? null : "provided" };
    const result = holdingCost(
      { quantity: row.quantity!, asOfDate: row.asOfDate.slice(0, 10) },
      anchors.get(keyOf(row)),
      movements.get(keyOf(row)) ?? [],
    );
    if (!result || !("cost" in result))
      return { ...row, costSource: result?.source ?? null };
    return {
      ...row,
      costBasis: result.cost,
      // 與券商 App 一樣，先扣掉現在賣出的手續費與稅。
      unrealizedPnl:
        row.marketValue === null
          ? null
          : row.marketValue -
            estimatedSellCost({ ...row, marketValue: row.marketValue }) -
            result.cost,
      costSource: result.source,
    };
  });
}

export class InvestmentHoldingNotFoundError extends Error {}

/** 以每股平均成本記下目前庫存的總成本。 */
export async function setInvestmentCosts(
  db: D1Database,
  input: InvestmentCostInput,
  now = new Date(),
) {
  const { brokerNo, brokerAccount } = input;
  const held = await listTdccQuantities(db, brokerNo, brokerAccount);
  const saved = input.costs.flatMap(({ symbol, averageCost }) => {
    if (averageCost === null) return [];
    const position = held.get(symbol);
    if (!position) throw new InvestmentHoldingNotFoundError();
    return [
      {
        brokerNo,
        brokerAccount,
        symbol,
        quantity: position.quantity,
        cost: averageCost * position.quantity,
        asOfDate: position.asOfDate,
      },
    ];
  });
  const removed = input.costs
    .filter((row) => row.averageCost === null)
    .map(({ symbol }) => ({ brokerNo, brokerAccount, symbol }));
  await saveCosts(db, saved, removed, now.toISOString());
}

export async function getInvestmentTransactionPage(
  db: D1Database,
  limit: number,
  cursor?: TransactionPageCursor,
) {
  const rows = await listInvestmentTransactions(db, limit + 1, cursor);
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    hasMore,
    last,
    transactions: page.map(
      ({
        effectiveDate: _effectiveDate,
        updatedAt: _updatedAt,
        ...transaction
      }) => transaction,
    ),
  };
}

export async function getInvestmentTransactionsRange(
  db: D1Database,
  range: MonthDateRange,
  days?: string[],
) {
  const rows = await listInvestmentTransactionsInRange(db, range, days);
  return rows.map(
    ({
      effectiveDate: _effectiveDate,
      updatedAt: _updatedAt,
      ...transaction
    }) => transaction,
  );
}
