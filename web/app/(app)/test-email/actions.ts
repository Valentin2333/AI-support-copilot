"use server";

import {
  attachmentIssueCopy,
  FALLBACK_LIMITS,
  isDemoForm,
  type SentAttachment,
  submitProblems,
  tooLargeResponseCopy,
} from "@/lib/attachments";
import { type AttachmentLimits, intakeResult } from "@/lib/schemas";
import { apiRequest } from "@/lib/server/api";
import { readDashboardConfig } from "@/lib/server/data";
import { testFormSecret, webDemoFlag } from "@/lib/server/env";
import { limitTestEmail } from "@/lib/server/limits";
import { getSession } from "@/lib/server/session";
import {
  type AttachmentInput,
  type FieldErrors,
  isFormField,
  retryAfterMinutes,
  type TestEmailResult,
  type TestEmailValues,
  validateTestEmail,
} from "@/lib/test-email";
import { signedHeaders, TEST_FORM_PATH } from "@/lib/webhook-signing";

type PreparedAttachment =
  | { sample_id: string }
  | { filename: string; content_type: string | null; data_base64: string };

const SAMPLE_ID = /^[A-Za-z0-9._-]{1,80}$/;

function describeAttachments(attachments: unknown): {
  inputs: AttachmentInput[];
  sent: SentAttachment[];
} | null {
  if (attachments === undefined) return { inputs: [], sent: [] };
  if (!Array.isArray(attachments) || attachments.length > 20) return null;
  const inputs: AttachmentInput[] = [];
  const sent: SentAttachment[] = [];
  for (const item of attachments) {
    if (item && typeof item === "object" && "file" in item && item.file instanceof File) {
      inputs.push({ file: item.file });
      sent.push({ kind: "file", name: item.file.name, size: item.file.size });
    } else if (
      item &&
      typeof item === "object" &&
      "sample_id" in item &&
      typeof item.sample_id === "string" &&
      SAMPLE_ID.test(item.sample_id)
    ) {
      inputs.push({ sample_id: item.sample_id });
      sent.push({ kind: "sample", name: item.sample_id });
    } else {
      return null;
    }
  }
  return { inputs, sent };
}

async function prepare(inputs: AttachmentInput[]): Promise<PreparedAttachment[]> {
  return Promise.all(
    inputs.map(async (input) =>
      "file" in input
        ? {
            filename: input.file.name,
            content_type: input.file.type || null,
            data_base64: Buffer.from(await input.file.arrayBuffer()).toString("base64"),
          }
        : { sample_id: input.sample_id },
    ),
  );
}

function attachmentRefusal(messages: string[]): TestEmailResult {
  return { ok: false, fieldErrors: {}, notice: null, attachmentErrors: messages };
}

export async function createTestEmail(
  values: TestEmailValues,
  attachments?: AttachmentInput[],
): Promise<TestEmailResult> {
  const session = await getSession();
  if (!session) {
    return refusal(
      "danger",
      "Your session ended",
      "Sign in again to continue. Your text was not sent.",
    );
  }
  const checked = validateTestEmail({
    from_email: String(values?.from_email ?? ""),
    from_name: String(values?.from_name ?? ""),
    subject: String(values?.subject ?? ""),
    text: String(values?.text ?? ""),
  });
  if (!checked.ok) return { ok: false, fieldErrors: checked.errors, notice: null };

  const described = describeAttachments(attachments);
  if (!described)
    return attachmentRefusal([
      "The attachments could not be sent. Check them against the limits above and try again.",
    ]);
  const config = await readDashboardConfig();
  const limits: AttachmentLimits = config?.attachments ?? FALLBACK_LIMITS;
  const apiDemo = config?.demo_mode ?? null;
  const demo = isDemoForm({
    webDemo: webDemoFlag(),
    apiDemo,
    uploadsAllowed: config?.attachments?.uploads_allowed ?? null,
  });
  const titles = new Map(
    (config?.sample_documents ?? []).map((sample) => [sample.id, sample.title]),
  );
  const sent = described.sent.map((item) =>
    item.kind === "sample" ? { ...item, name: titles.get(item.name) ?? item.name } : item,
  );
  const problems = submitProblems(sent, limits, demo);
  if (problems.length > 0) return attachmentRefusal(problems);

  const limit = await limitTestEmail(session.sid);
  if (!limit.ok) {
    return refusal(
      "attention",
      "Too many test emails in a short time",
      `No ticket was created. Wait ${limit.retryAfterS} seconds, then try again. Your text is kept.`,
    );
  }

  const secret = testFormSecret();
  if (!secret) {
    return refusal(
      "danger",
      "The test form is not configured",
      "Set TEST_FORM_SECRET on both the dashboard and the API. No ticket was created.",
    );
  }

  const input = checked.data;
  const prepared = await prepare(described.inputs);
  const body = JSON.stringify({
    message_id: `test-form-${crypto.randomUUID()}@support-copilot.local`,
    from_email: input.from_email,
    from_name: input.from_name || null,
    subject: input.subject,
    text: input.text,
    ...(prepared.length > 0 ? { attachments: prepared } : {}),
  });
  const headers = await signedHeaders(secret, "POST", TEST_FORM_PATH, body);
  const uploads = sent.some((item) => item.kind === "file");
  const result = await apiRequest(TEST_FORM_PATH, intakeResult, {
    method: "POST",
    rawBody: { body, headers },
    withToken: false,
    timeoutMs: uploads ? 60_000 : 15_000,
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
        tooLargeResponseCopy(sent, limits, apiDemo === true || !limits.uploads_allowed),
      ]);
    case "validation": {
      const attachmentErrors = attachmentIssueCopy(error.issues ?? [], sent, limits);
      const fieldErrors: FieldErrors = {};
      for (const item of error.fieldErrors) {
        if (isFormField(item.field)) fieldErrors[item.field] ??= apiFieldMessage(item.message);
      }
      if (Object.keys(fieldErrors).length > 0 || attachmentErrors.length > 0)
        return { ok: false, fieldErrors, notice: null, attachmentErrors };
      return refusal(
        "danger",
        "The API refused this email",
        `${error.detail ?? "Check the fields and try again."}`,
      );
    }
    case "unavailable":
      return refusal(
        "danger",
        error.detail?.includes("turned off")
          ? "The test form is turned off"
          : "Support Copilot can't reach its database right now",
        error.detail?.includes("turned off")
          ? "No ticket was created. An operator can turn it on in the API settings."
          : "No ticket was created. Your text is kept; try again in a moment.",
      );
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
      return refusal(
        "danger",
        "The test email could not be created",
        "Try again. If it keeps happening, check the API logs.",
      );
  }
}

function refusal(tone: "danger" | "attention", title: string, body: string): TestEmailResult {
  return { ok: false, fieldErrors: {}, notice: { tone, title, body } };
}

function apiFieldMessage(message: string): string {
  const text = message.replace(/^Value error, /, "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
