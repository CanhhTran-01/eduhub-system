import { Download } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Card, StatusBadge } from "../../components/common";
import {
  formatScheduleDate,
  ScheduleCalendar,
  useScheduleCalendar,
} from "../../components/common/ScheduleCalendar";
import type {
  SemesterResponse,
  WeeklyTimetableResponse,
} from "../../services/api/backendContract";
import { exportScheduleIcs } from "../../utils/exportSchedule";
import { addDays, monday } from "../../utils/timetable";
import { useLiveRequest } from "./client";
import {
  DataStatus,
  SemesterPicker,
  useLiveData,
  useSemesters,
} from "./LiveData";

const operations = {
  student: "studentWeekly",
  lecturer: "lecturerWeekly",
  semester: "semesterWeekly",
} as const;

type TimetableKind = keyof typeof operations;

export function WeeklyPage({ kind }: { kind: TimetableKind }) {
  const terms = useSemesters();
  const [selected, setSelected] = useState<string>();
  const [moduleClassCode, setModuleClassCode] = useState("");
  const semester =
    selected ??
    String(
      terms?.data?.find((s) => s.status === "ONGOING")?.id ??
        terms?.data?.[0]?.id ??
        "",
    );
  const term = terms?.data?.find((s) => String(s.id) === semester);

  return (
    <Card>
      {term && terms?.data ? (
        <LiveCalendar
          key={`${term.id}-${kind}`}
          term={term}
          semesters={terms.data}
          onSemesterChange={(value) => {
            setSelected(value);
            setModuleClassCode("");
          }}
          kind={kind}
          moduleClassCode={moduleClassCode}
          onModuleClassCodeChange={setModuleClassCode}
        />
      ) : terms?.data ? (
        <p className="schedule-status">Chưa có kỳ học.</p>
      ) : (
        <DataStatus error={terms?.error} variant="form" rows={2} />
      )}
    </Card>
  );
}

function LiveCalendar({
  term,
  semesters,
  onSemesterChange,
  kind,
  moduleClassCode,
  onModuleClassCodeChange,
}: {
  term: SemesterResponse;
  semesters: SemesterResponse[];
  onSemesterChange: (value: string) => void;
  kind: TimetableKind;
  moduleClassCode: string;
  onModuleClassCodeChange: (value: string) => void;
}) {
  const request = useLiveRequest();
  const calendar = useScheduleCalendar(term);
  const { start, end, view } = calendar;
  const firstWeek = monday(start < term.startDate ? term.startDate : start);
  const lastWeek = monday(end > term.endDate ? term.endDate : end);
  const operation = operations[kind];
  const enteredClassCode = moduleClassCode.trim();
  const [classCode, setClassCode] = useState(enteredClassCode);
  useEffect(() => {
    if (kind !== "semester") return;
    const timer = window.setTimeout(() => setClassCode(enteredClassCode), 350);
    return () => window.clearTimeout(timer);
  }, [kind, enteredClassCode]);
  const shouldLoad = kind !== "semester" || (classCode === enteredClassCode && !!classCode);
  const load = useCallback(() => {
    const weeks: Promise<WeeklyTimetableResponse>[] = [];
    for (let week = firstWeek; week <= lastWeek; week = addDays(week, 7)) {
      weeks.push(
        request<WeeklyTimetableResponse>(
          operation,
          term.id,
          undefined,
          new URLSearchParams({
            weekStartDate: week,
            ...(kind === "semester" ? { moduleClassCode: classCode } : {}),
          }),
        ),
      );
    }
    return Promise.all(weeks);
  }, [request, operation, kind, classCode, term.id, firstWeek, lastWeek]);
  const result = useLiveData(shouldLoad ? load : undefined);

  const sessions =
    result?.data
      ?.flatMap((week) => week.sessions)
      .filter((session) => session.date >= start && session.date <= end) ?? [];
  const unscheduled = result?.data?.[0]?.unscheduledClasses ?? [];
  const events = sessions.map((session) => ({
    key: session.scheduleId,
    date: session.date,
    subjectKey: session.subjectId,
    subject:
      session.subjectName || session.subjectCode || session.moduleClassCode,
    classCode: session.moduleClassCode,
    start: session.lessonOrderStart,
    end: session.lessonOrderEnd,
    startTime: session.startTime,
    endTime: session.endTime,
    room: session.roomCode,
    lecturer: session.lecturerName,
  }));

  function downloadCalendar() {
    const filePeriod = view === "month" ? start.slice(0, 7) : start;
    const fileView = { month: "thang", week: "tuan", day: "ngay" }[view];
    exportScheduleIcs(`lich-${fileView}-${filePeriod}.ics`, events, "api");
  }

  const classLookup = kind === "semester";
  const termLabel = (
    <span className="schedule-term-label">
      <span>Kỳ học</span>
      <span className="schedule-term-dates">
        <span>
          {formatScheduleDate(term.startDate)} – {formatScheduleDate(term.endDate)}
        </span>
        {(kind === "lecturer" || term.status === "ONGOING") && (
          <StatusBadge status={term.status} />
        )}
      </span>
    </span>
  );

  return (
    <>
      <div
        className={`schedule-term schedule-term--inline-label${
          classLookup ? " schedule-term--class-lookup" : ""
        }`}
      >
        <SemesterPicker
          semesters={semesters}
          value={String(term.id)}
          onChange={onSemesterChange}
          labelContent={termLabel}
        />
        {classLookup && (
          <label>
            Mã lớp học phần
            <input
              value={moduleClassCode}
              placeholder="Nhập mã để xem thời khóa biểu..."
              onChange={(event) => onModuleClassCodeChange(event.target.value)}
            />
          </label>
        )}
        <button
          className="btn schedule-term-export"
          type="button"
          disabled={!events.length}
          onClick={downloadCalendar}
        >
          <Download size={16} /> Xuất lịch (.ics)
        </button>
      </div>
      <ScheduleCalendar
        calendar={calendar}
        loading={shouldLoad && !result?.data && !result?.error}
        events={events}
        status={
          kind === "semester" && !enteredClassCode ? (
            <p className="schedule-status">
              Nhập mã lớp để xem lịch của lớp đó.
            </p>
          ) : result?.data ? undefined : (
            <DataStatus error={result?.error} />
          )
        }
      />
      {!!unscheduled.length && (
        <p>
          <StatusBadge status="UNSCHEDULED" />{" "}
          {unscheduled.map((item) => item.moduleClassCode).join(", ")}
        </p>
      )}
    </>
  );
}
