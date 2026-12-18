import type { AdmissionConfirmationResponse } from "../../services/api/backendContract";
import type { NotificationTone } from "../../utils/notifications";

export function admissionConfirmationNotice(
  result: AdmissionConfirmationResponse,
  refreshed: boolean,
  hasEmailProgress: boolean,
) {
  const { enrolled, failed, skipped, state } = result;
  const partial = state === "PARTIALLY_CONFIRMED" || failed > 0 || skipped > 0;
  const pending = state === "CONFIRMING";
  const tone: NotificationTone =
    partial || !refreshed
      ? "warning"
      : pending || !enrolled
        ? "info"
        : "success";
  const title = pending
    ? "Đang xác nhận nhập học"
    : partial
      ? enrolled
        ? "Đã xác nhận nhập học một phần"
        : "Chưa có hồ sơ mới được xác nhận nhập học"
      : state === "CONFIRMED" && enrolled > 0
        ? "Đã xác nhận nhập học"
        : "Đã nhận kết quả xác nhận nhập học";
  const message = [
    `${enrolled} đã nhập học, ${failed} thất bại, ${skipped} bỏ qua.`,
    hasEmailProgress ? "Theo dõi trạng thái gửi ở mục tiến độ email." : "",
    refreshed
      ? ""
      : "Chưa tải lại được phương án. Hãy cập nhật dữ liệu trước khi thao tác tiếp.",
  ]
    .filter(Boolean)
    .join(" ");
  const details = result.applicants
    .filter(
      ({ state }) =>
        state === "FAILED" || state === "INVALID" || state === "CONFLICT",
    )
    .map(
      ({ rowNumber }) =>
        `Dòng Excel ${rowNumber} cần đối chiếu trong danh sách hồ sơ.`,
    );
  return { title, message, tone, details };
}
