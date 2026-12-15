import { checkMigrations } from "./migrate-cloudflare.mjs";
import { existsSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
assert.equal(process.versions.node.split(".")[0], "24", "Use Node 24");
assert.equal(config.name, "familyroots");
assert.equal(config.d1_databases.length, 1);
assert.equal(config.r2_buckets.length, 1);
assert(!config.env && !config.route);
assert.equal(config.vars.APP_ENV, "local");
assert.match(config.vars.ALLOWED_ORIGIN, /^http:\/\/localhost:\d+$/);
assert.deepEqual(config.assets.run_worker_first, ["/api", "/api/*"]);
assert(!config.routes && !config.workers_dev && !config.preview_urls);
for (const resource of [...config.d1_databases, ...config.r2_buckets])
  assert(!resource.remote);
assert(!existsSync(".github/workflows"));
checkMigrations();
for (const name of Object.keys(config.vars))
  assert(!/PASSCODE|SECRET/.test(name));
const ids = new Set(
  readFileSync("docs/PRD.md", "utf8").match(/(?:N?FR)-[A-Z0-9]+-\d{3}/g),
);
const matrix = JSON.parse(readFileSync("tests/traceability.json", "utf8"));
assert.deepEqual(new Set(Object.keys(matrix)), ids);
for (const row of Object.values(matrix))
  for (const file of row.tests) assert(existsSync(file), file);
console.log(ids.size, "requirements tracked. Local configuration checked.");
