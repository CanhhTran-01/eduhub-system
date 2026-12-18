import { useCallback, useMemo, useState, type ReactNode } from "react";
import { PortalDialog } from "../../components/common/PortalDialog";
import {
  ScheduleCalendar,
  useScheduleCalendar,
} from "../../components/common/ScheduleCalendar";
import type {
  ID,
  RegistrationSemesterResponse,
  ScheduleOptionSubjectResponse,
  StudentRegistrationScheduleOptionsResponse,
} from "../../services/api/backendContract";
import { useLiveRequest } from "./client";
import { DataStatus, useLiveData } from "./LiveData";
import { RegistrationSeatCount } from "./RegistrationSeatCount";
import {
  buildRegistrationCalendar,
  buildRegistrationScheduleDraft,
} from "./registrationScheduleDraft";
import "./registration-schedule.css";

function DraftSubjectGroup({
  label,
  subjects,
  selectedIds,
  onToggle,
}: {
  label: string;
  subjects: ScheduleOptionSubjectResponse[];
  selectedIds: ReadonlySet<ID>;
  onToggle: (classId: ID) => void;
}) {
  return (
    <fieldset className="registration-plan-group">
      <legend>{label}</legend>
      {!subjects.length && (
        <p className="registration-muted">Không có môn phù hợp.</p>
      )}
      {subjects.map((subject) => (
        <div key={subject.subjectId} className="registration-plan-subject">
          <p>
            <strong>{subject.subjectCode}</strong> · {subject.subjectName} (
            {subject.credits} TC)
          </p>
          <div className="registration-plan-class-list">
            {subject.classes.map((item) => (
              <label
                key={item.moduleClassId}
                className="registration-plan-class"
              >
                <input
                  type="checkbox"
                  checked={selectedIds.has(item.moduleClassId)}
                  onChange={() => onToggle(item.moduleClassId)}
                />
                <span>
                  <strong>{item.moduleClassCode}</strong>
                  <RegistrationSeatCount remainingSeats={item.remainingSeats} />
                </span>
              </label>
            ))}
          </div>
        </div>
      ))}
    </fieldset>
  );
}

function RegistrationScheduleDraft({
  semester,
  data,
  emptyChoices,
}: {
  semester: RegistrationSemesterResponse;
  data?: StudentRegistrationScheduleOptionsResponse;
  emptyChoices: ReactNode;
}) {
  const [selectedIds, setSelectedIds] = useState(() => new Set<ID>());
  const draft = data && buildRegistrationScheduleDraft(data, selectedIds);
  const hasOptions =
    data && (data.neededSubjects.length > 0 || data.advanceSubjects.length > 0);
  const { events, undatedClasses } = useMemo(
    () => buildRegistrationCalendar(data),
    [data],
  );
  const calendar = useScheduleCalendar(
    {
      startDate: events[0]?.date ?? semester.registrationStart,
      endDate: events.at(-1)?.date ?? semester.registrationEnd,
    },
    { limitToTerm: false },
  );
  const warnings = [
    ...(hasOptions ? (draft?.warnings ?? []) : []),
    ...[...undatedClasses]
      .filter(([id]) => selectedIds.has(id))
      .map(([, code]) => `Lớp ${code} có buổi chưa xác định ngày học.`),
  ];

  function toggleClass(classId: ID) {
    if (!selectedIds.has(classId)) {
      const classEvents = events.filter((event) => event.classId === classId);
      if (
        classEvents.length &&
        !classEvents.some(
          ({ date }) => date >= calendar.start && date <= calendar.end,
        )
      ) {
        calendar.setDate(classEvents[0].date);
      }
    }
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(classId)) next.delete(classId);
      else next.add(classId);
      return next;
    });
  }

  return (
    <>
      <div className="registration-plan-toolbar">
        <div className="registration-plan-summary">
          <p>
            <strong>{draft?.credits ?? 0} tín chỉ</strong>{" "}
            <span className="registration-muted">(mỗi môn tính một lần)</span>
          </p>
          <p className="registration-muted">
            Giới hạn: {data?.minimumCredits ?? "—"}–
            {data?.maximumCredits ?? "—"} tín chỉ
          </p>
        </div>
        {hasOptions && (
          <button
            type="button"
            className="btn"
            disabled={!selectedIds.size}
            onClick={() => setSelectedIds(new Set())}
          >
            Xóa kế hoạch
          </button>
        )}
      </div>
      <div className="registration-plan-choices">
        {hasOptions ? (
          <>
            <DraftSubjectGroup
              label="Môn cần học"
              subjects={data.neededSubjects}
              selectedIds={selectedIds}
              onToggle={toggleClass}
            />
            <DraftSubjectGroup
              label="Học vượt"
              subjects={data.advanceSubjects}
              selectedIds={selectedIds}
              onToggle={toggleClass}
            />
          </>
        ) : (
          emptyChoices
        )}
      </div>
      <div className="registration-plan-calendar">
        <ScheduleCalendar
          calendar={calendar}
          events={events.filter((event) => selectedIds.has(event.classId))}
          monthOnly
          showClassCode
        />
      </div>
      {warnings.length > 0 && (
        <ul className="registration-warnings registration-plan-warnings">
          {warnings.map((warning, index) => (
            <li key={index}>{warning}</li>
          ))}
        </ul>
      )}
    </>
  );
}

export function RegistrationScheduleDialog({
  semester,
  onClose,
}: {
  semester: RegistrationSemesterResponse;
  onClose: () => void;
}) {
  const request = useLiveRequest();
  const [revision, setRevision] = useState(0);
  const load = useCallback(
    () =>
      request<StudentRegistrationScheduleOptionsResponse>(
        "registrationScheduleOptions",
      ),
    [request],
  );
  const result = useLiveData(load, revision);
  const data = result?.data;
  let emptyChoices: ReactNode = (
    <p className="registration-muted">
      Chưa có lớp phù hợp để xếp lịch trong kỳ này.
    </p>
  );
  if (!data) {
    emptyChoices = (
      <>
        <DataStatus error={result?.error} />
        {result?.error && (
          <button
            type="button"
            className="btn"
            onClick={() => setRevision((current) => current + 1)}
          >
            Tải lại
          </button>
        )}
      </>
    );
  } else if (data.semesterId == null) {
    emptyChoices = (
      <p className="registration-muted">Chưa có đợt đăng ký học phần mới.</p>
    );
  }
  const draftNote = "Bản nháp không đăng ký học phần.";
  return (
    <PortalDialog
      title="Xếp lịch theo ý thích của bạn"
      subtitle={
        data?.semesterId === semester.semesterId
          ? `${semester.semesterName} · ${draftNote}`
          : draftNote
      }
      className="registration-plan-dialog"
      onClose={onClose}
      wide
    >
      <RegistrationScheduleDraft
        key={data?.semesterId}
        semester={semester}
        data={data}
        emptyChoices={emptyChoices}
      />
    </PortalDialog>
  );
}
