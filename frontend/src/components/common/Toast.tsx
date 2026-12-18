import {
  AlertCircle,
  CheckCircle2,
  Info,
  LoaderCircle,
  TriangleAlert,
  X,
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  notificationDuration,
  NOTICE_EXIT_MS,
  removeNotification,
  subscribeNotifications,
  updateNotifications,
  visibleNotifications,
  type Notification,
} from "../../utils/notifications";
import "./toast.css";

const icons = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
  warning: TriangleAlert,
  loading: LoaderCircle,
};

function ToastMessage({
  notice,
  onDismiss,
}: {
  notice: Notification;
  onDismiss: (id: string) => void;
}) {
  const { id, message, tone, title, details } = notice;
  const detailId = useId();
  const [expandedNotice, setExpandedNotice] = useState<Notification>();
  const [closingNotice, setClosingNotice] = useState<Notification>();
  const expanded = expandedNotice === notice;
  const closing = closingNotice === notice;

  useEffect(() => {
    const duration = closing ? NOTICE_EXIT_MS : expanded ? null : notificationDuration(tone, notice.durationMs);
    if (duration === null) return;
    const timer = window.setTimeout(
      () => closing ? onDismiss(id) : setClosingNotice(notice),
      duration,
    );
    return () => window.clearTimeout(timer);
  }, [closing, expanded, id, notice, onDismiss, tone]);

  const Icon = icons[tone];
  return (
    <div
      className={`portal-toast portal-toast-${tone}`}
      data-closing={closing || undefined}
      inert={closing}
    >
      <Icon className="portal-toast-icon" size={20} aria-hidden="true" />
      <div className="portal-toast-content">
        <div aria-hidden="true">
          <strong>{title || message}</strong>
          {title && message && <p>{message}</p>}
        </div>
        {details && details.length > 0 && (
          <>
            <button
              className="portal-toast-details"
              type="button"
              aria-expanded={expanded}
              aria-controls={detailId}
              onClick={() => setExpandedNotice(expanded ? undefined : notice)}
            >
              {expanded ? "Ẩn chi tiết" : "Xem chi tiết"}
            </button>
            <ul id={detailId} hidden={!expanded}>
              {details.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          </>
        )}
      </div>
      <button
        className="portal-toast-close"
        type="button"
        onClick={() => setClosingNotice(notice)}
        aria-label={`Đóng thông báo: ${title || message}`}
      >
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

export function Toast() {
  const [toasts, setToasts] = useState<Notification[]>([]);
  useLayoutEffect(
    () =>
      subscribeNotifications((event) =>
        setToasts((current) => updateNotifications(current, event)),
      ),
    [],
  );
  const [host] = useState(() => document.createElement("div"));
  const stack = useRef<HTMLDivElement>(null);
  const hasToasts = toasts.length > 0;

  useLayoutEffect(() => {
    function placeHost() {
      const modals =
        document.querySelectorAll<HTMLDialogElement>("dialog:modal");
      const parent = modals[modals.length - 1] ?? document.body;
      if (host.parentNode !== parent) {
        const popover = stack.current;
        if (popover?.matches(":popover-open")) popover.hidePopover();
        parent.append(host);
      }
      const popover = stack.current;
      if (hasToasts && !popover?.matches(":popover-open"))
        popover?.showPopover?.();
    }
    placeHost();
    const observer = new MutationObserver(placeHost);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => observer.disconnect();
  }, [host, hasToasts]);
  useLayoutEffect(() => () => host.remove(), [host]);

  const visible = visibleNotifications(toasts);
  return createPortal(
    <>
      <div
        className="portal-toast-announcer"
        role="status"
        aria-live="polite"
        aria-atomic="false"
        aria-relevant="additions text"
      >
        {visible
          .filter((item) => item.tone !== "error")
          .map((item) => (
            <div key={item.id} aria-atomic="true">
              {[item.title, item.message].filter(Boolean).join(" ")}
            </div>
          ))}
      </div>
      <div
        className="portal-toast-announcer"
        role="alert"
        aria-atomic="false"
        aria-relevant="additions text"
      >
        {visible
          .filter((item) => item.tone === "error")
          .map((item) => (
            <div key={item.id} aria-atomic="true">
              {[item.title, item.message].filter(Boolean).join(" ")}
            </div>
          ))}
      </div>
      {hasToasts && (
        <div className="portal-toast-stack" popover="manual" ref={stack}>
          {visible.map((notice) => (
            <ToastMessage
              key={notice.id}
              notice={notice}
              onDismiss={removeNotification}
            />
          ))}
        </div>
      )}
    </>,
    host,
  );
}
