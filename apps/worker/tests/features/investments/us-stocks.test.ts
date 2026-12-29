import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getInvestmentPage } from "../../../src/features/investments/service";
import {
  UsStockNotFoundError,
  isUsMarketOpen,
  refreshUsStocks,
  setUsStockHoldings,
} from "../../../src/features/us-stocks/service";
import { createTestD1 } from "../../helpers/d1";

const BROKER = { brokerNo: "1", brokerAccount: "2" };
const yahoo = (price: number, time: string) =>
  Response.json({
    chart: {
      result: [
        {
          meta: {
            currency: "USD",
            regularMarketPrice: price,
            regularMarketTime: Date.parse(time) / 1000,
            chartPreviousClose: 9,
            longName: "Example Corp",
          },
        },
      ],
    },
  });

describe("複委託美股", () => {
  it("只在美股開盤前後更新，涵蓋夏令與冬令時間", () => {
    const at = (value: string) => isUsMarketOpen(new Date(value));
    expect(at("2027-02-01T13:29:00Z")).toBe(false);
    expect(at("2027-02-01T13:30:00Z")).toBe(true);
    expect(at("2027-02-01T21:50:00Z")).toBe(true);
    expect(at("2027-02-01T22:00:00Z")).toBe(false);
    expect(at("2027-01-31T15:00:00Z")).toBe(false);
  });

  describe("持股與走勢（隔離 D1）", () => {
    let harness: Awaited<ReturnType<typeof createTestD1>>;
    let db: D1Database;
    beforeAll(async () => {
      harness = await createTestD1();
      db = harness.binding;
      await db
        .prepare(
          "INSERT OR REPLACE INTO exchange_rates (currency, rate_to_twd, updated_at) VALUES ('USD', 30, '2027-02-01')",
        )
        .run();
      vi.spyOn(console, "error").mockImplementation(() => {});
    }, 60_000);
    afterAll(async () => {
      vi.restoreAllMocks();
      await harness?.mf.dispose();
    });

    const read = async () =>
      (await getInvestmentPage(db, 10)).positions.map((row) => ({
        symbol: row.symbol,
        name: row.name,
        value: row.marketValue,
        pnl: row.unrealizedPnl,
        currency: row.currency,
      }));
    const history = async () =>
      (
        await db
          .prepare(
            "SELECT date, net_worth FROM net_worth_history WHERE source = 'us-stock' ORDER BY date",
          )
          .all()
      ).results;

    it("查不到的代號不存", async () => {
      await expect(
        setUsStockHoldings(
          db,
          { ...BROKER, holdings: [{ symbol: "NOPE", quantity: 1, cost: 1 }] },
          async () => new Response("", { status: 404 }),
        ),
      ).rejects.toBeInstanceOf(UsStockNotFoundError);
      expect(await read()).toEqual([]);
    });

    it("填好後列入持倉、損益與走勢；第一個來源失敗時改問第二個", async () => {
      await setUsStockHoldings(
        db,
        { ...BROKER, holdings: [{ symbol: "ABC", quantity: 10, cost: 120 }] },
        async () => yahoo(10, "2027-02-01T21:00:00Z"),
        new Date("2027-02-02T00:00:00Z"),
      );
      const row = { symbol: "ABC", name: "Example Corp", currency: "USD" };
      expect(await read()).toEqual([{ ...row, value: 100, pnl: -20 }]);

      await refreshUsStocks(
        db,
        async (input) =>
          String(input).includes("nasdaq")
            ? Response.json({
                data: {
                  companyName: "Example",
                  primaryData: { lastSalePrice: "$15.00", netChange: "+5.00" },
                },
              })
            : new Response("", { status: 429 }),
        new Date("2027-02-03T00:00:00Z"),
      );
      expect(await read()).toEqual([{ ...row, value: 150, pnl: 30 }]);
      expect(await history()).toEqual([
        { date: "2027-02-02", net_worth: 3_000 },
        { date: "2027-02-03", net_worth: 4_500 },
      ]);
    });

    it("賣光時移除，走勢記 0", async () => {
      await setUsStockHoldings(
        db,
        { ...BROKER, holdings: [{ symbol: "ABC", quantity: 0, cost: 0 }] },
        async () => {
          throw new Error("不該查股價");
        },
        new Date("2027-02-04T00:00:00Z"),
      );
      expect(await read()).toEqual([]);
      expect((await history()).at(-1)).toEqual({
        date: "2027-02-04",
        net_worth: 0,
      });
    });
  });
});
