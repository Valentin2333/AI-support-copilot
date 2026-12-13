"use client";

import { ArrowClockwise, PencilSimple } from "@phosphor-icons/react/ssr";
import { usePathname, useRouter } from "next/navigation";
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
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
import { Disclosure } from "@/components/ui/disclosure";
import { FieldError, TextInput } from "@/components/ui/fields";
import { LocalTime } from "@/components/ui/local-time";
import { MetaItems } from "@/components/ui/meta-items";
import { Notice } from "@/components/ui/notice";
import { StateIcon } from "@/components/ui/state-icon";
import { budgetReachedUntil } from "@/lib/budget-copy";
import { budgetRefusal, type ConfirmErrorView, confirmErrorView } from "@/lib/document-errors";
import {
  anotherCustomersOrder,
  blockingFields,
  type CheckUnit,
  type CopyPart,
  checkedFields,
  checkUnits,
  confirmAccessibleName,
  DOCUMENT_STATUS,
  documentMeta,
  FIELD_INPUT,
  type FieldValues,
  fieldInputError,
  fieldLabel,
  historyCopy,
  inputValue,
  isCorrection,
  isUncheckedUnsure,
  isUsedField,
  lineItemAmount,
  lineItemText,
  missingFieldNames,
  type ReasonContext,
  reasonContext,
  reasonCopy,
  referenceFields,
  remainingSentence,
  reprocessingSentence,
  savedSentence,
  sortedReasons,
  sourceView,
  statusExplanation,
  summaryLine,
  unchangedValues,
  unitLabel,
  VERDICT_BADGE,
  valueView,
  verdictView,
  willReprocess,
} from "@/lib/documents";
import { formatBytes, plural } from "@/lib/format";
import { isSecurityFlagged } from "@/lib/labels";
import type {
  AttachmentLimits,
  DocumentField,
  LLMBudget,
  OrderSnapshot,
  Ticket,
  TicketDocument,
  UsedField,
} from "@/lib/schemas";

export type SavedField = { name: string; corrected: boolean };

type Busy = { key: string; which: "confirm" | "save" } | null;
type PendingFocus =
  | { kind: "unit"; key: string; selector: string }
  | { kind: "element"; id: string }
  | null;
type FormError = { field: string; text: string } | null;

const VISIBLE_LINE_ITEMS = 5;

export function unitSelector(key: string): string {
  return `[data-check-unit="${CSS.escape(key)}"]`;
}

export function focusFirstBlockingControl(ticket: Ticket): boolean {
  const [first] = blockingFields(ticket);
  if (!first) return false;
  const unit = checkUnits(first.document, ticket).find((item) => item.fields.includes(first.field));
  if (!unit) return false;
  const scope = document.querySelector(unitSelector(unit.key));
  const target =
    scope?.querySelector<HTMLElement>("form input") ??
    scope?.querySelector<HTMLElement>("[data-confirm]");
  if (!target) return false;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "nearest" });
  return true;
}

const dtId = (document: TicketDocument, name: string) => `doc-${document.id}-${name}-label`;
const reasonsId = (document: TicketDocument, name: string) => `doc-${document.id}-${name}-reasons`;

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
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!pendingFocus) return;
    const root = sectionRef.current;
    if (!root) return;
    const target =
      pendingFocus.kind === "unit"
        ? root.querySelector<HTMLElement>(
            `${unitSelector(pendingFocus.key)} ${pendingFocus.selector}`,
          )
        : root.ownerDocument.getElementById(pendingFocus.id);
    if (!target) return;
    target.focus();
    setPendingFocus(null);
  });

  if (ticket.documents.length === 0) return null;

  const working = ticket.status === "received" || ticket.status === "processing";
  const summary = summaryLine(ticket);
  const context = reasonContext(ticket, order);
  const budgetUntil = budgetReachedUntil(budget, now);

  const clearRowError = (key: string) =>
    setRowErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });

  const focusInUnit = (key: string, selector: string) =>
    setPendingFocus({ kind: "unit", key, selector });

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
    document: TicketDocument,
    values: FieldValues,
    which: "confirm" | "save",
  ) {
    if (busy) return;
    if (unit.mode === "change" && unchangedValues(document, values)) {
      setOpenForm(null);
      setFormError(null);
      focusInUnit(unit.key, "[data-change]");
      announce("Nothing changed.");
      return;
    }
    const reprocess = willReprocess(document, values);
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
    const run = () => void send(unit, document, values, which);
    if (reprocess) guardReprocess(run);
    else run();
  }

  async function send(
    unit: CheckUnit,
    document: TicketDocument,
    values: FieldValues,
    which: "confirm" | "save",
  ) {
    setBusy({ key: unit.key, which });
    const saved: SavedField[] = Object.entries(values).map(([name, raw]) => ({
      name,
      corrected: isCorrection(document, name, raw ?? ""),
    }));
    const result = await confirmDocumentFields({
      ticketId: ticket.id,
      documentId: document.id,
      fields: values,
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
        if (first) setPendingFocus({ kind: "element", id: dtId(document, first.name) });
        return;
      }
      const savedNames = new Set(saved.map((item) => item.name));
      const remaining = blockingFields(ticket).filter(
        (item) => !(item.document.id === document.id && savedNames.has(item.field.name)),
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
  }

  const controls = {
    openForm,
    busy,
    rowErrors,
    formError,
    budgetUntil,
    inboxHref: `/inbox${queue?.query ?? ""}`,
    onOpen: openCorrection,
    onCancel: closeCorrection,
    onSave: save,
    onReload: (unit: CheckUnit) => {
      clearRowError(unit.key);
      router.refresh();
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
              document={entry.document}
              ticket={ticket}
              context={context}
              limits={limits}
              working={working}
              controls={controls}
            />
          ) : (
            <div key={`unparsed-${entry.index}`} className="py-4">
              <Notice tone="danger" compact>
                This attachment could not be shown. The dashboard and the API disagree on its
                format.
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
    document: TicketDocument,
    values: FieldValues,
    which: "confirm" | "save",
  ) => void;
  onReload: (unit: CheckUnit) => void;
  onFormInput: () => void;
};

function DocumentBlock({
  document,
  ticket,
  context,
  limits,
  working,
  controls,
}: {
  document: TicketDocument;
  ticket: Ticket;
  context: ReasonContext;
  limits: AttachmentLimits | null;
  working: boolean;
  controls: Controls;
}) {
  const nameId = useId();
  const status = Object.hasOwn(DOCUMENT_STATUS, document.status)
    ? DOCUMENT_STATUS[document.status]
    : undefined;
  const explanation = statusExplanation(document, working, limits);
  const units = checkUnits(document, ticket);
  const checked = checkedFields(document);
  const reference = referenceFields(document);
  const missing = missingFieldNames(document);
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
          {document.filename ? (
            document.filename
          ) : (
            <span className="text-fg-tertiary">Unnamed file</span>
          )}
        </h3>
        {status ? (
          <Badge tone={status.tone} icon={status.icon}>
            {status.label}
          </Badge>
        ) : (
          <Tag className="font-mono">{document.status}</Tag>
        )}
      </div>
      <p className="text-small text-fg-secondary">
        <MetaItems
          items={documentMeta(document, formatBytes(document.size_bytes)).map((item) => ({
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

      {document.status === "extracted" ? (
        document.fields.length === 0 ? (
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
                    document={document}
                    context={context}
                    units={units}
                    readOnlyOutcome={readOnlyOutcome}
                    controls={controls}
                  />
                ))}
              </dl>
            ) : null}
            {reference.length > 0 ? <ReferenceList fields={reference} document={document} /> : null}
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
  document,
  context,
  units,
  readOnlyOutcome,
  controls,
}: {
  field: DocumentField;
  document: TicketDocument;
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
  const byLine = <ByLine field={field} document={document} />;
  const second =
    reasons.length > 0 || verdict.kind === "confirmed" || verdict.kind === "corrected" || unitHere;

  return (
    <div className={rowClasses} data-testid="field-row" data-field={field.name}>
      <dt
        id={dtId(document, field.name)}
        tabIndex={-1}
        className={cn(labelClasses, !label.known && "font-mono")}
      >
        {label.text}
      </dt>
      <dd className="col-span-2 row-start-2 min-w-0 @fields:col-span-1 @fields:col-start-2 @fields:row-start-1">
        <FieldValue field={field} document={document} />
      </dd>
      <dd className="col-start-2 row-start-1 justify-self-end @fields:col-start-3">
        <VerdictBadge field={field} />
      </dd>
      {second ? (
        <dd className="col-span-2 row-start-3 min-w-0 space-y-2 pt-1 @fields:col-start-2 @fields:row-start-2">
          {reasons.length > 0 ? (
            <ul
              id={reasonsId(document, field.name)}
              data-testid="field-reasons"
              className="space-y-1 text-small text-fg-secondary"
            >
              {reasons.map((reason) => (
                <li key={reason.code}>
                  <Copy parts={reasonCopy(reason, field, document, context)} />
                </li>
              ))}
            </ul>
          ) : null}
          {readOnlyOutcome && isUncheckedUnsure(field) ? (
            <p className="text-small text-fg-tertiary">Not checked by a person.</p>
          ) : null}
          {verdict.kind === "confirmed" || verdict.kind === "corrected" ? byLine : null}
          {unitHere ? (
            <UnitControls unit={unitHere} document={document} controls={controls} />
          ) : null}
        </dd>
      ) : null}
    </div>
  );
}

function FieldValue({ field, document }: { field: DocumentField; document: TicketDocument }) {
  const view = valueView(field.name, field.confirmed_value ?? field.value, document);
  const source = sourceView(field, document);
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

function ByLine({ field, document }: { field: DocumentField; document: TicketDocument }) {
  if (field.confirmed_value === null || !field.confirmed_by || !field.confirmed_at) return null;
  const corrected = field.confirmed_value !== field.value;
  const read = valueView(field.name, field.value, document);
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
  document,
  controls,
}: {
  unit: CheckUnit;
  document: TicketDocument;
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
  const confirmReprocesses = unit.mode === "check" && willReprocess(document, confirmValues);
  const orderNumberReprocess =
    unit.kind === "single" && first?.name === "order_number" && first.will_reprocess;
  const label = unitLabel(unit);
  const describedBy = unit.fields
    .filter((field) => field.reasons.length > 0)
    .map((field) => reasonsId(document, field.name))
    .join(" ");

  return (
    <div data-check-unit={unit.key} data-testid="check-unit" className="space-y-2">
      {unit.kind === "pair" && unit.mode === "check" ? (
        <p className="text-small text-fg-secondary">Total and currency are checked together.</p>
      ) : null}
      {anyway ? (
        <div className="space-y-1 text-attention-fg text-small">
          <p>
            This order belongs to another customer. Confirming only records that the number was read
            correctly: the agent still keeps this order out of the reply, and the ticket keeps its
            security reason.
          </p>
          {confirmReprocesses ? (
            <p>
              The total, currency and date then can&rsquo;t be checked against an order, so you
              confirm them yourself.
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {unit.mode === "check" ? (
          <>
            <Button
              size="sm"
              data-confirm=""
              loading={busy === "confirm"}
              aria-label={confirmAccessibleName(unit, document, anyway)}
              aria-describedby={describedBy || undefined}
              onClick={() => controls.onSave(unit, document, confirmValues, "confirm")}
            >
              {unit.kind === "pair"
                ? "Confirm total and currency"
                : anyway
                  ? "Confirm anyway"
                  : "Confirm"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              data-opener=""
              icon={<PencilSimple size={16} aria-hidden="true" />}
              aria-label={`Correct ${label}`}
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
      {unit.mode === "check" && orderNumberReprocess ? (
        <p className="text-small text-fg-secondary">
          Confirming looks up this order and has the agent write a new draft.
        </p>
      ) : null}
      {open ? (
        <CorrectionForm
          id={formId}
          unit={unit}
          busy={busy === "save"}
          apiError={controls.formError}
          orderNumberReprocess={orderNumberReprocess}
          onInput={controls.onFormInput}
          onCancel={() => controls.onCancel(unit)}
          onSubmit={(values) => controls.onSave(unit, document, values, "save")}
        />
      ) : null}
      {error ? <RowError view={error} unit={unit} controls={controls} /> : null}
    </div>
  );
}

function RowError({
  view,
  unit,
  controls,
}: {
  view: ConfirmErrorView;
  unit: CheckUnit;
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
          icon={<ArrowClockwise size={16} aria-hidden="true" />}
          onClick={() => controls.onReload(unit)}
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

function CorrectionForm({
  id,
  unit,
  busy,
  apiError,
  orderNumberReprocess,
  onInput,
  onCancel,
  onSubmit,
}: {
  id: string;
  unit: CheckUnit;
  busy: boolean;
  apiError: FormError;
  orderNumberReprocess: boolean;
  onInput: () => void;
  onCancel: () => void;
  onSubmit: (values: FieldValues) => void;
}) {
  const baseId = useId();
  const reprocessId = `${baseId}-reprocess`;
  const pairNoteId = `${baseId}-pair-note`;
  const names = unit.fields.map((field) => field.name).filter(isUsedField);
  const [values, setValues] = useState<FieldValues>(() =>
    Object.fromEntries(unit.fields.map((field) => [field.name, inputValue(field)])),
  );
  const [errors, setErrors] = useState<Partial<Record<UsedField, string>>>({});
  const attempted = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const inputId = useCallback((name: string) => `${baseId}-${name}`, [baseId]);

  useEffect(() => {
    const input = formRef.current?.querySelector<HTMLInputElement>("input");
    input?.focus();
    input?.select();
  }, []);

  useEffect(() => {
    if (!apiError || !isUsedField(apiError.field)) return;
    setErrors((current) => ({ ...current, [apiError.field]: apiError.text }));
    const target = inputId(apiError.field);
    window.requestAnimationFrame(() => window.document.getElementById(target)?.focus());
  }, [apiError, inputId]);

  function validate(): Partial<Record<UsedField, string>> {
    const next: Partial<Record<UsedField, string>> = {};
    for (const name of names) {
      const message = fieldInputError(name, values[name] ?? "");
      if (message) next[name] = message;
    }
    return next;
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    attempted.current = true;
    const next = validate();
    setErrors(next);
    const firstInvalid = names.find((name) => next[name]);
    if (firstInvalid) {
      window.document.getElementById(inputId(firstInvalid))?.focus();
      return;
    }
    onSubmit(Object.fromEntries(names.map((name) => [name, (values[name] ?? "").trim()])));
  }

  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
      return;
    }
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      submit();
    }
  }

  function update(name: UsedField, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
    onInput();
    if (errors[name] && !fieldInputError(name, value))
      setErrors((current) => ({ ...current, [name]: undefined }));
  }

  function recheck(name: UsedField) {
    if (!attempted.current) return;
    setErrors((current) => ({
      ...current,
      [name]: fieldInputError(name, values[name] ?? "") ?? undefined,
    }));
  }

  const reprocessText = orderNumberReprocess
    ? "Saving reprocesses the ticket: the agent looks up the order and writes a new draft."
    : "If you change a value, saving reprocesses the ticket: the agent checks it again and writes a new draft.";

  const inputs = names.map((name) => (
    <CorrectionInput
      key={name}
      id={inputId(name)}
      name={name}
      value={values[name] ?? ""}
      error={errors[name] ?? null}
      showLabel={unit.kind === "pair"}
      extraDescribedBy={unit.kind === "pair" ? pairNoteId : undefined}
      onChange={(value) => update(name, value)}
      onBlur={() => recheck(name)}
      className="min-w-0 flex-1"
      inputClassName={name === "currency" && unit.kind === "pair" ? "@fields:w-24" : undefined}
    />
  ));

  return (
    <form
      id={id}
      ref={formRef}
      noValidate
      onSubmit={submit}
      onKeyDown={onKeyDown}
      aria-describedby={reprocessId}
      aria-label={
        unit.kind === "pair" ? undefined : FIELD_INPUT[names[0] ?? "order_number"].formLabel
      }
      data-testid="correction-form"
      className="max-w-auth space-y-2 pt-1"
    >
      {unit.kind === "pair" ? (
        <fieldset className="space-y-2">
          <legend className="font-medium text-body text-fg">Correct total and currency</legend>
          <div className="flex flex-col gap-2 @fields:flex-row @fields:items-start">{inputs}</div>
          <p id={pairNoteId} className="text-small text-fg-secondary">
            Saving records both values. A value you leave as it is counts as confirmed.
          </p>
        </fieldset>
      ) : (
        inputs
      )}
      <p id={reprocessId} className="text-small text-fg-secondary">
        {reprocessText}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" loading={busy}>
          Save correction
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

const INPUT_PROPS: Record<UsedField, Record<string, string | number | boolean>> = {
  order_number: {
    type: "text",
    autoComplete: "off",
    spellCheck: false,
    maxLength: 16,
    className: "font-mono",
  },
  total_amount: { type: "text", inputMode: "decimal", autoComplete: "off", maxLength: 13 },
  currency: {
    type: "text",
    autoComplete: "off",
    autoCapitalize: "characters",
    spellCheck: false,
    maxLength: 3,
  },
  document_date: { type: "date" },
};

const SHORT_LABEL: Record<UsedField, string> = {
  order_number: "Order number",
  total_amount: "Total",
  currency: "Currency",
  document_date: "Document date",
};

function CorrectionInput({
  id,
  name,
  value,
  error,
  showLabel,
  extraDescribedBy,
  onChange,
  onBlur,
  className,
  inputClassName,
}: {
  id: string;
  name: UsedField;
  value: string;
  error: string | null;
  showLabel: boolean;
  extraDescribedBy?: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  className?: string;
  inputClassName?: string;
}) {
  const helperId = `${id}-helper`;
  const errorId = `${id}-error`;
  const { className: inputClass, ...props } = INPUT_PROPS[name];
  const describedBy = [error ? errorId : null, helperId, extraDescribedBy]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={cn("space-y-1.5", className)}>
      <label
        htmlFor={id}
        className={cn("block text-fg", showLabel ? "text-small" : "font-medium text-body")}
      >
        {showLabel ? SHORT_LABEL[name] : FIELD_INPUT[name].formLabel}
      </label>
      <p id={helperId} className="text-pretty text-small text-fg-secondary">
        {FIELD_INPUT[name].helper}
      </p>
      <TextInput
        {...props}
        id={id}
        name={name}
        value={value}
        className={cn(typeof inputClass === "string" && inputClass, inputClassName)}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      />
      {error ? <FieldError id={errorId}>{error}</FieldError> : null}
    </div>
  );
}

function ReferenceList({
  fields,
  document,
}: {
  fields: DocumentField[];
  document: TicketDocument;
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
                  <LineItems items={field.line_items} document={document} />
                ) : (
                  <FieldValue field={field} document={document} />
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function LineItems({
  items,
  document,
}: {
  items: NonNullable<DocumentField["line_items"]>;
  document: TicketDocument;
}) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const shown = expanded ? items : items.slice(0, VISIBLE_LINE_ITEMS);
  const hidden = items.length - VISIBLE_LINE_ITEMS;
  return (
    <div className="space-y-1">
      <ul id={listId} data-testid="line-items" className="space-y-1 text-body text-fg">
        {shown.map((item, index) => {
          const amount = lineItemAmount(item, document);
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

function CheckHistory({ ticket, order }: { ticket: Ticket; order: OrderSnapshot | null }) {
  return (
    <div data-testid="check-history" className="border-line border-t pt-3">
      <Disclosure
        summary="Check history"
        meta={plural(ticket.history.length, "check")}
        buttonClassName="font-medium text-body text-fg"
      >
        <ol className="space-y-2 text-small text-fg">
          {ticket.history.map((event) => (
            <li key={event.id}>
              <p className="wrap-anywhere">
                <Copy parts={historyCopy(event, { documents: ticket.documents }, order)} />
              </p>
              <LocalTime iso={event.created_at} className="block text-caption text-fg-tertiary" />
            </li>
          ))}
        </ol>
      </Disclosure>
    </div>
  );
}

function Copy({ parts }: { parts: CopyPart[] }): ReactNode {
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
