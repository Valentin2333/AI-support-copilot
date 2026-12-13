"use client";

import Link from "next/link";
import { cn } from "./cn";

export const segmentTrackClasses =
  "min-h-control gap-0.5 rounded-md border border-line bg-muted p-0.5";

export function segmentClasses(
  selected: boolean,
  { fill = false, compact = false }: { fill?: boolean; compact?: boolean } = {},
) {
  return cn(
    "segment color-motion inline-flex min-h-6 items-center justify-center rounded-sm border text-small whitespace-nowrap pointer-coarse:min-h-touch",
    fill ? "min-w-0 flex-1 px-2" : compact ? "px-2" : "px-3",
    "focus-visible:-outline-offset-2",
    selected
      ? "border-line-control bg-surface-raised font-medium text-fg shadow-xs"
      : "border-transparent text-fg-secondary hover:bg-muted-hover hover:text-fg",
  );
}

const FRAME = cn("inline-flex", segmentTrackClasses);

export function SegmentedLinks({
  label,
  items,
}: {
  label: string;
  items: Array<{ href: string; label: string; current: boolean }>;
}) {
  return (
    <nav aria-label={label}>
      <ul className={FRAME}>
        {items.map((item) => (
          <li key={item.href} className="contents">
            <Link
              href={item.href}
              aria-current={item.current ? "page" : undefined}
              className={segmentClasses(item.current)}
              scroll={false}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SegmentedButtons<Value extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: Array<{ value: Value; label: string }>;
  value: Value;
  onChange: (value: Value) => void;
}) {
  return (
    <fieldset className="shrink-0">
      <legend className="sr-only">{legend}</legend>
      <div className={FRAME}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={segmentClasses(value === option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
