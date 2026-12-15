import { test, expect } from "vitest";
import { harness } from "../helper";
import { blank, names, counts, type Row } from "../../packages/exchange/model";
import { pack, unpack } from "../../packages/exchange/archive";
test("restore a complete archive into an independent empty instance", async ({
  onTestFinished,
}) => {
  const source = await harness(),
    target = await harness();
  onTestFinished(source.dispose);
  onTestFinished(target.dispose);
  const a = source.client(),
    b = target.client(),
    v = target.client();
  await a.login();
  await b.login();
  await v.login(target.keys.viewer);
  expect((await v.req("admin/backup?table=people")).status).toBe(403);
  await a.req(
    "settings",
    { nameEn: "Oak", timezone: "UTC" },
    { method: "PATCH", version: 1 },
  );
  const x = (
    await a.req("people", {
      givenNames: "=X",
      surname: "秋",
      biography: "行一\n行二",
      gender: "male",
      visibility: { gender: "admin" },
      nicknames: ["叶"],
    })
  ).data!.id!;
  const y = (await a.req("people", { givenNames: "O", surname: "Oak" })).data!
    .id!;
  await a.req("relationships", {
    type: "parent",
    kind: "biological",
    parentId: x,
    childId: y,
  });
  const pdf = new Blob(["%PDF-1.6\n%%EOF"], { type: "application/pdf" });
  const headers = {
    "Content-Type": pdf.type,
    "Content-Length": String(pdf.size),
  };
  const fid = (await a.req("media", pdf, { headers })).data!.id!;
  await a.req("memories", {
    kind: "story",
    titleEn: "Oak",
    people: [x],
    attachments: [fid],
  });
  async function dump(client: typeof a) {
    const d = blank();
    let revision = "";
    for (const t of names) {
      const r = await client.req(
        "admin/backup?table=" + t + (revision ? "&revision=" + revision : ""),
      );
      expect(r.status).toBe(200);
      const data = r.data as unknown as { rows: Row[]; revision: string };
      revision = data.revision;
      d[t] = data.rows;
    }
    return { d, revision };
  }
  const { d, revision } = await dump(a);
  const read = async (id: string) =>
    (
      await a.req("admin/backup/" + id + "?revision=" + revision)
    ).response.blob();
  expect(d.objects.length).toBe(1);
  for (const encoding of ["json", "csv"] as const) {
    const parts = [];
    for await (const part of pack(d, encoding, read, 5000))
      parts.push(part.blob);
    expect(parts.length).toBeGreaterThan(1);
    expect((await unpack(parts)).d).toEqual(d);
    await expect(unpack(parts.slice(1))).rejects.toThrow();
  }
  const meta = { schemaVersion: 2, counts: counts(d) };
  expect(
    (await b.req("admin/import", { ...meta, schemaVersion: 1 })).error?.code,
  ).toBe("OLD_BACKUP");
  expect((await b.req("admin/import", meta)).status).toBe(403);
  await b.req("auth/reconfirm", { passcode: target.keys.admin });
  expect(
    (
      await b.req("admin/import", {
        ...meta,
        counts: {
          ...meta.counts,
          field_visibility: meta.counts.field_visibility - 1,
        },
      })
    ).status,
  ).toBe(422);
  const temp = (await b.req("admin/import", meta)).data!.id!;
  expect(
    (await b.req("admin/import/" + temp + "/commit", { confirm: temp, seq: 0 }))
      .status,
  ).toBe(422);
  expect(
    (await b.req("admin/import/" + temp, {}, { method: "DELETE" })).status,
  ).toBe(200);
  const job = (await b.req("admin/import", meta)).data!.id!;
  const base = "admin/import/" + job;
  let seq = 0;
  for (const name of names) {
    if (!d[name].length) continue;
    const path = base + "/rows?seq=" + seq++,
      body = { name, rows: d[name] };
    expect((await b.req(path, body)).status, name).toBe(200);
    expect((await b.req(path, body)).status).toBe(200);
  }
  expect((await b.req(base + "/commit", { confirm: job, seq })).status).toBe(
    422,
  );
  expect(
    (
      await b.req(
        "admin/import/file/" + job + "/" + fid + "?seq=" + seq++,
        pdf,
        { headers },
      )
    ).status,
  ).toBe(200);
  expect((await b.req("settings")).data).toMatchObject({ initialized: false });
  expect((await b.req(base + "/commit", { confirm: job, seq })).status).toBe(
    201,
  );
  expect((await b.req("settings")).status).toBe(401);
  expect((await v.req("settings")).status).toBe(401);
  await b.login();
  await v.login(target.keys.viewer);
  expect((await v.req("people/" + x)).data).not.toHaveProperty("gender");
  const restored = (await dump(b)).d;
  expect(restored.audit_log.pop()?.action).toBe("restore");
  expect(restored).toEqual(d);
  const copies = (await b.req("admin/copies")).data as unknown as {
    id: string;
  }[];
  expect(copies.length).toBe(2);
  await b.req("auth/reconfirm", { passcode: target.keys.admin });
  expect((await b.req("admin/discard", { id: job })).status).toBe(409);
  for (const item of copies)
    expect((await b.req("admin/discard", { id: item.id })).status).toBe(201);
  expect((await b.req("admin/copies")).data).toEqual([]);
  expect(await (await b.req("media/" + fid)).response.text()).toBe(
    await pdf.text(),
  );
}, 30000);
