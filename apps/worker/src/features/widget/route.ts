import type { WidgetResponse } from "@taiwan-fin-hub/shared";
import { honoFactory } from "../../platform/hono";
import { getWidget } from "./service";

export const widgetRoutes = honoFactory.createApp();

/** 手機小工具的 service token 只能讀這一個 API，見 middleware/access.ts。 */
widgetRoutes.get("/widget", async (c) => {
  c.header("Cache-Control", "no-store");
  return c.json(
    (await getWidget(c.env.DB, c.get("accessEmail"))) satisfies WidgetResponse,
  );
});
