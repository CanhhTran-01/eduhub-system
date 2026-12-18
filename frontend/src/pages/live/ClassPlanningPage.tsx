import { useAuth } from "../../context/AuthContext";
import { useUI } from "../../context/UIContext";
import { usePersistentState } from "../../hooks/usePersistentState";
import { useVietnamDay } from "../../hooks/useVietnamDay";
import { DataStatus, SemesterPicker, useSemesters } from "./LiveData";
import { TimetablePlanning } from "./TimetablePlanning";
import "./class-planning-page.css";

export function ClassPlanningPage() {
  const terms = useSemesters();
  const semesters = terms?.data;
  const { session } = useAuth();
  const { planningSemesterId, setPlanningSemesterId } = useUI();
  const [lastSemesterId, setLastSemesterId] = usePersistentState<number | null>(
    `eduhub-timetable:${session?.user.id}:semester`,
    null,
  );
  const day = useVietnamDay();
  const selectedTerm =
    semesters?.find((term) => term.id === planningSemesterId) ??
    semesters?.find((term) => term.id === lastSemesterId);

  return (
    <div className="semester-planning-page">
      <header className="page-title semester-planning-scope">
        <div>
          <h1>Xếp lịch học phần</h1>
        </div>
        {!!semesters?.length && (
          <SemesterPicker
            semesters={semesters}
            value={selectedTerm ? String(selectedTerm.id) : ""}
            showLabel={false}
            onChange={(value) => {
              const semesterId = value ? Number(value) : null;
              setPlanningSemesterId(semesterId);
              setLastSemesterId(semesterId);
            }}
          />
        )}
      </header>
      {!semesters ? (
        <DataStatus error={terms?.error} variant="form" rows={2} />
      ) : selectedTerm && session ? (
        <TimetablePlanning
          key={selectedTerm.id}
          semester={selectedTerm}
          day={day}
          userId={session.user.id}
        />
      ) : semesters.length === 0 ? (
        <p className="empty-state">
          Hãy tạo kỳ học ở tab Kỳ học để bắt đầu xếp lịch.
        </p>
      ) : null}
    </div>
  );
}
