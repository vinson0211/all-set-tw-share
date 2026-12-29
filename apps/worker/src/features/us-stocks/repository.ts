import { brokerOwnerSql, trackedOnlyBrokerSql } from "../../db";
import type { UsStockHoldingInput } from "@taiwan-fin-hub/shared";

export type UsStockHolding = {
  brokerNo: string;
  brokerAccount: string;
  symbol: string;
  name: string;
  quantity: number;
  /** 總成本，美元。 */
  cost: number;
  updatedAt: string;
  trackedOnly: boolean;
  owner: string | null;
};

export async function listUsStockHoldings(
  db: D1Database,
): Promise<UsStockHolding[]> {
  const { results } = await db
    .prepare(
      `SELECT held.broker_no AS brokerNo, held.broker_account AS brokerAccount,
        held.symbol, held.name, held.quantity, held.cost,
        held.updated_at AS updatedAt,
        ${trackedOnlyBrokerSql("held")} AS trackedOnly,
        ${brokerOwnerSql("held")} AS owner
       FROM us_stock_holdings held ORDER BY held.symbol`,
    )
    .all<Omit<UsStockHolding, "trackedOnly"> & { trackedOnly: number }>();
  return results.map((row) => ({ ...row, trackedOnly: row.trackedOnly === 1 }));
}

/** 股數為 0 的移除，其餘新增或更新。沒有查到名稱時不蓋掉原本的。 */
export async function saveUsStockHoldings(
  db: D1Database,
  input: UsStockHoldingInput,
  names: ReadonlyMap<string, string | null>,
  now: string,
) {
  const { brokerNo, brokerAccount } = input;
  await db.batch(
    input.holdings.map(({ symbol, quantity, cost }) =>
      quantity === 0
        ? db
            .prepare(
              "DELETE FROM us_stock_holdings WHERE broker_no = ?1 AND broker_account = ?2 AND symbol = ?3",
            )
            .bind(brokerNo, brokerAccount, symbol)
        : db
            .prepare(
              `INSERT INTO us_stock_holdings (broker_no, broker_account, symbol, name, quantity, cost, updated_at)
               VALUES (?1, ?2, ?3, COALESCE(?4, ?3), ?5, ?6, ?7)
               ON CONFLICT (broker_no, broker_account, symbol) DO UPDATE SET
                 name = COALESCE(?4, us_stock_holdings.name), quantity = excluded.quantity,
                 cost = excluded.cost, updated_at = excluded.updated_at`,
            )
            .bind(
              brokerNo,
              brokerAccount,
              symbol,
              names.get(symbol) ?? null,
              quantity,
              cost,
              now,
            ),
    ),
  );
}

/** 把自己的美股市值（台幣）寫進當天的走勢；缺股價或匯率時不寫，賣光時寫 0。 */
export async function saveUsStockHistory(
  db: D1Database,
  date: string,
  now: string,
) {
  await db
    .prepare(
      `INSERT INTO net_worth_history (id, date, net_worth, asset_type, source, snapshotted_at)
       SELECT 'us-stock:stock:' || ?1, ?1, CAST(ROUND(total) AS INTEGER), 'stock', 'us-stock', ?2
       FROM (
         SELECT TOTAL(held.quantity * quote.price * rate.rate_to_twd) AS total,
           COUNT(*) AS held, COUNT(quote.price * rate.rate_to_twd) AS valued
         FROM us_stock_holdings held
         LEFT JOIN stock_quotes quote ON quote.symbol = held.symbol
         LEFT JOIN exchange_rates rate ON rate.currency = 'USD'
         WHERE NOT ${trackedOnlyBrokerSql("held")}
       )
       WHERE held = valued AND (
         held > 0 OR EXISTS (SELECT 1 FROM net_worth_history WHERE source = 'us-stock')
       )
       ON CONFLICT (source, asset_type, date) DO UPDATE SET
         net_worth = excluded.net_worth, snapshotted_at = excluded.snapshotted_at`,
    )
    .bind(date, now)
    .run();
}
