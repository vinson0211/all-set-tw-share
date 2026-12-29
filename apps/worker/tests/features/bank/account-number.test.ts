import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestD1 } from "../../helpers/d1";
import { fullDepositAccountNumber } from "../../../src/features/bank/display";
import { bankAccountRecord } from "../../../src/features/sync/record-mapper";
import { persistStagedSyncWrite } from "../../../src/features/sync/persistence";
import { bankRoutes } from "../../../src/features/bank/route";
import { getBankAccounts } from "../../../src/features/bank/service";

const now = "2026-12-28T00:00:00.000Z";

describe("完整存款帳號", () => {
  it("只知道末碼或不是存款時不回傳帳號", () => {
    expect(
      fullDepositAccountNumber({ sourceId: "bank:taishin:1234:abc123:TWD" }),
    ).toBeNull();
    expect(
      fullDepositAccountNumber({
        accountType: "credit",
        accountNumber: "0000000012345",
      }),
    ).toBeNull();
    expect(fullDepositAccountNumber({ accountNumber: "00000000001234" })).toBe(
      "00000000001234",
    );
  });

  it("寫入專用欄位，不重複寫進 raw_payload", () => {
    const { payload } = bankAccountRecord(
      "taishin",
      {
        sourceId: "bank:taishin:1234:abc123:TWD",
        currency: "TWD",
        accountNumber: "00000000001234",
      },
      "2026-12-25T00:00:00.000Z",
    );
    expect(payload.account_number).toBe("00000000001234");
    expect(payload.raw_payload).not.toContain("00000000001234");
  });
});

describe("同步與補填完整帳號（隔離 D1）", () => {
  let harness: Awaited<ReturnType<typeof createTestD1>>;
  let db: D1Database;

  beforeAll(async () => {
    harness = await createTestD1();
    db = harness.binding;
  }, 60_000);
  afterAll(() => harness?.mf.dispose());

  async function syncAccount(accountNumber?: string) {
    await persistStagedSyncWrite(db, {
      records: [
        bankAccountRecord(
          "feib",
          {
            sourceId: "bank:feib:1234:abcd1234abcd1234:TWD",
            institutionName: "遠東商銀",
            accountName: "活存 末四碼 1234",
            accountType: "savings",
            currency: "TWD",
            ...(accountNumber !== undefined ? { accountNumber } : {}),
          },
          now,
        ),
      ],
    });
  }

  async function storedNumber() {
    return (
      await db
        .prepare(
          "SELECT account_number AS accountNumber FROM bank_accounts WHERE source_id = ?",
        )
        .bind("bank:feib:1234:abcd1234abcd1234:TWD")
        .first<{ accountNumber: string | null }>()
    )?.accountNumber;
  }

  it("同步未取得完整帳號時保留既有值，有新帳號才覆寫", async () => {
    await syncAccount("111000001234");
    expect(await storedNumber()).toBe("111000001234");

    await syncAccount();
    expect(await storedNumber()).toBe("111000001234");

    await syncAccount("");
    expect(await storedNumber()).toBe("111000001234");

    await syncAccount("111000009999");
    expect(await storedNumber()).toBe("111000009999");
  });

  it("可補填、讀取與清除同步存款帳戶的完整帳號", async () => {
    await persistStagedSyncWrite(db, {
      records: [
        bankAccountRecord(
          "fubon",
          {
            sourceId: "bank:fubon:5678:abcd1234abcd1234:TWD",
            institutionName: "台北富邦銀行",
            accountName: "活存 末四碼 5678",
            accountType: "savings",
            currency: "TWD",
          },
          now,
        ),
      ],
    });
    const accountId = "fubon:bank:fubon:5678:abcd1234abcd1234:TWD";

    const filled = await bankRoutes.request(
      `/bank/accounts/${accountId}/account-number`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountNumber: " 2222-0000-5678 " }),
      },
      { DB: db },
    );
    expect(filled.status).toBe(200);
    expect(await filled.json()).toEqual({
      success: true,
      accountNumber: "222200005678",
    });
    expect(
      (await getBankAccounts(db)).find((row) => row.id === accountId)
        ?.accountNumber,
    ).toBe("222200005678");

    const cleared = await bankRoutes.request(
      `/bank/accounts/${accountId}/account-number`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountNumber: null }),
      },
      { DB: db },
    );
    expect(cleared.status).toBe(200);
    expect(
      (await getBankAccounts(db)).find((row) => row.id === accountId)
        ?.accountNumber,
    ).toBeNull();

    const invalid = await bankRoutes.request(
      `/bank/accounts/${accountId}/account-number`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountNumber: "12" }),
      },
      { DB: db },
    );
    expect(invalid.status).toBe(400);
  });
});
