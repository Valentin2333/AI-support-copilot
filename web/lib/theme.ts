/**
 * Theme preference (DESIGN 12.5, D-53, D-61): Light, System or Dark, kept in the `sc-theme`
 * cookie. The server renders it as <html data-theme>, and CSS turns that into color-scheme,
 * so the first paint is already right. Nothing here is secret: the browser writes the cookie.
 */

export const THEMES = ["light", "system", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_COOKIE = "sc-theme";
export const DEFAULT_THEME: Theme = "system";
const ONE_YEAR_SECONDS = 31_536_000;

export const THEME_LABEL: Record<Theme, string> = {
  light: "Light",
  system: "System",
  dark: "Dark",
};

/** Missing or unknown values (an old cookie, a hand-edited one) fall back to System. */
export function parseTheme(value: string | null | undefined): Theme {
  return THEMES.find((theme) => theme === value) ?? DEFAULT_THEME;
}

/** The Set-Cookie text the browser writes: one year, whole site, Lax, Secure over HTTPS. */
export function themeCookie(theme: Theme, secure: boolean): string {
  const parts = [
    `${THEME_COOKIE}=${theme}`,
    "Path=/",
    `Max-Age=${ONE_YEAR_SECONDS}`,
    "SameSite=Lax",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

/**
 * Browser chrome colours: the canvas token's two values (`--p-sage-100` and `--p-ink-900` in
 * app/globals.css). Viewport metadata cannot read CSS variables, so keep these in step.
 */
export const THEME_COLOR = { light: "#e9f1ee", dark: "#131917" } as const;

type ThemeViewport = {
  colorScheme: "light" | "dark" | "light dark";
  themeColor: string | Array<{ media: string; color: string }>;
};

/** colorScheme and themeColor for generateViewport in the root layout. */
export function themeViewport(theme: Theme): ThemeViewport {
  if (theme === "light") return { colorScheme: "light", themeColor: THEME_COLOR.light };
  if (theme === "dark") return { colorScheme: "dark", themeColor: THEME_COLOR.dark };
  return {
    colorScheme: "light dark",
    themeColor: [
      { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
      { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
    ],
  };
}

/** What applyTheme touches; the real document in the browser, a fake one in unit tests. */
export type ThemeTarget = {
  root: { dataset: DOMStringMap };
  setCookie: (cookie: string) => void;
  secure: boolean;
  nextFrame: (callback: () => void) => void;
};

/**
 * Applies a theme at once (DESIGN 12.5): (1) mark the switch so CSS turns transitions off,
 * (2) set data-theme, (3) write the cookie, (4) unmark after two frames. No server round trip.
 */
export function applyTheme(theme: Theme, target: ThemeTarget): void {
  const { root } = target;
  root.dataset.themeSwitching = "";
  root.dataset.theme = theme;
  target.setCookie(themeCookie(theme, target.secure));
  target.nextFrame(() =>
    target.nextFrame(() => {
      delete root.dataset.themeSwitching;
    }),
  );
}

/** The browser's document as a ThemeTarget. */
export function documentThemeTarget(): ThemeTarget {
  return {
    root: document.documentElement,
    setCookie: (cookie) => {
      // biome-ignore lint/suspicious/noDocumentCookie: a display preference the server reads on the next request; Cookie Store API is not needed for one write
      document.cookie = cookie;
    },
    secure: window.location.protocol === "https:",
    nextFrame: (callback) => window.requestAnimationFrame(() => callback()),
  };
}
