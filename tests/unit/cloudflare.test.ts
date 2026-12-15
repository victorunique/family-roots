import { describe, expect, test } from "vitest";
import {
  appendFileSync,
  cpSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { context } from "../../scripts/build-cloudflare.mjs";
import {
  checkMigrations,
  migrationArgs,
} from "../../scripts/migrate-cloudflare.mjs";
import { requiredSecrets } from "../../scripts/prepare-deploy.mjs";
const env = {
  WORKERS_CI: "1",
  WORKERS_CI_BRANCH: "main",
  WORKERS_CI_COMMIT_SHA: "e".repeat(40),
  WORKERS_CI_BUILD_UUID: crypto.randomUUID(),
  FR_DATABASE_NAME: "test-family",
  FR_DATABASE_ID: crypto.randomUUID(),
  FR_INSTANCE_ID: crypto.randomUUID(),
  FR_ENV: "production",
  FR_ORIGIN: "https://ci.familyroots.local",
  FR_BUCKET: "test-media",
  FR_NAMESPACE_ID: "2010",
  FR_AUTH_VERSION: "1",
};
describe("Workers Builds", () => {
  test("uses only the selected runtime bindings and approved paths", () => {
    const { config } = context({
      ...env,
      CLOUDFLARE_API_TOKEN: "excluded-build-token",
    });
    expect(config.name).toBe("familyroots");
    expect(config.vars).toEqual({
      APP_ENV: "production",
      ALLOWED_ORIGIN: env.FR_ORIGIN,
      AUTH_VERSION: "1",
      INSTANCE_ID: env.FR_INSTANCE_ID,
    });
    expect(config.secrets?.required).toEqual(requiredSecrets);
    expect(config.d1_databases).toHaveLength(1);
    expect(config.r2_buckets).toHaveLength(1);
    expect(config.ratelimits).toHaveLength(1);
    expect(config).not.toHaveProperty("env");
    expect(config.d1_databases[0]).toMatchObject({
      binding: "DB",
      database_id: env.FR_DATABASE_ID,
      migrations_dir: "../../migrations",
    });
    expect(config.r2_buckets[0]).toEqual({
      binding: "MEDIA",
      bucket_name: env.FR_BUCKET,
    });
    expect(config.ratelimits[0]?.namespace_id).toBe(env.FR_NAMESPACE_ID);
    expect(config.assets).toMatchObject({
      directory: "../client",
      run_worker_first: ["/api", "/api/*"],
    });
    expect(config.workers_dev).toBe(false);
    expect(config.preview_urls).toBe(false);
    expect(JSON.stringify(config)).not.toMatch(
      /excluded-build-token|localhost|familyroots-local/,
    );
  });
  test.each([
    { WORKERS_CI: "0" },
    { WORKERS_CI_BRANCH: "feature" },
    { WORKERS_CI_BUILD_UUID: "" },
    { WRANGLER_CI_OVERRIDE_NAME: "other" },
    { CLOUDFLARE_ENV: "preview" },
    { FR_ENV: "local" },
    { FR_ENV: "staging" },
    { FR_ENV: "demo" },
    { FR_ENV: undefined },
    { USER_PASSCODE: "wrong-scope" },
    { VITE_USER_PASSCODE: "wrong-scope" },
    { VITE_CSRF_SECRET: "wrong-scope" },
    { FR_ORIGIN: "http://ci.familyroots.local" },
    { FR_ORIGIN: "https://site.example.invalid" },
    { FR_ORIGIN: "https://user@site.dev" },
    { FR_ORIGIN: "https://test.site.dev/path" },
    { FR_ORIGIN: "https://example.workers.dev" },
    { FR_DATABASE_ID: "00000000-0000-4000-8000-000000000001" },
    { FR_BUCKET: "familyroots-local" },
    { FR_NAMESPACE_ID: "1.2" },
    { FR_AUTH_VERSION: "" },
    { FR_INSTANCE_ID: env.FR_DATABASE_ID },
    ...requiredSecrets.map((k) => ({ [k]: "wrong-scope" })),
  ])("refuses unsafe context %#", (override) => {
    expect(() => context({ ...env, ...override })).toThrow();
  });
  test("fails closed when migrations are missing, unreviewed or modified", ({
    onTestFinished,
  }) => {
    const dir = mkdtempSync(join(tmpdir(), "fr-manifest-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    expect(() => checkMigrations(dir)).toThrow();
    cpSync("migrations", dir, { recursive: true });
    expect(checkMigrations(dir)).toContain("0006_person_fields.sql");
    const next = join(dir, "9999_unreviewed.sql");
    writeFileSync(next, "SELECT 1;");
    expect(() => checkMigrations(dir)).toThrow(/Unreviewed/);
    rmSync(next);
    appendFileSync(join(dir, "0001_core.sql"), " -- unexpected");
    expect(() => checkMigrations(dir)).toThrow(/changed/);
    expect(migrationArgs(dir)).not.toContain("--remote");
    expect(migrationArgs()).toContain("--remote");
  });
});
