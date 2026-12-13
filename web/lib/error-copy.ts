export type LoadErrorKind =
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

export function loadErrorCopy(kind: LoadErrorKind): { title: string; body: string } {
  switch (kind) {
    case "unavailable":
      return {
        title: "Support Copilot can't reach its database right now",
        body: "Your work is not lost. Try again in a moment.",
      };
    case "unreachable":
    case "timeout":
      return {
        title: "Can't reach the Support Copilot API",
        body: "Check that the API is running, then try again.",
      };
    case "not_configured":
      return {
        title: "The dashboard is not allowed to call the API",
        body: "Check DASHBOARD_API_TOKEN on both services.",
      };
    case "invalid_response":
      return {
        title: "The API answered in a format the dashboard does not understand",
        body: "The API and the dashboard may be different versions. Update both, then try again.",
      };
    case "rate_limited":
      return {
        title: "Too many requests",
        body: "Wait a minute, then try again.",
      };
    default:
      return {
        title: "Something went wrong while loading this page",
        body: "Try again. If it keeps happening, check the API logs.",
      };
  }
}
