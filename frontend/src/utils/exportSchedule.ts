import { downloadBlob } from "./downloadBlob";
import { logFrontendEvent } from "./logger";
import { announce } from "./notifications";
import { scheduleShiftTimes, validDate } from "./timetable";

type ScheduleExportEvent = {
  key: string | number;
  date: string;
  classCode: string;
  subject: string;
  start: number;
  end: number;
  startTime?: string | null;
  endTime?: string | null;
  room: string;
  lecturer?: string | null;
  details?: string;
};

const encoder = new TextEncoder();

function escapeText(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replaceAll("\\", "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,");
}

function foldLine(line: string) {
  if (encoder.encode(line).length <= 75) return line;
  let folded = "";
  let length = 0;
  for (const character of line) {
    const bytes = encoder.encode(character).length;
    if (length + bytes > 75) {
      folded += "\r\n ";
      length = 1;
    }
    folded += character;
    length += bytes;
  }
  return folded;
}

function utcTimestamp(date: Date) {
  return date.toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z";
}

function vietnamTime(date: string, time?: string | null) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d+)?)?$/.exec(
    time ?? "",
  );
  if (!match) return undefined;
  const [, hours, minutes, seconds = "00"] = match;
  return utcTimestamp(new Date(`${date}T${hours}:${minutes}:${seconds}+07:00`));
}

export function buildScheduleIcs(
  events: readonly ScheduleExportEvent[],
  namespace: string,
  now = new Date(),
) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//EduHub//Thoi khoa bieu//VI",
  ];
  const stamp = utcTimestamp(now);
  for (const event of events) {
    if (!validDate(event.date)) continue;

    const shift = scheduleShiftTimes(event.start, event.end);
    const start = vietnamTime(event.date, event.startTime ?? shift?.startTime);
    const end = vietnamTime(event.date, event.endTime ?? shift?.endTime);
    const uid = `${encodeURIComponent(event.classCode)}/${encodeURIComponent(String(event.key))}/${event.date}@${namespace}`;
    const description = [
      `Mã lớp: ${event.classCode}`,
      `Tiết ${event.start}–${event.end}`,
      event.lecturer && `Giảng viên: ${event.lecturer}`,
      event.details,
    ]
      .filter(Boolean)
      .join("\n");

    lines.push("BEGIN:VEVENT", `UID:${escapeText(uid)}`, `DTSTAMP:${stamp}`);
    if (start && end && start < end) {
      lines.push(`DTSTART:${start}`, `DTEND:${end}`);
    } else {
      lines.push(
        `DTSTART;VALUE=DATE:${event.date.replaceAll("-", "")}`,
        "TRANSP:TRANSPARENT",
      );
    }
    lines.push(`SUMMARY:${escapeText(event.subject || event.classCode)}`);
    if (event.room) lines.push(`LOCATION:${escapeText(event.room)}`);
    lines.push(`DESCRIPTION:${escapeText(description)}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR", "");
  return lines.map(foldLine).join("\r\n");
}

export function exportScheduleIcs(
  filename: string,
  events: readonly ScheduleExportEvent[],
  source: "api" | "demo",
) {
  try {
    const calendar = buildScheduleIcs(
      events,
      `${source}.${window.location.host}`,
    );
    downloadBlob(
      new Blob([calendar], { type: "text/calendar;charset=utf-8" }),
      filename,
    );
    announce(`Đã tạo tệp ${filename} và bắt đầu tải xuống.`);
  } catch {
    logFrontendEvent("download");
    announce(
      "Hãy kiểm tra trình duyệt và thử xuất lại.",
      "error",
      "Không thể xuất tệp ICS",
    );
  }
}
