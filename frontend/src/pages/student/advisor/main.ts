import type {
  AdvisorNoticeMessage,
  AdvisorProfile,
  AdvisorProfileMessage,
  AdvisorReadyMessage,
} from "../../../services/api/advisorProtocol";
import {
  calc,
  ceil,
  courses,
  fmt,
  fresh,
  grade,
  id,
  normalize,
  plan,
  readProfileGoals,
  store,
  type DemoAnswer,
  type DemoMessage,
  type DemoOverride,
  type DemoSession,
} from "./demo";
import "../../../styles/be-vietnam-pro.css";
import "../../../components/common/status-badge.css";
import "katex/dist/katex.min.css";
import "./advisor.css";
import {
  $,
  esc,
  ico,
  hydrate,
  toast,
  modal,
  renderStatusBadge,
  requireElement,
  setChatSessionTitle,
  setScenarioState,
  updateSendButtonAvailability,
} from "./dom";
import { createAdvisorBridge } from "./bridge";
import {
  formatAdvisorScore,
  reportAdvisorDiagnostic,
  closeAdvisorDialog,
} from "./feedback";
import {
  createAdvisorHistorySearch,
  focusHistoryAction,
  manageAdvisorHistory,
  renderAdvisorHistory,
} from "./history";
import { renderAdvisorProgress } from "./response";
import { createAdvisorScroll } from "./scroll";
import { createSidebarResize } from "./sidebar-resize";
import { createLiveAdvisor } from "./live";
import {
  createDemoSimulator,
  createLiveSimulator,
  delay,
} from "./simulator-api";
import { createSimulator } from "./simulator";
import { openExamGuide } from "./exam-guide";
import { openAdvisorResultDetail } from "./result-details";
hydrate();
let current =
    store.sessions.find((s) => s.id === store.current) || store.sessions[0],
  busy = false,
  controller: { cancel: boolean } | null = null;
const thread = $("#thread"),
  msgs = $("#messages"),
  scrollIndicator = $("#advisorScrollIndicator");
const chatForm = $("#chatForm");
const composerInner = $(".composer-inner");
const demoConversationLabel =
  '<div class="date">Cuộc trò chuyện · Dữ liệu học vụ mẫu</div>';
const chatScroll = createAdvisorScroll(msgs, scrollIndicator);
new ResizeObserver(() => chatScroll.scroll()).observe(thread);
new ResizeObserver(() => chatScroll.scroll()).observe(msgs);
function persist() {
  store.current = current.id;
  try {
    localStorage.setItem("eduhub-v5", JSON.stringify(store));
  } catch {}
}
function sync() {
  const s = current.state,
    goals = readProfileGoals(),
    v = {
      g: s.preview?.g || s.grades,
      term: goals.termGoal,
      grad: goals.graduationGoal,
    },
    c = calc(v.g, v.grad);
  renderAcademicSummary();
  $("#sideTerm").textContent = fmt(c.term);
  $("#scenarioData").setAttribute(
    "aria-label",
    s.preview ? "Phương án đề xuất chưa áp dụng" : "Kịch bản giả định",
  );
  $("#scenarioTag").textContent = s.preview
    ? "Đề xuất · chưa áp dụng"
    : "Giả định";
  $("#sideCum").textContent = fmt(c.cum);
  $("#sideRemain").textContent = fmt(Math.max(0, ceil(c.remain)));
  $("#sideStatus").textContent =
    c.term + 1e-9 >= v.term
      ? "Đạt mục tiêu " + fmt(v.term)
      : "Chưa đạt mục tiêu " + fmt(v.term);
  $("#sideStatus").dataset.tone = c.term + 1e-9 >= v.term ? "success" : "warning";
  $("#remainNote").textContent =
    c.remain > 4
      ? "Vượt cận 4.00 của kế hoạch mẫu"
      : v.g.includes(0)
        ? "Có điểm F · chưa xét học lại"
        : "Cận trung bình · chưa xét tổ hợp điểm";
  $("#impact").dataset.tone = v.g[0] === 0 ? "danger" : "success";
  $("#impact").title =
    v.g[0] === 0
      ? "Spring Boot (F): Microservices bị chặn trực tiếp; Cloud Architecture có thể bị ảnh hưởng."
      : "Không phát sinh chặn trong chuỗi tiên quyết mẫu.";
  $("#impact").textContent =
    v.g[0] === 0 ? "Vướng tiên quyết" : "Thỏa mãn tiên quyết";
  setScenarioState(s.hasScenario ? "result" : "empty");
  followups();
  persist();
}

function renderDemoSessions() {
  setChatSessionTitle(current.messages.length ? current.title : "");
  const rows = store.sessions.map((session) => ({
    id: session.id,
    title: session.title,
    pinned: Boolean(session.pin),
  }));
  renderAdvisorHistory($("#histList"), rows, {
    ico,
    activeId: current.id,
    open(id) {
      const session = store.sessions.find((item) => item.id === id);
      if (session && switchTo(session)) closeMobilePanels();
    },
    pin(row) {
      const session = store.sessions.find((item) => item.id === row.id);
      if (!session) return;
      session.pin = !row.pinned;
      persist();
      renderDemoSessions();
      toast(
        session.pin ? "Đã ghim hội thoại." : "Đã bỏ ghim hội thoại.",
        "success",
      );
    },
    manage(row) {
      if (busy) {
        toast("Hãy dừng hoặc chờ phản hồi hiện tại.");
        return;
      }
      const session = store.sessions.find((item) => item.id === row.id);
      if (!session) return;
      manageAdvisorHistory(row.title, {
        modal,
        toast,
        onRename(title) {
          session.title = title;
          session.customTitle = true;
          persist();
          renderDemoSessions();
          toast("Đã đổi tên hội thoại.", "success");
        },
        onDelete: () => deleteSession(row.id),
        onRestoreFocus() {
          focusHistoryAction(row.id, ".history-manage");
        },
      });
    },
  });
}
function followups() {
  let m = [...current.messages].reverse().find((m) => m.role === "ai");
  let q =
    m?.card === "impact"
      ? ["Nếu tôi học lại Spring Boot thì sao?", "Tìm phương án bù GPA"]
      : m?.card === "scenario"
        ? [
            "Nếu Spring Boot chỉ được B+ thì sao?",
            "Phân tích mục tiêu GPA tốt nghiệp",
          ]
        : m?.card === "source"
          ? ["Giải thích cách tính GPA", "Phân tích ảnh hưởng tiên quyết"]
          : m?.kind === "exam"
            ? ["Điểm quá trình 8, muốn tổng kết 9, cần thi bao nhiêu?"]
            : m?.kind === "review"
              ? ["Tìm phương án đạt GPA kỳ"]
              : [];
  $("#followups").innerHTML = q.length
    ? '<span class="follow-label">Gợi ý hỏi tiếp</span>' +
      q
        .map((x) => `<button data-prompt="${esc(x)}">${esc(x)}</button>`)
        .join("")
    : "";
}
const scroll = () => chatScroll.scroll();
const scrollLiveChat = scroll;
function userNode(text: string) {
  const el = document.createElement("div");
  el.className = "user";
  el.setAttribute("role", "group");
  el.setAttribute("aria-label", "Bạn");
  el.innerHTML = `<div class="bubble">${esc(text)}</div>`;
  thread.append(el);
}
function resetComposer() {
  const prompt = $("#prompt");
  prompt.value = "";
  prompt.dispatchEvent(new Event("input"));
  prompt.style.height = "";
  for (const animation of composerInner.getAnimations()) {
    animation.cancel();
  }
}
function appendSentMessage(text: string) {
  const animate =
    !thread.hasChildNodes() &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const startTop = animate ? chatForm.getBoundingClientRect().top : null;
  resetComposer();
  userNode(text);
  if (startTop === null) return;

  // Apply the docked layout immediately, then slide from the previous position.
  const offset = startTop - chatForm.getBoundingClientRect().top;
  composerInner.animate(
    [{ transform: `translateY(${offset}px)` }, { transform: "translateY(0)" }],
    { duration: 340, easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" },
  );
}
function aiNode() {
  const el = document.createElement("div");
  el.className = "assistant";
  el.setAttribute("role", "group");
  el.setAttribute("aria-label", "EduGPT");
  el.innerHTML = `<div class="answer"><div class="trace"></div><div class="prose"></div><div class="extras"></div></div>`;
  thread.append(el);
  return el;
}
function renderCard(m: DemoAnswer) {
  if (m.card === "source")
    return `<div class="source"><b>Nguồn demo: Sổ tay học vụ (minh họa)</b><br>Quy tắc chính thức chưa được kết nối. Hãy đối chiếu quy chế và CTĐT thực tế.</div><div class="actions"><button class="btn" data-prompt="Phân tích ảnh hưởng tiên quyết">${ico("network")} Xem ví dụ trên hồ sơ mẫu</button></div>`;
  if (m.card === "impact") {
    let bad = m.g?.[0] === 0;
    const rows = [
      [
        "Spring Boot",
        "—",
        "Microservices",
        bad ? "Chặn Microservices" : "Thỏa mãn",
      ],
      [
        "Microservices",
        "Spring Boot",
        "Cloud Architecture",
        bad ? "Có nguy cơ chậm chuỗi" : "Thỏa mãn nếu đã qua Spring Boot",
      ],
      ["Cloud Architecture", "Microservices", "—", "Phụ thuộc Microservices"],
      ["Database", "—", "—", "Không có ràng buộc mẫu"],
      ["Software Engineering", "—", "—", "Không có ràng buộc mẫu"],
      ["English", "—", "—", "Không có ràng buộc mẫu"],
    ];
    return `<div class="result"><div class="result-head">${ico("network")} Tiên quyết kỳ này</div><div class="result-body"><table><thead><tr><th>Môn</th><th>Tiên quyết</th><th>Môn sau</th><th>Trạng thái</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td><span class="grade ${r[3].includes("Chặn") ? "bad" : r[3].includes("Thỏa mãn") ? "good" : ""}">${r[3]}</span></td></tr>`).join("")}</tbody></table><p class="muted">${bad ? "Kịch bản hiện tại đang giả định Spring Boot = F, nên chuỗi Microservices → Cloud Architecture cần được chú ý." : "Kịch bản hiện tại thỏa mãn chuỗi tiên quyết mẫu. Chưa có lịch mở môn nên chưa suy ra thời gian tốt nghiệp."}</p></div></div><div class="actions"><button class="btn" data-prompt="Tìm phương án GPA phù hợp nếu có một môn trong chuỗi tiên quyết bị trượt">Tìm phương án GPA</button><button class="btn" data-act="edit">Sửa giả định</button></div>`;
  }
  if (m.card === "scenario" && m.g && m.grad != null && m.term != null) {
    const { g, grad, term } = m;
    const c = calc(g, grad);
    const pass = c.term + 1e-9 >= term;
    return `<div class="result"><div class="result-head">${ico("book")} Kịch bản học tập <div class="spacer"></div>${pass ? renderStatusBadge("Đạt mục tiêu kỳ", "success") : renderStatusBadge("Chưa đạt mục tiêu kỳ", "warning")}</div><table><thead><tr><th>Học phần</th><th>TC</th><th>Điểm dự kiến</th><th>Hệ 4</th></tr></thead><tbody>${courses.map((n, i) => `<tr><td>${n}${m.locked?.[i] ? ' <span class="muted">· cố định</span>' : ""}</td><td>3</td><td><span class="grade ${g[i] === 0 ? "bad" : g[i] >= 3.5 ? "good" : ""}">${grade(g[i])}</span></td><td>${formatAdvisorScore(g[i])}</td></tr>`).join("")}</tbody></table><div class="result-kpis"><div><small>GPA học kỳ</small><strong>${fmt(c.term)}</strong></div><div><small>GPA cuối kỳ</small><strong>${fmt(c.cum)}</strong></div><div><small>42 TC còn lại cần TB</small><strong>${fmt(Math.max(0, ceil(c.remain)))}</strong></div></div></div><div class="actions">${m.proposed ? `<button class="btn primary" data-apply="${esc(JSON.stringify({ g: m.g, term: m.term, grad: m.grad, locked: m.locked }))}">${ico("check")} Áp dụng phương án</button>` : ""}<button class="btn" data-prompt="Tìm phương án khác">${ico("target")} Phương án khác</button><button class="btn" data-act="edit">${ico("sliders")} Sửa giả định</button></div>`;
  }
  return "";
}
function finishNode(el: HTMLElement, m: DemoAnswer) {
  const steps = (m.tools ?? []).map(([, label]) => ({ label }));
  renderAdvisorProgress(requireElement(el, ".trace"), steps, {
    elapsedMs: m.processingMs,
  });
  requireElement(el, ".prose").textContent = m.text;
  requireElement(el, ".extras").innerHTML =
    renderCard(m) +
    `<div class="msg-actions"><button data-copy="${esc(m.text)}" title="Sao chép">${ico("copy")}</button><button data-retry title="Tạo lại phản hồi">${ico("refresh")}</button><button data-vote="up" title="Hữu ích">${ico("up")}</button><button data-vote="down" title="Chưa hữu ích">${ico("down")}</button></div>`;
}
function render() {
  thread.innerHTML = current.messages.length ? demoConversationLabel : "";
  current.messages.forEach((m) => {
    if (m.role === "user") userNode(m.text);
    else finishNode(aiNode(), m);
  });
  renderDemoSessions();
  sync();
  requestAnimationFrame(() => chatScroll.follow());
}
function setBusy(b: boolean) {
  if (b && !busy) chatScroll.follow();
  busy = b;
  if (!b) chatScroll.setStreaming(false);
  $("#send").innerHTML = ico(b ? "stop" : "send");
  $("#send").title = b ? "Dừng phản hồi" : "Gửi";
  $("#send").setAttribute("aria-label", b ? "Dừng phản hồi" : "Gửi");
  if (!liveProfileMode) updateSendButtonAvailability(b);
  $("#prompt").placeholder = b
    ? "EduGPT đang phản hồi…"
    : "Hỏi EduGPT về học vụ…";
}
function stop() {
  if (liveAdvisor) return void liveAdvisor.stop();
  if (controller) controller.cancel = true;
}
async function send(raw: string, override?: DemoOverride) {
  if (liveAdvisor) return liveAdvisor.send(raw);
  raw = raw.trim();
  if (!raw || busy) return;
  const session = current;
  const firstMessage = !session.messages.length;
  if (
    firstMessage &&
    !session.customTitle &&
    session.title === "Trò chuyện mới"
  ) {
    session.title = raw.length > 48 ? raw.slice(0, 48) + "…" : raw;
  }
  session.messages.push({
    role: "user",
    text: raw,
    ...(override ? { override } : {}),
  });
  appendSentMessage(raw);
  if (firstMessage)
    thread.insertAdjacentHTML("afterbegin", demoConversationLabel);
  renderDemoSessions();
  persist();
  const el = aiNode();
  const trace = requireElement(el, ".trace");
  const prose = requireElement(el, ".prose");
  const token = { cancel: false };
  const startedAt = performance.now();
  controller = token;
  setBusy(true);
  scroll();
  try {
    renderAdvisorProgress(trace, [], {
      pendingLabel: "Đang xác định yêu cầu…",
    });
    await delay(550);
    if (token.cancel) throw 0;
    const { result, state } = plan(raw, current, override);
    if (
      result.tools.some(
        ([name]) => name === "simulate_gpa" || name === "solve_gpa_goal",
      )
    ) {
      setScenarioState("loading");
    }
    const steps = [];
    for (const [, label] of result.tools) {
      if (token.cancel) throw 0;
      const step = { label, running: true };
      steps.push(step);
      renderAdvisorProgress(trace, steps);
      scroll();
      await delay(650);
      if (token.cancel) throw 0;
      step.running = false;
    }
    const elapsedMs = performance.now() - startedAt;
    renderAdvisorProgress(
      trace,
      steps,
      steps.length ? { pendingLabel: "Đang soạn câu trả lời…", elapsedMs } : {},
    );
    const chars = Array.from(result.text);
    const node = document.createTextNode("");
    const cursor = document.createElement("span");
    cursor.className = "cursor";
    prose.append(node, cursor);
    chatScroll.setStreaming(true);
    for (let i = 0; i < chars.length; i += 4) {
      if (token.cancel) throw 0;
      node.appendData(chars.slice(i, i + 4).join(""));
      if (i % 24 === 0) scroll();
      await delay(16);
    }
    cursor.remove();
    chatScroll.setStreaming(false);
    if (token.cancel) throw 0;
    if (steps.length) result.processingMs = elapsedMs;
    session.state = state;
    session.messages.push(result);
    finishNode(el, result);
    sync();
    scroll();
  } catch {
    setScenarioState(session.state.hasScenario ? "result" : "empty");
    const partial = prose.textContent;
    const message: DemoAnswer = {
      role: "ai",
      text: token.cancel
        ? partial
          ? partial + "\n\n[Đã dừng phản hồi]"
          : "Đã dừng phản hồi. Kịch bản chưa thay đổi."
        : "Không thể hoàn thành demo. Vui lòng thử lại.",
      tools: [],
    };
    session.messages.push(message);
    finishNode(el, message);
    scroll();
    if (!token.cancel) {
      reportAdvisorDiagnostic("runtime");
      toast(
        "Hãy tải lại trợ lý để tiếp tục.",
        "error",
        "Không thể hoàn tất lượt trả lời",
      );
    }
  } finally {
    controller = null;
    setBusy(false);
    persist();
    renderDemoSessions();
  }
}
function switchTo(s: DemoSession) {
  if (busy) {
    toast("Hãy dừng hoặc chờ phản hồi hiện tại.");
    return;
  }
  if (current === s) return true;
  setScenarioState("loading");
  current = s;
  render();
  return true;
}
function blankSession(): DemoSession {
  const goals = readProfileGoals();
  return {
    id: id(),
    title: "Trò chuyện mới",
    pin: false,
    state: { ...fresh(), term: goals.termGoal, grad: goals.graduationGoal },
    messages: [],
  };
}
function newChat() {
  if (liveAdvisor) return liveAdvisor.newChat();
  if (busy) {
    toast("Hãy dừng phản hồi trước khi tạo hội thoại.");
    return;
  }
  const session = blankSession();
  store.sessions.unshift(session);
  resetComposer();
  current = session;
  render();
  closeMobilePanels();
  $("#prompt").focus();
}
function deleteSession(sessionId: string) {
  if (busy) return;
  const index = store.sessions.findIndex((item) => item.id === sessionId);
  if (index === -1) return;
  store.sessions.splice(index, 1);
  simulator.forgetDraft(sessionId);
  const deletingCurrent = current.id === sessionId;
  if (deletingCurrent) {
    if (!store.sessions.length) store.sessions.push(blankSession());
    current = store.sessions[Math.min(index, store.sessions.length - 1)];
    render();
  } else {
    renderDemoSessions();
    persist();
  }
  toast("Đã xóa hội thoại.", "success");
}
$("#modal").addEventListener("cancel", (event) => {
  event.preventDefault();
  if ($("#modal").getAttribute("aria-busy") !== "true")
    closeAdvisorDialog($("#modal"));
});
$("#modal").addEventListener("click", (event) => {
  if (event.target !== event.currentTarget) return;
  const frame = $("#modal").classList.contains("whatif")
    ? $("#modalFrame")
    : $("#modal");
  const bounds = frame.getBoundingClientRect();
  if (
    event.clientX < bounds.left ||
    event.clientX > bounds.right ||
    event.clientY < bounds.top ||
    event.clientY > bounds.bottom
  )
    closeAdvisorDialog($("#modal"));
});
const liveProfileMode =
  new URLSearchParams(window.location.search).get("profile") === "live";
$("#sideResult").classList.toggle("scenario-body-demo", !liveProfileMode);
let liveProfile: AdvisorProfile | null = null;
let profileStatus: AdvisorProfileMessage["status"] = "loading";
const profileNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const profileGpa = formatAdvisorScore;
const profileCredits = (value: unknown) =>
  profileNumber(value) ? String(value) : "—";

function profileNotice() {
  if (profileStatus === "loading") return "Đang tải hồ sơ học vụ…";
  if (profileStatus === "error") return "Không tải được hồ sơ học vụ.";
  return "";
}

function renderAcademicSummary() {
  if (!liveProfileMode) {
    const goals = readProfileGoals();
    $("#term").textContent = fmt(goals.termGoal);
    $("#grad").textContent = fmt(goals.graduationGoal);
    return;
  }
  const credits = liveProfile?.accumulatedCredits;
  const required = liveProfile?.requiredGraduationCredits;
  const hasProgress =
    profileNumber(credits) && profileNumber(required) && required > 0;
  $("#summaryGpa").textContent = profileGpa(liveProfile?.cumulativeGpa);
  $("#summaryCredits").textContent = profileNumber(credits)
    ? credits + " TC đã tích lũy"
    : "—";
  $("#summaryProgress").textContent =
    profileCredits(credits) + "/" + profileCredits(required);
  $("#summaryBar").hidden = !hasProgress;
  $("#summaryBar i").style.width = hasProgress
    ? Math.min((credits / required) * 100, 100) + "%"
    : "0%";
  $("#historySemester").textContent =
    liveProfile?.semesterName || "Cổng sinh viên EduHub";
  $("#term").textContent = profileGpa(liveProfile?.semesterTargetGpa);
  $("#grad").textContent = profileGpa(liveProfile?.graduationTargetGpa);
  const notice = profileNotice();
  $("#summaryNotice").textContent = notice;
  $("#summaryNotice").hidden = !notice;
}

function profileContent() {
  const sampleGoals = liveProfileMode ? null : readProfileGoals();
  const gpa = liveProfileMode ? liveProfile?.cumulativeGpa : 2.7;
  const earned = liveProfileMode ? liveProfile?.accumulatedCredits : 60;
  const required = liveProfileMode
    ? liveProfile?.requiredGraduationCredits
    : 120;
  const hasProgress =
    profileNumber(earned) && profileNumber(required) && required > 0;
  const context = liveProfileMode
    ? [liveProfile?.majorName, liveProfile?.semesterName]
        .filter(Boolean)
        .join(" · ")
    : "Công nghệ thông tin · Học kỳ 1 · 2026–2027 · Hồ sơ mẫu";
  const semesterTarget = sampleGoals
    ? sampleGoals.termGoal
    : liveProfile?.semesterTargetGpa;
  const graduationTarget = sampleGoals
    ? sampleGoals.graduationGoal
    : liveProfile?.graduationTargetGpa;
  const notice = liveProfileMode ? profileNotice() : "";
  const target = (value: unknown) =>
    profileNumber(value)
      ? profileGpa(value)
      : "<small>" +
        (profileStatus === "loading" ? "—" : "Chưa có dữ liệu") +
        "</small>";
  const progress = hasProgress
    ? '<progress class="academic-profile-progress" max="' +
      required +
      '" value="' +
      Math.min(earned, required) +
      '" aria-label="Tiến độ tích lũy tín chỉ"></progress>'
    : "";
  return (
    (context
      ? '<p class="academic-profile-context">' + esc(context) + "</p>"
      : "") +
    '<dl class="academic-profile-metrics">' +
    "<div><dt>GPA tích lũy</dt><dd>" +
    profileGpa(gpa) +
    " <small>/ 4.00</small></dd></div>" +
    "<div><dt>Tín chỉ tích lũy</dt><dd>" +
    profileCredits(earned) +
    (profileNumber(required) ? " <small>/ " + required + " TC</small>" : "") +
    "</dd>" +
    progress +
    "</div></dl>" +
    (notice
      ? '<p class="academic-profile-status" role="status">' +
        esc(notice) +
        "</p>"
      : "") +
    (liveProfileMode
      ? '<dl class="academic-profile-current"><div><dt>GPA học kỳ hiện tại</dt><dd>' +
        profileGpa(liveProfile?.currentSemesterGpa) +
        "</dd></div></dl>"
      : "") +
    '<section class="academic-profile-goals"><h2>Mục tiêu GPA</h2><dl>' +
    "<div><dt>Học kỳ</dt><dd>" +
    target(semesterTarget) +
    "</dd></div>" +
    "<div><dt>Tốt nghiệp</dt><dd>" +
    target(graduationTarget) +
    "</dd></div></dl></section>"
  );
}

function profile() {
  const action = liveProfileMode
    ? '<button type="button" class="academic-profile-link" data-act="openStudentProfile">Mở hồ sơ cá nhân →</button>'
    : "";
  modal("Hồ sơ học vụ", profileContent(), action);
  if (!action) $("#modalFoot").replaceChildren();
  $("#modal").classList.add("academic-profile-dialog");
}

window.addEventListener(
  "message",
  (event: MessageEvent<AdvisorProfileMessage | null>) => {
    if (
      !liveProfileMode ||
      event.source !== window.parent ||
      event.origin !== window.location.origin ||
      event.data?.type !== "eduhub:advisor-profile"
    )
      return;
    profileStatus = event.data.status;
    liveProfile = event.data.status === "ready" ? event.data.profile : null;
    renderAcademicSummary();
    if (
      $("#modal").open &&
      $("#modal").classList.contains("academic-profile-dialog")
    ) {
      $("#modalBody").innerHTML = profileContent();
    }
  },
);
const mobilePanels = matchMedia("(max-width: 850px)");
const updateSidebarWidths = createSidebarResize(mobilePanels);
let reopenHistoryWhenDashboardCloses = false;
function resetResponsivePanels() {
  reopenHistoryWhenDashboardCloses = false;
  $("#history").classList.toggle("closed", mobilePanels.matches);
  $("#side").classList.add("closed");
  updateSidebarWidths();
  updateTips();
}
function closeMobilePanels() {
  if (mobilePanels.matches) resetResponsivePanels();
}
function setPanel(id: "#history" | "#side", open: boolean) {
  if (id === "#side") {
    const history = $("#history");
    if (open) {
      reopenHistoryWhenDashboardCloses = !history.classList.contains("closed");
      history.classList.add("closed");
    } else if (reopenHistoryWhenDashboardCloses) {
      history.classList.remove("closed");
      reopenHistoryWhenDashboardCloses = false;
    }
  } else {
    reopenHistoryWhenDashboardCloses = false;
    if (open && mobilePanels.matches) $("#side").classList.add("closed");
  }
  $(id).classList.toggle("closed", !open);
  updateSidebarWidths();
  updateTips();
}
function updateTips() {
  for (const [panelId, buttonId, label] of [
    ["#history", "#railHistory", "lịch sử hội thoại"],
    ["#side", "#dashboardToggle", "bảng điều khiển"],
  ]) {
    const panel = $(panelId);
    const closed = panel.classList.contains("closed");
    const button = $(buttonId);
    panel.inert = closed;
    const tip = (closed ? "Mở " : "Thu gọn ") + label;
    if (button.hasAttribute("data-tip")) button.dataset.tip = tip;
    else button.title = tip;
    button.setAttribute("aria-label", tip);
    button.setAttribute("aria-expanded", String(!closed));
  }
  $("#dashboardTitle").hidden = $("#side").inert;
  const dark = document.documentElement.dataset.theme === "dark";
  const themeButton = $("#themeBtn");
  themeButton.innerHTML = ico(dark ? "sun" : "moon");
  themeButton.dataset.tip = dark
    ? "Chuyển sang giao diện sáng"
    : "Chuyển sang giao diện tối";
  themeButton.setAttribute("aria-label", themeButton.dataset.tip);
}
function draftQuestion(text: string) {
  closeMobilePanels();
  const prompt = $("#prompt");
  prompt.value = text;
  prompt.dispatchEvent(new Event("input"));
  prompt.focus();
  prompt.setSelectionRange(text.length, text.length);
}
function act(action: string) {
  switch (action) {
    case "student-academics":
      if (window.parent === window) {
        window.location.assign(`${import.meta.env.BASE_URL}#academic`);
      } else {
        window.parent.postMessage(
          { type: "eduhub:open-student-portal" } satisfies AdvisorNoticeMessage,
          window.location.origin,
        );
      }
      break;
    case "history":
      setPanel("#history", $("#history").classList.contains("closed"));
      break;
    case "collapse-history":
      setPanel("#history", false);
      $("#railHistory").focus({ preventScroll: true });
      break;
    case "side":
      setPanel("#side", $("#side").classList.contains("closed"));
      $("#dashboardToggle").focus({ preventScroll: true });
      break;
    case "search":
      if (liveAdvisor) liveAdvisor.search();
      else demoHistorySearch?.open();
      break;
    case "new":
      newChat();
      break;
    case "overview":
      profile();
      break;
    case "exam-guide":
      openExamGuide(draftQuestion);
      break;
    case "openStudentProfile":
      window.parent.postMessage(
        { type: "eduhub:open-student-profile" } satisfies AdvisorNoticeMessage,
        window.location.origin,
      );
      break;
    case "edit":
      void simulator.edit();
      break;
    case "close":
      closeAdvisorDialog($("#modal"));
      break;
    case "resetSlider":
      simulator.reset();
      break;
    case "applyEdit":
      void simulator.analyze();
      break;
    case "theme":
      document.documentElement.dataset.theme =
        document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(
          "eduhub-theme",
          document.documentElement.dataset.theme,
        );
      } catch {}
      publishAdvisorTheme();
      updateTips();
      break;
  }
}
function publishAdvisorTheme() {
  if (window.parent !== window)
    window.parent.postMessage(
      {
        type: "eduhub:advisor-theme",
        theme:
          document.documentElement.dataset.theme === "dark" ? "dark" : "light",
      } satisfies AdvisorNoticeMessage,
      window.location.origin,
    );
}
const advisorBridge = liveProfileMode ? createAdvisorBridge() : null;
const liveAdvisor = advisorBridge
  ? createLiveAdvisor({
      bridge: advisorBridge,
      $,
      esc,
      ico,
      modal,
      toast,
      userNode,
      appendSentMessage,
      aiNode,
      setBusy,
      scroll: scrollLiveChat,
      onStreamingChange: (streaming) => chatScroll.setStreaming(streaming),
      onOpen() {
        resetComposer();
        closeMobilePanels();
        chatScroll.follow();
      },
    })
  : null;
const demoSessionSummaries = () =>
  store.sessions.map((session) => ({
    sessionId: session.id,
    title: session.title,
    pinned: Boolean(session.pin),
    lastMessage: session.messages.at(-1)?.text || "",
  }));
const demoHistorySearch = liveAdvisor
  ? null
  : createAdvisorHistorySearch({
      $,
      ico,
      toast,
      supportsDateFilters: false,
      getRecentSessions: () => ({
        content: demoSessionSummaries(),
        page: 0,
        last: true,
        hasLoaded: true,
      }),
      loadPage: ({ keyword }) => ({
        promise: Promise.resolve({
          content: demoSessionSummaries().filter((session) =>
            normalize(session.title).includes(normalize(keyword ?? "")),
          ),
          last: true,
        }),
        abort() {},
      }),
      openSession(id) {
        const session = store.sessions.find((item) => item.id === id);
        if (!session || !switchTo(session)) return false;
        closeMobilePanels();
        return true;
      },
    });
const simulator = createSimulator(
  advisorBridge ? createLiveSimulator(advisorBridge) : createDemoSimulator(),
  () => busy,
  () => current.id,
);
if (liveAdvisor) {
  window.addEventListener("pagehide", liveAdvisor.dispose);
  window.addEventListener(
    "message",
    (event: MessageEvent<AdvisorReadyMessage | null>) => {
      if (
        event.source === window.parent &&
        event.origin === window.location.origin &&
        event.data?.type === "eduhub:advisor-ready" &&
        /^\d+$/.test(event.data.accountId)
      )
        liveAdvisor.start();
    },
  );
}
document.addEventListener("click", (e) => {
  if (!(e.target instanceof Element)) return;
  const b = e.target.closest<HTMLElement>(
    "[data-act],[data-prompt],[data-apply],[data-copy],[data-draft],[data-goal-draft],[data-retry],[data-vote],[data-advisor-result-detail]",
  );
  if (!b) return;
  if (b.dataset.act) act(b.dataset.act);
  else if (b.hasAttribute("data-advisor-result-detail")) openAdvisorResultDetail(b);
  else if (b.hasAttribute("data-goal-draft")) {
    draftQuestion(
      liveProfileMode
        ? "Tìm phương án đạt mục tiêu GPA học kỳ theo hồ sơ của tôi."
        : "Tìm phương án đạt GPA kỳ " + fmt(readProfileGoals().termGoal) + ". ",
    );
  } else if (b.dataset.draft !== undefined) {
    draftQuestion(b.dataset.draft);
  } else if (b.hasAttribute("data-retry")) {
    if (busy) return;
    const row = b.closest(".assistant");
    const idx = [...thread.querySelectorAll(".assistant")].findIndex(
      (item) => item === row,
    );
    let n = -1;
    let m: Extract<DemoMessage, { role: "user" }> | undefined;
    for (let j = 0; j < current.messages.length; j++) {
      if (current.messages[j].role === "ai" && ++n === idx) {
        m = current.messages
          .slice(0, j)
          .reverse()
          .find((x) => x.role === "user");
        break;
      }
    }
    if (m) send(m.text, m.override);
  } else if (b.dataset.vote) {
    b.parentElement
      ?.querySelectorAll("[data-vote]")
      .forEach((x) => x.classList.remove("voted"));
    b.classList.add("voted");
    toast("Đã ghi nhận đánh giá trong phiên demo");
  } else if (b.dataset.prompt) {
    if (busy) {
      toast("EduHub đang phản hồi.");
      return;
    }
    if (liveAdvisor) {
      draftQuestion(b.dataset.prompt);
    } else send(b.dataset.prompt);
  } else if (b.dataset.apply) {
    if (busy) return;
    const v = JSON.parse(b.dataset.apply) as {
      g: number[];
      locked?: boolean[];
    };
    send("Áp dụng phương án này và tính lại GPA.", {
      grades: v.g,
      locked: v.locked,
    });
  } else if (b.dataset.copy) {
    if (navigator.clipboard)
      navigator.clipboard
        .writeText(b.dataset.copy)
        .then(() => toast("Đã sao chép", "success"))
        .catch(() => toast("Trình duyệt không cho sao chép.", "error"));
    else toast("Hãy chọn văn bản để sao chép.");
  }
});
chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (busy) {
    stop();
    return;
  }
  const p = $("#prompt");
  if (p.value.trim()) void send(p.value);
});
$("#prompt").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    if (!busy && !$("#send").disabled) chatForm.requestSubmit();
  }
});
$("#prompt").addEventListener("input", () => {
  const prompt = $("#prompt");
  prompt.style.height = "auto";
  // Dư một pixel cho line-height lẻ để tránh hiện thanh cuộn khi vừa đủ chỗ.
  prompt.style.height = Math.min(115, prompt.scrollHeight + 1) + "px";
  if (!liveProfileMode) updateSendButtonAvailability(busy);
});
document.addEventListener("input", (e) => {
  if (e.target instanceof HTMLInputElement && e.target.matches("[data-range]"))
    simulator.onRange(e.target);
});
try {
  document.documentElement.dataset.theme =
    localStorage.getItem("eduhub-theme") === "dark" ? "dark" : "light";
} catch {}
publishAdvisorTheme();
resetResponsivePanels();
mobilePanels.addEventListener("change", resetResponsivePanels);
document
  .querySelectorAll<HTMLElement>(".rail [data-tip]")
  .forEach((e) => e.setAttribute("aria-label", e.dataset.tip ?? ""));
updateTips();
if (liveAdvisor) {
  renderAcademicSummary();
  liveAdvisor.render();
} else {
  if (current.messages.length) {
    // Open the page in a blank chat without changing the saved conversation.
    const draft = store.sessions.find(
      (session) =>
        !session.messages.length &&
        !session.customTitle &&
        session.title === "Trò chuyện mới",
    );
    current = draft ?? blankSession();
    if (!draft) store.sessions.unshift(current);
  }
  render();
}

(function () {
  const updateText = (node: Node) => {
    if (
      node.nodeValue?.includes("EduHub AI") &&
      !node.parentElement?.closest(
        ".advisor-text-block, .advisor-sources, .advisor-source-list, #modal:has(.advisor-source-excerpt)",
      )
    )
      node.nodeValue = node.nodeValue.replaceAll("EduHub AI", "EduGPT");
  };
  const updateBrand = (root: Node) => {
    if (root.nodeType === Node.TEXT_NODE) {
      updateText(root);
      return;
    }
    if (!(root instanceof Element)) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) updateText(walker.currentNode);
  };
  document.querySelector(".history-search-trigger")?.remove();
  updateBrand(document.body);
  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === "characterData") {
        updateText(mutation.target);
        continue;
      }
      mutation.addedNodes.forEach(updateBrand);
    }
  }).observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
  });
})();
