import type { Metadata } from "next";
import { TestEmailForm } from "@/components/test-email/test-email-form";
import { Notice } from "@/components/ui/notice";
import { PageHeader, PageShell } from "@/components/ui/page";
import { FALLBACK_LIMITS, isDemoForm } from "@/lib/attachments";
import { budgetReachedUntil, testEmailBudgetBody } from "@/lib/budget-copy";
import { readDashboardConfig } from "@/lib/server/data";
import { webDemoFlag } from "@/lib/server/env";

export const metadata: Metadata = { title: "Send a test email" };

export default async function TestEmailPage() {
  const config = await readDashboardConfig();
  const budgetUntil = budgetReachedUntil(config?.llm_budget ?? null, Date.now());
  const demo = isDemoForm({
    webDemo: webDemoFlag(),
    apiDemo: config?.demo_mode ?? null,
    uploadsAllowed: config?.attachments?.uploads_allowed ?? null,
  });
  return (
    <PageShell>
      <PageHeader
        title="Send a test email"
        context="Creates a ticket that the agent handles like an incoming email. It processes it in a few seconds."
      />
      <Notice tone="info" title="Nothing is emailed" headingLevel={2}>
        Test tickets go through the full agent and approval flow, but their replies are never sent
        to the address you enter.
      </Notice>
      {budgetUntil ? (
        <Notice tone="attention" title="Daily AI budget reached" headingLevel={2}>
          {testEmailBudgetBody(budgetUntil)}
        </Notice>
      ) : null}
      <div className="grid gap-8 xl:grid-cols-aside">
        <TestEmailForm
          limits={config?.attachments ?? FALLBACK_LIMITS}
          samples={config?.sample_documents ?? null}
          demo={demo}
        />
        <aside aria-labelledby="next-heading" className="hidden space-y-2 xl:block">
          <h2 id="next-heading" className="text-heading">
            What happens next
          </h2>
          <ol className="list-decimal space-y-1 pl-5 text-small text-fg-secondary">
            <li>The ticket appears in the inbox.</li>
            <li>
              The agent reads any attachments, classifies the email, looks up the order and drafts a
              reply.
            </li>
            <li>
              Money-related or uncertain tickets, and every ticket with an attachment, wait for
              approval.
            </li>
            <li>Nothing is emailed.</li>
          </ol>
        </aside>
      </div>
    </PageShell>
  );
}
