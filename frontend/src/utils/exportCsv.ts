import { announce } from "./notifications";
import { logFrontendEvent } from "./logger";
import { downloadBlob } from "./downloadBlob";
export function exportCsv(filename: string, rows: (string | number)[][]) {
  try {
    const quote = (value: string | number) => {
      let text = String(value);
      if (/^[=+@-]/.test(text)) text = "'" + text;
      return '"' + text.replaceAll('"', '""') + '"';
    };
    downloadBlob(
      new Blob(
        ["\uFEFF" + rows.map((row) => row.map(quote).join(",")).join("\r\n")],
        { type: "text/csv;charset=utf-8" },
      ),
      filename,
    );
    announce(`Đã tạo tệp ${filename} và bắt đầu tải xuống.`);
  } catch {
    logFrontendEvent("download");
    announce("Hãy kiểm tra trình duyệt và thử xuất lại.", "error", "Không thể xuất tệp CSV");
  }
}
