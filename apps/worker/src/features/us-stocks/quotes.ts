import { z } from "zod";
import type { StockQuote } from "../stock-quotes/repository";

const PROVIDER_TIMEOUT_MS = 10_000;
/** 沒有瀏覽器的 User-Agent 時，兩個來源都會拒絕。 */
const HEADERS = {
  Accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
};

export type UsQuote = StockQuote & { name: string | null };

const yahooSchema = z.object({
  chart: z.object({
    result: z
      .array(
        z.object({
          meta: z.object({
            currency: z.string().nullish(),
            regularMarketPrice: z.number().positive(),
            regularMarketTime: z.number().positive(),
            chartPreviousClose: z.number().positive().nullish(),
            longName: z.string().nullish(),
            shortName: z.string().nullish(),
          }),
        }),
      )
      .min(1),
  }),
});

const nasdaqSchema = z.object({
  data: z
    .object({
      companyName: z.string().nullish(),
      primaryData: z.object({
        lastSalePrice: z.string(),
        netChange: z.string().nullish(),
      }),
    })
    .nullable(),
});

async function getJson(url: string, fetcher: typeof fetch) {
  const response = await fetcher(url, {
    headers: HEADERS,
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  if (!response.ok)
    throw new Error(`US quote provider returned ${response.status}.`);
  return response.json();
}

async function fromYahoo(
  symbol: string,
  fetcher: typeof fetch,
): Promise<UsQuote | null> {
  // Yahoo 的股份類別用連字號，例如 BRK-B。
  const ticker = encodeURIComponent(symbol.replace(".", "-"));
  const { chart } = yahooSchema.parse(
    await getJson(
      `https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?range=1d&interval=1d`,
      fetcher,
    ),
  );
  const { meta } = chart.result[0]!;
  if (meta.currency !== "USD") return null;
  return {
    symbol,
    price: meta.regularMarketPrice,
    previousClose: meta.chartPreviousClose ?? null,
    quotedAt: new Date(meta.regularMarketTime * 1000).toISOString(),
    name: meta.longName || meta.shortName || null,
  };
}

async function fromNasdaq(
  symbol: string,
  fetcher: typeof fetch,
  now: Date,
): Promise<UsQuote | null> {
  const ticker = encodeURIComponent(symbol);
  for (const assetClass of ["stocks", "etf"]) {
    const { data } = nasdaqSchema.parse(
      await getJson(
        `https://api.nasdaq.com/api/quote/${ticker}/info?assetclass=${assetClass}`,
        fetcher,
      ),
    );
    const price = Number(data?.primaryData.lastSalePrice.replace(/[$,]/g, ""));
    if (!data || !(price > 0)) continue;
    const change = Number(
      (data.primaryData.netChange ?? "").replace(/[+,]/g, "") || Number.NaN,
    );
    return {
      symbol,
      price,
      previousClose:
        Number.isFinite(change) && price > change ? price - change : null,
      quotedAt: now.toISOString(),
      name: data.companyName || null,
    };
  }
  return null;
}

/** 逐檔查美股報價，只送出代號；第一個來源拿不到時改問第二個，都拿不到的略過。 */
export async function fetchUsQuotes(
  symbols: string[],
  fetcher: typeof fetch = fetch,
  now = new Date(),
): Promise<UsQuote[]> {
  const quotes = await Promise.all(
    symbols.map(async (symbol) => {
      const attempts = [
        () => fromYahoo(symbol, fetcher),
        () => fromNasdaq(symbol, fetcher, now),
      ];
      for (const attempt of attempts) {
        try {
          const quote = await attempt();
          if (quote) return quote;
        } catch (error) {
          console.error(
            "[us-stocks] 報價來源失敗",
            // Zod 的訊息會帶出整份回應結構，只留類型。
            error instanceof z.ZodError
              ? "unexpected response"
              : error instanceof Error
                ? error.message
                : "unknown",
          );
        }
      }
      return null;
    }),
  );
  return quotes.filter((quote) => quote !== null);
}
