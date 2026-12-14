import { type C, sql, fail, input } from "./core";
import { mutate, checkVersion } from "./store";
import { personInput } from "../../../packages/domain";
import { z } from "zod";
import { page, result, getPeople, savePerson } from "./people";
import {
  ends,
  normalise,
  relationInput,
  overrideInput,
  type Relation,
  type Override,
} from "../../../packages/domain/graph";
import { bounds } from "../../../packages/domain/date";
const tables = {
  parent: "parent_edges",
  partner: "partner_edges",
  sibling: "sibling_assertions",
};
async function edges(c: C, id = "") {
  const { revision, cursor, g, admin } = await page(c);
  const section = c.req.query("section");
  const rows = await sql(
    c,
    `SELECT r.id,r.type,r.x,r.y,r.kind,r.status,r.ordering,r.start,r.end,r.visibility,r.version,r.certainty FROM relations r
 JOIN people a ON r.generation=a.generation AND a.id=r.x AND a.deleted_at IS NULL
 JOIN people b ON r.generation=b.generation AND b.id=r.y AND b.deleted_at IS NULL
 WHERE r.generation=? AND r.id>? AND r.deleted_at IS NULL AND (r.visibility='family' OR ?=1) AND (?='' OR r.id=?) AND (?='' OR r.type=?) ORDER BY r.id LIMIT 101`,
    g,
    cursor,
    +admin,
    id,
    id,
    section ?? "",
    section ?? "",
  ).all<{
    type: Relation["type"];
    id: string;
    x: string;
    y: string;
    kind: string;
    status: string;
    ordering: string;
    start: string;
    end: string;
    visibility: string;
    version: number;
    certainty: string;
  }>();
  return {
    revision,
    items: rows.results.map(
      (r) =>
        ({
          id: r.id,
          type: r.type,
          ...(r.type === "parent"
            ? { parentId: r.x, childId: r.y }
            : { aId: r.x, bId: r.y }),
          kind: r.kind,
          certainty: r.certainty,
          visibility: r.visibility,
          version: r.version,
          ...(r.type === "sibling"
            ? { relativeOrder: r.ordering }
            : {
                status: r.status,
                ...(r.start ? { startDate: JSON.parse(r.start) } : {}),
                ...(r.end ? { endDate: JSON.parse(r.end) } : {}),
              }),
        }) as Relation,
    ),
  };
}
export async function graph(c: C) {
  const section = c.req.query("section");
  if (section === "people") return getPeople(c);
  if (section === "overrides") return getOverrides(c);
  const id = c.req.param("id"),
    { items, revision } = await edges(c, id);
  return result(c, items, revision, id);
}
async function endpoints(c: C, x: string, y: string) {
  if (x === y) fail(422, "SELF_RELATION");
  const count = await sql(
    c,
    "SELECT count(*) AS n FROM people WHERE generation=? AND id IN (?,?) AND deleted_at IS NULL",
    c.var.session.active_generation,
    x,
    y,
  ).first("n");
  if (count !== 2) fail(422, "DEPENDENCY_CONFLICT");
}
export const relation = (c: C) =>
  mutate(c, async (add, audit) => {
    const g = c.var.session.active_generation,
      id = c.req.param("id") ?? crypto.randomUUID(),
      now = Date.now();
    const old =
      c.req.method === "POST" ? undefined : (await edges(c, id)).items[0];
    if (!old && c.req.method !== "POST") fail(404, "NOT_FOUND");
    const version = (old?.version ?? 0) + 1;
    if (old) {
      checkVersion(c, old.version);
      if (c.req.method === "DELETE") {
        add(
          sql(
            c,
            "UPDATE " +
              tables[old.type] +
              " SET deleted_at=?,version=?,updated_at=? WHERE generation=? AND id=?",
            now,
            version,
            now,
            g,
            id,
          ),
          sql(
            c,
            "INSERT INTO trash_entries VALUES(?,?,'relation',?,?,?,?,?)",
            g,
            crypto.randomUUID(),
            id,
            now,
            now + 2592000000,
            crypto.randomUUID(),
            version,
          ),
        );
        audit("relation", id, old, null);
        return { id, version };
      }
    }
    let created = "";
    const raw = input(c, z.record(z.string(), z.unknown()));
    if (raw.newPerson !== undefined) {
      if (old || !c.var.session.initialized) fail(400, "INVALID_INPUT");
      const parsed = personInput.safeParse(raw.newPerson);
      if (!parsed.success) fail(400, "INVALID_INPUT");
      created = savePerson(c, parsed.data, add, audit);
      delete raw.newPerson;
      for (const k of ["parentId", "childId", "aId", "bId"])
        if (raw[k] === "new") raw[k] = created;
      c.set("body", raw);
    }
    const r = normalise(input(c, relationInput)),
      [x, y] = ends(r);
    if (old && (old.type !== r.type || ends(old).join() !== [x, y].join()))
      fail(422, "DEPENDENCY_CONFLICT");
    if (created) {
      if (
        x === y ||
        ![x, y].includes(created) ||
        !(await sql(
          c,
          "SELECT 1 FROM people WHERE generation=? AND id=? AND deleted_at IS NULL",
          g,
          x === created ? y : x,
        ).first())
      )
        fail(422, "DEPENDENCY_CONFLICT");
    } else await endpoints(c, x, y);
    const start =
      "startDate" in r && r.startDate ? JSON.stringify(r.startDate) : null;
    const end = "endDate" in r && r.endDate ? JSON.stringify(r.endDate) : null;
    if (
      r.type !== "sibling" &&
      (bounds(r.startDate)?.[0] ?? "") >
        (bounds(r.endDate)?.[1] ?? "9999-12-31")
    )
      fail(422, "INVALID_DATE");
    const matches = await sql(
      c,
      "SELECT kind,status,start,end FROM relations WHERE generation=? AND type=? AND x=? AND y=? AND deleted_at IS NULL AND id<>?",
      g,
      r.type,
      x,
      y,
      id,
    ).all<{
      kind: string;
      status: string;
      start: string | null;
      end: string | null;
    }>();
    const active = (status: string) =>
      ["current", "unknown", "separated"].includes(status);
    if (
      matches.results.some(
        (m) =>
          r.type === "sibling" ||
          (r.kind === m.kind &&
            ((active(m.status) && active(r.status)) ||
              (m.status === r.status && start === m.start && end === m.end))),
      )
    )
      fail(422, "DUPLICATE_RELATION");
    if (r.type === "parent") {
      const cycle = await sql(
        c,
        `WITH RECURSIVE descendants(id) AS (
 SELECT ?1 UNION SELECT e.child_id FROM parent_edges e JOIN descendants d ON e.parent_id=d.id

 WHERE e.generation=?2 AND e.deleted_at IS NULL AND e.id<>?3)
 SELECT EXISTS(SELECT 1 FROM descendants WHERE id=?4) AS cycle`,
        y,
        g,
        id,
        x,
      ).first("cycle");
      if (cycle !== 0) fail(422, "ANCESTOR_CYCLE");
    }
    const table = tables[r.type];
    const columns =
      r.type === "sibling"
        ? "relative_order"
        : "status,start_date_json,end_date_json";
    const values =
      r.type === "sibling" ? [r.relativeOrder] : [r.status, start, end];
    if (old)
      add(
        sql(
          c,
          "UPDATE " +
            table +
            " SET kind=?,visibility=?,certainty=?,version=?,updated_at=?," +
            columns
              .split(",")
              .map((k) => k + "=?")
              .join(",") +
            " WHERE generation=? AND id=?",
          r.kind,
          r.visibility,
          r.certainty,
          version,
          now,
          ...values,
          g,
          id,
        ),
      );
    else
      add(
        sql(
          c,
          "INSERT INTO " +
            table +
            "(generation,id," +
            (r.type === "parent" ? "parent_id,child_id" : "a_id,b_id") +
            ",kind,visibility,certainty,created_at,updated_at," +
            columns +
            ") VALUES(?,?,?,?,?,?,?,?,?," +
            values.map(() => "?").join(",") +
            ")",
          g,
          id,
          x,
          y,
          r.kind,
          r.visibility,
          r.certainty,
          now,
          now,
          ...values,
        ),
      );
    audit("relation", id, old ?? null, { ...r, id, version });
    return { id, version };
  });
async function overrides(c: C, id = "") {
  const { revision, cursor, g, admin } = await page(c);
  const rows = await sql(
    c,
    `WITH RECURSIVE visible(x,y) AS (
 SELECT r.x,r.y FROM relations r JOIN people a ON a.id=r.x AND a.generation=r.generation JOIN people b ON b.id=r.y AND b.generation=r.generation WHERE r.generation=?1 AND r.deleted_at IS NULL AND a.deleted_at IS NULL AND b.deleted_at IS NULL AND r.visibility='family'
 ) SELECT id,version,zh,en,pinyin,from_person_id AS "from",to_person_id AS "to",relation_key AS relationKey,visibility FROM kinship_overrides
 WHERE generation=?1 AND deleted_at IS NULL AND id>?2 AND (?3='' OR id=?4) AND (?5=1 OR (visibility='family' AND (relation_key IS NOT NULL OR EXISTS(
 WITH RECURSIVE reach(person) AS (SELECT from_person_id UNION SELECT CASE WHEN v.x=r.person THEN v.y ELSE v.x END FROM visible v JOIN reach r ON v.x=r.person OR v.y=r.person)
 SELECT 1 FROM reach WHERE person=to_person_id)))) ORDER BY id LIMIT 101`,
    g,
    cursor,
    id,
    id,
    +admin,
  ).all<Override>();
  return {
    revision,
    items: rows.results.map(
      (r) =>
        Object.fromEntries(
          Object.entries(r).filter(([, v]) => v !== null),
        ) as Override,
    ),
  };
}
export async function getOverrides(c: C) {
  const { items, revision } = await overrides(c);
  return result(c, items, revision);
}
export const override = (c: C) =>
  mutate(c, async (add, audit) => {
    const g = c.var.session.active_generation,
      id = c.req.param("id") ?? crypto.randomUUID(),
      now = Date.now();
    const old =
      c.req.method === "POST" ? undefined : (await overrides(c, id)).items[0];
    if (!old && c.req.method !== "POST") fail(404, "NOT_FOUND");
    if (old) checkVersion(c, old.version);
    const version = (old?.version ?? 0) + 1;
    if (c.req.method === "DELETE") {
      add(
        sql(
          c,
          "UPDATE kinship_overrides SET deleted_at=?,version=? WHERE generation=? AND id=?",
          now,
          version,
          g,
          id,
        ),
      );
      audit("override", id, old, null);
    } else {
      const data = input(c, overrideInput);
      if (data.from && data.to) await endpoints(c, data.from, data.to);
      if (
        await sql(
          c,
          "SELECT id FROM kinship_overrides WHERE generation=? AND deleted_at IS NULL AND id<>? AND (relation_key=? OR (from_person_id=? AND to_person_id=?))",
          g,
          id,
          data.relationKey ?? null,
          data.from ?? null,
          data.to ?? null,
        ).first()
      )
        fail(409, "VERSION_CONFLICT");
      add(
        sql(
          c,
          `INSERT INTO kinship_overrides(generation,id,from_person_id,to_person_id,relation_key,zh,en,pinyin,visibility,version,created_at,updated_at)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(generation,id) DO UPDATE SET from_person_id=excluded.from_person_id,to_person_id=excluded.to_person_id,relation_key=excluded.relation_key,zh=excluded.zh,en=excluded.en,pinyin=excluded.pinyin,visibility=excluded.visibility,version=excluded.version,updated_at=excluded.updated_at`,
          g,
          id,
          data.from ?? null,
          data.to ?? null,
          data.relationKey ?? null,
          data.zh ?? null,
          data.en ?? null,
          data.pinyin ?? null,
          data.visibility,
          version,
          now,
          now,
        ),
      );
      audit("override", id, old ?? null, { ...data, id, version });
    }
    return { id, version };
  });
