import { describe, expect, it } from "vitest";
import {
  manualAssetHasAccountDetails,
  manualAssetRoutingNumber,
  manualAssetTaiwanBankCode,
} from "./account-number";

describe("手動資產帳號顯示", () => {
  it("分辨台灣銀行代碼與美國 Routing Number", () => {
    const line = {
      id: "line",
      name: "LINE Bank 1234",
      category: "deposit",
      note: null,
      currency: "TWD",
      createdAt: "2026-12-28",
      bankCode: "824",
      accountNumber: "111000001234",
    };
    const chase = {
      ...line,
      id: "chase",
      name: "Chase 9999",
      bankCode: "000000000",
      accountNumber: "2900001234",
    };
    expect(manualAssetHasAccountDetails(line)).toBe(true);
    expect(manualAssetTaiwanBankCode(line)).toBe("824");
    expect(manualAssetRoutingNumber(line)).toBeNull();
    expect(manualAssetTaiwanBankCode(chase)).toBeNull();
    expect(manualAssetRoutingNumber(chase)).toBe("000000000");
    expect(
      manualAssetHasAccountDetails({
        ...line,
        bankCode: null,
        accountNumber: null,
      }),
    ).toBe(false);
  });
});
