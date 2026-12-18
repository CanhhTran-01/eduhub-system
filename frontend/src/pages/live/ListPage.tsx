import {
  failureNotice,
  notifyOperationFailure,
} from "../../utils/operationFeedback";
import type { PageProps } from "../../types/navigation";
import { useUI } from "../../context/UIContext";
import { useCallback, useEffect, useRef, useState } from "react";
import { catalog, names, type Row, type Action } from "./catalog";
import { readAllPages, useLiveRequest } from "./client";
import { ActionForm, fieldType, show } from "./ActionForm";
import { Detail, Pager } from "../../components/academic-admin/AcademicUI";
import { DirectoryProfile } from "../../components/academic-admin/DirectoryProfile";
import { SemesterCreateAction } from "../../components/academic-admin/SemesterCreateAction";
import { PortalDialog } from "../../components/common/PortalDialog";
import { StatusBadge } from "../../components/common/StatusBadge";
import { FormSkeleton, TableSkeleton } from "../../components/common/Skeleton";
import type {
  LecturerDetailResponse,
  LecturerSimpleResponse,
  PageResponse,
  SemesterResponse,
} from "../../services/api/backendContract";
import { useVietnamDay } from "../../hooks/useVietnamDay";
import { semesterCreationDates } from "../../utils/semesterValidation";
import { useLiveData } from "./LiveData";
import { closePortalDialog } from "../../utils/closePortalDialog";
import { getStatus, usageStatusLabel } from "../../utils/statusLabels";
import "./directory-filters.css";
import {
  AdministrativeClassSelect,
  useAdministrativeClassScopes,
} from "./AdministrativeClassSelect";

const headings: Record<string, [string, string]> = {
  admin: ["Quản lý sinh viên", ""],
  teachers: [
    "Quản lý giảng viên",
    "Tra cứu hồ sơ và thông tin liên hệ của giảng viên.",
  ],
  subjects: ["Danh mục học phần", "Quản lý học phần và điều kiện tiên quyết."],
  terms: [
    "Quản lý kỳ học",
    "Tạo kỳ học và thiết lập thời gian học, thời gian đăng ký.",
  ],
  classes: [
    "Lớp học phần",
    "Tra cứu lớp, điều chỉnh sức chứa hoặc hủy lớp. Quy trình mở lớp nằm ở tab Xếp lịch.",
  ],
};
const short: Record<string, string> = {
  studentUpdate: "Sửa",
  lecturerUpdate: "Cập nhật hồ sơ",
  subjectUpdate: "Sửa",
  subjectSetPrerequisites: "Tiên quyết",
  subjectDelete: "Xóa",
  semesterUpdate: "Cập nhật",
  moduleClassUpdate: "Đổi sức chứa",
};
const statusFields = new Set(["status", "activityStatus", "accountNotificationStatus"]);

function fieldValue(key: string, value: unknown, subject = false) {
  if (statusFields.has(key)) {
    return (
      <StatusBadge
        status={value}
        label={subject && key === "status" ? usageStatusLabel(value) : undefined}
      />
    );
  }
  if (value === true && (key === "isLocked" || key === "lockedGrade")) {
    return <StatusBadge status="LOCKED" label={key === "lockedGrade" ? "Đã khóa điểm" : undefined} />;
  }
  return show(key, value);
}

function ProfileDetails({ row, lecturer }: { row: Row; lecturer: boolean }) {
  const section = (title: string, keys: string[]) => ({
    title,
    items: keys.map((key): [string, string] => [
      names[key],
      show(key, row[key]),
    ]),
  });
  const status = lecturer ? row.status : row.activityStatus;
  return (
    <DirectoryProfile
      kind={lecturer ? "lecturer" : "student"}
      name={show("fullName", row.fullName)}
      code={show(
        lecturer ? "lecturerCode" : "studentCode",
        lecturer ? row.lecturerCode : row.studentCode,
      )}
      status={status}
      sections={[
        section("Thông tin cá nhân", ["dateOfBirth", "citizenId"]),
        section("Liên hệ", ["email", "phone"]),
        lecturer
          ? section("Công tác", [
              "facultyName",
              "facultyCode",
              "recruitmentYear",
            ])
          : section("Học vụ", [
              "majorName",
              "cohortCode",
              "className",
              "trainingType",
              "entranceScore",
              "targetGpa",
              ...("semesterTargetGpa" in row ? ["semesterTargetGpa"] : []),
            ]),
        ...(!lecturer
          ? [
              section("Hồ sơ sinh viên", [
                "academicWarningStatus",
                "academicWarningReason",
                "statusReason",
                "createdAt",
              ]),
            ]
          : []),
      ]}
      teachingSubjects={
        lecturer
          ? ((row.teachingSubjects as
              LecturerDetailResponse["teachingSubjects"] | undefined) ?? [])
          : undefined
      }
    />
  );
}

function enabled(a: Action, row: Row) {
  if (
    a.op.startsWith("moduleClass") &&
    ["CANCELLED", "COMPLETED"].includes(String(row.status))
  )
    return false;
  if (a.op === "semesterUpdate" && (row.isLocked || row.status === "ENDED"))
    return false;
  return !(
    row.status === "INACTIVE" &&
    ["subjectUpdate", "subjectSetPrerequisites", "subjectDeactivate"].includes(
      a.op,
    )
  );
}
export function ListPage({ page, onNavigate }: { page: string } & PageProps) {
  const s = catalog[page],
    request = useLiveRequest();
  const { setPlanningSemesterId } = useUI();
  const listAction = `tải danh sách ${page === "admin" ? "sinh viên" : page === "teachers" ? "giảng viên" : page === "subjects" ? "học phần" : page === "terms" ? "kỳ học" : "lớp học phần"}`;
  const [query, setQuery] = useState(""),
    [index, setIndex] = useState(0),
    [revision, refresh] = useState(0),
    [result, setResult] = useState<PageResponse<Row>>(),
    [error, setError] = useState(""),
    [row, setRow] = useState<Row>(),
    [action, setAction] = useState<Action>(),
    [id, select] = useState<number>(),
    [detailError, setDetailError] = useState("");
  const [detailRevision, retryDetail] = useState(0);
  const [formBusy, setFormBusy] = useState(false);
  const day = useVietnamDay();
  const [creationRevision, refreshCreation] = useState(0);
  const [serverCreationDate, setServerCreationDate] = useState<string>();
  const loadLatestSemester = useCallback(async () => {
    const result = await request<PageResponse<SemesterResponse>>(
      "semestersSearch", undefined, undefined, new URLSearchParams({ page: "0", size: "1" }),
    );
    return semesterCreationDates(result.content) ?? null;
  }, [request]);
  // The API sorts by startDate descending. This lookup is independent of the table filters.
  const creation = useLiveData(page === "terms" ? loadLatestSemester : undefined, creationRevision);
  const earliestCreationDate = serverCreationDate ?? creation?.data?.earliestCreationDate;
  const creationBlocked = !!earliestCreationDate && day < earliestCreationDate;
  const semesterCreation = {
    earliestCreationDate,
    minimumStartDate: creation?.data?.minimumStartDate,
    onRejected(date?: string) {
      if (date) setServerCreationDate(date);
      refreshCreation((n) => n + 1);
    },
  };
  const noticeScope = useRef({ index, query });
  noticeScope.current = { index, query };
  const [classScope, setClassScope] = useState({ majorId: "", cohortId: "" });
  const scopes = useAdministrativeClassScopes(page === "admin");
  const [lookups, setLookups] = useState<Record<string, Row[]>>({});
  useEffect(() => {
    if (page !== "classes") return;
    let active = true;
    for (const [key, op] of [
      ["semesterId", "semestersSearch"],
      ["subjectId", "subjectsSearch"],
      ["lecturerId", "lecturersSearch"],
    ] as const) {
      readAllPages<Row>(request, op, undefined, () => active)
        .then((rows) => {
          if (active) setLookups((old) => ({ ...old, [key]: rows }));
        })
        .catch(() => {
          /* Allow entering a known backend ID when a lookup is unavailable. */
        });
    }
    return () => {
      active = false;
    };
  }, [page, request]);
  const dialog = useRef<HTMLDialogElement>(null),
    modal = !!(id || action);
  // Keep student create/detail dialogs on the same PortalDialog lifecycle as
  // lecturer dialogs so opening, closing, backdrop clicks and the frame stay
  // consistent between both directories.
  const profileDialog = page === "teachers" || page === "admin";
  useEffect(() => {
    if (modal && !profileDialog) dialog.current?.showModal();
  }, [modal, profileDialog]);
  async function fetchList(targetPage = index) {
    const q = new URLSearchParams(query);
    q.set("page", String(targetPage));
    q.set("size", "10");
    if (page === "teachers") {
      const response = await request<PageResponse<LecturerSimpleResponse>>(
        "lecturersSearch",
        undefined,
        undefined,
        q,
      );
      return {
        ...response,
        content: response.content.map((lecturer) => ({ ...lecturer })),
      };
    }
    return request<PageResponse<Row>>(s.list, undefined, undefined, q);
  }
  useEffect(() => {
    let active = true;
    setResult(undefined);
    setError("");
    fetchList()
      .then((r) => {
        if (active) {
          if (index && index >= r.totalPages)
            setIndex(Math.max(0, r.totalPages - 1));
          else setResult(r);
        }
      })
      .catch((e) => {
        if (!active) return;
        const { title, message } = failureNotice(e, listAction);
        setError(`${title}. ${message}`);
        notifyOperationFailure(e, listAction, { shownInline: true });
      });
    return () => {
      active = false;
    };
  }, [request, s, index, query, revision]);
  useEffect(() => {
    if (!id || !s.detail) return;
    let active = true;
    setDetailError("");
    const detail =
      page === "teachers"
        ? request<LecturerDetailResponse>("lecturerGet", id).then(
            (lecturer) => ({ ...lecturer }),
          )
        : request<Row>(s.detail, id);
    detail
      .then((r) => {
        if (active) setRow(r);
      })
      .catch((e) => {
        if (!active) return;
        const action = "tải chi tiết bản ghi";
        const { title, message } = failureNotice(e, action);
        setDetailError(`${title}. ${message}`);
        notifyOperationFailure(e, action, { shownInline: true });
      });
    return () => {
      active = false;
    };
  }, [request, s, id, page, detailRevision]);
  function open(r: Row, a?: Action) {
    setRow(undefined);
    setDetailError("");
    select(Number(r.id));
    setAction(a);
  }
  function clearDialog() {
    select(undefined);
    setRow(undefined);
    setAction(undefined);
    setDetailError("");
    setFormBusy(false);
  }
  function close() {
    closePortalDialog(dialog.current, clearDialog);
  }
  async function refreshAfterAction() {
    if (page === "terms") {
      setServerCreationDate(undefined);
      refreshCreation((n) => n + 1);
    }
    try {
      let loaded = await fetchList();
      if (index && index >= loaded.totalPages) {
        const next = Math.max(0, loaded.totalPages - 1);
        loaded = await fetchList(next);
        if (
          noticeScope.current.index === index &&
          noticeScope.current.query === query
        )
          setIndex(next);
      }
      if (
        noticeScope.current.index === index &&
        noticeScope.current.query === query
      ) {
        setResult(loaded);
        setError("");
      }
      return true;
    } catch {
      setError("Dữ liệu danh sách chưa được cập nhật.");
      return false;
    } finally {
      close();
    }
  }
  const cols = s.columns.split(" "),
    applied = new URLSearchParams(query);
  const linkColumn =
    page === "subjects"
      ? "subjectName"
      : page === "teachers"
        ? "fullName"
        : page === "terms"
          ? "semesterCode"
          : page === "classes"
            ? "moduleClassCode"
            : "";
  const rowActions = s.actions.filter(
    (a) => !a.op.endsWith("ResendNotification"),
  );
  const cell = (k: string, r: Row) =>
    k === "studyRange"
      ? `${show("startDate", r.startDate)} → ${show("endDate", r.endDate)}`
      : k === "registrationRange"
        ? `${show("registrationStart", r.registrationStart)} → ${show("registrationEnd", r.registrationEnd)}`
        : k === "size"
          ? r.currentSize + " / " + r.maxCapacity
          : fieldValue(k, r[k], page === "subjects");
  return (
    <>
      <div className="page-title">
        <div>
          <h1>{headings[page][0]}</h1>
          {headings[page][1] && <p>{headings[page][1]}</p>}
        </div>
        {s.create &&
          (page === "terms" ? (
            <SemesterCreateAction
              availableFrom={creationBlocked ? earliestCreationDate : undefined}
              disabled={creation?.data === undefined}
              onCreate={() => setAction(s.create)}
            />
          ) : (
            <button
              className="btn primary"
              onClick={() => setAction(s.create)}
            >
              {page === "admin" ? "Thêm mới sinh viên" : s.create.title}
            </button>
          ))}
        {page === "classes" && (
          <button
            className="btn primary"
            onClick={() => {
              const semesterId = Number(applied.get("semesterId"));
              if (semesterId > 0) setPlanningSemesterId(semesterId);
              onNavigate("class-planning");
            }}
          >
            Đến quy trình xếp lịch
          </button>
        )}
      </div>
      <section
        className={
          page === "admin"
            ? "card admin-card student-workspace"
            : ["teachers", "subjects"].includes(page)
              ? "card student-workspace"
              : "card"
        }
      >
        {page === "terms" && creation?.error && (
          <p role="alert">
            {creation.error}{" "}
            <button type="button" className="btn" onClick={() => refreshCreation((n) => n + 1)}>
              Tải lại kỳ gần nhất
            </button>
          </p>
        )}
        {page === "admin" && scopes.error && (
          <p role="alert">
            {scopes.error}{" "}
            <button type="button" className="btn" onClick={scopes.retry}>
              Tải lại ngành và khóa
            </button>
          </p>
        )}
        <form
          className="admin-filter directory-filters"
          data-compact={page === "terms"}
          data-subjects={page === "subjects"}
          aria-label="Bộ lọc danh sách"
          key={query}
          onChange={(e) => {
            if (page !== "admin") return;
            const data = new FormData(e.currentTarget);
            setClassScope({
              majorId: String(data.get("majorId") ?? ""),
              cohortId: String(data.get("cohortId") ?? ""),
            });
          }}
          onSubmit={(e) => {
            e.preventDefault();
            const q = new URLSearchParams();
            for (const [k, v] of new FormData(e.currentTarget))
              if (String(v).trim()) q.set(k, String(v).trim());
            setQuery(q.toString());
            setIndex(0);
          }}
        >
          {s.filters.split(" ").map((k) => {
            const scopeOptions =
              page === "admin"
                ? k === "majorId"
                  ? scopes.majorOptions
                  : k === "cohortId"
                    ? scopes.cohortOptions
                    : undefined
                : undefined;
            const options =
              k === "status"
                ? s.status
                : k === "activityStatus"
                  ? "STUDYING DEACTIVATED DELETED"
                  : k === "withoutPrerequisites"
                    ? "true"
                    : k === "credits"
                      ? "1 2 3 4 5"
                      : "";
            return (
              <label
                key={k}
                className={k === "keyword" ? "directory-keyword" : undefined}
              >
                {k === "keyword" && page === "admin"
                  ? "Từ khóa (MSSV hoặc họ tên)"
                  : scopeOptions
                    ? k === "majorId"
                      ? "Ngành"
                      : "Khóa"
                    : page === "admin" && k === "classId"
                      ? "Lớp hành chính"
                      : lookups[k]
                        ? ((
                            {
                              semesterId: "Kỳ học",
                              subjectId: "Học phần",
                              lecturerId: "Giảng viên",
                            } as Record<string, string>
                          )[k] ?? names[k])
                        : names[k]}
                {scopeOptions ? (
                  <select name={k} defaultValue={applied.get(k) ?? ""}>
                    <option value="">
                      {scopes.loading && !scopes.error ? "Đang tải…" : "Tất cả"}
                    </option>
                    {scopeOptions.map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                ) : page === "admin" && k === "classId" ? (
                  <AdministrativeClassSelect
                    key={`${classScope.majorId}:${classScope.cohortId}`}
                    majorId={classScope.majorId}
                    cohortId={classScope.cohortId}
                    name="classId"
                    compact
                    initialValue={
                      classScope.majorId === applied.get("majorId") &&
                      classScope.cohortId === applied.get("cohortId")
                        ? (applied.get("classId") ?? "")
                        : ""
                    }
                  />
                ) : lookups[k] ? (
                  <select name={k} defaultValue={applied.get(k) ?? ""}>
                    <option value="">Tất cả</option>
                    {lookups[k].map((r) => (
                      <option key={Number(r.id)} value={Number(r.id)}>
                        {k === "semesterId"
                          ? show("semesterName", r.semesterName)
                          : k === "subjectId"
                            ? r.subjectCode + " · " + r.subjectName
                            : r.lecturerCode + " · " + r.fullName}
                      </option>
                    ))}
                  </select>
                ) : options ? (
                  <select name={k} defaultValue={applied.get(k) ?? ""}>
                    <option value="">Tất cả</option>
                    {options.split(" ").map((o) => (
                      <option key={o} value={o}>
                        {page === "subjects" && k === "status"
                          ? usageStatusLabel(o)
                          : statusFields.has(k)
                            ? getStatus(o).label
                            : o === "true" ? "Có" : o}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    name={k}
                    defaultValue={applied.get(k) ?? ""}
                    type={fieldType(k)}
                    min="1"
                    placeholder={
                      k === "keyword"
                        ? page === "admin"
                          ? "Nhập MSSV hoặc họ tên…"
                          : page === "teachers"
                            ? "Nhập mã hoặc tên giảng viên…"
                            : page === "terms"
                              ? "Nhập mã hoặc tên kỳ học…"
                              : page === "classes"
                                ? "Nhập mã lớp hoặc tên học phần…"
                                : "Nhập mã hoặc tên học phần…"
                        : k === "facultyCode"
                          ? "Ví dụ CNTT"
                          : undefined
                    }
                  />
                )}
              </label>
            );
          })}
          <div className="directory-filter-actions">
            <button className="btn primary">Tìm kiếm</button>
            <button
              className="btn"
              type="reset"
              onClick={() => {
                setQuery("");
                setClassScope({ majorId: "", cohortId: "" });
                setIndex(0);
              }}
            >
              Xóa bộ lọc
            </button>
          </div>
        </form>
        {result ? <div className="table-scroll">
          <table
            className={
              page === "admin"
                ? "admin-table"
                : `management-table${page === "classes" ? " module-class-table" : ""}`
            }
          >
            <thead>
              <tr>
                {cols.map((k) => (
                  <th key={k}>
                    {page === "admin" && k === "activityStatus"
                      ? "Trạng thái"
                      : names[k]}
                  </th>
                ))}
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody className={result ? "portal-result-enter" : undefined}>
              {result?.content.map((r) => (
                <tr key={Number(r.id)}>
                  {cols.map((k) => (
                    <td key={k}>
                      {k === linkColumn ? (
                        <button className="text-link" onClick={() => open(r)}>
                          {cell(k, r)}
                        </button>
                      ) : (
                        cell(k, r)
                      )}
                    </td>
                  ))}
                  {
                    <td>
                      <div className="management-actions">
                        {["admin", "teachers"].includes(page) && (
                          <button className="btn" onClick={() => open(r)}>
                            Xem
                          </button>
                        )}
                        {rowActions.map((a) => (
                          <button
                            className="btn"
                            key={a.op}
                            disabled={!enabled(a, r)}
                            onClick={() => open(r, a)}
                          >
                            {short[a.op] ?? a.title}
                          </button>
                        ))}
                      </div>
                    </td>
                  }
                </tr>
              ))}
            </tbody>
          </table>
        </div> : !error ? <TableSkeleton rows={10} columns={cols.length + 1} /> : null}
        {error ? (
          <p className="empty-state">
            {error}{" "}
            <button className="btn" onClick={() => refresh((n) => n + 1)}>
              Thử lại
            </button>
          </p>
        ) : result && !result.content.length ? (
          <p className="empty-state">Không tìm thấy kết quả phù hợp.</p>
        ) : null}
        {result && (
          <Pager total={result.totalElements} page={index} setPage={setIndex} />
        )}
      </section>
      {modal && profileDialog && (
        <PortalDialog
          dialogRef={dialog}
          className="directory-profile-dialog"
          title={
            action?.title ??
            (page === "teachers" ? "Chi tiết giảng viên" : "Chi tiết sinh viên")
          }
          subtitle={
            action?.op === "lecturerUpdate" && row
              ? `${row.fullName} · ${row.lecturerCode}`
              : undefined
          }
          busy={formBusy}
          onClose={clearDialog}
        >
          {id && !row ? (
            detailError ? (
              <>
                <p role="alert">{detailError}</p>
                <button
                  type="button"
                  className="btn"
                  onClick={() => retryDetail((value) => value + 1)}
                >
                  Thử lại
                </button>
              </>
            ) : (
              <TableSkeleton rows={3} columns={2} />
            )
          ) : action ? (
            <ActionForm
              action={action}
              row={row}
              cancel={close}
              done={refreshAfterAction}
              showTitle={false}
              onBusyChange={setFormBusy}
            />
          ) : row ? (
            <ProfileDetails row={row} lecturer={page === "teachers"} />
          ) : null}
        </PortalDialog>
      )}
      {modal && !profileDialog && (
        <dialog
          className={`dialog record-dialog live-dialog${action && action.op === s.create?.op ? " academic-create-dialog" : ""}`}
          ref={dialog}
          aria-label={action?.title ?? "Chi tiết"}
          onCancel={(e) => {
            e.preventDefault();
            if (!dialog.current?.querySelector("form[aria-busy=true]")) close();
          }}
        >
          {id && !row ? (
            detailError ? (
              <>
                <p role="alert">{detailError}</p>
                <button className="btn" onClick={close}>
                  Đóng
                </button>
              </>
            ) : (
              <FormSkeleton fields={4} />
            )
          ) : action ? (
            <ActionForm
              action={action}
              row={row}
              cancel={close}
              done={refreshAfterAction}
              semesterCreation={action.op === "semesterCreate" ? semesterCreation : undefined}
            />
          ) : (
            <>
              <h2>
                Chi tiết ·{" "}
                {String(
                  row?.fullName ??
                    row?.subjectName ??
                    row?.semesterName ??
                    row?.moduleClassCode ??
                    "",
                )}
              </h2>
              <Detail
                items={Object.entries(row ?? {}).map(([k, v]) => [
                  names[k] ?? k,
                  fieldValue(k, v, page === "subjects"),
                ])}
              />
              <div className="dialog-actions">
                <button className="btn" onClick={close}>
                  Đóng
                </button>
                {s.actions
                  .filter((a) => a.op.endsWith("ResendNotification"))
                  .map((a) => (
                    <button
                      key={a.op}
                      className="btn primary"
                      onClick={() => setAction(a)}
                    >
                      {a.title}
                    </button>
                  ))}
              </div>
            </>
          )}
        </dialog>
      )}
    </>
  );
}
