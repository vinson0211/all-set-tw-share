import { describe, expect, it } from "vitest";
import {
  accountsTrend,
  brokersTrend,
  categoryTrend,
  pieSlices,
  statementTrendPoints,
  trendInRange,
} from "./asset-chart";

describe("資產頁的走勢與比例", () => {
  it("同一家的帳戶逐日沿用前值後加總，不含別家", () => {
    const row = (accountId: string, date: string, netWorth: number) => ({
      accountId,
      date,
      netWorth,
    });
    const points = accountsTrend(
      [
        row("a", "2026-10-01", 100),
        row("b", "2026-10-01", 50),
        row("other", "2026-10-01", 999),
        row("a", "2026-11-05", 80),
        row("b", "2026-12-20", 70),
      ],
      ["a", "b"],
    );
    expect(points).toEqual([
      { date: "2026-10-01", value: 150 },
      { date: "2026-11-05", value: 130 },
      { date: "2026-12-20", value: 150 },
    ]);
    // 期間起點沿用前一筆，並延伸到今天。
    expect(trendInRange(points, 1, "2026-12-26")).toEqual([
      { date: "2026-11-26", value: 130 },
      { date: "2026-12-20", value: 150 },
      { date: "2026-12-26", value: 150 },
    ]);
    expect(trendInRange(points, 1, "2027-03-31")[0]!.date).toBe("2027-02-28");
  });

  it("全部資產不含投入成本，手動資產不在登錄那天跳升", () => {
    const rows = [
      {
        date: "2026-10-01",
        netWorth: 200,
        assetType: "deposit",
        source: "bank",
      },
      { date: "2026-10-02", netWorth: 300, assetType: "stock", source: "tdcc" },
      {
        date: "2026-10-02",
        netWorth: 250,
        assetType: "stock_cost",
        source: "cost",
      },
      { date: "2026-12-01", netWorth: 40, assetType: "car", source: "manual" },
    ];
    expect(categoryTrend(rows, "all")).toEqual([
      { date: "2026-10-01", value: 240 },
      { date: "2026-10-02", value: 540 },
      { date: "2026-12-01", value: 540 },
    ]);
    expect(categoryTrend(rows, "investments")).toEqual([
      { date: "2026-10-02", value: 300 },
    ]);
  });

  it("對帳單證券戶不在集保拆分走勢裡，改用完整收盤價的市值", () => {
    expect(
      brokersTrend(
        [{ broker: "1111|0001", date: "2026-10-01", netWorth: 100 }],
        ["2222|0**2"],
      ),
    ).toEqual([]);
    expect(
      statementTrendPoints([
        { date: "2026-09-30", value: 400 },
        { date: "2026-10-01", value: null },
        { date: "2026-10-02", value: 418 },
      ]),
    ).toEqual([
      { date: "2026-09-30", value: 400 },
      { date: "2026-10-02", value: 418 },
    ]);
  });

  it("圓餅只算有金額的項目，占比合計為 1", () => {
    const slices = pieSlices(
      [75, 0, 25, -10].map((value, index) => ({
        key: String(index),
        label: "",
        value,
        color: "",
      })),
    );
    expect(slices.map((slice) => [slice.key, slice.share])).toEqual([
      ["0", 0.75],
      ["2", 0.25],
    ]);
    expect(slices.at(-1)!.end).toBeCloseTo(Math.PI * 2);
  });
});
