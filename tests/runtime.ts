import { Miniflare } from "miniflare";
import { readFileSync, readdirSync } from "node:fs";
import { unstable_splitSqlQuery } from "wrangler";
import { credentials } from "../scripts/credentials.mjs";
import type { Env } from "../apps/worker/src/core";
export async function start(
  browser = false,
  production = false,
  beforePersonUpgrade?: (env: Env) => Promise<void>,
) {
  const keys = credentials();
  const base = {
    ...keys.bindings,
    APP_ENV: production ? "production" : "test",
    INSTANCE_ID: crypto.randomUUID(),
    AUTH_VERSION: "1",
    ALLOWED_ORIGIN: "http://localhost:5173",
  };
  function options(port: number) {
    return {
      modules: true as const,
      compatibilityDate: "2026-07-30",
      d1Databases: ["DB"],
      r2Buckets: ["MEDIA"],
      host: "127.0.0.1",
      https: production,
      port,
      ...(browser
        ? {
            scriptPath: "dist/familyroots/index.js",
            bindings: base,
            assets: {
              directory: "dist/client",
              run_worker_first: ["/api", "/api/*"],
              routerConfig: {
                has_user_worker: true,
                static_routing: { user_worker: ["/api", "/api/*"] },
              },
              assetConfig: {
                not_found_handling: "single-page-application" as const,
              },
            },
            ratelimits: {
              AUTH_RATE_LIMIT: {
                namespace_id: "123",
                simple: { limit: 5, period: 60 as const },
              },
            },
          }
        : { script: "export default {fetch(){return new Response()}}" }),
    };
  }
  const mf = new Miniflare(options(0));
  try {
    const url = (await mf.ready).origin;
    if (browser) {
      base.ALLOWED_ORIGIN = url;
      await mf.setOptions(options(Number(new URL(url).port)));
    }
    const env: Env = {
      ...base,
      ...(await mf.getBindings<Pick<Env, "DB" | "MEDIA">>()),
      AUTH_RATE_LIMIT: { limit: async () => ({ success: true }) },
    };
    for (const name of readdirSync("migrations")
      .filter((x) => x.endsWith(".sql"))
      .sort()) {
      if (name === "0006_person_fields.sql") await beforePersonUpgrade?.(env);
      const statements = unstable_splitSqlQuery(
        readFileSync("migrations/" + name, "utf8"),
      );
      await env.DB.batch(statements.map((s) => env.DB.prepare(s)));
    }
    return { url, keys, mf, env };
  } catch (error) {
    await mf.dispose();
    throw error;
  }
}
