import app from "../apps/worker/src";
import { start } from "./runtime";
export async function harness(
  beforePersonUpgrade?: Parameters<typeof start>[2],
) {
  const { mf, keys, env } = await start(false, false, beforePersonUpgrade);
  function client() {
    let cookie = "",
      csrf = "";
    async function req(
      path: string,
      body?: unknown,
      options: {
        method?: string;
        headers?: Record<string, string>;
        key?: string;
        version?: number;
      } = {},
    ) {
      const headers: Record<string, string> = {
        Origin: env.ALLOWED_ORIGIN,
        Cookie: cookie,
        "X-CSRF-Token": csrf,
        "Idempotency-Key": options.key ?? crypto.randomUUID(),
        "Content-Type": "application/json",
        ...(options.version
          ? { "If-Match": '"v' + options.version + '"' }
          : {}),
        ...options.headers,
      };
      const r = await app.request(
        env.ALLOWED_ORIGIN + "/api/v1/" + path,
        {
          method: options.method ?? (body ? "POST" : "GET"),
          headers,
          body:
            body instanceof Blob ? body : body ? JSON.stringify(body) : null,
        },
        env,
      );
      const json =
        !r.headers.get("Content-Type")?.includes("application/json") ||
        r.status === 204
          ? {}
          : ((await r.json()) as {
              data?: { csrfToken?: string; id?: string; role?: string };
              error?: { code: string };
            });
      if (json.data?.csrfToken) {
        csrf = json.data.csrfToken;
        cookie = r.headers.get("set-cookie")?.split(";")[0] ?? cookie;
      }
      return { response: r, status: r.status, ...json, headers: r.headers };
    }
    return {
      req,
      login: (passcode = keys.admin, rememberMe = false) =>
        req("auth/login", { passcode, rememberMe }),
    };
  }
  return { client, keys, env, dispose: () => mf.dispose() };
}
