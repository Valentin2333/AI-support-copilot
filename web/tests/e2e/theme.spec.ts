import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { createTestFormTicket, EMAILS, openTicket, runSql, waitUntilProcessed } from "./support";

const LIGHT_CANVAS = "rgb(233, 241, 238)";
const DARK_CANVAS = "rgb(19, 25, 23)";
const SIGNED_IN = "tests/e2e/.auth/operator.json";

function canvas(page: Page) {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

function themeAttribute(page: Page) {
  return page.evaluate(() => document.documentElement.dataset.theme);
}

async function serverHtml(page: Page, path: string) {
  const response = await page.request.get(path);
  expect(response.ok()).toBe(true);
  return response.text();
}

async function themeCookie(page: Page) {
  return (await page.context().cookies()).find((cookie) => cookie.name === "sc-theme");
}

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

    const html = await serverHtml(page, "/inbox");
    expect(html).toMatch(/<html[^>]*data-theme="dark"/);
    expect(html).toContain('<meta name="theme-color" content="#131917"/>');
    expect(html).toContain('<meta name="color-scheme" content="dark"/>');

    await page.reload();
    await expect(
      page.getByRole("group", { name: "Theme" }).getByRole("radio", { name: "Dark" }),
    ).toBeChecked();
    expect(await canvas(page)).toBe(DARK_CANVAS);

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
    await page.waitForLoadState("networkidle");
    const theme = page.getByRole("group", { name: "Theme" });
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
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Menu" }).click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await drawer.getByRole("group", { name: "Theme" }).getByText("Dark", { exact: true }).click();
    expect(await canvas(page)).toBe(DARK_CANVAS);
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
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
    try {
      await page.goto("/inbox");
      expect(await page.locator("html").getAttribute("data-theme")).toBe("system");
      expect(await canvas(page)).toBe(DARK_CANVAS);
    } finally {
      await context.close();
    }
  });

  test("a Light cookie wins over a dark OS, and a Dark cookie over a light one", async ({
    browser,
  }) => {
    const light = await noScriptPage(browser, { colorScheme: "dark", theme: "light" });
    try {
      await light.page.goto("/stats");
      expect(await light.page.locator("html").getAttribute("data-theme")).toBe("light");
      expect(await canvas(light.page)).toBe(LIGHT_CANVAS);
    } finally {
      await light.context.close();
    }

    const dark = await noScriptPage(browser, { colorScheme: "light", theme: "dark" });
    try {
      await dark.page.goto("/stats");
      expect(await canvas(dark.page)).toBe(DARK_CANVAS);
    } finally {
      await dark.context.close();
    }
  });

  test("an unknown cookie value is treated as System", async ({ browser }) => {
    const { context, page } = await noScriptPage(browser, {
      colorScheme: "dark",
      theme: "purple",
    });
    try {
      await page.goto("/inbox");
      expect(await page.locator("html").getAttribute("data-theme")).toBe("system");
      expect(await canvas(page)).toBe(DARK_CANVAS);
    } finally {
      await context.close();
    }
  });

  test("the sign-in page offers the switch and renders the choice before sign-in", async ({
    browser,
  }) => {
    const { context, page } = await noScriptPage(browser, {
      colorScheme: "light",
      theme: "dark",
      signedIn: false,
    });
    try {
      await page.goto("/sign-in");
      expect(await canvas(page)).toBe(DARK_CANVAS);
      const theme = page.getByRole("group", { name: "Theme" });
      await expect(theme.getByRole("radio", { name: "Dark" })).toBeChecked();
      await expect(page.locator("form").getByRole("group", { name: "Theme" })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});

function liveThemeColors(page: Page) {
  return page.evaluate(() =>
    Array.from(document.head.querySelectorAll('meta[name="theme-color"]')).map((meta) => ({
      content: meta.getAttribute("content"),
      media: meta.getAttribute("media"),
    })),
  );
}

test.describe("browser chrome colour (D-72)", () => {
  test("switching rewrites the theme-color tags at once: one for Dark, two for System", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/inbox");
    await page.waitForLoadState("networkidle");
    expect(await liveThemeColors(page)).toHaveLength(2);

    const switchTo = (label: string) =>
      page.evaluate((name) => {
        const option = Array.from(
          document.querySelectorAll<HTMLLabelElement>('[data-testid="theme-switch"] label'),
        ).find((element) => element.textContent === name);
        option?.click();
        return Array.from(document.head.querySelectorAll('meta[name="theme-color"]')).map(
          (meta) => ({ content: meta.getAttribute("content"), media: meta.getAttribute("media") }),
        );
      }, label);

    expect(await switchTo("Dark")).toEqual([{ content: "#131917", media: null }]);
    expect(effectiveColor(await liveThemeColors(page), "light")).toBe("#131917");

    expect(await switchTo("System")).toEqual([
      { content: "#e9f1ee", media: "(prefers-color-scheme: light)" },
      { content: "#131917", media: "(prefers-color-scheme: dark)" },
    ]);
    const system = await liveThemeColors(page);
    expect(effectiveColor(system, "light")).toBe("#e9f1ee");
    expect(effectiveColor(system, "dark")).toBe("#131917");

    expect(await switchTo("Light")).toEqual([{ content: "#e9f1ee", media: null }]);
    expect(effectiveColor(await liveThemeColors(page), "dark")).toBe("#e9f1ee");
  });

  test("switching between client navigations never breaks React's head (review of e47fd53)", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/inbox");
    await page.waitForLoadState("networkidle");
    const theme = page.getByRole("group", { name: "Theme" });
    const nav = page.getByRole("navigation", { name: "Main" });
    const steps: Array<["Light" | "System" | "Dark", string]> = [
      ["Dark", "Stats"],
      ["Light", "Reports"],
      ["System", "Test email"],
      ["Dark", "Stats"],
      ["Light", "Inbox"],
    ];
    for (const [choice, link] of steps) {
      await theme.getByText(choice, { exact: true }).click();
      await nav.getByRole("link", { name: link }).click();
      await expect(page).toHaveURL(new RegExp(`/${link.toLowerCase().replace(" ", "-")}`));
      await page.waitForLoadState("networkidle");
    }
    await expect(page.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
    expect(errors).toEqual([]);
    const tags = await liveThemeColors(page);
    expect(effectiveColor(tags, "light")).toBe("#e9f1ee");
    expect(effectiveColor(tags, "dark")).toBe("#e9f1ee");
  });

  test("a refresh after switching keeps the page working and the colours right (D-74)", async ({
    page,
  }) => {
    const created = await createTestFormTicket(EMAILS.unknownOrder, "theme-refresh");
    const ticket = await waitUntilProcessed(created.id);
    expect(ticket.status).toBe("awaiting_approval");
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    await openTicket(page, created.id);
    const theme = page.getByRole("group", { name: "Theme" });
    await theme.getByText("Dark", { exact: true }).click();
    await theme.getByText("Light", { exact: true }).click();
    await theme.getByText("System", { exact: true }).click();

    await approveFromKeyboard(page);
    expect(errors).toEqual([]);
    const tags = await liveThemeColors(page);
    expect(effectiveColor(tags, "light")).toBe("#e9f1ee");
    expect(effectiveColor(tags, "dark")).toBe("#131917");
  });
});

test("a theme changed in another tab shows here after a refresh, toolbar colour included", async ({
  page,
}) => {
  const created = await createTestFormTicket(EMAILS.unknownOrder, "theme-other-tab");
  expect((await waitUntilProcessed(created.id)).status).toBe("awaiting_approval");
  await openTicket(page, created.id);
  const theme = page.getByRole("group", { name: "Theme" });
  await theme.getByText("Light", { exact: true }).click();

  const other = await page.context().newPage();
  try {
    await other.goto("/stats");
    await other.getByRole("group", { name: "Theme" }).getByText("Dark", { exact: true }).click();
  } finally {
    await other.close();
  }

  await approveFromKeyboard(page);
  await expect(theme.getByRole("radio", { name: "Dark" })).toBeChecked();
  expect(await canvas(page)).toBe(DARK_CANVAS);
  await expect
    .poll(async () => effectiveColor(await liveThemeColors(page), "light"))
    .toBe("#131917");
});

test("another tab choosing the theme this tab was served shows here after a refresh (D-76)", async ({
  page,
}) => {
  const created = await createTestFormTicket(EMAILS.unknownOrder, "theme-other-tab-back");
  expect((await waitUntilProcessed(created.id)).status).toBe("awaiting_approval");
  await serveTheme(page, "light");
  await openTicket(page, created.id);
  const theme = page.getByRole("group", { name: "Theme" });
  await expect(theme.getByRole("radio", { name: "Light" })).toBeChecked();
  await theme.getByText("Dark", { exact: true }).click();
  expect(await canvas(page)).toBe(DARK_CANVAS);

  const other = await page.context().newPage();
  try {
    await other.goto("/stats");
    await other.getByRole("group", { name: "Theme" }).getByText("Light", { exact: true }).click();
  } finally {
    await other.close();
  }

  await approveFromKeyboard(page);
  await expect(theme.getByRole("radio", { name: "Light" })).toBeChecked();
  expect(await themeAttribute(page)).toBe("light");
  expect(await canvas(page)).toBe(LIGHT_CANVAS);
  const tags = await liveThemeColors(page);
  expect(effectiveColor(tags, "light")).toBe("#e9f1ee");
  expect(effectiveColor(tags, "dark")).toBe("#e9f1ee");
  expect((await themeCookie(page))?.value).toBe("light");
});

test("a refresh that lands after switching back does not leave the page in the old theme (D-76)", async ({
  page,
}) => {
  const created = await createTestFormTicket(EMAILS.unknownOrder, "theme-stale-refresh");
  await waitUntilProcessed(created.id);
  runSql(
    `UPDATE tickets SET status = 'received', draft_reply = NULL, decision_action = NULL, created_at = now() WHERE id = '${created.id}' AND status = 'awaiting_approval'`,
  );

  let armed = false;
  let held = false;
  let captured!: () => void;
  const capturedRefresh = new Promise<void>((resolve) => {
    captured = resolve;
  });
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/tickets/${created.id}**`, async (route) => {
    const request = route.request();
    const headers = request.headers();
    const refresh =
      request.method() === "GET" && headers.rsc === "1" && !headers["next-router-prefetch"];
    if (!armed || !refresh) return route.fallback();
    if (held) return;
    held = true;
    const cookie = (await page.context().cookies())
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
    const response = await route.fetch({ headers: { ...headers, cookie } });
    captured();
    await released;
    await route.fulfill({ response });
  });

  await serveTheme(page, "light");
  await openTicket(page, created.id);
  const theme = page.getByRole("group", { name: "Theme" });
  await expect(theme.getByRole("radio", { name: "Light" })).toBeChecked();
  await theme.getByText("Dark", { exact: true }).click();
  expect(await canvas(page)).toBe(DARK_CANVAS);
  armed = true;
  await capturedRefresh;

  await theme.getByText("Light", { exact: true }).click();
  await expect(theme.getByRole("radio", { name: "Light" })).toBeChecked();
  await page.evaluate(() => {
    const store = window as unknown as { themesWritten: string[]; themesPainted: string[] };
    store.themesWritten = [];
    store.themesPainted = [];
    const root = document.documentElement;
    new MutationObserver((records) => {
      for (const record of records) store.themesWritten.push(record.oldValue ?? "");
      store.themesWritten.push(root.dataset.theme ?? "");
    }).observe(root, { attributeFilter: ["data-theme"], attributeOldValue: true });
    const frame = () => {
      store.themesPainted.push(root.dataset.theme ?? "");
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  release();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { themesWritten: string[] }).themesWritten),
    )
    .toContain("dark");
  await expect.poll(() => themeAttribute(page)).toBe("light");
  const painted = await page.evaluate(
    () => (window as unknown as { themesPainted: string[] }).themesPainted,
  );
  expect(painted.length).toBeGreaterThan(0);
  expect(painted).not.toContain("dark");
  expect(await canvas(page)).toBe(LIGHT_CANVAS);
  await expect(theme.getByRole("radio", { name: "Light" })).toBeChecked();
  expect(effectiveColor(await liveThemeColors(page), "dark")).toBe("#e9f1ee");
  expect((await themeCookie(page))?.value).toBe("light");
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

async function serveTheme(page: Page, value: string) {
  const url = new URL(test.info().project.use.baseURL ?? "http://127.0.0.1:3000");
  await page.context().addCookies([{ name: "sc-theme", value, domain: url.hostname, path: "/" }]);
}

async function approveFromKeyboard(page: Page) {
  await page.locator("#ticket-subject").focus();
  await page.keyboard.press("a");
  await page.getByTestId("quick-approve-dialog").getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("decision-record")).toBeVisible();
}

function effectiveColor(
  tags: Array<{ content: string | null; media: string | null }>,
  scheme: "light" | "dark",
) {
  return tags.find((tag) => tag.media === null || tag.media === `(prefers-color-scheme: ${scheme})`)
    ?.content;
}

function systemColor(page: Page, keyword: "Highlight" | "HighlightText" | "Canvas") {
  return page.evaluate((value) => {
    const probe = document.createElement("div");
    probe.style.forcedColorAdjust = "none";
    probe.style.backgroundColor = value;
    document.body.append(probe);
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return color;
  }, keyword);
}

function colors(segment: Locator) {
  return segment.evaluate((element) => {
    const style = getComputedStyle(element);
    return { background: style.backgroundColor, text: style.color, border: style.borderTopColor };
  });
}

test.describe("segmented controls in forced colours (D-70)", () => {
  test("the selected segment is a Highlight block; the others draw no box", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active", colorScheme: "light" });
    await page.goto("/stats?days=7");
    await expect(page.getByRole("heading", { level: 1, name: "Stats" })).toBeVisible();
    const highlight = await systemColor(page, "Highlight");
    const highlightText = await systemColor(page, "HighlightText");
    const canvasColor = await systemColor(page, "Canvas");

    const windows = page.getByRole("navigation", { name: "Time window" });
    const chartToggle = page.getByRole("group", { name: /^Show .* as$/ }).first();
    const theme = page.getByRole("group", { name: "Theme" });
    const selected = [
      windows.locator('[aria-current="page"]'),
      chartToggle.locator('[aria-pressed="true"]'),
      theme.locator("label").filter({ has: page.locator("input:checked") }),
    ];
    const unselected = [
      windows.locator("a:not([aria-current])").first(),
      chartToggle.locator('[aria-pressed="false"]'),
      theme
        .locator("label")
        .filter({ has: page.locator("input:not(:checked)") })
        .first(),
    ];
    for (const segment of selected) {
      await expect(segment).toHaveClass(/\bsegment\b/);
      expect(await colors(segment)).toEqual({
        background: highlight,
        text: highlightText,
        border: highlight,
      });
    }
    for (const segment of unselected) {
      await expect(segment).toHaveClass(/\bsegment\b/);
      expect((await colors(segment)).border).toBe(canvasColor);
    }
  });
});
