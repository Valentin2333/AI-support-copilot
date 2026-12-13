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

let lastWrittenThemeColors: Theme | null = null;

function chooseTheme(theme: Theme) {
  applyTheme(theme, documentThemeTarget());
  lastWrittenThemeColors = theme;
  for (const listener of listeners) listener();
}

function showWithoutCookie(theme: Theme) {
  if (themeOnPage() !== theme || lastWrittenThemeColors !== theme) {
    showTheme(theme, documentThemeTarget());
    lastWrittenThemeColors = theme;
  }
  for (const listener of listeners) listener();
}

export function ThemeSwitch({
  initial,
  inset = false,
  className,
}: {
  initial: Theme;
  inset?: boolean;
  className?: string;
}) {
  const theme = useSyncExternalStore(subscribe, themeOnPage, () => initial);
  const name = useId();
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
