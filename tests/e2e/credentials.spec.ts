import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
test("offline setup generates compatible verifiers without network access", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("file:")) requests.push(r.url());
  });
  await page.goto(pathToFileURL("docs/credentials-offline.html").href);
  await page.locator("#generate").click();
  await expect(page.locator("#results")).toBeVisible();
  const value = (key: string) => page.locator("#" + key).inputValue();
  for (const role of ["admin", "viewer"]) {
    const code = await value(role);
    const [version, salt, digest] = (
      await value(role.toUpperCase() + "_PASSCODE_VERIFIER")
    ).split(":");
    expect(version).toBe("v1");
    expect(code.length).toBe(27);
    expect(
      createHash("sha256")
        .update("familyroots:v1:")
        .update(Buffer.from(salt!, "base64url"))
        .update(code)
        .digest("base64url") === digest,
    ).toBe(true);
  }
  expect((await value("admin")) !== (await value("viewer"))).toBe(true);
  expect((await value("CSRF_SECRET")).length).toBe(43);
  expect((await value("RATE_KEY_SECRET")).length).toBe(43);
  expect(await value("FR_INSTANCE_ID")).toMatch(/^[a-f0-9-]{36}$/);
  await page.locator("#clear").click();
  expect(
    await page
      .locator("input")
      .evaluateAll((fields) =>
        fields.every((field) => !(field as HTMLInputElement).value),
      ),
  ).toBe(true);
  expect(requests).toEqual([]);
});
