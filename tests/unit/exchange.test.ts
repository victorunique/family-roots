import {
  mergeData,
  conflicts,
  type Choices,
} from "../../packages/exchange/merge";
import { test, expect } from "vitest";
import { importGed, exportGed } from "../../packages/exchange/gedcom";
import { blank, validateData } from "../../packages/exchange/model";
import { pack, unpack, csv, parseTable } from "../../packages/exchange/archive";
import { BlobWriter, TextReader, ZipWriter } from "@zip.js/zip.js";
function family() {
  const d = blank();
  d.family_settings.push({
    name_zh: "林",
    name_en: "Oak",
    description_zh: "",
    description_en: "",
    timezone: "UTC",
    default_focus_id: null,
    logo_media_id: null,
    quota_config_json: "{}",
    visibility_defaults_json: "{}",
    initialized: 1,
    version: 1,
    created_at: 1,
    updated_at: 1,
  });
  return d;
}
const head = "0 HEAD\n1 GEDC\n2 VERS 5.5.1\n1 CHAR UTF-8\n";
const doc =
  head +
  `0 @F@ FAM
1 HUSB @P@
1 WIFE @M@
1 MARR Y
1 DIV Y
1 CHIL @C@
0 @P@ INDI
1 NAME Robin /Oak/
1 SEX M
1 BIRT
2 DATE 12 MAR 1983
2 PLAC York
0 @C@ INDI
1 NAME 林叶
1 SEX F
1 FAMC @F@
2 PEDI adopted
1 BIRT
2 DATE MAR 2011
1 OBJE
2 FILE https://example.invalid
0 @M@ INDI
1 NAME Lily
1 SEX F
1 BIRT
2 DATE 1983
1 DEAT Y
0 TRLR`;
test.each(["5.5.1", "7.0"] as const)(
  "GEDCOM %s preview and core round trip",
  (version) => {
    const { d, warnings, unparsedNames } = importGed(
      doc.replace("5.5.1", version),
      family(),
    );
    expect(unparsedNames).toBe(2);
    expect(warnings.join()).toContain("FILE");
    validateData(d);
    expect(d.partner_edges[0]?.status).toBe("divorced");
    const out = exportGed(d, version);
    expect(out.text).not.toContain("example.invalid");
    expect(out.text).toContain("2 GIVN Robin\r\n2 SURN Oak");
    expect(d.people[1]).toMatchObject({ given_names: "", surname: "" });
    expect(d.person_names[0]).toMatchObject({
      value: "林叶",
      visibility: "admin",
    });
    expect(warnings.join()).toContain("NAME 林叶");
    const back = importGed(out.text, family()).d;
    expect(back.people[0]).toMatchObject({
      given_names: "Robin",
      surname: "Oak",
    });
    expect(back.parent_edges.map((e) => e.kind)).toEqual([
      "adoptive",
      "adoptive",
    ]);
    expect(back.people.map((p) => p.birth_date_json)).toEqual(
      d.people.map((p) => p.birth_date_json),
    );
    d.people[0]!.gender = "unknown";
    expect(exportGed(d, version).warnings.join()).toContain("FAM");
    const cycle = structuredClone(d);
    cycle.parent_edges.push({
      ...d.parent_edges[0]!,
      id: crypto.randomUUID(),
      parent_id: d.people[1]!.id!,
      child_id: d.people[0]!.id!,
    });
    expect(() => validateData(cycle)).toThrow();
  },
);
test("untrusted archive and malformed references", async () => {
  for (const bad of [
    doc.replace("1 NAME Lily", "1 NAME " + "L".repeat(201)),
    doc.replace("1 CHIL @C@", "1 CHIL @Z@"),
    doc.replace("UTF-8", "ANSEL"),
    doc.slice(0, -6),
    doc.replace("1 NAME Lily", "8 NAME Lily"),
    doc.replace("@M@ INDI", "@P@ INDI"),
  ])
    expect(() => importGed(bad, family())).toThrow();
  const writer = new ZipWriter(new BlobWriter(), {
    level: 0,
    useWebWorkers: false,
  });
  await writer.add("../escaped", new TextReader("test"));
  await writer.add("manifest.json", new TextReader('{"schemaVersion":999}'));
  await expect(unpack([await writer.close()])).rejects.toThrow();
  const row = { audit_id: "=SUM(A1)", person_id: '@data,\n"🍃"' };
  const data = csv("audit_subjects", [row]);
  expect(data).not.toContain("\n=");
  expect(parseTable("audit_subjects", data)).toEqual([row]);
});
test("1000 Unicode profiles and privacy rows round-trip as JSON and CSV", async () => {
  const text =
    head +
    Array.from(
      { length: 1000 },
      (_, i) => "0 @I" + i + "@ INDI\n1 NAME 楠" + i + " 🐼 /陈/\n",
    ).join("") +
    "0 TRLR";
  const { d } = importGed(text, family());
  for (const format of ["json", "csv"] as const) {
    const archives = [];
    for await (const part of pack(d, format, async () => new Blob()))
      archives.push(part.blob);
    const { d: restored } = await unpack(archives);
    expect(restored.people).toEqual(d.people);
    expect(restored.field_visibility).toEqual(d.field_visibility);
  }
}, 30000);
test.each(["json", "csv"] as const)(
  "split %s tables round-trip in reverse volume order",
  async (format) => {
    const { d } = importGed(
      head +
        Array.from(
          { length: 16 },
          (_, i) => "0 @I" + i + "@ INDI\n1 NAME 楠" + i + " 🐼 /陈/\n",
        ).join("") +
        "0 TRLR",
      family(),
    );
    const parts: Blob[] = [];
    for await (const part of pack(d, format, async () => new Blob(), 2048))
      parts.push(part.blob);
    expect(parts.length).toBeGreaterThan(3);
    expect((await unpack(parts.reverse())).d).toEqual(d);
    await expect(unpack(parts.slice(1))).rejects.toThrow();
    await expect(unpack([...parts.slice(1), parts[1]!])).rejects.toThrow();
  },
);
test("merge requires explicit choices and keeps privacy with each person", () => {
  const { d } = importGed(doc, family());
  const incoming = structuredClone(d);
  for (const p of incoming.people)
    Object.assign(p, { given_names: "导入", surname: "林" });
  for (const r of incoming.field_visibility) r.visibility = "family";
  const rows = conflicts(d, incoming);
  expect(rows.length).toBe(3);
  expect(() => mergeData(d, incoming, false)).toThrow();
  expect(() => mergeData(d, incoming, true, {})).toThrow();
  const choices: Choices = {};
  for (const [i, row] of rows.entries())
    choices[row.id] = i ? "incoming" : "local";
  const merged = mergeData(d, incoming, true, choices);
  for (const { id } of rows) {
    const expected = choices[id] === "local" ? d : incoming;
    expect(merged.people.find((p) => p.id === id)).toEqual(
      expected.people.find((p) => p.id === id),
    );
    expect(merged.field_visibility.filter((r) => r.resource_id === id)).toEqual(
      expected.field_visibility.filter((r) => r.resource_id === id),
    );
  }
});
test.each(["5.5.1", "7.0"] as const)(
  "GEDCOM %s dates, aliases and typed references",
  (version) => {
    const text = doc
      .replace("5.5.1", version)
      .replace("1 MARR Y", "1 MARR\n2 DATE JAN 2001")
      .replace("1 DIV Y", "1 DIV\n2 DATE 2020")
      .replace("1 NAME 林叶", "1 NAME 林叶\n2 NICK 小叶\n1 _AKA Leaf")
      .replace("MAR 2011", "BET JAN 2011 AND MAR 2011")
      .replace("12 MAR 1983", "ABT 12 MAR 1983");
    const { d, warnings, families } = importGed(text, family());
    expect(families).toBe(1);
    expect(warnings.join()).toContain("ABT");
    expect(JSON.parse(String(d.people[0]!.birth_date_json))).toEqual({
      kind: "unknown",
      original: "ABT 12 MAR 1983",
    });
    expect(d.person_names.map((n) => n.value)).toEqual([
      "林叶",
      "小叶",
      "Leaf",
      "Lily",
    ]);
    validateData(d);
    const back = importGed(exportGed(d, version).text, family()).d;
    expect(back.person_names.map((n) => n.value)).toEqual([
      "林叶",
      "小叶",
      "Leaf",
      "Lily",
    ]);
    expect(JSON.parse(String(back.people[1]!.birth_date_json))).toMatchObject({
      kind: "range",
      from: "2011-01-01",
      to: "2011-03-31",
    });
    expect(back.partner_edges[0]?.start_date_json).toEqual(
      d.partner_edges[0]?.start_date_json,
    );
    expect(back.partner_edges[0]?.end_date_json).toEqual(
      d.partner_edges[0]?.end_date_json,
    );
    expect(() =>
      importGed(text.replace("1 FAMC @F@", "1 FAMC @P@"), family()),
    ).toThrow(/GEDCOM #/);
  },
);
test("missing and duplicated permissions never fall back to family sharing during restore", () => {
  const { d } = importGed(doc, family());
  const missing = structuredClone(d);
  missing.field_visibility.shift();
  expect(() => validateData(missing)).toThrow();
  d.field_visibility[0] = d.field_visibility[1]!;
  expect(() => validateData(d)).toThrow();
});

test("schema 1 ZIPs receive a specific error instead of being restored", async () => {
  const writer = new ZipWriter(new BlobWriter(), {
    level: 0,
    useWebWorkers: false,
  });
  await writer.add("people.json", new TextReader("[]"));
  await writer.add(
    "manifest.json",
    new TextReader(
      JSON.stringify({ format: "familyroots-backup", schemaVersion: 1 }),
    ),
  );
  await expect(unpack([await writer.close()])).rejects.toThrow("OLD_BACKUP");
});
test("structured GEDCOM names and privacy survive round trips", () => {
  const { d } = importGed(
    head + "0 @P@ INDI\n1 NAME 欧阳伟\n2 GIVN 伟\n2 SURN 欧阳\n0 TRLR",
    family(),
  );
  expect(d.people[0]).toMatchObject({ given_names: "伟", surname: "欧阳" });
  expect(d.person_names).toEqual([]);
  d.people[0]!.surname = "";
  expect(() => validateData(d)).toThrow();
});
