import type { GpaSimulationPreviewResponse } from "../../../../docs/fe-api-contract";
import { $, esc, ico, modal, toast } from "./dom";
import {
  advisorFailureToast,
  closeAdvisorDialog,
  formatAdvisorScore,
  getAdvisorFailure,
} from "./feedback";
import {
  type SimulatorApi,
  type SimulatorCourse,
  type SimulatorDraft,
  type SimulatorGrade,
  type SimulatorPreview,
  type SimulatorSnapshot,
} from "./simulator-api";
type Timer = ReturnType<typeof setTimeout> | undefined;
type RobotState = "idle" | "loading" | "done" | "error";
type SimulatorSession = {
  sessionId: string;
  snapshot: SimulatorSnapshot | null;
  draft: SimulatorDraft;
  previewVersion: number;
  analysisController?: AbortController;
  analysisPreview?: GpaSimulationPreviewResponse;
  robotState: RobotState;
  lastTip: string | null;
  draftRevision: number;
  analyzedRevision?: number;
  previewErrorKey?: string;
  tipTimer?: Timer;
  holdTimer?: Timer;
};
export function createSimulator(
  api: SimulatorApi,
  isBusy: () => boolean,
  sessionId: () => string,
) {
  const robotSvg = `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 22V13" stroke="#b33a52" stroke-width="4" stroke-linecap="round"/><circle cx="50" cy="10" r="5" fill="#cf6a80"/><rect x="8" y="40" width="12" height="25" rx="6" fill="#b33a52"/><rect x="80" y="40" width="12" height="25" rx="6" fill="#b33a52"/><rect x="17" y="23" width="66" height="53" rx="19" fill="#b33a52"/><rect x="23" y="30" width="54" height="37" rx="13" fill="#fff4f6"/><rect class="robot-eye" x="33" y="40" width="8" height="13" rx="4" fill="#84253c"/><rect class="robot-eye" x="59" y="40" width="8" height="13" rx="4" fill="#84253c"/><path d="M44 57q6 5 12 0" stroke="#84253c" stroke-width="2.5" fill="none" stroke-linecap="round"/><rect x="34" y="79" width="32" height="10" rx="5" fill="#cf6a80"/><path d="M79 14v10m-5-5h10" stroke="#cf6a80" stroke-width="2" stroke-linecap="round"/></svg>`;
  let sim: SimulatorSession | null = null;
  let previewTimer: Timer;
  const simDrafts = new Map<
    string,
    { snapshotId: string; draft: SimulatorDraft }
  >(); // FE draft only; per conversation, retained until tab reload. No messages.
  const midpoint = (c: SimulatorCourse) =>
    c.defaultGrade ??
    c.allowedGrades[Math.floor(c.allowedGrades.length / 2)].code;
  function simActive(v: SimulatorSession) {
    const dialog = $("#modal");
    return (
      sim === v && dialog.open && dialog.classList.contains("whatif") &&
      !dialog.hasAttribute("data-closing")
    );
  }
  function saveSimDraft(v: SimulatorSession) {
    if (!v.snapshot) return;
    simDrafts.set(v.sessionId, {
      snapshotId: v.snapshot.snapshotId,
      draft: { ...v.draft },
    });
  }
  const AUTO_TIP_MS = 8000,
    ANALYSIS_HOLD_MS = 120000;
  const autoTips = [
    "Bạn cứ từ từ thử các mức điểm nhé!",
    "Đây là không gian thử nghiệm, bạn không cần lo thay đổi điểm thật.",
    "Một bước nhỏ hôm nay cũng là một bước tiến.",
    "Khi muốn tôi nhận xét bộ điểm, hãy bấm Phân tích bằng AI nhé!",
    "Tôi ở đây nếu bạn cần một góc nhìn khác.",
    "Bạn có thể thử bao nhiêu kịch bản tùy thích.",
    "Đừng quên dành thời gian nghỉ ngơi giữa những buổi học.",
    "Bạn chưa cần quyết định ngay đâu, cứ khám phá các lựa chọn trước.",
    "Sẵn sàng rồi thì gọi tôi nhé!",
    "Mỗi người có một nhịp học riêng. Hãy tìm kế hoạch phù hợp với mình.",
  ];
  function robotMode(v: SimulatorSession) {
    if (!simActive(v)) return;
    const changed = v.analyzedRevision !== v.draftRevision;
    const mode = $("#robotMode");
    const label = {
      idle: "",
      loading: "Đang phân tích",
      done: "Nhận xét AI · Hoàn tất",
      error: $("#robotSpeech").textContent
        ? "Nhận xét AI · Chưa hoàn tất"
        : "Phân tích chưa thành công",
    }[v.robotState];
    mode.hidden = !label;
    mode.textContent = label && changed ? label + " · Bộ điểm trước" : label;
    const previousGpa = $("#robotAnalysisGpa");
    const preview = v.analysisPreview;
    previousGpa.hidden = !changed || !preview || !label;
    if (preview && !previousGpa.hidden) {
      previousGpa.textContent =
        `GPA kỳ ${formatAdvisorScore(preview.semesterGpa)} · GPA tích lũy ${formatAdvisorScore(preview.cumulativeGpa)}`;
    }
  }
  function setRobotState(v: SimulatorSession, state: RobotState) {
    v.robotState = state;
    $("#robotPanel").dataset.state = state;
    robotMode(v);
  }
  function robotSay(
    v: SimulatorSession,
    text: string,
    state: RobotState = "idle",
  ) {
    if (!simActive(v)) return;
    v.analysisPreview = undefined;
    for (const element of [$("#robotSummary"), $("#robotError")]) {
      element.textContent = "";
      element.hidden = true;
    }
    $("#robotSpeech").textContent = text;
    $("#robotResponse").scrollTop = 0;
    setRobotState(v, state);
  }
  function stopRobot(v: SimulatorSession) {
    clearInterval(v.tipTimer);
    clearTimeout(v.holdTimer);
  }
  function disposeSimulation() {
    clearTimeout(previewTimer);
    if (!sim) return;
    sim.analysisController?.abort();
    stopRobot(sim);
    sim = null;
  }
  // Ambient dialogue is independent of GPA preview and slider events.
  function nextTip(v: SimulatorSession) {
    if (!simActive(v) || v.robotState !== "idle") return;
    const choices = autoTips.filter((t) => t !== v.lastTip);
    const text = choices[Math.floor(Math.random() * choices.length)];
    v.lastTip = text;
    robotSay(v, text);
  }
  function startRobot(v: SimulatorSession) {
    stopRobot(v);
    v.robotState = "idle";
    nextTip(v);
    v.tipTimer = setInterval(() => nextTip(v), AUTO_TIP_MS);
  }
  function updateAnalysisButton(v: SimulatorSession) {
    const pending = !!v.analysisController && v.analyzedRevision === v.draftRevision;
    const button = $("#simAnalyze");
    button.disabled = !v.snapshot?.courses.length || pending;
    button.innerHTML = pending
      ? '<i class="spinner" aria-hidden="true"></i> Đang phân tích…'
      : ico("spark") + " Phân tích bằng AI";
  }

  function previewStatus(
    text: string,
    loading = false,
    error = false,
    tone = "info",
  ) {
    const status = document.getElementById("previewStatus");
    if (!status) return;
    status.className =
      "preview-status" + (loading ? "" : " notice") + (error ? " error" : "");
    status.dataset.tone = error ? "error" : tone;
    status.setAttribute("aria-busy", String(loading));
    status.setAttribute("aria-atomic", "true");
    if (!loading) {
      status.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/>${tone === "success" ? '<path d="m8 12 3 3 5-6"/>' : '<path d="M12 11v5m0-8h.01"/>'}</svg>
      <strong>${esc(text)}</strong>`;
      return;
    }
    status.innerHTML =
      (loading ? '<i class="spinner" aria-hidden="true"></i>' : "") + esc(text);
  }
  function renderSimPreview(v: SimulatorSession, c: SimulatorPreview) {
    if (!simActive(v)) return;
    v.previewErrorKey = undefined;
    if ("snapshotRef" in c) {
      const kpis = [
        ["GPA kỳ dự kiến", formatAdvisorScore(c.semesterGpa)],
        ["GPA tích lũy dự kiến", formatAdvisorScore(c.cumulativeGpa)],
        ["Mục tiêu kỳ", formatAdvisorScore(c.semesterTargetGpa)],
      ];
      $("#sliderKpis").innerHTML = kpis
        .map(
          ([label, value]) =>
            "<div><small>" +
            esc(label) +
            "</small><strong>" +
            esc(value) +
            "</strong></div>",
        )
        .join("");
      $("#sliderKpis").classList.remove("pending");
      const status =
        c.meetsSemesterTarget == null
          ? "Chưa thể so với mục tiêu kỳ."
          : c.meetsSemesterTarget
            ? "Đạt mục tiêu kỳ trong giả định."
            : "Chưa đạt mục tiêu kỳ trong giả định.";
      const tone =
        c.meetsSemesterTarget == null
          ? "info"
          : c.meetsSemesterTarget
            ? "success"
            : "warning";
      previewStatus(status, false, false, tone);
      return;
    }
    $("#sliderKpis").innerHTML = [
      ["GPA kỳ", c.termGpa],
      ["GPA tích lũy cuối kỳ", c.cumulativeGpa],
      [`${c.remainingCredits} TC tiếp theo cần TB`, c.requiredRemainingGpa],
    ]
      .map(
        ([n, value]) =>
          `<div><small>${esc(n)}</small><strong>${esc(value)}</strong></div>`,
      )
      .join("");
    $("#sliderKpis").classList.remove("pending");
    previewStatus(
      `Mục tiêu kỳ ${c.termGoal} · ${c.meetsTermGoal ? "Đạt trong giả định" : "Chưa đạt trong giả định"}${c.remainingFeasible ? "" : " · Vượt cận GPA 4.00"}`,
      false,
      false,
      c.meetsTermGoal ? "success" : "warning",
    );
  }
  function formatSimGrade(grade: SimulatorGrade) {
    return grade.code + " · " + formatAdvisorScore(grade.points);
  }
  function renderSimRows(v: SimulatorSession) {
    if (!v.snapshot) return;
    const row = (c: SimulatorCourse) => {
      let isReal = c.status === "PUBLISHED",
        code = isReal ? c.actualGrade : v.draft[c.courseAttemptId],
        index = c.allowedGrades.findIndex((g) => g.code === code),
        g = c.allowedGrades[index];
      return `<div class="slider-row ${isReal ? "actual-row" : ""}"><div class="line"><b>${esc(c.name)}</b><span class="muted">${c.credits} TC</span><span class="spacer"></span><strong class="grade slider-value" id="sg-${c.courseAttemptId}">${esc(formatSimGrade(g))}</strong></div>${isReal ? `<div class="actual-tag">${ico("lock")} Điểm thật đã công bố · Không thể chỉnh sửa</div>` : `<div class="slider-line"><input type="range" min="0" max="${c.allowedGrades.length - 1}" step="1" value="${index}" style="--fill:${(100 * index) / Math.max(1, c.allowedGrades.length - 1)}%" data-range="${c.courseAttemptId}" aria-label="Điểm giả định ${esc(c.name)}" aria-valuetext="${esc(formatSimGrade(g))}"></div><div class="range-labels" id="labels-${c.courseAttemptId}">${c.allowedGrades.map((x, j) => `<span class="${j === index ? "selected" : ""}">${esc(x.code)}</span>`).join("")}</div>`}</div>`;
    };
    const pending = v.snapshot.courses.filter((c) => c.status === "PENDING"),
      published = v.snapshot.courses.filter((c) => c.status === "PUBLISHED");
    $("#simRows").innerHTML =
      `<div class="sim-section-title">${ico("sliders")} Môn chưa có kết quả <span class="sim-count">${pending.length} môn · Có thể điều chỉnh</span></div><div class="sim-course-grid">${pending.length ? pending.map(row).join("") : '<span class="muted">Không còn môn cần giả định.</span>'}</div>${published.length ? `<div class="sim-section-title">${ico("lock")} Môn đã công bố điểm <span class="sim-count">${published.length} môn · Chỉ đọc</span></div><div class="sim-course-grid">${published.map(row).join("")}</div>` : ""}`;
  }
  function schedulePreview(v: SimulatorSession, immediate = false) {
    clearTimeout(previewTimer);
    let version = ++v.previewVersion;
    $("#sliderKpis").classList.add("pending");
    previewStatus(
      immediate ? "Đang tính GPA…" : "Đang cập nhật giả định…",
      true,
    );
    const run = async () => {
      if (!simActive(v) || !v.snapshot || version !== v.previewVersion) return;
      try {
        const c = await api.preview(v.snapshot, { ...v.draft });
        if (simActive(v) && version === v.previewVersion)
          renderSimPreview(v, c);
      } catch (e) {
        if (simActive(v) && version === v.previewVersion) {
          handleSimulationError(v, e);
          $("#sliderKpis").classList.add("pending");
        }
      }
    };
    if (immediate) run();
    else previewTimer = setTimeout(run, 350);
  }
  function handleSimulationError(
    v: SimulatorSession,
    caught: unknown,
    analysis = false,
  ) {
    const error = getAdvisorFailure(caught);
    const key = [analysis, error.code, error.title, error.message].join("|");
    if (analysis) {
      const notice = $("#robotError");
      notice.textContent = error.suppressed ? "" : error.message || "Chưa thể tạo nhận xét AI.";
      notice.hidden = !notice.textContent;
    } else {
      if (key !== v.previewErrorKey) advisorFailureToast(toast, error);
      v.previewErrorKey = key;
    }
    if (!analysis || error.code === 4801)
      previewStatus("Chưa cập nhật được bản xem trước GPA.", false, true);
    if (error.code !== 4801) return;
    v.snapshot = null;
    $("#simReset").disabled = true;
    $("#simAnalyze").disabled = true;
    $("#simRows").replaceChildren();
    const reload = document.createElement("button");
    reload.type = "button";
    reload.className = "btn";
    reload.textContent = "Tải lại dữ liệu kỳ";
    reload.addEventListener("click", () =>
      closeAdvisorDialog($("#modal"), () => {
        void edit(true);
      }),
    );
    $("#simRows").append(reload);
  }
  function invalidateComment(v: SimulatorSession) {
    v.draftRevision++;
    robotMode(v);
    updateAnalysisButton(v);
  }
  function onSimRange(el: HTMLInputElement) {
    const v = sim;
    if (!v || !simActive(v) || !v.snapshot) return;
    const c = v.snapshot.courses.find(
      (c) => c.courseAttemptId === el.dataset.range && c.status === "PENDING",
    );
    const g = c?.allowedGrades[+el.value];
    if (!c || !g) return;
    v.draft[c.courseAttemptId] = g.code;
    el.style.setProperty(
      "--fill",
      `${(100 * +el.value) / Math.max(1, c.allowedGrades.length - 1)}%`,
    );
    const label = formatSimGrade(g);
    el.setAttribute("aria-valuetext", label);
    $("#sg-" + c.courseAttemptId).textContent = label;
    $("#labels-" + c.courseAttemptId)
      .querySelectorAll("span")
      .forEach((x, i) => x.classList.toggle("selected", i === +el.value));
    saveSimDraft(v);
    invalidateComment(v);
    schedulePreview(v);
  }
  async function edit(reconcile = false) {
    if (!api.live && isBusy()) {
      toast("Hãy dừng phản hồi trước khi sửa giả định.");
      return;
    }
    disposeSimulation();
    const v: SimulatorSession = {
      sessionId: api.live ? "live-what-if" : sessionId(),
      snapshot: null,
      draft: {},
      previewVersion: 0,
      robotState: "idle",
      lastTip: null,
      draftRevision: 0,
    };
    sim = v;
    modal(
      "What-If Simulator",
      `<div class="whatif-intro"><span class="muted" id="simIntro">Đang tải snapshot học vụ…</span><span class="demo">MÔ PHỎNG · KHÔNG THAY ĐỔI ĐIỂM THẬT</span></div><div class="slider-kpis" id="sliderKpis"><div><small>GPA kỳ</small><strong>—</strong></div><div><small>GPA tích lũy cuối kỳ</small><strong>—</strong></div><div><small>${api.live ? "Mục tiêu kỳ" : "TC tiếp theo cần TB"}</small><strong>—</strong></div></div><div class="preview-status" id="previewStatus" role="status"><i class="spinner"></i> Đang tải dữ liệu học vụ…</div><div class="whatif-layout"><section><div id="simRows"></div><p class="slider-note">Chỉ chỉnh môn chưa có kết quả. Xem trước GPA dùng điểm đã công bố và các mức điểm bạn chọn.</p></section></div>`,
      `<button class="btn" id="simReset" data-act="resetSlider" disabled>Đặt lại</button><button class="btn primary" id="simAnalyze" data-act="applyEdit" disabled>${ico("spark")} Phân tích bằng AI</button>`,
    );
    $("#modal").classList.add("whatif");
    $("#robotDock").innerHTML =
      `<aside class="robot-panel" id="robotPanel" data-state="idle">
        <div class="robot-art">${robotSvg}</div><div class="robot-caption"><b>EduGPT</b><small>Trợ lý mô phỏng học tập</small></div>
        <div class="robot-bubble">
          <div class="robot-mode" id="robotMode" role="status" hidden></div>
          <div id="robotResponse" role="region" aria-label="Phản hồi của EduGPT" tabindex="0">
            <div id="robotAnalysisGpa" hidden></div>
            <div id="robotSummary" hidden></div>
            <div id="robotSpeech" aria-live="polite"></div>
            <div id="robotError" role="alert" hidden></div>
          </div>
        </div>
      </aside>`;
    $("#robotDock").hidden = false;
    startRobot(v);
    try {
      const snap = await api.getSnapshot();
      if (!simActive(v)) return;
      v.snapshot = snap;
      const saved = simDrafts.get(v.sessionId);
      snap.courses
        .filter((c) => c.status === "PENDING")
        .forEach((c) => {
          const old =
            saved?.snapshotId === snap.snapshotId || reconcile
              ? saved?.draft[c.courseAttemptId]
              : null;
          v.draft[c.courseAttemptId] =
            old && c.allowedGrades.some((g) => g.code === old)
              ? old
              : midpoint(c);
        });
      saveSimDraft(v);
      $("#simIntro").textContent =
        `${snap.semesterName ? snap.semesterName + " · " : ""}${snap.courses.length} học phần · ${snap.courses.reduce((a, c) => a + c.credits, 0)} TC · ${snap.courses.filter((c) => c.status === "PUBLISHED").length} đã có điểm thật`;
      renderSimRows(v);
      $("#simReset").disabled = false;
      updateAnalysisButton(v);
      if (reconcile)
        toast(
          "Hãy đối chiếu các giả định với dữ liệu vừa tải.",
          "info",
          "Đã tải lại dữ liệu kỳ",
        );
      schedulePreview(v, true);
    } catch (e) {
      if (simActive(v)) {
        advisorFailureToast(toast, e, "Chưa thể tải dữ liệu mô phỏng GPA");
        previewStatus("Chưa tải được dữ liệu kỳ.", false, true);
      }
    }
  }
  function resetSimulator() {
    const v = sim;
    if (!v || !simActive(v) || !v.snapshot) return;
    v.snapshot.courses
      .filter((c) => c.status === "PENDING")
      .forEach((c) => (v.draft[c.courseAttemptId] = midpoint(c)));
    saveSimDraft(v);
    renderSimRows(v);
    invalidateComment(v);
    schedulePreview(v);
  }
  async function analyzeSimulator() {
    const v = sim;
    if (!v || !simActive(v) || !v.snapshot || $("#simAnalyze").disabled) return;
    v.analysisController?.abort();
    const controller = new AbortController();
    v.analysisController = controller;
    stopRobot(v);
    v.analyzedRevision = v.draftRevision;
    updateAnalysisButton(v);
    robotSay(v, "", "loading");
    const isCurrent = () =>
      simActive(v) && v.analysisController === controller && !controller.signal.aborted;
    try {
      await api.analyze(v.snapshot, { ...v.draft }, controller.signal, (frame) => {
        if (!isCurrent()) return;
        if (frame.event === "simulation.preview") {
          v.analysisPreview = frame.data.preview;
          if (v.snapshot && v.analyzedRevision === v.draftRevision) {
            clearTimeout(previewTimer);
            v.previewVersion++;
            renderSimPreview(v, frame.data.preview);
          }
          const summary = $("#robotSummary");
          summary.textContent = frame.data.summary;
          summary.hidden = !summary.textContent;
          robotMode(v);
          return;
        }
        const response = $("#robotResponse");
        const follow = response.scrollHeight - response.scrollTop - response.clientHeight <= 4;
        $("#robotSpeech").textContent += frame.data.text;
        if (follow) response.scrollTop = response.scrollHeight;
      });
      if (!isCurrent()) return;
      setRobotState(v, "done");
      v.holdTimer = setTimeout(() => {
        if (simActive(v)) startRobot(v);
      }, ANALYSIS_HOLD_MS);
    } catch (e) {
      if (isCurrent()) {
        handleSimulationError(v, e, true);
        setRobotState(v, "error");
      }
    } finally {
      if (isCurrent()) {
        v.analysisController = undefined;
        updateAnalysisButton(v);
      }
    }
  }
  $("#modal").addEventListener("close", () => {
    if ($("#modal").open) return;
    disposeSimulation();
    $("#robotDock").hidden = true;
    $("#robotDock").innerHTML = "";
    $("#modal").classList.remove("whatif");
  });
  return {
    edit,
    reset: resetSimulator,
    analyze: analyzeSimulator,
    onRange: onSimRange,
    forgetDraft: (id: string) => simDrafts.delete(id),
  };
}
