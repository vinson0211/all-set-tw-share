import { describe, expect, it } from "vitest";
import {
  buildAccountHistory,
  buildDepositHistory,
  createBrokerValuation,
  extendStockTotals,
  monthsBefore,
  splitBrokerHistory,
} from "../../../src/features/net-worth/reconstruct";

describe("倒推過去的存款與持股", () => {
  it("往前推月份遇到較短的月份取月底", () => {
    expect(monthsBefore("2026-12-24", 3)).toBe("2026-09-24");
    expect(monthsBefore("2027-05-31", 3)).toBe("2027-02-28");
    expect(monthsBefore("2027-01-15", 3)).toBe("2026-10-15");
  });

  it("由第一筆餘額扣回每天進出，兩種範圍起點相同，較晚連接與手動帳戶不造成假的起點", () => {
    const account = (
      id: string,
      trackedOnly = false,
      connectorId = "tdcc",
      currency = "TWD",
    ) => ({ id, connectorId, currency, trackedOnly });
    const input = {
      accounts: [
        account("mine"),
        account("family", true),
        account("late"),
        account("usd", false, "esun", "USD"),
        account("cash", false, "manual"),
      ],
      snapshots: [
        { accountId: "cash", date: "2026-12-20", balance: 5 },
        { accountId: "mine", date: "2026-12-24", balance: 1_000 },
        { accountId: "family", date: "2026-12-24", balance: 9_000 },
        { accountId: "usd", date: "2026-12-24", balance: 10.5 },
        { accountId: "mine", date: "2026-12-26", balance: 1_100 },
        { accountId: "late", date: "2027-01-10", balance: 70 },
      ],
      flows: [
        // 首次同步當天的進出已含在第一筆餘額。
        { accountId: "mine", date: "2026-12-24", amount: -50 },
        { accountId: "mine", date: "2026-10-01", amount: 300 },
        { accountId: "family", date: "2026-11-01", amount: -1_000 },
        // 超出可查期間的交易不納入。
        { accountId: "mine", date: "2026-08-01", amount: 999 },
      ],
      ratesToTwd: { USD: 30 },
    };
    const mine = buildDepositHistory(input, 3, false)!;
    const all = buildDepositHistory(input, 3, true)!;
    expect(mine).toEqual({
      start: "2026-09-24",
      synced: "2026-09-24",
      points: [
        { date: "2026-09-24", value: 750 + 70 + 315 },
        { date: "2026-10-01", value: 1_050 + 70 + 315 },
        { date: "2026-10-10", value: 1_050 + 70 + 315 },
        { date: "2026-12-20", value: 1_050 + 70 + 315 + 5 },
        { date: "2026-12-24", value: 1_000 + 70 + 315 + 5 },
        { date: "2026-12-26", value: 1_100 + 70 + 315 + 5 },
        { date: "2027-01-10", value: 1_100 + 70 + 315 + 5 },
      ],
    });
    expect(all.start).toBe(mine.start);
    expect(all.points[0]!.value - mine.points[0]!.value).toBe(10_000);
    expect(all.points.at(-1)!.value - mine.points.at(-1)!.value).toBe(9_000);

    // 逐帳戶的走勢加起來要等於合計。
    const byAccount = buildAccountHistory(input, 3);
    const valueAt = (accountId: string, date: string) =>
      byAccount
        .filter((row) => row.accountId === accountId && row.date <= date)
        .at(-1)?.netWorth ?? 0;
    for (const point of all.points)
      expect(
        input.accounts.reduce(
          (sum, row) => sum + valueAt(row.id, point.date),
          0,
        ),
      ).toBe(point.value);
  });

  it("持股以成交日與異動後庫存倒推，賣光、配股與缺價都正確處理", () => {
    const move = (
      symbol: string,
      date: string,
      code: string,
      quantity: number,
      balanceAfter: number,
    ) => ({ account: "a", symbol, date, code, quantity, balanceAfter });
    const value = createBrokerValuation({
      positions: [
        { account: "a", symbol: "HELD", quantity: 100 },
        { account: "a", symbol: "MOVED", quantity: 1_050 },
      ],
      movements: [
        move("MOVED", "2026-10-01", "113", 1_000, 2_000),
        move("MOVED", "2026-10-13", "213", 50, 2_050),
        move("SOLD", "2026-11-05", "123", 500, 0),
        move("MOVED", "2026-11-10", "123", 1_000, 1_050),
      ],
      prices: ["HELD", "MOVED", "SOLD"].flatMap((symbol) =>
        [
          "2026-09-30",
          "2026-10-13",
          "2026-10-25",
          "2026-11-05",
          "2026-11-10",
        ].map((date) => ({ symbol, date, close: symbol === "HELD" ? 10 : 2 })),
      ),
    });
    expect(value("2026-09-30")).toBe(1_000 + 2_000 + 1_000);
    expect(value("2026-10-13")).toBe(1_000 + 4_100 + 1_000);
    expect(value("2026-11-05")).toBe(1_000 + 4_100);
    expect(value("2026-11-10")).toBe(1_000 + 2_100);
    expect(value("2026-09-29")).toBeNull();
    expect(value("2026-12-10")).toBeNull();
  });

  it("集保沒有的較早總市值以庫存乘收盤價接上，缺價就停在有資料的那天", () => {
    const input = {
      positions: [{ account: "A|1", symbol: "2330", quantity: 10 }],
      movements: [
        {
          account: "A|1",
          symbol: "2330",
          date: "2026-09-02",
          code: "S1",
          quantity: 4,
          balanceAfter: 10,
        },
      ],
      prices: [
        { symbol: "2330", date: "2026-09-01", close: 100 },
        { symbol: "2330", date: "2026-09-02", close: 110 },
        { symbol: "2330", date: "2026-09-03", close: 120 },
      ],
    };
    const points = [
      { date: "2026-09-01", value: 600 },
      { date: "2026-09-02", value: 1_100 },
    ];
    expect(extendStockTotals("2026-09-03", "2026-09-01", input)).toEqual({
      points,
      complete: true,
    });
    expect(extendStockTotals("2026-09-03", "2026-08-01", input)).toEqual({
      points,
      complete: false,
    });
  });

  it("把總市值拆回各證券戶，加起來等於總市值，兩戶以上缺價就略過", () => {
    const input = {
      positions: [
        { account: "big", symbol: "A", quantity: 100 },
        { account: "small", symbol: "B", quantity: 10 },
        { account: "other", symbol: "C", quantity: 1 },
      ],
      movements: [
        {
          account: "small",
          symbol: "B",
          date: "2026-11-10",
          code: "113",
          quantity: 4,
          balanceAfter: 10,
        },
      ],
      prices: [
        { symbol: "A", date: "2026-12-01", close: 9 },
        { symbol: "B", date: "2026-11-01", close: 5 },
        { symbol: "B", date: "2026-11-12", close: 6 },
        { symbol: "B", date: "2026-12-01", close: 7 },
        { symbol: "C", date: "2026-11-01", close: 20 },
      ],
    };
    const split = (date: string, value: number) =>
      splitBrokerHistory([{ date, value }], input, "big").map((row) => [
        row.broker,
        row.netWorth,
      ]);
    // 買進以前只有 6 股。
    expect(split("2026-11-02", 1_000)).toEqual([
      ["big", 950],
      ["small", 30],
      ["other", 20],
    ]);
    expect(split("2026-11-12", 1_000)).toEqual([
      ["big", 920],
      ["small", 60],
      ["other", 20],
    ]);
    // 只有 other 缺價：由它取差額。
    expect(split("2026-12-01", 1_000)).toEqual([
      ["big", 900],
      ["small", 70],
      ["other", 30],
    ]);
    expect(split("2026-12-20", 1_000)).toEqual([]);
  });
});
