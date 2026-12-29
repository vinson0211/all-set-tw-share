import { INSURANCE_COVERAGE_CATEGORIES } from "./api/insurance";
import type {
  InsuranceBillingCycle,
  InsuranceMemberShare,
  InsuranceMonthDistribution,
  InsurancePayer,
  InsurancePayerTotal,
  InsurancePolicy,
  InsurancePolicyStatus,
  InsuranceSummary,
  InsuranceUpcomingPayment,
} from "./api/insurance";

const TAIPEI_TIME_ZONE = "Asia/Taipei";
const DAY_MS = 24 * 60 * 60 * 1000;
const ONGOING_PREMIUM_STATUSES = new Set<InsurancePolicyStatus>([
  "active",
  "pending_change",
  "pending_cancel",
]);
const COVERAGE_STATUSES = new Set<InsurancePolicyStatus>([
  "active",
  "paid_up",
  "pending_change",
  "pending_cancel",
]);

export function taipeiToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TAIPEI_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function countsTowardOngoingPremium(
  policy: Pick<InsurancePolicy, "status" | "annualPremium">,
): boolean {
  return (
    ONGOING_PREMIUM_STATUSES.has(policy.status) && policy.annualPremium > 0
  );
}

/** 舊的離線快取沒有 `payer`，視為自己繳。 */
export function policyPayer(
  policy: Pick<InsurancePolicy, "payer">,
): InsurancePayer {
  return policy.payer ?? "me";
}

/** 分享版的保單都算進保障與金額。 */
export function isTrackedOnlyPolicy(_policy: Pick<InsurancePolicy, "payer">) {
  return false;
}

const OWN_MEMBER = "我的";

/** 自己排最前面，其他人依名稱排序。 */
export function compareInsuranceMembers(left: string, right: string) {
  if (left === right) return 0;
  if (left === OWN_MEMBER) return -1;
  if (right === OWN_MEMBER) return 1;
  return left.localeCompare(right, "zh-Hant");
}

export function countsTowardCoverage(
  policy: Pick<InsurancePolicy, "status">,
): boolean {
  return COVERAGE_STATUSES.has(policy.status);
}

export function installmentAmount(
  annualPremium: number,
  cycle: InsuranceBillingCycle,
): number {
  if (cycle === "monthly") return Math.round(annualPremium / 12);
  if (cycle === "quarterly") return Math.round(annualPremium / 4);
  if (cycle === "semiannual") return Math.round(annualPremium / 2);
  if (cycle === "paid_up") return 0;
  return annualPremium;
}

export function dueMonthsForCycle(
  dueMonth: number | null,
  cycle: InsuranceBillingCycle,
): number[] {
  if (cycle === "paid_up") return [];
  if (cycle === "monthly") return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  if (dueMonth == null || dueMonth < 1 || dueMonth > 12) return [];
  if (cycle === "annual" || cycle === "one_time") return [dueMonth];
  const step = cycle === "semiannual" ? 6 : 3;
  const months: number[] = [];
  for (let offset = 0; offset < 12; offset += step) {
    months.push(((dueMonth - 1 + offset) % 12) + 1);
  }
  return months;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function clampDay(year: number, month: number, day: number): number {
  return Math.min(Math.max(1, day), daysInMonth(year, month));
}

export function isoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function daysUntil(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00+08:00`);
  const end = Date.parse(`${to}T00:00:00+08:00`);
  return Math.round((end - start) / DAY_MS);
}

function parseIsoDate(value: string): {
  year: number;
  month: number;
  day: number;
} {
  return {
    year: Number(value.slice(0, 4)),
    month: Number(value.slice(5, 7)),
    day: Number(value.slice(8, 10)),
  };
}

function addMonths(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export function nextDueDate(
  today: string,
  dueMonth: number | null,
  dueDay: number | null,
  cycle: InsuranceBillingCycle,
): string | null {
  if (cycle === "paid_up" || dueDay == null || dueDay < 1 || dueDay > 31)
    return null;
  const current = parseIsoDate(today);
  if (cycle === "monthly") {
    const thisMonthDay = clampDay(current.year, current.month, dueDay);
    const thisMonth = isoDate(current.year, current.month, thisMonthDay);
    if (thisMonth >= today) return thisMonth;
    const next = addMonths(current.year, current.month, 1);
    return isoDate(
      next.year,
      next.month,
      clampDay(next.year, next.month, dueDay),
    );
  }
  const months = dueMonthsForCycle(dueMonth, cycle);
  if (months.length === 0) return null;
  for (let yearOffset = 0; yearOffset <= 1; yearOffset += 1) {
    const year = current.year + yearOffset;
    for (const month of months) {
      const candidate = isoDate(year, month, clampDay(year, month, dueDay));
      if (candidate >= today) return candidate;
    }
  }
  return null;
}

function emptyMonthlyDistribution(): InsuranceMonthDistribution[] {
  return Array.from({ length: 12 }, (_, index) => ({
    month: index + 1,
    totalPremium: 0,
    byPayer: {},
    count: 0,
    policyIds: [],
  }));
}

export function summarizeInsurancePolicies(
  policies: readonly InsurancePolicy[],
  today: string = taipeiToday(),
): InsuranceSummary {
  const monthlyDistribution = emptyMonthlyDistribution();
  const memberMap = new Map<string, { count: number; annualPremium: number }>();
  const upcomingPayments: InsuranceUpcomingPayment[] = [];
  const byPayer: Record<InsurancePayer, InsurancePayerTotal> = {};
  const payerTotal = (payer: InsurancePayer) =>
    (byPayer[payer] ??= {
      count: 0,
      annualPremium: 0,
      monthlyAveragePremium: 0,
    });
  let activeCount = 0;
  let totalAnnualPremium = 0;

  for (const policy of policies) {
    const payer = policyPayer(policy);
    if (countsTowardCoverage(policy)) activeCount += 1;
    const member = memberMap.get(policy.insuredMember) ?? {
      count: 0,
      annualPremium: 0,
    };
    member.count += 1;
    if (countsTowardOngoingPremium(policy)) {
      const total = payerTotal(payer);
      total.count += 1;
      total.annualPremium += policy.annualPremium;
    }
    if (countsTowardOngoingPremium(policy)) {
      totalAnnualPremium += policy.annualPremium;
      member.annualPremium += policy.annualPremium;
      const amount = installmentAmount(
        policy.annualPremium,
        policy.billingCycle,
      );
      for (const month of dueMonthsForCycle(
        policy.dueMonth,
        policy.billingCycle,
      )) {
        const bucket = monthlyDistribution[month - 1]!;
        bucket.totalPremium += amount;
        bucket.byPayer[payer] = (bucket.byPayer[payer] ?? 0) + amount;
        bucket.count += 1;
        bucket.policyIds.push(policy.id);
      }
      const dueDate = nextDueDate(
        today,
        policy.dueMonth,
        policy.dueDay,
        policy.billingCycle,
      );
      if (dueDate) {
        upcomingPayments.push({
          policyId: policy.id,
          insurer: policy.insurer,
          policyName: policy.policyName,
          insuredMember: policy.insuredMember,
          dueDate,
          daysUntil: daysUntil(today, dueDate),
          amount,
          paymentAccount: policy.paymentAccount,
          billingCycle: policy.billingCycle,
          payer,
        });
      }
    }
    memberMap.set(policy.insuredMember, member);
  }

  upcomingPayments.sort(
    (left, right) =>
      left.daysUntil - right.daysUntil ||
      left.insurer.localeCompare(right.insurer, "zh-Hant") ||
      left.policyName.localeCompare(right.policyName, "zh-Hant"),
  );

  const byMember: InsuranceMemberShare[] = [...memberMap.entries()]
    .map(([member, row]) => ({
      member,
      count: row.count,
      annualPremium: row.annualPremium,
      sharePercent:
        totalAnnualPremium > 0
          ? Math.round((row.annualPremium / totalAnnualPremium) * 1000) / 10
          : 0,
    }))
    .sort(
      (left, right) =>
        right.annualPremium - left.annualPremium ||
        left.member.localeCompare(right.member, "zh-Hant"),
    );

  for (const total of Object.values(byPayer))
    total.monthlyAveragePremium = Math.round(total.annualPremium / 12);

  return {
    activeCount,
    totalCount: policies.length,
    totalAnnualPremium,
    monthlyAveragePremium: Math.round(totalAnnualPremium / 12),
    byPayer,
    byMember,
    monthlyDistribution,
    upcomingPayments,
  };
}

export function coverageMatrix(
  policies: readonly InsurancePolicy[],
  categories: readonly string[],
): { members: string[]; covered: Record<string, Record<string, boolean>> } {
  const members = [
    ...new Set(
      policies
        .filter(
          (policy) =>
            countsTowardCoverage(policy) && !isTrackedOnlyPolicy(policy),
        )
        .map((policy) => policy.insuredMember),
    ),
  ].sort(compareInsuranceMembers);
  const covered: Record<string, Record<string, boolean>> = {};
  for (const member of members) {
    covered[member] = Object.fromEntries(
      categories.map((category) => [category, false]),
    );
  }
  for (const policy of policies) {
    if (!countsTowardCoverage(policy) || isTrackedOnlyPolicy(policy)) continue;
    const row = covered[policy.insuredMember];
    if (!row) continue;
    for (const category of policy.categories) {
      if (category in row) row[category] = true;
    }
    for (const rider of policy.riders) {
      if (rider.category && rider.category in row) row[rider.category] = true;
    }
  }
  return { members, covered };
}

export interface InsuranceCoverageItem {
  policyId: string;
  insurer: string;
  name: string;
  coverage: string | null;
}

/**
 * 一位成員目前有效的保障，依分類列出是哪一張、保多少。附約有填分類時用附約的
 * 保障內容；整張保單的分類沒有對應附約時，改用保障重點說明。
 */
export function coverageDetails(
  policies: readonly InsurancePolicy[],
  member: string,
): { category: string; items: InsuranceCoverageItem[] }[] {
  const groups = new Map<string, InsuranceCoverageItem[]>();
  const add = (category: string, item: InsuranceCoverageItem) =>
    groups.set(category, [...(groups.get(category) ?? []), item]);
  for (const policy of policies) {
    if (
      policy.insuredMember !== member ||
      !countsTowardCoverage(policy) ||
      isTrackedOnlyPolicy(policy)
    )
      continue;
    const covered = new Set<string>();
    for (const rider of policy.riders) {
      if (!rider.category) continue;
      covered.add(rider.category);
      add(rider.category, {
        policyId: policy.id,
        insurer: policy.insurer,
        name: rider.name,
        coverage: rider.coverage ?? null,
      });
    }
    for (const category of policy.categories) {
      if (covered.has(category)) continue;
      add(category, {
        policyId: policy.id,
        insurer: policy.insurer,
        name: policy.policyName,
        coverage: policy.coverageSummary,
      });
    }
  }
  const order = (category: string) => {
    const index = (INSURANCE_COVERAGE_CATEGORIES as readonly string[]).indexOf(
      category,
    );
    return index < 0 ? INSURANCE_COVERAGE_CATEGORIES.length : index;
  };
  return [...groups.entries()]
    .map(([category, items]) => ({ category, items }))
    .sort((left, right) => order(left.category) - order(right.category));
}
