import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestD1 } from "../../helpers/d1";
import { classificationRoutes } from "../../../src/features/classification/route";
import { listClassificationOverrides } from "../../../src/features/classification/repository";

describe("單筆交易分類", () => {
  let database: Awaited<ReturnType<typeof createTestD1>>;
  beforeAll(async () => {
    database = await createTestD1();
  }, 60_000);
  afterAll(() => database?.mf.dispose());

  it("ID 含中文與符號時，指定與移除都對到同一筆", async () => {
    const id =
      "bank:main:history:2025-01-06|06:40:41|-200|轉出 · 跨行700-****0000|1";
    const send = (method: "PUT" | "DELETE") =>
      classificationRoutes.request(
        `/classification/overrides/bank_transaction/${encodeURIComponent(id)}`,
        {
          method,
          headers: { "Content-Type": "application/json" },
          ...(method === "PUT" && {
            body: JSON.stringify({ categoryId: "software" }),
          }),
        },
        { DB: database.binding },
      );
    expect((await send("PUT")).status).toBe(200);
    expect(
      await listClassificationOverrides(database.binding, [id]),
    ).toMatchObject([{ target_id: id, category_id: "software" }]);
    expect((await send("DELETE")).status).toBe(200);
    expect(await listClassificationOverrides(database.binding, [id])).toEqual(
      [],
    );
  });
});
