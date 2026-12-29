import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { refreshAndRecomputeAll } from "../../helpers/bank-results";
import { createTestD1 } from "../../helpers/d1";
import {
  createHistoryAccount,
  importBankHistory,
  removeBankHistory,
  removeSyncedHistoryOverlap,
} from "../../../src/features/bank/history-import";
import {
  getBankAccounts,
  getBankPage,
} from "../../../src/features/bank/service";
import { getInvestmentPage } from "../../../src/features/investments/service";
import {
  getAccountHistory,
  getBrokerHistory,
  getNetWorthChartHistory,
  rebuildBankDepositHistory,
} from "../../../src/features/net-worth/service";
import { refreshNextStockPrice } from "../../../src/features/stock-prices/service";
import { calculateCurrentFinancialSnapshot } from "../../../src/features/sync/reports/repository";
import {
  addManualAsset,
  editManualAsset,
  getManualAssets,
  removeManualAsset,
} from "../../../src/features/manual-assets/service";
import {
  setAssetOwner,
  setTrackedOnly,
} from "../../../src/features/tracked-only/service";

const DAY = "2026-12-24";

describe("只追蹤的帳戶（隔離 D1）", () => {
  let harness: Awaited<ReturnType<typeof createTestD1>>;
  let db: D1Database;

  beforeAll(async () => {
    harness = await createTestD1();
    db = harness.binding;
    await db.batch([
      ...[
        ["mine", 100_000],
        ["family", 40_000],
      ].flatMap(([id, balance]) => [
        db
          .prepare(
            `INSERT INTO bank_accounts (id, connector_id, source_id, account_type, currency, created_at, updated_at)
             VALUES (?1, 'tdcc', ?1, 'checking', 'TWD', ?2, ?2)`,
          )
          .bind(id, DAY),
        db
          .prepare(
            `INSERT INTO bank_balance_snapshots (id, connector_id, account_id, source_id, balance, currency, as_of_at, created_at, updated_at)
             VALUES (?1 || ':s', 'tdcc', ?1, 's', ?2, 'TWD', ?3, ?3, ?3)`,
          )
          .bind(id, balance, DAY),
        db
          .prepare(
            `INSERT INTO bank_transactions (id, connector_id, account_id, source_id, posted_date, amount, currency, description, status, created_at, updated_at)
             VALUES (?1 || ':t', 'tdcc', ?1, 't', ?2, ?3, 'TWD', '虛構支出' || ?1, 'posted', ?2, ?2)`,
          )
          .bind(id, DAY, id === "mine" ? -123 : -456),
      ]),
      ...[
        ["1111", "0001", 700_000],
        ["2222", "0002", 300_000],
      ].map(([brokerNo, account, value]) =>
        db
          .prepare(
            `INSERT INTO investment_positions (id, connector_id, source_id, asset_type, symbol, name, broker_no, broker_account, market, quantity, market_value, currency, as_of_date, created_at, updated_at)
             VALUES (?1, 'tdcc', ?1, 'etf', '0000', '虛構 ETF', ?1, ?2, 'TW', ?3 / 7, ?3, 'TWD', ?4, ?4, ?4 || 'T14:00:00.000Z')`,
          )
          .bind(brokerNo, account, value, DAY),
      ),
      // 集保的歷史市值包含所有券商。
      ...[
        ["2026-12-01", 900_000],
        [DAY, 1_000_000],
      ].map(([date, value]) =>
        db
          .prepare(
            `INSERT INTO net_worth_history (id, date, net_worth, asset_type, source, snapshotted_at)
             VALUES ('tdcc:stock:' || ?1, ?1, ?2, 'stock', 'tdcc', ?1)`,
          )
          .bind(date, value),
      ),
    ]);
    await rebuildBankDepositHistory(db, [DAY]);
    await refreshAndRecomputeAll(db);
  }, 60_000);

  afterAll(async () => {
    await harness?.mf.dispose();
  });

  async function chart(assetType: string, scope: "mine" | "all" = "mine") {
    return (await getNetWorthChartHistory(db, scope))
      .filter((row) => row.assetType === assetType)
      .map((row) => [row.date, row.netWorth]);
  }

  async function excludedTransactions() {
    await refreshAndRecomputeAll(db);
    const page = await getBankPage(db, 10);
    return page.transactions
      .filter((row) => row.excludedFromCalculation)
      .map((row) => row.id);
  }

  it("標記後不計入合計、走勢與收支，但帳戶與持倉仍會列出；取消後復原", async () => {
    const targets = [
      { kind: "bank" as const, accountId: "family" },
      { kind: "broker" as const, brokerNo: "1111", brokerAccount: "0001" },
    ];
    expect((await calculateCurrentFinancialSnapshot(db)).assetsTwd).toBe(
      1_140_000,
    );
    expect(await excludedTransactions()).toEqual([]);

    await setTrackedOnly(db, { targets, trackedOnly: true });
    // 重複標記不應出錯。
    await setTrackedOnly(db, { targets, trackedOnly: true });

    expect((await calculateCurrentFinancialSnapshot(db)).assetsTwd).toBe(
      1_140_000,
    );
    expect(await chart("deposit")).toEqual([
      ["2026-09-24", 140_579],
      [DAY, 140_000],
    ]);
    expect(await chart("deposit", "all")).toEqual([
      ["2026-09-24", 140_579],
      [DAY, 140_000],
    ]);
    // 逐證券戶拆開的市值與「只算我的」一致。
    expect(await getBrokerHistory(db)).toEqual([
      { broker: "1111|0001", date: DAY, netWorth: 700_000 },
      { broker: "2222|0002", date: DAY, netWorth: 300_000 },
    ]);
    // 還沒補到舊收盤價的日期不輸出，不能把別人的持股留在走勢裡；
    // 同步當晚的收盤價由持倉換算，沒有外部來源也算得出來。
    expect(await chart("stock")).toEqual([
      ["2026-12-01", 900_000],
      [DAY, 1_000_000],
    ]);
    const requested: string[] = [];
    await refreshNextStockPrice(
      db,
      async (url) => {
        requested.push(new URL(String(url)).searchParams.get("data_id")!);
        return Response.json({
          status: 200,
          data: [
            { date: "2026-09-23", close: 6 },
            { date: "2026-12-01", close: 0 },
            { date: DAY, close: 7 },
          ],
        });
      },
      new Date(`${DAY}T12:00:00.000Z`),
    );
    // 兩個帳戶持有同一檔，只查一次。
    expect(requested).toEqual(["0000"]);
    // 補抓時不會重複查同一檔。
    expect(
      await refreshNextStockPrice(
        db,
        async () => {
          throw new Error("unexpected request");
        },
        new Date(`${DAY}T12:10:00.000Z`),
      ),
    ).toBeNull();
    // 收盤價太舊的日期同樣略過，不用過期價格猜測。
    expect(await chart("stock")).toEqual([
      ["2026-12-01", 900_000],
      [DAY, 1_000_000],
    ]);
    expect(await chart("stock", "all")).toEqual([
      ["2026-12-01", 900_000],
      [DAY, 1_000_000],
    ]);
    expect(await excludedTransactions()).toEqual([]);
    expect(
      (await getBankAccounts(db))
        .map((row) => [row.id, row.trackedOnly])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    ).toEqual([
      ["family", false],
      ["mine", false],
    ]);
    expect(
      (await getInvestmentPage(db, 10)).positions
        .map((row) => [row.brokerNo, row.trackedOnly])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    ).toEqual([
      ["1111", false],
      ["2222", false],
    ]);
    await rebuildBankDepositHistory(db, [DAY]);
    expect(await chart("deposit")).toEqual([
      ["2026-09-24", 140_579],
      [DAY, 140_000],
    ]);

    await setTrackedOnly(db, { targets, trackedOnly: false });
    expect((await calculateCurrentFinancialSnapshot(db)).assetsTwd).toBe(
      1_140_000,
    );
    expect(await chart("deposit")).toEqual([
      ["2026-09-24", 140_579],
      [DAY, 140_000],
    ]);
    expect(await chart("stock")).toEqual([
      ["2026-12-01", 900_000],
      [DAY, 1_000_000],
    ]);
    expect(await excludedTransactions()).toEqual([]);
  });

  it("屬於家庭的帳戶不計入資產與走勢，收支照常", async () => {
    await db
      .prepare(
        "INSERT INTO budget_accounts (account_id, owner, updated_at) VALUES ('family', 'family', ?1)",
      )
      .bind(DAY)
      .run();
    expect(await chart("deposit")).toEqual([
      ["2026-09-24", 140_579],
      [DAY, 140_000],
    ]);
    expect(
      (await getBankAccounts(db)).find((row) => row.id === "family")?.household,
    ).toBe(true);
    expect(await excludedTransactions()).toEqual([]);
    await db.prepare("DELETE FROM budget_accounts").run();
  });

  it("帳戶、證券戶與手動資產都能指定是誰的，不是自己的不計入", async () => {
    const targets = [
      { kind: "bank" as const, accountId: "family" },
      { kind: "broker" as const, brokerNo: "2222", brokerAccount: "0002" },
    ];
    const total = async () =>
      (await calculateCurrentFinancialSnapshot(db)).assetsTwd;
    const before = await total();
    const id = await addManualAsset(db, {
      name: "CC 存款",
      category: "deposit",
      currency: "TWD",
      owner: "cc",
      value: 5_000,
      date: DAY,
    });
    expect(await total()).toBe(before + 5_000);
    const manual = async (scope: "mine" | "all") =>
      (await getNetWorthChartHistory(db, scope)).some(
        (row) => row.source === "manual",
      );
    expect([await manual("mine"), await manual("all")]).toEqual([true, true]);
    await editManualAsset(db, id, { owner: "me" });
    expect(await total()).toBe(before + 5_000);
    expect((await getManualAssets(db))[0]?.owner).toBe("me");
    await removeManualAsset(db, id);

    await setAssetOwner(db, { targets, owner: "wife" });
    expect(await total()).toBe(before);
    const owners = async () => [
      (await getBankAccounts(db)).find((row) => row.id === "family")?.owner,
      (await getInvestmentPage(db, 50)).positions.find(
        (row) => row.brokerNo === "2222",
      )?.owner,
    ];
    expect(await owners()).toEqual(["wife", "wife"]);
    // 收支仍照常，只有不計入的帳戶才排除。
    expect(await excludedTransactions()).toEqual([]);

    await setAssetOwner(db, { targets, owner: "me" });
    expect(await total()).toBe(before);
    expect(await owners()).toEqual([null, null]);

    await setAssetOwner(db, { targets, owner: "me" });
    expect(await total()).toBe(before);
    expect(await owners()).toEqual([null, null]);
    await db.prepare("DELETE FROM budget_accounts").run();
  });

  it("匯入較早的明細：重疊略過、重送不重複、可整批移除，走勢往前延伸", async () => {
    const body = {
      coveredFrom: "2026-01-01",
      transactions: [
        { date: "2026-02-01", amount: 500, description: "存入" },
        { date: "2026-02-01", amount: 500, description: "存入" },
        {
          date: "2026-05-01",
          time: "10:00:00",
          amount: -200,
          description: "支出",
          cardLast4: "5678",
        },
        // 同步已經有這一天，不能重複計算。
        { date: DAY, amount: -123, description: "重疊" },
      ],
    };
    for (let time = 0; time < 2; time++)
      expect(await importBankHistory(db, "mine", body)).toEqual({
        imported: 3,
        skipped: 1,
        syncedFrom: DAY,
      });
    expect(
      await db
        .prepare(
          "SELECT card_last4 AS last4 FROM bank_transactions WHERE account_id = 'mine' AND source_id LIKE 'history:%' AND amount < 0",
        )
        .all(),
    ).toMatchObject({ results: [{ last4: "5678" }] });
    const mine = async () =>
      (await getAccountHistory(db))
        .filter((row) => row.accountId === "mine")
        .map((row) => [row.date, row.netWorth]);
    expect(await mine()).toEqual([
      ["2026-01-01", 99_323],
      ["2026-02-01", 100_323],
      ["2026-05-01", 100_123],
      [DAY, 100_000],
    ]);
    // 收盤價還沒補到 1 月時，合計不能只剩存款。
    expect((await chart("deposit"))[0]![0]).not.toBe("2026-01-01");
    await db
      .prepare(
        `INSERT OR IGNORE INTO stock_daily_prices (symbol, date, close)
         WITH RECURSIVE days(date) AS (
           SELECT '2026-01-01' UNION ALL
           SELECT date(date, '+1 day') FROM days WHERE date < ?1
         ) SELECT '0000', date, 6 FROM days`,
      )
      .bind(DAY)
      .run();
    // 另一個帳戶三個月內幾乎沒有進出，不擋住合計往前延伸。
    expect((await chart("deposit"))[0]).toEqual([
      "2026-01-01",
      99_323 + 40_456,
    ]);
    expect(await removeBankHistory(db, "mine")).toBe(3);
    expect(await mine()).toEqual([
      ["2026-09-24", 100_123],
      [DAY, 100_000],
    ]);
  });

  it("連接前先建立的帳戶，同步後以同步為準移除重疊的匯入明細", async () => {
    const account = {
      connectorId: "cathaybk",
      sourceId: "credit:cathaybk:main",
      institutionName: "國泰世華銀行",
      accountName: "國泰信用卡",
      accountType: "credit",
      currency: "TWD",
    } as const;
    const id = await createHistoryAccount(db, account);
    expect(await createHistoryAccount(db, account)).toBe(id);
    await importBankHistory(db, id, {
      coveredFrom: "2026-09-15",
      transactions: ["2026-09-22", "2026-10-05"].map((date) => ({
        date,
        amount: -100,
        description: date,
      })),
    });
    await db
      .prepare(
        `INSERT INTO bank_transactions (id, connector_id, account_id, source_id, posted_date, amount, currency, description, status, created_at, updated_at)
         VALUES ('synced', 'cathaybk', ?1, 'synced', '2026-10-05', -100, 'TWD', '同步', 'posted', ?2, ?2)`,
      )
      .bind(id, DAY)
      .run();
    await removeSyncedHistoryOverlap(db, "cathaybk");
    const rows = await db
      .prepare(
        "SELECT description FROM bank_transactions WHERE account_id = ?1 ORDER BY posted_date",
      )
      .bind(id)
      .all<{ description: string }>();
    expect(rows.results.map((row) => row.description)).toEqual([
      "2026-09-22",
      "同步",
    ]);
  });
});
