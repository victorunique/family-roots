import { test, expect, vi } from "vitest";
import { harness } from "../helper";
test("private uploads, story dependencies, restore, conflict and purge", async ({
  onTestFinished,
}) => {
  const { client, keys, dispose, env } = await harness();
  onTestFinished(dispose);
  const a = client(),
    v = client();
  await a.login();
  await v.login(keys.viewer);
  const patch = { method: "PATCH", version: 1 },
    del = { method: "DELETE", version: 1 };
  await a.req("settings", { nameEn: "Oak", timezone: "UTC" }, patch);
  const id = (await a.req("people", { givenNames: "Robin", surname: "Oak" }))
    .data!.id!;
  const upload = (text = "%PDF-1.4\n%%EOF") =>
    a.req("media", new Blob([text]), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(text.length),
      },
    });
  expect((await upload("html is invalid")).status).toBe(415);
  const file = await upload();
  expect(file.status).toBe(201);
  const mid = file.data!.id!,
    path = "media/" + mid;
  expect((await v.req(path)).status).toBe(404);
  expect((await a.req(path)).headers.get("Content-Disposition")).toContain(
    "attachment",
  );
  const story = {
    kind: "story",
    titleZh: "从前",
    bodyEn: "story",
    visibility: "family",
    people: [id],
    attachments: [mid],
  };
  const sid = (await a.req("memories", story)).data!.id!;
  expect((await v.req("memories/" + sid)).data).toMatchObject({
    attachments: [],
  });
  expect(
    (
      await a.req(
        "memories/" + mid,
        { kind: "media", visibility: "family" },
        patch,
      )
    ).status,
  ).toBe(200);
  expect((await v.req(path)).status).toBe(200);
  expect(
    (await a.req("memories/" + mid, {}, { ...del, version: 2 })).status,
  ).toBe(409);
  expect(
    (await a.req("memories", { kind: "event", people: [crypto.randomUUID()] }))
      .status,
  ).toBe(422);
  expect(
    (await a.req("memories", { kind: "event", people: [id] })).status,
  ).toBe(201);
  expect((await a.req("people/" + id + "/impact")).data).toMatchObject({
    story: 1,
    event: 1,
    media: 0,
  });
  expect((await a.req("people/" + id, {}, del)).status).toBe(200);
  expect((await v.req("memories/" + sid)).status).toBe(404);
  expect((await v.req("admin/audit")).status).toBe(403);
  async function trash() {
    const rows = (await a.req("admin/trash")).data as unknown as {
      id: string;
      resource_id: string;
      version: number;
    }[];
    return rows.map((r) => ({
      path: "admin/trash/" + r.id,
      body: { confirm: r.resource_id },
      version: r.version,
    }));
  }
  const p = (await trash())[0]!;
  expect((await a.req(p.path, p.body, { version: p.version })).status).toBe(
    201,
  );
  expect((await a.req("memories/" + sid, {}, del)).status).toBe(200);
  const entry = (await trash())[0]!;
  const purge = () =>
    a.req(entry.path, entry.body, { method: "DELETE", version: entry.version });
  expect((await purge()).status).toBe(403);
  await a.req("auth/reconfirm", { passcode: keys.admin });
  expect((await purge()).status).toBe(200);
  expect(
    JSON.stringify((await a.req("admin/audit?type=story")).data),
  ).not.toContain("从前");
  expect(
    (await a.req("memories/" + mid, {}, { ...del, version: 2 })).status,
  ).toBe(200);
  const m = (await trash())[0]!;
  expect(
    (await a.req(m.path, m.body, { method: "DELETE", version: m.version }))
      .status,
  ).toBe(200);
  expect((await a.req("admin/capacity")).data).toEqual([]);
  const bucket = env.MEDIA;
  env.MEDIA = new Proxy(bucket, {
    get(target, k) {
      return k === "put"
        ? vi.fn().mockRejectedValue(new Error("storage unavailable"))
        : Reflect.get(target, k).bind(target);
    },
  });
  expect((await upload()).status).toBe(503);
  env.MEDIA = bucket;
  expect((await a.req("admin/capacity")).data).toEqual([]);
  expect((await a.req("admin/cleanup", { confirm: true })).status).toBe(200);
});
test("restoring an edge cannot close a cycle", async ({ onTestFinished }) => {
  const { client, dispose } = await harness();
  onTestFinished(dispose);
  const a = client();
  await a.login();
  await a.req(
    "settings",
    { nameEn: "Oak", timezone: "UTC" },
    { method: "PATCH", version: 1 },
  );
  const person = async () =>
    (await a.req("people", { givenNames: "P", surname: "Oak" })).data!.id!;
  const x = await person(),
    y = await person();
  const edge = (parentId: string, childId: string) =>
    a.req("relationships", {
      type: "parent",
      kind: "biological",
      parentId,
      childId,
    });
  const id = (await edge(x, y)).data!.id!;
  await a.req("relationships/" + id, {}, { method: "DELETE", version: 1 });
  await edge(y, x);
  const row = (
    (await a.req("admin/trash")).data as unknown as {
      id: string;
      version: number;
    }[]
  )[0]!;
  expect(
    (
      await a.req(
        "admin/trash/" + row.id,
        { confirm: id },
        { version: row.version },
      )
    ).error?.code,
  ).toBe("ANCESTOR_CYCLE");
  expect((await a.req("admin/trash")).data).toHaveLength(1);
});
test("family logo respects the same media policy including direct access", async ({
  onTestFinished,
}) => {
  const { client, keys, dispose } = await harness();
  onTestFinished(dispose);
  const a = client(),
    v = client();
  await a.login();
  await v.login(keys.viewer);
  const f = { nameEn: "Oak", timezone: "UTC" };
  await a.req("settings", f, { method: "PATCH", version: 1 });
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
    "base64",
  );
  const response = await a.req("media", new Blob([png]), {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(png.length),
    },
  });
  const id = response.data!.id!;
  expect(
    (
      await a.req(
        "settings",
        { ...f, logoMediaId: id },
        { method: "PATCH", version: 2 },
      )
    ).status,
  ).toBe(200);
  expect((await a.req("settings")).data).toMatchObject({ logoMediaId: id });
  expect((await v.req("settings")).data).toMatchObject({ logoMediaId: null });
  await a.req(
    "memories/" + id,
    { kind: "media", visibility: "family" },
    { method: "PATCH", version: 1 },
  );
  expect((await v.req("settings")).data).toMatchObject({ logoMediaId: id });
  await a.req("memories/" + id, {}, { method: "DELETE", version: 2 });
  expect((await v.req("settings")).data).toMatchObject({ logoMediaId: null });
});
