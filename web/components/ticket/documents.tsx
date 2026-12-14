"use client";

import { ArrowClockwise, PencilSimple } from "@phosphor-icons/react/ssr";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import {
  type ConfirmFieldsResult,
  confirmDocumentFields,
} from "@/app/(app)/(queue)/tickets/[id]/actions";
import { useOptionalQueue } from "@/components/queue/queue-context";
import { notifyTicketsChanged } from "@/components/shell/events";
import { useAnnounce } from "@/components/shell/status-region";
import { Badge, Tag } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { FieldError } from "@/components/ui/fields";
import { LocalTime } from "@/components/ui/local-time";
import { MetaItems } from "@/components/ui/meta-items";
import { Notice } from "@/components/ui/notice";
import { StateIcon } from "@/components/ui/state-icon";
import { budgetReachedUntil } from "@/lib/budget-copy";
import {
  budgetRefusal,
  type ConfirmErrorView,
  confirmErrorView,
  FIELD_CHANGED,
  reloadedText,
  splitByChangeText,
} from "@/lib/document-errors";
import {
  anotherCustomersOrder,
  blockingFields,
  type CheckUnit,
  checkedFields,
  checkUnits,
  confirmAccessibleName,
  DOCUMENT_STATUS,
  documentMeta,
  expectedValues,
  type FieldValues,
  fieldLabel,
  hasFormatProblem,
  isCorrection,
  isUncheckedUnsure,
  isUsedField,
  lowerLabel,
  missingFieldNames,
  orderNumberGuidance,
  type ReasonContext,
  reasonContext,
  reasonCopy,
  reasonKey,
  referenceFields,
  remainingSentence,
  reprocessingSentence,
  savedSentence,
  sortedReasons,
  sourceView,
  statusExplanation,
  summaryLine,
  UNPARSED_ATTACHMENT,
  unchangedValues,
  unitLabel,
  VERDICT_BADGE,
  valueView,
  verdictView,
  willReprocess,
} from "@/lib/documents";
import { formatBytes } from "@/lib/format";
import { isSecurityFlagged } from "@/lib/labels";
import type {
  AttachmentLimits,
  DocumentField,
  LLMBudget,
  OrderSnapshot,
  Ticket,
  TicketDocument,
} from "@/lib/schemas";
import { CheckHistory } from "./document-check-history";
import { Copy } from "./document-copy";
import { CorrectionForm, type FormError } from "./document-correction-form";
import { LineItems } from "./document-line-items";

export type SavedField = { name: string; corrected: boolean };

type Busy = { key: string; which: "confirm" | "save" } | null;
type PendingFocus =
  | { kind: "unit"; key: string; selector: string }
  | { kind: "element"; id: string }
  | null;

type AfterRefresh = {
  key: string;
  labelId: string;
  label: string;
  kind: "refused" | "reloaded";
} | null;

const MAX_FOCUS_MISSES = 2;

export function unitSelector(key: string): string {
  return `[data-check-unit="${CSS.escape(key)}"]`;
}

export function focusFirstBlockingControl(ticket: Ticket): boolean {
  const [first] = blockingFields(ticket);
  if (!first) return false;
  const unit = checkUnits(first.document, ticket).find((item) => item.fields.includes(first.field));
  if (!unit) return false;
  const scope = window.document.querySelector(unitSelector(unit.key));
  const target =
    scope?.querySelector<HTMLElement>("form input") ??
    scope?.querySelector<HTMLElement>("[data-confirm]") ??
    scope?.querySelector<HTMLElement>("[data-opener]");
  if (!target) return false;
  target.focus({ preventScroll: true, focusVisible: true });
  target.scrollIntoView({ block: "nearest" });
  return true;
}

const dtId = (attachment: TicketDocument, name: string) => `doc-${attachment.id}-${name}-label`;

function changedTarget(unit: CheckUnit, attachment: TicketDocument, field: string | null) {
  const named = unit.fields.find((item) => item.name === field) ?? unit.fields[0];
  if (!named) return null;
  return { key: unit.key, labelId: dtId(attachment, named.name), label: lowerLabel(named.name) };
}
const reasonsId = (attachment: TicketDocument, name: string) =>
  `doc-${attachment.id}-${name}-reasons`;

export function DocumentsSection({
  ticket,
  order,
  limits,
  demoMode,
  budget,
  now,
  guardReprocess,
  onReprocessStarted,
}: {
  ticket: Ticket;
  order: OrderSnapshot | null;
  limits: AttachmentLimits | null;
  demoMode: boolean;
  budget: LLMBudget | null;
  now: number;
  guardReprocess: (proceed: () => void) => void;
  onReprocessStarted: (saved: SavedField[]) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const queue = useOptionalQueue();
  const announce = useAnnounce();
  const headingId = useId();
  const summaryId = useId();
  const [openForm, setOpenForm] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, ConfirmErrorView>>({});
  const [formError, setFormError] = useState<FormError>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [pendingFocus, setPendingFocus] = useState<PendingFocus>(null);
  const [afterRefresh, setAfterRefresh] = useState<AfterRefresh>(null);
  const [refreshing, startRefresh] = useTransition();
  const sawRefresh = useRef(false);
  const sectionRef = useRef<HTMLElement>(null);
  const focusMisses = useRef(0);
  const status = ticket.status;

  useEffect(() => {
    if (!pendingFocus) return;
    const root = sectionRef.current;
    const target = !root
      ? null
      : pendingFocus.kind === "unit"
        ? root.querySelector<HTMLElement>(
            `${unitSelector(pendingFocus.key)} ${pendingFocus.selector}`,
          )
        : root.ownerDocument.getElementById(pendingFocus.id);
    if (target) target.focus();
    else if (focusMisses.current < MAX_FOCUS_MISSES) {
      focusMisses.current += 1;
      return;
    }
    focusMisses.current = 0;
    setPendingFocus(null);
  });

  useEffect(() => {
    if (!afterRefresh) return;
    if (refreshing) {
      sawRefresh.current = true;
      return;
    }
    if (!sawRefresh.current) return;
    sawRefresh.current = false;
    setAfterRefresh(null);
    const root = sectionRef.current;
    if (!root) return;
    const page = root.ownerDocument;
    const unitPresent = root.querySelector(unitSelector(afterRefresh.key)) !== null;
    if (afterRefresh.kind === "refused" && unitPresent) return;
    const active = page.activeElement;
    const free =
      !active ||
      active === page.body ||
      (active instanceof HTMLElement && active.closest(unitSelector(afterRefresh.key)) !== null);
    if (free) page.getElementById(afterRefresh.labelId)?.focus();
    announce(
      afterRefresh.kind === "reloaded"
        ? reloadedText(afterRefresh.label)
        : splitByChangeText(afterRefresh.label),
    );
    setRowErrors((current) => {
      if (!(afterRefresh.key in current)) return current;
      const next = { ...current };
      delete next[afterRefresh.key];
      return next;
    });
  });

  useEffect(() => {
    if (status === "awaiting_approval") return;
    setPendingFocus((current) => (current?.kind === "unit" ? null : current));
  }, [status]);

  if (ticket.documents.length === 0) return null;

  const working = ticket.status === "received" || ticket.status === "processing";
  const summary = summaryLine(ticket);
  const context = reasonContext(ticket, order);
  const budgetUntil = budgetReachedUntil(budget, now);

  const clearRowError = (key: string) => {
    setAfterRefresh((current) => (current?.key === key ? null : current));
    setRowErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const focusInUnit = (key: string, selector: string) => {
    focusMisses.current = 0;
    setPendingFocus({ kind: "unit", key, selector });
  };

  function openCorrection(unit: CheckUnit) {
    setFormError(null);
    clearRowError(unit.key);
    setOpenForm(unit.key);
  }

  function closeCorrection(unit: CheckUnit) {
    setOpenForm(null);
    setFormError(null);
    focusInUnit(unit.key, "[data-opener]");
  }

  function save(
    unit: CheckUnit,
    attachment: TicketDocument,
    values: FieldValues,
    which: "confirm" | "save",
  ) {
    if (busy) return;
    if (unit.mode === "change" && unchangedValues(attachment, values)) {
      setOpenForm(null);
      setFormError(null);
      focusInUnit(unit.key, "[data-change]");
      announce("Nothing changed.");
      return;
    }
    const reprocess = willReprocess(attachment, values);
    clearRowError(unit.key);
    setFormError(null);
    if (reprocess && budgetUntil) {
      setRowErrors((current) => ({
        ...current,
        [unit.key]: {
          type: "notice",
          tone: "attention",
          text: budgetRefusal(budget),
          action: null,
        },
      }));
      return;
    }
    const run = () => void send(unit, attachment, values, which);
    if (reprocess) guardReprocess(run);
    else run();
  }

  async function send(
    unit: CheckUnit,
    attachment: TicketDocument,
    values: FieldValues,
    which: "confirm" | "save",
  ) {
    setBusy({ key: unit.key, which });
    const saved: SavedField[] = Object.entries(values).map(([name, raw]) => ({
      name,
      corrected: isCorrection(attachment, name, raw ?? ""),
    }));
    const result = await confirmDocumentFields({
      ticketId: ticket.id,
      documentId: attachment.id,
      fields: values,
      expected: expectedValues(unit),
    }).catch(
      (): ConfirmFieldsResult => ({
        ok: false,
        kind: "unreachable",
        code: null,
        field: null,
        retryAfterS: null,
      }),
    );
    setBusy(null);
    if (result.ok) {
      setOpenForm(null);
      notifyTicketsChanged();
      if (result.reprocessing) {
        queue?.updateItem({ id: ticket.id, status: "received" });
        announce(reprocessingSentence(saved));
        onReprocessStarted(saved);
        const first = unit.fields[0];
        if (first) {
          focusMisses.current = 0;
          setPendingFocus({ kind: "element", id: dtId(attachment, first.name) });
        }
        return;
      }
      const savedNames = new Set(saved.map((item) => item.name));
      const remaining = blockingFields(ticket).filter(
        (item) => !(item.document.id === attachment.id && savedNames.has(item.field.name)),
      ).length;
      announce(`${savedSentence(saved)} ${remainingSentence(remaining)}`);
      focusInUnit(unit.key, "[data-change]");
      return;
    }
    if (result.kind === "signed_out") {
      window.location.assign(`/sign-in?reason=expired&next=${encodeURIComponent(pathname)}`);
      return;
    }
    const view = confirmErrorView(result, { demoMode, budget });
    if (view.type === "field" && openForm === unit.key) {
      setFormError({ field: view.field, text: view.text });
      return;
    }
    setRowErrors((current) => ({ ...current, [unit.key]: view }));
    if (view.type === "notice" && view.action) focusInUnit(unit.key, "[data-row-action]");
    if (result.code === FIELD_CHANGED) {
      const changed = changedTarget(unit, attachment, result.field);
      if (changed) setAfterRefresh({ ...changed, kind: "refused" });
      startRefresh(() => router.refresh());
    }
  }

  const controls = {
    approvalReasons: ticket.approval_reasons,
    openForm,
    busy,
    rowErrors,
    formError,
    budgetUntil,
    inboxHref: `/inbox${queue?.query ?? ""}`,
    onOpen: openCorrection,
    onCancel: closeCorrection,
    onSave: save,
    reloadingKey: refreshing && afterRefresh?.kind === "reloaded" ? afterRefresh.key : null,
    onReload: (unit: CheckUnit, attachment: TicketDocument) => {
      const view = rowErrors[unit.key];
      const changed =
        view?.type === "notice" && view.changedField !== undefined
          ? changedTarget(unit, attachment, view.changedField)
          : null;
      if (!changed) {
        clearRowError(unit.key);
        router.refresh();
        return;
      }
      setAfterRefresh({ ...changed, kind: "reloaded" });
      startRefresh(() => router.refresh());
    },
    onFormInput: () => setFormError(null),
  };

  return (
    <section
      ref={sectionRef}
      aria-labelledby={headingId}
      aria-describedby={summaryId}
      data-testid="documents"
      className="@container min-w-0 space-y-3"
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id={headingId} className="text-heading">
            Documents
          </h2>
          <Tag>Read by AI</Tag>
        </div>
        {isSecurityFlagged(ticket) ? (
          <p className="text-caption text-fg-tertiary">
            Values read from attachments are untrusted customer content.
          </p>
        ) : null}
        <p
          id={summaryId}
          data-testid="documents-summary"
          className={cn(
            "text-small",
            summary.tone === "attention" ? "font-medium text-attention-fg" : "text-fg-secondary",
          )}
        >
          {summary.tone === "attention" ? (
            <StateIcon
              name="Warning"
              size={16}
              className="mr-1.5 inline-block align-text-bottom text-attention-icon"
            />
          ) : summary.tone === "info" ? (
            <StateIcon
              name="Info"
              size={16}
              className="mr-1.5 inline-block align-text-bottom text-info-icon"
            />
          ) : null}
          {summary.text}
        </p>
      </div>

      <div className="divide-y divide-line">
        {ticket.documents.map((entry) =>
          entry.ok ? (
            <DocumentBlock
              key={entry.document.id}
              attachment={entry.document}
              ticket={ticket}
              context={context}
              limits={limits}
              working={working}
              controls={controls}
            />
          ) : (
            <div key={`unparsed-${entry.index}`} className="py-4">
              <Notice tone="danger" compact>
                {UNPARSED_ATTACHMENT}
              </Notice>
            </div>
          ),
        )}
      </div>

      {ticket.history.length > 0 ? <CheckHistory ticket={ticket} order={order} /> : null}
    </section>
  );
}

type Controls = {
  approvalReasons: Ticket["approval_reasons"];
  openForm: string | null;
  busy: Busy;
  rowErrors: Record<string, ConfirmErrorView>;
  formError: FormError;
  budgetUntil: string | null;
  inboxHref: string;
  onOpen: (unit: CheckUnit) => void;
  onCancel: (unit: CheckUnit) => void;
  onSave: (
    unit: CheckUnit,
    attachment: TicketDocument,
    values: FieldValues,
    which: "confirm" | "save",
  ) => void;
  reloadingKey: string | null;
  onReload: (unit: CheckUnit, attachment: TicketDocument) => void;
  onFormInput: () => void;
};

function DocumentBlock({
  attachment,
  ticket,
  context,
  limits,
  working,
  controls,
}: {
  attachment: TicketDocument;
  ticket: Ticket;
  context: ReasonContext;
  limits: AttachmentLimits | null;
  working: boolean;
  controls: Controls;
}) {
  const nameId = useId();
  const status = Object.hasOwn(DOCUMENT_STATUS, attachment.status)
    ? DOCUMENT_STATUS[attachment.status]
    : undefined;
  const explanation = statusExplanation(attachment, working, limits);
  const units = checkUnits(attachment, ticket);
  const checked = checkedFields(attachment);
  const reference = referenceFields(attachment);
  const missing = missingFieldNames(attachment);
  const readOnlyOutcome =
    ticket.status !== "awaiting_approval" &&
    ticket.status !== "received" &&
    ticket.status !== "processing";

  return (
    <section
      aria-labelledby={nameId}
      data-testid="document"
      className="min-w-0 space-y-2 py-4 first:pt-0 last:pb-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <h3 id={nameId} className="min-w-0 font-semibold text-body text-fg wrap-anywhere">
          {attachment.filename ? (
            attachment.filename
          ) : (
            <span className="text-fg-tertiary">Unnamed file</span>
          )}
        </h3>
        {status ? (
          <Badge tone={status.tone} icon={status.icon}>
            {status.label}
          </Badge>
        ) : (
          <Tag className="font-mono">{attachment.status}</Tag>
        )}
      </div>
      <p className="text-small text-fg-secondary">
        <MetaItems
          items={documentMeta(attachment, formatBytes(attachment.size_bytes)).map((item) => ({
            text: item.text,
            mono: item.mono,
          }))}
        />
      </p>
      {explanation ? (
        <div className="space-y-0.5 text-small text-fg-secondary">
          {explanation.cause ? (
            <p
              className={cn(
                "wrap-anywhere",
                explanation.cause.some((part) => typeof part !== "string") &&
                  "text-caption text-fg-tertiary",
              )}
            >
              <Copy parts={explanation.cause} />
            </p>
          ) : null}
          <p>{explanation.text}</p>
        </div>
      ) : null}

      {attachment.status === "extracted" ? (
        attachment.fields.length === 0 ? (
          <p className="text-small text-fg-tertiary">No fields could be read from this document.</p>
        ) : (
          <div className="space-y-3 pt-1">
            {checked.length > 0 ? (
              <dl
                aria-label="Checked against the order"
                data-testid="checked-fields"
                className="grid grid-cols-fields-narrow gap-x-3 @fields:grid-cols-fields"
              >
                {checked.map((field) => (
                  <CheckedRow
                    key={field.name}
                    field={field}
                    attachment={attachment}
                    context={context}
                    units={units}
                    readOnlyOutcome={readOnlyOutcome}
                    controls={controls}
                  />
                ))}
              </dl>
            ) : null}
            {reference.length > 0 ? (
              <ReferenceList fields={reference} attachment={attachment} />
            ) : null}
            {missing.length > 0 ? (
              <p className="text-caption text-fg-tertiary">
                Not found on the document: {missing.join(", ")}.
              </p>
            ) : null}
          </div>
        )
      ) : null}
    </section>
  );
}

const rowClasses =
  "col-span-2 grid min-h-row grid-cols-subgrid border-line border-t py-2 first:border-t-0 @fields:col-span-3";
const labelClasses = "col-start-1 row-start-1 min-w-0 text-small text-fg-secondary wrap-anywhere";

function CheckedRow({
  field,
  attachment,
  context,
  units,
  readOnlyOutcome,
  controls,
}: {
  field: DocumentField;
  attachment: TicketDocument;
  context: ReasonContext;
  units: CheckUnit[];
  readOnlyOutcome: boolean;
  controls: Controls;
}) {
  const label = fieldLabel(field.name);
  const verdict = verdictView(field);
  const unit = units.find((item) => item.fields.includes(field));
  const unitHere = unit && unit.fields.at(-1) === field ? unit : null;
  const reasons = field.confirmed_value === null ? sortedReasons(field.reasons) : [];
  const byLine = <ByLine field={field} attachment={attachment} />;
  const second =
    reasons.length > 0 || verdict.kind === "confirmed" || verdict.kind === "corrected" || unitHere;

  return (
    <div className={rowClasses} data-testid="field-row" data-field={field.name}>
      <dt
        id={dtId(attachment, field.name)}
        tabIndex={-1}
        className={cn(labelClasses, !label.known && "font-mono")}
      >
        {label.text}
      </dt>
      <dd className="col-span-2 row-start-2 min-w-0 @fields:col-span-1 @fields:col-start-2 @fields:row-start-1">
        <FieldValue field={field} attachment={attachment} />
      </dd>
      <dd className="col-start-2 row-start-1 justify-self-start @fields:col-start-3">
        <VerdictBadge field={field} />
      </dd>
      {second ? (
        <dd className="col-span-2 row-start-3 min-w-0 space-y-2 pt-1 @fields:col-start-2 @fields:row-start-2">
          {reasons.length > 0 ? (
            <ul
              id={reasonsId(attachment, field.name)}
              data-testid="field-reasons"
              className="space-y-1 text-small text-fg-secondary"
            >
              {reasons.map((reason) => (
                <li key={reasonKey(reason)}>
                  <Copy parts={reasonCopy(reason, field, attachment, context)} />
                </li>
              ))}
            </ul>
          ) : null}
          {readOnlyOutcome && isUncheckedUnsure(field) ? (
            <p className="text-small text-fg-tertiary">Not checked by a person.</p>
          ) : null}
          {verdict.kind === "confirmed" || verdict.kind === "corrected" ? byLine : null}
          {unitHere ? (
            <UnitControls unit={unitHere} attachment={attachment} controls={controls} />
          ) : null}
        </dd>
      ) : null}
    </div>
  );
}

function FieldValue({ field, attachment }: { field: DocumentField; attachment: TicketDocument }) {
  const view = valueView(field.name, field.confirmed_value ?? field.value, attachment);
  const source = sourceView(field, attachment);
  return (
    <>
      <span
        data-testid="field-value"
        className={cn(
          "block text-body text-fg wrap-anywhere",
          view.kind === "order" && "font-mono",
          view.kind === "money" && "tabular",
        )}
      >
        {view.kind === "date" ? <time dateTime={view.iso}>{view.text}</time> : view.text}
      </span>
      <span
        className={cn(
          "block text-caption text-fg-tertiary wrap-anywhere",
          source.raw && "font-mono",
        )}
      >
        {source.text}
      </span>
    </>
  );
}

function VerdictBadge({ field }: { field: DocumentField }) {
  const verdict = verdictView(field);
  if (verdict.kind === "other")
    return (
      <Tag className={verdict.text === "Not checked" ? undefined : "font-mono"}>{verdict.text}</Tag>
    );
  const meta = VERDICT_BADGE[verdict.kind];
  return (
    <Badge tone={meta.tone} icon={meta.icon}>
      {meta.label}
    </Badge>
  );
}

function ByLine({ field, attachment }: { field: DocumentField; attachment: TicketDocument }) {
  if (field.confirmed_value === null || !field.confirmed_by || !field.confirmed_at) return null;
  const corrected = field.confirmed_value !== field.value;
  const read = valueView(field.name, field.value, attachment);
  return (
    <p data-testid="field-byline" className="text-small text-fg-secondary wrap-anywhere">
      {corrected ? "Corrected" : "Confirmed"} by {field.confirmed_by},{" "}
      <LocalTime iso={field.confirmed_at} />.
      {corrected ? (
        <>
          {" "}
          Read from the document as{" "}
          {read.kind === "date" ? <time dateTime={read.iso}>{read.text}</time> : read.text}.
        </>
      ) : null}
    </p>
  );
}

function UnitControls({
  unit,
  attachment,
  controls,
}: {
  unit: CheckUnit;
  attachment: TicketDocument;
  controls: Controls;
}) {
  const formId = useId();
  const open = controls.openForm === unit.key;
  const error = controls.rowErrors[unit.key];
  const busy = controls.busy?.key === unit.key ? controls.busy.which : null;
  const anyway = anotherCustomersOrder(unit);
  const [first] = unit.fields;
  const confirmValues: FieldValues = Object.fromEntries(
    unit.fields.flatMap((field) => (isUsedField(field.name) ? [[field.name, field.value]] : [])),
  );
  const orderNumberReprocess =
    unit.kind === "single" && first?.name === "order_number" && first.will_reprocess;
  const label = unitLabel(unit);
  const canConfirm = !hasFormatProblem(unit);
  const guidance = canConfirm
    ? orderNumberGuidance(unit, { approval_reasons: controls.approvalReasons })
    : { above: null, below: null };
  const describedBy = unit.fields
    .filter((field) => field.reasons.length > 0)
    .map((field) => reasonsId(attachment, field.name))
    .join(" ");

  return (
    <div data-check-unit={unit.key} data-testid="check-unit" className="space-y-2">
      {unit.kind === "pair" && unit.mode === "check" ? (
        <p className="text-small text-fg-secondary">Total and currency are checked together.</p>
      ) : null}
      {guidance.above ? (
        <p data-testid="order-number-guidance" className="text-attention-fg text-small">
          {guidance.above}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {unit.mode === "check" ? (
          <>
            {canConfirm ? (
              <Button
                size="sm"
                data-confirm=""
                loading={busy === "confirm"}
                aria-label={confirmAccessibleName(unit, attachment, anyway)}
                aria-describedby={describedBy || undefined}
                onClick={() => controls.onSave(unit, attachment, confirmValues, "confirm")}
              >
                {unit.kind === "pair"
                  ? "Confirm total and currency"
                  : anyway
                    ? "Confirm anyway"
                    : "Confirm"}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant={canConfirm ? "ghost" : "secondary"}
              data-opener=""
              icon={<PencilSimple size={16} aria-hidden="true" />}
              aria-label={`Correct ${label}`}
              aria-describedby={canConfirm ? undefined : describedBy || undefined}
              aria-expanded={open}
              aria-controls={formId}
              onClick={() => (open ? controls.onCancel(unit) : controls.onOpen(unit))}
            >
              Correct
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            data-change=""
            data-opener=""
            icon={<PencilSimple size={16} aria-hidden="true" />}
            aria-label={`Change ${label}`}
            aria-expanded={open}
            aria-controls={formId}
            onClick={() => (open ? controls.onCancel(unit) : controls.onOpen(unit))}
          >
            Change
          </Button>
        )}
      </div>
      {guidance.below ? <p className="text-small text-fg-secondary">{guidance.below}</p> : null}
      {open ? (
        <CorrectionForm
          id={formId}
          unit={unit}
          busy={busy === "save"}
          apiError={controls.formError}
          orderNumberReprocess={orderNumberReprocess}
          onInput={controls.onFormInput}
          onCancel={() => controls.onCancel(unit)}
          onSubmit={(values) => controls.onSave(unit, attachment, values, "save")}
        />
      ) : null}
      {error ? (
        <RowError view={error} unit={unit} attachment={attachment} controls={controls} />
      ) : null}
    </div>
  );
}

function RowError({
  view,
  unit,
  attachment,
  controls,
}: {
  view: ConfirmErrorView;
  unit: CheckUnit;
  attachment: TicketDocument;
  controls: Controls;
}) {
  if (view.type === "field")
    return (
      <div role="alert">
        <FieldError id={`${unit.key}-row-error`}>{view.text}</FieldError>
      </div>
    );
  return (
    <div role="alert" data-testid="row-error" className="space-y-2">
      <Notice tone={view.tone} compact>
        {view.text}
      </Notice>
      {view.action === "reload" ? (
        <Button
          size="sm"
          data-row-action=""
          loading={controls.reloadingKey === unit.key}
          icon={<ArrowClockwise size={16} aria-hidden="true" />}
          onClick={() => controls.onReload(unit, attachment)}
        >
          Reload
        </Button>
      ) : view.action === "inbox" ? (
        <ButtonLink size="sm" data-row-action="" href={controls.inboxHref}>
          Back to inbox
        </ButtonLink>
      ) : null}
    </div>
  );
}

function ReferenceList({
  fields,
  attachment,
}: {
  fields: DocumentField[];
  attachment: TicketDocument;
}) {
  const labelId = useId();
  return (
    <div className="space-y-1">
      <p id={labelId} className="flex items-start gap-1.5 text-small text-fg-secondary">
        <StateIcon name="MinusCircle" size={16} className="mt-px shrink-0 text-icon" />
        <span>Not checked. Shown for reference; the agent never uses these values.</span>
      </p>
      <dl
        aria-labelledby={labelId}
        data-testid="reference-fields"
        className="grid grid-cols-fields-narrow gap-x-3 @fields:grid-cols-fields"
      >
        {fields.map((field) => {
          const label = fieldLabel(field.name);
          return (
            <div
              key={field.name}
              className={rowClasses}
              data-testid="field-row"
              data-field={field.name}
            >
              <dt
                className={cn(
                  labelClasses,
                  "col-span-2 @fields:col-span-1",
                  !label.known && "font-mono",
                )}
              >
                {label.text}
              </dt>
              <dd className="col-span-2 row-start-2 min-w-0 @fields:col-span-2 @fields:col-start-2 @fields:row-start-1">
                {field.name === "line_items" && field.line_items ? (
                  <LineItems items={field.line_items} attachment={attachment} />
                ) : (
                  <FieldValue field={field} attachment={attachment} />
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
