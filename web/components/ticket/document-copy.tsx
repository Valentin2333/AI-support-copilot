import type { ReactNode } from "react";
import type { CopyPart } from "@/lib/documents";

export function Copy({ parts }: { parts: CopyPart[] }): ReactNode {
  return parts.map((part, index) => {
    if (typeof part === "string") return part;
    if ("date" in part)
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: copy parts are a fixed sequence
        <time key={index} dateTime={part.date}>
          {part.text}
        </time>
      );
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: copy parts are a fixed sequence
      <code key={index} className="font-mono wrap-anywhere">
        {part.code}
      </code>
    );
  });
}
