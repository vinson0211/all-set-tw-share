import { describe, expect, it } from "vitest";
import {
  coverageDetails,
  coverageMatrix,
  nextDueDate,
  summarizeInsurancePolicies,
  type InsurancePolicy,
} from "@taiwan-fin-hub/shared";

function policy(
  overrides: Partial<InsurancePolicy> &
    Pick<InsurancePolicy, "id" | "insuredMember">,
): InsurancePolicy {
  return {
    insurer: "測試人壽",
    policyName: "測試醫療險",
    policyNumberLast4: "0001",
    policyholder: "王小明",
    categories: ["醫療"],
    annualPremium: 12_000,
    billingCycle: "annual",
    dueMonth: 5,
    dueDay: 31,
    paymentAccount: "測試帳戶 0001",
    payer: "me",
    status: "active",
    effectiveDate: "2020-01-01",
    maturityDate: null,
    coverageSummary: null,
    riders: [],
    notes: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("保單摘要、月份分佈與下次扣款", () => {
  it("年繳合計只計入仍在繳的有效與待處理保單，排除已失效與減額繳清", () => {
    const summary = summarizeInsurancePolicies(
      [
        policy({ id: "p1", insuredMember: "王小明", annualPremium: 12_000 }),
        policy({
          id: "p2",
          insuredMember: "王小明",
          status: "pending_change",
          annualPremium: 6_000,
        }),
        policy({
          id: "p3",
          insuredMember: "陳小華",
          status: "pending_cancel",
          annualPremium: 3_000,
        }),
        policy({
          id: "p4",
          insuredMember: "陳小華",
          status: "paid_up",
          annualPremium: 9_000,
        }),
        policy({
          id: "p5",
          insuredMember: "陳小華",
          status: "expired",
          annualPremium: 8_000,
        }),
        policy({
          id: "p6",
          insuredMember: "王小明",
          annualPremium: 0,
        }),
      ],
      "2026-04-01",
    );

    expect(summary.activeCount).toBe(5);
    expect(summary.totalCount).toBe(6);
    expect(summary.totalAnnualPremium).toBe(21_000);
    expect(summary.monthlyAveragePremium).toBe(1_750);
    expect(summary.byMember).toEqual([
      {
        member: "王小明",
        count: 3,
        annualPremium: 18_000,
        sharePercent: 85.7,
      },
      {
        member: "陳小華",
        count: 3,
        annualPremium: 3_000,
        sharePercent: 14.3,
      },
    ]);
  });

  it("別人自己繳的保單只追蹤，不算保障、要繳的錢、月份與下次扣款", () => {
    const summary = summarizeInsurancePolicies(
      [
        policy({ id: "mine", insuredMember: "我的", annualPremium: 21_198 }),
        policy({
          id: "family",
          insuredMember: "孩子",
          payer: "family",
          annualPremium: 6_000,
        }),
        policy({
          id: "other",
          insuredMember: "長輩",
          payer: "other",
          dueMonth: 4,
          annualPremium: 4_800,
        }),
      ],
      "2026-04-01",
    );
    expect(summary.activeCount).toBe(3);
    expect(summary.byPayer).toEqual({
      me: { count: 1, annualPremium: 21_198, monthlyAveragePremium: 1_767 },
      family: { count: 1, annualPremium: 6_000, monthlyAveragePremium: 500 },
      other: { count: 1, annualPremium: 4_800, monthlyAveragePremium: 400 },
    });
    expect(summary.totalAnnualPremium).toBe(31_998);
    expect(summary.monthlyDistribution[3]?.totalPremium).toBe(4_800);
    expect(summary.monthlyDistribution[4]?.byPayer).toEqual({
      me: 21_198,
      family: 6_000,
    });
    expect(
      summary.upcomingPayments.map((item) => item.policyId).sort(),
    ).toEqual(["family", "mine", "other"]);
  });

  it("只追蹤的保單不出現在保障表格與保障明細", () => {
    const policies = [
      policy({ id: "mine", insuredMember: "我的" }),
      policy({ id: "other", insuredMember: "長輩", payer: "other" }),
    ];
    expect(coverageMatrix(policies, ["醫療"]).members).toEqual([
      "我的",
      "長輩",
    ]);
    expect(coverageDetails(policies, "長輩").length).toBeGreaterThan(0);
  });

  it("保障明細依分類列出附約，沒有對應附約的分類改用保障重點", () => {
    const details = coverageDetails(
      [
        policy({
          id: "p1",
          insuredMember: "我的",
          categories: ["意外", "產險"],
          coverageSummary: "意外與個人責任",
          riders: [
            {
              name: "傷害附約",
              role: "rider",
              coverage: "50 萬元",
              category: "意外",
            },
          ],
        }),
        policy({ id: "expired", insuredMember: "我的", status: "expired" }),
        policy({ id: "child", insuredMember: "孩子" }),
      ],
      "我的",
    );
    expect(details).toEqual([
      {
        category: "意外",
        items: [
          {
            policyId: "p1",
            insurer: "測試人壽",
            name: "傷害附約",
            coverage: "50 萬元",
          },
        ],
      },
      {
        category: "產險",
        items: [
          {
            policyId: "p1",
            insurer: "測試人壽",
            name: "測試醫療險",
            coverage: "意外與個人責任",
          },
        ],
      },
    ]);
  });

  it("依繳費週期把保費分到對應月份，月繳則十二個月都列入", () => {
    const summary = summarizeInsurancePolicies(
      [
        policy({
          id: "annual",
          insuredMember: "王小明",
          billingCycle: "annual",
          dueMonth: 5,
          annualPremium: 12_000,
        }),
        policy({
          id: "quarterly",
          insuredMember: "王小明",
          billingCycle: "quarterly",
          dueMonth: 2,
          annualPremium: 8_000,
        }),
        policy({
          id: "monthly",
          insuredMember: "陳小華",
          billingCycle: "monthly",
          dueMonth: 1,
          annualPremium: 12_000,
        }),
        policy({
          id: "paid",
          insuredMember: "陳小華",
          status: "paid_up",
          billingCycle: "paid_up",
          annualPremium: 0,
        }),
      ],
      "2026-01-15",
    );

    expect(summary.monthlyDistribution[4]).toMatchObject({
      month: 5,
      totalPremium: 15_000,
      count: 3,
      policyIds: ["annual", "quarterly", "monthly"],
    });
    expect(summary.monthlyDistribution[1]).toMatchObject({
      month: 2,
      totalPremium: 3_000,
      count: 2,
      policyIds: ["quarterly", "monthly"],
    });
    expect(summary.monthlyDistribution[0]?.totalPremium).toBe(1_000);
    expect(summary.monthlyDistribution[0]?.policyIds).toEqual(["monthly"]);
  });

  it("下次扣款以台北日期計算，月底日期會收到當月最後一天", () => {
    expect(nextDueDate("2026-04-01", 5, 31, "annual")).toBe("2026-05-31");
    expect(nextDueDate("2026-05-31", 5, 31, "annual")).toBe("2026-05-31");
    expect(nextDueDate("2026-06-01", 5, 31, "annual")).toBe("2027-05-31");
    expect(nextDueDate("2026-02-01", 1, 31, "monthly")).toBe("2026-02-28");
    expect(nextDueDate("2026-02-28", 1, 31, "monthly")).toBe("2026-02-28");
    expect(nextDueDate("2026-03-01", 1, 15, "quarterly")).toBe("2026-04-15");

    const summary = summarizeInsurancePolicies(
      [
        policy({
          id: "later",
          insuredMember: "王小明",
          dueMonth: 8,
          dueDay: 10,
        }),
        policy({
          id: "sooner",
          insuredMember: "陳小華",
          insurer: "測試產險",
          dueMonth: 4,
          dueDay: 20,
        }),
      ],
      "2026-04-01",
    );
    expect(summary.upcomingPayments.map((item) => item.policyId)).toEqual([
      "sooner",
      "later",
    ]);
    expect(summary.upcomingPayments[0]).toMatchObject({
      dueDate: "2026-04-20",
      daysUntil: 19,
      amount: 12_000,
    });
  });
});
