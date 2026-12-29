import {
  BUDGET_ACCESS_LEVELS,
  BUDGET_BUCKETS,
  BUDGET_CHARGE_INTERVALS,
  BUDGET_OWNER_KINDS,
  type BudgetAccountInput,
  type BudgetAssignmentInput,
  type BudgetCardInput,
  type BudgetMoveInput,
  type BudgetPlanInput,
  type BudgetPotInput,
  type BudgetResponse,
  type BudgetSettingsInput,
} from "@taiwan-fin-hub/shared";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { honoFactory } from "../../platform/hono";
import { apiErrorResponse, jsonError } from "../../platform/http";
import { validationHook } from "../../platform/validation";
import {
  BudgetCardNotFoundError,
  BudgetForbiddenError,
  BudgetMoveError,
  BudgetOwnerError,
  BudgetPotNotFoundError,
  changeAccounts,
  changeAssignment,
  changeCard,
  changeOwnerTab,
  changePlan,
  changePot,
  changeSettings,
  createCard,
  createMove,
  createOwnerTab,
  createPots,
  getBudget,
  getCardImage,
  removeCard,
  removeMove,
  removePot,
} from "./service";

const MAX_AMOUNT = 1_000_000_000;
const id = z.string().min(1).max(512);
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const owner = z.string().trim().min(1).max(64);
const access = z.enum(BUDGET_ACCESS_LEVELS);
const keyword = z.string().trim().min(2).max(40);
const text = (max: number) => z.string().trim().min(1).max(max).nullable();

const potSchema = z.strictObject({
  owner,
  bucket: z.enum(BUDGET_BUCKETS),
  name: z.string().trim().min(1).max(30),
  accountId: id.nullable(),
  toAccountId: id.nullable(),
  toLabel: text(30),
  dayOfMonth: z.number().int().min(1).max(31).nullable(),
  target: z.number().int().positive().max(MAX_AMOUNT).nullable(),
  categoryIds: z.array(z.string().min(1).max(128)).max(30),
  keywords: z.array(keyword).max(50),
  charges: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1).max(30),
        date: z.iso.date(),
        everyMonths: z.literal(BUDGET_CHARGE_INTERVALS),
        amount: z.number().positive().max(MAX_AMOUNT).nullable().optional(),
        currency: z.enum(["TWD", "USD"]).optional(),
        paidFrom: text(30),
        payment: text(40).optional(),
        foreignFee: z.boolean().optional(),
      }),
    )
    .max(30),
});
const planSchema = z.strictObject({
  month,
  amounts: z
    .array(
      z.strictObject({
        potId: id,
        amount: z.number().int().min(0).max(MAX_AMOUNT),
      }),
    )
    .min(1)
    .max(100),
});
const moveSchema = z
  .strictObject({
    month,
    fromPotId: id.nullable(),
    fromOwner: owner.nullable(),
    toPotId: id,
    amount: z.number().int().positive().max(MAX_AMOUNT),
  })
  .refine(
    (value) =>
      value.fromPotId !== value.toPotId &&
      (value.fromPotId === null) !== (value.fromOwner === null),
  );
const assignmentSchema = z.strictObject({
  transactionId: id,
  target: z.union([
    z.strictObject({ potId: id }),
    z.literal("auto"),
    z.literal("ignore"),
  ]),
  keyword: keyword.optional(),
});
const accountsSchema = z.strictObject({
  accounts: z
    .array(
      z.strictObject({
        accountId: id,
        owner: owner.nullable(),
        purpose: text(40),
      }),
    )
    .min(1)
    .max(100),
});
/** 前端已把圖片縮小；上限留給沒有壓縮好的情況。 */
const MAX_IMAGE_LENGTH = 200_000;
const cardSchema = z.strictObject({
  owner,
  name: z.string().trim().min(1).max(30),
  accountId: id.nullable(),
  last4: z
    .string()
    .regex(/^\d{4}$/)
    .nullable(),
  bill: z
    .strictObject({
      amount: z.number().positive().max(MAX_AMOUNT),
      currency: z.enum(["TWD", "USD"]),
      dueDate: z.iso.date(),
    })
    .nullable(),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/)
    .nullable(),
  image: z
    .string()
    .max(MAX_IMAGE_LENGTH)
    .regex(/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/)
    .nullable()
    .optional(),
});
const settingsSchema = z
  .strictObject({
    warnPercent: z.number().int().min(0).max(50),
    push: z.boolean(),
    overspend: z.enum(["carry", "reset"]),
    partnerEmail: z
      .email()
      .transform((value) => value.toLowerCase())
      .nullable(),
    partnerOwnerId: owner.nullable(),
    access: z.record(owner, access),
    partnerOtherPages: z.enum(["none", "view"]),
  })
  .partial();

const invalid = validationHook("INVALID_REQUEST", "Budget data is invalid.");

export const budgetRoutes = honoFactory.createApp();

budgetRoutes.onError((error) => {
  if (error instanceof BudgetForbiddenError)
    return jsonError("BUDGET_FORBIDDEN", "沒有權限修改這個分頁。", 403);
  if (error instanceof BudgetPotNotFoundError)
    return jsonError("BUDGET_POT_NOT_FOUND", "找不到這個預算項目。", 404);
  if (error instanceof BudgetCardNotFoundError)
    return jsonError("BUDGET_CARD_NOT_FOUND", "找不到這張卡。", 404);
  if (error instanceof BudgetMoveError)
    return jsonError(
      "BUDGET_MOVE_INVALID",
      "收入和轉給其他分頁的項目不能直接調撥。",
      400,
    );
  if (error instanceof BudgetOwnerError)
    return jsonError("BUDGET_OWNER_NOT_FOUND", error.message, 404);
  return apiErrorResponse(error);
});

budgetRoutes.get(
  "/budget",
  zValidator("query", z.object({ month }), invalid),
  async (c) =>
    c.json(
      (await getBudget(
        c.env.DB,
        c.req.valid("query").month,
        c.get("accessEmail"),
      )) satisfies BudgetResponse,
    ),
);

budgetRoutes.post(
  "/budget/pots",
  zValidator(
    "json",
    z.strictObject({ pots: z.array(potSchema).min(1).max(30) }),
    invalid,
  ),
  async (c) => {
    const pots = c.req.valid("json").pots satisfies BudgetPotInput[];
    return c.json({
      ids: await createPots(c.env.DB, c.get("accessEmail"), pots),
    });
  },
);

budgetRoutes.put(
  "/budget/pots/:id",
  zValidator("json", potSchema, invalid),
  async (c) => {
    await changePot(
      c.env.DB,
      c.get("accessEmail"),
      c.req.param("id"),
      c.req.valid("json"),
    );
    return c.json({ success: true });
  },
);

budgetRoutes.delete("/budget/pots/:id", async (c) => {
  await removePot(c.env.DB, c.get("accessEmail"), c.req.param("id"));
  return c.json({ success: true });
});

budgetRoutes.put(
  "/budget/plan",
  zValidator("json", planSchema, invalid),
  async (c) => {
    await changePlan(
      c.env.DB,
      c.get("accessEmail"),
      c.req.valid("json") satisfies BudgetPlanInput,
    );
    return c.json({ success: true });
  },
);

budgetRoutes.post(
  "/budget/moves",
  zValidator("json", moveSchema, invalid),
  async (c) =>
    c.json({
      id: await createMove(
        c.env.DB,
        c.get("accessEmail"),
        c.req.valid("json") satisfies BudgetMoveInput,
      ),
    }),
);

budgetRoutes.delete("/budget/moves/:id", async (c) => {
  await removeMove(c.env.DB, c.get("accessEmail"), c.req.param("id"));
  return c.json({ success: true });
});

budgetRoutes.put(
  "/budget/assignments",
  zValidator("json", assignmentSchema, invalid),
  async (c) => {
    await changeAssignment(
      c.env.DB,
      c.get("accessEmail"),
      c.req.valid("json") satisfies BudgetAssignmentInput,
    );
    return c.json({ success: true });
  },
);

budgetRoutes.put(
  "/budget/accounts",
  zValidator("json", accountsSchema, invalid),
  async (c) => {
    const accounts = c.req.valid("json")
      .accounts satisfies BudgetAccountInput[];
    await changeAccounts(c.env.DB, c.get("accessEmail"), accounts);
    return c.json({ success: true });
  },
);

budgetRoutes.post(
  "/budget/cards",
  zValidator("json", cardSchema, invalid),
  async (c) =>
    c.json({
      id: await createCard(
        c.env.DB,
        c.get("accessEmail"),
        c.req.valid("json") satisfies BudgetCardInput,
      ),
    }),
);

budgetRoutes.put(
  "/budget/cards/:id",
  zValidator("json", cardSchema, invalid),
  async (c) => {
    await changeCard(
      c.env.DB,
      c.get("accessEmail"),
      c.req.param("id"),
      c.req.valid("json") satisfies BudgetCardInput,
    );
    return c.json({ success: true });
  },
);

budgetRoutes.delete("/budget/cards/:id", async (c) => {
  await removeCard(c.env.DB, c.get("accessEmail"), c.req.param("id"));
  return c.json({ success: true });
});

budgetRoutes.get("/budget/cards/:id/image", async (c) => {
  const image = await getCardImage(
    c.env.DB,
    c.get("accessEmail"),
    c.req.param("id"),
  );
  return c.body(image.body, 200, {
    "Content-Type": image.type,
    "X-Content-Type-Options": "nosniff",
    // 網址帶有版本，換圖後網址也會變。
    "Cache-Control": "private, max-age=31536000, immutable",
  });
});

budgetRoutes.post(
  "/budget/owners",
  zValidator(
    "json",
    z.strictObject({
      name: z.string().trim().min(1).max(20),
      kind: z.enum(BUDGET_OWNER_KINDS).default("personal"),
    }),
    invalid,
  ),
  async (c) =>
    c.json(
      await createOwnerTab(c.env.DB, c.get("accessEmail"), c.req.valid("json")),
    ),
);

budgetRoutes.put(
  "/budget/owners/:id",
  zValidator(
    "json",
    z.strictObject({ name: z.string().trim().min(1).max(20) }),
    invalid,
  ),
  async (c) => {
    await changeOwnerTab(
      c.env.DB,
      c.get("accessEmail"),
      c.req.param("id"),
      c.req.valid("json").name,
    );
    return c.json({ success: true });
  },
);

budgetRoutes.put(
  "/budget/settings",
  zValidator("json", settingsSchema, invalid),
  async (c) => {
    await changeSettings(
      c.env.DB,
      c.get("accessEmail"),
      c.req.valid("json") satisfies BudgetSettingsInput,
    );
    return c.json({ success: true });
  },
);
