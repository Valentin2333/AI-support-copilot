import { expect, type Page, test } from "@playwright/test";
import {
  type AttachmentPayload,
  createTestFormTicket,
  type Email,
  getTicket,
  OPERATOR,
  openTicket,
  querySql,
  rejectThroughApi,
  runSql,
  waitUntilProcessed,
} from "./support";

const EMMA = { from_email: "emma.janssens@example.com", from_name: "Emma Janssens" };

const CLEAN: Email = {
  ...EMMA,
  subject: "Invoice attached",
  text: "Hi, please see the attached invoice and tell me when it arrives.",
};

const MISMATCH: Email = {
  from_email: "pablo.navarro@example.com",
  from_name: "Pablo Navarro",
  subject: "My invoice shows a different total",
  text: "Hello, the invoice I got shows a different total from what I paid. Can you check it?",
};

const OTHER: Email = {
  ...EMMA,
  subject: "Invoices",
  text: "Hi, please see the attached files and tell me when my order arrives.",
};

type ApiField = {
  name: string;
  verdict: string;
  blocks_approval: boolean;
  confirmed_value: string | null;
  confirmed_by: string | null;
};
type ApiDocument = { id: string; filename: string; status: string; fields: ApiField[] };

async function processedTicket(email: Email, tag: string, attachments: AttachmentPayload[]) {
  const created = await createTestFormTicket(email, tag, attachments);
  const ticket = await waitUntilProcessed(created.id);
  expect(ticket.status).toBe("awaiting_approval");
  return { ...created, documents: ticket.documents as ApiDocument[] };
}

const sample = (id: string): AttachmentPayload => ({ sample_id: id });

async function apiField(id: string, name: string): Promise<ApiField | undefined> {
  const ticket = await getTicket(id);
  const [document] = ticket.documents as ApiDocument[];
  return document?.fields.find((field) => field.name === name);
}

function statusRegion(page: Page) {
  return page.getByTestId("status-region");
}

function fieldRow(page: Page, name: string) {
  return page.getByTestId("documents").locator(`[data-testid="field-row"][data-field="${name}"]`);
}

function documentsSection(page: Page) {
  return page.getByTestId("documents");
}

async function pressInPage(page: Page, key: string) {
  await page.locator("#ticket-subject").focus();
  await page.keyboard.press(key);
}

test.describe("documents", () => {
  test("a clean invoice: checks passed, found through the attachment, nothing to check", async ({
    page,
  }) => {
    const { id } = await processedTicket(CLEAN, "docs-clean", [sample("invoice-1042")]);
    await openTicket(page, id);

    const section = documentsSection(page);
    await expect(section.getByRole("heading", { level: 2, name: "Documents" })).toBeVisible();
    await expect(
      section.getByRole("heading", { level: 3, name: "invoice-INV-1042.pdf" }),
    ).toBeVisible();
    await expect(page.getByTestId("documents-summary")).toHaveText(
      "1 attachment. Nothing needs checking.",
    );
    await expect(section.getByTestId("check-unit")).toHaveCount(0);
    await expect(fieldRow(page, "order_number")).toContainText("#1042");
    await expect(fieldRow(page, "order_number")).toContainText("Checks passed");
    await expect(fieldRow(page, "total_amount")).toContainText("€197.00");
    await expect(section).toContainText(
      "Not checked. Shown for reference; the agent never uses these values.",
    );
    await expect(page.getByTestId("found-through")).toHaveText(
      "Found through the order number on invoice-INV-1042.pdf.",
    );
    await expect(page.getByTestId("approval-blocked")).toHaveCount(0);
  });

  test("an unsure total blocks approval until it is confirmed", async ({ page }) => {
    const { id } = await processedTicket(MISMATCH, "docs-confirm", [
      sample("invoice-1046-amount-mismatch"),
    ]);
    await openTicket(page, id);

    const blocked = page.getByTestId("approval-blocked");
    await expect(blocked).toContainText("Approval is blocked: 1 document field needs checking.");
    await expect(page.getByTestId("documents-summary")).toHaveText(
      "1 field needs checking before you can approve.",
    );
    const total = fieldRow(page, "total_amount");
    await expect(total).toContainText("Needs checking");
    await expect(total.getByTestId("field-reasons")).toContainText(
      "Does not match the order total of €98.10.",
    );

    const primary = page.getByTestId("decision-bar").getByRole("button", { name: /approve/i });
    await expect(primary).toHaveAttribute("aria-disabled", "true");
    await expect(primary).toHaveAttribute("aria-describedby", "approval-blocked");
    await primary.click({ force: true });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(statusRegion(page)).toHaveText(
      "Approval is blocked: 1 document field needs checking.",
    );
    await pressInPage(page, "a");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await blocked.getByRole("button", { name: "Check the first field" }).click();
    const confirm = page.getByRole("button", { name: "Confirm total €109.00" });
    await expect(confirm).toBeFocused();

    await confirm.click();
    await expect(statusRegion(page)).toHaveText(
      "Total confirmed. All document fields are checked. You can now approve the reply.",
    );
    await expect(total).toContainText("Confirmed");
    await expect(total.getByTestId("field-byline")).toContainText(`Confirmed by ${OPERATOR}`);
    await expect(page.getByRole("button", { name: "Change total" })).toBeFocused();
    await expect(blocked).toHaveCount(0);
    await expect(primary).not.toHaveAttribute("aria-disabled", "true");

    const saved = await apiField(id, "total_amount");
    expect(saved).toMatchObject({ confirmed_value: "109.00", confirmed_by: OPERATOR });
    expect((await getTicket(id)).status).toBe("awaiting_approval");

    await page.getByRole("button", { name: "Change total" }).click();
    const form = page.getByTestId("correction-form");
    await expect(form.getByLabel("Correct total")).toBeFocused();
    await form.getByRole("button", { name: "Save correction" }).click();
    await expect(statusRegion(page)).toHaveText("Nothing changed.");
    await expect(form).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Change total" })).toBeFocused();
  });

  test("a corrected total reprocesses the ticket, after the reply editor is discarded", async ({
    page,
  }) => {
    const { id } = await processedTicket(MISMATCH, "docs-correct", [
      sample("invoice-1046-amount-mismatch"),
    ]);
    await openTicket(page, id);

    const opener = page.getByRole("button", { name: "Correct total" });
    await opener.click();
    const form = page.getByTestId("correction-form");
    const input = form.getByLabel("Correct total");
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("109.00");
    await expect(form).toContainText(
      "If you change a value, saving reprocesses the ticket: the agent checks it again and writes a new draft.",
    );

    await input.fill("€98");
    await form.getByRole("button", { name: "Save correction" }).click();
    await expect(form).toContainText(
      "Enter an amount like 84.00: digits, then a dot or comma and up to two decimals, without a currency sign.",
    );
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(input).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(form).toHaveCount(0);
    await expect(opener).toBeFocused();
    expect((await apiField(id, "total_amount"))?.confirmed_value).toBeNull();

    await page.getByRole("button", { name: "Edit reply" }).click();
    await page
      .getByRole("textbox", { name: /Reply/ })
      .fill("Hi Pablo,\n\nA draft of my own.\n\nDana");

    await opener.click();
    await input.fill("98,1");
    await input.press("Control+Enter");
    const discard = page.getByTestId("discard-for-check-dialog");
    await expect(discard).toBeVisible();
    await expect(discard).toContainText(
      "Saving this check reprocesses the ticket, and the agent writes a new draft. Your changes to the reply will be lost.",
    );
    await discard.getByRole("button", { name: "Keep editing" }).click();
    await expect(discard).toBeHidden();
    expect((await apiField(id, "total_amount"))?.confirmed_value).toBeNull();
    await expect(page.getByRole("textbox", { name: /Reply/ })).toHaveValue(/A draft of my own/);

    await form.getByRole("button", { name: "Save correction" }).click();
    await discard.getByRole("button", { name: "Discard edits and save" }).click();
    await expect(statusRegion(page)).toHaveText(
      "Total corrected. The ticket is being processed again with the new values.",
    );
    await expect(page.getByRole("textbox", { name: /Reply/ })).toHaveCount(0);

    await waitUntilProcessed(id);
    const total = fieldRow(page, "total_amount");
    await expect(total).toContainText("Corrected", { timeout: 30_000 });
    await expect(total).toContainText("€98.10");
    expect(await apiField(id, "total_amount")).toMatchObject({
      confirmed_value: "98.10",
      confirmed_by: OPERATOR,
    });

    const history = page.getByTestId("check-history");
    await history.getByRole("button", { name: /Check history/ }).click();
    await expect(history).toContainText(
      `${OPERATOR} corrected total on invoice-INV-1046.pdf from €109.00 to €98.10.`,
    );
  });

  test("total and currency are confirmed together; another customer's order number reprocesses", async ({
    page,
  }) => {
    const { id } = await processedTicket(OTHER, "docs-pair", [
      sample("invoice-1050-other-customer"),
    ]);
    await openTicket(page, id);

    await expect(page.getByTestId("approval-blocked")).toContainText(
      "Approval is blocked: 4 document fields need checking.",
    );
    const section = documentsSection(page);
    await expect(section).toContainText("Total and currency are checked together.");
    await expect(section.getByTestId("order-number-guidance")).toHaveText(
      "Confirming sends the ticket back to the agent with this number: the agent keeps the order out of the reply and the ticket gets the security reason “Order belongs to another email”. The total, currency and date then can't be checked against an order, so you confirm them yourself.",
    );
    await expect(section).not.toContainText("Confirming looks up this order");

    await page.getByRole("button", { name: "Correct total and currency" }).click();
    const form = page.getByTestId("correction-form");
    await expect(form.getByRole("group", { name: "Correct total and currency" })).toBeVisible();
    await expect(form.getByLabel("Total", { exact: true })).toBeFocused();
    await form.getByLabel("Currency", { exact: true }).fill("EU");
    await form.getByRole("button", { name: "Save correction" }).click();
    await expect(form).toContainText("Enter a three-letter currency code such as EUR, GBP or USD.");
    await expect(form.getByLabel("Currency", { exact: true })).toBeFocused();
    await form.getByRole("button", { name: "Cancel" }).click();

    const pairConfirm = page.getByRole("button", {
      name: "Confirm total and currency, €312.95 EUR",
    });
    await expect(pairConfirm).toHaveText("Confirm total and currency");
    await pairConfirm.click();
    await expect(statusRegion(page)).toHaveText(
      "Total and currency confirmed. 2 document fields still need checking.",
    );
    await expect(page.getByRole("button", { name: "Change total and currency" })).toBeFocused();
    expect(await apiField(id, "currency")).toMatchObject({ confirmed_value: "EUR" });
    expect(await apiField(id, "total_amount")).toMatchObject({ confirmed_value: "312.95" });

    const badges = await section
      .locator('[data-testid="checked-fields"] [data-testid="field-row"] > dd:nth-of-type(2)')
      .evaluateAll((cells) =>
        cells.map((cell) => {
          const badge = cell.firstElementChild?.getBoundingClientRect();
          return { left: Math.round(badge?.left ?? -1), text: cell.textContent };
        }),
      );
    expect(new Set(badges.map((badge) => badge.text)).size).toBeGreaterThan(1);
    expect(new Set(badges.map((badge) => badge.left)).size).toBe(1);
    await page.getByRole("button", { name: "Confirm anyway order number #1050" }).click();
    await expect(statusRegion(page)).toHaveText(
      "Order number confirmed. The ticket is being processed again to look up this order.",
    );
    await expect(
      page.getByText(
        /The agent is processing this ticket again with the order number you confirmed/,
      ),
    ).toBeVisible();
    await waitUntilProcessed(id);
    await expect(fieldRow(page, "order_number")).toContainText("Confirmed", { timeout: 30_000 });
  });

  test("approval refused by the API when a field needs checking after the page loaded", async ({
    page,
  }) => {
    const { id, documents } = await processedTicket(CLEAN, "docs-409", [sample("invoice-1042")]);
    const [document] = documents;
    if (!document) throw new Error("no document");
    await openTicket(page, id);
    await expect(page.getByTestId("approval-blocked")).toHaveCount(0);

    runSql(
      `UPDATE document_fields SET verdict = 'unsure', reasons = '[{"code":"amount_mismatch","expected":"1.00"}]'::jsonb WHERE document_id = '${document.id}' AND name = 'total_amount'`,
    );
    await pressInPage(page, "a");
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Approve", exact: true }).click();
    const alert = page
      .getByRole("alert")
      .filter({ hasText: "Approval was refused because 1 document field still needs checking." });
    await expect(alert).toContainText("Nothing was sent.");
    const reload = alert.getByRole("button", { name: "Reload" });
    await expect(reload).toBeFocused();
    expect((await getTicket(id)).status).toBe("awaiting_approval");

    await reload.click();
    await expect(page.getByTestId("approval-blocked")).toContainText(
      "Approval is blocked: 1 document field needs checking.",
    );
    await expect(fieldRow(page, "total_amount")).toContainText(
      "Does not match the order total of €1.00.",
    );
    await expect(
      page.getByTestId("approval-blocked").getByRole("button", { name: "Check the first field" }),
    ).toBeFocused();
    await expect(statusRegion(page)).toHaveText(
      "Approval is blocked: 1 document field needs checking.",
    );
  });

  test("after Reload on a refused approval that no longer blocks, focus goes to the primary button", async ({
    page,
  }) => {
    const { id, documents } = await processedTicket(CLEAN, "docs-409-cleared", [
      sample("invoice-1042"),
    ]);
    const [document] = documents;
    if (!document) throw new Error("no document");
    await openTicket(page, id);
    const where = `WHERE document_id = '${document.id}' AND name = 'total_amount'`;
    runSql(
      `UPDATE document_fields SET verdict = 'unsure', reasons = '[{"code":"amount_mismatch","expected":"1.00"}]'::jsonb ${where}`,
    );
    await pressInPage(page, "a");
    await page.getByRole("dialog").getByRole("button", { name: "Approve", exact: true }).click();
    const reload = page.getByRole("alert").getByRole("button", { name: "Reload" });
    await expect(reload).toBeFocused();
    runSql(`UPDATE document_fields SET verdict = 'sure', reasons = '[]'::jsonb ${where}`);

    await reload.click();
    await expect(page.getByRole("alert").getByRole("button", { name: "Reload" })).toHaveCount(0);
    const primary = page.locator("[data-decision-primary]");
    await expect(primary).not.toHaveAttribute("aria-disabled", "true");
    await expect(primary).toBeFocused();
    await expect(statusRegion(page)).toHaveText("Nothing blocks approval any more.");
    await expect(page.locator("body")).not.toBeFocused();
  });

  const ERRORS: {
    name: string;
    change: (id: string, documentId: string) => Promise<void> | void;
    text: RegExp;
    action: "Reload" | "Back to inbox";
  }[] = [
    {
      name: "ticket_processing",
      change: (id) => runSql(`UPDATE tickets SET status = 'processing' WHERE id = '${id}'`),
      text: /^The agent is processing this ticket again, so nothing was saved\. Check the fields when it has finished\.$/,
      action: "Reload",
    },
    {
      name: "ticket_not_awaiting_approval",
      change: (id) => rejectThroughApi(id),
      text: /^This ticket was decided or changed while you were checking it\. Nothing was saved\. Reload to see its current state\.$/,
      action: "Reload",
    },
    {
      name: "document_not_found",
      change: (_id, documentId) =>
        runSql(`DELETE FROM ticket_documents WHERE id = '${documentId}'`),
      text: /^This attachment is no longer on the ticket\. Nothing was saved\.$/,
      action: "Reload",
    },
    {
      name: "field_not_found",
      change: (_id, documentId) =>
        runSql(
          `DELETE FROM document_fields WHERE document_id = '${documentId}' AND name = 'total_amount'`,
        ),
      text: /^This value is no longer on the attachment\. Nothing was saved\.$/,
      action: "Reload",
    },
    {
      name: "field_changed",
      change: (_id, documentId) =>
        runSql(
          `UPDATE document_fields SET confirmed_value = '98.10', confirmed_by = 'Another Reviewer', confirmed_at = now() WHERE document_id = '${documentId}' AND name = 'total_amount'`,
        ),
      text: /^Someone else changed the total on this attachment while you were checking it\. Nothing was saved\. Reload to see the new value, then check it again\.$/,
      action: "Reload",
    },
    {
      name: "ticket_not_found",
      change: (id) => runSql(`DELETE FROM tickets WHERE id = '${id}'`),
      text: /^This ticket no longer exists( \(the public demo resets daily\))?\. Nothing was saved\.$/,
      action: "Back to inbox",
    },
  ];

  for (const error of ERRORS) {
    test(`a confirm refused with ${error.name} says nothing was saved`, async ({ page }) => {
      const { id, documents } = await processedTicket(MISMATCH, `docs-${error.name}`, [
        sample("invoice-1046-amount-mismatch"),
      ]);
      const [document] = documents;
      if (!document) throw new Error("no document");
      await openTicket(page, id);
      await error.change(id, document.id);

      await page.getByRole("button", { name: "Confirm total €109.00" }).click();
      const row = page.getByTestId("row-error");
      await expect(row).toBeVisible();
      await expect(row.getByText(error.text)).toBeVisible();
      await expect(
        row.getByRole(error.action === "Reload" ? "button" : "link", { name: error.action }),
      ).toBeFocused();
      if (error.name === "field_changed") {
        await row.getByRole("button", { name: "Reload" }).click();
        await expect(fieldRow(page, "total_amount").locator("dt")).toBeFocused();
        await expect(statusRegion(page)).toHaveText("Reloaded. Check the new value of the total.");
        await expect(page.getByTestId("row-error")).toHaveCount(0);
        await expect(fieldRow(page, "total_amount")).toContainText("€98.10");
      }
      if (error.name === "ticket_processing") {
        runSql(`UPDATE tickets SET status = 'awaiting_approval' WHERE id = '${id}'`);
        expect((await apiField(id, "total_amount"))?.confirmed_value).toBeNull();
      }
    });
  }

  test("320 px: long names, failures, many line items and an open pair form never scroll sideways", async ({
    page,
  }) => {
    const { id, documents } = await processedTicket(OTHER, "docs-reflow", [
      sample("invoice-1050-other-customer"),
      sample("photo-blurry"),
      sample("invoice-1041-four-pages"),
    ]);
    const invoice = documents.find((document) => document.filename === "invoice-INV-1050.pdf");
    if (!invoice) throw new Error("no invoice");
    expect(documents.map((document) => document.status).sort()).toEqual([
      "extracted",
      "failed",
      "too_large",
    ]);
    const longName = `${"Rechnung_Bestellung_1050_Quillmoss_Supply_Co_".repeat(3).slice(0, 116)}.pdf`;
    const items = Array.from({ length: 20 }, (_, index) => ({
      description:
        index === 0
          ? "Handwoven_lambswool_throw_with_extra_long_unbroken_product_identifier_ABCDEFGHIJ"
          : `Stoneware mug, Moss Glaze, set item ${index + 1}`,
      quantity: index + 1,
      amount: "12345.67",
    }));
    runSql(
      `UPDATE ticket_documents SET filename = '${longName}' WHERE id = '${invoice.id}'; ` +
        `UPDATE document_fields SET value = '${JSON.stringify(items)}' WHERE document_id = '${invoice.id}' AND name = 'line_items'; ` +
        `INSERT INTO ticket_events (ticket_id, kind, actor, document_id, field, value, previous_value) VALUES ('${id}', 'document_field_corrected', '${"Alexandra Konstantinopoulou-Vandersteen ".repeat(2).trim()}', '${invoice.id}', 'total_amount', '98765432.10', '312.95')`,
    );
    expect(querySql(`SELECT count(*) FROM ticket_events WHERE ticket_id = '${id}'`)).toBe("1");

    await page.setViewportSize({ width: 320, height: 800 });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await openTicket(page, id);
      const section = documentsSection(page);
      await expect(section.getByRole("heading", { level: 3, name: longName })).toBeVisible();
      await expect(section).toContainText(
        "It looks like an invoice, receipt or return label, but no order number, date, total or currency could be read from it.",
      );
      await expect(section).toContainText(
        "This PDF has 4 pages; only PDFs of up to 3 pages are read. Check the original file yourself.",
      );
      await section.getByRole("button", { name: "Show 15 more line items" }).click();
      await expect(section.getByTestId("line-items").getByRole("listitem")).toHaveCount(20);
      await section.getByRole("button", { name: /Check history/ }).click();
      await expect(section.getByTestId("check-history")).toContainText("from €312.95 to");

      await page.getByRole("button", { name: "Correct total and currency" }).click();
      const form = page.getByTestId("correction-form");
      await form.getByLabel("Currency", { exact: true }).fill("");
      await form.getByRole("button", { name: "Save correction" }).click();
      await expect(form).toContainText("Enter the currency code, or cancel the correction.");

      const widths = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth,
        viewport: document.documentElement.clientWidth,
        section: (() => {
          const element = document.querySelector<HTMLElement>('[data-testid="documents"]');
          return element ? element.scrollWidth - element.clientWidth : -1;
        })(),
        outside: (() => {
          const box = document.querySelector('[data-testid="documents"]')?.getBoundingClientRect();
          if (!box) return ["no section"];
          return [
            ...document.querySelectorAll<HTMLElement>(
              '[data-testid="documents"] [data-testid="field-row"], [data-testid="correction-form"]',
            ),
          ]
            .filter((element) => {
              const rect = element.getBoundingClientRect();
              return rect.left < box.left - 0.5 || rect.right > box.right + 0.5;
            })
            .map((element) => element.dataset.field ?? element.dataset.testid ?? "?");
        })(),
      }));
      expect(widths.page, `${colorScheme}: page scrolls sideways`).toBeLessThanOrEqual(
        widths.viewport,
      );
      expect(widths.section, `${colorScheme}: Documents overflows`).toBeLessThanOrEqual(0);
      expect(widths.outside, `${colorScheme}: outside the Documents box`).toEqual([]);
    }
  });

  test("an order number in the wrong format can only be corrected", async ({ page }) => {
    const { id, documents } = await processedTicket(OTHER, "docs-format", [
      sample("invoice-1050-other-customer"),
    ]);
    const [document] = documents;
    if (!document) throw new Error("no document");
    runSql(
      `UPDATE document_fields SET value = 'INV-2024-0042', reasons = '[{"code":"invalid_format","expected":null}]'::jsonb WHERE document_id = '${document.id}' AND name = 'order_number'`,
    );
    await openTicket(page, id);
    const row = fieldRow(page, "order_number");
    await expect(row).toContainText("Does not look like an order number of this store.");
    await expect(row.getByRole("button", { name: /^Confirm/ })).toHaveCount(0);
    await page
      .getByTestId("approval-blocked")
      .getByRole("button", { name: "Check the first field" })
      .click();
    const correct = page.getByRole("button", { name: "Correct order number" });
    await expect(correct).toBeFocused();
    await expect(correct).toHaveAttribute(
      "aria-describedby",
      `doc-${document.id}-order_number-reasons`,
    );
    await correct.click();
    const form = page.getByTestId("correction-form");
    await form.getByLabel("Correct order number").fill("#1042");
    await form.getByRole("button", { name: "Save correction" }).click();
    await expect(statusRegion(page)).toHaveText(
      "Order number corrected. The ticket is being processed again with the new values.",
    );
    expect(await apiField(id, "order_number")).toMatchObject({ confirmed_value: "1042" });
  });

  test("1280 px: Check the first field focuses a Confirm button the bar does not cover", async ({
    page,
  }) => {
    const { id } = await processedTicket(MISMATCH, "docs-1280", [
      sample("invoice-1046-amount-mismatch"),
    ]);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openTicket(page, id);
    await page
      .getByTestId("approval-blocked")
      .getByRole("button", { name: "Check the first field" })
      .click();
    const confirm = page.getByRole("button", { name: "Confirm total €109.00" });
    await expect(confirm).toBeFocused();
    expect(await confirm.evaluate((element) => element.matches(":focus-visible"))).toBe(true);
    const button = await confirm.boundingBox();
    const bar = await page.getByTestId("decision-bar").boundingBox();
    if (!button || !bar) throw new Error("no layout");
    expect(button.y + button.height).toBeLessThanOrEqual(bar.y);
    expect(button.y).toBeGreaterThanOrEqual(0);
  });

  test("a pair changed by someone else falls back to the field's label after the refresh", async ({
    page,
  }) => {
    const { id, documents } = await processedTicket(OTHER, "docs-pair-changed", [
      sample("invoice-1050-other-customer"),
    ]);
    const invoice = documents.find((document) => document.filename === "invoice-INV-1050.pdf");
    if (!invoice) throw new Error("no invoice");
    await openTicket(page, id);
    const pairConfirm = page.getByRole("button", {
      name: "Confirm total and currency, €312.95 EUR",
    });
    await expect(pairConfirm).toBeVisible();
    runSql(
      `UPDATE document_fields SET confirmed_value = '300.00', confirmed_by = 'Another Reviewer', confirmed_at = now() WHERE document_id = '${invoice.id}' AND name = 'total_amount'`,
    );

    await pairConfirm.click();
    await expect(page.getByRole("button", { name: "Change total" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Confirm total and currency/ })).toHaveCount(0);
    const label = fieldRow(page, "total_amount").locator("dt");
    await expect(label).toBeFocused();
    await expect(statusRegion(page)).toHaveText(
      "Nothing was saved: someone else changed the total. Check the new value.",
    );
    await expect(page.locator("body")).not.toBeFocused();
    expect(await apiField(id, "currency")).toMatchObject({ confirmed_value: null });
  });

  test("order number sentences follow the field's reasons", async ({ page }) => {
    const { id, documents } = await processedTicket(
      {
        ...EMMA,
        subject: "Where is order #1042?",
        text: "Hi, where is my order #1042? The invoice is attached.",
      },
      "docs-order-sentences",
      [sample("invoice-1050-other-customer")],
    );
    const invoice = documents.find((document) => document.filename === "invoice-INV-1050.pdf");
    if (!invoice) throw new Error("no invoice");
    const setReasons = (reasons: string) =>
      runSql(
        `UPDATE document_fields SET verdict = 'unsure', confirmed_value = NULL, confirmed_by = NULL, confirmed_at = NULL, reasons = '${reasons}'::jsonb WHERE document_id = '${invoice.id}' AND name = 'order_number'`,
      );

    setReasons(
      '[{"code":"order_email_mismatch","expected":null},{"code":"conflicts_with_email","expected":"1042"}]',
    );
    await openTicket(page, id);
    const guidance = fieldRow(page, "order_number").getByTestId("order-number-guidance");
    await expect(guidance).toHaveText(
      "Confirming only records that the document shows this number: the agent keeps working with the order from the email, and the reply is not rewritten.",
    );
    await expect(
      page.getByRole("button", { name: "Confirm anyway order number #1050" }),
    ).toBeVisible();
    await expect(documentsSection(page)).not.toContainText("security reason");
    await expect(documentsSection(page)).not.toContainText("Confirming looks up this order");

    setReasons('[{"code":"conflicts_with_email","expected":"1042"}]');
    await openTicket(page, id);
    await expect(guidance).toHaveText(
      "Confirming only records that the document shows this number: the agent keeps working with the order from the email, and the reply is not rewritten.",
    );
    await expect(page.getByRole("button", { name: "Confirm order number #1050" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Confirm anyway/ })).toHaveCount(0);
  });

  test("forced colours: the blocked primary looks unavailable, an enabled one keeps a boundary", async ({
    page,
  }) => {
    const { id } = await processedTicket(MISMATCH, "docs-forced", [
      sample("invoice-1046-amount-mismatch"),
    ]);
    await page.emulateMedia({ forcedColors: "active" });
    await openTicket(page, id);
    const primary = page.getByTestId("decision-bar").getByRole("button", { name: /approve/i });
    const look = () =>
      primary.evaluate((element) => {
        const probe = (color: string) => {
          const span = document.createElement("span");
          span.style.color = color;
          document.body.append(span);
          const value = getComputedStyle(span).color;
          span.remove();
          return value;
        };
        const style = getComputedStyle(element);
        return {
          width: style.borderTopWidth,
          border: style.borderTopColor,
          text: style.color,
          grayText: probe("GrayText"),
          buttonText: probe("ButtonText"),
        };
      });
    const blocked = await look();
    expect(blocked.width).toBe("1px");
    expect(blocked.border).toBe(blocked.grayText);
    expect(blocked.text).toBe(blocked.grayText);

    await page.getByRole("button", { name: "Confirm total €109.00" }).click();
    await expect(primary).not.toHaveAttribute("aria-disabled", "true");
    const enabled = await look();
    expect(enabled.width).toBe("1px");
    expect(enabled.border).toBe(enabled.buttonText);
    expect(enabled.border).not.toBe(enabled.grayText);
  });
});
