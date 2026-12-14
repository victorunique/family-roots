import {
  check,
  names,
  validateData,
  type Dataset,
  type Row,
  type Table,
} from "./model";

export type Choices = Record<string, "local" | "incoming">;
export function conflicts(current: Dataset, incoming: Dataset) {
  const people = new Map(current.people.map((r) => [r.id, r]));
  return incoming.people.flatMap((row) => {
    const local = people.get(row.id);
    return local ? [{ id: String(row.id), local, incoming: row }] : [];
  });
}
function key(t: Table, r: Row) {
  if (t === "field_visibility") return r.resource_id + ":" + r.field_key;
  if (t === "audit_subjects") return r.audit_id + ":" + r.person_id;
  return String(r.id);
}
function profile(t: Table, r: Row) {
  if (t === "people") return r.id;
  if (t === "person_names") return r.person_id;
  if (
    t === "field_visibility" ||
    (t === "trash_entries" && r.resource_type === "person")
  )
    return r.resource_id;
}
export function mergeData(
  current: Dataset,
  incoming: Dataset,
  merge: boolean,
  choices: Choices = {},
) {
  const d = structuredClone(current);
  const overlap = new Set(conflicts(current, incoming).map((x) => x.id));
  for (const id of overlap)
    check(merge && (choices[id] === "local" || choices[id] === "incoming"));
  for (const t of names) {
    if (t === "family_settings") continue;
    const selected = (row: Row, side: "local" | "incoming") => {
      const id = String(profile(t, row));
      return !overlap.has(id) || choices[id] === side;
    };
    const map = new Map(
      d[t]
        .filter((row) => selected(row, "local"))
        .map((row) => [key(t, row), row]),
    );
    for (const row of incoming[t]) {
      if (!selected(row, "incoming")) continue;
      const id = key(t, row);
      const existing = map.get(id);
      if (existing) {
        check(merge);
        if (t === "objects") check(existing.sha === row.sha);
        if (t === "person_names") check(existing.person_id === row.person_id);
      }
      map.set(id, row);
    }
    d[t] = Array.from(map.values());
  }
  validateData(d);
  return d;
}
