import { formatBytes, formatNumber, megabytes } from "./format";
import type { AttachmentLimits } from "./schemas";

export const FALLBACK_LIMITS: AttachmentLimits = {
  max_files: 3,
  max_file_bytes: 5_242_880,
  max_total_bytes: 10_485_760,
  max_pdf_pages: 3,
  max_image_pixels: 40_000_000,
  accepted_types: ["application/pdf", "image/png", "image/jpeg"],
  uploads_allowed: true,
};

export type FileFacts = { name: string; size: number; type: string };

export type SentAttachment =
  | { kind: "sample"; name: string }
  | { kind: "file"; name: string; size: number };

export const DEMO_UPLOAD_REFUSED =
  "The public demo accepts only the sample documents. Remove your own files and choose samples instead.";

export function isDemoForm(input: {
  webDemo: boolean;
  apiDemo: boolean | null;
  uploadsAllowed: boolean | null;
}): boolean {
  return input.webDemo || input.apiDemo === true || input.uploadsAllowed === false;
}

export function limitsHelper(limits: AttachmentLimits, demo: boolean): string {
  if (demo)
    return `Choose up to ${formatNumber(limits.max_files)} sample documents. Uploading your own files is turned off in the public demo.`;
  return `Up to ${formatNumber(limits.max_files)} files, ${megabytes(limits.max_file_bytes)} MB each and ${megabytes(limits.max_total_bytes)} MB in total. PDFs of up to ${formatNumber(limits.max_pdf_pages)} pages and PNG or JPEG images of up to ${formatNumber(Math.round(limits.max_image_pixels / 1_000_000))} megapixels are read; other files are attached but not read.`;
}

export function sampleKind(contentType: string): string {
  switch (contentType) {
    case "application/pdf":
      return "PDF";
    case "image/png":
      return "PNG image";
    case "image/jpeg":
      return "JPEG image";
    default:
      return "Not read by the agent";
  }
}

export function isReadType(type: string, limits: AttachmentLimits): boolean {
  return limits.accepted_types.includes(type);
}

export function shortName(name: string): string {
  const characters = [...name];
  return characters.length > 60 ? `${characters.slice(0, 60).join("")}…` : name;
}

const REFUSED_CHARACTER = /[\p{C}\p{Zl}\p{Zp}/\\]/u;
const SPACE_SEPARATOR = /\p{Zs}/u;

export function nameRefused(name: string): boolean {
  const characters = [...name];
  return (
    characters.length > 255 ||
    !name.trim() ||
    characters.some(
      (character) =>
        REFUSED_CHARACTER.test(character) || (character !== " " && SPACE_SEPARATOR.test(character)),
    )
  );
}

export function fileNameCopy(name: string): string {
  return `${shortName(name)} has a name that can't be sent: rename it with up to 255 characters and no slashes, then add it again.`;
}

export function tooManyCopy(limits: AttachmentLimits): string {
  return `You can attach at most ${formatNumber(limits.max_files)} files. Remove one before adding another.`;
}

export function totalTooLargeCopy(total: number, limits: AttachmentLimits): string {
  return `Together these files would be ${formatBytes(total)}. Attachments can be at most ${megabytes(limits.max_total_bytes)} MB in total.`;
}

export function requestTooLargeCopy(limits: AttachmentLimits): string {
  return `The attachments are too large to send together. Use fewer or smaller files, at most ${megabytes(limits.max_total_bytes)} MB in total.`;
}

export function fileProblem(file: FileFacts, limits: AttachmentLimits): string | null {
  if (nameRefused(file.name)) return fileNameCopy(file.name);
  if (file.size === 0) return `${file.name} is empty, so it was not added.`;
  if (file.size > limits.max_file_bytes)
    return `${file.name} is ${formatBytes(file.size)}. Each file can be at most ${megabytes(limits.max_file_bytes)} MB.`;
  return null;
}

export function pickFiles(
  picked: FileFacts[],
  current: { count: number; uploadedBytes: number },
  limits: AttachmentLimits,
): { accepted: number[]; errors: string[] } {
  const free = Math.max(0, limits.max_files - current.count);
  if (picked.length > free) {
    return {
      accepted: [],
      errors: [
        picked.length > 1 && free > 0
          ? `You chose ${formatNumber(picked.length)} files, but only ${formatNumber(free)} more fit. Choose fewer files.`
          : tooManyCopy(limits),
      ],
    };
  }
  const errors: string[] = [];
  const valid = picked.flatMap((file, index) => {
    const problem = fileProblem(file, limits);
    if (problem) errors.push(problem);
    return problem ? [] : [index];
  });
  const accepted: number[] = [];
  let total = current.uploadedBytes;
  const wanted = valid.reduce((sum, index) => sum + (picked[index]?.size ?? 0), total);
  let overTotal = false;
  for (const index of valid) {
    const size = picked[index]?.size ?? 0;
    if (total + size > limits.max_total_bytes) {
      overTotal = true;
      continue;
    }
    total += size;
    accepted.push(index);
  }
  if (overTotal) errors.push(totalTooLargeCopy(wanted, limits));
  return { accepted, errors };
}

export function submitProblems(
  sent: SentAttachment[],
  limits: AttachmentLimits,
  demo: boolean,
): string[] {
  const files = sent.filter((item) => item.kind === "file");
  if (demo && files.length > 0) return [DEMO_UPLOAD_REFUSED];
  if (sent.length > limits.max_files) return [tooManyCopy(limits)];
  const problems = files.flatMap((file) => {
    const problem = fileProblem({ name: file.name, size: file.size, type: "" }, limits);
    return problem ? [problem] : [];
  });
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total > limits.max_total_bytes) problems.push(totalTooLargeCopy(total, limits));
  return problems;
}

export type ValidationIssue = { loc: (string | number)[]; type: string | null };

export function attachmentIssueCopy(
  issues: ValidationIssue[],
  sent: SentAttachment[],
  limits: AttachmentLimits,
): string[] {
  const messages = new Set<string>();
  for (const issue of issues) {
    const at = issue.loc.indexOf("attachments");
    if (at === -1) {
      if (sent.length > 0 && issue.loc.length <= 1)
        messages.add(
          "The attachments could not be sent. Check them against the limits above and try again.",
        );
      continue;
    }
    const index = issue.loc[at + 1];
    const name = typeof index === "number" ? (sent[index]?.name ?? "An attachment") : null;
    const last = issue.loc.at(-1);
    if (issue.type === "demo_mode_upload") messages.add(DEMO_UPLOAD_REFUSED);
    else if (last === "sample_id")
      messages.add(
        "A sample document you chose is no longer available. Reload the page to see the current samples.",
      );
    else if (typeof index !== "number" && issue.type === "too_long")
      messages.add(tooManyCopy(limits));
    else if (last === "filename" && name) messages.add(fileNameCopy(name));
    else if (name && (last === "data_base64" || last === index))
      messages.add(`${name} could not be sent. Remove it and add it again.`);
    else
      messages.add(
        "The attachments could not be sent. Check them against the limits above and try again.",
      );
  }
  return [...messages];
}

export function tooLargeResponseCopy(
  sent: SentAttachment[],
  limits: AttachmentLimits,
  apiDemo: boolean,
): string {
  const files = sent.filter((item) => item.kind === "file");
  const uploaded = files.reduce((sum, file) => sum + file.size, 0);
  if (files.length > 0 && (apiDemo || uploaded <= limits.max_total_bytes))
    return DEMO_UPLOAD_REFUSED;
  return requestTooLargeCopy(limits);
}

export function countLine(
  count: number,
  uploadedBytes: number,
  hasFiles: boolean,
  limits: AttachmentLimits,
): string {
  const head = `${formatNumber(count)} of ${formatNumber(limits.max_files)} attachments`;
  if (!hasFiles) return head;
  return `${head} · ${formatBytes(uploadedBytes)} of ${megabytes(limits.max_total_bytes)} MB uploaded`;
}

export function atLimitCopy(limits: AttachmentLimits): string {
  return `You have chosen ${formatNumber(limits.max_files)} attachments. Remove one to add another.`;
}
