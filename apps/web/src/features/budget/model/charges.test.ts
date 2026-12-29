import { describe, expect, it } from "vitest";
import {
  budgetPace,
  chargesLeft,
  monthlyCosts,
  nextChargeDate,
  upcomingCharges,
} from "@taiwan-fin-hub/shared";

describe("固定扣款的下一次日期", () => {
  it("每月、每季與月底都落在正確的日子，扣款當天仍算下一筆", () => {
    const monthly = { date: "2026-12-14", everyMonths: 1 as const };
    expect(nextChargeDate(monthly, "2026-12-14")).toBe("2026-12-14");
    expect(nextChargeDate(monthly, "2026-12-15")).toBe("2027-01-14");

    const quarterly = { date: "2026-10-10", everyMonths: 3 as const };
    expect(nextChargeDate(quarterly, "2026-12-25")).toBe("2027-01-10");
    expect(nextChargeDate(quarterly, "2027-01-11")).toBe("2027-04-10");
    // 已知日期比較晚時，往前推算也要對齊週期。
    expect(
      nextChargeDate({ date: "2027-01-10", everyMonths: 3 }, "2026-09-01"),
    ).toBe("2026-10-10");

    const monthEnd = { date: "2027-01-31", everyMonths: 1 as const };
    expect(nextChargeDate(monthEnd, "2027-02-01")).toBe("2027-02-28");
    expect(nextChargeDate(monthEnd, "2027-03-01")).toBe("2027-03-31");
  });

  it("最近要扣的排在最前面", () => {
    const row = (name: string, date: string) => ({
      name,
      date,
      everyMonths: 1 as const,
      paidFrom: null,
    });
    expect(
      upcomingCharges(
        [row("A", "2026-12-24"), row("B", "2026-12-28")],
        "2026-12-25",
      ).map((charge) => [charge.name, charge.next]),
    ).toEqual([
      ["B", "2026-12-28"],
      ["A", "2027-01-24"],
    ]);
  });
});

it("依剩餘天數算出應剩金額與平均每天可花", () => {
  const pace = budgetPace(6200, 4000, "2027-01-11");
  expect(pace.ahead).toBeCloseTo(0);
  expect(pace.perDay).toBeCloseTo(4000 / 21);
  expect(budgetPace(6200, 3000, "2027-01-11").ahead).toBeCloseTo(-1000);
});

it("這個月還會扣多少只算自己付、這個月內的；有一筆沒填金額就不下結論", () => {
  const row = (name: string, date: string, amount: number | null) => ({
    name,
    date,
    everyMonths: 1 as const,
    paidFrom: null,
    amount,
  });
  const charges = [
    row("已經扣了", "2027-01-05", 33),
    row("還沒扣", "2026-12-24", 990),
    { ...row("美國", "2027-01-24", 6), paidFrom: "Chase" },
  ];
  expect(chargesLeft(charges, "2027-01", "2027-01-16")).toBe(990);
  expect(
    chargesLeft(
      [...charges, row("不明", "2027-01-20", null)],
      "2027-01",
      "2027-01-16",
    ),
  ).toBeNull();
});

it("平均每月把季繳、年繳和美金攤成台幣，並加上國外手續費", () => {
  const base = { date: "2027-01-10", paidFrom: null };
  const charges = [
    { ...base, name: "月繳", everyMonths: 1 as const, amount: 330 },
    {
      ...base,
      name: "季繳",
      everyMonths: 3 as const,
      amount: 60,
      currency: "USD" as const,
      foreignFee: true,
    },
    {
      ...base,
      name: "美國帳戶付",
      everyMonths: 1 as const,
      amount: 6,
      currency: "USD" as const,
      paidFrom: "Chase",
    },
  ];
  expect(monthlyCosts(charges, 30)?.total).toBeCloseTo(330 + 600 * 1.015);
  expect(monthlyCosts(charges, 30)?.fee).toBeCloseTo(9);
  expect(monthlyCosts(charges, null)).toBeNull();
});
