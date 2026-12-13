import "server-only";
import {
  attachmentIssueCopy,
  FALLBACK_LIMITS,
  isDemoForm,
  type SentAttachment,
  submitProblems,
  tooLargeResponseCopy,
} from "@/lib/attachments";
import { type AttachmentLimits, intakeResult } from "@/lib/schemas";
import type { Session } from "@/lib/session-token";
import {
  API_REFUSED,
  type FieldErrors,
  isFormField,
  NOT_CREATED,
  retryAfterMinutes,
  type TestEmailResult,
  type TestEmailValues,
  validateTestEmail,
} from "@/lib/test-email";
import { signedHeaders, TEST_FORM_PATH } from "@/lib/webhook-signing";
import { apiRequest } from "./api";
import { readDashboardConfig } from "./data";
import { testFormSecret, webDemoFlag } from "./env";
import { limitTestEmail } from "./limits";

export const MAX_ATTACHMENT_ITEMS = 20;
export const UPLOAD_BODY_LIMIT = FALLBACK_LIMITS.max_total_bytes + 1024 * 1024;
const SAMPLE_ID = /^[A-Za-z0-9._-]{1,80}$/;

export const ATTACHMENTS_NOT_SENT =
  "The attachments could not be sent. Check them against the limits above and try again.";

export type TestEmailSubmission = {
  values: TestEmailValues;
  samples: string[];
  files: File[];
};

type PreparedAttachment =
  | { sample_id: string }
  | { filename: string; content_type: string | null; data_base64: string };

export function refusal(
  tone: "danger" | "attention",
  title: string,
  body: string,
): TestEmailResult {
  return { ok: false, fieldErrors: {}, notice: { tone, title, body } };
}

export const SESSION_ENDED = refusal(
  "danger",
  "Your session ended",
  "Sign in again to continue. Your text was not sent.",
);

export function attachmentRefusal(messages: string[]): TestEmailResult {
  return { ok: false, fieldErrors: {}, notice: null, attachmentErrors: messages };
}

export function isSampleId(value: unknown): value is string {
  return typeof value === "string" && SAMPLE_ID.test(value);
}

async function prepare(submission: TestEmailSubmission): Promise<PreparedAttachment[]> {
  const files = await Promise.all(
    submission.files.map(async (file) => ({
      filename: file.name,
      content_type: file.type || null,
      data_base64: Buffer.from(await file.arrayBuffer()).toString("base64"),
    })),
  );
  return [...submission.samples.map((sample_id) => ({ sample_id })), ...files];
}

function sentList(submission: TestEmailSubmission, titles: Map<string, string>): SentAttachment[] {
  return [
    ...submission.samples.map(
      (id): SentAttachment => ({ kind: "sample", name: titles.get(id) ?? id }),
    ),
    ...submission.files.map(
      (file): SentAttachment => ({ kind: "file", name: file.name, size: file.size }),
    ),
  ];
}

export async function testEmailLimitRefusal(session: Session): Promise<TestEmailResult | null> {
  const limit = await limitTestEmail(session.sid);
  if (limit.ok) return null;
  return refusal(
    "attention",
    "Too many test emails in a short time",
    `No ticket was created. Wait ${limit.retryAfterS} seconds, then try again. Your text is kept.`,
  );
}

export async function submitTestEmail(
  session: Session,
  submission: TestEmailSubmission,
  options: { limitChecked: boolean } = { limitChecked: false },
): Promise<TestEmailResult> {
  const checked = validateTestEmail({
    from_email: String(submission.values?.from_email ?? ""),
    from_name: String(submission.values?.from_name ?? ""),
    subject: String(submission.values?.subject ?? ""),
    text: String(submission.values?.text ?? ""),
  });
  if (!checked.ok) return { ok: false, fieldErrors: checked.errors, notice: null };
  const count = submission.samples.length + submission.files.length;
  if (count > MAX_ATTACHMENT_ITEMS || !submission.samples.every(isSampleId))
    return attachmentRefusal([ATTACHMENTS_NOT_SENT]);

  if (!options.limitChecked) {
    const limited = await testEmailLimitRefusal(session);
    if (limited) return limited;
  }

  const config = await readDashboardConfig();
  const limits: AttachmentLimits = config?.attachments ?? FALLBACK_LIMITS;
  const uploadsAllowed = config?.attachments?.uploads_allowed ?? null;
  const apiDemo = config?.demo_mode ?? null;
  const demo = isDemoForm({ webDemo: webDemoFlag(), apiDemo, uploadsAllowed });
  const titles = new Map(
    (config?.sample_documents ?? []).map((sample) => [sample.id, sample.title]),
  );
  const sent = sentList(submission, titles);
  const problems = submitProblems(sent, limits, demo);
  if (problems.length > 0) return attachmentRefusal(problems);

  const secret = testFormSecret();
  if (!secret) {
    return refusal(
      "danger",
      "The test form is not configured",
      "Set TEST_FORM_SECRET on both the dashboard and the API. No ticket was created.",
    );
  }

  const input = checked.data;
  const prepared = await prepare(submission);
  const body = JSON.stringify({
    message_id: `test-form-${crypto.randomUUID()}@support-copilot.local`,
    from_email: input.from_email,
    from_name: input.from_name || null,
    subject: input.subject,
    text: input.text,
    ...(prepared.length > 0 ? { attachments: prepared } : {}),
  });
  const headers = await signedHeaders(secret, "POST", TEST_FORM_PATH, body);
  const result = await apiRequest(TEST_FORM_PATH, intakeResult, {
    method: "POST",
    rawBody: { body, headers },
    withToken: false,
    timeoutMs: submission.files.length > 0 ? 60_000 : 15_000,
  });
  if (result.ok) return { ok: true, ticketId: result.data.ticket_id, created: result.data.created };

  const error = result.error;
  switch (error.kind) {
    case "rate_limited":
      return refusal(
        "attention",
        "The test form has reached its limit for now",
        `No ticket was created. Try again in about ${retryAfterMinutes(error.retryAfterS)} minutes. Your text is kept.`,
      );
    case "too_large":
      return attachmentRefusal([
        tooLargeResponseCopy(sent, limits, apiDemo === true || uploadsAllowed === false),
      ]);
    case "validation": {
      const attachmentErrors = attachmentIssueCopy(error.issues ?? [], sent, limits);
      const fieldErrors: FieldErrors = {};
      for (const item of error.fieldErrors) {
        if (isFormField(item.field)) fieldErrors[item.field] ??= apiFieldMessage(item.message);
      }
      if (Object.keys(fieldErrors).length > 0 || attachmentErrors.length > 0)
        return { ok: false, fieldErrors, notice: null, attachmentErrors };
      return API_REFUSED;
    }
    case "unavailable": {
      const turnedOff =
        error.code === "test_form_turned_off" || (error.detail?.includes("turned off") ?? false);
      return refusal(
        "danger",
        turnedOff
          ? "The test form is turned off"
          : "Support Copilot can't reach its database right now",
        turnedOff
          ? "No ticket was created. An operator can turn it on in the API settings."
          : "No ticket was created. Your text is kept; try again in a moment.",
      );
    }
    case "not_configured":
      return refusal(
        "danger",
        "The API refused the test form's signature",
        "Check that TEST_FORM_SECRET is the same on the dashboard and the API. No ticket was created.",
      );
    case "unreachable":
    case "timeout":
      return refusal(
        "danger",
        "Can't reach the Support Copilot API",
        "Check that the API is running, then try again. Your text is kept.",
      );
    default:
      return NOT_CREATED;
  }
}

function apiFieldMessage(message: string): string {
  const text = message.replace(/^Value error, /, "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
