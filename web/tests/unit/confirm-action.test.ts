import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getTicket: vi.fn(),
  apiRequest: vi.fn(),
  limitDecision: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("@/lib/server/session", () => ({ getSession: mocks.getSession }));
vi.mock("@/lib/server/data", () => ({ getTicket: mocks.getTicket }));
vi.mock("@/lib/server/api", () => ({ apiRequest: mocks.apiRequest }));
vi.mock("@/lib/server/limits", () => ({ limitDecision: mocks.limitDecision }));

const { confirmDocumentFields } = await import("@/app/(app)/(queue)/tickets/[id]/actions");

const SESSION = { v: 1, sid: "session-1", name: "Dana Reviewer", iat: 0, exp: 0 };
const TICKET = "0b7c2d3e-1f2a-4b5c-8d9e-0f1a2b3c4d5e";
const DOCUMENT = "41af0845-277d-4d73-8cca-d6a23dd20eb5";

function input(fields: Record<string, string>, expected?: Record<string, string>) {
  return { ticketId: TICKET, documentId: DOCUMENT, fields, ...(expected ? { expected } : {}) };
}

function apiFailure(error: Record<string, unknown>) {
  return {
    ok: false,
    error: {
      status: 409,
      detail: null,
      fieldErrors: [],
      retryAfterS: null,
      code: null,
      codeField: null,
      blockingFields: [],
      issues: [],
      ...error,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue(SESSION);
  mocks.limitDecision.mockResolvedValue({ ok: true });
  mocks.apiRequest.mockResolvedValue({ ok: true, status: 200, data: { reprocessing: false } });
});

describe("confirmDocumentFields: session and rate limit", () => {
  it("checks the session before the rate limit and the API", async () => {
    mocks.getSession.mockResolvedValue(null);
    const result = await confirmDocumentFields(input({ total_amount: "109.00" }));
    expect(result).toMatchObject({ ok: false, kind: "signed_out" });
    expect(mocks.limitDecision).not.toHaveBeenCalled();
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });

  it("refuses when the session is over its limit", async () => {
    mocks.limitDecision.mockResolvedValue({ ok: false, retryAfterS: 30 });
    const result = await confirmDocumentFields(input({ total_amount: "109.00" }));
    expect(result).toEqual({
      ok: false,
      kind: "rate_limited",
      code: null,
      field: null,
      retryAfterS: 30,
    });
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });
});

describe("confirmDocumentFields: input rules", () => {
  it.each([
    ["no fields", input({})],
    ["three fields", input({ total_amount: "1.00", currency: "EUR", order_number: "1042" })],
    ["two fields that are not the money pair", input({ order_number: "1042", currency: "EUR" })],
    ["an unknown field", input({ seller_name: "Quillmoss" })],
    ["a value over 40 characters", input({ order_number: "1".repeat(41) })],
    ["an empty value", input({ currency: "   " })],
    [
      "an expected value for a field not sent",
      input({ currency: "EUR" }, { total_amount: "1.00" }),
    ],
    [
      "an expected value over 200 characters",
      input({ currency: "EUR" }, { currency: "E".repeat(201) }),
    ],
    ["a ticket id that is not a UUID", { ...input({ currency: "EUR" }), ticketId: "../admin" }],
  ])("refuses %s before the API", async (_name, raw) => {
    const result = await confirmDocumentFields(raw as Parameters<typeof confirmDocumentFields>[0]);
    expect(result).toMatchObject({ ok: false, kind: "invalid_input" });
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });

  it("refuses a __proto__ field name", async () => {
    const fields = JSON.parse('{"__proto__": "x", "currency": "EUR"}');
    const result = await confirmDocumentFields(input(fields));
    expect(result).toMatchObject({ ok: false, kind: "invalid_input" });
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });

  it("leaves the format to the API: a wrongly formatted read value is sent as it is", async () => {
    await confirmDocumentFields(
      input({ order_number: "INV-2024-0042" }, { order_number: "INV-2024-0042" }),
    );
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      `/tickets/${TICKET}/documents/${DOCUMENT}/confirm`,
      expect.anything(),
      expect.objectContaining({
        method: "POST",
        actor: "Dana Reviewer",
        json: {
          fields: { order_number: "INV-2024-0042" },
          expected: { order_number: "INV-2024-0042" },
        },
      }),
    );
  });

  it("sends the money pair trimmed, and returns what was saved", async () => {
    mocks.apiRequest.mockResolvedValue({ ok: true, status: 200, data: { reprocessing: true } });
    const result = await confirmDocumentFields(input({ total_amount: " 98,1 ", currency: "eur" }));
    expect(mocks.apiRequest.mock.calls[0]?.[2]?.json).toEqual({
      fields: { total_amount: "98,1", currency: "eur" },
    });
    expect(result).toEqual({
      ok: true,
      reprocessing: true,
      saved: ["total_amount", "currency"],
    });
    expect(mocks.refresh).toHaveBeenCalled();
  });
});

describe("confirmDocumentFields: API refusals", () => {
  it("passes on the code and field, never the API's message", async () => {
    mocks.apiRequest.mockResolvedValue(
      apiFailure({
        kind: "validation",
        status: 422,
        code: "invalid_value",
        codeField: "order_number",
        detail: "an order number is 3 to 10 digits, internal path /srv/app",
      }),
    );
    const result = await confirmDocumentFields(input({ order_number: "INV-2024-0042" }));
    expect(result).toEqual({
      ok: false,
      kind: "validation",
      code: "invalid_value",
      field: "order_number",
      retryAfterS: null,
    });
    expect(JSON.stringify(result)).not.toContain("internal path");
  });

  it("reads a field-level 422 list as invalid_value for that field", async () => {
    mocks.apiRequest.mockResolvedValue(
      apiFailure({
        kind: "validation",
        status: 422,
        issues: [{ loc: ["body", "fields", "currency"], type: "string_too_long" }],
        fieldErrors: [{ field: "currency", message: "String should have at most 40 characters" }],
      }),
    );
    const result = await confirmDocumentFields(input({ currency: "EUR" }));
    expect(result).toMatchObject({ code: "invalid_value", field: "currency" });
    expect(JSON.stringify(result)).not.toContain("String should");
  });

  it("keeps field_changed and Retry-After", async () => {
    mocks.apiRequest.mockResolvedValue(
      apiFailure({ kind: "conflict", code: "field_changed", codeField: "total_amount" }),
    );
    expect(await confirmDocumentFields(input({ total_amount: "1.00" }))).toMatchObject({
      kind: "conflict",
      code: "field_changed",
    });
    mocks.apiRequest.mockResolvedValue(
      apiFailure({
        kind: "rate_limited",
        status: 429,
        code: "test_form_limit_reached",
        retryAfterS: 120,
      }),
    );
    expect(await confirmDocumentFields(input({ total_amount: "1.00" }))).toMatchObject({
      code: "test_form_limit_reached",
      retryAfterS: 120,
    });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
