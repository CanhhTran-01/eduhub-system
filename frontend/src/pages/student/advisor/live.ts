import type {
  AdvisorMessagePayloadResponse,
  AdvisorRequestState,
  ChatResponse,
  ChatSessionSummaryResponse,
  PageResponse,
} from "../../../../docs/fe-api-contract";
import type { AdvisorFailure } from "../../../services/api/advisorProtocol";
import { requireElement, setChatSessionTitle, setScenarioState } from "./dom";
import type * as dom from "./dom";
import {
  advisorPayload,
  createAdvisorSources,
  finish,
  goalBadge,
  type AdvisorAnswer,
} from "./live-cards";
import { advisorUuid, type AdvisorBridge, type AdvisorPending } from "./bridge";
import { createAdvisorChatSettings } from "./chat-settings";
import {
  appendAdvisorSkeletonRows,
  advisorFailureToast,
  getAdvisorFailure,
  advisorTerminalOutcome,
  formatAdvisorScore,
  reportAdvisorDiagnostic,
} from "./feedback";
import {
  createAdvisorHistorySearch,
  type AdvisorHistoryRow,
  focusHistoryAction,
  manageAdvisorHistory,
  renderAdvisorHistory,
} from "./history";
import { createAdvisorActivity } from "./response";
import { createAdvisorProgressQueue } from "./reveal";

const componentFields = {
  academic_profile: "academicProfile",
  gpa_goal: "gpaGoal",
  prerequisite_impact: "prerequisiteImpact",
  exam_score: "examScore",
  academic_progress: "academicProgress",
  graduation_goal: "graduationGoal",
} as const;

type TurnPayload = Partial<
  Pick<
    AdvisorMessagePayloadResponse,
    (typeof componentFields)[keyof typeof componentFields]
  >
>;
type Turn = {
  question: string;
  node: HTMLElement;
  prose: HTMLElement;
  clientRequestId: string;
  sequence: number;
  activity: ReturnType<typeof createAdvisorActivity>;
  progress: ReturnType<typeof createAdvisorProgressQueue>;
  sources: ReturnType<typeof createAdvisorSources>;
  payload: TurnPayload;
  requestId?: string;
  stopping: boolean;
  stream?: AdvisorPending<void>;
  statusTimer?: ReturnType<typeof setTimeout>;
  stopInitiated?: boolean;
  completionQueued?: boolean;
};
type SessionChange =
  | { operation: "renameSession"; title: string }
  | { operation: "updateSessionPin"; pinned: boolean }
  | { operation: "deleteSession" };

export function createLiveAdvisor({
  bridge,
  $,
  esc,
  ico,
  modal,
  toast,
  userNode,
  appendSentMessage,
  aiNode,
  setBusy: setComposerBusy,
  scroll,
  onStreamingChange,
  onOpen,
}: {
  bridge: AdvisorBridge;
  $: typeof dom.$;
  esc: typeof dom.esc;
  ico: typeof dom.ico;
  modal: typeof dom.modal;
  toast: typeof dom.toast;
  userNode: (text: string) => void;
  appendSentMessage: (text: string) => void;
  aiNode: () => HTMLElement;
  setBusy: (busy: boolean) => void;
  scroll: () => void;
  onStreamingChange: (streaming: boolean) => void;
  onOpen: () => void;
}) {
  const request = bridge.request;
  const chatSettings = createAdvisorChatSettings(bridge);
  let sessionId: string | undefined;
  let sessionTitle = "";
  let messages: (AdvisorAnswer & { role: "USER" | "ASSISTANT" })[] = [];
  let active: Turn | undefined;
  const pendingSources = new Set<ReturnType<typeof createAdvisorSources>>();
  let selectedVersion = 0;
  let loading = false;
  let listVersion = 0;
  let historyRequest:
    AdvisorPending<PageResponse<ChatSessionSummaryResponse>> | undefined;
  let sessions = new Map<string, ChatSessionSummaryResponse>();
  const pendingSessionIds = new Set<string>();
  let historyPage = 0;
  let historyRetryPage = 0;
  let historyLast = true;
  let historyHasLoaded = false;
  let historyError: string | undefined;
  let historyLoading = false;
  const historySearch = createAdvisorHistorySearch({
    $,
    ico,
    toast,
    getRecentSessions: () => ({
      content: [...sessions.values()],
      page: historyPage,
      last: historyLast,
      hasLoaded: historyHasLoaded,
    }),
    loadPage: (query) => bridge.start("sessions", query),
    openSession(id) {
      if (active || loading) {
        toast("Hãy dừng hoặc chờ hội thoại hiện tại tải xong.");
        return false;
      }
      void open(id);
      return true;
    },
  });

  function setBusy(busy: boolean) {
    setComposerBusy(busy);
    chatSettings.setBusy(busy);
  }

  function updateScenario() {
    const latest = [...messages]
      .reverse()
      .find((row) => advisorPayload(row)?.gpaGoal);
    const goal = latest && advisorPayload(latest)?.gpaGoal;
    $("#scenarioData").innerHTML = goal?.preview
      ? `<div class="scenario-tag">Phương án trong hội thoại</div>
        <div class="line"><span>GPA kỳ dự kiến</span><b>${formatAdvisorScore(goal.preview.semesterGpa)}</b></div>
        <div class="line"><span>GPA tích lũy cuối kỳ</span><b>${formatAdvisorScore(goal.preview.cumulativeGpa)}</b></div>
        <div class="line"><span>Mục tiêu kỳ</span><b>${formatAdvisorScore(goal.preview.semesterTargetGpa)}</b></div>
        <div class="scenario-status-row">${goalBadge(goal)}</div>`
      : goal
        ? `<p>${esc(goal.message)}</p>`
        : "";
    setScenarioState(goal ? "result" : "empty");
  }

  function updateFollowups() {
    const latest = [...messages]
      .reverse()
      .find((row) => row.role === "ASSISTANT");
    const payload = latest && advisorPayload(latest);
    const prompts = payload?.gpaGoal
      ? [
          "Tôi có thể hạ mức điểm giả định của môn nào và vẫn đạt mục tiêu?",
          "Phân tích mục tiêu GPA tốt nghiệp",
        ]
      : payload?.prerequisiteImpact
        ? ["Nếu tôi phải học lại một môn thì nên điều chỉnh kế hoạch thế nào?"]
        : latest?.citations?.length
          ? ["Quy định này áp dụng thế nào với chương trình đào tạo của tôi?"]
          : [];
    $("#followups").innerHTML = prompts.length
      ? '<span class="follow-label">Hỏi tiếp</span>' +
        prompts
          .map(
            (prompt) =>
              `<button type="button" data-prompt="${esc(prompt)}">${esc(prompt)}</button>`,
          )
          .join("")
      : "";
  }

  function clearPendingSources() {
    for (const sources of pendingSources) sources.cancel();
  }

  function dispose() {
    const turn = active;
    if (turn) {
      conclude(turn, { suppressed: true });
      turn.stream?.abort();
    }
    clearPendingSources();
  }

  function render() {
    setChatSessionTitle(messages.length ? sessionTitle : "");
    clearPendingSources();
    $("#thread").replaceChildren();
    $("#thread").setAttribute("aria-busy", "false");
    for (const row of messages) {
      if (row.role === "USER") userNode(row.content);
      else finish(aiNode(), row);
    }
    updateScenario();
    updateFollowups();
    requestAnimationFrame(scroll);
  }

  function syncSessionTitle(summary: ChatSessionSummaryResponse) {
    if (summary.sessionId !== sessionId) return;
    sessionTitle = summary.title || "Cuộc trò chuyện";
    if (!loading && messages.length) setChatSessionTitle(sessionTitle);
  }

  function renderHistory() {
    const list = $("#histList");
    const rows = [...sessions.values()].map((session) => ({
      id: session.sessionId,
      title: session.title || "Cuộc trò chuyện",
      pinned: session.pinned === true,
    }));
    renderAdvisorHistory(list, rows, {
      ico,
      activeId: sessionId,
      pending: historyLoading || Boolean(historyError),
      pendingIds: pendingSessionIds,
      open,
      async pin(session) {
        try {
          await updateSession(
            session,
            { operation: "updateSessionPin", pinned: !session.pinned },
            session.pinned ? "Đã bỏ ghim hội thoại." : "Đã ghim hội thoại.",
          );
        } catch (error) {
          advisorFailureToast(toast, error);
        } finally {
          focusHistoryAction(session.id, ".pin");
        }
      },
      manage,
    });
    if (historyLoading || historyError) {
      if (historyLoading) appendAdvisorSkeletonRows(list, rows.length ? 2 : 5);
      const note = document.createElement("p");
      note.className = "empty";
      note.setAttribute("role", "status");
      note.textContent = historyLoading
        ? "Đang tải lịch sử…"
        : (historyError ?? "");
      list.append(note);
    }
    if (!historyLoading && (historyError || !historyLast)) {
      const nextPage = historyError ? historyRetryPage : historyPage + 1;
      const more = document.createElement("button");
      more.type = "button";
      more.className = "btn live-advisor-more";
      more.textContent = historyError ? "Tải lại lịch sử" : "Xem thêm";
      more.addEventListener("click", () => void loadSessions(nextPage));
      list.append(more);
    }
  }

  function forgetSession(id: string) {
    sessions.delete(id);
    if (sessionId !== id) return;
    // Bỏ lựa chọn và kết nối phía FE; DELETE không tự hủy lượt model đang chạy trên BE.
    dispose();
    newChat();
  }

  async function updateSession(
    session: AdvisorHistoryRow,
    change: SessionChange,
    successMessage: string,
  ) {
    const { operation, ...changes } = change;
    if (pendingSessionIds.has(session.id)) return;
    pendingSessionIds.add(session.id);
    renderHistory();
    try {
      const summary = await request(operation, {
        sessionId: session.id,
        ...changes,
      });
      if (operation === "deleteSession") forgetSession(session.id);
      else if (summary) {
        if (sessions.has(session.id)) sessions.set(session.id, summary);
        syncSessionTitle(summary);
      }
      // Đọc lại từ trang đầu để thứ tự ghim và ranh giới phân trang luôn do BE quyết định.
      const refreshed = await loadSessions(0, false);
      if (refreshed === false) {
        toast(
          "Thao tác đã được lưu, nhưng chưa tải lại được lịch sử.",
          "warning",
          successMessage,
        );
      } else toast(successMessage, "success");
    } catch (error) {
      if (getAdvisorFailure(error).code === 4602) {
        forgetSession(session.id);
        await loadSessions(0, false);
      }
      throw error;
    } finally {
      pendingSessionIds.delete(session.id);
      renderHistory();
    }
  }

  function manage(row: AdvisorHistoryRow) {
    if (active || loading) {
      toast("Hãy chờ hội thoại hiện tại tải hoặc trả lời xong.");
      return;
    }
    manageAdvisorHistory(row.title, {
      modal,
      toast,
      serverBacked: true,
      onRename: (title) =>
        updateSession(
          row,
          { operation: "renameSession", title },
          "Đã đổi tên hội thoại.",
        ),
      onDelete: () =>
        updateSession(row, { operation: "deleteSession" }, "Đã xóa hội thoại."),
      onRestoreFocus: () => focusHistoryAction(row.id, ".history-manage"),
    });
  }

  async function loadSessions(page = 0, reportFailure = true) {
    const version = ++listVersion;
    historyRequest?.abort();
    historyRetryPage = page;
    historyLoading = true;
    historyError = undefined;
    renderHistory();
    try {
      historyRequest = bridge.start("sessions", { page, size: 20 });
      const result = await historyRequest.promise;
      if (version !== listVersion) return;
      if (page === 0) sessions = new Map();
      for (const row of result.content ?? []) {
        sessions.set(row.sessionId, row);
        syncSessionTitle(row);
      }
      historyPage = page;
      historyLast = result.last;
      historyHasLoaded = true;
      historySearch.refreshRecent();
      return true;
    } catch (error) {
      if (version !== listVersion) return;
      historyError = "Chưa tải được lịch sử hội thoại.";
      if (reportFailure) advisorFailureToast(toast, error);
      return false;
    } finally {
      if (version === listVersion) {
        historyRequest = undefined;
        historyLoading = false;
        renderHistory();
      }
    }
  }

  async function open(id: string, reportFailure = true) {
    if (active) {
      toast("Hãy dừng hoặc chờ phản hồi hiện tại.");
      return;
    }
    const version = ++selectedVersion;
    loading = true;
    const preview = sessions.get(id);
    setChatSessionTitle(preview?.lastMessageAt ? preview.title : "");
    setScenarioState("loading");
    clearPendingSources();
    $("#thread").replaceChildren();
    $("#thread").setAttribute("aria-busy", "true");
    appendAdvisorSkeletonRows($("#thread"), 3);
    try {
      const detail = await request("session", { sessionId: id });
      if (version !== selectedVersion) return;
      sessionId = detail.sessionId;
      sessionTitle = detail.title || "Cuộc trò chuyện";
      messages = detail.messages ?? [];
      renderHistory();
      render();
      onOpen();
    } catch (error) {
      if (version !== selectedVersion) return;
      render();
      if (reportFailure) advisorFailureToast(toast, error);
    } finally {
      if (version === selectedVersion) loading = false;
    }
  }

  function newChat() {
    if (active) {
      toast("Hãy dừng hoặc chờ phản hồi hiện tại.");
      return;
    }
    selectedVersion++;
    loading = false;
    sessionId = undefined;
    sessionTitle = "";
    messages = [];
    renderHistory();
    render();
    onOpen();
    $("#prompt").focus();
  }

  function accept(turn: Turn, response: ChatResponse) {
    if (active !== turn) return;
    turn.activity.complete(response.content);
    turn.prose.replaceChildren();
    const savedResponse = response;
    sessionId = response.sessionId;
    const payload = advisorPayload(response);
    const fromEvent: AdvisorAnswer =
      response.payload == null && Object.keys(turn.payload).length
        ? {
            ...savedResponse,
            payload: {
              ...turn.payload,
              schemaVersion: 3,
              type: "eduhub.advisor.message",
            },
          }
        : payload
          ? { ...savedResponse, payload: { ...turn.payload, ...payload } }
          : savedResponse;
    const citations = turn.sources.complete(
      response.citations,
      () => {
        finish(turn.node, fromEvent, { streamedText: turn.activity.streamedText });
        return requireElement(turn.node, ".extras");
      },
      fromEvent,
    );
    messages.push(
      { role: "USER", content: turn.question },
      { role: "ASSISTANT", ...fromEvent, citations },
    );
    releaseTurn(turn);
    updateScenario();
    updateFollowups();
    void loadSessions();
    scroll();
  }

  function releaseTurn(turn: Turn) {
    clearTimeout(turn.statusTimer);
    turn.progress.cancel();
    active = undefined;
    setBusy(false);
  }

  function conclude(turn: Turn, outcome: AdvisorFailure) {
    if (active !== turn) return;
    turn.activity.interrupt();
    turn.sources.cancel();
    turn.prose.textContent =
      outcome.tone === "info" && outcome.title === "Đã dừng lượt trả lời"
        ? "Lượt trả lời đã dừng."
        : "Lượt trả lời chưa hoàn tất.";
    releaseTurn(turn);
    updateScenario();
    if (!outcome.suppressed)
      toast(
        outcome.message || outcome.title || "Lượt trả lời chưa hoàn tất.",
        outcome.tone,
        outcome.message ? outcome.title : undefined,
      );
    scroll();
  }

  const unknownTurn = {
    title: "Chưa xác định được kết quả lượt trả lời",
    message: "Hãy kiểm tra lịch sử hội thoại trước khi gửi lại.",
    tone: "error",
  } satisfies AdvisorFailure;

  function settleTurn(
    turn: Turn,
    state: AdvisorRequestState,
    code?: number | null,
    response?: ChatResponse | null,
  ) {
    if (active !== turn || turn.completionQueued) return;
    if (state === "COMPLETED" && response) {
      // Lượt đã được BE lưu; chỉ đợi các bước hiển thị, không tra lại trạng thái khi SSE đóng.
      turn.completionQueued = true;
      turn.progress.enqueue(() => accept(turn, response));
      return;
    }
    if (state === "FAILED")
      reportAdvisorDiagnostic("agentFailure", code ?? undefined);
    const outcome =
      state === "COMPLETED" ? unknownTurn : advisorTerminalOutcome(state, code);
    conclude(turn, outcome);
  }

  async function recover(turn: Turn, requestId?: string) {
    if (!requestId) return false;
    const status = await request("status", { requestId });
    if (active !== turn || turn.stopping) return true;
    if (status.clientRequestId !== turn.clientRequestId) {
      conclude(turn, {
        title: "Lượt gửi trùng đã được đối chiếu",
        message:
          status.state === "RUNNING"
            ? "Một lượt khác của bạn đang xử lý."
            : "Hãy xem kết quả lượt trước trong lịch sử.",
        tone: "info",
      });
      void loadSessions(0, false);
      return true;
    }
    turn.requestId = requestId;
    if (status.state === "RUNNING") {
      if (!turn.activity.streamedText)
        turn.prose.textContent = "Đang xác minh trạng thái lượt trả lời…";
      clearTimeout(turn.statusTimer);
      turn.statusTimer = setTimeout(
        () =>
          recover(turn, requestId).catch((error) => {
            if (active === turn && !turn.stopping)
              conclude(
                turn,
                getAdvisorFailure(error).suppressed
                  ? getAdvisorFailure(error)
                  : unknownTurn,
              );
          }),
        2500,
      );
    } else {
      settleTurn(turn, status.state, status.errorCode, status.response);
    }
    return true;
  }

  async function send(raw: string) {
    const question = raw.trim();
    if (!question || active || loading) return;
    if (question.length > 2000) {
      toast("Câu hỏi tối đa 2.000 ký tự.", "warning", "Câu hỏi quá dài");
      return;
    }
    const settings = chatSettings.getSelection();
    if (!settings) return;
    const prompt = $("#prompt");
    appendSentMessage(question);
    // Tạo tên tạm từ 120 ký tự Unicode đầu, giống tên mặc định của BE.
    if (!sessionId) sessionTitle = Array.from(question).slice(0, 120).join("");
    setChatSessionTitle(sessionTitle);
    const node = aiNode();
    const clientRequestId = advisorUuid();
    node.id = `advisor-message-${clientRequestId}`;
    const prose = requireElement(node, ".prose");
    const sourcesContainer = document.createElement("div");
    sourcesContainer.id = `${node.id}-sources`;
    sourcesContainer.className = "advisor-sources";
    requireElement(node, ".answer").insertBefore(sourcesContainer, requireElement(node, ".extras"));
    const sources = createAdvisorSources(sourcesContainer, scroll, () => {
      pendingSources.delete(sources);
    });
    pendingSources.add(sources);
    const turn: Turn = {
      question,
      node,
      prose,
      clientRequestId,
      sequence: 0,
      activity: createAdvisorActivity(requireElement(node, ".trace"), node.id, scroll, onStreamingChange),
      progress: createAdvisorProgressQueue(),
      sources,
      payload: {},
      requestId: undefined,
      stopping: false,
    };
    active = turn;
    setBusy(true);
    scroll();
    const { activity, progress } = turn;
    let authInterrupted = false;
    turn.stream = bridge.start(
      "stream",
      {
        message: question,
        sessionId,
        clientRequestId: turn.clientRequestId,
        ...settings,
      },
      (frame) => {
        const envelope = frame.data;
        if (active !== turn || turn.completionQueued) return;
        if (frame.event === "agent.error" && frame.data.data.code === 4000) {
          authInterrupted = true;
          conclude(turn, { suppressed: true });
          if (!turn.stopInitiated && !prompt.value) {
            prompt.value = raw;
            prompt.dispatchEvent(new Event("input"));
          }
          return;
        }
        if (turn.stopInitiated) return;
        if (
          !turn.requestId &&
          frame.event === "agent.started" &&
          frame.data.data.clientRequestId === turn.clientRequestId
        )
          turn.requestId = envelope.requestId;
        if (
          turn.requestId !== envelope.requestId ||
          envelope.sequence <= turn.sequence
        )
          return;
        turn.sequence = envelope.sequence;
        if (frame.event === "agent.started") {
          progress.enqueue(activity.startAnalysis);
        } else if (frame.event === "agent.intent_preview") {
          const { text, replace, displayMessage } = frame.data.data;
          if (typeof text === "string" && typeof replace === "boolean")
            progress.enqueue(() => activity.showIntentPreview(text, replace));
          else if (typeof displayMessage === "string")
            progress.enqueue(() => activity.showIntentPreview(displayMessage, true));
        } else if (frame.event === "agent.intent_classified") {
          const { displayMessage } = frame.data.data;
          if (typeof displayMessage === "string")
            progress.enqueue(() => activity.showIntentClassified(displayMessage));
        } else if (frame.event === "tool.started") {
          const data = frame.data.data;
          if (data.toolName === "solveGpaGoal") setScenarioState("loading");
          progress.enqueue(() => activity.startTool(data.toolCallId, data.displayMessage));
        } else if (frame.event === "tool.completed") {
          progress.enqueue(() => activity.finishTool(frame.data.data.toolCallId));
        } else if (frame.event === "tool.failed") {
          const data = frame.data.data;
          progress.enqueue(() => activity.finishTool(data.toolCallId, data.displayMessage || "Gặp lỗi"));
        } else if (frame.event === "agent.synthesizing") {
          progress.enqueue(() => activity.showSynthesis(frame.data.data.displayMessage));
        } else if (frame.event === "text.preview") {
          const { text, replace } = frame.data.data;
          if (typeof text !== "string" || typeof replace !== "boolean") return;
          progress.enqueue(() => activity.showPreview(text, replace));
        } else if (frame.event === "agent.verifying") {
          progress.enqueue(() => {
            activity.beginVerification();
            turn.sources.beginVerification();
          });
        } else if (frame.event === "text.delta") {
          const { delta } = frame.data.data;
          if (typeof delta === "string")
            progress.enqueue(() => activity.appendVerifiedText(delta));
        } else if (
          frame.event === "ui.component" &&
          frame.data.data.schemaVersion === 1
        ) {
          const data = frame.data.data;
          if (data.type === "knowledge_sources") turn.sources.receive(data.payload);
          else if (Object.hasOwn(componentFields, data.type))
            Object.assign(turn.payload, { [componentFields[data.type]]: data.payload });
        } else if (frame.event === "context.updated") {
          const data: TurnPayload = frame.data.data;
          for (const field of Object.values(componentFields)) {
            if (Object.hasOwn(data, field))
              Object.assign(turn.payload, { [field]: data[field] });
          }
        } else if (frame.event === "agent.completed") {
          settleTurn(turn, "COMPLETED", undefined, frame.data.data);
        } else if (frame.event === "agent.error") {
          settleTurn(turn, "FAILED", frame.data.data.code);
        } else if (
          frame.event === "agent.cancelled" ||
          frame.event === "agent.limit_reached"
        ) {
          settleTurn(
            turn,
            frame.event === "agent.cancelled" ? "CANCELLED" : "LIMIT_REACHED",
          );
        }
      },
    );
    try {
      await turn.stream.promise;
      if (active !== turn || turn.stopInitiated || turn.completionQueued) return;
      if (!(await recover(turn, turn.requestId))) {
        reportAdvisorDiagnostic("stream");
        conclude(turn, unknownTurn);
      }
    } catch (caught) {
      const error = getAdvisorFailure(caught);
      if (authInterrupted) {
        advisorFailureToast(toast, error);
        return;
      }
      if (active !== turn || turn.stopInitiated || turn.completionQueued) return;
      if (error.suppressed) {
        conclude(turn, error);
        return;
      }
      const requestId = turn.requestId || error.requestId;
      try {
        if (requestId && (await recover(turn, requestId))) return;
      } catch {
        void loadSessions(0, false);
      }
      const invalidSetting =
        error.code === 1001
          ? error.errors?.find(({ field }) => field === "model" || field === "think")
          : undefined;
      if (
        !requestId &&
        !prompt.value &&
        (invalidSetting || error.code === 4605 || error.code === 4606 || error.code === 4613)
      ) {
        prompt.value = raw;
        prompt.dispatchEvent(new Event("input"));
      }
      let message = error.message || unknownTurn.message;
      if (invalidSetting?.field === "model") {
        message = "Mô hình đã chọn không khả dụng. Hãy chọn mô hình khác hoặc tải lại danh sách.";
      } else if (invalidSetting?.field === "think") {
        message = "Hãy tắt chế độ suy nghĩ hoặc tải lại danh sách mô hình.";
      }
      conclude(
        turn,
        error.code === 4612
          ? unknownTurn
          : {
              title: error.title || unknownTurn.title,
              message: requestId && error.message
                ? `${message} ${unknownTurn.message}`
                : message,
              tone: error.tone || "error",
            },
      );
    }
  }

  async function stop() {
    const turn = active;
    if (!turn || turn.stopping) return;
    // Khi bấm dừng, chốt ngay khung hiển thị theo các event đã nhận thay vì chờ hiệu ứng.
    turn.progress.flush();
    if (turn.completionQueued) return;
    turn.stopping = true;
    turn.stopInitiated = true;
    turn.activity.interrupt();
    turn.sources.stopLoading();
    clearTimeout(turn.statusTimer);
    const unknownStop = {
      ...unknownTurn,
      title: "Chưa xác nhận được việc dừng lượt trả lời",
    };
    try {
      if (!turn.requestId) {
        conclude(turn, unknownStop);
        return;
      }
      const status = await request("cancel", { requestId: turn.requestId });
      if (status.state === "RUNNING") {
        turn.stopping = false;
        await recover(turn, turn.requestId);
      } else {
        settleTurn(turn, status.state, status.errorCode, status.response);
      }
    } catch (caught) {
      const error = getAdvisorFailure(caught);
      if (error.suppressed) conclude(turn, error);
      else {
        turn.stopping = false;
        try {
          if (!(await recover(turn, turn.requestId)))
            conclude(turn, unknownStop);
        } catch {
          conclude(turn, unknownStop);
          void loadSessions(0, false);
        }
      }
    } finally {
      turn.stream?.abort();
    }
  }

  return {
    send,
    stop,
    newChat,
    render,
    dispose,
    start() {
      void loadSessions();
      void chatSettings.load();
    },
    search() {
      historySearch.open();
    },
  };
}
