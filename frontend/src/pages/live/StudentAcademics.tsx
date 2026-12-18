import { formatScore } from "../../utils/formatScore";
import { TranscriptStatistics } from "./TranscriptStatistics";
import { useCallback, useState } from "react";
import { Info } from "lucide-react";
import { useTabIndicator } from "../../hooks/useTabIndicator";
import {
  score10Band,
  TranscriptScore,
} from "../../components/common/TranscriptScore";
import type {
  StudentAcademicOverviewResponse,
  StudentTranscriptResponse,
  StudentCurriculumResponse,
} from "../../services/api/backendContract";
import { useLiveRequest } from "./client";
import { DataStatus, DataTable, useLiveData } from "./LiveData";
import "./student-academics.css";

export function StudentAcademics() {
  const request = useLiveRequest();
  const [semester, setSemester] = useState("");
  const [curriculumSemester, setCurriculumSemester] = useState<number>();
  const [view, setView] = useState<"results" | "curriculum">("results");
  const academicTabs = useTabIndicator(view);
  const overview = useLiveData(
    useCallback(
      () => request<StudentAcademicOverviewResponse>("academicOverview"),
      [request],
    ),
  );
  const transcript = useLiveData(
    useCallback(
      () =>
        request<StudentTranscriptResponse>(
          "academicTranscript",
          undefined,
          undefined,
          new URLSearchParams(semester ? { semesterId: semester } : {}),
        ),
      [request, semester],
    ),
  );
  const curriculum = useLiveData(
    useCallback(
      () => request<StudentCurriculumResponse>("studentCurriculum"),
      [request],
    ),
  );
  const summary = overview?.data;
  const plannedSemesters = curriculum?.data?.semesters ?? [];
  const plannedSemester =
    plannedSemesters.find(
      (term) => term.semesterNumber === curriculumSemester,
    ) ?? plannedSemesters[0];
  const earned = summary?.accumulatedCredits;
  const required = summary?.requiredGraduationCredits;
  const progress =
    earned != null && required != null && required > 0
      ? Math.min(100, Math.round((100 * earned) / required))
      : null;

  return (
    <div className="student-academics">
      <h1>Học vụ cá nhân</h1>
      <section
        className="personal-academic-overview"
        aria-label="Tổng quan học vụ"
      >
        {summary ? (
          <>
            <div className="personal-academic-identity">
              <span>Mã sinh viên · {summary.student.studentCode}</span>
              <h2>{summary.student.fullName}</h2>
              <p>
                {[summary.student.className, summary.student.majorName]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <dl className="personal-academic-metrics">
              <div>
                <dt>GPA tích lũy</dt>
                <dd>
                  {formatScore(summary.cumulativeGpa)}{" "}
                  <small>/ 4.00</small>
                  <span className="personal-academic-gpa-note">
                    <Info size={14} aria-hidden="true" />
                    GDTC và GDQPAN không tính vào GPA
                  </span>
                </dd>
              </div>
              <div>
                <dt>Tín chỉ tích lũy</dt>
                <dd>
                  <span>{earned ?? "—"}</span>
                  {required != null && <small> / {required}</small>}
                  {progress != null && (
                    <span className="personal-academic-credit-progress">
                      <progress
                        aria-label="Tiến độ tích lũy tín chỉ"
                        value={progress}
                        max={100}
                      />
                      <span aria-hidden="true">{progress}%</span>
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </>
        ) : (
          <DataStatus error={overview?.error} variant="metrics" rows={2} />
        )}
      </section>
      <section
        className="personal-academic-records"
        aria-label="Kết quả và chương trình đào tạo"
      >
        <div className="personal-academic-toolbar">
          <div
            className="personal-academic-view-switch"
            ref={academicTabs}
            data-slide-tabs
            role="group"
            aria-label="Nội dung học vụ"
          >
            <button
              type="button"
              aria-pressed={view === "results"}
              onClick={() => setView("results")}
            >
              Kết quả học tập
            </button>
            <button
              type="button"
              aria-pressed={view === "curriculum"}
              onClick={() => setView("curriculum")}
            >
              Chương trình đào tạo
            </button>
            <span className="portal-tab-indicator" aria-hidden="true" />
          </div>
          {view === "results" && (
            <div className="personal-academic-result-actions">
              <TranscriptStatistics
                transcript={transcript?.data}
                studentName={summary?.student.fullName}
                semesterId={semester}
                cumulativeGpa={summary?.cumulativeGpa}
              />
              <label className="personal-academic-semester-filter">
                Kỳ học{" "}
                <select
                  value={semester}
                  onChange={(e) => setSemester(e.target.value)}
                >
                  <option value="">Tất cả kỳ học</option>
                  {summary?.semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.semesterName}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
        {view === "results" &&
          (transcript?.data ? (
            <>
              {!transcript.data.semesters.length && (
                <p className="student-empty">Chưa có kết quả học tập.</p>
              )}
              {transcript.data.semesters.map((term) => (
                <section
                  className="personal-academic-term personal-academic-transcript"
                  key={term.semester.id}
                >
                  <header className="personal-academic-term-heading">
                    <h2>{term.semester.semesterName}</h2>
                    <p>
                      <span>
                        GPA học kỳ <b>{formatScore(term.semesterGpa)}</b>
                      </span>
                      <span>
                        Tín chỉ đăng ký <b>{term.registeredCredits}</b>
                      </span>
                    </p>
                  </header>
                  <DataTable
                    headers={[
                      "Mã môn",
                      "Học phần",
                      "Tín chỉ",
                      "GK (TP1)",
                      "CC (TP2)",
                      "Điểm CK",
                      "Điểm TK",
                      "Chữ",
                      "Quá trình",
                      "Thang 4",
                    ]}
                    rows={term.courses.map(({ enrollment: r }) => {
                      const courseBand = r.courseScoreLetter;
                      return {
                        id: r.enrollmentId,
                        cells: [
                          r.subjectCode,
                          r.subjectName,
                          r.credits,
                          <TranscriptScore
                            value={r.componentScore1}
                            band={score10Band(r.componentScore1)}
                          />,
                          <TranscriptScore
                            value={r.componentScore2}
                            band={score10Band(r.componentScore2)}
                          />,
                          <TranscriptScore
                            value={r.finalExamScore}
                            band={score10Band(r.finalExamScore)}
                          />,
                          <TranscriptScore
                            value={r.courseScore10}
                            band={courseBand}
                          />,
                          <TranscriptScore
                            value={r.courseScoreLetter}
                            band={courseBand}
                          />,
                          <TranscriptScore
                            value={r.processScore}
                            band={score10Band(r.processScore)}
                          />,
                          <TranscriptScore
                            value={r.courseScore4}
                            band={courseBand}
                          />,
                        ],
                      };
                    })}
                  />
                </section>
              ))}
            </>
          ) : (
            <DataStatus error={transcript?.error} variant="table" rows={6} columns={7} />
          ))}
        {view === "curriculum" &&
          (curriculum?.data ? (
            <>
              <header className="personal-academic-curriculum-heading">
                <h2>{curriculum.data.curriculumName}</h2>
                <p>
                  <strong>{curriculum.data.requiredGraduationCredits}</strong>{" "}
                  tín chỉ tốt nghiệp
                </p>
              </header>
              {plannedSemester ? (
                <>
                  <div
                    className="personal-academic-semester-list"
                    role="group"
                    aria-label="Chọn học kỳ trong chương trình đào tạo"
                  >
                    {plannedSemesters.map((term) => (
                      <button
                        key={term.semesterNumber}
                        type="button"
                        aria-pressed={
                          term.semesterNumber === plannedSemester.semesterNumber
                        }
                        onClick={() =>
                          setCurriculumSemester(term.semesterNumber)
                        }
                      >
                        Học kỳ {term.semesterNumber}
                      </button>
                    ))}
                  </div>
                  <section
                    key={plannedSemester.semesterNumber}
                    className="personal-academic-term personal-academic-curriculum"
                  >
                    <header className="personal-academic-term-heading">
                      <h2>Học kỳ {plannedSemester.semesterNumber}</h2>
                      <p>{plannedSemester.subjects.length} học phần</p>
                    </header>
                    <DataTable
                      headers={[
                        "Mã môn",
                        "Học phần",
                        "Tín chỉ",
                        "Loại học phần",
                      ]}
                      rows={plannedSemester.subjects.map((r) => ({
                        id: r.subjectId,
                        cells: [
                          r.subjectCode,
                          r.subjectName,
                          r.credits,
                          r.subjectType === "REQUIRED" ? "Bắt buộc" : "Tự chọn",
                        ],
                      }))}
                    />
                  </section>
                </>
              ) : (
                <p className="student-empty">
                  Chưa có học kỳ trong chương trình đào tạo.
                </p>
              )}
            </>
          ) : (
            <DataStatus error={curriculum?.error} variant="table" rows={6} columns={4} />
          ))}
      </section>
    </div>
  );
}
