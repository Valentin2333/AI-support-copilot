import { describe, expect, it } from "vitest";
import {
  applyTheme,
  cookieTheme,
  parseTheme,
  replaceThemeColorTags,
  serverThemeStep,
  showTheme,
  THEME_COLOR,
  THEME_COOKIE,
  type ThemeColorTag,
  type ThemeTarget,
  themeColorTags,
  themeCookie,
  themeViewport,
} from "@/lib/theme";

// DESIGN 12.5: the `sc-theme` cookie and how it becomes data-theme and viewport metadata.
describe("parseTheme", () => {
  it("accepts the three themes", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("system")).toBe("system");
    expect(parseTheme("dark")).toBe("dark");
  });

  it("treats a missing cookie as System", () => {
    expect(parseTheme(undefined)).toBe("system");
    expect(parseTheme(null)).toBe("system");
    expect(parseTheme("")).toBe("system");
  });

  it("treats any other value as System, never as a class name or attribute", () => {
    for (const value of ["Dark", "DARK", " dark", "dark ", "auto", "blue", '"dark"', "light;"]) {
      expect(parseTheme(value)).toBe("system");
    }
  });
});

describe("cookieTheme", () => {
  it("reads the theme from document.cookie, wherever it sits", () => {
    expect(cookieTheme("sc-theme=dark")).toBe("dark");
    expect(cookieTheme("a=1; sc-theme=light; b=2")).toBe("light");
    expect(cookieTheme("a=1;sc-theme=system")).toBe("system");
  });

  it("is null without the cookie and System for an unknown value", () => {
    expect(cookieTheme("")).toBeNull();
    expect(cookieTheme("not-sc-theme=dark")).toBeNull();
    expect(cookieTheme("sc-theme=purple")).toBe("system");
  });
});

// D-76: after each render a switch follows a cookie-confirmed server theme, puts back the
// radios' theme when React wrote a stale one to <html>, or does nothing.
describe("serverThemeStep", () => {
  it("follows a render another tab confirmed through the cookie", () => {
    expect(
      serverThemeStep({ server: "dark", shown: "light", onPage: "light", cookie: "dark" }),
    ).toBe("follow");
  });

  it("follows even when React already wrote the new value to <html>", () => {
    expect(
      serverThemeStep({ server: "dark", shown: "light", onPage: "dark", cookie: "dark" }),
    ).toBe("follow");
  });

  it("follows the tab's old server value after a local switch, once the cookie holds it again", () => {
    // Served Light, switched to Dark here, another tab picked Light, then a refresh.
    expect(
      serverThemeStep({ server: "light", shown: "dark", onPage: "dark", cookie: "light" }),
    ).toBe("follow");
  });

  it("ignores the re-render right after a local switch (the cookie holds the new choice)", () => {
    expect(
      serverThemeStep({ server: "light", shown: "dark", onPage: "dark", cookie: "dark" }),
    ).toBe("none");
  });

  it("puts back the radios' theme when a stale render already changed <html>", () => {
    // Served Light, switched to Dark, a refresh started, switched back to Light, then the
    // refresh landed with Dark: React wrote data-theme="dark", the cookie and radios say Light.
    expect(
      serverThemeStep({ server: "dark", shown: "light", onPage: "dark", cookie: "light" }),
    ).toBe("reassert");
  });

  it("leaves a stale render alone when <html> still shows the radios' theme", () => {
    expect(
      serverThemeStep({ server: "system", shown: "dark", onPage: "dark", cookie: "dark" }),
    ).toBe("none");
    expect(serverThemeStep({ server: "system", shown: "dark", onPage: "dark", cookie: null })).toBe(
      "none",
    );
  });

  it("never undoes a click that landed after the render (the cookie holds the click)", () => {
    // Rendered Light; the user picks Dark before this effect runs.
    expect(
      serverThemeStep({ server: "light", shown: "light", onPage: "dark", cookie: "dark" }),
    ).toBe("none");
  });

  it("does nothing when the switch already shows the server's theme", () => {
    expect(serverThemeStep({ server: "dark", shown: "dark", onPage: "dark", cookie: "dark" })).toBe(
      "none",
    );
  });
});

describe("themeCookie", () => {
  it("lasts a year on the whole site, Lax, readable by the browser", () => {
    const cookie = themeCookie("dark", false);
    expect(cookie).toBe(`${THEME_COOKIE}=dark; Path=/; Max-Age=31536000; SameSite=Lax`);
    expect(cookie).not.toContain("HttpOnly");
  });

  it("is Secure over HTTPS", () => {
    expect(themeCookie("light", true)).toBe(
      "sc-theme=light; Path=/; Max-Age=31536000; SameSite=Lax; Secure",
    );
  });
});

describe("themeViewport", () => {
  it("gives one colour scheme and the canvas colour for Light and Dark", () => {
    expect(themeViewport("light")).toEqual({ colorScheme: "light", themeColor: "#e9f1ee" });
    expect(themeViewport("dark")).toEqual({ colorScheme: "dark", themeColor: "#131917" });
  });

  it("gives both for System, chosen by the browser's colour scheme", () => {
    expect(themeViewport("system")).toEqual({
      colorScheme: "light dark",
      themeColor: [
        { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
        { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
      ],
    });
  });
});

function fakeTarget(secure = false) {
  const frames: Array<() => void> = [];
  const cookies: string[] = [];
  const colors: ThemeColorTag[][] = [];
  const dataset: Record<string, string | undefined> = { theme: "system" };
  const target: ThemeTarget = {
    root: { dataset: dataset as DOMStringMap },
    setCookie: (cookie) => cookies.push(cookie),
    setThemeColors: (tags) => colors.push(tags),
    secure,
    nextFrame: (callback) => frames.push(callback),
  };
  const runFrame = () => frames.shift()?.();
  return { target, frames, cookies, colors, dataset, runFrame };
}

describe("applyTheme", () => {
  it("sets data-theme and the cookie at once, with transitions off", () => {
    const { target, cookies, dataset } = fakeTarget();
    applyTheme("dark", target);
    expect(dataset.theme).toBe("dark");
    expect(dataset.themeSwitching).toBe("");
    expect(cookies).toEqual(["sc-theme=dark; Path=/; Max-Age=31536000; SameSite=Lax"]);
  });

  it("turns transitions back on after two animation frames, not one", () => {
    const { target, dataset, runFrame } = fakeTarget();
    applyTheme("light", target);
    runFrame();
    expect(dataset.themeSwitching).toBe("");
    runFrame();
    expect("themeSwitching" in dataset).toBe(false);
  });

  it("rewrites the theme-color tags from the same colours as the server (D-72)", () => {
    const { target, colors } = fakeTarget();
    applyTheme("dark", target);
    applyTheme("system", target);
    applyTheme("light", target);
    expect(colors).toEqual([
      [{ color: "#131917" }],
      themeColorTags("system"),
      [{ color: THEME_COLOR.light }],
    ]);
    expect(themeColorTags("system")).toHaveLength(2);
  });

  it("shows a theme the server already has without writing the cookie", () => {
    const { target, cookies, colors, dataset } = fakeTarget();
    showTheme("dark", target);
    expect(dataset.theme).toBe("dark");
    expect(colors).toEqual([[{ color: "#131917" }]]);
    expect(cookies).toEqual([]);
  });

  it("writes a Secure cookie on HTTPS", () => {
    const { target, cookies } = fakeTarget(true);
    applyTheme("system", target);
    expect(cookies[0]).toMatch(/; Secure$/);
  });
});

/** Just enough of the DOM for replaceThemeColorTags: parents, attributes and moves. */
class FakeElement {
  parent: FakeParent | null = null;
  readonly attributes = new Map<string, string>();
  constructor(readonly owner: string) {}
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  hasAttribute(name: string) {
    return this.attributes.has(name);
  }
  remove() {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
}

class FakeParent {
  readonly children: FakeElement[] = [];
  append(node: FakeElement) {
    node.remove();
    node.parent = this;
    this.children.push(node);
  }
  appendChild(node: FakeElement) {
    this.append(node);
    return node;
  }
  querySelectorAll(selector: string) {
    expect(selector).toBe('meta[name="theme-color"]');
    return this.children.filter((node) => node.getAttribute("name") === "theme-color");
  }
}

/** A head holding the server's System tags, as React rendered them. */
function fakeDocument() {
  const head = new FakeParent();
  const parked = new FakeParent();
  for (const tag of themeColorTags("system")) {
    const meta = new FakeElement("react");
    meta.setAttribute("name", "theme-color");
    meta.setAttribute("content", tag.color);
    meta.setAttribute("media", tag.media ?? "");
    head.append(meta);
  }
  const serverTags = [...head.children];
  const doc = { head, createElement: () => new FakeElement("client") };
  const replace = (theme: "light" | "system" | "dark") =>
    replaceThemeColorTags(
      doc as unknown as Document,
      parked as unknown as Node,
      themeColorTags(theme),
    );
  const tags = () =>
    head.querySelectorAll('meta[name="theme-color"]').map((node) => ({
      content: node.getAttribute("content"),
      media: node.getAttribute("media"),
    }));
  return { head, parked, serverTags, replace, tags };
}

describe("replaceThemeColorTags", () => {
  it("leaves exactly one tag, #131917 without a media query, after switching to Dark", () => {
    const { replace, tags } = fakeDocument();
    replace("dark");
    expect(tags()).toEqual([{ content: "#131917", media: null }]);
  });

  it("writes two media tags for System and one for Light", () => {
    const { replace, tags } = fakeDocument();
    replace("dark");
    replace("system");
    expect(tags()).toEqual([
      { content: THEME_COLOR.light, media: "(prefers-color-scheme: light)" },
      { content: THEME_COLOR.dark, media: "(prefers-color-scheme: dark)" },
    ]);
    replace("light");
    expect(tags()).toEqual([{ content: "#e9f1ee", media: null }]);
  });

  it("keeps React's tags attached elsewhere, so a later refresh can still remove them", () => {
    const { replace, parked, serverTags } = fakeDocument();
    replace("dark");
    replace("light");
    for (const node of serverTags) expect(node.parent).toBe(parked);
  });

  it("never detaches a tag it wrote either: React may have adopted it on a navigation", () => {
    const { head, replace, parked } = fakeDocument();
    replace("dark");
    // A navigation mounts the server's Dark tag; React adopts ours (same name and content).
    const adopted = head.children.find((node) => node.hasAttribute("data-theme-color"));
    expect(adopted?.owner).toBe("client");
    replace("light");
    expect(adopted?.parent).toBe(parked);
    // So React's later parentNode.removeChild has a parent to remove it from.
    expect(head.children.every((node) => node.getAttribute("content") === "#e9f1ee")).toBe(true);
  });
});
