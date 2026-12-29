import { sql } from "drizzle-orm";
import type {
  InsuranceBillingCycle,
  InsurancePayer,
  InsurancePolicyStatus,
  InsuranceRider,
} from "@taiwan-fin-hub/shared";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

// SQL migrations remain authoritative for schema shape and constraints.

export const insurancePolicies = sqliteTable(
  "insurance_policies",
  {
    id: text("id").primaryKey(),
    insurer: text("insurer").notNull(),
    policyName: text("policy_name").notNull(),
    policyNumberLast4: text("policy_number_last4"),
    insuredMember: text("insured_member").notNull(),
    policyholder: text("policyholder"),
    categoriesJson: text("categories_json", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    annualPremium: integer("annual_premium").notNull().default(0),
    billingCycle: text("billing_cycle")
      .$type<InsuranceBillingCycle>()
      .notNull()
      .default(sql`'annual'`),
    dueMonth: integer("due_month"),
    dueDay: integer("due_day"),
    paymentAccount: text("payment_account"),
    payer: text("payer")
      .$type<InsurancePayer>()
      .notNull()
      .default(sql`'me'`),
    status: text("status")
      .$type<InsurancePolicyStatus>()
      .notNull()
      .default(sql`'active'`),
    effectiveDate: text("effective_date"),
    maturityDate: text("maturity_date"),
    coverageSummary: text("coverage_summary"),
    ridersJson: text("riders_json", { mode: "json" })
      .$type<InsuranceRider[]>()
      .notNull()
      .default(sql`'[]'`),
    notes: text("notes"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_insurance_policies_member").on(table.insuredMember),
    index("idx_insurance_policies_status").on(table.status),
    check("insurance_policies_annual_premium_check", sql`annual_premium >= 0`),
    check(
      "insurance_policies_billing_cycle_check",
      sql`billing_cycle IN ('annual', 'semiannual', 'quarterly', 'monthly', 'paid_up', 'one_time')`,
    ),
    check(
      "insurance_policies_status_check",
      sql`status IN ('active', 'paid_up', 'pending_cancel', 'pending_change', 'expired')`,
    ),
    check("insurance_policies_payer_check", sql`length(trim(payer)) > 0`),
    check(
      "insurance_policies_due_month_check",
      sql`due_month IS NULL OR (due_month >= 1 AND due_month <= 12)`,
    ),
    check(
      "insurance_policies_due_day_check",
      sql`due_day IS NULL OR (due_day >= 1 AND due_day <= 31)`,
    ),
  ],
);
