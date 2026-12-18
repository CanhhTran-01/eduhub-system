import {
  BookOpen,
  ChartLine,
  CircleCheck,
  CircleX,
  Layers,
  X,
} from "lucide-react";
import { useId, useRef } from "react";
import { TranscriptScore } from "../../components/common/TranscriptScore";
import { formatScore } from "../../utils/formatScore";
import { closePortalDialog } from "../../utils/closePortalDialog";
import type {
  StudentLearningRecordResponse,
  StudentTranscriptResponse,
} from "../../services/api/backendContract";
import "./transcript-statistics.css";

const gradeScale = [
  { letter: "A+", label: "Xuất sắc", color: "#087453" },
  { letter: "A", label: "Giỏi", color: "#4c6d17" },
  { letter: "B+", label: "Khá", color: "#136d7e" },
  { letter: "B", label: "Khá", color: "#2853a1" },
  { letter: "C+", label: "Trung bình", color: "#6540a3" },
  { letter: "C", label: "Trung bình", color: "#8b3e89" },
  { letter: "D+", label: "Đạt", color: "#895d0d" },
  { letter: "D", label: "Đạt", color: "#a84317" },
  { letter: "F", label: "Không đạt", color: "#b12440" },
];

function compareAttempts(
  a: StudentLearningRecordResponse,
  b: StudentLearningRecordResponse,
) {
  return (
    a.academicYearStart - b.academicYearStart ||
    a.semesterNumber - b.semesterNumber ||
    a.registeredAt.localeCompare(b.registeredAt) ||
    a.enrollmentId - b.enrollmentId
  );
}

function summarizeTranscript(transcript: StudentTranscriptResponse) {
  const grades = gradeScale.map((grade) => ({
    ...grade,
    count: 0,
    credits: 0,
  }));
  const other = {
    letter: "Khác",
    label: "Thiếu điểm chữ hoặc ngoài danh mục",
    color: "#546073",
    count: 0,
    credits: 0,
  };
  const subjects = new Set<number>();
  const latestResults = new Map<number, StudentLearningRecordResponse>();

  for (const term of transcript.semesters) {
    for (const { enrollment } of term.courses) {
      const { subjectId, status, courseScore4 } = enrollment;
      subjects.add(subjectId);
      if (courseScore4 == null || (status !== "COMPLETED" && status !== "FAILED")) {
        continue;
      }

      const previous = latestResults.get(subjectId);
      if (!previous || compareAttempts(enrollment, previous) > 0) {
        latestResults.set(subjectId, enrollment);
      }
    }
  }

  let passed = 0;
  let failed = 0;
  let passedCredits = 0;

  for (const { status, credits, courseScoreLetter } of latestResults.values()) {
    if (status === "COMPLETED") {
      passed += 1;
      passedCredits += credits;
    } else {
      failed += 1;
    }

    const letter = courseScoreLetter?.trim().toUpperCase();
    const grade = grades.find((item) => item.letter === letter) ?? other;
    grade.count += 1;
    grade.credits += credits;
  }
  if (other.count) grades.push(other);

  return { total: subjects.size, passed, failed, passedCredits, grades };
}

function GradeDistribution({
  grades,
}: {
  grades: ReturnType<typeof summarizeTranscript>["grades"];
}) {
  const chartWidth = 480;
  const left = 26;
  const right = chartWidth - left;
  const top = 35;
  const baseline = 128;
  const max = Math.max(1, ...grades.map(({ count }) => count));
  const points = grades.map((grade, index) => ({
    ...grade,
    x: left + (index * (right - left)) / (grades.length - 1),
    y: baseline - (grade.count / max) * (baseline - top),
  }));
  const line = points.map(({ x, y }) => `${x},${y}`).join(" ");

  return (
    <svg
      className="grade-distribution-chart"
      viewBox={`0 0 ${chartWidth} 156`}
      aria-hidden="true"
    >
      <path
        d={`M${left} 23V${baseline}H${right}`}
        fill="none"
        stroke="#e5dfe2"
      />
      <path d={`M${left} 80H${right}`} stroke="#e5dfe2" strokeDasharray="4 4" />
      <polygon
        points={`${left},${baseline} ${line} ${right},${baseline}`}
        fill="#f6e8ed"
      />
      <polyline
        points={line}
        fill="none"
        stroke="#9e3154"
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {points.map(({ letter, count, color, x, y }) => (
        <g key={letter} textAnchor="middle">
          <circle
            cx={x}
            cy={y}
            r="4.5"
            fill="#fff"
            stroke={color}
            strokeWidth="2"
          />
          <text x={x} y={y - 11} fill={color} fontSize="14" fontWeight="700">
            {count}
          </text>
          <text x={x} y="150" fill="#48566a" fontSize="14">
            {letter}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function TranscriptStatistics({
  transcript,
  studentName,
  semesterId,
  cumulativeGpa,
}: {
  transcript?: StudentTranscriptResponse;
  studentName?: string;
  semesterId: string;
  cumulativeGpa?: number | null;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const openDialog = () => {
    dialog.current?.removeAttribute("data-closing");
    dialog.current?.showModal();
  };
  const closeDialog = () => closePortalDialog(dialog.current, () => {});
  const titleId = useId();
  const term = transcript?.semesters.find(
    ({ semester }) => String(semester.id) === semesterId,
  );
  const scope = semesterId
    ? (term?.semester.semesterName ?? "Kỳ đã chọn")
    : "Tất cả kỳ học";
  const gpa = semesterId ? term?.semesterGpa : cumulativeGpa;
  const stats = transcript && summarizeTranscript(transcript);
  const gradedCount = stats ? stats.passed + stats.failed : 0;

  return (
    <>
      <button
        type="button"
        className="grade-statistics-trigger"
        aria-haspopup="dialog"
        disabled={!stats}
        onClick={openDialog}
      >
        <ChartLine size={18} aria-hidden="true" />
        Thống kê điểm
      </button>
      <dialog
        ref={dialog}
        className="grade-statistics-dialog"
        aria-labelledby={titleId}
        onCancel={(event) => {
          event.preventDefault();
          closeDialog();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeDialog();
        }}
      >
        <header className="grade-statistics-heading">
          <div>
            <h2 id={titleId}>Thống kê kết quả học tập</h2>
            <p>{[studentName, scope].filter(Boolean).join(" · ")}</p>
          </div>
          <button
            type="button"
            className="grade-statistics-close"
            aria-label="Đóng thống kê"
            onClick={closeDialog}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        {stats && (
          <div className="grade-statistics-body">
            <dl className="grade-statistics-metrics">
              {[
                { label: "Môn học", value: stats.total, Icon: BookOpen },
                {
                  label: "Tín chỉ đạt",
                  value: stats.passedCredits,
                  Icon: Layers,
                },
                { label: "Môn đạt", value: stats.passed, Icon: CircleCheck },
                { label: "Môn không đạt", value: stats.failed, Icon: CircleX },
              ].map(({ label, value, Icon }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    <Icon size={19} aria-hidden="true" />
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="grade-statistics-panel grade-statistics-gpa">
              <svg viewBox="0 0 56 56" aria-hidden="true">
                <circle
                  cx="28"
                  cy="28"
                  r="24"
                  fill="none"
                  stroke="#f0dce3"
                  strokeWidth="4"
                />
                {gpa != null && gpa > 0 && (
                  <circle
                    className="grade-statistics-gpa-progress"
                    cx="28"
                    cy="28"
                    r="24"
                    fill="none"
                    stroke="#851a36"
                    strokeWidth="4"
                    strokeLinecap="round"
                    pathLength="100"
                    strokeDasharray={`${Math.min(gpa / 4, 1) * 100} 100`}
                    transform="rotate(-90 28 28)"
                  />
                )}
              </svg>
              <div>
                <h3>{semesterId ? "GPA học kỳ" : "GPA tích lũy"}</h3>
                <p>
                  <strong>{formatScore(gpa)}</strong> / 4.00
                </p>
              </div>
            </div>
            <section className="grade-statistics-panel grade-statistics-distribution">
              <div>
                <h3>Phân bố điểm chữ</h3>
                {gradedCount > 0 ? (
                  <GradeDistribution grades={stats.grades} />
                ) : (
                  <p className="grade-statistics-note">
                    Chưa có điểm tổng kết trong phạm vi đã chọn.
                  </p>
                )}
              </div>
              {gradedCount > 0 && (
                <div className="grade-statistics-detail">
                  <h4>Chi tiết theo điểm chữ</h4>
                  <ul className="grade-statistics-breakdown">
                    {stats.grades
                      .filter(({ count }) => count > 0)
                      .map((grade) => (
                        <li key={grade.letter}>
                          <span className="grade-statistics-label">
                            <TranscriptScore
                              value={grade.letter}
                              band={grade.letter}
                            />
                            {grade.label}
                          </span>
                          <span
                            className="grade-statistics-bar"
                            aria-hidden="true"
                          >
                            <span
                              style={{
                                width: `${(grade.count / gradedCount) * 100}%`,
                                backgroundColor: grade.color,
                              }}
                            />
                          </span>
                          <span className="grade-statistics-count">
                            <strong>{grade.count} môn</strong>
                            <small> · {grade.credits} tín chỉ</small>
                          </span>
                        </li>
                      ))}
                  </ul>
                </div>
              )}
            </section>
          </div>
        )}
      </dialog>
    </>
  );
}
