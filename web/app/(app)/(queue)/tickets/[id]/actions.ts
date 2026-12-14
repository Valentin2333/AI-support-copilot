"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { isUsedField } from "@/lib/documents";
import { isMoneyRelated } from "@/lib/labels";
import { confirmResult, ticket as ticketSchema, USED_FIELDS, type UsedField } from "@/lib/schemas";
import { type ApiFailure, apiRequest } from "@/lib/server/api";
import { getTicket } from "@/lib/server/data";
import { limitDecision } from "@/lib/server/limits";
import { getSession } from "@/lib/server/session";

const decisionInput = z
  .object({
    ticketId: z.uuid(),
    action: z.enum(["approve", "edit", "reject"]),
    replyText: z.string().trim().min(1).max(10_000).optional(),
    note: z.string().trim().max(2_000).optional(),
    moneyConfirmed: z.boolean().default(false),
    promiseChecked: z.boolean().default(false),
  })
  .refine((input) => (input.action === "edit") === (input.replyText !== undefined), {
    message: "reply text is required for edits and only for edits",
  });

export type DecisionInput = z.input<typeof decisionInput>;

export async function decideTicket(raw: DecisionInput): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, kind: "signed_out" };
  const parsed = decisionInput.safeParse(raw);
  if (!parsed.success) return { ok: false, kind: "invalid_input" };
  const input = parsed.data;

  const limit = await limitDecision(session.sid);
  if (!limit.ok) return { ok: false, kind: "rate_limited", retryAfterS: limit.retryAfterS };

  if (input.action !== "reject") {
    const current = await getTicket(input.ticketId);
    if (!current.ok) return { ok: false, kind: current.error.kind };
    if (isMoneyRelated(current.data) && !input.moneyConfirmed) {
      return { ok: false, kind: "money_confirmation_required" };
    }
    const promises = current.data.approval_reasons.includes("draft_promises_money");
    if (promises && !input.promiseChecked)
      return { ok: false, kind: "money_confirmation_required" };
  }

  const note = input.note ? input.note : undefined;
  const result = await apiRequest(`/tickets/${input.ticketId}/decision`, ticketSchema, {
    method: "POST",
    actor: session.name,
    json: {
      action: input.action,
      ...(input.action === "edit" ? { reply_text: input.replyText } : {}),
      ...(note ? { note } : {}),
    },
    timeoutMs: 30_000,
  });
  if (!result.ok) return apiFailure(result.error);
  refresh();
  return { ok: true, ticket: summaryOf(result.data) };
}

const ticketIdInput = z.object({ ticketId: z.uuid() });

export async function retryReply(raw: { ticketId: string }): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, kind: "signed_out" };
  const parsed = ticketIdInput.safeParse(raw);
  if (!parsed.success) return { ok: false, kind: "invalid_input" };
  const limit = await limitDecision(session.sid);
  if (!limit.ok) return { ok: false, kind: "rate_limited", retryAfterS: limit.retryAfterS };

  const result = await apiRequest(`/tickets/${parsed.data.ticketId}/reply/retry`, ticketSchema, {
    method: "POST",
    actor: session.name,
  });
  if (!result.ok) return apiFailure(result.error);
  refresh();
  return { ok: true, ticket: summaryOf(result.data) };
}

export async function reprocessTicket(raw: { ticketId: string }): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, kind: "signed_out" };
  const parsed = ticketIdInput.safeParse(raw);
  if (!parsed.success) return { ok: false, kind: "invalid_input" };
  const limit = await limitDecision(session.sid);
  if (!limit.ok) return { ok: false, kind: "rate_limited", retryAfterS: limit.retryAfterS };

  const result = await apiRequest(`/tickets/${parsed.data.ticketId}/reprocess`, ticketSchema, {
    method: "POST",
    actor: session.name,
  });
  if (!result.ok) return apiFailure(result.error);
  refresh();
  return { ok: true, ticket: summaryOf(result.data) };
}

function summaryOf(ticket: z.infer<typeof ticketSchema>) {
  return {
    id: ticket.id,
    status: ticket.status,
    decision_action: ticket.decision_action,
    reply_status: ticket.reply_status,
  };
}

function apiFailure(error: ApiFailure): ActionResult {
  return {
    ok: false,
    kind: error.kind,
    detail: error.detail,
    code: error.code ?? null,
    blockingCount: error.blockingFields?.length ?? 0,
    ...(error.retryAfterS === null ? {} : { retryAfterS: error.retryAfterS }),
  };
}

export type ConfirmFieldsResult =
  | { ok: true; reprocessing: boolean; saved: UsedField[] }
  | {
      ok: false;
      kind: string;
      code: string | null;
      field: string | null;
      retryAfterS: number | null;
    };

const PAIR = new Set<string>(["total_amount", "currency"]);
const MAX_CONFIRM_CHARS = 40;
const MAX_SEEN_CHARS = 200;
const usedField = z.enum(USED_FIELDS);

const confirmInput = z
  .object({
    ticketId: z.uuid(),
    documentId: z.uuid(),
    fields: z.partialRecord(usedField, z.string().trim().min(1).max(MAX_CONFIRM_CHARS)),
    expected: z.partialRecord(usedField, z.string().min(1).max(MAX_SEEN_CHARS)).optional(),
  })
  .refine(({ fields }) => {
    const names = Object.keys(fields);
    if (names.length === 0 || names.length > 2) return false;
    return names.length === 1 || names.every((name) => PAIR.has(name));
  })
  .refine(({ fields, expected }) =>
    Object.keys(expected ?? {}).every((name) => Object.hasOwn(fields, name)),
  );

function onlyUsedNames(record: unknown): boolean {
  if (record === undefined) return true;
  return typeof record === "object" && record !== null && Object.keys(record).every(isUsedField);
}

export type ConfirmFieldsInput = {
  ticketId: string;
  documentId: string;
  fields: Partial<Record<UsedField, string>>;
  expected?: Partial<Record<UsedField, string>>;
};

function rejectedField(error: ApiFailure): { code: string | null; field: string | null } {
  if (error.code) return { code: error.code, field: error.codeField ?? null };
  if (error.kind !== "validation") return { code: null, field: null };
  const issue = (error.issues ?? []).find(
    (item) => item.loc[1] === "fields" && typeof item.loc[2] === "string",
  );
  const name = issue?.loc[2];
  return typeof name === "string" && isUsedField(name)
    ? { code: "invalid_value", field: name }
    : { code: null, field: null };
}

export async function confirmDocumentFields(raw: ConfirmFieldsInput): Promise<ConfirmFieldsResult> {
  const refused = (kind: string, retryAfterS: number | null = null): ConfirmFieldsResult => ({
    ok: false,
    kind,
    code: null,
    field: null,
    retryAfterS,
  });
  const session = await getSession();
  if (!session) return refused("signed_out");
  const parsed = confirmInput.safeParse(raw);
  if (!parsed.success || !onlyUsedNames(raw?.fields) || !onlyUsedNames(raw?.expected))
    return refused("invalid_input");
  const { ticketId, documentId, fields, expected } = parsed.data;

  const limit = await limitDecision(session.sid);
  if (!limit.ok) return refused("rate_limited", limit.retryAfterS);

  const result = await apiRequest(
    `/tickets/${ticketId}/documents/${documentId}/confirm`,
    confirmResult,
    {
      method: "POST",
      actor: session.name,
      json: { fields, ...(expected && Object.keys(expected).length > 0 ? { expected } : {}) },
      timeoutMs: 30_000,
    },
  );
  if (!result.ok) {
    const error = result.error;
    return {
      ok: false,
      kind: error.kind,
      ...rejectedField(error),
      retryAfterS: error.retryAfterS,
    };
  }
  refresh();
  return {
    ok: true,
    reprocessing: result.data.reprocessing,
    saved: Object.keys(fields).filter(isUsedField),
  };
}
