import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import {
  connectorCatalog,
  type BankHistoryImportResponse,
  type ConnectorId,
} from "@taiwan-fin-hub/shared";
import { honoFactory } from "../../platform/hono";
import { jsonError } from "../../platform/http";
import { validationHook } from "../../platform/validation";
import { refreshStatementBalance } from "./card-statements";
import { bankTransactionDaySql } from "./repository";

/** 匯入交易的 source_id 開頭；同步來源不會產生，可據此整批移除。 */
const SOURCE_PREFIX = "history:";
const MAX_ROWS = 2_000;

const importSchema = z.object({
  /** 明細完整到哪一天；當天以前視為沒有資料。 */
  coveredFrom: z.iso.date(),
  transactions: z
    .array(
      z.object({
        date: z.iso.date(),
        time: z.iso.time({ precision: 0 }).optional(),
        /** 存入為正、支出為負。 */
        amount: z.number().refine((value) => value !== 0),
        description: z.string().trim().min(1).max(200),
        counterparty: z.string().trim().max(200).optional(),
        /** 信用卡帳戶有好幾張卡時，是哪一張刷的。 */
        cardLast4: z
          .string()
          .regex(/^\d{4}$/)
          .optional(),
      }),
    )
    .max(MAX_ROWS),
});
type ImportInput = z.infer<typeof importSchema>;

class AccountNotFoundError extends Error {}

/** 同一批裡日期、時間、金額、摘要都相同的，依序編號；重送同一份明細不會重複。 */
function toRows(accountId: string, input: ImportInput) {
  const seen = new Map<string, number>();
  return input.transactions.map((row) => {
    const key = [row.date, row.time ?? "", row.amount, row.description].join(
      "|",
    );
    const position = (seen.get(key) ?? 0) + 1;
    seen.set(key, position);
    const sourceId = `${SOURCE_PREFIX}${key}|${position}`;
    return {
      id: `${accountId}:${sourceId}`,
      sourceId,
      date: row.date,
      authorizedAt: row.time ? `${row.date}T${row.time}+08:00` : row.date,
      amount: row.amount,
      description: row.description,
      counterparty: row.counterparty || null,
      cardLast4: row.cardLast4 ?? null,
    };
  });
}

/**
 * 把較早的明細接在帳戶前面。同步已經抓到的日期以同步為準，從最早一筆同步交易當天起的匯入列一律略過，
 * 才不會重複計算。保留原生 SQL：json_each 批次寫入。
 */
export async function importBankHistory(
  db: D1Database,
  accountId: string,
  input: ImportInput,
): Promise<BankHistoryImportResponse> {
  const account = await db
    .prepare(
      `SELECT account.connector_id AS connectorId, account.currency,
        (SELECT MIN(${bankTransactionDaySql}) FROM bank_transactions txn
         WHERE txn.account_id = account.id
           AND txn.source_id NOT LIKE '${SOURCE_PREFIX}%') AS syncedFrom
       FROM bank_accounts account WHERE account.id = ?`,
    )
    .bind(accountId)
    .first<{
      connectorId: string;
      currency: string;
      syncedFrom: string | null;
    }>();
  if (!account) throw new AccountNotFoundError();
  const { syncedFrom } = account;
  const all = toRows(accountId, input);
  const rows = all.filter((row) => !syncedFrom || row.date < syncedFrom);
  const now = new Date().toISOString();
  await db.batch([
    db
      .prepare(
        `INSERT INTO bank_transactions (id, connector_id, account_id, source_id,
          posted_date, authorized_at, amount, currency, description,
          counterparty, card_last4, status, created_at, updated_at)
         SELECT value->>'id', ?1, ?2, value->>'sourceId', value->>'date',
          value->>'authorizedAt', value->>'amount', ?3, value->>'description',
          value->>'counterparty', value->>'cardLast4', 'posted', ?4, ?4
         FROM json_each(?5) WHERE true
         ON CONFLICT (connector_id, account_id, source_id) DO UPDATE SET
          counterparty = excluded.counterparty,
          card_last4 = COALESCE(excluded.card_last4, card_last4),
          updated_at = excluded.updated_at`,
      )
      .bind(
        account.connectorId,
        accountId,
        account.currency,
        now,
        JSON.stringify(rows),
      ),
    db
      .prepare(
        `INSERT INTO bank_history_imports (account_id, covered_from, updated_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT (account_id) DO UPDATE SET
          covered_from = MIN(covered_from, excluded.covered_from),
          updated_at = excluded.updated_at`,
      )
      .bind(accountId, input.coveredFrom, now),
  ]);
  await refreshStatementBalance(db, accountId);
  return {
    imported: rows.length,
    skipped: all.length - rows.length,
    syncedFrom,
  };
}

/** 刪除條件符合的匯入明細與指向它們的設定；`condition` 限定 `bank_transactions txn`，?1 由呼叫端綁定。 */
function historyDeletion(db: D1Database, condition: string, param: string) {
  const imported = `SELECT txn.id FROM bank_transactions txn
    WHERE txn.source_id LIKE '${SOURCE_PREFIX}%' AND ${condition}`;
  return [
    `SELECT COUNT(*) AS total FROM (${imported})`,
    `DELETE FROM classification_overrides
     WHERE target_type = 'bank_transaction' AND target_id IN (${imported})`,
    `DELETE FROM ai_classifications WHERE transaction_id IN (${imported})`,
    `DELETE FROM bank_transaction_preferences WHERE transaction_id IN (${imported})`,
    `DELETE FROM budget_assignments WHERE transaction_id IN (${imported})`,
    `UPDATE invoice_transaction_preferences SET transaction_id = NULL
     WHERE decision = 'separate' AND transaction_id IN (${imported})`,
    `DELETE FROM invoice_transaction_preferences
     WHERE decision = 'linked' AND transaction_id IN (${imported})`,
    `DELETE FROM bank_transactions WHERE id IN (${imported})`,
  ].map((sql) => db.prepare(sql).bind(param));
}

/** 移除帳戶所有匯入的明細，回到只有同步資料的狀態。 */
export async function removeBankHistory(db: D1Database, accountId: string) {
  const results = await db.batch<{ total: number }>([
    ...historyDeletion(db, "txn.account_id = ?1", accountId),
    db
      .prepare("DELETE FROM bank_history_imports WHERE account_id = ?1")
      .bind(accountId),
  ]);
  // 觸發器也會計入 meta.changes，另外數筆數。
  return results[0]!.results[0]!.total;
}

/**
 * 先匯入、後連接的帳戶，同步會抓到與匯入重疊的日期；同步後以同步為準，移除重疊的匯入列。
 * 沒有匯入過明細的來源不需處理。
 */
export async function removeSyncedHistoryOverlap(
  db: D1Database,
  connectorId: string,
) {
  const accounts = await db
    .prepare(
      `SELECT history.account_id AS id FROM bank_history_imports history
       JOIN bank_accounts account ON account.id = history.account_id
       WHERE account.connector_id = ?1`,
    )
    .bind(connectorId)
    .all<{ id: string }>();
  for (const { id } of accounts.results) {
    const synced = await findSyncedFrom(db, id);
    if (!synced) continue;
    await db.batch(
      historyDeletion(
        db,
        `txn.account_id = json_extract(?1, '$[0]')
         AND ${bankTransactionDaySql} >= json_extract(?1, '$[1]')`,
        JSON.stringify([id, synced]),
      ),
    );
  }
}

async function findSyncedFrom(db: D1Database, accountId: string) {
  const row = await db
    .prepare(
      `SELECT MIN(${bankTransactionDaySql}) AS date FROM bank_transactions txn
       WHERE txn.account_id = ?1 AND txn.source_id NOT LIKE '${SOURCE_PREFIX}%'`,
    )
    .bind(accountId)
    .first<{ date: string | null }>();
  return row?.date ?? null;
}

const accountSchema = z.object({
  connectorId: z.enum(
    Object.keys(connectorCatalog) as [ConnectorId, ...ConnectorId[]],
  ),
  /** 與該來源同步時使用的 source_id 相同，之後連接才會接到同一個帳戶。 */
  sourceId: z.string().trim().min(1).max(200),
  institutionName: z.string().trim().min(1).max(60),
  accountName: z.string().trim().min(1).max(120),
  accountType: z.enum(["checking", "savings", "credit"]),
  currency: z.string().length(3).default("TWD"),
});

/** 來源還沒連接時，先建立帳戶供匯入明細；已存在時保持原狀。 */
export async function createHistoryAccount(
  db: D1Database,
  input: z.infer<typeof accountSchema>,
) {
  const id = `${input.connectorId}:${input.sourceId}`;
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO bank_accounts (id, connector_id, source_id, institution_name,
        account_name, account_type, currency, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)
       ON CONFLICT (connector_id, source_id) DO NOTHING`,
    )
    .bind(
      id,
      input.connectorId,
      input.sourceId,
      input.institutionName,
      input.accountName,
      input.accountType,
      input.currency,
      now,
    )
    .run();
  return id;
}

export const bankHistoryImportRoutes = honoFactory.createApp();

bankHistoryImportRoutes.post(
  "/bank/accounts",
  zValidator(
    "json",
    accountSchema,
    validationHook("INVALID_REQUEST", "Bank account is invalid."),
  ),
  async (c) =>
    c.json(
      { id: await createHistoryAccount(c.env.DB, c.req.valid("json")) },
      201,
    ),
);

bankHistoryImportRoutes.post(
  "/bank/accounts/:id/history",
  zValidator(
    "json",
    importSchema,
    validationHook("INVALID_REQUEST", "Bank history is invalid."),
  ),
  async (c) => {
    try {
      return c.json(
        await importBankHistory(
          c.env.DB,
          c.req.param("id"),
          c.req.valid("json"),
        ),
      );
    } catch (error) {
      if (error instanceof AccountNotFoundError)
        return jsonError("BANK_ACCOUNT_NOT_FOUND", "找不到帳戶。", 404);
      throw error;
    }
  },
);

bankHistoryImportRoutes.delete("/bank/accounts/:id/history", async (c) =>
  c.json({ removed: await removeBankHistory(c.env.DB, c.req.param("id")) }),
);
