import { test, expect } from "vitest";
import {
  age,
  bounds,
  zodiac,
  displayDate,
  localDay,
  partialDate,
  type PartialDate,
} from "../../packages/domain/date";
import { search } from "../../packages/domain/graph";
import { fixture } from "../../fixtures/family";
import { branch } from "../../apps/web/src/graph";
const date = (d: string): PartialDate => ({ kind: "exact", date: d });
test("Gregorian precision, leap days, local age and lunar boundary", () => {
  expect(partialDate.safeParse(date("2025-02-29")).success).toBe(false);
  expect(
    partialDate.safeParse({ kind: "month_day", month: 2, day: 29 }).success,
  ).toBe(true);
  expect(bounds({ kind: "month", year: 1900, month: 2 })).toEqual([
    "1900-02-01",
    "1900-02-28",
  ]);
  expect(bounds({ kind: "month", year: 2000, month: 2 })?.[1]).toBe(
    "2000-02-29",
  );
  expect(zodiac(date("2024-02-09"))).toEqual(["rabbit"]);
  expect(zodiac(date("2024-02-10"))).toEqual(["dragon"]);
  expect(zodiac({ kind: "year", year: 2026 })).toEqual(["snake", "horse"]);
  expect(zodiac({ kind: "unknown" })).toEqual([]);
  expect(zodiac(date("1700-10-10"))).toEqual([]);
  expect(age({ kind: "year", year: 2000 }, date("2024-03-11"))).toBe("23–24");
  expect(age(date("1999-02-02"), date("2010-02-02"))).toBe("11");
  expect(age(date("1999-02-02"), date("1800-02-02"))).toBeUndefined();
  expect(localDay("Asia/Shanghai", new Date("2024-12-31T23:59Z"))).toBe(
    "2025-01-01",
  );
  expect(displayDate({ kind: "month_day", month: 2, day: 29 }, "en-GB")).toBe(
    "29 February",
  );
  expect(displayDate({ kind: "year", year: 1940 }, "zh-CN")).toBe("1940年");
  expect(
    displayDate(
      { kind: "approximate", from: "1940-01-01", to: "1944-12-31" },
      "en-GB",
    ),
  ).toContain("1944");
  expect(displayDate({ kind: "unknown", original: "Old" }, "en-GB")).toBe(
    "Old",
  );
  expect(displayDate({ kind: "month", month: 2, year: 1920 }, "en-GB")).toBe(
    "February 1920",
  );
});
test("normalisation, accent folding and subgraphs", () => {
  const { people, edges } = fixture();
  const p = { ...people[0]!, nicknames: ["June"], givenNames: "Lǚ Yáng" };
  expect(search([p], "LV yang")).toHaveLength(1);
  expect(search([p], "ün")).toHaveLength(0);
  expect(search([p], "june")).toHaveLength(1);
  expect(search(people, "小树501")[0]).toBe(people[501]);
  expect(
    branch(
      {
        people,
        overrides: [],
        relations: edges.map((e) => ({
          ...e,
          type: "parent",
          certainty: "confirmed",
          version: 1,
          visibility: "family",
          status: "current",
        })),
      },
      p.id,
    ).size,
  ).toBe(25);
});
