"use client";

import { PencilSimple, Warning, XCircle } from "@phosphor-icons/react/ssr";
import { useEffect, useRef } from "react";
import { Button, linkClasses } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { decisionBarCopy, type SendMode } from "@/lib/demo-copy";
import { type ApprovalBlock, blockedLine, isBlocked } from "@/lib/documents";

export const BLOCKED_LINE_ID = "approval-blocked";

const NO_BLOCK: ApprovalBlock = { fields: 0, unparsed: 0 };

export function DecisionBar({
  editing,
  money,
  mode,
  busy,
  onPrimary,
  onEdit,
  onCancelEdit,
  onReject,
  block = NO_BLOCK,
  onBlocked,
  onCheckFirst,
}: {
  editing: boolean;
  money: boolean;
  mode: SendMode;
  busy: boolean;
  onPrimary: () => void;
  onEdit: () => void;
  onCancelEdit: () => void;
  onReject: () => void;
  block?: ApprovalBlock;
  onBlocked?: () => void;
  onCheckFirst?: () => void;
}) {
  const blocked = isBlocked(block);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() =>
      root.style.setProperty("--decision-bar-height", `${element.offsetHeight}px`),
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--decision-bar-height");
    };
  }, []);

  const { primary: primaryLabel, helper } = decisionBarCopy(mode, { editing, money });

  return (
    <div
      ref={ref}
      data-testid="decision-bar"
      className="sticky bottom-0 z-(--z-sticky) border-line border-t bg-surface px-4 pt-3 safe-bottom short:static"
    >
      {blocked ? (
        <p
          id={BLOCKED_LINE_ID}
          tabIndex={-1}
          data-testid="approval-blocked"
          className="mb-2 font-medium text-attention-fg text-small"
        >
          <Warning
            size={16}
            aria-hidden="true"
            className="mr-1.5 inline-block shrink-0 align-text-bottom text-attention-icon"
          />
          {blockedLine(block)}
          {block.fields > 0 ? (
            <>
              {" "}
              <button
                type="button"
                data-check-first=""
                className={linkClasses}
                onClick={onCheckFirst}
              >
                Check the first field
              </button>
            </>
          ) : null}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={blocked ? "primary-blocked" : "primary"}
          data-decision-primary=""
          size="lg"
          className="lg:h-control"
          loading={busy}
          onClick={blocked ? onBlocked : onPrimary}
          aria-disabled={blocked || undefined}
          aria-describedby={blocked ? BLOCKED_LINE_ID : undefined}
          aria-keyshortcuts={editing ? "Control+Enter" : "a"}
          trailing={
            editing || blocked ? null : (
              <Kbd className="ml-1 border-accent-hover bg-accent-hover text-fg-on-accent">a</Kbd>
            )
          }
        >
          {primaryLabel}
        </Button>
        {editing ? (
          <Button size="lg" className="lg:h-control" onClick={onCancelEdit}>
            Cancel edit
          </Button>
        ) : (
          <Button
            size="lg"
            className="lg:h-control"
            icon={<PencilSimple size={16} aria-hidden="true" />}
            onClick={onEdit}
            aria-keyshortcuts="e"
            trailing={<Kbd className="ml-1">e</Kbd>}
          >
            Edit reply
          </Button>
        )}
        <Button
          variant="danger-secondary"
          size="lg"
          className="ml-auto lg:h-control"
          icon={<XCircle size={16} aria-hidden="true" />}
          onClick={onReject}
          aria-keyshortcuts="r"
          trailing={<Kbd className="ml-1">r</Kbd>}
        >
          Reject…
        </Button>
      </div>
      {helper ? (
        <p className="mt-1.5 text-small text-fg-tertiary" data-testid="decision-bar-helper">
          {helper}
        </p>
      ) : null}
    </div>
  );
}
