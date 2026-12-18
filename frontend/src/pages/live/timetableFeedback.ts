import type { TimetablePlanResponse } from "../../../docs/fe-api-contract";

export const activePlanStates = new Set([
  "QUEUED",
  "RUNNING",
  "STOP_REQUESTED",
]);

export function timetablePlanNotice({
  state,
  id,
  allocation,
}: TimetablePlanResponse) {
  const plan = `Phương án #${id}`;
  switch (state) {
    case "QUEUED":
      return {
        title: "Đã tiếp nhận yêu cầu xếp lịch",
        message: `${plan} đang chờ xử lý.`,
        tone: "loading",
      } as const;
    case "RUNNING":
      return {
        title: "Đang tìm phương án xếp lịch",
        message: plan,
        tone: "loading",
      } as const;
    case "STOP_REQUESTED":
      return {
        title: "Đã gửi yêu cầu dừng xếp lịch",
        message: `${plan} đang chờ xác nhận dừng.`,
        tone: "loading",
      } as const;
    case "STOPPED":
      return {
        title: "Đã dừng xếp lịch",
        message: allocation ? `${plan} vẫn có lịch nháp để xem xét.` : plan,
        tone: "info",
      } as const;
    case "FEASIBLE":
      return {
        title: "Đã tìm được phương án xếp lịch",
        message: `${plan} đã sẵn sàng để xem trước và áp dụng.`,
        tone: "success",
      } as const;
    case "NO_FEASIBLE_SOLUTION":
      return {
        title: "Chưa tìm được phương án hợp lệ",
        message: `${plan} đã kết thúc trong giới hạn tìm kiếm hiện tại.`,
        tone: "warning",
      } as const;
    case "FAILED":
      return {
        title: "Tác vụ xếp lịch thất bại",
        message: `Hãy kiểm tra dữ liệu đầu vào của ${plan.toLowerCase()}.`,
        tone: "error",
      } as const;
    case "INTERRUPTED":
      return {
        title: "Tác vụ xếp lịch bị gián đoạn",
        message: `${plan} chưa hoàn tất.`,
        tone: "warning",
      } as const;
    case "APPLIED":
      return {
        title: "Đã áp dụng lịch chính thức",
        message: plan,
        tone: "success",
      } as const;
  }
}
