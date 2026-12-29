import type { Hono } from "hono";
import type { InvestmentCostInput } from "@taiwan-fin-hub/shared";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { AppBindings } from "../../platform/env";
import { honoFactory } from "../../platform/hono";
import {
  encodePageCursor,
  jsonError,
  parseKeysetPagination,
  setKeysetPaginationHeaders,
} from "../../platform/http";
import {
  monthRangeQuerySchema,
  resolveMonthDateRange,
} from "../../platform/month-range";
import { validationHook } from "../../platform/validation";
import {
  InvestmentHoldingNotFoundError,
  getInvestmentPage,
  getInvestmentTransactionPage,
  getInvestmentTransactionsRange,
  setInvestmentCosts,
} from "./service";

const investmentPageCursorSchema = z.object({
  asOfDate: z.string(),
  assetType: z.string(),
  name: z.string(),
  id: z.string(),
});

const transactionPageCursorSchema = z.object({
  effectiveDate: z.string(),
  updatedAt: z.string(),
  id: z.string(),
});

const costSchema = z.strictObject({
  brokerNo: z.string().min(1).max(64),
  brokerAccount: z.string().min(1).max(64),
  costs: z
    .array(
      z.strictObject({
        symbol: z.string().min(1).max(32),
        averageCost: z.number().positive().max(1_000_000).nullable(),
      }),
    )
    .min(1)
    .max(100),
});

export const investmentRoutes = honoFactory.createApp();
registerInvestmentRoutes(investmentRoutes);

function registerInvestmentRoutes(api: Hono<AppBindings>) {
  api.get("/investments", async (c) => {
    const { limit, cursor } = parseKeysetPagination(
      c.req.query(),
      investmentPageCursorSchema,
      100,
    );
    const page = await getInvestmentPage(c.env.DB, limit, cursor);
    setKeysetPaginationHeaders((name, value) => c.header(name, value), {
      hasMore: page.hasMore,
      nextCursor:
        page.hasMore && page.last
          ? encodePageCursor({
              asOfDate: page.last.asOfDate,
              assetType: page.last.assetType,
              name: page.last.name,
              id: page.last.id,
            })
          : undefined,
    });
    return c.json(page.positions);
  });

  api.put(
    "/investment-costs",
    zValidator(
      "json",
      costSchema,
      validationHook("INVALID_REQUEST", "Investment cost is invalid."),
    ),
    async (c) => {
      try {
        await setInvestmentCosts(
          c.env.DB,
          c.req.valid("json") satisfies InvestmentCostInput,
        );
      } catch (error) {
        if (error instanceof InvestmentHoldingNotFoundError)
          return jsonError(
            "INVESTMENT_NOT_FOUND",
            "集保裡找不到這檔股票，不能填成本。",
            404,
          );
        throw error;
      }
      return c.json({ success: true });
    },
  );

  api.get(
    "/investment-transactions",
    zValidator(
      "query",
      monthRangeQuerySchema,
      validationHook("INVALID_REQUEST", "Invalid month range."),
    ),
    async (c) => {
      const range = resolveMonthDateRange(c.req.valid("query"));
      if (range)
        return c.json(await getInvestmentTransactionsRange(c.env.DB, range));

      const { limit, cursor } = parseKeysetPagination(
        c.req.query(),
        transactionPageCursorSchema,
        100,
      );
      const page = await getInvestmentTransactionPage(c.env.DB, limit, cursor);
      setKeysetPaginationHeaders((name, value) => c.header(name, value), {
        hasMore: page.hasMore,
        nextCursor:
          page.hasMore && page.last
            ? encodePageCursor({
                effectiveDate: page.last.effectiveDate,
                updatedAt: page.last.updatedAt,
                id: page.last.id,
              })
            : undefined,
      });
      return c.json(page.transactions);
    },
  );
}
