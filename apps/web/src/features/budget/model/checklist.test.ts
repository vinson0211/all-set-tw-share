import {
  type BudgetCharge,
  type BudgetEntry,
  type BudgetPotMonth,
  buildChecklist,
  spendingKind,
} from "@taiwan-fin-hub/shared";
import { describe, expect, it } from "vitest";

const charge = (
  name: string,
  date: string,
  amount: number | null,
  extra: Partial<BudgetCharge> = {},
): BudgetCharge => ({
  name,
  date,
  everyMonths: 1,
  amount,
  paidFrom: null,
  ...extra,
});
const entry = (date: string, title: string, amount: number): BudgetEntry => ({
  id: `${date}${title}${amount}`,
  date,
  title,
  accountId: "card",
  cardLast4: null,
  accountName: "信用卡",
  amount,
  transfer: false,
  category: "",
  keyword: "",
});
function pot(
  name: string,
  charges: BudgetCharge[],
  entries: BudgetEntry[] = [],
  extra: Partial<BudgetPotMonth["pot"]> = {},
  allocated: number | null = null,
): BudgetPotMonth {
  const used = entries.reduce((sum, row) => sum + row.amount, 0);
  return {
    pot: {
      id: name,
      sortOrder: 0,
      owner: "me",
      bucket: "fixed",
      name,
      accountId: null,
      toAccountId: null,
      toLabel: null,
      dayOfMonth: null,
      target: null,
      categoryIds: [],
      keywords: [],
      charges,
      ...extra,
    },
    allocated,
    carried: 0,
    moved: 0,
    ready: allocated ?? 0,
    used,
    transferred: 0,
    remaining: (allocated ?? 0) - used,
    overspentStreak: 0,
    average: null,
    previous: { allocated: null, ready: 0, used: 0 },
    entries,
  };
}
const options = {
  month: "2026-12",
  today: "2026-12-26",
  connected: true,
  usdRate: 33,
};
const lines = (block: ReturnType<typeof buildChecklist>[number]) =>
  block.lines.map((line) => [
    line.name,
    line.done ? "已扣" : line.late ? "過了" : line.next ? "下一筆" : "還沒",
    line.amount,
  ]);

describe("固定扣款清單", () => {
  it("帳單名稱和訂閱名稱不同時用日期和金額對，其他的錢另外列", () => {
    const [block] = buildChecklist(
      [
        pot(
          "訂閱",
          [
            charge("雲端空間", "2026-12-14", 30),
            charge("寫作助手", "2026-12-18", 690),
            charge("問答助手", "2026-12-24", 990),
            charge("辦公軟體", "2026-11-27", 150),
            charge("年繳", "2027-08-22", 80, {
              everyMonths: 12,
              currency: "USD",
            }),
          ],
          [
            entry("2026-12-14", "雲端空間扣款", 30),
            entry("2026-12-17", "問答助手扣款", 990),
            entry("2026-12-24", "問答助手扣款", 929),
            entry("2026-12-17", "國外交易服務費", 14),
          ],
        ),
      ],
      options,
    );
    expect(lines(block!)).toEqual([
      ["雲端空間", "已扣", 30],
      ["寫作助手", "過了", 690],
      ["問答助手", "已扣", 990],
      ["辦公軟體", "下一筆", 150],
    ]);
    // 寫實際扣款的日子，不是預定的日子。
    expect(block!.lines[2]!.paidOn).toBe("2026-12-17");
    expect(block).toMatchObject({
      due: 4,
      done: 2,
      current: 1020,
      total: 1860,
      extra: { count: 2, amount: 943 },
    });
  });

  it("改了方案、金額不同時用名稱對；美金照匯率對", () => {
    const [block] = buildChecklist(
      [
        pot(
          "訂閱",
          [
            charge("問答助手", "2026-12-24", 990),
            charge("語音輸入", "2026-10-10", 60, {
              everyMonths: 1,
              currency: "USD",
            }),
          ],
          [
            entry("2026-12-24", "問答助手扣款", 3390),
            entry("2026-12-11", "語音輸入扣款", 1950),
          ],
        ),
      ],
      options,
    );
    expect(lines(block!)).toEqual([
      ["語音輸入", "已扣", 1950],
      ["問答助手", "已扣", 3390],
      // 這個月都扣完了，列出下個月最早的一筆。
      ["語音輸入", "下一筆", 1980],
    ]);
    expect(block).toMatchObject({ due: 2, done: 2, total: 5340 });
  });

  it("一個月一筆的合成一張；轉給別人的不列，帳戶沒接上不說過期", () => {
    const pots = [
      pot("房租", [], [entry("2026-12-07", "房租", 3000)], { dayOfMonth: 7 }),
      pot("水電", []),
      pot("影音訂閱", [charge("影音訂閱", "2026-12-04", 460)]),
      pot("孝親費", [], [], { toLabel: "爸爸" }),
    ];
    const [block, ...others] = buildChecklist(pots, options);
    expect(others).toEqual([]);
    expect(block!.title).toBe("每月固定");
    expect(lines(block!)).toEqual([
      ["影音訂閱", "過了", 460],
      ["房租", "已扣", 3000],
      ["水電", "還沒", null],
    ]);
    expect(block).toMatchObject({ due: 3, done: 1, total: null });
    expect(
      buildChecklist(pots, { ...options, connected: false })[0]!.lines.some(
        (line) => line.late,
      ),
    ).toBe(false);
  });

  it("從別的帳戶扣的列在同一項，過了日子算扣了，不占這裡放的錢", () => {
    const pots = [
      pot(
        "電信",
        [
          charge("虛構電信", "2026-12-20", 1060),
          charge("美國門號", "2026-12-24", 6, {
            currency: "USD",
            paidFrom: "Chase",
          }),
        ],
        [],
        {},
        1060,
      ),
    ];
    const at = (today: string) =>
      buildChecklist(pots, {
        month: "2027-01",
        today,
        connected: true,
        usdRate: 33,
      })[0]!;
    const before = at("2027-01-24");
    expect(before.lines.map((line) => [line.name, line.amount])).toEqual([
      ["虛構電信", 1060],
      ["美國門號", 198],
    ]);
    expect(before).toMatchObject({
      done: 0,
      due: 2,
      total: 1258,
      outside: 198,
    });
    expect(at("2027-01-25")).toMatchObject({ done: 1, current: 198 });
  });

  it("保險每個月存，進度看存到下一筆年繳", () => {
    const yearly = { everyMonths: 12 as const };
    const [block] = buildChecklist(
      [
        pot(
          "保險",
          [
            charge("五月的", "2026-05-30", 10000, yearly),
            charge("四月的", "2026-04-09", 8000, yearly),
          ],
          [],
          { bucket: "saving", categoryIds: ["insurance"] },
          1800,
        ),
      ],
      options,
    );
    expect(lines(block!)).toEqual([
      ["四月的", "下一筆", 8000],
      ["五月的", "還沒", 10000],
    ]);
    expect(block).toMatchObject({ saving: true, current: 1800, total: 8000 });
  });
});

it("提款在帳單上是轉帳，種類直接寫提款", () => {
  const row = { ...entry("2026-12-23", "現金自行提款", 3000) };
  expect(spendingKind({ ...row, category: "轉帳" })).toBe("提款");
  expect(spendingKind({ ...row, title: "午餐", category: "餐飲" })).toBe(
    "餐飲",
  );
});
