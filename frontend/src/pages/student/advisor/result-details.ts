import { $, esc, modal } from "./dom";
import { renderAdvisorText } from "./response";

export function advisorResultLink(label: string, body: string, title = label, pageNumber?: number | null) {
  if (!body) return "";
  const page = pageNumber != null && Number.isInteger(pageNumber) && pageNumber > 0
    ? ` data-advisor-result-page="${pageNumber}"`
    : "";
  return `<button type="button" class="advisor-result-link" data-advisor-result-detail="${esc(title)}"${page}
    aria-haspopup="dialog" aria-controls="modal">${esc(label)}</button><template>${body}</template>`;
}

export function openAdvisorResultDetail(trigger: HTMLElement) {
  const template = trigger.nextElementSibling;
  if (!(template instanceof HTMLTemplateElement)) return;
  const content = template.content.cloneNode(true) as DocumentFragment;
  for (const prose of content.querySelectorAll<HTMLElement>("[data-advisor-result-prose]")) {
    renderAdvisorText(prose, prose.textContent);
  }
  for (const toggle of content.querySelectorAll<HTMLButtonElement>(".advisor-course-toggle")) {
    const panel = toggle.nextElementSibling;
    if (!(panel instanceof HTMLElement)) continue;
    toggle.addEventListener("click", () => {
      const willExpand = toggle.getAttribute("aria-expanded") !== "true";
      toggle.setAttribute("aria-expanded", String(willExpand));
      panel.inert = !willExpand;
    });
  }
  modal(trigger.dataset.advisorResultDetail ?? "", content);
  const page = trigger.dataset.advisorResultPage;
  if (page) {
    const badge = document.createElement("span");
    badge.className = "advisor-detail-badge";
    badge.textContent = `Trang ${page}`;
    $("#modalTitle").append(" ", badge);
  }
  $("#modal").classList.add("advisor-result-dialog");
  $("#modalBody").scrollTop = 0;
}
