import { expect, test } from "@playwright/test";

type Extra = Record<string, unknown>;
const pot = (
  owner: string,
  bucket: string,
  name: string,
  allocated: number | null,
  extra: Extra = {},
) => ({
  pot: {
    id: `${owner}-${name}`,
    owner,
    bucket,
    name,
    accountId: null,
    toAccountId: null,
    toLabel: null,
    dayOfMonth: null,
    target: null,
    categoryIds: [],
    keywords: [],
    charges: [],
    sortOrder: 1,
    ...extra,
  },
  allocated,
  carried: 0,
  moved: 0,
  ready: allocated ?? 0,
  used: 0,
  transferred: 0,
  remaining: allocated ?? 0,
  overspentStreak: 0,
  average: null,
  previous: { allocated: null, ready: 0, used: 0 },
  entries: [],
});
const ownerMonth = (owner: string, pots: unknown[], extra: Extra = {}) => ({
  owner,
  kind: owner === "family" ? "shared" : "personal",
  access: "edit",
  visible: true,
  planned: true,
  pots,
  income: { expected: 0, received: 0, other: 0 },
  contributions: [],
  advanced: 0,
  unassignedBefore: 0,
  unassigned: 0,
  dailyReady: 0,
  dailyUsed: 0,
  dailyLeft: 0,
  unsorted: [],
  unsortedSpend: 0,
  unsortedIncome: [],
  ...extra,
});
const account = (id: string, name: string, owner: string) => ({
  id,
  name,
  accountType: "savings",
  balance: 0,
  paymentDueDate: null,
  currency: "TWD",
  owner,
  purpose: null,
});
const share = (owner: string, planned: number) => ({
  owner,
  connected: owner === "me",
  planned,
  transferred: 0,
  direct: 0,
  advanced: 0,
});

function budgetOf(month: string) {
  const planned = month === "2027-01";
  const to = (toLabel: string) => ({ toLabel, dayOfMonth: 6 });
  return {
    month,
    today: "2026-12-26",
    viewer: "owner",
    settings: { warnPercent: 20, overspend: "carry" },
    accounts: [
      account("pay", "甲銀行 1111", "me"),
      account("stock", "乙銀行 2222", "me"),
      account("invest", "丙銀行 3333", "family"),
    ],
    cards: [],
    moves: [],
    owners: {
      me: ownerMonth(
        "me",
        [
          pot("me", "income", "薪水", 60_000, {
            accountId: "pay",
            dayOfMonth: 5,
          }),
          pot("me", "family", "家庭開銷", 28_000, to("丁銀行 9999")),
          pot("me", "saving", "投資", 16_000, {
            toAccountId: "stock",
            dayOfMonth: 6,
          }),
          pot("me", "daily", "雜支", 8_000),
          pot("me", "fixed", "訂閱", 3_000),
          pot("me", "fixed", "電信", 1_000, { dayOfMonth: 20 }),
          pot("me", "fixed", "孝親費", 4_000, to("長輩（代收帳戶）")),
        ],
        { planned },
      ),
      family: ownerMonth(
        "family",
        [
          pot("family", "income", "津貼", 5_000),
          pot("family", "fixed", "房租", 4_000, { dayOfMonth: 7 }),
          pot("family", "fixed", "影音", 400, { dayOfMonth: 4 }),
          pot("family", "daily", "超市日用", 9_000),
          pot("family", "daily", "外食", 6_000),
          pot("family", "daily", "加油停車", 5_600),
          pot("family", "saving", "投資儲蓄", 18_000, {
            toAccountId: "invest",
          }),
        ],
        {
          planned,
          contributions: [share("me", 28_000), share("wife", 10_000)],
        },
      ),
    },
    tabs: [
      { id: "me", name: "自己", kind: "personal", sortOrder: 0 },
      { id: "family", name: "共用", kind: "shared", sortOrder: 1 },
      { id: "wife", name: "另一位", kind: "personal", sortOrder: 2 },
    ],
  };
}

for (const device of ["desktop", "phone"] as const)
  test(`流向畫的是每月分配：自己與共用分頁（${device}）`, async ({
    page,
  }, info) => {
    if (device === "phone")
      await page.setViewportSize({ width: 402, height: 874 });
    await page.clock.setFixedTime(new Date("2026-12-26T12:00:00+08:00"));
    await page.route(
      (url) => url.pathname.startsWith("/api/"),
      async (route) => {
        const url = new URL(route.request().url());
        let body: unknown = [];
        if (url.pathname === "/api/runtime") body = { demoMode: true };
        else if (url.pathname === "/api/bank")
          body = { accounts: [], transactions: [] };
        else if (url.pathname === "/api/sync-reports/latest") body = null;
        else if (url.pathname === "/api/budget")
          body = budgetOf(url.searchParams.get("month")!);
        await route.fulfill({ json: body });
      },
    );
    await page.goto("/#/budget");
    await page.getByRole("tab", { name: "流向" }).click();
    const flow = page.getByRole("region", { name: "錢的流向" });
    // 這個月沒有分配，先看下個月排好的。
    await expect(flow).toContainText("1 月起每月的錢怎麼分");
    await expect(flow.getByRole("img")).toHaveAccessibleName(
      "薪水 NT$60,000，分成丁銀行 9999 NT$28,000、乙 2222 NT$16,000、留在甲 NT$12,000、長輩 NT$4,000",
    );
    await expect(flow).toContainText("代收帳戶");
    // ID 有空白時漸層會失效，水流變成黑色。
    const ids = await flow
      .locator("linearGradient")
      .evaluateAll((nodes) => nodes.map((node) => node.id));
    expect(ids).toHaveLength(4);
    for (const id of ids) expect(id).not.toMatch(/\s/);
    await expect(flow).not.toContainText("還沒");
    await flow.screenshot({ path: info.outputPath("me.png") });

    await page.getByRole("tab", { name: "共用" }).click();
    await expect(flow.getByRole("img")).toHaveAccessibleName(
      "每月轉進來 NT$43,000，分成丁・日常 NT$20,600、丙 3333 NT$18,000、丁・固定 NT$4,400",
    );
    await expect(flow).toContainText("另一位放進來");
    await flow.screenshot({ path: info.outputPath("family.png") });

    await flow.getByRole("button", { name: "改分配" }).click();
    await expect(page.getByText("分配 2027 年 1 月")).toBeVisible();
  });
