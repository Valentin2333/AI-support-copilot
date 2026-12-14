import { Fragment } from "react";
import { cn } from "./cn";
import { StateIcon } from "./state-icon";

export type MetaEntry = { text: string; warning?: boolean; mono?: boolean };

export function MetaItems({ items, className }: { items: MetaEntry[]; className?: string }) {
  return (
    <span data-testid="meta-items" className={cn("min-w-0 wrap-anywhere", className)}>
      {items.map((item, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list built in this order on every render
        <Fragment key={index}>
          {index > 0 ? " " : null}
          <span
            data-testid="meta-item"
            className={
              cn(item.warning && "text-attention-fg", item.mono && "font-mono") || undefined
            }
          >
            {item.warning ? <WarningText text={item.text} /> : item.text}
            {index < items.length - 1 ? (
              <>
                <span
                  data-testid="meta-separator"
                  aria-hidden="true"
                  className="font-sans text-fg-tertiary"
                >
                  {"\u00a0·"}
                </span>
                <span className="sr-only">,</span>
              </>
            ) : null}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

function WarningText({ text }: { text: string }) {
  const space = text.indexOf(" ");
  const head = space === -1 ? text : text.slice(0, space);
  const tail = space === -1 ? "" : text.slice(space);
  return (
    <>
      <span className="whitespace-nowrap">
        <StateIcon
          name="Warning"
          size={16}
          className="mr-1 inline-block align-text-bottom text-attention-icon"
        />
        {head}
      </span>
      {tail}
    </>
  );
}
