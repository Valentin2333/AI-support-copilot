import "server-only";
import type { z } from "zod";
import { apiErrorBody } from "@/lib/schemas";
import { apiBaseUrl, apiToken } from "./env";

export type ApiFailureKind =
  | "unreachable"
  | "timeout"
  | "not_configured"
  | "unavailable"
  | "not_found"
  | "conflict"
  | "validation"
  | "rate_limited"
  | "too_large"
  | "invalid_response"
  | "unknown";

export type ValidationIssue = { loc: (string | number)[]; type: string | null };

export type ApiFailure = {
  kind: ApiFailureKind;
  status: number | null;
  detail: string | null;
  fieldErrors: { field: string; message: string }[];
  retryAfterS: number | null;
  code?: string | null;
  codeField?: string | null;
  blockingFields?: { document_id: string; name: string }[];
  issues?: ValidationIssue[];
};

export type ApiResult<T> = { ok: true; data: T; status: number } | { ok: false; error: ApiFailure };

type RequestOptions = {
  method?: "GET" | "POST";
  json?: unknown;
  rawBody?: { body: string; headers: Record<string, string> };
  actor?: string;
  query?: URLSearchParams;
  timeoutMs?: number;
  withToken?: boolean;
};

const DEFAULT_TIMEOUT_MS = 10_000;

export async function apiRequest<S extends z.ZodType>(
  path: string,
  schema: S,
  options: RequestOptions = {},
): Promise<ApiResult<z.infer<S>>> {
  const { method = "GET", json, rawBody, actor, query, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  const withToken = options.withToken ?? true;
  const token = apiToken();
  if (withToken && !token) return failure("not_configured", null, "DASHBOARD_API_TOKEN is not set");

  const headers: Record<string, string> = { Accept: "application/json" };
  if (withToken && token) headers.Authorization = `Bearer ${token}`;
  if (actor) headers["X-Copilot-Actor"] = encodeURIComponent(actor);
  let body: string | undefined;
  if (rawBody) {
    body = rawBody.body;
    Object.assign(headers, rawBody.headers, { "Content-Type": "application/json" });
  } else if (json !== undefined) {
    body = JSON.stringify(json);
    headers["Content-Type"] = "application/json";
  }

  const url = `${apiBaseUrl()}${path}${query && query.size > 0 ? `?${query}` : ""}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    return failure(isTimeout(error) ? "timeout" : "unreachable", null, null);
  }

  const read = await readJson(response);
  if (read.timedOut) return failure("timeout", response.status, null);
  const { payload } = read;
  if (!response.ok) return { ok: false, error: describeFailure(response, payload) };

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    console.error(
      `API response for ${method} ${path} did not match the schema`,
      parsed.error.issues,
    );
    return failure("invalid_response", response.status, null);
  }
  return { ok: true, data: parsed.data, status: response.status };
}

function isTimeout(error: unknown): boolean {
  return (error instanceof DOMException || error instanceof Error) && error.name === "TimeoutError";
}

async function readJson(response: Response): Promise<{ payload: unknown; timedOut: boolean }> {
  try {
    return { payload: await response.json(), timedOut: false };
  } catch (error) {
    return { payload: null, timedOut: isTimeout(error) };
  }
}

function failure(kind: ApiFailureKind, status: number | null, detail: string | null) {
  const error: ApiFailure = { kind, status, detail, fieldErrors: [], retryAfterS: null };
  return { ok: false as const, error };
}

function describeFailure(response: Response, payload: unknown): ApiFailure {
  const parsed = apiErrorBody.safeParse(payload);
  const raw = parsed.success ? parsed.data.detail : null;
  const detail = typeof raw === "string" ? raw : null;
  const list = Array.isArray(raw) ? raw : [];
  const coded = raw !== null && typeof raw === "object" && !Array.isArray(raw) ? raw : null;
  const fieldErrors = list.map((item) => ({
    field: String(item.loc?.at(-1) ?? ""),
    message: item.msg,
  }));
  const status = response.status;
  const base = {
    status,
    detail,
    fieldErrors,
    retryAfterS: null,
    code: coded?.code ?? null,
    codeField: coded?.field ?? null,
    blockingFields: coded?.fields ?? [],
    issues: list.map((item) => ({ loc: item.loc ?? [], type: item.type ?? null })),
  };

  if (status === 401) return { ...base, kind: "not_configured" };
  if (status === 503) {
    const notConfigured = detail?.includes("not configured") ?? false;
    return { ...base, kind: notConfigured ? "not_configured" : "unavailable" };
  }
  if (status === 404) return { ...base, kind: "not_found" };
  if (status === 409) return { ...base, kind: "conflict" };
  if (status === 422) return { ...base, kind: "validation" };
  if (status === 413) return { ...base, kind: "too_large" };
  if (status === 429) {
    const retryAfter = Number.parseInt(response.headers.get("retry-after") ?? "", 10);
    return {
      ...base,
      kind: "rate_limited",
      retryAfterS: Number.isFinite(retryAfter) ? retryAfter : null,
    };
  }
  return { ...base, kind: "unknown" };
}

export type LoadError = { kind: ApiFailureKind };
