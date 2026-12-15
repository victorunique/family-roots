import { expect, test } from "vitest";
import { displayName, sameName, search } from "../../packages/domain/graph";
test.each([
  ["小明", "王", "王小明", "小明 王"],
  ["伟", "欧阳", "欧阳伟", "伟 欧阳"],
  ["John Paul", "Smith", "Smith John Paul", "John Paul Smith"],
  ["John", "王", "王 John", "John 王"],
])(
  "format and search %s %s independently of the original language",
  (givenNames, surname, zh, en) => {
    const p = { givenNames, surname, id: "p", version: 1 };
    expect(displayName(p, "zh-CN")).toBe(zh);
    expect(displayName(p, "en-GB")).toBe(en);
    for (const q of [zh, en, givenNames, surname])
      expect(search([p], q)).toEqual([p]);
    expect(displayName({ givenNames }, "zh-CN")).toBe(givenNames);
  },
);
test("duplicates compare both parts and exclude unnamed people", () => {
  const p = { givenNames: "June", surname: "Oak" };
  expect(sameName(p, { givenNames: " ＪUNE", surname: "oak" })).toBe(true);
  expect(sameName(p, { givenNames: "June", surname: "Pine" })).toBe(false);
  expect(sameName({ givenNames: "" }, { givenNames: "" })).toBe(false);
});
