import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { build, wrangler } from "./build-cloudflare.mjs";
import { configPath } from "./prepare-deploy.mjs";
import { deploy } from "./deploy-cloudflare.mjs";
import { checkMigrations, migrationArgs } from "./migrate-cloudflare.mjs";

// Exercise the wrappers without providing a deploy-capable runner.
const testEnv = {
  WORKERS_CI: "1",
  WORKERS_CI_BRANCH: "main",
  WORKERS_CI_BUILD_UUID: randomUUID(),
  WORKERS_CI_COMMIT_SHA: "0".repeat(40),
  FR_ENV: "production",
  FR_DATABASE_NAME: "fr-smoke-db",
  FR_DATABASE_ID: randomUUID(),
  FR_BUCKET: "fr-smoke-media",
  FR_ORIGIN: "https://smoke.familyroots.local",
  FR_INSTANCE_ID: randomUUID(),
  FR_NAMESPACE_ID: "9002",
  FR_AUTH_VERSION: "1",
};
build(testEnv);
const commands = [];
deploy(testEnv, (args) => commands.push(args));
assert.deepEqual(commands, [
  migrationArgs(),
  ["deploy", "--config", configPath],
]);
let calls = 0;
assert.throws(
  () =>
    deploy(testEnv, () => {
      calls++;
      throw Error("simulated D1 error");
    }),
  /simulated D1 error/,
);
assert.equal(calls, 1);
for (const override of [
  { FR_ENV: "staging" },
  { FR_BUCKET: "fr-other" },
  { WORKERS_CI_BUILD_UUID: randomUUID() },
  { WORKERS_CI_COMMIT_SHA: "a".repeat(40) },
]) {
  assert.throws(() =>
    deploy({ ...testEnv, ...override }, () => {
      calls++;
    }),
  );
}
assert.equal(calls, 1);
const dir = mkdtempSync(join(tmpdir(), "familyroots-ci-"));
try {
  for (let i = 0; i < 2; i++) wrangler(migrationArgs(dir));
  const output = wrangler([
    "d1",
    "execute",
    "DB",
    "--local",
    "--persist-to",
    dir,
    "--config",
    configPath,
    "--json",
    "--command",
    "SELECT name FROM d1_migrations ORDER BY id",
  ]);
  assert.deepEqual(
    JSON.parse(output)[0].results.map((row) => row.name),
    checkMigrations(),
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log("Local checks passed. No remote migration or deploy.");
