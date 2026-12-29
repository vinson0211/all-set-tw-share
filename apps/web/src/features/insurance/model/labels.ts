import type {
  InsuranceBillingCycle,
  InsurancePolicyStatus,
} from "@taiwan-fin-hub/shared";

export const billingCycleLabels: Record<InsuranceBillingCycle, string> = {
  annual: "年繳",
  semiannual: "半年繳",
  quarterly: "季繳",
  monthly: "月繳",
  paid_up: "繳清",
  one_time: "躉繳",
};

export const statusLabels: Record<InsurancePolicyStatus, string> = {
  active: "有效",
  paid_up: "已繳清",
  pending_cancel: "預計解約",
  pending_change: "待改扣款",
  expired: "已失效",
};

export const payerLabels: Record<string, string> = {
  me: "自己繳",
};

export function isInsuranceBudgetName(name: string) {
  return name.includes("保險");
}

export function formatDueMonthDay(dueDate: string) {
  return `${Number(dueDate.slice(5, 7))}/${dueDate.slice(8, 10)}`;
}

export function countdownLabel(daysUntil: number) {
  if (daysUntil <= 0) return "今天";
  if (daysUntil === 1) return "明天";
  return `剩 ${daysUntil} 天`;
}
