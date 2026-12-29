import {
  createDrizzle,
  investmentCosts,
  investmentPositions,
  investmentTransactions,
  isLatestInvestmentPosition,
  isNotSupersededInvestmentTransaction,
  brokerOwnerSql,
  trackedOnlyBrokerSql,
} from "../../db";
import { and, asc, desc, eq, isNotNull, max, or, sql } from "drizzle-orm";
import type { BudgetOwner } from "@taiwan-fin-hub/shared";
import type { MonthDateRange } from "../../platform/month-range";

const investmentTransactionColumns = {
  id: investmentTransactions.id,
  connectorId: investmentTransactions.connectorId,
  accountId: investmentTransactions.accountId,
  sourceId: investmentTransactions.sourceId,
  brokerNo: investmentTransactions.brokerNo,
  brokerAccount: investmentTransactions.brokerAccount,
  brokerName: investmentTransactions.brokerName,
  symbol: investmentTransactions.symbol,
  name: investmentTransactions.name,
  assetType: investmentTransactions.assetType,
  tradeDate: investmentTransactions.tradeDate,
  postedDate: investmentTransactions.postedDate,
  transactionCode: investmentTransactions.transactionCode,
  transactionName: investmentTransactions.transactionName,
  quantity: investmentTransactions.quantity,
  price: investmentTransactions.price,
  amount: investmentTransactions.amount,
  realizedPnl: investmentTransactions.realizedPnl,
  currency: investmentTransactions.currency,
  effectiveDate: sql<string>`${investmentTransactions.effectiveDate}`,
  updatedAt: investmentTransactions.updatedAt,
};

export type InvestmentPageCursor = {
  asOfDate: string;
  assetType: string;
  name: string;
  id: string;
};

export type TransactionPageCursor = {
  effectiveDate: string;
  updatedAt: string;
  id: string;
};

export async function listLatestInvestmentPositions(
  db: D1Database,
  limit: number,
  cursor?: InvestmentPageCursor,
) {
  return createDrizzle(db)
    .select({
      id: investmentPositions.id,
      connectorId: investmentPositions.connectorId,
      sourceId: investmentPositions.sourceId,
      assetType: investmentPositions.assetType,
      symbol: investmentPositions.symbol,
      name: investmentPositions.name,
      brokerNo: investmentPositions.brokerNo,
      brokerAccount: investmentPositions.brokerAccount,
      market: investmentPositions.market,
      quantity: investmentPositions.quantity,
      marketValue: investmentPositions.marketValue,
      cashBalance: investmentPositions.cashBalance,
      costBasis: investmentPositions.costBasis,
      unrealizedPnl: investmentPositions.unrealizedPnl,
      currency: investmentPositions.currency,
      asOfDate: investmentPositions.asOfDate,
      trackedOnly: sql`${sql.raw(trackedOnlyBrokerSql("investment_positions"))}`
        .mapWith(Boolean)
        .as("trackedOnly"),
      owner: sql<BudgetOwner | null>`${sql.raw(
        brokerOwnerSql("investment_positions"),
      )}`.as("owner"),
    })
    .from(investmentPositions)
    .where(
      and(
        // The shared scope query also removes known cross-connector duplicates.
        isLatestInvestmentPosition(),
        cursor
          ? sql`(
              ${investmentPositions.asOfDate} < ${cursor.asOfDate}
              OR (
                ${investmentPositions.asOfDate} = ${cursor.asOfDate}
                AND (${investmentPositions.assetType}, ${investmentPositions.name}, ${investmentPositions.id})
                  > (${cursor.assetType}, ${cursor.name}, ${cursor.id})
              )
            )`
          : undefined,
      ),
    )
    .orderBy(
      desc(investmentPositions.asOfDate),
      asc(investmentPositions.assetType),
      asc(investmentPositions.name),
      asc(investmentPositions.id),
    )
    .limit(limit)
    .all();
}

/** 各券商（含分公司）的名稱；持倉沒有存名稱，取自最近一次更新的交易。 */
export async function listBrokerNames(db: D1Database) {
  const rows = await createDrizzle(db)
    .select({
      brokerNo: investmentTransactions.brokerNo,
      brokerName: investmentTransactions.brokerName,
      updatedAt: max(investmentTransactions.updatedAt),
    })
    .from(investmentTransactions)
    .where(
      and(
        isNotNull(investmentTransactions.brokerNo),
        isNotNull(investmentTransactions.brokerName),
      ),
    )
    .groupBy(investmentTransactions.brokerNo)
    .all();
  return new Map(rows.map((row) => [row.brokerNo!, row.brokerName!]));
}

export async function listInvestmentTransactions(
  db: D1Database,
  limit: number,
  cursor?: TransactionPageCursor,
) {
  return createDrizzle(db)
    .select(investmentTransactionColumns)
    .from(investmentTransactions)
    .where(
      and(
        isNotSupersededInvestmentTransaction(),
        cursor
          ? sql`(${investmentTransactions.effectiveDate}, ${investmentTransactions.updatedAt}, ${investmentTransactions.id}) < (${cursor.effectiveDate}, ${cursor.updatedAt}, ${cursor.id})`
          : undefined,
      ),
    )
    .orderBy(
      desc(investmentTransactions.effectiveDate),
      desc(investmentTransactions.updatedAt),
      desc(investmentTransactions.id),
    )
    .limit(limit)
    .all();
}

// 集保歷史成交可能以四位民國年儲存，兩種日期都使用 effective_date 索引。
function rocDate(day: string) {
  return String(Number(day.slice(0, 4)) - 1911).padStart(4, "0") + day.slice(4);
}

export async function listInvestmentTransactionsInRange(
  db: D1Database,
  range: MonthDateRange,
  days?: string[],
) {
  return createDrizzle(db)
    .select(investmentTransactionColumns)
    .from(investmentTransactions)
    .where(
      and(
        isNotSupersededInvestmentTransaction(),
        days
          ? sql`substr(${investmentTransactions.effectiveDate}, 1, 10) IN (SELECT value FROM json_each(${JSON.stringify(days)}))`
          : or(
              sql`${investmentTransactions.effectiveDate} >= ${range.from} AND ${investmentTransactions.effectiveDate} < ${range.to}`,
              sql`${investmentTransactions.effectiveDate} >= ${rocDate(range.from)} AND ${investmentTransactions.effectiveDate} < ${rocDate(range.to)}`,
            ),
      ),
    )
    .orderBy(
      desc(investmentTransactions.effectiveDate),
      desc(investmentTransactions.updatedAt),
      desc(investmentTransactions.id),
    )
    .all();
}

export type CostAnchor = {
  brokerNo: string;
  brokerAccount: string;
  symbol: string;
  quantity: number;
  cost: number;
  asOfDate: string;
};

export type CostMovement = {
  brokerNo: string;
  brokerAccount: string;
  symbol: string;
  /** 成交日與入帳日，YYYY-MM-DD。 */
  tradeDate: string;
  postedDate: string;
  code: string | null;
  quantity: number;
  /** 異動後的庫存；來源沒有提供時為 null。 */
  balanceAfter: number | null;
  /** 成交日的收盤價；沒有時為 null。 */
  close: number | null;
};

/**
 * 填過的成本與集保的庫存異動。保留原生 SQL：每筆異動要各自找成交日的收盤價，
 * 補抓的收盤價還沒到時，改用幾天內的集保市值除以股數。
 */
export async function loadCostInputs(db: D1Database) {
  const [anchors, movements] = await db.batch([
    db.prepare(
      `SELECT broker_no AS brokerNo, broker_account AS brokerAccount, symbol,
        quantity, cost, as_of_date AS asOfDate
       FROM investment_costs`,
    ),
    db.prepare(
      `SELECT trade.broker_no AS brokerNo, trade.broker_account AS brokerAccount,
        trade.symbol, substr(trade.trade_date, 1, 10) AS tradeDate,
        substr(COALESCE(trade.posted_date, trade.trade_date), 1, 10) AS postedDate,
        trade.transaction_code AS code, trade.quantity,
        CAST(NULLIF(json_extract(trade.raw_payload, '$.fields.txnPBBal'), '') AS REAL) AS balanceAfter,
        COALESCE(
          (SELECT price.close FROM stock_daily_prices price
           WHERE price.symbol = trade.symbol
             AND price.date <= substr(trade.trade_date, 1, 10)
             AND price.date >= date(substr(trade.trade_date, 1, 10), '-7 days')
           ORDER BY price.date DESC LIMIT 1),
          (SELECT position.market_value / position.quantity
           FROM investment_positions position
           WHERE position.connector_id = 'tdcc' AND position.symbol = trade.symbol
             AND position.quantity > 0 AND position.market_value > 0
             AND substr(position.as_of_date, 1, 10) >= substr(trade.trade_date, 1, 10)
             AND substr(position.as_of_date, 1, 10) <= date(substr(trade.trade_date, 1, 10), '+7 days')
           ORDER BY position.as_of_date LIMIT 1)
        ) AS close
       FROM investment_transactions trade
       WHERE trade.connector_id = 'tdcc'
         AND trade.asset_type IN ('stock', 'etf')
         AND trade.broker_no IS NOT NULL AND trade.broker_account IS NOT NULL
         AND trade.symbol IS NOT NULL AND trade.quantity IS NOT NULL
         AND trade.trade_date IS NOT NULL
       ORDER BY trade.trade_date, trade.posted_date, trade.source_id`,
    ),
  ]);
  return {
    anchors: anchors!.results as CostAnchor[],
    movements: movements!.results as CostMovement[],
  };
}

/** 集保目前的庫存，填成本時用來換算總成本。 */
export async function listTdccQuantities(
  db: D1Database,
  brokerNo: string,
  brokerAccount: string,
) {
  const { results } = await db
    .prepare(
      `SELECT symbol, SUM(quantity) AS quantity,
        substr(as_of_date, 1, 10) AS asOfDate
       FROM investment_positions
       WHERE connector_id = 'tdcc' AND asset_type IN ('stock', 'etf')
         AND broker_no = ?1 AND broker_account = ?2
         AND symbol IS NOT NULL AND quantity > 0
         AND as_of_date = (
           SELECT MAX(as_of_date) FROM investment_positions
           WHERE connector_id = 'tdcc' AND asset_type IN ('stock', 'etf')
         )
       GROUP BY symbol, as_of_date`,
    )
    .bind(brokerNo, brokerAccount)
    .all<{ symbol: string; quantity: number; asOfDate: string }>();
  return new Map(results.map((row) => [row.symbol, row]));
}

export async function saveCosts(
  db: D1Database,
  saved: CostAnchor[],
  removed: Pick<CostAnchor, "brokerNo" | "brokerAccount" | "symbol">[],
  now: string,
) {
  const orm = createDrizzle(db);
  const statements = [
    ...saved.map((row) =>
      orm
        .insert(investmentCosts)
        .values({ ...row, updatedAt: now })
        .onConflictDoUpdate({
          target: [
            investmentCosts.brokerNo,
            investmentCosts.brokerAccount,
            investmentCosts.symbol,
          ],
          set: {
            quantity: row.quantity,
            cost: row.cost,
            asOfDate: row.asOfDate,
            updatedAt: now,
          },
        }),
    ),
    ...removed.map((row) =>
      orm
        .delete(investmentCosts)
        .where(
          and(
            eq(investmentCosts.brokerNo, row.brokerNo),
            eq(investmentCosts.brokerAccount, row.brokerAccount),
            eq(investmentCosts.symbol, row.symbol),
          ),
        ),
    ),
  ];
  const [first, ...rest] = statements;
  if (first) await orm.batch([first, ...rest]);
}
