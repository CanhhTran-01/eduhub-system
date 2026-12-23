import katex from "katex";
import { requireElement } from "./dom";

const headingPattern = /^#{1,6}\s+(.+)$/;
const listItemPattern = /^(?:([-+*])|(\d+)[.)])\s+(.+)$/;
const fencePattern = /^(?:`{3,}|~{3,})/;
const mathClosingMarkers: Partial<Record<string, string>> = {
  $: "$",
  $$: "$$",
  "\\(": "\\)",
  "\\[": "\\]",
};

function findMathEnd(value: string, start: number, closingMarker: string) {
  const delimiters = /\\[\s\S]|\$+/g;
  delimiters.lastIndex = start;
  for (let match = delimiters.exec(value); match; match = delimiters.exec(value)) {
    if (match[0] === closingMarker) return match.index;
    if (closingMarker === "$" && match[0].startsWith("$")) break;
  }
  return -1;
}

function createMath(source: string) {
  const math = document.createElement("span");
  math.setAttribute("data-advisor-math", source);
  if (source.startsWith("$$") || source.startsWith("\\["))
    math.className = "advisor-display-math";
  return math;
}

function renderMath(container: HTMLElement) {
  for (const math of container.querySelectorAll<HTMLElement>("[data-advisor-math]")) {
    const source = math.getAttribute("data-advisor-math");
    if (!source || math.hasChildNodes()) continue;

    const displayMode = math.className === "advisor-display-math";
    const width = displayMode || source.startsWith("\\") ? 2 : 1;
    try {
      katex.render(source.slice(width, -width).trim(), math, {
        displayMode,
        strict: "ignore",
        trust: false,
      });
    } catch (error) {
      if (!(error instanceof katex.ParseError)) throw error;
      math.textContent = source;
    }
  }
}

function readDisplayMath(lines: string[], startLine: number) {
  const opening = lines[startLine].trimStart();
  const closingMarker = opening.startsWith("\\[") ? "\\]" : "$$";
  if (closingMarker === "$$" && (!opening.startsWith("$$") || opening[2] === "$")) return;

  for (let endLine = startLine; endLine < lines.length; endLine++) {
    const firstLine = endLine === startLine;
    const line = firstLine ? opening : lines[endLine];
    if (!firstLine && fencePattern.test(line.trimStart())) return;
    const end = findMathEnd(line, firstLine ? 2 : 0, closingMarker);
    if (end < 0) continue;
    if (line.slice(end + 2).trim()) return;

    const closing = line.slice(0, end + 2);
    const source = firstLine
      ? closing
      : [opening, ...lines.slice(startLine + 1, endLine), closing].join("\n");
    if (source.slice(2, -2).trim()) return { source, endLine };
    return;
  }
}

function appendInline(node: HTMLElement, value: string, allowMath = true) {
  const delimiters = /\\[\\*`$|(\[]|`+|\$+|\*+/g;
  const emphasis: { start: number; width: number; content: HTMLElement }[] = [];
  let offset = 0;

  for (let match = delimiters.exec(value); match; match = delimiters.exec(value)) {
    const marker = match[0];
    const start = match.index;
    const target = emphasis.at(-1)?.content ?? node;
    if (start > offset) target.append(value.slice(offset, start));
    offset = start;

    const closingMarker = mathClosingMarkers[marker];
    if (closingMarker || marker.startsWith("$")) {
      const contentStart = delimiters.lastIndex;
      const closing = allowMath && closingMarker
        ? findMathEnd(value, contentStart, closingMarker)
        : -1;
      const formula = closing > contentStart ? value.slice(contentStart, closing) : "";
      // An inline closing delimiter next to whitespace or a digit can belong to a currency amount.
      const closesInlineMath =
        /\S$/u.test(formula) &&
        /^\S/u.test(formula) &&
        !/\d/u.test(value[closing + 1] ?? "");
      if (closingMarker && formula.trim() && (marker !== "$" || closesInlineMath)) {
        delimiters.lastIndex = closing + closingMarker.length;
        target.append(createMath(value.slice(start, delimiters.lastIndex)));
      } else {
        target.append(marker);
      }
    } else if (marker.startsWith("\\")) {
      target.append(marker[1]);
    } else if (marker.startsWith("`")) {
      const backticks = /`+/g;
      backticks.lastIndex = delimiters.lastIndex;
      let closing = backticks.exec(value);
      while (closing && closing[0].length !== marker.length)
        closing = backticks.exec(value);
      if (!closing) break;

      const code = document.createElement("code");
      code.textContent = value.slice(delimiters.lastIndex, closing.index);
      target.append(code);
      delimiters.lastIndex = backticks.lastIndex;
    } else {
      let used = 0;
      if (/\S/u.test(value[start - 1] ?? "")) {
        // Dấu * đơn không thể đóng một cặp ** đang chờ.
        let opening = emphasis.at(-1);
        while (opening && opening.width <= marker.length - used) {
          emphasis.pop();
          (emphasis.at(-1)?.content ?? node).append(opening.content);
          used += opening.width;
          opening = emphasis.at(-1);
        }
      }

      const remaining = marker.length - used;
      if (
        remaining > 0 &&
        remaining <= 3 &&
        /\S/u.test(value[delimiters.lastIndex] ?? "")
      ) {
        for (const width of remaining === 3 ? [1, 2] : [remaining]) {
          emphasis.push({
            start: start + used,
            width,
            content: document.createElement(width === 2 ? "strong" : "em"),
          });
          used += width;
        }
      } else if (remaining) {
        (emphasis.at(-1)?.content ?? node).append(marker.slice(used));
      }
    }
    offset = delimiters.lastIndex;
  }

  // Cú pháp còn mở chỉ được hiển thị từ nguồn gốc, không dùng các node định dạng tạm.
  const tail = value.slice(emphasis[0]?.start ?? offset);
  if (tail) node.append(tail);
}

function splitTableRow(line = "") {
  const text = line.trim();
  const cells: string[] = [];
  const separators = /\\[\\|]|\|/g;
  let start = 0;
  for (let match = separators.exec(text); match; match = separators.exec(text)) {
    if (match[0] !== "|") continue;
    if (match.index > 0) cells.push(text.slice(start, match.index).trim());
    start = match.index + 1;
  }
  if (start === 0) return;
  if (start < text.length) cells.push(text.slice(start).trim());
  return cells;
}

function readTable(lines: string[], startLine: number) {
  const headers = splitTableRow(lines[startLine]);
  if (!headers?.length) return;
  const dividers = splitTableRow(lines[startLine + 1]);
  if (
    dividers?.length !== headers.length ||
    !dividers.every((cell) => /^:?-+:?$/.test(cell))
  ) {
    return;
  }

  const alignment = dividers.map((cell) => {
    if (!cell.endsWith(":")) return "left";
    return cell.startsWith(":") ? "center" : "right";
  });
  const block = document.createElement("figure");
  block.className = "advisor-prose-table";
  const viewport = document.createElement("div");
  viewport.className = "live-advisor-table";
  viewport.setAttribute("tabindex", "0");
  viewport.setAttribute("role", "region");
  viewport.setAttribute("aria-label", "Bảng trong phản hồi");
  const table = document.createElement("table");
  const head = document.createElement("thead");
  const body = document.createElement("tbody");

  function appendRow(section: HTMLElement, values: string[], tag: "th" | "td") {
    const row = document.createElement("tr");
    alignment.forEach((align, index) => {
      const cell = document.createElement(tag);
      if (tag === "th") cell.setAttribute("scope", "col");
      if (align !== "left") cell.setAttribute("data-table-align", align);
      appendInline(cell, values[index] ?? "");
      row.append(cell);
    });
    section.append(row);
  }

  appendRow(head, headers, "th");
  let endLine = startLine + 1;
  for (let index = startLine + 2; index < lines.length; index++) {
    const line = lines[index].trim();
    if (
      headingPattern.test(line) ||
      listItemPattern.test(line) ||
      fencePattern.test(line)
    ) break;
    const cells = splitTableRow(line);
    // Pad partial rows during streaming, but never drop text from an extra cell.
    if (!cells || cells.length > headers.length) break;
    appendRow(body, cells, "td");
    endLine = index;
  }
  table.append(head, body);
  viewport.append(table);
  block.append(viewport);
  return { block, endLine };
}

function updateAdvisorTextNodes(parent: Node, source: Node, dots: HTMLElement) {
  const current = Array.from(parent.childNodes).filter((node) => node !== dots);
  const incoming = Array.from(source.childNodes);
  incoming.forEach((next, index) => {
    const previous = current[index];
    if (!previous) {
      parent.insertBefore(next, dots.parentNode === parent ? dots : null);
    } else if (previous.nodeName !== next.nodeName) {
      previous.replaceWith(next);
    } else if (previous.nodeValue !== null) {
      if (previous.nodeValue !== next.nodeValue)
        previous.nodeValue = next.nodeValue;
    } else {
      const previousElement = previous as Element;
      const nextElement = next as Element;
      const previousMath = previousElement.getAttribute("data-advisor-math");
      const nextMath = nextElement.getAttribute("data-advisor-math");
      if (
        previousMath !== nextMath ||
        previousElement.getAttribute("data-table-align") !==
          nextElement.getAttribute("data-table-align")
      ) {
        previous.replaceWith(next);
        return;
      }
      // Keep KaTeX's markup intact when the formula survives a streaming update.
      if (previousMath) return;

      if (
        previous instanceof HTMLOListElement &&
        next instanceof HTMLOListElement &&
        previous.start !== next.start
      )
        previous.start = next.start;
      updateAdvisorTextNodes(previous, next, dots);
    }
  });
  for (const stale of current.slice(incoming.length)) stale.remove();
}

export function renderAdvisorText(
  container: HTMLElement,
  text: string | null | undefined,
  streamingDots?: HTMLElement,
) {
  const fragment = document.createDocumentFragment();
  let paragraph: HTMLParagraphElement | undefined;
  let list: HTMLOListElement | HTMLUListElement | undefined;
  let openFence: string | undefined;
  const lines = (text ?? "").split(/\r?\n/);
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const displayMath = !openFence && readDisplayMath(lines, lineIndex);
    if (displayMath) {
      const block = document.createElement("div");
      block.append(createMath(displayMath.source));
      fragment.append(block);
      paragraph = undefined;
      list = undefined;
      lineIndex = displayMath.endLine;
      continue;
    }

    const line = lines[lineIndex].trim();
    const heading = headingPattern.exec(line);
    const item = listItemPattern.exec(line);
    const fence = fencePattern.exec(line)?.[0];
    if (fence && !openFence) openFence = fence;
    else if (
      fence && openFence && fence.startsWith(openFence) && !line.slice(fence.length).trim()
    ) {
      openFence = undefined;
    }
    const table = !openFence && !fence && !heading && !item && readTable(lines, lineIndex);
    if (table) {
      fragment.append(table.block);
      paragraph = undefined;
      list = undefined;
      lineIndex = table.endLine;
      continue;
    }
    if (item) {
      paragraph = undefined;
      const kind = item[2] ? "ol" : "ul";
      if (list?.localName !== kind) {
        list = document.createElement(kind);
        if (list instanceof HTMLOListElement) list.start = Number(item[2]);
        fragment.append(list);
      }
      const member = document.createElement("li");
      appendInline(member, item[3], !openFence);
      list.append(member);
    } else {
      list = undefined;
      if (!line) {
        paragraph = undefined;
      } else if (heading) {
        paragraph = undefined;
        const title = document.createElement("h3");
        appendInline(title, heading[1], !openFence);
        fragment.append(title);
      } else {
        if (!paragraph) {
          paragraph = document.createElement("p");
          fragment.append(paragraph);
        } else {
          paragraph.append(document.createElement("br"));
        }
        appendInline(paragraph, line, !openFence);
      }
    }
  }
  container.classList.add("live-advisor-prose");
  if (!streamingDots) {
    container.replaceChildren(fragment);
  } else {
    updateAdvisorTextNodes(container, fragment, streamingDots);
    const lastBlock = container.lastElementChild;
    const lastLine = lastBlock?.matches("ol, ul")
      ? lastBlock.lastElementChild
      : lastBlock;
    if (!lastLine) streamingDots.remove();
    else if (streamingDots.parentNode !== lastLine) lastLine.append(streamingDots);
  }
  renderMath(container);
}

export function createAdvisorStreamingDots() {
  const dots = document.createElement("span");
  dots.className = "advisor-stream-dots";
  dots.setAttribute("aria-hidden", "true");
  for (let dotNumber = 0; dotNumber < 3; dotNumber++) {
    const dot = document.createElement("span");
    dot.textContent = ".";
    dots.append(dot);
  }
  return dots;
}

type AdvisorProcessingBlock = {
  details: HTMLDetailsElement;
  heading: HTMLElement;
  seconds: HTMLElement;
  steps: HTMLUListElement;
  clock: ReturnType<typeof setInterval>;
  runningSteps: number;
  wasInterrupted: boolean;
};

type AdvisorProcessingStep = {
  group: AdvisorProcessingBlock;
  item: HTMLLIElement;
  label: Text;
  dots: HTMLElement;
};

type AdvisorTextKind = "intent" | "answer-preview" | "verified";

type AdvisorTextBlock = {
  element: HTMLDivElement;
  dots: HTMLElement;
  rawText: string;
  kind: AdvisorTextKind;
};

const INTENT_PENDING_LABEL = "Đang phân tích yêu cầu";

function normalizeStepLabel(label: string) {
  return label.trim().replace(/[.…\s]+$/u, "");
}

export function createAdvisorActivity(
  container: HTMLElement,
  messageId: string,
  onUpdate: () => void,
  onStreamingChange: (streaming: boolean) => void = () => {},
) {
  const runningTools = new Map<string, AdvisorProcessingStep>();
  const textBlocks: AdvisorTextBlock[] = [];
  let activeGroup: AdvisorProcessingBlock | undefined;
  let activeText: AdvisorTextBlock | undefined;
  let leadingWhitespace = "";
  let nextBlockNumber = 0;
  let nextStepNumber = 0;
  container.classList.add("advisor-live-activity");

  function openProcessingBlock(): AdvisorProcessingBlock {
    const details = document.createElement("details");
    details.id = `${messageId}-block-${++nextBlockNumber}`;
    details.className = "advisor-progress advisor-processing-block";
    details.open = true;
    const summary = document.createElement("summary");
    const heading = document.createElement("span");
    heading.textContent = "Đang xử lý";
    const seconds = document.createElement("span");
    seconds.className = "advisor-processing-seconds";
    seconds.textContent = " 0s";
    heading.append(seconds);
    summary.append(heading);
    function syncExpanded() {
      summary.setAttribute("aria-expanded", String(details.open));
    }
    syncExpanded();
    details.addEventListener("toggle", syncExpanded);

    const panel = document.createElement("div");
    panel.className = "advisor-progress-panel";
    const steps = document.createElement("ul");
    steps.className = "advisor-progress-steps";
    steps.setAttribute("role", "list");
    panel.append(steps);
    details.append(summary, panel);
    container.append(details);
    const startedAt = performance.now();
    const clock = setInterval(() => {
      seconds.textContent = ` ${Math.floor((performance.now() - startedAt) / 1000)}s`;
    }, 1000);
    return {
      details, heading, seconds, steps, clock,
      runningSteps: 0,
      wasInterrupted: false,
    };
  }

  function addStep(label: string) {
    const group = (activeGroup ??= openProcessingBlock());
    const item = document.createElement("li");
    item.id = `${messageId}-step-${++nextStepNumber}`;
    item.setAttribute("data-running", "");
    const labelText = document.createTextNode(normalizeStepLabel(label));
    const dots = createAdvisorStreamingDots();
    item.append(labelText, dots);
    if (group.details.open) {
      item.classList.add("advisor-reveal-item");
      item.addEventListener("animationend", () => item.classList.remove("advisor-reveal-item"), { once: true });
    }
    group.steps.append(item);
    group.runningSteps++;
    return { group, item, label: labelText, dots };
  }

  function finishGroupIfReady(group: AdvisorProcessingBlock) {
    // Các bước liên tiếp còn có thể vào nhóm hiện tại; bước tool chỉ chốt theo ID hoặc khi lượt kết thúc.
    if (group === activeGroup || group.runningSteps) return;
    clearInterval(group.clock);
    group.seconds.remove();
    group.heading.textContent = group.wasInterrupted
      ? "Xử lý gián đoạn"
      : "Xử lý hoàn tất";
    if (!group.wasInterrupted) group.details.open = false;
  }

  function sealProcessingBlock() {
    const group = activeGroup;
    activeGroup = undefined;
    if (group) finishGroupIfReady(group);
  }

  function finishStep(step: AdvisorProcessingStep, note?: string, interrupted = false) {
    step.dots.remove();
    step.item.removeAttribute("data-running");
    step.item.append(note ? ` · ${normalizeStepLabel(note)}.` : ".");
    step.group.runningSteps--;
    step.group.wasInterrupted ||= interrupted;
    finishGroupIfReady(step.group);
  }

  let modelStep: AdvisorProcessingStep | undefined = addStep("Đang chờ trợ lý");

  function finishModelStep(interrupted = false) {
    if (!modelStep) return;
    finishStep(modelStep, interrupted ? "Chưa hoàn tất" : undefined, interrupted);
    modelStep = undefined;
  }

  function stopTextAnimation() {
    if (!activeText) return;
    activeText.dots.remove();
    activeText.element.removeAttribute("data-streaming");
    onStreamingChange(false);
  }

  function closeTextBlock() {
    stopTextAnimation();
    if (activeText && !activeText.rawText.trim()) {
      activeText.element.remove();
      textBlocks.pop();
    }
    activeText = undefined;
    leadingWhitespace = "";
  }

  function showText(text: string, replace: boolean, kind: AdvisorTextKind) {
    if (!text) return;
    if (activeText && activeText.kind !== kind) closeTextBlock();
    if (!activeText && !text.trim()) {
      leadingWhitespace = replace ? text : leadingWhitespace + text;
      return;
    }

    // Đoạn intent có thể xuất hiện ở hai phía của bước định tuyến và đi kèm bước đang chạy.
    if (kind !== "intent") finishModelStep();
    sealProcessingBlock();
    if (!activeText) {
      const element = document.createElement("div");
      element.id = `${messageId}-block-${++nextBlockNumber}`;
      element.className = "prose advisor-text-block";
      element.setAttribute("data-streaming", "");
      activeText = {
        element,
        dots: createAdvisorStreamingDots(),
        rawText: "",
        kind,
      };
      textBlocks.push(activeText);
      container.append(element);
      onStreamingChange(true);
    }
    const nextText = replace
      ? text
      : activeText.rawText + leadingWhitespace + text;
    leadingWhitespace = "";
    if (activeText.rawText === nextText) return;
    activeText.rawText = nextText;
    renderAdvisorText(activeText.element, nextText, activeText.dots);
    onUpdate();
  }

  function hasAnswerPreview() {
    return textBlocks.some((block) => block.kind === "answer-preview" && block.rawText.trim());
  }

  function finishProcessing(interrupted = false) {
    finishModelStep(interrupted);
    sealProcessingBlock();
  }

  function interruptRunningTools() {
    for (const step of runningTools.values()) finishStep(step, "Chưa hoàn tất", true);
    runningTools.clear();
  }

  return {
    get streamedText() {
      return textBlocks
        .filter((block) => block.kind !== "intent")
        .map((block) => block.rawText)
        .filter((text) => text.trim())
        .join("\n\n");
    },
    startAnalysis() {
      if (!modelStep || modelStep.label.data === INTENT_PENDING_LABEL) return;
      modelStep.label.data = INTENT_PENDING_LABEL;
      return true;
    },
    showIntentPreview(text: string, replace: boolean) {
      showText(text, replace, "intent");
    },
    showIntentClassified(label: string) {
      const progressLabel = normalizeStepLabel(label);
      if (!modelStep || !progressLabel) return;
      closeTextBlock();
      finishModelStep();
      finishStep(addStep(progressLabel));
      onUpdate();
      return true;
    },
    showSynthesis(label: string) {
      closeTextBlock();
      finishModelStep();
      modelStep = addStep(label);
      onUpdate();
      return true;
    },
    startTool(toolCallId: string, label: string) {
      if (runningTools.has(toolCallId)) return;
      closeTextBlock();
      finishModelStep();
      runningTools.set(toolCallId, addStep(label));
      onUpdate();
      return true;
    },
    finishTool(toolCallId: string, failureMessage?: string) {
      const step = runningTools.get(toolCallId);
      if (!step) return;
      runningTools.delete(toolCallId);
      if (!failureMessage) step.label.data = step.label.data.replace(/^Đang\s+/u, "Đã ");
      finishStep(step, failureMessage);
      onUpdate();
    },
    showPreview(text: string, replace: boolean) {
      if (replace && !text) {
        // Backend kết thúc bản nháp của vòng hiện tại trước khi chuyển sang tool.
        closeTextBlock();
        return;
      }
      showText(text, replace, "answer-preview");
    },
    appendVerifiedText(delta: string) {
      // text.delta có thể phát lại toàn bộ câu trả lời đã hậu kiểm sau luồng text.preview.
      if (!hasAnswerPreview()) showText(delta, false, "verified");
    },
    beginVerification() {
      closeTextBlock();
      finishProcessing();
      onUpdate();
    },
    complete(content: string) {
      // Dùng bản đã lưu nếu chỉ có text.delta (hoặc SSE đứt trước khi nhận đủ đoạn xác nhận).
      if (activeText && !activeText.rawText.trim()) closeTextBlock();
      const hasVerifiedText = textBlocks.some((block) => block.kind === "verified");
      if (!hasAnswerPreview() && (!hasVerifiedText || activeText?.kind === "verified"))
        showText(content, true, "verified");
      closeTextBlock();
      finishProcessing();
      interruptRunningTools();
      onUpdate();
    },
    interrupt() {
      stopTextAnimation();
      finishProcessing(true);
      interruptRunningTools();
      onUpdate();
    },
  };
}

export type AdvisorProgressStep = {
  label: string;
  running?: boolean;
  note?: string;
};

export function renderAdvisorProgress(
  container: HTMLElement,
  steps: AdvisorProgressStep[],
  {
    pendingLabel,
    elapsedMs,
  }: { pendingLabel?: string; elapsedMs?: number } = {},
) {
  if (!steps.length) {
    container.replaceChildren();
    if (pendingLabel) {
      const status = document.createElement("div");
      status.className = "advisor-progress-wait";
      status.setAttribute("role", "status");
      status.innerHTML = '<i class="spinner" aria-hidden="true"></i>';
      status.append(pendingLabel);
      container.append(status);
    }
    return;
  }

  let details =
    container.querySelector<HTMLDetailsElement>(".advisor-progress");
  if (!details) {
    details = document.createElement("details");
    details.className = "advisor-progress";
    details.innerHTML = `
      <summary><span class="advisor-progress-label" aria-live="polite"></span></summary>
      <div class="advisor-progress-panel">
        <p class="advisor-progress-time" hidden></p>
        <ul class="advisor-progress-steps" role="list"></ul>
      </div>`;
    container.replaceChildren(details);
  }

  const runningStep = [...steps].reverse().find(({ running }) => running);
  requireElement(details, ".advisor-progress-label").textContent =
    runningStep?.label || pendingLabel || "Tiến trình xử lý";

  const time = requireElement(details, ".advisor-progress-time");
  time.hidden = !Number.isFinite(elapsedMs);
  if (typeof elapsedMs === "number" && !time.hidden) {
    const seconds = Math.floor(elapsedMs / 1000);
    time.textContent = `Thời gian xử lý · ${seconds ? `${seconds} giây` : "dưới 1 giây"}`;
  }

  requireElement(details, ".advisor-progress-steps").replaceChildren(
    ...steps.map(({ label, running, note }) => {
      const item = document.createElement("li");
      item.textContent = label;
      item.toggleAttribute("data-running", Boolean(running));
      if (note) {
        const status = document.createElement("span");
        status.className = "advisor-progress-note";
        status.textContent = note;
        item.append(status);
      }
      return item;
    }),
  );
}
