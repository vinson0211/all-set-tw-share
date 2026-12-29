/** 完整帳號去掉空白與連字號後，允許 8 到 32 位英數字。 */
export const ACCOUNT_NUMBER_PATTERN = /^[0-9A-Za-z]{8,32}$/;
/** 台灣銀行代碼為 3 碼數字；美國 Routing Number 為 9 碼數字。 */
export const BANK_CODE_PATTERN = /^(?:\d{3}|\d{9})$/;

export function normalizeAccountNumber(
  value: string | null | undefined,
): string | null {
  if (value == null) return null;
  const cleaned = value.trim().replace(/[\s-]/g, "");
  return cleaned === "" ? null : cleaned;
}

export function isValidAccountNumber(value: string) {
  return ACCOUNT_NUMBER_PATTERN.test(value);
}

export function normalizeBankCode(
  value: string | null | undefined,
): string | null {
  if (value == null) return null;
  const cleaned = value.trim().replace(/[\s-]/g, "");
  return cleaned === "" ? null : cleaned;
}

export function isValidBankCode(value: string) {
  return BANK_CODE_PATTERN.test(value);
}

export function isTaiwanBankCode(value: string | null | undefined) {
  return /^\d{3}$/.test(value?.trim() ?? "");
}

export function isRoutingNumber(value: string | null | undefined) {
  return /^\d{9}$/.test(value?.trim() ?? "");
}
