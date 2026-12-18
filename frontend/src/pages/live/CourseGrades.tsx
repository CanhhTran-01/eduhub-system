import { announce, beginOperation } from "../../utils/notifications";
import { ApiError } from "../../services/api/httpClient";
import { notifyOperationFailure } from "../../utils/operationFeedback";
import { formatScore } from "../../utils/formatScore";
import { StatusBadge } from "../../components/common/StatusBadge";
import { canEnterScores, checkGradeFile } from "./gradeFeedback";
import { useCallback, useState } from "react";
import {
  API_URLS,
  type CourseGradeResponse,
  type ModuleClassResponse,
  type PageResponse,
} from "../../services/api/backendContract";
import { readAllPages, useLiveRequest, useLiveSpreadsheet } from "./client";
import {
  DataStatus,
  DataTable,
  SemesterPicker,
  useLiveData,
  useSemesters,
} from "./LiveData";
import "./course-grades.css";

const formatCount = new Intl.NumberFormat("vi-VN");

export function CourseGrades() {
  const request = useLiveRequest();
  const download = useLiveSpreadsheet();
  const semesters = useSemesters();
  const [semesterId, setSemesterId] = useState("");
  const [classId, setClassId] = useState("");
  const [page, setPage] = useState(0);
  const [updated, setUpdated] = useState<{
    load: () => Promise<PageResponse<CourseGradeResponse>>;
    rows: CourseGradeResponse[];
  }>();
  const [busy, setBusy] = useState(false);
  const [verification, setVerification] = useState(false);
  const [verified, setVerified] = useState<{
    load: () => Promise<PageResponse<CourseGradeResponse>>;
    data: PageResponse<CourseGradeResponse>;
  }>();

  const loadClasses = useCallback(
    () =>
      readAllPages<ModuleClassResponse>(
        request,
        "moduleClassesSearch",
        new URLSearchParams({ semesterId }),
      ),
    [request, semesterId],
  );
  const classes = useLiveData(semesterId ? loadClasses : undefined);
  const selectedClass = classes?.data?.find(
    (item) => String(item.id) === classId,
  );
  const loadGrades = useCallback(
    () =>
      request<PageResponse<CourseGradeResponse>>(
        "courseGrades",
        undefined,
        undefined,
        new URLSearchParams({
          moduleClassId: classId,
          page: String(page),
          size: "20",
        }),
      ),
    [request, classId, page],
  );
  const result = useLiveData(selectedClass ? loadGrades : undefined);
  const grades = verified?.load === loadGrades ? verified.data : result?.data;
  const rows = updated?.load === loadGrades ? new Map(updated.rows.map((row) => [row.enrollmentId, row])) : null;
  const gradeRows = grades?.content.map((row) => rows?.get(row.enrollmentId) ?? row);

  function selectClass(nextId: string) {
    setClassId(nextId);
    setPage(0);
    setUpdated(undefined);
    setVerified(undefined);
    setVerification(false);
  }

  async function run(
    action: string,
    work: (operation: ReturnType<typeof beginOperation>) => Promise<CourseGradeResponse[] | void>,
    success?: string,
    atomicImport = false,
  ) {
    if (busy || !selectedClass || (verification && success)) return;
    const scope = `${action} cho lớp ${selectedClass.moduleClassCode}`;
    const operation = beginOperation(`Đang ${scope}…`);
    setBusy(true);
    try {
      const changed = await work(operation);
      if (changed && success) {
        setUpdated((previous) => ({
          load: loadGrades,
          rows: Array.from(new Map([
            ...(previous?.load === loadGrades ? previous.rows : []), ...changed,
          ].map((row) => [row.enrollmentId, row])).values()),
        }));
        operation.finish(atomicImport ? `${success} Đã cập nhật ${changed.length} lượt học.` : success);
      } else operation.cancel();
    } catch (failure) {
      if (failure instanceof ApiError && failure.outcomeUnknown) setVerification(true);
      notifyOperationFailure(failure, scope, { operation, atomicImport });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="course-grades">
      <header className="course-grade-heading">
        <h1>Điểm thi học phần</h1>
      </header>

      <fieldset className="course-grade-filters" disabled={busy}>
        <SemesterPicker
          semesters={semesters?.data ?? []}
          value={semesterId}
          onChange={(value) => {
            setSemesterId(value);
            selectClass("");
          }}
        />
        <label>
          Lớp học phần
          <select
            value={classId}
            disabled={!classes?.data?.length}
            onChange={(event) => selectClass(event.target.value)}
          >
            <option value="">
              {semesterId && !classes ? "Đang tải lớp…" : "Chọn lớp học phần"}
            </option>
            {classes?.data?.map((item) => (
              <option key={item.id} value={item.id}>
                {item.moduleClassCode} ·{" "}
                {item.subjectName || item.subjectCode || "Học phần"}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      {(!semesters || semesters.error) && (
        <DataStatus error={semesters?.error} variant="form" rows={2} />
      )}
      {semesters?.data?.length === 0 && (
        <p className="course-grade-state">Chưa có kỳ học.</p>
      )}
      {classes?.error && <DataStatus error={classes.error} />}
      {classes?.data?.length === 0 && (
        <p className="course-grade-state">Kỳ này chưa có lớp học phần.</p>
      )}

      {selectedClass ? (
        <section
          className="course-grade-results"
          aria-labelledby="course-grade-list-heading"
        >
          <header className="course-grade-results-heading">
            <div>
              <h2 id="course-grade-list-heading">
                {selectedClass.subjectName ||
                  selectedClass.subjectCode ||
                  "Bảng điểm thi"}
              </h2>
              <p>Mã lớp · {selectedClass.moduleClassCode}</p>
              <p>Lưu hoặc nhập lại điểm thi sẽ tính lại tổng kết theo thang điểm hiện hành.</p>
            </div>
            {grades && (
              <span className="course-grade-count">
                {formatCount.format(grades.totalElements)} sinh viên
              </span>
            )}
          </header>

          {verification && (
            <button type="button" className="btn" disabled={busy} onClick={async () => {
              setBusy(true);
              try {
                const data = await loadGrades();
                setVerified({ load: loadGrades, data });
                setUpdated(undefined);
                setVerification(false);
                announce(`Đã tải lại bảng điểm thi của lớp ${selectedClass.moduleClassCode}.`, "info");
              } catch (error) {
                notifyOperationFailure(error, "kiểm tra điểm thi đã lưu");
              } finally {
                setBusy(false);
              }
            }}>
              Kiểm tra điểm đã lưu
            </button>
          )}
          <fieldset className="course-grade-excel" disabled={busy}>
            {!canEnterScores(selectedClass.status) && (
              <p>Lớp cần chốt đăng ký hoặc hoàn thành trước khi nhập điểm thi.</p>
            )}
            <legend>Nhập điểm hàng loạt</legend>
            <form
              key={selectedClass.id}
              className="course-grade-upload"
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const input = form.elements.namedItem("file");
                if (!canEnterScores(selectedClass.status) ||
                    !(input instanceof HTMLInputElement) || !checkGradeFile(input)) return;
                const data = new FormData(form);
                void run("nhập điểm thi từ Excel", async () => {
                  const changed = await request<CourseGradeResponse[]>("courseGradeImport", selectedClass.id, data);
                  form.reset();
                  return changed;
                }, `Đã nhập điểm thi từ Excel cho lớp ${selectedClass.moduleClassCode}.`, true);
              }}
            >
              <input
                aria-label="Tệp điểm thi Excel"
                name="file"
                type="file"
                accept=".xlsx"
                required
                disabled={!canEnterScores(selectedClass.status)}
                onChange={(event) => event.currentTarget.setCustomValidity("")}
              />
              <button className="btn primary" disabled={verification || !canEnterScores(selectedClass.status)}>Nhập điểm Excel</button>
            </form>
            <button
              className="btn"
              type="button"
              onClick={() =>
                void run("tải mẫu điểm thi", (operation) =>
                  download(
                    API_URLS.courseGrades.template(selectedClass.id),
                    `${selectedClass.moduleClassCode}-diem-thi.xlsx`,
                    undefined,
                    operation,
                  ),
                )
              }
            >
              Tải mẫu Excel
            </button>
          </fieldset>

          {grades ? (
            <>
              {grades.content.length ? (
                <DataTable
                  headers={[
                    "MSSV",
                    "Họ và tên",
                    "Điểm thi",
                    "Tổng kết hệ 10",
                    "Điểm chữ",
                    "Hệ 4",
                    "Cập nhật điểm",
                  ]}
                  rows={gradeRows!.map((row) => ({
                    id: row.enrollmentId,
                    cells: [
                      <span className="course-grade-student-code">
                        {row.studentCode}
                      </span>,
                      row.fullName,
                      <span className="course-grade-score">
                        {formatScore(row.finalExamScore)}
                      </span>,
                      formatScore(row.courseScore10),
                      row.courseScoreLetter,
                      formatScore(row.courseScore4),
                      row.gradeLocked ? (
                        <StatusBadge status="LOCKED" label="Đã khóa điểm" />
                      ) : row.processScore == null ? (
                        <StatusBadge tone="warning" label="Chưa có điểm quá trình" />
                      ) : !canEnterScores(selectedClass.status) ? (
                        <StatusBadge tone="warning" label="Lớp chưa chốt đăng ký" />
                      ) : (
                        <form
                          key={`${row.enrollmentId}:${row.finalExamScore}`}
                          className="course-grade-edit"
                          onSubmit={(event) => {
                            event.preventDefault();
                            const input = event.currentTarget.elements.namedItem("score");
                            if (!(input instanceof HTMLInputElement)) return;
                            const score = Number(input.value);
                            if (
                              !Number.isFinite(score) ||
                              score < 0 ||
                              score > 10
                            ) {
                              input.setCustomValidity("Điểm thi phải từ 0 đến 10.");
                              input.reportValidity();
                              return;
                            }
                            void run(
                              "lưu điểm thi",
                              async () => [
                                await request<CourseGradeResponse>("courseGradeUpdate", row.enrollmentId, {
                                  finalExamScore: score,
                                }),
                              ],
                              `Đã lưu điểm thi cho lượt học của ${row.studentCode} trong lớp ${selectedClass.moduleClassCode}.`,
                            );
                          }}
                        >
                          <input
                            aria-label={`Điểm thi của ${row.studentCode}`}
                            name="score"
                            type="text"
                            inputMode="decimal"
                            pattern={String.raw`(?:[0-9]+(?:\.[0-9]{0,3}0*)?|\.[0-9]{1,3}0*)`}
                            placeholder="Ví dụ 7.5"
                            title="Nhập điểm từ 0 đến 10 với tối đa 3 chữ số thập phân, ví dụ 7.5."
                            onChange={({ currentTarget }) => {
                              currentTarget.setCustomValidity("");
                              if (currentTarget.value.includes(",")) {
                                const caret = currentTarget.selectionStart;
                                currentTarget.value =
                                  currentTarget.value.replaceAll(",", ".");
                                currentTarget.setSelectionRange(caret, caret);
                              }
                            }}
                            required
                            disabled={busy}
                            defaultValue={formatScore(row.finalExamScore, "")}
                          />
                          <button className="btn" disabled={busy || verification}>
                            Lưu
                          </button>
                        </form>
                      ),
                    ],
                  }))}
                />
              ) : (
                <p className="course-grade-state">
                  Không có lượt học phù hợp trong bảng điểm của lớp đã chọn.
                </p>
              )}
              {grades.totalPages > 1 && (
                <nav
                  className="course-grade-pagination"
                  aria-label="Phân trang bảng điểm"
                >
                  <button
                    className="btn"
                    disabled={busy || !page}
                    onClick={() => setPage((value) => value - 1)}
                  >
                    Trang trước
                  </button>
                  <span>
                    Trang {page + 1} / {grades.totalPages}
                  </span>
                  <button
                    className="btn"
                    disabled={busy || grades.last}
                    onClick={() => setPage((value) => value + 1)}
                  >
                    Trang sau
                  </button>
                </nav>
              )}
            </>
          ) : (
            <DataStatus error={result?.error} variant="table" rows={6} columns={7} />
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
