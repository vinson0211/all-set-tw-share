import { honoFactory } from "../../platform/hono";
import { jsonError } from "../../platform/http";
import { refreshStockQuotes } from "./service";

export const stockQuoteRoutes = honoFactory.createApp();

stockQuoteRoutes.post("/stock-quotes/refresh", async (c) => {
  try {
    const quotes = await refreshStockQuotes(c.env.DB);
    return c.json({ quotes });
  } catch (error) {
    console.error(
      "[stock-quotes] 手動更新失敗",
      error instanceof Error ? error.message : "unknown",
    );
    return jsonError(
      "STOCK_QUOTES_UNAVAILABLE",
      "暫時抓不到證交所的報價。",
      502,
    );
  }
});
