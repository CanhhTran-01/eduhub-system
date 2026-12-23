import assert from "node:assert/strict";
import { build } from "esbuild";
import { runInNewContext } from "node:vm";
import type { MinimumExamScoreResponse, PrerequisiteImpactResponse } from "../docs/fe-api-contract";
import type {
  AdvisorAbortMessage,
  AdvisorRequestMessage,
  AdvisorResponseMessage,
} from "../src/services/api/advisorProtocol";

type AdvisorExports = Pick<
  typeof import("../src/pages/student/advisor/response"),
  "createAdvisorActivity"
> &
  Pick<
    typeof import("../src/pages/student/advisor/live-cards"),
    "createAdvisorSources" | "finish"
  > & Pick<typeof import("../src/pages/student/advisor/scroll"), "createAdvisorScroll">
    & Pick<typeof import("../src/pages/student/advisor/reveal"), "createAdvisorProgressQueue">
    & Pick<typeof import("../src/pages/student/advisor/bridge"), "createAdvisorBridge">;

const {
  outputFiles: [compiled],
} = await build({
  stdin: {
    contents:
      'export { createAdvisorActivity } from "./src/pages/student/advisor/response.ts";' +
      'export { createAdvisorSources, finish } from "./src/pages/student/advisor/live-cards.ts";' +
      'export { createAdvisorProgressQueue } from "./src/pages/student/advisor/reveal.ts";' +
      'export { createAdvisorScroll } from "./src/pages/student/advisor/scroll.ts";' +
      'export { createAdvisorBridge } from "./src/pages/student/advisor/bridge.ts";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
});

abstract class TestNode {
  parent?: TestElement;

  constructor(readonly nodeName: string) {}

  get parentNode() {
    return this.parent;
  }
  get nodeValue(): string | null {
    return null;
  }
  abstract get textContent(): string;

  replaceWith(node: TestNode) {
    this.parent?.insertBefore(node, this);
    this.remove();
  }

  remove() {
    if (!this.parent) return;
    this.parent.nodes.splice(this.parent.nodes.indexOf(this), 1);
    this.parent = undefined;
  }
}

class TestText extends TestNode {
  constructor(public data: string) {
    super("#text");
  }
  get textContent() {
    return this.data;
  }
  get nodeValue() {
    return this.data;
  }
  set nodeValue(value: string) {
    this.data = value;
  }
}

class TestElement extends TestNode {
  constructor(readonly localName: string) {
    super(localName);
  }
  nodes: TestNode[] = [];
  attributes = new Map<string, string>();
  id = "";
  style: Record<string, string> = {};
  className = "";
  classList = {
    add: (name: string) => {
      this.className += " " + name;
    },
  };
  listeners = new Map<string, (event?: any) => void>();
  html = "";
  isOpen = false;
  hidden = false;
  scrollTop = 0;
  scrollHeight = 1000;
  clientHeight = 200;

  scrollTo({ top }: { top: number }) {
    this.scrollTop = Math.max(0, Math.min(top, this.scrollHeight - this.clientHeight));
  }

  get childNodes() {
    return this.nodes;
  }
  hasChildNodes() {
    return this.nodes.length > 0;
  }
  get children() {
    return this.nodes.filter((node) => node instanceof TestElement);
  }
  get firstElementChild() {
    return this.children[0];
  }
  get lastElementChild() {
    return this.children.at(-1);
  }
  get textContent() {
    return this.nodes.map((node) => node.textContent).join("");
  }
  set textContent(text: string) {
    this.replaceChildren(new TestText(text));
  }
  get innerHTML() {
    return this.html;
  }
  set innerHTML(html: string) {
    this.replaceChildren();
    this.html = html;
  }
  get open() {
    return this.isOpen;
  }
  set open(open: boolean) {
    this.isOpen = open;
    this.listeners.get("toggle")?.();
  }

  append(...children: (TestNode | string)[]) {
    for (const child of children) {
      if (child instanceof TestElement && child.localName === "#fragment") {
        this.append(...child.nodes);
      } else {
        const node = typeof child === "string" ? new TestText(child) : child;
        node.remove();
        node.parent = this;
        this.nodes.push(node);
      }
    }
  }
  appendChild(node: TestNode) {
    this.append(node);
    return node;
  }
  insertBefore(node: TestNode, reference: TestNode | null) {
    if (!reference) {
      this.append(node);
      return;
    }
    node.remove();
    node.parent = this;
    this.nodes.splice(this.nodes.indexOf(reference), 0, node);
  }
  replaceChildren(...children: (TestNode | string)[]) {
    for (const node of this.nodes) node.parent = undefined;
    this.nodes = [];
    this.html = "";
    this.append(...children);
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  getAttribute(name: string) {
    return this.attributes.get(name);
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
  addEventListener(type: string, callback: (event?: any) => void) {
    this.listeners.set(type, callback);
  }
  matches(selector: string) {
    if (selector.startsWith("[")) return this.attributes.has(selector.slice(1, -1));
    return selector.split(", ").includes(this.localName);
  }
  querySelectorAll(selector: string): TestElement[] {
    return this.children.flatMap((child) => [
      ...(child.matches(selector) ? [child] : []),
      ...child.querySelectorAll(selector),
    ]);
  }
  insertAdjacentHTML(_position: string, html: string) {
    this.html += html;
  }
}

class TestOrderedList extends TestElement {}

function setup() {
  const timers = new Map<
    number,
    {
      callback: () => void;
      at: number;
      recurring: boolean;
      delay: number;
    }
  >();
  let now = 0;
  let nextTimerId = 0;
  const sentMessages: (AdvisorRequestMessage | AdvisorAbortMessage)[] = [];
  const origin = "https://eduhub.test";
  const parent = {
    postMessage(message: AdvisorRequestMessage | AdvisorAbortMessage) {
      sentMessages.push(message);
    },
  };
  let receiveMessage: ((event: unknown) => void) | undefined;
  function schedule(callback: () => void, delay: number, recurring = false) {
    const timerId = ++nextTimerId;
    timers.set(timerId, { callback, at: now + delay, recurring, delay });
    return timerId;
  }
  const advisor = runInNewContext(compiled.text + "\nmodule.exports", {
    module: { exports: {} },
    window: {
      parent,
      location: { origin },
      addEventListener(_type: string, listener: (event: unknown) => void) {
        receiveMessage = listener;
      },
    },
    document: {
      compatMode: "CSS1Compat",
      createTextNode: (data: string) => new TestText(data),
      createElement: (tag: string) =>
        tag === "ol" ? new TestOrderedList(tag) : new TestElement(tag),
      createElementNS: (_namespace: string, tag: string) => new TestElement(tag),
      createDocumentFragment: () => new TestElement("#fragment"),
    },
    HTMLOListElement: TestOrderedList,
    performance: { now: () => now },
    setTimeout: schedule,
    setInterval: (callback: () => void, delay: number) =>
      schedule(callback, delay, true),
    clearTimeout: (id: number) => timers.delete(id),
    clearInterval: (id: number) => timers.delete(id),
  }) as AdvisorExports;
  // The VM uses the test DOM above in place of browser nodes.
  const createActivity = (
    target: TestElement,
    messageId: string,
    onUpdate: () => void,
    onStreamingChange?: (streaming: boolean) => void,
  ) =>
    advisor.createAdvisorActivity(
      target as unknown as HTMLElement,
      messageId,
      onUpdate,
      onStreamingChange,
    );
  const container = new TestElement("div");
  return {
    container,
    activity: createActivity(container, "first-message", () => {}),
    createSources: (footer: TestElement, settled = () => {}) =>
      advisor.createAdvisorSources(
        footer as unknown as HTMLElement,
        () => {},
        settled,
      ),
    createActivity,
    createProgressQueue: advisor.createAdvisorProgressQueue,
    createScroll: (messages: TestElement, button: TestElement) =>
      advisor.createAdvisorScroll(messages as unknown as HTMLElement, button as unknown as HTMLElement),
    createBridge: advisor.createAdvisorBridge,
    sentMessages,
    respond(message: Omit<AdvisorResponseMessage, "type">) {
      receiveMessage?.({
        source: parent,
        origin,
        data: { type: "eduhub:advisor-response", ...message },
      });
    },
    finish: advisor.finish,
    get timerCount() {
      return timers.size;
    },
    advanceTo(time: number) {
      assert(time >= now);
      while (true) {
        const next = [...timers.entries()]
          .filter(([, timer]) => timer.at <= time)
          .sort((left, right) => left[1].at - right[1].at)[0];
        if (!next) break;
        const [id, timer] = next;
        now = timer.at;
        if (timer.recurring) timer.at += timer.delay;
        else timers.delete(id);
        timer.callback();
      }
      now = time;
    },
  };
}

const stepsOf = (group: TestElement) =>
  group.children[1].firstElementChild.children;

// Các frame cùng đến không được làm xuất hiện cùng lúc hai dòng hoặc thu gọn nhóm quá sớm.
const burst = setup();
const progress = burst.createProgressQueue();
const burstGroup = burst.container.firstElementChild;
progress.enqueue(burst.activity.startAnalysis);
progress.enqueue(() => burst.activity.showIntentClassified("Đã xác định yêu cầu"));
progress.enqueue(() => burst.activity.startTool("exam", "Đang tính điểm thi"));
progress.enqueue(() => burst.activity.finishTool("exam"));
progress.enqueue(() => burst.activity.showPreview("Điểm thi tối thiểu", false));
progress.enqueue(() => burst.activity.showPreview(" là 7.", false));
progress.enqueue(burst.activity.beginVerification);
progress.enqueue(() => burst.activity.complete("Điểm thi tối thiểu là 7."));
burst.advanceTo(599);
assert.deepEqual(stepsOf(burstGroup).map((step) => step.textContent), ["Đang phân tích yêu cầu..."]);
burst.advanceTo(600);
assert.deepEqual(stepsOf(burstGroup).map((step) => step.textContent), [
  "Đang phân tích yêu cầu.",
  "Đã xác định yêu cầu.",
]);
assert.equal(stepsOf(burstGroup)[1].getAttribute("data-running"), undefined);
burst.advanceTo(1199);
assert.equal(stepsOf(burstGroup).length, 2);
burst.advanceTo(1200);
assert.equal(stepsOf(burstGroup)[2].textContent, "Đang tính điểm thi...");
assert.equal(stepsOf(burstGroup)[2].getAttribute("data-running"), "");
assert.match(stepsOf(burstGroup)[2].className, /advisor-reveal-item/);
burst.advanceTo(1799);
assert.equal(burstGroup.open, true);
assert.equal(burst.container.children.length, 1);
burst.advanceTo(1800);
assert.equal(stepsOf(burstGroup)[2].textContent, "Đã tính điểm thi.");
assert.equal(stepsOf(burstGroup)[2].getAttribute("data-running"), undefined);
assert.equal(burstGroup.open, false);
assert.equal(burst.container.lastElementChild?.textContent, "Điểm thi tối thiểu là 7.");
assert.equal(burst.timerCount, 0);

const stopped = setup();
const stoppedProgress = stopped.createProgressQueue();
const stoppedGroup = stopped.container.firstElementChild;
stoppedProgress.enqueue(stopped.activity.startAnalysis);
stopped.advanceTo(850);
stoppedProgress.enqueue(() => stopped.activity.showIntentClassified("Đã xác định yêu cầu"));
assert.equal(stepsOf(stoppedGroup).length, 2, "Không thêm độ trễ nếu bước trước đã hiện đủ lâu");
stoppedProgress.enqueue(() => stopped.activity.startTool("discarded", "Đang tra cứu"));
stoppedProgress.cancel();
stopped.activity.interrupt();
stopped.advanceTo(2000);
assert.equal(stepsOf(stoppedGroup).length, 2);
assert.equal(stopped.timerCount, 0);

const streamedIntent = setup();
streamedIntent.activity.startAnalysis();
const intentGroup = streamedIntent.container.firstElementChild;
const intentStep = stepsOf(intentGroup)[0];
streamedIntent.activity.showIntentPreview("Mình sẽ xem", false);
const intentText = streamedIntent.container.children[1];
assert.equal(intentStep.textContent, "Đang phân tích yêu cầu...");
assert.equal(intentGroup.open, true);
assert.equal(intentText.textContent, "Mình sẽ xem...");
streamedIntent.activity.showIntentPreview(" điều kiện tiên quyết.", false);
assert.equal(streamedIntent.container.children[1], intentText);
assert.equal(intentText.textContent, "Mình sẽ xem điều kiện tiên quyết....");
assert.equal(streamedIntent.activity.streamedText, "");

streamedIntent.activity.showIntentClassified("Đã xác định yêu cầu");
const classifiedGroup = streamedIntent.container.children[2];
assert.equal(intentStep.textContent, "Đang phân tích yêu cầu.");
assert.equal(intentGroup.open, false);
assert.equal(intentText.textContent, "Mình sẽ xem điều kiện tiên quyết.");
assert.equal(intentText.getAttribute("data-streaming"), undefined);
assert.equal(stepsOf(classifiedGroup)[0].textContent, "Đã xác định yêu cầu.");
assert.equal(stepsOf(classifiedGroup)[0].getAttribute("data-running"), undefined);
streamedIntent.activity.showIntentPreview("Mình sẽ", false);
streamedIntent.activity.showIntentPreview(" đối chiếu từng môn.", false);
const handoffText = streamedIntent.container.children[3];
assert.equal(handoffText.textContent, "Mình sẽ đối chiếu từng môn....");
assert.equal(intentText.textContent, "Mình sẽ xem điều kiện tiên quyết.");
assert.equal(streamedIntent.activity.streamedText, "");

streamedIntent.activity.startTool("prerequisite", "Đang kiểm tra tiên quyết");
const prerequisiteGroup = streamedIntent.container.children[4];
assert.equal(handoffText.textContent, "Mình sẽ đối chiếu từng môn.");
assert.equal(stepsOf(prerequisiteGroup)[0].textContent, "Đang kiểm tra tiên quyết...");
assert.equal(classifiedGroup.open, false);
assert.equal(prerequisiteGroup.open, true);
streamedIntent.activity.finishTool("prerequisite");
streamedIntent.activity.beginVerification();
streamedIntent.activity.appendVerifiedText("Đã kiểm tra");
streamedIntent.activity.complete("Đã kiểm tra xong.");
assert.equal(streamedIntent.activity.streamedText, "Đã kiểm tra xong.");
assert.equal(streamedIntent.container.lastElementChild?.textContent, "Đã kiểm tra xong.");

const recoveredIntent = setup();
recoveredIntent.activity.showIntentPreview("Mình sẽ tra cứu.", false);
recoveredIntent.activity.complete("Đây là kết quả đã lưu.");
assert.equal(recoveredIntent.activity.streamedText, "Đây là kết quả đã lưu.");

const interruptedIntent = setup();
interruptedIntent.activity.startAnalysis();
interruptedIntent.activity.showIntentPreview("Mình sẽ xem", false);
interruptedIntent.activity.showIntentPreview("Mình sẽ tra cứu", true);
const interruptedIntentGroup = interruptedIntent.container.firstElementChild;
const interruptedIntentText = interruptedIntent.container.children[1];
interruptedIntent.activity.interrupt();
assert.equal(
  stepsOf(interruptedIntentGroup)[0].textContent,
  "Đang phân tích yêu cầu · Chưa hoàn tất.",
);
assert.equal(interruptedIntentText.textContent, "Mình sẽ tra cứu");
assert.equal(interruptedIntentText.getAttribute("data-streaming"), undefined);
assert.equal(interruptedIntentGroup.open, true);
assert.equal(interruptedIntentGroup.firstElementChild.getAttribute("aria-expanded"), "true");
assert.equal(interruptedIntent.timerCount, 0);

const interruptedAnswer = setup();
interruptedAnswer.activity.showPreview("Mình đã tìm thấy", false);
const answerPreview = interruptedAnswer.container.lastElementChild;
assert.ok(answerPreview);
assert.equal(answerPreview.textContent, "Mình đã tìm thấy...");
interruptedAnswer.activity.interrupt();
assert.equal(interruptedAnswer.container.lastElementChild, answerPreview);
assert.equal(answerPreview.textContent, "Mình đã tìm thấy");
assert.equal(answerPreview.getAttribute("data-streaming"), undefined);

const ordered = setup();
const activity = ordered.activity;
const firstGroup = ordered.container.firstElementChild;
const firstStep = stepsOf(firstGroup)[0];

assert.equal(firstGroup.firstElementChild.textContent, "Đang xử lý 0s");
assert.equal(
  firstGroup.firstElementChild.getAttribute("aria-expanded"),
  "true",
);
assert.equal(firstStep.textContent, "Đang chờ trợ lý...");
assert.equal(firstStep.lastElementChild?.getAttribute("aria-hidden"), "true");

activity.startAnalysis();
assert.equal(stepsOf(firstGroup)[0], firstStep);
assert.equal(firstStep.textContent, "Đang phân tích yêu cầu...");
activity.showIntentClassified("Đã xác định yêu cầu");
assert.equal(stepsOf(firstGroup)[0], firstStep);
assert.equal(stepsOf(firstGroup).length, 2);
assert.equal(firstStep.textContent, "Đang phân tích yêu cầu.");
const classifiedStep = stepsOf(firstGroup)[1];
assert.equal(classifiedStep.textContent, "Đã xác định yêu cầu.");
firstGroup.open = false;
ordered.advanceTo(2100);
assert.equal(firstGroup.firstElementChild.textContent, "Đang xử lý 2s");
assert.equal(
  firstGroup.firstElementChild.getAttribute("aria-expanded"),
  "false",
);
firstGroup.open = true;

activity.showPreview("Mình sẽ kiểm ", false);
const intro = ordered.container.children[1];
const introId = intro.id;
const introLine = intro.firstElementChild;
const introDots = introLine.lastElementChild;
activity.showPreview("tra 📚!", false);
assert.equal(ordered.container.children[1], intro);
assert.equal(intro.textContent, "Mình sẽ kiểm tra 📚!...");
assert.equal(intro.firstElementChild, introLine);
assert.equal(introLine.lastElementChild, introDots);
assert.equal(firstGroup.open, false);
assert.equal(firstGroup.firstElementChild.textContent, "Xử lý hoàn tất");
assert.equal(firstGroup.firstElementChild.getAttribute("aria-expanded"), "false");
assert.equal(firstStep.textContent, "Đang phân tích yêu cầu.");
assert.equal(classifiedStep.textContent, "Đã xác định yêu cầu.");
assert.equal(ordered.timerCount, 0);
activity.showPreview("", true);
assert.equal(intro.textContent, "Mình sẽ kiểm tra 📚!");

activity.startTool("knowledge-1", "Đang tra cứu tài liệu học vụ… ");
const tools = ordered.container.children[2];
assert.equal(stepsOf(tools)[0].textContent, "Đang tra cứu tài liệu học vụ...");
assert.equal(stepsOf(tools)[0].lastElementChild?.children.length, 3);
activity.finishTool("knowledge-1");
assert.equal(stepsOf(tools)[0].textContent, "Đã tra cứu tài liệu học vụ.");
assert.equal(tools.open, true);
// Bộ đếm nhóm tiếp tục chạy trong lúc chờ phản hồi sau khi tra cứu xong.
ordered.advanceTo(17100);
assert.equal(tools.firstElementChild.textContent, "Đang xử lý 15s");
activity.startTool("knowledge-2", "Đang kiểm tra nguồn...");
assert.equal(tools.firstElementChild.textContent, "Đang xử lý 15s");
assert.equal(stepsOf(tools)[1].textContent, "Đang kiểm tra nguồn...");
activity.finishTool("knowledge-2", "Nguồn tạm thời không khả dụng");
assert.equal(
  stepsOf(tools)[1].textContent,
  "Đang kiểm tra nguồn · Nguồn tạm thời không khả dụng.",
);
assert.equal(ordered.container.children.length, 3);

assert.equal(stepsOf(tools)[1].getAttribute("data-running"), undefined);
activity.showPreview("Điều kiện ban đầu", false);
assert.equal(tools.firstElementChild.textContent, "Xử lý hoàn tất");
const clarification = ordered.container.children[3];
activity.showPreview("*", true);
activity.showPreview("*Điều kiện", false);
assert.equal(clarification.textContent, "**Điều kiện...");
activity.showPreview("*", false);
assert.equal(clarification.textContent, "**Điều kiện*...");
activity.showPreview("* tiếp theo:", false);
assert.equal(ordered.container.children[3], clarification);
assert.equal(
  clarification.firstElementChild.firstElementChild.localName,
  "strong",
);

activity.showSynthesis("Đang tổng hợp câu trả lời");
const synthesis = ordered.container.children[4];
activity.showPreview("1. Kiểm tra kết quả\n2. Liên hệ phòng đào tạo.", false);
const conclusion = ordered.container.children[5];
activity.beginVerification();
activity.appendVerifiedText("Nội dung BE phát lại");
activity.complete("Nội dung đã lưu ở backend.");
assert.deepEqual(ordered.container.children, [
  firstGroup,
  intro,
  tools,
  clarification,
  synthesis,
  conclusion,
]);
assert.equal(intro.id, introId);
assert.equal(intro.firstElementChild, introLine);
assert.deepEqual(
  ordered.container.children.map((block) => block.localName),
  ["details", "div", "details", "div", "details", "div"],
);
assert(
  ordered.container.children
    .filter((block) => block.localName === "details")
    .every((group) => !group.open),
);
assert.equal(conclusion.firstElementChild.localName, "ol");
assert.equal(
  conclusion.firstElementChild.lastElementChild?.textContent,
  "Liên hệ phòng đào tạo.",
);
assert.equal(ordered.timerCount, 0);
tools.open = true;
assert.equal(tools.firstElementChild.getAttribute("aria-expanded"), "true");
assert.equal(clarification.textContent, "Điều kiện tiếp theo:");
assert.equal(
  activity.streamedText,
  "Mình sẽ kiểm tra 📚!\n\n**Điều kiện** tiếp theo:\n\n1. Kiểm tra kết quả\n2. Liên hệ phòng đào tạo.",
);

// Sự kiện hoàn thành đến muộn chỉ cập nhật nhóm chứa đúng toolCallId.
const overlapping = setup();
overlapping.activity.startTool("previous", "Đang tra cứu");
const earlier = overlapping.container.firstElementChild;
overlapping.activity.showPreview("**Đã có một phần kết quả.", false);
const unfinishedText = overlapping.container.lastElementChild;
assert.ok(unfinishedText);
overlapping.activity.startTool("later", "Đang đối chiếu");
assert.equal(unfinishedText.textContent, "**Đã có một phần kết quả.");
const later = overlapping.container.lastElementChild;
assert.ok(later);
overlapping.activity.finishTool("previous");
assert.equal(earlier.firstElementChild.textContent, "Xử lý hoàn tất");
assert.equal(earlier.open, false);
assert.equal(later.firstElementChild.textContent, "Đang xử lý 0s");
assert.equal(later.open, true);
assert.equal(stepsOf(later)[0].textContent, "Đang đối chiếu...");
overlapping.activity.interrupt();
assert.equal(later.firstElementChild.textContent, "Xử lý gián đoạn");
assert.equal(stepsOf(later)[0].textContent, "Đang đối chiếu · Chưa hoàn tất.");
assert.equal(later.open, true);
assert.equal(unfinishedText.textContent, "**Đã có một phần kết quả.");
assert.deepEqual(overlapping.container.children, [earlier, unfinishedText, later]);
assert.equal(overlapping.timerCount, 0);

// Nếu không có bản xem trước hoặc tool, dùng văn bản đã hậu kiểm ngay khi nhận.
const confirmed = setup();
confirmed.activity.startAnalysis();
confirmed.activity.showIntentClassified("Đã xác định yêu cầu");
const confirmedSteps = stepsOf(confirmed.container.firstElementChild);
assert.deepEqual(confirmedSteps.map((step) => step.textContent), [
  "Đang phân tích yêu cầu.",
  "Đã xác định yêu cầu.",
]);
confirmed.activity.showPreview("", true);
confirmed.activity.showPreview(" ", false);
assert.equal(confirmed.container.children.length, 1);
confirmed.activity.beginVerification();
confirmed.activity.appendVerifiedText("Thông tin 🎓 đã");
const verifiedBlock = confirmed.container.lastElementChild;
assert.ok(verifiedBlock);
assert.equal(verifiedBlock.textContent, "Thông tin 🎓 đã...");
confirmed.activity.interrupt();
confirmed.activity.complete("Thông tin 🎓 đã đối chiếu?");
assert.equal(confirmed.container.lastElementChild, verifiedBlock);
assert.equal(verifiedBlock.textContent, "Thông tin 🎓 đã đối chiếu?");
assert.equal(confirmed.timerCount, 0);

// Markdown đóng hợp lệ xuất hiện ngay trong text.delta, không cần đợi kết thúc lượt.
const markdown = setup();
const markdownText = markdown.activity;
markdownText.appendVerifiedText("# Lộ trình\r");
const markdownBlock = markdown.container.lastElementChild;
assert.ok(markdownBlock);
const heading = markdownBlock.firstElementChild;
markdownText.appendVerifiedText("\n\n**Học lại** và *đăng ký");
const paragraph = markdownBlock.lastElementChild;
assert.ok(paragraph);
const bold = paragraph.firstElementChild;
assert.equal(bold.localName, "strong");
assert.equal(paragraph.textContent, "Học lại và *đăng ký...");
markdownText.appendVerifiedText("*; `**mã**");
assert.equal(paragraph.children[1].localName, "em");
assert.equal(paragraph.textContent, "Học lại và đăng ký; `**mã**...");
markdownText.appendVerifiedText("` và **chưa đóng\\**");
assert.equal(paragraph.children[2].localName, "code");
assert.equal(paragraph.children[2].textContent, "**mã**");
assert.equal(markdownBlock.firstElementChild, heading);
assert.equal(paragraph.firstElementChild, bold);
const rawMarkdown =
  "# Lộ trình\r\n\n**Học lại** và *đăng ký*; `**mã**` và **chưa đóng\\**";
assert.equal(markdownText.streamedText, rawMarkdown);
markdownText.complete(rawMarkdown);
assert.equal(
  paragraph.textContent,
  "Học lại và đăng ký; **mã** và **chưa đóng\\**",
);

const mathTurn = setup();
const inlineFormula = String.raw`\(a_i\)`;
const displayFormula = [String.raw`\[`, String.raw`A = \frac{\sum a_i n_i}{\sum n_i}`, String.raw`\]`].join("\n");
const dollarFormulas = "$n$\n\n$$\ns = 2\n$$";
const mathOpening = `Trong đó ${inlineFormula} là điểm học phần.\n\n`;
mathTurn.activity.appendVerifiedText(mathOpening + displayFormula.slice(0, -1));
const mathProse = mathTurn.container.lastElementChild;
assert.equal(mathProse?.querySelectorAll("[data-advisor-math]").length, 1);
assert.match(mathProse?.textContent ?? "", /\\frac/);

mathTurn.activity.appendVerifiedText(`${displayFormula.slice(-1)}\n\n${dollarFormulas}`);
const expectedMathSources = [inlineFormula, displayFormula, "$n$", "$$\ns = 2\n$$"];
const streamedMath = mathProse?.querySelectorAll("[data-advisor-math]") ?? [];
assert.deepEqual(streamedMath.map((formula) => formula.getAttribute("data-advisor-math")), expectedMathSources);
assert.equal(streamedMath[1].className, "advisor-display-math");
assert.ok(streamedMath[1].querySelectorAll("mfrac").length);
assert.equal(streamedMath[0].className, "");
assert.ok(streamedMath[0].querySelectorAll("msub").length);

const savedMathProse = new TestElement("div");
const savedMathExtras = new TestElement("div");
mathTurn.finish(
  {
    querySelector: (selector: string) => selector === ".extras" ? savedMathExtras : savedMathProse,
  } as unknown as HTMLElement,
  {
    content: "Cách tính điểm học kỳ.",
    payload: { schemaVersion: 3, type: "eduhub.advisor.message", displayText: mathTurn.activity.streamedText },
  },
);
assert.deepEqual(
  savedMathProse.querySelectorAll("[data-advisor-math]").map((formula) => formula.getAttribute("data-advisor-math")),
  expectedMathSources,
);

const literalMath = setup();
literalMath.activity.complete([
  "`" + inlineFormula + "`",
  "```latex",
  displayFormula,
  "```",
  String.raw`Cặp dấu đã escape \\(x\\) và công thức chưa đóng \(y`,
  "Mức phí từ $50 đến $80.",
].join("\n"));
assert.equal(literalMath.container.querySelectorAll("[data-advisor-math]").length, 0);
assert.match(literalMath.container.textContent, /\\frac/);

const pipeTable = setup();
const tableText = pipeTable.activity;
tableText.appendVerifiedText(
  "**Chi tiết từng môn học:**\n\n| Môn học | Tín dụng | Điểm chữ |\n| --- | ---:",
);
const tableTextBlock = pipeTable.container.lastElementChild;
assert.ok(tableTextBlock);
assert.equal(tableTextBlock.querySelectorAll("table").length, 0);
tableText.appendVerifiedText(" | :---: |\n|");
const streamedTable = tableTextBlock.querySelectorAll("table")[0];
const [header, rows] = streamedTable.children;
assert.deepEqual(
  header.firstElementChild.children.map((cell) => cell.textContent),
  ["Môn học", "Tín dụng", "Điểm chữ"],
);
assert.equal(header.querySelectorAll("th")[1].getAttribute("data-table-align"), "right");
assert.equal(header.querySelectorAll("th")[2].getAttribute("data-table-align"), "center");
assert.equal(streamedTable.querySelectorAll("span").length, 0, "Streaming dots stay outside the table");
const firstRow = rows.firstElementChild;
tableText.appendVerifiedText(
  " **Cơ sở dữ liệu** | 3 | B |\nMạng \\| Máy tính | 4 | B+\n\nGhi chú: kiểm tra với hồ sơ.",
);
assert.equal(tableTextBlock.querySelectorAll("table")[0], streamedTable);
assert.equal(rows.firstElementChild, firstRow);
assert.equal(firstRow.firstElementChild.firstElementChild.localName, "strong");
assert.deepEqual(
  rows.children[1].children.map((cell) => cell.textContent),
  ["Mạng | Máy tính", "4", "B+"],
);
assert.equal(tableTextBlock.lastElementChild?.localName, "p");

const savedTableProse = new TestElement("div");
const savedTableExtras = new TestElement("div");
pipeTable.finish(
  {
    querySelector: (selector: string) =>
      selector === ".extras" ? savedTableExtras : savedTableProse,
  } as unknown as HTMLElement,
  {
    content: "Nội dung đã xác minh dùng cho ngữ cảnh học vụ.",
    payload: {
      schemaVersion: 3,
      type: "eduhub.advisor.message",
      displayText: tableText.streamedText,
    },
  },
);
assert.equal(savedTableProse.querySelectorAll("tbody")[0].textContent, rows.textContent);
assert.equal(savedTableProse.lastElementChild?.textContent, "Ghi chú: kiểm tra với hồ sơ.");
assert.equal(savedTableProse.querySelectorAll("details").length, 0);

const literalTable = setup();
literalTable.activity.complete("```md\n| A | B |\n| --- | --- |\n| C | D |\n```\n\n| E | F |\n| --- |");
assert.equal(literalTable.container.querySelectorAll("table").length, 0);
assert.match(literalTable.container.textContent, /\| C \| D \|/);

const blankReplacement = setup();
blankReplacement.activity.showPreview("Bản nháp lỗi", false);
blankReplacement.activity.showPreview(" ", true);
blankReplacement.activity.beginVerification();
blankReplacement.activity.complete("Câu trả lời đã lưu.");
assert.equal(blankReplacement.container.children.length, 2);
assert.equal(
  blankReplacement.container.lastElementChild?.textContent,
  "Câu trả lời đã lưu.",
);

const nextMessage = new TestElement("div");
const nextActivity = confirmed.createActivity(
  nextMessage,
  "next-message",
  () => {},
);
nextActivity.complete("Câu trả lời mới.");
assert.notEqual(
  nextMessage.firstElementChild.id,
  confirmed.container.firstElementChild.id,
);
assert.equal(confirmed.activity.streamedText, "Thông tin 🎓 đã đối chiếu?");
assert.equal(nextActivity.streamedText, "Câu trả lời mới.");

const citations = [
  {
    referenceCode: "K21",
    sourceId: 12,
    chunkId: 21,
    sourceTitle: "Quy chế <học vụ>",
    pageNumber: 4,
    snippet: "Đoạn trích từ tài liệu.",
    sourceAvailable: true,
  },
];

function sourceTurn() {
  const unit = setup();
  unit.activity.complete("Nội dung trả lời giữ nguyên.");
  const footer = new TestElement("div");
  let settled = 0;
  const sources = unit.createSources(footer, () => settled++);
  return {
    unit,
    footer,
    sources,
    get settled() {
      return settled;
    },
  };
}

for (const arrivalMs of [1000, 3000, 5000]) {
  const { unit, footer, sources } = sourceTurn();
  const answer = unit.container.lastElementChild;
  sources.beginVerification();
  assert.equal(footer.textContent, "Đang tổng hợp các nguồn thông tin...");
  unit.advanceTo(arrivalMs);
  sources.receive(citations);
  sources.complete(citations);
  if (arrivalMs < 3000) {
    unit.advanceTo(2999);
    assert.equal(footer.textContent, "Đang tổng hợp các nguồn thông tin...");
    assert.equal(footer.innerHTML, "");
    unit.advanceTo(3000);
  }
  assert.match(footer.lastElementChild?.innerHTML ?? "", /data-advisor-result-detail="Quy chế &lt;học vụ&gt;" data-advisor-result-page="4"/);
  assert.match(footer.lastElementChild?.innerHTML ?? "", /Nguồn:/);
  assert.doesNotMatch(footer.lastElementChild?.innerHTML ?? "", /K21|Nội dung trả lời/);
  assert.equal(footer.firstElementChild.textContent, "Đang tổng hợp các nguồn thông tin...");
  unit.advanceTo(Math.max(3000, arrivalMs) + 259);
  assert.equal(footer.children.length, 2, "Keep the loading line through the last animation frame");
  unit.advanceTo(Math.max(3000, arrivalMs) + 260);
  assert.equal(footer.children.length, 1);
  assert.equal(unit.container.lastElementChild, answer);
  assert.equal(unit.timerCount, 0);
}

// Buffer nguồn đến trước agent.verifying và lấy mốc từ lúc dòng loading được hiển thị.
const early = sourceTurn();
early.sources.receive(citations);
early.unit.advanceTo(5000);
assert.equal(early.footer.innerHTML, "");
assert.equal(early.footer.textContent, "");
early.sources.beginVerification();
early.sources.complete(citations);
early.unit.advanceTo(7999);
assert.equal(early.footer.innerHTML, "");
assert.equal(early.settled, 0);
early.unit.advanceTo(8000);
const shownSources = early.footer.lastElementChild?.innerHTML ?? "";
assert.match(shownSources, /Đoạn trích từ tài liệu/);
early.sources.complete(citations);
assert.equal(early.footer.lastElementChild?.innerHTML, shownSources);
assert.equal(early.settled, 0);
early.unit.advanceTo(8260);
assert.equal(early.settled, 1);

const cancelled = sourceTurn();
let cancelledPreparations = 0;
cancelled.sources.beginVerification();
cancelled.sources.receive(citations);
cancelled.sources.complete(citations, () => {
  cancelledPreparations++;
  return new TestElement("div") as unknown as HTMLElement;
});
cancelled.unit.advanceTo(1000);
cancelled.sources.cancel();
cancelled.unit.advanceTo(4000);
assert.equal(cancelled.footer.innerHTML, "");
assert.equal(cancelled.footer.textContent, "");
assert.equal(cancelled.unit.timerCount, 0);
assert.equal(cancelled.settled, 1);
assert.equal(cancelledPreparations, 0, "Navigating away must cancel delayed structured results too");

// Nếu BE đã lưu trước thao tác dừng, vẫn hiển thị nguồn theo mốc loading ban đầu.
const savedBeforeCancel = sourceTurn();
savedBeforeCancel.sources.beginVerification();
savedBeforeCancel.sources.receive(citations);
savedBeforeCancel.unit.advanceTo(1000);
savedBeforeCancel.sources.stopLoading();
assert.equal(savedBeforeCancel.unit.timerCount, 0);
assert.equal(
  savedBeforeCancel.footer.textContent,
  "Đang tổng hợp các nguồn thông tin",
);
savedBeforeCancel.unit.advanceTo(2000);
savedBeforeCancel.sources.complete(citations);
savedBeforeCancel.unit.advanceTo(2999);
assert.equal(savedBeforeCancel.footer.innerHTML, "");
savedBeforeCancel.unit.advanceTo(3000);
assert.match(savedBeforeCancel.footer.lastElementChild?.innerHTML ?? "", /Quy chế/);
savedBeforeCancel.unit.advanceTo(3260);
assert.equal(savedBeforeCancel.settled, 1);

const empty = sourceTurn();
empty.sources.complete([]);
empty.unit.advanceTo(3000);
assert.equal(empty.footer.textContent, "");
assert.equal(empty.footer.innerHTML, "");
assert.equal(empty.settled, 1);

const withWarning = sourceTurn();
const warningText = "Không tìm thấy tài liệu học vụ để đối chiếu phần giải thích quy chế.";
const warningResults = new TestElement("div");
const warningResultCard = new TestElement("section");
warningResultCard.textContent = "Kết quả học vụ";
warningResults.append(warningResultCard);
const warningPayload = {
  type: "eduhub.advisor.message",
  schemaVersion: 3,
  sourceWarning: warningText,
} as const;
withWarning.sources.complete([], () => warningResults as unknown as HTMLElement, {
  content: "Giải thích quy chế.",
  payload: warningPayload,
});
withWarning.unit.advanceTo(2999);
assert.equal(warningResults.children.length, 1);
withWarning.unit.advanceTo(3360);
assert.equal(warningResults.firstElementChild, warningResultCard);
assert.equal(warningResults.lastElementChild?.textContent, warningText);
assert.equal(warningResults.lastElementChild?.firstElementChild?.localName, "em");

const historyExtras = new TestElement("div");
const historyProse = new TestElement("div");
withWarning.unit.finish({
  querySelector: (selector: string) => selector === ".extras" ? historyExtras : historyProse,
} as unknown as HTMLElement, { content: "Giải thích đã lưu.", payload: warningPayload });
assert.equal(historyExtras.lastElementChild?.textContent, warningText);
assert.equal(historyExtras.lastElementChild?.firstElementChild?.localName, "em");

const citedAnswer = sourceTurn();
const citedContent = "Theo quy chế [K21].";
citedAnswer.sources.complete(citations, undefined, { content: citedContent });
citedAnswer.unit.advanceTo(3260);
const liveCitationList = citedAnswer.footer.lastElementChild;
assert.ok(liveCitationList);
assert.doesNotMatch(liveCitationList.innerHTML, /\[K21\]/);

const savedCitationExtras = new TestElement("div");
const savedCitationProse = new TestElement("div");
citedAnswer.unit.finish({
  querySelector: (selector: string) => selector === ".extras" ? savedCitationExtras : savedCitationProse,
} as unknown as HTMLElement, { content: citedContent, citations });
const savedCitationList = savedCitationExtras.lastElementChild;
assert.ok(savedCitationList);
assert.equal(savedCitationList.className, "advisor-source-list");
assert.match(liveCitationList.className, /\badvisor-source-list\b/);
assert.equal(savedCitationList.innerHTML, liveCitationList.innerHTML);
assert.match(savedCitationList.innerHTML, /data-advisor-result-detail=/);
assert.match(savedCitationList.innerHTML, /aria-haspopup="dialog"/);
assert.match(savedCitationList.innerHTML, /<template><p class="advisor-source-excerpt">/);
assert.doesNotMatch(savedCitationList.innerHTML, /popovertarget=|advisor-quick-view/);
assert.match(savedCitationList.innerHTML, /data-advisor-result-detail="Quy chế &lt;học vụ&gt;" data-advisor-result-page="4"/);
assert.match(savedCitationList.innerHTML, /Đoạn trích từ tài liệu/);

function renderCitationExcerpt(content: string, snippet: string, pageNumber: number | null) {
  const turn = sourceTurn();
  turn.sources.complete([{ ...citations[0], snippet, pageNumber }], undefined, { content });
  turn.unit.advanceTo(3260);
  return turn.footer.lastElementChild?.innerHTML ?? "";
}

const pdfSnippet = "15\n\nĐiều 17. Tổ chức đánh giá\nKế hoạch khảo thí.\n"
  + "Điều 18. Xử lý kết quả học tập\n1. Cuối mỗi học kỳ chính, sinh viên\nđược thông báo.\nTrang 16";
const allArticlesExcerpt = renderCitationExcerpt("Tra quy chế học vụ.", pdfSnippet, 16);
assert.match(allArticlesExcerpt, /Điều 17\. Tổ chức đánh giá/);
assert.match(allArticlesExcerpt, /sinh viên được thông báo/);
assert.doesNotMatch(allArticlesExcerpt, /\b15\b|Trang 16|Đoạn trích đầy đủ|<details/);

const citedArticleMarkup = renderCitationExcerpt("Theo Điều 18 của quy chế.", pdfSnippet, 16);
assert.doesNotMatch(citedArticleMarkup, /Điều 17|<details/);
assert.match(citedArticleMarkup, /Điều 18\. Xử lý kết quả học tập/);
const rangeExcerpt = renderCitationExcerpt("Xem Điều 17–18.", pdfSnippet, 16);
assert.match(rangeExcerpt, /Điều 17/);
assert.match(rangeExcerpt, /Điều 18/);

const looseEdges = renderCitationExcerpt(
  "Theo Điều 11.",
  "ọc kỳ mới.\n5. Nội dung kỳ trước.\nĐiều 11. Khối lượng học tập\nQuyết định 1194 · Trang gốc 65–66.\n1. Đăng ký học tập.\n1.\nTrang 2",
  2,
);
assert.doesNotMatch(looseEdges, /ọc kỳ mới|Nội dung kỳ trước|Trang 2|\n1\.<\/p>/);
assert.match(looseEdges, /Trang gốc 65–66/);

const clippedHeadingSnippet = "Ế CỦA BỘ GIÁO DỤC VÀ ĐÀO TẠO\nThông tư 08/2021/TT-BGDĐT\n"
  + "Điều 11. Xử lý kết quả học tập\n1. Nội dung quy định.\n"
  + "Điều 12. Xử lý kết quả theo niên chế\nThông tư 08/2021/TT-BGDĐT · Trang gốc 49–50.\n1.";
const clippedHeadingExcerpt = renderCitationExcerpt("Tra quy chế học vụ.", clippedHeadingSnippet, null);
assert.doesNotMatch(clippedHeadingExcerpt, /Ế CỦA BỘ|Điều 12|Trang gốc 49–50|<details/);
assert.match(clippedHeadingExcerpt, /Thông tư 08\/2021\/TT-BGDĐT/);
assert.match(clippedHeadingExcerpt, /Điều 11\. Xử lý kết quả học tập/);
assert.match(clippedHeadingExcerpt, /1\. Nội dung quy định\./);
assert.match(
  renderCitationExcerpt("Tra quy chế học vụ.", clippedHeadingSnippet.replace(/^Ế/u, "QUY CHẾ"), null),
  /QUY CHẾ CỦA BỘ GIÁO DỤC VÀ ĐÀO TẠO/,
);
const unpagedExcerpt = renderCitationExcerpt("Tra quy chế.", "Điều 11. Quy định\n1. Đăng ký học.", null);
assert.doesNotMatch(unpagedExcerpt, /data-advisor-result-page/);

const invalid = sourceTurn();
invalid.sources.beginVerification();
invalid.sources.receive([
  { sourceTitle: "Dữ liệu sai schema", sourceAvailable: "true" },
]);
invalid.sources.complete(null);
invalid.unit.advanceTo(3260);
assert.equal(
  invalid.footer.textContent,
  "Không thể hiển thị nguồn tham chiếu.",
);
assert.equal(invalid.unit.timerCount, 0);

// Structured results share the same 3s gate; sections reveal in order while status stays visible.
const staged = sourceTurn();
const resultExtras = new TestElement("div");
const resultCard = new TestElement("section");
const resultHeading = new TestElement("h3");
resultHeading.setAttribute("data-advisor-reveal", "");
resultHeading.textContent = "Phân tích tiên quyết";
const resultBody = new TestElement("div");
resultBody.setAttribute("data-advisor-reveal", "");
resultBody.textContent = "Chuỗi môn học";
resultCard.append(resultHeading, resultBody);
resultExtras.append(resultCard);
let prepareCount = 0;
staged.sources.beginVerification();
staged.sources.receive(citations);
staged.unit.advanceTo(1200);
staged.sources.complete(citations, () => {
  prepareCount++;
  return resultExtras as unknown as HTMLElement;
});
staged.unit.advanceTo(2999);
assert.equal(prepareCount, 0, "Do not insert any structured payload before 3s");
staged.unit.advanceTo(3000);
assert.equal(prepareCount, 1);
assert.equal(resultCard.hidden, false);
assert.equal(resultHeading.hidden, true);
assert.equal(resultBody.hidden, true);
staged.unit.advanceTo(3100);
assert.equal(resultHeading.hidden, false);
assert.equal(resultBody.hidden, true);
staged.unit.advanceTo(3559);
assert.equal(resultBody.hidden, false);
assert.equal(staged.settled, 0);
assert.match(staged.footer.textContent, /Đang tổng hợp/);
staged.unit.advanceTo(3560);
assert.equal(staged.footer.textContent, "");
assert.equal(staged.settled, 1);
assert.equal(staged.unit.timerCount, 0);

const cancelledReveal = sourceTurn();
cancelledReveal.sources.complete(citations);
cancelledReveal.unit.advanceTo(3000);
cancelledReveal.sources.cancel();
cancelledReveal.unit.advanceTo(5000);
assert.equal(cancelledReveal.footer.children.length, 0);
assert.equal(cancelledReveal.settled, 1);
assert.equal(cancelledReveal.unit.timerCount, 0);

// Scrolling up a few pixels pauses follow immediately, including between streamed chunks.
const scrollUnit = setup();
scrollUnit.activity.complete("");
const viewport = new TestElement("div");
const scrollButton = new TestElement("button");
const scrolling = scrollUnit.createScroll(viewport, scrollButton);
scrolling.follow();
assert.equal(viewport.scrollTop, 800);
assert.equal(scrollButton.hidden, true);
viewport.listeners.get("wheel")?.({ deltaY: -10, ctrlKey: false });
viewport.scrollTop = 790;
viewport.listeners.get("scroll")?.();
scrolling.setStreaming(true);
viewport.scrollHeight += 200;
scrolling.scroll();
assert.equal(viewport.scrollTop, 790);
assert.equal(scrollButton.hidden, false);
assert.equal(scrollButton.getAttribute("data-streaming"), "true");
scrolling.setStreaming(false);
assert.equal(scrollButton.hidden, false, "The down-arrow remains after generation finishes");
assert.equal(scrollButton.getAttribute("data-streaming"), "false");
scrollButton.listeners.get("click")?.();
assert.equal(viewport.scrollTop, 1000);
assert.equal(scrollButton.hidden, true);
viewport.scrollHeight += 100;
scrolling.scroll();
assert.equal(viewport.scrollTop, 1100, "Click resumes following the next streamed chunks");
viewport.scrollHeight = 700;
viewport.scrollTop = 500;
viewport.listeners.get("scroll")?.();
viewport.scrollHeight += 100;
scrolling.scroll();
assert.equal(viewport.scrollTop, 600, "A shrinking tool panel must not accidentally pause follow");
viewport.listeners.get("touchstart")?.({ touches: [{ clientY: 100 }] });
viewport.listeners.get("touchmove")?.({ touches: [{ clientY: 140 }] });
viewport.scrollTop = 590;
viewport.scrollHeight += 60;
scrolling.scroll();
assert.equal(viewport.scrollTop, 590, "An upward swipe near the end pauses following");

viewport.scrollTop = 645;
viewport.listeners.get("scroll")?.();
viewport.scrollHeight += 60;
scrolling.scroll();
assert.equal(viewport.scrollTop, 720, "Scrolling down near the end restores following");
assert.equal(scrollButton.hidden, true);

scrolling.setStreaming(true);
viewport.listeners.get("wheel")?.({ deltaY: -100, ctrlKey: false });
viewport.scrollTop = 620;
viewport.listeners.get("scroll")?.();
viewport.scrollTop = 716;
viewport.scrollHeight += 80;
scrolling.scroll();
assert.equal(viewport.scrollTop, 800, "Following resumes when a token arrives before the downward scroll event");
assert.equal(scrollButton.hidden, true);

// Finishing or interrupting text clears the token indicator independently of source loading.
const streamingStates: boolean[] = [];
const tokenActivity = scrollUnit.createActivity(new TestElement("div"), "token-state", () => {}, (state) => streamingStates.push(state));
tokenActivity.showPreview("Đang trả lời", false);
assert.equal(streamingStates.at(-1), true);
tokenActivity.beginVerification();
assert.equal(streamingStates.at(-1), false);
tokenActivity.complete("Đang trả lời");
assert.equal(scrollUnit.timerCount, 0);

const extras = new TestElement("div");
ordered.finish(
  {
    querySelector: (selector: string) =>
      selector === ".extras" ? extras : null,
  } as unknown as HTMLElement,
  {
    content: "Nội dung đã lưu ở backend.",
    citations,
  },
  { streamedText: activity.streamedText },
);
assert.equal(ordered.container.children[1], intro);
assert.doesNotMatch(extras.innerHTML, /Quy chế/);
assert.match(extras.innerHTML, /data-copy="Mình sẽ kiểm tra 📚!/);

const exam = {
  status: "SOLVED",
  componentScore1: 8,
  componentScore2: 7,
  processScore: 7.3,
  targetGradeLetter: null,
  targetMinimumScore10: null,
  minimumExamScore: null,
  minimumExamScoreTwoDecimals: null,
  achievedCourseScore10: null,
  achievedGradeLetter: null,
  maximumCourseScore10: 9.2,
  maximumGradeLetter: "A",
  gradeScale: null,
  calculatedAt: "2026-12-08T10:30:00",
  message: "Điểm thi tối thiểu từ TP1 và TP2.",
} satisfies MinimumExamScoreResponse;

function renderExam(examScore: MinimumExamScoreResponse, live = false) {
  const result = new TestElement("div");
  const prose = new TestElement("div");
  ordered.finish(
    {
      querySelector: (selector: string) => selector === ".extras" ? result : prose,
    } as unknown as HTMLElement,
    {
      content: examScore.message,
      payload: { type: "eduhub.advisor.message", schemaVersion: 3, examScore },
    },
    live ? { streamedText: examScore.message } : {},
  );
  return result.innerHTML;
}

const gradeThresholds = [
  { targetGradeLetter: "F", targetMinimumScore10: 0, reachable: true, minimumExamScore: 0, minimumExamScoreTwoDecimals: 0 },
  { targetGradeLetter: "A+", targetMinimumScore10: 9.5, reachable: false, minimumExamScore: null, minimumExamScoreTwoDecimals: null },
  { targetGradeLetter: "A", targetMinimumScore10: 8.5, reachable: true, minimumExamScore: 8.943, minimumExamScoreTwoDecimals: 8.95 },
];
const examTable = renderExam({ ...exam, gradeThresholds }, true);
assert.equal(renderExam({ ...exam, gradeThresholds }), examTable);
assert.match(examTable, /<small>Điểm quá trình<\/small><strong>7\.30<\/strong>/);
assert.match(examTable, /<td>A\+<\/td><td>9\.50<\/td><td>Chưa thể đạt kể cả khi thi 10<\/td><td>—<\/td>/);
assert.match(examTable, /<td>A<\/td><td>8\.50<\/td><td>8\.943<\/td><td>8\.95<\/td>/);
assert.match(examTable, /<td>F<\/td><td>0\.00<\/td><td>0\.00<\/td><td>0\.00<\/td>/);
assert.deepEqual(
  Array.from(examTable.matchAll(/<tr data-advisor-reveal><td>([^<]*)/g), ([, grade]) => grade),
  ["A+", "A", "F"],
);
assert.equal(gradeThresholds[0].targetGradeLetter, "F");

const singleExam = {
  ...exam,
  subjectName: "Toán <rời rạc>",
  targetGradeLetter: "A",
  targetMinimumScore10: 8.5,
  minimumExamScore: 8.943,
  minimumExamScoreTwoDecimals: 8.95,
  achievedCourseScore10: 8.5,
  achievedGradeLetter: "A",
};
const singleExamMarkup = renderExam(singleExam);
assert.equal(renderExam(singleExam, true), singleExamMarkup);
assert.match(singleExamMarkup, /Toán &lt;rời rạc&gt;/);
assert.match(singleExamMarkup, /<small>Thi tối thiểu<\/small><strong>8\.943<\/strong>/);
assert.match(singleExamMarkup, /data-advisor-result-detail="Chi tiết điểm và cách nhập"/);
assert.match(singleExamMarkup, /aria-haspopup="dialog" aria-controls="modal">Chi tiết điểm<\/button><template><div class="advisor-exam-detail-panel">/);
assert.match(singleExamMarkup, /<span>Điểm thi KTHP cần đạt<\/span>/);
assert.match(singleExamMarkup, /<strong>8\.95<\/strong>/);
assert.doesNotMatch(singleExamMarkup, /Khi ô điểm nhận 2 chữ số thập phân/);
assert.match(singleExamMarkup, /Tổng kết khi thi 8\.943/);
assert.match(singleExamMarkup, /<span class="advisor-detail-badge">A<\/span>/);
assert.match(singleExamMarkup, /<dt>TP1<\/dt><dd>8\.00<\/dd>/);
assert.match(singleExamMarkup, /<dt>TP2<\/dt><dd>7\.00<\/dd>/);
assert.doesNotMatch(singleExamMarkup, /<table>/);
assert.match(
  renderExam({ ...exam, status: "UNREACHABLE", targetGradeLetter: "A+", targetMinimumScore10: 9.5 }),
  /Tổng kết cao nhất khi thi 10<\/small><strong>9\.20 · A<\/strong>/,
);
assert.match(
  renderExam({ ...exam, status: "NEEDS_CLARIFICATION", maximumCourseScore10: null, message: "Hãy điền đủ điểm TP1 và TP2." }),
  /Hãy điền đủ điểm TP1 và TP2\./,
);

const foundation = { subjectId: 1, subjectCode: "CSDL0004", subjectName: "Cơ sở dữ liệu" };
const web = { subjectId: 2, subjectCode: "LTW0005", subjectName: "Lập trình Web" };
const databaseProject = { subjectId: 3, subjectCode: "DACS0011", subjectName: "Đồ án cơ sở" };
const webService = { subjectId: 4, subjectCode: "PTDVW0033", subjectName: "Phát triển dịch vụ Web" };
const prerequisiteCourse = {
  enrollmentId: null,
  subject: foundation,
  registeredInCurrentSemester: true,
  hasPublishedGrade: false,
  hasPassingResult: false,
  prerequisiteStatus: "SATISFIED",
  prerequisites: [],
  failureAssumptionApplicable: true,
  impactStatus: "BLOCKED",
  directImpacts: [
    { subject: web, path: [foundation, web], status: "BLOCKED" },
    { subject: databaseProject, path: [foundation, databaseProject], status: "BLOCKED" },
  ],
  indirectImpacts: [
    { subject: webService, path: [foundation, web, webService], status: "BLOCKED" },
    { subject: webService, path: [foundation, databaseProject, webService], status: "INSUFFICIENT_DATA" },
  ],
} satisfies PrerequisiteImpactResponse["courses"][number];
const prerequisiteResult = {
  status: "COMPLETED",
  scope: "SEMESTER_OVERVIEW",
  semester: null,
  historyComplete: true,
  graphComplete: true,
  prerequisiteStatus: "SATISFIED",
  impactStatus: "BLOCKED",
  courseReferences: [],
  pendingCourseReferences: [],
  courses: [
    prerequisiteCourse,
    { ...prerequisiteCourse, subject: web, hasPublishedGrade: true, hasPassingResult: true, failureAssumptionApplicable: false },
  ],
  calculatedAt: exam.calculatedAt,
  scopeNotice: null,
  message: "Kết quả tiên quyết.",
} satisfies PrerequisiteImpactResponse;

function renderPrerequisiteDetails(live = false) {
  const extras = new TestElement("div");
  const prose = new TestElement("div");
  ordered.finish(
    { querySelector: (selector: string) => selector === ".extras" ? extras : prose } as unknown as HTMLElement,
    {
      content: prerequisiteResult.message,
      payload: { type: "eduhub.advisor.message", schemaVersion: 3, prerequisiteImpact: prerequisiteResult },
    },
    live ? { streamedText: prerequisiteResult.message } : {},
  );
  return extras.innerHTML;
}
const prerequisiteMarkup = renderPrerequisiteDetails();
assert.equal(renderPrerequisiteDetails(true), prerequisiteMarkup);
assert.equal(prerequisiteMarkup.match(/class="advisor-course-toggle" aria-expanded="true"/g)?.length, 1);
assert.equal(prerequisiteMarkup.match(/class="advisor-course-toggle" aria-expanded="false"/g)?.length, 1);
assert.match(prerequisiteMarkup, /id="advisor-course-panel-1" inert/);
assert.match(prerequisiteMarkup, /2 trực tiếp · 2 gián tiếp/);
const dependencyMarkup = prerequisiteMarkup.split('class="advisor-impact-tree"')[1];
assert.equal(dependencyMarkup.match(/<strong>Cơ sở dữ liệu<\/strong>/g)?.length, 1);
assert.equal(dependencyMarkup.match(/<strong>Phát triển dịch vụ Web<\/strong>/g)?.length, 2);
assert.match(dependencyMarkup, /<strong>Lập trình Web<\/strong>[\s\S]+?<ul><li>[\s\S]+?<strong>Phát triển dịch vụ Web<\/strong>/);
assert.match(prerequisiteMarkup, /<span class="status-badge" data-tone="success">Đã đạt<\/span>/);
assert.match(prerequisiteMarkup, /Đã có kết quả đạt; không áp dụng giả định trượt/);

const bridgeUnit = setup();
bridgeUnit.activity.complete("");
const bridge = bridgeUnit.createBridge();
const shortRequest = bridge.start("sessions", { page: 0 });
const stream = bridge.start("stream", {
  clientRequestId: "11111111-2222-4333-8444-555555555555",
  message: "Tính điểm thi",
});
const receivedComment: string[] = [];
const analysis = bridge.start("analyzeStream", { snapshotRef: "snapshot", assumptions: [] }, (frame) => {
  if (frame.event === "simulation.delta") receivedComment.push(frame.data.text);
});
const shortTimeout = assert.rejects(shortRequest.promise, /hết thời gian chờ/);
const streamTimeout = assert.rejects(stream.promise, /Máy chủ chưa trả lời/);
const analysisTimeout = assert.rejects(analysis.promise, /hết thời gian chờ/);

bridgeUnit.advanceTo(20_000);
await shortTimeout;
assert.equal(bridgeUnit.timerCount, 2);
bridgeUnit.advanceTo(600_000);
assert.equal(bridgeUnit.timerCount, 2);
bridgeUnit.respond({
  id: "2",
  frame: {
    event: "agent.started",
    data: {
      requestId: "11111111-2222-4333-8444-000000000000",
      sessionId: null,
      sequence: 1,
      data: { clientRequestId: "11111111-2222-4333-8444-555555555555" },
    },
  },
});
bridgeUnit.advanceTo(690_000);
bridgeUnit.respond({
  id: "2",
  frame: {
    event: "agent.heartbeat",
    data: {
      requestId: "11111111-2222-4333-8444-000000000000",
      sessionId: null,
      sequence: 2,
      data: {},
    },
  },
});
bridgeUnit.advanceTo(784_999);
assert.equal(bridgeUnit.timerCount, 2);
bridgeUnit.advanceTo(785_000);
await streamTimeout;
bridgeUnit.advanceTo(900_000);
assert.equal(bridgeUnit.timerCount, 1);
bridgeUnit.respond({ id: "3", frame: { event: "simulation.delta", data: { text: " Nhận xét " } } });
assert.deepEqual(receivedComment, [" Nhận xét "]);
bridgeUnit.advanceTo(905_000);
await analysisTimeout;
assert.equal(bridgeUnit.timerCount, 0);
assert.deepEqual(
  bridgeUnit.sentMessages
    .filter((message) => message.type === "eduhub:advisor-abort" && message.timeout)
    .map(({ id }) => id),
  ["1", "2", "3"],
);

console.log(
  "PASS: Advisor streaming, exam grade thresholds, timeouts, tool lifecycle and scroll follow",
);
