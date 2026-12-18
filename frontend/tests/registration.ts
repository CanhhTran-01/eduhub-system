import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RegistrationPageContent } from "../src/pages/live/StudentRegistration";
import {
  buildRegistrationCalendar,
  buildRegistrationScheduleDraft,
} from "../src/pages/live/registrationScheduleDraft";
import type { StudentRegistrationPageResponse } from "../src/services/api/backendContract";
import {
  closedRegistrationPeriod,
  newRegistrationPeriod,
  registrationScheduleOptions,
} from "./registration-fixtures";

function renderRegistration(data: StudentRegistrationPageResponse) {
  return renderToStaticMarkup(
    createElement(RegistrationPageContent, {
      data,
      canChange: data.status === "OPEN",
      change: async () => {},
    }),
  );
}

for (const status of ["PREVIEW", "OPEN"] as const) {
  const html = renderRegistration({ ...newRegistrationPeriod, status });
  assert.ok(html.includes(newRegistrationPeriod.semester!.semesterName));
  assert.ok(html.includes(newRegistrationPeriod.warnings[0]));
  assert.ok(!html.includes(newRegistrationPeriod.warnings[1]));
  assert.match(html, /Chưa có lớp phù hợp với bạn trong đợt này/);
}

const closed = renderRegistration(closedRegistrationPeriod);
assert.match(closed, /Đợt đăng ký đã đóng/);
assert.match(closed, /Đã đăng ký/);
assert.match(closed, /Lớp CS201\.01/);
assert.match(closed, /Giảng viên: Nguyễn Minh Anh/);
assert.match(closed, /Giảng viên: —/);
assert.doesNotMatch(closed, /Chọn môn|Hủy lớp|Xếp lịch theo ý thích|Lịch học/);

const noPeriod = renderRegistration({
  ...newRegistrationPeriod,
  status: "NO_PERIOD",
  semester: null,
  registeredCredits: null,
  minimumCredits: null,
  maximumCredits: null,
  warnings: [],
});
assert.match(noPeriod, /Chưa có đợt đăng ký học phần mới/);
assert.doesNotMatch(noPeriod, /Chưa có lớp phù hợp/);
console.log(
  "PASS: latest registration period without classes, closed registration history and no period",
);

const draft = (classIds: number[]) =>
  buildRegistrationScheduleDraft(
    registrationScheduleOptions,
    new Set(classIds),
  );
assert.equal(draft([]).credits, 0);
assert.deepEqual(draft([41]).warnings, ["Chưa đạt mức tối thiểu 4 tín chỉ."]);
assert.equal(draft([41, 42]).credits, 3);
assert.match(draft([41, 42]).warnings.join("\n"), /nhiều lớp/);
assert.match(draft([41, 42]).warnings.join("\n"), /CS201\.02 đã hết chỗ/);
assert.doesNotMatch(draft([41, 42]).warnings.join("\n"), /Trùng lịch/);
assert.match(
  draft([41, 43]).warnings.join("\n"),
  /Trùng lịch: lớp CS201\.01 và CS410\.01/,
);
assert.match(draft([41, 43]).warnings.join("\n"), /Vượt mức tối đa 6/);
assert.doesNotMatch(draft([41, 44]).warnings.join("\n"), /Trùng lịch/);
console.log(
  "PASS: draft schedule counts distinct subjects and checks seats, credits, date and lesson overlap",
);

const calendarFixture = structuredClone(registrationScheduleOptions);
const eveningClass = calendarFixture.advanceSubjects[0].classes[1];
eveningClass.schedules.push({
  ...eveningClass.schedules[0],
  id: 999,
  lessonOrderStart: 10,
  lessonOrderEnd: 12,
});
const { events } = buildRegistrationCalendar(calendarFixture);
assert.deepEqual(
  events
    .filter(({ classId }) => classId === 41)
    .map(({ date, startTime }) => [date, startTime]),
  [
    ["2027-02-01", "07:00"],
    ["2027-02-04", "12:35"],
    ["2027-02-08", "07:00"],
    ["2027-02-15", "07:00"],
  ],
);
assert.deepEqual(
  events
    .filter(({ classId }) => classId === 44)
    .map(({ startTime }) => startTime),
  ["09:30", "15:05"],
);
assert.equal(events.find(({ classId }) => classId === 43)?.startTime, null);
console.log(
  "PASS: calendar places recurring meetings on matching dates and uses the four shift start times",
);
