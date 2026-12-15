import { test, expect } from "@playwright/test";
import { start } from "../runtime";
import { seed } from "../seed";
test.describe("local throttled first screen", () => {
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "Network emulation uses the Chromium test protocol",
  );
  for (const width of [1366, 390]) {
    test("1000 people at " + width + "px", async ({ page }) => {
      const { mf, env, url, keys } = await start(true);
      try {
        await seed(env);
        await env.DB.prepare(
          "UPDATE family_settings SET initialized=1,person_schema=2,name_en='Oak'",
        ).run();
        await page.setViewportSize({ width, height: 820 });
        const session = await page.context().newCDPSession(page);
        await session.send("Network.enable");
        await session.send("Network.setCacheDisabled", { cacheDisabled: true });
        await session.send("Network.emulateNetworkConditions", {
          offline: false,
          latency: 100,
          downloadThroughput: 1250000,
          uploadThroughput: 1250000,
        });
        await page.goto(url);
        await page.getByLabel("Passcode", { exact: true }).fill(keys.viewer);
        const response = page.waitForResponse(
          (r) => r.url().endsWith("/auth/login") && r.status() === 200,
        );
        await page
          .getByRole("button", { name: "Sign in", exact: true })
          .click();
        await response;
        const startTime = performance.now();
        const row = page.getByRole("link", {
          name: "Rowan 0 小树0",
          exact: true,
        });
        await row.click({ trial: true });
        const elapsed = performance.now() - startTime;
        console.log("first usable family link ms", width, elapsed);
        expect(elapsed).toBeLessThan(width === 390 ? 5000 : 3000);
        await expect(
          page.getByRole("link", { name: /All.*1,?000/ }),
        ).toBeVisible({ timeout: 22000 });
      } finally {
        await mf.dispose();
      }
    });
  }
});
