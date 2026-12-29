import { estimatedSellCost } from "@taiwan-fin-hub/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { holdingCost } from "../../../src/features/investments/cost";
import type {
  CostAnchor,
  CostMovement,
} from "../../../src/features/investments/repository";
import {
  getInvestmentPage,
  setInvestmentCosts,
} from "../../../src/features/investments/service";
import { summarizeInvestments } from "../../../src/features/widget/service";
import { createTestD1 } from "../../helpers/d1";

const key = { brokerNo: "1", brokerAccount: "2", symbol: "0001" };
const move = (
  day: string,
  code: string,
  quantity: number,
  balanceAfter: number,
  close: number | null = 10,
): CostMovement => ({
  ...key,
  tradeDate: day,
  postedDate: day,
  code,
  quantity,
  balanceAfter,
  close,
});
const anchor = (quantity: number, cost: number): CostAnchor => ({
  ...key,
  quantity,
  cost,
  asOfDate: "2027-01-10",
});
const at = (quantity: number) => ({ quantity, asOfDate: "2027-02-01" });

describe("集保持股的成本", () => {
  it("填過之後接著算買賣，填寫以前的異動不重複計算", () => {
    const before = move("2027-01-10", "113", 100, 100);
    expect(holdingCost(at(100), anchor(100, 900), [before])).toEqual({
      cost: 900,
      source: "entered",
    });
    const result = holdingCost(at(150), anchor(100, 900), [
      before,
      move("2027-01-12", "113", 100, 200, 12),
      move("2027-01-20", "123", 50, 150),
      // 還沒入帳的不算。
      move("2027-02-02", "123", 150, 0),
    ]);
    expect(result).toMatchObject({ source: "estimated" });
    expect((result as { cost: number }).cost).toBeCloseTo(
      (900 + 1_200 * 1.001425) * 0.75,
    );
  });

  it("只賣出時仍是填的成本", () => {
    expect(
      holdingCost(at(40), anchor(100, 900), [
        move("2027-01-12", "123", 60, 40),
      ]),
    ).toEqual({ cost: 360, source: "entered" });
  });

  it.each([
    ["缺收盤價", move("2027-01-12", "113", 10, 110, null)],
    ["匯撥或配發", move("2027-01-12", "213", 10, 110)],
  ])("%s時要重填，不猜測", (_name, row) => {
    expect(holdingCost(at(110), anchor(100, 900), [row])).toEqual({
      source: "outdated",
    });
    expect(holdingCost(at(110), undefined, [row])).toBeNull();
  });

  it("沒填過時，只有從零開始買的才估計", () => {
    expect(
      holdingCost(at(20), undefined, [
        move("2026-12-01", "113", 5, 5),
        move("2026-12-05", "123", 5, 0),
        move("2027-01-12", "113", 20, 20),
      ]),
    ).toEqual({ cost: 200 * 1.001425, source: "estimated" });
    expect(
      holdingCost(at(120), undefined, [move("2027-01-12", "113", 20, 120)]),
    ).toBeNull();
    expect(
      holdingCost(at(30), undefined, [move("2027-01-12", "113", 20, 20)]),
    ).toBeNull();
  });
});

describe("賣出成本", () => {
  it.each([
    ["stock", "2330", 873_440, 1_244 + 2_620],
    ["etf", "00692", 2_675_512.6, 3_812 + 2_675],
    ["etf", "00720B", 451_219.99999999994, 642],
  ])("%s %s", (assetType, symbol, marketValue, cost) => {
    expect(estimatedSellCost({ assetType, symbol, marketValue })).toBe(cost);
  });
});

describe("填成本（隔離 D1）", () => {
  let harness: Awaited<ReturnType<typeof createTestD1>>;
  let db: D1Database;
  beforeAll(async () => {
    harness = await createTestD1();
    db = harness.binding;
    const position = (symbol: string, quantity: number, value: number) =>
      db
        .prepare(
          `INSERT INTO investment_positions (id, connector_id, source_id, asset_type, symbol, name, broker_no, broker_account, market, quantity, market_value, currency, as_of_date, created_at, updated_at)
           VALUES (?1, 'tdcc', ?1, 'stock', ?1, ?1, '1', '2', 'TW', ?2, ?3, 'TWD', '2027-02-01T00:00:00.000Z', '2027-02-01', '2027-02-01')`,
        )
        .bind(symbol, quantity, value);
    await db.batch([position("0001", 100, 1_200), position("0002", 10, 500)]);
  }, 60_000);
  afterAll(async () => {
    await harness?.mf.dispose();
  });

  it("以平均成本存、讀出損益，可以移除", async () => {
    const save = (averageCost: number | null, symbol = "0001") =>
      setInvestmentCosts(db, {
        brokerNo: "1",
        brokerAccount: "2",
        costs: [{ symbol, averageCost }],
      });
    await save(10);
    const { positions } = await getInvestmentPage(db, 100);
    expect(positions.find((row) => row.symbol === "0001")).toMatchObject({
      costBasis: 1_000,
      // 1,200 − 手續費 1 − 稅 3 − 成本 1,000
      unrealizedPnl: 196,
      costSource: "entered",
    });
    expect(positions.find((row) => row.symbol === "0002")).toMatchObject({
      costBasis: null,
      costSource: null,
    });
    expect(summarizeInvestments(positions, {})).toEqual({
      asOf: "2027-02-01",
      day: null,
      performance: {
        pnl: 196,
        percent: 19.6,
        counted: 1,
        total: 2,
        estimated: false,
      },
      holdings: [{ name: "0001", pnl: 196, percent: 19.6, estimated: false }],
    });
    await expect(save(10, "9999")).rejects.toThrow();
    await save(null);
    expect(
      (await getInvestmentPage(db, 100)).positions.every(
        (row) => row.costBasis === null,
      ),
    ).toBe(true);
  });
});
