import { type C, fail, ok, input, sql } from "./core";
import { mutate, checkVersion, fresh } from "./store";
import { clean, dependencies } from "./memories";
import { memoryInput } from "../../../packages/domain/memory";
import { z } from "zod";
export async function history(c: C) {
  const g = c.var.session.active_generation,
    trash = c.req.path.endsWith("/trash");
  const { action = "", type = "", from = "0", offset = "0" } = c.req.query();
  if (![from, offset].every((x) => /^\d{1,15}$/.test(x)))
    fail(400, "INVALID_INPUT");
  const rows = trash
    ? await sql(
        c,
        "SELECT * FROM trash_entries WHERE generation=? ORDER BY deleted_at DESC,id LIMIT 25 OFFSET ?",
        g,
        +offset,
      ).all()
    : await sql(
        c,
        `SELECT * FROM audit_log WHERE generation=? AND (?='' OR action=?) AND (?='' OR resource_type=?) AND timestamp>=? ORDER BY timestamp DESC,id LIMIT 25 OFFSET ?`,
        g,
        action,
        action,
        type,
        type,
        +from,
        +offset,
      ).all();
  await fresh(c);
  return ok(c, rows.results);
}
export async function recover(c: C) {
  const purge = c.req.method === "DELETE",
    g = c.var.session.active_generation,
    now = Date.now();
  const { confirm } = input(c, z.strictObject({ confirm: z.uuid() }));
  let key = "";
  try {
    const response = await mutate(
      c,
      async (add, audit) => {
        const entry = await sql(
          c,
          "SELECT resource_type AS type,resource_id AS id,version FROM trash_entries WHERE generation=? AND id=?",
          g,
          c.req.param("id"),
        ).first<{ type: string; id: string; version: number }>();
        if (!entry) fail(404, "NOT_FOUND");
        checkVersion(c, entry.version);
        const { type, id, version } = entry;
        if (confirm !== id) fail(400, "INVALID_INPUT");
        if (
          purge &&
          (await sql(
            c,
            "SELECT 1 FROM generations WHERE state<>'active' LIMIT 1",
          ).first())
        )
          fail(409, "INACTIVE_COPIES");
        let table = "";
        if (type === "person") {
          table = "people";
          if (purge) {
            const refs = await sql(
              c,
              `SELECT 1 FROM relations WHERE generation=?1 AND (x=?2 OR y=?2)
 UNION ALL SELECT 1 FROM memories m,json_each(m.payload,'$.people') j WHERE generation=?1 AND j.value=?2 LIMIT 1`,
              g,
              id,
            ).first();
            if (refs) fail(409, "DEPENDENCIES");
            add(
              sql(
                c,
                "DELETE FROM person_names WHERE generation=? AND person_id=?",
                g,
                id,
              ),
              sql(
                c,
                "DELETE FROM field_visibility WHERE generation=? AND resource_type='person' AND resource_id=?",
                g,
                id,
              ),
              sql(
                c,
                "DELETE FROM kinship_overrides WHERE generation=? AND (from_person_id=? OR to_person_id=?)",
                g,
                id,
                id,
              ),
            );
          }
        } else if (type === "relation") {
          const edge = await sql(
            c,
            "SELECT type,x,y FROM relations WHERE generation=? AND id=? AND deleted_at IS NOT NULL",
            g,
            id,
          ).first<{
            type: "parent" | "partner" | "sibling";
            x: string;
            y: string;
          }>();
          if (!edge) fail(409, "DEPENDENCIES");
          table = {
            parent: "parent_edges",
            partner: "partner_edges",
            sibling: "sibling_assertions",
          }[edge.type];
          if (!purge)
            await dependencies(
              c,
              memoryInput.parse({ kind: "event", people: [edge.x, edge.y] }),
            );
        } else if (["story", "media", "event"].includes(type)) {
          table = "memories";
          const payload = await sql(
            c,
            "SELECT payload FROM memories WHERE generation=? AND id=? AND deleted_at IS NOT NULL",
            g,
            id,
          ).first<string>("payload");
          if (!payload) fail(409, "DEPENDENCIES");
          if (!purge)
            await dependencies(c, memoryInput.parse(JSON.parse(payload)));
          if (type === "media") {
            key =
              (await sql(
                c,
                "SELECT object_key FROM objects WHERE generation=? AND id=? AND state='ready'",
                g,
                id,
              ).first<string>("object_key")) ?? "";
            if (!key || (!purge && !(await c.env.MEDIA.head(key))))
              fail(409, "DEPENDENCIES");
            if (purge) {
              if (
                await sql(
                  c,
                  "SELECT 1 FROM memories m,json_each(m.payload,'$.attachments') j WHERE generation=? AND j.value=? LIMIT 1",
                  g,
                  id,
                ).first()
              )
                fail(409, "DEPENDENCIES");
              add(
                sql(
                  c,
                  "UPDATE objects SET state='deleting' WHERE object_key=?",
                  key,
                ),
              );
            }
          }
        } else fail(422, "INVALID_INPUT");
        if (purge) {
          add(
            sql(
              c,
              `DELETE FROM ${table} WHERE generation=? AND id=? AND deleted_at IS NOT NULL`,
              g,
              id,
            ),
            sql(
              c,
              `UPDATE audit_log SET before_json=NULL,after_json=NULL,redacted=1 WHERE generation=? AND (resource_id=? OR instr(before_json,?) OR instr(after_json,?))`,
              g,
              id,
              id,
              id,
            ),
          );
        } else {
          add(
            sql(
              c,
              `UPDATE ${table} SET deleted_at=NULL,version=version+1,updated_at=? WHERE generation=? AND id=?`,
              now,
              g,
              id,
            ),
          );
        }
        add(
          sql(
            c,
            "DELETE FROM trash_entries WHERE generation=? AND id=?",
            g,
            c.req.param("id"),
          ),
        );
        audit(type, id, { deleted: true }, purge ? null : { restored: true });
        return { id, version: version + 1 };
      },
      purge,
    );
    if (purge && key) await clean(c, key);
    return response;
  } catch (err) {
    if (String(err).includes("FR_CYCLE")) fail(422, "ANCESTOR_CYCLE");
    if (String(err).includes("UNIQUE constraint"))
      fail(409, "DUPLICATE_RELATION");
    throw err;
  }
}
export async function cleanup(c: C) {
  const { confirm } = input(c, z.strictObject({ confirm: z.literal(true) }));
  if (!confirm || (c.var.session.reconfirmed_until ?? 0) <= Date.now())
    fail(403, "RECONFIRM");
  const rows = await sql(
    c,
    "SELECT object_key FROM objects WHERE state IN ('failed','deleting') OR (state='pending' AND generation NOT IN(SELECT id FROM generations WHERE state='staging') AND created_at<?) LIMIT 10",
    Date.now() - 86400000,
  ).all<{ object_key: string }>();
  for (const row of rows.results) await clean(c, row.object_key);
  return ok(c, { count: rows.results.length });
}
