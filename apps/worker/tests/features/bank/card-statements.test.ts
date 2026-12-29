import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cardStatementRoutes } from "../../../src/features/bank/card-statements";
import { bankHistoryImportRoutes } from "../../../src/features/bank/history-import";
import { createTestD1 } from "../../helpers/d1";

const ID = "bankmail:card:sample:0000";

describe("照帳單填的信用卡帳單（隔離 D1）", () => {
  let harness: Awaited<ReturnType<typeof createTestD1>>;
  let db: D1Database;
  beforeAll(async () => {
    harness = await createTestD1();
    db = harness.binding;
    await send(bankHistoryImportRoutes, "POST", "/bank/accounts", {
      connectorId: "bankmail",
      sourceId: "card:sample:0000",
      institutionName: "範例銀行",
      accountName: "範例信用卡",
      accountType: "credit",
      currency: "USD",
    });
  }, 60_000);
  afterAll(async () => {
    await harness?.mf.dispose();
  });

  const send = async (
    routes: typeof cardStatementRoutes,
    method: string,
    path: string,
    body: unknown,
  ) =>
    routes.request(
      path,
      {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
      { DB: db },
    );
  const addHistory = (transactions: unknown[]) =>
    send(bankHistoryImportRoutes, "POST", `/bank/accounts/${ID}/history`, {
      coveredFrom: "2027-01-01",
      transactions,
    });
  const latest = () =>
    db
      .prepare(
        `SELECT balance, payment_due_date AS due FROM bank_balance_snapshots
         WHERE account_id = ? ORDER BY as_of_at DESC LIMIT 1`,
      )
      .bind(ID)
      .first();
  const paid = async () =>
    (
      await db
        .prepare(
          `SELECT billing_period AS period, is_paid AS paid FROM credit_card_bills
           WHERE account_id = ? ORDER BY billing_period`,
        )
        .bind(ID)
        .all<{ period: string; paid: number }>()
    ).results.map((row) => [row.period, row.paid]);

  it("只有明細時不猜欠款", async () => {
    await addHistory([
      { date: "2027-01-20", amount: -100, description: "範例商店" },
      { date: "2027-02-02", amount: 100, description: "繳款" },
      { date: "2027-02-04", amount: -34.5, description: "範例商店" },
      { date: "2027-02-10", amount: -6.4, description: "範例電信" },
    ]);
    expect(await latest()).toBeNull();
  });

  it("最近一期帳單加上結帳日之後的消費就是目前欠款", async () => {
    const response = await send(
      cardStatementRoutes,
      "PUT",
      `/bank/accounts/${ID}/statements`,
      {
        statements: [
          { closingDate: "2027-02-05", dueDate: "2027-03-02", amount: 34.5 },
          { closingDate: "2027-01-31", dueDate: "2027-02-28", amount: 100 },
        ],
      },
    );
    expect(await response.json()).toEqual({ balance: -40.9 });
    expect(await latest()).toEqual({ balance: -40.9, due: "2027-03-02" });
    expect(await paid()).toEqual([
      ["2027-01", 1],
      ["2027-02", 0],
    ]);
  });

  it("之後補繳款會自動重算", async () => {
    await addHistory([
      { date: "2027-03-02", amount: 34.5, description: "繳款" },
    ]);
    expect(await latest()).toMatchObject({ balance: -6.4 });
    expect(await paid()).toEqual([
      ["2027-01", 1],
      ["2027-02", 1],
    ]);
  });

  it("不是信用卡的帳戶不能填", async () => {
    const response = await send(
      cardStatementRoutes,
      "PUT",
      "/bank/accounts/missing/statements",
      {
        statements: [
          { closingDate: "2027-02-05", dueDate: "2027-03-02", amount: 1 },
        ],
      },
    );
    expect(response.status).toBe(404);
  });
});
