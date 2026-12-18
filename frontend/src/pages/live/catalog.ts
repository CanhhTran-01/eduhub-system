import { ENDPOINTS } from "../../services/api/backendContract";
export type Op = keyof typeof ENDPOINTS;
export type Row = Record<string, unknown>;
export const names: Record<string, string> = {
  id: "ID",
  studyRange: "Thời gian học",
  registrationRange: "Thời gian đăng ký",
  size: "Sĩ số / sức chứa",
  username: "Tên đăng nhập",
  fullName: "Họ tên",
  email: "Email",
  phone: "Số điện thoại",
  reason: "Lý do",
  role: "Vai trò",
  status: "Trạng thái",
  firstLogin: "Đăng nhập lần đầu",
  createdAt: "Ngày tạo",
  studentCode: "Mã sinh viên",
  dateOfBirth: "Ngày sinh",
  gender: "Giới tính",
  citizenId: "CCCD",
  majorId: "ID ngành",
  cohortId: "ID khóa",
  administrativeClassId: "ID lớp hành chính",
  classId: "ID lớp",
  trainingType: "Hệ đào tạo",
  entranceScore: "Điểm xét tuyển",
  targetGpa: "GPA mục tiêu",
  semesterTargetGpa: "GPA mục tiêu học kỳ",
  className: "Lớp",
  majorName: "Ngành",
  cohortCode: "Khóa",
  activityStatus: "Trạng thái sinh viên",
  academicWarningStatus: "Trạng thái cảnh báo học vụ",
  academicWarningReason: "Lý do cảnh báo",
  statusReason: "Lý do cập nhật",
  totalTeachingPeriods: "Tổng số tiết",
  recruitmentYear: "Năm tuyển dụng",
  facultyId: "ID khoa",
  facultyCode: "Mã khoa",
  facultyName: "Khoa",
  lecturerCode: "Mã giảng viên",
  subjectCode: "Mã học phần",
  subjectName: "Tên học phần",
  credits: "Tín chỉ",
  description: "Mô tả",
  prerequisites: "Học phần tiên quyết",
  requiredBy: "Học phần yêu cầu môn này",
  prerequisiteSubjectIds: "ID các môn tiên quyết (cách nhau bằng dấu phẩy)",
  semesterName: "Tên kỳ học (HK_1 - 2026-2027)",
  semesterCode: "Mã kỳ",
  startDate: "Ngày bắt đầu học",
  endDate: "Ngày kết thúc học",
  registrationStart: "Ngày mở đăng ký",
  registrationEnd: "Ngày đóng đăng ký",
  moduleClassCode: "Mã lớp học phần",
  semesterId: "ID kỳ học",
  subjectId: "ID học phần",
  lecturerId: "ID giảng viên",
  lecturerName: "Giảng viên",
  maxCapacity: "Sức chứa",
  currentSize: "Sĩ số",
  isLocked: "Đã khóa",
  lockedGrade: "Đã khóa điểm",
  keyword: "Từ khóa",
  withoutPrerequisites: "Chưa có môn tiên quyết",
  classSequence: "Số thứ tự lớp",
  schedules: "Buổi học",
  dataSource: "Nguồn dữ liệu",
  accountNotificationStatus: "Trạng thái gửi email",
  accountNotificationError: "Lỗi gửi email",
  onTimeStudentCount: "Học đúng kỳ",
  retakeStudentCount: "Học lại",
  missedStudentCount: "Học chậm",
  expectedStudentCount: "Nhu cầu",
  recommendedClassCount: "Số lớp đề xuất",
  existingClassCount: "Số lớp hiện có",
  historyComplete: "Đủ lịch sử học",
};
export const labels: Record<string, string> = {
  STUDENT: "Sinh viên",
  LECTURER: "Giảng viên",
  ACADEMIC_ADMIN: "Admin học vụ",
  SYSTEM_ADMIN: "Admin hệ thống",
  CHINH_QUY: "Chính quy",
  LIEN_THONG: "Liên thông",
  VAN_BANG_2: "Văn bằng 2",
};
export interface Action {
  op: Op;
  title: string;
  fields: string[];
}
const act = (op: Op, title: string, fields = ""): Action => ({
  op,
  title,
  fields: fields.split(" ").filter(Boolean),
});
export const profileAction = act(
  "myStudentUpdate",
  "Cập nhật hồ sơ",
  "phone targetGpa",
);
interface Screen {
  title: string;
  list: Op;
  detail?: Op;
  columns: string;
  filters: string;
  status?: string;
  create?: Action;
  actions: Action[];
}
const term =
  "semesterName! registrationStart! registrationEnd! startDate! endDate!";
export const catalog: Record<string, Screen> = {
  accounts: {
    title: "Tài khoản người dùng",
    list: "adminUsersSearch",
    detail: "adminUserGet",
    columns: "username email role status",
    filters: "keyword",
    actions: [
      act("adminUserLock", "Khóa tài khoản", "reason!"),
      act("adminUserUnlock", "Mở khóa"),
      act("adminUserResetPassword", "Gửi mật khẩu tạm qua email"),
    ],
  },
  admin: {
    title: "Quản lý sinh viên",
    list: "studentsSearch",
    detail: "studentGet",
    columns:
      "studentCode fullName className majorName cohortCode activityStatus",
    filters: "keyword majorId cohortId classId activityStatus",
    create: act(
      "studentCreate",
      "Thêm sinh viên",
      "fullName! dateOfBirth gender email phone citizenId! majorId! cohortId! administrativeClassId! trainingType! entranceScore reason!",
    ),
    actions: [
      act(
        "studentUpdate",
        "Cập nhật sinh viên",
        "fullName dateOfBirth email phone citizenId targetGpa statusReason",
      ),
    ],
  },
  teachers: {
    title: "Quản lý giảng viên",
    list: "lecturersSearch",
    detail: "lecturerGet",
    columns: "lecturerCode fullName email phone facultyName status",
    filters: "keyword lecturerCode fullName facultyCode status",
    status: "ACTIVE INACTIVE",
    create: act(
      "lecturerCreate",
      "Thêm giảng viên",
      "fullName! dateOfBirth! email! phone citizenId facultyId! recruitmentYear! teachingSubjectIds! reason!",
    ),
    actions: [
      act(
        "lecturerUpdate",
        "Cập nhật hồ sơ giảng viên",
        "fullName dateOfBirth email phone citizenId teachingSubjectIds reason",
      ),
    ],
  },
  subjects: {
    title: "Danh mục học phần",
    list: "subjectsSearch",
    detail: "subjectGet",
    columns: "subjectCode subjectName credits prerequisites status",
    filters:
      "keyword subjectCode subjectName credits status withoutPrerequisites",
    status: "ACTIVE INACTIVE",
    create: act(
      "subjectCreate",
      "Thêm học phần",
      "subjectName! credits! totalTeachingPeriods! description",
    ),
    actions: [
      act(
        "subjectUpdate",
        "Sửa học phần",
        "subjectName! credits! totalTeachingPeriods description",
      ),
      act(
        "subjectSetPrerequisites",
        "Thay danh sách tiên quyết",
        "prerequisiteSubjectIds",
      ),
      act("subjectDeactivate", "Ngừng sử dụng", "reason!"),
      act("subjectDelete", "Xóa học phần", "reason!"),
    ],
  },
  terms: {
    title: "Kỳ học",
    list: "semestersSearch",
    detail: "semesterGet",
    columns: "semesterCode studyRange registrationRange status",
    filters: "keyword status",
    status: "UPCOMING ONGOING ENDED",
    create: act("semesterCreate", "Tạo kỳ học", term),
    actions: [
      act("semesterUpdate", "Cập nhật kỳ học", term),
    ],
  },
  classes: {
    title: "Lớp học phần",
    list: "moduleClassesSearch",
    detail: "moduleClassGet",
    columns:
      "moduleClassCode subjectName semesterCode lecturerName size status",
    filters: "keyword semesterId subjectId lecturerId status",
    status: "UNSCHEDULED SCHEDULED OPEN CLOSED COMPLETED CANCELLED",
    actions: [
      act("moduleClassUpdate", "Đổi sức chứa", "maxCapacity! reason!"),
      act("moduleClassCancel", "Hủy lớp", "reason!"),
    ],
  },
};
