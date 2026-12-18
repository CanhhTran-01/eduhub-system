import { CalendarClock } from "lucide-react";
import { useId } from "react";
import { displaySemesterDate } from "../../utils/semesterValidation";
import "./semester-create-action.css";

export function SemesterCreateAction({
  availableFrom,
  disabled = false,
  onCreate,
}: {
  availableFrom?: string;
  disabled?: boolean;
  onCreate: () => void;
}) {
  const hintId = useId();

  return (
    <div className="semester-create-action">
      {availableFrom && (
        <span id={hintId} className="semester-create-hint" role="status">
          <CalendarClock size={15} aria-hidden="true" />
          <span>
            Có thể tạo từ{" "}
            <time dateTime={availableFrom}>
              {displaySemesterDate(availableFrom)}
            </time>
          </span>
        </span>
      )}
      <button
        type="button"
        className="btn primary"
        disabled={disabled || !!availableFrom}
        aria-describedby={availableFrom ? hintId : undefined}
        onClick={onCreate}
      >
        Thêm kỳ học
      </button>
    </div>
  );
}
