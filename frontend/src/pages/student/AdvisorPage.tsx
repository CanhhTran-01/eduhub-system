import { useCallback, useEffect, useRef } from "react";
import { useAuth } from "../../context/AuthContext";
import {
  advisorBridgeError,
  advisorRequest,
  advisorStream,
  readAdvisorFrames,
  readSimulationFrames,
  simulationStream,
} from "../../services/api/advisorClient";
import type { StudentAcademicOverviewResponse } from "../../services/api/backendContract";
import type {
  AdvisorAbortMessage,
  AdvisorNoticeMessage,
  AdvisorProfileMessage,
  AdvisorReadyMessage,
  AdvisorRequestMessage,
  AdvisorResponseMessage,
} from "../../services/api/advisorProtocol";
import { ApiError, backendEnabled } from "../../services/api/httpClient";
import type { PageProps } from "../../types/navigation";
import { useUI } from "../../context/UIContext";
import { useLiveRequest } from "../live/client";
import { useLiveData } from "../live/LiveData";
import { logFrontendEvent } from "../../utils/logger";
import { ADVISOR_NOTICE_DURATION_MS } from "../../utils/notifications";
import "./advisor-page.css";

export default function AdvisorPage({ onNavigate }: PageProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const { refreshSession, session, withAccessToken, withSession } = useAuth();
  const { notify } = useUI();
  const request = useLiveRequest();
  useEffect(() => {
    const previousTitle = document.title;
    document.title = "EduGPT";
    return () => { document.title = previousTitle; };
  }, []);
  const load = useCallback(
    () => request<StudentAcademicOverviewResponse>("academicOverview"),
    [request],
  );
  const overview = useLiveData(backendEnabled ? load : undefined);
  const publishProfile = useCallback(() => {
    if (!backendEnabled) return;
    const data = overview?.data;
    const profile = data && {
      cumulativeGpa: data.cumulativeGpa,
      currentSemesterGpa: data.currentSemesterGpa,
      accumulatedCredits: data.accumulatedCredits,
      requiredGraduationCredits: data.requiredGraduationCredits,
      semesterTargetGpa: data.student.semesterTargetGpa ?? null,
      graduationTargetGpa: data.student.targetGpa,
      majorName: data.student.majorName,
      semesterName: data.currentSemester?.semesterName ?? null,
    };
    const message: AdvisorProfileMessage = profile
      ? { type: "eduhub:advisor-profile", status: "ready", profile }
      : { type: "eduhub:advisor-profile", status: overview?.error ? "error" : "loading" };
    frame.current?.contentWindow?.postMessage(message, window.location.origin);
  }, [overview]);
  useEffect(publishProfile, [publishProfile]);
  useEffect(() => {
    function receive(event: MessageEvent<AdvisorNoticeMessage | null>) {
      if (event.source !== frame.current?.contentWindow || event.origin !== window.location.origin) return;
      const data = event.data;
      if (data?.type === "eduhub:open-student-portal") {
        onNavigate("academic");
      }
      if (backendEnabled && data?.type === "eduhub:open-student-profile") {
        onNavigate("profile");
      }
      if (data?.type === "eduhub:advisor-notification" && typeof data.message === "string") {
        const tone = data.tone === "error" || data.tone === "success" || data.tone === "warning" ? data.tone : "info";
        notify(data.message, tone, typeof data.title === "string" ? data.title : undefined, {
          durationMs: ADVISOR_NOTICE_DURATION_MS,
        });
      }
      if (data?.type === "eduhub:advisor-theme") {
        document.documentElement.dataset.toastTheme = data.theme === "dark" ? "dark" : "light";
      }
      if (data?.type === "eduhub:advisor-diagnostic") {
        if (data.event === "agentFailure") logFrontendEvent("agentFailure", data.code === 4609 ? "warn" : "error");
        if (data.event === "stream") logFrontendEvent("stream");
        if (data.event === "runtime") logFrontendEvent("runtime");
      }
    }
    window.addEventListener("message", receive);
    return () => {
      delete document.documentElement.dataset.toastTheme;
      window.removeEventListener("message", receive);
    };
  }, [notify, onNavigate]);
  useEffect(() => {
    if (!backendEnabled) return;
    const requests = new Map<string, AbortController>();
    async function relay(event: MessageEvent<AdvisorRequestMessage | AdvisorAbortMessage | null>) {
      const child = frame.current?.contentWindow;
      const origin = window.location.origin;
      if (!child || event.source !== child || event.origin !== origin) return;
      const data = event.data;
      if (!data || typeof data.id !== "string") return;
      if (data.type === "eduhub:advisor-abort") {
        requests.get(data.id)?.abort(data.timeout ? new DOMException("Timeout", "TimeoutError") : undefined);
        return;
      }
      if (data.type !== "eduhub:advisor-request" || requests.has(data.id)) return;
      const controller = new AbortController();
      requests.set(data.id, controller);
      const { signal } = controller;
      const id = data.id;
      function reply(payload: Omit<AdvisorResponseMessage, "type" | "id">) {
        if (!signal.aborted) child?.postMessage({ type: "eduhub:advisor-response", id, ...payload } satisfies AdvisorResponseMessage, origin);
      }
      try {
        if (data.operation === "stream") {
          // Chỉ bọc bước mở stream để giới hạn việc gửi lại câu hỏi.
          const { stream, active } = await withSession(async (active) => ({
            stream: await advisorStream({ ...data.args }, active.accessToken, signal),
            active,
          }));
          let authInterrupted = false;
          for await (const event of readAdvisorFrames(stream)) {
            reply({ frame: event });
            if (event.event === "agent.error") {
              authInterrupted = event.data.data.code === 4000;
              break;
            }
            if (
              event.event === "agent.completed" ||
              event.event === "agent.cancelled" ||
              event.event === "agent.limit_reached"
            ) break;
          }
          if (authInterrupted) await refreshSession(active);
          reply({ done: true });
        } else if (data.operation === "analyzeStream") {
          const args = data.args;
          if (!args) throw new Error("Thiếu dữ liệu mô phỏng GPA.");
          const stream = await withAccessToken((token) => simulationStream(args, token, signal));
          for await (const event of readSimulationFrames(stream, signal)) {
            if (event.event === "simulation.completed") {
              reply({ done: true });
              return;
            }
            if (event.event === "simulation.error") {
              reply({ error: { ...event.data, tone: "error" } });
              return;
            }
            reply({ frame: event });
          }
          reply({ error: { message: "Kết nối phân tích bị gián đoạn trước khi nhận xét hoàn tất.", tone: "error" } });
        } else {
          reply({ done: true, result: await advisorRequest({ operation: data.operation, args: { ...data.args } }, withAccessToken, signal) });
        }
      } catch (error) {
        if (!signal.aborted && data.operation === "stream" && !(error instanceof ApiError)) logFrontendEvent("stream");
        reply({ error: advisorBridgeError(error, data.operation) });
      } finally {
        requests.delete(data.id);
      }
    }
    window.addEventListener("message", relay);
    return () => {
      window.removeEventListener("message", relay);
      requests.forEach((request) => request.abort());
    };
  }, [refreshSession, withAccessToken, withSession]);

  return (
    <section className="student-advisor-page" aria-label="EduGPT">
      <iframe
        ref={frame}
        className="student-advisor-frame"
        title="EduGPT"
        src={`${import.meta.env?.BASE_URL ?? "/"}edu-gpt.html${backendEnabled ? "?profile=live" : ""}`}
        onLoad={() => {
          publishProfile();
          if (backendEnabled && session) {
            frame.current?.contentWindow?.postMessage({
              type: "eduhub:advisor-ready",
              accountId: String(session.user.id),
            } satisfies AdvisorReadyMessage, window.location.origin);
          }
        }}
      />
    </section>
  );
}
