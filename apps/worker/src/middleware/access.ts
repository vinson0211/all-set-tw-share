import { verifyAccessIdentity } from "../platform/access-auth";
import type { Env } from "../platform/env";
import { honoFactory } from "../platform/hono";
import { isDemoMode, jsonError } from "../platform/http";

const LOCAL_DEV_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isLocalDevRequest(
  request: Request,
  env: Pick<Env, "LOCAL_DEV_MODE">,
) {
  const enabled =
    env.LOCAL_DEV_MODE === true ||
    (typeof env.LOCAL_DEV_MODE === "string" &&
      ["1", "true", "yes", "on"].includes(
        env.LOCAL_DEV_MODE.trim().toLowerCase(),
      ));

  return enabled && LOCAL_DEV_HOSTS.has(new URL(request.url).hostname);
}

/** service token 唯一能讀的路徑。 */
const SERVICE_TOKEN_PATH = "/api/widget";

function requireAccessSecrets(
  env: Env,
): asserts env is Env & { TEAM_DOMAIN: string } {
  if (!env.TEAM_DOMAIN || (!env.POLICY_AUD && !env.POLICY_AUDS)) {
    throw new Error(
      "TEAM_DOMAIN and POLICY_AUD or POLICY_AUDS are required unless DEMO_MODE is enabled.",
    );
  }
}

export const accessMiddleware = honoFactory.createMiddleware(
  async (c, next) => {
    if (isDemoMode(c.env) || isLocalDevRequest(c.req.raw, c.env)) {
      await next();
      return;
    }

    requireAccessSecrets(c.env);
    const identity = await verifyAccessIdentity(c.req.raw, c.env);
    if (!identity.ok) {
      return c.json(
        {
          success: false,
          error: {
            code: "UNAUTHORIZED",
            message: identity.message,
          },
        },
        401,
      );
    }

    // 沒有 email 的是 service token（手機小工具用的鑰匙），只能讀取小工具的摘要。
    if (
      !identity.email &&
      (c.req.method !== "GET" ||
        new URL(c.req.url).pathname !== SERVICE_TOKEN_PATH)
    )
      return jsonError(
        "SERVICE_TOKEN_FORBIDDEN",
        "這把鑰匙不能使用這個功能。",
        403,
      );

    if (identity.email) c.set("accessEmail", identity.email);
    await next();
  },
);
