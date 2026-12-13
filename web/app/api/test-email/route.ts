import { NextResponse } from "next/server";
import { FALLBACK_LIMITS, requestTooLargeCopy } from "@/lib/attachments";
import { NO_STORE } from "@/lib/server/route-auth";
import { getSession } from "@/lib/server/session";
import {
  ATTACHMENTS_NOT_SENT,
  attachmentRefusal,
  isSampleId,
  MAX_ATTACHMENT_ITEMS,
  SESSION_ENDED,
  submitTestEmail,
  type TestEmailSubmission,
  testEmailLimitRefusal,
  UPLOAD_BODY_LIMIT,
} from "@/lib/server/test-email";
import type { TestEmailResult } from "@/lib/test-email";

const TEXT_FIELDS = ["from_email", "from_name", "subject", "text"] as const;

function reply(result: TestEmailResult, status = 200) {
  return NextResponse.json(result, { status, headers: NO_STORE });
}

const tooLarge = () => reply(attachmentRefusal([requestTooLargeCopy(FALLBACK_LIMITS)]), 413);

async function readCapped(
  request: Request,
  limit: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

function submissionFrom(form: FormData): TestEmailSubmission | null {
  const values: Record<string, string> = {};
  for (const name of TEXT_FIELDS) {
    const value = form.get(name) ?? "";
    if (typeof value !== "string") return null;
    values[name] = value;
  }
  const samples = form.getAll("sample_id");
  const files = form.getAll("file");
  if (samples.length + files.length > MAX_ATTACHMENT_ITEMS) return null;
  if (!samples.every(isSampleId)) return null;
  if (!files.every((file): file is File => file instanceof File)) return null;
  return {
    values: {
      from_email: values.from_email ?? "",
      from_name: values.from_name ?? "",
      subject: values.subject ?? "",
      text: values.text ?? "",
    },
    samples,
    files,
  };
}

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin")
    return NextResponse.json({ error: "cross_site" }, { status: 403, headers: NO_STORE });
  const session = await getSession();
  if (!session) return reply(SESSION_ENDED, 401);
  const limited = await testEmailLimitRefusal(session);
  if (limited) return reply(limited, 429);

  const type = request.headers.get("content-type") ?? "";
  if (!type.startsWith("multipart/form-data"))
    return reply(attachmentRefusal([ATTACHMENTS_NOT_SENT]), 415);
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > UPLOAD_BODY_LIMIT) return tooLarge();
  const body = await readCapped(request, UPLOAD_BODY_LIMIT);
  if (!body) return tooLarge();

  const form = await new Response(body, { headers: { "content-type": type } })
    .formData()
    .catch(() => null);
  const submission = form ? submissionFrom(form) : null;
  if (!submission) return reply(attachmentRefusal([ATTACHMENTS_NOT_SENT]), 400);
  return reply(await submitTestEmail(session, submission, { limitChecked: true }));
}
