import { expect, test, type Page } from "@playwright/test";
import { start } from "../runtime";

async function emptyTree(
  page: Page,
  { env, url, keys }: Awaited<ReturnType<typeof start>>,
) {
  await env.DB.prepare(
    "UPDATE family_settings SET initialized=1,person_schema=2,name_en='Oak'",
  ).run();
  await page.goto(url + "/tree");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const link = (name: string) => page.getByRole("link", { name, exact: true });
  const name = async (given: string) => {
    await page.getByLabel("Given name(s)", { exact: true }).fill(given);
    await page.getByLabel("Surname", { exact: true }).fill("Oak");
  };
  const signIn = async (key: string) => {
    await page.getByLabel("Passcode", { exact: true }).fill(key);
    await button("Sign in").click();
  };
  await signIn(keys.admin);
  await link("Add the first person").click();
  await name("Robin");
  await button("Save").click();
  await expect(
    page
      .locator(".react-flow__node, .relative-actions")
      .filter({ hasText: "Robin Oak" })
      .first(),
  ).toBeVisible();
  return { button, link, name, env, viewer: () => signIn(keys.viewer) };
}

test("build a branch from the tree and connect an independent person from the address lookup", async ({
  page,
  browserName,
}) => {
  const runtime = await start(true);
  try {
    const { button, link, name, env, viewer } = await emptyTree(page, runtime);
    const nodes = page.locator(".react-flow__node");
    const dialog = page.getByRole("dialog");
    await nodes.filter({ hasText: "Robin Oak" }).click();
    await page.getByRole("button", { name: "Add child (Robin Oak)" }).click();
    await name("June");
    await expect(dialog).toContainText("June Oak is a child of Robin Oak");
    if (browserName === "chromium")
      await page.screenshot({ path: "test-results/new-relative.png" });
    await button("Save and add another").click();
    await expect(dialog.getByLabel("Given name(s)")).toHaveValue("");
    await expect(dialog.getByLabel("Relationship to Robin Oak")).toHaveValue(
      "child",
    );
    await name("Fern");
    await button("Save").click();
    await expect(nodes).toHaveCount(3);
    await expect(button("Person-centred")).toHaveCount(0);
    await expect(button("Vertical")).toHaveAttribute("aria-pressed", "true");
    const june = nodes.filter({ hasText: "June Oak" });
    await expect(june).toBeVisible();
    await june.click();
    await expect(page.locator(".tree-inspector")).toContainText("June Oak");
    await page
      .locator(".tree-inspector")
      .getByRole("button", { name: "Fold branch", exact: true })
      .click();
    await page.getByRole("button", { name: "Add child (June Oak)" }).click();
    await name("Lea");
    await button("Save").click();
    await expect(nodes.filter({ hasText: "Lea Oak" })).toBeVisible();
    await expect(page.locator(".tree-inspector")).toContainText("June Oak");
    await nodes.filter({ hasText: "Robin Oak" }).click();
    await page.getByRole("button", { name: "Add parent (Robin Oak)" }).click();
    await name("Eli");
    await dialog
      .getByRole("combobox", { name: "Type", exact: true })
      .selectOption("adoptive");
    await button("Save").click();
    await expect(nodes.filter({ hasText: "Eli Oak" })).toBeVisible();
    // Verify fixed header layout stays in the exact same position across Vertical and List modes
    const titleBefore = (await page
      .getByRole("heading", { name: "Family tree" })
      .boundingBox())!;
    const modeBefore = (await button("List").boundingBox())!;
    await button("List").click();
    const titleAfter = (await page
      .getByRole("heading", { name: "Family tree" })
      .boundingBox())!;
    const modeAfter = (await button("List").boundingBox())!;
    expect(Math.abs(titleAfter.x - titleBefore.x)).toBeLessThan(2);
    expect(Math.abs(titleAfter.y - titleBefore.y)).toBeLessThan(2);
    expect(Math.abs(modeAfter.x - modeBefore.x)).toBeLessThan(2);
    expect(Math.abs(modeAfter.y - modeBefore.y)).toBeLessThan(2);
    await link("Add a person").click();
    await name("Alex");
    await button("Save").click();
    await expect(button("Link to family tree")).toBeVisible();
    await button("Link to family tree").click();
    await expect(
      dialog.getByRole("combobox", { name: "Person", exact: true }),
    ).toHaveValue("");
    await button("Cancel").click();
    await link("Relationships").click();
    const choose = async (label: RegExp, person: string) => {
      const field = page.getByRole("combobox", { name: label });
      await field.click();
      await field.fill(person);
      await page.getByRole("option", { name: person }).first().click();
    };
    await choose(/Person speaking/, "Robin Oak");
    await choose(/Person being addressed/, "Alex Oak");
    await expect(
      page.getByText("No relationship found in available data"),
    ).toHaveCount(2);
    await button("Link these two people in Family tree").click();
    await expect(dialog).toContainText("Add a relative for Robin Oak");
    await expect(dialog.locator("option:checked").first()).toContainText(
      "Alex Oak",
    );
    await expect(button("Save")).toBeDisabled();
    await dialog
      .getByLabel("Relationship to Robin Oak")
      .selectOption("partner");
    await button("Save").click();
    await expect(nodes).toHaveCount(6);
    await page.reload();
    await expect(nodes).toHaveCount(6);
    await expect(dialog).toHaveCount(0);

    // Verify independent node dragging, local persistence, auto-layout reset, and non-overlapping partners
    const robinNode = nodes.filter({ hasText: "Robin Oak" });
    const alexNode = nodes.filter({ hasText: "Alex Oak" });
    const robinBefore = (await robinNode.boundingBox())!;
    const alexBefore = (await alexNode.boundingBox())!;
    expect(Math.abs(robinBefore.x - alexBefore.x)).toBeGreaterThanOrEqual(
      robinBefore.width + 20,
    );
    await page.mouse.move(
      alexBefore.x + alexBefore.width / 2,
      alexBefore.y + alexBefore.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      alexBefore.x + alexBefore.width / 2 + 120,
      alexBefore.y + alexBefore.height / 2 + 60,
      { steps: 8 },
    );
    await page.mouse.up();
    const alexAfter = (await alexNode.boundingBox())!;
    const robinAfter = (await robinNode.boundingBox())!;
    expect(alexAfter.x).toBeGreaterThan(alexBefore.x + 50);
    expect(Math.abs(robinAfter.x - robinBefore.x)).toBeLessThan(10);
    await page.getByRole("button", { name: "Auto-layout" }).click();

    expect(
      await env.DB.prepare("SELECT count(*) FROM people").first("count(*)"),
    ).toBe(6);
    expect(
      await env.DB.prepare("SELECT count(*) FROM relations").first("count(*)"),
    ).toBe(5);
    await nodes.filter({ hasText: "Robin Oak" }).click();
    await page
      .getByRole("button", { name: "Add spouse or partner (Robin Oak)" })
      .click();
    await name("Alex");
    await dialog.getByRole("button", { name: /Use Alex Oak/ }).click();
    await button("Save").click();
    await expect(dialog.getByRole("alert")).toContainText(
      "This relationship already exists",
    );
    await page.keyboard.press("Escape");
    await button("Sign out").click();
    await viewer();
    await link("Family tree").click();
    await expect(nodes).toHaveCount(6);
    await expect(button("Add child")).toHaveCount(0);
    await button("List").click();
    await expect(button("Add a relative")).toHaveCount(0);
    await link("Relationships").click();
    await choose(/Person speaking/, "Robin Oak");
    await choose(/Person being addressed/, "Alex Oak");
    await expect(page.locator(".answer")).toHaveCount(2);
    await expect(button("Link these two people in Family tree")).toHaveCount(0);
  } finally {
    await runtime.mf.dispose();
  }
});

test("mobile list, optional People link and private sibling", async ({
  page,
  browserName,
}) => {
  const runtime = await start(true);
  try {
    await page.setViewportSize({ width: 390, height: 820 });
    const { button, link, name, env, viewer } = await emptyTree(page, runtime);
    await expect(button("List")).toHaveAttribute("aria-pressed", "true");
    await link("Add a person").click();
    await name("May");
    await page
      .getByLabel("Link this person to an existing family member")
      .check();
    await page.getByLabel("Search by name or nickname").fill("Oak Robin");
    await page
      .getByRole("combobox", { name: "Person", exact: true })
      .selectOption({ index: 1 });
    await page.getByLabel("Relationship to Robin Oak").selectOption("parent");
    await button("Save").click();
    await expect(page).toHaveURL(/\/tree$/);
    await expect(link("May Oak")).toBeVisible();
    await page.getByLabel("Theme").selectOption("dark");
    await button("简体中文").click();
    await button("添加兄弟姐妹").click();
    await page.getByLabel("名", { exact: true }).fill("雨");
    await page.getByLabel("姓氏", { exact: true }).fill("林");
    await page.getByLabel(/相对长幼/).selectOption("b_older");
    await page.getByText(/更多关系设置/).click();
    await page
      .getByRole("combobox", { name: "可见性", exact: true })
      .selectOption("admin");
    const dialog = page.getByRole("dialog");
    expect(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    if (browserName === "chromium")
      await page.screenshot({ path: "test-results/mobile-relative.png" });
    await button("保存").click();
    await expect(dialog).toHaveCount(0);
    await expect(link("林雨")).toBeVisible();
    expect(
      await env.DB.prepare("SELECT count(*) FROM relations").first("count(*)"),
    ).toBe(2);
    await button("English").click();
    await button("Sign out").click();
    await viewer();
    await link("Family tree").click();
    await button("Vertical").click();
    await expect(page.locator(".react-flow__node")).toHaveCount(2);
  } finally {
    await runtime.mf.dispose();
  }
});

test("all five edges remain visible when linking two children to both parents and interacting", async ({
  page,
}) => {
  const runtime = await start(true);
  try {
    const { button, env } = await emptyTree(page, runtime);
    const nodes = page.locator(".react-flow__node");
    const dialog = page.getByRole("dialog");

    const addNew = async (
      anchor: string,
      roleLabel: string,
      given: string,
      surname: string,
    ) => {
      await nodes.filter({ hasText: anchor }).first().click();
      await page
        .getByRole("button", { name: `${roleLabel} (${anchor})` })
        .click();
      await page.getByLabel("Given name(s)", { exact: true }).fill(given);
      await page.getByLabel("Surname", { exact: true }).fill(surname);
      await button("Save").click();
      await expect(dialog).toHaveCount(0);
    };

    const linkExisting = async (
      anchor: string,
      roleLabel: string,
      target: string,
    ) => {
      await nodes.filter({ hasText: anchor }).first().click();
      await page
        .getByRole("button", { name: `${roleLabel} (${anchor})` })
        .click();
      await button("Link existing person").click();
      const sel = dialog.getByRole("combobox", { name: "Person", exact: true });
      const optLabel = await sel
        .locator("option")
        .filter({ hasText: target })
        .first()
        .innerText();
      await sel.selectOption({ label: optLabel });
      await button("Save").click();
      await expect(dialog).toHaveCount(0);
    };

    await addNew("Robin Oak", "Add spouse or partner", "Haiying", "Mao");
    await addNew("Robin Oak", "Add child", "Angela", "Oak");
    await linkExisting("Haiying Mao", "Add child", "Angela Oak");
    await addNew("Robin Oak", "Add child", "Alfie", "Oak");
    await linkExisting("Haiying Mao", "Add child", "Alfie Oak");

    await expect(nodes).toHaveCount(4);
    await expect(page.locator(".react-flow__edge")).toHaveCount(5);

    // Click child node to trigger controlled re-render; all 5 edges must remain visible
    await nodes.filter({ hasText: "Angela Oak" }).click();
    await expect(page.locator(".react-flow__edge")).toHaveCount(5);
    await expect(page.locator(".react-flow__edge-path")).toHaveCount(5);
    expect(
      await env.DB.prepare("SELECT count(*) FROM relations").first("count(*)"),
    ).toBe(5);
  } finally {
    await runtime.mf.dispose();
  }
});
