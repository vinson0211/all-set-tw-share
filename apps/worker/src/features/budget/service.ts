import {
  activityDateKey,
  budgetLevel,
  calculateBudget,
  shiftBudgetMonth,
  taipeiDateKey,
  type BudgetAccountInput,
  type BudgetAssignmentInput,
  type BudgetCardInput,
  type BudgetMoveInput,
  type BudgetOwner,
  type BudgetOwnerMonth,
  type BudgetPlanInput,
  type BudgetPotInput,
  type BudgetResponse,
  type BudgetSettings,
  type BudgetSettingsInput,
} from "@taiwan-fin-hub/shared";
import { sanitizeDatabaseError } from "../../db";
import type { Env } from "../../platform/env";
import { getActivityItemsInRange } from "../activity/service";
import { getBankAccounts } from "../bank/service";
import { getExchangeRates } from "../exchange-rates/service";
import {
  isPushConfigured,
  sendPushNotification,
} from "../notifications/service";
import {
  claimAlert,
  deleteCard,
  deleteMove,
  deletePot,
  findAccountOwners,
  findCard,
  findMove,
  findPotBuckets,
  findPotOwners,
  insertCard,
  insertMove,
  insertPots,
  insertOwnerTab,
  listCards,
  listOwnerTabs,
  loadBudgetState,
  releaseAlert,
  saveAccounts,
  saveAssignment,
  savePlan,
  updateCard,
  updatePot,
  renameOwnerTab,
  writeBudgetSettings,
} from "./repository";
import {
  getBudgetSettings,
  resolveViewer as resolveViewerFromStore,
  type BudgetViewer,
} from "./viewer";

export class BudgetForbiddenError extends Error {}
export class BudgetPotNotFoundError extends Error {}
export class BudgetMoveError extends Error {}
export class BudgetCardNotFoundError extends Error {}

/** 平均花費要看前 3 個月，早於第一次分配的月份也需要讀取。 */
const AVERAGE_MONTHS = 3;

export async function resolveViewer(db: D1Database, email: string | undefined) {
  return resolveViewerFromStore(db, email);
}

export class BudgetOwnerError extends Error {}

async function requireOwner(db: D1Database, owner: string) {
  const tabs = await listOwnerTabs(db);
  if (!tabs.some((tab) => tab.id === owner))
    throw new BudgetOwnerError("找不到這個分頁。");
}

export async function createOwnerTab(
  db: D1Database,
  email: string | undefined,
  input: { name: string; kind: "personal" | "shared" },
) {
  const { viewer } = await resolveViewer(db, email);
  if (viewer !== "owner") throw new BudgetForbiddenError();
  const id = crypto.randomUUID();
  await insertOwnerTab(db, { id, ...input }, new Date().toISOString());
  return { id };
}

export async function changeOwnerTab(
  db: D1Database,
  email: string | undefined,
  id: string,
  name: string,
) {
  const { viewer } = await resolveViewer(db, email);
  if (viewer !== "owner") throw new BudgetForbiddenError();
  if (!(await renameOwnerTab(db, id, name, new Date().toISOString())))
    throw new BudgetOwnerError("找不到這個分頁。");
}

export async function getBudget(
  db: D1Database,
  month: string,
  email: string | undefined,
  now = new Date(),
): Promise<BudgetResponse> {
  const { budgets } = await getBudgets(db, [month], email, now);
  return budgets[0]!;
}

/** 一次算好幾個月；資料只讀一次。months 由早到晚。 */
export async function getBudgets(
  db: D1Database,
  months: string[],
  email: string | undefined,
  now = new Date(),
) {
  const { settings, viewer, access, tabs } = await resolveViewer(db, email);
  const today = taipeiDateKey(now);
  const [state, cards, bankAccounts, exchangeRates] = await Promise.all([
    loadBudgetState(db),
    listCards(db),
    getBankAccounts(db),
    getExchangeRates(db),
  ]);
  const firstMonth = months[0]!;
  const earliest = state.allocations.reduce(
    (first, row) => (row.month < first ? row.month : first),
    firstMonth,
  );
  const thisMonth = today.slice(0, 7);
  const averageStart = shiftBudgetMonth(
    firstMonth > thisMonth ? thisMonth : firstMonth,
    -AVERAGE_MONTHS,
  );
  const from = earliest < averageStart ? earliest : averageStart;
  const items = await getActivityItemsInRange(db, {
    from: `${from}-01`,
    to: `${shiftBudgetMonth(months.at(-1)!, 1)}-01`,
  });
  const saved = new Map(state.accounts.map((row) => [row.accountId, row]));
  const accounts = bankAccounts.map((account) => ({
    id: account.id,
    name: [
      account.institutionName,
      account.accountType === "credit" ? "信用卡" : account.accountLast4,
    ]
      .filter(Boolean)
      .join(" "),
    accountType: account.accountType ?? null,
    balance: account.balance ?? null,
    paymentDueDate:
      account.accountType === "credit"
        ? (account.paymentDueDate?.slice(0, 10) ?? null)
        : null,
    currency: account.currency,
    owner: saved.get(account.id)?.owner ?? null,
    purpose: saved.get(account.id)?.purpose ?? null,
  }));
  const rates: Record<string, number> = Object.fromEntries(
    exchangeRates.map((row) => [row.currency, row.rateTwd]),
  );
  const visible = (owner: BudgetOwner | null) =>
    owner === null ? viewer === "owner" : access[owner] !== "none";
  const visiblePots = new Set(
    state.pots.filter((pot) => visible(pot.owner)).map((pot) => pot.id),
  );
  const budgets = months.map((month): BudgetResponse => {
    const end = `${shiftBudgetMonth(month, 1)}-01`;
    const owners = calculateBudget({
      month,
      today,
      pots: state.pots,
      allocations: state.allocations,
      moves: state.moves,
      assignments: new Map(
        state.assignments.map((row) => [row.transactionId, row.potId]),
      ),
      accounts,
      items: items.filter((item) => activityDateKey(item) < end),
      rates,
      settings,
      access,
      ownerTabs: tabs,
    });
    return {
      month,
      today,
      viewer,
      settings,
      accounts: accounts.filter((account) => visible(account.owner)),
      cards: cards.filter((card) => visible(card.owner)),
      moves: state.moves.filter(
        (move) =>
          move.month === month &&
          (move.fromPotId
            ? visiblePots.has(move.fromPotId)
            : visible(move.fromOwner)) &&
          visiblePots.has(move.toPotId),
      ),
      owners: Object.fromEntries(
        tabs.map((tab) => [tab.id, visible(tab.id) ? owners[tab.id] : null]),
      ) as BudgetResponse["owners"],
      tabs,
    };
  });
  return { budgets, items, rates };
}

async function requireEdit(
  db: D1Database,
  email: string | undefined,
  owners: Iterable<BudgetOwner>,
) {
  const { access } = await resolveViewer(db, email);
  for (const owner of owners)
    if (access[owner] !== "edit") throw new BudgetForbiddenError();
}

async function requirePots(
  db: D1Database,
  email: string | undefined,
  ids: string[],
) {
  const unique = [...new Set(ids)];
  const owners = await findPotOwners(db, unique);
  if (owners.size !== unique.length) throw new BudgetPotNotFoundError();
  await requireEdit(db, email, owners.values());
}

export async function createPots(
  db: D1Database,
  email: string | undefined,
  pots: BudgetPotInput[],
) {
  for (const pot of pots) await requireOwner(db, pot.owner);
  await requireEdit(
    db,
    email,
    pots.map((pot) => pot.owner),
  );
  return insertPots(db, pots, new Date().toISOString());
}

export async function changePot(
  db: D1Database,
  email: string | undefined,
  id: string,
  pot: BudgetPotInput,
) {
  await requirePots(db, email, [id]);
  await requireOwner(db, pot.owner);
  await requireEdit(db, email, [pot.owner]);
  await updatePot(db, id, pot, new Date().toISOString());
}

export async function removePot(
  db: D1Database,
  email: string | undefined,
  id: string,
) {
  await requirePots(db, email, [id]);
  await deletePot(db, id);
}

export async function changePlan(
  db: D1Database,
  email: string | undefined,
  plan: BudgetPlanInput,
) {
  await requirePots(
    db,
    email,
    plan.amounts.map((row) => row.potId),
  );
  await savePlan(db, plan, new Date().toISOString());
}

/** 調撥的兩端都要有編輯權限。 */
async function requireMoveEdit(
  db: D1Database,
  email: string | undefined,
  move: Pick<BudgetMoveInput, "fromPotId" | "fromOwner" | "toPotId">,
) {
  await requirePots(
    db,
    email,
    move.fromPotId ? [move.fromPotId, move.toPotId] : [move.toPotId],
  );
  if (move.fromOwner) await requireEdit(db, email, [move.fromOwner]);
}

export async function createMove(
  db: D1Database,
  email: string | undefined,
  move: BudgetMoveInput,
) {
  await requireMoveEdit(db, email, move);
  // 收入與轉給家庭的金額會隨調撥自動增減，不能直接調整。
  const ids = [move.fromPotId, move.toPotId].filter((id) => id !== null);
  const rows = await findPotBuckets(db, ids);
  if (rows.some((row) => row.bucket === "income" || row.bucket === "family"))
    throw new BudgetMoveError();
  return insertMove(db, move, new Date().toISOString());
}

export async function removeMove(
  db: D1Database,
  email: string | undefined,
  id: string,
) {
  const move = await findMove(db, id);
  if (!move) return;
  await requireMoveEdit(db, email, move);
  await deleteMove(db, id);
}

export async function changeAssignment(
  db: D1Database,
  email: string | undefined,
  input: BudgetAssignmentInput,
) {
  const { target } = input;
  if (typeof target === "object") await requirePots(db, email, [target.potId]);
  else await requireEdit(db, email, ["family"]);
  await saveAssignment(
    db,
    {
      transactionId: input.transactionId,
      potId:
        typeof target === "object"
          ? target.potId
          : target === "ignore"
            ? null
            : undefined,
      keyword: input.keyword,
    },
    new Date().toISOString(),
  );
}

export async function changeAccounts(
  db: D1Database,
  email: string | undefined,
  accounts: BudgetAccountInput[],
) {
  const current = await findAccountOwners(
    db,
    accounts.map((account) => account.accountId),
  );
  for (const account of accounts)
    if (account.owner) await requireOwner(db, account.owner);
  await requireEdit(db, email, [
    ...current.values(),
    ...accounts.flatMap((account) => (account.owner ? [account.owner] : [])),
  ]);
  await saveAccounts(db, accounts, new Date().toISOString());
}

export async function createCard(
  db: D1Database,
  email: string | undefined,
  card: BudgetCardInput,
) {
  await requireOwner(db, card.owner);
  await requireEdit(db, email, [card.owner]);
  return insertCard(db, card, new Date().toISOString());
}

export async function changeCard(
  db: D1Database,
  email: string | undefined,
  id: string,
  card: BudgetCardInput,
) {
  const current = await findCard(db, id);
  if (!current) throw new BudgetCardNotFoundError();
  await requireEdit(db, email, [current.owner, card.owner]);
  await updateCard(db, id, card, new Date().toISOString());
}

export async function removeCard(
  db: D1Database,
  email: string | undefined,
  id: string,
) {
  const current = await findCard(db, id);
  if (!current) return;
  await requireEdit(db, email, [current.owner]);
  await deleteCard(db, id);
}

/** 卡面圖片；看不到該分頁的人視同沒有圖片。 */
export async function getCardImage(
  db: D1Database,
  email: string | undefined,
  id: string,
) {
  const [{ access }, card] = await Promise.all([
    resolveViewer(db, email),
    findCard(db, id),
  ]);
  const match =
    card?.image && access[card.owner] !== "none"
      ? /^data:(image\/(?:webp|jpeg|png));base64,(.+)$/.exec(card.image)
      : null;
  if (!match) throw new BudgetCardNotFoundError();
  return {
    type: match[1]!,
    body: Uint8Array.from(atob(match[2]!), (char) => char.charCodeAt(0)),
  };
}

/** 老婆只能決定自己的分頁給不給看；其他設定由網站主人管理。 */
export async function changeSettings(
  db: D1Database,
  email: string | undefined,
  input: BudgetSettingsInput,
) {
  const { settings, viewer } = await resolveViewer(db, email);
  assertSettingsAllowed(settings, viewer, input);
  const next: BudgetSettings = {
    ...settings,
    ...input,
    access: { ...settings.access, ...input.access },
  };
  await writeBudgetSettings(db, next, new Date().toISOString());
}

function assertSettingsAllowed(
  settings: BudgetSettings,
  viewer: BudgetViewer,
  input: BudgetSettingsInput,
) {
  const partnerTab = settings.partnerOwnerId;
  const changed = Object.keys(input.access ?? {}).filter(
    (owner) => input.access && input.access[owner] !== settings.access[owner],
  );
  const allowed =
    viewer === "partner"
      ? Object.keys(input).every((key) => key === "access") &&
        changed.every((owner) => owner === partnerTab)
      : !settings.partnerEmail || !partnerTab || !changed.includes(partnerTab);
  if (!allowed) throw new BudgetForbiddenError();
}

const dailyAlertName = (owner: BudgetOwner) =>
  owner === "me" ? "日常花費" : "這個分頁的日常花費";

/**
 * 沒有分配的項目沒有水位可言；只提醒日常花費與超支的固定支出。
 * 日常分成好幾個籃子時，籃子只是記錄花在哪裡，合計才是上限，因此只看合計，記在第一個籃子名下。
 */
export function alertRows(data: BudgetOwnerMonth | null | undefined) {
  const planned = (data?.pots ?? []).filter((row) => row.allocated !== null);
  const daily = planned.filter((row) => row.pot.bucket === "daily");
  const fixed = planned.filter((row) => row.pot.bucket === "fixed");
  const rows = (daily.length > 1 ? fixed : [...daily, ...fixed]).map((row) => ({
    row: row as Parameters<typeof budgetLevel>[0],
    name: row.pot.name,
  }));
  if (data && daily.length > 1)
    rows.push({
      row: {
        pot: daily[0]!.pot,
        ready: data.dailyReady,
        remaining: data.dailyLeft,
        used: data.dailyUsed + data.unsortedSpend,
      },
      name: dailyAlertName(data.owner),
    });
  return rows;
}

/** 同步後檢查花費；每個項目每月每種狀態只通知一次，內容不含金額。 */
export async function safelySendBudgetAlerts(env: Env, now = new Date()) {
  try {
    const settings = await getBudgetSettings(env.DB);
    if (!settings.push || !isPushConfigured(env)) return;
    const month = taipeiDateKey(now).slice(0, 7);
    const budget = await getBudget(env.DB, month, undefined, now);
    const claimed: {
      potId: string;
      month: string;
      level: "low" | "empty";
      name: string;
    }[] = [];
    for (const tab of budget.tabs)
      for (const { row, name } of alertRows(budget.owners[tab.id])) {
        const level = budgetLevel(row, settings);
        if (level === "ok") continue;
        const alert = { potId: row.pot.id, month, level };
        if (await claimAlert(env.DB, alert, now.toISOString()))
          claimed.push({ ...alert, name });
      }
    if (claimed.length === 0) return;
    const names = (level: "low" | "empty") =>
      claimed
        .filter((alert) => alert.level === level)
        .map((alert) => alert.name)
        .join("、");
    try {
      await sendPushNotification(env, {
        title: names("empty") ? "有預算用完了" : "有預算快用完了",
        body: [
          names("empty") && `${names("empty")}已經用完或超過`,
          names("low") && `${names("low")}剩不到 ${settings.warnPercent}%`,
        ]
          .filter(Boolean)
          .join("，"),
        url: "/#/budget",
        tag: "budget-alert",
      });
    } catch (error) {
      for (const alert of claimed) await releaseAlert(env.DB, alert);
      throw error;
    }
  } catch (error) {
    const safeError = sanitizeDatabaseError(error);
    console.error(
      JSON.stringify({
        event: "budget_alert_failed",
        message:
          safeError instanceof Error ? safeError.message : String(safeError),
      }),
    );
  }
}
