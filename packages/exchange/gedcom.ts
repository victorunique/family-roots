import { type Dataset, type Row, columns, check } from "./model";
import { bounds, partialDate, type PartialDate } from "../domain/date";
import { fields, normalText } from "../domain/graph";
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
      !"HEAD GEDC VERS CHAR SOUR SUBM FORM INDI NAME NICK _AKA SEX BIRT DEAT DATE PLAC FAMC FAMS PEDI SURN GIVN FAM HUSB WIFE CHIL MARR DIV TRLR"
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
  const nameKey = (given: unknown, surname: unknown) =>
    JSON.stringify([normalText(String(given)), normalText(String(surname))]);
  const personName = new Set(
    d.people.map((x) => nameKey(x.given_names, x.surname)),
  );
  function calendar(text: string) {
    const m = /^(?:(?:(\d{1,2}) )?([A-Z]{3}) )?(\d{1,4})$/.exec(text);
    if (!m) return;
    const year = Number(m[3]),
      month = months.indexOf(m[2] ?? "") + 1;
    const parsed = partialDate.safeParse(
      m[1]
        ? {
            kind: "exact",
            date:
              m[3]!.padStart(4, "0") +
              "-" +
              String(month).padStart(2, "0") +
              "-" +
              m[1].padStart(2, "0"),
          }
        : m[2]
          ? { kind: "month", month, year }
          : { kind: "year", year },
    );
    return parsed.data;
  }
  function date(n?: Node) {
    const node = first(n, "DATE");
    if (!node) return null;
    const text = node.value.trim().toUpperCase().replace(/\s+/g, " ");
    const simple = calendar(text);
    if (simple) return JSON.stringify(simple);
    const interval =
      /^BET (.+?) AND (.+)$/.exec(text) ?? /^FROM (.+?) TO (.+)$/.exec(text);
    if (interval) {
      const from = bounds(calendar(interval[1]!))?.[0],
        to = bounds(calendar(interval[2]!))?.[1];
      if (from && to && from <= to)
        return JSON.stringify({
          kind: "range",
          from,
          to,
          original: node.value.slice(0, 200),
        });
    }
    warn(node);
    return JSON.stringify({
      kind: "unknown",
      original: node.value.slice(0, 200),
    });
  }
  let unparsedNames = 0;
  const byRef = new Map<string, Node>();
  for (const n of children(root, "INDI")) {
    check(n.ref);
    const id = crypto.randomUUID();
    ids.set(n.ref, id);
    byRef.set(n.ref, n);
    const name = first(n, "NAME");
    const text = (s: string) => s.trim().replaceAll("@@", "@");
    const raw = name?.value ?? "";
    const parts = /^([^/]*)\/([^/]+)\/\s*$/.exec(raw);
    const given = text(value(name, "GIVN") || parts?.[1] || "");
    const surname = text(value(name, "SURN") || parts?.[2] || "");
    const named =
      !!given && !!surname && given.length <= 200 && surname.length <= 200;
    const fallback = named
      ? ""
      : text(raw.replaceAll("/", "")) ||
        [given, surname].filter(Boolean).join(" ");
    if (named) {
      const key = nameKey(given, surname);
      if (personName.has(key)) warn(n);
      personName.add(key);
    } else if (fallback && name) {
      if (fallback.length > 200) throw Error("GED_NAME_TOO_LONG #" + name.line);
      unparsedNames++;
      warn(name);
    }
    children(n, "NAME").slice(1).forEach(warn);
    const p: Row = Object.fromEntries(columns("people").map((k) => [k, null]));
    const birth = first(n, "BIRT"),
      death = first(n, "DEAT"),
      sex = value(n, "SEX");
    Object.assign(p, defaults, {
      id,
      given_names: named ? given : "",
      surname: named ? surname : "",
      gender: sex === "M" ? "male" : sex === "F" ? "female" : "unknown",
      life_status: death && death.value !== "N" ? "deceased" : "unknown",
      birth_date_json: date(birth),
      death_date_json: date(death),
      birth_place: value(birth, "PLAC") || null,
    });
    if (first(death, "PLAC")) warn(first(death, "PLAC")!);
    if (sex && !["M", "F", "U"].includes(sex)) warn(first(n, "SEX")!);
    const aliases = [...children(name, "NICK"), ...children(n, "_AKA")];
    if (fallback && name) aliases.unshift(name);
    for (const [index, alias] of aliases.entries()) {
      const text =
        alias === name ? fallback : alias.value.trim().replaceAll("@@", "@");
      if (index >= 32 || !text || text.length > 200) {
        warn(alias);
        continue;
      }
      d.person_names.push({
        ...defaults,
        id: crypto.randomUUID(),
        person_id: id,
        kind: "nickname",
        value: text,
        locale: null,
        visibility: "admin",
      });
    }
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
  const families = new Map(children(root, "FAM").map((n) => [n.ref, n]));
  for (const fam of children(root, "FAM")) {
    if (!fam.ref) throw Error("GEDCOM #" + fam.line);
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
      if (["FAMC", "FAMS"].includes(n.tag)) {
        const family = families.get(n.value);
        if (!family) throw Error("GEDCOM #" + n.line);
        if (
          !family.children.some(
            (x) =>
              x.value === person.ref &&
              (n.tag === "FAMC"
                ? x.tag === "CHIL"
                : ["HUSB", "WIFE"].includes(x.tag)),
          )
        )
          warn(n);
      }
  return { d, warnings, version, families: families.size, unparsedNames };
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
  function emitDate(target: string[], raw: Row[string], id: unknown) {
    const date = JSON.parse(String(raw)) as PartialDate;
    function exact(iso: string) {
      const [y, m, day] = iso.split("-");
      return Number(day) + " " + months[Number(m) - 1] + " " + y;
    }
    if (date.kind === "exact") target.push("2 DATE " + exact(date.date));
    else if (date.kind === "month" || date.kind === "year")
      target.push(
        "2 DATE " +
          (date.kind === "month" ? months[date.month - 1] + " " : "") +
          date.year,
      );
    else if (date.kind === "range")
      target.push("2 DATE BET " + exact(date.from) + " AND " + exact(date.to));
    else warnings.push("DATE " + id);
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
      if (e.kind === "marriage") {
        families.push(e.start_date_json ? "1 MARR" : "1 MARR Y");
        if (e.start_date_json) emitDate(families, e.start_date_json, e.id);
      }
      if (e.status === "divorced") {
        families.push(e.end_date_json ? "1 DIV" : "1 DIV Y");
        if (e.end_date_json) emitDate(families, e.end_date_json, e.id);
      }
    }
    if (e.start_date_json || e.end_date_json || e.status !== "unknown")
      warnings.push("STATUS " + e.id);
  }
  for (const [id, p] of people) {
    lines.push("0 " + ref(id) + " INDI");
    if (p.given_names && p.surname) {
      lines.push(
        "1 NAME " + clean(p.given_names) + " /" + clean(p.surname) + "/",
        "2 GIVN " + clean(p.given_names),
        "2 SURN " + clean(p.surname),
      );
    }
    const aliases = d.person_names.filter(
      (n) => n.person_id === id && n.deleted_at === null,
    );
    if (!p.given_names && aliases.length) lines.push("1 NAME");
    for (const alias of aliases) lines.push("2 NICK " + clean(alias.value));
    if (p.biography) warnings.push("Biography " + id);
    if (p.gender === "other") warnings.push("SEX " + id);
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
      if (p[k]) emitDate(lines, p[k]!, id);
      if (tag === "BIRT" && p.birth_place)
        lines.push("2 PLAC " + clean(p.birth_place));
    }
    lines.push(...(links.get(id) ?? []));
  }
  for (const t of [
    "sibling_assertions",
    "kinship_overrides",
    "memories",
  ] as const)
    for (const r of d[t]) warnings.push(t + " " + r.id);
  return { text: [...lines, ...families, "0 TRLR", ""].join("\r\n"), warnings };
}
