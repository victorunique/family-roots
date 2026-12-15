import { test, expect } from "vitest";
import { resolvePair } from "../../packages/kinship";
import { type Graph, type Relation } from "../../packages/domain/graph";
import type { Person } from "../../packages/domain";
function make(route: string, sex: string, years: number[] = []): Graph {
  const people = Array.from(sex, (s, i): Person => ({
    id: String(i),
    givenNames: "P" + i,
    surname: "Smith",
    version: 1,
    gender: s === "m" ? "male" : s === "f" ? "female" : "unknown",
    ...(years[i] ? { birthDate: { kind: "year", year: years[i] } } : {}),
  }));
  const relations = Array.from(route, (d, i): Relation => {
    const a = String(i),
      b = String(i + 1),
      base = {
        id: a,
        visibility: "family" as const,
        version: 1,
        certainty: "confirmed" as const,
        status: "current" as const,
      };
    if (d === "p")
      return { ...base, type: "partner", aId: a, bId: b, kind: "marriage" };
    if (d === "s")
      return {
        ...base,
        type: "sibling",
        aId: a,
        bId: b,
        kind: "full",
        relativeOrder: "unknown",
      };
    return {
      ...base,
      type: "parent",
      parentId: d === "u" ? b : a,
      childId: d === "u" ? a : b,
      kind: "biological",
    };
  });
  return { people, relations, overrides: [] };
}
const cases: [string, string, string, string][] = [];
for (const a of ["m", "f", "?"])
  for (const b of ["m", "f", "?"]) {
    const parent = b === "m" ? "父亲" : b === "f" ? "母亲" : "父母",
      child = b === "m" ? "儿子" : b === "f" ? "女儿" : "子女";
    cases.push(
      ["u", a + b, parent, "biological"],
      ["d", a + b, child, "biological"],
      [
        "u",
        a + b,
        "养" + (b === "m" ? "父" : b === "f" ? "母" : "父母"),
        "adoptive",
      ],
      [
        "d",
        a + b,
        "养" + (b === "m" ? "子" : b === "f" ? "女" : "子女"),
        "adoptive",
      ],
      [
        "u",
        a + b,
        "继" + (b === "m" ? "父" : b === "f" ? "母" : "父母"),
        "step",
      ],
      [
        "d",
        a + b,
        "继" + (b === "m" ? "子" : b === "f" ? "女" : "子女"),
        "step",
      ],
      ["u", a + b, "监护人", "guardian"],
      ["d", a + b, "被监护人", "guardian"],
      [
        "p",
        a + b,
        b === "m" ? "丈夫" : b === "f" ? "妻子" : "配偶",
        "marriage",
      ],
      ["p", a + b, "伴侣", "partnership"],
      [
        "s",
        a + b,
        b === "m" ? "兄弟" : b === "f" ? "姐妹" : "兄弟姐妹",
        "full",
      ],
      [
        "up",
        a + "f" + b,
        "继" + (b === "m" ? "父" : b === "f" ? "母" : "父母"),
        "biological",
      ],
      [
        "pd",
        a + "m" + b,
        "继" + (b === "m" ? "子" : b === "f" ? "女" : "子女"),
        "marriage",
      ],
    );
    for (const mid of ["m", "f", "?"]) {
      cases.push(
        [
          "uu",
          a + mid + b,
          b === "?"
            ? "祖辈"
            : mid === "?"
              ? b === "m"
                ? "祖辈男性"
                : "祖辈女性"
              : (mid === "f" ? "外" : "") + (b === "m" ? "祖父" : "祖母"),
          "biological",
        ],
        [
          "dd",
          a + mid + b,
          b === "?" || mid === "?"
            ? "孙辈"
            : (mid === "f" ? "外" : "") + (b === "m" ? "孙子" : "孙女"),
          "biological",
        ],
        [
          "uud",
          a + mid + "?" + b,
          b === "?"
            ? "父母的兄弟姐妹"
            : mid === "m"
              ? b === "m"
                ? "伯父或叔父"
                : "姑母"
              : mid === "f"
                ? b === "m"
                  ? "舅父"
                  : "姨母"
                : b === "m"
                  ? "父母的兄弟"
                  : "父母的姐妹",
          "biological",
        ],
        [
          "udd",
          a + "?" + mid + b,
          b === "?" || mid === "?"
            ? "兄弟姐妹的子女"
            : mid === "f"
              ? b === "m"
                ? "外甥"
                : "外甥女"
              : b === "m"
                ? "侄子"
                : "侄女",
          "biological",
        ],
      );
    }
  }
test.each(cases)("directed %s %s → %s (%s)", (route, sex, expected, kind) => {
  const g = make(route, sex);
  g.relations[0]!.kind = kind as Relation["kind"];
  const to = String(route.length),
    result = resolvePair(g, "0", to);
  const candidate = result.forward.candidates[0]!;
  expect(candidate.standard).toBe(expected);
  expect(candidate.pinyin).toBeTruthy();
  expect(candidate.english).toBeTruthy();
  expect(candidate.path.steps.map((s) => s.dir).join("")).toBe(route);
  expect(result.reverse.candidates[0]!.path.people).toEqual(
    [...candidate.path.people].reverse(),
  );
});
test("uncles, cousins, removed generations, partial and limited", () => {
  const pair = (route: string, s: string, y: number[] = []) =>
    resolvePair(make(route, s, y), "0", String(route.length));
  expect(pair("", "?").forward.candidates[0]?.standard).toBe("自己");
  expect(
    pair("uud", "fmfm", [2000, 1970, 1940, 1960]).forward.candidates[0]
      ?.standard,
  ).toBe("伯父");
  expect(
    pair("uud", "fmfm", [2000, 1970, 1940, 1980]).forward.candidates[0]
      ?.standard,
  ).toBe("叔父");
  expect(
    pair("uudd", "fmmmf", [2000, 0, 0, 0, 1990]).forward.candidates[0]
      ?.standard,
  ).toBe("堂姐");
  expect(
    pair("uudd", "mfffm", [1990, 0, 0, 0, 2000]).forward.candidates[0]
      ?.standard,
  ).toBe("表弟");
  expect(pair("uudd", "mfffm").forward.certainty).toBe("ambiguous");
  expect(pair("uuudd", "fmfmff").forward.candidates[0]?.standard).toBe("表姑");
  expect(pair("uuudd", "fmfmff").reverse.candidates[0]?.standard).toBe(
    "表侄女",
  );
  expect(pair("uuuddd", "mmmmmmm").forward.candidates[0]?.english).toBe(
    "Second cousin",
  );
  expect(pair("uuuuudd", "mmmmmmmm").forward.candidates[0]?.english).toContain(
    "3 times",
  );
  expect(pair("uuu", "ffff").forward.candidates[0]?.english).toBe(
    "Great-grandmother",
  );
  const g = make("u", "mf");
  expect(resolvePair(g, "0", "1", 0).forward.certainty).toBe("budget_exceeded");
  expect(resolvePair(g, "0", "none").forward.certainty).toBe("insufficient");
  g.relations = [];
  expect(resolvePair(g, "0", "1").forward.certainty).toBe(
    "unrelated_in_visible_graph",
  );
});
test("partial sibling, half sibling, multiple evidence, historical and overrides", () => {
  const g = make("ud", "fmf");
  const read = () => resolvePair(g, "0", "2").forward;
  expect(read().candidates[0]?.degreeLabel).toBe("unknown");
  g.people.push(
    ...make("u", "ff").people.map((p, i) => ({ ...p, id: String(i + 3) })),
  );
  for (const [id, parentId, childId] of [
    ["3", "3", "0"],
    ["4", "4", "2"],
  ] as const)
    g.relations.push({
      type: "parent",
      id,
      parentId,
      childId,
      kind: "biological",
      status: "current",
      certainty: "confirmed",
      visibility: "family",
      version: 1,
    });
  expect(read().candidates[0]?.degreeLabel).toBe("half");
  const edge = make("p", "ff").relations[0]!;
  if (edge.type !== "partner") throw Error();
  edge.bId = "2";
  edge.id = "6";
  g.relations.push(edge);
  expect(read().candidates.length).toBe(2);
  const result = read();
  g.relations.reverse();
  expect(read()).toEqual(result);
  for (const status of ["widowed", "separated", "divorced", "ended"] as const) {
    edge.status = status;
    expect(read().candidates[0]?.english).not.toBe("Wife");
  }
  g.overrides = [
    {
      id: "one",
      from: "0",
      to: "2",
      version: 1,
      visibility: "family",
      zh: "姊姊",
    },
  ];
  expect(read().candidates[0]?.address?.zh).toBe("姊姊");
  expect(
    resolvePair(g, "2", "0").forward.candidates[0]?.address,
  ).toBeUndefined();
});
test("asserted seniority and conflicting or missing evidence", () => {
  const g = make("s", "mf");
  const link = g.relations[0]!;
  if (link.type !== "sibling") throw Error();
  link.relativeOrder = "a_older";
  expect(resolvePair(g, "0", "1").forward.candidates[0]?.standard).toBe("妹妹");
  link.relativeOrder = "b_older";
  g.people[0]!.birthDate = { kind: "year", year: 1930 };
  g.people[1]!.birthDate = { kind: "year", year: 1940 };
  expect(resolvePair(g, "0", "1").forward.candidates[0]?.standard).toBe("姐妹");
  const adopted = make("ud", "ffm");
  adopted.relations[0]!.kind = "adoptive";
  expect(
    resolvePair(adopted, "0", "2").forward.candidates[0]?.degreeLabel,
  ).toBe("adoptive");
  const ambiguous = make("u", "mf");
  ambiguous.relations[0]!.kind = "unknown";
  expect(resolvePair(ambiguous, "0", "1").forward.candidates[0]?.english).toBe(
    "Parent",
  );
  for (const route of [
    "pp",
    "usp",
    "sp",
    "sd",
    "us",
    "upu",
    "uuudddd",
    "uuuddddd",
    "uuddddd",
    "uuuuuddddd",
    "uuuuuudddddd",
  ]) {
    const x = make(route, "m".repeat(route.length + 1));
    const result = resolvePair(x, "0", String(route.length));
    expect(result.forward.candidates.length).toBe(1);
  }
});
test("full siblings, contradictory assertion, partner of known parent, limits", () => {
  const g = make("ud", "fmf");
  g.people.push({ ...g.people[1]!, id: "3" });
  for (const childId of ["0", "2"])
    g.relations.push({
      type: "parent",
      id: "3" + childId,
      parentId: "3",
      childId,
      kind: "biological",
      status: "current",
      certainty: "confirmed",
      visibility: "family",
      version: 1,
    });
  g.relations.push({
    type: "partner",
    id: "4",
    aId: "1",
    bId: "3",
    kind: "marriage",
    status: "current",
    certainty: "confirmed",
    visibility: "family",
    version: 1,
  });
  expect(resolvePair(g, "0", "2").forward.candidates[0]?.degreeLabel).toBe(
    "full",
  );
  expect(
    resolvePair(g, "0", "1").forward.candidates.some(
      (r) => r.standard === "继父",
    ),
  ).toBe(false);
  g.relations.push({
    type: "sibling",
    id: "6",
    aId: "0",
    bId: "2",
    kind: "half",
    relativeOrder: "unknown",
    certainty: "confirmed",
    visibility: "family",
    version: 1,
  });
  expect(resolvePair(g, "0", "2").forward.candidates[0]?.certainty).toBe(
    "ambiguous",
  );
});
