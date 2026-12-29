import type { BudgetOwner } from "./budget";

/** `GET /api/manual-assets` 單筆手動資產。未填銀行代碼或完整帳號時為 null。 */
export interface ManualAssetResponse {
  id: string;
  name: string;
  category: string;
  note: string | null;
  currency: string;
  owner?: BudgetOwner;
  createdAt: string;
  /** 台灣 3 碼銀行代碼，或美國 9 碼 Routing Number。 */
  bankCode?: string | null;
  /** 完整帳號；未填時為 null。 */
  accountNumber?: string | null;
  value?: number;
  date?: string;
}

/** `POST /api/manual-assets` 與 `PUT /api/manual-assets/:id` 可寫入的選填帳號欄位。 */
export interface ManualAssetAccountInput {
  bankCode?: string | null;
  accountNumber?: string | null;
}
