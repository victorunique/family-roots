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
