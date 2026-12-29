import { z } from "zod";
import { addDays, getNetWorthHistoryStart } from "../net-worth/service";
import { findDueStockPrice, saveStockPrices } from "./repository";

/** 台股每日行情的公開資料來源（上市、上櫃與 ETF），一次查詢一檔股票的整段期間。 */
export const STOCK_PRICE_API_URL = "https://api.finmindtrade.com/api/v4/data";

const PROVIDER_TIMEOUT_MS = 10_000;
/** 之後每天的收盤價可由集保持倉換算，這裡只補歷史並每週校正一次。 */
const REFRESH_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
/** 起點前多抓幾天，讓起點遇到假日時仍有前一個交易日的收盤價。 */
const LOOKBACK_DAYS = 14;

const providerResponseSchema = z.object({
  status: z.literal(200),
  data: z.array(
    z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      close: z.number().finite(),
    }),
  ),
});

/**
 * 每次只查一檔。Workers 的對外 IP 由許多網站共用，來源的免費額度可能已被用完（402），
 * 短時間連續重試會讓 IP 被暫時封鎖，因此失敗就等下一次排程。
 */
export async function refreshNextStockPrice(
  db: D1Database,
  fetcher: typeof fetch = fetch,
  now = new Date(),
) {
  const start =
    (await getNetWorthHistoryStart(db)) ??
    addDays(now.toISOString().slice(0, 10), -365);
  const from = addDays(start, -LOOKBACK_DAYS);
  const due = await findDueStockPrice(db, {
    from,
    staleBefore: new Date(now.getTime() - REFRESH_INTERVAL_MS).toISOString(),
  });
  if (!due) return null;
  const query = new URLSearchParams({
    dataset: "TaiwanStockPrice",
    data_id: due.symbol,
    start_date: due.lastDate ?? from,
  });
  const response = await fetcher(`${STOCK_PRICE_API_URL}?${query}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  if (!response.ok)
    throw new Error(`Stock price provider returned ${response.status}.`);
  const { data } = providerResponseSchema.parse(await response.json());
  await saveStockPrices(
    db,
    due.symbol,
    // 當天沒有成交時來源的收盤價為 0，沿用前一個交易日。
    data.filter((row) => row.close > 0),
    due.lastDate ?? from,
    now.toISOString(),
  );
  return due.symbol;
}

/** 股價只影響走勢拆分；來源暫時失敗時留待下一次排程，不影響其他工作。 */
export async function safelyRefreshNextStockPrice(db: D1Database) {
  try {
    await refreshNextStockPrice(db);
  } catch (error) {
    console.error(
      "[stock-prices] 無法更新收盤價，留待下次排程",
      error instanceof Error ? error.message : "unknown",
    );
  }
}
