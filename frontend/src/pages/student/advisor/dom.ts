import type { AdvisorNoticeMessage } from "../../../services/api/advisorProtocol";
import { ADVISOR_NOTICE_DURATION_MS, notificationDuration, NOTICE_EXIT_MS, type NotificationTone } from "../../../utils/notifications";
import type { StatusTone } from "../../../utils/statusLabels";

type AdvisorElements = {
  "#modal": HTMLDialogElement;
  "#historySearchDialog": HTMLDialogElement;
  "#historySearchFilters": HTMLDetailsElement;
  "#historySearchInput": HTMLInputElement;
  "#historySearchFromDate": HTMLInputElement;
  "#historySearchToDate": HTMLInputElement;
  "#historySearchMore": HTMLButtonElement;
  "#prompt": HTMLTextAreaElement;
  "#chatForm": HTMLFormElement;
  "#send": HTMLButtonElement;
  "#advisorModel": HTMLButtonElement;
  "#advisorModelReload": HTMLButtonElement;
  "#advisorThink": HTMLInputElement;
  "#simReset": HTMLButtonElement;
  "#simAnalyze": HTMLButtonElement;
};

export function requireElement<ElementType extends HTMLElement = HTMLElement>(
  root: ParentNode,
  selector: string,
): ElementType {
  const element = root.querySelector<ElementType>(selector);
  if (!element) throw new Error(`Không tìm thấy phần tử EduGPT: ${selector}`);
  return element;
}

export function $<Selector extends string>(selector: Selector) {
  return requireElement<
    Selector extends keyof AdvisorElements
      ? AdvisorElements[Selector]
      : HTMLElement
  >(document, selector);
}

export function setChatSessionTitle(title: string) {
  const heading = $("#chatSessionTitle");
  heading.textContent = title;
  heading.title = title;
  heading.hidden = !title;
}

export function updateSendButtonAvailability(busy: boolean, modelReady = true) {
  $("#send").disabled = !busy && (!modelReady || !$("#prompt").value.trim());
}

const entities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
export const esc = (value: unknown) =>
  String(value).replace(/[&<>"']/g, (char) => entities[char]);

export function renderStatusBadge(label: string, tone: StatusTone) {
  return `<span class="status-badge" data-tone="${tone}">${esc(label)}</span>`;
}

const SCENARIO_SKELETON_MIN_MS = 220;
let scenarioLoadingSince: number | undefined;
let scenarioRevealTimer: number | undefined;

export function setScenarioState(state: "empty" | "loading" | "result") {
  window.clearTimeout(scenarioRevealTimer);
  const panel = $("#sideResult");
  if (state === "loading") {
    // A newer selection can use the skeleton already on screen.
    if (scenarioLoadingSince !== undefined) return;
    scenarioLoadingSince = performance.now();
    if (panel.offsetWidth && !panel.closest("[inert]")) {
      panel.style.minBlockSize = `${panel.getBoundingClientRect().height}px`;
    }
  }

  const apply = () => {
    scenarioRevealTimer = undefined;
    if (state !== "loading") {
      scenarioLoadingSince = undefined;
      panel.style.removeProperty("min-block-size");
    }
    $("#scenarioEmpty").hidden = state !== "empty";
    $("#scenarioLoading").hidden = state !== "loading";
    $("#scenarioData").hidden = state !== "result";
    panel.setAttribute("aria-busy", String(state === "loading"));
  };

  if (state !== "loading" && scenarioLoadingSince !== undefined) {
    const remaining = SCENARIO_SKELETON_MIN_MS -
      (performance.now() - scenarioLoadingSince);
    if (remaining > 0) {
      scenarioRevealTimer = window.setTimeout(apply, remaining);
      return;
    }
  }
  apply();
}

const icons: Record<string, string> = {
  spark:
    '<path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2z"/>',
  left: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  right:
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  new: '<path d="M12 20H5a2 2 0 01-2-2V5a2 2 0 012-2h7m4 0l5 5-10 10-5 1 1-5z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  pin: '<path d="m16 3 5 5-4 1-3 5-1 4-7-7 4-1 5-3 1-4zM9 15l-6 6"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  calc: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8M8 11h1m6 0h1M8 15h1m6 0h1M8 19h1m6 0h1"/>',
  target:
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  network:
    '<rect x="9" y="2" width="6" height="5" rx="1"/><rect x="2" y="17" width="6" height="5" rx="1"/><rect x="16" y="17" width="6" height="5" rx="1"/><path d="M12 7v5H5v5m7-5h7v5"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="7"/>',
  send: '<path d="m9 10-5 5 5 5M20 4v7a4 4 0 0 1-4 4H4"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  book: '<path d="M12 5C9 2 5 3 2 4v16c4-2 7-2 10 0 3-2 6-2 10 0V4c-3-1-7-2-10 1zm0 0v15"/>',
  bolt: '<path d="m13 2-9 12h7l-1 8 10-13h-7z"/>',
  sliders:
    '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2" fill="white"/><circle cx="15" cy="12" r="2" fill="white"/><circle cx="9" cy="18" r="2" fill="white"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  chat: '<path d="M20 11a8 8 0 01-8 8H4l2-5a8 8 0 1114-3z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};
Object.assign(icons, {
  cap: '<path d="m2 9 10-5 10 5-10 5-10-5zm4 3v5c3 3 9 3 12 0v-5m4-3v7"/>',
  moon: '<path d="M20 15a9 9 0 0 1-11-11A9 9 0 1 0 20 15z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/>',
  chevdown: '<path d="m6 9 6 6 6-6"/>',
  chevright: '<path d="M9 6l6 6-6 6"/>',
  arrowleft: '<path d="m12 19-7-7 7-7M5 12h14"/>',
  chart: '<path d="M3 3v18h18M7 16l5-5 4 2 5-7"/>',
  refresh: '<path d="M20 10a8 8 0 1 0-2 8M20 4v6h-6"/>',
  up: '<path d="M7 10v11H3V10h4zm0 0 5-7c2 0 3 1 2 5h5a2 2 0 012 2l-2 9H7"/>',
  down: '<path d="M7 14V3H3v11h4zm0 0 5 7c2 0 3-1 2-5h5a2 2 0 002-2l-2-9H7"/>',
});
export const ico = (n: string | undefined) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[n ?? "spark"] || icons.spark}</svg>`;
export const advisorMascot =
  '<svg class="bot-mascot" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 22V13" stroke="#ed93a6" stroke-width="4" stroke-linecap="round"/><circle cx="50" cy="10" r="5" fill="#ffc1cd"/><rect x="8" y="40" width="12" height="25" rx="6" fill="#e28197"/><rect x="80" y="40" width="12" height="25" rx="6" fill="#e28197"/><rect x="17" y="23" width="66" height="53" rx="19" fill="#e28197"/><rect x="23" y="30" width="54" height="37" rx="13" fill="#fff4f6"/><rect x="33" y="40" width="8" height="13" rx="4" fill="#84253c"/><rect x="59" y="40" width="8" height="13" rx="4" fill="#84253c"/><path d="M44 57q6 6 12 0" stroke="#84253c" stroke-width="2.5" fill="none" stroke-linecap="round"/><rect x="34" y="79" width="32" height="10" rx="5" fill="#ffc1cd"/><path d="M79 14v10m-5-5h10" stroke="#ffc1cd" stroke-width="2" stroke-linecap="round"/></svg>';
export function hydrate(root: ParentNode = document) {
  root
    .querySelectorAll<HTMLElement>("[data-i]")
    .forEach((e) => (e.innerHTML = ico(e.dataset.i)));
}
icons.more =
  '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>';

let toastTimer: number | undefined;

export function toast(
  text: string,
  tone: NotificationTone = "info",
  title?: string,
) {
  if (window.parent !== window) {
    window.parent.postMessage(
      {
        type: "eduhub:advisor-notification",
        message: text,
        tone,
        title,
      } satisfies AdvisorNoticeMessage,
      window.location.origin,
    );
    return;
  }
  const e = $("#toast");
  e.textContent = [title, text].filter(Boolean).join(" ");
  e.dataset.tone = tone;
  e.hidden = false;
  e.removeAttribute("data-closing");
  clearTimeout(toastTimer);
  const dismiss = () => {
    if (e.hasAttribute("data-closing")) return;
    clearTimeout(toastTimer);
    e.dataset.closing = "";
    toastTimer = window.setTimeout(() => {
      e.hidden = true;
      e.removeAttribute("data-closing");
    }, NOTICE_EXIT_MS);
  };
  const duration = notificationDuration(tone, ADVISOR_NOTICE_DURATION_MS);
  if (duration !== null) toastTimer = window.setTimeout(dismiss, duration);
  e.onclick = dismiss;
}
export function modal(title: string, body: string | DocumentFragment, foot = "") {
  const dialog = $("#modal");
  dialog.removeAttribute("data-closing");
  dialog.classList.remove("whatif", "academic-profile-dialog", "advisor-result-dialog");
  $("#modalTitle").textContent = title;
  const modalBody = $("#modalBody");
  if (typeof body === "string") modalBody.innerHTML = body;
  else modalBody.replaceChildren(body);
  $("#modalFoot").innerHTML =
    foot || '<button class="btn" data-act="close">Đóng</button>';
  if (!dialog.open) dialog.showModal();
}
