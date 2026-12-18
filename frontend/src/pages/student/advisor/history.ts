import {
  closeAdvisorDialog,
  appendAdvisorSkeletonRows,
  advisorFailureToast,
  getAdvisorFailure,
} from "./feedback";
import type { AdvisorBridgeOperations } from "../../../services/api/advisorProtocol";
import type { ChatSessionSummaryResponse } from "../../../services/api/apiContract";
import type { AdvisorPending } from "./bridge";
import { requireElement } from "./dom";
import type * as dom from "./dom";

export type AdvisorHistoryRow = { id: string; title: string; pinned: boolean };
type SearchSummary = Pick<
  ChatSessionSummaryResponse,
  "sessionId" | "title" | "pinned"
> &
  Partial<
    Pick<
      ChatSessionSummaryResponse,
      "startedAt" | "lastMessageAt" | "lastMessage"
    >
  >;
type SearchPage = { content: SearchSummary[]; last: boolean };

export function renderAdvisorHistory(
  list: HTMLElement,
  rows: AdvisorHistoryRow[],
  {
    ico,
    activeId,
    pending,
    pendingIds = new Set(),
    open,
    pin,
    manage,
  }: {
    ico: typeof dom.ico;
    activeId?: string;
    pending?: boolean;
    pendingIds?: ReadonlySet<string>;
    open: (id: string) => void;
    pin: (row: AdvisorHistoryRow) => void;
    manage: (row: AdvisorHistoryRow) => void;
  },
) {
  list.replaceChildren();
  for (const [label, pinned] of [
    ["Đã ghim", true],
    ["Gần đây", false],
  ] as const) {
    const group = document.createElement("div");
    group.className = "group";
    group.textContent = label;
    list.append(group);
    const items = rows.filter((row) => row.pinned === pinned);
    if (!items.length && !pending) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = pinned ? "Chưa ghim hội thoại" : "Chưa có hội thoại";
      list.append(empty);
    }
    for (const row of items) {
      const wrapper = document.createElement("div");
      wrapper.className = "hrow";
      wrapper.classList.toggle("active", row.id === activeId);
      wrapper.dataset.historyId = row.id;

      const title = document.createElement("button");
      title.type = "button";
      title.className = "ht";
      title.textContent = row.title;
      title.title = row.title;
      title.disabled = pendingIds.has(row.id);
      if (row.id === activeId) title.setAttribute("aria-current", "true");
      title.addEventListener("click", () => open(row.id));

      const pinLabel = row.pinned ? "Bỏ ghim" : "Ghim";
      const pinButton = historyAction(
        "pin" + (row.pinned ? " on" : ""),
        pinLabel,
        ico("pin"),
      );
      pinButton.disabled = pendingIds.has(row.id);
      pinButton.setAttribute("aria-pressed", String(row.pinned));
      pinButton.setAttribute("aria-label", pinLabel + " " + row.title);
      pinButton.addEventListener("click", () => {
        pin(row);
        list
          .querySelector<HTMLButtonElement>(
            `[data-history-id="${CSS.escape(row.id)}"] .pin`,
          )
          ?.focus({ preventScroll: true });
      });
      const more = historyAction(
        "history-manage",
        "Tùy chọn hội thoại",
        ico("more"),
      );
      more.disabled = pendingIds.has(row.id);
      more.setAttribute("aria-label", "Tùy chọn hội thoại " + row.title);
      more.setAttribute("aria-haspopup", "dialog");
      more.addEventListener("click", () => manage(row));
      wrapper.append(title, pinButton, more);
      list.append(wrapper);
    }
  }
}

function historyAction(className: string, label: string, icon: string) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.title = label;
  button.innerHTML = icon;
  return button;
}

export function focusHistoryAction(id: string, action: string) {
  const target = document.querySelector<HTMLElement>(
    `[data-history-id="${CSS.escape(id)}"] ${action}`,
  );
  const fallback =
    document.querySelector<HTMLElement>("#history:not([inert]) .ht") ||
    document.getElementById("prompt");
  (target || fallback)?.focus({ preventScroll: true });
}

export function manageAdvisorHistory(
  title: string,
  {
    modal,
    toast,
    serverBacked = false,
    onRename,
    onDelete,
    onRestoreFocus,
  }: {
    modal: typeof dom.modal;
    toast: typeof dom.toast;
    serverBacked?: boolean;
    onRename: (title: string) => void | Promise<void>;
    onDelete: () => void | Promise<void>;
    onRestoreFocus: () => void;
  },
) {
  modal(
    "Tùy chọn hội thoại",
    `<form id="historyRenameForm" class="history-rename-form">
      <label for="historyRename">Tên hội thoại</label>
      <input id="historyRename" name="title" type="text" maxlength="255" aria-describedby="historyTitleError" required>
    </form><p id="historyTitleError" class="history-action-error" hidden></p>`,
    `<button type="button" class="btn history-delete">Xóa hội thoại</button>
      <button type="submit" class="btn primary" form="historyRenameForm">Lưu tên</button>`,
  );
  const dialog = requireElement<HTMLDialogElement>(document, "#modal");
  let isSubmitting = false;
  const preventPendingClose = (event: Event) => {
    if (isSubmitting) event.preventDefault();
  };
  dialog.addEventListener("cancel", preventPendingClose);
  dialog.addEventListener(
    "close",
    () => dialog.removeEventListener("cancel", preventPendingClose),
    { once: true },
  );

  async function submitAction(
    action: () => void | Promise<void>,
    button: HTMLButtonElement,
    pendingLabel: string,
  ) {
    if (isSubmitting) return;
    isSubmitting = true;
    const originalLabel = button.textContent;
    const errorNotice = requireElement(dialog, ".history-action-error");
    errorNotice.hidden = true;
    dialog.setAttribute("aria-busy", "true");
    const controls = [
      ...dialog.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
        "button, input",
      ),
    ];
    controls.forEach((control) => {
      control.disabled = true;
    });
    button.textContent = pendingLabel;
    try {
      await action();
      closeAdvisorDialog(dialog, onRestoreFocus);
    } catch (error) {
      const failure = getAdvisorFailure(error);
      const fieldError = failure.errors?.find(
        ({ field }) => field === "title",
      )?.message;
      if (fieldError) {
        errorNotice.textContent = fieldError;
        errorNotice.hidden = false;
        input.setAttribute("aria-invalid", "true");
      }
      advisorFailureToast(
        toast,
        error,
        failure.title || "Chưa thể cập nhật hội thoại",
      );
    } finally {
      isSubmitting = false;
      dialog.removeAttribute("aria-busy");
      controls.forEach((control) => {
        control.disabled = false;
      });
      button.textContent = originalLabel;
      if (dialog.open) button.focus();
    }
  }

  const input = requireElement<HTMLInputElement>(dialog, "#historyRename");
  input.value = title;
  input.focus();
  input.select();
  input.addEventListener("input", () => {
    input.setCustomValidity("");
    input.removeAttribute("aria-invalid");
    requireElement(dialog, ".history-action-error").hidden = true;
  });
  requireElement<HTMLFormElement>(
    dialog,
    "#historyRenameForm",
  ).addEventListener("submit", (event) => {
    event.preventDefault();
    const next = input.value.normalize("NFC").trim().replace(/\s+/gu, " ");
    if (!next || next.length > 255) {
      input.setCustomValidity("Tên hội thoại phải có từ 1 đến 255 ký tự.");
      input.reportValidity();
      return;
    }
    void submitAction(
      () => onRename(next),
      requireElement<HTMLButtonElement>(dialog, '[form="historyRenameForm"]'),
      "Đang lưu…",
    );
  });
  requireElement(dialog, ".history-delete").addEventListener("click", () => {
    modal(
      "Xóa hội thoại",
      `<p>Bạn muốn xóa <strong class="history-delete-title"></strong> khỏi lịch sử hội thoại?</p>
        ${serverBacked ? '<p class="muted">Hội thoại sẽ được xóa khỏi danh sách trên các thiết bị của bạn.</p>' : ""}
        <p class="history-action-error" role="alert" hidden></p>`,
      '<button type="button" class="btn" data-act="close">Hủy</button><button type="button" class="btn primary history-delete-confirm">Xóa hội thoại</button>',
    );
    requireElement(dialog, ".history-delete-title").textContent = title;
    requireElement(dialog, '[data-act="close"].btn').focus();
    const confirmButton = requireElement<HTMLButtonElement>(
      dialog,
      ".history-delete-confirm",
    );
    confirmButton.addEventListener(
      "click",
      () => void submitAction(onDelete, confirmButton, "Đang xóa…"),
    );
  });
}

export function createAdvisorHistorySearch({
  $,
  ico,
  getRecentSessions,
  loadPage,
  openSession,
  toast,
  supportsDateFilters = true,
}: {
  $: typeof dom.$;
  ico: typeof dom.ico;
  getRecentSessions: () => SearchPage & { page: number; hasLoaded: boolean };
  loadPage: (
    args: AdvisorBridgeOperations["sessions"][0],
  ) => AdvisorPending<SearchPage>;
  openSession: (id: string) => boolean | void | Promise<void>;
  toast: typeof dom.toast;
  supportsDateFilters?: boolean;
}) {
  const dialog = $("#historySearchDialog");
  const input = $("#historySearchInput");
  const fromDate = $("#historySearchFromDate");
  const toDate = $("#historySearchToDate");
  const results = $("#historySearchResults");
  const status = $("#historySearchStatus");
  const moreButton = $("#historySearchMore");
  const searchDelayMilliseconds = 250;
  let searchRevision = 0;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let searchRequest: AdvisorPending<SearchPage> | undefined;
  let sessions: SearchSummary[] = [];
  let currentPage = 0;
  let requestedPage = 0;
  let isLastPage = true;
  let isLoading = false;
  let loadError = "";

  $("#historySearchFilters").hidden = !supportsDateFilters;
  const readQuery = () => ({
    keyword: input.value.trim(),
    fromDate: fromDate.value,
    toDate: toDate.value,
  });
  const hasFilters = () => Object.values(readQuery()).some(Boolean);

  function renderResults() {
    results.replaceChildren();
    results.setAttribute("aria-busy", String(isLoading));
    $("#historySearchLabel").textContent = hasFilters()
      ? "Kết quả tìm kiếm"
      : "Hội thoại gần đây";
    for (const session of sessions) {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "history-search-result";
      button.dataset.sessionId = session.sessionId;
      const icon = document.createElement("span");
      icon.className = "history-search-result-icon";
      icon.innerHTML = ico(session.pinned ? "pin" : "book");
      if (session.pinned) icon.title = "Đã ghim";
      const content = document.createElement("span");
      content.className = "history-search-result-content";
      const title = document.createElement("strong");
      title.textContent = session.title || "Cuộc trò chuyện";
      content.append(title);
      if (session.lastMessage) {
        const preview = document.createElement("span");
        preview.className = "history-search-preview";
        preview.textContent = session.lastMessage;
        content.append(preview);
      }
      button.append(icon, content);
      const timestamp = session.lastMessageAt || session.startedAt;
      if (timestamp) {
        const date = new Date(timestamp);
        if (!Number.isNaN(date.getTime())) {
          const time = document.createElement("time");
          time.dateTime = timestamp;
          time.textContent = date.toLocaleDateString("vi-VN", {
            day: "numeric",
            month: "short",
          });
          button.append(time);
        }
      }
      button.addEventListener("click", () => {
        if (openSession(session.sessionId) === false) return;
        closeAdvisorDialog(dialog, () => $("#prompt").focus());
      });
      item.append(button);
      results.append(item);
    }
    if (isLoading && !sessions.length) appendAdvisorSkeletonRows(results, 5);
    status.classList.toggle("is-error", Boolean(loadError));
    status.replaceChildren();
    if (isLoading) {
      const spinner = document.createElement("i");
      spinner.className = "spinner";
      status.append(spinner, document.createTextNode("Đang tìm hội thoại…"));
    } else {
      status.textContent =
        loadError ||
        (sessions.length
          ? `${sessions.length} hội thoại`
          : hasFilters()
            ? "Không tìm thấy hội thoại phù hợp."
            : "Bạn chưa có hội thoại nào.");
    }
    moreButton.hidden = !loadError && isLastPage;
    moreButton.disabled = isLoading;
    moreButton.textContent = loadError ? "Thử lại" : "Xem thêm";
  }

  function cancelPendingSearch() {
    // Đổi revision ngay khi nhập hoặc đóng popup để phản hồi cũ không ghi đè kết quả mới.
    searchRevision++;
    clearTimeout(searchTimer);
    searchRequest?.abort();
    searchRequest = undefined;
    isLoading = false;
  }

  function restoreRecentSessions() {
    const recent = getRecentSessions();
    if (!recent.hasLoaded) return false;
    sessions = [...recent.content];
    currentPage = recent.page;
    requestedPage = recent.page;
    isLastPage = recent.last;
    loadError = "";
    renderResults();
    return true;
  }

  async function fetchSearchPage(page: number, revision = searchRevision) {
    isLoading = true;
    loadError = "";
    requestedPage = page;
    renderResults();
    try {
      const pendingRequest = loadPage({ ...readQuery(), page, size: 20 });
      searchRequest = pendingRequest;
      const response = await pendingRequest.promise;
      if (!dialog.open || revision !== searchRevision) return;
      const combined =
        page === 0 ? response.content : [...sessions, ...response.content];
      sessions = [
        ...new Map(
          combined.map((session) => [session.sessionId, session]),
        ).values(),
      ];
      currentPage = page;
      isLastPage = response.last;
    } catch (error) {
      if (!dialog.open || revision !== searchRevision) return;
      loadError = "Chưa tải được kết quả tìm kiếm.";
      if (toast) advisorFailureToast(toast, error, "Chưa thể tìm hội thoại");
    } finally {
      if (dialog.open && revision === searchRevision) {
        searchRequest = undefined;
        isLoading = false;
        renderResults();
      }
    }
  }

  function scheduleSearch() {
    cancelPendingSearch();
    sessions = [];
    currentPage = 0;
    isLastPage = true;
    loadError = "";
    if (
      !fromDate.validity.valid ||
      !toDate.validity.valid ||
      (fromDate.value && toDate.value && fromDate.value > toDate.value)
    ) {
      loadError =
        "Khoảng ngày không hợp lệ. Ngày bắt đầu không được sau ngày kết thúc.";
      renderResults();
      moreButton.hidden = true;
      return;
    }
    if (!hasFilters() && restoreRecentSessions()) return;
    isLoading = true;
    renderResults();
    const revision = searchRevision;
    searchTimer = setTimeout(
      () => void fetchSearchPage(0, revision),
      searchDelayMilliseconds,
    );
  }

  input.addEventListener("input", (event) => {
    if (!(event instanceof InputEvent && event.isComposing)) scheduleSearch();
  });
  input.addEventListener("compositionend", scheduleSearch);
  fromDate.addEventListener("change", scheduleSearch);
  toDate.addEventListener("change", scheduleSearch);
  $("#historySearchResetDates").addEventListener("click", () => {
    fromDate.value = "";
    toDate.value = "";
    scheduleSearch();
  });
  moreButton.addEventListener(
    "click",
    () => void fetchSearchPage(loadError ? requestedPage : currentPage + 1),
  );
  $("#historySearchClose").addEventListener("click", () =>
    closeAdvisorDialog(dialog),
  );
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeAdvisorDialog(dialog);
  });
  dialog.addEventListener("close", () => {
    if (!dialog.open) cancelPendingSearch();
  });
  dialog.addEventListener("click", (event) => {
    const bounds = dialog.getBoundingClientRect();
    if (
      event.target === dialog &&
      (event.clientX < bounds.left ||
        event.clientX > bounds.right ||
        event.clientY < bounds.top ||
        event.clientY > bounds.bottom)
    )
      closeAdvisorDialog(dialog);
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.isComposing || !["ArrowDown", "ArrowUp"].includes(event.key))
      return;
    const buttons = [
      ...results.querySelectorAll<HTMLButtonElement>(".history-search-result"),
    ];
    const index = buttons.findIndex(
      (button) => button === document.activeElement,
    );
    if (!buttons.length || (document.activeElement !== input && index === -1))
      return;
    event.preventDefault();
    if (event.key === "ArrowUp" && index === 0) input.focus();
    else
      buttons[
        event.key === "ArrowDown"
          ? Math.min(index + 1, buttons.length - 1)
          : index === -1
            ? buttons.length - 1
            : index - 1
      ].focus();
  });

  return {
    open() {
      if (dialog.open) {
        dialog.removeAttribute("data-closing");
        input.focus();
        return;
      }
      cancelPendingSearch();
      input.value = "";
      fromDate.value = "";
      toDate.value = "";
      $("#historySearchFilters").open = false;
      sessions = [];
      isLastPage = true;
      dialog.showModal();
      // Dùng ngay danh sách đã tải; chỉ gọi thêm khi chưa có dữ liệu hoặc người dùng tìm/lật trang.
      if (!restoreRecentSessions()) void fetchSearchPage(0);
      input.focus();
    },
    refreshRecent() {
      if (dialog.open && !hasFilters() && !isLoading) restoreRecentSessions();
    },
  };
}
