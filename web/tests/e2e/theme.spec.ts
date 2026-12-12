import { type Browser, expect, type Page, test } from "@playwright/test";

/**
 * Light / System / Dark (DESIGN 12.5, D-53, D-61, D-65). The canvas colour of each theme is the
 * simplest observable: light `#E9F1EE`, dark `#131917`.
 */
const LIGHT_CANVAS = "rgb(233, 241, 238)";
const DARK_CANVAS = "rgb(19, 25, 23)";
const SIGNED_IN = "tests/e2e/.auth/operator.json";

function canvas(page: Page) {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

function themeAttribute(page: Page) {
  return page.evaluate(() => document.documentElement.dataset.theme);
}

/** The HTML the server sends, before any script runs. */
async function serverHtml(page: Page, path: string) {
  const response = await page.request.get(path);
  expect(response.ok()).toBe(true);
  return response.text();
}

async function themeCookie(page: Page) {
  return (await page.context().cookies()).find((cookie) => cookie.name === "sc-theme");
}

/** A context whose first paint is all there is: no script can fix a wrong theme. */
async function noScriptPage(
  browser: Browser,
  options: { colorScheme: "light" | "dark"; theme?: string; signedIn?: boolean },
) {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    colorScheme: options.colorScheme,
    storageState: options.signedIn === false ? undefined : SIGNED_IN,
  });
  if (options.theme) {
    const url = new URL(test.info().project.use.baseURL ?? "http://127.0.0.1:3000");
    await context.addCookies([
      { name: "sc-theme", value: options.theme, domain: url.hostname, path: "/" },
    ]);
  }
  return { context, page: await context.newPage() };
}

test.describe("theme switch", () => {
  test("Dark from the sidebar applies at once, is kept for a year and survives a reload", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/inbox");
    const theme = page.getByRole("group", { name: "Theme" });
    await expect(theme.getByRole("radio", { name: "System" })).toBeChecked();
    expect(await canvas(page)).toBe(LIGHT_CANVAS);

    await theme.getByText("Dark", { exact: true }).click();
    await expect(theme.getByRole("radio", { name: "Dark" })).toBeChecked();
    expect(await themeAttribute(page)).toBe("dark");
    expect(await canvas(page)).toBe(DARK_CANVAS);
    // Transitions are off only while switching (two frames).
    await expect
      .poll(() => page.evaluate(() => "themeSwitching" in document.documentElement.dataset))
      .toBe(false);

    const cookie = await themeCookie(page);
    expect(cookie?.value).toBe("dark");
    expect(cookie?.httpOnly).toBe(false);
    expect(cookie?.sameSite).toBe("Lax");
    expect(cookie?.path).toBe("/");
    const days = ((cookie?.expires ?? 0) - Date.now() / 1000) / 86_400;
    expect(days).toBeGreaterThan(364);
    expect(days).toBeLessThan(366);

    // No flash: the server already renders the choice, and the browser chrome follows it.
    const html = await serverHtml(page, "/inbox");
    expect(html).toMatch(/<html[^>]*data-theme="dark"/);
    expect(html).toContain('<meta name="theme-color" content="#131917"/>');
    expect(html).toContain('<meta name="color-scheme" content="dark"/>');

    await page.reload();
    await expect(
      page.getByRole("group", { name: "Theme" }).getByRole("radio", { name: "Dark" }),
    ).toBeChecked();
    expect(await canvas(page)).toBe(DARK_CANVAS);

    // Navigating keeps it; the other pages are the same tokens.
    await page.getByRole("link", { name: "Stats" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Stats" })).toBeVisible();
    expect(await themeAttribute(page)).toBe("dark");
  });

  test("System follows the operating system live; Light and Dark override it", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/stats");
    const theme = page.getByRole("group", { name: "Theme" });
    await expect(theme.getByRole("radio", { name: "System" })).toBeChecked();
    expect(await themeAttribute(page)).toBe("system");
    expect(await canvas(page)).toBe(DARK_CANVAS);

    // The OS flips while the page is open: no reload, no script.
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(() => canvas(page)).toBe(LIGHT_CANVAS);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(() => canvas(page)).toBe(DARK_CANVAS);

    await theme.getByText("Light", { exact: true }).click();
    expect(await canvas(page)).toBe(LIGHT_CANVAS);
    await theme.getByText("System", { exact: true }).click();
    expect(await canvas(page)).toBe(DARK_CANVAS);
    expect((await themeCookie(page))?.value).toBe("system");

    const html = await serverHtml(page, "/stats");
    expect(html).toMatch(/<html[^>]*data-theme="system"/);
    const metas = html.match(/<meta name="theme-color"[^>]*>/g) ?? [];
    expect(metas).toHaveLength(2);
    expect(metas.find((meta) => meta.includes("(prefers-color-scheme: light)"))).toContain(
      'content="#e9f1ee"',
    );
    expect(metas.find((meta) => meta.includes("(prefers-color-scheme: dark)"))).toContain(
      'content="#131917"',
    );
    expect(html).toContain('<meta name="color-scheme" content="light dark"/>');
  });

  test("the switch is three native radios: arrow keys move and select", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/inbox");
    // The inbox moves focus to its heading and polls after loading; let it settle first.
    await page.waitForLoadState("networkidle");
    const theme = page.getByRole("group", { name: "Theme" });
    // 32 px track, 26 px options (D-67).
    const track = await theme.locator("div").first().boundingBox();
    expect(track?.height).toBe(32);
    const option = await theme.locator("label").first().boundingBox();
    expect(option?.height).toBe(26);
    const system = theme.getByRole("radio", { name: "System" });
    await system.focus();
    await page.keyboard.press("ArrowRight");
    await expect(theme.getByRole("radio", { name: "Dark" })).toBeChecked();
    await expect(theme.getByRole("radio", { name: "Dark" })).toBeFocused();
    expect(await themeAttribute(page)).toBe("dark");
    // The focus ring is drawn on the label, because the radio itself is visually hidden.
    const darkLabel = theme.locator("label").filter({ hasText: "Dark" });
    await expect
      .poll(() => darkLabel.evaluate((label) => getComputedStyle(label).outlineStyle))
      .toBe("solid");

    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(theme.getByRole("radio", { name: "Light" })).toBeChecked();
    expect(await canvas(page)).toBe(LIGHT_CANVAS);
  });

  test("the drawer has the same switch below 1024 px", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/inbox");
    await page.getByRole("button", { name: "Menu" }).click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await drawer.getByRole("group", { name: "Theme" }).getByText("Dark", { exact: true }).click();
    expect(await canvas(page)).toBe(DARK_CANVAS);
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    // Only one switch is visible at a time, and both show the same choice.
    await expect(page.getByRole("group", { name: "Theme" })).toHaveCount(0);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(
      page.getByRole("group", { name: "Theme" }).getByRole("radio", { name: "Dark" }),
    ).toBeChecked();
  });

  test("printing always uses the light theme", async ({ page }) => {
    await page.goto("/inbox");
    await page.getByRole("group", { name: "Theme" }).getByText("Dark", { exact: true }).click();
    expect(await canvas(page)).toBe(DARK_CANVAS);
    await page.emulateMedia({ media: "print" });
    expect(await canvas(page)).toBe(LIGHT_CANVAS);
  });
});

test.describe("first paint without script (no flash)", () => {
  test("no cookie and a dark OS: the very first paint is dark", async ({ browser }) => {
    const { context, page } = await noScriptPage(browser, { colorScheme: "dark" });
    await page.goto("/inbox");
    expect(await page.locator("html").getAttribute("data-theme")).toBe("system");
    expect(await canvas(page)).toBe(DARK_CANVAS);
    await context.close();
  });

  test("a Light cookie wins over a dark OS, and a Dark cookie over a light one", async ({
    browser,
  }) => {
    const light = await noScriptPage(browser, { colorScheme: "dark", theme: "light" });
    await light.page.goto("/stats");
    expect(await light.page.locator("html").getAttribute("data-theme")).toBe("light");
    expect(await canvas(light.page)).toBe(LIGHT_CANVAS);
    await light.context.close();

    const dark = await noScriptPage(browser, { colorScheme: "light", theme: "dark" });
    await dark.page.goto("/stats");
    expect(await canvas(dark.page)).toBe(DARK_CANVAS);
    await dark.context.close();
  });

  test("an unknown cookie value is treated as System", async ({ browser }) => {
    const { context, page } = await noScriptPage(browser, {
      colorScheme: "dark",
      theme: "purple",
    });
    await page.goto("/inbox");
    expect(await page.locator("html").getAttribute("data-theme")).toBe("system");
    expect(await canvas(page)).toBe(DARK_CANVAS);
    await context.close();
  });

  test("the sign-in page offers the switch and renders the choice before sign-in", async ({
    browser,
  }) => {
    const { context, page } = await noScriptPage(browser, {
      colorScheme: "light",
      theme: "dark",
      signedIn: false,
    });
    await page.goto("/sign-in");
    expect(await canvas(page)).toBe(DARK_CANVAS);
    const theme = page.getByRole("group", { name: "Theme" });
    await expect(theme.getByRole("radio", { name: "Dark" })).toBeChecked();
    // Outside the form, so it is never submitted with the password.
    await expect(page.locator("form").getByRole("group", { name: "Theme" })).toHaveCount(0);
    await context.close();
  });
});
