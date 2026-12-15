import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import approved from "./approved-migrations.json" with { type: "json" };
import { configPath } from "./prepare-deploy.mjs";

// The manifest is a review boundary. Never update it automatically in CI.
export function checkMigrations(folder = "migrations") {
  const files = readdirSync(folder, { withFileTypes: true });
  const names = files.map((f) => f.name).sort();
  assert.deepEqual(
    names,
    Object.keys(approved).sort(),
    "Unreviewed or missing D1 migration. Review scripts/approved-migrations.json",
  );
  for (const f of files) {
    assert(
      f.isFile() && /^\d{4}_[a-z0-9_]+\.sql$/.test(f.name),
      "Unexpected migration entry",
    );
    const sha = createHash("sha256")
      .update(readFileSync(join(folder, f.name)))
      .digest("hex");
    assert.equal(
      sha,
      approved[f.name],
      "Reviewed migration changed: " + f.name,
    );
  }
  return names;
}
export function migrationArgs(localPath) {
  return [
    "d1",
    "migrations",
    "apply",
    "DB",
    "--config",
    configPath,
    ...(localPath ? ["--local", "--persist-to", localPath] : ["--remote"]),
    "--force",
  ];
}
