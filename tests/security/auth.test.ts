import { test, expect } from "vitest";
import { harness } from "../helper";
test("sessions, CSRF, config, rotation, expiry and rate limits", async ({
  onTestFinished,
}) => {
  const { client, keys, env, dispose } = await harness();
  onTestFinished(dispose);
  const a = client(),
    v = client();
  expect((await v.req("health")).status).toBe(200);
  expect((await v.req("settings")).status).toBe(401);
  expect((await v.login("wrong")).status).toBe(401);
  expect(
    (await v.login(keys.viewer, true)).headers.get("set-cookie"),
  ).toContain("2592000");
  expect((await v.req("people", {})).status).toBe(403);
  expect((await a.login()).headers.get("set-cookie")).toContain("86400");
  expect((await a.req("auth/session")).headers.get("cache-control")).toContain(
    "no-store",
  );
  expect((await a.req("auth/reconfirm", { passcode: keys.admin })).status).toBe(
    200,
  );
  expect(
    (await a.req("auth/reconfirm", { passcode: keys.viewer })).status,
  ).toBe(401);
  for (const headers of [
    { Origin: "https://other.invalid" },
    { "X-CSRF-Token": "bad" },
  ])
    expect((await a.req("people", {}, { headers })).status).toBe(403);
  expect(
    (await a.req("people", {}, { headers: { "Content-Type": "text/plain" } }))
      .status,
  ).toBe(415);
  expect(
    (await a.req("people", { givenNames: "林".repeat(24000) })).status,
  ).toBe(413);
  expect((await a.req("auth/logout", {})).status).toBe(204);
  expect((await a.req("auth/session")).status).toBe(401);
  env.AUTH_VERSION = "2";
  expect((await v.req("auth/session")).status).toBe(401);
  await a.login();
  await env.DB.prepare("UPDATE sessions SET created_at=1,expires_at=2").run();
  expect((await a.req("auth/session")).status).toBe(401);
  env.AUTH_RATE_LIMIT = { limit: async () => ({ success: false }) };
  expect((await a.login()).status).toBe(429);
  env.ADMIN_PASSCODE_VERIFIER = env.VIEWER_PASSCODE_VERIFIER;
  expect((await a.login()).status).toBe(503);
});
