import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import assert from "node:assert/strict";

const safe = z.string().regex(/^[a-z][a-z0-9-]{1,61}[a-z0-9]$/);
const targetSchema = z.strictObject({
  name: safe,
  instanceId: z.uuid(),
  database: safe,
  databaseId: z.uuid(),
  bucket: safe,
  origin: z.url().refine((v) => {
    const url = new URL(v);
    return (
      url.origin === v &&
      url.protocol === "https:" &&
      !url.port &&
      /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(url.hostname)
    );
  }),
  namespace: z.string().regex(/^[1-9]\d{0,8}$/),
  authVersion: z.string().regex(/^[1-9]\d*$/),
  environment: z.enum(["staging", "production"]),
});
export const requiredSecrets = [
  "ADMIN_PASSCODE_VERIFIER",
  "VIEWER_PASSCODE_VERIFIER",
  "CSRF_SECRET",
  "RATE_KEY_SECRET",
];
export const configPath = "dist/familyroots/target.json";

export function cloudTarget(env) {
  for (const key of [...requiredSecrets, "ADMIN_PASSCODE", "VIEWER_PASSCODE"]) {
    assert(
      !Object.hasOwn(env, key) && !Object.hasOwn(env, "VITE_" + key),
      key + " must never be in the build environment",
    );
  }
  const input = {
    name: "familyroots",
    instanceId: env.FR_INSTANCE_ID,
    database: env.FR_DATABASE_NAME,
    databaseId: env.FR_DATABASE_ID,
    bucket: env.FR_BUCKET,
    origin: env.FR_ORIGIN,
    namespace: env.FR_NAMESPACE_ID,
    authVersion: env.FR_AUTH_VERSION,
    environment: env.FR_ENV,
  };
  const result = targetSchema.safeParse(input);
  if (!result.success)
    throw Error(
      "Missing or invalid Workers Builds settings: " +
        result.error.issues.map((i) => i.path.join(".")).join(", "),
    );
  const t = result.data;
  assert(
    !/\.(?:invalid|localhost|test|example|workers\.dev)$/.test(t.origin) &&
      !/(?:\/\/|\.)example\.(?:org|net|com)$/.test(t.origin),
    "FR_ORIGIN must be your HTTPS custom domain",
  );
  assert(
    t.database !== "familyroots-local" && t.bucket !== "familyroots-local",
    "Local bindings cannot be deployed",
  );
  assert(
    ![t.instanceId, t.databaseId].some((id) =>
      /^(?:00000000|11111111|22222222)-/.test(id),
    ) && t.instanceId.toLowerCase() !== t.databaseId.toLowerCase(),
    "Replace the example IDs with distinct UUIDs",
  );
  return t;
}

export function deploymentConfig(input, cloud = false) {
  const target = targetSchema.parse(input);
  const root = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
  assert(
    !target.databaseId.startsWith("00000000-") &&
      target.bucket !== root.r2_buckets[0].bucket_name,
  );
  assert(
    !target.name.includes("demo") &&
      (cloud ? target.name === root.name : target.name !== root.name),
  );
  assert(
    !root.routes &&
      !root.route &&
      root.workers_dev === false &&
      root.preview_urls === false,
  );
  return {
    name: target.name,
    main: "index.js",
    no_bundle: true,
    compatibility_date: root.compatibility_date,
    workers_dev: false,
    preview_urls: false,
    assets: { ...root.assets, directory: "../client" },
    d1_databases: [
      {
        binding: "DB",
        database_name: target.database,
        database_id: target.databaseId,
        migrations_dir: "../../migrations",
      },
    ],
    r2_buckets: [{ binding: "MEDIA", bucket_name: target.bucket }],
    ratelimits: [{ ...root.ratelimits[0], namespace_id: target.namespace }],
    vars: {
      APP_ENV: target.environment,
      INSTANCE_ID: target.instanceId,
      AUTH_VERSION: target.authVersion,
      ALLOWED_ORIGIN: target.origin,
    },
    ...(cloud ? { secrets: { required: requiredSecrets } } : {}),
  };
}
export function writeTarget(config) {
  assert(
    existsSync("dist/familyroots/index.js") &&
      existsSync("dist/client/index.html") &&
      !existsSync("dist/familyroots/.dev.vars"),
    "Missing or unsafe build output",
  );
  writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n", {
    mode: 0o600,
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const input = JSON.parse(
    readFileSync(process.argv[2] ?? ".private/target.json", "utf8"),
  );
  writeTarget(deploymentConfig(input));
  console.log("Prepared CLI configuration. No deployment performed.");
}
