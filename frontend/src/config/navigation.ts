import { backendEnabled } from "../services/api/httpClient";
import type { NavigationItem } from "../types/navigation";
export const loginHash = "#access";

export const studentNavigation: NavigationItem[] = [
  { id: "academic", label: "Học vụ cá nhân" },
  { id: "schedule", label: "Thời khóa biểu" },
  { id: "profile", label: "Hồ sơ cá nhân" },
  { id: "register", label: "Đăng ký học phần" },
];
export const academicAdminNavigation: NavigationItem[] = [
  { id: "admissions", label: "Phân luồng nhập học", shortLabel: "Nhập học" },
  { id: "admin", label: "Quản lý sinh viên", shortLabel: "Sinh viên" },
  { id: "teachers", label: "Quản lý giảng viên", shortLabel: "Giảng viên" },
  { id: "subjects", label: "Danh mục học phần", shortLabel: "Học phần" },
  { id: "rooms", label: "Quản lý phòng học", shortLabel: "Phòng học" },
  { id: "terms", label: "Kỳ học" },
  { id: "classes", label: "Lớp học phần" },
  { id: "class-planning", label: "Xếp lịch" },
  { id: "academic-timetable", label: "Thời khóa biểu" },
  { id: "course-grades", label: "Điểm thi học phần", shortLabel: "Điểm thi" },
  { id: "knowledge", label: "Nguồn tri thức AI", shortLabel: "Tri thức AI" },
  { id: "academic-password", label: "Đổi mật khẩu" },
];
export const lecturerNavigation: NavigationItem[] = [
  { id: "teaching-classes", label: "Lớp học phần của tôi" },
  { id: "teaching-schedule", label: "Lịch giảng dạy" },
  { id: "grades", label: "Quản lý điểm" },
  { id: "lecturer-password", label: "Đổi mật khẩu" },
];
export const systemNavigation: NavigationItem[] = [
  { id: "accounts", label: "Tài khoản người dùng" },
  ...(backendEnabled
    ? [{ id: "settings", label: "Tham số hệ thống" } as const]
    : []),
  { id: "system-password", label: "Đổi mật khẩu" },
];
export const passwordPage = {
  student: "student-password",
  lecturer: "lecturer-password",
  "academic-admin": "academic-password",
  "system-admin": "system-password",
} as const;
export const roleNames = {
  student: "Sinh viên",
  "academic-admin": "Admin học vụ",
  lecturer: "Giảng viên",
  "system-admin": "Admin hệ thống",
};
export const roleHome = {
  student: "schedule",
  "academic-admin": "admin",
  lecturer: "teaching-schedule",
  "system-admin": "accounts",
} as const;

export function accountRole(value: string) {
  switch (value) {
    case "STUDENT":
      return "student";
    case "LECTURER":
      return "lecturer";
    case "ACADEMIC_ADMIN":
      return "academic-admin";
    case "SYSTEM_ADMIN":
      return "system-admin";
    default:
      throw Error("Vai trò của tài khoản chưa được hỗ trợ.");
  }
}
