import {
  isValidAccountNumber,
  isValidBankCode,
  normalizeAccountNumber,
  normalizeBankCode,
} from "@taiwan-fin-hub/shared";

export class InvalidManualAssetAccountError extends Error {}

export function parseManualAssetBankCode(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) return undefined;
  const normalized = normalizeBankCode(value);
  if (normalized !== null && !isValidBankCode(normalized))
    throw new InvalidManualAssetAccountError(
      "銀行代碼須為 3 碼數字，或 Routing Number 須為 9 碼數字。",
    );
  return normalized;
}

export function parseManualAssetAccountNumber(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) return undefined;
  const normalized = normalizeAccountNumber(value);
  if (normalized !== null && !isValidAccountNumber(normalized))
    throw new InvalidManualAssetAccountError("完整帳號須為 8 到 32 位英數字。");
  return normalized;
}
