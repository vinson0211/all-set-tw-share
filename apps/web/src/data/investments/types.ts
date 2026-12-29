import type {
  BudgetOwner,
  ConnectorId,
  InvestmentCostSource,
} from "@taiwan-fin-hub/shared";

export interface InvestmentRow {
  id: string;
  /** 產生持股的資料來源，用於依機構分組。 */
  connectorId: ConnectorId | "us-stock" | "statement";
  /** 來源內的持股識別碼；加密貨幣合約為 `futures-*`、錢包總值為 `wallet-*`，無持股列以 `empty` 開頭。 */
  sourceId: string;
  assetType: "stock" | "etf" | "fund" | "crypto";
  symbol?: string;
  name: string;
  quantity?: number;
  marketValue?: number;
  cashBalance?: number;
  /** 原幣成本；來源尚未提供或無法取得時保留 null。 */
  costBasis?: number | null;
  /** 原幣未實現損益；不併入市值。 */
  unrealizedPnl?: number | null;
  /** 成本是券商給的、自己填的還是估的。 */
  costSource?: InvestmentCostSource | null;
  /** 交易市場，例如 TW 或 US。 */
  market?: string | null;
  /** 券商分公司代號與交易帳號，用於辨識持股來源。 */
  brokerNo?: string | null;
  brokerAccount?: string | null;
  /** 券商名稱，取自同一券商的交易；沒有交易時為 null。 */
  brokerName?: string | null;
  /** 券商帳戶標記為只追蹤：照常顯示，但不計入淨資產。 */
  trackedOnly?: boolean;
  /** 券商帳戶是哪位家人的；自己的或只追蹤時為 null。 */
  owner?: BudgetOwner | null;
  currency: string;
  asOfDate: string;
  /** 市值用的是盤中股價時，報價的時間。 */
  quotedAt?: string | null;
  /** 當天漲跌多少錢；只有收盤價時為 null。 */
  dayChange?: number | null;
}

export interface InvestmentTransactionRow {
  id: string;
  connectorId: ConnectorId;
  accountId: string;
  sourceId: string;
  brokerNo?: string;
  brokerAccount?: string;
  brokerName?: string;
  symbol?: string;
  name?: string;
  assetType?: "stock" | "etf" | "fund" | "bond" | "unknown";
  tradeDate?: string;
  postedDate?: string;
  transactionCode?: string;
  transactionName?: string;
  quantity?: number;
  price?: number;
  amount?: number;
  /** 賣出的已實現損益；買進或來源沒有完整成本時為 null。 */
  realizedPnl?: number | null;
  currency: string;
}
