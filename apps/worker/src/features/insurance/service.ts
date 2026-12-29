import {
  summarizeInsurancePolicies,
  taipeiToday,
  type InsurancePoliciesResponse,
  type InsurancePolicy,
  type InsurancePolicyInput,
} from "@taiwan-fin-hub/shared";
import {
  deleteInsurancePolicy,
  getInsurancePolicy,
  insertInsurancePolicy,
  listInsurancePolicies,
  parseCategories,
  parseRiders,
  updateInsurancePolicy,
  type InsurancePolicyRow,
} from "./repository";

export class InsurancePolicyNotFoundError extends Error {
  constructor() {
    super("Insurance policy was not found.");
    this.name = "InsurancePolicyNotFoundError";
  }
}

function toPolicy(row: InsurancePolicyRow): InsurancePolicy {
  return {
    id: row.id,
    insurer: row.insurer,
    policyName: row.policyName,
    policyNumberLast4: row.policyNumberLast4,
    insuredMember: row.insuredMember,
    policyholder: row.policyholder,
    categories: parseCategories(row.categoriesJson),
    annualPremium: row.annualPremium,
    billingCycle: row.billingCycle,
    dueMonth: row.dueMonth,
    dueDay: row.dueDay,
    paymentAccount: row.paymentAccount,
    payer: row.payer,
    status: row.status,
    effectiveDate: row.effectiveDate,
    maturityDate: row.maturityDate,
    coverageSummary: row.coverageSummary,
    riders: parseRiders(row.ridersJson),
    notes: row.notes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function getInsurancePolicies(
  db: D1Database,
  today: string = taipeiToday(),
): Promise<InsurancePoliciesResponse> {
  const policies = (await listInsurancePolicies(db)).map(toPolicy);
  return { policies, summary: summarizeInsurancePolicies(policies, today) };
}

export async function addInsurancePolicy(
  db: D1Database,
  input: InsurancePolicyInput,
) {
  const id = `insurance:${crypto.randomUUID()}`;
  await insertInsurancePolicy(db, {
    ...input,
    id,
    now: new Date().toISOString(),
  });
  return id;
}

export async function editInsurancePolicy(
  db: D1Database,
  id: string,
  input: InsurancePolicyInput,
) {
  const existing = await getInsurancePolicy(db, id);
  if (!existing) throw new InsurancePolicyNotFoundError();
  await updateInsurancePolicy(db, id, input, new Date().toISOString());
}

export async function removeInsurancePolicy(db: D1Database, id: string) {
  const deleted = await deleteInsurancePolicy(db, id);
  if (!deleted) throw new InsurancePolicyNotFoundError();
}
