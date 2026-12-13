"use client";

import { useId, useLayoutEffect, useSyncExternalStore } from "react";
import { cn } from "@/components/ui/cn";
import { segmentClasses, segmentTrackClasses } from "@/components/ui/segmented";
import {
  applyTheme,
  cookieTheme,
  documentThemeTarget,
  parseTheme,
  serverThemeStep,
  showTheme,
  THEME_LABEL,
  THEMES,
  type Theme,
} from "@/lib/theme";

// Every switch on the page (sidebar and drawer are both mounted) shows the same choice: the
// truth is <html data-theme>, and a change notifies the others.
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function themeOnPage(): Theme {
  return parseTheme(document.documentElement.dataset.theme);
}

/**
 * The theme whose theme-color tags a switch last wrote; null while the server's are in use.
 * The sidebar and drawer copies both run their effect in the same flush after a render; this
 * lets the second one skip the rewrite the first already did.
 */
let lastWrittenThemeColors: Theme | null = null;

function chooseTheme(theme: Theme) {
  applyTheme(theme, documentThemeTarget());
  lastWrittenThemeColors = theme;
  for (const listener of listeners) listener();
}

/**
 * Shows a theme without writing the cookie (D-76): data-theme, theme-color tags and every
 * switch. Used for a theme another tab chose, and to undo a stale render React already wrote
 * to <html>. The repaint is skipped when the page already shows the theme.
 */
function showWithoutCookie(theme: Theme) {
  if (themeOnPage() !== theme || lastWrittenThemeColors !== theme) {
    showTheme(theme, documentThemeTarget());
    lastWrittenThemeColors = theme;
  }
  for (const listener of listeners) listener();
}

/**
 * Theme switch (DESIGN 12.5, 14.15): a fieldset of three native radios styled as a segmented
 * control. Native radios give the keyboard model (Tab to the checked one, arrows move and
 * select). The radios are visually hidden, not removed, and the focus ring is drawn on the
 * label. `initial` is the server's value, so server and client markup match.
 */
export function ThemeSwitch({
  initial,
  inset = false,
  className,
}: {
  initial: Theme;
  /** Indents the legend to line up with the sidebar's item text (sidebar and drawer). */
  inset?: boolean;
  className?: string;
}) {
  const theme = useSyncExternalStore(subscribe, themeOnPage, () => initial);
  const name = useId();
  // After every render, not only when `initial` changes (D-76): a refresh can bring back the
  // same server value after a local switch, and the page must still follow the cookie. `theme`
  // is what this render showed, read before React wrote a changed server value to
  // <html data-theme> during the commit; `onPage` is the attribute now. A layout effect runs
  // after the commit and before the browser paints, so a stale theme is never painted (D-78).
  useLayoutEffect(() => {
    const step = serverThemeStep({
      server: initial,
      shown: theme,
      onPage: themeOnPage(),
      cookie: cookieTheme(document.cookie),
    });
    if (step === "follow") showWithoutCookie(initial);
    if (step === "reassert") showWithoutCookie(theme);
  });

  return (
    <fieldset data-testid="theme-switch" className={cn("min-w-0", className)}>
      <legend className={cn("mb-1.5 text-caption text-fg-tertiary", inset && "px-3")}>Theme</legend>
      <div className={cn("flex", segmentTrackClasses)}>
        {THEMES.map((option) => {
          const checked = option === theme;
          return (
            <label
              key={option}
              className={cn(
                segmentClasses(checked, { fill: true }),
                "cursor-pointer select-none",
                // The radio is visually hidden, so its focus ring is drawn on the label, inside the track.
                "has-focus-visible:outline-2 has-focus-visible:outline-focus has-focus-visible:-outline-offset-2",
              )}
            >
              <input
                type="radio"
                name={name}
                value={option}
                checked={checked}
                onChange={() => chooseTheme(option)}
                className="sr-only"
              />
              {THEME_LABEL[option]}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
