import { announce, beginOperation } from "../../utils/notifications";
import { ApiError } from "../../services/api/httpClient";
import { notifyOperationFailure } from "../../utils/operationFeedback";
import { useCallback, useId, useState } from "react";
import { Card, StatusBadge } from "../../components/common";
import { PortalDialog } from "../../components/common/PortalDialog";
import type {
  ModuleClassRosterResponse,
  ModuleClassSimpleResponse,
  PageResponse,
  ProcessScoreRosterResponse,
  UpdateProcessScoreRequest,
} from "../../services/api/backendContract";
import type { PageProps } from "../../types/navigation";
import { exportCsv } from "../../utils/exportCsv";
import { formatScore } from "../../utils/formatScore";
import { API_URLS } from "../../services/api/backendContract";
import { useLiveRequest, useLiveSpreadsheet } from "./client";
import {
  DataStatus,
  DataTable,
  SemesterPicker,
  useLiveData,
  useSemesters,
} from "./LiveData";
import { canEnterScores, checkGradeFile } from "./gradeFeedback";
import "./teaching-page.css";

const headers = [
  "MSSV",
  "Họ và tên",
  "TP1",
  "TP2",
  "Điểm quá trình",
  "Ghi chú",
];

export function TeachingPage({
  grading,
  onNavigate,
}: { grading: boolean } & PageProps) {
  const request = useLiveRequest();
  const terms = useSemesters();
  const [selected, setSemester] = useState<string>();
  const [selectedClass, setClass] = useState<ModuleClassSimpleResponse>();
  const classId = selectedClass?.id;
  const [page, setPage] = useState(0);
  const semester =
    selected ??
    String(
      terms?.data?.find((term) => term.status === "ONGOING")?.id ??
        terms?.data?.[0]?.id ??
        "",
    );
  const load = useCallback(
    () =>
      request<PageResponse<ModuleClassSimpleResponse>>(
        "rosterOptions",
        Number(semester),
        undefined,
        new URLSearchParams({ page: String(page) }),
      ),
    [request, semester, page],
  );
  const classes = useLiveData(semester ? load : undefined);
  const loadRoster = useCallback(
    () => request<ModuleClassRosterResponse>("classRoster", classId),
    [request, classId],
  );
  const roster = useLiveData(!grading && classId ? loadRoster : undefined);
  return (
    <div className="teaching-workspace">
      <h1>{grading ? "Quản lý điểm quá trình" : "Lớp học phần của tôi"}</h1>
      <Card className="teaching-assignments">
        <div className="teaching-toolbar">
          <div>
            <h2>Lớp được phân công</h2>
            {classes?.data && (
              <p>{classes.data.totalElements} lớp trong học kỳ</p>
            )}
          </div>
          {terms?.data ? (
            <SemesterPicker
              semesters={terms.data}
              value={semester}
              onChange={(value) => {
                setSemester(value);
                setClass(undefined);
                setPage(0);
              }}
            />
          ) : (
            <DataStatus error={terms?.error} variant="form" rows={2} />
          )}
        </div>
        {semester &&
          (classes?.data ? (
            <>
              <DataTable
                headers={[
                  "Mã lớp",
                  "Học phần",
                  "Sĩ số",
                  "Trạng thái",
                  "Thao tác",
                ]}
                rows={classes.data.content.map((r) => ({
                  id: r.id,
                  cells: [
                    <span className="teaching-class-code">
                      {r.moduleClassCode}
                    </span>,
                    <strong>{r.subjectName}</strong>,
                    <span className="teaching-capacity">
                      {r.currentSize} / {r.maxCapacity}
                    </span>,
                    <StatusBadge status={r.status} />,
                    <button
                      className="btn teaching-class-action"
                      aria-haspopup={!grading || canEnterScores(r.status) ? "dialog" : undefined}
                      onClick={() => {
                        if (grading && !canEnterScores(r.status)) {
                          announce(
                            "Chỉ lớp đã chốt đăng ký hoặc đã hoàn thành mới được nhập điểm quá trình.",
                            "warning",
                            `Chưa thể nhập điểm quá trình cho lớp ${r.moduleClassCode}`,
                            { key: `processScores.classPhaseNotAllowed:${r.id}` },
                          );
                          return;
                        }
                        setClass(r);
                      }}
                    >
                      {grading ? "Nhập điểm" : "Xem danh sách"}
                    </button>,
                  ],
                }))}
              />
              {classes.data.totalPages > 1 && (
                <nav
                  className="teaching-pagination"
                  aria-label="Phân trang lớp học phần"
                >
                  <button
                    className="btn"
                    disabled={!page}
                    onClick={() => setPage((n) => n - 1)}
                  >
                    Trang trước
                  </button>
                  <span>
                    Trang {page + 1} / {classes.data.totalPages}
                  </span>
                  <button
                    className="btn"
                    disabled={classes.data.last}
                    onClick={() => setPage((n) => n + 1)}
                  >
                    Trang sau
                  </button>
                </nav>
              )}
            </>
          ) : (
            <DataStatus error={classes?.error} variant="table" rows={6} columns={5} />
          ))}
        {!grading && (
          <div className="teaching-footer">
            <button className="btn" onClick={() => onNavigate("grades")}>
              Quản lý điểm quá trình →
            </button>
          </div>
        )}
      </Card>
      {grading && selectedClass && (
        <ProcessScoreDialog
          key={selectedClass.id}
          moduleClass={selectedClass}
          onClose={() => setClass(undefined)}
        />
      )}
      {!grading && selectedClass && (
        <PortalDialog
          key={selectedClass.id}
          title="Danh sách sinh viên"
          subtitle={selectedClass.moduleClassCode}
          className="teaching-student-roster"
          onClose={() => setClass(undefined)}
        >
          {roster?.data ? (
            <RosterTable
              classId={selectedClass.id}
              classCode={selectedClass.moduleClassCode}
              students={roster.data.students}
              subjectName={roster.data.moduleClass.subjectName}
              classStatus={roster.data.moduleClass.status}
            />
          ) : (
            <DataStatus error={roster?.error} variant="table" rows={6} columns={5} />
          )}
        </PortalDialog>
      )}
    </div>
  );
}

function RosterTable({
  classId,
  classCode,
  students,
  subjectName,
  classStatus,
}: {
  classId: number;
  classCode: string;
  students: ModuleClassRosterResponse["students"];
  subjectName: string | null;
  classStatus: ModuleClassSimpleResponse["status"];
}) {
  const download = useLiveSpreadsheet();
  const [busy, setBusy] = useState(false);
  async function exportRoster() {
    setBusy(true);

    try {
      await download(
        API_URLS.moduleClassRosters.exportStudents(classId),
        `danh-sach-lop-${classId}.xlsx`,
        {
          method: "POST",
          body: JSON.stringify({}),
        },
      );
    } catch (e) {
      notifyOperationFailure(e, `xuất danh sách sinh viên lớp ${classCode}`);
    } finally {
      setBusy(false);
    }
  }
  const hasNotes = students.some((row) => !!row.note?.trim());
  return (
    <>
      <div className="teaching-roster-tools">
        <div>
          {subjectName && <strong>{subjectName}</strong>}
          <p>{students.length} sinh viên</p>
        </div>
        <StatusBadge status={classStatus} />
        <button
          className="btn"
          type="button"
          disabled={busy}
          onClick={() => void exportRoster()}
        >
          {busy ? "Đang xuất…" : "Xuất Excel"}
        </button>
      </div>
      {students.length ? (
        <DataTable
          headers={hasNotes ? headers : headers.slice(0, -1)}
          rows={students.map((row) => ({
            id: row.enrollmentId,
            cells: [
              <span className="teaching-class-code">{row.studentCode}</span>,
              <strong>{row.fullName}</strong>,
              ...[
                row.componentScore1,
                row.componentScore2,
                row.processScore,
              ].map((score) =>
                formatScore(score),
              ),
              ...(hasNotes ? [row.note?.trim() || "—"] : []),
            ],
          }))}
        />
      ) : (
        <p className="empty-state">Lớp này chưa có sinh viên.</p>
      )}
    </>
  );
}

type Draft = {
  componentScore1?: string;
  componentScore2?: string;
  note?: string;
};

function ProcessScoreDialog({
  moduleClass,
  onClose,
}: {
  moduleClass: ModuleClassSimpleResponse;
  onClose: () => void;
}) {
  const classId = moduleClass.id;
  const request = useLiveRequest();
  const download = useLiveSpreadsheet();
  const excelFormId = useId();
  const [revision, reload] = useState(0);
  const load = useCallback(
    () => request<ProcessScoreRosterResponse>("scoreRoster", classId),
    [request, classId],
  );
  const result = useLiveData(load, revision);
  const [savedRoster, setSavedRoster] = useState<ProcessScoreRosterResponse>();
  const roster = savedRoster ?? result?.data;
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [showExcel, setShowExcel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const changedCount = Object.keys(drafts).length;
  function update(id: number, key: keyof Draft, value: string) {
    setDrafts((old) => ({ ...old, [id]: { ...old[id], [key]: value } }));
  }
  async function run(
    action: string,
    work: (operation: ReturnType<typeof beginOperation>) => Promise<void>,
    success?: string,
    atomicImport = false,
  ) {
    if (busy) return;
    const scope = `${action} cho lớp ${moduleClass.moduleClassCode}`;
    const operation = beginOperation(`Đang ${scope}…`);
    setBusy(true);
    try {
      await work(operation);
      if (success) operation.finish(success);
      else operation.cancel();
    } catch (error) {
      if (error instanceof ApiError && error.outcomeUnknown) setNeedsVerification(true);
      notifyOperationFailure(error, scope, { operation, atomicImport });
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (needsVerification) return;
    await run("lưu điểm quá trình", async () => {
      const students = Object.entries(drafts).map(([id, draft]) => {
        const row: UpdateProcessScoreRequest = { enrollmentId: Number(id) };
        for (const key of ["componentScore1", "componentScore2"] as const) {
          const value = draft[key];
          if (value !== undefined)
            row[key] = value === "" ? null : Number(value);
        }
        if (draft.note !== undefined) row.note = draft.note;
        return row;
      });
      setSavedRoster(
        await request<ProcessScoreRosterResponse>("updateScores", classId, {
          students,
        }),
      );
      setDrafts({});
    }, `Đã cập nhật điểm quá trình cho lớp ${moduleClass.moduleClassCode}.`);
  }
  return (
    <PortalDialog
      title="Bảng điểm quá trình"
      subtitle={`${moduleClass.moduleClassCode} · ${moduleClass.subjectName}`}
      onClose={onClose}
      busy={busy}
      wide
    >
      {roster ? (
        <>
          <div className="teaching-score-tools">
            <StatusBadge status={roster.moduleClass.status} />
            {needsVerification && (
              <button type="button" className="btn" disabled={busy} onClick={() => void run(
                "cập nhật danh sách nhập điểm", async () => {
                  setSavedRoster(await load());
                  setNeedsVerification(false);
                }, `Đã tải lại điểm quá trình của lớp ${moduleClass.moduleClassCode}.`,
              )}>
                Kiểm tra điểm đã lưu
              </button>
            )}
            <button
              className="btn"
              type="button"
              aria-expanded={showExcel}
              aria-controls={showExcel ? excelFormId : undefined}
              disabled={busy || !!changedCount}
              onClick={() => setShowExcel((shown) => !shown)}
            >
              Nhập điểm từ Excel
            </button>
          </div>
          {showExcel && (
            <form
              id={excelFormId}
              className="teaching-score-import"
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const input = form.elements.namedItem("file");
                if (needsVerification || !(input instanceof HTMLInputElement) || !checkGradeFile(input)) return;
                const data = new FormData(form);
                void run("nhập điểm quá trình từ Excel", async () => {
                  setSavedRoster(
                    await request<ProcessScoreRosterResponse>(
                      "importScores",
                      classId,
                      data,
                    ),
                  );
                  form.reset();
                  setShowExcel(false);
                }, `Đã nhập điểm quá trình từ Excel cho lớp ${moduleClass.moduleClassCode}.`, true);
              }}
            >
              <fieldset
                className="teaching-score-file-tools"
                disabled={busy || !!changedCount}
              >
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    void run("tải mẫu điểm quá trình", (operation) =>
                      download(
                        API_URLS.processScores.template(classId),
                        `mau-diem-${classId}.xlsx`,
                        undefined,
                        operation,
                      ),
                    )
                  }
                >
                  Tải mẫu điểm
                </button>
                <label>
                  Tệp điểm Excel
                  <input
                    name="file"
                    type="file"
                    accept=".xlsx"
                    required
                    disabled={!roster.students.length}
                    onChange={(event) => event.currentTarget.setCustomValidity("")}
                  />
                </label>
                <button
                  className="btn primary"
                  disabled={needsVerification || !roster.students.length}
                  type="submit"
                >
                  Nhập điểm Excel
                </button>
              </fieldset>
            </form>
          )}
          {roster.students.length ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <fieldset className="teaching-score-fields" disabled={busy}>
                <DataTable
                  headers={headers}
                  rows={roster.students.map((row) => {
                    const draft = drafts[row.enrollmentId];
                    return {
                      id: row.enrollmentId,
                      cells: [
                        <span className="teaching-class-code">
                          {row.studentCode}
                        </span>,
                        <strong>{row.fullName}</strong>,
                        ...(
                          ["componentScore1", "componentScore2"] as const
                        ).map((key, i) => (
                          <input
                            aria-label={`TP${i + 1} · ${row.studentCode}`}
                            type="number"
                            min="0"
                            max="10"
                            step="0.001"
                            value={draft?.[key] ?? formatScore(row[key], "")}
                            onChange={(e) =>
                              update(row.enrollmentId, key, e.target.value)
                            }
                          />
                        )),
                        formatScore(row.processScore),
                        <input
                          aria-label={`Ghi chú · ${row.studentCode}`}
                          maxLength={500}
                          value={draft?.note ?? row.note}
                          onChange={(e) =>
                            update(row.enrollmentId, "note", e.target.value)
                          }
                        />,
                      ],
                    };
                  })}
                />
                <div className="teaching-score-actions">
                  <span role="status">
                    {needsVerification ? (
                      <StatusBadge tone="warning" label="Cần kiểm tra điểm đã lưu" />
                    ) : changedCount ? (
                      <StatusBadge
                        tone="warning"
                        label={`Chưa lưu thay đổi · ${changedCount} sinh viên`}
                      />
                    ) : (
                      `${roster.students.length} sinh viên`
                    )}
                  </span>
                  <button className="btn primary" disabled={needsVerification || !changedCount}>
                    Lưu điểm
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={!roster.students.length}
                    onClick={() =>
                      exportCsv(
                        `diem-${roster.moduleClass.moduleClassCode}.csv`,
                        [
                          headers,
                          ...roster.students.map((row) => [
                            row.studentCode,
                            row.fullName,
                            formatScore(row.componentScore1, ""),
                            formatScore(row.componentScore2, ""),
                            formatScore(row.processScore, ""),
                            row.note,
                          ]),
                        ],
                      )
                    }
                  >
                    Xuất CSV điểm đã lưu
                  </button>
                </div>
              </fieldset>
            </form>
          ) : (
            <p className="teaching-score-empty">
              Không có lượt học đang đăng ký đủ điều kiện nhập điểm quá trình trong lớp này.
            </p>
          )}
        </>
      ) : (
        <>
          <DataStatus error={result?.error} variant="table" rows={6} columns={6} />
          {result?.error && (
            <button
              className="btn"
              type="button"
              onClick={() => reload((n) => n + 1)}
            >
              Thử lại
            </button>
          )}
        </>
      )}
    </PortalDialog>
  );
}
