"use client";

import { useId, useState } from "react";
import { lineItemAmount, lineItemText } from "@/lib/documents";
import { plural } from "@/lib/format";
import type { DocumentField, TicketDocument } from "@/lib/schemas";

const VISIBLE_LINE_ITEMS = 5;

export function LineItems({
  items,
  attachment,
}: {
  items: NonNullable<DocumentField["line_items"]>;
  attachment: TicketDocument;
}) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const shown = expanded ? items : items.slice(0, VISIBLE_LINE_ITEMS);
  const hidden = items.length - VISIBLE_LINE_ITEMS;
  return (
    <div className="space-y-1">
      <ul id={listId} data-testid="line-items" className="space-y-1 text-body text-fg">
        {shown.map((item, index) => {
          const amount = lineItemAmount(item, attachment);
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: line items have no id and keep their order
            <li key={index} className="flex items-start justify-between gap-3">
              <span className="min-w-0 wrap-anywhere">{lineItemText(item)}</span>
              {amount ? <span className="tabular shrink-0 text-right">{amount}</span> : null}
            </li>
          );
        })}
      </ul>
      {hidden > 0 ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((value) => !value)}
          className="color-motion -mx-1 inline-flex min-h-6 items-center rounded-sm px-1 text-fg-accent text-small underline underline-offset-2 hover:bg-surface-hover pointer-coarse:min-h-touch"
        >
          {expanded ? "Show fewer line items" : `Show ${plural(hidden, "more line item")}`}
        </button>
      ) : null}
    </div>
  );
}
