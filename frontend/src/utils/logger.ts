import { ApiError, failureKey } from "../services/api/apiFailure";

const seenIncidents = new Map<string, number>();
const debugHttp = import.meta.env?.DEV && import.meta.env?.VITE_DEBUG_HTTP === "true";

export function logRequestProgress(context: NonNullable<ApiError["context"]>, status?: number) {
  if (status !== undefined) {
    const networkRecovered = seenIncidents.delete("connection:network");
    const timeoutRecovered = seenIncidents.delete("connection:timeout");
    if (networkRecovered || timeoutRecovered) {
      console.info("[EduHub]", {
        level: "info",
        ...context,
        phase: "response",
        outcome: "connection-recovered",
        httpStatus: status,
      });
    }
  }
  if (debugHttp) console.debug("[EduHub]", {
    level: "debug",
    ...context,
    phase: status === undefined ? "request" : "response",
    httpStatus: status,
  });
}

export function logOperationFailure(error: ApiError) {
  if (
    error.logged ||
    error.kind === "session" ||
    (error.kind === "aborted" && !error.outcomeUnknown)
  )
    return;
  error.logged = true;
  const { context, kind, status, code, outcomeUnknown } = error;
  const level =
    kind === "runtime" || kind === "response" || kind === "server"
      ? "error"
      : "warn";
  const network = kind === "network" || kind === "timeout";
  const incident = network
    ? `connection:${kind}`
    : context?.method === "GET"
      ? `${context.scope}.${context.operation}:${kind}:${status}:${code}`
      : null;
  if (incident) {
    const now = Date.now();
    const cooldown = network ? 15_000 : 45_000;
    if (now - (seenIncidents.get(incident) ?? -Infinity) < cooldown) return;
    seenIncidents.set(incident, now);
    if (seenIncidents.size > 100)
      for (const [key, at] of seenIncidents)
        if (now - at >= 45_000) seenIncidents.delete(key);
  }

  console[level]("[EduHub]", {
    level,
    scope: context?.scope ?? "frontend",
    operation: context?.operation ?? "request",
    phase: status === undefined ? "request" : "response",
    clientOperationId: context?.clientOperationId,
    outcome: outcomeUnknown
      ? "unknown"
      : kind === "business-rule" || kind === "http"
        ? "rejected"
        : "failed",
    failureKind: kind,
    httpStatus: status,
    businessCode: code,
    method: context?.method,
    endpointTemplate: context?.endpointTemplate,
    notificationKey: failureKey(error),
    invalidFieldCount: error.errors.length || undefined,
  });
}

export function logFrontendEvent(
  event:
    | "runtime"
    | "sessionExpired"
    | "stream"
    | "agentFailure"
    | "timetableFailure"
    | "knowledgeFailure"
    | "download",
  level: "warn" | "error" = "error",
) {
  console[level]("[EduHub]", {
    level,
    scope: "frontend",
    operation: event,
    phase: "runtime",
    outcome: "failed",
  });
}
