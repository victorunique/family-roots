import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 75000,
  workers: 2,
  use: { actionTimeout: 7000 },
  projects: (
    [{ name: "chromium" }, { name: "firefox" }, { name: "webkit" }] as const
  ).map(({ name }) => ({ name, use: { browserName: name, locale: "en-GB" } })),
});
