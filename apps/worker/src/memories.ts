import { type C, fail, ok, input, sql, digest } from "./core";
import { mutate, checkVersion, fresh } from "./store";
import { page, result } from "./people";
import { memoryInput, type Memory } from "../../../packages/domain/memory";
import { z } from "zod";
export async function dependencies(c: C, m: z.output<typeof memoryInput>) {
  const g = c.var.session.active_generation;
  for (const [ids, table] of [
    [m.people, "people"],
    [m.attachments, "memories"],
  ] as const) {
    if (
      ids.length &&
      (await sql(
        c,
        `SELECT COUNT(*) AS n FROM ${table} WHERE generation=? AND deleted_at IS NULL AND id IN(SELECT value FROM json_each(?)) ${table === "memories" ? "AND kind='media'" : ""}`,
        g,
        JSON.stringify(ids),
      ).first("n")) !== ids.length
    )
      fail(422, "DEPENDENCIES");
  }
}
const live = `NOT EXISTS(SELECT 1 FROM json_each(m.payload,'$.people') j LEFT JOIN people p ON p.generation=m.generation AND j.value=p.id WHERE p.id IS NULL OR p.deleted_at IS NOT NULL)`;
export const visible = `m.deleted_at IS NULL AND (?=1 OR (json_extract(m.payload,'$.visibility')='family' AND ${live}))`;
export async function list(c: C) {
  const { revision, cursor, g, admin } = await page(c),
    id = c.req.param("id") ?? "";
  const rows = await sql(
    c,
    `SELECT m.id,m.version,m.payload,o.mime,o.size,o.sha FROM memories m LEFT JOIN objects o ON m.generation=o.generation AND m.id=o.id AND o.state='ready' WHERE m.generation=? AND ${visible} AND m.id>? AND (?='' OR m.id=?) AND (m.kind<>'media' OR o.id IS NOT NULL) ORDER BY m.id LIMIT 101`,
    g,
    +admin,
    cursor,
    id,
    id,
  ).all<{
    id: string;
    version: number;
    payload: string;
    mime: string;
    size: number;
    sha: string;
  }>();
  const items = rows.results.map(
    ({ id, version, payload, mime, size, sha }) =>
      ({
        ...JSON.parse(payload),
        id,
        version: admin ? version : 1,
        ...(mime ? { mime, size, ...(admin ? { sha } : {}) } : {}),
      }) as Memory,
  );
  if (!admin) {
    const ids = items.flatMap((m) => m.attachments);
    if (ids.length) {
      const allowed = new Set(
        (
          await sql(
            c,
            `SELECT id FROM memories m WHERE generation=? AND ${visible} AND kind='media' AND id IN (SELECT value FROM json_each(?))`,
            g,
            0,
            JSON.stringify(ids),
          ).all<{ id: string }>()
        ).results.map((r) => r.id),
      );
      for (const m of items)
        m.attachments = m.attachments.filter((id) => allowed.has(id));
    }
  }
  return result(c, items, revision, id);
}
export async function files(c: C) {
  const s = c.var.session;
  const row = await sql(
    c,
    `SELECT object_key,mime FROM objects o JOIN memories m ON m.generation=o.generation AND m.id=o.id WHERE o.generation=? AND o.id=? AND o.state='ready' AND ${visible}`,
    s.active_generation,
    c.req.param("id"),
    +(s.role === "admin"),
  ).first<{ object_key: string; mime: string }>();
  if (!row) fail(404, "NOT_FOUND");
  const obj = await c.env.MEDIA.get(row.object_key);
  if (!obj) fail(503, "UNAVAILABLE");
  await fresh(c);
  c.header("Content-Type", row.mime);
  c.header(
    "Content-Disposition",
    row.mime === "application/pdf"
      ? 'attachment; filename="document.pdf"'
      : "inline",
  );
  return c.body(obj.body as unknown as ReadableStream);
}
export const change = (c: C) =>
  mutate(c, async (add, audit) => {
    const { g } = await page(c),
      now = Date.now(),
      id = c.req.param("id") ?? crypto.randomUUID();
    const old = await sql(
      c,
      "SELECT payload,version,kind FROM memories WHERE generation=? AND id=? AND deleted_at IS NULL",
      g,
      id,
    ).first<{ payload: string; version: number; kind: string }>();
    if (c.req.param("id") && !old) fail(404, "NOT_FOUND");
    if (old) checkVersion(c, old.version);
    const version = (old?.version ?? 0) + 1;
    if (old && c.req.method === "DELETE") {
      if (
        old.kind === "media" &&
        (await sql(
          c,
          "SELECT 1 FROM memories m,json_each(m.payload,'$.attachments') j WHERE generation=? AND j.value=? AND m.deleted_at IS NULL LIMIT 1",
          g,
          id,
        ).first())
      )
        fail(409, "DEPENDENCIES");
      add(
        sql(
          c,
          "UPDATE memories SET deleted_at=?,version=?,updated_at=? WHERE generation=? AND id=?",
          now,
          version,
          now,
          g,
          id,
        ),
        sql(
          c,
          "INSERT INTO trash_entries VALUES(?,?,?,?,?,?,?,?)",
          g,
          crypto.randomUUID(),
          old.kind,
          id,
          now,
          now + 2592000000,
          crypto.randomUUID(),
          version,
        ),
      );
      if (old.kind === "media")
        add(
          sql(
            c,
            "UPDATE family_settings SET logo_media_id=NULL,version=version+1,updated_at=? WHERE generation=? AND logo_media_id=?",
            now,
            g,
            id,
          ),
        );
      audit(old.kind, id, JSON.parse(old.payload), null);
    } else {
      const data = input(c, memoryInput);
      if ((old && data.kind !== old.kind) || (!old && data.kind === "media"))
        fail(400, "INVALID_INPUT");
      await dependencies(c, data);
      add(
        old
          ? sql(
              c,
              "UPDATE memories SET payload=?,version=?,updated_at=? WHERE generation=? AND id=?",
              JSON.stringify(data),
              version,
              now,
              g,
              id,
            )
          : sql(
              c,
              "INSERT INTO memories VALUES(?,?,?,?,1,?,?,NULL)",
              g,
              id,
              data.kind,
              JSON.stringify(data),
              now,
              now,
            ),
      );
      audit(data.kind, id, old ? JSON.parse(old.payload) : null, data);
    }
    return { id, version };
  });
export function signature(data: Uint8Array) {
  const head = String.fromCharCode(...data.slice(0, 12)),
    tail = String.fromCharCode(...data.slice(-12));
  if (head.startsWith("%PDF-") && tail.trimEnd().endsWith("%%EOF"))
    return "application/pdf";
  if (head.startsWith("\x89PNG\r\n\x1a\n") && tail.includes("IEND"))
    return "image/png";
  if (head.startsWith("\xff\xd8\xff") && tail.endsWith("\xff\xd9"))
    return "image/jpeg";
  if (
    head.startsWith("RIFF") &&
    head.endsWith("WEBP") &&
    new DataView(data.buffer, data.byteOffset).getUint32(4, true) ===
      data.length - 8
  )
    return "image/webp";
}
export async function binary(c: C) {
  const mime = c.req.header("content-type"),
    limit = (mime === "application/pdf" ? 25 : 15) * 1000000;
  const length = Number(c.req.header("content-length"));
  if (!Number.isSafeInteger(length) || length < 12 || length > limit)
    fail(413, "TOO_LARGE");
  const data = new Uint8Array(await c.req.arrayBuffer());
  if (length !== data.length || !mime || signature(data) !== mime)
    fail(415, "UNSUPPORTED_FORMAT");
  return { mime, data, sha: await digest(data) };
}
export async function upload(c: C) {
  const { g } = await page(c),
    { mime, data, sha } = await binary(c);
  c.set("body", { mime, sha });
  let pending = "";
  try {
    return await mutate(c, async (add, audit) => {
      const id = crypto.randomUUID(),
        key = g + "/" + crypto.randomUUID(),
        now = Date.now();
      await sql(
        c,
        "INSERT INTO objects VALUES(?,?,?,?,?,?,'pending',?)",
        g,
        id,
        key,
        data.length,
        mime,
        sha,
        now,
      ).run();
      pending = key;
      const obj = await c.env.MEDIA.put(key, data);
      if (!obj) fail(503, "UNAVAILABLE");
      const payload = memoryInput.parse({ kind: "media" });
      add(
        sql(c, "UPDATE objects SET state='ready' WHERE object_key=?", key),
        sql(
          c,
          "INSERT INTO memories VALUES(?,?,'media',?,1,?,?,NULL)",
          g,
          id,
          JSON.stringify(payload),
          now,
          now,
        ),
      );
      audit("media", id, null, payload);
      return { id, version: 1 };
    });
  } catch (e) {
    if (pending) await clean(c, pending);
    if (String(e).includes("FR_QUOTA")) fail(413, "TOO_LARGE");
    throw e;
  }
}
export async function clean(c: C, key: string) {
  const claimed = await sql(
    c,
    "UPDATE objects SET state='deleting' WHERE object_key=? AND state<>'ready' RETURNING id",
    key,
  ).first();
  if (!claimed) return;
  try {
    await c.env.MEDIA.delete(key);
    await sql(
      c,
      "DELETE FROM objects WHERE object_key=? AND state='deleting'",
      key,
    ).run();
  } catch {
    await sql(
      c,
      "UPDATE objects SET state='failed' WHERE object_key=?",
      key,
    ).run();
    fail(503, "UNAVAILABLE");
  }
}
export async function capacity(c: C) {
  const totals = await sql(
    c,
    "SELECT state, COUNT(*) AS count,SUM(size) AS bytes FROM objects GROUP BY state",
  ).all();
  return ok(c, totals.results);
}
