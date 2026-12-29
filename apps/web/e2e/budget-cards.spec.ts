import { expect, test } from "@playwright/test";

const owner = (pots: unknown[]) => ({
  owner: "me",
  kind: "personal",
  access: "edit",
  visible: true,
  planned: false,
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
});
const pot = {
  pot: {
    id: "misc",
    owner: "me",
    bucket: "daily",
    name: "雜支",
    accountId: null,
    toAccountId: null,
    toLabel: null,
    dayOfMonth: null,
    target: null,
    categoryIds: ["food"],
    keywords: [],
    charges: [],
    sortOrder: 1,
  },
  allocated: null,
  carried: 0,
  moved: 0,
  ready: 0,
  used: 120,
  transferred: 0,
  remaining: -120,
  overspentStreak: 0,
  average: null,
  previous: { allocated: null, ready: 0, used: 0 },
  entries: [
    {
      id: "lunch",
      date: "2026-12-03",
      title: "虛構餐廳",
      accountId: "card",
      cardLast4: "1234",
      accountName: "虛構銀行",
      amount: 120,
      transfer: false,
      category: "餐飲",
      keyword: "虛構餐廳",
    },
  ],
};

test("信用卡專區可看每張卡刷了什麼，換卡面圖片後會送出縮小的圖", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-26T12:00:00+08:00"));
  const saved: Record<string, unknown>[] = [];
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const path = new URL(route.request().url()).pathname;
      let body: unknown = [];
      if (path === "/api/runtime") body = { demoMode: true };
      else if (path === "/api/bank") body = { accounts: [], transactions: [] };
      else if (path === "/api/sync-reports/latest") body = null;
      else if (path === "/api/activity/recurring-expenses")
        body = { active: [], paused: [], excluded: [], missing: [] };
      else if (path === "/api/budget/cards/demo") {
        saved.push(route.request().postDataJSON());
        body = { success: true };
      } else if (path === "/api/budget")
        body = {
          month: "2026-12",
          today: "2026-12-26",
          viewer: "owner",
          settings: { warnPercent: 20, overspend: "carry" },
          accounts: [
            {
              id: "card",
              name: "虛構銀行 信用卡",
              accountType: "credit",
              balance: -120,
              paymentDueDate: "2027-01-06",
              currency: "TWD",
              owner: "me",
              purpose: null,
            },
          ],
          cards: [
            {
              id: "demo",
              owner: "me",
              name: "虛構卡",
              accountId: "card",
              last4: "1234",
              bill: null,
              color: "#f2c230",
              imageVersion: null,
            },
          ],
          moves: [],
          owners: { me: owner([pot]) },
          tabs: [{ id: "me", name: "我的", kind: "personal", sortOrder: 0 }],
        };
      await route.fulfill({ json: body });
    },
  );

  await page.goto("/#/budget");
  const section = page.getByRole("region", { name: "信用卡" });
  await expect(section).toContainText("1/6 前繳");
  await section.getByRole("button", { name: /虛構卡/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("虛構餐廳");
  await expect(dialog).toContainText("算在雜支");

  await dialog.getByRole("button", { name: "換卡面圖片、改名稱" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "card.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await expect(page.getByText("換一張圖片")).toBeVisible();
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ name: "虛構卡", last4: "1234" });
  expect(saved[0]!.image).toMatch(/^data:image\/(webp|jpeg);base64,/);
});
