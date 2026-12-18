import { useState } from "react";
import { StatusBadge } from "../../components/common/StatusBadge";
import { useAcademic } from "../../context/AcademicContext";
import { useDemoData } from "../../context/DemoDataContext";
import { useManagement } from "../../context/ManagementContext";
import { useUI } from "../../context/UIContext";
import { demoRosters } from "../../data/mock/management";
import { usePersistentState } from "../../hooks/usePersistentState";
import "../live/course-grades.css";
import { formatScore } from "../../utils/formatScore";

export default function CourseGradesPage() {
  const { data, terms } = useAcademic();
  const { registrations, studentData } = useDemoData();
  const { grades, log } = useManagement();
  const { notify } = useUI();
  const [semesterId, setSemesterId] = useState(String(terms[0]?.id ?? ""));
  const [classId, setClassId] = useState("");
  const [examGrades, setExamGrades] = usePersistentState<
    Record<string, Record<string, number>>
  >("kma-exam-grades-demo-v1", {});
  const semester = terms.find((item) => String(item.id) === semesterId);
  const classes = data.classes.filter(
    (item) =>
      item.semesterCode === semester?.semesterCode &&
      item.status !== "CANCELLED",
  );
  const selectedClass = classes.find((item) => String(item.id) === classId);
  const classCode = selectedClass?.moduleClassCode ?? "";
  const roster = selectedClass
    ? [
        ...new Set([
          ...(demoRosters[classCode] ?? []),
          ...Object.entries(registrations)
            .filter(([, codes]) => codes.includes(classCode))
            .map(([studentCode]) => studentCode),
        ]),
      ]
    : [];

  return (
    <section className="course-grades">
      <header className="course-grade-heading">
        <h1>Điểm thi học phần</h1>
        <p className="course-grade-intro">
          Chọn kỳ và lớp để nhập điểm thi. Bản demo chỉ lưu trên trình duyệt,
          chưa công bố điểm hoặc tính GPA cho sinh viên; nhập Excel và công bố
          điểm sử dụng khi kết nối hệ thống thật.
        </p>
      </header>
      <div className="course-grade-filters">
        <label>
          Kỳ học
          <select
            value={semesterId}
            onChange={(event) => {
              setSemesterId(event.target.value);
              setClassId("");
            }}
          >
            {terms.map((item) => (
              <option key={item.id} value={item.id}>
                {item.semesterName}
              </option>
            ))}
          </select>
        </label>
        <label>
          Lớp học phần
          <select
            value={classId}
            disabled={!classes.length}
            onChange={(event) => setClassId(event.target.value)}
          >
            <option value="">Chọn lớp học phần</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.moduleClassCode} · {item.subjectName}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!terms.length && <p className="course-grade-state">Chưa có kỳ học.</p>}
      {semester && !classes.length && (
        <p className="course-grade-state">Kỳ này chưa có lớp học phần.</p>
      )}
      {selectedClass ? (
        <section
          className="course-grade-results"
          aria-labelledby="demo-grade-heading"
        >
          <header className="course-grade-results-heading">
            <div>
              <h2 id="demo-grade-heading">{selectedClass.subjectName}</h2>
              <p>Mã lớp · {classCode}</p>
            </div>
            <span className="course-grade-count">
              {roster.length} sinh viên
            </span>
          </header>
          {semester?.lockedGrade && (
            <p className="course-grade-state">
              Kỳ học đã khóa điểm; chỉ có thể xem.
            </p>
          )}
          {roster.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>MSSV</th>
                    <th>Họ và tên</th>
                    <th>Điểm quá trình</th>
                    <th>Điểm thi</th>
                  </tr>
                </thead>
                <tbody>
                  {roster.map((studentCode) => {
                    const components = grades[classCode]?.[studentCode];
                    const hasProcessScores =
                      components?.tp1?.trim() !== "" &&
                      components?.tp2?.trim() !== "" &&
                      components?.tp1 != null &&
                      components?.tp2 != null;
                    const student = studentData.find(
                      (item) => item.id === studentCode,
                    );
                    return (
                      <tr key={`${classCode}:${studentCode}`}>
                        <td className="course-grade-student-code">
                          {studentCode}
                        </td>
                        <td>{student?.name ?? studentCode}</td>
                        <td>
                          {hasProcessScores
                            ? `TP1: ${formatScore(components.tp1)} · TP2: ${formatScore(components.tp2)}`
                            : <StatusBadge tone="warning" label="Chưa có TP1, TP2" />}
                        </td>
                        <td>
                          <form
                            className="course-grade-edit"
                            onSubmit={(event) => {
                              event.preventDefault();
                              const input = event.currentTarget.elements.namedItem("score");
                              if (!(input instanceof HTMLInputElement)) return;
                              const value = input.value.trim();
                              if (
                                !/^(?:10(?:\.0{1,3})?|\d(?:\.\d{1,3})?)$/.test(
                                  value,
                                )
                              ) {
                                input.setCustomValidity("Điểm thi phải từ 0 đến 10, tối đa 3 chữ số thập phân.");
                                input.reportValidity();
                                return;
                              }
                              const score = Number(value);
                              input.value = formatScore(score);
                              setExamGrades((previous) => ({
                                ...previous,
                                [classCode]: {
                                  ...previous[classCode],
                                  [studentCode]: score,
                                },
                              }));
                              log(
                                "Admin học vụ",
                                "Lưu điểm thi",
                                `${classCode} · ${studentCode}: ${formatScore(score)}`,
                              );
                              notify(`Đã lưu điểm thi của ${studentCode}.`);
                            }}
                          >
                            <input
                              aria-label={`Điểm thi của ${studentCode}`}
                              name="score"
                              type="text"
                              inputMode="decimal"
                              pattern={String.raw`(?:10(?:\.0{1,3})?|\d(?:\.\d{1,3})?)`}
                              defaultValue={formatScore(examGrades[classCode]?.[studentCode], "")}
                              disabled={
                                !hasProcessScores || !!semester?.lockedGrade
                              }
                              title={
                                !hasProcessScores
                                  ? "Giảng viên cần lưu TP1 và TP2 trước."
                                  : "Điểm thi phải từ 0 đến 10, tối đa 3 chữ số thập phân."
                              }
                              onChange={(event) => event.currentTarget.setCustomValidity("")}
                              required
                            />
                            <button
                              className="btn"
                              disabled={
                                !hasProcessScores || !!semester?.lockedGrade
                              }
                            >
                              Lưu
                            </button>
                          </form>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="course-grade-state">
              Lớp này chưa có sinh viên đăng ký.
            </p>
          )}
        </section>
      ) : (
        <p className="course-grade-state">
          Chọn kỳ học và lớp học phần để xem bảng điểm.
        </p>
      )}
    </section>
  );
}
