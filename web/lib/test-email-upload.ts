import { z } from "zod";
import { requestTooLargeCopy } from "./attachments";
import type { AttachmentLimits } from "./schemas";
import type { TestEmailResult, TestEmailValues } from "./test-email";

export const UPLOAD_PATH = "/api/test-email";

export const NOT_CREATED: TestEmailResult = {
  ok: false,
  fieldErrors: {},
  notice: {
    tone: "danger",
    title: "The test email could not be created",
    body: "Try again. If it keeps happening, check the API logs.",
  },
};

const uploadResult = z.union([
  z.object({ ok: z.literal(true), ticketId: z.string(), created: z.boolean() }),
  z.object({
    ok: z.literal(false),
    fieldErrors: z.record(z.string(), z.string()),
    notice: z
      .object({
        tone: z.enum(["danger", "attention"]),
        title: z.string(),
        body: z.string(),
      })
      .nullable(),
    attachmentErrors: z.array(z.string()).optional(),
  }),
]);

export function uploadForm(values: TestEmailValues, samples: string[], files: File[]): FormData {
  const form = new FormData();
  form.set("from_email", values.from_email);
  form.set("from_name", values.from_name);
  form.set("subject", values.subject);
  form.set("text", values.text);
  for (const sample of samples) form.append("sample_id", sample);
  for (const file of files) form.append("file", file, file.name);
  return form;
}

export async function readUploadResponse(
  response: Response,
  limits: AttachmentLimits,
): Promise<TestEmailResult> {
  const parsed = uploadResult.safeParse(await response.json().catch(() => null));
  if (parsed.success) return parsed.data as TestEmailResult;
  if (response.status === 413)
    return {
      ok: false,
      fieldErrors: {},
      notice: null,
      attachmentErrors: [requestTooLargeCopy(limits)],
    };
  return NOT_CREATED;
}

export async function uploadTestEmail(
  input: { values: TestEmailValues; samples: string[]; files: File[] },
  limits: AttachmentLimits,
  send: typeof fetch = fetch,
): Promise<TestEmailResult> {
  let response: Response;
  try {
    response = await send(UPLOAD_PATH, {
      method: "POST",
      body: uploadForm(input.values, input.samples, input.files),
    });
  } catch {
    return NOT_CREATED;
  }
  return readUploadResponse(response, limits);
}
