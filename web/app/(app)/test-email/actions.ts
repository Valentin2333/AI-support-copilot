"use server";

import { getSession } from "@/lib/server/session";
import {
  ATTACHMENTS_NOT_SENT,
  attachmentRefusal,
  isSampleId,
  MAX_ATTACHMENT_ITEMS,
  SESSION_ENDED,
  submitTestEmail,
} from "@/lib/server/test-email";
import type { TestEmailResult, TestEmailValues } from "@/lib/test-email";

function sampleIds(samples: unknown): string[] | null {
  if (samples === undefined) return [];
  if (!Array.isArray(samples) || samples.length > MAX_ATTACHMENT_ITEMS) return null;
  return samples.every(isSampleId) ? samples : null;
}

export async function createTestEmail(
  values: TestEmailValues,
  samples?: string[],
): Promise<TestEmailResult> {
  const session = await getSession();
  if (!session) return SESSION_ENDED;
  const ids = sampleIds(samples);
  if (!ids) return attachmentRefusal([ATTACHMENTS_NOT_SENT]);
  return submitTestEmail(session, { values, samples: ids, files: [] });
}
