import type { BudgetOwner } from "@taiwan-fin-hub/shared";
import { isHistoryOnly } from "@/data/bank/account-groups";
import type { BankAccountRow } from "@/data/bank/types";
import type {
  InvestmentRow,
  InvestmentTransactionRow,
} from "@/data/investments/types";
import type { ManualAssetRow } from "./types";

export const ownerLabels: Record<string, string> = {
  me: "我的",
};

export const manualAssetsOf = (
  rows: readonly ManualAssetRow[],
  owner: BudgetOwner,
) => rows.filter((row) => (row.owner ?? "me") === owner);

const brokerKey = (row: {
  brokerNo?: string | null;
  brokerAccount?: string | null;
}) => `${row.brokerNo ?? ""}|${row.brokerAccount ?? ""}`;

/**
 * 只留某個人的資產。家人的帳戶在自己的淨資產中不計入，在他自己的分頁則要算，
 * 因此去掉不計入的標記；只追蹤、沒有指定是誰的帳戶留在「我的」。
 */
export function assetsOf(
  owner: BudgetOwner,
  input: {
    accounts: readonly BankAccountRow[];
    investments: readonly InvestmentRow[];
    trades: readonly InvestmentTransactionRow[];
    manual: readonly ManualAssetRow[];
  },
) {
  const manual = manualAssetsOf(input.manual, owner);
  const accounts = input.accounts.filter((row) => !isHistoryOnly(row));
  const brokerOwners = new Map(
    input.investments.map((row) => [brokerKey(row), row.owner ?? "me"]),
  );
  const trades = input.trades.filter(
    (row) => (brokerOwners.get(brokerKey(row)) ?? "me") === owner,
  );
  if (owner === "me")
    return {
      accounts: accounts.filter((row) => !row.household),
      investments: input.investments.filter((row) => !row.owner),
      trades,
      manual,
    };
  return {
    accounts: accounts
      .filter((row) => row.owner === owner)
      .map((row) => ({ ...row, household: false, trackedOnly: false })),
    investments: input.investments
      .filter((row) => row.owner === owner)
      .map((row) => ({ ...row, trackedOnly: false })),
    trades,
    manual,
  };
}
