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
      givenNames: "Oak",
      surname: "Smith",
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
  expect((await v.req("people")).data).toMatchObject([
    { givenNames: "Oak", surname: "Smith" },
  ]);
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
  const created = await a.req("people", {
    givenNames: "林",
    surname: "王",
    gender: "male",
  });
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
test("historical profile rejects stale versions and records rollback as an audited edit", async ({
  onTestFinished,
}) => {
  const { client, keys, dispose } = await harness();
  onTestFinished(dispose);
  const a = client(),
    v = client();
  await a.login();
  await v.login(keys.viewer);
  await a.req(
    "settings",
    { nameEn: "Oak", timezone: "UTC" },
    { method: "PATCH", version: 1 },
  );
  const id = (
    await a.req("people", {
      givenNames: "林",
      surname: "王",
      gender: "female",
      visibility: { gender: "admin" },
    })
  ).data!.id!;
  const path = "people/" + id;
  const patch = (version: number, body: unknown) =>
    a.req(path, body, { method: "PATCH", version });
  expect(
    (await patch(1, { givenNames: "新", visibility: { gender: "family" } }))
      .status,
  ).toBe(200);
  const changes = async () =>
    (await a.req("admin/audit?type=person&action=update")).data as unknown as {
      before_json: string;
    }[];
  const {
    id: oldId,
    version,
    ...before
  } = JSON.parse((await changes())[0]!.before_json);
  expect(oldId).toBe(id);
  expect((await v.req(path)).data).toHaveProperty("gender");
  expect((await patch(version, before)).status).toBe(409);
  expect((await patch(2, before)).status).toBe(200);
  expect((await changes()).length).toBe(2);
  expect((await v.req(path)).data).toMatchObject({
    givenNames: "林",
    surname: "王",
  });
  expect((await v.req(path)).data).not.toHaveProperty("gender");
});

test("person API requires both names and supports edits to and from an unnamed record", async ({
  onTestFinished,
}) => {
  const { client, dispose } = await harness();
  onTestFinished(dispose);
  const a = client();
  await a.login();
  await a.req(
    "settings",
    { nameZh: "家", timezone: "UTC" },
    { method: "PATCH", version: 1 },
  );
  const name = { givenNames: "小明", surname: "王" };
  expect((await a.req("people", { ...name, pinyin: "Xiao" })).status).toBe(400);
  expect((await a.req("people", { ...name, surname: " " })).status).toBe(400);
  const added = await a.req("people", { unknown: true });
  expect(added.status).toBe(201);
  const path = "people/" + added.data!.id;
  const patch = (version: number, body: unknown) =>
    a.req(path, body, { method: "PATCH", version });
  expect((await patch(1, { givenNames: "小明" })).status).toBe(400);
  expect((await patch(1, { ...name, biography: "你好 Hello" })).status).toBe(
    200,
  );
  expect((await a.req(path)).data).toMatchObject({
    ...name,
    biography: "你好 Hello",
  });
  expect((await patch(2, { ancestralPlace: "Old" })).status).toBe(400);
  expect((await patch(2, { visibility: { bioEn: "family" } })).status).toBe(
    400,
  );
  expect((await patch(2, { givenNames: "", surname: "" })).status).toBe(400);
  expect(
    (
      await patch(2, {
        givenNames: "",
        surname: "",
        unknown: true,
        biography: null,
      })
    ).status,
  ).toBe(200);
  const unknown = (await a.req(path)).data;
  expect(unknown).toMatchObject({ givenNames: "", surname: "" });
  expect(unknown).not.toHaveProperty("biography");
});
