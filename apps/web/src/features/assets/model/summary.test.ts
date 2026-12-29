import { describe, expect, it } from "vitest";
import { calculateAssetSummary } from "./summary";
import { groupHoldingsByBroker } from "@/data/investments/holding-groups";
import { formatCurrency } from "@/shared/format/financial";

describe("calculateAssetSummary", () => {
  it("存款依實體帳戶計數：同帳號多幣別算一個，末四碼相同但同幣別的帳戶分開", () => {
    const deposit = (
      id: string,
      connectorId: string,
      accountLast4: string,
      currency: string,
    ) => ({
      id,
      connectorId,
      sourceId: id,
      accountType: "savings",
      accountLast4,
      balance: 0,
      currency,
    });
    const summary = calculateAssetSummary({
      bank: {
        accounts: [
          deposit("usd", "sinopac", "2366", "USD"),
          deposit("jpy", "sinopac", "2366", "JPY"),
          deposit("twd-a", "ctbc", "1234", "TWD"),
          deposit("twd-b", "ctbc", "1234", "TWD"),
        ],
        transactions: [],
      },
      investments: [],
      manualAssets: [],
      rates: [],
    });
    expect(summary.depositAccountCount).toBe(3);
  });

  it("counts credit-card overpayments toward net worth instead of debt", () => {
    const summary = calculateAssetSummary({
      bank: {
        accounts: [
          {
            id: "credit",
            sourceId: "credit",
            connectorId: "sinopac",
            accountType: "credit",
            balance: 137,
            currency: "TWD",
          },
          {
            id: "debt",
            sourceId: "debt",
            connectorId: "esun",
            accountType: "credit",
            balance: -1000,
            currency: "TWD",
          },
        ],
        transactions: [],
      },
      investments: [],
      manualAssets: [],
      rates: [],
    });
    expect(summary.cardDebt).toBe(863);
    expect(summary.netWorth).toBe(-863);
    expect(
      summary.institutionGroups.find((group) => group.cards[0]?.id === "credit")
        ?.debtTotalTwd,
    ).toBe(-137);
  });
  it("converts balances and groups accounts and cards by institution", () => {
    const summary = calculateAssetSummary({
      bank: {
        accounts: [
          {
            id: "deposit",
            connectorId: "esun",
            sourceId: "deposit",
            institutionName: "玉山銀行",
            bankCode: "808",
            accountType: "savings",
            balance: 100,
            currency: "USD",
          },
          {
            id: "card",
            connectorId: "esun",
            sourceId: "card",
            institutionName: "玉山銀行",
            bankCode: "808",
            accountType: "credit",
            balance: -2_000,
            currency: "TWD",
          },
        ],
        transactions: [],
      },
      investments: [
        {
          id: "investment",
          connectorId: "tdcc",
          sourceId: "investment",
          assetType: "stock",
          name: "測試持股",
          marketValue: 10_000,
          currency: "TWD",
          asOfDate: "2026-07-22",
        },
        {
          id: "btc",
          connectorId: "binance",
          sourceId: "BTC",
          assetType: "crypto",
          name: "BTC",
          marketValue: 50,
          currency: "USD",
          asOfDate: "2026-07-22",
        },
      ],
      manualAssets: [
        {
          id: "home",
          name: "房屋",
          category: "real_estate",
          note: null,
          currency: "USD",
          createdAt: "2026-07-22",
          value: 200,
        },
      ],
      rates: [{ currency: "USD", rateTwd: 30, updatedAt: "2026-07-22" }],
    });

    expect(summary.bankTotal).toBe(3_000);
    // 加密貨幣與證券投資分開加總，總資產與淨資產仍包含兩者。
    expect(summary.investmentTotal).toBe(10_000);
    expect(summary.cryptoTotal).toBe(1_500);
    expect(summary.grossAssets).toBe(20_500);
    expect(summary.cardDebt).toBe(2_000);
    expect(summary.netWorth).toBe(18_500);
    expect(summary.institutionGroups).toHaveLength(1);
    expect(summary.institutionGroups[0]).toMatchObject({
      key: "bank:808",
      institution: "玉山銀行",
      assetTotalTwd: 3_000,
      debtTotalTwd: 2_000,
    });
    expect(summary.institutionGroups[0]?.accounts).toHaveLength(1);
    expect(summary.institutionGroups[0]?.cards).toHaveLength(1);
    expect(summary.missingCurrencies).toEqual([]);
  });

  it("separates loan debt from deposits and subtracts it from net worth", () => {
    const summary = calculateAssetSummary({
      bank: {
        accounts: [
          {
            id: "cash",
            connectorId: "cathaybk",
            sourceId: "cash",
            institutionName: "國泰世華銀行",
            accountType: "savings",
            balance: 80_000,
            currency: "TWD",
          },
          {
            id: "loan",
            connectorId: "cathaybk",
            sourceId: "loan",
            institutionName: "國泰世華銀行",
            accountType: "loan",
            loanCategory: "housing",
            loanInterestRate: 1.8,
            balance: -50_000,
            currency: "TWD",
            loanPaymentAmount: 12_000,
            loanInstallmentsPaid: 10,
            loanInstallmentsTotal: 240,
          },
          {
            id: "personal-loan",
            connectorId: "sinopac",
            sourceId: "loan:sinopac:test",
            institutionName: "永豐銀行",
            accountType: "loan",
            loanCategory: "personal",
            balance: -10_000,
            currency: "TWD",
          },
        ],
        transactions: [],
      },
      investments: [],
      manualAssets: [],
      rates: [],
    });

    expect(summary.bankTotal).toBe(80_000);
    expect(summary.loanDebt).toBe(60_000);
    expect(summary.netWorth).toBe(20_000);
    expect(summary.institutionGroups).toHaveLength(2);
    const cathayGroup = summary.institutionGroups.find(
      (group) => group.key === "bank:013",
    );
    const sinopacGroup = summary.institutionGroups.find(
      (group) => group.key === "bank:807",
    );
    expect(cathayGroup).toMatchObject({
      accounts: [{ id: "cash" }],
      loans: [{ id: "loan" }],
      loanDebtTotalTwd: 50_000,
      loanCategoryTotals: { housing: 50_000, personal: 0, other: 0 },
    });
    expect(sinopacGroup).toMatchObject({
      loans: [{ id: "personal-loan" }],
      loanDebtTotalTwd: 10_000,
      loanCategoryTotals: { housing: 0, personal: 10_000, other: 0 },
    });
  });

  it("includes loan currencies in missing exchange-rate warnings", () => {
    const summary = calculateAssetSummary({
      bank: {
        accounts: [
          {
            id: "foreign-loan",
            connectorId: "cathaybk",
            sourceId: "foreign-loan",
            accountType: "loan",
            balance: -100_000,
            currency: "EUR",
          },
        ],
        transactions: [],
      },
      investments: [],
      manualAssets: [],
      rates: [],
    });

    expect(summary.missingCurrencies).toEqual(["EUR"]);
  });

  it("keeps a card overpayment separate from loan debt for a shared institution", () => {
    const summary = calculateAssetSummary({
      bank: {
        accounts: [
          {
            id: "overpaid-card",
            connectorId: "cathaybk",
            sourceId: "overpaid-card",
            institutionName: "國泰世華銀行",
            accountType: "credit",
            balance: 137,
            currency: "TWD",
          },
          {
            id: "loan",
            connectorId: "cathaybk",
            sourceId: "loan",
            institutionName: "國泰世華銀行",
            accountType: "loan",
            balance: -50_000,
            currency: "TWD",
          },
        ],
        transactions: [],
      },
      investments: [],
      manualAssets: [],
      rates: [],
    });

    expect(summary.institutionGroups[0]).toMatchObject({
      cards: [{ id: "overpaid-card" }],
      debtTotalTwd: -137,
      loans: [{ id: "loan" }],
      loanDebtTotalTwd: 50_000,
    });
  });

  it("reports currencies omitted from TWD totals when exchange rates are missing", () => {
    const summary = calculateAssetSummary({
      bank: {
        accounts: [
          {
            id: "foreign",
            connectorId: "obank",
            sourceId: "foreign",
            accountType: "savings",
            balance: 100,
            currency: "USD",
          },
        ],
        transactions: [],
      },
      investments: [],
      manualAssets: [
        {
          id: "yen",
          name: "日圓資產",
          category: "other",
          note: null,
          currency: "JPY",
          createdAt: "2026-08-09",
          value: 10_000,
        },
      ],
      rates: [],
    });

    expect(summary.grossAssets).toBe(0);
    expect(summary.missingCurrencies).toEqual(["JPY", "USD"]);
  });

  it.each([
    { amount: 0, missingCurrencies: [] },
    { amount: 0.03, missingCurrencies: ["AUD", "CHF", "GBP", "HKD"] },
    { amount: 1, missingCurrencies: ["AUD", "CHF", "GBP", "HKD"] },
  ])(
    "reports missing rates for actual nonzero foreign amounts ($amount)",
    ({ amount, missingCurrencies }) => {
      const summary = calculateAssetSummary({
        bank: {
          accounts: [
            {
              id: "foreign",
              connectorId: "obank",
              sourceId: "foreign",
              accountType: "savings",
              balance: amount,
              currency: "HKD",
            },
            {
              id: "card",
              connectorId: "esun",
              sourceId: "card",
              accountType: "credit",
              balance: -amount,
              currency: "CHF",
            },
          ],
          transactions: [],
        },
        investments: [
          {
            id: "investment",
            connectorId: "tdcc",
            sourceId: "investment",
            assetType: "stock",
            name: "外幣持股",
            marketValue: 0,
            cashBalance: amount,
            currency: "GBP",
            asOfDate: "2026-10-08",
          },
        ],
        manualAssets: [
          {
            id: "manual",
            name: "外幣資產",
            category: "other",
            note: null,
            currency: "AUD",
            createdAt: "2026-10-08",
            value: amount,
          },
        ],
        rates: [],
      });

      expect(summary.netWorth).toBe(0);
      expect(summary.missingCurrencies).toEqual(missingCurrencies);
      expect(formatCurrency(amount, "HKD")).toBe(`HKD ${amount}`);
    },
  );

  it("帳戶與證券戶都計入合計", () => {
    const account = (
      id: string,
      accountType: string,
      balance: number,
      trackedOnly: boolean,
    ) => ({
      id,
      connectorId: "tdcc",
      sourceId: id,
      bankCode: id === "family" ? "005" : "700",
      accountType,
      balance,
      currency: "TWD",
      trackedOnly,
    });
    const position = (
      id: string,
      marketValue: number,
      trackedOnly: boolean,
    ) => ({
      id,
      connectorId: "tdcc" as const,
      sourceId: id,
      assetType: "etf" as const,
      name: id,
      brokerNo: id,
      brokerAccount: "0001",
      marketValue,
      currency: "TWD",
      asOfDate: "2026-12-24",
      trackedOnly,
    });
    const investments = [
      position("family-broker", 5_000, true),
      position("my-broker", 300, false),
    ];
    const summary = calculateAssetSummary({
      bank: {
        accounts: [
          account("mine", "checking", 100, false),
          account("shared", "checking", 20, true),
          account("card", "credit", -10, false),
          account("family-card", "credit", -900, true),
          account("family", "checking", 4_000, true),
        ],
        transactions: [],
      },
      investments,
      manualAssets: [],
      rates: [],
    });

    expect(summary).toMatchObject({
      bankTotal: 4_120,
      investmentTotal: 5_300,
      cardDebt: 910,
      netWorth: 8_510,
      depositAccountCount: 3,
      holdingCount: 2,
    });
    expect(
      summary.institutionGroups.map((group) => [
        group.key,
        group.assetTotalTwd,
        group.debtTotalTwd,
        group.trackedOnly,
        group.trackedOnlyTotalTwd,
      ]),
    ).toEqual([
      ["bank:005", 4_000, 0, false, 0],
      ["bank:700", 120, 910, false, 0],
    ]);
    expect(
      groupHoldingsByBroker(investments, {}).map((group) => [
        group.key,
        group.totalTwd,
      ]),
    ).toEqual([
      ["family-broker|0001", 5_000],
      ["my-broker|0001", 300],
    ]);
  });

  it("名稱是銀行加末四碼的手動資產算在銀行與現金", () => {
    const asset = (id: string, name: string, value: number) => ({
      id,
      name,
      category: "other",
      note: null,
      currency: "USD",
      createdAt: "2026-12-20",
      value,
      date: "2026-12-20",
    });
    expect(
      calculateAssetSummary({
        bank: { accounts: [], transactions: [] },
        investments: [],
        manualAssets: [
          asset("a", "Chase 0000", 100),
          asset("b", "M&T 1111", 50),
          asset("c", "車子", 10),
        ],
        rates: [{ currency: "USD", rateTwd: 30 }] as never,
      }),
    ).toMatchObject({
      bankTotal: 4_500,
      depositAccountCount: 2,
      manualTotal: 300,
      manualCount: 1,
      grossAssets: 4_800,
    });
  });
});
