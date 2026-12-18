import type { AccountNotificationStatus } from "../../services/api/backendContract";

export function accountEmailOutcome(
  status: AccountNotificationStatus | undefined,
  hasEmail: boolean,
  details: string[],
) {
  const messages: Record<AccountNotificationStatus, string> = {
    SENT: "Email cấp tài khoản đã được gửi.",
    PENDING: "Email cấp tài khoản đang chờ xử lý.",
    FAILED:
      "Hồ sơ đã được tạo, nhưng hệ thống chưa gửi được email cấp tài khoản.",
    SKIPPED: hasEmail
      ? "Hệ thống đã bỏ qua bước gửi email cấp tài khoản."
      : "Hồ sơ chưa có địa chỉ email nên hệ thống chưa gửi thông tin tài khoản.",
  };
  return {
    message: status ? messages[status] : "",
    warning: status === "FAILED" || status === "SKIPPED" || details.length > 0,
    details,
  };
}
