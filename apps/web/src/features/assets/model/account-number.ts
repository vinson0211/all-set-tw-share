import {
  connectorBankCode,
  isRoutingNumber,
  isTaiwanBankCode,
} from "@taiwan-fin-hub/shared";
import type { BankAccountRow } from "@/data/bank/types";
import type { ManualAssetRow } from "@/data/assets/types";
import { formatBankAccountName } from "@/shared/format/financial";
import { bankLogoFile } from "@/shared/ui/bank-logo";

const SUFFIX = /(?:^|\s+(?:·\s*)?)末[四五]碼 (\d{4,5})$/;
const TAIWAN_BANK_CODE = /^\d{3}$/;

function taiwanBankCode(value: string | null | undefined) {
  const code = value?.trim() ?? "";
  return TAIWAN_BANK_CODE.test(code) ? code : null;
}

export function manualAssetHasAccountDetails(asset: ManualAssetRow) {
  return Boolean(asset.accountNumber || asset.bankCode);
}

export function manualAssetTaiwanBankCode(asset: ManualAssetRow) {
  return isTaiwanBankCode(asset.bankCode) ? asset.bankCode!.trim() : null;
}

export function manualAssetRoutingNumber(asset: ManualAssetRow) {
  return isRoutingNumber(asset.bankCode) ? asset.bankCode!.trim() : null;
}

/** 帳戶名稱加帳號：預設只顯示末四碼，`full` 且有完整帳號時顯示完整帳號。 */
export function depositAccountLabel(account: BankAccountRow, full: boolean) {
  const name = account.accountName ?? "";
  const suffix = name.match(SUFFIX);
  const last4 = account.accountLast4 ?? suffix?.[1]?.slice(-4);
  const number =
    full && account.accountNumber
      ? account.accountNumber
      : last4 && `末四碼 ${last4}`;
  if (!number) return account.accountName ?? formatBankAccountName(account);
  return [name.replace(SUFFIX, ""), number].filter(Boolean).join(" ");
}

/** 去掉名稱結尾的末碼，讓完整帳號可以單獨列在旁邊。 */
export function depositAccountTitle(account: BankAccountRow) {
  const name = (account.accountName ?? "").replace(SUFFIX, "").trim();
  return name || formatBankAccountName(account);
}

/**
 * 存款帳戶的台灣 3 碼銀行代碼。優先用帳戶與資料來源已有的代碼，
 * 沒有時再依既有銀行標誌對照機構名稱；外國銀行或無法辨識時回傳 null。
 */
export function depositBankCode(account: BankAccountRow) {
  return (
    taiwanBankCode(account.bankCode) ??
    taiwanBankCode(connectorBankCode(account.connectorId)) ??
    taiwanBankCode(
      bankLogoFile(account.institutionName ?? "")?.match(
        /^(\d{3})\.webp$/,
      )?.[1],
    )
  );
}
