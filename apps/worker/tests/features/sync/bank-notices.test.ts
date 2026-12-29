import { expect, it } from "vitest";
import { bankNoticePages, connectorList } from "@taiwan-fin-hub/shared";

it("所有直接同步存款的銀行都提供官方公告連結", () => {
  // 集保不是銀行；通知信來源涵蓋多家美國銀行，沒有單一公告頁。
  const withoutNotice = ["tdcc", "bankmail"];
  for (const { id, capabilities } of connectorList) {
    const url = bankNoticePages[id];
    if (
      !withoutNotice.includes(id) &&
      capabilities.some((c) => c === "bank_account")
    )
      expect(url, id).toMatch(/^https:\/\//);
    else expect(url, id).toBeUndefined();
  }
});
