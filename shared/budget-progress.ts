import type { BudgetPotMonth } from "./api/budget";
import { isReserve, upcomingCharges } from "./budget-charges";

/** 實際轉給家庭的錢，不含直接付掉的家用。 */
export const sentHome = (row: BudgetPotMonth) =>
  row.entries
    .filter((entry) => entry.transfer)
    .reduce((sum, entry) => sum + entry.amount, 0);

/** 固定要付、要轉的一項，這個月做到哪裡了。 */
export function potProgress(
  row: BudgetPotMonth,
  { planned, month, today }: { planned: boolean; month: string; today: string },
) {
  const { pot } = row;
  /** 錢要轉到別的帳戶或別人，否則是直接從原帳戶扣款。 */
  const moves = pot.bucket === "family" || !!pot.toAccountId || !!pot.toLabel;
  const amount = (row.allocated ?? 0) + row.moved;
  /** 沒有經過轉帳、直接用自己的帳戶付掉的家用，不算轉給家庭的那一筆。 */
  const direct =
    pot.bucket === "family"
      ? row.entries
          .filter((entry) => !entry.transfer)
          .reduce((sum, entry) => sum + entry.amount, 0)
      : 0;
  const paid =
    pot.bucket === "family"
      ? sentHome(row)
      : moves
        ? row.transferred
        : row.used;
  const reserve = pot.bucket === "daily" || isReserve(pot.charges);
  const done = !reserve && paid > 0 && (!moves || paid >= amount);
  /** 這個月應該轉或扣的那一天；沒有設定時為空字串。 */
  const due =
    upcomingCharges(
      pot.charges.filter((charge) => !charge.paidFrom),
      `${month}-01`,
    )[0]?.next ??
    (pot.dayOfMonth
      ? `${month}-${String(pot.dayOfMonth).padStart(2, "0")}`
      : "");
  return {
    moves,
    amount,
    paid,
    direct,
    reserve,
    done,
    due,
    /** 日子過了還沒看到這筆錢。 */
    late:
      planned &&
      !reserve &&
      !done &&
      amount > 0 &&
      due !== "" &&
      today.startsWith(month) &&
      due.startsWith(month) &&
      due < today,
  };
}
