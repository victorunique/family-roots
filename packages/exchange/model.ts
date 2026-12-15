import { z } from "zod";
import { fields } from "../domain/graph";
import { memoryInput } from "../domain/memory";
import { partialDate, bounds } from "../domain/date";
const lifecycle = " version created_at updated_at deleted_at";
const edge =
  " kind status certainty start_date_json end_date_json visibility" + lifecycle;
const tables = {
  people:
    "id given_names surname gender gender_label birth_date_json birth_place life_status death_date_json country city biography" +
    lifecycle,
  family_settings:
    "name_zh name_en description_zh description_en timezone default_focus_id logo_media_id quota_config_json visibility_defaults_json initialized version created_at updated_at",
  person_names: "id person_id kind value locale visibility" + lifecycle,
  field_visibility: "resource_type resource_id field_key visibility",
  parent_edges: "id parent_id child_id" + edge,
  partner_edges: "id a_id b_id" + edge,
  sibling_assertions:
    "id a_id b_id kind relative_order certainty visibility" + lifecycle,
  kinship_overrides:
    "id from_person_id to_person_id relation_key zh en pinyin visibility" +
    lifecycle,
  memories: "id kind payload" + lifecycle,
  audit_log:
    "id resource_type resource_id action actor_role before_json after_json batch_id origin timestamp redacted",
  audit_subjects: "audit_id person_id",
  trash_entries:
    "id resource_type resource_id deleted_at expires_at delete_batch_id version",
  objects: "id size mime sha",
};
export type Table = keyof typeof tables;
export const names = Object.keys(tables) as Table[];
export const columns = (t: Table) => tables[t].split(" ");
export type Row = Record<string, string | number | null>;
export type Dataset = Record<Table, Row[]>;
export function blank() {
  return Object.fromEntries(names.map((k) => [k, []])) as unknown as Dataset;
}
export function counts(d: Dataset) {
  return Object.fromEntries(names.map((k) => [k, d[k].length])) as Record<
    Table,
    number
  >;
}
export function check(valid: unknown): asserts valid {
  if (!valid) throw new Error("INVALID_BACKUP");
}
export function validate(t: Table, row: Row) {
  const keys = columns(t);
  check(Object.keys(row).length === keys.length);
  for (const k of keys) {
    const v = row[k];
    check(v === null || typeof v === "string" || Number.isSafeInteger(v));
    if (
      [
        "version",
        "created_at",
        "updated_at",
        "expires_at",
        "initialized",
        "timestamp",
        "size",
        "redacted",
      ].includes(k)
    )
      check(typeof v === "number" && v >= (k === "version" ? 1 : 0));
    else if (k === "deleted_at") check(v === null || typeof v === "number");
    else check(typeof v === "string" || v === null);
    if (k === "id" || k.endsWith("_id")) {
      if (
        v === null &&
        [
          "from_person_id",
          "to_person_id",
          "default_focus_id",
          "logo_media_id",
        ].includes(k)
      )
        continue;
      if (t === "audit_log" && k === "resource_id" && v === "family") continue;
      z.uuid().parse(k === "batch_id" ? String(v).replace(/^high:/, "") : v);
    }
    if (v !== null && k.endsWith("_json")) {
      const obj = JSON.parse(String(v));
      if (k.endsWith("_date_json")) partialDate.parse(obj);
    }
    if (k === "visibility") check(v === "family" || v === "admin");
    if (k === "certainty")
      check(["uncertain", "confirmed", "reported"].includes(String(v)));
  }
  if (t === "family_settings") {
    new Intl.DateTimeFormat("en", { timeZone: String(row.timezone) });
    check(row.initialized === 1);
  }
  if (t === "field_visibility")
    check(
      row.resource_type === "person" && fields.some((x) => x === row.field_key),
    );
  if (t === "memories") {
    const raw = JSON.parse(String(row.payload)),
      m = memoryInput.parse(raw);
    check(
      m.kind === row.kind && Object.keys(m).every((k) => Object.hasOwn(raw, k)),
    );
  }
  if (t === "people") {
    check(
      ["male", "female", "unknown", "other"].includes(String(row.gender)) &&
        ["unknown", "living", "deceased"].includes(String(row.life_status)),
    );
    check(!(row.life_status === "living" && row.death_date_json));
    const { given_names: given, surname } = row;
    check(
      typeof given === "string" &&
        typeof surname === "string" &&
        given === given.trim() &&
        surname === surname.trim() &&
        given.length <= 200 &&
        surname.length <= 200 &&
        !!given === !!surname,
    );
    check(String(row.biography ?? "").length <= 4096);
    for (const k of ["city", "country", "birth_place"])
      check(String(row[k] ?? "").length <= 300);
  }
  if (t === "trash_entries")
    check(
      ["person", "relation", "media", "event", "story"].includes(
        String(row.resource_type),
      ),
    );
  if (t === "objects")
    check(
      ["image/webp", "image/jpeg", "image/png", "application/pdf"].includes(
        String(row.mime),
      ) && /^[\w-]{43}$/.test(String(row.sha)),
    );
  if (t === "sibling_assertions")
    check(
      ["same", "unknown", "a_older", "b_older"].includes(
        String(row.relative_order),
      ),
    );
  for (const [a, b] of [
    ["birth_date_json", "death_date_json"],
    ["start_date_json", "end_date_json"],
  ] as const) {
    if (row[a] && row[b]) {
      const lo = bounds(JSON.parse(String(row[a]))),
        hi = bounds(JSON.parse(String(row[b])));
      check(!lo || !hi || lo[0] <= hi[1]);
    }
  }
}
export function validateData(d: Dataset) {
  check(d.family_settings.length === 1);
  for (const t of names) for (const r of d[t]) validate(t, r);
  const ids = new Set(d.people.map((p) => p.id));
  check(ids.size === d.people.length);
  const permissions = new Set<string>();
  for (const v of d.field_visibility) {
    check(ids.has(v.resource_id));
    const key = v.resource_id + ":" + v.field_key;
    check(!permissions.has(key));
    permissions.add(key);
  }
  check(permissions.size === ids.size * fields.length);
  const focus = d.family_settings[0]?.default_focus_id;
  if (focus)
    check(d.people.some((p) => p.id === focus && p.deleted_at === null));
  for (const n of d.person_names) check(ids.has(n.person_id));
  for (const e of [...d.partner_edges, ...d.sibling_assertions]) {
    check(ids.has(e.a_id) && ids.has(e.b_id) && e.a_id !== e.b_id);
  }
  const graph = new Map<string, string[]>();
  for (const e of d.parent_edges) {
    check(ids.has(e.parent_id) && ids.has(e.child_id));
    if (e.deleted_at !== null) continue;
    const key = String(e.parent_id);
    graph.set(key, [...(graph.get(key) ?? []), String(e.child_id)]);
  }
  const visited = new Set<string>(),
    path = new Set<string>();
  function walk(id: string) {
    check(!path.has(id));
    if (visited.has(id)) return;
    path.add(id);
    for (const child of graph.get(id) ?? []) walk(child);
    path.delete(id);
    visited.add(id);
  }
  for (const id of graph.keys()) walk(id);
  const media = new Set(d.objects.map((x) => x.id));
  const logo = d.family_settings[0]?.logo_media_id;
  if (logo)
    check(
      d.objects.some(
        (o) => o.id === logo && String(o.mime).startsWith("image/"),
      ),
    );
  check(d.memories.filter((r) => r.kind === "media").length === media.size);
  for (const m of d.memories) {
    if (m.kind === "media") check(media.has(m.id));
    const payload = memoryInput.parse(JSON.parse(String(m.payload)));
    check(
      payload.people.every((id) => ids.has(id)) &&
        payload.attachments.every((id) => media.has(id)),
    );
  }
}
