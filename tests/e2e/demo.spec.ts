import { test, expect } from "@playwright/test";
import { preview } from "vite";
import type { AddressInfo } from "node:net";
test("standalone demo uses only static assets and discards edits", async ({
  page,
}) => {
  const server = await preview({
    configFile: "vite.demo.ts",
    preview: { host: "127.0.0.1", port: 0, strictPort: false },
    logLevel: "error",
  });
  try {
    const origin =
      "http://127.0.0.1:" + (server.httpServer.address() as AddressInfo).port;
    const forbidden: string[] = [];
    page.on("request", (req) => {
      const url = new URL(req.url());
      if (
        url.origin !== origin ||
        url.pathname.startsWith("/api") ||
        req.method() !== "GET"
      )
        forbidden.push(url.pathname);
    });
    await page.goto(origin + "/?mode=private");
    await expect(page.getByText("FamilyRoots Demo")).toBeVisible();
    await expect(page.locator("input[type=file]")).toHaveCount(0);
    await page.getByRole("button", { name: "Edit" }).first().click();
    await page.getByLabel("English name").fill("Fictional Oak");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/· Fictional Oak/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/· Rowan/)).toBeVisible();
    await expect(page.getByText(/Fictional Oak/)).toHaveCount(0);
    expect(forbidden).toEqual([]);
  } finally {
    await server.close();
  }
});
