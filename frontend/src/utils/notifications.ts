export type NotificationTone =
  "success" | "error" | "info" | "warning" | "loading";

export type NotificationOptions = {
  key?: string;
  details?: readonly string[];
  durationMs?: number;
};

export type Notification = NotificationOptions & {
  id: string;
  message: string;
  tone: NotificationTone;
  title?: string;
};

export type NotificationEvent =
  { notice: Notification } | { remove: string } | { clearLoading: true };

export const NOTICE_DURATION_MS = 2000;
export const ADVISOR_NOTICE_DURATION_MS = 1000;
export const NOTICE_EXIT_MS = 180;

export function notificationDuration(
  tone: NotificationTone,
  durationMs = NOTICE_DURATION_MS,
): number | null {
  return tone === "loading" ? null : durationMs;
}

let nextId = 0;
let loadingScope = 0;
export function newOperationId() {
  return `fe-${++nextId}`;
}

export function updateNotifications(
  current: Notification[],
  event: NotificationEvent,
) {
  if ("remove" in event)
    return current.filter((item) => item.id !== event.remove);
  if ("clearLoading" in event)
    return current.filter((item) => item.tone !== "loading");
  const { notice } = event;
  const idIndex = current.findIndex((item) => item.id === notice.id);
  const keyIndex = notice.key
    ? current.findIndex((item) => item.key === notice.key)
    : -1;
  const index = keyIndex !== -1 ? keyIndex : idIndex;
  if (index === -1) return [...current, notice];
  const previous = current[index];
  if (previous.id === notice.id && previous.tone !== "loading" && !notice.key)
    return current;
  const sameDetails =
    (previous.details?.length ?? 0) === (notice.details?.length ?? 0) &&
    (previous.details?.every(
      (line, position) => line === notice.details?.[position],
    ) ??
      true);
  const sameContent =
    previous.tone === notice.tone &&
    previous.title === notice.title &&
    previous.message === notice.message &&
    previous.durationMs === notice.durationMs &&
    sameDetails;
  if (sameContent && (idIndex === -1 || idIndex === index)) return current;
  return current.flatMap((item, position) => {
    if (position === index) return [sameContent ? previous : notice];
    return position === idIndex ? [] : [item];
  });
}

export function visibleNotifications(queue: Notification[]) {
  const visible = queue.slice(0, 3);
  for (const item of queue.slice(3)) {
    if (item.tone !== "error") continue;
    let pending = visible.length - 1;
    while (pending >= 0 && visible[pending].tone !== "loading") pending--;
    if (pending === -1) break;
    visible[pending] = item;
  }
  return visible;
}

const eventName = "kma:notification";
function publish(event: NotificationEvent) {
  if (typeof window !== "undefined")
    window.dispatchEvent(
      new CustomEvent<NotificationEvent>(eventName, { detail: event }),
    );
}

export function subscribeNotifications(
  receive: (event: NotificationEvent) => void,
) {
  const listener = (event: Event) =>
    receive((event as CustomEvent<NotificationEvent>).detail);
  window.addEventListener(eventName, listener);
  return () => window.removeEventListener(eventName, listener);
}

export function dismissLoadingNotifications() {
  loadingScope++;
  publish({ clearLoading: true });
}

export function removeNotification(id: string) {
  publish({ remove: id });
}

export function announce(
  message: string,
  tone: NotificationTone = "success",
  title?: string,
  options: NotificationOptions = {},
) {
  if (!message.trim() && !title?.trim()) return;
  const id = options.key ? `notice:${options.key}` : newOperationId();
  publish({ notice: { ...options, id, message, tone, title } });
  return id;
}

export function beginOperation(title: string, description?: string) {
  const id = newOperationId();
  const scope = loadingScope;
  let finished = false;
  const timer = window.setTimeout(() => {
    if (scope !== loadingScope) return;
    publish({
      notice: { id, title, message: description ?? "", tone: "loading" },
    });
  }, 800);
  return {
    pending(title: string, message = "") {
      if (finished || scope !== loadingScope) return;
      window.clearTimeout(timer);
      publish({ notice: { id, title, message, tone: "loading" } });
    },
    finish(
      message: string,
      tone: NotificationTone = "success",
      title?: string,
      options: NotificationOptions = {},
    ) {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      publish({ notice: { ...options, id, title, message, tone } });
      return id;
    },
    cancel() {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      removeNotification(id);
    },
  };
}
