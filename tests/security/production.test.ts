import { test, expect } from "vitest";
import app from "../../apps/worker/src";
import { harness } from "../helper";

test("production requires a passcode for both roles and rejects anonymous business requests", async ({
  onTestFinished,
}) => {
  const { env, dispose, client, keys } = await harness();
  onTestFinished(dispose);
  env.APP_ENV = "production";
  env.ALLOWED_ORIGIN = "https://familyroots.invalid";
  const anon = client(),
    user = client(),
    admin = client();
  expect((await anon.req("health")).status).toBe(200);
  for (const path of [
    "auth/session",
    "settings",
    "people",
    "graph",
    "memories",
    "media/missing",
    "admin/backup?table=people",
    "admin/audit",
  ]) {
    const result = await anon.req(path);
    expect(result.status, path).toBe(401);
    expect(result.data).toBeUndefined();
  }
  expect(
    (await anon.req("auth/login", { passcode: keys.viewer, role: "admin" }))
      .status,
  ).toBe(400);
  expect((await anon.login("wrong")).status).toBe(401);
  const login = await admin.login();
  expect(login.data?.role).toBe("admin");
  const read = await user.login(keys.viewer);
  expect(read.data?.role).toBe("viewer");
  for (const res of [login, read]) {
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie.startsWith("__Host-familyroots_session=")).toBe(true);
    for (const trait of ["Secure", "HttpOnly", "SameSite=Lax", "Path=/"])
      expect(cookie.includes(trait)).toBe(true);
    expect(cookie.includes("Domain=")).toBe(false);
  }
  expect((await user.req("admin/audit")).status).toBe(403);
  expect(
    (
      await user.req(
        "settings",
        { nameEn: "Oak" },
        { method: "PATCH", version: 1 },
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await admin.req(
        "settings",
        { nameEn: "Oak", timezone: "UTC" },
        { method: "PATCH", version: 1 },
      )
    ).status,
  ).toBe(200);
  expect((await user.req("settings")).data).toMatchObject({ nameEn: "Oak" });
  expect((await user.req("auth/logout", {})).status).toBe(204);
  expect((await user.req("settings")).status).toBe(401);
  expect((await admin.req("settings")).status).toBe(200);
  const alias = await app.request(
    "https://other.invalid/api/v1/settings",
    { headers: { Cookie: login.headers.get("set-cookie")!.split(";")[0]! } },
    env,
  );
  expect(alias.status).toBe(403);
});
test("private API fails closed with wrong environment, origin or missing production bindings", async ({
  onTestFinished,
}) => {
  const { env, dispose, client } = await harness();
  onTestFinished(dispose);
  const c = client();
  env.APP_ENV = "production";
  expect((await c.login()).status).toBe(503);
  env.ALLOWED_ORIGIN = "https://familyroots.invalid";
  for (const mode of ["staging", "demo", "local", "test", ""]) {
    env.APP_ENV = mode;
    expect((await c.login()).status).toBe(503);
  }
  env.APP_ENV = "production";
  for (const key of [
    "DB",
    "MEDIA",
    "AUTH_RATE_LIMIT",
    "VIEWER_PASSCODE_VERIFIER",
    "ADMIN_PASSCODE_VERIFIER",
    "CSRF_SECRET",
    "RATE_KEY_SECRET",
  ] as const) {
    const res = await app.request(
      env.ALLOWED_ORIGIN + "/api/v1/auth/session",
      {},
      { ...env, [key]: undefined },
    );
    expect(res.status, key).toBe(503);
  }
});
