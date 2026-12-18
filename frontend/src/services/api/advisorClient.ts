import type { GpaSimulationCommentStreamEvent, GpaSimulationRequest } from "../../../docs/fe-api-contract";
import { API_URLS, type AdvisorChatRequest, type AdvisorSseEvent, type RenameChatSessionRequest, type UpdateChatSessionPinRequest } from "./apiContract";
import { apiEventStream, apiRequest } from "./httpClient";
import { ApiError, isBearerFailure } from "./apiFailure";
import { failureNotice } from "../../utils/operationFeedback";

type WithAccessToken = <T>(request: (token: string) => Promise<T>) => Promise<T>;
type BridgeRequest = {
  operation: string;
  args?: Record<string, unknown>;
};

function stringId(value: unknown, pattern: RegExp) {
  if (typeof value !== "string" || !pattern.test(value))
    throw new Error("Mã yêu cầu không hợp lệ.");
  return value;
}

const sessionPattern = /^\d{1,20}$/;
const uuidPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const aiBase = "/api/v1/ai";

export async function advisorRequest(
  message: BridgeRequest,
  withAccessToken: WithAccessToken,
  signal: AbortSignal,
) {
  const args = message.args ?? {};
  let path: string;
  let init: RequestInit = { signal, cache: "no-store" };
  switch (message.operation) {
    case "chatConfig":
      path = API_URLS.ai.chatConfig;
      break;
    case "sessions": {
      const query = new URLSearchParams({ page: String(args.page ?? 0) });
      if (args.size != null) query.set("size", String(args.size));
      if (typeof args.keyword === "string" && args.keyword.trim()) query.set("keyword", args.keyword.trim());
      for (const field of ["fromDate", "toDate"]) {
        if (typeof args[field] === "string" && args[field]) query.set(field, args[field]);
      }
      path = API_URLS.ai.sessions + "?" + query;
      break;
    }
    case "session":
      path = API_URLS.ai.session(stringId(args.sessionId, sessionPattern));
      break;
    case "renameSession": {
      const title = typeof args.title === "string" ? args.title.normalize("NFC").trim().replace(/\s+/gu, " ") : "";
      if (!title || title.length > 255)
        throw new ApiError("Tên hội thoại phải có từ 1 đến 255 ký tự.", 400, 1001,
          [{ field: "title", message: "Tên hội thoại phải có từ 1 đến 255 ký tự." }]);
      const body: RenameChatSessionRequest = { title };
      path = API_URLS.ai.renameSession(stringId(args.sessionId, sessionPattern));
      init = { ...init, method: "PATCH", body: JSON.stringify(body) };
      break;
    }
    case "updateSessionPin": {
      if (typeof args.pinned !== "boolean")
        throw new ApiError("Trạng thái ghim phải là true hoặc false.", 400, 1001,
          [{ field: "pinned", message: "Trạng thái ghim phải là true hoặc false." }]);
      const body: UpdateChatSessionPinRequest = { pinned: args.pinned };
      path = API_URLS.ai.updateSessionPin(stringId(args.sessionId, sessionPattern));
      init = { ...init, method: "PATCH", body: JSON.stringify(body) };
      break;
    }
    case "deleteSession":
      path = API_URLS.ai.deleteSession(stringId(args.sessionId, sessionPattern));
      init.method = "DELETE";
      break;
    case "status":
    case "cancel":
      path = aiBase + "/chat-requests/" + stringId(args.requestId, uuidPattern);
      if (message.operation === "cancel") {
        path += "/cancel";
        init.method = "POST";
      }
      break;
    case "snapshot":
      path = aiBase + "/what-if/snapshot";
      break;
    case "preview":
    case "analyze": {
      path = aiBase + "/what-if/" + message.operation;
      const { snapshotRef, assumptions } = args;
      init = {
        signal,
        method: "POST",
        body: JSON.stringify({ snapshotRef, assumptions }),
      };
      break;
    }
    default:
      throw new Error("Thao tác trợ lý chưa được hỗ trợ.");
  }
  return withAccessToken((token) => apiRequest(path, init, token, message.operation !== "deleteSession"));
}

export async function advisorStream(
  args: Record<string, unknown>,
  accessToken: string,
  signal: AbortSignal,
) {
  const { message, model, think } = args;
  if (typeof message !== "string" || !message.trim() || message.length > 2000)
    throw new Error("Câu hỏi phải có từ 1 đến 2.000 ký tự.");
  if (model != null && (typeof model !== "string" || !model.trim()))
    throw new ApiError("Mô hình không hợp lệ.", 400, 1001, [
      { field: "model", message: "Hãy chọn một mô hình khả dụng." },
    ]);
  if (think != null && typeof think !== "boolean")
    throw new ApiError("Tùy chọn suy nghĩ không hợp lệ.", 400, 1001, [
      { field: "think", message: "Tùy chọn suy nghĩ phải là true hoặc false." },
    ]);
  const sessionId =
    typeof args.sessionId === "string" && !args.sessionId.trim()
      ? undefined
      : args.sessionId;
  const body: AdvisorChatRequest = {
    message,
    sessionId: sessionId == null ? undefined : stringId(sessionId, sessionPattern),
    clientRequestId: stringId(args.clientRequestId, uuidPattern),
    model,
    think,
  };
  return apiEventStream(
    API_URLS.ai.streamChat,
    { method: "POST", body: JSON.stringify(body), signal },
    accessToken,
  );
}

export function simulationStream(
  { snapshotRef, assumptions }: GpaSimulationRequest,
  accessToken: string,
  signal: AbortSignal,
) {
  return apiEventStream(
    API_URLS.ai.whatIfAnalyzeStream,
    { method: "POST", body: JSON.stringify({ snapshotRef, assumptions }), signal },
    accessToken,
  );
}

const advisorEvents = {
  "agent.started": true,
  "agent.heartbeat": true,
  "agent.intent_preview": true,
  "agent.intent_classified": true,
  "tool.started": true,
  "tool.completed": true,
  "tool.failed": true,
  "agent.synthesizing": true,
  "text.preview": true,
  "agent.verifying": true,
  "text.delta": true,
  "ui.component": true,
  "context.updated": true,
  "agent.completed": true,
  "agent.cancelled": true,
  "agent.limit_reached": true,
  "agent.error": true,
} satisfies Record<AdvisorSseEvent["event"], true>;

type AdvisorEnvelope = {
  requestId: string;
  sequence: number;
  sessionId: string | null;
  data: Record<string, unknown>;
};

async function* readSseFrames(stream: ReadableStream<Uint8Array>, signal?: AbortSignal) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener("abort", cancel, { once: true });
  let buffer = "";
  let event = "";
  let data: string[] = [];
  try {
    while (!signal?.aborted) {
      const { value, done } = await reader.read().catch((error: unknown) => {
        if (error instanceof TypeError)
          throw new ApiError("", undefined, undefined, [], undefined, "network");
        throw error;
      });
      buffer += decoder.decode(value, { stream: !done });
      let offset = 0;
      for (const match of buffer.matchAll(/([^\r\n]*)(\r\n|\n|\r(?!\n))/g)) {
        const [, line, end] = match;
        const next = match.index + match[0].length;
        if (end === "\r" && next === buffer.length && !done) break;
        offset = next;
        if (line === "") {
          if (event && data.length) yield { event, data: data.join("\n") };
          event = "";
          data = [];
        } else if (line.startsWith("event:")) {
          event = line.slice(6).replace(/^ /, "");
        } else if (line.startsWith("data:")) {
          data.push(line.slice(5).replace(/^ /, ""));
        }
      }
      buffer = buffer.slice(offset);
      if (done) return;
    }
  } finally {
    signal?.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}

export async function* readAdvisorFrames(stream: ReadableStream<Uint8Array>): AsyncGenerator<AdvisorSseEvent> {
  for await (const { event, data } of readSseFrames(stream)) {
    const envelope = JSON.parse(data) as AdvisorEnvelope;
    if (typeof envelope?.requestId !== "string" || !Number.isSafeInteger(envelope.sequence)
      || envelope.sequence < 1 || !envelope.data || typeof envelope.data !== "object")
      throw new Error("Backend trả sự kiện SSE không hợp lệ.");
    if (Object.hasOwn(advisorEvents, event)) yield { event, data: envelope } as AdvisorSseEvent;
  }
}

const simulationEvents = {
  "simulation.preview": true,
  "simulation.delta": true,
  "simulation.completed": true,
  "simulation.error": true,
} satisfies Record<GpaSimulationCommentStreamEvent["event"], true>;

export async function* readSimulationFrames(
  stream: ReadableStream<Uint8Array>,
  signal: AbortSignal,
): AsyncGenerator<GpaSimulationCommentStreamEvent> {
  for await (const { event, data } of readSseFrames(stream, signal)) {
    if (!Object.hasOwn(simulationEvents, event)) continue;
    const payload = JSON.parse(data);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)
      || (event === "simulation.preview" && (!payload.preview || typeof payload.preview.snapshotRef !== "string" || typeof payload.summary !== "string"))
      || (event === "simulation.delta" && typeof payload.text !== "string")
      || (event === "simulation.error" && (!Number.isSafeInteger(payload.code) || typeof payload.message !== "string"))) {
      throw new ApiError("", undefined, undefined, [], undefined, "response");
    }
    yield { event, data: payload } as GpaSimulationCommentStreamEvent;
  }
}

const advisorActions: Record<string, string> = {
  chatConfig: "tải danh sách mô hình",
  sessions: "tải lịch sử hội thoại",
  session: "tải hội thoại",
  renameSession: "đổi tên hội thoại",
  updateSessionPin: "cập nhật trạng thái ghim hội thoại",
  deleteSession: "xóa hội thoại",
  status: "xác minh trạng thái lượt trả lời",
  cancel: "xác nhận dừng lượt trả lời",
  snapshot: "tải dữ liệu mô phỏng GPA",
  preview: "tạo bản xem trước GPA",
  analyze: "tạo nhận xét AI về mô phỏng",
  analyzeStream: "tạo nhận xét AI về mô phỏng",
  stream: "gửi câu hỏi cho trợ lý",
};

export function advisorBridgeError(error: unknown, operation = "") {
  const notice = failureNotice(error, advisorActions[operation] ?? "hoàn tất yêu cầu trợ lý");
  if (!(error instanceof ApiError)) return notice;
  if (isBearerFailure(error)) {
    return { ...notice, message: "Yêu cầu trợ lý chưa được xác thực. Vui lòng thử lại." };
  }
  const requestId = error.code === 4612
    ? error.errors.find(({ field, message }) => field === "requestId" && uuidPattern.test(message))?.message
    : undefined;
  return {
    ...notice,
    code: error.code,
    errors: error.errors.filter(({ field }) => field !== "requestId"),
    requestId,
  };
}
