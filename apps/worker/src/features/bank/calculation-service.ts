import {
  bankTransactionExists,
  upsertCalculationPreference,
} from "./calculation-repository";
import {
  isCardPaymentReceivedText,
  isDepositCardPaymentText,
} from "./card-payment-matching";

export type CalculationTransaction = {
  transferPeerId?: string | null;
  accountType?: string | null;
  amount?: number;
  description?: string | null;
  counterparty?: string | null;
  calculationPreference?: number | null;
  classificationExcludedFromCalculation?: boolean | null;
  stalePending?: boolean | null;
  /** 帳戶標記為只追蹤：交易預設不計入收支，仍可逐筆改為計入。 */
  accountTrackedOnly?: boolean;
};

export class BankTransactionNotFoundError extends Error {}

export function isDefaultCalculationExcluded(
  transaction: CalculationTransaction,
) {
  if (transaction.stalePending) return true;
  if (transaction.accountType === "time_deposit" && transaction.transferPeerId)
    return true;
  if (isDepositCardPaymentText(transaction)) return true;
  if (isCardPaymentReceivedText(transaction)) return true;
  return false;
}

export function resolveCalculationExclusion(
  transaction: CalculationTransaction,
) {
  if (
    transaction.calculationPreference === 0 ||
    transaction.calculationPreference === 1
  ) {
    return transaction.calculationPreference === 1;
  }
  if (transaction.accountTrackedOnly) return true;
  if (transaction.classificationExcludedFromCalculation) return true;
  return isDefaultCalculationExcluded(transaction);
}

export async function setCalculationPreference(
  db: D1Database,
  transactionId: string,
  excludedFromCalculation: boolean,
) {
  if (!(await bankTransactionExists(db, transactionId))) {
    throw new BankTransactionNotFoundError();
  }
  await upsertCalculationPreference(
    db,
    transactionId,
    excludedFromCalculation,
    new Date().toISOString(),
  );
}
