import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { ConnectorId } from "@taiwan-fin-hub/shared";
import { honoFactory } from "../../platform/hono";
import { jsonError } from "../../platform/http";
import { validationHook } from "../../platform/validation";
import { persistStagedSyncWrite } from "../sync/persistence";
import {
  bankBalanceSnapshotRecord,
  creditCardBillRecord,
} from "../sync/record-mapper";
import { bankTransactionDaySql } from "./repository";

/** 照帳單填的帳單，source_id 含這一段；同步來源不會產生。 */
const STATEMENT_MARK = ":statement:";
const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

const statementsSchema = z.object({
  statements: z
    .array(
      z.object({
        closingDate: z.iso.date(),
        dueDate: z.iso.date(),
        /** 這期要繳的金額（帳戶幣別）；多繳時為負數。 */
        amount: z.number().finite(),
        minimumPayment: z.number().finite().nonnegative().optional(),
      }),
    )
    .min(1)
    .max(60),
});
type StatementsInput = z.infer<typeof statementsSchema>;

class CardNotFoundError extends Error {}

type CardAccount = {
  connectorId: ConnectorId;
  sourceId: string;
  currency: string;
};

const toCents = (value: number) => Math.round(value * 100) / 100 || 0;

function findCard(db: D1Database, accountId: string) {
  return db
    .prepare(
      `SELECT connector_id AS connectorId, source_id AS sourceId, currency
       FROM bank_accounts WHERE id = ? AND account_type = 'credit'`,
    )
    .bind(accountId)
    .first<CardAccount>();
}

/** 帳單沒有目前欠款：以最近一期帳單加上結帳日之後的消費、扣掉繳款推算。 */
async function writeStatements(
  db: D1Database,
  accountId: string,
  card: CardAccount,
  statements: StatementsInput["statements"],
) {
  const ordered = [...statements].sort((a, b) =>
    a.closingDate.localeCompare(b.closingDate),
  );
  const latest = ordered.at(-1)!;
  const { results: rows } = await db
    .prepare(
      `SELECT ${bankTransactionDaySql} AS day, txn.amount
       FROM bank_transactions txn
       WHERE txn.account_id = ?1 AND ${bankTransactionDaySql} > ?2`,
    )
    .bind(accountId, ordered[0]!.closingDate)
    .all<{ day: string; amount: number }>();
  const paidAfter = (day: string) =>
    rows
      .filter((row) => row.amount > 0 && row.day > day)
      .reduce((sum, row) => sum + row.amount, 0);
  const balance = toCents(
    rows
      .filter((row) => row.day > latest.closingDate)
      .reduce((sum, row) => sum + row.amount, 0) - latest.amount,
  );
  const date = new Date();
  const now = date.toISOString();
  const today = new Date(date.getTime() + TAIPEI_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
  await persistStagedSyncWrite(db, {
    records: [
      ...ordered.map((row) => {
        const billingPeriod = row.closingDate.slice(0, 7);
        return creditCardBillRecord(
          card.connectorId,
          {
            accountId: card.sourceId,
            sourceId: `${card.sourceId}${STATEMENT_MARK}${billingPeriod}`,
            billingPeriod,
            statementAmount: row.amount,
            minimumPayment: row.minimumPayment,
            isPaid: paidAfter(row.closingDate) + 0.005 >= row.amount,
            paymentDueDate: row.dueDate,
            statementClosingDate: row.closingDate,
            currency: card.currency,
          },
          now,
        );
      }),
      bankBalanceSnapshotRecord(
        card.connectorId,
        {
          accountId: card.sourceId,
          sourceId: `${card.sourceId}${STATEMENT_MARK}${today}`,
          balance,
          statementBalance: latest.amount,
          paymentDueDate: latest.dueDate,
          statementClosingDate: latest.closingDate,
          currency: card.currency,
          asOfAt: now,
        },
        now,
      ),
    ],
  });
  return balance;
}

/** 補進新的消費或繳款後重算欠款；最近一期帳單不是照帳單填的就不動。 */
export async function refreshStatementBalance(
  db: D1Database,
  accountId: string,
) {
  const card = await findCard(db, accountId);
  if (!card) return;
  const row = await db
    .prepare(
      `SELECT source_id AS sourceId, statement_closing_date AS closingDate,
        payment_due_date AS dueDate, statement_amount AS amount,
        minimum_payment AS minimumPayment
       FROM credit_card_bills WHERE account_id = ?
       ORDER BY billing_period DESC LIMIT 1`,
    )
    .bind(accountId)
    .first<{
      sourceId: string;
      closingDate: string;
      dueDate: string;
      amount: number;
      minimumPayment: number | null;
    }>();
  if (!row?.sourceId.includes(STATEMENT_MARK)) return;
  await writeStatements(db, accountId, card, [
    { ...row, minimumPayment: row.minimumPayment ?? undefined },
  ]);
}

export const cardStatementRoutes = honoFactory.createApp();

cardStatementRoutes.put(
  "/bank/accounts/:id/statements",
  zValidator(
    "json",
    statementsSchema,
    validationHook("INVALID_REQUEST", "Card statements are invalid."),
  ),
  async (c) => {
    try {
      const accountId = c.req.param("id");
      const card = await findCard(c.env.DB, accountId);
      if (!card) throw new CardNotFoundError();
      return c.json({
        balance: await writeStatements(
          c.env.DB,
          accountId,
          card,
          c.req.valid("json").statements,
        ),
      });
    } catch (error) {
      if (error instanceof CardNotFoundError)
        return jsonError("BANK_ACCOUNT_NOT_FOUND", "找不到信用卡。", 404);
      throw error;
    }
  },
);
