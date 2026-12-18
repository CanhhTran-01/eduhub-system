import type {
  AdvisorRequestStatusResponse,
  GpaSimulationCommentStreamEvent,
  GpaSimulationPreviewResponse,
  GpaSimulationRequest,
  GpaSimulationSnapshotResponse,
  SearchChatSessionsRequest,
} from "../../../docs/fe-api-contract";
import type { NotificationTone } from "../../utils/notifications";
import type {
  AdvisorChatConfigResponse,
  AdvisorChatRequest,
  AdvisorSseEvent,
  ChatSessionDetailResponse,
  ChatSessionSummaryResponse,
  PageResponse,
  StudentAcademicOverviewResponse,
} from "./apiContract";

export type AdvisorBridgeOperations = {
  chatConfig: [undefined, AdvisorChatConfigResponse];
  sessions: [
    SearchChatSessionsRequest,
    PageResponse<ChatSessionSummaryResponse>,
  ];
  session: [{ sessionId: string }, ChatSessionDetailResponse];
  renameSession: [
    { sessionId: string; title: string },
    ChatSessionSummaryResponse,
  ];
  updateSessionPin: [
    { sessionId: string; pinned: boolean },
    ChatSessionSummaryResponse,
  ];
  deleteSession: [{ sessionId: string }, void];
  status: [{ requestId: string }, AdvisorRequestStatusResponse];
  cancel: [{ requestId: string }, AdvisorRequestStatusResponse];
  snapshot: [undefined, GpaSimulationSnapshotResponse];
  preview: [GpaSimulationRequest, GpaSimulationPreviewResponse];
  analyzeStream: [GpaSimulationRequest, void];
  stream: [AdvisorChatRequest, void];
};

export type AdvisorOperation = keyof AdvisorBridgeOperations;
type AdvisorStreamFrames = {
  stream: AdvisorSseEvent;
  analyzeStream: Extract<GpaSimulationCommentStreamEvent, { event: "simulation.preview" | "simulation.delta" }>;
};
export type AdvisorFrame<K extends AdvisorOperation = keyof AdvisorStreamFrames> =
  K extends keyof AdvisorStreamFrames ? AdvisorStreamFrames[K] : never;

export type AdvisorRequestMessage<
  K extends AdvisorOperation = AdvisorOperation,
> = {
  [Operation in K]: {
    type: "eduhub:advisor-request";
    id: string;
    operation: Operation;
    args?: AdvisorBridgeOperations[Operation][0];
  };
}[K];

export type AdvisorAbortMessage = {
  type: "eduhub:advisor-abort";
  id: string;
  timeout?: boolean;
};

export type AdvisorFailure = {
  message?: string;
  title?: string;
  tone?: NotificationTone;
  suppressed?: boolean;
  code?: number;
  requestId?: string;
  errors?: readonly { field: string; message: string }[];
};

export type AdvisorResponseMessage = {
  type: "eduhub:advisor-response";
  id: string;
  frame?: AdvisorFrame;
  done?: boolean;
  result?: unknown;
  error?: AdvisorFailure;
};

export type AdvisorProfile = Pick<
  StudentAcademicOverviewResponse,
  | "cumulativeGpa"
  | "currentSemesterGpa"
  | "accumulatedCredits"
  | "requiredGraduationCredits"
> & {
  semesterTargetGpa: StudentAcademicOverviewResponse["student"]["semesterTargetGpa"];
  graduationTargetGpa: StudentAcademicOverviewResponse["student"]["targetGpa"];
  majorName: StudentAcademicOverviewResponse["student"]["majorName"];
  semesterName: string | null;
};

export type AdvisorProfileMessage =
  | { type: "eduhub:advisor-profile"; status: "ready"; profile: AdvisorProfile }
  | {
      type: "eduhub:advisor-profile";
      status: "loading" | "error";
      profile?: undefined;
    };

export type AdvisorReadyMessage = {
  type: "eduhub:advisor-ready";
  accountId: string;
};

export type AdvisorDiagnostic = "agentFailure" | "stream" | "runtime";

export type AdvisorNoticeMessage =
  | { type: "eduhub:open-student-portal" | "eduhub:open-student-profile" }
  | {
      type: "eduhub:advisor-notification";
      message: string;
      title?: string;
      tone: NotificationTone;
    }
  | { type: "eduhub:advisor-theme"; theme: "light" | "dark" }
  | {
      type: "eduhub:advisor-diagnostic";
      event: AdvisorDiagnostic;
      code?: number;
    };
