import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_UPLOAD_REFUSED } from "@/lib/attachments";
import { dashboardConfig } from "@/lib/schemas";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  apiRequest: vi.fn(),
  readDashboardConfig: vi.fn(),
  limitTestEmail: vi.fn(),
  testFormSecret: vi.fn(),
  webDemoFlag: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/session", () => ({ getSession: mocks.getSession }));
vi.mock("@/lib/server/api", () => ({ apiRequest: mocks.apiRequest }));
vi.mock("@/lib/server/data", () => ({ readDashboardConfig: mocks.readDashboardConfig }));
vi.mock("@/lib/server/limits", () => ({ limitTestEmail: mocks.limitTestEmail }));
vi.mock("@/lib/server/env", () => ({
  testFormSecret: mocks.testFormSecret,
  webDemoFlag: mocks.webDemoFlag,
}));

const { createTestEmail } = await import("@/app/(app)/test-email/actions");
const { submitTestEmail } = await import("@/lib/server/test-email");

const SESSION = { v: 1 as const, sid: "session-1", name: "Dana Reviewer", iat: 0, exp: 0 };
const VALUES = {
  from_email: "emma.janssens@example.com",
  from_name: "",
  subject: "Invoice",
  text: "Hi, the invoice is attached.",
};
const CONFIG = dashboardConfig.parse(
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL("../fixtures/dashboard-config-attachments.json", import.meta.url)),
      "utf-8",
    ),
  ),
);
const DEMO_CONFIG = {
  ...CONFIG,
  demo_mode: true,
  attachments: CONFIG.attachments ? { ...CONFIG.attachments, uploads_allowed: false } : null,
};

const TOO_LARGE =
  "The attachments are too large to send together. Use fewer or smaller files, at most 10 MB in total.";

function failure(error: Record<string, unknown>) {
  return {
    ok: false,
    error: {
      status: 400,
      detail: null,
      fieldErrors: [],
      retryAfterS: null,
      code: null,
      issues: [],
      ...error,
    },
  };
}

const pdf = () =>
  new File([new Uint8Array([37, 80, 68, 70])], "mine.pdf", { type: "application/pdf" });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue(SESSION);
  mocks.limitTestEmail.mockResolvedValue({ ok: true });
  mocks.readDashboardConfig.mockResolvedValue(CONFIG);
  mocks.testFormSecret.mockReturnValue("s".repeat(40));
  mocks.webDemoFlag.mockReturnValue(false);
  mocks.apiRequest.mockResolvedValue({
    ok: true,
    status: 201,
    data: { ticket_id: "0b7c2d3e-1f2a-4b5c-8d9e-0f1a2b3c4d5e", created: true, status: "received" },
  });
});

function sentBody(): Record<string, unknown> {
  const options = mocks.apiRequest.mock.calls[0]?.[2] as { rawBody: { body: string } };
  return JSON.parse(options.rawBody.body);
}

describe("createTestEmail (Server Action: text and samples only)", () => {
  it("checks the session first", async () => {
    mocks.getSession.mockResolvedValue(null);
    const result = await createTestEmail(VALUES, ["invoice-1042"]);
    expect(result).toMatchObject({ ok: false, notice: { title: "Your session ended" } });
    expect(mocks.limitTestEmail).not.toHaveBeenCalled();
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });

  it("sends samples by id", async () => {
    const result = await createTestEmail(VALUES, ["invoice-1042", "photo-blurry"]);
    expect(result).toMatchObject({ ok: true, created: true });
    expect(sentBody().attachments).toEqual([
      { sample_id: "invoice-1042" },
      { sample_id: "photo-blurry" },
    ]);
  });

  it.each([
    ["a sample id outside the allowed characters", ["../../etc/passwd"]],
    ["a sample id over 80 characters", ["a".repeat(81)]],
    ["something that is not a string", [{ file: "x" }]],
    ["more than 20 items", Array.from({ length: 21 }, () => "invoice-1042")],
    ["a value that is not a list", "invoice-1042"],
  ])("refuses %s", async (_name, samples) => {
    const result = await createTestEmail(VALUES, samples as unknown as string[]);
    expect(result).toEqual({
      ok: false,
      fieldErrors: {},
      notice: null,
      attachmentErrors: [
        "The attachments could not be sent. Check them against the limits above and try again.",
      ],
    });
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });
});

describe("submitTestEmail (shared by the action and the upload route)", () => {
  it("rate-limits before it reads the dashboard config", async () => {
    mocks.limitTestEmail.mockResolvedValue({ ok: false, retryAfterS: 30 });
    const result = await submitTestEmail(SESSION, { values: VALUES, samples: [], files: [] });
    expect(result).toMatchObject({ notice: { title: "Too many test emails in a short time" } });
    expect(mocks.readDashboardConfig).not.toHaveBeenCalled();
  });

  it.each([
    ["the web flag", () => mocks.webDemoFlag.mockReturnValue(true)],
    ["the API's demo mode", () => mocks.readDashboardConfig.mockResolvedValue(DEMO_CONFIG)],
  ])("refuses uploaded files in demo mode (%s) before the API", async (_name, arrange) => {
    arrange();
    const result = await submitTestEmail(SESSION, {
      values: VALUES,
      samples: ["invoice-1042"],
      files: [pdf()],
    });
    expect(result).toMatchObject({ ok: false, attachmentErrors: [DEMO_UPLOAD_REFUSED] });
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });

  it("sends an upload as base64 with its name", async () => {
    await submitTestEmail(SESSION, { values: VALUES, samples: [], files: [pdf()] });
    expect(sentBody().attachments).toEqual([
      { filename: "mine.pdf", content_type: "application/pdf", data_base64: "JVBERg==" },
    ]);
  });

  it("refuses more than 20 items even from the route", async () => {
    const result = await submitTestEmail(SESSION, {
      values: VALUES,
      samples: Array.from({ length: 21 }, () => "invoice-1042"),
      files: [],
    });
    expect(result).toMatchObject({ ok: false, attachmentErrors: [expect.any(String)] });
    expect(mocks.limitTestEmail).not.toHaveBeenCalled();
  });

  it("413: the demo copy only when the API is known to be in demo mode", async () => {
    mocks.apiRequest.mockResolvedValue(failure({ kind: "too_large", status: 413 }));
    expect(
      await submitTestEmail(SESSION, { values: VALUES, samples: [], files: [pdf()] }),
    ).toMatchObject({ attachmentErrors: [TOO_LARGE] });
    mocks.readDashboardConfig.mockResolvedValue({ ...CONFIG, demo_mode: true });
    mocks.webDemoFlag.mockReturnValue(false);
    expect(
      await submitTestEmail(SESSION, { values: VALUES, samples: ["invoice-1042"], files: [] }),
    ).toMatchObject({ attachmentErrors: [TOO_LARGE] });
  });

  it("422: attachment issues by loc and type, without the API's text", async () => {
    mocks.apiRequest.mockResolvedValue(
      failure({
        kind: "validation",
        status: 422,
        detail: null,
        issues: [{ loc: ["body", "attachments", 0, "sample_id"], type: "value_error" }],
      }),
    );
    const result = await submitTestEmail(SESSION, {
      values: VALUES,
      samples: ["invoice-1042"],
      files: [],
    });
    expect(result).toEqual({
      ok: false,
      fieldErrors: {},
      notice: null,
      attachmentErrors: [
        "A sample document you chose is no longer available. Reload the page to see the current samples.",
      ],
    });
  });

  it("422 without a known location never shows the API's detail", async () => {
    mocks.apiRequest.mockResolvedValue(
      failure({ kind: "validation", status: 422, detail: "Traceback (most recent call last)" }),
    );
    const result = await submitTestEmail(SESSION, { values: VALUES, samples: [], files: [] });
    expect(JSON.stringify(result)).not.toContain("Traceback");
    expect(result).toMatchObject({
      notice: {
        title: "The API refused this email",
        body: "It did not say which field. Check each field against its limit, then try again. Your text is kept.",
      },
    });
  });

  it("an unknown failure says nothing was created and the input is kept", async () => {
    mocks.apiRequest.mockResolvedValue(failure({ kind: "unknown", status: 500 }));
    const result = await submitTestEmail(SESSION, { values: VALUES, samples: [], files: [] });
    expect(result).toMatchObject({
      notice: {
        title: "The test email could not be created",
        body: "Nothing was created. Your text and attachments are kept; try again. If it keeps happening, check the API logs.",
      },
    });
  });

  it("skips its own rate limit when the upload route already counted it", async () => {
    mocks.limitTestEmail.mockResolvedValue({ ok: false, retryAfterS: 30 });
    await submitTestEmail(
      SESSION,
      { values: VALUES, samples: [], files: [] },
      { limitChecked: true },
    );
    expect(mocks.limitTestEmail).not.toHaveBeenCalled();
    expect(mocks.apiRequest).toHaveBeenCalled();
  });
});
