import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MoneyApproveDialog } from "@/components/ticket/decision-dialogs";
import type { SendMode } from "@/lib/demo-copy";
import type { ApprovalReason } from "@/lib/schemas";

// DESIGN 15.6 and D-29: one decision has one note.
function render(props: {
  edited: boolean;
  editorNote?: string;
  reasons?: ApprovalReason[];
  mode?: SendMode;
}) {
  return renderToStaticMarkup(
    <MoneyApproveDialog
      open
      onClose={() => {}}
      onConfirm={() => {}}
      busy={false}
      reasons={props.reasons ?? ["refund_request", "money_in_ticket"]}
      order={null}
      edited={props.edited}
      editorNote={props.editorNote}
      mode={props.mode ?? { kind: "email" }}
      thresholdPercent={85}
      error={null}
    />,
  );
}

describe("money dialog notes (D-29)", () => {
  it("approving the draft as is takes the note in the dialog", () => {
    const html = render({ edited: false });
    expect(html).toContain("Note for the record");
    expect(html).toContain('id="money-note"');
    expect(html).toContain("Approve and send");
    expect(html).not.toContain("Your note:");
  });

  it("an edited reply shows the editor's note read-only and has no note field", () => {
    const html = render({ edited: true, editorNote: "  Refund one mug, <b>€12</b>.  " });
    expect(html).not.toContain('id="money-note"');
    expect(html).not.toContain("Note for the record");
    expect(html).toContain("Your note: Refund one mug, &lt;b&gt;€12&lt;/b&gt;.");
    expect(html).toContain("Send edited reply");
  });

  // D-78: nothing is emailed for a test-form ticket, so the edited confirm says "save".
  it("a never-emailed edited reply confirms with Save edited reply", () => {
    const html = render({ edited: true, mode: { kind: "never_emailed", source: "test_form" } });
    expect(html).toContain(">Save edited reply</button>");
    expect(html).not.toContain("Send edited reply");
  });

  it("an edited reply without a note shows nothing about notes", () => {
    const html = render({ edited: true, editorNote: "   " });
    expect(html).not.toContain("Your note:");
    expect(html).not.toContain('id="money-note"');
  });

  it("a promise of money still needs the checkbox when edited", () => {
    const html = render({ edited: true, reasons: ["refund_request", "draft_promises_money"] });
    expect(html).toContain("I have checked the promise of money in this reply and it is intended.");
    expect(html).toContain("Tick the check above to continue.");
  });
});

// D-52: the money dialog says what the quick dialog says about email.
describe("money dialog email line (D-52)", () => {
  it("demo: ends with 'Demo: nothing is emailed.'", () => {
    const html = render({ edited: false, mode: { kind: "public_demo" } });
    expect(html).toContain('data-testid="money-email-line">Demo: nothing is emailed.</p>');
    expect(html).not.toMatch(/send/i);
  });

  // D-77: never-emailed tickets are named by their source.
  it.each([
    ["test_form", "Test ticket"],
    ["demo", "Demo ticket"],
    ["eval", "Eval ticket"],
  ] as const)("%s ticket: '%s: nothing is emailed.'", (source, noun) => {
    const html = render({ edited: false, mode: { kind: "never_emailed", source } });
    expect(html).toContain(`data-testid="money-email-line">${noun}: nothing is emailed.</p>`);
    expect(html).toContain(">Approve</button>");
  });

  it("email ticket: no line", () => {
    expect(render({ edited: false })).not.toContain("money-email-line");
  });
});
