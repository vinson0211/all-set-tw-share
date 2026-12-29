import { zValidator } from "@hono/zod-validator";
import {
  INSURANCE_BILLING_CYCLES,
  INSURANCE_POLICY_STATUSES,
  INSURANCE_RIDER_ROLES,
  type InsurancePoliciesResponse,
  type InsurancePolicyInput,
  type InsurancePolicyMutationResponse,
  type InsurancePolicyWriteResponse,
} from "@taiwan-fin-hub/shared";
import { z } from "zod";
import { honoFactory } from "../../platform/hono";
import { jsonError } from "../../platform/http";
import { validationHook } from "../../platform/validation";
import {
  addInsurancePolicy,
  editInsurancePolicy,
  getInsurancePolicies,
  InsurancePolicyNotFoundError,
  removeInsurancePolicy,
} from "./service";

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null));

const riderSchema = z.object({
  name: z.string().trim().min(1).max(120),
  role: z.enum(INSURANCE_RIDER_ROLES),
  coverage: z.string().trim().max(200).optional(),
  annualPremium: z.number().int().min(0).optional(),
  category: z.string().trim().max(40).optional(),
  paymentEndDate: isoDateSchema.optional(),
  coverageEndDate: isoDateSchema.optional(),
});

export const insurancePolicySchema = z.object({
  insurer: z.string().trim().min(1).max(80),
  policyName: z.string().trim().min(1).max(120),
  policyNumberLast4: optionalText(16),
  insuredMember: z.string().trim().min(1).max(40),
  policyholder: optionalText(40),
  categories: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  annualPremium: z.number().int().min(0).max(100_000_000).default(0),
  billingCycle: z.enum(INSURANCE_BILLING_CYCLES).default("annual"),
  dueMonth: z.number().int().min(1).max(12).nullable().optional(),
  dueDay: z.number().int().min(1).max(31).nullable().optional(),
  paymentAccount: optionalText(80),
  payer: z.string().trim().min(1).max(64).optional(),
  status: z.enum(INSURANCE_POLICY_STATUSES).default("active"),
  effectiveDate: isoDateSchema.nullable().optional(),
  maturityDate: isoDateSchema.nullable().optional(),
  coverageSummary: optionalText(500),
  riders: z.array(riderSchema).max(40).default([]),
  notes: optionalText(1_000),
});

function toInput(
  body: z.infer<typeof insurancePolicySchema>,
): InsurancePolicyInput {
  return {
    insurer: body.insurer,
    policyName: body.policyName,
    policyNumberLast4: body.policyNumberLast4 ?? null,
    insuredMember: body.insuredMember,
    policyholder: body.policyholder ?? null,
    categories: body.categories,
    annualPremium: body.annualPremium,
    billingCycle: body.billingCycle,
    dueMonth: body.dueMonth ?? null,
    dueDay: body.dueDay ?? null,
    paymentAccount: body.paymentAccount ?? null,
    payer: body.payer,
    status: body.status,
    effectiveDate: body.effectiveDate ?? null,
    maturityDate: body.maturityDate ?? null,
    coverageSummary: body.coverageSummary ?? null,
    riders: body.riders,
    notes: body.notes ?? null,
  };
}

export const insuranceRoutes = honoFactory.createApp();

insuranceRoutes.get("/insurance/policies", async (c) =>
  c.json(
    (await getInsurancePolicies(c.env.DB)) satisfies InsurancePoliciesResponse,
  ),
);

insuranceRoutes.post(
  "/insurance/policies",
  zValidator(
    "json",
    insurancePolicySchema,
    validationHook("INVALID_REQUEST", "Insurance policy is invalid."),
  ),
  async (c) =>
    c.json({
      id: await addInsurancePolicy(c.env.DB, toInput(c.req.valid("json"))),
    } satisfies InsurancePolicyWriteResponse),
);

insuranceRoutes.put(
  "/insurance/policies/:id",
  zValidator(
    "json",
    insurancePolicySchema,
    validationHook("INVALID_REQUEST", "Insurance policy update is invalid."),
  ),
  async (c) => {
    try {
      await editInsurancePolicy(
        c.env.DB,
        c.req.param("id"),
        toInput(c.req.valid("json")),
      );
      return c.json({
        success: true,
      } satisfies InsurancePolicyMutationResponse);
    } catch (error) {
      if (error instanceof InsurancePolicyNotFoundError)
        return jsonError(
          "INSURANCE_POLICY_NOT_FOUND",
          "Insurance policy was not found.",
          404,
        );
      throw error;
    }
  },
);

insuranceRoutes.delete("/insurance/policies/:id", async (c) => {
  try {
    await removeInsurancePolicy(c.env.DB, c.req.param("id"));
    return c.json({
      success: true,
    } satisfies InsurancePolicyMutationResponse);
  } catch (error) {
    if (error instanceof InsurancePolicyNotFoundError)
      return jsonError(
        "INSURANCE_POLICY_NOT_FOUND",
        "Insurance policy was not found.",
        404,
      );
    throw error;
  }
});
