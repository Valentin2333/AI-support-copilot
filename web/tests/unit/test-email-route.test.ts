import { beforeEach, describe, expect, it, vi } from "vitest";
import { FALLBACK_LIMITS } from "@/lib/attachments";
import { readUploadResponse, uploadForm, uploadTestEmail } from "@/lib/test-email-upload";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  submitTestEmail: vi.fn(),
  limitTestEmail: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/session", () => ({ getSession: mocks.getSession }));
vi.mock("@/lib/server/limits", () => ({
  limitReads: () => ({ ok: true }),
  limitTestEmail: mocks.limitTestEmail,
}));
vi.mock("@/lib/server/test-email", async (original) => ({
  ...(await original<typeof import("@/lib/server/test-email")>()),
  submitTestEmail: mocks.submitTestEmail,
}));

const { POST } = await import("@/app/api/test-email/route");
const { UPLOAD_BODY_LIMIT } = await import("@/lib/server/test-email");

const SESSION = { v: 1, sid: "session-1", name: "Dana Reviewer", iat: 0, exp: 0 };
const VALUES = {
  from_email: "emma.janssens@example.com",
  from_name: "",
  subject: "Invoice",
  text: "Hi",
};
const URL_ = "http://dashboard.test/api/test-email";
const TOO_LARGE =
  "The attachments are too large to send together. Use fewer or smaller files, at most 10 MB in total.";

function multipart(form: FormData, headers: Record<string, string> = {}) {
  return new Request(URL_, {
    method: "POST",
    body: form,
    headers: { "sec-fetch-site": "same-origin", ...headers },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue(SESSION);
  mocks.limitTestEmail.mockResolvedValue({ ok: true });
  mocks.submitTestEmail.mockResolvedValue({ ok: true, ticketId: "t", created: true });
});

describe("POST /api/test-email", () => {
  it("checks the session before it reads the body", async () => {
    mocks.getSession.mockResolvedValue(null);
    const body = new ReadableStream({
      pull() {
        throw new Error("the body was read");
      },
    });
    const request = new Request(URL_, {
      method: "POST",
      body,
      headers: { "content-type": "multipart/form-data; boundary=x" },
      duplex: "half",
    } as RequestInit);
    const response = await POST(request);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ notice: { title: "Your session ended" } });
    expect(mocks.submitTestEmail).not.toHaveBeenCalled();
  });

  it("runs the test-email rate limit before it reads the body", async () => {
    mocks.limitTestEmail.mockResolvedValue({ ok: false, retryAfterS: 12 });
    const body = new ReadableStream({
      pull() {
        throw new Error("the body was read");
      },
    });
    const response = await POST(
      new Request(URL_, {
        method: "POST",
        body,
        headers: { "content-type": "multipart/form-data; boundary=x" },
        duplex: "half",
      } as RequestInit),
    );
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({
      notice: {
        tone: "attention",
        title: "Too many test emails in a short time",
        body: "No ticket was created. Wait 12 seconds, then try again. Your text is kept.",
      },
    });
    expect(mocks.limitTestEmail).toHaveBeenCalledWith(SESSION.sid);
    expect(mocks.submitTestEmail).not.toHaveBeenCalled();
  });

  it("does not count the limit twice", async () => {
    await POST(multipart(uploadForm(VALUES, ["invoice-1042"], [])));
    expect(mocks.limitTestEmail).toHaveBeenCalledTimes(1);
    expect(mocks.submitTestEmail.mock.calls[0]?.[2]).toEqual({ limitChecked: true });
  });

  it("refuses a cross-site post", async () => {
    const response = await POST(
      multipart(uploadForm(VALUES, [], []), { "sec-fetch-site": "cross-site" }),
    );
    expect(response.status).toBe(403);
    expect(mocks.getSession).not.toHaveBeenCalled();
  });

  it("refuses a declared length over the cap without reading", async () => {
    const response = await POST(
      new Request(URL_, {
        method: "POST",
        body: "x",
        headers: {
          "content-type": "multipart/form-data; boundary=x",
          "content-length": String(UPLOAD_BODY_LIMIT + 1),
        },
      }),
    );
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ attachmentErrors: [TOO_LARGE] });
  });

  it("stops reading a body that grows past the cap", async () => {
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += chunk.byteLength;
        controller.enqueue(chunk);
      },
    });
    const response = await POST(
      new Request(URL_, {
        method: "POST",
        body,
        headers: { "content-type": "multipart/form-data; boundary=x" },
        duplex: "half",
      } as RequestInit),
    );
    expect(response.status).toBe(413);
    expect(sent).toBeLessThanOrEqual(UPLOAD_BODY_LIMIT + 2 * chunk.byteLength);
    expect(mocks.submitTestEmail).not.toHaveBeenCalled();
  });

  it("passes values, samples and files on", async () => {
    const file = new File([new Uint8Array([1, 2, 3])], "mine.pdf", { type: "application/pdf" });
    const response = await POST(multipart(uploadForm(VALUES, ["invoice-1042"], [file])));
    expect(response.status).toBe(200);
    const [session, submission] = mocks.submitTestEmail.mock.calls[0] ?? [];
    expect(session).toEqual(SESSION);
    expect(submission.values).toEqual(VALUES);
    expect(submission.samples).toEqual(["invoice-1042"]);
    expect(submission.files.map((item: File) => [item.name, item.size])).toEqual([["mine.pdf", 3]]);
  });

  it("refuses a sample id outside the allowed characters", async () => {
    const response = await POST(multipart(uploadForm(VALUES, ["../x"], [])));
    expect(response.status).toBe(400);
    expect(mocks.submitTestEmail).not.toHaveBeenCalled();
  });

  it("refuses a body that is not multipart", async () => {
    const response = await POST(
      new Request(URL_, {
        method: "POST",
        body: "{}",
        headers: { "content-type": "application/json" },
      }),
    );
    expect(response.status).toBe(415);
  });
});

describe("the form's upload call", () => {
  const input = { values: VALUES, samples: [], files: [new File(["x"], "a.pdf")] };

  it("a network error is not a size problem", async () => {
    const result = await uploadTestEmail(input, FALLBACK_LIMITS, () =>
      Promise.reject(new TypeError("Failed to fetch")),
    );
    expect(result).toMatchObject({
      ok: false,
      notice: {
        title: "The test email could not be created",
        body: "Nothing was created. Your text and attachments are kept; try again. If it keeps happening, check the API logs.",
      },
    });
    expect(JSON.stringify(result)).not.toContain("too large");
  });

  it("a 413 from something in front of the dashboard reads as too large", async () => {
    const result = await readUploadResponse(
      new Response("<html>413</html>", { status: 413 }),
      FALLBACK_LIMITS,
    );
    expect(result).toMatchObject({ attachmentErrors: [TOO_LARGE] });
  });

  it("any other unreadable answer is the generic failure", async () => {
    const result = await readUploadResponse(new Response("oops", { status: 502 }), FALLBACK_LIMITS);
    expect(result).toMatchObject({ notice: { title: "The test email could not be created" } });
  });

  it("passes the route's result through", async () => {
    const result = await readUploadResponse(
      Response.json({ ok: true, ticketId: "t", created: false }),
      FALLBACK_LIMITS,
    );
    expect(result).toEqual({ ok: true, ticketId: "t", created: false });
  });
});
