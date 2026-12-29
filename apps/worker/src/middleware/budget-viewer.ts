import { budgetViewer, getBudgetSettings } from "../features/budget/viewer";
import { honoFactory } from "../platform/hono";
import { jsonError } from "../platform/http";

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * 在預算設定中登記為老婆的登入者，預設只能使用預算 API；
 * 開放其他頁面時也只能讀取。各分頁的權限由預算 service 檢查。
 */
export const budgetViewerMiddleware = honoFactory.createMiddleware(
  async (c, next) => {
    const email = c.get("accessEmail");
    if (!email) return next();
    const { pathname } = new URL(c.req.url);
    const settings = await getBudgetSettings(c.env.DB);
    if (
      budgetViewer(settings, email) === "owner" ||
      pathname === "/api/runtime" ||
      pathname === "/api/budget" ||
      pathname.startsWith("/api/budget/") ||
      (pathname === "/api/insurance/policies" &&
        READ_METHODS.has(c.req.method)) ||
      (pathname.startsWith("/api/insurance/") &&
        READ_METHODS.has(c.req.method)) ||
      (pathname.startsWith("/api/") &&
        settings.partnerOtherPages === "view" &&
        READ_METHODS.has(c.req.method))
    )
      return next();
    return jsonError("BUDGET_FORBIDDEN", "這個帳號只能使用預算頁。", 403);
  },
);
