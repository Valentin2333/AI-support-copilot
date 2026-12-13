"use client";

import { useSyncExternalStore } from "react";
import { formatDateTime } from "@/lib/format";

const noop = () => () => {};

export function LocalTime({
  iso,
  className,
  seconds = false,
}: {
  iso: string;
  className?: string;
  seconds?: boolean;
}) {
  const onClient = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  return (
    <time dateTime={iso} className={className}>
      {formatDateTime(iso, onClient ? undefined : "UTC", seconds)}
    </time>
  );
}
