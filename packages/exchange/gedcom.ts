import { type Dataset, type Row, columns, check } from "./model";
import { partialDate, type PartialDate } from "../domain/date";
import { fields } from "../domain/graph";
const months = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ");
type Node = {
  tag: string;
  ref: string;
  value: string;
  line: number;
  children: Node[];
};
const children = (n: Node | undefined, t: string) =>
  n?.children.filter((x) => x.tag === t) ?? [];
const first = (n: Node | undefined, t: string) => children(n, t)[0];
const value = (n: Node | undefined, t: string) => first(n, t)?.value ?? "";
export function importGed(text: string, base: Dataset) {
  check(text.length <= 8e6);
  const warnings: string[] = [],
    root: Node = { tag: "", ref: "", value: "", children: [], line: 0 },
    stack = [root],
    refs = new Set<string>();
  const warn = (n: Node) =>
    warnings.push(n.line + " · " + n.tag + " " + n.value.slice(0, 120));
  for (const [i, s] of text
    .replace(/^\ufeff/, "")
    .trimEnd()
    .split(/\r?\n/)
    .entries()) {
    const match = /^(\d+) (?:(@[^\s@]+@) )?([A-Z0-9_]+)(?: (.*))?$/.exec(s);
    if (!match || s.length > 8192 || +match[1]! > 30 || !stack[+match[1]!])
      throw Error("GEDCOM #" + (i + 1));
    const level = +match[1]!,
      parent = stack[level]!;
    const n: Node = {
      ref: match[2] ?? "",
      tag: match[3]!,
      value: match[4] ?? "",
      line: i + 1,
      children: [],
    };
    if (n.ref) {
      check(!refs.has(n.ref));
      refs.add(n.ref);
    }
    if (["CONT", "CONC"].includes(n.tag))
      parent.value += (n.tag === "CONT" ? "\n" : "") + n.value;
    else parent.children.push(n);
    stack.length = level + 1;
    stack.push(n);
    if (
      !"HEAD GEDC VERS CHAR SOUR SUBM FORM INDI NAME SEX BIRT DEAT DATE PLAC FAMC FAMS PEDI SURN GIVN FAM HUSB WIFE CHIL MARR DIV TRLR"
        .split(" ")
        .includes(n.tag)
    )
      warn(n);
  }
  const head = first(root, "HEAD"),
    version = value(first(head, "GEDC"), "VERS");
  check(
    root.children[0] === head &&
      root.children.at(-1)?.tag === "TRLR" &&
      ["5.5.1", "7.0"].includes(version),
  );
  if (value(head, "CHAR") && value(head, "CHAR") !== "UTF-8")
    throw Error("UTF8");
  const d = structuredClone(base),
    ids = new Map<string, string>(),
    now = Date.now();
  const defaults = {
    version: 1,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
  const personName = new Set(d.people.map((x) => x.name_zh || x.name_en));
  function date(n?: Node) {
    const node = first(n, "DATE");
    if (!node) return null;
    const [year, month, day] = node.value.split(" ").reverse();
    const y = Number(year),
      m = months.indexOf(month ?? "") + 1;
    const parsed = partialDate.safeParse(
      day
        ? {
            kind: "exact",
            date:
              year +
              "-" +
              String(m).padStart(2, "0") +
              "-" +
              day.padStart(2, "0"),
          }
        : month
          ? { kind: "month", year: y, month: m }
          : { kind: "year", year: y },
    );
    if (parsed.success) return JSON.stringify(parsed.data);
    warn(node);
    return JSON.stringify({
      kind: "unknown",
      original: node.value.slice(0, 200),
    });
  }
  const byRef = new Map<string, Node>();
  for (const n of children(root, "INDI")) {
    check(n.ref);
    const id = crypto.randomUUID();
    ids.set(n.ref, id);
    byRef.set(n.ref, n);
    const name = first(n, "NAME"),
      full = (
        name?.value || [value(name, "GIVN"), value(name, "SURN")].join(" ")
      )
        .replaceAll("/", "")
        .trim()
        .replaceAll("@@", "@");
    if (personName.has(full)) warn(n);
    personName.add(full);
    children(n, "NAME").slice(1).forEach(warn);
    const chinese = /\p{Script=Han}/u.test(full);
    const p: Row = Object.fromEntries(columns("people").map((k) => [k, null]));
    const birth = first(n, "BIRT"),
      death = first(n, "DEAT"),
      sex = value(n, "SEX");
    Object.assign(p, defaults, {
      id,
      name_en: chinese ? "" : full,
      name_zh: chinese ? full : "",
      surname: value(name, "SURN") || name?.value.split("/")[1] || null,
      gender: sex === "M" ? "male" : sex === "F" ? "female" : "unknown",
      life_status: death && death.value !== "N" ? "deceased" : "unknown",
      birth_date_json: date(birth),
      death_date_json: date(death),
      birth_place: value(birth, "PLAC") || null,
    });
    if (first(death, "PLAC")) warn(first(death, "PLAC")!);
    d.people.push(p);
    for (const field_key of fields)
      d.field_visibility.push({
        resource_type: "person",
        resource_id: id,
        field_key,
        visibility: "admin",
      });
  }
  const idOf = (n: Node) => {
    const id = ids.get(n.value);
    if (!id) throw Error("GEDCOM #" + n.line);
    return id;
  };
  const common = { ...defaults, certainty: "reported", visibility: "admin" };
  for (const fam of children(root, "FAM")) {
    const parents = [...children(fam, "HUSB"), ...children(fam, "WIFE")].map(
      idOf,
    );
    check(parents.length <= 2);
    if (parents.length === 2) {
      const [a, b] = parents.sort(),
        married = first(fam, "MARR"),
        end = first(fam, "DIV");
      d.partner_edges.push({
        ...common,
        id: crypto.randomUUID(),
        a_id: a!,
        b_id: b!,
        kind: married ? "marriage" : "unknown",
        status: end ? "divorced" : "unknown",
        start_date_json: date(married),
        end_date_json: date(end),
      });
    }
    for (const child of children(fam, "CHIL")) {
      const child_id = idOf(child),
        pedigree = value(
          children(byRef.get(child.value), "FAMC").find(
            (x) => x.value === fam.ref,
          ),
          "PEDI",
        ).toUpperCase();
      for (const parent_id of parents)
        d.parent_edges.push({
          ...common,
          id: crypto.randomUUID(),
          parent_id,
          child_id,
          kind:
            pedigree === "BIRTH"
              ? "biological"
              : pedigree === "ADOPTED"
                ? "adoptive"
                : "unknown",
          status: "unknown",
          start_date_json: null,
          end_date_json: null,
        });
      if (!parents.length) warn(child);
    }
  }
  for (const person of byRef.values())
    for (const n of person.children)
      if (["FAMC", "FAMS"].includes(n.tag) && !refs.has(n.value))
        throw Error("GEDCOM #" + n.line);
  return { d, warnings, version };
}
export function exportGed(d: Dataset, version: "5.5.1" | "7.0") {
  const lines = ["0 HEAD", "1 SOUR FamilyRoots", "1 GEDC", "2 VERS " + version],
    warnings: string[] = [];
  if (version === "5.5.1")
    lines.push(
      "2 FORM LINEAGE-LINKED",
      "1 CHAR UTF-8",
      "1 SUBM @S1@",
      "0 @S1@ SUBM",
      "1 NAME FamilyRoots",
    );
  function clean(x: unknown) {
    return String(x)
      .replace(/[\r\n/]/g, " ")
      .replaceAll("@", "@@");
  }
  const people = new Map(
    d.people.filter((x) => x.deleted_at === null).map((x) => [x.id!, x]),
  );
  const ref = (id: unknown) => "@I" + String(id).replaceAll("-", "") + "@";
  const families: string[] = [],
    links = new Map<Row["id"], string[]>();
  function role(id: Row["id"]) {
    const g = people.get(id!)?.gender;
    return g === "male" ? "HUSB" : g === "female" ? "WIFE" : "";
  }
  function link(id: Row["id"], ...values: string[]) {
    links.set(id, [...(links.get(id) ?? []), ...values]);
  }
  for (const e of [...d.parent_edges, ...d.partner_edges]) {
    if (e.deleted_at !== null) continue;
    const id = "@F" + String(e.id).replaceAll("-", "") + "@",
      p = e.parent_id ?? e.a_id!,
      other = e.child_id ?? e.b_id!;
    if (
      !role(p) ||
      !people.has(other) ||
      (!e.child_id && (!role(other) || role(other) === role(p)))
    ) {
      warnings.push("FAM " + e.id);
      continue;
    }
    families.push("0 " + id + " FAM", "1 " + role(p) + " " + ref(p));
    link(p, "1 FAMS " + id);
    if (e.child_id) {
      families.push("1 CHIL " + ref(other));
      link(other, "1 FAMC " + id);
      if (["adoptive", "biological"].includes(String(e.kind))) {
        const v = e.kind === "adoptive" ? "ADOPTED" : "BIRTH";
        link(other, "2 PEDI " + (version === "7.0" ? v : v.toLowerCase()));
      } else warnings.push("PEDI " + e.id);
    } else {
      families.push("1 " + role(other) + " " + ref(other));
      link(other, "1 FAMS " + id);
      if (e.kind === "marriage") families.push("1 MARR Y");
      if (e.status === "divorced") families.push("1 DIV Y");
    }
    if (e.start_date_json || e.end_date_json || e.status !== "unknown")
      warnings.push("STATUS " + e.id);
  }
  for (const [id, p] of people) {
    lines.push("0 " + ref(id) + " INDI");
    if (p.name_zh || p.name_en)
      lines.push("1 NAME " + clean(p.name_zh || p.name_en));
    if (p.surname) lines.push("2 SURN " + clean(p.surname));
    if (role(id)) lines.push("1 SEX " + (p.gender === "male" ? "M" : "F"));
    for (const [tag, k] of [
      ["BIRT", "birth_date_json"],
      ["DEAT", "death_date_json"],
    ] as const) {
      if (
        !p[k] &&
        !(tag === "DEAT" && p.life_status === "deceased") &&
        !(tag === "BIRT" && p.birth_place)
      )
        continue;
      lines.push("1 " + tag + (tag === "DEAT" && !p[k] ? " Y" : ""));
      if (p[k]) {
        const date = JSON.parse(String(p[k])) as PartialDate;
        if (date.kind === "exact") {
          const [y, m, day] = date.date.split("-");
          lines.push(
            "2 DATE " + Number(day) + " " + months[Number(m) - 1] + " " + y,
          );
        } else if (date.kind === "year" || date.kind === "month")
          lines.push(
            "2 DATE " +
              (date.kind === "month" ? months[date.month - 1] + " " : "") +
              date.year,
          );
        else warnings.push("DATE " + id);
      }
      if (tag === "BIRT" && p.birth_place)
        lines.push("2 PLAC " + clean(p.birth_place));
    }
    lines.push(...(links.get(id) ?? []));
  }
  for (const t of [
    "sibling_assertions",
    "kinship_overrides",
    "memories",
    "person_names",
  ] as const)
    for (const r of d[t]) warnings.push(t + " " + r.id);
  return { text: [...lines, ...families, "0 TRLR", ""].join("\r\n"), warnings };
}
