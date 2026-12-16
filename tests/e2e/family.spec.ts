import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { unpack } from "../../packages/exchange/archive";
import { start } from "../runtime";
import AxeBuilder from "@axe-core/playwright";
test("sign in, create, persist, sign out, switch role", async ({
  page,
  browserName,
}) => {
  const { mf, url, keys } = await start(true);
  try {
    page.on("pageerror", (err) => console.log(err.message));
    await page.goto(url + "/admin/setup");
    await expect(
      page.getByRole("heading", { name: "Welcome back" }),
    ).toBeVisible();
    if (browserName === "chromium") {
      await page.screenshot({ path: "test-results/signin.png" });
      const report = await new AxeBuilder({ page }).analyze();
      expect(report.violations.map((v) => v.id)).toEqual([]);
    }
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const pass = page.getByLabel("Passcode", { exact: true });
    await button("简体中文").click();
    await button("English").click();
    await page.getByLabel("Theme").selectOption("dark");
    await page.getByLabel("Theme").selectOption("light");
    await page.getByLabel("Theme").selectOption("system");
    await pass.fill("wrong");
    await pass.press("Enter");
    await expect(page.getByRole("alert")).toContainText("Invalid passcode");
    await pass.fill(keys.admin);
    await button("Sign in").click();
    await page.getByLabel("Family name in English").fill("Oak family");
    await button("Continue").click();
    await button("Continue").click();
    await page.getByLabel("Given name(s)").fill("Robin");
    await page.getByLabel("Surname", { exact: true }).fill("Oak");
    await page
      .getByRole("combobox", { name: "Gender", exact: true })
      .selectOption("female");
    await page.getByLabel("Only administrators can see surname").check();
    await page.getByLabel("Only administrators can see gender").check();
    await button("Create family tree").click();
    await expect(page.getByText("Robin Oak", { exact: true })).toBeVisible();
    await button("简体中文").click();
    await expect(page.getByText("Oak Robin", { exact: true })).toBeVisible();
    await button("English").click();
    await page.reload();
    await expect(page.getByText("Female", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Add a person" }).click();
    await page.getByLabel("Given name(s)").fill("Alex");
    await page.getByLabel("Surname", { exact: true }).fill("Oak");
    await page.getByText("Additional details").click();
    await page.getByLabel("Biography").fill("中英文 Biography");
    await page
      .getByRole("combobox", { name: "Gender", exact: true })
      .selectOption("male");
    await button("Save").click();
    await expect(page.getByRole("heading", { name: "Alex Oak" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "People", exact: true }),
    ).toHaveCount(0);
    await page.getByRole("link", { name: "Family tree", exact: true }).click();
    await button("List").click();
    await page.getByLabel("Search by name or nickname").fill("Oak Alex");
    await page.getByRole("link", { name: "Alex Oak", exact: true }).click();
    await expect(
      page.getByText("中英文 Biography", { exact: false }).first(),
    ).toBeVisible();
    await page.getByRole("link", { name: "Edit", exact: true }).click();
    await page.getByLabel("Given name(s)").fill("Alex Lee");
    await button("Save").click();
    await expect(
      page.getByRole("heading", { name: "Alex Lee Oak" }),
    ).toBeVisible();
    await button("Add a relative").click();
    await button("Link existing person").click();
    await page.getByLabel("Relationship to Alex Lee Oak").selectOption("child");
    await page
      .getByRole("combobox", { name: "Person", exact: true })
      .selectOption({ index: 1 });
    await expect(
      page.getByText(/Robin Oak is a child of Alex Lee Oak/),
    ).toBeVisible();
    await button("Save").click();
    await page
      .locator(".row")
      .filter({ hasText: "Robin" })
      .getByRole("button", { name: "View relationship" })
      .click();
    await expect(
      page.getByText("Daughter", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText("Father", { exact: true }).first(),
    ).toBeVisible();
    await page.getByRole("link", { name: "Family tree", exact: true }).click();
    await expect(page.locator(".react-flow__node")).toHaveCount(2);
    if (browserName === "chromium")
      await page.screenshot({ path: "test-results/tree.png" });
    await page.getByText("Export tree").click();
    const file = async (name: string) => {
      const download = page.waitForEvent("download");
      await button(name).click();
      return readFile(await (await download).path());
    };
    const svg = (await file("SVG")).toString();
    expect(svg).toContain("Robin Oak");
    expect(svg).not.toMatch(/script|href=|onload=/i);
    expect((await file("PNG")).subarray(1, 4).toString()).toBe("PNG");
    await expect(
      page.locator(".export svg text").filter({ hasText: "Robin" }),
    ).toHaveCount(1);
    await page.getByRole("link", { name: "Memories", exact: true }).click();
    await button("Create").click();
    await page.getByLabel("English title").fill("Our first trip");
    await page.getByLabel("English text").fill("A **sunny** day");
    await page.getByLabel("Family-visible").check();
    await button("Save").click();
    await expect(page.locator("article strong")).toHaveText("sunny");
    await page.getByRole("link", { name: "Open story" }).click();
    await expect(page).toHaveURL(/\/stories\/[a-f0-9-]+$/);
    await expect(page.locator("article h2")).toHaveText("Our first trip");
    await button("Photos & documents").click();
    await page.locator("input[type=file]").setInputFiles({
      name: "notes.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.6\n%%EOF"),
    });
    await button("Upload privately").click();
    await page.getByLabel("English title").fill("Private document");
    await button("Save").click();
    await expect(page.locator("article h2")).toHaveText("Private document");
    await page
      .getByRole("link", { name: "Administration", exact: true })
      .click();
    await page.getByRole("link", { name: "Backups & migration" }).click();
    await button("CSV").click();
    const save = page.getByRole("button", { name: /Save file/ });
    await expect(save).toBeVisible({ timeout: 15000 });
    const archive = await file((await save.textContent())!);
    const { d } = await unpack([new Blob([new Uint8Array(archive)])]);
    expect(d.people).toHaveLength(2);
    expect(d.memories).toHaveLength(2);
    expect(d.objects).toHaveLength(1);
    await page.locator("input[type=file]").setInputFiles({
      name: "tree.zip",
      mimeType: "application/zip",
      buffer: archive,
    });
    await button("Review import").click();
    await expect(button("Confirm import and sign out")).toBeVisible({
      timeout: 15000,
    });
    page.once("dialog", (dialog) => dialog.accept());
    await button("Confirm import and sign out").click();
    await page.locator("dialog input[type=password]").fill(keys.admin);
    await page.locator("dialog input[type=password]").press("Enter");
    await expect(pass).toBeVisible({ timeout: 15000 });
    await pass.fill(keys.admin);
    await button("Sign in").click();
    await expect(page.getByText("Robin Oak", { exact: true })).toBeVisible();
    await button("Sign out").click();
    await pass.fill(keys.viewer);
    await button("Sign in").click();
    await expect(page.getByText("Robin", { exact: true })).toBeVisible();
    await expect(page.getByText("Robin Oak", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Female", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Administration")).toHaveCount(0);
    for (const width of [320, 390, 768, 1024, 1366, 1920]) {
      await page.setViewportSize({ width, height: 768 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
    const privateFile = await page.request.get(
      url + "/api/v1/media/" + d.objects[0]!.id,
    );
    expect(privateFile.status()).toBe(404);
    const response = await page.goto(url + "/api/v1/media/missing");
    expect(response?.status()).toBe(404);
    expect(response?.headers()["content-type"]).toContain("application/json");
  } finally {
    await mf.dispose();
  }
});

test("administrator confirms the legacy tree switch before setting up a new family", async ({
  page,
}) => {
  const { mf, url, keys } = await start(true, false, async ({ DB }) => {
    await DB.prepare(
      "UPDATE family_settings SET initialized=1,name_en='Legacy'",
    ).run();
  });
  try {
    await page.goto(url);
    const pass = page.getByLabel("Passcode", { exact: true });
    const login = async () => {
      await pass.fill(keys.admin);
      await pass.press("Enter");
    };
    await login();
    const upgrade = page.getByRole("button", { name: "Start an empty tree" });
    page.once("dialog", (dialog) => dialog.dismiss());
    await upgrade.click();
    await expect(upgrade).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await upgrade.click();
    const confirm = page.locator("dialog input[type=password]");
    await confirm.fill(keys.admin);
    await confirm.press("Enter");
    await login();
    await expect(page.getByLabel("Family name in English")).toHaveValue("");
    await page.getByRole("link", { name: "Backups & migration" }).click();
    await expect(
      page.locator(".row").filter({ hasText: "Schema 1" }),
    ).toHaveCount(1);
  } finally {
    await mf.dispose();
  }
});
