import { isValidElement, useState, useEffect, useRef, type ReactNode } from "react";
import { useFormErrors, type FieldErrors } from "../../hooks/useFormErrors";
import { beginOperation } from "../../utils/notifications";
import { validateEmail, validatePhone, validateTarget } from "../../utils/profileValidation";
import { TargetGpaInput } from "../common/TargetGpaInput";
import { PortalDialog } from "../common/PortalDialog";
import { closePortalDialog } from "../../utils/closePortalDialog";
import "./academic-edit.css";
import "./academic-ui.css";
export type Field = {
  key: string;
  label: string;
  type?: string;
  required?: boolean;
  min?: number;
  max?: number;
  step?: string;
  options?: { value: string | number; label: string; disabled?: boolean }[];
  hidePlaceholder?: boolean;
  placeholder?: string;
  value?: string | number;
  readOnly?: boolean;
  hint?: string;
  section?: string;
  wide?: boolean;
};
type SaveConfirmation = {
  title: string;
  content: ReactNode;
  submit: string;
};
export const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
export function baseValidation(fields: Field[], f: FormData): FieldErrors {
  const e: FieldErrors = {};
  for (const x of fields) {
    const v = str(f, x.key);
    e[x.key] = [];
    if (x.required && !v)
      e[x.key].push(`Vui lòng nhập ${x.label.toLowerCase()}.`);
    if (!v) continue;
    if (x.type === "target-gpa") {
      const message = validateTarget(v);
      if (message) e[x.key].push(message);
    }
    if (
      x.type === "number" &&
      (!Number.isFinite(+v) ||
        (x.step !== "0.01" && !Number.isInteger(+v)) ||
        (x.min !== undefined && +v < x.min) ||
        (x.max !== undefined && +v > x.max))
    )
      e[x.key].push(
        `Giá trị phải ${x.step === "0.01" ? "là số" : "là số nguyên"}${x.min !== undefined ? ` từ ${x.min}` : ""}${x.max !== undefined ? ` đến ${x.max}` : ""}.`,
      );
    if (
      x.type === "date" &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(v) ||
        !Number.isFinite(Date.parse(v)) ||
        new Date(v).toISOString().slice(0, 10) !== v)
    )
      e[x.key].push("Ngày không hợp lệ.");
    if (x.type === "email") {
      const msg = validateEmail(v);
      if (msg) e[x.key].push(msg);
    }
    if (x.key === "phone") {
      const msg = validatePhone(v);
      if (msg) e[x.key].push(msg);
    }
    if (x.key === "citizenId" && !/^\d{12}$/.test(v))
      e[x.key].push("CCCD phải có đúng 12 chữ số.");
    if (
      x.key === "dateOfBirth" &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(v) ||
        v >= new Date().toISOString().slice(0, 10))
    )
      e[x.key].push("Ngày sinh phải là ngày hợp lệ trong quá khứ.");
    if (
      x.options &&
      !x.options.some((o) => !o.disabled && String(o.value) === v)
    )
      e[x.key].push("Lựa chọn không còn hợp lệ.");
  }
  return e;
}
export function EditForm({
  fields,
  validate,
  save,
  close,
  submit = "Lưu thay đổi",
  children,
  onValuesChange,
  operationLabel,
  onBusyChange,
  confirmSave,
}: {
  fields: Field[];
  validate?: (f: FormData, e: FieldErrors) => FieldErrors;
  save: (
    f: FormData,
    operation?: ReturnType<typeof beginOperation>,
    confirmed?: boolean,
  ) => void | Promise<void>;
  operationLabel?: string;
  close: () => void;
  submit?: string;
  children?: ReactNode;
  onValuesChange?: (data: FormData) => void;
  onBusyChange?: (busy: boolean) => void;
  confirmSave?: (f: FormData) => SaveConfirmation | undefined;
}) {
  const form = useFormErrors((f) =>
    validate
      ? validate(f, baseValidation(fields, f))
      : baseValidation(fields, f),
  );
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<SaveConfirmation & { data: FormData }>();
  const confirmationDialog = useRef<HTMLDialogElement>(null);

  async function saveChanges(data: FormData, confirmed = false) {
    const operation = operationLabel ? beginOperation(`Đang ${operationLabel}…`) : undefined;
    setBusy(true);
    onBusyChange?.(true);
    try {
      await save(data, operation, confirmed);
    } catch (error) {
      form.applyError(error, operationLabel, operation);
    } finally {
      operation?.cancel();
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  function dismissConfirmation() {
    setConfirmation(undefined);
  }

  const sections = new Map<string | undefined, Field[]>();
  for (const field of fields) {
    const group = sections.get(field.section);
    if (group) group.push(field);
    else sections.set(field.section, [field]);
  }
  const editor = (
    <form
      aria-busy={busy}
      className="student-form"
      noValidate
      onChange={(event) => {
        form.onChange(event);
        onValuesChange?.(new FormData(event.currentTarget));
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || confirmation || e.currentTarget.closest("[data-closing]")) return;
        if (!form.check(e.currentTarget)) return;
        const data = new FormData(e.currentTarget);
        const review = confirmSave?.(data);
        if (review) {
          setConfirmation({ ...review, data });
          return;
        }
        void saveChanges(data);
      }}
    >
      {[...sections].map(([section, group]) => (
        <fieldset className="academic-edit-section" key={section ?? ""}>
          {section && <legend>{section}</legend>}
          <div className="academic-fields">
            {group.map((x) => (
              <label
                key={x.key}
                className={x.wide ? "academic-field-wide" : undefined}
              >
                <span>
                  {x.label}
                  {x.required && (
                    <span className="academic-required" aria-hidden="true">
                      {" "}
                      *
                    </span>
                  )}
                </span>
                {x.options ? (
                  <select
                    name={x.key}
                    required={x.required}
                    disabled={busy}
                    defaultValue={x.value ?? ""}
                    {...form.props(x.key)}
                  >
                    {!x.hidePlaceholder && (
                      <option value="">Chọn {x.label.toLowerCase()}</option>
                    )}
                    {x.options.map((o) => (
                      <option key={o.value} value={o.value} disabled={o.disabled}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : x.type === "target-gpa" ? (
                  <TargetGpaInput
                    name={x.key}
                    required={x.required}
                    defaultValue={x.value}
                    disabled={busy}
                    {...form.props(x.key)}
                  />
                ) : (
                  <input
                    name={x.key}
                    required={x.required}
                    type={x.type ?? "text"}
                    placeholder={x.placeholder}
                    defaultValue={x.value ?? ""}
                    disabled={busy}
                    readOnly={x.readOnly}
                    min={x.min}
                    max={x.max}
                    step={x.step ?? "1"}
                    {...form.props(x.key)}
                  />
                )}{" "}
                {x.hint && <small>{x.hint}</small>}
                <span className="field-error" id={`${x.key}-error`}>
                  {form.errors[x.key]?.join(" ")}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {children}
      {form.errors._form?.length ? (
        <div className="form-error-summary" role="alert">
          <strong>{form.errors._form[0]}</strong>
          {form.errors._form.length > 1 && (
            <ul>
              {form.errors._form.slice(1).map((text, i) => (
                <li key={i}>{text}</li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <div className="dialog-actions">
        <button type="button" className="btn" onClick={close} disabled={busy}>
          Hủy
        </button>
        <button className="btn primary" disabled={busy}>
          {busy ? "Đang xử lý…" : submit}
        </button>
      </div>
    </form>
  );
  return (
    <>
      {editor}
      {confirmation && (
        <PortalDialog
          title={confirmation.title}
          dialogRef={confirmationDialog}
          onClose={dismissConfirmation}
        >
          {confirmation.content}
          <div className="dialog-actions">
            <button
              type="button"
              className="btn"
              onClick={() => closePortalDialog(confirmationDialog.current, dismissConfirmation)}
            >
              Hủy
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                const dialog = confirmationDialog.current;
                if (!dialog?.open || dialog.hasAttribute("data-closing")) return;
                dialog.close();
                dismissConfirmation();
                void saveChanges(confirmation.data, true);
              }}
            >
              {confirmation.submit}
            </button>
          </div>
        </PortalDialog>
      )}
    </>
  );
}
export function Pager({
  total,
  page,
  setPage,
  size = 10,
}: {
  total: number;
  page: number;
  setPage: (n: number) => void;
  size?: number;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  useEffect(() => {
    if (page >= pages) setPage(pages - 1);
  }, [total, page, pages, setPage]);
  return (
    <div className="academic-pagination">
      <span>
        <b>{total}</b> kết quả · Hiển thị{" "}
        {total ? Math.min(page * size + 1, total) : 0}–
        {Math.min((page + 1) * size, total)}
      </span>
      <div>
        <button
          className="btn"
          disabled={page <= 0}
          onClick={() => setPage(page - 1)}
        >
          Trước
        </button>
        <span>
          Trang {page + 1} / {pages}
        </span>
        <button
          className="btn"
          disabled={page + 1 >= pages}
          onClick={() => setPage(page + 1)}
        >
          Sau
        </button>
      </div>
    </div>
  );
}
export function Detail({ items }: { items: [string, unknown][] }) {
  return (
    <dl className="academic-detail">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>
            {isValidElement(v)
              ? v
              : v == null || v === ""
                ? "Chưa có thông tin"
                : ((
                    {
                      CHINH_QUY: "Chính quy",
                      LIEN_THONG: "Liên thông",
                      VAN_BANG_2: "Văn bằng 2",
                      ACTIVE: "Đang hoạt động",
                      LOCKED: "Đã khóa",
                      INACTIVE: "Ngừng hoạt động",
                    } as Record<string, string>
                  )[String(v)] ?? String(v))}
          </dd>
        </div>
      ))}
    </dl>
  );
}
export const faculties = [
  "Công nghệ thông tin",
  "An toàn thông tin",
  "Điện tử viễn thông",
].map((label, i) => ({ value: i + 1, label }));
export const personFields: Field[] = [
  { key: "fullName", label: "Họ và tên", required: true },
  { key: "dateOfBirth", label: "Ngày sinh", type: "date" },
  { key: "citizenId", label: "CCCD" },
  { key: "email", label: "Email", type: "email", required: true },
  { key: "phone", label: "Số điện thoại" },
  { key: "facultyId", label: "Khoa", required: true, options: faculties },
  { key: "reason", label: "Lý do thêm mới", required: true },
];
