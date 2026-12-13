import { formatDay, formatMoney, formatNumber, plural } from "./format";
import { knownLabel, type StateIconName, TICKET_STATUS, type Tone } from "./labels";
import type {
  AttachmentLimits,
  DocumentField,
  DocumentLineItem,
  FieldReason,
  OrderSnapshot,
  Ticket,
  TicketDocument,
  TicketEvent,
  TicketStatus,
  UsedField,
} from "./schemas";

export type CopyPart = string | { date: string; text: string } | { code: string };

export function copyText(parts: CopyPart[]): string {
  return parts
    .map((part) => (typeof part === "string" ? part : "date" in part ? part.text : part.code))
    .join("");
}

export const FIELD_LABEL: Record<string, string> = {
  order_number: "Order number",
  total_amount: "Total",
  currency: "Currency",
  document_date: "Document date",
  seller_name: "Seller",
  line_items: "Line items",
};

export const CHECKED_ORDER: readonly string[] = [
  "order_number",
  "total_amount",
  "currency",
  "document_date",
];
export const NOT_CHECKED_ORDER: readonly string[] = ["seller_name", "line_items"];
const KNOWN_ORDER = [...CHECKED_ORDER, ...NOT_CHECKED_ORDER];

export function fieldLabel(name: string) {
  return knownLabel(FIELD_LABEL, name);
}

export function lowerLabel(name: string): string {
  const label = fieldLabel(name);
  return label.known ? label.text.toLowerCase() : label.text;
}

function fieldRank(name: string): number {
  const index = KNOWN_ORDER.indexOf(name);
  return index === -1 ? KNOWN_ORDER.length : index;
}

export function sortedFields(fields: DocumentField[]): DocumentField[] {
  return [...fields].sort((a, b) => fieldRank(a.name) - fieldRank(b.name));
}

export function checkedFields(attachment: TicketDocument): DocumentField[] {
  return sortedFields(attachment.fields.filter((field) => field.used));
}

export function referenceFields(attachment: TicketDocument): DocumentField[] {
  return sortedFields(attachment.fields.filter((field) => !field.used)).filter(
    (field) => field.name !== "line_items" || (field.line_items?.length ?? 0) > 0,
  );
}

export function missingFieldNames(attachment: TicketDocument): string[] {
  const present = new Set(attachment.fields.map((field) => field.name));
  return KNOWN_ORDER.filter((name) => !present.has(name)).map((name) => FIELD_LABEL[name] ?? name);
}

export function documentsOf(ticket: Pick<Ticket, "documents">): TicketDocument[] {
  return ticket.documents
    .flatMap((entry) => (entry.ok ? [entry.document] : []))
    .sort((a, b) => a.position - b.position);
}

export function fieldByName(attachment: TicketDocument, name: string): DocumentField | undefined {
  return attachment.fields.find((field) => field.name === name);
}

export function currentValue(field: DocumentField): string {
  return field.confirmed_value ?? field.value;
}

const ISO_CURRENCIES = supportedCurrencies();

function supportedCurrencies(): Set<string> | null {
  try {
    return new Set(Intl.supportedValuesOf("currency"));
  } catch {
    return null;
  }
}

export function isIsoCurrency(code: string | null | undefined): code is string {
  if (!code || !/^[A-Z]{3}$/.test(code)) return false;
  return ISO_CURRENCIES ? ISO_CURRENCIES.has(code) : true;
}

function threeLetters(code: string | null | undefined): code is string {
  return !!code && /^[A-Za-z]{3}$/.test(code);
}

const AMOUNT = /^\d+(?:\.\d+)?$/;

export function plainAmount(value: string): string {
  const number = Number.parseFloat(value);
  return Number.isFinite(number) ? number.toFixed(2) : value;
}

export function moneyOr(amount: string, currency: string | null, missing: string): string {
  if (!AMOUNT.test(amount)) return amount;
  if (currency && threeLetters(currency)) return formatMoney(amount, currency.toUpperCase());
  return `${plainAmount(amount)} ${missing}`;
}

export function documentCurrency(attachment: TicketDocument): string | null {
  const field = fieldByName(attachment, "currency");
  if (!field) return null;
  const value = currentValue(field);
  return threeLetters(value) ? value.toUpperCase() : null;
}

export type ValueView =
  | { kind: "order"; text: string }
  | { kind: "money"; text: string }
  | { kind: "date"; text: string; iso: string }
  | { kind: "text"; text: string };

export function valueView(name: string, value: string, attachment: TicketDocument): ValueView {
  switch (name) {
    case "order_number":
      return { kind: "order", text: `#${value}` };
    case "total_amount": {
      const currency = fieldByName(attachment, "currency");
      const code = currency ? currentValue(currency) : null;
      if (isIsoCurrency(code) && AMOUNT.test(value))
        return { kind: "money", text: formatMoney(value, code) };
      return { kind: "money", text: `${plainAmount(value)} (no currency read)` };
    }
    case "document_date":
      return isIsoDate(value)
        ? { kind: "date", text: formatDay(value), iso: value }
        : { kind: "text", text: value };
    default:
      return { kind: "text", text: value };
  }
}

export function valueText(name: string, value: string, attachment: TicketDocument): string {
  return valueView(name, value, attachment).text;
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function lineItemText(item: DocumentLineItem): string {
  return item.quantity === null
    ? item.description
    : `${formatNumber(item.quantity)} × ${item.description}`;
}

export function lineItemAmount(item: DocumentLineItem, attachment: TicketDocument): string | null {
  if (item.amount === null) return null;
  return valueText("total_amount", item.amount, attachment);
}

export type SourceView = { text: string; raw: boolean };

export function sourceView(field: DocumentField, attachment: TicketDocument): SourceView {
  switch (field.source) {
    case "text_layer":
      return { text: field.page ? `Text, page ${field.page}` : "Text", raw: false };
    case "vision":
      return {
        text:
          field.page && attachment.detected_type === "pdf" ? `Image, page ${field.page}` : "Image",
        raw: false,
      };
    case "model":
      return { text: "From the AI only, not found in the document's text", raw: false };
    default:
      return { text: field.source, raw: true };
  }
}

export type VerdictView =
  | { kind: "sure" | "needs_checking" | "confirmed" | "corrected" }
  | { kind: "other"; text: string };

export function verdictView(field: DocumentField): VerdictView {
  if (field.confirmed_value !== null)
    return { kind: field.confirmed_value === field.value ? "confirmed" : "corrected" };
  if (field.verdict === "sure") return { kind: "sure" };
  if (field.verdict === "unsure") return { kind: "needs_checking" };
  if (field.verdict === "not_checked") return { kind: "other", text: "Not checked" };
  return { kind: "other", text: field.verdict };
}

export const VERDICT_BADGE: Record<
  "sure" | "needs_checking" | "confirmed" | "corrected",
  { label: string; tone: Tone; icon: StateIconName }
> = {
  sure: { label: "Checks passed", tone: "success", icon: "SealCheck" },
  needs_checking: { label: "Needs checking", tone: "attention", icon: "Warning" },
  confirmed: { label: "Confirmed", tone: "success", icon: "UserCheck" },
  corrected: { label: "Corrected", tone: "success", icon: "PencilSimple" },
};

export function isUncheckedUnsure(field: DocumentField): boolean {
  return field.used && field.verdict === "unsure" && field.confirmed_value === null;
}

const REASON_ORDER: readonly string[] = [
  "order_email_mismatch",
  "conflicts_with_email",
  "order_not_found",
  "amount_mismatch",
  "currency_mismatch",
  "currency_missing",
  "date_out_of_range",
  "invalid_format",
  "read_by_vision_only",
  "not_in_document_text",
  "order_unknown",
];

function reasonRank(code: string): number {
  const index = REASON_ORDER.indexOf(code);
  return index === -1 ? REASON_ORDER.length : index;
}

export function reasonKey(reason: FieldReason): string {
  return `${reason.code}:${reason.expected ?? ""}`;
}

export function sortedReasons(reasons: FieldReason[]): FieldReason[] {
  const unique = new Map(reasons.map((reason) => [reasonKey(reason), reason]));
  return [...unique.values()].sort((a, b) => reasonRank(a.code) - reasonRank(b.code));
}

export type ReasonContext = {
  orderCurrency: string | null;
  anotherCustomerOrder: boolean;
};

export function reasonContext(
  ticket: Pick<Ticket, "documents">,
  order: Pick<OrderSnapshot, "currency"> | null,
): ReasonContext {
  return {
    orderCurrency: order?.currency ?? null,
    anotherCustomerOrder: documentsOf(ticket).some((attachment) => {
      const field = fieldByName(attachment, "order_number");
      return (
        !!field &&
        field.confirmed_value !== null &&
        field.reasons.some((reason) => reason.code === "order_email_mismatch")
      );
    }),
  };
}

const INVALID_FORMAT: Record<string, string> = {
  order_number: "Does not look like an order number of this store.",
  total_amount: "Is not an amount with two decimal places.",
  document_date: "Is not a valid date.",
};

function expectedMoney(
  amount: string,
  field: DocumentField,
  attachment: TicketDocument,
  context: ReasonContext,
): string {
  const fromReason = field.reasons.find(
    (reason) =>
      (reason.code === "currency_mismatch" || reason.code === "currency_missing") &&
      threeLetters(reason.expected),
  )?.expected;
  const currency = context.orderCurrency ?? fromReason ?? documentCurrency(attachment);
  return moneyOr(amount, currency, "(currency not known)");
}

function dateRange(expected: string | null): [string, string] | null {
  const [start, end, ...rest] = (expected ?? "").split("/");
  if (rest.length > 0 || !start || !end || !isIsoDate(start) || !isIsoDate(end)) return null;
  return [start, end];
}

export function reasonCopy(
  reason: FieldReason,
  field: DocumentField,
  attachment: TicketDocument,
  context: ReasonContext,
): CopyPart[] {
  const expected = reason.expected;
  switch (reason.code) {
    case "order_email_mismatch":
      return ["This order belongs to a different email address than the sender's."];
    case "conflicts_with_email":
      return expected && /^\d+$/.test(expected)
        ? [`The email names a different order number, #${expected}.`]
        : ["The email names a different order number."];
    case "order_not_found":
      return ["No order with this number exists."];
    case "amount_mismatch":
      return expected && AMOUNT.test(expected)
        ? [
            `Does not match the order total of ${expectedMoney(expected, field, attachment, context)}.`,
          ]
        : ["Does not match the order total."];
    case "currency_mismatch": {
      const known = threeLetters(expected) ? expected.toUpperCase() : null;
      if (field.name === "currency")
        return [
          known
            ? `Does not match the order's currency, ${known}.`
            : "Does not match the order's currency.",
        ];
      return [
        known
          ? `Is in a different currency from the order, which is in ${known}.`
          : "Is in a different currency from the order.",
      ];
    }
    case "currency_missing":
      return threeLetters(expected)
        ? [`No currency was read from the document; the order is in ${expected.toUpperCase()}.`]
        : ["No currency was read from the document."];
    case "date_out_of_range": {
      const range = dateRange(expected);
      if (!range) return ["Is before the order date or more than 120 days after it."];
      const [start, end] = range;
      return [
        "Is outside the expected dates: ",
        { date: start, text: formatDay(start) },
        " (the order date) to ",
        { date: end, text: formatDay(end) },
        ".",
      ];
    }
    case "invalid_format":
      return [INVALID_FORMAT[field.name] ?? "Is not in the expected format."];
    case "read_by_vision_only":
      return [
        "Read from an image only, and the email does not state it, so there is no second source to compare it with.",
      ];
    case "not_in_document_text":
      return [
        "The AI gave this number, but it is not in the document's text, and the email does not state it.",
      ];
    case "order_unknown":
      return [
        context.anotherCustomerOrder
          ? "Can't be checked: the order belongs to another customer, so it is not compared."
          : "Can't be checked: no order is known for this ticket to compare it with.",
      ];
    default:
      return ["Did not pass a check: ", { code: reason.code }];
  }
}

export type BlockingField = { document: TicketDocument; field: DocumentField };

export function blockingFields(ticket: Pick<Ticket, "documents">): BlockingField[] {
  return documentsOf(ticket).flatMap((attachment) =>
    sortedFields(attachment.fields)
      .filter((field) => field.blocks_approval)
      .map((field) => ({ document: attachment, field })),
  );
}

export function isInteractive(status: TicketStatus): boolean {
  return status === "awaiting_approval";
}

export type CheckUnit = {
  key: string;
  kind: "single" | "pair";
  mode: "check" | "change";
  fields: DocumentField[];
};

export function checkUnits(
  attachment: TicketDocument,
  ticket: Pick<Ticket, "status">,
): CheckUnit[] {
  if (!isInteractive(ticket.status) || attachment.status !== "extracted") return [];
  const actionable = (field: DocumentField | undefined) =>
    !!field && field.used && field.blocks_approval;
  const changeable = (field: DocumentField | undefined) =>
    !!field && field.used && field.confirmed_value !== null;
  const total = fieldByName(attachment, "total_amount");
  const currency = fieldByName(attachment, "currency");
  const pairMode =
    total && currency
      ? actionable(total) && actionable(currency)
        ? "check"
        : changeable(total) && changeable(currency)
          ? "change"
          : null
      : null;
  const units: CheckUnit[] = [];
  for (const field of checkedFields(attachment)) {
    if (pairMode && total && currency && (field === total || field === currency)) {
      if (field === total)
        units.push({
          key: `${attachment.id}:pair`,
          kind: "pair",
          mode: pairMode,
          fields: [total, currency],
        });
      continue;
    }
    if (actionable(field))
      units.push({
        key: `${attachment.id}:${field.name}`,
        kind: "single",
        mode: "check",
        fields: [field],
      });
    else if (changeable(field))
      units.push({
        key: `${attachment.id}:${field.name}`,
        kind: "single",
        mode: "change",
        fields: [field],
      });
  }
  return units;
}

export function normalizeValue(name: string, raw: string): string | null {
  const value = raw.trim();
  switch (name) {
    case "order_number":
      return /^#?\s*(\d{3,10})$/.exec(value)?.[1] ?? null;
    case "total_amount": {
      const match = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(value);
      if (!match) return null;
      const [, whole = "0", fraction = ""] = match;
      return `${BigInt(whole).toString()}.${fraction.padEnd(2, "0")}`;
    }
    case "currency":
      return /^[A-Za-z]{3}$/.test(value) ? value.toUpperCase() : null;
    case "document_date":
      return isIsoDate(value) ? value : null;
    default:
      return value || null;
  }
}

export type FieldValues = Partial<Record<UsedField, string>>;

export function willReprocess(attachment: TicketDocument, values: FieldValues): boolean {
  return Object.entries(values).some(([name, raw]) => {
    const field = fieldByName(attachment, name);
    if (!field || raw === undefined) return false;
    const sent = normalizeValue(name, raw);
    if (sent === null) return false;
    if (sent !== currentValue(field)) return true;
    return field.will_reprocess;
  });
}

export function unchangedValues(attachment: TicketDocument, values: FieldValues): boolean {
  return Object.entries(values).every(([name, raw]) => {
    const field = fieldByName(attachment, name);
    return !!field && raw !== undefined && normalizeValue(name, raw) === currentValue(field);
  });
}

export function isCorrection(attachment: TicketDocument, name: string, raw: string): boolean {
  const field = fieldByName(attachment, name);
  return !!field && normalizeValue(name, raw) !== field.value;
}

export type FieldInputMeta = {
  helper: string;
  empty: string;
  invalid: string;
  formLabel: string;
};

export const FIELD_INPUT: Record<UsedField, FieldInputMeta> = {
  order_number: {
    formLabel: "Correct order number",
    helper: "As on the document, for example #1042: 3 to 10 digits, with or without #.",
    empty: "Enter the order number, or cancel the correction.",
    invalid: "Enter an order number like #1042: 3 to 10 digits, with or without #.",
  },
  total_amount: {
    formLabel: "Correct total",
    helper: "As on the document, for example 84.00, without a currency sign.",
    empty: "Enter the total, or cancel the correction.",
    invalid:
      "Enter an amount like 84.00: digits, then a dot or comma and up to two decimals, without a currency sign.",
  },
  currency: {
    formLabel: "Correct currency",
    helper: "Three-letter code, for example EUR.",
    empty: "Enter the currency code, or cancel the correction.",
    invalid: "Enter a three-letter currency code such as EUR, GBP or USD.",
  },
  document_date: {
    formLabel: "Correct document date",
    helper: "The date printed on the document.",
    empty: "Enter the date, or cancel the correction.",
    invalid: "Enter the date, or cancel the correction.",
  },
};

export function isUsedField(name: string): name is UsedField {
  return Object.hasOwn(FIELD_INPUT, name);
}

export function fieldInputError(name: UsedField, raw: string): string | null {
  if (!raw.trim()) return FIELD_INPUT[name].empty;
  return normalizeValue(name, raw) === null ? FIELD_INPUT[name].invalid : null;
}

export function savedSentence(saved: { name: string; corrected: boolean }[]): string {
  const verb = (corrected: boolean) => (corrected ? "corrected" : "confirmed");
  const [first, second] = saved;
  if (!first) return "";
  const head = fieldLabel(first.name).text;
  if (!second) return `${head} ${verb(first.corrected)}.`;
  const tail = lowerLabel(second.name);
  if (first.corrected === second.corrected) return `${head} and ${tail} ${verb(first.corrected)}.`;
  return `${head} ${verb(first.corrected)} and ${tail} ${verb(second.corrected)}.`;
}

export function remainingSentence(remaining: number): string {
  if (remaining === 0) return "All document fields are checked. You can now approve the reply.";
  return remaining === 1
    ? "1 document field still needs checking."
    : `${formatNumber(remaining)} document fields still need checking.`;
}

export function confirmedOrderNumberOnly(saved: { name: string; corrected: boolean }[]): boolean {
  return saved.length === 1 && saved[0]?.name === "order_number" && !saved[0].corrected;
}

export function reprocessingSentence(saved: { name: string; corrected: boolean }[]): string {
  if (confirmedOrderNumberOnly(saved))
    return "Order number confirmed. The ticket is being processed again to look up this order.";
  return `${savedSentence(saved)} The ticket is being processed again with the new values.`;
}

export function reprocessNotice(saved: { name: string; corrected: boolean }[]): string {
  const corrected = saved.filter((item) => item.corrected).map((item) => lowerLabel(item.name));
  if (corrected.length === 0 && saved.some((item) => item.name === "order_number"))
    return "The agent is processing this ticket again with the order number you confirmed: looking up the order and writing a new draft. This usually takes a few seconds.";
  const labels = (
    corrected.length > 0 ? corrected : saved.map((item) => lowerLabel(item.name))
  ).join(" and ");
  return `The agent is processing this ticket again with your correction to ${labels}: checking the values and writing a new draft. This usually takes a few seconds.`;
}

export const WORKING_WITH_ATTACHMENTS =
  "The agent is working on this ticket: reading its attachments, classifying it, looking up the order and drafting a reply with cited policies. This usually takes a few seconds.";

const UNREADABLE = new Set(["failed", "unsupported", "too_large"]);

export type SummaryLine = { tone: "attention" | "info" | "plain"; text: string };

export function summaryLine(ticket: Pick<Ticket, "status" | "documents" | "history">): SummaryLine {
  const documents = documentsOf(ticket);
  const count = ticket.documents.length;
  const unreadable = documents.filter((attachment) => UNREADABLE.has(attachment.status)).length;
  const tail = unreadable > 0 ? ` ${formatNumber(unreadable)} could not be read.` : "";
  const attachments = plural(count, "attachment");
  const working = ticket.status === "received" || ticket.status === "processing";
  const blocking = blockingFields(ticket).length;
  if (ticket.status === "awaiting_approval" && blocking > 0) {
    const text =
      blocking === 1
        ? "1 field needs checking before you can approve."
        : `${formatNumber(blocking)} fields need checking before you can approve.`;
    return { tone: "attention", text: `${text}${tail}` };
  }
  if (working && ticket.history.length > 0)
    return {
      tone: "info",
      text: `Processing again with the values you checked. The checks and the draft are updated when it finishes.${tail}`,
    };
  if (working)
    return {
      tone: "plain",
      text: `${attachments}. Fields can be checked once the agent has finished.${tail}`,
    };
  const unchecked = documents.flatMap((attachment) =>
    attachment.fields.filter(isUncheckedUnsure),
  ).length;
  if (ticket.status !== "awaiting_approval" && unchecked > 0) {
    const text =
      unchecked === 1
        ? "1 field was not checked by a person."
        : `${formatNumber(unchecked)} fields were not checked by a person.`;
    return { tone: "plain", text: `${text}${tail}` };
  }
  return { tone: "plain", text: `${attachments}. Nothing needs checking.${tail}` };
}

export const DOCUMENT_TYPE_LABEL: Record<string, string> = {
  invoice: "Invoice",
  receipt: "Receipt",
  return_label: "Return label",
  photo: "Photo",
  other: "Other document",
};

export const DETECTED_TYPE_LABEL: Record<string, string> = {
  pdf: "PDF",
  png: "PNG image",
  jpeg: "JPEG image",
  unknown: "Unknown file type",
};

export const METHOD_LABEL: Record<string, string> = {
  text_layer: "Read from its text",
  vision: "Read from an image",
  mixed: "Read from its text and page images",
};

export type MetaPart = { text: string; mono?: boolean };

export function documentMeta(attachment: TicketDocument, sizeText: string): MetaPart[] {
  const items: MetaPart[] = [];
  const add = (labels: Record<string, string>, value: string | null) => {
    if (value === null) return;
    const label = knownLabel(labels, value);
    items.push({ text: label.text, mono: !label.known });
  };
  add(DOCUMENT_TYPE_LABEL, attachment.document_type);
  add(DETECTED_TYPE_LABEL, attachment.detected_type);
  if (attachment.detected_type === "pdf" && attachment.pages !== null)
    items.push({ text: plural(attachment.pages, "page") });
  items.push({ text: sizeText });
  add(METHOD_LABEL, attachment.method);
  return items;
}

export const DOCUMENT_STATUS: Record<string, { label: string; tone: Tone; icon: StateIconName }> = {
  pending: { label: "Not read yet", tone: "neutral", icon: "Clock" },
  extracted: { label: "Read", tone: "success", icon: "CheckCircle" },
  failed: { label: "Reading failed", tone: "danger", icon: "WarningOctagon" },
  unsupported: { label: "Not supported", tone: "attention", icon: "Warning" },
  too_large: { label: "Too large", tone: "attention", icon: "Warning" },
};

export const ERROR_CAUSE: Record<string, string> = {
  unreadable_file: "The file could not be opened. It may be damaged or protected with a password.",
  invalid_output:
    "The AI's answer for this file did not have the expected form, so it was discarded.",
  model_error: "The AI model could not be reached while reading this file.",
  no_fields_read:
    "It looks like an invoice, receipt or return label, but no order number, date, total or currency could be read from it.",
  vision_unavailable: "It needs an image-reading AI model, and none is set up.",
  file_missing: "The file was no longer stored when the agent tried to read it.",
};

const CHECK_ORIGINAL = "Check the original file yourself.";

export function tooLargeSentence(
  attachment: TicketDocument,
  limits: Pick<AttachmentLimits, "max_pdf_pages" | "max_image_pixels"> | null,
): string {
  const megapixels = limits ? formatNumber(Math.round(limits.max_image_pixels / 1_000_000)) : null;
  if (attachment.detected_type === "pdf" && attachment.pages !== null) {
    return limits
      ? `This PDF has ${formatNumber(attachment.pages)} pages; only PDFs of up to ${formatNumber(limits.max_pdf_pages)} pages are read. ${CHECK_ORIGINAL}`
      : `This PDF has ${formatNumber(attachment.pages)} pages, more than the agent reads. ${CHECK_ORIGINAL}`;
  }
  if (attachment.detected_type === "png" || attachment.detected_type === "jpeg") {
    return megapixels
      ? `This image is over ${megapixels} megapixels, so it was not read. ${CHECK_ORIGINAL}`
      : `This image is larger than the agent reads. ${CHECK_ORIGINAL}`;
  }
  return limits
    ? `This file is over the reading limits (${formatNumber(limits.max_pdf_pages)} pages or ${megapixels} megapixels), so it was not read. ${CHECK_ORIGINAL}`
    : `This file is over the reading limits. ${CHECK_ORIGINAL}`;
}

export type StatusExplanation = { cause: CopyPart[] | null; text: string } | null;

export function statusExplanation(
  attachment: TicketDocument,
  working: boolean,
  limits: Pick<AttachmentLimits, "max_pdf_pages" | "max_image_pixels"> | null,
): StatusExplanation {
  switch (attachment.status) {
    case "pending":
      return {
        cause: null,
        text: working
          ? "It is read before the agent drafts a reply."
          : "It was not read, so nothing from it was used.",
      };
    case "failed": {
      const error = attachment.error_type;
      const cause: CopyPart[] | null =
        error === null
          ? null
          : Object.hasOwn(ERROR_CAUSE, error)
            ? [ERROR_CAUSE[error] as string]
            : ["Error: ", { code: error }];
      return { cause, text: `Nothing from this attachment was used. ${CHECK_ORIGINAL}` };
    }
    case "unsupported":
      return {
        cause: null,
        text: `Only PDF, PNG and JPEG files are read, so this file was stored but never opened. ${CHECK_ORIGINAL}`,
      };
    case "too_large":
      return { cause: null, text: tooLargeSentence(attachment, limits) };
    default:
      return null;
  }
}

export function historyCopy(
  event: TicketEvent,
  ticket: Pick<Ticket, "documents">,
  order: Pick<OrderSnapshot, "currency"> | null,
): CopyPart[] {
  const attachment = documentsOf(ticket).find((item) => item.id === event.document_id) ?? null;
  const file = attachment ? attachment.filename || "Unnamed file" : "an attachment";
  const label = fieldLabel(event.field);
  const name: CopyPart = label.known ? label.text.toLowerCase() : { code: event.field };
  const value = (raw: string): CopyPart => historyValue(event.field, raw, attachment, order);
  if (event.kind === "document_field_confirmed")
    return [`${event.actor} confirmed `, name, " ", value(event.value), ` on ${file}.`];
  if (event.kind === "document_field_corrected")
    return [
      `${event.actor} corrected `,
      name,
      ` on ${file} from `,
      value(event.previous_value),
      " to ",
      value(event.value),
      ".",
    ];
  return [`${event.actor} checked `, name, ` on ${file}.`];
}

function historyValue(
  field: string,
  raw: string,
  attachment: TicketDocument | null,
  order: Pick<OrderSnapshot, "currency"> | null,
): CopyPart {
  if (field === "order_number") return `#${raw}`;
  if (field === "document_date") return isIsoDate(raw) ? { date: raw, text: formatDay(raw) } : raw;
  if (field === "total_amount") {
    const currency = (attachment ? documentCurrency(attachment) : null) ?? order?.currency ?? null;
    return moneyOr(raw, currency, "(currency not known)");
  }
  return raw;
}

export function foundThroughLine(
  ticket: Pick<Ticket, "documents" | "found_by_document">,
  order: Pick<OrderSnapshot, "name" | "order_number"> | null,
): string | null {
  if (!ticket.found_by_document) return null;
  const digits = order ? (order.order_number?.toString() ?? order.name.replace(/\D/g, "")) : null;
  const matches = documentsOf(ticket).filter((attachment) => {
    const field = fieldByName(attachment, "order_number");
    if (!field || !digits) return false;
    const usable = field.verdict === "sure" || field.confirmed_value !== null;
    return usable && currentValue(field) === digits;
  });
  const [only] = matches;
  if (matches.length !== 1 || !only)
    return "Found through an order number read from an attachment.";
  const file = only.filename || "Unnamed file";
  const field = fieldByName(only, "order_number");
  if (field?.confirmed_value !== null && field?.confirmed_by)
    return `Found through the order number on ${file}, confirmed by ${field.confirmed_by}.`;
  return `Found through the order number on ${file}.`;
}

export const UNPARSED_ATTACHMENT =
  "This attachment could not be shown. The dashboard and the API disagree on its format.";

export function unparsedCount(ticket: Pick<Ticket, "documents">): number {
  return ticket.documents.filter((entry) => !entry.ok).length;
}

export type ApprovalBlock = { fields: number; unparsed: number };

export function approvalBlock(ticket: Pick<Ticket, "status" | "documents">): ApprovalBlock {
  if (ticket.status !== "awaiting_approval") return { fields: 0, unparsed: 0 };
  return { fields: blockingFields(ticket).length, unparsed: unparsedCount(ticket) };
}

export function isBlocked(block: ApprovalBlock): boolean {
  return block.fields > 0 || block.unparsed > 0;
}

export function blockedLine(block: ApprovalBlock): string {
  const unparsed =
    block.unparsed === 1
      ? "an attachment could not be shown. The dashboard and the API disagree on its format."
      : `${formatNumber(block.unparsed)} attachments could not be shown. The dashboard and the API disagree on their format.`;
  if (block.fields === 0) return `Approval is blocked: ${unparsed}`;
  const fields =
    block.fields === 1
      ? "Approval is blocked: 1 document field needs checking."
      : `Approval is blocked: ${formatNumber(block.fields)} document fields need checking.`;
  if (block.unparsed === 0) return fields;
  return `${fields} Also, ${unparsed}`;
}

export type ReloadFocus = {
  target: "check-first" | "blocked-line" | "primary" | "heading";
  sentence: string;
};

export const NOTHING_BLOCKS = "Nothing blocks approval any more.";

export function ticketStatusSentence(status: TicketStatus): string {
  if (status === "received" || status === "processing")
    return "The agent is working on this ticket.";
  const meta = Object.hasOwn(TICKET_STATUS, status) ? TICKET_STATUS[status] : null;
  return `Ticket processed: ${(meta?.label ?? status).toLowerCase()}.`;
}

export function focusAfterReload(ticket: Pick<Ticket, "status" | "documents">): ReloadFocus {
  if (ticket.status !== "awaiting_approval")
    return { target: "heading", sentence: ticketStatusSentence(ticket.status) };
  const block = approvalBlock(ticket);
  if (block.fields > 0) return { target: "check-first", sentence: blockedLine(block) };
  if (block.unparsed > 0) return { target: "blocked-line", sentence: blockedLine(block) };
  return { target: "primary", sentence: NOTHING_BLOCKS };
}

export function refusedForFields(count: number): string {
  if (count <= 0)
    return "Approval was refused because document fields still need checking. Nothing was sent.";
  return count === 1
    ? "Approval was refused because 1 document field still needs checking. Nothing was sent."
    : `Approval was refused because ${formatNumber(count)} document fields still need checking. Nothing was sent.`;
}

export function hasFormatProblem(unit: CheckUnit): boolean {
  return unit.fields.some(
    (field) =>
      field.confirmed_value === null &&
      field.reasons.some((reason) => reason.code === "invalid_format"),
  );
}

export function expectedValues(unit: CheckUnit): FieldValues {
  return Object.fromEntries(
    unit.fields.flatMap((field) => {
      const seen = currentValue(field);
      return isUsedField(field.name) && seen.length > 0 && seen.length <= 200
        ? [[field.name, seen]]
        : [];
    }),
  );
}

export function confirmAccessibleName(
  unit: CheckUnit,
  attachment: TicketDocument,
  anyway: boolean,
) {
  if (unit.kind === "pair") {
    const [total, currency] = unit.fields;
    const values = [
      total ? valueText("total_amount", total.value, attachment) : "",
      currency?.value ?? "",
    ]
      .filter((value) => value.length > 0)
      .join(" ");
    return values ? `Confirm total and currency, ${values}` : "Confirm total and currency";
  }
  const [field] = unit.fields;
  if (!field) return "Confirm";
  const verb = anyway ? "Confirm anyway" : "Confirm";
  return `${verb} ${lowerLabel(field.name)} ${valueText(field.name, field.value, attachment)}`;
}

export function unitLabel(unit: CheckUnit): string {
  if (unit.kind === "pair") return "total and currency";
  return lowerLabel(unit.fields[0]?.name ?? "");
}

export function anotherCustomersOrder(unit: CheckUnit): boolean {
  const [field] = unit.fields;
  return (
    unit.kind === "single" &&
    unit.mode === "check" &&
    field?.name === "order_number" &&
    field.reasons.some((reason) => reason.code === "order_email_mismatch")
  );
}

export type OrderNumberGuidance = { above: string | null; below: string | null };

const NO_GUIDANCE: OrderNumberGuidance = { above: null, below: null };

function hasReason(field: DocumentField, code: string): boolean {
  return field.reasons.some((reason) => reason.code === code);
}

function emailOrderNumber(field: DocumentField): string | null {
  const expected = field.reasons.find((reason) => reason.code === "conflicts_with_email")?.expected;
  return expected && /^\d+$/.test(expected) ? `#${expected}` : null;
}

export function orderNumberGuidance(
  unit: CheckUnit,
  ticket: Pick<Ticket, "approval_reasons">,
): OrderNumberGuidance {
  const [field] = unit.fields;
  if (unit.kind !== "single" || unit.mode !== "check" || field?.name !== "order_number")
    return NO_GUIDANCE;
  const mismatch = hasReason(field, "order_email_mismatch");
  const conflict = hasReason(field, "conflicts_with_email");
  const emailNumber = emailOrderNumber(field);
  if (mismatch && field.will_reprocess)
    return {
      above:
        "This order belongs to another customer. Confirming sends the ticket back to the agent with this number: the agent keeps the order out of the reply and the ticket gets the security reason “Order belongs to another email”. The total, currency and date then can't be checked against an order, so you confirm them yourself.",
      below: null,
    };
  if (mismatch && conflict)
    return {
      above: `This number belongs to another customer, and the email names a different order${emailNumber ? `, ${emailNumber}` : ""}. Confirming only records that the document shows this number: the agent keeps working with the order from the email, and the reply is not rewritten.`,
      below: null,
    };
  if (mismatch) {
    const ticketHasReason = ticket.approval_reasons.includes("order_email_mismatch");
    return {
      above: `This order belongs to another customer${ticketHasReason ? ", as the email's order number does" : ""}. Confirming only records that the number was read correctly: the order stays out of the reply.`,
      below: null,
    };
  }
  if (conflict)
    return {
      above: `The email names ${emailNumber ? `order ${emailNumber}` : "a different order"}. Confirming only records that the document shows this number: the agent keeps working with the order from the email, and the reply is not rewritten.`,
      below: null,
    };
  if (field.will_reprocess)
    return {
      above: null,
      below: "Confirming looks up this order and has the agent write a new draft.",
    };
  return NO_GUIDANCE;
}
