import { memo, useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  LogIn,
  LogOut,
} from "lucide-react";
import { loginHash, roleHome, roleNames } from "../../config/navigation";
import { brandLogo } from "../../config/branding";
import { useAuth } from "../../context/AuthContext";
import { useUI } from "../../context/UIContext";
import { beginOperation } from "../../utils/notifications";
import { notifyOperationFailure } from "../../utils/operationFeedback";
import type { PageProps } from "../../types/navigation";
import template from "./home.html?raw";
import { initializeHome } from "./homeBehavior";
import "./home.css";
import "./integration.css";

const markup = template.replaceAll("__HOME_LOGO__", brandLogo);
const portalAccess = {
  student: {
    label: "Vào trang sinh viên",
    description: "Tra cứu học vụ, đăng ký học phần và xem thời khóa biểu.",
  },
  lecturer: {
    label: "Vào trang giảng viên",
    description: "Xem lịch giảng dạy, theo dõi lớp học phần và quản lý điểm.",
  },
  "academic-admin": {
    label: "Vào trang quản lý học vụ",
    description: "Quản lý sinh viên, tiếp nhận nhập học và tổ chức đào tạo.",
  },
  "system-admin": {
    label: "Vào trang quản trị",
    description: "Quản lý tài khoản và phân quyền truy cập hệ thống.",
  },
};

// The trusted, bundled archive markup stays stable while the React login updates.
// No API responses or user input are interpolated into this HTML.
const PortalShell = memo(function PortalShell({
  shellRef,
}: {
  shellRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      className="eduhub-home"
      ref={shellRef}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
});

function HomeLogin({ onNavigate }: PageProps) {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState({ username: "", password: "" });
  const [help, setHelp] = useState(false);
  const submitting = useRef(false);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (window.location.hash !== loginHash) return;
    const username = usernameRef.current;
    username?.scrollIntoView({ behavior: "instant", block: "center" });
    username?.focus({ preventScroll: true });
  }, []);

  return (
    <>
      <div className="home-access-header">
        <span className="home-access-icon">
          <LogIn size={20} aria-hidden="true" />
        </span>
        <div>
          <h2 id="access-heading">Đăng nhập hệ thống</h2>
          <p>Dùng tài khoản do nhà trường cấp.</p>
        </div>
      </div>
      <form
        id="login-form"
        className="home-access-body"
        aria-busy={pending}
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          if (submitting.current) return;
          const nextErrors = {
            username: username.trim() ? "" : "Vui lòng nhập tài khoản.",
            password: password ? "" : "Vui lòng nhập mật khẩu.",
          };
          setErrors(nextErrors);
          if (nextErrors.username || nextErrors.password) {
            (nextErrors.username ? usernameRef : passwordRef).current?.focus();
            return;
          }
          submitting.current = true;
          const operation = beginOperation("Đang đăng nhập…");
          setPending(true);
          try {
            // Authorization and the destination always come from the role
            // returned by the existing authentication service.
            const result = await login(username.trim(), password);
            if (result.ok) {
              setPassword("");
              onNavigate(result.page);
              if (result.requirePasswordChange)
                operation.finish("Bạn cần đổi mật khẩu trước khi sử dụng hệ thống.", "info");
              else operation.finish("Đăng nhập thành công.");
            } else operation.finish(result.message, result.tone, result.title);
          } catch (cause) {
            notifyOperationFailure(cause, "đăng nhập", { operation });
          } finally {
            submitting.current = false;
            setPending(false);
          }
        }}
      >
        <div className="home-login-field">
          <label htmlFor="account">Tài khoản</label>
          <input
            ref={usernameRef}
            id="account"
            name="username"
            placeholder="Tên đăng nhập"
            autoComplete="username"
            required
            disabled={pending}
            value={username}
            aria-invalid={!!errors.username}
            aria-describedby={
              errors.username ? "home-username-error" : undefined
            }
            onChange={(event) => {
              setUsername(event.target.value);
              setErrors((current) => ({ ...current, username: "" }));
            }}
          />
          {errors.username && (
            <p className="home-field-error" id="home-username-error">
              {errors.username}
            </p>
          )}
        </div>
        <div className="home-login-field">
          <div className="home-password-label">
            <label htmlFor="password">Mật khẩu</label>
            <button
              className="home-help-toggle"
              type="button"
              aria-expanded={help}
              aria-controls="home-password-help"
              onClick={() => setHelp(!help)}
            >
              Quên mật khẩu?
            </button>
          </div>
          <div className="password-field">
            <input
              ref={passwordRef}
              id="password"
              name="password"
              type={visible ? "text" : "password"}
              placeholder="Nhập mật khẩu"
              autoComplete="current-password"
              required
              disabled={pending}
              value={password}
              aria-invalid={!!errors.password}
              aria-describedby={
                errors.password ? "home-password-error" : undefined
              }
              onChange={(event) => {
                setPassword(event.target.value);
                setErrors((current) => ({ ...current, password: "" }));
              }}
            />
            <button
              type="button"
              aria-label={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              aria-pressed={visible}
              disabled={pending}
              onClick={() => setVisible(!visible)}
            >
              {visible ? (
                <EyeOff className="icon" aria-hidden="true" />
              ) : (
                <Eye className="icon" aria-hidden="true" />
              )}
            </button>
          </div>
          {errors.password && (
            <p className="home-field-error" id="home-password-error">
              {errors.password}
            </p>
          )}
        </div>
        <p
          id="home-password-help"
          className="home-password-help"
          hidden={!help}
        >
          Liên hệ quản trị viên và cung cấp mã tài khoản cùng email đã đăng ký
          để được gửi mật khẩu tạm qua email.
        </p>
        <button
          type="submit"
          className="primary login-submit"
          disabled={pending}
        >
          {pending ? "Đang đăng nhập…" : "Đăng nhập"}
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </form>
    </>
  );
}

function HomeAccount({
  onNavigate,
  compact = false,
}: PageProps & { compact?: boolean }) {
  const { session, role, logout } = useAuth();
  const { notifyError, setDialog } = useUI();
  const accountHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    accountHeading.current?.focus({ preventScroll: true });
  }, []);
  if (!session) return null;
  const name = session.user.fullName || session.user.username;
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
  const { label, description } = portalAccess[role];
  const enter = () => onNavigate(roleHome[role]);
  if (compact) {
    return (
      <div className="home-account-compact">
        <button
          type="button"
          className="home-account-identity"
          onClick={enter}
          aria-label={`${label} của ${name}`}
        >
          <span className="home-account-avatar" aria-hidden="true">
            {initials}
          </span>
          <span>
            <strong>{name}</strong>
            <small>{roleNames[role]}</small>
          </span>
          <ArrowRight size={17} aria-hidden="true" />
        </button>
      </div>
    );
  }
  return (
    <div className="home-account-panel">
      <div className="home-access-header home-account-header">
        <p className="home-session-status">
          <CheckCircle2 size={15} aria-hidden="true" />
          Đã đăng nhập
        </p>
        <div className="home-account-profile">
          <span className="home-account-avatar" aria-hidden="true">
            {initials}
          </span>
          <div>
            <h2 id="access-heading" ref={accountHeading} tabIndex={-1}>
              {name}
            </h2>
            <p>{roleNames[role]}</p>
          </div>
        </div>
      </div>
      <div className="home-access-body">
        <p className="home-account-description">{description}</p>
        <button type="button" className="primary login-submit" onClick={enter}>
          {label}
          <ArrowRight size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="home-account-logout"
          onClick={() =>
            setDialog({
              title: "Đăng xuất",
              body: "Bạn muốn đăng xuất khỏi tài khoản hiện tại?",
              confirm: "Đăng xuất",
              action: async () => {
                try {
                  await logout();
                } catch (e) {
                  notifyError(
                    e instanceof Error ? e.message : "Đăng xuất thất bại.",
                  );
                }
              },
            })
          }
        >
          <LogOut size={15} aria-hidden="true" />
          Đăng xuất
        </button>
      </div>
    </div>
  );
}

export default function HomePage({ onNavigate }: PageProps) {
  const { logged } = useAuth();
  const shell = useRef<HTMLDivElement>(null);
  const [loginRoot, setLoginRoot] = useState<HTMLElement | null>(null);
  const [accountRoot, setAccountRoot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const root = shell.current;
    if (!root) return;
    setLoginRoot(root.querySelector<HTMLElement>("#portal-login-root"));
    setAccountRoot(root.querySelector<HTMLElement>("#portal-account-root"));
    return initializeHome(root);
  }, []);
  return (
    <>
      <PortalShell shellRef={shell} />
      {loginRoot &&
        createPortal(
          logged ? (
            <HomeAccount onNavigate={onNavigate} />
          ) : (
            <HomeLogin onNavigate={onNavigate} />
          ),
          loginRoot,
        )}
      {logged &&
        accountRoot &&
        createPortal(
          <HomeAccount compact onNavigate={onNavigate} />,
          accountRoot,
        )}
    </>
  );
}
