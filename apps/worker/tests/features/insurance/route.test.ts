import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestD1 } from "../../helpers/d1";
import { insuranceRoutes } from "../../../src/features/insurance/route";
import { insurancePolicySchema } from "../../../src/features/insurance/route";

const validPolicy = {
  insurer: "測試人壽",
  policyName: "測試醫療險",
  policyNumberLast4: "0001",
  insuredMember: "王小明",
  policyholder: "王小明",
  categories: ["醫療", "實支實付"],
  annualPremium: 12_000,
  billingCycle: "annual",
  dueMonth: 5,
  dueDay: 31,
  paymentAccount: "測試帳戶 0001",
  status: "active",
  effectiveDate: "2020-01-01",
  maturityDate: null,
  coverageSummary: "住院醫療",
  riders: [
    {
      name: "測試醫療主約",
      role: "main",
      coverage: "住院",
      annualPremium: 8_000,
      category: "醫療",
    },
  ],
  notes: "測試備註",
};

describe("保單 API 驗證與寫入", () => {
  let database: Awaited<ReturnType<typeof createTestD1>>;

  beforeAll(async () => {
    database = await createTestD1();
  }, 60_000);

  afterAll(() => database?.mf.dispose());

  it("拒絕缺少必填欄位、非整數保費與超出範圍的扣款日", () => {
    expect(
      insurancePolicySchema.safeParse({ ...validPolicy, insurer: "" }).success,
    ).toBe(false);
    expect(
      insurancePolicySchema.safeParse({
        ...validPolicy,
        annualPremium: 12.5,
      }).success,
    ).toBe(false);
    expect(
      insurancePolicySchema.safeParse({ ...validPolicy, dueMonth: 13 }).success,
    ).toBe(false);
    expect(
      insurancePolicySchema.safeParse({ ...validPolicy, dueDay: 0 }).success,
    ).toBe(false);
    expect(
      insurancePolicySchema.safeParse({
        ...validPolicy,
        billingCycle: "weekly",
      }).success,
    ).toBe(false);
    expect(insurancePolicySchema.safeParse(validPolicy).success).toBe(true);
  });

  it("新增後可列出摘要，更新與刪除不存在的保單回 404", async () => {
    const created = await insuranceRoutes.request(
      "/insurance/policies",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validPolicy),
      },
      { DB: database.binding },
    );
    expect(created.status).toBe(200);
    const { id } = (await created.json()) as { id: string };
    expect(id.startsWith("insurance:")).toBe(true);

    const listed = await insuranceRoutes.request(
      "/insurance/policies",
      {},
      { DB: database.binding },
    );
    expect(listed.status).toBe(200);
    const body = (await listed.json()) as {
      policies: { id: string; insurer: string }[];
      summary: { totalCount: number; totalAnnualPremium: number };
    };
    expect(body.policies).toHaveLength(1);
    expect(body.policies[0]).toMatchObject({
      id,
      insurer: "測試人壽",
      insuredMember: "王小明",
      payer: "me",
    });
    expect(body.summary.totalCount).toBe(1);
    expect(body.summary.totalAnnualPremium).toBe(12_000);

    const update = async (body: object) => {
      const updated = await insuranceRoutes.request(
        `/insurance/policies/${id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
        { DB: database.binding },
      );
      expect(updated.status).toBe(200);
      const after = await insuranceRoutes.request(
        "/insurance/policies",
        {},
        { DB: database.binding },
      );
      return ((await after.json()) as { policies: { payer: string }[] })
        .policies[0]?.payer;
    };
    expect(await update({ ...validPolicy, payer: "other" })).toBe("other");
    expect(await update(validPolicy)).toBe("other");

    const invalid = await insuranceRoutes.request(
      "/insurance/policies",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...validPolicy, annualPremium: -1 }),
      },
      { DB: database.binding },
    );
    expect(invalid.status).toBe(400);

    const missing = await insuranceRoutes.request(
      "/insurance/policies/missing",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validPolicy),
      },
      { DB: database.binding },
    );
    expect(missing.status).toBe(404);

    const deleted = await insuranceRoutes.request(
      `/insurance/policies/${id}`,
      { method: "DELETE" },
      { DB: database.binding },
    );
    expect(deleted.status).toBe(200);
  });
});
