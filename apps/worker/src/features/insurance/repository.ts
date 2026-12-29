import { asc, eq } from "drizzle-orm";
import type {
  InsurancePolicyInput,
  InsuranceRider,
} from "@taiwan-fin-hub/shared";
import { createDrizzle, insurancePolicies } from "../../db";

export type InsurancePolicyRow = typeof insurancePolicies.$inferSelect;

export async function listInsurancePolicies(db: D1Database) {
  return createDrizzle(db)
    .select()
    .from(insurancePolicies)
    .orderBy(asc(insurancePolicies.createdAt), asc(insurancePolicies.id))
    .all();
}

export async function getInsurancePolicy(db: D1Database, id: string) {
  return (
    (await createDrizzle(db)
      .select()
      .from(insurancePolicies)
      .where(eq(insurancePolicies.id, id))
      .get()) ?? null
  );
}

export async function insertInsurancePolicy(
  db: D1Database,
  input: InsurancePolicyInput & { id: string; now: string },
) {
  await createDrizzle(db)
    .insert(insurancePolicies)
    .values({
      id: input.id,
      insurer: input.insurer,
      policyName: input.policyName,
      policyNumberLast4: input.policyNumberLast4 ?? null,
      insuredMember: input.insuredMember,
      policyholder: input.policyholder ?? null,
      categoriesJson: input.categories,
      annualPremium: input.annualPremium,
      billingCycle: input.billingCycle,
      dueMonth: input.dueMonth ?? null,
      dueDay: input.dueDay ?? null,
      paymentAccount: input.paymentAccount ?? null,
      payer: input.payer ?? "me",
      status: input.status,
      effectiveDate: input.effectiveDate ?? null,
      maturityDate: input.maturityDate ?? null,
      coverageSummary: input.coverageSummary ?? null,
      ridersJson: input.riders,
      notes: input.notes ?? null,
      createdAt: input.now,
      updatedAt: input.now,
    })
    .run();
}

export async function updateInsurancePolicy(
  db: D1Database,
  id: string,
  input: InsurancePolicyInput,
  now: string,
) {
  const result = await createDrizzle(db)
    .update(insurancePolicies)
    .set({
      insurer: input.insurer,
      policyName: input.policyName,
      policyNumberLast4: input.policyNumberLast4 ?? null,
      insuredMember: input.insuredMember,
      policyholder: input.policyholder ?? null,
      categoriesJson: input.categories,
      annualPremium: input.annualPremium,
      billingCycle: input.billingCycle,
      dueMonth: input.dueMonth ?? null,
      dueDay: input.dueDay ?? null,
      paymentAccount: input.paymentAccount ?? null,
      // 沒有送 payer 時保留原本的設定。
      ...(input.payer ? { payer: input.payer } : {}),
      status: input.status,
      effectiveDate: input.effectiveDate ?? null,
      maturityDate: input.maturityDate ?? null,
      coverageSummary: input.coverageSummary ?? null,
      ridersJson: input.riders,
      notes: input.notes ?? null,
      updatedAt: now,
    })
    .where(eq(insurancePolicies.id, id))
    .run();
  return result.meta.changes > 0;
}

export async function deleteInsurancePolicy(db: D1Database, id: string) {
  const result = await createDrizzle(db)
    .delete(insurancePolicies)
    .where(eq(insurancePolicies.id, id))
    .run();
  return result.meta.changes > 0;
}

export function parseCategories(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

export function parseRiders(value: unknown): InsuranceRider[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const rider = item as Record<string, unknown>;
    if (typeof rider.name !== "string" || !rider.name.trim()) return [];
    if (rider.role !== "main" && rider.role !== "rider") return [];
    return [
      {
        name: rider.name,
        role: rider.role,
        ...(typeof rider.coverage === "string"
          ? { coverage: rider.coverage }
          : {}),
        ...(typeof rider.annualPremium === "number"
          ? { annualPremium: rider.annualPremium }
          : {}),
        ...(typeof rider.category === "string"
          ? { category: rider.category }
          : {}),
        ...(typeof rider.paymentEndDate === "string"
          ? { paymentEndDate: rider.paymentEndDate }
          : {}),
        ...(typeof rider.coverageEndDate === "string"
          ? { coverageEndDate: rider.coverageEndDate }
          : {}),
      } satisfies InsuranceRider,
    ];
  });
}
