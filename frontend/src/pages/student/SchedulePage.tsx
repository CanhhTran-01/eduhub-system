import { Download } from "lucide-react";
import { Card, Notice, StatusBadge } from "../../components/common";
import {
  formatScheduleDate,
  ScheduleCalendar,
  useScheduleCalendar,
} from "../../components/common/ScheduleCalendar";
import { brandName } from "../../config/branding";
import { useAcademic } from "../../context/AcademicContext";
import { useDemoData } from "../../context/DemoDataContext";
import { useManagement } from "../../context/ManagementContext";
import { useUI } from "../../context/UIContext";
import type { Course } from "../../types/course";
import { scheduleEntries } from "../../utils/classSchedules";
import { exportScheduleIcs } from "../../utils/exportSchedule";
import { addDays, monday, validDate } from "../../utils/timetable";

export default function SchedulePage() {
  const { selected } = useDemoData();
  const { classMeta } = useAcademic();
  const { semester } = useManagement();
  const changed = selected.filter(
    (course) => classMeta[course.dto.id]?.changedAt,
  );
  const { startDate, endDate } = semester;
  return (
    <>
      {!!changed.length && (
        <p className="notice">
          Lịch đã được cập nhật: {changed.map((course) => course.id).join(", ")}
          . Vui lòng kiểm tra lại buổi học.
        </p>
      )}
      <div className="page-title">
        <div>
          <h1>Thời khóa biểu</h1>
          <p>{semester.semesterName}</p>
        </div>
      </div>
      <Card>
        {validDate(startDate) && validDate(endDate) && startDate <= endDate ? (
          <StudentCalendar
            key={semester.id}
            term={{ startDate, endDate }}
            courses={selected}
          />
        ) : (
          <p className="schedule-status">Kỳ học chưa có khoảng ngày áp dụng.</p>
        )}
        <Notice>Lịch học được cập nhật theo các lớp đã đăng ký.</Notice>
      </Card>
    </>
  );
}

function StudentCalendar({
  term,
  courses,
}: {
  term: { startDate: string; endDate: string };
  courses: Course[];
}) {
  const { setDialog } = useUI();
  const calendar = useScheduleCalendar(term);
  const first =
    calendar.start < term.startDate ? term.startDate : calendar.start;
  const last = calendar.end > term.endDate ? term.endDate : calendar.end;
  const entries: (ReturnType<typeof scheduleEntries>[number] & { date: string })[] = [];
  for (let week = monday(first); week <= last; week = addDays(week, 7)) {
    for (const entry of scheduleEntries(courses, week)) {
      const date = addDays(week, entry.day - 2);
      if (date >= first && date <= last) entries.push({ ...entry, date });
    }
  }
  entries.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const events = entries.map((entry) => ({
    key: entry.scheduleId,
    date: entry.date,
    subjectKey: entry.dto.subjectCode,
    subject: entry.name,
    classCode: entry.id,
    start: entry.start,
    end: entry.end,
    room: entry.room,
    lecturer: entry.teacher,
  }));

  return (
    <>
      <div className="schedule-term">
        <div className="schedule-term-dates">
          <span>
            {formatScheduleDate(term.startDate)} –{" "}
            {formatScheduleDate(term.endDate)}
          </span>
          {calendar.hasToday && (
            <StatusBadge status="ONGOING" />
          )}
        </div>
        <button
          className="btn schedule-term-export"
          type="button"
          disabled={!events.length}
          onClick={() =>
            exportScheduleIcs(`${brandName}-thoi-khoa-bieu.ics`, events, "demo")
          }
        >
          <Download size={16} /> Xuất lịch (.ics)
        </button>
      </div>
      <ScheduleCalendar
        calendar={calendar}
        events={events}
        onSelect={(event) =>
          setDialog({
            title: event.subject,
            body: `${event.classCode}\n${formatScheduleDate(event.date)}, tiết ${event.start}–${event.end}\nGiảng viên: ${event.lecturer}\nPhòng ${event.room}`,
          })
        }
      />
    </>
  );
}
