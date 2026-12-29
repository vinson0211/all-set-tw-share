import { describe, expect, it, vi } from "vitest";
import { fetchBankMails } from "../../../src/sources/bankmail/client";
import {
  BankmailSetupError,
  parseBankMails,
  type BankMailMessage,
} from "../../../src/sources/bankmail/protocol";

const NOW = new Date("2026-12-25T08:00:00.000Z");
let sequence = 0;
const mail = (
  subject: string,
  date: string,
  body: string,
  from = "Chase <no.reply.alerts@chase.com>",
): BankMailMessage => ({ id: `m${++sequence}`, date, from, subject, body });

const footer =
  "\n| About this message The Chase Mobile app. Balance $9,999.00 |";
const statement = (date: string, due: string, amount: string) =>
  mail(
    "Your credit card statement is available",
    date,
    `| Statement ready |\n\n| Account | Chase Credit Card (...1111) |\n\n| |\n| Due date | ${due} |\n\n| Minimum payment due | $20.00 |\n| Statement balance | ${amount} |\n${footer}`,
  );
const autopay = mail(
  "Your Chase Freedom Rise Visa automatic payment is scheduled",
  "2026-12-24T15:00:00.000Z",
  `| Account | Chase Freedom Rise Visa(...1111) |\n| Due date | Jan 2, 2027 |\n| Statement balance as of Dec 23, 2026 | $40.00 |\n| Automatic payment amount | $40.00 |${footer}`,
);
const purchase = mail(
  "Your $60.00 transaction with TEST SHOP",
  "2026-12-25T02:00:00.000Z",
  `Account\nChase Freedom Rise Visa (...1111)\nDate\nDec 24, 2026 at 9:00 PM ET\nMerchant\nTEST SHOP\nAmount\n$60.00${footer}`,
);
const zelle = mail(
  "You received money with Zelle®",
  "2026-08-23T23:16:13.000Z",
  `| Zelle® payment |\n\n| TEST PERSON sent you money |\n\n| Amount | $62.75 |\n| Sent on | Aug 23, 2026 |\n| Memo | Range |\n${footer}`,
);
const balance = mail(
  "Your account balance",
  "2026-12-25T07:00:00.000Z",
  `| Account ending in | (...2222) |\n| Available balance | $1,234.56 |${footer}`,
);

describe("銀行通知信解析", () => {
  it("讀取帳單，未到扣款日的自動扣款不算已繳", () => {
    const data = parseBankMails(
      [statement("2026-12-23T12:00:00.000Z", "01/02/2027", "$40.00"), autopay],
      NOW,
    );
    expect(data.accounts).toMatchObject([
      { sourceId: "card:bankmail:chase:1111", accountType: "credit" },
    ]);
    expect(data.bills).toMatchObject([
      {
        billingPeriod: "2026-12",
        statementAmount: 40,
        minimumPayment: 20,
        paymentDueDate: "2027-01-02",
        isPaid: false,
      },
    ]);
    expect(data.transactions).toEqual([]);
    expect(data.snapshots).toMatchObject([{ balance: -40, currency: "USD" }]);
    expect(data.unrecognized).toBe(0);
  });

  it("扣款日到了才記繳款並把帳單標成已繳", () => {
    const data = parseBankMails(
      [
        statement("2026-12-23T12:00:00.000Z", "01/02/2027", "$40.00"),
        autopay,
        { ...autopay, id: "repeat" },
        purchase,
      ],
      new Date("2027-01-03T08:00:00.000Z"),
    );
    expect(data.transactions).toMatchObject([
      {
        amount: 40,
        postedDate: "2027-01-02",
        description: "信用卡繳款入帳",
      },
      { amount: -60, postedDate: "2026-12-24", description: "TEST SHOP" },
    ]);
    expect(data.bills[0]?.isPaid).toBe(true);
    expect(data.snapshots[0]?.balance).toBe(-60);
  });

  it("消費後的欠款為帳單加新消費，頁尾文字不當成餘額", () => {
    const data = parseBankMails(
      [purchase, statement("2026-12-23T12:00:00.000Z", "01/02/2027", "$40.00")],
      NOW,
    );
    expect(data.snapshots).toMatchObject([{ balance: -100 }]);
  });

  it("存款餘額寫入快照，Zelle 歸到該銀行唯一的存款帳戶", () => {
    const data = parseBankMails([zelle, balance], NOW);
    expect(data.snapshots).toMatchObject([
      { accountId: "bank:bankmail:chase:2222", balance: 1234.56 },
    ]);
    expect(data.transactions).toMatchObject([
      {
        accountId: "bank:bankmail:chase:2222",
        amount: 62.75,
        postedDate: "2026-08-23",
        description: "Zelle TEST PERSON Range",
      },
    ]);
  });

  it("不認得帳戶或格式的金額信只計數，其他寄件者一律忽略", () => {
    const data = parseBankMails(
      [
        zelle,
        mail(
          "Statement balance",
          "2026-12-25T07:00:00.000Z",
          "Account (...1111)\nAmount $5.00",
          "Fake <alerts@notchase.com>",
        ),
      ],
      NOW,
    );
    expect(data).toMatchObject({
      accounts: [],
      transactions: [],
      unrecognized: 1,
    });
  });
});

describe("Apps Script 連線", () => {
  const scriptUrl = "https://script.google.com/macros/s/test-id/exec";
  const reply = (body: string, status = 200) =>
    vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => {
      return new Response(body, { status });
    });

  it("連線碼只放在 body", async () => {
    const fetcher = reply(JSON.stringify({ ok: true, messages: [balance] }));
    expect(
      await fetchBankMails({ scriptUrl, scriptKey: "test-key", fetcher }),
    ).toEqual([balance]);
    expect(String(fetcher.mock.calls[0]![0])).toBe(scriptUrl);
    expect(fetcher.mock.calls[0]![1]?.body).toBe('{"key":"test-key"}');
  });

  it("網址不是 Apps Script 時不送出連線碼", async () => {
    const fetcher = reply("{}");
    await expect(
      fetchBankMails({
        scriptUrl: "https://example.com/macros/s/test-id/exec",
        scriptKey: "test-key",
        fetcher,
      }),
    ).rejects.toBeInstanceOf(BankmailSetupError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    ["<html>Sign in</html>", 200],
    ['{"ok":false,"error":"KEY"}', 200],
  ])("授權或連線碼有問題時請使用者處理", async (body, status) => {
    await expect(
      fetchBankMails({
        scriptUrl,
        scriptKey: "test-key",
        fetcher: reply(body, status),
      }),
    ).rejects.toBeInstanceOf(BankmailSetupError);
  });
});
