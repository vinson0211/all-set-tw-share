import { describe, expect, it } from "vitest";
import {
  buildActivityItems,
  plainTransactionName,
} from "@taiwan-fin-hub/shared";

describe("銀行明細改成白話", () => {
  it.each([
    ["CD轉入 · ATM 005-****0000 禮金", 1, "轉帳收入 · 土銀 0000 禮金"],
    ["CD轉出 · 網路跨行700-****0000 股票", -1, "轉帳支出 · 郵局 0000 股票"],
    ["CD轉出 · 網路跨行****0000", -1, "轉帳支出 · ****0000"],
    ["轉帳支取 · 轉入****0000 午餐", -1, "轉帳支出 · ****0000 午餐"],
    ["媒體轉入 · 薪資    範例單位****0000", 1, "薪資 範例單位****0000"],
    ["媒體轉出 · 信用卡款玉山信卡", -1, "信用卡款玉山信卡"],
    ["現金跨行提款 · ATM/跨行交易", -1, "跨行提款"],
    ["現金自行提款 · ATM/自行交易", -1, "提款"],
    ["CD存款 · ATM", 1, "ATM 存款"],
    ["存入 · 存款息", 1, "存款利息"],
    ["ＡＴＭ跨行轉", 1, "轉帳收入"],
    ["行銀非約跨轉", -1, "轉帳支出"],
    ["證交款扣款", -1, "買股票扣款"],
    ["證券交割款", 1, "賣股票入帳"],
    ["ＴＷＤ網結購", -1, "買外幣"],
    ["利　　息", 1, "存款利息"],
    ["交換轉帳", -1, "自動扣款"],
    ["跨行轉入 範例費用", 1, "跨行轉入 範例費用"],
    ["股票００００", -1, "股票００００"],
  ])("%s → %s", (name, amount, expected) => {
    expect(plainTransactionName(name, amount)).toBe(expected);
  });

  it("顯示白話，原文留著供搜尋與規則比對；信用卡店名不動", () => {
    const row = {
      connectorId: "bank",
      accountId: "a",
      postedDate: "2026-09-17",
      amount: -100,
      currency: "TWD",
      status: "posted",
      description: "行動跨行",
    };
    const [bank, card] = buildActivityItems(
      [
        { ...row, id: "1", sourceId: "1", accountType: "savings" },
        { ...row, id: "2", sourceId: "2", accountType: "credit" },
      ],
      [],
      [],
      new Map(),
      { invoiceToTransactionId: new Map(), transactionToInvoice: new Map() },
    );
    expect(bank).toMatchObject({
      title: "轉帳支出",
      originalTitle: "行動跨行",
      classificationPattern: "行動跨行",
    });
    expect(bank!.searchText).toContain("行動跨行");
    expect(card!.title).toBe("行動跨行");
    expect(card!.originalTitle).toBeUndefined();
  });
});
