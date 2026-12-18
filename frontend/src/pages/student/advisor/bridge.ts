import type {
  AdvisorAbortMessage,
  AdvisorBridgeOperations,
  AdvisorFailure,
  AdvisorFrame,
  AdvisorOperation,
  AdvisorResponseMessage,
} from "../../../services/api/advisorProtocol";
import { reportAdvisorDiagnostic } from "./feedback";

// BE dành tối đa 900 giây cho lượt AI. FE chừa thêm thời gian nhận phản hồi.
const AI_RESPONSE_TIMEOUT_MS = 905_000;
const STREAM_IDLE_TIMEOUT_MS = 95_000;
const REQUEST_TIMEOUT_MS = 20_000;

export type AdvisorPending<Result> = {
  promise: Promise<Result>;
  abort: () => void;
};
export type AdvisorBridge = ReturnType<typeof createAdvisorBridge>;

export function createAdvisorBridge() {
  const pending = new Map<
    string,
    {
      onFrame?: (frame: AdvisorFrame) => void;
      onActivity?: () => void;
      finish: (error?: AdvisorFailure, result?: unknown) => void;
    }
  >();
  const origin = window.location.origin;
  let nextId = 0;
  window.addEventListener(
    "message",
    (event: MessageEvent<AdvisorResponseMessage | null>) => {
      if (
        event.source !== window.parent ||
        event.origin !== origin ||
        event.data?.type !== "eduhub:advisor-response"
      )
        return;
      const { id, frame, done, result, error } = event.data;
      const entry = pending.get(id);
      if (!entry) return;
      try {
        if (frame) {
          entry.onActivity?.();
          entry.onFrame?.(frame);
        }
      } catch {
        window.parent.postMessage(
          { type: "eduhub:advisor-abort", id } satisfies AdvisorAbortMessage,
          origin,
        );
        reportAdvisorDiagnostic("stream");
        entry.finish({
          message: "Không thể hiển thị dữ liệu trả về từ trợ lý.",
          tone: "error",
        });
        return;
      }
      if (done || error) entry.finish(error, result);
    },
  );

  function start<K extends AdvisorOperation>(
    operation: K,
    args: AdvisorBridgeOperations[K][0],
    onFrame?: (frame: AdvisorFrame<K>) => void,
  ): AdvisorPending<AdvisorBridgeOperations[K][1]> {
    const id = String(++nextId);
    function abort() {
      const entry = pending.get(id);
      if (!entry) return;
      window.parent.postMessage(
        { type: "eduhub:advisor-abort", id } satisfies AdvisorAbortMessage,
        origin,
      );
      entry.finish({ message: "Đã dừng yêu cầu." });
    }
    const promise = new Promise<AdvisorBridgeOperations[K][1]>(
      (resolve, reject) => {
        const timeoutMs = operation === "stream" || operation === "analyzeStream"
          ? AI_RESPONSE_TIMEOUT_MS
          : REQUEST_TIMEOUT_MS;
        const expire = () => {
            const entry = pending.get(id);
            if (!entry) return;
            const mayWrite = [
              "stream",
              "cancel",
              "renameSession",
              "updateSessionPin",
              "deleteSession",
            ].includes(operation);
            entry.finish({
              message: mayWrite
                ? "Máy chủ chưa trả lời. Hãy kiểm tra kết quả trước khi thực hiện lại."
                : "Đã hết thời gian chờ phản hồi từ trợ lý.",
              title: mayWrite
                ? "Chưa xác định được kết quả thao tác"
                : "Yêu cầu trợ lý quá thời gian chờ",
            });
            window.parent.postMessage(
              {
                type: "eduhub:advisor-abort",
                id,
                timeout: true,
              } satisfies AdvisorAbortMessage,
              origin,
            );
        };
        let timeout = setTimeout(expire, timeoutMs);
        pending.set(id, {
          // ID của lượt liên kết frame phản hồi với operation đã gửi.
          onFrame: onFrame as ((frame: AdvisorFrame) => void) | undefined,
          onActivity: operation === "stream" ? () => {
            // Heartbeat xác nhận SSE vẫn hoạt động trong lúc chờ Ollama hoặc hậu kiểm.
            clearTimeout(timeout);
            timeout = setTimeout(expire, STREAM_IDLE_TIMEOUT_MS);
          } : undefined,
          finish(error, result) {
            clearTimeout(timeout);
            pending.delete(id);
            if (error) reject(Object.assign(new Error(error.message), error));
            else resolve(result as AdvisorBridgeOperations[K][1]);
          },
        });
        window.parent.postMessage(
          { type: "eduhub:advisor-request", id, operation, args },
          origin,
        );
      },
    );
    return { promise, abort };
  }

  return {
    start,
    request<K extends AdvisorOperation>(
      operation: K,
      args: AdvisorBridgeOperations[K][0],
    ) {
      return start(operation, args).promise;
    },
  };
}

export function advisorUuid() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}
