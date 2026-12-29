import {
  activityAmountTwd,
  activityDateKey,
  activityFlowTotalTwd,
  budgetPace,
  dayMovement,
  buildChecklist,
  investmentPerformance,
  potProgress,
  shiftBudgetMonth,
  spendingKind,
  taipeiDateKey,
  type ActivityItem,
  type BudgetOwnerMonth,
  type BudgetResponse,
  type WidgetActivity,
  type WidgetBudget,
  type WidgetInvestments,
  type WidgetResponse,
  type WidgetUpcoming,
} from "@taiwan-fin-hub/shared";
import { getBudgets } from "../budget/service";
import { getInvestmentPage } from "../investments/service";
import { findLastSyncedAt } from "./repository";

/** 小工具放得下的筆數。 */
const MAX_ROWS = 6;
const MAX_UPCOMING = 8;
const MAX_ACTIVITY = 6;
const MAX_HOLDINGS = 8;
/** 個人持股很少超過這個數量。 */
const HOLDINGS_LIMIT = 200;
/** 只列一個月內的扣款。 */
const UPCOMING_DAYS = 31;

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** 與預算頁「水位」最上面的數字相同；這個月沒分配時拿下個月的金額來比。 */
export function summarizeBudget(
  data: BudgetOwnerMonth | null,
  next: BudgetOwnerMonth | null,
  { today, warnPercent }: { today: string; warnPercent: number },
): WidgetBudget | null {
  if (!data) return null;
  const daily = data.pots.filter((row) => row.pot.bucket === "daily");
  const referenced =
    !data.planned && daily.length > 0 && !!next?.planned && next.dailyReady > 0;
  const ready = data.planned
    ? data.dailyReady
    : referenced
      ? next.dailyReady
      : 0;
  const spent = data.dailyUsed + data.unsortedSpend;
  const left = data.planned
    ? data.dailyLeft
    : referenced
      ? ready - spent
      : null;

  const kinds = new Map<string, number>();
  const only = daily.length === 1 ? daily[0]! : undefined;
  for (const entry of only?.entries ?? [])
    kinds.set(
      spendingKind(entry),
      (kinds.get(spendingKind(entry)) ?? 0) + entry.amount,
    );
  const rows: WidgetBudget["rows"] = only
    ? [...kinds].map(([name, amount]) => ({
        name,
        spent: amount,
        left: null,
        ready: 0,
      }))
    : daily.map((row) => ({
        name: row.pot.name,
        spent: row.used,
        left: data.planned ? row.remaining : null,
        ready: data.planned ? row.ready : 0,
      }));
  if (data.unsortedSpend >= 1)
    rows.push({
      name: "還沒歸類",
      spent: data.unsortedSpend,
      left: null,
      ready: 0,
    });
  const planned = data.planned && !only;
  return {
    left,
    ready,
    spent,
    perDay: left === null ? null : budgetPace(ready, left, today).perDay,
    low: left !== null && spent > 0 && left * 100 < ready * warnPercent,
    referenceMonth: referenced ? shiftBudgetMonth(today.slice(0, 7), 1) : null,
    rows: rows
      .filter((row) => Math.round(row.spent) > 0 || row.ready > 0)
      .sort((a, b) => (planned ? b.ready - a.ready : b.spent - a.spent))
      .slice(0, MAX_ROWS),
  };
}

/** 看得到的分頁接下來要扣、要轉的錢與卡費，由近到遠；從別的帳戶扣的不列。 */
export function listUpcoming(
  budgets: BudgetResponse[],
  usdRate: number | null,
): WidgetUpcoming[] {
  const { today } = budgets[0]!;
  const until = addDays(today, UPCOMING_DAYS);
  const found = new Map<string, WidgetUpcoming>();
  const add = (row: WidgetUpcoming) => {
    if (row.date > until || (row.date < today && !row.late)) return;
    const key = `${row.owner}|${row.name}|${row.date}`;
    if (!found.has(key)) found.set(key, row);
  };
  const owners = budgets[0]!.tabs.map((tab) => tab.id);
  for (const { month, owners: months } of budgets)
    for (const owner of owners) {
      const data = months[owner];
      if (!data) continue;
      const blocks = buildChecklist(data.pots, {
        month,
        today,
        connected: data.visible,
        usdRate,
      });
      for (const line of blocks.flatMap((block) => block.lines))
        if (!line.done && !line.outside && line.date)
          add({
            name: line.name,
            date: line.date,
            amount: line.amount,
            owner,
            kind: "charge",
            // 這個月沒有分配時，不確定原本要不要付，不說過期。
            late: line.late && data.planned,
          });
      const listed = new Set(
        blocks.flatMap((block) => block.rows.map((row) => row.pot.id)),
      );
      for (const row of data.pots) {
        if (row.pot.bucket === "income" || listed.has(row.pot.id)) continue;
        const progress = potProgress(row, {
          planned: data.planned,
          month,
          today,
        });
        if (
          progress.moves &&
          !progress.done &&
          progress.due.startsWith(month) &&
          progress.amount > 0
        )
          add({
            name: row.pot.name,
            date: progress.due,
            amount: progress.amount,
            owner,
            kind: "transfer",
            late: progress.late && data.visible,
          });
      }
    }
  const { accounts, cards, tabs } = budgets[0]!;
  const visible = new Set(tabs.map((tab) => tab.id));
  for (const account of accounts)
    if (
      visible.has(account.owner ?? "me") &&
      account.accountType === "credit" &&
      account.currency === "TWD" &&
      Math.round(account.balance ?? 0) < 0 &&
      account.paymentDueDate
    )
      add({
        name: `${account.name.replace(/\s*信用卡$/, "")}卡費`,
        date: account.paymentDueDate,
        amount: -account.balance!,
        owner: account.owner ?? "me",
        kind: "card",
        late: false,
      });
  for (const card of cards)
    if (
      visible.has(card.owner ?? "me") &&
      card.bill &&
      // 只有明細、沒有餘額的帳戶是另外匯入的，帳單仍用自己填的。
      accounts.find((account) => account.id === card.accountId)?.balance == null
    )
      add({
        name: `${card.name}卡費`,
        date: card.bill.dueDate,
        amount:
          card.bill.currency === "TWD"
            ? card.bill.amount
            : usdRate && card.bill.amount * usdRate,
        owner: card.owner ?? "me",
        kind: "card",
        late: false,
      });
  return [...found.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, MAX_UPCOMING);
}

/** 算進收支的最近幾筆，新的在前。 */
export function listRecent(
  items: ActivityItem[],
  rates: Readonly<Record<string, number>>,
  today: string,
): WidgetActivity[] {
  return items
    .filter(
      (item) =>
        item.source !== "investment" &&
        !item.excludedFromCalculation &&
        activityDateKey(item) <= today,
    )
    .flatMap((item) => {
      const amount = activityAmountTwd(item, rates);
      if (!amount) return [];
      return [
        {
          date: activityDateKey(item),
          title: item.merchant ?? item.title,
          account: [
            item.institutionName,
            item.source === "card" ? "信用卡" : item.accountLast4,
          ]
            .filter(Boolean)
            .join(" "),
          category: item.category,
          amount,
        },
      ];
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_ACTIVITY);
}

/** 證券持股；加密貨幣不算。小工具不顯示市值。 */
export function summarizeInvestments(
  all: Awaited<ReturnType<typeof getInvestmentPage>>["positions"],
  rates: Readonly<Record<string, number>>,
): WidgetInvestments | null {
  const rows = all.filter(
    (row) => row.assetType !== "crypto" && (row.marketValue ?? 0) > 0,
  );
  if (rows.length === 0) return null;
  const total = investmentPerformance(rows, rates);
  return {
    asOf: rows
      .map((row) => row.asOfDate.slice(0, 10))
      .reduce((latest, date) => (date > latest ? date : latest)),
    day: dayMovement(rows),
    performance: total && {
      pnl: total.pnl,
      percent: total.percent,
      counted: total.counted,
      total: total.total,
      estimated: total.estimated,
    },
    holdings: rows
      .flatMap((row) => {
        const own = investmentPerformance([row], rates);
        return own ? [{ row, own }] : [];
      })
      .sort((a, b) => b.own.cost + b.own.pnl - (a.own.cost + a.own.pnl))
      .slice(0, MAX_HOLDINGS)
      .map(({ row, own }) => ({
        name: row.name,
        pnl: own.pnl,
        percent: own.percent,
        estimated: own.estimated,
      })),
  };
}

export async function getWidget(
  db: D1Database,
  email: string | undefined,
  now = new Date(),
): Promise<WidgetResponse> {
  const today = taipeiDateKey(now);
  const month = today.slice(0, 7);
  const [{ budgets, items, rates }, syncedAt, held] = await Promise.all([
    getBudgets(db, [month, shiftBudgetMonth(month, 1)], email, now),
    findLastSyncedAt(db),
    getInvestmentPage(db, HOLDINGS_LIMIT),
  ]);
  const [current, next] = budgets as [BudgetResponse, BudgetResponse];
  const { warnPercent } = current.settings;
  const tabs = current.tabs.filter((tab) => current.owners[tab.id]);
  const summary = (owner: string) =>
    summarizeBudget(current.owners[owner] ?? null, next.owners[owner] ?? null, {
      today,
      warnPercent,
    });
  const spentOn = (prefix: string) =>
    activityFlowTotalTwd(
      items.filter((item) => activityDateKey(item).startsWith(prefix)),
      "expense",
      rates,
    );
  const monthEnd = addDays(`${shiftBudgetMonth(month, 1)}-01`, -1);
  return {
    today,
    daysLeft: Number(monthEnd.slice(8)) - Number(today.slice(8)) + 1,
    syncedAt,
    defaultOwner: tabs[0]?.id ?? "me",
    tabs: tabs.map((tab) => ({ id: tab.id, name: tab.name })),
    budgets: Object.fromEntries(tabs.map((tab) => [tab.id, summary(tab.id)])),
    upcoming: listUpcoming(budgets, rates.USD ?? null),
    spending: { today: spentOn(today), month: spentOn(month) },
    activity: listRecent(items, rates, today),
    investments: summarizeInvestments(held.positions, rates),
  };
}
