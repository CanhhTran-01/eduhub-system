import { useLayoutEffect, useRef } from "react";

export function useTabIndicator(activeTab: string | number) {
  const tabs = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const list = tabs.current;
    if (!list) return;

    const active = list.querySelector<HTMLButtonElement>(
      'button[aria-selected="true"], button[aria-pressed="true"]',
    );
    const indicator = list.querySelector<HTMLElement>(".portal-tab-indicator");
    if (!active || !indicator) return;

    function position() {
      if (!active || !indicator) return;
      indicator.style.setProperty("--tab-left", `${active.offsetLeft}px`);
      indicator.style.setProperty(
        "--tab-bottom",
        `${active.offsetTop + active.offsetHeight - 2}px`,
      );
      indicator.style.setProperty("--tab-width", `${active.offsetWidth}px`);
    }

    position();
    const frame = requestAnimationFrame(() => {
      indicator.dataset.ready = "";
    });
    const observer = new ResizeObserver(position);
    observer.observe(list);
    for (const button of list.querySelectorAll("button"))
      observer.observe(button);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [activeTab]);

  return tabs;
}
