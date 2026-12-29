/** 保單繳費週期。 */
export const INSURANCE_BILLING_CYCLES = [
  "annual",
  "semiannual",
  "quarterly",
  "monthly",
  "paid_up",
  "one_time",
] as const;
export type InsuranceBillingCycle = (typeof INSURANCE_BILLING_CYCLES)[number];

/** 保單狀態。 */
export const INSURANCE_POLICY_STATUSES = [
  "active",
  "paid_up",
  "pending_cancel",
  "pending_change",
  "expired",
] as const;
export type InsurancePolicyStatus = (typeof INSURANCE_POLICY_STATUSES)[number];

/** 保費由哪個分頁付；值是分頁識別碼。 */
export type InsurancePayer = string;

/** 建議的保障分類；使用者仍可輸入其他文字。 */
export const INSURANCE_COVERAGE_CATEGORIES = [
  "醫療",
  "實支實付",
  "失能長照",
  "意外",
  "癌症",
  "重大傷病",
  "壽險",
  "儲蓄",
  "豁免",
  "產險",
  "其他",
] as const;
export type InsuranceCoverageCategory =
  (typeof INSURANCE_COVERAGE_CATEGORIES)[number];

/** 保障矩陣欄位：全家一眼看出缺口的核心保障。 */
export const INSURANCE_MATRIX_CATEGORIES = [
  "醫療",
  "實支實付",
  "失能長照",
  "意外",
  "癌症",
  "重大傷病",
  "壽險",
] as const;

export const INSURANCE_RIDER_ROLES = ["main", "rider"] as const;
export type InsuranceRiderRole = (typeof INSURANCE_RIDER_ROLES)[number];

export interface InsuranceRider {
  name: string;
  role: InsuranceRiderRole;
  coverage?: string;
  annualPremium?: number;
  category?: string;
  paymentEndDate?: string;
  coverageEndDate?: string;
}

export interface InsurancePolicy {
  id: string;
  insurer: string;
  policyName: string;
  policyNumberLast4: string | null;
  insuredMember: string;
  policyholder: string | null;
  categories: string[];
  annualPremium: number;
  billingCycle: InsuranceBillingCycle;
  dueMonth: number | null;
  dueDay: number | null;
  paymentAccount: string | null;
  payer: InsurancePayer;
  status: InsurancePolicyStatus;
  effectiveDate: string | null;
  maturityDate: string | null;
  coverageSummary: string | null;
  riders: InsuranceRider[];
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InsurancePolicyInput {
  insurer: string;
  policyName: string;
  policyNumberLast4?: string | null;
  insuredMember: string;
  policyholder?: string | null;
  categories: string[];
  annualPremium: number;
  billingCycle: InsuranceBillingCycle;
  dueMonth?: number | null;
  dueDay?: number | null;
  paymentAccount?: string | null;
  /** 未提供時，新增視為 `me`，更新則保留原值。 */
  payer?: InsurancePayer;
  status: InsurancePolicyStatus;
  effectiveDate?: string | null;
  maturityDate?: string | null;
  coverageSummary?: string | null;
  riders: InsuranceRider[];
  notes?: string | null;
}

export interface InsuranceMemberShare {
  member: string;
  count: number;
  annualPremium: number;
  sharePercent: number;
}

export interface InsuranceMonthDistribution {
  month: number;
  totalPremium: number;
  byPayer: Record<string, number>;
  count: number;
  policyIds: string[];
}

export interface InsuranceUpcomingPayment {
  policyId: string;
  insurer: string;
  policyName: string;
  insuredMember: string;
  dueDate: string;
  daysUntil: number;
  amount: number;
  paymentAccount: string | null;
  billingCycle: InsuranceBillingCycle;
  payer: InsurancePayer;
}

export interface InsurancePayerTotal {
  count: number;
  annualPremium: number;
  monthlyAveragePremium: number;
}

export interface InsuranceSummary {
  /** 保障還在的張數，包含已繳清、待改扣款與預計解約，不含只追蹤的。 */
  activeCount: number;
  totalCount: number;
  /** 自己和家庭要繳的合計，不含別人自己繳的。 */
  totalAnnualPremium: number;
  monthlyAveragePremium: number;
  byPayer: Record<InsurancePayer, InsurancePayerTotal>;
  byMember: InsuranceMemberShare[];
  monthlyDistribution: InsuranceMonthDistribution[];
  upcomingPayments: InsuranceUpcomingPayment[];
}

export interface InsurancePoliciesResponse {
  policies: InsurancePolicy[];
  summary: InsuranceSummary;
}

export interface InsurancePolicyWriteResponse {
  id: string;
}

export interface InsurancePolicyMutationResponse {
  success: true;
}
