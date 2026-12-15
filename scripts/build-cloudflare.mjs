import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  configPath,
  deploymentConfig,
  writeTarget,
} from "./prepare-deploy.mjs";

export const receipt = "dist/familyroots/build-receipt.json";
export function context(env) {
  assert(
    env.WORKERS_CI === "1" && env.WORKERS_CI_BRANCH === "main",
    "Workers Builds on main required",
  );
  assert(
    /^[0-9a-f]{40}$/i.test(env.WORKERS_CI_COMMIT_SHA ?? "") &&
      env.WORKERS_CI_BUILD_UUID,
    "Missing Workers Builds metadata",
  );
  assert(
    !env.CLOUDFLARE_ENV &&
      (!env.WRANGLER_CI_OVERRIDE_NAME ||
        env.WRANGLER_CI_OVERRIDE_NAME === "familyroots"),
    "Connect the familyroots Worker without an environment override",
  );
  const config = deploymentConfig(env);
  return {
    commit: env.WORKERS_CI_COMMIT_SHA,
    build: env.WORKERS_CI_BUILD_UUID,
    config,
  };
}
export function fingerprint() {
  const hash = createHash("sha256");
  const files = [
    "dist/familyroots/index.js",
    configPath,
    "scripts/approved-migrations.json",
  ];
  for (const item of readdirSync("dist/client", {
    recursive: true,
    withFileTypes: true,
  })) {
    assert(!item.isSymbolicLink(), "Unexpected asset link");
    if (item.isFile()) files.push(item.parentPath + "/" + item.name);
  }
  for (const file of files.sort()) {
    const data = readFileSync(file);
    hash.update(JSON.stringify([file, data.length])).update(data);
  }
  return hash.digest("hex");
}
export function wrangler(args) {
  return execFileSync(
    process.execPath,
    ["node_modules/wrangler/bin/wrangler.js", ...args],
    {
      stdio: args.includes("--json")
        ? ["ignore", "pipe", "inherit"]
        : "inherit",
      encoding: "utf8",
    },
  );
}
export function build(env) {
  const metadata = context(env);
  for (const step of [
    "config:check",
    "lint",
    "typecheck",
    "test:production",
    "build",
  ]) {
    execFileSync("pnpm", ["run", step], { stdio: "inherit" });
  }
  writeTarget(metadata.config);
  wrangler(["deploy", "--config", configPath, "--dry-run"]);
  writeFileSync(receipt, JSON.stringify({ ...metadata, sha: fingerprint() }), {
    mode: 0o600,
  });
  console.log("FamilyRoots cloud build ready", metadata.commit);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  build(process.env);
