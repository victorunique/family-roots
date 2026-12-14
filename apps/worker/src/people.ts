import { type C, sql, ok, input, fail, mac } from "./core";
import { mutate, checkVersion, fresh } from "./store";
import {
  personInput,
  type PersonInput,
  type Person,
} from "../../../packages/domain";
import {
  defaultVisibility,
  fields,
  type Field,
} from "../../../packages/domain/graph";
import { z } from "zod";
type Write = Parameters<Parameters<typeof mutate>[1]>;
export async function page(c: C) {
  const s = c.var.session;
  if (!s.initialized) fail(404, "NOT_FOUND");
  const revision = await mac(
    c.env.CSRF_SECRET,
    [s.active_generation, s.graph_revision, s.role, s.auth_epoch].join(":"),
  );
  const cursor = c.req.query("cursor") || "";
  if (cursor && !z.uuid().safeParse(cursor)) fail(400, "INVALID_INPUT");
  if (
    (cursor || c.req.query("revision")) &&
    revision !== c.req.query("revision")
  )
    fail(409, "SNAPSHOT_CHANGED");
  return {
    revision,
    cursor,
    g: s.active_generation,
    admin: s.role === "admin",
  };
}
export async function result<T extends { id: string }>(
  c: C,
  items: T[],
  revision: string,
  id?: string,
) {
  await fresh(c);
  if (id && !items.length) fail(404, "NOT_FOUND");
  const data: T[] = [];
  let size = 0;
  for (const item of items) {
    size += new TextEncoder().encode(JSON.stringify(item)).length;
    if (size > 126000 || data.length === 100) break;
    data.push(item);
  }
  return ok(c, id ? items[0] : data, 200, {
    graphRevision: revision,
    ...(data.length < items.length ? { nextCursor: data.at(-1)!.id } : {}),
  });
}
export async function people(c: C, id = "") {
  const { revision, cursor, g, admin } = await page(c);
  const rows = await sql(
    c,
    `SELECT p.id,name_zh AS nameZh,name_en AS nameEn,p.version,gender,gender_label AS genderLabel,surname,pinyin,life_status AS lifeStatus,
 birth_date_json AS birthDate,death_date_json AS deathDate,birth_place AS birthPlace,country,city,ancestral_place AS ancestralPlace,bio_zh AS bioZh,bio_en AS bioEn,
 (SELECT json_group_array(value) FROM person_names n WHERE n.generation=p.generation AND n.person_id=p.id AND n.deleted_at IS NULL AND (n.visibility='family' OR ?=1)) AS nicknames,
 (SELECT json_group_object(field_key,visibility) FROM field_visibility v WHERE v.generation=p.generation AND v.resource_type='person' AND v.resource_id=p.id) AS policy
 FROM people p WHERE p.generation=? AND p.deleted_at IS NULL AND p.id>? AND (?='' OR p.id=?) ORDER BY p.id LIMIT 101`,
    +admin,
    g,
    cursor,
    id,
    id,
  ).all<
    Record<string, string> & {
      id: string;
      nameZh: string;
      nameEn: string;
      version: number;
      policy: string;
    }
  >();
  const items = rows.results.map((row) => {
    const policy = JSON.parse(row.policy) as PersonInput["visibility"];
    const data: Record<string, unknown> = {};
    for (const k of fields) {
      if (!admin && (policy[k] ?? defaultVisibility(k)) !== "family") continue;
      if (row[k] != null)
        data[k] = ["birthDate", "deathDate", "nicknames"].includes(k)
          ? JSON.parse(row[k])
          : row[k];
      if (k === "gender" && row.genderLabel) data.genderLabel = row.genderLabel;
    }
    return {
      id: row.id,
      nameZh: row.nameZh ?? "",
      nameEn: row.nameEn ?? "",
      ...data,
      ...(admin
        ? { version: row.version, visibility: policy }
        : { version: 1 }),
    } as Person;
  });
  return { items, revision };
}
export async function getPeople(c: C) {
  const id = c.req.param("id"),
    { items, revision } = await people(c, id);
  return result(c, items, revision, id);
}
const json = (value: unknown) => (value ? JSON.stringify(value) : null);
export function savePerson(
  c: C,
  p: PersonInput,
  add: Write[0],
  audit: Write[1],
  old?: Person,
) {
  const id = old?.id ?? crypto.randomUUID(),
    g = c.var.session.active_generation,
    now = Date.now(),
    version = (old?.version ?? 0) + 1;
  const values = [
    p.nameZh,
    p.nameEn,
    p.gender,
    p.genderLabel ?? null,
    p.surname ?? null,
    p.pinyin ?? null,
    p.lifeStatus ?? "unknown",
    json(p.birthDate),
    json(p.deathDate),
    p.birthPlace ?? null,
    p.country ?? null,
    p.city ?? null,
    p.ancestralPlace ?? null,
    p.bioZh ?? null,
    p.bioEn ?? null,
    version,
    now,
  ];
  if (old)
    add(
      sql(
        c,
        "UPDATE people SET name_zh=?,name_en=?,gender=?,gender_label=?,surname=?,pinyin=?,life_status=?,birth_date_json=?,death_date_json=?,birth_place=?,country=?,city=?,ancestral_place=?,bio_zh=?,bio_en=?,version=?,updated_at=? WHERE generation=? AND id=?",
        ...values,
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
        "DELETE FROM person_names WHERE generation=? AND person_id=?",
        g,
        id,
      ),
    );
  else
    add(
      sql(
        c,
        "INSERT INTO people(name_zh,name_en,gender,gender_label,surname,pinyin,life_status,birth_date_json,death_date_json,birth_place,country,city,ancestral_place,bio_zh,bio_en,version,updated_at,generation,id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ...values,
        g,
        id,
        now,
      ),
    );
  const policy = Object.fromEntries(
    fields.map((k) => [k, p.visibility[k] ?? defaultVisibility(k)]),
  ) as Record<Field, string>;
  add(
    sql(
      c,
      "INSERT INTO field_visibility SELECT ?,'person',?,key,value FROM json_each(?)",
      g,
      id,
      JSON.stringify(policy),
    ),
  );
  if (p.nicknames?.length)
    add(
      sql(
        c,
        "INSERT INTO person_names(generation,id,person_id,value,visibility,created_at,updated_at) SELECT ?,json_extract(value,'$.id'),?,json_extract(value,'$.name'),?,?,? FROM json_each(?)",
        g,
        id,
        policy.nicknames,
        now,
        now,
        JSON.stringify(
          p.nicknames.map((name) => ({ name, id: crypto.randomUUID() })),
        ),
      ),
    );
  audit("person", id, old ?? null, { ...p, visibility: policy, id, version });
  return id;
}
export const createPerson = (c: C) =>
  mutate(c, async (add, audit) => {
    if (!c.var.session.initialized) fail(409, "SETUP_REQUIRED");
    return { id: savePerson(c, input(c, personInput), add, audit), version: 1 };
  });
export async function impact(c: C) {
  if (c.var.session.role !== "admin") fail(403, "FORBIDDEN");
  const id = c.req.param("id")!,
    person = (await people(c, id)).items[0];
  if (!person) fail(404, "NOT_FOUND");
  const relations = await sql(
    c,
    "SELECT count(*) AS total FROM relations WHERE generation=? AND (x=? OR y=?) AND deleted_at IS NULL",
    c.var.session.active_generation,
    id,
    id,
  ).first("total");
  const resources = await sql(
    c,
    `SELECT m.kind,COUNT(*) AS n FROM memories m,json_each(m.payload,'$.people') j WHERE m.generation=? AND j.value=? AND m.deleted_at IS NULL GROUP BY m.kind`,
    c.var.session.active_generation,
    id,
  ).all<{ kind: string; n: number }>();
  await fresh(c);
  return ok(c, {
    relations,
    story: 0,
    event: 0,
    media: 0,
    ...Object.fromEntries(resources.results.map((r) => [r.kind, r.n])),
    version: person.version,
  });
}
export const editPerson = (c: C) =>
  mutate(c, async (add, audit) => {
    const g = c.var.session.active_generation,
      id = c.req.param("id")!;
    const old = (await people(c, id)).items[0];
    if (!old) fail(404, "NOT_FOUND");
    checkVersion(c, old.version);
    const version = old.version + 1;
    if (c.req.method === "DELETE") {
      const now = Date.now();
      add(
        sql(
          c,
          "UPDATE people SET deleted_at=?,version=?,updated_at=? WHERE generation=? AND id=?",
          now,
          version,
          now,
          g,
          id,
        ),
        sql(
          c,
          "INSERT INTO trash_entries VALUES(?,?,'person',?,?,?,?,?)",
          g,
          crypto.randomUUID(),
          id,
          now,
          now + 2592000000,
          crypto.randomUUID(),
          version,
        ),
        sql(
          c,
          "UPDATE family_settings SET default_focus_id=NULL,version=version+1,updated_at=? WHERE generation=? AND default_focus_id=?",
          now,
          g,
          id,
        ),
      );
      audit("person", id, old, null);
    } else {
      const { id: _id, version: _v, ...prior } = old;
      const patch = input(c, z.record(z.string(), z.unknown()));
      for (const key of fields) if (patch[key] === null) patch[key] = undefined;
      if (patch.genderLabel === null) patch.genderLabel = undefined;
      const parsed = personInput.safeParse({
        ...prior,
        unknown: !old.nameZh && !old.nameEn,
        ...patch,
        visibility: {
          ...prior.visibility,
          ...z
            .record(z.string(), z.unknown())
            .catch({})
            .parse(patch.visibility),
        },
      });
      if (!parsed.success) fail(400, "INVALID_INPUT");
      savePerson(c, parsed.data, add, audit, old);
    }
    return { id, version };
  });
