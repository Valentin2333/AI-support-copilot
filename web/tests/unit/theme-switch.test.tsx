import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ThemeSwitch } from "@/components/shell/theme-switch";

// DESIGN 12.5: a fieldset with a visible "Theme" legend and three native radios, in the order
// Light, System, Dark; the server's value is the checked one.
describe("ThemeSwitch", () => {
  it("is a fieldset with a Theme legend and three labelled native radios in order", () => {
    const html = renderToStaticMarkup(<ThemeSwitch initial="system" />);
    expect(html).toMatch(/^<fieldset[^>]*>/);
    expect(html).toContain(">Theme</legend>");
    const values = [...html.matchAll(/<input type="radio"[^>]*value="(\w+)"/g)].map((m) => m[1]);
    expect(values).toEqual(["light", "system", "dark"]);
    const labels = [...html.matchAll(/<label[^>]*><input[^>]*\/>(\w+)<\/label>/g)].map((m) => m[1]);
    expect(labels).toEqual(["Light", "System", "Dark"]);
    expect(html).not.toContain('role="radiogroup"');
  });

  it.each(["light", "system", "dark"] as const)("checks the server's value (%s)", (theme) => {
    const html = renderToStaticMarkup(<ThemeSwitch initial={theme} />);
    const checked = (html.match(/<input[^>]*>/g) ?? [])
      .filter((input) => input.includes('checked=""'))
      .map((input) => input.match(/value="(\w+)"/)?.[1]);
    expect(checked).toEqual([theme]);
  });

  it("sits in a 32 px track whose options stretch to fill it (D-67)", () => {
    const html = renderToStaticMarkup(<ThemeSwitch initial="light" />);
    const track = html.match(/<legend[^>]*>Theme<\/legend><div class="([^"]*)"/)?.[1] ?? "";
    expect(track.split(" ")).toEqual(expect.arrayContaining(["flex", "min-h-control", "p-0.5"]));
    expect(track).not.toMatch(/\bitems-(start|center|end)\b/);
  });

  it("hides the radios visually but keeps them focusable", () => {
    const html = renderToStaticMarkup(<ThemeSwitch initial="light" />);
    for (const input of html.match(/<input[^>]*>/g) ?? []) {
      expect(input).toContain("sr-only");
      expect(input).not.toMatch(/\bhidden\b|display:\s*none|tabindex="-1"/);
    }
  });

  it("marks the checked option as the raised thumb, not by colour alone", () => {
    const html = renderToStaticMarkup(<ThemeSwitch initial="dark" />);
    const darkLabel = html.match(/<label[^>]*>(?=<input[^>]*value="dark")/)?.[0] ?? "";
    const lightLabel = html.match(/<label[^>]*>(?=<input[^>]*value="light")/)?.[0] ?? "";
    expect(darkLabel).toContain("border-line-control");
    expect(darkLabel).toContain("font-medium");
    expect(lightLabel).not.toContain("border-line-control");
  });

  it("gives each switch its own radio group, so the sidebar and drawer copies never clash", () => {
    const html = renderToStaticMarkup(
      <>
        <ThemeSwitch initial="light" />
        <ThemeSwitch initial="light" />
      </>,
    );
    const names = new Set([...html.matchAll(/name="([^"]+)"/g)].map((m) => m[1]));
    expect(names.size).toBe(2);
  });
});
