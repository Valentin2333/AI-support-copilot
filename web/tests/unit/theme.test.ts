import { describe, expect, it } from "vitest";
import {
  applyTheme,
  parseTheme,
  THEME_COLOR,
  THEME_COOKIE,
  type ThemeTarget,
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
  const dataset: Record<string, string | undefined> = { theme: "system" };
  const target: ThemeTarget = {
    root: { dataset: dataset as DOMStringMap },
    setCookie: (cookie) => cookies.push(cookie),
    secure,
    nextFrame: (callback) => frames.push(callback),
  };
  const runFrame = () => frames.shift()?.();
  return { target, frames, cookies, dataset, runFrame };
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

  it("writes a Secure cookie on HTTPS", () => {
    const { target, cookies } = fakeTarget(true);
    applyTheme("system", target);
    expect(cookies[0]).toMatch(/; Secure$/);
  });
});
