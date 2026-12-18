import { CalendarDays } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Card } from "../../components/common/Card";
import { formatScheduleDate } from "../../components/common/ScheduleCalendar";
import type {
  EnrollmentRegistrationResponse,
  ID,
  RegisterModuleClassRequest,
  RegistrationSemesterResponse,
  RegistrationSubjectResponse,
  StudentRegistrationPageResponse,
} from "../../services/api/backendContract";
import { ApiError } from "../../services/api/httpClient";
import { beginOperation } from "../../utils/notifications";
import { notifyOperationFailure } from "../../utils/operationFeedback";
import { useLiveRequest } from "./client";
import { DataStatus, useLiveData } from "./LiveData";
import { RegistrationScheduleDialog } from "./RegistrationScheduleDialog";
import { RegistrationSeatCount } from "./RegistrationSeatCount";
import "./student-registration.css";

type ChangeEnrollment = (
  action: "register" | "drop",
  id: ID,
  classCode: string,
) => Promise<void>;

function RegistrationOverview({
  data,
  semester,
}: {
  data: StudentRegistrationPageResponse;
  semester: RegistrationSemesterResponse;
}) {
  const { registeredCredits, minimumCredits, maximumCredits, warnings } = data;
  const meetsMinimum =
    registeredCredits != null && minimumCredits != null
      ? registeredCredits >= minimumCredits
      : null;
  const minimumWarning = `Tổng tín chỉ đã đăng ký: ${registeredCredits}; chưa đạt mức tối thiểu ${minimumCredits}.`;
  const overviewWarnings = warnings.filter(
    (warning) => meetsMinimum !== false || warning.trim() !== minimumWarning,
  );
  return (
    <Card className="registration-panel registration-overview">
      <div>
        <h1>Đăng ký học phần</h1>
        <p className="registration-muted">{semester.semesterName}</p>
        <dl className="registration-dates">
          <div>
            <dt>Bắt đầu đăng ký</dt>
            <dd>
              <time dateTime={semester.registrationStart}>
                {formatScheduleDate(semester.registrationStart)}
              </time>
            </dd>
          </div>
          <div>
            <dt>Hạn đăng ký</dt>
            <dd>
              <time dateTime={semester.registrationEnd}>
                {formatScheduleDate(semester.registrationEnd)}
              </time>
            </dd>
          </div>
          <div>
            <dt>Mức cho phép</dt>
            <dd>
              {minimumCredits ?? "—"}–{maximumCredits ?? "—"} tín chỉ
            </dd>
          </div>
        </dl>
        {data.status === "PREVIEW" && (
          <p className="registration-preview">
            Bạn đang xem trước. Lịch học có thể thay đổi ngay trước ngày bắt đầu
            đăng ký, vui lòng chú ý thông báo mới nhất và kiểm tra lại lịch trước
            khi thực hiện đăng ký học phần.
          </p>
        )}
      </div>
      <div>
        <div className="registration-credit-heading">
          <div>
            <p className="registration-muted">Số tín chỉ đã đăng ký</p>
            <p className="registration-credit-count">
              <strong>{registeredCredits ?? "—"}</strong>
              {maximumCredits != null && (
                <span> / tối đa {maximumCredits}</span>
              )}
            </p>
          </div>
          {meetsMinimum !== null && (
            <p className="registration-credit-status" data-met={meetsMinimum}>
              {meetsMinimum ? "Đạt" : "Chưa đạt"} mức tối thiểu {minimumCredits}{" "}
              tín chỉ
            </p>
          )}
        </div>
        {registeredCredits != null &&
          maximumCredits != null &&
          maximumCredits > 0 && (
            <div className="registration-progress">
              <progress
                aria-label="Tiến độ đăng ký tín chỉ"
                aria-valuetext={`${registeredCredits} tín chỉ đã đăng ký, tối đa ${maximumCredits}`}
                value={registeredCredits}
                max={maximumCredits}
              />
              {minimumCredits != null && (
                <span
                  className="registration-progress-minimum"
                  style={{
                    left: `${Math.min(100, (minimumCredits / maximumCredits) * 100)}%`,
                  }}
                  aria-hidden="true"
                />
              )}
            </div>
          )}
        {data.status === "CLOSED" && (
          <p className="registration-preview">Đợt đăng ký đã đóng.</p>
        )}
        {overviewWarnings.length > 0 && (
          <ul className="registration-warnings">
            {overviewWarnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function SubjectSelect({
  label,
  subjects,
  selectedId,
  onSelect,
}: {
  label: string;
  subjects: RegistrationSubjectResponse[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <label>
      {label}
      <select
        value={
          subjects.some((subject) => String(subject.subjectId) === selectedId)
            ? selectedId
            : ""
        }
        onChange={(event) => onSelect(event.target.value)}
        disabled={!subjects.length}
      >
        <option value="">
          {subjects.length ? "Chọn môn…" : "Không có môn phù hợp"}
        </option>
        {subjects.map((subject) => (
          <option key={subject.subjectId} value={subject.subjectId}>
            {subject.subjectCode} · {subject.subjectName} ({subject.credits} TC)
          </option>
        ))}
      </select>
    </label>
  );
}

function SubjectChoices({
  data,
  canChange,
  change,
}: {
  data: StudentRegistrationPageResponse;
  canChange: boolean;
  change: ChangeEnrollment;
}) {
  const [selectedId, setSelectedId] = useState("");
  const subject = [...data.neededSubjects, ...data.advanceSubjects].find(
    (entry) => String(entry.subjectId) === selectedId,
  );

  return (
    <Card title="Chọn môn" className="registration-panel">
      <div className="registration-picks">
        <SubjectSelect
          label="Môn cần học"
          subjects={data.neededSubjects}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
        <SubjectSelect
          label="Học vượt"
          subjects={data.advanceSubjects}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      </div>
      {subject ? (
        <>
          <p className="registration-note registration-subject-summary">
            <strong title={subject.subjectName}>{subject.subjectName}</strong>
            <span>· {subject.credits} tín chỉ</span>
            <span
              className="registration-prerequisite"
              data-met={subject.prerequisitesMet}
            >
              {subject.prerequisitesMet
                ? "Đủ tiên quyết"
                : "Chưa đủ tiên quyết"}
            </span>
          </p>
          {subject.missingPrerequisites.length > 0 && (
            <p className="registration-detail">
              Cần đạt:{" "}
              {subject.missingPrerequisites
                .map((item) => item.subjectName)
                .join(", ")}
              .
            </p>
          )}
          <ul className="registration-class-list">
            {subject.classes.map((item) => {
              const {
                enrollmentId,
                moduleClassId,
                moduleClassCode,
                remainingSeats,
              } = item;
              const enrolled = enrollmentId !== null;
              const full = remainingSeats <= 0;
              let label = "Đăng ký";
              if (enrolled) label = "Hủy đăng ký";
              else if (full) label = "Hết chỗ";
              else if (!subject.prerequisitesMet) label = "Chưa đủ tiên quyết";

              return (
                <li className="registration-class" key={moduleClassId}>
                  <div>
                    <h3>Lớp {moduleClassCode}</h3>
                    <p className="registration-detail">
                      Giảng viên: {item.lecturerName ?? "—"}
                    </p>
                    <p className="registration-class-seats">
                      <RegistrationSeatCount remainingSeats={remainingSeats} />
                    </p>
                  </div>
                  <button
                    type="button"
                    className={enrolled ? "btn" : "btn primary"}
                    disabled={
                      !canChange ||
                      (!enrolled && (full || !subject.prerequisitesMet))
                    }
                    aria-label={`${label} lớp ${moduleClassCode}`}
                    onClick={() => {
                      if (enrollmentId !== null)
                        void change("drop", enrollmentId, moduleClassCode);
                      else
                        void change("register", moduleClassId, moduleClassCode);
                    }}
                  >
                    {label}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="registration-note">
          {data.neededSubjects.length || data.advanceSubjects.length
            ? "Chọn một môn ở trên để xem các lớp đã mở."
            : "Không có môn phù hợp để chọn."}
        </p>
      )}
    </Card>
  );
}

function RegisteredClasses({
  data,
  canChange,
  change,
}: {
  data: StudentRegistrationPageResponse;
  canChange: boolean;
  change: ChangeEnrollment;
}) {
  return (
    <Card title="Đã đăng ký" className="registration-panel">
      {data.enrollments.length > 0 ? (
        <>
          <ul className="registration-enrollments">
            {data.enrollments.map((item) => (
              <li className="registration-enrollment" key={item.enrollmentId}>
                <div>
                  <h3>{item.subjectName}</h3>
                  <p className="registration-detail">
                    Lớp {item.moduleClassCode} · {item.credits} tín chỉ
                  </p>
                  <p className="registration-detail">
                    Giảng viên: {item.lecturerName ?? "—"}
                  </p>
                </div>
                {data.status !== "CLOSED" && (
                  <button
                    type="button"
                    className="registration-drop"
                    aria-label={`Hủy lớp ${item.moduleClassCode}`}
                    disabled={!canChange}
                    onClick={() =>
                      void change(
                        "drop",
                        item.enrollmentId,
                        item.moduleClassCode,
                      )
                    }
                  >
                    Hủy
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="registration-total">
            <span>Tổng</span>
            <strong>{data.registeredCredits ?? "—"} tín chỉ</strong>
          </p>
        </>
      ) : (
        <p className="registration-muted">Bạn chưa đăng ký lớp nào.</p>
      )}
    </Card>
  );
}

export function RegistrationPageContent({
  data,
  canChange,
  change,
  updating = false,
  children,
}: {
  data: StudentRegistrationPageResponse;
  canChange: boolean;
  change: ChangeEnrollment;
  updating?: boolean;
  children?: ReactNode;
}) {
  const [plannerOpen, setPlannerOpen] = useState(false);
  const [breadcrumbAction, setBreadcrumbAction] = useState<HTMLElement | null>(
    null,
  );
  useEffect(() => {
    setBreadcrumbAction(
      document.getElementById("student-registration-breadcrumb-action"),
    );
  }, []);

  const { semester, status, neededSubjects, advanceSubjects, enrollments } =
    data;
  if (status === "NO_PERIOD" || !semester) {
    return (
      <div className="student-registration">
        <Card className="registration-panel registration-empty">
          <h1>Chưa có đợt đăng ký học phần mới.</h1>
          <p className="registration-muted">
            Bạn có thể xem các kỳ trước trong{" "}
            <a href="#academic">Học vụ cá nhân</a>.
          </p>
        </Card>
      </div>
    );
  }

  const canPlan = status === "PREVIEW" || status === "OPEN";
  const noMatches =
    canPlan &&
    !neededSubjects.length &&
    !advanceSubjects.length &&
    !enrollments.length;
  return (
    <div className="student-registration">
      {canPlan &&
        breadcrumbAction &&
        createPortal(
          <button
            type="button"
            className="registration-plan-launch"
            aria-label="Xếp lịch theo ý thích của bạn"
            aria-haspopup="dialog"
            onClick={() => setPlannerOpen(true)}
          >
            <CalendarDays size={14} aria-hidden="true" />
            <span className="registration-plan-label">
              Xếp lịch theo ý thích của bạn
            </span>
            <span className="registration-plan-short-label">Xếp lịch</span>
          </button>,
          breadcrumbAction,
        )}
      <RegistrationOverview data={data} semester={semester} />
      {children}
      {noMatches ? (
        <Card className="registration-panel registration-empty">
          <h2>Chưa có lớp phù hợp với bạn trong đợt này</h2>
        </Card>
      ) : (
        <div
          className={canPlan ? "registration-columns" : undefined}
          aria-busy={updating}
        >
          {canPlan && (
            <SubjectChoices data={data} canChange={canChange} change={change} />
          )}
          <RegisteredClasses
            data={data}
            canChange={canChange}
            change={change}
          />
        </div>
      )}
      {canPlan && plannerOpen && (
        <RegistrationScheduleDialog
          semester={semester}
          onClose={() => setPlannerOpen(false)}
        />
      )}
    </div>
  );
}

export function StudentRegistration() {
  const request = useLiveRequest();
  const [revision, setRevision] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [conflict, setConflict] = useState<{
    classCode: string;
    details: string[];
  }>();
  const sending = useRef(false);
  const load = useCallback(
    () => request<StudentRegistrationPageResponse>("registrationPage"),
    [request],
  );
  const result = useLiveData(load, revision, false, { keepPreviousData: true });
  const data = result?.data;
  const canChange =
    data?.status === "OPEN" &&
    !submitting &&
    !result?.pending &&
    !result?.error;

  const change: ChangeEnrollment = async (kind, id, classCode) => {
    if (!canChange || sending.current) return;
    sending.current = true;
    setSubmitting(true);
    setConflict(undefined);
    const action = `${kind === "drop" ? "hủy đăng ký" : "đăng ký"} lớp ${classCode}`;
    const operation = beginOperation(`Đang ${action}…`);
    try {
      if (kind === "drop") {
        await request<EnrollmentRegistrationResponse>("dropEnrollment", id);
      } else {
        const body: RegisterModuleClassRequest = { moduleClassId: id };
        await request<EnrollmentRegistrationResponse>(
          "registerEnrollment",
          undefined,
          body,
        );
      }
      setRevision((current) => current + 1);
      operation.finish("", "success", `Đã ${action}`);
    } catch (error) {
      if (
        kind === "register" &&
        error instanceof ApiError &&
        error.status === 409 &&
        error.code === 4410
      ) {
        const details = new Set(error.errors.map(({ message }) => message));
        if (error.businessDetail) details.add(error.businessDetail);
        setConflict({ classCode, details: [...details] });
        operation.cancel();
      } else {
        notifyOperationFailure(error, action, { operation });
      }
      if (error instanceof ApiError && error.outcomeUnknown)
        setRevision((current) => current + 1);
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  };

  if (!data) {
    return (
      <div className="student-registration">
        <Card className="registration-panel">
          <h1>Đăng ký học phần</h1>
          <DataStatus error={result?.error} variant="metrics" rows={2} />
          {result?.error && (
            <button
              type="button"
              className="btn"
              onClick={() => setRevision((current) => current + 1)}
            >
              Tải lại
            </button>
          )}
        </Card>
      </div>
    );
  }

  return (
    <RegistrationPageContent
      key={data.semester?.semesterId}
      data={data}
      canChange={canChange}
      change={change}
      updating={submitting || !!result?.pending}
    >
      {conflict && data.status === "OPEN" && (
        <div role="alert" className="registration-conflict">
          <strong>
            Trùng lịch khi đăng ký lớp {conflict.classCode} (HTTP 409 · mã
            4410).
          </strong>
          {conflict.details.map((detail) => (
            <p key={detail}>{detail}</p>
          ))}
        </div>
      )}
      {result?.error && (
        <div className="registration-refresh">
          <p role="alert">
            {result.error} Dữ liệu đang hiển thị chưa được cập nhật.
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => setRevision((current) => current + 1)}
          >
            Tải lại
          </button>
        </div>
      )}
      {result?.pending && (
        <p role="status" className="registration-muted">
          Đang cập nhật dữ liệu đăng ký…
        </p>
      )}
    </RegistrationPageContent>
  );
}
