import { test, expect } from "vitest";
import { harness } from "../helper";
test("D1 atomic setup, projection, revision, receipt and rollback", async ({
  onTestFinished,
}) => {
  const { client, keys, env, dispose } = await harness();
  onTestFinished(dispose);
  const a = client(),
    v = client();
  expect((await a.login()).data?.role).toBe("admin");
  expect((await v.login(keys.viewer)).data?.role).toBe("viewer");
  expect((await v.req("settings")).data).toEqual({ initialized: false });
  expect((await v.req("people")).status).toBe(404);
  const body = {
    nameZh: "家",
    timezone: "UTC",
    firstPerson: {
      nameEn: "Oak",
      gender: "female",
      visibility: { gender: "admin" },
    },
    focusFirst: true,
  };
  const options = { method: "PATCH", key: crypto.randomUUID(), version: 1 };
  expect((await a.req("settings", body, { method: "PATCH" })).status).toBe(428);
  const setup = await a.req("settings", body, options);
  expect(setup.status).toBe(200);
  expect((await a.req("settings", body, options)).data).toEqual(setup.data);
  expect(
    (await a.req("settings", { ...body, nameEn: "new" }, options)).status,
  ).toBe(409);
  expect(
    (await a.req("settings", body, { ...options, key: crypto.randomUUID() }))
      .status,
  ).toBe(409);
  expect((await v.req("people")).data).toMatchObject([{ nameEn: "Oak" }]);
  expect(JSON.stringify((await v.req("people")).data)).not.toContain("gender");
  expect((await a.req("people")).data).toMatchObject([{ gender: "female" }]);
  const write = () =>
    a.req(
      "settings",
      { nameEn: "Test", timezone: "UTC" },
      { method: "PATCH", version: 2 },
    );
  expect(
    (await Promise.all([write(), write()])).map((x) => x.status).sort(),
  ).toEqual([200, 409]);
  const created = await a.req("people", { nameZh: "林", gender: "male" });
  expect(created.status).toBe(201);
  expect((await v.req("people/" + created.data?.id)).data).toMatchObject({
    gender: "male",
  });
  const db = env.DB;
  await expect(
    db.batch([
      db.prepare("DELETE FROM audit_log"),
      db.prepare(
        "INSERT INTO mutation_guard VALUES('x','invalid',0,'x',0,'v',0)",
      ),
    ]),
  ).rejects.toThrow();
  expect(
    await db.prepare("SELECT count(*) FROM audit_log").first("count(*)"),
  ).toBe(4);
  expect(
    await db.prepare("SELECT count(*) FROM people").first("count(*)"),
  ).toBe(2);
});
