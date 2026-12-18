export function canEnterScores(status: string) {
  return status === "CLOSED" || status === "COMPLETED";
}

export function checkGradeFile(input: HTMLInputElement) {
  const file = input.files?.[0];
  const message =
    !file?.size
      ? "Hãy chọn tệp mẫu Excel có dữ liệu."
      : !/\.xlsx$/i.test(file.name)
        ? "Hãy chọn tệp .xlsx theo mẫu của lớp."
        : file.size > 5 * 1024 * 1024
          ? "Tệp nhập điểm không được vượt quá 5 MB."
          : "";
  input.setCustomValidity(message);
  return input.reportValidity();
}
