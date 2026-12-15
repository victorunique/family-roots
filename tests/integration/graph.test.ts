import { test, expect } from "vitest";
import { harness } from "../helper";
test("complex family, partial dates, privacy, cycle, aliases, soft delete", async ({
  onTestFinished,
}) => {
  const { client, keys, dispose } = await harness();
  onTestFinished(dispose);
  const a = client(),
    v = client();
  await a.login();
  await v.login(keys.viewer);
  const patch = { method: "PATCH", version: 1 },
    del = { method: "DELETE", version: 1 };
  await a.req("settings", { nameEn: "Oak", timezone: "UTC" }, patch);
  async function person(givenNames: string) {
    const response = await a.req("people", {
      givenNames,
      surname: "Oak",
      nicknames: ["M"],
      birthDate: { kind: "year", year: 1990 },
      biography: "测试",
    });
    expect(response.status).toBe(201);
    return response.data!.id!;
  }
  const x = await person("X"),
    y = await person("Y"),
    z = await person("Z");
  expect((await v.req("people/" + x)).data).not.toHaveProperty("birthDate");
  expect((await v.req("people/" + x)).data).not.toHaveProperty("biography");
  expect((await a.req("people/" + x)).data).toMatchObject({
    biography: "测试",
    surname: "Oak",
  });
  expect(
    (
      await a.req(
        "people/" + x,
        {
          visibility: {
            birthDate: "family",
            nicknames: "admin",
            surname: "admin",
            biography: "family",
          },
        },
        patch,
      )
    ).status,
  ).toBe(200);
  expect((await v.req("people/" + x)).data).toMatchObject({
    birthDate: { year: 1990 },
  });
  const visible = (await v.req("people/" + x)).data;
  expect(visible).not.toHaveProperty("nicknames");
  expect(visible).not.toHaveProperty("surname");
  expect(visible).toMatchObject({ givenNames: "X", biography: "测试" });
  const parent = (parentId: string, childId: string) => ({
    type: "parent",
    parentId,
    childId,
    kind: "biological",
  });
  const path = "relationships";
  const r = await a.req(path, parent(x, y));
  expect(r.status).toBe(201);
  expect((await a.req(path, parent(x, y))).status).toBe(422);
  expect(
    (await a.req(path, { ...parent(y, z), visibility: "admin" })).status,
  ).toBe(201);
  expect((await a.req(path, parent(z, x))).error?.code).toBe("ANCESTOR_CYCLE");
  expect((await v.req("graph?section=parent")).data).toHaveLength(1);
  expect(
    (
      await a.req(
        path + "/" + r.data?.id,
        { ...parent(x, y), kind: "adoptive" },
        patch,
      )
    ).status,
  ).toBe(200);
  const custom = "kinship-overrides",
    o = { from: x, to: z, zh: "小叔" };
  const alias = await a.req(custom, o);
  expect(alias.status).toBe(201);
  expect((await v.req(custom)).data).toHaveLength(0);
  const partner = { type: "partner", kind: "marriage", aId: z, bId: x };
  const link = await a.req(path, partner);
  expect(link.status).toBe(201);
  expect((await v.req(custom)).data).toHaveLength(1);
  expect(
    (await a.req(custom + "/" + alias.data?.id, { ...o, en: "Uncle" }, patch))
      .status,
  ).toBe(200);
  expect(
    (await a.req(custom + "/" + alias.data?.id, {}, { ...del, version: 2 }))
      .status,
  ).toBe(200);
  expect((await a.req(path + "/" + link.data?.id, {}, del)).status).toBe(200);
  expect(
    (await a.req(path, { type: "sibling", kind: "unknown", aId: z, bId: x }))
      .status,
  ).toBe(201);
  expect((await a.req("people/" + z + "/impact")).data).toMatchObject({
    relations: 2,
  });
  expect((await a.req("people/" + z, {}, del)).status).toBe(200);
  expect((await v.req("people/" + z)).status).toBe(404);
  expect((await a.req("graph?section=sibling")).data).toHaveLength(0);
});
test("add a new relative atomically, roll back invalid attachment and retry the same request", async ({
  onTestFinished,
}) => {
  const { client, dispose } = await harness();
  onTestFinished(dispose);
  const a = client();
  await a.login();
  await a.req(
    "settings",
    { nameEn: "Oak", timezone: "UTC" },
    { method: "PATCH", version: 1 },
  );
  const x = (await a.req("people", { givenNames: "Alex", surname: "Oak" }))
    .data!.id!;
  const body = {
    type: "parent",
    kind: "biological",
    newPerson: { givenNames: "Fern", surname: "Oak" },
    childId: "new",
    parentId: x,
  };
  expect(
    (await a.req("relationships", { ...body, parentId: crypto.randomUUID() }))
      .status,
  ).toBe(422);
  expect((await a.req("people")).data).toHaveLength(1);
  const key = crypto.randomUUID();
  const r = await a.req("relationships", body, { key });
  expect(r.status).toBe(201);
  expect((await a.req("relationships", body, { key })).data).toEqual(r.data);
  expect((await a.req("people")).data).toHaveLength(2);
  expect((await a.req("relationships/" + r.data!.id)).data).toMatchObject({
    parentId: x,
  });
});
