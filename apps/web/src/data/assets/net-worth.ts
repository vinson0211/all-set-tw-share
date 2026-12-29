import type {
  ExchangeRateRow,
  ManualAssetRow,
  NetWorthHistoryRow,
} from "./types";
import { depositAccountCount, isHistoryOnly } from "@/data/bank/account-groups";
import type { BankData } from "@/data/bank/types";
import {
  isCryptoPosition,
  listedHoldingCount,
} from "@/data/investments/holding-groups";
import type { InvestmentRow } from "@/data/investments/types";
import {
  missingExchangeRateCurrencies,
  rateMap,
} from "@/shared/format/financial";
import { manualBankName } from "@/shared/ui/bank-logo";

/** 最新金額為 0 的手動資產視為已結清（例如投資到期回收）；還沒填金額的不算。 */
export function isSettledManualAsset(asset: ManualAssetRow) {
  return asset.value === 0;
}

/** 不能自動連線、餘額另外記進來的銀行帳戶；算在銀行與現金，不算其他資產。 */
export const isManualBank = (asset: ManualAssetRow) =>
  manualBankName(asset.name) !== null;

/**
 * 走勢中另外記餘額的銀行帳戶改算存款。帳戶在開始記錄以前就有了，
 * 沿用第一筆到走勢起點，存款才不會在登錄那天跳升。
 */
export function withManualBanks(
  rows: readonly NetWorthHistoryRow[],
  manualAssets: readonly ManualAssetRow[],
): NetWorthHistoryRow[] {
  const ids = new Set(manualAssets.filter(isManualBank).map(({ id }) => id));
  const isBankRow = (row: NetWorthHistoryRow) =>
    row.source === "manual" && ids.has(row.assetType);
  const start = rows
    .filter((row) => !isBankRow(row))
    .map((row) => row.date)
    .sort()[0];
  const first = new Map<string, NetWorthHistoryRow>();
  const converted = rows.map((row) => {
    if (!isBankRow(row)) return row;
    const next = {
      ...row,
      source: `${MANUAL_BANK_SOURCE}:${row.assetType}`,
      assetType: "deposit",
    };
    const opening = first.get(next.source);
    if (!opening || next.date < opening.date) first.set(next.source, next);
    return next;
  });
  return [
    ...[...first.values()].flatMap((row) =>
      start && start < row.date ? [{ ...row, date: start }] : [],
    ),
    ...converted,
  ];
}
const MANUAL_BANK_SOURCE = "manual-bank";

/** 分享版的資產都算進合計。 */
export function calculateNetWorth({
  bank: allBank,
  investments: allInvestments,
  manualAssets,
  rates,
}: {
  bank: BankData;
  investments: InvestmentRow[];
  manualAssets: ManualAssetRow[];
  rates?: ExchangeRateRow[];
}) {
  const bank = {
    accounts: allBank.accounts,
  };
  const investments = allInvestments;
  const rateValues = rateMap(rates);
  const toTwd = (value: number, currency: string) =>
    currency === "TWD" ? value : value * (rateValues[currency] ?? 0);
  const deposits = bank.accounts.filter(
    (account) =>
      account.accountType !== "credit" &&
      account.accountType !== "loan" &&
      !isHistoryOnly(account),
  );
  const cards = bank.accounts.filter(
    (account) => account.accountType === "credit",
  );
  const loans = bank.accounts.filter(
    (account) => account.accountType === "loan",
  );
  const missingCurrencies = missingExchangeRateCurrencies(
    [
      ...deposits.map((account) => ({
        currency: account.currency,
        amount: account.balance ?? 0,
      })),
      ...cards.map((account) => ({
        currency: account.currency,
        amount: Math.abs(account.balance ?? 0),
      })),
      ...loans.map((account) => ({
        currency: account.currency,
        amount: Math.abs(account.balance ?? 0),
      })),
      ...investments.map((item) => ({
        currency: item.currency,
        amount: (item.marketValue ?? 0) + (item.cashBalance ?? 0),
      })),
      ...manualAssets.map((item) => ({
        currency: item.currency,
        amount: item.value ?? 0,
      })),
    ],
    rateValues,
  );
  const manualValue = (rows: ManualAssetRow[]) =>
    rows.reduce((sum, item) => sum + toTwd(item.value ?? 0, item.currency), 0);
  const manualBanks = manualAssets.filter(isManualBank);
  const otherAssets = manualAssets.filter((asset) => !isManualBank(asset));
  const bankTotal =
    deposits.reduce(
      (sum, account) => sum + toTwd(account.balance ?? 0, account.currency),
      0,
    ) + manualValue(manualBanks);
  const positionTotal = (rows: InvestmentRow[]) =>
    rows.reduce(
      (sum, item) =>
        sum +
        toTwd((item.marketValue ?? 0) + (item.cashBalance ?? 0), item.currency),
      0,
    );
  const securityPositions = investments.filter(
    (item) => !isCryptoPosition(item),
  );
  const cryptoPositions = investments.filter(isCryptoPosition);
  const investmentTotal = positionTotal(securityPositions);
  const cryptoTotal = positionTotal(cryptoPositions);
  const manualTotal = manualValue(otherAssets);
  const cardDebt = cards.reduce(
    (sum, account) => sum - toTwd(account.balance ?? 0, account.currency),
    0,
  );
  const loanDebt = loans.reduce(
    (sum, account) => sum - toTwd(account.balance ?? 0, account.currency),
    0,
  );
  const grossAssets = bankTotal + investmentTotal + cryptoTotal + manualTotal;

  return {
    deposits,
    depositAccountCount: depositAccountCount(deposits) + manualBanks.length,
    cards,
    loans,
    bankTotal,
    securityPositions,
    cryptoPositions,
    holdingCount: listedHoldingCount(securityPositions, rateValues),
    cryptoHoldingCount: cryptoPositions.length
      ? listedHoldingCount(cryptoPositions, rateValues)
      : null,
    investmentTotal,
    cryptoTotal,
    manualTotal,
    cardDebt,
    loanDebt,
    hasUnknownCardBalance: cards.some((card) => card.balance == null),
    hasUnknownLoanBalance: loans.some((loan) => loan.balance == null),
    grossAssets,
    netWorth: grossAssets - cardDebt - loanDebt,
    manualCount: otherAssets.filter((asset) => !isSettledManualAsset(asset))
      .length,
    missingCurrencies,
  };
}
