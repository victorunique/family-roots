import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  context,
  fingerprint,
  receipt,
  wrangler,
} from "./build-cloudflare.mjs";
import { checkMigrations, migrationArgs } from "./migrate-cloudflare.mjs";
import { configPath } from "./prepare-deploy.mjs";

export function deploy(env, run = wrangler) {
  const metadata = context(env);
  checkMigrations();
  assert.deepEqual(
    JSON.parse(readFileSync(configPath, "utf8")),
    metadata.config,
    "Deployment target changed",
  );
  assert.deepEqual(
    JSON.parse(readFileSync(receipt, "utf8")),
    { ...metadata, sha: fingerprint() },
    "Build ID, commit or artifacts changed. Rebuild before deploying.",
  );
  console.log(
    "Applying reviewed D1 migrations",
    metadata.config.vars.APP_ENV,
    metadata.commit,
  );
  run(migrationArgs());
  console.log("D1 ready. Deploying FamilyRoots");
  run(["deploy", "--config", configPath]);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  deploy(process.env);
