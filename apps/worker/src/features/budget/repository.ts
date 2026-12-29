import type {
  BudgetAccountInput,
  BudgetCard,
  BudgetCardInput,
  BudgetMoveInput,
  BudgetPlanInput,
  BudgetPotInput,
  BudgetSettings,
} from "@taiwan-fin-hub/shared";
import { and, asc, eq, inArray, max, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import {
  budgetAccounts,
  budgetAlerts,
  budgetAllocations,
  budgetAssignments,
  budgetCards,
  budgetMoves,
  budgetOwners,
  budgetPots,
  budgetSettings,
  createDrizzle,
} from "../../db";

const potColumns = {
  id: budgetPots.id,
  owner: budgetPots.owner,
  bucket: budgetPots.bucket,
  name: budgetPots.name,
  accountId: budgetPots.accountId,
  toAccountId: budgetPots.toAccountId,
  toLabel: budgetPots.toLabel,
  dayOfMonth: budgetPots.dayOfMonth,
  target: budgetPots.target,
  categoryIds: budgetPots.categoryIds,
  keywords: budgetPots.keywords,
  charges: budgetPots.charges,
  sortOrder: budgetPots.sortOrder,
};

export function listOwnerTabs(db: D1Database) {
  return createDrizzle(db)
    .select({
      id: budgetOwners.id,
      name: budgetOwners.name,
      kind: budgetOwners.kind,
      sortOrder: budgetOwners.sortOrder,
    })
    .from(budgetOwners)
    .orderBy(asc(budgetOwners.sortOrder), asc(budgetOwners.createdAt))
    .all();
}

export async function insertOwnerTab(
  db: D1Database,
  tab: { id: string; name: string; kind: "personal" | "shared" },
  now: string,
) {
  const database = createDrizzle(db);
  const last = await database
    .select({ sortOrder: max(budgetOwners.sortOrder) })
    .from(budgetOwners)
    .get();
  await database
    .insert(budgetOwners)
    .values({
      ...tab,
      sortOrder: (last?.sortOrder ?? -1) + 1,
      createdAt: now,
      updatedAt: now,
    })
    .run();
}

export async function renameOwnerTab(
  db: D1Database,
  id: string,
  name: string,
  now: string,
) {
  const result = await createDrizzle(db)
    .update(budgetOwners)
    .set({ name, updatedAt: now })
    .where(eq(budgetOwners.id, id))
    .run();
  return result.meta.changes > 0;
}

/** 一次讀出計算所需的全部預算設定。 */
export async function loadBudgetState(db: D1Database) {
  const database = createDrizzle(db);
  const [pots, allocations, moves, assignments, accounts] =
    await database.batch([
      database
        .select(potColumns)
        .from(budgetPots)
        .orderBy(asc(budgetPots.sortOrder), asc(budgetPots.createdAt)),
      database
        .select({
          potId: budgetAllocations.potId,
          month: budgetAllocations.month,
          amount: budgetAllocations.amount,
        })
        .from(budgetAllocations),
      database
        .select({
          id: budgetMoves.id,
          month: budgetMoves.month,
          fromPotId: budgetMoves.fromPotId,
          fromOwner: budgetMoves.fromOwner,
          toPotId: budgetMoves.toPotId,
          amount: budgetMoves.amount,
        })
        .from(budgetMoves)
        .orderBy(asc(budgetMoves.createdAt)),
      database
        .select({
          transactionId: budgetAssignments.transactionId,
          potId: budgetAssignments.potId,
        })
        .from(budgetAssignments),
      database
        .select({
          accountId: budgetAccounts.accountId,
          owner: budgetAccounts.owner,
          purpose: budgetAccounts.purpose,
        })
        .from(budgetAccounts),
    ]);
  return { pots, allocations, moves, assignments, accounts };
}

/** 卡面圖片不一起讀出，只回傳有沒有圖片。 */
export function listCards(db: D1Database): Promise<BudgetCard[]> {
  return createDrizzle(db)
    .select({
      id: budgetCards.id,
      owner: budgetCards.owner,
      name: budgetCards.name,
      accountId: budgetCards.accountId,
      last4: budgetCards.last4,
      bill: budgetCards.bill,
      color: budgetCards.color,
      imageVersion: sql<
        string | null
      >`CASE WHEN ${budgetCards.image} IS NULL THEN NULL ELSE ${budgetCards.updatedAt} END`,
    })
    .from(budgetCards)
    .orderBy(asc(budgetCards.sortOrder), asc(budgetCards.createdAt))
    .all();
}

export function findCard(db: D1Database, id: string) {
  return createDrizzle(db)
    .select({ owner: budgetCards.owner, image: budgetCards.image })
    .from(budgetCards)
    .where(eq(budgetCards.id, id))
    .get();
}

export async function insertCard(
  db: D1Database,
  { image, ...card }: BudgetCardInput,
  now: string,
) {
  const id = crypto.randomUUID();
  await createDrizzle(db)
    .insert(budgetCards)
    .values({
      ...card,
      id,
      image: image ?? null,
      sortOrder: sql`(SELECT COALESCE(MAX(sort_order), 0) + 1 FROM budget_cards)`,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return id;
}

export async function updateCard(
  db: D1Database,
  id: string,
  card: BudgetCardInput,
  now: string,
) {
  // image 是 undefined 時 Drizzle 不會更新該欄位，沿用原圖。
  await createDrizzle(db)
    .update(budgetCards)
    .set({ ...card, updatedAt: now })
    .where(eq(budgetCards.id, id))
    .run();
}

export async function deleteCard(db: D1Database, id: string) {
  await createDrizzle(db)
    .delete(budgetCards)
    .where(eq(budgetCards.id, id))
    .run();
}

export async function readBudgetSettings(db: D1Database) {
  const row = await createDrizzle(db)
    .select({ value: budgetSettings.value })
    .from(budgetSettings)
    .where(eq(budgetSettings.id, 1))
    .get();
  return row ? (JSON.parse(row.value) as Partial<BudgetSettings>) : {};
}

export async function writeBudgetSettings(
  db: D1Database,
  settings: BudgetSettings,
  now: string,
) {
  const row = { value: JSON.stringify(settings), updatedAt: now };
  await createDrizzle(db)
    .insert(budgetSettings)
    .values({ id: 1, ...row })
    .onConflictDoUpdate({ target: budgetSettings.id, set: row })
    .run();
}

/** 查詢項目屬於哪個分頁，用於檢查權限；不存在的項目不在結果中。 */
export async function findPotOwners(db: D1Database, ids: string[]) {
  const rows = await createDrizzle(db)
    .select({ id: budgetPots.id, owner: budgetPots.owner })
    .from(budgetPots)
    .where(inArray(budgetPots.id, ids))
    .all();
  return new Map(rows.map((row) => [row.id, row.owner]));
}

export async function findPotBuckets(db: D1Database, ids: string[]) {
  return createDrizzle(db)
    .select({ bucket: budgetPots.bucket })
    .from(budgetPots)
    .where(inArray(budgetPots.id, ids))
    .all();
}

export async function insertPots(
  db: D1Database,
  pots: BudgetPotInput[],
  now: string,
) {
  const database = createDrizzle(db);
  const last = await database
    .select({ value: max(budgetPots.sortOrder) })
    .from(budgetPots)
    .get();
  const rows = pots.map((pot, index) => ({
    ...pot,
    id: crypto.randomUUID(),
    sortOrder: (last?.value ?? 0) + index + 1,
    createdAt: now,
    updatedAt: now,
  }));
  const [first, ...rest] = rows.map((row) =>
    database.insert(budgetPots).values(row),
  );
  if (first) await database.batch([first, ...rest]);
  return rows.map((row) => row.id);
}

export async function updatePot(
  db: D1Database,
  id: string,
  pot: BudgetPotInput,
  now: string,
) {
  await createDrizzle(db)
    .update(budgetPots)
    .set({ ...pot, updatedAt: now })
    .where(eq(budgetPots.id, id))
    .run();
}

/** D1 預設啟用外鍵，分配、調撥與逐筆指定由 ON DELETE CASCADE 一併刪除。 */
export async function deletePot(db: D1Database, id: string) {
  await createDrizzle(db).delete(budgetPots).where(eq(budgetPots.id, id)).run();
}

export async function savePlan(
  db: D1Database,
  plan: BudgetPlanInput,
  now: string,
) {
  const database = createDrizzle(db);
  const [first, ...rest] = plan.amounts.map(({ potId, amount }) =>
    database
      .insert(budgetAllocations)
      .values({ potId, month: plan.month, amount, updatedAt: now })
      .onConflictDoUpdate({
        target: [budgetAllocations.potId, budgetAllocations.month],
        set: { amount, updatedAt: now },
      }),
  );
  if (first) await database.batch([first, ...rest]);
}

export async function insertMove(
  db: D1Database,
  move: BudgetMoveInput,
  now: string,
) {
  const id = crypto.randomUUID();
  await createDrizzle(db)
    .insert(budgetMoves)
    .values({ id, ...move, createdAt: now })
    .run();
  return id;
}

export async function findMove(db: D1Database, id: string) {
  return createDrizzle(db)
    .select({
      fromPotId: budgetMoves.fromPotId,
      fromOwner: budgetMoves.fromOwner,
      toPotId: budgetMoves.toPotId,
    })
    .from(budgetMoves)
    .where(eq(budgetMoves.id, id))
    .get();
}

export async function deleteMove(db: D1Database, id: string) {
  await createDrizzle(db)
    .delete(budgetMoves)
    .where(eq(budgetMoves.id, id))
    .run();
}

export async function saveAssignment(
  db: D1Database,
  input: {
    transactionId: string;
    /** undefined 移除指定，null 不算進預算。 */
    potId: string | null | undefined;
    keyword?: string;
  },
  now: string,
) {
  const database = createDrizzle(db);
  const statement: BatchItem<"sqlite"> =
    input.potId === undefined
      ? database
          .delete(budgetAssignments)
          .where(eq(budgetAssignments.transactionId, input.transactionId))
      : database
          .insert(budgetAssignments)
          .values({
            transactionId: input.transactionId,
            potId: input.potId,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: budgetAssignments.transactionId,
            set: { potId: input.potId, updatedAt: now },
          });
  if (!input.potId || !input.keyword) {
    await database.batch([statement]);
    return;
  }
  // 同一個關鍵字只留在最後指定的項目，避免兩邊都符合。
  const without = sql<string>`(SELECT json_group_array(value) FROM json_each(${budgetPots.keywords}) WHERE value <> ${input.keyword})`;
  await database.batch([
    statement,
    database
      .update(budgetPots)
      .set({ keywords: without, updatedAt: now })
      .where(
        sql`EXISTS (SELECT 1 FROM json_each(${budgetPots.keywords}) WHERE value = ${input.keyword})`,
      ),
    database
      .update(budgetPots)
      .set({
        keywords: sql`json_insert(${budgetPots.keywords}, '$[#]', ${input.keyword})`,
        updatedAt: now,
      })
      .where(eq(budgetPots.id, input.potId)),
  ]);
}

export async function saveAccounts(
  db: D1Database,
  accounts: BudgetAccountInput[],
  now: string,
) {
  const database = createDrizzle(db);
  const [first, ...rest] = accounts.map(
    ({ accountId, owner, purpose }): BatchItem<"sqlite"> =>
      owner === null
        ? database
            .delete(budgetAccounts)
            .where(eq(budgetAccounts.accountId, accountId))
        : database
            .insert(budgetAccounts)
            .values({ accountId, owner, purpose, updatedAt: now })
            .onConflictDoUpdate({
              target: budgetAccounts.accountId,
              set: { owner, purpose, updatedAt: now },
            }),
  );
  if (first) await database.batch([first, ...rest]);
}

export async function findAccountOwners(db: D1Database, ids: string[]) {
  const rows = await createDrizzle(db)
    .select({ id: budgetAccounts.accountId, owner: budgetAccounts.owner })
    .from(budgetAccounts)
    .where(inArray(budgetAccounts.accountId, ids))
    .all();
  return new Map(rows.map((row) => [row.id, row.owner]));
}

/** 只有第一次寫入成功的警示才需要送出。 */
export async function claimAlert(
  db: D1Database,
  alert: { potId: string; month: string; level: "low" | "empty" },
  now: string,
) {
  const result = await createDrizzle(db)
    .insert(budgetAlerts)
    .values({ ...alert, sentAt: now })
    .onConflictDoNothing()
    .run();
  return result.meta.changes > 0;
}

export async function releaseAlert(
  db: D1Database,
  alert: { potId: string; month: string; level: "low" | "empty" },
) {
  await createDrizzle(db)
    .delete(budgetAlerts)
    .where(
      and(
        eq(budgetAlerts.potId, alert.potId),
        eq(budgetAlerts.month, alert.month),
        eq(budgetAlerts.level, alert.level),
      ),
    )
    .run();
}
