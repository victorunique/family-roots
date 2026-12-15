import { test, expect } from "vitest";
import { harness } from "../helper";

test("schema 1 remains isolated until an administrator switches trees and separately discards the old copy", async ({
  onTestFinished,
}) => {
  const person = crypto.randomUUID(),
    file = crypto.randomUUID();
  const { client, env, keys, dispose } = await harness(
    async ({ DB, MEDIA }) => {
      const g = await DB.prepare(
        "SELECT active_generation FROM instance_state",
      ).first<string>("active_generation");
      await DB.batch([
        DB.prepare("UPDATE family_settings SET initialized=1,name_en='Legacy'"),
        DB.prepare(
          "INSERT INTO people(generation,id,name_zh,pinyin,ancestral_place,created_at,updated_at,deleted_at) VALUES(?,?,'王小明','Xiao','Test',1,1,2)",
        ).bind(g, person),
        DB.prepare(
          "INSERT INTO audit_log(generation,id,resource_type,resource_id,action,actor_role,before_json,batch_id,timestamp) VALUES(?,?,'person',?,'delete','admin',?,?,1)",
        ).bind(
          g,
          crypto.randomUUID(),
          person,
          JSON.stringify({ pinyin: "Xiao", ancestralPlace: "Test" }),
          crypto.randomUUID(),
        ),
        DB.prepare(
          "INSERT INTO trash_entries VALUES(?,?,'person',?,2,3,?,2)",
        ).bind(g, crypto.randomUUID(), person, crypto.randomUUID()),
        DB.prepare(
          "INSERT INTO objects(generation,id,object_key,size,mime,state,sha,created_at) VALUES(?,?,?,3,'image/png','ready','hash',1)",
        ).bind(g, file, file),
      ]);
      await MEDIA.put(file, "old");
    },
  );
  onTestFinished(dispose);
  const a = client(),
    v = client(),
    path = "admin/upgrade-tree",
    body = { confirm: "NEW_EMPTY_TREE" };
  await a.login();
  await v.login(keys.viewer);
  expect((await a.req("settings")).data).toEqual({
    initialized: false,
    upgradeRequired: true,
  });
  expect((await v.req("people")).status).toBe(409);
  expect((await a.req("admin/backup?table=people")).status).toBe(409);
  expect(
    (
      await a.req(
        "settings",
        { nameEn: "Other", timezone: "UTC" },
        { method: "PATCH", version: 1 },
      )
    ).status,
  ).toBe(409);
  expect((await v.req(path, body)).status).toBe(403);
  expect((await a.req(path, {})).status).toBe(400);
  expect((await a.req(path, body)).status).toBe(403);
  await a.req("auth/reconfirm", { passcode: keys.admin });
  const upgrade = await a.req(path, body);
  expect(upgrade.status).toBe(201);
  for (const c of [a, v])
    expect((await c.req("auth/session")).status).toBe(401);
  await a.login();
  expect((await a.req("settings")).data).toMatchObject({
    initialized: false,
    nameEn: "",
  });
  expect(
    (
      await a.req(
        "settings",
        { nameEn: "New", timezone: "UTC" },
        { method: "PATCH", version: 1 },
      )
    ).status,
  ).toBe(200);
  expect((await a.req("people")).data).toEqual([]);
  expect((await a.req(path, body)).status).toBe(409);
  const copies = (await a.req("admin/copies")).data as unknown as {
    id: string;
  }[];
  expect(copies).toMatchObject([{ state: "retired", personSchema: 1 }]);
  const id = copies[0]!.id;
  const discard = () => a.req("admin/discard", { id });
  expect((await discard()).status).toBe(403);
  await a.req("auth/reconfirm", { passcode: keys.admin });
  expect((await a.req("admin/discard", { id: upgrade.data!.id })).status).toBe(
    409,
  );
  expect(
    await env.DB.prepare("SELECT pinyin FROM people").first("pinyin"),
  ).toBe("Xiao");
  const bucket = env.MEDIA;
  env.MEDIA = {
    ...bucket,
    delete: async () => {
      throw new Error("offline");
    },
  } as typeof bucket;
  expect((await discard()).status).toBe(503);
  env.MEDIA = bucket;
  expect(await bucket.head(file)).toBeTruthy();
  expect((await discard()).data).toEqual({ more: true });
  expect((await discard()).status).toBe(201);
  expect(await bucket.head(file)).toBeNull();
  for (const table of [
    "people",
    "audit_log",
    "trash_entries",
    "family_settings",
    "objects",
  ]) {
    expect(
      await env.DB.prepare(
        "SELECT count(*) AS n FROM " + table + " WHERE generation=?",
      )
        .bind(id)
        .first("n"),
    ).toBe(0);
  }
  expect((await a.req("admin/copies")).data).toEqual([]);
  expect((await a.req("settings")).data).toMatchObject({ nameEn: "New" });
});
