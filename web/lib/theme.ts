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

export function parseTheme(value: string | null | undefined): Theme {
  return THEMES.find((theme) => theme === value) ?? DEFAULT_THEME;
}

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

export const THEME_COLOR = { light: "#e9f1ee", dark: "#131917" } as const;

type ThemeViewport = {
  colorScheme: "light" | "dark" | "light dark";
  themeColor: string | Array<{ media: string; color: string }>;
};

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

export type ThemeColorTag = { color: string; media?: string };

export function themeColorTags(theme: Theme): ThemeColorTag[] {
  const { themeColor } = themeViewport(theme);
  return typeof themeColor === "string" ? [{ color: themeColor }] : themeColor;
}

const OWN_TAG = "data-theme-color";

export function replaceThemeColorTags(doc: Document, parked: Node, tags: ThemeColorTag[]): void {
  for (const meta of Array.from(doc.head.querySelectorAll('meta[name="theme-color"]'))) {
    parked.appendChild(meta);
  }
  for (const tag of tags) {
    const meta = doc.createElement("meta");
    meta.setAttribute("name", "theme-color");
    meta.setAttribute("content", tag.color);
    if (tag.media) meta.setAttribute("media", tag.media);
    meta.setAttribute(OWN_TAG, "");
    doc.head.append(meta);
  }
}

export type ThemeTarget = {
  root: { dataset: DOMStringMap };
  setCookie: (cookie: string) => void;
  setThemeColors: (tags: ThemeColorTag[]) => void;
  secure: boolean;
  nextFrame: (callback: () => void) => void;
};

export function applyTheme(theme: Theme, target: ThemeTarget): void {
  showTheme(theme, target);
  target.setCookie(themeCookie(theme, target.secure));
}

export function showTheme(theme: Theme, target: Omit<ThemeTarget, "setCookie">): void {
  const { root } = target;
  root.dataset.themeSwitching = "";
  root.dataset.theme = theme;
  target.setThemeColors(themeColorTags(theme));
  target.nextFrame(() =>
    target.nextFrame(() => {
      delete root.dataset.themeSwitching;
    }),
  );
}

export function cookieTheme(cookies: string): Theme | null {
  for (const part of cookies.split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === THEME_COOKIE) return parseTheme(value.join("="));
  }
  return null;
}

export type ServerThemeStep = "follow" | "reassert" | "none";

export function serverThemeStep({
  server,
  shown,
  onPage,
  cookie,
}: {
  server: Theme;
  shown: Theme;
  onPage: Theme;
  cookie: Theme | null;
}): ServerThemeStep {
  if (server !== shown && server === cookie) return "follow";
  if (onPage !== shown && shown === cookie) return "reassert";
  return "none";
}

let parkedTags: DocumentFragment | null = null;

export function documentThemeTarget(): ThemeTarget {
  return {
    root: document.documentElement,
    setCookie: (cookie) => {
      // biome-ignore lint/suspicious/noDocumentCookie: a display preference the server reads on the next request; Cookie Store API is not needed for one write
      document.cookie = cookie;
    },
    setThemeColors: (tags) => {
      parkedTags ??= document.createDocumentFragment();
      replaceThemeColorTags(document, parkedTags, tags);
    },
    secure: window.location.protocol === "https:",
    nextFrame: (callback) => window.requestAnimationFrame(() => callback()),
  };
}
