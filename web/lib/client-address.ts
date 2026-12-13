import { isIP } from "node:net";

export const MAX_TRUSTED_PROXY_HOPS = 5;

export function clientAddress(forwardedFor: string | null, trustedHops: number): string | null {
  if (!Number.isInteger(trustedHops) || trustedHops < 1 || !forwardedFor) return null;
  const entries = forwardedFor.split(",").map((entry) => entry.trim());
  if (entries.length < trustedHops) return null;
  const candidate = entries[entries.length - trustedHops];
  return candidate && isIP(candidate) !== 0 ? candidate : null;
}

export function parseTrustedHops(raw: string | undefined): number {
  if (!raw || !/^\d+$/.test(raw.trim())) return 0;
  const hops = Number.parseInt(raw.trim(), 10);
  return hops <= MAX_TRUSTED_PROXY_HOPS ? hops : 0;
}
