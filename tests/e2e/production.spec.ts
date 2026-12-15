import { test, expect } from "@playwright/test";
import { start } from "../runtime";

// Miniflare serves a self-signed certificate only on loopback.
test.use({ ignoreHTTPSErrors: true });
test("only passcode sessions can open the private production site", async ({
  page,
  context,
}) => {
  const { mf, keys, url: origin } = await start(true, true);
  try {
    expect(origin).toMatch(/^https:\/\/127\.0\.0\.1:/);
    const pass = page.getByLabel("Passcode", { exact: true });
    for (const path of ["/", "/tree?mode=demo", "/admin/setup"]) {
      await page.goto(origin + path);
      await expect(pass).toBeVisible();
      await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(
        0,
      );
    }
    await pass.fill(keys.viewer);
    await pass.press("Enter");
    const logout = page.getByRole("button", { name: "Sign out" });
    await expect(logout).toBeVisible();
    expect(
      (await context.cookies()).some(
        (c) =>
          c.name === "__Host-familyroots_session" && c.httpOnly && c.secure,
      ),
    ).toBe(true);
    await page.reload();
    await expect(logout).toBeVisible();
    await expect(page.getByLabel("Family name in English")).toHaveCount(0);
    await logout.click();
    await expect(pass).toBeVisible();
    await pass.fill(keys.admin);
    await pass.press("Enter");
    await expect(page.getByLabel("Family name in English")).toBeVisible();
  } finally {
    await mf.dispose();
  }
});
