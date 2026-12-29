import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getInvestmentPage } from "../../../src/features/investments/service";
import {
  isMarketOpen,
  refreshStockQuotes,
} from "../../../src/features/stock-quotes/service";
import { createTestD1 } from "../../helpers/d1";

describe("盤中股價", () => {
  it("只在平日開盤時間更新", () => {
    const at = (value: string) => isMarketOpen(new Date(`${value}+08:00`));
    expect(at("2027-02-01T08:59:00")).toBe(false);
    expect(at("2027-02-01T09:00:00")).toBe(true);
    expect(at("2027-02-01T13:50:00")).toBe(true);
    expect(at("2027-02-01T14:00:00")).toBe(false);
    expect(at("2027-01-31T10:00:00")).toBe(false);
  });

  describe("換算市值（隔離 D1）", () => {
    let harness: Awaited<ReturnType<typeof createTestD1>>;
    let db: D1Database;
    beforeAll(async () => {
      harness = await createTestD1();
      db = harness.binding;
      await db.batch(
        ["0001", "0002"].map((symbol) =>
          db
            .prepare(
              `INSERT INTO investment_positions (id, connector_id, source_id, asset_type, symbol, name, broker_no, broker_account, market, quantity, market_value, currency, as_of_date, created_at, updated_at)
               VALUES (?1, 'tdcc', ?1, 'stock', ?1, ?1, '1', '2', 'TW', 100, 1000, 'TWD', '2027-02-01T00:00:00.000Z', '2027-02-01', '2027-02-01')`,
            )
            .bind(symbol),
        ),
      );
    }, 60_000);
    afterAll(async () => {
      await harness?.mf.dispose();
    });

    const quote = (rows: object[]) =>
      refreshStockQuotes(db, async (input) => {
        const channels = new URL(String(input)).searchParams.get("ex_ch");
        expect(channels).toBe(
          "tse_0001.tw|otc_0001.tw|tse_0002.tw|otc_0002.tw",
        );
        return Response.json({ msgArray: rows });
      });
    const read = async () =>
      (await getInvestmentPage(db, 10)).positions.map((row) => [
        row.symbol,
        row.marketValue,
        row.dayChange,
      ]);

    it("報價比庫存新才採用；查不到的空資料略過", async () => {
      await quote([
        { c: "0001", z: "12.5", y: "10", d: "20270201", t: "13:30:00" },
        { tv: "-", s: "-", c: "", z: "-" },
      ]);
      expect(await read()).toEqual([
        ["0001", 1_000, null],
        ["0002", 1_000, null],
      ]);
      await quote([
        // 這一刻沒有成交時，用上一次撮合的價格。
        { c: "0001", z: "-", pz: "12", y: "10", d: "20270202", t: "10:00:00" },
        { c: "9999", z: "1", y: "1", d: "20270202", t: "10:00:00" },
      ]);
      expect(await read()).toEqual([
        ["0001", 1_200, 200],
        ["0002", 1_000, null],
      ]);
    });
  });
});
