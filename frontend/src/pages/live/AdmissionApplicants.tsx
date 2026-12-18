import { useState } from "react";
import { StatusBadge } from "../../components/common/StatusBadge";
import type { beginOperation } from "../../utils/notifications";
import type {
  AdmissionApplicantResponse,
  AdmissionApplicantStatus,
  AdmissionPlanResponse,
  UpdateAdmissionApplicantRequest,
} from "../../services/api/backendContract";
import { useLiveRequest } from "./client";
import { DataTable } from "./LiveData";
import { formatScore } from "../../utils/formatScore";
import { getStatus } from "../../utils/statusLabels";

const applicantStates: AdmissionApplicantStatus[] = [
  "VALID", "INVALID", "CONFLICT", "EXISTING", "ENROLLED", "FAILED",
];

const applicantFields = [
  { name: "applicationCode", label: "Mã hồ sơ", type: "text" },
  { name: "fullName", label: "Họ và tên", type: "text" },
  { name: "citizenId", label: "CCCD", type: "text" },
  { name: "dateOfBirth", label: "Ngày sinh", type: "date" },
  { name: "gender", label: "Giới tính", type: "text" },
  { name: "email", label: "Email", type: "email" },
  { name: "phone", label: "Số điện thoại", type: "tel" },
  { name: "entranceScore", label: "Điểm đầu vào", type: "number" },
] as const;
const pageSize = 20;

export function AdmissionApplicants({
  plan,
  run,
  onUpdate,
  clearError,
}: {
  plan: AdmissionPlanResponse;
  run: (action: string, work: (operation: ReturnType<typeof beginOperation>) => Promise<void>) => Promise<void>;
  onUpdate: (plan: AdmissionPlanResponse) => void;
  clearError: () => void;
}) {
  const request = useLiveRequest();
  const [query, setQuery] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [page, setPage] = useState(0);
  const [showClasses, setShowClasses] = useState(false);
  const [selection, setSelection] = useState<{
    applicantId: number;
    action: "edit" | "delete";
  }>();
  const selected = plan.applicants.find(
    ({ id }) => id === selection?.applicantId,
  );
  const keyword = query.trim().toLocaleLowerCase("vi");
  const filtered = plan.applicants.filter(
    (item) =>
      (!classFilter || String(item.assignedClassId) === classFilter) &&
      (!stateFilter || item.state === stateFilter) &&
      [item.fullName, item.applicationCode, item.email, item.studentCode]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("vi")
        .includes(keyword),
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const classes = new Map(
    plan.classes.map((item) => [item.id, item.className]),
  );
  const canAdjust =
    plan.state === "PREVIEWED" || plan.state === "PARTIALLY_CONFIRMED";

  function changeAssignment(applicantId: number, classId: number) {
    void run("điều chỉnh phân bổ hồ sơ", async (operation) => {
      const updated = await request<AdmissionPlanResponse>("admissionAllocationAdjust", plan.id, {
        expectedRevision: plan.revision,
        assignments: [{ applicantId, classId }],
      });
      onUpdate(updated);
      operation.finish("", updated.warnings.length ? "warning" : "success",
        "Đã cập nhật phân bổ hồ sơ trong phương án", { details: updated.warnings });
    });
  }

  function finishCorrection(updated: AdmissionPlanResponse) {
    onUpdate(updated);
    setSelection(undefined);
  }

  if (selection && selected) {
    const name =
      selected.fullName ||
      selected.applicationCode ||
      `Dòng ${selected.rowNumber}`;
    const path = `${plan.id}/applicants/${selected.id}`;
    const isEdit = selection.action === "edit";
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void run(isEdit ? "cập nhật hồ sơ nhập học" : "bỏ hồ sơ khỏi phương án", async (operation) => {
            const updated = isEdit
              ? await request<AdmissionPlanResponse>("admissionApplicantUpdate", path, applicantPatch(selected, plan.revision, data))
              : await request<AdmissionPlanResponse>("admissionApplicantDelete", path, undefined,
                  new URLSearchParams({ expectedRevision: String(plan.revision) }));
            finishCorrection(updated);
            const mustSelect = plan.selectedClassCount != null && updated.selectedClassCount == null;
            operation.finish(mustSelect ? "Hãy chọn lại phương án phân lớp." : "", mustSelect ? "warning" : "success",
              isEdit ? "Đã cập nhật hồ sơ nhập học" : "Đã bỏ hồ sơ khỏi phương án");
          });
        }}
      >
        <h3>
          {isEdit ? "Sửa hồ sơ" : "Xóa hồ sơ"} · {name}
        </h3>
        {isEdit ? (
          <>
            {selected.error && (
              <p className="admission-note">{selected.error}</p>
            )}
            <div className="academic-fields">
              {applicantFields.map(({ name: field, label, type }) => (
                <label key={field}>
                  {label}
                  <input
                    name={field}
                    type={type}
                    step={type === "number" ? "any" : undefined}
                    defaultValue={field === "entranceScore" ? formatScore(selected.entranceScore, "") : selected[field] ?? ""}
                  />
                </label>
              ))}
            </div>
          </>
        ) : (
          <p>Bạn có muốn xóa hồ sơ này khỏi danh sách nhập học?</p>
        )}
        <div className="admission-actions admission-dialog-actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              clearError();
              setSelection(undefined);
            }}
          >
            Quay lại danh sách
          </button>
          <button className="btn primary">
            {isEdit ? "Lưu thay đổi" : "Xóa hồ sơ"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <>
      <div
        className="admission-actions admission-tabs"
        role="group"
        aria-label="Nội dung danh sách"
      >
        <button
          type="button"
          className="btn"
          aria-pressed={!showClasses}
          onClick={() => setShowClasses(false)}
        >
          Hồ sơ ({plan.applicants.length})
        </button>
        <button
          type="button"
          className="btn"
          aria-pressed={showClasses}
          onClick={() => setShowClasses(true)}
        >
          Phân lớp & lưu ý
          {plan.warnings.length ? ` (${plan.warnings.length})` : ""}
        </button>
      </div>
      {showClasses ? (
        <>
          <DataTable
            headers={[
              "Lớp",
              "Phân bổ",
              "Hiện có",
              "Dự bị đã dùng",
              "Điểm trung bình",
            ]}
            rows={plan.classes.map((item) => ({
              id: item.id,
              cells: [
                item.className,
                `${item.assignedSize} / ${item.maximum}`,
                item.currentSize,
                `${item.reserveUsed} / ${item.reserve}`,
                formatScore(item.averageScore),
              ],
            }))}
            emptyMessage="Đợt nhập học này chưa có lớp."
          />
          {plan.averageScoreDifference != null && plan.classes.length > 1 && (
            <p className="admission-note">
              Chênh lệch điểm trung bình giữa các lớp ·{" "}
              {formatScore(plan.averageScoreDifference)}
            </p>
          )}
          {(plan.warnings.length > 0 ||
            (plan.state !== "CONFIRMED" &&
              plan.confirmationBlockReasons.length > 0)) && (
            <ul className="admission-warnings">
              {plan.warnings.map((item, index) => (
                <li key={`warning-${index}`}>{item}</li>
              ))}
              {plan.state !== "CONFIRMED" &&
                plan.confirmationBlockReasons.map((item, index) => (
                  <li key={`block-${index}`}>{item}</li>
                ))}
            </ul>
          )}
        </>
      ) : (
        <>
          <div className="admission-filters">
            <label>
              Tìm theo tên, mã hoặc email
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(0);
                }}
              />
            </label>
            <label>
              Lớp
              <select
                value={classFilter}
                onChange={(event) => {
                  setClassFilter(event.target.value);
                  setPage(0);
                }}
              >
                <option value="">Tất cả lớp</option>
                {plan.classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.className}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Trạng thái
              <select
                value={stateFilter}
                onChange={(event) => {
                  setStateFilter(event.target.value);
                  setPage(0);
                }}
              >
                <option value="">Tất cả trạng thái</option>
                {applicantStates.map((state) => (
                  <option key={state} value={state}>
                    {getStatus(state).label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <DataTable
            headers={[
              "Dòng / mã hồ sơ",
              "Họ tên / email",
              "Điểm",
              "Trạng thái",
              "Lớp",
              "Kết quả / thao tác",
            ]}
            rows={filtered
              .slice(currentPage * pageSize, (currentPage + 1) * pageSize)
              .map((item) => {
                const name =
                  item.fullName ||
                  item.applicationCode ||
                  `dòng ${item.rowNumber}`;
                const canCorrect =
                  plan.state !== "CONFIRMING" &&
                  (item.state === "INVALID" || item.state === "CONFLICT");
                return {
                  id: item.id,
                  cells: [
                    [item.rowNumber, item.applicationCode]
                      .filter(Boolean)
                      .join(" · "),
                    <>
                      {item.fullName || "—"}
                      {item.email && <small>{item.email}</small>}
                    </>,
                    formatScore(item.entranceScore),
                    <StatusBadge status={item.state} />,
                    canAdjust &&
                    (item.state === "VALID" || item.state === "FAILED") ? (
                      <select
                        aria-label={`Lớp của ${name}`}
                        value={item.assignedClassId ?? ""}
                        onChange={(event) =>
                          changeAssignment(item.id, Number(event.target.value))
                        }
                      >
                        <option disabled value="">
                          Chưa phân lớp
                        </option>
                        {plan.classes.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.className}
                          </option>
                        ))}
                      </select>
                    ) : (
                      (classes.get(item.assignedClassId ?? 0) ??
                      "Chưa phân lớp")
                    ),
                    <>
                      {item.studentCode && <span>MSSV {item.studentCode}</span>}
                      {item.reusingAccount && <small>Dùng lại tài khoản</small>}
                      {item.error && (
                        <small className="field-error">{item.error}</small>
                      )}
                      {item.warnings.map((warning, index) => (
                        <small key={index}>{warning}</small>
                      ))}
                      {canCorrect && (
                        <div className="admission-row-actions">
                          <button
                            type="button"
                            aria-label={`Sửa hồ sơ ${name}`}
                            onClick={() => {
                              clearError();
                              setSelection({
                                applicantId: item.id,
                                action: "edit",
                              });
                            }}
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            aria-label={`Xóa hồ sơ ${name}`}
                            onClick={() => {
                              clearError();
                              setSelection({
                                applicantId: item.id,
                                action: "delete",
                              });
                            }}
                          >
                            Xóa
                          </button>
                        </div>
                      )}
                    </>,
                  ],
                };
              })}
            emptyMessage="Chưa có hồ sơ phù hợp."
          />
          {totalPages > 1 && (
            <nav className="admission-pagination" aria-label="Phân trang hồ sơ">
              <button
                type="button"
                className="btn"
                disabled={!currentPage}
                onClick={() => setPage(currentPage - 1)}
              >
                Trang trước
              </button>
              <span>
                Trang {currentPage + 1} / {totalPages}
              </span>
              <button
                type="button"
                className="btn"
                disabled={currentPage >= totalPages - 1}
                onClick={() => setPage(currentPage + 1)}
              >
                Trang sau
              </button>
            </nav>
          )}
        </>
      )}
    </>
  );
}

function applicantPatch(
  applicant: AdmissionApplicantResponse,
  revision: number,
  form: FormData,
) {
  const patch: UpdateAdmissionApplicantRequest = { expectedRevision: revision };
  for (const { name } of applicantFields) {
    const value = String(form.get(name) ?? "").trim();
    const previous = name === "entranceScore" ? formatScore(applicant.entranceScore, "") : String(applicant[name] ?? "");
    if (value === previous) continue;
    if (name === "entranceScore")
      patch.entranceScore = value === "" ? null : Number(value);
    else patch[name] = value || null;
  }
  return patch;
}
