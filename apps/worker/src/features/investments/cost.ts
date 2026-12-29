import { BROKER_FEE_RATE } from "@taiwan-fin-hub/shared";
import type { CostAnchor, CostMovement } from "./repository";

/** 集保的買進代號；其他轉入（配發、匯撥）沒有價格可以估。 */
const BUY_CODE = "113";

/** 早期紀錄的日期可能是四位民國年。 */
const westernDate = (day: string) =>
  Number(day.slice(0, 4)) < 1911
    ? `${Number(day.slice(0, 4)) + 1911}${day.slice(4)}`
    : day;

export type HoldingCost =
  { cost: number; source: "entered" | "estimated" } | { source: "outdated" };

/**
 * 一檔持股到 asOfDate 為止的總成本。從填過的成本開始；沒填過時，從庫存為 0 的那天開始。
 * 買進以成交日收盤價加手續費估計，賣出依平均成本扣除。遇到沒有收盤價的買進、不是買進的轉入，
 * 或算出來的股數與集保不同時不猜測。
 */
export function holdingCost(
  position: { quantity: number; asOfDate: string },
  anchor: CostAnchor | undefined,
  all: CostMovement[],
): HoldingCost | null {
  const unknown = anchor ? ({ source: "outdated" } as const) : null;
  const movements = all
    .map((row) => ({ ...row, postedDate: westernDate(row.postedDate) }))
    .filter((row) => row.postedDate <= position.asOfDate);
  let start = 0;
  if (anchor) {
    // 庫存以入帳日為準：填寫當時還沒入帳的，之後才加進來。
    const next = movements.findIndex((row) => row.postedDate > anchor.asOfDate);
    start = next < 0 ? movements.length : next;
  } else {
    start = movements.map((row) => row.balanceAfter).lastIndexOf(0) + 1;
    const first = movements[start];
    if (!first || first.balanceAfter === null) return null;
    if (first.code?.[1] !== "1" || first.balanceAfter !== first.quantity)
      return null;
  }
  let quantity = anchor?.quantity ?? 0;
  let cost = anchor?.cost ?? 0;
  let estimated = !anchor;
  for (const row of movements.slice(start)) {
    const direction = row.code?.[1];
    if (direction === "1") {
      if (row.code !== BUY_CODE || row.close === null) return unknown;
      cost += row.quantity * row.close * (1 + BROKER_FEE_RATE);
      quantity += row.quantity;
      estimated = true;
    } else if (direction === "2") {
      if (quantity <= 0) return unknown;
      cost *= Math.max(0, quantity - row.quantity) / quantity;
      quantity -= row.quantity;
    }
  }
  if (Math.abs(quantity - position.quantity) > 0.001 || cost <= 0)
    return unknown;
  return { cost, source: estimated ? "estimated" : "entered" };
}
