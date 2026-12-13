import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { getTicket } from "./support";

const DEMO = process.env.E2E_DEMO === "true";

const invoice1046 = () =>
  readFileSync(
    fileURLToPath(
      new URL("../../../api/seed/documents/invoice-1046-amount-mismatch.pdf", import.meta.url),
    ),
  );

async function openForm(page: Page) {
  await page.goto("/test-email");
  await page.waitForLoadState("networkidle");
  return page.getByTestId("attachments");
}

async function fillEmail(page: Page, subject: string) {
  await page.getByLabel("Customer email").fill("emma.janssens@example.com");
  await page.getByLabel("Subject (optional)").fill(subject);
  await page.getByLabel(/^Message/).fill("Hi, the invoice is attached. When does my order arrive?");
}

function sampleBox(page: Page, title: string) {
  return page.getByRole("checkbox", { name: new RegExp(`^${title.replace(/[#()]/g, "\\$&")}`) });
}

test.describe("test email attachments", () => {
  test("normal mode: limits up front, samples and an upload create a ticket with documents", async ({
    page,
  }) => {
    test.skip(DEMO, "uploads are off in the public demo");
    const attachments = await openForm(page);
    await expect(page.getByRole("group", { name: "Attachments (optional)" })).toBeVisible();
    await expect(attachments).toContainText(
      "Up to 3 files, 5 MB each and 10 MB in total. PDFs of up to 3 pages and PNG or JPEG images of up to 40 megapixels are read; other files are attached but not read.",
    );
    const upload = page.getByLabel("Upload files");
    await expect(upload).toBeVisible();

    await upload.setInputFiles({
      name: "empty.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.alloc(0),
    });
    await expect(page.getByTestId("attachments-error")).toHaveText(
      "empty.pdf is empty, so it was not added.",
    );

    await upload.setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("hello"),
    });
    const chosen = page.getByTestId("chosen-attachments");
    await expect(chosen).toContainText(
      "Not a PDF, PNG or JPEG, so it will be attached but not read.",
    );
    await page.getByRole("button", { name: "Remove notes.txt" }).click();
    await expect(chosen).toHaveCount(0);
    await expect(upload).toBeFocused();

    await sampleBox(page, "Invoice for order #1042").check();
    await upload.setInputFiles({
      name: "my-invoice.pdf",
      mimeType: "application/pdf",
      buffer: invoice1046(),
    });
    await expect(page.getByTestId("attachments-count")).toHaveText(
      "2 of 3 attachments · 2 KB of 10 MB uploaded",
    );
    await sampleBox(page, "Blurry photo of a receipt").check();
    await expect(attachments).toContainText(
      "You have chosen 3 attachments. Remove one to add another.",
    );
    await expect(sampleBox(page, "Invoice whose total doesn't match the order")).toBeDisabled();
    await expect(upload).toBeDisabled();
    await page.getByRole("button", { name: "Remove Blurry photo of a receipt" }).click();

    const subject = `Invoice attached [e2e upload ${Date.now()}]`;
    await fillEmail(page, subject);
    await page.getByRole("button", { name: "Create test ticket" }).click();
    await expect(page).toHaveURL(/\/tickets\/[0-9a-f-]{36}$/, { timeout: 60_000 });
    await expect(page.locator("#ticket-subject")).toHaveText(subject);
    const id = page.url().split("/").at(-1) ?? "";
    const ticket = await getTicket(id);
    const documents = ticket.documents as { filename: string; sample_id: string | null }[];
    expect(documents.map((document) => document.filename).sort()).toEqual([
      "invoice-INV-1042.pdf",
      "my-invoice.pdf",
    ]);
    expect(
      documents.find((document) => document.filename === "invoice-INV-1042.pdf")?.sample_id,
    ).toBe("invoice-1042");
    const section = page.getByTestId("documents");
    await expect(section.getByRole("heading", { level: 3 })).toHaveCount(2, { timeout: 30_000 });
  });

  test("demo mode: samples only, the upload is hidden", async ({ page }) => {
    test.skip(!DEMO, "needs the stack started with DEMO_MODE=true");
    const attachments = await openForm(page);
    await expect(attachments).toContainText(
      "Choose up to 3 sample documents. Uploading your own files is turned off in the public demo.",
    );
    await expect(page.getByLabel("Upload files")).toHaveCount(0);
    await expect(page.locator('input[type="file"]')).toHaveCount(0);

    await sampleBox(page, "Invoice for order #1042").check();
    await expect(page.getByTestId("attachments-count")).toHaveText("1 of 3 attachments");
    const subject = `Invoice attached [e2e demo sample ${Date.now()}]`;
    await fillEmail(page, subject);
    await page.getByRole("button", { name: "Create test ticket" }).click();
    await expect(page).toHaveURL(/\/tickets\/[0-9a-f-]{36}$/, { timeout: 60_000 });
    await expect(
      page
        .getByTestId("documents")
        .getByRole("heading", { level: 3, name: "invoice-INV-1042.pdf" }),
    ).toBeVisible({ timeout: 30_000 });
  });
});
