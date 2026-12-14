import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { decisionErrorCopy, isFieldsConflict } from "@/lib/action-result";
import {
  CONFIRM_FAILED,
  type ConfirmFailure,
  confirmErrorView,
  reloadedText,
  splitByChangeText,
  TEST_FORM_OFF,
  testFormLimitText,
} from "@/lib/document-errors";

vi.mock("server-only", () => ({}));

const { apiRequest } = await import("@/lib/server/api");

const context = { demoMode: false, budget: { resets_at: "2026-12-14T00:00:00Z" } };

function failure(change: Partial<ConfirmFailure>): ConfirmFailure {
  return { kind: "conflict", code: null, field: null, retryAfterS: null, ...change };
}

describe("confirm error mapping by detail.code", () => {
  it("invalid_value marks the field", () => {
    expect(
      confirmErrorView(
        failure({ kind: "validation", code: "invalid_value", field: "currency" }),
        context,
      ),
    ).toEqual({
      type: "field",
      field: "currency",
      text: "Enter a three-letter currency code such as EUR, GBP or USD.",
    });
    expect(
      confirmErrorView(
        failure({ kind: "validation", code: "invalid_value", field: "seller_name" }),
        context,
      ),
    ).toMatchObject({ type: "notice", text: CONFIRM_FAILED });
  });

  it.each([
    ["ticket_processing", "attention", "reload", /processing this ticket again/],
    ["ticket_not_awaiting_approval", "danger", "reload", /decided or changed/],
    ["field_changed", "attention", "reload", /^Someone else changed a value on this attachment/],
    ["document_not_found", "danger", "reload", /no longer on the ticket/],
    ["field_not_found", "danger", "reload", /no longer on the attachment/],
    ["ticket_not_found", "danger", "inbox", /^This ticket no longer exists\. Nothing was saved\.$/],
    ["llm_budget_reached", "attention", null, /daily AI budget is used up\. Try again after/],
    ["test_form_turned_off", "attention", null, /test form is turned off/],
  ])("%s", (code, tone, action, text) => {
    const view = confirmErrorView(failure({ code }), context);
    expect(view).toMatchObject({ type: "notice", tone, action });
    if (view.type === "notice") expect(view.text).toMatch(text);
  });

  it.each([
    ["order_number", "order number"],
    ["total_amount", "total"],
    ["currency", "currency"],
    ["document_date", "document date"],
  ])("field_changed names the %s", (field, words) => {
    expect(confirmErrorView(failure({ code: "field_changed", field }), context)).toMatchObject({
      type: "notice",
      tone: "attention",
      action: "reload",
      text: `Someone else changed the ${words} on this attachment while you were checking it. Nothing was saved. Reload to see the new value, then check it again.`,
    });
  });

  it("field_changed keeps the field for the Reload that follows", () => {
    expect(
      confirmErrorView(failure({ code: "field_changed", field: "currency" }), context),
    ).toMatchObject({ changedField: "currency" });
    expect(reloadedText("total")).toBe("Reloaded. Check the new value of the total.");
    expect(splitByChangeText("currency")).toBe(
      "Nothing was saved: someone else changed the currency. Check the new value.",
    );
  });

  it("field_changed without a known field says a value", () => {
    for (const field of [null, "seller_name", "__proto__"]) {
      expect(confirmErrorView(failure({ code: "field_changed", field }), context)).toMatchObject({
        text: "Someone else changed a value on this attachment while you were checking it. Nothing was saved. Reload to see the new value, then check it again.",
      });
    }
  });

  it("ticket_not_found mentions the daily reset only in demo mode", () => {
    const view = confirmErrorView(failure({ kind: "not_found", code: "ticket_not_found" }), {
      ...context,
      demoMode: true,
    });
    expect(view).toMatchObject({ text: expect.stringContaining("the public demo resets daily") });
  });

  it("test_form_limit_reached uses Retry-After in minutes", () => {
    expect(
      confirmErrorView(
        failure({ kind: "rate_limited", code: "test_form_limit_reached", retryAfterS: 61 }),
        context,
      ),
    ).toMatchObject({ tone: "attention", text: testFormLimitText(61) });
    expect(testFormLimitText(61)).toMatch(/Try again in about 2 minutes\.$/);
    expect(testFormLimitText(30)).toMatch(/Try again in about 1 minute\.$/);
    expect(testFormLimitText(null)).toMatch(/Try again later\.$/);
    expect(TEST_FORM_OFF).toMatch(/^Nothing was saved/);
  });

  it("an uncoded 503, the BFF limit and anything else", () => {
    expect(confirmErrorView(failure({ kind: "unavailable" }), context)).toMatchObject({
      tone: "danger",
      text: CONFIRM_FAILED,
      action: null,
    });
    expect(
      confirmErrorView(failure({ kind: "rate_limited", retryAfterS: 20 }), context),
    ).toMatchObject({
      tone: "attention",
      action: null,
      text: "Too many changes in a short time. Nothing was saved. Wait 20 seconds, then try again.",
    });
    expect(confirmErrorView(failure({ kind: "rate_limited" }), context)).toMatchObject({
      text: "Too many changes in a short time. Nothing was saved. Wait 60 seconds, then try again.",
    });
    expect(confirmErrorView(failure({ kind: "not_configured" }), context)).toMatchObject({
      text: expect.stringContaining("DASHBOARD_API_TOKEN"),
    });
  });
});

describe("decision 409 for unconfirmed document fields", () => {
  it("is told apart from an ordinary conflict", () => {
    const fields = {
      ok: false as const,
      kind: "conflict" as const,
      code: "document_fields_unconfirmed",
      blockingCount: 2,
    };
    expect(isFieldsConflict(fields)).toBe(true);
    expect(decisionErrorCopy(fields)).toBe(
      "Approval was refused because 2 document fields still need checking. Nothing was sent.",
    );
    expect(isFieldsConflict({ ok: false, kind: "conflict" })).toBe(false);
  });
});

describe("apiRequest reads coded error details", () => {
  beforeEach(() => {
    vi.stubEnv("DASHBOARD_API_TOKEN", "t".repeat(32));
    vi.stubEnv("DASHBOARD_API_URL", "http://api.test");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const schema = z.object({ ok: z.boolean() });

  function respond(status: number, body: unknown, headers: Record<string, string> = {}) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body, { status, headers })));
  }

  it("409 document_fields_unconfirmed carries the blocking fields", async () => {
    respond(409, {
      detail: {
        code: "document_fields_unconfirmed",
        message: "2 document fields need checking",
        fields: [
          { document_id: "d1", name: "total_amount" },
          { document_id: "d1", name: "currency" },
        ],
      },
    });
    const result = await apiRequest("/tickets/x/approve", schema, { method: "POST" });
    expect(result).toMatchObject({
      ok: false,
      error: { kind: "conflict", code: "document_fields_unconfirmed", detail: null },
    });
    if (!result.ok) expect(result.error.blockingFields).toHaveLength(2);
  });

  it("422 invalid_value names the field", async () => {
    respond(422, { detail: { code: "invalid_value", message: "bad", field: "currency" } });
    const result = await apiRequest("/x", schema, { method: "POST" });
    expect(result).toMatchObject({
      ok: false,
      error: { kind: "validation", code: "invalid_value", codeField: "currency" },
    });
  });

  it("429 test_form_limit_reached keeps Retry-After", async () => {
    respond(
      429,
      { detail: { code: "test_form_limit_reached", message: "limit" } },
      { "Retry-After": "120" },
    );
    const result = await apiRequest("/x", schema, { method: "POST" });
    expect(result).toMatchObject({
      ok: false,
      error: { kind: "rate_limited", code: "test_form_limit_reached", retryAfterS: 120 },
    });
  });

  it("a coded 503 and a plain-string 503 both read as unavailable", async () => {
    respond(503, { detail: { code: "test_form_turned_off", message: "off" } });
    const coded = await apiRequest("/x", schema, { method: "POST" });
    expect(coded).toMatchObject({
      ok: false,
      error: { kind: "unavailable", code: "test_form_turned_off" },
    });
    respond(503, { detail: "database unavailable" });
    const plain = await apiRequest("/x", schema, { method: "POST" });
    expect(plain).toMatchObject({ ok: false, error: { kind: "unavailable", code: null } });
  });

  it("413 reads as too_large and 422 lists keep loc and type", async () => {
    respond(413, { detail: "Request body too large" });
    expect(await apiRequest("/x", schema, { method: "POST" })).toMatchObject({
      ok: false,
      error: { kind: "too_large" },
    });
    respond(422, {
      detail: [
        {
          loc: ["body", "attachments", 0, "data_base64"],
          msg: "uploads are off",
          type: "demo_mode_upload",
        },
      ],
    });
    const result = await apiRequest("/x", schema, { method: "POST" });
    if (result.ok) throw new Error("expected a failure");
    expect(result.error.issues).toEqual([
      { loc: ["body", "attachments", 0, "data_base64"], type: "demo_mode_upload" },
    ]);
  });
});
