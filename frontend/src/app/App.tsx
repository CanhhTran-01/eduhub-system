import { PageErrorBoundary } from "../components/common/PageErrorBoundary";
import { backendEnabled, ApiError } from "../services/api/httpClient";
import { LiveAccountPage } from "../pages/auth/LiveAccountPage";
import { loginHash, roleHome, passwordPage } from "../config/navigation";
import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { useUI } from "../context/UIContext";
import { AppDialog } from "../components/common/AppDialog";
import { PasswordForm } from "../components/common/PasswordForm";
import { Toast } from "../components/common/Toast";
import StudentLayout from "../layouts/StudentLayout";
import AdminLayout from "../layouts/AdminLayout";
import HomePage from "../pages/home/HomePage";
import { AppRoutes, pageRoles } from "../routes/AppRoutes";
import type { Page } from "../types/navigation";
import { PageSkeleton } from "../components/common/Skeleton";
import { dismissLoadingNotifications } from "../utils/notifications";

export default function App() {
  const readPage = (): Page => {
    const hash = window.location.hash.slice(1);
    const raw = hash === "academic-dashboard" ? "admin" : hash;
    const value = [
      "system-dashboard",
      "permissions",
      "audit",
      ...(backendEnabled ? [] : ["settings"]),
    ].includes(raw)
      ? "accounts"
      : raw;
    return Object.hasOwn(pageRoles, value) ? (value as Page) : "register";
  };
  const { expiryRevision, logged, logout, role, session } = useAuth();
  const seenExpiry = useRef(expiryRevision);
  const [page, setPage] = useState<Page>(readPage);
  const [readyPage, setReadyPage] = useState<Page>();
  const [showHome, setShowHome] = useState(!logged);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const change = () => setPage(readPage());
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const { setDialog, notify } = useUI();
  function navigate(next: Page) {
    setShowHome(false);
    if (next === "academic-dashboard") next = "admin";
    if (
      ["system-dashboard", "permissions", "audit"].includes(next) ||
      (next === "settings" && !backendEnabled)
    )
      next = "accounts";
    window.location.hash = next;
    setPage(next);
  }
  function confirmLogout() {
    setDialog({
      title: "Đăng xuất",
      body: "Bạn có chắc chắn muốn đăng xuất khỏi phiên đăng nhập?",
      confirm: "Đăng xuất",
      action: async () => {
        const result = await logout();
        if (result.error instanceof ApiError && result.error.kind === "session") return;
        if (result.error) {
          notify("Chưa xác nhận được việc thu hồi phiên trên máy chủ.", "warning", "Đã đăng xuất trên thiết bị này");
        } else {
          notify(result.confirmed ? "Đã đăng xuất khỏi phiên đăng nhập." : "Đã đăng xuất trên thiết bị này.");
        }
      },
    });
  }
  const activePage =
    logged && session?.requirePasswordChange
      ? passwordPage[role]
      : logged && pageRoles[page] !== role
        ? roleHome[role]
        : page;
  const atHome = !logged || (showHome && !session?.requirePasswordChange);
  useEffect(() => dismissLoadingNotifications(), [activePage, atHome]);
  useLayoutEffect(() => {
    if (expiryRevision === seenExpiry.current) return;
    seenExpiry.current = expiryRevision;
    if (!logged) window.history.replaceState(null, "", loginHash);
  }, [expiryRevision, logged]);
  useLayoutEffect(() => {
    if (atHome) return;
    const viewport = root.current?.querySelector(".academic-body");
    (viewport ?? window).scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [activePage, atHome]);
  useEffect(() => {
    if (atHome) {
      setReadyPage(undefined);
      return;
    }
    const timer = window.setTimeout(() => setReadyPage(activePage), 240);
    return () => window.clearTimeout(timer);
  }, [activePage, atHome]);
  useEffect(() => {
    if (!logged) setShowHome(true);
  }, [logged]);
  useEffect(() => {
    if (logged && !atHome && page !== activePage) {
      window.history.replaceState(null, "", "#" + activePage);
      setPage(activePage);
    }
  }, [logged, activePage, page, atHome]);
  const content =
    backendEnabled && activePage !== passwordPage[role] ? (
      <LiveAccountPage
        key={activePage}
        page={activePage}
        onNavigate={navigate}
      />
    ) : (
      <AppRoutes page={activePage} onNavigate={navigate} />
    );
  const portalContent = (
    <div key={activePage} className="portal-page-enter">
      {readyPage !== activePage ? (
        <PageSkeleton role={pageRoles[activePage] === "student" ? "student" : pageRoles[activePage] === "lecturer" ? "lecturer" : "admin"} />
      ) : (
        <PageErrorBoundary>{content}</PageErrorBoundary>
      )}
    </div>
  );
  return (
    <div ref={root}>
      {atHome ? (
        <HomePage onNavigate={navigate} />
      ) : session?.requirePasswordChange ? (
        <main className="password-first-shell portal-page-enter">
          <PageErrorBoundary>
            <PasswordForm onLogout={confirmLogout} />
          </PageErrorBoundary>
        </main>
      ) : pageRoles[activePage] !== "student" ? (
        <AdminLayout
          page={activePage}
          role={pageRoles[activePage]}
          onNavigate={navigate}
          onLogout={confirmLogout}
        >
          {portalContent}
        </AdminLayout>
      ) : (
        <StudentLayout
          page={activePage}
          onNavigate={navigate}
          onLogout={confirmLogout}
        >
          {portalContent}
        </StudentLayout>
      )}
      <Toast />
      {logged && <AppDialog />}
    </div>
  );
}
