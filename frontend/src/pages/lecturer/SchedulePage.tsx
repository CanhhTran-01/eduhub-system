import { useTeaching } from "../../hooks/useTeaching";
import { useManagement } from "../../context/ManagementContext";
import { ManagementHeading } from "../../components/common/ManagementHeading";
import { StatusBadge } from "../../components/common/StatusBadge";
import { exportScheduleIcs } from "../../utils/exportSchedule";
import { formatDate } from "../../utils/formatDate";
import { termWeeks, validDate, weeklyClasses } from "../../utils/timetable";
import "./schedule.css";

export default function SchedulePage() {
  const {
    records,
    liveClasses,
    historical,
    classes: assigned,
    periods,
    teachingTerm,
    teachingSemester,
    changePeriod,
    periodName,
    semesterStatus,
  } = useTeaching();
  const classes = historical
    ? assigned.filter((c) => Number(c.start) > 0)
    : liveClasses.flatMap((c) =>
        c.schedules.map((s) => ({
          id: c.moduleClassCode,
          scheduleId: s.id,
          subject: c.subjectCode,
          day: s.dayOfWeek === 8 ? "Chủ nhật" : `Thứ ${s.dayOfWeek}`,
          start: String(s.lessonOrderStart),
          end: String(s.lessonOrderEnd),
          room: s.roomCode,
          from: s.startDate,
          to: s.endDate,
        })),
      );
  const hasSemesterDates =
    validDate(teachingSemester.startDate) && validDate(teachingSemester.endDate);
  const datedClasses =
    !historical && hasSemesterDates
      ? termWeeks(teachingSemester).flatMap((week) =>
          weeklyClasses(liveClasses, week, teachingSemester),
        )
      : [];

  function downloadCalendar() {
    exportScheduleIcs(
      `lich-giang-day-${teachingTerm}.ics`,
      datedClasses.map(({ c, s, date }) => ({
        key: s.id,
        date,
        classCode: c.moduleClassCode,
        subject: c.subjectName,
        start: s.lessonOrderStart!,
        end: s.lessonOrderEnd!,
        room: s.roomCode,
        lecturer: c.lecturerName,
      })),
      "demo",
    );
  }

  return (
    <>
      <ManagementHeading
        title="Lịch giảng dạy"
        description={
          periodName +
          (classes.length && !datedClasses.length
            ? " · Chưa có ngày buổi học để xuất lịch."
            : " · Lịch giảng dạy theo khoảng ngày áp dụng")
        }
      >
        <button
          className="btn"
          type="button"
          disabled={!datedClasses.length}
          onClick={downloadCalendar}
        >
          Xuất lịch (.ics)
        </button>
      </ManagementHeading>
      <section className="card management-toolbar">
        <label>
          Kỳ học
          <select
            value={teachingTerm}
            onChange={(e) => changePeriod(e.target.value)}
          >
            {periods.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        {semesterStatus && <StatusBadge status={semesterStatus} />}
      </section>
      <section className="card">
        <div className="teaching-calendar">
          {[
            "Thứ 2",
            "Thứ 3",
            "Thứ 4",
            "Thứ 5",
            "Thứ 6",
            "Thứ 7",
            "Chủ nhật",
          ].map((day) => (
            <div key={day}>
              <h2>{day}</h2>
              {classes
                .filter((c) => c.day === day)
                .map((c) => (
                  <article
                    key={
                      c.id +
                      c.day +
                      c.start +
                      c.room +
                      ("from" in c ? c.from : "")
                    }
                  >
                    <b>
                      {records.subjects.find((s) => s.id === c.subject)?.name}
                    </b>
                    <p>{c.id}</p>
                    <small>
                      Tiết {c.start}–{c.end}
                    </small>
                    <small>Phòng {c.room}</small>
                    <small>
                      {"from" in c && c.from && c.to
                        ? `${formatDate(c.from)} – ${formatDate(c.to)}`
                        : "Chưa có khoảng ngày áp dụng"}
                    </small>
                  </article>
                ))}
              {!classes.some((c) => c.day === day) && (
                <p className="no-lesson">Không có lịch dạy</p>
              )}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
