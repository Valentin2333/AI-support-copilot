import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  approvalBlock,
  blockedLine,
  checkUnits,
  confirmAccessibleName,
  copyText,
  documentsOf,
  expectedValues,
  fieldByName,
  fieldInputError,
  focusAfterReload,
  foundThroughLine,
  hasFormatProblem,
  historyCopy,
  missingFieldNames,
  NOTHING_BLOCKS,
  normalizeValue,
  orderNumberGuidance,
  reasonContext,
  reasonCopy,
  reasonKey,
  referenceFields,
  refusedForFields,
  remainingSentence,
  reprocessingSentence,
  savedSentence,
  sortedReasons,
  sourceView,
  statusExplanation,
  summaryLine,
  ticketStatusSentence,
  unchangedValues,
  valueText,
  verdictView,
  willReprocess,
} from "@/lib/documents";
import {
  APPROVAL_REASONS,
  type DocumentField,
  dashboardConfig,
  LLM_PURPOSES,
  type Ticket,
  type TicketDocument,
  TRACE_STEPS,
  ticket,
} from "@/lib/schemas";

function fixture(name: string): unknown {
  const path = fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));
  return JSON.parse(readFileSync(path, "utf-8"));
}

function mismatchTicket(): Ticket {
  return ticket.parse(fixture("ticket-documents.json"));
}

function unknownOrderTicket(): Ticket {
  return ticket.parse(fixture("ticket-documents-unknown-order.json"));
}

function firstDocument(parsed: Ticket): TicketDocument {
  const [document] = documentsOf(parsed);
  if (!document) throw new Error("the fixture has no document");
  return document;
}

function field(document: TicketDocument, name: string): DocumentField {
  const found = fieldByName(document, name);
  if (!found) throw new Error(`no ${name}`);
  return found;
}

function withField(
  document: TicketDocument,
  name: string,
  change: Partial<DocumentField>,
): TicketDocument {
  return {
    ...document,
    fields: document.fields.map((item) => (item.name === name ? { ...item, ...change } : item)),
  };
}

function confirmed(document: TicketDocument, name: string, value?: string): TicketDocument {
  const current = field(document, name);
  return withField(document, name, {
    confirmed_value: value ?? current.value,
    confirmed_by: "Dana Reviewer",
    confirmed_at: "2026-12-13T10:00:00Z",
    blocks_approval: false,
    will_reprocess: false,
  });
}

const awaiting = { status: "awaiting_approval" } as const;

describe("ticket documents from the real API", () => {
  it("parses documents, fields, reasons, history and found_by_document", () => {
    const parsed = mismatchTicket();
    expect(parsed.found_by_document).toBe(true);
    expect(parsed.history).toEqual([]);
    const document = firstDocument(parsed);
    expect(document.status).toBe("extracted");
    const total = field(document, "total_amount");
    expect(total).toMatchObject({ verdict: "unsure", blocks_approval: true, used: true });
    expect(total.reasons).toEqual([{ code: "amount_mismatch", expected: "98.10" }]);
    expect(field(document, "line_items").line_items).toHaveLength(1);
  });

  it("knows the new approval reasons, trace step and LLM purpose", () => {
    expect(APPROVAL_REASONS).toEqual(
      expect.arrayContaining([
        "document_amount_mismatch",
        "document_needs_review",
        "document_unreadable",
        "has_document",
      ]),
    );
    expect(TRACE_STEPS).toContain("read_documents");
    expect(LLM_PURPOSES).toContain("document_extraction");
  });

  it("keeps the good documents when one entry is malformed", () => {
    const raw = fixture("ticket-documents.json") as Record<string, unknown>;
    const documents = raw.documents as unknown[];
    const parsed = ticket.parse({ ...raw, documents: [{ id: "broken" }, ...documents] });
    expect(parsed.documents[0]).toEqual({ ok: false, index: 0 });
    expect(documentsOf(parsed)).toHaveLength(1);
  });

  it("an older API without documents still parses", () => {
    const raw = { ...(fixture("ticket-awaiting_approval.json") as Record<string, unknown>) };
    delete raw.documents;
    delete raw.history;
    delete raw.found_by_document;
    const parsed = ticket.parse(raw);
    expect(parsed.documents).toEqual([]);
    expect(parsed.history).toEqual([]);
    expect(parsed.found_by_document).toBe(false);
  });

  it("unknown reason codes, sources and verdicts stay readable", () => {
    const raw = structuredClone(fixture("ticket-documents.json")) as {
      documents: { fields: Record<string, unknown>[] }[];
    };
    const [first] = raw.documents;
    if (!first?.fields[0]) throw new Error("fixture changed");
    first.fields[0] = {
      ...first.fields[0],
      source: "ocr_v2",
      verdict: "maybe",
      reasons: [{ code: "brand_new_check", expected: null }],
    };
    const document = firstDocument(ticket.parse(raw));
    const orderNumber = field(document, "order_number");
    expect(sourceView(orderNumber, document)).toEqual({ text: "ocr_v2", raw: true });
    expect(verdictView(orderNumber)).toEqual({ kind: "other", text: "maybe" });
    const [reason] = orderNumber.reasons;
    if (!reason) throw new Error("no reason");
    expect(
      reasonCopy(reason, orderNumber, document, reasonContext(ticket.parse(raw), null)),
    ).toEqual(["Did not pass a check: ", { code: "brand_new_check" }]);
  });

  it("dashboard config: attachments and sample documents", () => {
    const config = dashboardConfig.parse(fixture("dashboard-config-attachments.json"));
    expect(config.attachments?.max_files).toBe(3);
    expect(config.attachments?.uploads_allowed).toBe(true);
    expect(config.sample_documents?.map((sample) => sample.id)).toContain("invoice-1042");
    const older = dashboardConfig.parse(fixture("dashboard-config.json"));
    expect(older.attachments).toBeNull();
    expect(older.sample_documents).toBeNull();
  });
});

describe("check units", () => {
  it("a lone unsure total is its own unit", () => {
    const document = firstDocument(mismatchTicket());
    const units = checkUnits(document, awaiting);
    expect(units.map((unit) => [unit.key.split(":")[1], unit.kind, unit.mode])).toEqual([
      ["total_amount", "single", "check"],
    ]);
  });

  it("total and currency that both need checking are checked together", () => {
    const document = firstDocument(unknownOrderTicket());
    const units = checkUnits(document, awaiting);
    expect(units.map((unit) => [unit.key.split(":")[1], unit.kind])).toEqual([
      ["order_number", "single"],
      ["pair", "pair"],
      ["document_date", "single"],
    ]);
    const pair = units[1];
    if (!pair) throw new Error("no pair");
    expect(confirmAccessibleName(pair, document, false)).toBe(
      "Confirm total and currency, €312.95 EUR",
    );
  });

  it("a confirmed pair can be changed together; a split pair is changed field by field", () => {
    const base = firstDocument(unknownOrderTicket());
    const both = confirmed(confirmed(base, "total_amount"), "currency");
    expect(checkUnits(both, awaiting).find((unit) => unit.kind === "pair")?.mode).toBe("change");
    const split = confirmed(base, "total_amount");
    const units = checkUnits(split, awaiting);
    expect(units.some((unit) => unit.kind === "pair")).toBe(false);
    expect(units.find((unit) => unit.key.endsWith(":total_amount"))?.mode).toBe("change");
    expect(units.find((unit) => unit.key.endsWith(":currency"))?.mode).toBe("check");
  });

  it("a total alone with currency_missing is checked on its own", () => {
    const document = withField(firstDocument(mismatchTicket()), "total_amount", {
      reasons: [{ code: "currency_missing", expected: "EUR" }],
    });
    const units = checkUnits(document, awaiting);
    expect(units.map((unit) => [unit.key.split(":")[1], unit.kind])).toEqual([
      ["total_amount", "single"],
    ]);
    const total = field(document, "total_amount");
    const [reason] = total.reasons;
    if (!reason) throw new Error("no reason");
    expect(
      copyText(
        reasonCopy(reason, total, document, { orderCurrency: "EUR", anotherCustomerOrder: false }),
      ),
    ).toBe("No currency was read from the document; the order is in EUR.");
  });

  it("nothing is actionable once the ticket is decided", () => {
    const document = firstDocument(mismatchTicket());
    expect(checkUnits(document, { status: "approved" })).toEqual([]);
  });
});

describe("willReprocess", () => {
  const mismatch = () => firstDocument(mismatchTicket());

  it("confirming the read value of a total does not reprocess", () => {
    expect(willReprocess(mismatch(), { total_amount: "109.00" })).toBe(false);
    expect(willReprocess(mismatch(), { total_amount: "109,0" })).toBe(false);
  });

  it("a different total reprocesses", () => {
    expect(willReprocess(mismatch(), { total_amount: "98.10" })).toBe(true);
  });

  it("an order number of another customer reprocesses even unchanged", () => {
    const document = firstDocument(unknownOrderTicket());
    expect(field(document, "order_number").will_reprocess).toBe(true);
    expect(willReprocess(document, { order_number: "1050" })).toBe(true);
  });

  it("an order number that would not reprocess stays put unless changed", () => {
    const document = withField(firstDocument(unknownOrderTicket()), "order_number", {
      will_reprocess: false,
    });
    expect(willReprocess(document, { order_number: "#1050" })).toBe(false);
    expect(willReprocess(document, { order_number: "1051" })).toBe(true);
  });

  it("the pair reprocesses when either value changes", () => {
    const document = firstDocument(unknownOrderTicket());
    expect(willReprocess(document, { total_amount: "312.95", currency: "eur" })).toBe(false);
    expect(willReprocess(document, { total_amount: "312.95", currency: "GBP" })).toBe(true);
  });

  it("an unchanged Change is noticed before sending", () => {
    const document = confirmed(mismatch(), "total_amount", "98.10");
    expect(unchangedValues(document, { total_amount: "98.1" })).toBe(true);
    expect(unchangedValues(document, { total_amount: "109.00" })).toBe(false);
  });
});

describe("value normalisation and input errors", () => {
  it.each([
    ["order_number", "#1042", "1042"],
    ["order_number", "# 1042", "1042"],
    ["order_number", "12", null],
    ["total_amount", "84", "84.00"],
    ["total_amount", "84,5", "84.50"],
    ["total_amount", "007.10", "7.10"],
    ["total_amount", "€84", null],
    ["currency", "eur", "EUR"],
    ["currency", "EURO", null],
    ["document_date", "2026-02-30", null],
    ["document_date", "2026-12-03", "2026-12-03"],
  ])("%s %j → %j", (name, raw, expected) => {
    expect(normalizeValue(name, raw)).toBe(expected);
  });

  it("empty and invalid inputs get the spec's messages", () => {
    expect(fieldInputError("total_amount", "  ")).toBe(
      "Enter the total, or cancel the correction.",
    );
    expect(fieldInputError("currency", "EU")).toBe(
      "Enter a three-letter currency code such as EUR, GBP or USD.",
    );
    expect(fieldInputError("order_number", "#1042")).toBeNull();
  });
});

describe("document copy", () => {
  it("explains the amount mismatch with the order's currency", () => {
    const parsed = mismatchTicket();
    const document = firstDocument(parsed);
    const total = field(document, "total_amount");
    const [reason] = total.reasons;
    if (!reason) throw new Error("no reason");
    const copy = reasonCopy(reason, total, document, reasonContext(parsed, { currency: "EUR" }));
    expect(copyText(copy)).toBe("Does not match the order total of €98.10.");
  });

  it("an unknown order reads differently once another customer's order is confirmed", () => {
    const parsed = unknownOrderTicket();
    const document = firstDocument(parsed);
    const date = field(document, "document_date");
    const [reason] = date.reasons;
    if (!reason) throw new Error("no reason");
    expect(copyText(reasonCopy(reason, date, document, reasonContext(parsed, null)))).toBe(
      "Can't be checked: no order is known for this ticket to compare it with.",
    );
    const withConfirmed = {
      ...parsed,
      documents: [{ ok: true as const, document: confirmed(document, "order_number") }],
    };
    expect(copyText(reasonCopy(reason, date, document, reasonContext(withConfirmed, null)))).toBe(
      "Can't be checked: the order belongs to another customer, so it is not compared.",
    );
  });

  it("a date range is rendered as two dates", () => {
    const document = firstDocument(mismatchTicket());
    const date = field(document, "document_date");
    const copy = reasonCopy(
      { code: "date_out_of_range", expected: "2026-11-25/2027-03-25" },
      date,
      document,
      { orderCurrency: "EUR", anotherCustomerOrder: false },
    );
    expect(copy.filter((part) => typeof part !== "string")).toEqual([
      { date: "2026-11-25", text: "25 Nov 2026" },
      { date: "2027-03-25", text: "25 Mar 2027" },
    ]);
  });

  it("a total without a readable currency says so", () => {
    const document = withField(firstDocument(mismatchTicket()), "currency", { value: "??" });
    expect(valueText("total_amount", "109", document)).toBe("109.00 (no currency read)");
  });

  it("an empty line items list is not shown, and missing fields are named", () => {
    const document = withField(firstDocument(mismatchTicket()), "line_items", { line_items: [] });
    expect(referenceFields(document).map((item) => item.name)).toEqual(["seller_name"]);
    const withoutDate = {
      ...document,
      fields: document.fields.filter((item) => item.name !== "document_date"),
    };
    expect(missingFieldNames(withoutDate)).toEqual(["Document date"]);
  });

  it("the model as a source is named plainly", () => {
    const document = firstDocument(mismatchTicket());
    const total = { ...field(document, "total_amount"), source: "model" };
    expect(sourceView(total, document).text).toBe(
      "From the AI only, not found in the document's text",
    );
  });

  it("saved and remaining sentences", () => {
    expect(savedSentence([{ name: "total_amount", corrected: false }])).toBe("Total confirmed.");
    expect(
      savedSentence([
        { name: "total_amount", corrected: true },
        { name: "currency", corrected: false },
      ]),
    ).toBe("Total corrected and currency confirmed.");
    expect(remainingSentence(0)).toBe(
      "All document fields are checked. You can now approve the reply.",
    );
    expect(remainingSentence(1)).toBe("1 document field still needs checking.");
    expect(remainingSentence(3)).toBe("3 document fields still need checking.");
    expect(reprocessingSentence([{ name: "order_number", corrected: false }])).toBe(
      "Order number confirmed. The ticket is being processed again to look up this order.",
    );
  });

  it("blocked and refused lines count the fields", () => {
    expect(blockedLine({ fields: 1, unparsed: 0 })).toBe(
      "Approval is blocked: 1 document field needs checking.",
    );
    expect(blockedLine({ fields: 4, unparsed: 0 })).toBe(
      "Approval is blocked: 4 document fields need checking.",
    );
    expect(blockedLine({ fields: 0, unparsed: 1 })).toBe(
      "Approval is blocked: an attachment could not be shown. The dashboard and the API disagree on its format.",
    );
    expect(blockedLine({ fields: 2, unparsed: 1 })).toBe(
      "Approval is blocked: 2 document fields need checking. Also, an attachment could not be shown. The dashboard and the API disagree on its format.",
    );
    expect(refusedForFields(0)).toBe(
      "Approval was refused because document fields still need checking. Nothing was sent.",
    );
    expect(refusedForFields(2)).toBe(
      "Approval was refused because 2 document fields still need checking. Nothing was sent.",
    );
  });

  it("summary line by state", () => {
    const parsed = unknownOrderTicket();
    expect(summaryLine(parsed)).toEqual({
      tone: "attention",
      text: "4 fields need checking before you can approve.",
    });
    expect(summaryLine({ ...parsed, status: "processing" }).text).toBe(
      "1 attachment. Fields can be checked once the agent has finished.",
    );
    expect(summaryLine({ ...parsed, status: "rejected" }).text).toBe(
      "4 fields were not checked by a person.",
    );
  });

  it("explains failed documents, known and unknown errors", () => {
    const document = firstDocument(mismatchTicket());
    const failed = { ...document, status: "failed", error_type: "model_error" };
    expect(copyText(statusExplanation(failed, false, null)?.cause ?? [])).toBe(
      "The AI model could not be reached while reading this file.",
    );
    const unknown = { ...failed, error_type: "socket_reset" };
    expect(statusExplanation(unknown, false, null)?.cause).toEqual([
      "Error: ",
      { code: "socket_reset" },
    ]);
    const large = { ...document, status: "too_large", pages: 4 };
    expect(
      statusExplanation(large, false, { max_pdf_pages: 3, max_image_pixels: 40_000_000 })?.text,
    ).toBe(
      "This PDF has 4 pages; only PDFs of up to 3 pages are read. Check the original file yourself.",
    );
  });

  it("history: confirmed and corrected events", () => {
    const parsed = mismatchTicket();
    const document = firstDocument(parsed);
    const event = {
      id: "e1",
      kind: "document_field_corrected",
      actor: "Dana Reviewer",
      created_at: "2026-12-13T10:00:00Z",
      document_id: document.id,
      field: "total_amount",
      value: "98.10",
      previous_value: "109.00",
    };
    expect(copyText(historyCopy(event, parsed, { currency: "EUR" }))).toBe(
      "Dana Reviewer corrected total on invoice-INV-1046.pdf from €109.00 to €98.10.",
    );
    expect(
      copyText(
        historyCopy(
          { ...event, kind: "document_field_confirmed", field: "order_number", value: "1046" },
          parsed,
          null,
        ),
      ),
    ).toBe("Dana Reviewer confirmed order number #1046 on invoice-INV-1046.pdf.");
  });

  it("found-through line names the file and who confirmed it", () => {
    const parsed = mismatchTicket();
    const order = { name: "#1046", order_number: 1046 };
    expect(foundThroughLine(parsed, order)).toBe(
      "Found through the order number on invoice-INV-1046.pdf.",
    );
    const document = confirmed(
      withField(firstDocument(parsed), "order_number", { verdict: "unsure" }),
      "order_number",
    );
    expect(foundThroughLine({ ...parsed, documents: [{ ok: true, document }] }, order)).toBe(
      "Found through the order number on invoice-INV-1046.pdf, confirmed by Dana Reviewer.",
    );
    expect(foundThroughLine({ ...parsed, found_by_document: false }, order)).toBeNull();
    expect(foundThroughLine(parsed, { name: "#1047", order_number: 1047 })).toBe(
      "Found through an order number read from an attachment.",
    );
  });
});

describe("an order number in the wrong format", () => {
  function wrongFormat(): TicketDocument {
    return withField(firstDocument(unknownOrderTicket()), "order_number", {
      value: "INV-2024-0042",
      reasons: [{ code: "invalid_format", expected: null }],
      will_reprocess: false,
    });
  }

  it("has no Confirm: only a correction can fix it", () => {
    const document = wrongFormat();
    const unit = checkUnits(document, awaiting).find((item) => item.key.endsWith(":order_number"));
    if (!unit) throw new Error("no unit");
    expect(hasFormatProblem(unit)).toBe(true);
    const pair = checkUnits(document, awaiting).find((item) => item.kind === "pair");
    if (!pair) throw new Error("no pair");
    expect(hasFormatProblem(pair)).toBe(false);
  });

  it("makes no reprocess prediction for a value that can't be normalised", () => {
    expect(willReprocess(wrongFormat(), { order_number: "INV-2024-0042" })).toBe(false);
    expect(willReprocess(wrongFormat(), { order_number: "#1050" })).toBe(true);
  });

  it("sends the value the page showed as the precondition", () => {
    const document = wrongFormat();
    const units = checkUnits(document, awaiting);
    expect(units.map((unit) => expectedValues(unit))).toEqual([
      { order_number: "INV-2024-0042" },
      { total_amount: "312.95", currency: "EUR" },
      { document_date: "2026-12-03" },
    ]);
    const confirmedTotal = confirmed(document, "total_amount", "300.00");
    const changed = checkUnits(confirmedTotal, awaiting).find((unit) =>
      unit.key.endsWith(":total_amount"),
    );
    if (!changed) throw new Error("no unit");
    expect(expectedValues(changed)).toEqual({ total_amount: "300.00" });
  });
});

describe("approval block", () => {
  it("counts blocking fields and attachments the dashboard can't read", () => {
    const parsed = unknownOrderTicket();
    expect(approvalBlock(parsed)).toEqual({ fields: 4, unparsed: 0 });
    const withBroken = {
      ...parsed,
      documents: [...parsed.documents, { ok: false as const, index: 1 }],
    };
    expect(approvalBlock(withBroken)).toEqual({ fields: 4, unparsed: 1 });
    expect(approvalBlock({ ...withBroken, status: "approved" })).toEqual({
      fields: 0,
      unparsed: 0,
    });
  });
});

describe("tolerant parsing", () => {
  it("drops a malformed history event and keeps the rest", () => {
    const raw = fixture("ticket-documents.json") as Record<string, unknown>;
    const parsed = ticket.parse({
      ...raw,
      history: [
        { id: "broken" },
        {
          id: "e1",
          kind: "document_field_confirmed",
          actor: "Dana Reviewer",
          created_at: "2026-12-13T10:00:00Z",
          document_id: null,
          field: "total_amount",
          value: "109.00",
          previous_value: "109.00",
        },
      ],
    });
    expect(parsed.history.map((event) => event.id)).toEqual(["e1"]);
  });

  it("a document id that is not a UUID makes only that entry unreadable", () => {
    const raw = structuredClone(fixture("ticket-documents.json")) as {
      documents: Record<string, unknown>[];
    };
    const [first] = raw.documents;
    if (!first) throw new Error("fixture changed");
    first.id = "not-a-uuid";
    expect(ticket.parse(raw).documents).toEqual([{ ok: false, index: 0 }]);
  });

  it("repeated reasons are shown once, with stable keys", () => {
    const reasons = [
      { code: "order_unknown", expected: null },
      { code: "amount_mismatch", expected: "98.10" },
      { code: "order_unknown", expected: null },
    ];
    expect(sortedReasons(reasons).map(reasonKey)).toEqual([
      "amount_mismatch:98.10",
      "order_unknown:",
    ]);
  });
});

describe("accessible names start with the visible label", () => {
  it("every Confirm name begins with its button text", () => {
    const document = firstDocument(unknownOrderTicket());
    for (const unit of checkUnits(document, awaiting)) {
      const visible = unit.kind === "pair" ? "Confirm total and currency" : "Confirm";
      expect(confirmAccessibleName(unit, document, false).startsWith(visible)).toBe(true);
    }
    const order = checkUnits(document, awaiting).find((unit) => unit.key.endsWith(":order_number"));
    if (!order) throw new Error("no unit");
    expect(confirmAccessibleName(order, document, true).startsWith("Confirm anyway")).toBe(true);
  });
});

describe("order number guidance before Confirm", () => {
  function orderUnit(reasons: { code: string; expected: string | null }[], reprocess: boolean) {
    const document = withField(firstDocument(unknownOrderTicket()), "order_number", {
      reasons,
      will_reprocess: reprocess,
    });
    const unit = checkUnits(document, awaiting).find((item) => item.key.endsWith(":order_number"));
    if (!unit) throw new Error("no unit");
    return unit;
  }
  const mismatch = { code: "order_email_mismatch", expected: null };
  const conflict = (expected: string | null) => ({ code: "conflicts_with_email", expected });
  const ticketWith = (reasons: string[]) =>
    ({ approval_reasons: reasons }) as Pick<Ticket, "approval_reasons">;

  it("another customer's number while the email states none promises the security reason", () => {
    const guidance = orderNumberGuidance(orderUnit([mismatch], true), ticketWith([]));
    expect(guidance.above).toBe(
      "This order belongs to another customer. Confirming sends the ticket back to the agent with this number: the agent keeps the order out of the reply and the ticket gets the security reason “Order belongs to another email”. The total, currency and date then can't be checked against an order, so you confirm them yourself.",
    );
    expect(guidance.below).toBeNull();
  });

  it("another customer's number while the email names a different order", () => {
    const guidance = orderNumberGuidance(
      orderUnit([mismatch, conflict("1041")], false),
      ticketWith([]),
    );
    expect(guidance.above).toBe(
      "This number belongs to another customer, and the email names a different order, #1041. Confirming only records that the document shows this number: the agent keeps working with the order from the email, and the reply is not rewritten.",
    );
    expect(guidance.above).not.toContain("security reason");
    expect(
      orderNumberGuidance(orderUnit([mismatch, conflict(null)], false), ticketWith([])).above,
    ).toBe(
      "This number belongs to another customer, and the email names a different order. Confirming only records that the document shows this number: the agent keeps working with the order from the email, and the reply is not rewritten.",
    );
  });

  it("another customer's number that the email also states", () => {
    expect(
      orderNumberGuidance(orderUnit([mismatch], false), ticketWith(["order_email_mismatch"])).above,
    ).toBe(
      "This order belongs to another customer, as the email's order number does. Confirming only records that the number was read correctly: the order stays out of the reply.",
    );
    expect(orderNumberGuidance(orderUnit([mismatch], false), ticketWith([])).above).toBe(
      "This order belongs to another customer. Confirming only records that the number was read correctly: the order stays out of the reply.",
    );
  });

  it("a number that differs from the email's, with no other customer involved", () => {
    const guidance = orderNumberGuidance(orderUnit([conflict("1041")], false), ticketWith([]));
    expect(guidance).toEqual({
      above:
        "The email names order #1041. Confirming only records that the document shows this number: the agent keeps working with the order from the email, and the reply is not rewritten.",
      below: null,
    });
    expect(guidance.above).not.toContain("another customer");
    expect(orderNumberGuidance(orderUnit([conflict(null)], false), ticketWith([])).above).toMatch(
      /^The email names a different order\. /,
    );
  });

  it("a confirmation that looks the order up says so under the buttons", () => {
    expect(
      orderNumberGuidance(
        orderUnit([{ code: "read_by_vision_only", expected: null }], true),
        ticketWith([]),
      ),
    ).toEqual({
      above: null,
      below: "Confirming looks up this order and has the agent write a new draft.",
    });
    expect(
      orderNumberGuidance(
        orderUnit([{ code: "order_not_found", expected: null }], false),
        ticketWith([]),
      ),
    ).toEqual({ above: null, below: null });
  });

  it("says nothing for other fields", () => {
    const document = firstDocument(unknownOrderTicket());
    const pair = checkUnits(document, awaiting).find((unit) => unit.kind === "pair");
    if (!pair) throw new Error("no pair");
    expect(orderNumberGuidance(pair, ticketWith([]))).toEqual({ above: null, below: null });
  });
});

describe("focus after reloading a refused approval", () => {
  it("goes to Check the first field while a field blocks", () => {
    const parsed = unknownOrderTicket();
    expect(focusAfterReload(parsed)).toEqual({
      target: "check-first",
      sentence: "Approval is blocked: 4 document fields need checking.",
    });
  });

  it("goes to the blocked line when only an attachment can't be shown", () => {
    const parsed = unknownOrderTicket();
    const unparsedOnly = { ...parsed, documents: [{ ok: false as const, index: 0 }] };
    expect(focusAfterReload(unparsedOnly)).toEqual({
      target: "blocked-line",
      sentence:
        "Approval is blocked: an attachment could not be shown. The dashboard and the API disagree on its format.",
    });
  });

  it("goes to the primary button when nothing blocks any more", () => {
    expect(focusAfterReload({ status: "awaiting_approval", documents: [] })).toEqual({
      target: "primary",
      sentence: NOTHING_BLOCKS,
    });
    expect(NOTHING_BLOCKS).toBe("Nothing blocks approval any more.");
  });

  it("goes to the heading once the ticket is no longer awaiting approval", () => {
    expect(focusAfterReload({ status: "approved", documents: [] })).toEqual({
      target: "heading",
      sentence: ticketStatusSentence("approved"),
    });
    expect(ticketStatusSentence("processing")).toBe("The agent is working on this ticket.");
    expect(ticketStatusSentence("rejected")).toMatch(/^Ticket processed: .+\.$/);
  });
});
