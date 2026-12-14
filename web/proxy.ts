import { type NextRequest, NextResponse } from "next/server";
import { isUsableSecret, SESSION_COOKIE, verifySessionToken } from "@/lib/session-token";

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/sign-in") return NextResponse.next();

  const secret = process.env.SESSION_SECRET;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const result = isUsableSecret(secret)
    ? await verifySessionToken(secret, token)
    : ({ ok: false, reason: "missing" } as const);
  if (result.ok) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ detail: "sign in required" }, { status: 401 });
  }
  const signIn = new URL("/sign-in", request.url);
  const next = `${pathname}${search}`;
  if (next !== "/" && next !== "/inbox") signIn.searchParams.set("next", next);
  if (result.reason === "expired") signIn.searchParams.set("reason", "expired");
  const response = NextResponse.redirect(signIn);
  if (token) response.cookies.delete(SESSION_COOKIE);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt|api/test-email$).*)"],
};
