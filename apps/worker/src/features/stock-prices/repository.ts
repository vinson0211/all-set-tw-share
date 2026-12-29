import { trackedOnlyBrokerSql } from "../../db";

export type StockPriceRequest = { symbol: string; lastDate: string | null };

/**
 * 下一檔需要補收盤價的集保持股，只追蹤帳戶的優先。只有券商帳戶被標記為只追蹤時才需要拆分市值；
 * 已賣出的持股抓過一次就不再更新。保留原生 SQL：跨表 CTE。
 */
export async function findDueStockPrice(
  db: D1Database,
  input: { from: string; staleBefore: string },
) {
  return db
    .prepare(
      `WITH held AS (
        SELECT symbol, ${trackedOnlyBrokerSql("position")} AS tracked
        FROM investment_positions position
        WHERE connector_id = 'tdcc' AND asset_type IN ('stock', 'etf')
          AND quantity > 0
          AND as_of_date = (
            SELECT MAX(as_of_date) FROM investment_positions
            WHERE connector_id = 'tdcc' AND asset_type IN ('stock', 'etf')
          )
      ), needed AS (
        SELECT symbol, 1 AS held, tracked FROM held
        UNION
        SELECT symbol, 0, ${trackedOnlyBrokerSql("trade")}
        FROM investment_transactions trade
        WHERE connector_id = 'tdcc' AND asset_type IN ('stock', 'etf')
          AND trade_date >= ?1
      )
      SELECT needed.symbol,
        CASE WHEN fetched.fetched_from <= ?1 THEN
          (SELECT MAX(price.date) FROM stock_daily_prices price
           WHERE price.symbol = needed.symbol) END AS lastDate
      FROM needed
      LEFT JOIN stock_price_fetches fetched ON fetched.symbol = needed.symbol
      WHERE needed.symbol IS NOT NULL
        AND EXISTS (SELECT 1 FROM tracked_only_assets WHERE kind = 'broker')
      GROUP BY needed.symbol
      HAVING fetched.fetched_at IS NULL
        OR fetched.fetched_from IS NULL OR fetched.fetched_from > ?1
        OR (MAX(needed.held) = 1 AND fetched.fetched_at < ?2)
      ORDER BY MAX(needed.tracked) DESC, fetched.fetched_at, needed.symbol
      LIMIT 1`,
    )
    .bind(input.from, input.staleBefore)
    .first<StockPriceRequest>();
}

export async function saveStockPrices(
  db: D1Database,
  symbol: string,
  prices: Array<{ date: string; close: number }>,
  /** 這次從哪一天開始查。 */
  from: string,
  now: string,
) {
  await db.batch([
    db
      .prepare(
        `INSERT INTO stock_daily_prices (symbol, date, close)
         SELECT ?1, value->>'date', value->>'close' FROM json_each(?2) WHERE true
         ON CONFLICT (symbol, date) DO UPDATE SET close = excluded.close`,
      )
      .bind(symbol, JSON.stringify(prices)),
    db
      .prepare(
        `INSERT INTO stock_price_fetches (symbol, fetched_at, fetched_from)
         VALUES (?1, ?2, ?3)
         ON CONFLICT (symbol) DO UPDATE SET
          fetched_at = excluded.fetched_at,
          fetched_from = MIN(COALESCE(fetched_from, excluded.fetched_from), excluded.fetched_from)`,
      )
      .bind(symbol, now, from),
  ]);
}
