import { $, advisorMascot, ico, modal, requireElement } from "./dom";
import { closeAdvisorDialog, formatAdvisorScore } from "./feedback";
import "./exam-guide.css";

const instructions = [
  "Nhập điểm TP1 của bạn theo thang 10.",
  "Tiếp theo, nhập điểm TP2 theo thang 10.",
  "Nhập điểm chữ bạn muốn đạt.",
  "Bấm Tạo prompt nhanh để điền câu hỏi vào khung chat.",
];

function formatExamScore(raw: string) {
  const value = raw.trim().replace(",", ".");
  const score = Number(value);
  return /^(?:\d+(?:\.\d{1,3}0*)?|\.\d{1,3}0*)$/.test(value) && score <= 10
    ? formatAdvisorScore(score)
    : null;
}

export function openExamGuide(onConfirm: (question: string) => void) {
  modal(
    "Tính nhanh điểm thi KTHP",
    `<form class="exam-guide" novalidate>
      <div class="exam-guide-hint">
        <div class="exam-guide-progress">
          <strong data-exam-step></strong>
          <button type="button" data-exam-back hidden>${ico("arrowleft")}Quay lại</button>
        </div>
        <p id="examGuideInstruction" aria-live="polite"></p>
      </div>
      <div class="exam-guide-fields">
        <div class="exam-guide-bot" aria-hidden="true">
          ${advisorMascot}<span class="exam-guide-pencil"></span>
        </div>
        <label>
          Điểm TP1
          <input name="tp1" inputmode="decimal" placeholder="Ví dụ 8,5" aria-describedby="examGuideInstruction" autocomplete="off" required autofocus>
        </label>
        <label>
          Điểm TP2
          <input name="tp2" inputmode="decimal" placeholder="Ví dụ 7,5" aria-describedby="examGuideInstruction" autocomplete="off" required disabled>
        </label>
        <label>
          Mục tiêu điểm học phần
          <input name="target" placeholder="Ví dụ A+" aria-describedby="examGuideInstruction" autocomplete="off" autocapitalize="characters" spellcheck="false" required disabled>
        </label>
        <button type="submit" class="btn primary exam-guide-next"></button>
      </div>
    </form>`,
  );

  const dialog = $("#modal");
  const form = requireElement<HTMLFormElement>(dialog, ".exam-guide");
  const fields = [...form.querySelectorAll("input")];
  const scoreFields = fields.slice(0, 2);
  const progress = requireElement(form, "[data-exam-step]");
  const instruction = requireElement(form, "#examGuideInstruction");
  const back = requireElement<HTMLButtonElement>(form, "[data-exam-back]");
  const next = requireElement<HTMLButtonElement>(form, ".exam-guide-next");
  let step = 0;

  function showStep(index: number) {
    step = index;
    form.style.setProperty("--exam-step", String(step));
    progress.textContent = `Bước ${step + 1} / ${instructions.length}`;
    instruction.textContent = instructions[step];
    back.hidden = step === 0;
    fields.forEach((field, position) => (field.disabled = position !== step));
    const reviewing = step === fields.length;
    next.classList.toggle("exam-guide-confirm", reviewing);
    next.innerHTML = reviewing
      ? `${ico("spark")}Tạo prompt nhanh`
      : `Tiếp theo${ico("chevright")}`;
    (fields[step] ?? next).focus();
  }

  back.addEventListener("click", () => showStep(step - 1));
  fields.forEach((field) => {
    field.addEventListener("input", () => field.setCustomValidity(""));
  });
  scoreFields.forEach((field) => {
    field.addEventListener("input", (event) => {
      if (event instanceof InputEvent && event.isComposing) return;
      const value = field.value.replaceAll(",", ".");
      if (field.value === value) return;
      const { selectionStart, selectionEnd, selectionDirection } = field;
      field.value = value;
      field.setSelectionRange(
        selectionStart,
        selectionEnd,
        selectionDirection ?? undefined,
      );
    });
    field.addEventListener("blur", () => {
      const value = formatExamScore(field.value);
      if (value !== null) field.value = value;
    });
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (dialog.hasAttribute("data-closing")) return;

    const field = fields[step];
    if (field) {
      const isScore = scoreFields.includes(field);
      const value = isScore
        ? formatExamScore(field.value)
        : field.value.trim().toUpperCase();
      const invalid =
        value === null || (!isScore && !/^(?:[A-D]\+?|F|A\+A)$/.test(value));
      const error = isScore
        ? "Nhập điểm từ 0 đến 10, tối đa 3 chữ số thập phân có nghĩa."
        : "Nhập điểm chữ hợp lệ, ví dụ A, A+ hoặc B+.";
      field.setCustomValidity(invalid ? error : "");
      if (invalid) {
        field.reportValidity();
        return;
      }
      field.value = value;
      showStep(step + 1);
      return;
    }

    const [tp1, tp2, target] = fields.map((input) => input.value);
    const question = `Điểm TP1 là ${tp1}, điểm TP2 là ${tp2}, như vậy tôi cần thi bao nhiêu điểm để đạt ${target}`;
    closeAdvisorDialog(dialog, () => onConfirm(question));
  });

  showStep(0);
}
