import type { AssetOwnerInput, TrackedOnlyInput } from "@taiwan-fin-hub/shared";
import { bankDepositHistoryRebuildStatements } from "../net-worth/service";
import { bankOwnerStatements, trackedOnlyStatements } from "./repository";

/** 存款走勢是寫入時的合計，標記改變時在同一個 batch 重算全部日期。 */
export async function setTrackedOnly(db: D1Database, input: TrackedOnlyInput) {
  const now = new Date().toISOString();
  await db.batch([
    ...trackedOnlyStatements(db, input.targets, input.trackedOnly, now),
    ...(input.targets.some((target) => target.kind === "bank")
      ? bankDepositHistoryRebuildStatements(db, "", now)
      : []),
  ]);
}

/** 設定帳戶是哪個分頁的。分享版的資產都算進使用者自己的資產。 */
export async function setAssetOwner(db: D1Database, input: AssetOwnerInput) {
  const now = new Date().toISOString();
  const { owner } = input;
  const banks = input.targets.filter((target) => target.kind === "bank");
  const brokers = input.targets.filter((target) => target.kind === "broker");
  await db.batch([
    ...trackedOnlyStatements(db, banks, false, now),
    ...bankOwnerStatements(
      db,
      banks.map((target) => target.accountId),
      owner,
      now,
    ),
    ...trackedOnlyStatements(
      db,
      brokers,
      owner !== "me",
      now,
      owner === "me" ? null : owner,
    ),
    ...(banks.length ? bankDepositHistoryRebuildStatements(db, "", now) : []),
  ]);
}
