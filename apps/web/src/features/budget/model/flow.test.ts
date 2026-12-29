import {
  calculateBudget,
  DEFAULT_BUDGET_SETTINGS,
  type ActivityItem,
  type BudgetAccount,
  type BudgetPot,
} from "@taiwan-fin-hub/shared";
import { describe, expect, it } from "vitest";
import {
  buildBudgetFlow,
  buildPlanFlow,
  layoutBudgetFlow,
  layoutFlowColumn,
} from "./flow";
import { emptyPot } from "./labels";

const account = (id: string, name: string): BudgetAccount => ({
  id,
  name,
  accountType: "savings",
  balance: 0,
  paymentDueDate: null,
  currency: "TWD",
  owner: "me",
  purpose: null,
});
const accounts = [account("salary", "薪轉"), account("post", "郵局")];
const pots: BudgetPot[] = [
  emptyPot("me", "income", { name: "薪水", accountId: "salary" }),
  emptyPot("me", "fixed", { name: "孝親", toLabel: "爸媽" }),
  emptyPot("me", "fixed", { name: "訂閱" }),
  emptyPot("me", "saving", {
    name: "保險",
    toAccountId: "post",
    categoryIds: ["insurance"],
  }),
  emptyPot("me", "saving", { name: "投資", toAccountId: "post" }),
  emptyPot("me", "family", {
    name: "家庭",
    toLabel: "國泰",
    keywords: ["9999"],
  }),
  emptyPot("me", "family", {
    name: "租房",
    toLabel: "國泰",
    keywords: ["9999"],
  }),
  emptyPot("me", "daily", { name: "餐飲" }),
].map((pot, index) => ({ ...pot, id: pot.name, sortOrder: index }));

const transfer = (id: string, amount: number): ActivityItem => ({
  id,
  source: "bank",
  date: "2027-01-06",
  title: "轉帳支取 轉入****9999",
  subtitle: "",
  category: "轉帳",
  status: "posted",
  amount: -amount,
  currency: "TWD",
  accountId: "salary",
  categoryId: "transfer",
});

function flowOf(amounts: Record<string, number>, items: ActivityItem[] = []) {
  const result = calculateBudget({
    month: "2027-01",
    today: "2027-01-07",
    pots,
    allocations: Object.entries(amounts).map(([potId, amount]) => ({
      potId,
      month: "2027-01",
      amount,
    })),
    moves: [],
    assignments: new Map(),
    accounts,
    items,
    rates: {},
    settings: DEFAULT_BUDGET_SETTINGS,
    access: DEFAULT_BUDGET_SETTINGS.access,
    ownerTabs: [
      { id: "me", name: "自己", kind: "personal", sortOrder: 0 },
      { id: "family", name: "共用", kind: "shared", sortOrder: 1 },
    ],
  });
  return buildBudgetFlow(result.me, accounts);
}
const amounts = {
  薪水: 72_000,
  孝親: 3_000,
  訂閱: 1_000,
  保險: 2_000,
  投資: 10_000,
  家庭: 30_000,
  租房: 3_000,
  餐飲: 6_000,
};

describe("錢的流向", () => {
  it("進來的錢等於三大類加上還沒分配", () => {
    const flow = flowOf(amounts);
    expect(flow.hub).toBe("薪轉");
    expect(flow.groups.map(({ name, amount }) => [name, amount])).toEqual([
      ["固定開銷", 38_000],
      ["個人消費", 7_000],
      ["投資理財", 10_000],
      ["還沒分配", 17_000],
    ]);
    expect(flow.groups.reduce((sum, group) => sum + group.amount, 0)).toBe(
      flow.total,
    );
    const { bands, blocks, tank } = layoutBudgetFlow(flow, 900);
    expect(bands).toHaveLength(11);
    expect(tank.height).toBeCloseTo(
      blocks.reduce((sum, block) => sum + block.thickness, 0),
    );
  });

  it("轉給同一個對象的錢依分配金額分到各用途", () => {
    const done = (items: ActivityItem[]) =>
      Object.fromEntries(
        flowOf(amounts, items)
          .groups.flatMap((group) => group.items)
          .map((item) => [item.name, item.done]),
      );
    expect(done([transfer("a", 3_000)])).toMatchObject({
      家庭: 0,
      租房: 3_000,
    });
    expect(done([transfer("a", 3_000), transfer("b", 30_000)])).toMatchObject({
      家庭: 30_000,
      租房: 3_000,
    });
    expect(done([transfer("c", 33_000)])).toMatchObject({
      家庭: 30_000,
      租房: 3_000,
    });
  });

  it("存錢項目只認到分配的金額，另外轉去繳卡費的不算存起來", () => {
    const between = (id: string, amount: number): ActivityItem[] => [
      { ...transfer(id, amount), title: "轉帳", excludedFromCalculation: true },
      {
        ...transfer(`${id}-in`, -amount),
        title: "轉帳",
        accountId: "post",
        excludedFromCalculation: true,
      },
    ];
    const saving = flowOf({ 薪水: 72_000, 投資: 10_000 }, [
      ...between("a", 10_000),
      ...between("b", 6_000),
    ]).groups.find((group) => group.id === "saving");
    expect(saving).toMatchObject({ amount: 10_000, done: 10_000 });
  });

  it("還沒分配的月份改畫實際轉出與花掉的錢，加上多出來的等於收入", () => {
    const income = { ...transfer("pay", -50_000), title: "薪資" };
    const flow = flowOf({}, [
      { ...income, categoryId: "salary", category: "薪水" },
      transfer("home", 20_000),
      {
        ...transfer("shop", 1_500),
        title: "虛構商店",
        categoryId: "shopping",
        category: "購物",
      },
    ]);
    expect(flow.planned).toBe(false);
    expect(
      flow.groups.map(({ name, amount, done }) => [name, amount, done]),
    ).toEqual([
      ["固定開銷", 20_000, 20_000],
      ["個人消費", 1_500, 1_500],
      ["這個月多出來的", 28_500, 0],
    ]);
  });

  it("手機版每一道水流各有一列，列與列不重疊", () => {
    const { rows, height } = layoutFlowColumn(flowOf(amounts));
    // 收入、三個類別標題、七個用途，再加還沒分配。
    expect(rows).toHaveLength(12);
    rows.reduce((bottom, row) => {
      expect(row.y).toBeCloseTo(bottom);
      return row.y + row.height;
    }, 0);
    expect(rows.at(-1)!.y + rows.at(-1)!.height).toBeCloseTo(height);
  });

  it("沒有接上帳戶的人看不到花費，不能說上個月有留下", () => {
    const wife: BudgetPot = {
      ...emptyPot("wife", "daily", { name: "雜支" }),
      id: "wife",
      sortOrder: 9,
    };
    const carriedWith = (owner: BudgetAccount["owner"]) =>
      calculateBudget({
        month: "2027-02",
        today: "2027-01-16",
        pots: [wife],
        allocations: [{ potId: "wife", month: "2027-01", amount: 10_000 }],
        moves: [],
        assignments: new Map(),
        accounts: [{ ...accounts[0]!, owner }],
        items: [],
        rates: {},
        settings: DEFAULT_BUDGET_SETTINGS,
        access: DEFAULT_BUDGET_SETTINGS.access,
        ownerTabs: [
          { id: "me", name: "自己", kind: "personal", sortOrder: 0 },
          { id: "wife", name: "另一位", kind: "personal", sortOrder: 1 },
        ],
      }).wife.pots[0]!.carried;
    expect(carriedWith("me")).toBe(0);
    expect(carriedWith("wife")).toBe(10_000);
  });

  describe("用自己的帳戶先付家用", () => {
    const family: BudgetPot = {
      ...emptyPot("family", "daily", { name: "寶寶", keywords: ["托嬰"] }),
      id: "寶寶",
      sortOrder: 20,
    };
    const home: BudgetAccount = { ...account("home", "國泰"), owner: "family" };
    const daycare: ActivityItem = {
      ...transfer("daycare", 16_500),
      title: "虛構托嬰中心",
      categoryId: "other",
      category: "其他",
    };
    const result = (
      items: ActivityItem[],
      assigned: [string, string][],
      withHome: boolean,
    ) =>
      calculateBudget({
        month: "2027-01",
        today: "2027-01-20",
        pots: [...pots, family],
        allocations: Object.entries({ ...amounts, 薪水: 55_000 }).map(
          ([potId, amount]) => ({ potId, month: "2027-01", amount }),
        ),
        moves: [],
        assignments: new Map([["daycare", "寶寶"], ...assigned]),
        accounts: withHome ? [...accounts, home] : accounts,
        items,
        rates: {},
        settings: DEFAULT_BUDGET_SETTINGS,
        access: DEFAULT_BUDGET_SETTINGS.access,
        ownerTabs: [
          { id: "me", name: "自己", kind: "personal", sortOrder: 0 },
          { id: "family", name: "共用", kind: "shared", sortOrder: 1 },
        ],
      });
    const back = { date: "2027-01-18", title: "轉帳" };

    it("自己帳戶轉到共用分頁只算轉帳，不重複算成花費", () => {
      const { me, family: shared } = result(
        [transfer("home", 33_000), daycare],
        [],
        true,
      );
      expect(me.advanced).toBe(0);
      expect(
        shared.contributions.find((row) => row.owner === "me"),
      ).toMatchObject({
        transferred: 33_000,
        advanced: 0,
      });
    });

    it("帳戶之間轉回來也不算收入或花費", () => {
      const paidBack: ActivityItem[] = [
        {
          ...transfer("out", 16_500),
          ...back,
          accountId: "home",
          excludedFromCalculation: true,
        },
        {
          ...transfer("in", -16_500),
          ...back,
          excludedFromCalculation: true,
        },
      ];
      const { me, family: shared } = result(
        [transfer("home", 33_000), daycare, ...paidBack],
        [],
        true,
      );
      expect(me.income.other).toBe(0);
      expect(shared.pots.find((row) => row.pot.id === "寶寶")?.used).toBe(
        16_500,
      );
    });
  });

  describe("發薪前的分配地圖", () => {
    const shared: [string, BudgetPot["bucket"], number, Partial<BudgetPot>][] =
      [
        ["津貼", "income", 5_000, {}],
        ["房租", "fixed", 4_000, {}],
        ["日用", "daily", 12_000, {}],
        ["外食", "daily", 9_000, {}],
        ["存錢", "saving", 13_000, { toAccountId: "invest" }],
      ];
    const familyPots = shared.map(([name, bucket, , patch], index) => ({
      ...emptyPot("family", bucket, { name, ...patch }),
      id: `f-${name}`,
      sortOrder: 30 + index,
    }));
    const invest: BudgetAccount = {
      ...account("invest", "虛構銀行 1111"),
      owner: "family",
    };
    const plan = (items: ActivityItem[] = [], extra = {}) =>
      calculateBudget({
        month: "2027-01",
        today: "2027-01-07",
        pots: [...pots, ...familyPots],
        allocations: [
          ...Object.entries({ ...amounts, ...extra }),
          ...shared.map(([name, , amount]) => [`f-${name}`, amount] as const),
        ].map(([potId, amount]) => ({ potId, month: "2027-01", amount })),
        moves: [],
        assignments: new Map(),
        accounts: [...accounts, invest],
        items,
        rates: {},
        settings: DEFAULT_BUDGET_SETTINGS,
        access: DEFAULT_BUDGET_SETTINGS.access,
        ownerTabs: [
          { id: "me", name: "自己", kind: "personal", sortOrder: 0 },
          { id: "family", name: "共用", kind: "shared", sortOrder: 1 },
        ],
      });
    const groups = (flow: ReturnType<typeof buildPlanFlow>) =>
      flow.groups.map(({ name, amount }) => [name, amount]);

    it("依轉到哪個帳戶分組，轉過或花掉都不會變", () => {
      const before = buildPlanFlow(plan().me, accounts);
      expect(groups(before)).toEqual([
        ["國泰", 33_000],
        ["郵局", 12_000],
        ["留在薪轉", 7_000],
        ["爸媽", 3_000],
        ["還沒分配", 17_000],
      ]);
      const after = plan([transfer("a", 33_000)]).me;
      expect(buildPlanFlow(after, accounts)).toEqual(before);
    });

    it("家庭從大家放進來的錢開始，留著的分成固定和日常", () => {
      const flow = buildPlanFlow(
        plan().family,
        [...accounts, invest],
        "國泰 9999",
      );
      expect(flow.hub).toBe("國泰 9999");
      expect(flow.sources.map(({ name, amount }) => [name, amount])).toEqual([
        ["我放進來", 33_000],
        ["津貼", 5_000],
      ]);
      expect(groups(flow)).toEqual([
        ["國泰・日常", 21_000],
        ["虛構 1111", 13_000],
        ["國泰・固定", 4_000],
      ]);
      expect(flow.shortfall).toBe(0);
    });

    it("分配比收入多時標出差額；沒有登記收入時不說不夠", () => {
      expect(
        buildPlanFlow(plan([], { 薪水: 50_000 }).me, accounts),
      ).toMatchObject({ shortfall: 5_000 });
      expect(buildPlanFlow(plan([], { 薪水: 0 }).me, accounts)).toMatchObject({
        shortfall: 0,
        total: 55_000,
      });
    });
  });

  it("分配超過收入時標出差額", () => {
    expect(flowOf({ 薪水: 1_000, 餐飲: 1_500 }).shortfall).toBe(500);
  });
});
