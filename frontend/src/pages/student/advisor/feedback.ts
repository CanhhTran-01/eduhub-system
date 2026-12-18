import type { AdvisorRequestState } from "../../../../docs/fe-api-contract";
import type {
  AdvisorDiagnostic,
  AdvisorFailure,
  AdvisorNoticeMessage,
} from "../../../services/api/advisorProtocol";
import type { toast as advisorToast } from "./dom";

const advisorScoreFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 20,
  useGrouping: false,
});

export function closeAdvisorDialog(
  dialog: HTMLDialogElement | null,
  afterClose: () => void = () => {},
) {
  if (!dialog?.open) {
    afterClose();
    return;
  }
  if (dialog.hasAttribute("data-closing")) return;
  dialog.dataset.closing = "";
  const panel = dialog.matches("#modal.whatif")
    ? dialog.querySelector(".modal-frame")
    : dialog;
  const finish = () => {
    if (!dialog.isConnected || !dialog.hasAttribute("data-closing")) return;
    dialog.close();
    dialog.removeAttribute("data-closing");
    afterClose();
  };
  const animations = panel?.getAnimations() ?? [];
  if (animations.length)
    void Promise.allSettled(
      animations.map((animation) => animation.finished),
    ).then(finish);
  else finish();
}

export function appendAdvisorSkeletonRows(
  container: HTMLElement,
  count: number,
) {
  for (let index = 0; index < count; index++) {
    const row = document.createElement(
      container.tagName === "UL" ? "li" : "div",
    );
    row.className = "advisor-skeleton-row";
    row.setAttribute("aria-hidden", "true");
    row.innerHTML = `<span class="advisor-skeleton-bar advisor-skeleton-avatar"></span><span class="advisor-skeleton-copy"><span class="advisor-skeleton-bar advisor-skeleton-title"></span><span class="advisor-skeleton-bar advisor-skeleton-preview"></span></span>`;
    container.append(row);
  }
}

export function formatAdvisorScore(value: unknown) {
  return typeof value === "number" && Number.isFinite(value)
    ? advisorScoreFormat.format(value === 0 ? 0 : value)
    : "—";
}

export function reportAdvisorDiagnostic(
  event: AdvisorDiagnostic,
  code?: number,
) {
  if (window.parent !== window)
    window.parent.postMessage(
      {
        type: "eduhub:advisor-diagnostic",
        event,
        code,
      } satisfies AdvisorNoticeMessage,
      window.location.origin,
    );
}

export function getAdvisorFailure(error: unknown): AdvisorFailure {
  return typeof error === "object" && error !== null
    ? (error as AdvisorFailure)
    : {};
}

export function advisorFailureToast(
  toast: typeof advisorToast,
  error: unknown,
  title?: string,
) {
  const failure = getAdvisorFailure(error);
  if (failure.suppressed) return;
  toast(
    failure.message || "Hãy kiểm tra trạng thái trước khi tiếp tục.",
    failure.tone || "error",
    title || failure.title,
  );
}

export function advisorTerminalOutcome(
  state: AdvisorRequestState,
  code?: number | null,
): AdvisorFailure {
  switch (state) {
    case "COMPLETED":
      return { title: "", message: "", tone: "success" };
    case "CANCELLED":
      return { title: "Đã dừng lượt trả lời", message: "", tone: "info" };
    case "LIMIT_REACHED":
      return {
        title: "Lượt trả lời đã chạm giới hạn xử lý",
        message: "Hãy thu hẹp câu hỏi nếu muốn gửi một lượt mới.",
        tone: "warning",
      };
    default:
      return code === 4609
        ? {
            title: "Hội thoại đã thay đổi",
            message: "Hãy tải lại hội thoại trước khi gửi câu hỏi lần nữa.",
            tone: "warning",
          }
        : {
            title: "Trợ lý chưa hoàn tất lượt trả lời",
            message: code === 4605
              ? "Dịch vụ AI chưa hoàn tất yêu cầu."
              : "Hãy kiểm tra hội thoại trước khi tiếp tục.",
            tone: "error",
          };
  }
}
