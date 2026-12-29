import type {
  BudgetOwnerMonth,
  BudgetPotInput,
  BudgetResponse,
} from "@taiwan-fin-hub/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  alertRows,
  changeAccounts,
  changeAssignment,
  changeCard,
  changePlan,
  changeSettings,
  createCard,
  createMove,
  createPots,
  getBudget,
  getCardImage,
  removeCard,
  removePot,
} from "../../../src/features/budget/service";
import { getWidget } from "../../../src/features/widget/service";
import { refreshAndRecomputeAll } from "../../helpers/bank-results";
import { createTestD1 } from "../../helpers/d1";

const NOW = new Date("2027-02-10T04:00:00.000Z");
const PARTNER = "partner@example.com";

const pot = (
  input: Pick<BudgetPotInput, "owner" | "bucket" | "name"> &
    Partial<BudgetPotInput>,
): BudgetPotInput => ({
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

describe("預算提醒", () => {
  const row = (name: string, bucket: "daily" | "fixed", remaining: number) => ({
    pot: { id: name, name, bucket },
    allocated: 100,
    ready: 100,
    used: 100 - remaining,
    remaining,
  });
  const data = (...pots: ReturnType<typeof row>[]) =>
    ({
      owner: "family",
      pots,
      dailyReady: 200,
      dailyLeft: 90,
      dailyUsed: 100,
      unsortedSpend: 10,
    }) as unknown as BudgetOwnerMonth;

  it("好幾個籃子只看合計，單一籃子照樣提醒", () => {
    expect(
      alertRows(
        data(
          row("外食", "daily", -50),
          row("超市", "daily", 100),
          row("房租", "fixed", 0),
        ),
      ).map(({ row, name }) => [name, row.pot.name, row.remaining, row.used]),
    ).toEqual([
      ["房租", "房租", 0, 100],
      ["這個分頁的日常花費", "外食", 90, 110],
    ]);
    expect(
      alertRows(data(row("雜支", "daily", -50))).map(({ name }) => name),
    ).toEqual(["雜支"]);
  });
});

describe("預算（隔離 D1）", () => {
  let harness: Awaited<ReturnType<typeof createTestD1>>;
  let db: D1Database;
  let ids: Record<string, string>;

  beforeAll(async () => {
    harness = await createTestD1();
    db = harness.binding;
    const account = (id: string, type: string, balance: number) => [
      db
        .prepare(
          `INSERT INTO bank_accounts (id, connector_id, source_id, account_type, currency, created_at, updated_at)
           VALUES (?1, 'tdcc', ?1, ?2, 'TWD', '2027-01-01', '2027-01-01')`,
        )
        .bind(id, type),
      db
        .prepare(
          `INSERT INTO bank_balance_snapshots (id, connector_id, account_id, source_id, balance, currency, as_of_at, created_at, updated_at)
           VALUES (?1 || ':s', 'tdcc', ?1, 's', ?2, 'TWD', '2027-02-10', '2027-02-10', '2027-02-10')`,
        )
        .bind(id, balance),
    ];
    const transactions: [string, string, string, number, string][] = [
      ["pay1", "salary", "2027-01-05", 72_000, "虛構薪資"],
      ["post1", "salary", "2027-01-06", -5_000, "跨行轉出"],
      ["post1in", "post", "2027-01-06", 5_000, "跨行轉入"],
      ["parents1", "salary", "2027-01-06", -3_000, "轉帳支取 轉入****1234"],
      ["eat1", "card", "2027-01-10", -5_000, "虛構餐廳"],
      ["shop1", "card", "2027-01-20", -3_500, "虛構商店"],
      ["tax1", "post", "2027-01-25", -1_200, "虛構牌照稅"],
      ["stock1", "salary", "2027-01-26", -9_999, "證交款扣款"],
      ["pay2", "salary", "2027-02-05", 72_000, "虛構薪資"],
      ["back2", "salary", "2027-02-06", 700, "ATM ****0000"],
      ["bonus2", "salary", "2027-02-06", 1_000, "虛構獎金"],
      ["eat2", "card", "2027-02-08", -5_800, "虛構餐廳"],
      ["odd2", "card", "2027-02-09", -400, "不明刷卡"],
    ];
    await db.batch([
      ...account("salary", "savings", 60_000),
      ...account("post", "checking", 20_000),
      ...account("card", "credit", -6_200),
      ...transactions.map(([id, accountId, date, amount, description]) =>
        db
          .prepare(
            `INSERT INTO bank_transactions (id, connector_id, account_id, source_id, posted_date, amount, currency, description, status, created_at, updated_at)
             VALUES (?1, 'tdcc', ?2, ?1, ?3, ?4, 'TWD', ?5, 'posted', ?3, ?3)`,
          )
          .bind(id, accountId, date, amount, description),
      ),
    ]);
    await refreshAndRecomputeAll(db);
    await db.batch(
      [
        ["family", "共用", "shared", 1],
        ["wife", "另一位", "personal", 2],
        ["cc", "孩子", "personal", 3],
      ].map(([id, name, kind, order]) =>
        db
          .prepare(
            `INSERT INTO budget_owners (id, name, kind, sort_order, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, '2027-01-01', '2027-01-01')`,
          )
          .bind(id, name, kind, order),
      ),
    );
    await changeAccounts(
      db,
      undefined,
      ["salary", "post", "card"].map((accountId) => ({
        accountId,
        owner: "me",
        purpose: null,
      })),
    );
    const names = ["薪水", "孝親", "稅金", "家庭", "餐飲", "購物", "老婆收入"];
    const created = await createPots(db, undefined, [
      pot({
        owner: "me",
        bucket: "income",
        name: "薪水",
        keywords: ["虛構薪資"],
      }),
      pot({ owner: "me", bucket: "fixed", name: "孝親", keywords: ["1234"] }),
      pot({
        owner: "me",
        bucket: "saving",
        name: "稅金",
        accountId: "salary",
        toAccountId: "post",
        keywords: ["牌照稅"],
      }),
      pot({
        owner: "me",
        bucket: "family",
        name: "家庭",
        keywords: ["0000"],
      }),
      pot({ owner: "me", bucket: "daily", name: "餐飲", keywords: ["餐廳"] }),
      pot({
        owner: "me",
        bucket: "daily",
        name: "購物",
        keywords: ["虛構商店"],
      }),
      pot({ owner: "wife", bucket: "income", name: "老婆收入" }),
    ]);
    ids = Object.fromEntries(
      names.map((name, index) => [name, created[index]!]),
    );
    for (const month of ["2027-01", "2027-02"])
      await changePlan(db, undefined, {
        month,
        amounts: [
          { potId: ids["薪水"]!, amount: 72_000 },
          { potId: ids["孝親"]!, amount: 3_000 },
          { potId: ids["稅金"]!, amount: 5_000 },
          { potId: ids["家庭"]!, amount: 25_000 },
          { potId: ids["餐飲"]!, amount: 6_000 },
          { potId: ids["購物"]!, amount: 3_000 },
        ],
      });
  }, 60_000);

  afterAll(async () => {
    await harness?.mf.dispose();
  });

  const row = (budget: BudgetResponse, name: string) =>
    budget.owners.me!.pots.find((item) => item.pot.name === name)!;
  const load = (month: string, email?: string) =>
    getBudget(db, month, email, NOW);

  it("依轉帳目的地、關鍵字算出各項目，證券交割不算花費", async () => {
    const january = await load("2027-01");
    expect(row(january, "薪水").used).toBe(72_000);
    expect(row(january, "孝親")).toMatchObject({
      transferred: 3_000,
      remaining: 0,
    });
    // 轉到郵局仍是自己的錢，繳稅才減少。
    expect(row(january, "稅金")).toMatchObject({
      transferred: 5_000,
      used: 1_200,
      remaining: 3_800,
    });
    expect(january.owners.me).toMatchObject({
      dailyReady: 9_000,
      dailyUsed: 8_500,
      dailyLeft: 500,
      unsortedSpend: 0,
      // 說好要給家庭的 25,000 到月底都沒轉，錢仍在我這裡。
      unassigned: 55_000,
    });
    // 家庭的收入就是我分配過去的金額。
    expect(january.owners.family).toMatchObject({
      income: { expected: 25_000 },
      contributions: [
        { owner: "me", connected: true, planned: 25_000, transferred: 0 },
      ],
    });
  });

  it("信用卡的圖片另外讀取，沒給圖片時沿用原圖", async () => {
    const card = {
      owner: "me" as const,
      name: "虛構卡",
      accountId: "card",
      last4: "1234",
      bill: null,
      color: "#112233",
    };
    const image = `data:image/png;base64,${btoa("png")}`;
    const id = await createCard(db, undefined, { ...card, image });
    await changeCard(db, undefined, id, { ...card, name: "改名" });
    const { cards } = await load("2027-02");
    expect(cards).toMatchObject([{ id, name: "改名", last4: "1234" }]);
    expect(cards[0]).not.toHaveProperty("image");
    expect(cards[0]!.imageVersion).not.toBeNull();
    expect(await getCardImage(db, undefined, id)).toMatchObject({
      type: "image/png",
    });

    await changeCard(db, undefined, id, { ...card, image: null });
    expect((await load("2027-02")).cards[0]!.imageVersion).toBeNull();
    await expect(getCardImage(db, undefined, id)).rejects.toThrow();
    await removeCard(db, undefined, id);
    expect((await load("2027-02")).cards).toEqual([]);
  });

  it("剩下與超過的都帶到下個月，未歸類的消費先從還能花扣掉", async () => {
    const february = await load("2027-02");
    expect(row(february, "餐飲")).toMatchObject({
      carried: 1_000,
      ready: 7_000,
      used: 5_800,
      remaining: 1_200,
    });
    expect(row(february, "購物")).toMatchObject({
      carried: -500,
      ready: 2_500,
    });
    expect(row(february, "稅金").remaining).toBe(8_800);
    // 家庭帳戶轉回來的錢不能當成轉給家庭。
    expect(row(february, "家庭").transferred).toBe(0);
    expect(february.owners.me).toMatchObject({
      unsortedSpend: 400,
      dailyLeft: 1_200 + 2_500 - 400,
      unassignedBefore: 55_000,
      // 額外獎金直接進待分配。
      unassigned: 55_000 + 73_000 - 42_000,
    });

    await changeSettings(db, undefined, { overspend: "reset" });
    expect(row(await load("2027-02"), "購物").carried).toBe(0);
    await changeSettings(db, undefined, { overspend: "carry" });
  });

  it("手機小工具的數字與預算頁相同", async () => {
    const [widget, february] = await Promise.all([
      getWidget(db, undefined, NOW),
      load("2027-02"),
    ]);
    const mine = february.owners.me!;
    expect(widget).toMatchObject({ today: "2027-02-10", daysLeft: 19 });
    expect(widget.budgets.me).toMatchObject({
      left: mine.dailyLeft,
      ready: mine.dailyReady,
      spent: mine.dailyUsed + mine.unsortedSpend,
      perDay: mine.dailyLeft / 19,
      referenceMonth: null,
    });
    expect(widget.budgets.me!.rows.map((item) => item.name)).toEqual([
      "餐飲",
      "購物",
      "還沒歸類",
    ]);
    expect(widget.spending).toEqual({ today: 0, month: 6_200 });
    expect(widget.activity.map((item) => item.title).slice(0, 2)).toEqual([
      "不明刷卡",
      "虛構餐廳",
    ]);
    expect(widget.activity.every((item) => item.date <= widget.today)).toBe(
      true,
    );
  });

  it("可調撥、逐筆指定並記住關鍵字", async () => {
    await createMove(db, undefined, {
      month: "2027-02",
      fromPotId: ids["購物"]!,
      fromOwner: null,
      toPotId: ids["餐飲"]!,
      amount: 500,
    });
    await changeAssignment(db, undefined, {
      transactionId: "odd2",
      target: { potId: ids["購物"]! },
      keyword: "不明刷卡",
    });
    const february = await load("2027-02");
    expect(row(february, "餐飲").remaining).toBe(1_700);
    expect(row(february, "購物")).toMatchObject({
      used: 400,
      remaining: 1_600,
    });
    expect(row(february, "購物").pot.keywords).toEqual([
      "虛構商店",
      "不明刷卡",
    ]);
    expect(february.owners.me!.unsorted).toEqual([]);
  });

  it("可跨分頁調撥給家庭，兩邊的待分配維持平衡", async () => {
    const before = await load("2027-02");
    const [living] = await createPots(db, undefined, [
      pot({ owner: "family", bucket: "daily", name: "家用" }),
    ]);
    await changePlan(db, undefined, {
      month: "2027-02",
      amounts: [{ potId: living!, amount: 20_000 }],
    });
    const familyUnassigned = (await load("2027-02")).owners.family!.unassigned;
    // 從我的日常花費撥：家庭多 1,000，我的餐飲少 1,000，待分配都不變。
    await createMove(db, undefined, {
      month: "2027-02",
      fromPotId: ids["餐飲"]!,
      fromOwner: null,
      toPotId: living!,
      amount: 1_000,
    });
    const fromDaily = await load("2027-02");
    const home = (budget: BudgetResponse) =>
      budget.owners.family!.pots.find((item) => item.pot.id === living)!;
    expect(home(fromDaily).ready).toBe(21_000);
    expect(row(fromDaily, "餐飲").remaining).toBe(
      row(before, "餐飲").remaining - 1_000,
    );
    expect(fromDaily.owners.me!.unassigned).toBe(before.owners.me!.unassigned);
    expect(fromDaily.owners.family!.unassigned).toBe(familyUnassigned);
    // 要實際轉過去的錢跟著增加。
    expect(row(fromDaily, "家庭").ready).toBe(26_000);
    expect(fromDaily.owners.family!.contributions[0]!.planned).toBe(26_000);

    // 從我還沒分配的錢撥：我的待分配減少，家庭待分配不變。
    await createMove(db, undefined, {
      month: "2027-02",
      fromPotId: null,
      fromOwner: "me",
      toPotId: living!,
      amount: 2_000,
    });
    const fromFree = await load("2027-02");
    expect(home(fromFree).ready).toBe(23_000);
    expect(fromFree.owners.me!.unassigned).toBe(
      before.owners.me!.unassigned - 2_000,
    );
    expect(fromFree.owners.family!.unassigned).toBe(familyUnassigned);

    // 用自己的卡直接付家庭的花費，等於多放了錢進家庭。
    await changeAssignment(db, undefined, {
      transactionId: "odd2",
      target: { potId: living! },
    });
    const paid = await load("2027-02");
    expect(home(paid).used).toBe(400);
    expect(row(paid, "家庭").transferred).toBe(0);

    await changeAssignment(db, undefined, {
      transactionId: "odd2",
      target: { potId: ids["購物"]! },
    });
    await removePot(db, undefined, living!);
    expect((await load("2027-02")).moves).toHaveLength(1);
  });

  it("備註的關鍵字優先於轉帳目的地", async () => {
    const [stock] = await createPots(db, undefined, [
      pot({
        owner: "me",
        bucket: "saving",
        name: "投資",
        accountId: "salary",
        keywords: ["買股票"],
      }),
    ]);
    const add = (id: string, account: string, amount: number, text: string) =>
      db
        .prepare(
          `INSERT INTO bank_transactions (id, connector_id, account_id, source_id, posted_date, amount, currency, description, status, created_at, updated_at)
           VALUES (?1, 'tdcc', ?2, ?1, '2027-02-07', ?3, 'TWD', ?4, 'posted', '2027-02-07', '2027-02-07')`,
        )
        .bind(id, account, amount, text);
    await db.batch([
      add("via1", "salary", -20_000, "跨行轉出 買股票"),
      add("via1in", "post", 20_000, "跨行轉入 買股票"),
    ]);
    await refreshAndRecomputeAll(db);
    const february = await load("2027-02");
    expect(
      february.owners.me!.pots.find((item) => item.pot.id === stock)!
        .transferred,
    ).toBe(20_000);
    expect(row(february, "稅金").transferred).toBe(0);
    await removePot(db, undefined, stock!);
    await db.batch(
      ["via1", "via1in"].map((id) =>
        db.prepare("DELETE FROM bank_transactions WHERE id = ?1").bind(id),
      ),
    );
  });

  it("老婆的登入依權限只能看或改指定分頁", async () => {
    await changeSettings(db, undefined, {
      partnerEmail: PARTNER,
      partnerOwnerId: "wife",
      access: { me: "none", family: "edit", wife: "view", cc: "edit" },
    });
    const seen = await load("2027-02", PARTNER);
    expect(seen.viewer).toBe("partner");
    expect(seen.owners.me).toBeNull();
    expect(seen.accounts).toEqual([]);
    expect(seen.owners.wife!.access).toBe("edit");
    await expect(
      changePlan(db, PARTNER, {
        month: "2027-02",
        amounts: [{ potId: ids["餐飲"]!, amount: 1 }],
      }),
    ).rejects.toThrow();
    await expect(
      changeSettings(db, PARTNER, { partnerEmail: null }),
    ).rejects.toThrow();
    // 老婆有自己的登入後，網站主人不能再改她的分頁。
    await expect(
      changePlan(db, "owner@example.com", {
        month: "2027-02",
        amounts: [{ potId: ids["老婆收入"]!, amount: 1 }],
      }),
    ).rejects.toThrow();
    await changeSettings(db, undefined, { partnerEmail: null });
  });

  it("刪除項目後，分配與指定一併移除", async () => {
    await removePot(db, undefined, ids["購物"]!);
    const february = await load("2027-02");
    expect(february.moves).toEqual([]);
    expect(february.owners.me!.unsorted.map((entry) => entry.id)).toEqual([
      "odd2",
    ]);
    expect(row(february, "餐飲").remaining).toBe(1_200);
  });
});
