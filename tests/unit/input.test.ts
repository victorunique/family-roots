import { test, expect } from "vitest";
import { settingsInput, personInput } from "../../packages/domain";
import { safePath } from "../../apps/web/src/api";
test("safe links and input defaults", () => {
  expect(safePath("//host")).toBe("/");
  expect(safePath("/tree")).toBe("/tree");
  expect(personInput.safeParse({}).success).toBe(false);
  expect(personInput.parse({ unknown: true }).visibility.gender).toBe("family");
  expect(
    settingsInput.safeParse({ nameEn: "Oak", timezone: "Bad/Zone" }).success,
  ).toBe(false);
  expect(
    settingsInput.safeParse({ nameZh: "家", timezone: "UTC", role: "admin" })
      .success,
  ).toBe(false);
});

test("names are both required unless explicitly unknown, and obsolete fields are rejected", () => {
  const named = { givenNames: "  John Paul ", surname: " van Dam " };
  expect(personInput.parse(named)).toMatchObject({
    givenNames: "John Paul",
    surname: "van Dam",
  });
  for (const bad of [
    { givenNames: "A" },
    { surname: "王" },
    { ...named, surname: " " },
    { ...named, givenNames: "  " },
    { ...named, unknown: true },
  ]) {
    expect(personInput.safeParse(bad).success).toBe(false);
  }
  for (const field of [
    "nameZh",
    "nameEn",
    "pinyin",
    "ancestralPlace",
    "bioZh",
    "bioEn",
  ]) {
    expect(
      personInput.safeParse({ ...named, [field]: "obsolete" }).success,
    ).toBe(false);
    expect(
      personInput.safeParse({ ...named, visibility: { [field]: "family" } })
        .success,
    ).toBe(false);
  }
});
