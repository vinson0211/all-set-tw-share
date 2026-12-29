import type {
  BudgetBucket,
  BudgetOwner,
  BudgetPot,
  BudgetPotInput,
} from "@taiwan-fin-hub/shared";

export { ownerLabels } from "@/data/assets/ownership";

export const bucketLabels: Record<BudgetBucket, string> = {
  income: "收入",
  fixed: "固定支出",
  saving: "投資存錢",
  family: "轉給其他分頁",
  daily: "日常花費",
};

/** 共用分頁不會再把錢轉出去。 */
export function bucketsFor(
  _owner: BudgetOwner,
  shared = false,
): BudgetBucket[] {
  return shared
    ? ["income", "fixed", "saving", "daily"]
    : ["income", "fixed", "saving", "family", "daily"];
}

export const emptyPot = (
  owner: BudgetOwner,
  bucket: BudgetBucket,
  input: Partial<BudgetPotInput> = {},
): BudgetPotInput => ({
  owner,
  bucket,
  name: "",
  accountId: null,
  toAccountId: null,
  toLabel: null,
  dayOfMonth: null,
  target: null,
  categoryIds: [],
  keywords: [],
  charges: [],
  ...input,
});

export function potInput(pot: BudgetPot): BudgetPotInput {
  const { id: _id, sortOrder: _sortOrder, ...input } = pot;
  return input;
}

const daily = (
  owner: BudgetOwner,
  rows: [name: string, categoryIds: string[], keywords?: string[]][],
) =>
  rows.map(([name, categoryIds, keywords = []]) =>
    emptyPot(owner, "daily", { name, categoryIds, keywords }),
  );

const subscriptions = emptyPot("me", "fixed", {
  name: "訂閱",
  categoryIds: ["software"],
  keywords: ["Netflix", "YouTube", "APPLE.COM/BILL", "Google One"],
});

/** 第一次使用時的建議項目；金額由使用者自己分配。 */
export function starterPotsFor(
  owner: BudgetOwner,
  shared = false,
): BudgetPotInput[] {
  if (shared)
    return [
      emptyPot(owner, "fixed", { name: "房屋", categoryIds: ["housing"] }),
      emptyPot(owner, "fixed", { name: "水電", categoryIds: ["utilities"] }),
      ...daily(owner, [
        ["餐費", ["food"]],
        ["日用品", ["shopping"]],
      ]),
    ];
  return [
    emptyPot(owner, "income", {
      name: owner === "me" ? "薪水" : "收入",
      categoryIds: ["salary"],
    }),
    ...(owner === "me"
      ? [
          emptyPot(owner, "fixed", {
            name: "電信",
            categoryIds: ["utilities"],
          }),
          { ...subscriptions, owner },
          emptyPot(owner, "saving", {
            name: "稅金、保險",
            categoryIds: ["tax", "insurance"],
          }),
          emptyPot(owner, "saving", { name: "投資" }),
        ]
      : []),
    ...daily(owner, [
      ["餐飲", ["food"]],
      ["交通", ["transport"], owner === "me" ? ["悠遊卡"] : []],
      ["購物", ["shopping"]],
      ...(owner === "me"
        ? ([
            ["娛樂", ["entertainment"]],
            ["雜支", ["health", "education", "fee", "donation"]],
          ] as [string, string[], string[]?][])
        : []),
    ]),
  ];
}
