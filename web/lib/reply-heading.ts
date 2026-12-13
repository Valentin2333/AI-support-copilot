import type { TicketStatus } from "./schemas";

type DecisionAction = "auto" | "approve" | "edit" | "reject";

export type ReplyPresentation = {
  title: string;
  aiGenerated: boolean;
  helper: string | null;
  text: string | null;
  disclosure: { label: string; text: string } | null;
};

export function replyPresentation(
  ticket: {
    status: TicketStatus;
    decision_action?: DecisionAction | null;
    decided_by?: string | null;
    draft_reply: string | null;
    final_reply: string | null;
  },
  { emailed }: { emailed: boolean },
): ReplyPresentation {
  const draft = ticket.draft_reply;
  const final = ticket.final_reply;
  const none = { helper: null, disclosure: null };

  if (ticket.status === "rejected") {
    return {
      title: "Rejected draft",
      aiGenerated: true,
      helper: "Not sent.",
      text: draft,
      disclosure: null,
    };
  }
  if (ticket.status === "failed") {
    return { title: "AI draft (not sent)", aiGenerated: true, text: draft, ...none };
  }
  if (ticket.status === "auto_approved" || ticket.decision_action === "auto") {
    return {
      title: "Final reply",
      aiGenerated: false,
      helper: "Composed automatically from verified order or FAQ facts; the AI draft was not used.",
      text: final ?? draft,
      disclosure: final !== null && draft ? { label: "Show AI draft", text: draft } : null,
    };
  }
  if (ticket.status === "approved" && ticket.decision_action === "edit") {
    const when = emailed ? "before sending" : "before approval";
    const who = ticket.decided_by ? `Edited by ${ticket.decided_by} ${when}.` : `Edited ${when}.`;
    return {
      title: "Final reply (edited)",
      aiGenerated: false,
      helper: who,
      text: final ?? draft,
      disclosure: draft ? { label: "Show original AI draft", text: draft } : null,
    };
  }
  if (ticket.status === "approved") {
    return {
      title: "Final reply",
      aiGenerated: true,
      helper: ticket.decision_action === "approve" ? "Approved as drafted." : null,
      text: final ?? draft,
      disclosure: null,
    };
  }
  return { title: "AI draft", aiGenerated: true, text: draft, ...none };
}
