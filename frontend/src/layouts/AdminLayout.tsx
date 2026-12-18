import { useAuth } from "../context/AuthContext";
import StudentLayout from "./StudentLayout";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  Users,
  BookOpen,
  CalendarDays,
  Shield,
  Settings,
  ClipboardList,
  LogOut,
  Menu,
  X,
  ChevronRight,
} from "lucide-react";
import { AcademicBrand, Brand } from "../components/common/Brand";
import { PortalAccount } from "../components/common/PortalAccount";
import { DemoFooter } from "../components/common/DemoFooter";
import { brandName } from "../config/branding";
import {
  academicAdminNavigation,
  lecturerNavigation,
  systemNavigation,
  roleNames,
  passwordPage,
} from "../config/navigation";
import type { PageProps, Page, Role } from "../types/navigation";
import "./academic-portal.css";
type Props = PageProps & {
  children: ReactNode;
  onLogout: () => void;
  page: Page;
  role: Role;
};
export default function AdminLayout({
  children,
  onNavigate,
  onLogout,
  page,
  role,
}: Props) {
  const { session } = useAuth();
  const [open, setOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open && !mobileNavOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open, mobileNavOpen]);
  useEffect(() => {
    if (!mobileNavOpen) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !headerRef.current?.contains(event.target)
      ) {
        setMobileNavOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOnOutside);
    return () => document.removeEventListener("pointerdown", closeOnOutside);
  }, [mobileNavOpen]);
  useEffect(() => {
    setMobileNavOpen(false);
  }, [page]);
  const menu =
    role === "lecturer"
      ? lecturerNavigation
      : role === "system-admin"
        ? systemNavigation
        : academicAdminNavigation;
  const visibleMenu = menu.filter((item) => !item.id.endsWith("-password"));
  const icons = [
    LayoutDashboard,
    Users,
    BookOpen,
    CalendarDays,
    Shield,
    ClipboardList,
    Settings,
  ];
  if (role === "lecturer")
    return (
      <StudentLayout page={page} onNavigate={onNavigate} onLogout={onLogout}>
        {children}
      </StudentLayout>
    );
  if (role === "academic-admin" || role === "system-admin") {
    const system = role === "system-admin";
    const navigateFromHeader = (destination: Page) => {
      setMobileNavOpen(false);
      onNavigate(destination);
    };
    return (
      <div
        className={
          "academic-portal management-app" + (system ? " system-portal" : "")
        }
      >
        <a
          className="academic-skip"
          href="#academic-content"
          onClick={(event) => {
            event.preventDefault();
            document.getElementById("academic-content")?.focus();
          }}
        >
          Bỏ qua điều hướng
        </a>
        <header className="academic-header" ref={headerRef}>
          <div className="academic-utility">
            <div className="academic-container">
              <span>
                {brandName} / {system ? "QUẢN TRỊ HỆ THỐNG" : "QUẢN TRỊ HỌC VỤ"}
              </span>
              <span>Không gian quản lý đào tạo</span>
            </div>
          </div>
          <div className="academic-masthead academic-container">
            <button
              className="academic-identity"
              onClick={() =>
                navigateFromHeader(system ? "accounts" : "admissions")
              }
            >
              <AcademicBrand />
            </button>
            {!system && (
              <button
                className="academic-nav-toggle"
                type="button"
                aria-controls="academic-main-nav"
                aria-expanded={mobileNavOpen}
                onClick={() => {
                  setMobileNavOpen((value) => !value);
                }}
              >
                {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
                <span>Danh mục</span>
              </button>
            )}
            <PortalAccount
              role={role}
              name={session?.user.fullName || session?.user.username}
              onChangePassword={() => navigateFromHeader(passwordPage[role])}
              onLogout={onLogout}
            />
          </div>
          <nav
            id="academic-main-nav"
            className={`academic-nav${system ? "" : " academic-nav--flat"}${mobileNavOpen ? " is-mobile-open" : ""}`}
            aria-label={system ? "Quản trị hệ thống" : "Các chức năng học vụ"}
          >
            <div className="academic-container">
              {visibleMenu.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-page={item.id}
                  title={item.shortLabel ? item.label : undefined}
                  aria-label={item.label}
                  aria-current={page === item.id ? "page" : undefined}
                  onClick={() => navigateFromHeader(item.id)}
                >
                  {item.shortLabel || item.label}
                </button>
              ))}
            </div>
          </nav>
        </header>
        <div className="academic-body">
          <main
            id="academic-content"
            className="academic-container"
            tabIndex={-1}
          >
            <div className="academic-breadcrumb">
              <span>{system ? "Admin hệ thống" : "Học vụ"}</span>
              <span>/</span>
              <span>
                {page === passwordPage[role]
                  ? "Đổi mật khẩu"
                  : menu.find((item) => item.id === page)?.label}
              </span>
            </div>
            {children}
          </main>
          <footer className="academic-footer">
            <div className="academic-container">
              <span>© 2026 {brandName}</span>
              <span>{system ? "Quản trị hệ thống" : "Quản trị đào tạo"}</span>
            </div>
          </footer>
        </div>
      </div>
    );
  }
  return (
    <div
      className={"app admin-app management-app " + (open ? "sidebar-open" : "")}
    >
      <button
        className="sidebar-shade"
        aria-label="Đóng menu"
        onClick={() => setOpen(false)}
      />
      <aside id="management-sidebar" className="admin-sidebar">
        <Brand />
        <span className="sidebar-caption">KHÔNG GIAN LÀM VIỆC</span>
        <div className="role-switch">
          <strong>{roleNames[role]}</strong>
        </div>
        <nav className="admin-menu">
          {menu.map((item, i) => {
            const Icon = icons[i % icons.length];
            return (
              <button
                key={item.id}
                className={page === item.id ? "selected" : ""}
                aria-current={page === item.id ? "page" : undefined}
                onClick={() => {
                  onNavigate(item.id);
                  setOpen(false);
                }}
              >
                <Icon size={17} />
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="admin-bottom">
          <button onClick={onLogout}>
            <LogOut size={15} />
            Đăng xuất
          </button>
        </div>
      </aside>
      <main>
        <header className="management-topbar">
          <div>
            <button
              className="btn mobile-sidebar-toggle"
              aria-label={open ? "Đóng menu" : "Mở menu"}
              aria-expanded={open}
              aria-controls="management-sidebar"
              onClick={() => setOpen(!open)}
            >
              {open ? <X size={18} /> : <Menu size={18} />}
            </button>
            <span>{roleNames[role]}</span>
            <ChevronRight size={13} />
            <b>{menu.find((m) => m.id === page)?.label}</b>
          </div>
          <div className="staff-account">
            <span className="staff-avatar">HV</span>
            <span>
              <b>{session?.user.fullName || session?.user.username}</b>
              <small>{session?.user.username}</small>
            </span>
          </div>
        </header>
        {children}
        <DemoFooter onNavigate={onNavigate} admin />
      </main>
    </div>
  );
}
