const RESUME_DISTANCE_PX = 32;

/** Auto-follow only while the reader stays at the end of the conversation. */
export function createAdvisorScroll(messages: HTMLElement, indicator: HTMLElement) {
  const endPosition = () => messages.scrollHeight - messages.clientHeight;
  let following = true;
  let streaming = false;
  let previousTop = messages.scrollTop;
  let previousEnd = endPosition();
  let touchY: number | undefined;

  function update() {
    indicator.hidden = endPosition() - messages.scrollTop <= 1;
    indicator.setAttribute("data-streaming", String(streaming));
    indicator.setAttribute(
      "aria-label",
      streaming
        ? "AI đang trả lời. Cuộn xuống và theo dõi phản hồi mới nhất"
        : "Cuộn xuống phản hồi mới nhất",
    );
  }

  function pause() {
    if (messages.scrollTop > 0) following = false;
  }

  function readPosition() {
    const top = messages.scrollTop;
    const end = endPosition();
    if (top < Math.min(previousTop, end) - 1) {
      // A collapsing panel can clamp scrollTop to the new end on its own.
      following = false;
    } else if (
      top > previousTop &&
      Math.min(previousEnd, end) - top <= RESUME_DISTANCE_PX
    ) {
      // Tokens can extend the response before the browser delivers the scroll event.
      following = true;
    }
    previousTop = top;
    previousEnd = end;
  }

  function scrollToEnd() {
    previousEnd = endPosition();
    if (previousEnd - messages.scrollTop > 1) {
      messages.scrollTo({ top: previousEnd, behavior: "instant" });
    }
    previousTop = messages.scrollTop;
  }

  function scroll() {
    readPosition();
    if (following) scrollToEnd();
    update();
  }

  function follow() {
    following = true;
    scrollToEnd();
    update();
  }

  messages.addEventListener("scroll", () => {
    readPosition();
    update();
  }, { passive: true });
  messages.addEventListener("wheel", (event) => {
    if (event.deltaY < 0 && !event.ctrlKey) pause();
  }, { passive: true });
  messages.addEventListener("touchstart", (event) => {
    touchY = event.touches[0]?.clientY;
  }, { passive: true });
  messages.addEventListener("touchmove", (event) => {
    const nextY = event.touches[0]?.clientY;
    if (nextY !== undefined && touchY !== undefined && nextY > touchY) pause();
    touchY = nextY;
  }, { passive: true });
  messages.addEventListener("keydown", (event) => {
    if (["ArrowUp", "PageUp", "Home"].includes(event.key)
      || (event.key === " " && event.shiftKey)) pause();
  });
  indicator.addEventListener("click", () => {
    if (document.activeElement === indicator) messages.focus({ preventScroll: true });
    follow();
  });
  update();

  return {
    scroll,
    follow,
    setStreaming(value: boolean) {
      streaming = value;
      update();
    },
  };
}
