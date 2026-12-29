import { createDrizzle, sanitizeDatabaseError, stockQuotes } from "../../db";

export type StockQuote = {
  symbol: string;
  price: number;
  /** 前一個交易日的收盤價；來源沒有提供時為 null。 */
  previousClose: number | null;
  /** 成交時間，ISO 8601。 */
  quotedAt: string;
};

/** 集保目前持有的股票與 ETF。 */
export async function listHeldSymbols(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT symbol FROM investment_positions
       WHERE connector_id = 'tdcc' AND asset_type IN ('stock', 'etf')
         AND quantity > 0 AND symbol IS NOT NULL
         AND as_of_date = (
           SELECT MAX(as_of_date) FROM investment_positions
           WHERE connector_id = 'tdcc' AND asset_type IN ('stock', 'etf')
         )
       ORDER BY symbol`,
    )
    .all<{ symbol: string }>();
  return results.map((row) => row.symbol);
}

export async function listStockQuotes(db: D1Database): Promise<StockQuote[]> {
  return createDrizzle(db)
    .select({
      symbol: stockQuotes.symbol,
      price: stockQuotes.price,
      previousClose: stockQuotes.previousClose,
      quotedAt: stockQuotes.quotedAt,
    })
    .from(stockQuotes)
    .all()
    .catch((error) => {
      throw sanitizeDatabaseError(error);
    });
}

export async function saveStockQuotes(
  db: D1Database,
  quotes: StockQuote[],
  now: string,
) {
  await db
    .prepare(
      `INSERT INTO stock_quotes (symbol, price, previous_close, quoted_at, updated_at)
       SELECT value->>'symbol', value->>'price', value->>'previousClose', value->>'quotedAt', ?2
       FROM json_each(?1) WHERE true
       ON CONFLICT (symbol) DO UPDATE SET
         price = excluded.price, previous_close = excluded.previous_close,
         quoted_at = excluded.quoted_at, updated_at = excluded.updated_at`,
    )
    .bind(JSON.stringify(quotes), now)
    .run();
}
