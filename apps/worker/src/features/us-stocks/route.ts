import type { UsStockHoldingInput } from "@taiwan-fin-hub/shared";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { honoFactory } from "../../platform/hono";
import { jsonError } from "../../platform/http";
import { validationHook } from "../../platform/validation";
import { UsStockNotFoundError, setUsStockHoldings } from "./service";

const holdingsSchema = z.strictObject({
  brokerNo: z.string().min(1).max(64),
  brokerAccount: z.string().min(1).max(64),
  holdings: z
    .array(
      z
        .strictObject({
          symbol: z
            .string()
            .trim()
            .toUpperCase()
            .regex(/^[A-Z][A-Z0-9]{0,5}(?:\.[A-Z])?$/),
          quantity: z.number().min(0).max(100_000_000),
          cost: z.number().min(0).max(1_000_000_000),
        })
        .refine((row) => row.quantity === 0 || row.cost > 0),
    )
    .min(1)
    .max(50),
});

export const usStockRoutes = honoFactory.createApp();

usStockRoutes.put(
  "/us-stocks",
  zValidator(
    "json",
    holdingsSchema,
    validationHook("INVALID_REQUEST", "US stock holding is invalid."),
  ),
  async (c) => {
    try {
      await setUsStockHoldings(
        c.env.DB,
        c.req.valid("json") satisfies UsStockHoldingInput,
      );
    } catch (error) {
      if (error instanceof UsStockNotFoundError)
        return jsonError(
          "US_STOCK_NOT_FOUND",
          `查不到 ${error.symbol} 的美股股價。請確認代號，或稍後再試。`,
          404,
        );
      throw error;
    }
    return c.json({ success: true });
  },
);
