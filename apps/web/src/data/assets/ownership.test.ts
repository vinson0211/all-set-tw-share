import { describe, expect, it } from "vitest";
import { assetsOf } from "./ownership";

const input = {
  accounts: [
    { id: "mine", balance: 0 },
    { id: "tracked", balance: 5, trackedOnly: true },
    { id: "joint", balance: 5, household: true, owner: "family" },
    { id: "history-only", accountType: "savings", balance: null },
    { id: "card", accountType: "credit", balance: null },
  ],
  investments: [
    { id: "a", brokerNo: "1", brokerAccount: "1" },
    {
      id: "b",
      brokerNo: "2",
      brokerAccount: "2",
      trackedOnly: true,
      owner: "wife",
    },
    { id: "c", brokerNo: "3", brokerAccount: "3", trackedOnly: true },
  ],
  trades: [
    { id: "ta", brokerNo: "1", brokerAccount: "1" },
    { id: "tb", brokerNo: "2", brokerAccount: "2" },
  ],
  manual: [{ id: "house" }, { id: "saving", owner: "cc" }],
} as unknown as Parameters<typeof assetsOf>[1];

const ids = (owner: Parameters<typeof assetsOf>[0]) => {
  const shown = assetsOf(owner, input);
  return [shown.accounts, shown.investments, shown.trades, shown.manual].map(
    (rows) => rows.map((row) => row.id),
  );
};

describe("assetsOf", () => {
  it("每個人只看到自己的；只追蹤的留在我的；只有明細、沒有餘額的存款不列", () => {
    expect(ids("me")).toEqual([
      ["mine", "tracked", "card"],
      ["a", "c"],
      ["ta"],
      ["house"],
    ]);
    expect(ids("family")).toEqual([["joint"], [], [], []]);
    expect(ids("wife")).toEqual([[], ["b"], ["tb"], []]);
    expect(ids("cc")).toEqual([[], [], [], ["saving"]]);
  });

  it("在他自己的分頁要計入合計", () => {
    expect(assetsOf("wife", input).investments[0]?.trackedOnly).toBe(false);
    expect(assetsOf("family", input).accounts[0]?.household).toBe(false);
  });
});
