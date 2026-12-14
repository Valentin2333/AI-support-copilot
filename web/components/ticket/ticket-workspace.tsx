"use client";

import { ArrowClockwise } from "@phosphor-icons/react/ssr";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  decideTicket,
  reprocessTicket,
  retryReply,
} from "@/app/(app)/(queue)/tickets/[id]/actions";
import { useOptionalQueue } from "@/components/queue/queue-context";
import { notifyTicketsChanged } from "@/components/shell/events";
import { setFocusIntent } from "@/components/shell/focus-intent";
import { useShortcut } from "@/components/shell/shortcuts";
import { useAnnounce } from "@/components/shell/status-region";
import { useToast } from "@/components/shell/toasts";
import { useLeaveGuard } from "@/components/shell/use-leave-guard";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { Notice } from "@/components/ui/notice";
import { SkeletonBlock, SkeletonRegion } from "@/components/ui/skeleton";
import {
  type ActionFailure,
  decisionErrorCopy,
  isFieldsConflict,
  reprocessErrorCopy,
} from "@/lib/action-result";
import { toPercent } from "@/lib/confidence";
import { approvedToast, emptyEditError, replyWasEmailed, sendMode } from "@/lib/demo-copy";
import {
  approvalBlock,
  blockedLine,
  focusAfterReload,
  foundThroughLine,
  isBlocked,
  reprocessNotice,
  WORKING_WITH_ATTACHMENTS,
} from "@/lib/documents";
import { formatDuration } from "@/lib/format";
import { isMoneyRelated, isSecurityFlagged, TICKET_STATUS } from "@/lib/labels";
import { isTakingLong, pollDelayMs, processingStartMs } from "@/lib/processing";
import { replyDraftKey } from "@/lib/reply-drafts";
import { replyPresentation } from "@/lib/reply-heading";
import type { AttachmentLimits, LLMBudget, OrderSnapshot, Ticket } from "@/lib/schemas";
import { useMedia, WIDE } from "@/lib/use-media";
import { useNow } from "@/lib/use-now";
import { Analysis } from "./analysis";
import { ApprovalSlip } from "./approval-slip";
import { Citations } from "./citations";
import { CustomerEmail } from "./customer-email";
import { BLOCKED_LINE_ID, DecisionBar } from "./decision-bar";
import {
  DiscardEditsDialog,
  MoneyApproveDialog,
  QuickApproveDialog,
  RejectDialog,
  RetryStuckDialog,
} from "./decision-dialogs";
import { DecisionRecord } from "./decision-record";
import { DeliverySection } from "./delivery";
import { DocumentsSection, focusFirstBlockingControl, type SavedField } from "./documents";
import { FailedNotice } from "./failed-notice";
import { OrderSection } from "./order-section";
import { ReplyEditor, ReplyView } from "./reply-section";
import { TicketColumn, ticketPageClasses } from "./ticket-column";
import { TicketHeader } from "./ticket-header";

type DialogName =
  | "quick"
  | "money"
  | "reject"
  | "retry-stuck"
  | "discard"
  | "discard-for-check"
  | null;

const SPLIT_PX = 960;

export function TicketWorkspace({
  ticket,
  order,
  snapshotPresent,
  threshold,
  demoMode = false,
  budget = null,
  limits = null,
  trace = null,
}: {
  ticket: Ticket;
  order: OrderSnapshot | null;
  snapshotPresent: boolean;
  threshold: number;
  demoMode?: boolean;
  budget?: LLMBudget | null;
  limits?: AttachmentLimits | null;
  trace?: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const queue = useOptionalQueue();
  const announce = useAnnounce();
  const toast = useToast();
  const wide = useMedia(WIDE);
  const now = useNow();

  const awaiting = ticket.status === "awaiting_approval";
  const working = ticket.status === "received" || ticket.status === "processing";
  const money = isMoneyRelated(ticket);
  const mode = sendMode(ticket.source, demoMode);
  const thresholdPercent = toPercent(threshold);
  const block = approvalBlock(ticket);
  const blocked = isBlocked(block);
  const hasDocuments = ticket.documents.length > 0;

  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(ticket.draft_reply ?? "");
  const [editNote, setEditNote] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogName>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [barError, setBarError] = useState<{ message: string; conflict: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [justDecided, setJustDecided] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);
  const [reprocessing, setReprocessing] = useState(false);
  const [reprocessMessage, setReprocessMessage] = useState<string | null>(null);
  const [checkReprocess, setCheckReprocess] = useState<string | null>(null);
  const pendingNavigation = useRef<(() => void) | null>(null);
  const pendingCheck = useRef<(() => void) | null>(null);
  const reloadRef = useRef<HTMLButtonElement>(null);
  const [focusReload, setFocusReload] = useState(false);
  const [reloading, startReload] = useTransition();
  const reloadRequested = useRef(false);
  const [settleReload, setSettleReload] = useState(false);

  useEffect(() => {
    if (!focusReload || !reloadRef.current) return;
    reloadRef.current.focus();
    setFocusReload(false);
  }, [focusReload]);

  useEffect(() => {
    if (reloading || !reloadRequested.current) return;
    reloadRequested.current = false;
    setBarError(null);
    setSettleReload(true);
  }, [reloading]);

  useEffect(() => {
    if (!settleReload) return;
    setSettleReload(false);
    const plan = focusAfterReload(ticket);
    moveFocusAfterReload(plan.target);
    announce(plan.sentence);
  }, [settleReload, ticket, announce]);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const split = useContainerWidth(articleRef) >= SPLIT_PX;

  const dirty = editing && (editText !== (ticket.draft_reply ?? "") || editNote.trim() !== "");

  const previousStatus = useRef(ticket.status);
  useEffect(() => {
    if (previousStatus.current !== ticket.status) {
      const was = previousStatus.current;
      previousStatus.current = ticket.status;
      const stillWorking = ticket.status === "processing" || ticket.status === "received";
      if ((was === "processing" || was === "received") && !stillWorking) {
        setCheckReprocess(null);
        announce(`Ticket processed: ${TICKET_STATUS[ticket.status].label.toLowerCase()}.`);
        queue?.updateItem({ id: ticket.id, status: ticket.status });
      }
    }
  }, [ticket.status, ticket.id, announce, queue]);

  const startMs = processingStartMs(ticket.created_at, ticket.reprocessed_at);
  const stuck = working && isTakingLong(startMs, now);

  useEffect(() => {
    if (!working) return;
    const opened = Date.now();
    let timer: number;
    const delay = () => pollDelayMs(startMs, opened, Date.now());
    const tick = () => {
      router.refresh();
      timer = window.setTimeout(tick, delay());
    };
    timer = window.setTimeout(tick, delay());
    return () => window.clearTimeout(timer);
  }, [working, router, startMs]);

  const announcedStuck = useRef<string | null>(null);
  useEffect(() => {
    if (!stuck || announcedStuck.current === ticket.id) return;
    announcedStuck.current = ticket.id;
    announce("Taking longer than usual: the agent has not finished this ticket.");
  }, [stuck, ticket.id, announce]);

  useEffect(() => {
    if (!editing) return;
    window.sessionStorage.setItem(replyDraftKey(ticket.id), editText);
  }, [editing, editText, ticket.id]);

  useLeaveGuard(dirty, (proceed) => {
    pendingNavigation.current = proceed;
    setDialog("discard");
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: only on ticket change
  useEffect(() => {
    setEditing(false);
    setEditText(ticket.draft_reply ?? "");
    setEditNote("");
    setDialog(null);
    setBarError(null);
    setDialogError(null);
    setJustDecided(false);
    setDeliveryError(null);
    setReprocessMessage(null);
    setCheckReprocess(null);
  }, [ticket.id]);

  const startEdit = useCallback(() => {
    const saved = window.sessionStorage.getItem(replyDraftKey(ticket.id));
    setEditText(saved ?? ticket.draft_reply ?? "");
    setEditError(null);
    setEditing(true);
    window.requestAnimationFrame(() => editorRef.current?.focus());
  }, [ticket.id, ticket.draft_reply]);

  const leaveEdit = useCallback(
    (force = false) => {
      if (dirty && !force) {
        pendingNavigation.current = null;
        setDialog("discard");
        return;
      }
      window.sessionStorage.removeItem(replyDraftKey(ticket.id));
      setEditing(false);
      setEditText(ticket.draft_reply ?? "");
      setEditNote("");
      setEditError(null);
    },
    [dirty, ticket.id, ticket.draft_reply],
  );

  async function submit(input: {
    action: "approve" | "edit" | "reject";
    note?: string;
    moneyConfirmed?: boolean;
    promiseChecked?: boolean;
    inDialog: boolean;
  }) {
    if (busy) return;
    if (input.action === "edit" && !editText.trim()) {
      setEditError(emptyEditError(mode));
      editorRef.current?.focus();
      return;
    }
    setBusy(true);
    setDialogError(null);
    setBarError(null);
    const result = await decideTicket({
      ticketId: ticket.id,
      action: input.action,
      replyText: input.action === "edit" ? editText : undefined,
      note: input.note?.trim() || undefined,
      moneyConfirmed: input.moneyConfirmed ?? false,
      promiseChecked: input.promiseChecked ?? false,
    }).catch((): ActionFailure => ({ ok: false, kind: "unreachable" }));
    setBusy(false);

    if (result.ok) {
      window.sessionStorage.removeItem(replyDraftKey(ticket.id));
      setEditing(false);
      setDialog(null);
      setJustDecided(true);
      queue?.updateItem(result.ticket);
      notifyTicketsChanged();
      toast({
        tone: input.action === "reject" ? "neutral" : "success",
        message:
          input.action === "reject"
            ? "Draft rejected. No reply will be sent."
            : approvedToast({
                source: ticket.source,
                replyStatus: result.ticket.reply_status,
                demoMode,
              }),
      });
      return;
    }
    handleFailure(result, input.inDialog);
  }

  function handleFailure(failure: ActionFailure, inDialog: boolean) {
    if (failure.kind === "signed_out") {
      window.location.assign(`/sign-in?reason=expired&next=${encodeURIComponent(pathname)}`);
      return;
    }
    const message = decisionErrorCopy(failure);
    if (failure.kind === "conflict") {
      setDialog(null);
      setBarError({ message, conflict: true });
      if (isFieldsConflict(failure)) setFocusReload(true);
      return;
    }
    if (inDialog) setDialogError(message);
    else setBarError({ message, conflict: false });
  }

  function announceBlocked() {
    announce(blockedLine(block));
  }

  function onPrimary() {
    if (blocked) {
      announceBlocked();
      return;
    }
    setBarError(null);
    setDialogError(null);
    if (money) {
      setDialog("money");
      return;
    }
    void submit({
      action: editing ? "edit" : "approve",
      note: editing ? editNote : undefined,
      inDialog: false,
    });
  }

  const openApproveDialog = () => {
    if (blocked) {
      announceBlocked();
      return;
    }
    setDialogError(null);
    setDialog(money ? "money" : "quick");
  };
  const openReject = () => {
    setDialogError(null);
    setDialog("reject");
  };

  useShortcut("a", openApproveDialog, awaiting && !editing && dialog === null);
  useShortcut("e", startEdit, awaiting && !editing && dialog === null);
  useShortcut("r", openReject, awaiting && dialog === null);
  useShortcut(
    "Escape",
    () => {
      if (editing) leaveEdit();
      else if (!wide) {
        setFocusIntent("heading");
        router.push(`/inbox${queue?.query ?? ""}`);
      }
    },
    dialog === null,
  );

  async function retry(stuck: boolean, confirmed = false) {
    if (stuck && !confirmed) {
      setDialogError(null);
      setDialog("retry-stuck");
      return;
    }
    setRetrying(true);
    setDeliveryError(null);
    setDialogError(null);
    const result = await retryReply({ ticketId: ticket.id }).catch(
      (): ActionFailure => ({ ok: false, kind: "unreachable" }),
    );
    setRetrying(false);
    if (result.ok) {
      setDialog(null);
      queue?.updateItem(result.ticket);
      notifyTicketsChanged();
      toast({ tone: "success", message: "Reply queued again." });
      return;
    }
    if (result.kind === "signed_out") {
      window.location.assign(`/sign-in?reason=expired&next=${encodeURIComponent(pathname)}`);
      return;
    }
    const message =
      result.kind === "conflict"
        ? `The reply cannot be retried now${result.detail ? `: ${result.detail}` : ""}. Reload to see its current state.`
        : result.kind === "rate_limited"
          ? decisionErrorCopy(result)
          : "The retry could not be saved. Nothing was sent. Try again.";
    if (stuck) setDialogError(message);
    else setDeliveryError(message);
  }

  async function reprocess() {
    setReprocessing(true);
    setReprocessMessage(null);
    const result = await reprocessTicket({ ticketId: ticket.id }).catch(
      (): ActionFailure => ({ ok: false, kind: "unreachable" }),
    );
    setReprocessing(false);
    if (result.ok) {
      notifyTicketsChanged();
      toast({
        tone: "info",
        message: "Ticket sent back to the agent. It is processed again in a few seconds.",
      });
      router.refresh();
      return;
    }
    setReprocessMessage(reprocessErrorCopy(result));
  }

  const nextTicket = queue?.nextNeedingApproval(ticket.id) ?? null;
  const decidedTop = !awaiting && !working && ticket.status !== "failed";
  const slipOrRecord = awaiting ? (
    <ApprovalSlip ticket={ticket} order={order} thresholdPercent={thresholdPercent} />
  ) : decidedTop ? (
    <div className="space-y-3">
      <DecisionRecord
        ticket={ticket}
        nextHref={nextTicket && queue ? queue.ticketHref(nextTicket.id) : null}
        focusNext={justDecided}
      />
      {ticket.approval_reasons.length > 0 ? (
        <Disclosure summary="Why this needed approval" buttonClassName="text-small text-fg-accent">
          <ApprovalSlip
            ticket={ticket}
            order={order}
            thresholdPercent={thresholdPercent}
            headingLevel={3}
            title={null}
          />
        </Disclosure>
      ) : null}
    </div>
  ) : null;

  const failedNotice =
    ticket.status === "failed" ? (
      <FailedNotice
        ticket={ticket}
        budget={budget}
        now={now}
        reprocessing={reprocessing}
        message={reprocessMessage}
        onReprocess={reprocess}
      />
    ) : null;

  const guardReprocess = (proceed: () => void) => {
    if (!editing) {
      proceed();
      return;
    }
    pendingCheck.current = proceed;
    setDialog("discard-for-check");
  };

  const onReprocessStarted = (saved: SavedField[]) => {
    setCheckReprocess(reprocessNotice(saved));
  };

  const processingNotice = stuck ? (
    <Notice tone="attention" title="Taking longer than usual" headingLevel={null}>
      The agent has not finished after {formatDuration((now - startMs) / 1000)}. It may not be
      running. An operator can process waiting tickets with{" "}
      <code className="font-mono text-small">process_pending</code>.
    </Notice>
  ) : working ? (
    <Notice tone="info" headingLevel={null} icon="CircleNotch">
      {checkReprocess ??
        (hasDocuments
          ? WORKING_WITH_ATTACHMENTS
          : "The agent is working on this ticket: classifying it, looking up the order and drafting a reply with cited policies. This usually takes a few seconds.")}
    </Notice>
  ) : null;

  const email = (
    <CustomerEmail
      name={ticket.customer_name}
      email={ticket.customer_email}
      body={ticket.body}
      untrusted={isSecurityFlagged(ticket)}
    />
  );

  const documents = hasDocuments ? (
    <DocumentsSection
      ticket={ticket}
      order={order}
      limits={limits}
      demoMode={demoMode}
      budget={budget}
      now={now}
      guardReprocess={guardReprocess}
      onReprocessStarted={onReprocessStarted}
    />
  ) : null;

  const analysis = working ? (
    <SectionSkeleton label="Loading the AI analysis" />
  ) : (
    <Analysis
      category={ticket.category}
      confidence={ticket.confidence}
      intent={ticket.intent}
      decisionSummary={ticket.decision_summary}
      threshold={threshold}
    />
  );

  const orderSection = working ? (
    <SectionSkeleton label="Loading the order" />
  ) : (
    <OrderSection
      order={order}
      snapshotPresent={snapshotPresent}
      lookup={ticket.order_lookup}
      orderNumber={ticket.order_number}
      deliveryOverdue={ticket.approval_reasons.includes("delivery_overdue")}
      foundThrough={foundThroughLine(ticket, order)}
    />
  );

  const reply = working ? (
    <SectionSkeleton label="Loading the draft" />
  ) : editing ? (
    <ReplyEditor
      ref={editorRef}
      to={ticket.customer_email}
      subject={ticket.subject}
      text={editText}
      note={editNote}
      onText={(value) => {
        setEditText(value);
        if (editError) setEditError(null);
      }}
      onNote={setEditNote}
      onSubmitShortcut={onPrimary}
      onEscape={() => leaveEdit()}
      error={editError}
    />
  ) : (
    <ReplyView
      to={ticket.customer_email}
      subject={ticket.subject}
      presentation={replyPresentation(ticket, {
        emailed: replyWasEmailed(mode, ticket.reply_status),
      })}
    />
  );

  const citations = working ? null : <Citations citations={ticket.citations} />;
  const delivery = working ? null : (
    <DeliverySection
      facts={ticket}
      now={now}
      demoMode={demoMode}
      onRetry={(stuck) => void retry(stuck)}
      retrying={retrying && dialog !== "retry-stuck"}
      error={deliveryError}
    />
  );

  const barNotice = barError ? (
    <Notice
      tone="danger"
      headingLevel={null}
      alert
      action={
        barError.conflict ? (
          <Button
            ref={reloadRef}
            size="sm"
            loading={reloading}
            icon={<ArrowClockwise size={16} aria-hidden="true" />}
            onClick={() => {
              reloadRequested.current = true;
              startReload(() => router.refresh());
            }}
          >
            Reload
          </Button>
        ) : null
      }
    >
      {barError.message}
    </Notice>
  ) : null;

  return (
    <>
      <article
        ref={articleRef}
        aria-labelledby="ticket-subject"
        data-testid="ticket-detail"
        data-status={ticket.status}
        className={ticketPageClasses}
      >
        {split ? (
          <div className="flex items-start gap-8">
            <div className="min-w-0 max-w-reading flex-1 space-y-6">
              <TicketHeader ticket={ticket} />
              {failedNotice}
              {processingNotice}
              {slipOrRecord}
              {email}
              {documents}
              {reply}
              {delivery}
              {trace}
            </div>
            <aside
              aria-label="Evidence"
              className="w-rail shrink-0 space-y-6 border-line border-l pl-6"
            >
              {analysis}
              {orderSection}
              {citations}
            </aside>
          </div>
        ) : (
          <TicketColumn header={<TicketHeader ticket={ticket} />}>
            {failedNotice}
            {processingNotice}
            {slipOrRecord}
            {email}
            {documents}
            {analysis}
            {orderSection}
            {reply}
            {citations}
            {delivery}
            {trace}
            {barNotice}
          </TicketColumn>
        )}
        {split && barNotice ? <div className="mx-auto mt-6 max-w-reading">{barNotice}</div> : null}
      </article>

      {awaiting ? (
        <DecisionBar
          editing={editing}
          money={money}
          mode={mode}
          busy={busy && dialog === null}
          onPrimary={onPrimary}
          onEdit={startEdit}
          onCancelEdit={() => leaveEdit()}
          onReject={openReject}
          block={block}
          onBlocked={announceBlocked}
          onCheckFirst={() => focusFirstBlockingControl(ticket)}
        />
      ) : null}

      {awaiting ? (
        <>
          <QuickApproveDialog
            open={dialog === "quick"}
            onClose={() => setDialog(null)}
            onConfirm={() => void submit({ action: "approve", inDialog: true })}
            busy={busy}
            recipient={ticket.customer_email}
            mode={mode}
            error={dialog === "quick" ? dialogError : null}
          />
          <MoneyApproveDialog
            key={`${ticket.id}-${editing}`}
            open={dialog === "money"}
            onClose={() => setDialog(null)}
            onConfirm={({ note, promiseChecked }) =>
              void submit({
                action: editing ? "edit" : "approve",
                note,
                moneyConfirmed: true,
                promiseChecked,
                inDialog: true,
              })
            }
            busy={busy}
            reasons={ticket.approval_reasons}
            order={order}
            edited={editing}
            editorNote={editNote}
            mode={mode}
            thresholdPercent={thresholdPercent}
            error={dialog === "money" ? dialogError : null}
          />
          <RejectDialog
            key={`${ticket.id}-reject`}
            open={dialog === "reject"}
            onClose={() => setDialog(null)}
            onConfirm={(reason) => void submit({ action: "reject", note: reason, inDialog: true })}
            busy={busy}
            error={dialog === "reject" ? dialogError : null}
          />
        </>
      ) : null}
      <RetryStuckDialog
        open={dialog === "retry-stuck"}
        onClose={() => setDialog(null)}
        onConfirm={() => void retry(true, true)}
        busy={retrying}
        error={dialog === "retry-stuck" ? dialogError : null}
      />
      <DiscardEditsDialog
        open={dialog === "discard-for-check"}
        body="Saving this check reprocesses the ticket, and the agent writes a new draft. Your changes to the reply will be lost."
        confirmLabel="Discard edits and save"
        testId="discard-for-check-dialog"
        onKeep={() => {
          pendingCheck.current = null;
          setDialog(null);
        }}
        onDiscard={() => {
          const proceed = pendingCheck.current;
          pendingCheck.current = null;
          setDialog(null);
          leaveEdit(true);
          proceed?.();
        }}
      />
      <DiscardEditsDialog
        open={dialog === "discard"}
        onKeep={() => {
          pendingNavigation.current = null;
          setDialog(null);
          window.requestAnimationFrame(() => editorRef.current?.focus());
        }}
        onDiscard={() => {
          const navigate = pendingNavigation.current;
          pendingNavigation.current = null;
          setDialog(null);
          leaveEdit(true);
          navigate?.();
        }}
      />
    </>
  );
}

const RELOAD_FOCUS_ORDER = ["check-first", "blocked-line", "primary", "heading"] as const;

function reloadTarget(target: (typeof RELOAD_FOCUS_ORDER)[number]): HTMLElement | null {
  const page = window.document;
  switch (target) {
    case "check-first":
      return page.querySelector<HTMLElement>("[data-check-first]");
    case "blocked-line":
      return page.getElementById(BLOCKED_LINE_ID);
    case "primary":
      return page.querySelector<HTMLElement>("[data-decision-primary]");
    default:
      return page.getElementById("ticket-subject");
  }
}

function moveFocusAfterReload(first: (typeof RELOAD_FOCUS_ORDER)[number]) {
  const start = RELOAD_FOCUS_ORDER.indexOf(first);
  for (const target of RELOAD_FOCUS_ORDER.slice(start)) {
    const element = reloadTarget(target);
    if (element) {
      element.focus();
      return;
    }
  }
}

function SectionSkeleton({ label }: { label: string }): ReactNode {
  return (
    <SkeletonRegion label={label} className="space-y-3">
      <SkeletonBlock className="h-5 w-1/3" />
      <SkeletonBlock className="h-4 w-full" />
      <SkeletonBlock className="h-4 w-2/3" />
    </SkeletonRegion>
  );
}

function useContainerWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
