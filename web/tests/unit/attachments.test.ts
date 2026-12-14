import { describe, expect, it } from "vitest";
import {
  attachmentIssueCopy,
  countLine,
  DEMO_UPLOAD_REFUSED,
  FALLBACK_LIMITS,
  isDemoForm,
  limitsHelper,
  nameRefused,
  pickFiles,
  type SentAttachment,
  shortName,
  submitProblems,
  tooLargeResponseCopy,
} from "@/lib/attachments";
import { formatBytes, megabytes } from "@/lib/format";

const limits = FALLBACK_LIMITS;
const MIB = 1024 * 1024;

describe("sizes", () => {
  it.each([
    [1, "1 KB"],
    [1404, "2 KB"],
    [MIB - 1, "1,024 KB"],
    [MIB, "1 MB"],
    [5 * MIB, "5 MB"],
    [5 * MIB + 1, "5.1 MB"],
    [10 * MIB, "10 MB"],
  ])("%d bytes → %s", (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text);
  });

  it("megabytes rounds up to one decimal", () => {
    expect(megabytes(256 * 1024)).toBe("0.3");
  });
});

describe("demo mode for the test form", () => {
  it("the strictest of the web flag, the API flag and uploads_allowed", () => {
    expect(isDemoForm({ webDemo: false, apiDemo: false, uploadsAllowed: true })).toBe(false);
    expect(isDemoForm({ webDemo: true, apiDemo: false, uploadsAllowed: true })).toBe(true);
    expect(isDemoForm({ webDemo: false, apiDemo: true, uploadsAllowed: true })).toBe(true);
    expect(isDemoForm({ webDemo: false, apiDemo: null, uploadsAllowed: false })).toBe(true);
    expect(isDemoForm({ webDemo: false, apiDemo: null, uploadsAllowed: null })).toBe(false);
  });

  it("limits are stated up front", () => {
    expect(limitsHelper(limits, false)).toBe(
      "Up to 3 files, 5 MB each and 10 MB in total. PDFs of up to 3 pages and PNG or JPEG images of up to 40 megapixels are read; other files are attached but not read.",
    );
    expect(limitsHelper(limits, true)).toBe(
      "Choose up to 3 sample documents. Uploading your own files is turned off in the public demo.",
    );
  });
});

describe("choosing files", () => {
  const file = (name: string, size: number) => ({ name, size, type: "application/pdf" });

  it("refuses names the API refuses", () => {
    expect(nameRefused("invoice.pdf")).toBe(false);
    expect(nameRefused("a/b.pdf")).toBe(true);
    expect(nameRefused("bad\u0000.pdf")).toBe(true);
    expect(nameRefused("odd space.pdf")).toBe(true);
    expect(nameRefused("   ")).toBe(true);
    expect(nameRefused("x".repeat(256))).toBe(true);
    expect(shortName("y".repeat(70))).toBe(`${"y".repeat(60)}…`);
  });

  it("refuses empty and oversized files, keeps the rest", () => {
    const result = pickFiles(
      [file("a.pdf", 0), file("b.pdf", 6 * MIB), file("c.pdf", 100)],
      { count: 0, uploadedBytes: 0 },
      limits,
    );
    expect(result.accepted).toEqual([2]);
    expect(result.errors).toEqual([
      "a.pdf is empty, so it was not added.",
      "b.pdf is 6 MB. Each file can be at most 5 MB.",
    ]);
  });

  it("refuses more files than fit", () => {
    const result = pickFiles(
      [file("a.pdf", 1), file("b.pdf", 1)],
      { count: 2, uploadedBytes: 2 },
      limits,
    );
    expect(result).toEqual({
      accepted: [],
      errors: ["You chose 2 files, but only 1 more fit. Choose fewer files."],
    });
  });

  it("refuses files that push the total over the limit", () => {
    const result = pickFiles(
      [file("a.pdf", 4 * MIB), file("b.pdf", 4 * MIB)],
      { count: 0, uploadedBytes: 3 * MIB },
      limits,
    );
    expect(result.accepted).toEqual([0]);
    expect(result.errors).toEqual([
      "Together these files would be 11 MB. Attachments can be at most 10 MB in total.",
    ]);
  });

  it("the count line shows uploaded bytes only when there are files", () => {
    expect(countLine(1, 0, false, limits)).toBe("1 of 3 attachments");
    expect(countLine(2, 1404, true, limits)).toBe("2 of 3 attachments · 2 KB of 10 MB uploaded");
  });
});

describe("sending and API errors", () => {
  const sample: SentAttachment = { kind: "sample", name: "Invoice for order #1042" };
  const upload: SentAttachment = { kind: "file", name: "mine.pdf", size: 2048 };

  it("demo mode refuses uploads before calling the API", () => {
    expect(submitProblems([sample, upload], limits, true)).toEqual([DEMO_UPLOAD_REFUSED]);
    expect(submitProblems([sample], limits, true)).toEqual([]);
    expect(submitProblems([sample, upload], limits, false)).toEqual([]);
  });

  it("maps 422 issues by type and loc", () => {
    const sent = [sample, upload];
    expect(
      attachmentIssueCopy(
        [{ loc: ["body", "attachments", 1, "data_base64"], type: "demo_mode_upload" }],
        sent,
        limits,
      ),
    ).toEqual([DEMO_UPLOAD_REFUSED]);
    expect(
      attachmentIssueCopy(
        [{ loc: ["body", "attachments", 0, "sample_id"], type: "value_error" }],
        sent,
        limits,
      ),
    ).toEqual([
      "A sample document you chose is no longer available. Reload the page to see the current samples.",
    ]);
    expect(
      attachmentIssueCopy([{ loc: ["body", "attachments"], type: "too_long" }], sent, limits),
    ).toEqual(["You can attach at most 3 files. Remove one before adding another."]);
    expect(
      attachmentIssueCopy(
        [{ loc: ["body", "attachments", 1, "filename"], type: "value_error" }],
        sent,
        limits,
      ),
    ).toEqual([
      "mine.pdf has a name that can't be sent: rename it with up to 255 characters and no slashes, then add it again.",
    ]);
    expect(
      attachmentIssueCopy(
        [{ loc: ["body", "attachments", 1, "data_base64"], type: "value_error" }],
        sent,
        limits,
      ),
    ).toEqual(["mine.pdf could not be sent. Remove it and add it again."]);
    expect(
      attachmentIssueCopy([{ loc: ["body", "subject"], type: "missing" }], sent, limits),
    ).toEqual([]);
  });

  it("a 413 reads as the demo cap only when demo mode is known", () => {
    expect(tooLargeResponseCopy([upload], limits, true)).toBe(DEMO_UPLOAD_REFUSED);
    expect(tooLargeResponseCopy([upload], limits, false)).toBe(
      "The attachments are too large to send together. Use fewer or smaller files, at most 10 MB in total.",
    );
    expect(
      tooLargeResponseCopy([{ kind: "file", name: "big.pdf", size: 11 * MIB }], limits, false),
    ).toBe(
      "The attachments are too large to send together. Use fewer or smaller files, at most 10 MB in total.",
    );
    expect(tooLargeResponseCopy([sample], limits, false)).toBe(
      "The attachments are too large to send together. Use fewer or smaller files, at most 10 MB in total.",
    );
  });
});
