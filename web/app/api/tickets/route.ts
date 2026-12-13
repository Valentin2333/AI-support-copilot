import { NextResponse } from "next/server";
import { listTickets } from "@/lib/server/data";
import { NO_STORE, sessionOrResponse } from "@/lib/server/route-auth";
import { parseFilters } from "@/lib/views";

export async function GET(request: Request) {
  const auth = await sessionOrResponse();
  if (auth.response) return auth.response;

  const params = new URL(request.url).searchParams;
  const filters = parseFilters(params);
  const cursor = params.get("cursor");
  const result = await listTickets({
    ...filters,
    cursor: cursor && cursor.length <= 200 ? cursor : null,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error.kind }, { status: 502, headers: NO_STORE });
  }
  return NextResponse.json(result.data, { headers: NO_STORE });
}
