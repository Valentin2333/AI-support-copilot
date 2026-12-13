import { TicketNotFoundView } from "@/components/ticket/ticket-not-found";
import { demoFacts, notFoundResetSentence } from "@/lib/demo-copy";
import { readDashboardConfig } from "@/lib/server/data";

export default async function TicketNotFound() {
  const config = await readDashboardConfig();
  return <TicketNotFoundView resetSentence={notFoundResetSentence(demoFacts(config))} />;
}
