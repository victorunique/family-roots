import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { z } from "zod";
import assert from "node:assert/strict";
const file = process.argv[2] ?? ".private/target.json";
const safe = z.string().regex(/^[a-z][a-z0-9-]{2,60}$/);
const target = z
  .strictObject({
    name: safe,
    instanceId: z.uuid(),
    database: safe,
    databaseId: z.uuid(),
    bucket: safe,
    origin: z
      .url()
      .refine((v) => new URL(v).origin === v && v.startsWith("https://")),
    namespace: z.string().regex(/^[1-9]\d{0,8}$/),
    authVersion: z.string().regex(/^[1-9]\d*$/),
    environment: z.enum(["staging", "production"]),
  })
  .parse(JSON.parse(readFileSync(file, "utf8")));
const root = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
assert(
  !target.databaseId.startsWith("00000000-") &&
    target.bucket !== root.r2_buckets[0].bucket_name,
);
assert(!target.name.includes("demo") && target.name !== root.name);
const dir = "dist/familyroots/";
assert(
  existsSync(dir + "index.js") &&
    existsSync("dist/client/index.html") &&
    !existsSync(dir + ".dev.vars"),
);
const output = {
  ...root,
  name: target.name,
  main: "index.js",
  no_bundle: true,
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
};
writeFileSync(dir + "target.json", JSON.stringify(output, null, 2) + "\n", {
  mode: 0o600,
});
console.log(
  "Prepared local configuration for " +
    target.environment +
    ". No deployment performed.",
);
