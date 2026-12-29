import {
  taipeiDateKey,
  type UsStockHoldingInput,
} from "@taiwan-fin-hub/shared";
import { saveStockQuotes, type StockQuote } from "../stock-quotes/repository";
import { fetchUsQuotes } from "./quotes";
import {
  listUsStockHoldings,
  saveUsStockHistory,
  saveUsStockHoldings,
} from "./repository";

export class UsStockNotFoundError extends Error {
  constructor(readonly symbol: string) {
    super("US stock not found.");
  }
}

/** 持倉清單用的列；市值為股數乘最近的股價，還沒有股價時為 null。 */
export async function getUsStockPositions(
  db: D1Database,
  quotes: StockQuote[],
) {
  const prices = new Map(quotes.map((quote) => [quote.symbol, quote]));
  return (await listUsStockHoldings(db)).map((row) => {
    const quote = prices.get(row.symbol);
    const marketValue = quote ? row.quantity * quote.price : null;
    const id = `us:${row.brokerNo}:${row.brokerAccount}:${row.symbol}`;
    return {
      id,
      connectorId: "us-stock",
      sourceId: id,
      assetType: "stock",
      symbol: row.symbol,
      name: row.name,
      brokerNo: row.brokerNo,
      brokerAccount: row.brokerAccount,
      market: "US",
      quantity: row.quantity,
      marketValue,
      cashBalance: null,
      costBasis: row.cost,
      unrealizedPnl: marketValue === null ? null : marketValue - row.cost,
      currency: "USD",
      asOfDate: quote?.quotedAt ?? row.updatedAt,
      trackedOnly: row.trackedOnly,
      owner: row.owner,
      // 盤中時間與當天漲跌只算台股；美股開盤時間不同，混在一起會誤導。
      quotedAt: null,
      dayChange: null,
      costSource: "provided" as const,
    };
  });
}

export async function refreshUsStocks(
  db: D1Database,
  fetcher: typeof fetch = fetch,
  now = new Date(),
) {
  const symbols = [
    ...new Set((await listUsStockHoldings(db)).map((row) => row.symbol)),
  ];
  if (symbols.length === 0) return [];
  const quotes = await fetchUsQuotes(symbols, fetcher, now);
  if (quotes.length) {
    await saveStockQuotes(db, quotes, now.toISOString());
    await saveUsStockHistory(db, taipeiDateKey(now), now.toISOString());
  }
  return quotes;
}

/** 新加的代號要查得到股價才存，避免打錯；原有的股數與成本不受報價來源影響。 */
export async function setUsStockHoldings(
  db: D1Database,
  input: UsStockHoldingInput,
  fetcher: typeof fetch = fetch,
  now = new Date(),
) {
  const known = new Set(
    (await listUsStockHoldings(db)).map((row) => row.symbol),
  );
  const added = input.holdings.filter(
    (row) => row.quantity > 0 && !known.has(row.symbol),
  );
  const quotes = await fetchUsQuotes(
    [...new Set(added.map((row) => row.symbol))],
    fetcher,
    now,
  );
  const found = new Map(quotes.map((quote) => [quote.symbol, quote.name]));
  const missing = added.find((row) => !found.has(row.symbol));
  if (missing) throw new UsStockNotFoundError(missing.symbol);
  const timestamp = now.toISOString();
  if (quotes.length) await saveStockQuotes(db, quotes, timestamp);
  await saveUsStockHoldings(db, input, found, timestamp);
  await saveUsStockHistory(db, taipeiDateKey(now), timestamp);
}

/** 美股開盤到收盤後一小時；以 UTC 取夏令與冬令時間的聯集。 */
export function isUsMarketOpen(now: Date) {
  const day = now.getUTCDay();
  const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
  return day >= 1 && day <= 5 && minute >= 13 * 60 + 30 && minute < 22 * 60;
}

export async function safelyRefreshUsStocks(db: D1Database, now = new Date()) {
  if (!isUsMarketOpen(now)) return;
  try {
    await refreshUsStocks(db, fetch, now);
  } catch (error) {
    console.error(
      "[us-stocks] 無法更新股價",
      error instanceof Error ? error.message : "unknown",
    );
  }
}
