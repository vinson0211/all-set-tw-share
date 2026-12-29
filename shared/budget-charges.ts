import { FOREIGN_FEE_RATE, type BudgetCharge } from "./api/budget";

/** 依週期推算 from 當天或之後的第一次扣款日；大月 31 號遇到小月就落在月底。 */
export function nextChargeDate(
  charge: Pick<BudgetCharge, "date" | "everyMonths">,
  from: string,
) {
  const [year, month, day] = charge.date.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const [fromYear, fromMonth] = from.split("-").map(Number) as [number, number];
  const passed = (fromYear - year) * 12 + (fromMonth - month);
  const occurrence = (step: number) => {
    const index = month - 1 + step * charge.everyMonths;
    const lastDay = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, index, Math.min(day, lastDay)))
      .toISOString()
      .slice(0, 10);
  };
  let step = Math.floor(passed / charge.everyMonths);
  while (occurrence(step) < from) step += 1;
  return occurrence(step);
}

export interface UpcomingCharge extends BudgetCharge {
  next: string;
}

/** 由近到遠列出每一筆的下次扣款日。 */
export function upcomingCharges(
  charges: BudgetCharge[],
  from: string,
): UpcomingCharge[] {
  return charges
    .map((charge) => ({ ...charge, next: nextChargeDate(charge, from) }))
    .sort((a, b) => a.next.localeCompare(b.next));
}

/** 這個月接下來還會從這一項扣多少台幣；有任何一筆沒填金額就不算。 */
export function chargesLeft(
  charges: BudgetCharge[],
  month: string,
  from: string,
): number | null {
  const own = upcomingCharges(
    charges.filter((charge) => !charge.paidFrom),
    from,
  ).filter((charge) => charge.next.startsWith(month));
  if (own.some((charge) => charge.amount == null || charge.currency === "USD"))
    return null;
  return own.reduce((sum, charge) => sum + (charge.amount ?? 0), 0);
}

/**
 * 一筆扣款平均每個月多少台幣，含國外交易手續費；
 * 沒填金額，或是美金但沒有匯率時為 null。
 */
export function monthlyCost(charge: BudgetCharge, usdRate: number | null) {
  const rate = charge.currency === "USD" ? usdRate : 1;
  if (charge.amount == null || rate === null) return null;
  const amount = (charge.amount * rate) / charge.everyMonths;
  const fee = charge.foreignFee ? amount * FOREIGN_FEE_RATE : 0;
  return { total: amount + fee, fee };
}

/** 整個項目平均每個月會扣多少；有任何一筆算不出來就不下結論。 */
export function monthlyCosts(charges: BudgetCharge[], usdRate: number | null) {
  let total = 0;
  let fee = 0;
  for (const charge of charges) {
    if (charge.paidFrom) continue;
    const cost = monthlyCost(charge, usdRate);
    if (!cost) return null;
    total += cost.total;
    fee += cost.fee;
  }
  return { total, fee };
}

export const chargeInterval = (months: BudgetCharge["everyMonths"]) =>
  months === 1 ? "每月" : months === 12 ? "每年" : `每 ${months} 個月`;

export const chargeDay = (date: string) =>
  `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

/** 有好幾筆在不同日子扣的項目沒有「扣完」的一天，改看還剩多少。 */
export const isReserve = (charges: BudgetCharge[]) =>
  charges.filter((charge) => !charge.paidFrom).length > 1;

/** 照天數平均花的話，今天結束時應該還剩多少。 */
export function budgetPace(ready: number, left: number, today: string) {
  const [year, month, day] = today.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const share = (days - day) / days;
  return {
    /** 應剩的比例，0 到 1。 */
    share,
    /** 比進度多留的金額；負數表示花得比較快。 */
    ahead: left - ready * share,
    /** 含今天在內，平均一天還能花多少。 */
    perDay: Math.max(0, left) / (days - day + 1),
  };
}
