import type { BudgetOwner } from "@taiwan-fin-hub/shared";

/** mine 不含只追蹤的帳戶；all 包含全部帳戶。 */
export type NetWorthHistoryScope = "mine" | "all";

export interface NetWorthHistoryRow {
  date: string;
  netWorth: number;
  assetType: string;
  source: string;
}

/** 單一存款帳戶某天的餘額（換算台幣）；只有變動的日期。 */
export interface AccountHistoryRow {
  accountId: string;
  date: string;
  netWorth: number;
}

/** 單一證券戶某天的台股市值；`broker` 為「券商代號|帳號」。 */
export interface BrokerHistoryRow {
  broker: string;
  date: string;
  netWorth: number;
}

export interface ExchangeRateRow {
  currency: string;
  rateTwd: number;
  updatedAt: string;
}

export interface ManualAssetRow {
  id: string;
  name: string;
  category: string;
  note: string | null;
  currency: string;
  /** 是誰的；沒有設定時是自己的。 */
  owner?: BudgetOwner;
  createdAt: string;
  /** 台灣 3 碼銀行代碼，或美國 9 碼 Routing Number。 */
  bankCode?: string | null;
  /** 完整帳號；未填時為 null。 */
  accountNumber?: string | null;
  value?: number;
  date?: string;
}

export interface ManualAssetHistoryEntry {
  date: string;
  value: number;
}
