import assert from "node:assert/strict";
import { buildScheduleIcs } from "../src/utils/exportSchedule";

const timestamp = new Date("2026-12-09T04:05:06Z");
const subject =
  "Lập trình, hệ thống; Lịch\\học\nMạng " + "Nâng cao 🎓 ".repeat(9);
const first = {
  key: 15,
  classCode: "MC_001",
  subject,
  date: "2026-12-09",
  start: 1,
  end: 3,
  startTime: "07:30:15",
  endTime: "09:00",
  room: "P. 201, tòa A",
  lecturer: "Nguyễn Thị Hà",
};
const calendar = buildScheduleIcs(
  [
    first,
    { ...first, date: "2026-12-16", startTime: null, endTime: null },
    { ...first, key: 16, start: 2, end: 4, startTime: null, endTime: null },
    { ...first, date: "2026-02-30" },
  ],
  "api.eduhub.test",
  timestamp,
);

assert.ok(calendar.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"));
assert.ok(calendar.endsWith("END:VCALENDAR\r\n"));
assert.doesNotMatch(calendar.replaceAll("\r\n", ""), /[\r\n]/);
const physicalLines = calendar.split("\r\n");
assert.ok(physicalLines.some((line) => line.startsWith(" ")));
assert.ok(physicalLines.every((line) => Buffer.byteLength(line, "utf8") <= 75));

const unfolded = calendar.replaceAll("\r\n ", "");
const events = unfolded.match(/BEGIN:VEVENT\r\n[\s\S]*?END:VEVENT\r\n/g);
assert.ok(events);
assert.equal(events.length, 3);
assert.ok(events[0].includes("DTSTAMP:20261209T040506Z\r\n"));
assert.ok(
  events[0].includes("DTSTART:20261209T003015Z\r\nDTEND:20261209T020000Z\r\n"),
);
assert.ok(
  events[0].includes(
    "SUMMARY:Lập trình\\, hệ thống\\; Lịch\\\\học\\nMạng " +
      "Nâng cao 🎓 ".repeat(9) +
      "\r\n",
  ),
);
assert.ok(events[0].includes("LOCATION:P. 201\\, tòa A\r\n"));
assert.ok(
  events[0].includes(
    "DESCRIPTION:Mã lớp: MC_001\\nTiết 1–3\\nGiảng viên: Nguyễn Thị Hà\r\n",
  ),
);
assert.ok(
  events[1].includes("DTSTART:20261216T000000Z\r\nDTEND:20261216T022500Z\r\n"),
);
assert.ok(
  events[2].includes("DTSTART;VALUE=DATE:20261209\r\nTRANSP:TRANSPARENT\r\n"),
);
assert.doesNotMatch(events[2], /DTEND:/);
assert.ok(events[2].includes("Tiết 2–4"));

const eventUid = (ics: string) => ics.match(/^UID:(.+)$/m)?.[1];
assert.ok(eventUid(events[0]));
assert.notEqual(eventUid(events[0]), eventUid(events[1]));
assert.equal(
  eventUid(events[0]),
  eventUid(
    buildScheduleIcs(
      [first],
      "api.eduhub.test",
      new Date("2026-12-10T00:00:00Z"),
    ),
  ),
);
console.log(
  "PASS: iCalendar export preserves event dates, times, identities, and UTF-8",
);
