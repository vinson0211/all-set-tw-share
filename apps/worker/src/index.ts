import {
  refreshBankResultsAfterWrite,
  safelyRefreshBankResults,
} from "./features/bank/service";
import { activityRoutes } from "./features/activity/route";
import { bankCalculationRoutes } from "./features/bank/calculation-route";
import { cardStatementRoutes } from "./features/bank/card-statements";
import { bankHistoryImportRoutes } from "./features/bank/history-import";
import { bankNoteRoutes } from "./features/bank/note-route";
import { bankRoutes } from "./features/bank/route";
import { budgetRoutes } from "./features/budget/route";
import { safelySendBudgetAlerts } from "./features/budget/service";
import { budgetViewer, getBudgetSettings } from "./features/budget/viewer";
import { classificationRoutes } from "./features/classification/route";
import { connectorRoutes } from "./features/connectors/route";
import { exchangeRateRoutes } from "./features/exchange-rates/route";
import { investmentRoutes } from "./features/investments/route";
import { insuranceRoutes } from "./features/insurance/route";
import { invoiceRoutes } from "./features/invoices/route";
import { manualAssetRoutes } from "./features/manual-assets/route";
import { manualTransactionRoutes } from "./features/manual-transactions/route";
import { createMcpRoutes } from "./features/mcp/route";
import { netWorthRoutes } from "./features/net-worth/route";
import { safelyRefreshNextStockPrice } from "./features/stock-prices/service";
import { stockQuoteRoutes } from "./features/stock-quotes/route";
import { safelyRefreshStockQuotes } from "./features/stock-quotes/service";
import { usStockRoutes } from "./features/us-stocks/route";
import { safelyRefreshUsStocks } from "./features/us-stocks/service";
import { trackedOnlyRoutes } from "./features/tracked-only/route";
import { notificationRoutes } from "./features/notifications/route";
import { ocrRoutes } from "./features/ocr/route";
import { syncRoutes } from "./features/sync/route";
import { syncReportRoutes } from "./features/sync/reports/route";
import { refreshBankResultsAfterQueue } from "./features/sync/scheduling/batch-finalization";
import { syncScheduleRoutes } from "./features/sync/scheduling/route";
import {
  consumeScheduledSyncQueue,
  enqueueScheduledSync,
} from "./features/sync/scheduling/queue";
import { widgetRoutes } from "./features/widget/route";
import { accessMiddleware } from "./middleware/access";
import { budgetViewerMiddleware } from "./middleware/budget-viewer";
import { safelyKickAiClassification } from "./features/classification/ai-service";
import { safelyKickRecurringMerchants } from "./features/classification/recurring-merchant-service";
import { connectorContextMiddleware } from "./middleware/connector-context";
import type { RuntimeResponse } from "@taiwan-fin-hub/shared";
import type { Env, SyncQueueMessage } from "./platform/env";
import { honoFactory } from "./platform/hono";
import {
  apiErrorResponse,
  demoReadOnlyMiddleware,
  isDemoMode,
} from "./platform/http";

export { MegabankEgress } from "./platform/megabank-egress-object";
export { FubonEgress } from "./platform/fubon-egress-object";
export { CryptoBrowserEgress } from "./platform/crypto-browser-egress-object";

export const app = honoFactory.createApp();
export const api = honoFactory.createApp();

api.use("*", accessMiddleware);
api.use("*", budgetViewerMiddleware);
api.use("*", demoReadOnlyMiddleware);
api.use("*", async (c, next) => {
  await next();
  if (
    c.res.status >= 400 ||
    ["GET", "HEAD", "OPTIONS"].includes(c.req.method) ||
    isDemoMode(c.env)
  ) {
    return;
  }
  let executionCtx: typeof c.executionCtx | undefined;
  try {
    executionCtx = c.executionCtx;
  } catch {
    // 測試環境未提供 ExecutionContext。
  }
  executionCtx?.waitUntil(refreshBankResultsAfterWrite(c.env.DB));
});
api.use("/connectors/:connectorId/*", connectorContextMiddleware);

api.route("/", manualAssetRoutes);
api.route("/", manualTransactionRoutes);
api.route("/", exchangeRateRoutes);
api.route("/", invoiceRoutes);
api.route("/", insuranceRoutes);
api.route("/", classificationRoutes);
api.route("/", activityRoutes);
api.route("/", bankCalculationRoutes);
api.route("/", bankNoteRoutes);
api.route("/", bankHistoryImportRoutes);
api.route("/", cardStatementRoutes);
api.get("/runtime", async (c) => {
  const email = c.get("accessEmail");
  const settings = email ? await getBudgetSettings(c.env.DB) : undefined;
  return c.json({
    demoMode: isDemoMode(c.env),
    budgetOnly:
      settings !== undefined &&
      settings.partnerOtherPages === "none" &&
      budgetViewer(settings, email) === "partner",
  } satisfies RuntimeResponse);
});
api.route("/", ocrRoutes);
api.route("/", investmentRoutes);
api.route("/", stockQuoteRoutes);
api.route("/", usStockRoutes);
api.route("/", bankRoutes);
api.route("/", netWorthRoutes);
api.route("/", trackedOnlyRoutes);
api.route("/", budgetRoutes);
api.route("/", widgetRoutes);
api.route("/", notificationRoutes);
api.route("/", connectorRoutes);
api.route("/", syncScheduleRoutes);
api.route("/", syncReportRoutes);
api.route("/", syncRoutes);

api.onError(apiErrorResponse);
app.route("/api", api);
app.use("/mcp", accessMiddleware);
app.use("/mcp", budgetViewerMiddleware);
app.route("/mcp", createMcpRoutes(api));
app.get("*", async (c) => c.env.ASSETS.fetch(c.req.raw));

export default {
  fetch: app.fetch,
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(enqueueScheduledSync(env));
    if (!isDemoMode(env)) ctx.waitUntil(safelyRefreshBankResults(env.DB));
    if (!isDemoMode(env)) ctx.waitUntil(safelyRefreshNextStockPrice(env.DB));
    if (!isDemoMode(env)) ctx.waitUntil(safelyRefreshStockQuotes(env.DB));
    if (!isDemoMode(env)) ctx.waitUntil(safelyRefreshUsStocks(env.DB));
    // Demo deployments never start background work.
    if (!isDemoMode(env)) {
      ctx.waitUntil(safelyKickAiClassification(env));
      ctx.waitUntil(safelyKickRecurringMerchants(env));
    }
  },
  async queue(batch: MessageBatch<SyncQueueMessage>, env) {
    const { aiScanContinues } = await consumeScheduledSyncQueue(batch, env);
    // AI 掃描未結束時會接著處理下一則訊息，完成或暫停後再一併重算。
    if (!isDemoMode(env) && !aiScanContinues) {
      const batchFinished = await refreshBankResultsAfterQueue(env.DB);
      if (batchFinished) await safelySendBudgetAlerts(env);
    }
  },
} satisfies ExportedHandler<Env, SyncQueueMessage>;
