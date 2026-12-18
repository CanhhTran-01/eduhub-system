import { enrollmentStates } from "../../utils/enrollmentStates";
import { formatScore } from "../../utils/formatScore";
import { savedComponents } from "../../services/academic/studentAcademic";
import { useAuth } from "../../context/AuthContext";
import { StatusBadge, Notice, Card } from "../../components/common";
import {
  score10Band,
  TranscriptScore,
} from "../../components/common/TranscriptScore";
import { useState } from "react";
import type { PageProps } from "../../types/navigation";
import { useDemoData } from "../../context/DemoDataContext";
import { useManagement } from "../../context/ManagementContext";
import { useAcademic } from "../../context/AcademicContext";
import { useEnrollment } from "../../hooks/useEnrollment";
import { academicSummary } from "../../data/mock/grades";
import "./academic.css";

export default function AcademicPage({ onNavigate }: PageProps) {
  const { selected, target, studentData, courses } = useDemoData();
  const { session } = useAuth();
  const { semester, grades } = useManagement();
  const { terms } = useAcademic();
  const { condition, conditionDetails } = useEnrollment();
  const username = session?.user.username ?? "";
  const student = studentData.find((s) => s.id === username)?.dto;
  const summary =
    academicSummary.studentCode === username ? academicSummary : undefined;
  const [chosenPeriod, setPeriod] = useState("");
  const periods = [
    { code: semester.semesterCode, name: semester.semesterName },
    ...(summary?.semesterGrades ?? [])
      .filter((t) => t.semesterCode !== semester.semesterCode)
      .map((t) => ({
        code: t.semesterCode,
        name:
          terms.find((x) => x.semesterCode === t.semesterCode)?.semesterName ??
          t.semesterCode,
      })),
  ];
  const period = periods.some((t) => t.code === chosenPeriod)
    ? chosenPeriod
    : semester.semesterCode;
  const current = period === semester.semesterCode;
  const past = summary?.semesterGrades.find((t) => t.semesterCode === period);
  const opened = courses.filter(
    (c) =>
      c.dto.semesterCode === semester.semesterCode && c.dto.status === "OPEN",
  );
  if (!student)
    return (
      <Card title="Học vụ cá nhân">
        Chưa có hồ sơ của tài khoản đang đăng nhập.
      </Card>
    );
  return (
    <>
      <div className="page-title">
        <div>
          <h1>Học vụ cá nhân</h1>
          <p>Thông tin và kết quả học tập của riêng bạn.</p>
        </div>
      </div>
      {!!student.academicWarningStatus && (
        <Notice tone="yellow">{student.academicWarningStatus}</Notice>
      )}
      <Card title="Thông tin tổng quan">
        <div className="overview-info">
          {[
            ["MSSV", student.studentCode],
            ["Lớp", student.className],
            ["Ngành", student.majorName],
            ["Khóa", student.cohortCode],
            ["Hệ đào tạo", student.trainingType],
          ].map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <b>{value || "—"}</b>
            </div>
          ))}
        </div>
      </Card>
      <div className="metric-grid">
        <Card>
          <span>GPA học kỳ</span>
          <strong>
            {!current ? formatScore(past?.semesterGpa) : "—"}
          </strong>
        </Card>
        <Card>
          <span>GPA tích lũy</span>
          <strong>{formatScore(summary?.cumulativeGpa)} / 4.00</strong>
        </Card>
        <Card>
          <span>Tín chỉ tích lũy</span>
          <strong>
            {summary
              ? `${summary.accumulatedCredits} / ${summary.totalRequiredCredits}`
              : "—"}
          </strong>
        </Card>
        <Card>
          <span>GPA mục tiêu</span>
          <strong>
            {formatScore(target, "Chưa đặt")}
          </strong>
        </Card>
      </div>
      <Card
        title="Bảng điểm kỳ học"
        action={
          <select
            aria-label="Chọn học kỳ"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          >
            {periods.map((t) => (
              <option key={t.code} value={t.code}>
                {t.name}
              </option>
            ))}
          </select>
        }
      >
        {current && (
          <p className="muted">
            TP1, TP2 là điểm thành phần đã lưu. Điểm tổng kết và GPA hiển thị
            khi có kết quả chính thức.
          </p>
        )}
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Học phần</th>
                <th>TC</th>
                {current ? (
                  <>
                    <th>TP1</th>
                    <th>TP2</th>
                  </>
                ) : (
                  <th>Điểm quá trình</th>
                )}
                <th>Tổng kết (10)</th>
                <th>Thang 4</th>
                <th>Điểm chữ</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {current
                ? selected.map((c) => {
                    const g = savedComponents(grades, c.id, username);
                    return (
                      <tr key={c.id}>
                        <td>{c.name}</td>
                        <td>{c.credits}</td>
                        <td>
                          <TranscriptScore
                            value={g.tp1}
                            band={score10Band(Number(g.tp1))}
                          />
                        </td>
                        <td>
                          <TranscriptScore
                            value={g.tp2}
                            band={score10Band(Number(g.tp2))}
                          />
                        </td>
                        <td>—</td>
                        <td>—</td>
                        <td>—</td>
                        <td>
                          <StatusBadge status="STUDYING" />
                        </td>
                      </tr>
                    );
                  })
                : past?.courses.map((g) => {
                    const courseBand =
                      g.courseScoreLetter ?? score10Band(g.courseScore10);
                    return (
                      <tr key={g.id}>
                        <td>{g.subjectName}</td>
                        <td>{g.credits}</td>
                        <td>
                          <TranscriptScore
                            value={g.processScore}
                            band={score10Band(g.processScore)}
                          />
                        </td>
                        <td>
                          <TranscriptScore
                            value={g.courseScore10}
                            band={courseBand}
                          />
                        </td>
                        <td>
                          <TranscriptScore
                            value={g.courseScore4}
                            band={courseBand}
                          />
                        </td>
                        <td>
                          <TranscriptScore
                            value={g.courseScoreLetter}
                            band={courseBand}
                          />
                        </td>
                        <td>
                          <StatusBadge
                            status={g.status}
                            label={g.status === "COMPLETED"
                              ? "Đạt"
                              : g.status === "FAILED"
                                ? "Chưa đạt"
                                : "Chưa có kết quả"}
                          />
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>
        {!(current ? selected.length : past?.courses.length) && (
          <div className="empty-state">Chưa có dữ liệu điểm trong kỳ này.</div>
        )}
      </Card>
      <div className="bottom-grid">
        <Card title="Học phần mở kỳ hiện tại">
          {opened.slice(0, 5).map((c) => {
            const state = condition(c);
            return (
              <div className="simple-row" key={c.id}>
                <span>
                  {c.name} · {c.id}
                  {state !== "registered" && state !== "available" && (
                    <small>{conditionDetails(c)}</small>
                  )}
                </span>
                <StatusBadge {...enrollmentStates[state]} />
              </div>
            );
          })}
          {!opened.length && <p>Chưa có lớp học phần được công bố.</p>}
          <button
            className="text-button"
            onClick={() => onNavigate("register")}
          >
            Xem danh sách và điều kiện đăng ký →
          </button>
        </Card>
        <Card title="Đã đăng ký kỳ hiện tại">
          {selected.slice(0, 2).map((c) => (
            <div className="simple-row" key={c.id}>
              <span>{c.name}</span>
              <span>{c.credits} TC</span>
            </div>
          ))}
          {!selected.length && <p>Chưa đăng ký học phần.</p>}
          <button
            className="text-button"
            onClick={() => onNavigate("register")}
          >
            Xem tất cả học phần →
          </button>
        </Card>
      </div>
    </>
  );
}
