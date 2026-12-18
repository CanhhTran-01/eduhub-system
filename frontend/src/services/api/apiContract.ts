/**
 * EduHub — hợp đồng REST; luồng nhập học đối chiếu source ngày 24/11/2026.
 * Đọc API_SPECIFICATION.md về validation, token, nullable và giới hạn nghiệp vụ.
 * Chỉ chứa URL có controller; không chứa facade/endpoint dự kiến.
 * Kiểu dữ liệu không phải runtime validator và không tự gửi request/lưu token.
 */

import { API_URLS as FE_API_URLS, type ChatHistoryMessageResponse } from "../../../docs/fe-api-contract";

export type ID = number; // JSON number của Java Long; không dùng username thay ID.
export type LocalDate = string; // yyyy-MM-dd, giữ nguyên ngày, không đổi timezone.
export type LocalDateTime = string; // ISO không có Z; audit createdAt/updatedAt theo UTC, các mốc khác theo giờ Việt Nam.
export type LocalTime = string; // HH:mm, giờ học địa phương tại Việt Nam.
export type Nullable<T> = T | null;

export type RoleName = "STUDENT" | "LECTURER" | "ACADEMIC_ADMIN" | "SYSTEM_ADMIN";
export type UserStatus = "ACTIVE" | "LOCKED" | "DISABLED";
export type TrainingType = "CHINH_QUY" | "LIEN_THONG" | "VAN_BANG_2";
export type ActivityStatus = "STUDYING" | "DEACTIVATED" | "DELETED";
export type LecturerStatus = "ACTIVE" | "INACTIVE";
export type AccountNotificationStatus = "PENDING" | "SENT" | "FAILED" | "SKIPPED";
export type SubjectStatus = "ACTIVE" | "INACTIVE";
export type CatalogStatus = "ACTIVE" | "INACTIVE";
export type SemesterStatus = "UPCOMING" | "ONGOING" | "ENDED";
export type ModuleClassStatus = "UNSCHEDULED" | "SCHEDULED" | "OPEN" | "CLOSED" | "COMPLETED" | "CANCELLED";
export type TimetablePlanState = "QUEUED" | "RUNNING" | "STOP_REQUESTED" | "FEASIBLE" | "NO_FEASIBLE_SOLUTION" | "STOPPED" | "FAILED" | "INTERRUPTED" | "APPLIED";
export type RoomStatus = "ACTIVE" | "INACTIVE";

export interface FieldErrorDetail {
  field: string;
  message: string;
}
export type ApiSuccess<T = void> = {
  success: true;
  message?: string; // Search sinh viên/giảng viên có kết quả sẽ lược field này.
  timestamp: LocalDateTime;
} & ([T] extends [void] ? { data?: never } : { data: T });

export interface ApiError<T = never> {
  success: false;
  code: number; // Mã nghiệp vụ, KHÁC HTTP status.
  message: string;
  errors?: FieldErrorDetail[];
  path?: string;
  timestamp: LocalDateTime;
  data?: T;
}
export type ApiResponse<T = void> = ApiSuccess<T> | ApiError;

export interface PageResponse<T> {
  content: T[];
  pageNumber: number; // Bắt đầu từ 0.
  pageSize: number;
  totalElements: number;
  totalPages: number;
  last: boolean; // JSON là last, KHÔNG phải isLast.
}
export interface PageQuery {
  page?: number; // Mặc định 0; >= 0.
  size?: number; // Mặc định 20; >= 1. BE chưa khai báo giới hạn trên.
}

// Cấu hình hệ thống: chỉ SYSTEM_ADMIN hiện tại trong DB được đọc/sửa danh mục quản trị.
export type SystemConfigGroup = "ADMISSION" | "PEOPLE" | "CURRICULUM" | "ENROLLMENT" | "SCHEDULING" | "IDENTITY" | "NOTIFICATION";
export type SystemConfigDataType = "INTEGER" | "BOOLEAN" | "DURATION" | "STRING" | "STRING_MAP";
export type SystemConfigKey =
  | "people.major-code-prefixes" | "people.faculty-code-prefixes" | "curriculum.training-type-code-prefixes"
  | "admission.min-capacity" | "admission.max-capacity" | "admission.reserve-capacity"
  | "admission.maximum-same-name-per-class" | "admission.student-code-format" | "people.lecturer-code-format"
  | "enrollment.registration.minimum-credits" | "enrollment.registration.maximum-credits"
  | "scheduling.module-class.default-capacity" | "scheduling.module-class.maximum-capacity"
  | "identity.password.minimum-length" | "identity.authentication.max-failed-logins"
  | "identity.authentication.temporary-lock-duration" | "jwt.access-token-lifetime" | "jwt.refresh-token-lifetime"
  | "notification.admission-enabled" | "notification.mail.brand-name" | "notification.mail.login-url"
  | "notification.mail.support-email";
export interface SystemConfigResponse {
  key: SystemConfigKey;
  group: SystemConfigGroup;
  dataType: SystemConfigDataType;
  label: string;
  value: Nullable<string>; // Giá trị hiệu lực; tín chỉ chưa thiết lập có thể null, Duration trả ISO-8601.
  configured: boolean; // true khi đã có ghi đè DB; false dùng nguồn khởi tạo YAML/môi trường.
  revision: number;
  updatedAt: Nullable<LocalDateTime>; // Metadata audit UTC.
  updatedBy: Nullable<string>; // User ID dạng chuỗi khi admin cập nhật qua API.
}
export interface SystemConfigSearchQuery { group?: SystemConfigGroup; }
export interface UpdateSystemConfigsRequest {
  configurations: {
    key: SystemConfigKey;
    value: string; // STRING_MAP dùng JSON.stringify(mapping); không có mapping mặc định. Không null; chuỗi rỗng chỉ dùng cho URL/email hỗ trợ tùy chọn.
    expectedRevision: number; // Số nguyên JSON không âm lấy từ GET của chính key.
  }[]; // 1..22 khóa khác nhau; cả lô cùng thành công hoặc cùng bị từ chối.
}
// 503/4703: thiếu mapping, errors hướng dẫn SYSTEM_ADMIN; 409/4704: nhiều tên cùng khóa viết tắt.
// 409/4701: tải lại để người dùng quyết định; 503/4702: cấu hình chưa đủ/hợp lệ, không tự gán quy chế.

// Identity
export interface LoginRequest {
  username: string;
  password: string;
}
export interface UserInfoResponse {
  id: ID;
  username: string;
  email: Nullable<string>; // Email tài khoản Identity trong login/facade.
  role: RoleName;
  fullName: Nullable<string>; // Login đọc tên hồ sơ theo role; thiếu hồ sơ/admin có thể null.
  firstLogin: boolean; // Java isFirstLogin -> JSON firstLogin.
  status: UserStatus;
}
export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: number; // Giây; mặc định 900, có thể thay qua cấu hình backend.
  user: UserInfoResponse;
  requirePasswordChange: boolean; // true: JWT chỉ dùng đổi mật khẩu/đăng xuất; API nghiệp vụ trả 403/4006.
}
export type RefreshTokenResponse = Pick<
  LoginResponse,
  "accessToken" | "refreshToken" | "tokenType" | "expiresIn" | "requirePasswordChange"
>;

export interface LogoutRequest {
  refreshToken: string; // Cùng phiên accessToken ở header; logout chỉ revoke refresh token, access token còn hạn vẫn hợp lệ.
}
export interface ChangePasswordRequest {
  currentPassword?: Nullable<string>; // Bắt buộc theo nghiệp vụ nếu không first-login.
  newPassword: string; // Đủ policy cả lần đầu; khác username, mật khẩu hiện tại và một mật khẩu chính thức trước đó.
  confirmPassword: string;
}
// Đổi mật khẩu thành công: xóa cả hai token và đăng nhập lại; server chỉ revoke refresh token.
// Access token cũ vẫn hợp lệ đến exp tại Resource Server; endpoint kiểm tra phiên DB có thể từ chối sớm hơn.
export interface AdminUserSearchQuery extends PageQuery {
  keyword?: string; // Tìm username hoặc email; trim/không phân biệt hoa thường/escape wildcard, sort ID tăng dần.
  role?: RoleName;
  status?: UserStatus;
  firstLogin?: boolean; // false là lọc không cần đổi mật khẩu; bỏ tham số là không lọc.
}
export interface UserAccountSummaryResponse {
  id: ID; // User ID, dùng cho API chi tiết và thao tác quản trị.
  username: string;
  role: RoleName;
  status: UserStatus;
}
export interface UserAccountDetailResponse extends UserAccountSummaryResponse {
  failedLoginCount: number;
  lockedUntil: Nullable<LocalDateTime>; // Có thể giữ mốc đã hết hạn; không suy đang khóa chỉ từ việc khác null.
  passwordChangedAt: Nullable<LocalDateTime>; // Cập nhật cả khi reset mật khẩu.
  createdAt: Nullable<LocalDateTime>; // Metadata audit UTC của User, không phải hồ sơ People.
  updatedAt: Nullable<LocalDateTime>;
  email: Nullable<string>;
  firstLogin: boolean; // Đang cần đổi mật khẩu, bao gồm sau reset.
  temporarilyLocked: boolean; // lockedUntil ở tương lai theo giờ Việt Nam, độc lập status=LOCKED.
  fullName: Nullable<string>; // People trả theo User ID/role; admin hoặc thiếu hồ sơ trả null.
  phone: Nullable<string>;
}
export interface LockBody {
  reason: string; // Trim, không blank, <=500; Java dùng LockUserRequest, userId chỉ nằm trong URL.
}
// Lock/unlock/reset từ chối DISABLED bằng 409/4010; quyền SYSTEM_ADMIN/permission vẫn chưa được thực thi.
// Reset gỡ khóa tạm, giữ LOCKED thủ công; revoke mọi refresh token, access token cũ vẫn có thể hợp lệ đến exp.

// Danh mục dùng cho dropdown: danh sách đầy đủ chưa xóa, không phân trang; API yêu cầu JWT ACCESS.
export interface CohortResponse {
  id: ID;
  cohortCode: string;
  startYear: Nullable<number>;
  endYear: Nullable<number>; // Giữ null với dữ liệu khóa cũ chưa có niên khóa.
}
// Tạo khóa dùng chung cho các ngành; không gửi mã/STT hoặc field khác, kể cả null.
export interface CreateCohortRequest {
  startYear: number; // Năm hiện tại theo giờ Việt Nam, duy nhất kể cả lịch sử đã xóa mềm.
  endYear: number; // Số nguyên 2–9999 và lớn hơn startYear; không cố định thời gian đào tạo.
}
export interface UpdateCohortEndYearRequest {
  endYear: number; // Số nguyên 2–9999 và lớn hơn năm bắt đầu đã lưu.
}
export interface MajorResponse {
  id: ID;
  majorCode: string;
  majorName: string;
  status: CatalogStatus; // Giữ cả INACTIVE để mở lại phương án cũ; không suy quyền tạo mới từ danh sách.
}

// People — sinh viên
export interface StudentSearchRequest extends PageQuery {
  // page/size thuộc request query, mặc định 0/20; service kiểm tra page>=0, size>=1.
  keyword?: string;
  majorId?: ID;
  cohortId?: ID;
  classId?: ID; // Query dùng classId; administrativeClassId chỉ thuộc request tạo, PUT không nhận đổi lớp.
  activityStatus?: ActivityStatus;
}
export interface StudentResponse {
  id: ID; // Student ID, không phải User ID.
  studentCode: string;
  fullName: string;
  dateOfBirth: Nullable<LocalDate>;
  email: Nullable<string>;
  phone: Nullable<string>;
  citizenId: Nullable<string>;
  majorName: Nullable<string>;
  cohortCode: Nullable<string>;
  className: Nullable<string>;
  trainingType: Nullable<TrainingType>;
  entranceScore: Nullable<number>;
  targetGpa: Nullable<number>;
  semesterTargetGpa?: Nullable<number>;
  activityStatus: ActivityStatus;
  academicWarningStatus: Nullable<string>; // Chỉ đọc dữ liệu đã lưu; cơ chế đánh giá đang hoãn.
  academicWarningReason: Nullable<string>;
  statusReason: Nullable<string>; // Hiện mapper không gán, thường null.
  createdAt: Nullable<LocalDateTime>;
}
export interface CreateStudentRequest {
  fullName: string; // Không blank, <=255, trim.
  dateOfBirth?: Nullable<LocalDate>; // Nếu có phải quá khứ.
  gender?: Nullable<string>;
  email?: Nullable<string>; // Có giá trị phải email hợp lệ, <=255; thiếu có thể SKIPPED.
  phone?: Nullable<string>; // <=255.
  citizenId: string; // DTO <=32; service bỏ whitespace và yêu cầu 12 chữ số.
  majorId: ID;
  cohortId: ID;
  administrativeClassId: ID;
  trainingType?: TrainingType; // Bỏ field mặc định CHINH_QUY; phải khớp lớp.
  entranceScore?: Nullable<number>; // Không âm.
  reason: string; // Không blank, trim rồi <=500.
}
export interface CreateStudentResponse {
  student: StudentResponse;
  warnings: string[];
  notificationStatus: AccountNotificationStatus;
  notificationError: Nullable<string>;
}
export interface UpdateStudentRequest {
  // Tương ứng UpdateStudentProfileRequest Java; giữ tên type FE và JSON hiện có.
  fullName?: Nullable<string>; // Có gửi khác null thì không được blank, <=255 trước trim.
  dateOfBirth?: Nullable<LocalDate>; // Phải là ngày quá khứ.
  email?: Nullable<string>; // Email hợp lệ <=255, cập nhật User liên kết; null/bỏ field giữ nguyên ở PUT.
  phone?: Nullable<string>; // <=255 trước trim; null/bỏ field giữ nguyên ở PUT.
  citizenId?: Nullable<string>; // Bỏ whitespace, đúng 12 chữ số; không trùng Student khác chưa xóa.
  targetGpa?: Nullable<number>; // 0..4, tối đa 2 chữ số thập phân; null/bỏ field giữ nguyên tại PUT.
  // TODO(ACADEMIC_WARNING_EVALUATION): Chờ Academic đánh giá từ dữ liệu học tập/quy chế; không nhập tay cảnh báo.
  statusReason?: Nullable<string>; // Lý do cập nhật <=500 trước trim; chỉ log, không đổi activityStatus.
  // Key khác bị từ chối, kể cả null hoặc MSSV cũ; không gửi studentCode/administrativeClassId/ngành/khóa/hệ.
  // TODO(STUDENT_ADMINISTRATIVE_CLASS_TRANSFER), TODO(STUDENT_MAJOR_TRANSFER): các use-case riêng, chưa có API.
}
export interface UpdateMyStudentProfileRequest {
  // Tương ứng UpdateMyProfileRequest Java, chỉ dùng cho PATCH /students/me.
  targetGpa?: Nullable<number>; // 0..4, tối đa 2 chữ số thập phân; null xóa; bỏ field giữ nguyên.
  semesterTargetGpa?: Nullable<number>; // Mục tiêu GPA kỳ mặc định của sinh viên.
  phone?: Nullable<string>; // <= 255; null xóa; bỏ field giữ nguyên.
  email?: Nullable<string>; // Email <=255 sau chuẩn hóa; lowercase, trống/null xóa tại User, bỏ field giữ nguyên.
  // Bất kỳ key khác đều bị BE từ chối, kể cả key có giá trị null.
}

// Admission — form upload dùng File của trình duyệt; ba ngưỡng sĩ số chỉ đọc từ BE.
export type AdmissionPlanStatus =
  | "DRAFT" | "CLASSES_READY" | "PREVIEWED"
  | "CONFIRMING" | "PARTIALLY_CONFIRMED" | "CONFIRMED";
export type AdmissionApplicantStatus =
  | "VALID" | "INVALID" | "CONFLICT" | "EXISTING" | "ENROLLED" | "FAILED";
export type AdmissionScenarioLevel = "NORMAL" | "RESERVE" | "BELOW_MINIMUM";
export type NotificationStatus = "PENDING" | "SENT" | "FAILED" | "SKIPPED";

export interface AdmissionScopeQuery {
  majorId: ID;
  cohortId: ID; // ID khóa được chọn; BE đối chiếu cohortCode trong metadata của tệp với khóa này.
}
export interface CreateAdmissionPlanFromFileForm extends AdmissionScopeQuery {
  file: File; // Mẫu XLSX bắt buộc có mã ngành và mã khóa; gửi multipart, convert các số thành chuỗi FormData.
  // Mẫu tải hiện tại có header dòng 7, hồ sơ từ dòng 8; bố cục mẫu cũ còn nhận được mô tả tại ADMISSION_WORKFLOW.md.
  // Sĩ số chỉ đọc từ SystemConfig; không gửi ba ngưỡng hoặc tham số ngoài contract.
}
export interface ImportAdmissionApplicantsForm {
  file: File;
  expectedRevision: number; // File chỉ gồm người bổ sung; giữ dữ liệu cũ trước/sau ENROLLED.
}
export interface ApplyAdmissionScenarioRequest {
  expectedRevision: number;
  classCount: number;
}
export interface AdmissionPlanLookupResponse {
  majorId: ID;
  cohortId: ID;
  plan: Nullable<AdmissionPlanResponse>; // Chưa có: hiển thị upload ban đầu; GET không tạo plan.
}
export interface UpdateAdmissionApplicantRequest {
  expectedRevision: number;
  applicationCode?: Nullable<string>;
  citizenId?: Nullable<string>;
  fullName?: Nullable<string>;
  dateOfBirth?: Nullable<LocalDate>;
  gender?: Nullable<string>;
  email?: Nullable<string>;
  phone?: Nullable<string>;
  entranceScore?: Nullable<number>;
  // Chỉ INVALID/CONFLICT; field vắng giữ nguyên, null xóa tùy chọn. Không nhận field hệ thống.
}
export interface DeleteAdmissionApplicantRequest {
  expectedRevision: number; // Số nguyên không âm, gửi trên query của DELETE; không gửi body.
  // Chỉ bỏ INVALID/CONFLICT bằng xóa mềm; response là AdmissionPlanResponse mới không chứa dòng đã bỏ.
}
export interface AdmissionAssignment {
  applicantId: ID;
  classId: ID;
}
export interface AdjustAdmissionAssignmentsRequest {
  expectedRevision: number;
  assignments: AdmissionAssignment[]; // Không rỗng, mỗi applicant chỉ chuyển một lần.
}
export interface ConfirmAdmissionEnrollmentRequest {
  expectedRevision: number;
  acceptReserve?: boolean;
  acceptBelowMinimum?: boolean;
  reason?: Nullable<string>;
}
export interface AdmissionCapacity {
  minimum: number;
  maximum: number;
  reserve: number;
}
export interface AdmissionScenario {
  classCount: number;
  targetSizes: number[];
  level: AdmissionScenarioLevel;
  reserveUsed: number;
  belowMinimum: boolean;
  insufficientRooms: boolean;
  suitableRooms: number;
  requiredRoomCapacity: number;
  recommended: boolean;
  warnings: string[];
}
export interface AdmissionClassPreview {
  id: ID;
  className: string;
  targetSize: number;
  assignedSize: number;
  currentSize: number;
  minimum: number;
  maximum: number;
  reserve: number;
  reserveUsed: number;
  averageScore: Nullable<number>;
  applicantIds: ID[];
}
export interface AdmissionApplicantResponse {
  id: ID;
  rowNumber: number; // Lần đầu là dòng Excel; lần bổ sung nối số dòng trong plan. Sửa theo applicantId.
  applicationCode: Nullable<string>;
  citizenId: Nullable<string>;
  fullName: Nullable<string>;
  dateOfBirth: Nullable<LocalDate>;
  gender: Nullable<string>;
  email: Nullable<string>;
  phone: Nullable<string>;
  entranceScore: Nullable<number>; // INVALID có thể không parse được điểm.
  state: AdmissionApplicantStatus;
  error: Nullable<string>;
  assignedClassId: Nullable<ID>;
  studentId: Nullable<ID>;
  studentCode: Nullable<string>;
  reusingAccount: boolean;
  warnings: string[];
}
export interface AdmissionPlanResponse {
  id: ID;
  revision: number;
  majorId: ID;
  cohortId: ID;
  totalStudents: number;
  capacity: AdmissionCapacity;
  state: AdmissionPlanStatus;
  selectedClassCount: Nullable<number>;
  scenarios: AdmissionScenario[];
  classes: AdmissionClassPreview[];
  applicants: AdmissionApplicantResponse[];
  averageScoreDifference: number;
  warnings: string[];
  canConfirm: boolean;
  confirmationBlockReasons: string[];
  canSelectScenario: boolean;
  canImportApplicants: boolean;
  canViewEmailProgress: boolean;
}
export interface AdmissionConfirmationResponse {
  planId: ID;
  revision: number;
  state: AdmissionPlanStatus;
  enrolled: number;
  failed: number;
  skipped: number;
  applicants: AdmissionApplicantResponse[];
}
export interface AdmissionNotificationResponse {
  id: ID;
  admissionId: ID;
  state: NotificationStatus;
  failureCount: number;
  error: Nullable<string>;
}
export type NotificationDeliveryState = "PENDING" | "WAITING_RETRY" | "SENT" | "PERMANENTLY_FAILED" | "SKIPPED";
export interface AdmissionNotificationProgressResponse {
  planId: ID;
  totalNotifications: number;
  sentCount: number;
  pendingCount: number;
  retryWaitingCount: number;
  permanentlyFailedCount: number;
  skippedCount: number;
  completedCount: number; // SENT + SKIPPED + lỗi hết lượt; khác số gửi thành công.
  completionPercentage: number;
  isComplete: boolean; // JSON giữ đúng isComplete.
  dispatchEnabled: boolean;
}
export interface SearchAdmissionNotificationsRequest extends PageQuery {
  deliveryState?: NotificationDeliveryState;
  // size tối đa 100, ID tăng; lọc trước phân trang.
}
export interface AdmissionNotificationDetailResponse {
  id: ID;
  admissionId: ID;
  studentId: ID;
  fullName: Nullable<string>;
  studentCode: Nullable<string>;
  deliveryState: NotificationDeliveryState;
  failureCount: number;
  nextAttemptAt: Nullable<LocalDateTime>; // Chỉ khi còn chờ; giờ Việt Nam.
  error: Nullable<string>;
  updatedAt: Nullable<LocalDateTime>; // Metadata UTC.
}

// People — hợp đồng live, tách khỏi DTO của chế độ demo.
export type {
  LecturerSearchRequest,
  LecturerSimpleResponse,
  LecturerDetailResponse,
  CreateLecturerRequest,
  UpdateLecturerRequest,
  CreateLecturerResponse,
} from "../../../docs/fe-api-contract";
// Tạo SV đơn lẻ/GV kiểm tra User/phiên từ principal, chỉ gửi một lần sau commit.
// Kết quả gửi chỉ có trong response create, không lưu lâu dài; không có resend/retry.
// Bản ghi/API trạng thái thông báo nhập học vẫn giữ riêng để vận hành retry.

// Curriculum — học phần
export interface SubjectSearchRequest extends PageQuery {
  keyword?: string;
  subjectCode?: string;
  subjectName?: string;
  credits?: number; // Số nguyên >= 1.
  status?: SubjectStatus;
  withoutPrerequisites?: boolean; // Mặc định false.
}
export interface SubjectSimpleResponse {
  id: ID;
  subjectCode: string;
  subjectName: string;
  credits: number;
  totalTeachingPeriods: Nullable<number>; // Dữ liệu cũ có thể chưa bổ sung; xếp lịch yêu cầu số nguyên dương.
}
export interface SubjectResponse extends SubjectSimpleResponse {
  description: Nullable<string>;
  status: SubjectStatus;
  prerequisites: SubjectSimpleResponse[];
  requiredBy: SubjectSimpleResponse[];
}
export interface CreateSubjectRequest {
  // BE tự cấp subjectCode dạng HP000001; FE không gửi mã.
  subjectName: string;
  credits: number; // Số nguyên 1..5.
  totalTeachingPeriods: number; // Số nguyên dương, không nhận chuỗi/boolean/số thập phân.
  description?: Nullable<string>;
}
export interface UpdateSubjectRequest {
  subjectCode?: Nullable<string>; // Bỏ hoặc bằng mã hiện tại; khác mã bị từ chối.
  subjectName: string;
  credits: number; // Số nguyên 1..5.
  totalTeachingPeriods?: Nullable<number>; // Bỏ/null giữ nguyên; không đổi khi môn còn lịch thuộc kỳ chưa kết thúc.
  description?: Nullable<string>; // Bỏ/null xóa mô tả cũ.
}
export interface SubjectActionRequest {
  reason: string;
  confirmed: boolean; // Phải true khi gọi deactivate hoặc DELETE.
}
export interface SetPrerequisiteRequest {
  prerequisiteSubjectIds: ID[]; // Toàn bộ tập cuối cùng; [] gỡ hết; ID > 0.
}

// Scheduling — kỳ học
export interface SemesterSearchRequest extends PageQuery {
  keyword?: string;
  status?: SemesterStatus;
}
export interface CreateSemesterRequest {
  semesterName: string;
  startDate: LocalDate;
  endDate: LocalDate;
  registrationStart: LocalDate;
  registrationEnd: LocalDate;
}
export interface UpdateSemesterRequest extends CreateSemesterRequest {
  confirmDateChange?: boolean; // Mặc định false.
}
export interface SemesterResponse {
  id: ID;
  semesterCode: string;
  semesterName: string;
  startDate: LocalDate;
  endDate: LocalDate;
  registrationStart: LocalDate;
  registrationEnd: LocalDate;
  status: SemesterStatus;
  isLocked: boolean; // JSON vẫn là isLocked (Java dùng Boolean).
}

// Scheduling — lớp học phần
export interface ModuleClassSearchRequest extends PageQuery {
  keyword?: string; // Chỉ tìm moduleClassCode.
  semesterId?: ID; // Các ID query phải > 0.
  subjectId?: ID;
  lecturerId?: ID;
  status?: ModuleClassStatus;
}
export interface CreateModuleClassRequest {
  maxCapacity?: number; // Bỏ dùng defaultCapacity hiện hành; null/string/token thập phân không hợp lệ.
}
export interface ModuleClassCapacityResponse {
  defaultCapacity: number;
  maximumCapacity: number; // Số nguyên dương, nguồn khởi tạo 80; FE đọc trước khi mở form tạo/sửa lớp.
}
export interface SubjectClassesRequest {
  subjectId: ID;
  confirmAdditionalClasses?: boolean;
  classes: CreateModuleClassRequest[]; // >= 1 phần tử, không phần tử null.
}
export interface CreateModuleClassesRequest {
  subjects: SubjectClassesRequest[]; // >= 1 phần tử; subjectId không lặp.
}
export interface UpdateModuleClassRequest {
  maxCapacity: number; // JSON integer dương <= maximumCapacity hiện hành và >= currentSize.
  reason: string;
}
export interface CancelModuleClassRequest {
  reason: string;
}
export interface OpeningSubjectResponse {
  subjectId: ID;
  subjectCode: string;
  subjectName: string;
  credits: number;
  onTimeStudentCount: number;
  retakeStudentCount: number;
  missedStudentCount: number;
  expectedStudentCount: number;
  recommendedClassCount: number;
  existingClassCount: number;
  dataSource: string; // Adapter hiện dùng DATABASE.
  historyComplete: boolean;
  firstSupportedAdmissionYear: Nullable<number>;
  excludedStudentCount: number;
  scopeNotice: Nullable<string>;
}
export interface ClassScheduleResponse {
  id: ID;
  moduleClassId: ID;
  roomId: ID;
  roomCode: string;
  buildingCode: string;
  roomNumber: string;
  dayOfWeek: number; // 2..8.
  lessonOrderStart: number;
  lessonOrderEnd: number;
  shift: Nullable<number>; // 1..4 nếu khớp đúng một ca; lịch cũ ngoài bốn ca trả null.
  startTime: Nullable<LocalTime>;
  endTime: Nullable<LocalTime>;
  startDate: Nullable<LocalDate>;
  endDate: Nullable<LocalDate>;
}
// GET /module-classes trả PageResponse<ModuleClassSimpleResponse>; chi tiết đọc theo ID lớp.
export interface ModuleClassSimpleResponse {
  id: ID;
  moduleClassCode: string;
  subjectCode: Nullable<string>;
  subjectName: Nullable<string>;
  credits: number;
  semesterCode: string;
  lecturerName: Nullable<string>;
  maxCapacity: number;
  currentSize: number;
  status: ModuleClassStatus;
}
export interface ModuleClassResponse {
  id: ID;
  semesterId: ID;
  subjectId: ID;
  lecturerId: Nullable<ID>;
  classSequence: number;
  dataSource: string; // Hiện "DATABASE".
  moduleClassCode: string;
  subjectCode: Nullable<string>;
  subjectName: Nullable<string>;
  credits: number;
  lecturerName: Nullable<string>;
  semesterCode: string;
  maxCapacity: number;
  currentSize: number;
  status: ModuleClassStatus;
  schedules: ClassScheduleResponse[]; // Lịch thật chưa xóa; lịch mới có startDate=endDate là ngày học.
}

// Luồng chung cho ACADEMIC_ADMIN/LECTURER; backend giới hạn lớp theo tài khoản và phân công hiện tại.
export interface ModuleClassRosterSearchRequest extends PageQuery {
  keyword?: string; // Mã lớp hoặc mã/tên học phần, trim/escape wildcard; semesterId nằm trên URL.
}
export interface ModuleClassStudentResponse {
  enrollmentId: ID;
  studentId: ID;
  studentCode: string;
  fullName: string;
  componentScore1: Nullable<number>;
  componentScore2: Nullable<number>;
  processScore: Nullable<number>; // Điểm đã lưu; không tự tính tại lúc xuất.
  note: string; // Ghi chú đã lưu trên lượt học; chưa ghi chú trả "".
}
export interface ModuleClassRosterResponse {
  moduleClass: ModuleClassResponse;
  students: ModuleClassStudentResponse[]; // REGISTERED/COMPLETED/FAILED chưa xóa, MSSV tăng dần.
}
export type ModuleClassExportColumn =
  | "STUDENT_CODE" | "FULL_NAME" | "COMPONENT_SCORE_1" | "COMPONENT_SCORE_2" | "PROCESS_SCORE" | "NOTE";
export interface ExportModuleClassStudentsRequest {
  columns?: ModuleClassExportColumn[]; // Bỏ field dùng đủ sáu cột; không null/rỗng/trùng, bắt buộc STUDENT_CODE và FULL_NAME.
}
// POST xuất trả XLSX blob đồng bộ, Content-Disposition có tên tệp; lỗi vẫn là ApiResponse JSON.

// Điểm quá trình: chỉ LECTURER được phân công, lớp CLOSED/COMPLETED, lượt học REGISTERED.
export interface ModuleClassGradingResponse {
  moduleClassId: ID;
  moduleClassCode: string;
  semesterId: ID;
  semesterCode: string;
  lecturerId: Nullable<ID>;
  status: ModuleClassStatus;
}
export interface ProcessScoreRosterResponse {
  moduleClass: ModuleClassGradingResponse;
  students: ModuleClassStudentResponse[]; // Chỉ REGISTERED/chưa xóa, MSSV tăng rồi Enrollment ID.
}
export interface UpdateProcessScoreRequest {
  enrollmentId: ID; // Số nguyên JSON dương; không nhận chuỗi hoặc số thập phân.
  componentScore1?: Nullable<number>; // Bỏ giữ nguyên, null xóa, 0 là đã nhập; 0..10, tối đa 3 chữ số thập phân có nghĩa.
  componentScore2?: Nullable<number>;
  note?: Nullable<string>; // Tối đa 500 ký tự trước trim; null/chuỗi trắng xóa ghi chú.
  // Không gửi tên/MSSV/điểm quá trình/thi/tổng kết hoặc cờ hiện diện nội bộ, kể cả null.
}
export interface UpdateProcessScoresRequest {
  students: UpdateProcessScoreRequest[]; // 1..1000 dòng, Enrollment ID không trùng; lỗi thì từ chối toàn bộ.
}
export interface ImportProcessScoresForm {
  file: File; // XLSX theo mẫu, tối đa 5 MB/1000 vị trí dòng; mỗi dòng phải đủ MSSV text, TP1 và TP2.
}
// Import chỉ cập nhật sinh viên có trong tệp, ghi chú trống giữ nguyên; lỗi rows[6].field dùng dòng Excel thực tế.
// Backend chỉ tính quá trình khi đủ TP1/TP2 sau cập nhật, HALF_UP một chữ số; không thay điểm thi/kết quả lượt học.
// Hạn khóa thuộc từng lượt học; API quá trình vẫn chỉ sửa REGISTERED. TODO(AUDIT_LOG): chưa ghi audit.

// Điểm thi học phần: chỉ ACADEMIC_ADMIN; cần điểm quá trình trước khi nhập thi.
export interface SearchCourseGradesRequest extends PageQuery {
  keyword?: string; // MSSV/họ tên, trim/không phân biệt hoa thường/escape LIKE; sort Enrollment ID giảm dần.
  semesterId?: ID;
  subjectId?: ID;
  moduleClassId?: ID;
  // size 1..100; mỗi kết quả là một lượt học, không gộp các lần học lại.
}
export interface CourseGradeResponse extends StudentLearningRecordResponse {
  studentId: ID;
  studentCode: string;
  fullName: string;
}
export interface UpdateCourseGradeRequest {
  finalExamScore: number; // Bắt buộc 0..10, tối đa 3 chữ số thập phân; không nhận null/chuỗi/boolean.
}
export interface ImportCourseGradesForm {
  file: File; // XLSX ba cột MSSV, Họ và tên, Điểm thi học phần; một lớp/kỳ, tối đa 5 MB/1000 vị trí dòng.
}
// Import trả CourseGradeResponse[] của người có trong tệp; lỗi thì từ chối cả lô, errors dùng số dòng Excel thật.
// Lần đầu công bố chốt hạn theo cấu hình backend (mặc định 14 ngày); sửa/import hoặc đổi cấu hình không gia hạn.
// Cấu hình 0 trả gradeLocked=true ngay sau công bố; thời hạn không hợp lệ trả 503/4509.
// GET giữ nguyên điểm đã lưu; PATCH/import tính lại theo thang hiện hành, kể cả khi điểm thi không đổi.
// Thiếu hoặc sai cấu hình thang quy đổi: ghi trả 503/4508.

// Công bố và thu hồi: chọn một cách, cả tập cùng thành công hoặc cùng bị từ chối.
export type ModuleClassPublicationRequest =
  | { selectAll: true; moduleClassIds?: [] }
  | { selectAll?: false; moduleClassIds: ID[] };
export interface ModuleClassPublicationResponse {
  semesterId: ID;
  changedClassCount: number;
  moduleClasses: ModuleClassResponse[];
}

// Đăng ký cá nhân; danh tính sinh viên lấy từ principal, không nhận studentId tùy chọn.
export type EnrollmentStatus = "REGISTERED" | "DROPPED" | "COMPLETED" | "FAILED";
export interface EnrollmentScopeResponse {
  firstSupportedAdmissionYear: number;
  notice: string; // Luôn hiển thị phạm vi chưa bao gồm sinh viên chưa chuyển dữ liệu.
}
export interface EnrollmentResponse {
  id: ID;
  studentId: ID;
  studentCode: string;
  studentName: string;
  moduleClassId: ID;
  moduleClassCode: string;
  semesterId: ID;
  subjectId: ID;
  subjectCode: string;
  subjectName: string;
  credits: number; // Snapshot của lượt học; học lại lấy mức tín chỉ đang áp dụng khi đăng ký lại.
  registeredAt: LocalDateTime;
  droppedAt: Nullable<LocalDateTime>;
  status: EnrollmentStatus;
  componentScore1: Nullable<number>;
  componentScore2: Nullable<number>;
  processScore: Nullable<number>;
  finalExamScore: Nullable<number>;
  courseScore10: Nullable<number>;
  courseScoreLetter: Nullable<string>;
  courseScore4: Nullable<number>;
  gradePublishedAt: Nullable<LocalDateTime>;
  gradeLockAt: Nullable<LocalDateTime>;
  gradeLocked: boolean;
}
export interface RegisterModuleClassRequest { moduleClassId: ID; }
export interface EnrollmentRegistrationResponse {
  enrollment: EnrollmentResponse;
  registeredCredits: number;
  minimumCredits: number;
  maximumCredits: number;
  warnings: string[]; // Dưới tối thiểu vẫn thành công; vượt tối đa trả lỗi, không có bản ghi mới.
  scope: EnrollmentScopeResponse;
}
export interface RegistrationClassResponse {
  moduleClass: ModuleClassResponse;
  prerequisitesMet: boolean;
  missingPrerequisites: SubjectSimpleResponse[];
}
export interface EnrollmentRegistrationOptionsResponse {
  semesterId: ID;
  registrationAllowed: boolean; // Gợi ý theo ngày/cờ khóa; POST vẫn kiểm tra lại mọi điều kiện.
  registeredCredits: number;
  minimumCredits: number;
  maximumCredits: number;
  warnings: string[];
  scope: EnrollmentScopeResponse;
  moduleClasses: RegistrationClassResponse[];
  enrollments: EnrollmentResponse[]; // Giữ cả lượt đã hủy để hiển thị lịch sử.
}

export type RegistrationPeriodStatus = "PREVIEW" | "OPEN" | "CLOSED" | "NO_PERIOD";
export interface RegistrationSemesterResponse {
  semesterId: ID;
  semesterName: string;
  registrationStart: LocalDate;
  registrationEnd: LocalDate;
}
export interface RegistrationPageClassResponse {
  moduleClassId: ID;
  moduleClassCode: string;
  lecturerName: Nullable<string>;
  remainingSeats: number;
  enrollmentId: Nullable<ID>;
}
export interface RegistrationSubjectResponse {
  subjectId: ID;
  subjectCode: string;
  subjectName: string;
  credits: number;
  subjectType: "REQUIRED" | "ELECTIVE";
  prerequisitesMet: boolean;
  missingPrerequisites: SubjectSimpleResponse[];
  classes: RegistrationPageClassResponse[];
}
export interface RegisteredClassResponse {
  enrollmentId: ID;
  subjectId: ID;
  subjectCode: string;
  subjectName: string;
  moduleClassId: ID;
  moduleClassCode: string;
  credits: number;
  lecturerName: Nullable<string>;
}
export interface StudentRegistrationPageResponse {
  status: RegistrationPeriodStatus;
  semester: Nullable<RegistrationSemesterResponse>;
  registeredCredits: Nullable<number>;
  minimumCredits: Nullable<number>;
  maximumCredits: Nullable<number>;
  warnings: string[];
  scope: EnrollmentScopeResponse;
  neededSubjects: RegistrationSubjectResponse[];
  advanceSubjects: RegistrationSubjectResponse[];
  enrollments: RegisteredClassResponse[];
}

export interface ScheduleOptionClassResponse {
  moduleClassId: ID;
  moduleClassCode: string;
  remainingSeats: number;
  schedules: ClassScheduleResponse[];
}
export interface ScheduleOptionSubjectResponse {
  subjectId: ID;
  subjectCode: string;
  subjectName: string;
  credits: number;
  classes: ScheduleOptionClassResponse[];
}
export interface StudentRegistrationScheduleOptionsResponse {
  semesterId: Nullable<ID>;
  minimumCredits: Nullable<number>;
  maximumCredits: Nullable<number>;
  neededSubjects: ScheduleOptionSubjectResponse[];
  advanceSubjects: ScheduleOptionSubjectResponse[];
}

export type {
  ApplyTimetablePlanRequest,
  CreateTimetablePlanRequest,
  DraftTimetableModuleClassResponse,
  TimetableAdditionalSubjectRequest,
  TimetableAllocationResponse,
  TimetablePlanResponse,
  TimetableResponse,
  TimetableSessionResponse,
  TimetableSubjectPhaseResponse,
} from "../../../docs/fe-api-contract";

// Học vụ cá nhân — đọc điểm và hạn khóa đã lưu; GET không tự tính lại tổng kết.
export interface StudentAcademicProfileResponse {
  studentId: ID;
  studentCode: string;
  fullName: string;
  majorId: Nullable<ID>;
  majorName: Nullable<string>;
  cohortId: Nullable<ID>;
  cohortCode: Nullable<string>;
  className: Nullable<string>;
  trainingType: Nullable<TrainingType>;
  admissionYear: Nullable<number>;
  activityStatus: ActivityStatus;
  targetGpa: Nullable<number>;
  semesterTargetGpa?: Nullable<number>;
  academicWarningStatus: Nullable<string>; // Null không có nghĩa đã được đánh giá bình thường.
  academicWarningReason: Nullable<string>;
}
export interface StudentLearningRecordResponse {
  enrollmentId: ID;
  moduleClassId: ID;
  moduleClassCode: string;
  subjectId: ID;
  subjectCode: string;
  subjectName: string;
  semesterId: ID;
  academicYearStart: number;
  semesterNumber: number;
  credits: number; // Snapshot của lượt học, không lấy tín chỉ danh mục hiện tại.
  registeredAt: LocalDateTime;
  status: "REGISTERED" | "COMPLETED" | "FAILED";
  componentScore1: Nullable<number>;
  componentScore2: Nullable<number>;
  processScore: Nullable<number>;
  finalExamScore: Nullable<number>;
  courseScore10: Nullable<number>;
  courseScoreLetter: Nullable<string>;
  courseScore4: Nullable<number>;
  gradePublishedAt: Nullable<LocalDateTime>;
  gradeLockAt: Nullable<LocalDateTime>;
  gradeLocked: boolean; // Suy từ hạn; kết quả cũ thiếu hai mốc giữ true và chỉ đọc.
}
export interface StudentAcademicOverviewResponse {
  student: StudentAcademicProfileResponse;
  currentSemester: Nullable<SemesterResponse>; // Ưu tiên kỳ đang học, sau đó kỳ đang đăng ký; có thể không có.
  semesters: SemesterResponse[]; // Dropdown: kỳ có lượt học và kỳ hiện tại, mới nhất trước.
  cumulativeGpa: Nullable<number>; // Null nếu chưa có điểm hoặc chưa đủ lịch sử toàn khóa.
  currentSemesterGpa: Nullable<number>;
  accumulatedCredits: Nullable<number>; // Null nếu chưa đủ lịch sử; 0 khi đủ lịch sử nhưng chưa tích lũy.
  requiredGraduationCredits: Nullable<number>; // Null khi chưa gắn CTĐT, FE ẩn tiến độ.
  currentRegisteredCredits: Nullable<number>; // Null khi không có kỳ hiện tại, 0 khi kỳ đó chưa đăng ký.
  currentSemesterCourseCount: number;
  currentSemesterGradedCourseCount: number; // Nhận biết GPA mới có một phần kết quả.
  historyComplete: boolean;
  firstSupportedAdmissionYear: number;
  scopeNotice: string; // Hiển thị phạm vi dữ liệu, nhất là khi historyComplete=false.
}
export interface AcademicPrerequisiteResponse {
  subject: SubjectSimpleResponse;
  passed: Nullable<boolean>; // Null khi chưa đủ lịch sử để kết luận chưa đạt.
}
export interface AcademicCourseResponse {
  enrollment: StudentLearningRecordResponse;
  prerequisitesMet: Nullable<boolean>;
  prerequisites: AcademicPrerequisiteResponse[]; // Quan hệ hiện tại, không phải snapshot lúc đăng ký.
}
export interface SemesterTranscriptResponse {
  semester: SemesterResponse;
  semesterGpa: Nullable<number>;
  cumulativeGpa: Nullable<number>; // Chỉ xét lịch sử đến kỳ này, không lấy lượt học lại tương lai.
  accumulatedCredits: Nullable<number>;
  registeredCredits: number; // Gồm cả lượt đã có kết quả, loại hủy/ẩn; không giảm khi giảng viên chốt điểm.
  gradedCourseCount: number;
  courses: AcademicCourseResponse[];
}
export interface StudentTranscriptResponse {
  historyComplete: boolean;
  scopeNotice: string;
  semesters: SemesterTranscriptResponse[];
}
export interface StudentTranscriptQuery { semesterId?: ID; } // Bỏ để xem tất cả kỳ.
export interface StudentSemesterRegistrationResponse {
  semester: SemesterResponse;
  registeredCredits: number;
  historyComplete: boolean;
  scopeNotice: string;
  courses: AcademicCourseResponse[]; // Chỉ học phần đã đăng ký, không có danh sách học phần mở.
}

// Chương trình đào tạo của tôi — số kỳ lộ trình khác semesterId của kỳ học thực tế.
export interface PlannedSubjectResponse {
  subjectId: ID;
  subjectCode: string;
  subjectName: string;
  credits: number;
  subjectType: "REQUIRED" | "ELECTIVE";
}
export interface PlannedSemesterResponse {
  semesterNumber: number;
  subjects: PlannedSubjectResponse[];
}
export interface StudentCurriculumResponse {
  curriculumId: ID;
  curriculumCode: string;
  curriculumName: string;
  majorId: ID;
  majorName: string;
  cohortId: ID;
  cohortCode: Nullable<string>;
  trainingType: TrainingType;
  durationSemesters: number;
  requiredGraduationCredits: number;
  totalCatalogCredits: number; // Không thay số tín chỉ yêu cầu tốt nghiệp bằng số này.
  semesters: PlannedSemesterResponse[]; // Đủ 1..durationSemesters, kể cả nhóm môn rỗng.
}

// Lịch tuần — xác định danh tính từ principal, chưa áp quyền role cho các route này.
export interface WeeklyTimetableQuery { weekStartDate: LocalDate; } // Thứ Hai, tuần phải giao ngày kỳ.
export interface ModuleClassWeeklyTimetableQuery extends WeeklyTimetableQuery {
  moduleClassCode: string;
}
export interface WeeklySessionResponse {
  scheduleId: ID;
  moduleClassId: ID;
  moduleClassCode: string;
  subjectId: ID;
  subjectCode: Nullable<string>;
  subjectName: Nullable<string>;
  lecturerId: Nullable<ID>;
  lecturerName: Nullable<string>;
  date: LocalDate;
  dayOfWeek: number;
  lessonOrderStart: number;
  lessonOrderEnd: number;
  shift: Nullable<number>;
  startTime: Nullable<LocalTime>;
  endTime: Nullable<LocalTime>;
  roomId: ID;
  roomCode: string;
  buildingCode: string;
  roomNumber: string;
}
export interface WeeklyTimetableResponse {
  semester: SemesterResponse;
  weekStartDate: LocalDate;
  weekEndDate: LocalDate;
  sessions: WeeklySessionResponse[];
  unscheduledClasses: ModuleClassSimpleResponse[]; // Không có lịch toàn kỳ; tuần nghỉ không thuộc nhóm này.
}

// Scheduling — phòng
export interface RoomSearchRequest extends PageQuery {
  keyword?: string;
  buildingCode?: string;
  campus?: string;
  status?: RoomStatus;
  minCapacity?: number; // Số nguyên >= 1.
}
export interface FacultyResponse {
  id: ID;
  facultyCode: Nullable<string>; // Mã danh mục lịch sử, không phải tiền tố MSGV mới.
  facultyName: string;
  active: boolean;
}
export interface TrainingTypeResponse {
  trainingType: TrainingType;
  label: string;
  prefix: Nullable<string>;
  hasPrefixMapping: boolean;
}

export interface CreateRoomRequest {
  // BE sinh roomCode dạng CS1-TA1-102; tổng độ dài mã sau ghép tối đa 50 ký tự.
  roomName: string; // <=255, không blank.
  campus: string; // Bắt buộc <=100, chữ/số; BE trim và IN HOA.
  buildingCode: string; // Bắt buộc <=50, chữ/số; BE trim và IN HOA.
  roomNumber: string; // Bắt buộc <=50, chữ số sau trim; giữ số 0 đầu.
  capacity: number; // JSON integer dương; không giới hạn 80.
}
export type UpdateRoomRequest = CreateRoomRequest; // PUT gửi đủ các field bắt buộc.
export interface ChangeRoomStatusRequest {
  status: RoomStatus;
}
export interface RoomResponse {
  id: ID;
  roomCode: string;
  roomName: string;
  campus: string;
  buildingCode: string;
  roomNumber: string;
  capacity: number;
  status: RoomStatus;
}

// AI — hội thoại SSE, lịch sử cá nhân và quản trị nguồn.
export type {
  AcademicProgressResponse,
  AdvisorChatConfigResponse,
  AdvisorChatRequest,
  AdvisorSseEvent,
  AdvisorMessagePayloadResponse,
  ChatResponse,
  ChatHistoryMessageResponse,
  GraduationGoalResponse,
} from "../../../docs/fe-api-contract";
export type KnowledgeSourceStatus = "PROCESSING" | "ACTIVE" | "INACTIVE" | "FAILED" | "DELETED";
export interface ChatRequest {
  message: string; // Không blank, tối đa 2.000 ký tự.
  sessionId?: Nullable<string>; // Chuỗi Long; bỏ/null/blank để bắt đầu hội thoại mới.
}
export interface CitationResponse {
  referenceCode: Nullable<string>; // Mã tham chiếu nội bộ, có thể null với nguồn cũ.
  chunkId: Nullable<ID>;
  sourceId: Nullable<ID>;
  sourceTitle: string;
  pageNumber: Nullable<number>;
  snippet: Nullable<string>; // Null khi nguồn không còn khả dụng.
  sourceAvailable: boolean; // FE giữ câu trả lời, đánh dấu nguồn không còn khả dụng khi false.
}
export interface ChatSessionSummaryResponse {
  sessionId: string;
  title: string;
  topicType: "KNOWLEDGE";
  pinned: boolean;
  startedAt: Nullable<LocalDateTime>;
  lastMessageAt: Nullable<LocalDateTime>;
  lastMessage: Nullable<string>;
}
export interface ChatSessionDetailResponse {
  sessionId: string;
  title: string;
  topicType: "KNOWLEDGE";
  pinned: boolean;
  startedAt: Nullable<LocalDateTime>;
  messages: ChatHistoryMessageResponse[];
}
export interface SearchChatSessionsRequest extends PageQuery {
  keyword?: string; // Tìm tiêu đề; nhóm ghim đứng trước, rồi startedAt/ID giảm dần trong mỗi nhóm.
  fromDate?: LocalDate;
  toDate?: LocalDate; // Gồm cả ngày cuối, không trước fromDate và trước năm 9999.
}
export interface RenameChatSessionRequest {
  title: string;
}
export interface UpdateChatSessionPinRequest {
  pinned: boolean;
}
export interface UploadKnowledgeSourceForm {
  file: File; // PDF có văn bản/DOCX/TXT UTF-8; mặc định tối đa 20 MB. Chưa OCR PDF scan.
  title: string; // Không blank, <=255.
  documentType: string; // Không blank, <=50.
  effectiveDate: LocalDate;
  expiryDate?: LocalDate; // Không trước effectiveDate.
  prevSourceId?: ID;
  confirmSimilar?: boolean;
}
export interface KnowledgeSourceUploadMatchResponse {
  id: ID;
  title: string;
  originalFilename: Nullable<string>;
  effectiveDate: Nullable<LocalDate>;
}
export interface SimilarKnowledgeSourceResponse extends KnowledgeSourceUploadMatchResponse {
  similarityPercent: number;
  canReplace: boolean;
}
export interface KnowledgeSourceSimilarUploadResponse {
  status: "SIMILAR";
  duplicateSource: null;
  similarSources: SimilarKnowledgeSourceResponse[];
}
export interface KnowledgeSourceDuplicateUploadResponse {
  status: "DUPLICATE";
  duplicateSource: KnowledgeSourceUploadMatchResponse;
  similarSources: [];
}
export type KnowledgeSourceProcessingUploadResponse = KnowledgeSourceResponse & { status: "PROCESSING" };
export type KnowledgeSourceUploadApiResponse =
  | ApiSuccess<KnowledgeSourceSimilarUploadResponse>
  | ApiSuccess<KnowledgeSourceProcessingUploadResponse>
  | ApiError<KnowledgeSourceDuplicateUploadResponse>;
export interface SearchKnowledgeSourcesRequest extends PageQuery {
  keyword?: string;
  status?: KnowledgeSourceStatus;
}
export interface KnowledgeSourceResponse {
  id: ID;
  uploadedBy: Nullable<ID>;
  prevSourceId: Nullable<ID>;
  title: string;
  documentType: Nullable<string>;
  originalFilename: Nullable<string>;
  uploadedAt: Nullable<LocalDateTime>;
  effectiveDate: Nullable<LocalDate>;
  expiryDate: Nullable<LocalDate>;
  status: KnowledgeSourceStatus;
  errorMessage: Nullable<string>;
  embeddingModel: Nullable<string>;
  embeddingModelVersion: Nullable<string>; // Metadata lịch sử; BE ghi null khi lập chỉ mục bằng Ollama.
  chunkCount: number;
}
// POST upload trả 200 SIMILAR, 409/4607 DUPLICATE hoặc 202 PROCESSING. Chỉ poll nguồn đã lưu.
// GET lịch sử có Cache-Control no-store.
// 429/4606 và lỗi/quá hạn 503/4605 không lưu lượt hỏi; 409/4609 cần tải lại hội thoại rồi gửi lại.

// URL đã gồm /api/v1; query và HTTP method theo API_SPECIFICATION.md.
const API_BASE_PATH = "/api/v1";
const encodePathId = (id: ID): string => encodeURIComponent(String(id));
export const API_URLS = {
  cohorts: {
    list: API_BASE_PATH + "/cohorts", // GET trả CohortResponse[], ID giảm dần; có cả khóa cũ.
    create: API_BASE_PATH + "/cohorts", // POST CreateCohortRequest, 201 trả CohortResponse trong ApiResponse.
    updateEndYear: (id: ID) => API_BASE_PATH + "/cohorts/" + encodePathId(id),
  },
  majors: {
    list: API_BASE_PATH + "/majors", // GET trả MajorResponse[], mã ngành tăng dần; gồm ACTIVE/INACTIVE.
  },
  faculties: { list: API_BASE_PATH + "/faculties" },
  trainingTypes: { list: API_BASE_PATH + "/training-types" },
  systemConfigs: {
    list: API_BASE_PATH + "/admin/system-configs",
    update: API_BASE_PATH + "/admin/system-configs", // PATCH theo lô, không có API thêm/xóa khóa tùy ý.
  },
  ai: {
    chat: API_BASE_PATH + "/ai/chat",
    chatConfig: API_BASE_PATH + "/ai/chat/config",
    streamChat: API_BASE_PATH + "/ai/chat/stream",
    whatIfAnalyzeStream: FE_API_URLS.ai.whatIfAnalyzeStream,
    sessions: API_BASE_PATH + "/ai/sessions",
    session: (sessionId: string) => API_BASE_PATH + "/ai/sessions/" + encodeURIComponent(sessionId),
    renameSession: (sessionId: string) => API_BASE_PATH + "/ai/sessions/" + encodeURIComponent(sessionId) + "/title",
    updateSessionPin: (sessionId: string) => API_BASE_PATH + "/ai/sessions/" + encodeURIComponent(sessionId) + "/pin",
    deleteSession: (sessionId: string) => API_BASE_PATH + "/ai/sessions/" + encodeURIComponent(sessionId),
    knowledgeSources: API_BASE_PATH + "/ai/documents",
    knowledgeSource: (sourceId: ID) => API_BASE_PATH + "/ai/documents/" + encodePathId(sourceId),
    downloadSource: (sourceId: ID) => API_BASE_PATH + "/ai/documents/" + encodePathId(sourceId) + "/download",
    deactivateSource: (sourceId: ID) => API_BASE_PATH + "/ai/documents/" + encodePathId(sourceId) + "/deactivate",
    activateSource: (sourceId: ID) => API_BASE_PATH + "/ai/documents/" + encodePathId(sourceId) + "/activate",
    reprocessSource: (sourceId: ID) => API_BASE_PATH + "/ai/documents/" + encodePathId(sourceId) + "/reprocess",
    deleteSource: (sourceId: ID) => API_BASE_PATH + "/ai/documents/" + encodePathId(sourceId),
  },
  studentAcademics: {
    overview: API_BASE_PATH + "/students/me/academic",
    transcript: API_BASE_PATH + "/students/me/academic/transcript",
    registration: API_BASE_PATH + "/students/me/academic/registration", // Query semesterId bắt buộc.
    curriculum: API_BASE_PATH + "/students/me/curriculum",
  },
  auth: {
    login: API_BASE_PATH + "/auth/login",
    refresh: API_BASE_PATH + "/auth/refresh",
    logout: API_BASE_PATH + "/auth/logout",
    changePassword: API_BASE_PATH + "/auth/change-password",
  },
  adminUsers: {
    list: API_BASE_PATH + "/admin/users",
    detail: (userId: ID) => API_BASE_PATH + "/admin/users/" + encodePathId(userId),
    lock: (userId: ID) => API_BASE_PATH + "/admin/users/" + encodePathId(userId) + "/lock",
    unlock: (userId: ID) => API_BASE_PATH + "/admin/users/" + encodePathId(userId) + "/unlock",
    resetPassword: (userId: ID) => API_BASE_PATH + "/admin/users/" + encodePathId(userId) + "/reset-password",
  },
  students: {
    list: API_BASE_PATH + "/students",
    create: API_BASE_PATH + "/students",
    detail: (id: ID) => API_BASE_PATH + "/students/" + encodePathId(id),
    update: (id: ID) => API_BASE_PATH + "/students/" + encodePathId(id),
    me: API_BASE_PATH + "/students/me",
    updateMe: API_BASE_PATH + "/students/me",
  },
  admissions: {
    configuration: API_BASE_PATH + "/student-admissions/configuration",
    template: API_BASE_PATH + "/student-admissions/template",
    planByScope: API_BASE_PATH + "/student-admissions/plans/by-scope", // GET majorId/cohortId.
    createPlanFromFile: API_BASE_PATH + "/student-admissions/plans/import",
    applyScenario: (planId: ID) => API_BASE_PATH + "/student-admissions/plans/" + encodePathId(planId) + "/scenario",
    importApplicants: (planId: ID) => API_BASE_PATH + "/student-admissions/plans/" + encodePathId(planId) + "/applicants",
    adjustAssignments: (planId: ID) => API_BASE_PATH + "/student-admissions/plans/" + encodePathId(planId) + "/allocation",
    confirmEnrollment: (planId: ID) => API_BASE_PATH + "/student-admissions/plans/" + encodePathId(planId) + "/confirm",
    updateApplicant: (planId: ID, applicantId: ID) => API_BASE_PATH + "/student-admissions/plans/" + encodePathId(planId) + "/applicants/" + encodePathId(applicantId),
    deleteApplicant: (planId: ID, applicantId: ID) => API_BASE_PATH + "/student-admissions/plans/" + encodePathId(planId) + "/applicants/" + encodePathId(applicantId), // DELETE, expectedRevision trên query.
    notifications: (planId: ID) => API_BASE_PATH + "/student-admissions/plans/" + encodePathId(planId) + "/notifications",
    notificationProgress: (planId: ID) => API_BASE_PATH + "/student-admissions/plans/" + encodePathId(planId) + "/notifications/progress",
    notificationDetails: (planId: ID) => API_BASE_PATH + "/student-admissions/plans/" + encodePathId(planId) + "/notifications/details",
  },
  lecturers: {
    list: API_BASE_PATH + "/lecturers",
    create: API_BASE_PATH + "/lecturers",
    detail: (id: ID) => API_BASE_PATH + "/lecturers/" + encodePathId(id),
    update: (id: ID) => API_BASE_PATH + "/lecturers/" + encodePathId(id),
  },
  subjects: {
    list: API_BASE_PATH + "/subjects",
    detail: (id: ID) => API_BASE_PATH + "/subjects/" + encodePathId(id),
    create: API_BASE_PATH + "/subjects",
    update: (id: ID) => API_BASE_PATH + "/subjects/" + encodePathId(id),
    deactivate: (id: ID) => API_BASE_PATH + "/subjects/" + encodePathId(id) + "/deactivate",
    delete: (id: ID) => API_BASE_PATH + "/subjects/" + encodePathId(id),
    prerequisites: (id: ID) => API_BASE_PATH + "/subjects/" + encodePathId(id) + "/prerequisites",
  },
  semesters: {
    list: API_BASE_PATH + "/semesters",
    detail: (id: ID) => API_BASE_PATH + "/semesters/" + encodePathId(id),
    create: API_BASE_PATH + "/semesters",
    update: (id: ID) => API_BASE_PATH + "/semesters/" + encodePathId(id),
    openingSubjects: (semesterId: ID) => API_BASE_PATH + "/semesters/" + encodePathId(semesterId) + "/opening-subjects",
    createModuleClassesBatch: (semesterId: ID) => API_BASE_PATH + "/semesters/" + encodePathId(semesterId) + "/module-classes/batch",
  },
  moduleClasses: {
    configuration: API_BASE_PATH + "/module-classes/configuration",
    list: API_BASE_PATH + "/module-classes",
    detail: (id: ID) => API_BASE_PATH + "/module-classes/" + encodePathId(id),
    update: (id: ID) => API_BASE_PATH + "/module-classes/" + encodePathId(id),
    cancel: (id: ID) => API_BASE_PATH + "/module-classes/" + encodePathId(id) + "/cancel",
    publish: (semesterId: ID) => API_BASE_PATH + "/semesters/" + encodePathId(semesterId) + "/module-classes/publish",
    withdrawPublication: (semesterId: ID) => API_BASE_PATH + "/semesters/" + encodePathId(semesterId) + "/module-classes/withdraw-publication",
  },
  moduleClassRosters: {
    list: (semesterId: ID) => API_BASE_PATH + "/semesters/" + encodePathId(semesterId) + "/module-classes/export-options",
    detail: (moduleClassId: ID) => API_BASE_PATH + "/module-classes/" + encodePathId(moduleClassId) + "/roster",
    exportStudents: (moduleClassId: ID) => API_BASE_PATH + "/module-classes/" + encodePathId(moduleClassId) + "/students/export",
  },
  enrollments: {
    registrationPage: API_BASE_PATH + "/students/me/registration",
    scheduleOptions: API_BASE_PATH + "/students/me/registration/schedule-options",
    options: (semesterId: ID) => API_BASE_PATH + "/students/me/semesters/" + encodePathId(semesterId) + "/registration",
    register: API_BASE_PATH + "/students/me/enrollments",
    drop: (enrollmentId: ID) => API_BASE_PATH + "/students/me/enrollments/" + encodePathId(enrollmentId) + "/drop",
  },
  processScores: {
    detail: (moduleClassId: ID) => API_BASE_PATH + "/module-classes/" + encodePathId(moduleClassId) + "/process-scores",
    update: (moduleClassId: ID) => API_BASE_PATH + "/module-classes/" + encodePathId(moduleClassId) + "/process-scores",
    template: (moduleClassId: ID) => API_BASE_PATH + "/module-classes/" + encodePathId(moduleClassId) + "/process-scores/template",
    import: (moduleClassId: ID) => API_BASE_PATH + "/module-classes/" + encodePathId(moduleClassId) + "/process-scores/import",
  },
  courseGrades: {
    search: API_BASE_PATH + "/course-grades",
    update: (enrollmentId: ID) => API_BASE_PATH + "/enrollments/" + encodePathId(enrollmentId) + "/course-grade",
    template: (moduleClassId: ID) => API_BASE_PATH + "/module-classes/" + encodePathId(moduleClassId) + "/course-grades/template",
    import: (moduleClassId: ID) => API_BASE_PATH + "/module-classes/" + encodePathId(moduleClassId) + "/course-grades/import",
  },
  timetables: {
    studentWeekly: (semesterId: ID) => API_BASE_PATH + "/students/me/semesters/" + encodePathId(semesterId) + "/timetable",
    lecturerWeekly: (semesterId: ID) => API_BASE_PATH + "/lecturers/me/semesters/" + encodePathId(semesterId) + "/timetable",
    semesterWeekly: (semesterId: ID) => API_BASE_PATH + "/semesters/" + encodePathId(semesterId) + "/weekly-timetable",
    createPlan: (semesterId: ID) => API_BASE_PATH + "/semesters/" + encodePathId(semesterId) + "/timetable-plans",
    planDetail: (planId: ID) => API_BASE_PATH + "/timetable-plans/" + encodePathId(planId),
    stopPlan: (planId: ID) => API_BASE_PATH + "/timetable-plans/" + encodePathId(planId) + "/stop",
    applyPlan: (planId: ID) => API_BASE_PATH + "/timetable-plans/" + encodePathId(planId) + "/apply",
    semesterTimetable: (semesterId: ID) => API_BASE_PATH + "/semesters/" + encodePathId(semesterId) + "/timetable",
  },
  rooms: {
    list: API_BASE_PATH + "/rooms",
    detail: (id: ID) => API_BASE_PATH + "/rooms/" + encodePathId(id),
    create: API_BASE_PATH + "/rooms",
    update: (id: ID) => API_BASE_PATH + "/rooms/" + encodePathId(id),
    changeStatus: (id: ID) => API_BASE_PATH + "/rooms/" + encodePathId(id) + "/status",
    delete: (id: ID) => API_BASE_PATH + "/rooms/" + encodePathId(id),
  },
} as const;
