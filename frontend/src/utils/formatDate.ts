import { validDate } from "./timetable";

const vietnamTimeZone = "Asia/Ho_Chi_Minh";
const vietnamYear = new Intl.DateTimeFormat("en-US", {
  timeZone: vietnamTimeZone,
  year: "numeric",
});
const vietnamDateTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: vietnamTimeZone,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const dateTimePattern =
  /^(\d{4}-\d{2}-\d{2})[T ]((?:[01]\d|2[0-3]):[0-5]\d)(?::[0-5]\d(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;

export function currentVietnamYear(): number {
  return Number(vietnamYear.format());
}

export function formatDate(value: string | null | undefined): string {
  if (!validDate(value)) return "—";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

export function formatDateTime(
  value: string | null | undefined,
  sourceTimeZone: "UTC" | typeof vietnamTimeZone = vietnamTimeZone,
): string {
  const parts = value?.match(dateTimePattern);
  if (!parts) return formatDate(value);

  const [, date, clock, offset] = parts;
  const dateLabel = formatDate(date);
  if (dateLabel === "—") return dateLabel;
  // A timestamp without a zone is local to Vietnam unless it is UTC audit data.
  if (!offset && sourceTimeZone === vietnamTimeZone) {
    return `${dateLabel}, ${clock}`;
  }

  const instant = new Date(`${date}T${clock}${offset ?? "Z"}`);
  return Number.isFinite(instant.getTime())
    ? vietnamDateTime.format(instant)
    : "—";
}
