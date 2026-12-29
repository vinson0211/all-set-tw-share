import type { Hono } from "hono";
import { type AssetOwnerInput } from "@taiwan-fin-hub/shared";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { AppBindings } from "../../platform/env";
import { honoFactory } from "../../platform/hono";
import { validationHook } from "../../platform/validation";
import { safelyRefreshNextStockPrice } from "../stock-prices/service";
import { setAssetOwner } from "./service";

const id = z.string().min(1).max(256);
const targets = z
  .array(
    z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("bank"), accountId: id }),
      z.object({
        kind: z.literal("broker"),
        brokerNo: id,
        brokerAccount: id,
      }),
    ]),
  )
  .min(1)
  .max(50);
const ownerSchema = z.object({
  targets,
  owner: z.string().trim().min(1).max(64),
});

export const trackedOnlyRoutes = honoFactory.createApp();
registerTrackedOnlyRoutes(trackedOnlyRoutes);

function registerTrackedOnlyRoutes(api: Hono<AppBindings>) {
  api.put(
    "/asset-owners",
    zValidator(
      "json",
      ownerSchema,
      validationHook("INVALID_REQUEST", "Asset owner is invalid."),
    ),
    async (c) => {
      await setAssetOwner(
        c.env.DB,
        c.req.valid("json") satisfies AssetOwnerInput,
      );
      try {
        c.executionCtx.waitUntil(safelyRefreshNextStockPrice(c.env.DB));
      } catch {
        // 測試環境未提供 ExecutionContext；正式環境另有排程補抓。
      }
      return c.json({ success: true });
    },
  );
}
