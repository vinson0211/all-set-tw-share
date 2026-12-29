import {
  brokerRef,
  budgetAccounts,
  createDrizzle,
  trackedOnlyAssets,
} from "../../db";
import { and, eq, ne } from "drizzle-orm";
import type { BudgetOwner, TrackedOnlyTarget } from "@taiwan-fin-hub/shared";

function reference(target: TrackedOnlyTarget) {
  return target.kind === "bank"
    ? target.accountId
    : brokerRef(target.brokerNo, target.brokerAccount);
}

/** 回傳可與其他寫入放進同一個 D1 batch 的 statements。 */
export function trackedOnlyStatements(
  db: D1Database,
  targets: TrackedOnlyTarget[],
  trackedOnly: boolean,
  now: string,
  /** 券商帳戶是哪位家人的。 */
  owner: BudgetOwner | null = null,
) {
  const database = createDrizzle(db);
  return targets.map((target) => {
    const row = { kind: target.kind, ref: reference(target) };
    const query = trackedOnly
      ? database
          .insert(trackedOnlyAssets)
          .values({ ...row, owner, createdAt: now })
          .onConflictDoUpdate({
            target: [trackedOnlyAssets.kind, trackedOnlyAssets.ref],
            set: { owner },
          })
          .toSQL()
      : database
          .delete(trackedOnlyAssets)
          .where(
            and(
              eq(trackedOnlyAssets.kind, row.kind),
              eq(trackedOnlyAssets.ref, row.ref),
            ),
          )
          .toSQL();
    return db.prepare(query.sql).bind(...query.params);
  });
}

/** 銀行帳戶是誰的記在預算設定；改成不計入時，不再屬於任何家人的分頁。 */
export function bankOwnerStatements(
  db: D1Database,
  accountIds: string[],
  owner: BudgetOwner | null,
  now: string,
) {
  const database = createDrizzle(db);
  return accountIds.map((accountId) => {
    const query = owner
      ? database
          .insert(budgetAccounts)
          .values({ accountId, owner, updatedAt: now })
          .onConflictDoUpdate({
            target: budgetAccounts.accountId,
            set: { owner, updatedAt: now },
          })
          .toSQL()
      : database
          .delete(budgetAccounts)
          .where(
            and(
              eq(budgetAccounts.accountId, accountId),
              ne(budgetAccounts.owner, "me"),
            ),
          )
          .toSQL();
    return db.prepare(query.sql).bind(...query.params);
  });
}
