import { beginOperation } from "../../utils/notifications";
import { notifyOperationFailure } from "../../utils/operationFeedback";
import { readAllPages, useLiveRequest } from "../live/client";
import { Users, GraduationCap, BookOpen, UserCog, Shield } from "lucide-react";
import "./accounts.css";
import { useAcademic } from "../../context/AcademicContext";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useUI } from "../../context/UIContext";
import { useManagement } from "../../context/ManagementContext";
import { useFormErrors } from "../../hooks/useFormErrors";
import { closePortalDialog } from "../../utils/closePortalDialog";
import { Skeleton, TableSkeleton } from "../../components/common/Skeleton";
import { Detail } from "../../components/academic-admin/AcademicUI";
import { StatusBadge } from "../../components/common/StatusBadge";
import { getStatus } from "../../utils/statusLabels";
import { formatDateTime } from "../../utils/formatDate";
import type { ResetPasswordRequest, UserInfoResponse } from "../../types/dto";
import type {
  UserAccountDetailResponse,
  UserAccountSummaryResponse,
} from "../../services/api/backendContract";
type AccountRow = {
  id: number;
  username: string;
  role: string;
  status: string;
  fullName?: string | null;
};
const roles: Record<string, string> = {
  STUDENT: "Sinh viên",
  LECTURER: "Giảng viên",
  ACADEMIC_ADMIN: "Admin học vụ",
  SYSTEM_ADMIN: "Admin hệ thống",
};
const statuses = ["ACTIVE", "LOCKED", "DISABLED"];
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
export default function AccountsPage() {
  const { users } = useAuth();
  const { excludedLecturerCodes } = useAcademic();
  const { log } = useManagement();
  return (
    <AccountScreen
      users={users.filter(
        (u) =>
          !(
            u.role === "LECTURER" && excludedLecturerCodes.includes(u.username)
          ),
      )}
      log={log}
    />
  );
}
export function LiveAccounts() {
  return <AccountScreen users={[]} live />;
}
function AccountScreen({
  users,
  live = false,
  log = () => {},
}: {
  users: UserInfoResponse[];
  live?: boolean;
  log?: (actor: string, action: string, detail: string) => void;
}) {
  const { setUsers, session, resetPassword, clearSession } = useAuth();
  const { setDialog } = useUI();
  const request = useLiveRequest();
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [modal, setModal] = useState<{
    user: AccountRow;
    mode: "lock" | "reset";
  } | null>(null);
  const [detail, setDetail] = useState<
    UserAccountDetailResponse | UserInfoResponse | null
  >(null);
  const [pending, setPending] = useState(false);
  const form = useFormErrors((f): Record<string, string[]> =>
    modal?.mode === "lock"
      ? {
          reason: String(f.get("reason") ?? "").trim()
            ? []
            : ["Vui lòng nhập lý do khóa tài khoản."],
        }
      : {},
  );
  const [remote, setRemote] = useState<UserAccountSummaryResponse[]>(),
    [error, setError] = useState(""),
    [revision, refresh] = useState(0);
  const activeQuery = useRef(query);
  activeQuery.current = query;
  const selectedRequest = useRef(0);
  const detailPanel = useRef<HTMLElement>(null);
  const modalPanel = useRef<HTMLElement>(null);
  const closeDetail = () => closePortalDialog(detailPanel.current, () => setDetail(null));
  const closeModal = () => closePortalDialog(modalPanel.current, () => setModal(null));
  useEffect(() => () => { selectedRequest.current++; }, []);

  function fetchAccounts(active = () => true) {
    return readAllPages<UserAccountSummaryResponse>(
      request, "adminUsersSearch", new URLSearchParams({ keyword: query.trim() }), active,
    );
  }

  async function reloadAfterWrite() {
    try {
      const result = await fetchAccounts();
      if (activeQuery.current === query) {
        setRemote(result);
        setError("");
      }
      return true;
    } catch {
      if (activeQuery.current === query) setError("Dữ liệu danh sách tài khoản chưa được cập nhật.");
      return false;
    }
  }

  useEffect(() => {
    if (!live) return;
    let active = true;
    setRemote(undefined);
    setError("");
    const timer = setTimeout(() => {
      fetchAccounts(() => active)
        .then((r) => {
          if (active) {
            setRemote(r);
          }
        })
        .catch((e) => {
          if (!active) return;
          setError("Chưa tải được danh sách tài khoản.");
          notifyOperationFailure(e, "tải danh sách tài khoản", { shownInline: true });
        });
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [live, request, query, revision]);
  const source: AccountRow[] = live ? (remote ?? []) : users;
  const filtered = source.filter(
    (u) =>
      normalize(u.username + (live ? "" : " " + (u.fullName ?? ""))).includes(
        normalize(query),
      ) &&
      (!role || u.role === role) &&
      (!status || u.status === status),
  );
  const count = filtered.length;
  const pages = Math.max(1, Math.ceil(count / size)),
    current = Math.min(page, pages),
    start = (current - 1) * size;
  const visible = filtered.slice(start, start + size);
  function clear() {
    setQuery("");
    setRole("");
    setStatus("");
    setPage(1);
  }
  async function open(user: AccountRow, mode: "lock" | "reset") {
    form.reset();
    const version = ++selectedRequest.current;
    try {
      const account = live
        ? await request<UserAccountDetailResponse>("adminUserGet", user.id)
        : user;
      if (version === selectedRequest.current) setModal({ user: account, mode });
    } catch (e) {
      if (version === selectedRequest.current) notifyOperationFailure(e, "tải chi tiết tài khoản");
    }
  }
  async function showDetail(user: AccountRow) {
    const version = ++selectedRequest.current;
    try {
      const account = live
        ? await request<UserAccountDetailResponse>("adminUserGet", user.id)
        : users.find((item) => item.id === user.id);
      if (account && version === selectedRequest.current) setDetail(account);
    } catch (e) {
      if (version === selectedRequest.current) notifyOperationFailure(e, "tải chi tiết tài khoản");
    }
  }
  function unlock(user: AccountRow) {
    setDialog({
      title: `Mở khóa ${user.username}?`,
      body: `Cho phép ${user.fullName || user.username} đăng nhập trở lại.`,
      confirm: "Mở khóa",
      action: async () => {
        const operation = beginOperation("Đang mở khóa tài khoản…");
        let refreshed = true;
        if (live) {
          try {
            await request("adminUserUnlock", user.id);
            refreshed = await reloadAfterWrite();
          } catch (e) {
            notifyOperationFailure(e, `mở khóa tài khoản ${user.username}`, { operation });
            return;
          }
        } else
          setUsers((old) =>
            old.map((u) => (u.id === user.id ? { ...u, status: "ACTIVE" } : u)),
          );
        log(session?.user.username ?? "", "Mở khóa tài khoản", user.username);
        operation.finish(refreshed ? "" : "Chưa tải lại được danh sách tài khoản.", refreshed ? "success" : "warning",
          `Đã mở khóa tài khoản ${user.username}`);
      },
    });
  }
  return (
    <>
      <div className="page-title account-heading">
        <div>
          <h1>Tài khoản người dùng</h1>
          <p>Tra cứu, khóa, mở khóa và đặt lại mật khẩu.</p>
        </div>
        <div className="account-count" role="status">
          {live && !remote && !error
            ? <Skeleton width={50} height={28} />
            : <strong>{count}</strong>}
          <span>
            tài khoản phù hợp{!live && <> / {users.length} tài khoản</>}
          </span>
        </div>
      </div>
      <section className="card system-accounts">
        <div
          className="account-role-switch"
          role="group"
          aria-label="Lọc tài khoản theo vai trò"
        >
          {[
            { value: "", label: "Tất cả", Icon: Users },
            { value: "STUDENT", label: "Sinh viên", Icon: GraduationCap },
            { value: "ACADEMIC_ADMIN", label: "Admin học vụ", Icon: UserCog },
            { value: "LECTURER", label: "Giảng viên", Icon: BookOpen },
            { value: "SYSTEM_ADMIN", label: "Admin hệ thống", Icon: Shield },
          ].map(({ value, label, Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={role === value}
              onClick={() => {
                setRole(value);
                setPage(1);
              }}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{label}</span>
              <b>
                {live && !remote
                  ? "…"
                  : source.filter((u) => !value || u.role === value).length}
              </b>
            </button>
          ))}
        </div>
        <div className="management-toolbar account-filters">
          <label>
            Tìm kiếm
            <input
              placeholder={
                live ? "Tên đăng nhập…" : "Tên đăng nhập hoặc họ tên…"
              }
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <label>
            Trạng thái
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tất cả trạng thái</option>
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {getStatus(status).label}
                </option>
              ))}
            </select>
          </label>
          <button className="btn" onClick={clear}>
            Xóa bộ lọc
          </button>
        </div>
        {live && !remote ? (error ? null : <TableSkeleton rows={size} columns={4} />) : <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Tên đăng nhập",
                  ...(!live ? ["Họ tên"] : []),
                  "Vai trò",
                  "Trạng thái",
                  "Thao tác",
                ].map((s) => (
                  <th key={s}>{s}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((u) => (
                <tr key={u.id}>
                  <td className="code-text">{u.username}</td>
                  {!live && <td>{u.fullName || "—"}</td>}
                  <td>{roles[u.role] ?? u.role}</td>
                  <td>
                    <StatusBadge status={u.status} />
                  </td>
                  <td>
                    <div className="management-actions">
                      <button
                        className="btn"
                        onClick={() => void showDetail(u)}
                      >
                        Xem
                      </button>
                      {u.status === "LOCKED" ? (
                        <button className="btn" onClick={() => unlock(u)}>
                          Mở khóa
                        </button>
                      ) : (
                        <button
                          className="btn"
                          disabled={
                            u.id === session?.user.id || u.status !== "ACTIVE"
                          }
                          title={
                            u.id === session?.user.id
                              ? "Không thể tự khóa tài khoản đang đăng nhập"
                              : undefined
                          }
                          onClick={() => open(u, "lock")}
                        >
                          Khóa
                        </button>
                      )}
                      <button
                        className="btn"
                        disabled={u.id === session?.user.id}
                        title={
                          u.id === session?.user.id
                            ? "Dùng mục Đổi mật khẩu để thay mật khẩu của bạn"
                            : undefined
                        }
                        onClick={() => open(u, "reset")}
                      >
                        Đặt lại mật khẩu
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>}
        {live && !remote && error && (
          <p role="status" className="empty-state">
            {error}{" "}
            {error && (
              <button className="btn" onClick={() => refresh((n) => n + 1)}>
                Thử lại
              </button>
            )}
          </p>
        )}
        {!count && (!live || remote) && (
          <div className="empty-state" role="status">
            <h2>Không tìm thấy tài khoản phù hợp</h2>
          </div>
        )}
        {(!live || remote) && <div className="account-pagination">
          <p className="account-pagination-summary" role="status">
            {count ? (
              <>
                Hiển thị{" "}
                <strong>
                  {start + 1}–{Math.min(start + size, count)}
                </strong>{" "}
                trong <strong>{count}</strong> tài khoản
              </>
            ) : (
              "Không có tài khoản để hiển thị"
            )}
          </p>
          <div className="account-pagination-controls">
            <label className="account-page-size">
              Số dòng mỗi trang
              <select
                value={size}
                onChange={(e) => {
                  setSize(Number(e.target.value));
                  setPage(1);
                }}
              >
                {[10, 25, 50].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <nav
              className="account-page-navigation"
              aria-label="Phân trang tài khoản"
            >
              <button
                className="btn"
                disabled={current === 1}
                onClick={() => setPage(current - 1)}
                aria-label="Trang trước"
              >
                ← Trước
              </button>
              <span className="account-page-indicator" aria-live="polite">
                Trang <strong>{current}</strong> / {pages}
              </span>
              <button
                className="btn"
                disabled={current === pages}
                onClick={() => setPage(current + 1)}
                aria-label="Trang sau"
              >
                Sau →
              </button>
            </nav>
          </div>
        </div>}
      </section>
      {detail && (
        <div className="dialog-backdrop">
          <section
            ref={detailPanel}
            className="dialog record-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={`Chi tiết tài khoản ${detail.username}`}
          >
            <h2>Chi tiết tài khoản · {detail.username}</h2>
            <Detail
              items={[
                ["Họ tên", detail.fullName || "—"],
                ["Email", detail.email || "—"],
                ["Vai trò", roles[detail.role] ?? detail.role],
                ["Trạng thái", <StatusBadge status={detail.status} />],
                ...("temporarilyLocked" in detail && detail.temporarilyLocked
                  ? ([
                      ["Đăng nhập", <StatusBadge tone="warning" label="Tạm khóa" />],
                    ] as [string, unknown][])
                  : []),
                [
                  "Đổi mật khẩu khi đăng nhập",
                  <StatusBadge
                    tone={detail.firstLogin ? "warning" : "neutral"}
                    label={detail.firstLogin ? "Bắt buộc" : "Không bắt buộc"}
                  />,
                ],
                ...("phone" in detail
                  ? ([["Số điện thoại", detail.phone || "—"]] as [
                      string,
                      unknown,
                    ][])
                  : []),
                ...("createdAt" in detail
                  ? ([["Ngày tạo", formatDateTime(detail.createdAt, "UTC")]] as [
                      string,
                      unknown,
                    ][])
                  : []),
              ]}
            />
            <div className="dialog-actions">
              <button className="btn" onClick={closeDetail}>
                Đóng
              </button>
            </div>
          </section>
        </div>
      )}
      {modal && (
        <div className="dialog-backdrop">
          <section
            ref={modalPanel}
            className="dialog record-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={
              modal.mode === "lock" ? "Khóa tài khoản" : "Đặt lại mật khẩu"
            }
          >
            <h2>
              {modal.mode === "lock" ? "Khóa tài khoản" : "Đặt lại mật khẩu"} ·{" "}
              {modal.user.username}
            </h2>
            {modal.mode === "reset" && (
              <p>
                Hệ thống sẽ tự sinh mật khẩu tạm thời và gửi đến email đã đăng
                ký của người dùng. Người dùng bắt buộc đổi mật khẩu ở lần đăng
                nhập tiếp theo trước khi sử dụng các chức năng khác. Thao tác
                này không tự mở khóa tài khoản.
              </p>
            )}
            <form
              noValidate
              onChange={form.onChange}
              onSubmit={async (e) => {
                e.preventDefault();
                if (pending || !form.check(e.currentTarget)) return;
                const f = new FormData(e.currentTarget);
                const action = modal.mode === "lock" ? "khóa tài khoản" : "đặt lại mật khẩu";
                const operation = beginOperation(`Đang ${action}…`);
                setPending(true);
                try {
                  let refreshed = true;
                  if (live) {
                    if (modal.mode === "lock")
                      await request("adminUserLock", modal.user.id, {
                        reason: String(f.get("reason")).trim(),
                      });
                    else await request("adminUserResetPassword", modal.user.id);
                    if (modal.user.id === session?.user.id) clearSession();
                    else refreshed = await reloadAfterWrite();
                  } else if (modal.mode === "lock")
                    setUsers((old) =>
                      old.map((u) =>
                        u.id === modal.user.id ? { ...u, status: "LOCKED" } : u,
                      ),
                    );
                  else {
                    const request: ResetPasswordRequest = {
                      userId: modal.user.id,
                      reason: String(f.get("reason") ?? "").trim(),
                    };
                    await resetPassword(request);
                  }
                  log(
                    session?.user.username ?? "",
                    modal.mode === "lock"
                      ? "Khóa tài khoản"
                      : "Đặt lại mật khẩu",
                    `${modal.user.username} · ${String(f.get("reason") ?? "").trim()}`,
                  );
                  const title = modal.mode === "lock"
                    ? `Đã khóa tài khoản ${modal.user.username}`
                    : `Đã đặt lại mật khẩu và gửi email cho ${modal.user.username}`;
                  operation.finish(refreshed ? "" : "Chưa tải lại được danh sách tài khoản.",
                    refreshed ? "success" : "warning", title);
                  closeModal();
                  form.reset();
                } catch (e) {
                  form.applyError(e, `${action} ${modal.user.username}`, operation);
                } finally {
                  setPending(false);
                }
              }}
            >
              <div className="record-fields">
                {(modal.mode === "lock"
                  ? [["reason", "Lý do khóa"]]
                  : live
                    ? []
                    : [["reason", "Lý do đặt lại (không bắt buộc)"]]
                ).map(([name, label]) => (
                  <label key={name}>
                    {label}
                    <input
                      name={name}
                      type="text"
                      autoComplete="off"
                      disabled={pending}
                      {...form.props(name)}
                    />
                    {!!form.errors[name]?.length && (
                      <div
                        id={`${name}-error`}
                        className="field-error"
                        aria-live="polite"
                      >
                        {form.errors[name].map((error) => (
                          <div key={error}>{error}</div>
                        ))}
                      </div>
                    )}
                  </label>
                ))}
              </div>

              <div className="dialog-actions">
                <button
                  type="button"
                  className="btn"
                  disabled={pending}
                  onClick={closeModal}
                >
                  Hủy
                </button>
                <button className="btn primary" disabled={pending}>
                  {pending
                    ? "Đang lưu…"
                    : modal.mode === "lock"
                      ? "Khóa tài khoản"
                      : "Đặt lại mật khẩu"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
