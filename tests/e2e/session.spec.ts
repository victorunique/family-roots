import { expect, test } from "@playwright/test";
import { start } from "../runtime";

test("periodic checks keep the editor usable until the session expires", async ({
  page,
}) => {
  const { mf, url, keys, env } = await start(true);
  try {
    await env.DB.prepare(
      "UPDATE family_settings SET initialized=1,person_schema=2,name_en='Oak'",
    ).run();
    await page.clock.install();
    await page.setViewportSize({ width: 900, height: 460 });
    await page.goto(url + "/admin/people/new");
    await page.getByLabel("Passcode", { exact: true }).fill(keys.admin);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByText("Additional details").click();
    const bio = page.getByLabel("Biography");
    await bio.fill("Draft");
    await bio.evaluate((field) => field.scrollIntoView({ block: "center" }));
    const scroll = () => page.evaluate(() => window.scrollY);
    const position = await scroll();
    expect(position).toBeGreaterThan(0);

    // Hold each phase open so even a brief disappearance fails the test.
    for (const endpoint of ["auth/session", "graph*"]) {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const pattern = "**/api/v1/" + endpoint;
      await page.route(
        pattern,
        async (route) => {
          await gate;
          await route.continue();
        },
        { times: 1 },
      );
      const check = page.waitForRequest(pattern);
      await page.clock.fastForward(60000);
      await check;
      try {
        await expect(bio).toBeFocused();
        await expect(bio).toBeVisible();
        expect(await scroll()).toBe(position);
        await page.keyboard.type(".");
      } finally {
        const updated = page.waitForResponse("**/api/v1/graph*");
        release();
        await (await updated).finished();
      }
      await expect(bio).toBeFocused();
      expect(await scroll()).toBe(position);
    }
    await expect(bio).toHaveValue("Draft..");
    await page.context().clearCookies();
    await page.clock.fastForward(60000);
    await expect(page.getByLabel("Passcode", { exact: true })).toBeVisible();
    await expect(bio).toHaveCount(0);
  } finally {
    await mf.dispose();
  }
});
