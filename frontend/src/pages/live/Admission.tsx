import { useCallback, useEffect, useState } from "react";
import {
  ClipboardList,
  Download,
  FileSpreadsheet,
  Mail,
  Pencil,
  Plus,
} from "lucide-react";
import { PortalDialog } from "../../components/common/PortalDialog";
import { StatusBadge } from "../../components/common/StatusBadge";
import { Skeleton, TableSkeleton } from "../../components/common/Skeleton";
import { useUI } from "../../context/UIContext";
import { beginOperation } from "../../utils/notifications";
import { failureNotice, notifyOperationFailure } from "../../utils/operationFeedback";
import { currentVietnamYear } from "../../utils/formatDate";
import { admissionConfirmationNotice } from "./admissionFeedback";
import {
  API_URLS,
  type AdmissionCapacity,
  type AdmissionConfirmationResponse,
  type AdmissionPlanLookupResponse,
  type AdmissionPlanResponse,
  type AdmissionScenario,
  type CohortResponse,
  type ConfirmAdmissionEnrollmentRequest,
  type CreateCohortRequest,
  type MajorResponse,
  type UpdateCohortEndYearRequest,
} from "../../services/api/backendContract";
import { ApiError } from "../../services/api/httpClient";
import { AdmissionApplicants } from "./AdmissionApplicants";
import { AdmissionDelivery } from "./AdmissionDelivery";
import { DataStatus, useLiveData } from "./LiveData";
import { errorMap } from "./ActionForm";
import { useLiveRequest, useLiveSpreadsheet } from "./client";
import "./admission.css";

type Panel = "cohort" | "cohortEndYear" | "upload" | "applicants" | "delivery" | "confirm";

export function Admission() {
  const request = useLiveRequest();
  const download = useLiveSpreadsheet();
  const { notify } = useUI();
  const [cohortId, setCohortId] = useState("");
  const [majorId, setMajorId] = useState("");
  const [savedCohorts, setSavedCohorts] = useState<CohortResponse[]>([]);
  const [catalogRevision, refreshCatalog] = useState(0);
  const [scopeRevision, refreshScope] = useState(0);
  const [applicantsRevision, refreshApplicants] = useState(0);
  const [savedPlan, setSavedPlan] = useState<AdmissionPlanResponse>();
  const [confirmation, setConfirmation] =
    useState<AdmissionConfirmationResponse>();
  const [panel, setPanel] = useState<Panel>();
  const [busy, setBusy] = useState(false);
  const [planStale, setPlanStale] = useState(false);
  const [error, setError] = useState<{ cause: ApiError; action: string }>();

  const cohorts = useLiveData(
    useCallback(() => request<CohortResponse[]>("cohortOptions"), [request]),
    catalogRevision,
    false,
    { keepPreviousData: true },
  );
  const majors = useLiveData(
    useCallback(() => request<MajorResponse[]>("majorOptions"), [request]),
    catalogRevision,
    false,
    { keepPreviousData: true },
  );
  const capacity = useLiveData(
    useCallback(
      () => request<AdmissionCapacity>("admissionConfiguration"),
      [request],
    ),
    catalogRevision,
  );
  const cohortsList = cohorts?.data ?? [];
  const cohortOptions = [
    ...savedCohorts.filter((saved) => !cohortsList.some(({ id }) => id === saved.id)),
    ...cohortsList.map((item) => savedCohorts.find(({ id }) => id === item.id) ?? item),
  ];
  useEffect(() => {
    if (cohorts?.data && !cohorts.pending && !cohorts.error) {
      setSavedCohorts((current) => current.length ? [] : current);
    }
  }, [cohorts?.data, cohorts?.pending, cohorts?.error]);
  const hasScope = Boolean(cohortId && majorId);
  const loadPlan = useCallback(
    () =>
      request<AdmissionPlanLookupResponse>(
        "admissionByScope",
        undefined,
        undefined,
        new URLSearchParams({ cohortId, majorId }),
      ),
    [request, cohortId, majorId],
  );
  const lookup = useLiveData(hasScope ? loadPlan : undefined, scopeRevision);
  const plan = savedPlan ?? lookup?.data?.plan;
  const applicantsLookup = useLiveData(
    panel === "applicants" ? loadPlan : undefined,
    applicantsRevision,
  );
  const refreshedPlan = applicantsLookup?.data?.plan;
  const applicantsPlan = refreshedPlan && plan?.id === refreshedPlan.id && plan.revision > refreshedPlan.revision
    ? plan
    : refreshedPlan;
  useEffect(() => {
    if (refreshedPlan)
      setSavedPlan((current) => current?.id === refreshedPlan.id && current.revision > refreshedPlan.revision
        ? current
        : refreshedPlan);
  }, [refreshedPlan]);
  const shownCapacity =
    plan?.capacity ?? (!hasScope || plan === null ? capacity?.data : undefined);
  const cohort = cohortOptions.find(({ id }) => String(id) === cohortId);
  const major = majors?.data?.find(({ id }) => String(id) === majorId);
  const scopeLabel = [cohort?.cohortCode, major?.majorName]
    .filter(Boolean)
    .join(" · ");
  const outdated = error?.cause.code === 4132 || error?.cause.code === 4141;
  const inlineFailure = error && failureNotice(error.cause, error.action);
  const errorDetails = Object.entries(errorMap(error?.cause))
    .filter(([, detail]) => detail !== inlineFailure?.message);

  function open(next?: Panel) {
    setError(undefined);
    if (next === "applicants") refreshApplicants((value) => value + 1);
    setPanel(next);
  }

  function selectScope(nextCohortId: string, nextMajorId: string) {
    setCohortId(nextCohortId);
    setMajorId(nextMajorId);
    setSavedPlan(undefined);
    setPlanStale(false);
    setConfirmation(undefined);
    open();
  }

  function reloadPlan() {
    setSavedPlan(undefined);
    setPlanStale(false);
    refreshScope((revision) => revision + 1);
    open();
  }

  async function run(action: string, work: (operation: ReturnType<typeof beginOperation>) => Promise<void>) {
    if (busy) return;
    const context = scopeLabel && panel !== "cohort" && panel !== "cohortEndYear"
      ? `${action} (${scopeLabel})`
      : action;
    const operation = beginOperation(`Đang ${context}…`);
    setBusy(true);
    setError(undefined);
    try {
      await work(operation);
      operation.cancel();
    } catch (failure) {
      const shownInline = panel && failure instanceof ApiError &&
        (failure.errors.length > 0 || failure.code === 4132 || failure.code === 4141 ||
          (panel === "cohortEndYear" && (failure.code === 4126 || failure.code === 4127))) &&
        !failureNotice(failure, context).suppressed;
      if (shownInline) setError({ cause: failure, action: context });
      notifyOperationFailure(failure, context, {
        operation,
        shownInline: shownInline ? true : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  async function createCohort(body: CreateCohortRequest, operation: ReturnType<typeof beginOperation>) {
    const created = await request<CohortResponse>(
      "cohortCreate",
      undefined,
      body,
    );
    updateCohortCatalog(created);
    selectScope(String(created.id), majorId);
    operation.finish(`Đã tạo khóa tuyển sinh ${created.cohortCode}.`);
  }

  async function updateCohortEndYear(
    id: number,
    body: UpdateCohortEndYearRequest,
    operation: ReturnType<typeof beginOperation>,
  ) {
    const updated = await request<CohortResponse>("cohortUpdateEndYear", id, body);
    updateCohortCatalog(updated);
    open();
    operation.finish(`Đã cập nhật năm kết thúc của khóa ${updated.cohortCode}.`);
  }

  function updateCohortCatalog(saved: CohortResponse) {
    setSavedCohorts((current) => [saved, ...current.filter(({ id }) => id !== saved.id)]);
    refreshCatalog((revision) => revision + 1);
  }

  async function upload(file: File, operation: ReturnType<typeof beginOperation>) {
    const data = new FormData();
    data.set("file", file);
    if (plan) data.set("expectedRevision", String(plan.revision));
    else {
      data.set("majorId", majorId);
      data.set("cohortId", cohortId);
    }
    const updated = await request<AdmissionPlanResponse>(
      plan ? "admissionApplicants" : "admissionPlanImport",
      plan?.id,
      data,
    );
    setSavedPlan(updated);
    setConfirmation(undefined);
    open();
    const invalid = updated.applicants.filter(({ state }) => state === "INVALID" || state === "CONFLICT");
    const details = [
      ...updated.warnings,
      ...invalid.map(({ rowNumber, state }) => `Dòng Excel ${rowNumber} · ${state === "INVALID" ? "Hồ sơ không hợp lệ" : "Hồ sơ xung đột"}`),
    ];
    const message = [
      updated.canSelectScenario && updated.selectedClassCount == null ? "Hãy chọn phương án phân lớp để tiếp tục." : "",
      invalid.length ? `Có ${invalid.length} hồ sơ cần kiểm tra trong phương án.` : "",
    ].filter(Boolean).join(" ");
    operation.finish(message, details.length ? "warning" : "success",
      plan ? "Đã bổ sung hồ sơ nhập học" : "Đã đọc danh sách trúng tuyển", { details });
  }

  const titles: Record<Panel, string> = {
    cohort: "Tạo niên khóa mới",
    cohortEndYear: "Sửa năm kết thúc",
    upload: plan ? "Bổ sung hồ sơ từ Excel" : "Nhập danh sách trúng tuyển",
    applicants: "Danh sách hồ sơ",
    delivery: "Tiến độ và chi tiết thông báo",
    confirm: "Xác nhận nhập học",
  };
  return (
    <section className="admission-workspace">
      <header className="page-title admission-heading">
        <div>
          <h1>Phân luồng nhập học</h1>
          <p>
            Chọn phương án phân lớp phù hợp trước khi xác nhận sinh viên nhập
            học.
          </p>
        </div>
        {shownCapacity ? (
          <div
            className="admission-capacity"
            aria-label="Quy tắc sĩ số phân lớp"
          >
            <span>
              <small>Tối thiểu mỗi lớp</small>
              <strong>{shownCapacity.minimum} sinh viên</strong>
            </span>
            <span>
              <small>Tối đa mỗi lớp</small>
              <strong>{shownCapacity.maximum} sinh viên</strong>
            </span>
            <span>
              <small>Suất dự bị mỗi lớp</small>
              <strong>{shownCapacity.reserve} suất</strong>
            </span>
          </div>
        ) : capacity?.error && (!hasScope || plan === null) && (
          <div className="admission-note">
            <DataStatus error={capacity.error} />
            <button type="button" className="btn" onClick={() => refreshCatalog((n) => n + 1)}>
              Thử lại
            </button>
          </div>
        )}
      </header>

      <div className="admission-scope">
        <label>
          Khóa tuyển sinh
          <select
            value={cohortId}
            disabled={busy || !cohortOptions.length}
            onChange={(event) => selectScope(event.target.value, majorId)}
          >
            <option value="">
              {cohorts?.pending ? "Đang tải khóa…" : "Chọn khóa"}
            </option>
            {cohortOptions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.cohortCode}
                {item.startYear != null &&
                  item.endYear != null &&
                  ` · ${item.startYear}–${item.endYear}`}
              </option>
            ))}
          </select>
        </label>
        <label>
          Ngành đào tạo
          <select
            value={majorId}
            disabled={busy || !majors?.data?.length}
            onChange={(event) => selectScope(cohortId, event.target.value)}
          >
            <option value="">
              {majors?.pending ? "Đang tải ngành…" : "Chọn ngành"}
            </option>
            {majors?.data?.map((item) => (
              <option key={item.id} value={item.id}>
                {item.majorCode} · {item.majorName}
              </option>
            ))}
          </select>
        </label>
        <div className="admission-actions admission-cohort-actions">
          <button
            type="button"
            className="btn"
            aria-haspopup="dialog"
            disabled={busy}
            onClick={() => open("cohort")}
          >
            <Plus size={16} aria-hidden="true" /> Tạo niên khóa mới
          </button>
          <button
            type="button"
            className="btn"
            aria-haspopup="dialog"
            disabled={busy || cohort?.startYear == null}
            onClick={() => open("cohortEndYear")}
          >
            <Pencil size={16} aria-hidden="true" /> Sửa năm kết thúc
          </button>
        </div>
        {(majors?.error || cohorts?.error) && (
          <div className="admission-scope-error">
            <p role="alert">{majors?.error || cohorts?.error}</p>
            <button
              type="button"
              className="btn"
              onClick={() => refreshCatalog((n) => n + 1)}
            >
              Tải lại danh mục
            </button>
          </div>
        )}
      </div>

      {confirmation && (
        <dl className="admission-metrics" aria-label="Kết quả lần xác nhận vừa rồi">
          <div><dt>Đã nhập học</dt><dd>{confirmation.enrolled}</dd></div>
          <div><dt>Thất bại</dt><dd>{confirmation.failed}</dd></div>
          <div><dt>Bỏ qua</dt><dd>{confirmation.skipped}</dd></div>
        </dl>
      )}

      {plan ? (
        <section
          className="admission-overview"
          aria-labelledby="admission-overview-heading"
        >
          <header className="admission-overview-heading">
            <h2 id="admission-overview-heading">{scopeLabel}</h2>
            <StatusBadge status={plan.state} />
          </header>
          <dl className="admission-metrics">
            {[
              ["Hồ sơ", plan.applicants.length],
              [
                "Đã nhập học",
                plan.applicants.filter((item) => item.state === "ENROLLED")
                  .length,
              ],
              [
                "Chờ xác nhận",
                plan.applicants.filter((item) => item.state === "VALID").length,
              ],
              [
                "Cần xử lý",
                plan.applicants.filter((item) =>
                  ["INVALID", "CONFLICT", "FAILED"].includes(item.state),
                ).length,
              ],
              ["Lớp hành chính", plan.classes.length],
            ].map(([label, count]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{count}</dd>
              </div>
            ))}
          </dl>
          <div className="admission-actions">
            <button
              type="button"
              className="btn"
              aria-haspopup="dialog"
              onClick={() => open("applicants")}
            >
              <ClipboardList size={16} aria-hidden="true" /> Xem danh sách
            </button>
            <button
              type="button"
              className="btn"
              aria-haspopup="dialog"
              onClick={() => open("delivery")}
            >
              <Mail size={16} aria-hidden="true" /> Xem tiến độ chi tiết thông báo
            </button>
          </div>
          {plan.canSelectScenario && plan.scenarios.length > 0 && (
            <ScenarioPicker
              scenarios={plan.scenarios}
              selected={plan.selectedClassCount}
              busy={busy}
              onSelect={(classCount) =>
                void run("chọn phương án phân lớp", async (operation) => {
                  const updated = await request<AdmissionPlanResponse>(
                    "admissionApplyScenario",
                    plan.id,
                    { expectedRevision: plan.revision, classCount },
                  );
                  setSavedPlan(updated);
                  setConfirmation(undefined);
                  operation.finish("", updated.warnings.length ? "warning" : "success",
                    `Đã cập nhật phương án phân lớp ${classCount} lớp`, { details: updated.warnings });
                })
              }
            />
          )}
          <div className="admission-actions admission-plan-tools">
            {plan.canImportApplicants && (
              <button
                type="button"
                className="btn"
                aria-haspopup="dialog"
                onClick={() => open("upload")}
              >
                <FileSpreadsheet size={16} aria-hidden="true" /> Bổ sung từ
                Excel
              </button>
            )}
            {plan.canConfirm && (
              <button
                type="button"
                className="btn primary"
                aria-haspopup="dialog"
                onClick={() => open("confirm")}
              >
                Xác nhận nhập học
              </button>
            )}
            {(plan.state === "CONFIRMING" || planStale) && (
              <button type="button" className="btn" onClick={reloadPlan}>
                Cập nhật trạng thái
              </button>
            )}
          </div>
        </section>
      ) : (
        <div className="admission-start">
          {!hasScope ? (
            <p>Chọn khóa tuyển sinh và ngành đào tạo để xem đợt nhập học.</p>
          ) : lookup?.error ? (
            <>
              <DataStatus error={lookup.error} />
              <button type="button" className="btn" onClick={reloadPlan}>
                Thử lại
              </button>
            </>
          ) : plan === null ? (
            <>
              <p>Khóa và ngành này chưa có danh sách nhập học.</p>
              <button
                type="button"
                className="btn primary"
                aria-haspopup="dialog"
                onClick={() => open("upload")}
              >
                <FileSpreadsheet size={16} aria-hidden="true" /> Nhập danh sách
                Excel
              </button>
            </>
          ) : (
            <DataStatus variant="form" rows={3} />
          )}
        </div>
      )}

      {panel && (
        <PortalDialog
          title={titles[panel]}
          subtitle={panel === "cohortEndYear" ? cohort?.cohortCode : panel === "cohort" ? undefined : scopeLabel}
          busy={busy}
          onClose={() => open()}
          wide={panel === "applicants" || panel === "delivery"}
          className={panel === "applicants" || panel === "delivery" ? "admission-data-dialog" : ""}
        >
          <fieldset className="admission-dialog-fields" disabled={busy}>
            {inlineFailure && (
              <p className="admission-note" role="alert">
                {inlineFailure.title}. {inlineFailure.message}
              </p>
            )}
            {errorDetails.length > 0 && (
              <details>
                <summary>Chi tiết dữ liệu cần kiểm tra</summary>
                <ul>
                  {errorDetails.map(([field, detail]) => (
                    <li key={field}>{detail}</li>
                  ))}
                </ul>
              </details>
            )}
            {outdated && (
              <button type="button" className="btn" onClick={reloadPlan}>Cập nhật dữ liệu</button>
            )}
            {panel === "cohort" && (
              <CohortYearForm
                startYear={currentVietnamYear()}
                submitLabel="Tạo niên khóa"
                onSubmit={(startYear, endYear) => {
                  void run("tạo khóa tuyển sinh", (operation) => createCohort({ startYear, endYear }, operation));
                }}
              />
            )}
            {panel === "cohortEndYear" && cohort?.startYear != null && (
              <CohortYearForm
                startYear={cohort.startYear}
                initialEndYear={cohort.endYear}
                submitLabel="Lưu năm kết thúc"
                submissionBlocked={error?.cause.code === 4127}
                onSubmit={(_, endYear) => {
                  void run("sửa năm kết thúc", (operation) => updateCohortEndYear(cohort.id, { endYear }, operation));
                }}
              />
            )}
            {panel === "upload" && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const file = new FormData(event.currentTarget).get("file");
                  if (!(file instanceof File) || !file.size || !/\.xlsx$/i.test(file.name) || file.size > 10 * 1024 * 1024) {
                    notify("Hãy chọn tệp Excel .xlsx có dữ liệu, tối đa 10 MB.", "warning", "Tệp danh sách chưa hợp lệ");
                    return;
                  }
                  void run(plan ? "bổ sung hồ sơ" : "đọc danh sách trúng tuyển", (operation) => upload(file, operation));
                }}
              >
                <p className="admission-note">
                  {plan
                    ? "Tệp chỉ cần chứa hồ sơ bổ sung. Hồ sơ đã nhập học được giữ nguyên."
                    : "Dùng mẫu của khóa và ngành đã chọn, giữ nguyên tên các cột."}
                </p>
                <button
                  className="btn"
                  type="button"
                  onClick={() =>
                    void run("tải mẫu Excel nhập học", (operation) =>
                      download(
                        `${API_URLS.admissions.template}?${new URLSearchParams({ majorId, cohortId })}`,
                        "admission-template.xlsx",
                        undefined,
                        operation,
                      ),
                    )
                  }
                >
                  <Download size={16} aria-hidden="true" /> Tải mẫu Excel
                </button>
                <label className="admission-file">
                  Danh sách Excel (.xlsx, tối đa 10 MB)
                  <input name="file" type="file" accept=".xlsx" required />
                </label>
                <div className="admission-actions admission-dialog-actions">
                  <button className="btn primary">
                    {plan ? "Bổ sung hồ sơ" : "Lập phương án"}
                  </button>
                </div>
              </form>
            )}
            {panel === "applicants" && (
              applicantsPlan ? (
                <AdmissionApplicants
                  plan={applicantsPlan}
                  run={run}
                  onUpdate={(updated) => {
                    setSavedPlan(updated);
                    setConfirmation(undefined);
                  }}
                  clearError={() => setError(undefined)}
                />
              ) : applicantsLookup?.error || applicantsLookup?.data ? (
                <div className="admission-note" role="status">
                  <p>{applicantsLookup.error || "Không tìm thấy danh sách nhập học của khóa và ngành này."}</p>
                  <button type="button" className="btn" onClick={() => refreshApplicants((value) => value + 1)}>Tải lại danh sách</button>
                </div>
              ) : (
                <div className="admission-list-skeleton">
                  <div aria-hidden="true">
                    <Skeleton width="8rem" height="2.5rem" />
                    <Skeleton width="11rem" height="2.5rem" />
                  </div>
                  <div className="admission-filters" aria-hidden="true">
                    <Skeleton height="3rem" />
                    <Skeleton height="3rem" />
                    <Skeleton height="3rem" />
                  </div>
                  <TableSkeleton rows={5} columns={6} />
                </div>
              )
            )}
            {panel === "delivery" && plan && <AdmissionDelivery plan={plan} />}
            {panel === "confirm" && plan && (
              <ConfirmAdmission
                key={`${plan.id}:${plan.revision}`}
                plan={plan}
                onCancel={() => open()}
                onConfirm={(body) =>
                  void run("xác nhận nhập học", async (operation) => {
                    const result = await request<AdmissionConfirmationResponse>(
                      "admissionPlanConfirm",
                      plan.id,
                      body,
                    );
                    setConfirmation(result);
                    open();
                    let viewRefreshed = true;
                    let emailQueued = false;
                    try {
                      const refreshed = (await loadPlan()).plan;
                      setSavedPlan(refreshed ?? undefined);
                      emailQueued = Boolean(refreshed?.canViewEmailProgress && result.enrolled);
                    } catch {
                      viewRefreshed = false;
                      setPlanStale(true);
                      setSavedPlan({
                        ...plan,
                        state: result.state,
                        revision: result.revision,
                        applicants: result.applicants,
                        canConfirm: false,
                        canSelectScenario: false,
                        canImportApplicants: false,
                      });
                    }
                    const notice = admissionConfirmationNotice(result, viewRefreshed, emailQueued);
                    operation.finish(notice.message, notice.tone, notice.title, { details: notice.details });
                  })
                }
              />
            )}

          </fieldset>
        </PortalDialog>
      )}
    </section>
  );
}

function CohortYearForm({
  startYear,
  initialEndYear,
  submitLabel,
  submissionBlocked,
  onSubmit,
}: {
  startYear: number;
  initialEndYear?: number | null;
  submitLabel: string;
  submissionBlocked?: boolean;
  onSubmit: (startYear: number, endYear: number) => void;
}) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (submissionBlocked) return;
        const endYear = Number(new FormData(event.currentTarget).get("endYear"));
        onSubmit(startYear, endYear);
      }}
    >
      <div className="academic-fields">
        <label>
          Năm bắt đầu
          <input type="number" value={startYear} readOnly />
        </label>
        <label>
          Năm kết thúc
          <input
            name="endYear"
            type="number"
            min={startYear + 1}
            max="9999"
            defaultValue={initialEndYear ?? ""}
            required
          />
        </label>
      </div>
      <div className="admission-actions admission-dialog-actions">
        <button type="submit" className="btn primary" disabled={submissionBlocked}>{submitLabel}</button>
      </div>
    </form>
  );
}

function ScenarioPicker({
  scenarios,
  selected,
  busy,
  onSelect,
}: {
  scenarios: AdmissionScenario[];
  selected: number | null;
  busy: boolean;
  onSelect: (classCount: number) => void;
}) {
  return (
    <section className="admission-scenarios" aria-labelledby="scenario-heading">
      <div className="admission-scenarios-heading">
        <div>
          <h3 id="scenario-heading">Chọn phương án phân lớp</h3>
          <p>
            Hệ thống đã tính sẵn sĩ số mục tiêu. Chọn số lớp phù hợp để áp dụng.
          </p>
        </div>
        <span>{selected ? `Đang chọn ${selected} lớp` : "Chưa chọn"}</span>
      </div>
      <div className="admission-scenario-grid">
        {scenarios.map((scenario) => (
          <button
            type="button"
            key={scenario.classCount}
            className={`admission-scenario${selected === scenario.classCount ? " is-selected" : ""}`}
            aria-pressed={selected === scenario.classCount}
            title={scenario.warnings.join(" · ") || undefined}
            disabled={busy}
            onClick={() => onSelect(scenario.classCount)}
          >
            <span className="admission-scenario-top">
              <strong>{scenario.classCount} lớp</strong>
              {scenario.recommended && (
                <small className="admission-scenario-badge">
                  Gợi ý phù hợp
                </small>
              )}
            </span>
            <span className="admission-scenario-sizes">
              Sĩ số từng lớp: <b>{scenario.targetSizes.join(" · ")}</b>
            </span>
            <StatusBadge
              status={scenario.level}
              label={scenario.level === "RESERVE" ? `Dùng ${scenario.reserveUsed} suất dự bị` : undefined}
            />
          </button>
        ))}
      </div>
    </section>
  );
}

function ConfirmAdmission({
  plan,
  onCancel,
  onConfirm,
}: {
  plan: AdmissionPlanResponse;
  onCancel: () => void;
  onConfirm: (body: ConfirmAdmissionEnrollmentRequest) => void;
}) {
  const [acceptReserve, setAcceptReserve] = useState(false);
  const [acceptBelowMinimum, setAcceptBelowMinimum] = useState(false);
  const [reason, setReason] = useState("");
  const reserveClasses = plan.classes.filter(
    (item) => item.assignedSize > plan.capacity.maximum,
  );
  const belowMinimumClasses = plan.classes.filter(
    (item) => item.assignedSize < plan.capacity.minimum,
  );
  const usesReserve = reserveClasses.length > 0;
  const belowMinimum = belowMinimumClasses.length > 0;
  const requiresReason = usesReserve || belowMinimum;
  const canSubmit =
    (!usesReserve || acceptReserve) &&
    (!belowMinimum || acceptBelowMinimum) &&
    (!requiresReason || !!reason.trim());
  const pendingCount = plan.applicants.filter(
    (item) => item.state === "VALID" || item.state === "FAILED",
  ).length;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSubmit) return;
        onConfirm({
          expectedRevision: plan.revision,
          acceptReserve: usesReserve && acceptReserve,
          acceptBelowMinimum: belowMinimum && acceptBelowMinimum,
          reason: requiresReason ? reason.trim() : null,
        });
      }}
    >
      <p className="admission-note">
        Hệ thống sẽ xử lý {pendingCount} hồ sơ đang chờ nhập học.
      </p>
      {usesReserve && (
        <>
          <p className="admission-note">Lớp vượt sĩ số tối đa ({plan.capacity.maximum})</p>
          <ul className="admission-confirmation-classes">
            {reserveClasses.map((item) => (
              <li key={item.id}>{item.className} · {item.assignedSize} sinh viên</li>
            ))}
          </ul>
          <label className="check-line">
            <input
              type="checkbox"
              checked={acceptReserve}
              onChange={(event) => setAcceptReserve(event.target.checked)}
              required
            />
            Chấp nhận sử dụng suất dự bị
          </label>
        </>
      )}
      {belowMinimum && (
        <>
          <p className="admission-note">Lớp dưới sĩ số tối thiểu ({plan.capacity.minimum})</p>
          <ul className="admission-confirmation-classes">
            {belowMinimumClasses.map((item) => (
              <li key={item.id}>{item.className} · {item.assignedSize} sinh viên</li>
            ))}
          </ul>
          <label className="check-line">
            <input
              type="checkbox"
              checked={acceptBelowMinimum}
              onChange={(event) => setAcceptBelowMinimum(event.target.checked)}
              required
            />
            Chấp nhận lớp dưới sĩ số tối thiểu
          </label>
        </>
      )}
      {requiresReason && (
        <label className="admission-file">
          Lý do chấp nhận ngoại lệ
          <input
            value={reason}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
            required
          />
        </label>
      )}
      <div className="admission-actions admission-dialog-actions">
        <button type="button" className="btn" onClick={onCancel}>
          Hủy
        </button>
        <button type="submit" className="btn primary" disabled={!canSubmit}>
          Xác nhận nhập học
        </button>
      </div>
    </form>
  );
}
