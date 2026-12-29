import { sql } from "drizzle-orm";
import type { BudgetOwner } from "@taiwan-fin-hub/shared";
import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  unique,
  index,
  check,
} from "drizzle-orm/sqlite-core";

// SQL migrations remain authoritative for schema shape and constraints.

export const manualAssets = sqliteTable(
  "manual_assets",
  {
    id: text("id").notNull(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    note: text("note"),
    createdAt: text("created_at").notNull(),
    currency: text("currency")
      .notNull()
      .default(sql`'TWD'`),
    owner: text("owner")
      .$type<BudgetOwner>()
      .notNull()
      .default(sql`'me'`),
    bankCode: text("bank_code"),
    accountNumber: text("account_number"),
  },
  (table) => [primaryKey({ columns: [table.id] })],
);

export const netWorthHistory = sqliteTable(
  "net_worth_history",
  {
    id: text("id").notNull(),
    date: text("date").notNull(),
    netWorth: integer("net_worth").notNull(),
    assetType: text("asset_type")
      .notNull()
      .default(sql`'total'`),
    source: text("source").notNull(),
    snapshottedAt: text("snapshotted_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.id] }),
    index("idx_net_worth_history_page").on(
      sql`date DESC`,
      sql`source ASC`,
      sql`asset_type ASC`,
      sql`id ASC`,
    ),
    index("idx_net_worth_history_date").on(table.date),
    unique().on(table.source, table.assetType, table.date),
  ],
);

/** 只追蹤、不計入淨資產與收支的帳戶；`ref` 為銀行帳戶 ID 或 `brokerNo|brokerAccount`。 */
export const trackedOnlyAssets = sqliteTable(
  "tracked_only_assets",
  {
    kind: text("kind").$type<"bank" | "broker">().notNull(),
    ref: text("ref").notNull(),
    createdAt: text("created_at").notNull(),
    owner: text("owner").$type<BudgetOwner>(),
  },
  (table) => [
    primaryKey({ columns: [table.kind, table.ref] }),
    check("tracked_only_assets_kind_check", sql`kind IN ('bank', 'broker')`),
  ],
);
