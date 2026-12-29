import type { BudgetResponse } from "@taiwan-fin-hub/shared";
import { describe, expect, it } from "vitest";
import { buildCards } from "./cards";

const entry = (
  id: string,
  date: string,
  last4: string | null,
  amount = 100,
) => ({
  id,
  date,
  accountId: "bank",
  cardLast4: last4,
  amount,
});
const pot = (name: string, bucket: string, entries: unknown[]) => ({
  pot: { name, bucket, charges: [] as unknown[] },
  entries,
});
const card = (id: string, last4: string | null, extra = {}) => ({
  id,
  owner: "me",
  name: id,
  accountId: "bank",
  last4,
  bill: null,
  color: null,
  imageVersion: null,
  ...extra,
});
const subscription = pot("電信", "fixed", []);
subscription.pot.charges = [
  {
    name: "美國門號",
    date: "2026-12-24",
    everyMonths: 1,
    paidFrom: "Chase",
  },
];
const budget = {
  month: "2026-12",
  today: "2026-12-26",
  accounts: [
    {
      id: "bank",
      name: "玉山銀行 信用卡",
      owner: "me",
      accountType: "credit",
      balance: -12_000,
      currency: "TWD",
      paymentDueDate: "2027-01-06",
    },
    {
      id: "over",
      name: "永豐銀行 信用卡",
      owner: "me",
      accountType: "credit",
      balance: 5_000,
      currency: "TWD",
      paymentDueDate: "2026-12-18",
    },
  ],
  cards: [
    card("甲卡", "1111"),
    card("乙卡", "2222"),
    card("Chase 卡", "3333", {
      accountId: null,
      bill: { amount: 40, currency: "USD", dueDate: "2027-01-02" },
    }),
  ],
  owners: {
    me: {
      pots: [
        pot("雜支", "daily", [
          entry("午餐", "2026-12-03", "1111"),
          entry("舊卡刷的", "2026-12-02", "9999"),
        ]),
        pot("家庭開銷", "family", [entry("尿布", "2026-12-09", "2222")]),
        subscription,
      ],
      unsorted: [entry("不明", "2026-12-01", "2222")],
    },
    family: {
      pots: [pot("家用", "daily", [entry("尿布", "2026-12-09", "2222")])],
      unsorted: [],
    },
    wife: null,
    cc: null,
  },
} as unknown as BudgetResponse;

describe("信用卡專區", () => {
  it("同一家的卡用末四碼分開，寫出算在哪一項，先幫家庭付的只列一次", () => {
    const { cards } = buildCards(budget, "me");
    expect(
      cards.map((row) => [
        row.name,
        row.charges.map((item) => [item.entry.id, item.place]),
      ]),
    ).toEqual([
      [
        "甲卡",
        [
          ["午餐", "雜支"],
          ["舊卡刷的", "雜支"],
        ],
      ],
      [
        "乙卡",
        [
          ["尿布", "家用"],
          ["不明", "還沒歸類"],
        ],
      ],
      ["Chase 卡", []],
      // 還沒建立卡片的帳戶自動列出來。
      ["永豐銀行 信用卡", []],
    ]);
    expect(cards[2]).toMatchObject({
      linked: false,
      next: { name: "美國門號", next: "2027-01-24" },
    });
  });

  it("欠款是正數、多繳是負數，只在看這個月時列出", () => {
    expect(buildCards(budget, "me").bills).toMatchObject([
      { label: "玉山銀行，2 張合併", amount: 12_000, dueDate: "2027-01-06" },
      { label: "永豐銀行 信用卡", amount: -5_000, dueDate: null },
      { label: "Chase 卡", amount: 40, currency: "USD" },
    ]);
    expect(buildCards({ ...budget, month: "2026-11" }, "me").bills).toEqual([]);
    expect(
      buildCards({ ...budget, today: "2026-12-31" }, "me").bills,
    ).toHaveLength(3);
  });

  it("只有明細、沒有餘額的卡，列出刷了什麼，下一筆與帳單用自己填的", () => {
    const imported = {
      ...budget,
      accounts: [
        ...budget.accounts,
        {
          id: "mail",
          name: "Chase 信用卡",
          owner: "me",
          accountType: "credit",
          balance: null,
          currency: "USD",
          paymentDueDate: null,
        },
      ],
      cards: budget.cards.map((row) =>
        row.name === "Chase 卡" ? { ...row, accountId: "mail" } : row,
      ),
      owners: {
        ...budget.owners,
        me: {
          ...budget.owners.me,
          pots: [
            {
              pot: {
                name: "電信",
                bucket: "fixed",
                charges: [
                  {
                    ...(subscription.pot.charges[0] as object),
                    paidFrom: null,
                    payment: "Chase",
                  },
                ],
              },
              entries: [
                { ...entry("門號", "2026-12-25", null), accountId: "mail" },
              ],
            },
          ],
        },
      },
    } as unknown as BudgetResponse;
    const { cards, bills } = buildCards(imported, "me");
    expect(cards.find((row) => row.name === "Chase 卡")).toMatchObject({
      linked: true,
      spent: 100,
      charges: [{ place: "電信" }],
      next: { name: "美國門號", next: "2027-01-24" },
    });
    expect(bills.filter((row) => row.label.startsWith("Chase"))).toEqual([
      expect.objectContaining({ amount: 40, dueDate: "2027-01-02" }),
    ]);
  });
});
