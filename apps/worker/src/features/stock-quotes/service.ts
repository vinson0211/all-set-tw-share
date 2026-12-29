import { taipeiDateKey } from "@taiwan-fin-hub/shared";
import { z } from "zod";
import {
  listHeldSymbols,
  saveStockQuotes,
  type StockQuote,
} from "./repository";

/** 證交所基本市況報導，上市與上櫃都查得到。 */
export const STOCK_QUOTE_API_URL =
  "https://mis.twse.com.tw/stock/api/getStockInfo.jsp";

const PROVIDER_TIMEOUT_MS = 10_000;
/** 開盤到收盤後一輪排程；集合競價的收盤價 13:30 才出來。 */
const OPEN_MINUTE = 9 * 60;
const LAST_MINUTE = 14 * 60;

const responseSchema = z.object({
  msgArray: z.array(
    // 查不到的代號會回一筆只有空白 c 的資料，因此都是選填。
    z.object({
      c: z.string().optional(),
      /** 成交價；這一刻沒有成交時是 "-"。 */
      z: z.string().optional(),
      /** 上一次撮合的成交價。 */
      pz: z.string().optional(),
      /** 昨收。 */
      y: z.string().optional(),
      /** 五檔買價，以底線分隔。 */
      b: z.string().optional(),
      d: z.string().optional(),
      t: z.string().optional(),
    }),
  ),
});

const positive = (value: string | undefined) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

export function isMarketOpen(now: Date) {
  const taipei = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const day = taipei.getUTCDay();
  const minute = taipei.getUTCHours() * 60 + taipei.getUTCMinutes();
  return day >= 1 && day <= 5 && minute >= OPEN_MINUTE && minute < LAST_MINUTE;
}

export async function fetchStockQuotes(
  symbols: string[],
  fetcher: typeof fetch = fetch,
): Promise<StockQuote[]> {
  // 不知道是上市還是上櫃，兩種都問；不存在的那個不會回傳。
  const channels = symbols.flatMap((symbol) => [
    `tse_${symbol}.tw`,
    `otc_${symbol}.tw`,
  ]);
  const query = new URLSearchParams({
    ex_ch: channels.join("|"),
    json: "1",
    delay: "0",
  });
  const response = await fetcher(`${STOCK_QUOTE_API_URL}?${query}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  if (!response.ok)
    throw new Error(`Stock quote provider returned ${response.status}.`);
  const { msgArray } = responseSchema.parse(await response.json());
  const held = new Set(symbols);
  return msgArray.flatMap((row) => {
    const price =
      positive(row.z) ?? positive(row.pz) ?? positive(row.b?.split("_")[0]);
    const day = /^(\d{4})(\d{2})(\d{2})$/.exec(row.d ?? "");
    if (!row.c || !held.has(row.c) || price === null || !day) return [];
    if (!/^\d{2}:\d{2}:\d{2}$/.test(row.t ?? "")) return [];
    const date = `${day[1]}-${day[2]}-${day[3]}`;
    return [
      {
        symbol: row.c,
        price,
        previousClose: positive(row.y),
        quotedAt: new Date(`${date}T${row.t}+08:00`).toISOString(),
      },
    ];
  });
}

/** 一次問完所有持股；只送出股票代號。 */
export async function refreshStockQuotes(
  db: D1Database,
  fetcher: typeof fetch = fetch,
  now = new Date(),
) {
  const symbols = await listHeldSymbols(db);
  if (symbols.length === 0) return [];
  const quotes = await fetchStockQuotes(symbols, fetcher);
  if (quotes.length) await saveStockQuotes(db, quotes, now.toISOString());
  return quotes;
}

/** 開盤時間的排程；抓不到時沿用上一次的價格，不影響其他工作。 */
export async function safelyRefreshStockQuotes(
  db: D1Database,
  now = new Date(),
) {
  if (!isMarketOpen(now)) return;
  try {
    await refreshStockQuotes(db, fetch, now);
  } catch (error) {
    console.error(
      `[stock-quotes] ${taipeiDateKey(now)} 無法更新股價`,
      error instanceof Error ? error.message : "unknown",
    );
  }
}
