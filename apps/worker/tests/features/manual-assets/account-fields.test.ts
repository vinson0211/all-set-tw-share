import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestD1 } from "../../helpers/d1";
import { manualAssetRoutes } from "../../../src/features/manual-assets/route";
import {
  addManualAsset,
  editManualAsset,
  getManualAssets,
} from "../../../src/features/manual-assets/service";

describe("手動資產銀行代碼與完整帳號", () => {
  let harness: Awaited<ReturnType<typeof createTestD1>>;
  let db: D1Database;

  beforeAll(async () => {
    harness = await createTestD1();
    db = harness.binding;
  }, 60_000);
  afterAll(() => harness?.mf.dispose());

  it("未填帳號欄位時維持向後相容，填寫後可讀寫與清除", async () => {
    const plainId = await addManualAsset(db, {
      name: "緊急預備金",
      category: "other",
      currency: "TWD",
      owner: "me",
      value: 1_000,
      date: "2026-12-28",
    });
    const lineId = await addManualAsset(db, {
      name: "LINE Bank 1234",
      category: "deposit",
      currency: "TWD",
      owner: "me",
      bankCode: "824",
      accountNumber: "111000001234",
      value: 2_000,
      date: "2026-12-28",
    });
    const chaseId = await addManualAsset(db, {
      name: "Chase 9999",
      category: "deposit",
      currency: "USD",
      owner: "me",
      bankCode: "000000000",
      accountNumber: "2900001234",
      value: 100,
      date: "2026-12-28",
    });

    const listed = await getManualAssets(db);
    expect(listed.find((row) => row.id === plainId)).toMatchObject({
      bankCode: null,
      accountNumber: null,
    });
    expect(listed.find((row) => row.id === lineId)).toMatchObject({
      bankCode: "824",
      accountNumber: "111000001234",
    });
    expect(listed.find((row) => row.id === chaseId)).toMatchObject({
      bankCode: "000000000",
      accountNumber: "2900001234",
    });

    await editManualAsset(db, chaseId, {
      bankCode: null,
      accountNumber: "2900009999",
    });
    expect(
      (await getManualAssets(db)).find((row) => row.id === chaseId),
    ).toMatchObject({
      bankCode: null,
      accountNumber: "2900009999",
    });
  });

  it("拒絕不合理的銀行代碼或完整帳號", async () => {
    const invalidCode = await manualAssetRoutes.request(
      "/manual-assets",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "LINE Bank 1234",
          category: "deposit",
          currency: "TWD",
          bankCode: "82",
          accountNumber: "111000001234",
          value: 1,
          date: "2026-12-28",
        }),
      },
      { DB: db },
    );
    expect(invalidCode.status).toBe(400);

    const created = await manualAssetRoutes.request(
      "/manual-assets",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "LINE Bank 1234",
          category: "deposit",
          currency: "TWD",
          bankCode: "824",
          accountNumber: "111-0000-01234",
          value: 1,
          date: "2026-12-28",
        }),
      },
      { DB: db },
    );
    expect(created.status).toBe(200);
    const { id } = (await created.json()) as { id: string };
    expect(
      (await getManualAssets(db)).find((row) => row.id === id),
    ).toMatchObject({
      bankCode: "824",
      accountNumber: "111000001234",
    });
  });
});
