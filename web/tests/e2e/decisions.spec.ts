import { expect, type Page, test } from "@playwright/test";
import {
  createN8nTicket,
  createTestFormTicket,
  EMAILS,
  failDelivery,
  getTicket,
  OPERATOR,
  openTicket,
  runSql,
  waitUntilProcessed,
} from "./support";

async function needsApproval(email = EMAILS.unknownOrder, tag = "decision") {
  const created = await createTestFormTicket(email, tag);
  const ticket = await waitUntilProcessed(created.id);
  expect(ticket.status).toBe("awaiting_approval");
  return { ...created, ticket };
}

async function expectDecided(page: Page, label: RegExp) {
  const record = page.getByTestId("decision-record");
  await expect(record).toBeVisible();
  await expect(record).toContainText(label);
  await expect(record).toContainText(`by ${OPERATOR}`);
  await expect(page.getByTestId("decision-bar")).toHaveCount(0);
}

function markDraftPromisesMoney(id: string) {
  runSql(
    `UPDATE tickets SET approval_reasons = approval_reasons || '["draft_promises_money"]'::jsonb WHERE id = '${id}' AND status = 'awaiting_approval'`,
  );
}

test.describe("decisions", () => {
  test("quick approve with the a shortcut", async ({ page }) => {
    const { id } = await needsApproval();
    await openTicket(page, id);
    await expect(page.getByTestId("approval-slip")).toBeVisible();
    await page.locator("#ticket-subject").focus();
    await page.keyboard.press("a");
    const dialog = page.getByTestId("quick-approve-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "Approve this reply?" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Approve" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expectDecided(page, /Approved/);
    await expect(page.getByTestId("toast").first()).toContainText("Approved");
    await expect(page.getByTestId("reply-helper")).toHaveText("Approved as drafted.");
    expect((await getTicket(id)).status).toBe("approved");
  });

  test("a money-related reply needs the money dialog, and a money promise needs the checkbox", async ({
    page,
  }) => {
    const { id, ticket } = await needsApproval(EMAILS.refund, "money");
    expect(ticket.category).toBe("refund");
    markDraftPromisesMoney(id);
    await openTicket(page, id);
    await expect(page.getByTestId("approval-slip")).toHaveAttribute("data-risk", "money");

    await page.getByRole("button", { name: "Review and approve…" }).click();
    const dialog = page.getByTestId("money-approve-dialog");
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("heading", { name: "Approve a reply that involves money?" }),
    ).toBeFocused();
    const confirm = dialog.getByRole("button", { name: "Approve", exact: true });
    await expect(confirm).toBeDisabled();
    await expect(dialog.getByText("Tick the check above to continue.")).toBeVisible();

    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    expect((await getTicket(id)).status).toBe("awaiting_approval");

    await page.getByRole("button", { name: "Review and approve…" }).click();
    await dialog
      .getByLabel("I have checked the promise of money in this reply and it is intended.")
      .check();
    await dialog
      .getByLabel("Note for the record (optional)")
      .fill("Checked against the order: one mug, €12.");
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expectDecided(page, /Approved/);
    const decided = await getTicket(id);
    expect(decided.status).toBe("approved");
    expect(decided.decided_by).toBe(OPERATOR);
  });

  test("an edited money reply sends the editor's note only (one note per decision)", async ({
    page,
  }) => {
    const { id } = await needsApproval(EMAILS.refund, "money-edit");
    await openTicket(page, id);
    await page.getByRole("button", { name: "Edit reply" }).click();
    await page
      .getByRole("textbox", { name: /Reply/ })
      .fill("Hi Aoife,\n\nSorry about the mug. We will look at a refund for it.\n\nBest,\nDana");
    await page.locator("#reply-note").fill("Photo checked; one mug.");
    await page.getByRole("button", { name: "Review and save…" }).click();

    const dialog = page.getByTestId("money-approve-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Your note: Photo checked; one mug.")).toBeVisible();
    await expect(dialog.getByRole("textbox")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Save edited reply" }).click();

    await expectDecided(page, /Approved with edits/);
    const decided = await getTicket(id);
    expect(decided.decision_action).toBe("edit");
    expect(decided.decision_note).toBe("Photo checked; one mug.");
  });

  test("edit and save", async ({ page }) => {
    const { id } = await needsApproval(EMAILS.unknownOrder, "edit");
    await openTicket(page, id);
    await page.getByRole("button", { name: "Edit reply" }).click();
    const editor = page.getByRole("textbox", { name: /Reply/ });
    await expect(editor).toBeFocused();
    await editor.fill(
      "Hi Rachel,\n\nWe couldn't find order #9999. Could you check the number?\n\nBest,\nDana",
    );
    await page.getByRole("button", { name: "Save edited reply" }).click();
    await expectDecided(page, /Approved with edits/);
    await expect(page.getByRole("heading", { name: "Final reply (edited)" })).toBeVisible();
    await expect(page.getByTestId("reply-helper")).toHaveText(
      `Edited by ${OPERATOR} before approval.`,
    );
    await expect(page.getByRole("button", { name: "Show original AI draft" })).toBeVisible();
    await expect(page.getByTestId("reply-text").first()).toContainText(
      "We couldn't find order #9999",
    );
    const decided = await getTicket(id);
    expect(decided.decision_action).toBe("edit");
    expect(decided.final_reply).toContain("We couldn't find order #9999");
  });

  test("leaving with unsaved edits asks first", async ({ page }) => {
    const { id } = await needsApproval(EMAILS.unknownOrder, "discard");
    await openTicket(page, id);
    await page.getByRole("button", { name: "Edit reply" }).click();
    await page.getByRole("textbox", { name: /Reply/ }).fill("Unsaved text");
    await page.getByRole("link", { name: "Stats" }).first().click();
    const dialog = page.getByTestId("discard-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Keep editing" }).click();
    await expect(page).toHaveURL(new RegExp(`/tickets/${id}`));
    await expect(page.getByRole("textbox", { name: /Reply/ })).toHaveValue("Unsaved text");
  });

  test("reject with a reason", async ({ page }) => {
    const { id } = await needsApproval(EMAILS.unknownOrder, "reject");
    await openTicket(page, id);
    await page.getByRole("button", { name: "Reject…" }).click();
    const dialog = page.getByTestId("reject-dialog");
    await expect(dialog.getByLabel("Reason (optional)")).toBeFocused();
    await dialog.getByLabel("Reason (optional)").fill("Answered by phone.");
    await dialog.getByRole("button", { name: "Reject draft" }).click();
    await expectDecided(page, /Rejected/);
    await expect(page.getByTestId("toast").first()).toContainText(
      "Draft rejected. No reply will be sent.",
    );
    await expect(page.getByRole("heading", { name: "Rejected draft" })).toBeVisible();
    await expect(page.getByTestId("reply-helper")).toHaveText("Not sent.");
    await expect(page.getByRole("heading", { name: /Final reply/ })).toHaveCount(0);
    const decided = await getTicket(id);
    expect(decided.status).toBe("rejected");
    expect(decided.decision_note).toBe("Answered by phone.");
  });

  test("a failed reply can be retried (real outbox round trip)", async ({ page }) => {
    test.skip(process.env.E2E_DEMO === "true", "the demo never emails (public-demo.spec.ts)");
    const { id } = await createN8nTicket(EMAILS.unknownOrder, "retry");
    expect((await waitUntilProcessed(id)).status).toBe("awaiting_approval");
    await openTicket(page, id);
    await page.getByRole("button", { name: "Approve and send" }).click();
    await expectDecided(page, /Approved/);
    await expect(page.getByTestId("delivery")).toContainText("Queued");

    await failDelivery(id, "SMTP 550: mailbox unavailable");

    await page.goto("/inbox");
    const failedNotice = page.getByTestId("delivery-notice");
    await expect(failedNotice).toContainText(/\d+ repl(y|ies) not sent\. Show all tickets/);
    await expect(failedNotice).toContainText(
      /(Its ticket is|Their tickets are) marked “Send failed”/,
    );
    const showAll = failedNotice.getByRole("link", { name: "Show all tickets" });
    expect(await showAll.evaluate((link) => getComputedStyle(link).textDecorationLine)).toContain(
      "underline",
    );
    const box = await failedNotice.locator("> div").boundingBox();
    expect(box?.height ?? 0).toBeLessThanOrEqual(34);
    await showAll.click();
    await expect(page).toHaveURL(/view=all/);
    await expect(failedNotice).toContainText(/not sent\. Look for “Send failed”\./);
    await expect(failedNotice.getByRole("link")).toHaveCount(0);

    await page.goto(`/tickets/${id}`);
    await page.waitForLoadState("networkidle");
    const delivery = page.getByTestId("delivery");
    await expect(delivery).toContainText("Send failed");
    await expect(delivery).toContainText("SMTP 550: mailbox unavailable");
    await delivery.getByRole("button", { name: "Retry sending" }).click();
    await expect(delivery).toContainText("Queued");
    await expect(page.getByTestId("toast").first()).toContainText("Reply queued again.");
    const retried = await getTicket(id);
    expect(retried.reply_status).toBe("pending");
    expect(retried.reply_retried_by).toBe(OPERATOR);
  });
});
