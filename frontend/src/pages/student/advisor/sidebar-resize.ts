import { $, requireElement } from "./dom";

const MIN_CHAT_WIDTH = 280;
const KEYBOARD_STEP = 16;

export function createSidebarResize(mobilePanels: MediaQueryList) {
  const app = $(".app");
  const rail = $(".rail");
  const work = $(".work");
  const panels = [
    { element: $("#history"), direction: 1, min: 176, max: 420 },
    {
      element: $("#side"),
      widthTarget: $(".shell"),
      direction: -1,
      min: 232,
      max: 480,
    },
  ].map((panel) => ({
    ...panel,
    handle: requireElement(panel.element, ".sidebar-resize"),
    preferred: undefined as number | undefined,
    width: 0,
  }));
  type Panel = (typeof panels)[number];
  const [history, side] = panels;
  let available = 0;
  let shareWidth = false;

  function setWidth(panel: Panel, width: number, limit: number) {
    const max = Math.min(panel.max, limit);
    panel.width = Math.max(Math.min(panel.min, max), Math.min(width, max));
    (panel.widthTarget ?? panel.element).style.setProperty(
      "--panel-width",
      `${panel.width}px`,
    );
  }

  function defaultWidth(panel: Panel) {
    return parseFloat(
      getComputedStyle(panel.element).getPropertyValue("--panel-default-width"),
    );
  }

  function maximumWidth(panel: Panel) {
    const other = panel === history ? side : history;
    return Math.min(panel.max, available - (shareWidth ? other.width : 0));
  }

  function updateHandleValues() {
    for (const panel of panels) {
      const max = maximumWidth(panel);
      panel.handle.setAttribute(
        "aria-valuemin",
        String(Math.min(panel.min, max)),
      );
      panel.handle.setAttribute("aria-valuemax", String(max));
      panel.handle.setAttribute("aria-valuenow", String(panel.width));
    }
  }

  function update() {
    const mobile = mobilePanels.matches;
    const contentWidth = app.clientWidth - rail.offsetWidth;
    const { paddingLeft, paddingRight, columnGap } = getComputedStyle(work);
    const reservedWidth = mobile
      ? 20
      : MIN_CHAT_WIDTH +
        parseFloat(paddingLeft) +
        parseFloat(paddingRight) +
        parseFloat(columnGap);
    available = Math.max(0, Math.floor(contentWidth - reservedWidth));
    shareWidth =
      !mobile &&
      panels.every(({ element }) => !element.classList.contains("closed"));

    setWidth(
      side,
      side.preferred ?? defaultWidth(side),
      shareWidth ? available - history.min : available,
    );
    setWidth(
      history,
      history.preferred ?? defaultWidth(history),
      maximumWidth(history),
    );
    updateHandleValues();
  }

  for (const panel of panels) {
    const { handle, direction } = panel;
    let drag:
      { pointerId: number; startX: number; startWidth: number } | undefined;

    function resize(width: number) {
      setWidth(panel, width, maximumWidth(panel));
      panel.preferred = panel.width;
      updateHandleValues();
    }

    handle.addEventListener("pointerdown", (event) => {
      if (
        !event.isPrimary ||
        event.button !== 0 ||
        app.classList.contains("is-resizing-sidebar")
      )
        return;
      event.preventDefault();
      handle.setPointerCapture(event.pointerId);
      drag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startWidth: panel.width,
      };
      app.classList.add("is-resizing-sidebar");
    });
    handle.addEventListener("pointermove", (event) => {
      if (drag?.pointerId !== event.pointerId || panel.element.inert) return;
      resize(drag.startWidth + direction * (event.clientX - drag.startX));
    });
    handle.addEventListener("lostpointercapture", () => {
      drag = undefined;
      app.classList.remove("is-resizing-sidebar");
    });
    handle.addEventListener("keydown", (event) => {
      const widths: Partial<Record<string, number>> = {
        ArrowLeft: panel.width - direction * KEYBOARD_STEP,
        ArrowRight: panel.width + direction * KEYBOARD_STEP,
        Home: panel.min,
        End: maximumWidth(panel),
      };
      const width = widths[event.key];
      if (typeof width !== "number") return;
      event.preventDefault();
      resize(width);
    });
  }

  window.addEventListener("resize", update);
  return update;
}
