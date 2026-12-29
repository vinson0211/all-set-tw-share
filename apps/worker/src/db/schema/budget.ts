import type {
  BudgetBucket,
  BudgetCardBill,
  BudgetCharge,
  BudgetOwner,
} from "@taiwan-fin-hub/shared";
import {
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

// SQL migrations remain authoritative for schema shape and constraints.

export const budgetOwners = sqliteTable("budget_owners", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").$type<"personal" | "shared">().notNull(),
  sortOrder: integer("sort_order").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const budgetPots = sqliteTable("budget_pots", {
  id: text("id").primaryKey(),
  owner: text("owner").$type<BudgetOwner>().notNull(),
  bucket: text("bucket").$type<BudgetBucket>().notNull(),
  name: text("name").notNull(),
  accountId: text("account_id"),
  toAccountId: text("to_account_id"),
  toLabel: text("to_label"),
  dayOfMonth: integer("day_of_month"),
  target: integer("target"),
  categoryIds: text("category_ids", { mode: "json" })
    .$type<string[]>()
    .notNull(),
  keywords: text("keywords", { mode: "json" }).$type<string[]>().notNull(),
  sortOrder: integer("sort_order").notNull(),
  charges: text("charges", { mode: "json" }).$type<BudgetCharge[]>().notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const budgetAllocations = sqliteTable(
  "budget_allocations",
  {
    potId: text("pot_id").notNull(),
    month: text("month").notNull(),
    amount: integer("amount").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.potId, table.month] })],
);

export const budgetMoves = sqliteTable("budget_moves", {
  id: text("id").primaryKey(),
  month: text("month").notNull(),
  fromPotId: text("from_pot_id"),
  fromOwner: text("from_owner").$type<BudgetOwner>(),
  toPotId: text("to_pot_id").notNull(),
  amount: integer("amount").notNull(),
  createdAt: text("created_at").notNull(),
});

export const budgetAssignments = sqliteTable("budget_assignments", {
  transactionId: text("transaction_id").primaryKey(),
  potId: text("pot_id"),
  updatedAt: text("updated_at").notNull(),
});

export const budgetAccounts = sqliteTable("budget_accounts", {
  accountId: text("account_id").primaryKey(),
  owner: text("owner").$type<BudgetOwner>().notNull(),
  purpose: text("purpose"),
  updatedAt: text("updated_at").notNull(),
});

export const budgetCards = sqliteTable("budget_cards", {
  id: text("id").primaryKey(),
  owner: text("owner").$type<BudgetOwner>().notNull(),
  name: text("name").notNull(),
  accountId: text("account_id"),
  last4: text("last4"),
  bill: text("bill", { mode: "json" }).$type<BudgetCardBill>(),
  image: text("image"),
  sortOrder: integer("sort_order").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  color: text("color"),
});

export const budgetSettings = sqliteTable("budget_settings", {
  id: integer("id").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const budgetAlerts = sqliteTable(
  "budget_alerts",
  {
    potId: text("pot_id").notNull(),
    month: text("month").notNull(),
    level: text("level").$type<"low" | "empty">().notNull(),
    sentAt: text("sent_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.potId, table.month, table.level] })],
);
