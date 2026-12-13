import "server-only";
import { parseTrustedHops } from "@/lib/client-address";
import { isUsableSecret } from "@/lib/session-token";
import { MIN_WEBHOOK_SECRET_CHARS } from "@/lib/webhook-signing";

export function apiBaseUrl(): string {
  return (process.env.DASHBOARD_API_URL ?? "http://127.0.0.1:8000").replace(/\/+$/, "");
}

export function apiToken(): string | null {
  const token = process.env.DASHBOARD_API_TOKEN;
  return token && token.length >= 32 ? token : null;
}

export function sessionSecret(): string | null {
  const secret = process.env.SESSION_SECRET;
  return isUsableSecret(secret) ? secret : null;
}

export function dashboardPassword(): string | null {
  const password = process.env.DASHBOARD_PASSWORD;
  return password && password.length >= 12 ? password : null;
}

export function testFormSecret(): string | null {
  const secret = process.env.TEST_FORM_SECRET;
  return secret && secret.length >= MIN_WEBHOOK_SECRET_CHARS ? secret : null;
}

export function webDemoFlag(): boolean {
  return process.env.DEMO_MODE === "true";
}

export function trustedProxyHops(): number {
  return parseTrustedHops(process.env.TRUSTED_PROXY_HOPS);
}
