import type {
  ClassScheduleResponse,
  ID,
  StudentRegistrationScheduleOptionsResponse,
} from "../../services/api/backendContract";
import type { ScheduleEvent } from "../../components/common/ScheduleCalendar";
import {
  addDays,
  monday,
  recurringOverlap,
  scheduleShiftTimes,
  validDate,
} from "../../utils/timetable";

export type DraftCalendarEvent = ScheduleEvent & { classId: ID };

function calendarDates(schedule: ClassScheduleResponse) {
  const first = schedule.startDate ?? schedule.endDate;
  const last = schedule.endDate ?? schedule.startDate;
  if (!validDate(first) || !validDate(last) || first > last) return [];
  if (first === last) return [first];

  const dates: string[] = [];
  const weekday = addDays(monday(first), schedule.dayOfWeek - 2);
  for (
    let date = weekday < first ? addDays(weekday, 7) : weekday;
    date <= last;
    date = addDays(date, 7)
  )
    dates.push(date);
  return dates;
}

export function buildRegistrationCalendar(
  options?: StudentRegistrationScheduleOptionsResponse,
) {
  const events: DraftCalendarEvent[] = [];
  const undatedClasses = new Map<ID, string>();
  for (const subject of [
    ...(options?.neededSubjects ?? []),
    ...(options?.advanceSubjects ?? []),
  ]) {
    for (const item of subject.classes) {
      for (const schedule of item.schedules) {
        const dates = calendarDates(schedule);
        if (!dates.length)
          undatedClasses.set(item.moduleClassId, item.moduleClassCode);
        const start = schedule.lessonOrderStart;
        const end = schedule.lessonOrderEnd;
        const startTime =
          schedule.startTime ?? scheduleShiftTimes(start, end)?.startTime ?? null;
        for (const date of dates) {
          events.push({
            key: `${item.moduleClassId}:${schedule.id}:${date}`,
            classId: item.moduleClassId,
            date,
            subjectKey: item.moduleClassId,
            subject: subject.subjectName,
            classCode: item.moduleClassCode,
            start,
            end,
            startTime,
            endTime: schedule.endTime,
            room: schedule.roomCode,
          });
        }
      }
    }
  }
  events.sort((a, b) => a.date.localeCompare(b.date));
  return { events, undatedClasses };
}

export function buildRegistrationScheduleDraft(
  options: StudentRegistrationScheduleOptionsResponse,
  selectedIds: ReadonlySet<ID>,
) {
  const selected = [
    ...options.neededSubjects,
    ...options.advanceSubjects,
  ].flatMap((subject) =>
    subject.classes
      .filter(({ moduleClassId }) => selectedIds.has(moduleClassId))
      .map((item) => ({ subject, item })),
  );
  const warnings: string[] = [];
  const bySubject = new Map<ID, typeof selected>();
  for (const selection of selected) {
    const { subject, item } = selection;
    const group = bySubject.get(subject.subjectId) ?? [];
    group.push(selection);
    bySubject.set(subject.subjectId, group);
    if (item.remainingSeats <= 0)
      warnings.push(`Lớp ${item.moduleClassCode} đã hết chỗ.`);
  }

  let credits = 0;
  for (const group of bySubject.values()) {
    const { subject } = group[0];
    credits += subject.credits;
    if (group.length > 1) {
      const classCodes = group
        .map(({ item }) => item.moduleClassCode)
        .join(", ");
      warnings.push(
        `Đã chọn nhiều lớp của môn ${subject.subjectName}: ${classCodes}.`,
      );
    }
  }

  selected.forEach(({ item: left }, index) => {
    for (const { item: right } of selected.slice(index + 1)) {
      if (
        left.schedules.some((a) =>
          right.schedules.some((b) => recurringOverlap(a, b)),
        )
      ) {
        warnings.push(
          `Trùng lịch: lớp ${left.moduleClassCode} và ${right.moduleClassCode}.`,
        );
      }
    }
  });

  const { minimumCredits, maximumCredits } = options;
  if (minimumCredits != null && credits < minimumCredits)
    warnings.push(`Chưa đạt mức tối thiểu ${minimumCredits} tín chỉ.`);
  if (maximumCredits != null && credits > maximumCredits)
    warnings.push(`Vượt mức tối đa ${maximumCredits} tín chỉ.`);

  return { credits, warnings };
}
