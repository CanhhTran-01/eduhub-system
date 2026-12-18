import { ArrowRight, Eye, EyeOff, KeyRound, LogOut } from "lucide-react";
import { useState, type FormEvent } from "react";
import { brandLogo, brandName } from "../../config/branding";
import { roleNames } from "../../config/navigation";
import { useAuth } from "../../context/AuthContext";
import { beginOperation } from "../../utils/notifications";
import { useFormErrors } from "../../hooks/useFormErrors";
import { passwordRequest } from "../../services/api/requestBuilders";
import { validatePasswordForm } from "../../utils/profileValidation";
import "./password-form.css";

const passwordFields = [
  {
    name: "currentPassword",
    label: "Mật khẩu hiện tại",
    autoComplete: "current-password",
  },
  { name: "newPassword", label: "Mật khẩu mới", autoComplete: "new-password" },
  {
    name: "confirmPassword",
    label: "Xác nhận mật khẩu mới",
    autoComplete: "new-password",
  },
] as const;

export function PasswordForm({ onLogout }: { onLogout?: () => void }) {
  const { changePassword, session, role } = useAuth();
  const firstLogin = !!session?.requirePasswordChange;
  const title = firstLogin ? "Đổi mật khẩu lần đầu" : "Đổi mật khẩu";
  const fields = firstLogin ? passwordFields.slice(1) : passwordFields;
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const [pending, setPending] = useState(false);
  const form = useFormErrors((data) => {
    const errors = validatePasswordForm(data, firstLogin);
    if (
      !firstLogin &&
      data.get("newPassword") &&
      data.get("currentPassword") === data.get("newPassword")
    ) {
      errors.newPassword.push("Mật khẩu mới phải khác mật khẩu hiện tại.");
    }
    return errors;
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    if (pending || !form.check(element)) return;
    const request = passwordRequest(new FormData(element), firstLogin);
    const operation = beginOperation("Đang đổi mật khẩu…");
    setPending(true);
    try {
      if (!(await changePassword(request))) {
        if (firstLogin) {
          operation.finish("Hãy kiểm tra lại thông tin đổi mật khẩu.", "warning", "Chưa thể đổi mật khẩu");
        } else {
          operation.cancel();
          form.setErrors((errors) => ({
            ...errors,
            currentPassword: ["Mật khẩu hiện tại không đúng."],
          }));
        }
        return;
      }
      element.reset();
      operation.finish("Đã đổi mật khẩu. Vui lòng đăng nhập lại.");
    } catch (error) {
      form.applyError(error, "đổi mật khẩu", operation);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="password-page">
      {firstLogin && (
        <header className="password-brandbar">
          <div className="password-brand">
            <img src={brandLogo} alt="" />
            <div>
              <strong>{brandName}</strong>
              <span>Cổng thông tin đào tạo</span>
            </div>
          </div>
          {onLogout && (
            <button
              type="button"
              className="password-secondary"
              onClick={onLogout}
              disabled={pending}
            >
              <LogOut size={16} aria-hidden="true" />
              Đăng xuất
            </button>
          )}
        </header>
      )}
      <section className="password-card" aria-labelledby="password-page-title">
        <div className="password-intro">
          <div className="password-emblem" aria-hidden="true">
            <KeyRound size={25} strokeWidth={1.7} />
          </div>
          <h1 id="password-page-title">{title}</h1>
          <p>
            {firstLogin
              ? "Đặt mật khẩu mới cho tài khoản trước khi sử dụng cổng thông tin đào tạo."
              : `Cập nhật mật khẩu cho tài khoản ${roleNames[role].toLowerCase()} của bạn.`}
          </p>
          <div className="password-rules" id="password-rules">
            <h2>Yêu cầu mật khẩu</h2>
            <ul>
              <li>Tối thiểu 8 ký tự, không có khoảng trắng</li>
              <li>Có chữ hoa, chữ thường, số và ký tự đặc biệt</li>
            </ul>
          </div>
        </div>

        <form
          className="password-form"
          noValidate
          onSubmit={submit}
          onChange={form.onChange}
          onReset={() => {
            form.reset();
            setVisible({});
          }}
        >
          <div className="password-fields">
            {fields.map(({ name, label, autoComplete }) => {
              const inputId = `password-${name}`;
              const fieldProps = form.props(name);
              const describedBy = [
                name === "newPassword" && "password-rules",
                fieldProps["aria-describedby"],
              ]
                .filter(Boolean)
                .join(" ");
              const ToggleIcon = visible[name] ? EyeOff : Eye;

              return (
                <div key={name} className="password-form-field">
                  <label htmlFor={inputId}>{label}</label>
                  <div className="password-control">
                    <input
                      {...fieldProps}
                      id={inputId}
                      name={name}
                      type={visible[name] ? "text" : "password"}
                      disabled={pending}
                      autoComplete={autoComplete}
                      aria-describedby={describedBy || undefined}
                      required
                    />
                    <button
                      type="button"
                      disabled={pending}
                      aria-label={`${visible[name] ? "Ẩn" : "Hiện"} ${label.toLowerCase()}`}
                      onClick={() =>
                        setVisible((current) => ({
                          ...current,
                          [name]: !current[name],
                        }))
                      }
                    >
                      <ToggleIcon size={19} aria-hidden="true" />
                    </button>
                  </div>
                  {!!form.errors[name]?.length && (
                    <div
                      id={`${name}-error`}
                      className="password-error"
                      aria-live="polite"
                    >
                      {form.errors[name].map((error) => (
                        <div key={error}>{error}</div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="password-footer">
            <p>Hệ thống sẽ yêu cầu bạn đăng nhập lại bằng mật khẩu mới.</p>
            <div className="password-actions">
              {!firstLogin && (
                <button
                  type="reset"
                  className="password-secondary"
                  disabled={pending}
                >
                  Xóa nội dung
                </button>
              )}
              <button
                type="submit"
                className="password-submit"
                disabled={pending}
              >
                {pending
                  ? "Đang lưu…"
                  : firstLogin
                    ? "Lưu mật khẩu mới"
                    : "Đổi mật khẩu"}
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
