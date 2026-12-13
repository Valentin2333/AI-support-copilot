"use client";

import { useEffect, useId, useRef, useState } from "react";
import { linkClasses } from "@/components/ui/button";
import { fromLine } from "@/lib/format";
import { Section } from "./section";

export function CustomerEmail({
  name,
  email,
  body,
  untrusted,
}: {
  name: string | null;
  email: string;
  body: string;
  untrusted: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const bodyId = useId();

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when the text changes
  useEffect(() => {
    const element = bodyRef.current;
    if (element && !expanded) setOverflows(element.scrollHeight > element.clientHeight + 1);
  }, [body, expanded]);

  return (
    <Section title="Customer email" testId="customer-email">
      <p className="text-small text-fg-secondary wrap-anywhere">From {fromLine(name, email)}</p>
      {untrusted ? (
        <p className="text-caption font-medium text-danger-fg">Untrusted customer text</p>
      ) : null}
      <div className="max-w-reading rounded-md border-line-strong border-l-2 bg-surface-sunken px-4 py-3">
        <div
          ref={bodyRef}
          id={bodyId}
          data-testid="customer-email-body"
          className={`plain-text text-prose text-fg ${expanded ? "" : "clamp-20"}`}
        >
          {body}
        </div>
      </div>
      {overflows || expanded ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => setExpanded((value) => !value)}
          className={linkClasses}
        >
          {expanded ? "Show less" : "Show full email"}
        </button>
      ) : null}
    </Section>
  );
}
