/** 台幣金額絕對值低於此金額的持股視為小額：加密貨幣同步時不輸出，前端不列出但計入小計。 */
export const INVESTMENT_DUST_THRESHOLD_TWD = 10;

/**
 * 加密貨幣交易所本次同步沒有任何持股時寫入的零值列 sourceId，避免「最新持股」退回前一天；
 * 前端據此不列出這一列，改顯示「目前沒有持股」。
 */
export const EMPTY_INVESTMENT_SOURCE_ID = "empty";

/**
 * 持股成本的來源：provided 券商提供、entered 使用者填的、estimated 有些買進用當天收盤價估、
 * outdated 填過但之後有無法接著算的異動，要重填。沒有成本時為 null。
 */
export type InvestmentCostSource =
  "provided" | "entered" | "estimated" | "outdated";

/** 填寫持股成本；averageCost 為 null 時移除填過的成本。 */
export interface InvestmentCostInput {
  brokerNo: string;
  brokerAccount: string;
  costs: { symbol: string; averageCost: number | null }[];
}

/** 複委託的美股；quantity 為 0 時移除。cost 是總成本，美元。 */
export interface UsStockHoldingInput {
  brokerNo: string;
  brokerAccount: string;
  holdings: { symbol: string; quantity: number; cost: number }[];
}

export interface InvestmentPerformance {
  /** 有成本的持股合計，台幣。 */
  cost: number;
  pnl: number;
  /** 報酬率，百分比。 */
  percent: number;
  /** 有成本可以算的檔數，與全部檔數。 */
  counted: number;
  total: number;
  /** 有任何一檔的成本是估的。 */
  estimated: boolean;
}

/** 牌告手續費；券商折扣各家不同，不猜。 */
export const BROKER_FEE_RATE = 0.001425;

/**
 * 現在賣掉要付的手續費與證券交易稅（台幣），與券商 App 的預估損益算法相同，各自捨去小數。
 * 股票 0.3%、ETF 0.1%；債券 ETF（代號結尾 B，主動式為 D）停徵到 2036 年底。
 */
export function estimatedSellCost(position: {
  assetType: string;
  symbol?: string | null;
  marketValue: number;
}) {
  const taxRate =
    position.assetType !== "etf"
      ? 0.003
      : /[BD]$/.test(position.symbol ?? "")
        ? 0
        : 0.001;
  // 市值是股數乘收盤價，可能帶有浮點誤差。
  const value = Math.floor(position.marketValue + 1e-6);
  return Math.floor(value * BROKER_FEE_RATE) + Math.floor(value * taxRate);
}

/** 未實現損益合計；只算有成本的持股，都沒有成本時為 null。 */
export function investmentPerformance(
  rows: readonly {
    marketValue?: number | null;
    costBasis?: number | null;
    unrealizedPnl?: number | null;
    costSource?: InvestmentCostSource | null;
    currency: string;
  }[],
  rates: Readonly<Record<string, number>>,
): InvestmentPerformance | null {
  const held = rows.filter((row) => row.marketValue);
  let cost = 0;
  let pnl = 0;
  let counted = 0;
  let estimated = false;
  for (const row of held) {
    const rate = row.currency === "TWD" ? 1 : rates[row.currency];
    if (!rate || row.costBasis == null || row.unrealizedPnl == null) continue;
    if (row.costBasis <= 0) continue;
    cost += row.costBasis * rate;
    pnl += row.unrealizedPnl * rate;
    counted += 1;
    estimated ||= row.costSource === "estimated";
  }
  return counted === 0
    ? null
    : {
        cost,
        pnl,
        percent: (pnl / cost) * 100,
        counted,
        total: held.length,
        estimated,
      };
}

/** 盤中股價的時間與當天的漲跌合計（台幣）；沒有盤中股價時為 null。 */
export function dayMovement(
  rows: readonly { quotedAt?: string | null; dayChange?: number | null }[],
): { quotedAt: string; change: number } | null {
  let quotedAt = "";
  let change = 0;
  for (const row of rows) {
    if (!row.quotedAt) continue;
    if (row.quotedAt > quotedAt) quotedAt = row.quotedAt;
    change += row.dayChange ?? 0;
  }
  return quotedAt ? { quotedAt, change } : null;
}
