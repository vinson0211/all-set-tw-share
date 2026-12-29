import type { BudgetOwner } from "./budget";

/** 只追蹤、不計入淨資產與收支的對象：銀行帳戶（含信用卡、貸款）或券商帳戶。 */
export type TrackedOnlyTarget =
  | { kind: "bank"; accountId: string }
  | { kind: "broker"; brokerNo: string; brokerAccount: string };

/** `PUT /api/tracked-only` */
export interface TrackedOnlyInput {
  targets: TrackedOnlyTarget[];
  trackedOnly: boolean;
}

/** `PUT /api/asset-owners`；把帳戶歸到某個分頁。 */
export interface AssetOwnerInput {
  targets: TrackedOnlyTarget[];
  owner: BudgetOwner;
}
