"use client";

import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { cn } from "@/components/ui/cn";
import { segmentClasses, segmentTrackClasses } from "@/components/ui/segmented";
import {
  applyTheme,
  cookieTheme,
  documentThemeTarget,
  parseTheme,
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

function chooseTheme(theme: Theme) {
  applyTheme(theme, documentThemeTarget());
  for (const listener of listeners) listener();
}

/**
 * The server rendered a different theme than before (another tab changed the cookie, then this
 * one refreshed): show it, theme-color tags included, and update every switch. A render that
 * disagrees with the cookie is stale (it was requested before a switch here) and is ignored.
 */
function followServerTheme(theme: Theme) {
  if (cookieTheme(document.cookie) !== theme) return;
  showTheme(theme, documentThemeTarget());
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
  const rendered = useRef(initial);
  useEffect(() => {
    if (rendered.current === initial) return;
    rendered.current = initial;
    followServerTheme(initial);
  }, [initial]);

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
