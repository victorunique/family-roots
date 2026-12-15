import { z } from "zod";
import { backupSchemaVersion } from "../../../packages/domain/version";
import { fields } from "../../../packages/domain/graph";
import { type C, sql, ok, fail, input, digest, mac, Problem } from "./core";
import { binary, clean } from "./memories";
import { fresh, mutate } from "./store";
import {
  names,
  columns,
  validate,
  type Row,
  type Table,
} from "../../../packages/exchange/model";
import type { D1PreparedStatement } from "@cloudflare/workers-types";
const table = z.enum(names);
async function snapshot(c: C) {
  const s = c.var.session;
  const revision = await mac(
    c.env.CSRF_SECRET,
    s.active_generation + ":backup:" + s.data_revision,
  );
  if (
    c.req.query("revision") !== revision &&
    (c.req.query("offset") || c.req.query("revision") || c.req.param("id"))
  )
    fail(409, "SNAPSHOT_CHANGED");
  return revision;
}
export async function exportRows(c: C) {
  const t = c.req.query("table") as Table,
    n = Number(c.req.query("offset") ?? 0);
  if (!table.safeParse(t).success || !Number.isSafeInteger(n) || n < 0)
    fail(400, "INVALID_INPUT");
  const revision = await snapshot(c);
  const rows = await sql(
    c,
    `SELECT ${columns(t).join(",")} FROM ${t} WHERE generation=? ${t === "objects" ? "AND state='ready'" : ""} ORDER BY rowid LIMIT 100 OFFSET ?`,
    c.var.session.active_generation,
    n,
  ).all<Row>();
  await fresh(c);
  return ok(c, { revision, rows: rows.results });
}
export async function exportFile(c: C) {
  await snapshot(c);
  const row = await sql(
    c,
    "SELECT object_key,mime FROM objects WHERE generation=? AND id=? AND state='ready'",
    c.var.session.active_generation,
    c.req.param("id"),
  ).first<{ object_key: string; mime: string }>();
  if (!row) fail(404, "NOT_FOUND");
  const obj = await c.env.MEDIA.get(row.object_key);
  if (!obj) fail(409, "DEPENDENCIES");
  await fresh(c);
  c.header("Content-Type", row.mime);
  c.header("Content-Disposition", "attachment");
  return c.body(obj.body as unknown as ReadableStream);
}
function guard(c: C, id: string) {
  const s = c.var.session;
  return sql(
    c,
    "INSERT INTO mutation_guard VALUES(?,?,?,?,?,?,?)",
    id,
    s.active_generation,
    s.data_revision,
    s.hash,
    s.auth_epoch,
    s.auth_version,
    Date.now(),
  );
}
async function guarded(c: C, items: D1PreparedStatement[], sensitive = false) {
  const id = (sensitive ? "high:" : "") + crypto.randomUUID();
  try {
    await c.env.DB.batch([
      guard(c, id),
      ...items,
      sql(c, "DELETE FROM mutation_guard WHERE id=?", id),
    ]);
  } catch (e) {
    if (String(e).includes("FR_RECONFIRM")) fail(403, "RECONFIRM");
    if (
      String(e).includes("FR_STAGE") ||
      String(e).includes("FR_MUTATION_GUARD")
    )
      fail(409, "SNAPSHOT_CHANGED");
    if (/constraint|mismatch/.test(String(e))) fail(422, "INVALID_BACKUP");
    throw e;
  }
}
// These statements must run in the same guarded batch as the new tree.
function activate(
  c: C,
  id: string,
  now: number,
  action: "restore" | "upgrade",
) {
  return [
    sql(
      c,
      "UPDATE generations SET state='retired',retired_at=? WHERE state='active'",
      now,
    ),
    sql(c, "UPDATE generations SET state='active' WHERE id=?", id),
    sql(
      c,
      "UPDATE instance_state SET active_generation=?,auth_epoch=auth_epoch+1 WHERE singleton=1",
      id,
    ),
    sql(
      c,
      "INSERT INTO audit_log(generation,id,resource_type,resource_id,action,actor_role,batch_id,timestamp) VALUES(?,?,'settings','family',?,'admin',?,?)",
      id,
      crypto.randomUUID(),
      action,
      crypto.randomUUID(),
      now,
    ),
  ];
}

export async function upgradeTree(c: C) {
  input(c, z.strictObject({ confirm: z.literal("NEW_EMPTY_TREE") }));
  const s = c.var.session;
  if (!s.initialized || s.person_schema !== 1) fail(409, "VERSION_CONFLICT");
  return mutate(
    c,
    async (add) => {
      const id = crypto.randomUUID(),
        now = Date.now();
      add(
        sql(
          c,
          "INSERT INTO generations(id,state,created_at) VALUES(?,'staging',?)",
          id,
          now,
        ),
        sql(
          c,
          "INSERT INTO family_settings(generation,person_schema,created_at,updated_at) VALUES(?,2,?,?)",
          id,
          now,
          now,
        ),
        ...activate(c, id, now, "upgrade"),
      );
      return { id, version: 1 };
    },
    true,
  );
}
export async function begin(c: C) {
  await snapshot(c);
  if (z.object({ schemaVersion: z.literal(1) }).safeParse(c.var.body).success)
    fail(422, "OLD_BACKUP");
  const { counts } = input(
    c,
    z.strictObject({
      schemaVersion: z.literal(backupSchemaVersion),
      counts: z.record(table, z.int().nonnegative()),
    }),
  );
  if (
    counts.family_settings !== 1 ||
    counts.field_visibility !== counts.people * fields.length
  )
    fail(422, "INVALID_BACKUP");
  const id = crypto.randomUUID(),
    s = c.var.session;
  await guarded(
    c,
    [
      sql(
        c,
        "INSERT INTO generations VALUES(?,'staging',?,NULL)",
        id,
        Date.now(),
      ),
      sql(
        c,
        "INSERT INTO imports VALUES(?,?,?,?,0)",
        id,
        s.hash,
        s.data_revision,
        JSON.stringify(counts),
      ),
    ],
    true,
  );
  return ok(c, { id }, 201);
}
async function job(c: C, cancel = false) {
  const id = c.req.param("job")!;
  const row = await sql(
    c,
    "SELECT counts,revision,seq FROM imports i JOIN generations g ON i.id=g.id WHERE i.id=? AND owner=? AND g.state='staging'",
    id,
    c.var.session.hash,
  ).first<{ counts: string; revision: number; seq: number }>();
  if (!row) fail(404, "NOT_FOUND");
  if (!cancel && row.revision !== c.var.session.data_revision)
    fail(409, "SNAPSHOT_CHANGED");
  return { id, ...row };
}
export async function stage(c: C) {
  const j = await job(c),
    seq = Number(c.req.query("seq")),
    id = j.id;
  if (!Number.isSafeInteger(seq) || seq < 0 || seq > j.seq)
    fail(409, "VERSION_CONFLICT");
  const file = c.req.param("file");
  const blob = file ? await binary(c) : undefined;
  const hash = await digest(
    JSON.stringify(blob ? [file, blob.sha] : c.var.body),
  );
  if (seq < j.seq) {
    if (
      (await sql(
        c,
        "SELECT hash FROM import_parts WHERE job=? AND seq=?",
        id,
        seq,
      ).first("hash")) !== hash
    )
      fail(409, "IDEMPOTENCY_CONFLICT");
    return ok(c, { seq });
  }
  const items = [
    sql(c, "INSERT INTO import_parts VALUES(?,?,?)", id, seq, hash),
  ];
  if (blob) {
    const row = await sql(
      c,
      "SELECT object_key FROM objects WHERE generation=? AND id=? AND size=? AND mime=? AND sha=? AND state='pending'",
      id,
      file,
      blob.data.length,
      blob.mime,
      blob.sha,
    ).first<string>("object_key");
    if (!row) fail(422, "INVALID_BACKUP");
    if (!(await c.env.MEDIA.put(row, blob.data))) fail(503, "UNAVAILABLE");
    items.push(
      sql(c, "UPDATE objects SET state='ready' WHERE object_key=?", row),
    );
  } else {
    const { name, rows } = input(
      c,
      z.strictObject({
        name: table,
        rows: z
          .array(
            z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
          )
          .min(1)
          .max(100),
      }),
    );
    try {
      for (const r of rows) validate(name, r);
    } catch {
      fail(422, "INVALID_BACKUP");
    }
    const keys = columns(name);
    if (name === "family_settings") {
      keys.push("person_schema");
      for (const row of rows) row.person_schema = 2;
    }
    if (name === "objects") {
      keys.push("object_key", "state", "created_at");
      for (const r of rows)
        Object.assign(r, {
          object_key: id + "/" + crypto.randomUUID(),
          state: "pending",
          created_at: Date.now(),
        });
    }
    items.push(
      sql(
        c,
        `INSERT INTO ${name}(generation,${keys.join(",")}) SELECT ?,${keys.map((k) => "json_extract(value,'$." + k + "')").join(",")} FROM json_each(?)`,
        id,
        JSON.stringify(rows),
      ),
    );
  }
  await guarded(c, items);
  return ok(c, { seq });
}
export async function commit(c: C) {
  const j = await job(c),
    id = j.id,
    now = Date.now();
  const { confirm, seq } = input(
    c,
    z.strictObject({ confirm: z.uuid(), seq: z.int().nonnegative() }),
  );
  if (confirm !== id || j.seq !== seq) fail(409, "VERSION_CONFLICT");
  const expected = JSON.parse(j.counts);
  const counts = await sql(
    c,
    "SELECT " +
      names
        .map((t) => `(SELECT COUNT(*) FROM ${t} WHERE generation=?1) AS ${t}`)
        .join(","),
    id,
  ).first<Record<string, number>>();
  if (names.some((t) => expected[t] !== counts?.[t]))
    fail(422, "INVALID_BACKUP");
  const invalid = await sql(
    c,
    `WITH RECURSIVE reach(x,y) AS (
 SELECT parent_id,child_id FROM parent_edges WHERE generation=?1 AND deleted_at IS NULL
 UNION SELECT r.x,e.child_id FROM reach r JOIN parent_edges e ON r.y=e.parent_id WHERE e.generation=?1 AND e.deleted_at IS NULL)
 SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM family_settings WHERE generation=?1 AND person_schema=2) OR EXISTS(SELECT 1 FROM family_settings f WHERE generation=?1 AND logo_media_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM objects o WHERE o.generation=?1 AND o.id=f.logo_media_id AND o.mime LIKE 'image/%')) OR EXISTS(SELECT 1 FROM reach WHERE x=y
) OR EXISTS(SELECT 1 FROM objects o LEFT JOIN memories m ON m.generation=o.generation AND m.id=o.id WHERE o.generation=?1 AND (o.state<>'ready' OR m.id IS NULL OR m.kind<>'media')
) OR EXISTS(SELECT 1 FROM memories m LEFT JOIN objects o ON m.generation=o.generation AND m.id=o.id WHERE m.generation=?1 AND m.kind='media' AND o.id IS NULL
) OR EXISTS(SELECT 1 FROM memories m,json_each(m.payload,'$.people') j WHERE m.generation=?1 AND NOT EXISTS(SELECT 1 FROM people WHERE generation=?1 AND id=j.value)
) OR EXISTS(SELECT 1 FROM memories m,json_each(m.payload,'$.attachments') j WHERE m.generation=?1 AND NOT EXISTS(SELECT 1 FROM objects WHERE generation=?1 AND id=j.value)
) OR EXISTS(SELECT 1 FROM field_visibility v WHERE v.generation=?1 AND NOT EXISTS(SELECT 1 FROM people WHERE generation=?1 AND id=v.resource_id)
 ) LIMIT 1`,
    id,
  ).first();
  if (invalid) fail(422, "INVALID_BACKUP");
  try {
    return await mutate(
      c,
      async (add) => {
        add(
          sql(c, "INSERT INTO import_parts VALUES(?,?,?)", id, seq, "commit"),
          ...activate(c, id, now, "restore"),
        );
        return { id, version: 1 };
      },
      true,
    );
  } catch (e) {
    if (!(e instanceof Problem) && String(e).includes("FR_STAGE"))
      fail(409, "VERSION_CONFLICT");
    throw e;
  }
}
export async function cancel(c: C) {
  const { id, seq } = await job(c, true);
  await guarded(c, [
    sql(c, "INSERT INTO import_parts VALUES(?,?,?)", id, seq, "cancel"),
    sql(c, "UPDATE generations SET state='abandoned' WHERE id=?", id),
    sql(c, "UPDATE objects SET state='deleting' WHERE generation=?", id),
  ]);
  const rows = await sql(
    c,
    "SELECT object_key FROM objects WHERE generation=? LIMIT 10",
    id,
  ).all<{ object_key: string }>();
  for (const row of rows.results) await clean(c, row.object_key);
  return ok(c, { id });
}
export async function maintenance(c: C) {
  const s = c.var.session;
  const rows = await sql(
    c,
    `SELECT g.id,g.created_at,g.state,i.seq,f.person_schema AS personSchema,(i.owner=? AND i.revision=?) AS resumable
 FROM generations g LEFT JOIN family_settings f ON f.generation=g.id LEFT JOIN imports i ON i.id=g.id
 WHERE g.state IN ('retired','staging','abandoned') ORDER BY g.created_at`,
    s.hash,
    s.data_revision,
  ).all();
  await fresh(c);
  return ok(c, rows.results);
}
export async function discard(c: C) {
  const { id } = input(c, z.strictObject({ id: z.uuid() }));
  const g = await sql(
    c,
    "SELECT state FROM generations WHERE id=?",
    id,
  ).first<string>("state");
  if (!g || g === "active") fail(409, "VERSION_CONFLICT");
  const pending = await sql(
    c,
    "SELECT object_key FROM objects WHERE generation=? LIMIT 10",
    id,
  ).all<{ object_key: string }>();
  if (pending.results.length) {
    await guarded(
      c,
      [
        sql(
          c,
          "UPDATE generations SET state='abandoned' WHERE id=? AND state<>'active'",
          id,
        ),
        sql(c, "UPDATE objects SET state='deleting' WHERE generation=?", id),
      ],
      true,
    );
    for (const obj of pending.results) await clean(c, obj.object_key);
    return ok(c, { more: true });
  }
  return mutate(
    c,
    async (add, audit) => {
      add(
        sql(c, "DELETE FROM import_parts WHERE job=?", id),
        sql(c, "DELETE FROM imports WHERE id=?", id),
      );
      for (const t of [...names].reverse())
        if (t !== "objects")
          add(sql(c, "DELETE FROM " + t + " WHERE generation=?", id));
      add(sql(c, "DELETE FROM generations WHERE id=? AND state<>'active'", id));
      audit("settings", "family", { inactiveCopy: g }, null);
      return { id, version: 1 };
    },
    true,
  );
}
