export type StatusTone = "neutral" | "success" | "info" | "warning" | "danger";

type StatusInfo = { label: string; tone: StatusTone };

const statuses = {
  ACTIVE: { label: "Đang hoạt động", tone: "success" },
  INACTIVE: { label: "Ngừng hoạt động", tone: "neutral" },
  LOCKED: { label: "Đã khóa", tone: "warning" },
  DISABLED: { label: "Vô hiệu hóa", tone: "danger" },
  NO_ACCOUNT: { label: "Chưa có tài khoản", tone: "neutral" },
  STUDYING: { label: "Đang học", tone: "success" },
  DEACTIVATED: { label: "Ngừng hoạt động", tone: "neutral" },
  DELETED: { label: "Đã xóa", tone: "danger" },
  UPCOMING: { label: "Sắp diễn ra", tone: "info" },
  ONGOING: { label: "Đang diễn ra", tone: "success" },
  ENDED: { label: "Đã kết thúc", tone: "neutral" },
  UNSCHEDULED: { label: "Chưa xếp lịch", tone: "warning" },
  SCHEDULED: { label: "Đã xếp lịch", tone: "info" },
  OPEN: { label: "Mở đăng ký", tone: "success" },
  CLOSED: { label: "Đã đóng đăng ký", tone: "neutral" },
  COMPLETED: { label: "Đã hoàn thành", tone: "success" },
  CANCELLED: { label: "Đã hủy", tone: "danger" },
  REGISTERED: { label: "Đã đăng ký", tone: "success" },
  DROPPED: { label: "Đã hủy", tone: "danger" },
  WAITING_API: { label: "Chờ kết nối xử lý", tone: "warning" },
  PROCESSING: { label: "Đang xử lý", tone: "info" },
  READY: { label: "Đã lập chỉ mục", tone: "success" },
  FAILED: { label: "Thất bại", tone: "danger" },
  PENDING: { label: "Đang chờ", tone: "warning" },
  WAITING_RETRY: { label: "Chờ gửi lại", tone: "warning" },
  SENT: { label: "Đã gửi", tone: "success" },
  PERMANENTLY_FAILED: { label: "Gửi thất bại", tone: "danger" },
  SKIPPED: { label: "Bỏ qua", tone: "neutral" },
  DRAFT: { label: "Bản nháp", tone: "neutral" },
  CLASSES_READY: { label: "Đã chuẩn bị lớp", tone: "info" },
  PREVIEWED: { label: "Đã phân bổ", tone: "info" },
  CONFIRMING: { label: "Đang xác nhận", tone: "info" },
  PARTIALLY_CONFIRMED: { label: "Hoàn tất một phần", tone: "warning" },
  CONFIRMED: { label: "Đã nhập học", tone: "success" },
  VALID: { label: "Hợp lệ", tone: "success" },
  INVALID: { label: "Không hợp lệ", tone: "danger" },
  CONFLICT: { label: "Mâu thuẫn", tone: "danger" },
  EXISTING: { label: "Đã tồn tại", tone: "info" },
  ENROLLED: { label: "Đã nhập học", tone: "success" },
  NORMAL: { label: "Trong định mức", tone: "success" },
  RESERVE: { label: "Dùng suất dự bị", tone: "warning" },
  BELOW_MINIMUM: { label: "Dưới mức tối thiểu", tone: "danger" },
  QUEUED: { label: "Đang chờ xếp lịch", tone: "warning" },
  RUNNING: { label: "Đang tìm lịch phù hợp", tone: "info" },
  STOP_REQUESTED: { label: "Đang dừng xếp lịch", tone: "warning" },
  FEASIBLE: { label: "Sẵn sàng áp dụng", tone: "success" },
  NO_FEASIBLE_SOLUTION: { label: "Chưa có lịch hợp lệ", tone: "danger" },
  STOPPED: { label: "Đã dừng xếp lịch", tone: "neutral" },
  INTERRUPTED: { label: "Xếp lịch bị gián đoạn", tone: "danger" },
  APPLIED: { label: "Đã áp dụng lịch", tone: "success" },
} as const satisfies Record<string, StatusInfo>;

const unknownStatus: StatusInfo = { label: "Chưa xác định", tone: "neutral" };

export function getStatus(value: unknown): StatusInfo {
  return typeof value === "string" && Object.hasOwn(statuses, value)
    ? statuses[value as keyof typeof statuses]
    : unknownStatus;
}

export function usageStatusLabel(value: unknown) {
  if (value === "ACTIVE") return "Đang sử dụng";
  if (value === "INACTIVE") return "Ngừng sử dụng";
  return getStatus(value).label;
}

export function knowledgeStatusLabel(value: unknown) {
  if (value === "INACTIVE") return "Đã tắt";
  if (value === "FAILED") return "Xử lý thất bại";
  return usageStatusLabel(value);
}
