import { roleNames } from "../../config/navigation";
import type { Role } from "../../types/navigation";

const avatars: Record<Role, string> = {
  student: "SV",
  lecturer: "GV",
  "academic-admin": "HV",
  "system-admin": "HT",
};

export function PortalAccount({
  role,
  name,
  onChangePassword,
  onLogout,
}: {
  role: Role;
  name?: string;
  onChangePassword: () => void;
  onLogout: () => void;
}) {
  return (
    <div className="academic-account">
      <span className="academic-avatar" aria-hidden="true">
        {avatars[role]}
      </span>
      <div>
        <strong>{name || roleNames[role]}</strong>
        <small>{roleNames[role]}</small>
        <div className="academic-account-actions">
          <button type="button" onClick={onChangePassword}>
            Đổi mật khẩu
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={onLogout}>
            Đăng xuất
          </button>
        </div>
      </div>
    </div>
  );
}
