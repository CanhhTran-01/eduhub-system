import { StudentChatWidget } from "../components/common/StudentChatWidget";
import { AcademicBrand } from "../components/common/Brand";
import { PortalAccount } from "../components/common/PortalAccount";
import { brandName } from "../config/branding";
import { useAuth } from "../context/AuthContext";
import type { ReactNode } from "react";
import {
  studentNavigation,
  lecturerNavigation,
  passwordPage,
  roleHome,
} from "../config/navigation";
import type { Page, PageProps } from "../types/navigation";
import "./academic-portal.css";
import "./student-portal.css";
type Props = PageProps & {
  page: Page;
  children: ReactNode;
  onLogout: () => void;
};
export default function StudentLayout({
  page,
  children,
  onNavigate,
  onLogout,
}: Props) {
  const { session, role } = useAuth();
  const lecturer = role === "lecturer";
  const label = lecturer ? "Giảng viên" : "Sinh viên";
  const menu = lecturer
    ? lecturerNavigation.filter((item) => !item.id.endsWith("-password"))
    : studentNavigation;
  const firstLogin = !!session?.requirePasswordChange;
  const advisorPage = ["chat", "chat-history", "chat-graduation"].includes(
    page,
  );
  if (!lecturer && !firstLogin && advisorPage) {
    return (
      <div className="academic-portal student-portal student-advisor-layout">
        <main id="student-content" data-page={page} tabIndex={-1}>
          {children}
        </main>
      </div>
    );
  }
  return (
    <div className="academic-portal student-portal">
      <a
        className="academic-skip"
        href="#student-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("student-content")?.focus();
        }}
      >
        Bỏ qua điều hướng
      </a>
      <header className="academic-header">
        <div className="academic-utility">
          <div className="academic-container">
            <span>
              {brandName} / CỔNG THÔNG TIN{" "}
              {lecturer ? "GIẢNG VIÊN" : "SINH VIÊN"}
            </span>
            <span>
              {lecturer ? "Không gian giảng dạy" : "Không gian học tập"}
            </span>
          </div>
        </div>
        <div className="academic-masthead academic-container">
          <button
            className="academic-identity"
            onClick={() =>
              onNavigate(firstLogin ? passwordPage[role] : roleHome[role])
            }
          >
            <AcademicBrand />
          </button>
          <PortalAccount
            role={role}
            name={session?.user.fullName || session?.user.username}
            onChangePassword={() => onNavigate(passwordPage[role])}
            onLogout={onLogout}
          />
        </div>
        <nav
          className="academic-nav"
          aria-label={"Chức năng " + label.toLowerCase()}
        >
          <div className="academic-container">
            {menu.map((item) => (
              <button
                key={item.id}
                className={
                  item.id === "register" ? "student-nav-registration" : undefined
                }
                aria-current={page === item.id ? "page" : undefined}
                onClick={() => onNavigate(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </nav>
      </header>
      <div className="academic-body">
        <main
          data-page={page}
          id="student-content"
          className="academic-container"
          tabIndex={-1}
        >
          <div className="academic-breadcrumb">
            <span>{label}</span>
            <span>/</span>
            <span>
              {page === passwordPage[role]
                ? "Đổi mật khẩu"
                : menu.find((item) => item.id === page)?.label || "Trợ lý AI"}
            </span>
            {page === "register" && (
              <div
                id="student-registration-breadcrumb-action"
                className="registration-breadcrumb-action"
              />
            )}
          </div>
          {children}
        </main>
        <footer className="academic-footer">
          <div className="academic-container">
            <span>© 2026 {brandName}</span>
            <span>Cổng {label.toLowerCase()}</span>
          </div>
        </footer>
      </div>
      {!lecturer && !firstLogin && page !== "student-password" && (
        <StudentChatWidget openAdvisor={() => onNavigate("chat")} />
      )}
    </div>
  );
}
