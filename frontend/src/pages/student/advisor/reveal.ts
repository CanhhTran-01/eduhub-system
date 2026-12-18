export const ADVISOR_REVEAL_DURATION_MS = 260;
const PROGRESS_STEP_INTERVAL_MS = 600;

export function createAdvisorProgressQueue() {
  const pending: (() => boolean | void)[] = [];
  let nextUpdateAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function drain(paced = true) {
    while (pending.length) {
      const remainingMs = nextUpdateAt - performance.now();
      if (paced && remainingMs > 0) {
        timer = setTimeout(() => {
          timer = undefined;
          drain();
        }, Math.ceil(remainingMs));
        return;
      }
      // Chỉ một dòng tiến độ mới mở khoảng chờ; các đoạn text không có nhịp chờ riêng.
      if (pending.shift()?.() && paced)
        nextUpdateAt = performance.now() + PROGRESS_STEP_INTERVAL_MS;
    }
  }

  function resetTiming() {
    clearTimeout(timer);
    timer = undefined;
    nextUpdateAt = 0;
  }

  return {
    enqueue(render: () => boolean | void) {
      pending.push(render);
      if (timer === undefined) drain();
    },
    cancel() {
      resetTiming();
      pending.length = 0;
    },
    flush() {
      resetTiming();
      drain(false);
    },
  };
}

/** Reveal semantic blocks in reading order without replaying existing chat content. */
export function revealAdvisorResults(
  roots: HTMLElement[],
  onUpdate: () => void,
  onComplete: () => void,
) {
  const blocks = roots.flatMap((root) => [
    root,
    ...root.querySelectorAll<HTMLElement>("[data-advisor-reveal]"),
  ]);
  for (const block of blocks) block.hidden = true;
  let index = 0;
  let timer: ReturnType<typeof setTimeout>;
  // Large payloads reveal in small batches, so a long study plan never takes ages.
  const batchSize = Math.max(1, Math.ceil(blocks.length / 18));

  function next() {
    const batch = blocks.slice(index, index + batchSize);
    for (const block of batch) {
      block.classList.add("advisor-reveal-item");
      block.hidden = false;
    }
    index += batch.length;
    onUpdate();
    if (index < blocks.length) timer = setTimeout(next, 100);
    else timer = setTimeout(onComplete, blocks.length ? ADVISOR_REVEAL_DURATION_MS : 0);
  }
  next();
  return () => clearTimeout(timer);
}
