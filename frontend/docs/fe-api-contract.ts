/**
 * EduHub — hợp đồng REST; luồng nhập học đối chiếu source ngày 24/11/2026.
 * Đọc API_SPECIFICATION.md về validation, token, nullable và giới hạn nghiệp vụ.
 * Chỉ chứa URL có controller; không chứa facade/endpoint dự kiến.
 * Kiểu dữ liệu không phải runtime validator và không tự gửi request/lưu token.
 */

export type ID = number; // JSON number của Java Long; không dùng username thay ID.
export type LocalDate = string; // yyyy-MM-dd, giữ nguyên ngày, không đổi timezone.
export type LocalDateTime = string; // ISO không có Z; audit createdAt/updatedAt theo UTC, các mốc khác theo giờ Việt Nam.
export type LocalTime = string; // HH:mm, giờ học địa phương tại Việt Nam.
export type Nullable<T> = T | null;

// Role trong login/JWT ACCESS. Bảng quyền theo nhóm API nằm ở mục 1 của API_SPECIFICATION.md.
// Thiếu quyền trả HTTP 403/code 4001, khác JWT chỉ dùng đổi mật khẩu (HTTP 403/code 4006).
export type RoleName = "STUDENT" | "LECTURER" | "ACADEMIC_ADMIN" | "SYSTEM_ADMIN";
export type UserStatus = "ACTIVE" | "LOCKED" | "DISABLED";
export type TrainingType = "CHINH_QUY" | "LIEN_THONG" | "VAN_BANG_2";
// Tương ứng StudentActivityStatus của People; giữ tên type FE và các giá trị JSON hiện có.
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
  data?: T; // Upload Tri thức AI có dữ liệu nguồn trùng kèm lỗi 4607.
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
    value: string; // Không null, tối đa 4096 ký tự. STRING_MAP dùng JSON.stringify(mapping).
    // Chuỗi rỗng chỉ dành cho URL đăng nhập và email hỗ trợ tùy chọn.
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
export interface LogoutRequest {
  refreshToken: string; // Bắt buộc, không blank. Token phải khớp sid của accessToken; logout revoke cả nhóm token của phiên.
}
export interface RefreshTokenRequest {
  refreshToken: string; // Bắt buộc, không blank. Gửi không kèm Authorization, kể cả khi access token cũ đã hết hạn.
}
export interface RefreshTokenResponse {
  accessToken: string;
  refreshToken: string; // Luôn thay cả hai token; token cũ bị vô hiệu hóa và dùng lại sẽ thu hồi phiên.
  tokenType: "Bearer";
  expiresIn: number; // Giây, tối đa bằng thời hạn access token hiện hành và không vượt hạn phiên còn lại.
  requirePasswordChange: boolean; // Đọc firstLogin hiện tại; true vẫn chỉ được đổi mật khẩu/đăng xuất bằng JWT mới.
}
// Refresh không gia hạn mốc kết thúc phiên từ lúc login; FE chỉ cho một request refresh đang chạy,
// đồng bộ token giữa các tab và không tự retry bằng refresh token đã dùng khi mất phản hồi.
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
// Quản trị tài khoản yêu cầu SYSTEM_ADMIN hiện tại trong DB; lock/unlock/reset từ chối DISABLED bằng 409/4010.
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
  // Query mặc định page=0 và size=20. page>=0, size>=1.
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
  semesterTargetGpa: Nullable<number>; // Mục tiêu kỳ mặc định của hồ sơ, giữ qua các kỳ đến khi người dùng đổi.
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
  citizenId: string; // Tối đa 32 ký tự đầu vào và đúng 12 chữ số sau khi bỏ whitespace.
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
  semesterTargetGpa?: Nullable<number>; // Cùng validation/ý nghĩa null; độc lập mục tiêu tốt nghiệp, không gắn kỳ.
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
  // Mẫu tải hiện tại có header dòng 7, hồ sơ từ dòng 8; API_SPECIFICATION.md mô tả cách dùng mẫu và định dạng tệp.
  // Sĩ số chỉ đọc từ SystemConfig; không gửi ba ngưỡng hoặc tham số ngoài contract.
}
export interface ImportAdmissionApplicantsForm {
  file: File;
  expectedRevision: number; // File chỉ gồm người bổ sung; giữ dữ liệu cũ trước/sau ENROLLED.
  // Còn hồ sơ chờ thì response về DRAFT, bỏ lựa chọn/phân bổ cũ và yêu cầu người dùng chọn lại kịch bản.
}
export interface ApplyAdmissionScenarioRequest {
  expectedRevision: number; // Số nguyên JSON không âm từ plan đang xem; stale trả 409/4132.
  classCount: number; // Số nguyên JSON 1..99 thuộc scenarios; BE tự tính targetSizes và phân bổ, không nhận field khác.
  // Lần đầu áp dụng tạo mới các lớp; phần lớp cần mở thêm luôn tạo mới, không chọn lớp trống ngoài plan.
  // Chọn lại có thể giữ lớp đã thuộc chính plan; lớp có ENROLLED luôn được bảo toàn.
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
  recommended: boolean; // Nhãn gợi ý duy nhất; FE không tự áp dụng, người dùng bấm chọn.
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
  selectedClassCount: Nullable<number>; // Null khi chưa chọn hoặc đầu vào thay đổi và còn hồ sơ chờ.
  scenarios: AdmissionScenario[]; // Mỗi classCount một lần; các lựa chọn giữ nguyên lớp của người ENROLLED.
  classes: AdmissionClassPreview[]; // Upload mới: []; sau bỏ lựa chọn chỉ giữ lớp ENROLLED; áp dụng trả bản phân bổ mới.
  applicants: AdmissionApplicantResponse[];
  averageScoreDifference: number;
  warnings: string[];
  canConfirm: boolean;
  confirmationBlockReasons: string[];
  canSelectScenario: boolean; // Còn VALID/FAILED, có kịch bản và không CONFIRMING/CONFIRMED; API ghi kiểm tra lại.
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

// People — giảng viên
export interface LecturerSearchRequest extends PageQuery {
  // Query mặc định page=0 và size=20. page>=0, size>=1.
  keyword?: string;
  lecturerCode?: string;
  fullName?: string;
  facultyCode?: string; // Mã danh mục khoa; khớp chính xác sau trim, không phân biệt hoa thường; trống là không lọc.
  status?: LecturerStatus; // Trạng thái hồ sơ giảng viên; bỏ tham số lấy cả ACTIVE/INACTIVE.
}
export interface LecturerSimpleResponse {
  id: ID; // Lecturer ID để mở chi tiết theo URL, không phải User ID hoặc mã giảng viên.
  lecturerCode: string;
  fullName: string;
  email: Nullable<string>;
  phone: Nullable<string>;
  facultyName: Nullable<string>;
  status: LecturerStatus;
}
export interface LecturerDetailResponse extends LecturerSimpleResponse {
  dateOfBirth: Nullable<LocalDate>;
  citizenId: Nullable<string>;
  facultyCode: Nullable<string>; // Mã danh mục lịch sử, có thể null; khác tiền tố dùng sinh MSGV.
  recruitmentYear: Nullable<number>; // Dữ liệu cũ chưa biết năm giữ null.
  teachingSubjects: SubjectSimpleResponse[]; // Giữ tên môn lịch sử đã ngừng/ẩn; hồ sơ cũ chưa có môn trả [].
}
export interface CreateLecturerRequest {
  fullName: string; // Không blank, <= 255.
  dateOfBirth: LocalDate; // Bắt buộc, ngày quá khứ.
  email: string; // Email hợp lệ, <= 255.
  phone?: Nullable<string>; // <= 255.
  citizenId?: Nullable<string>; // <=255 trước chuẩn hóa; nếu có phải đúng 12 chữ số sau bỏ whitespace.
  facultyId: ID; // Khoa ACTIVE/chưa xóa; tên khoa cần có tiền tố trong people.faculty-code-prefixes.
  recruitmentYear: number; // Bắt buộc, năm bốn chữ số 1000..9999; không tự lấy năm hiện tại.
  teachingSubjectIds: ID[]; // Ít nhất một ID dương, không null; trùng ID được gộp, môn phải ACTIVE/chưa xóa.
  reason: string; // Không blank, <= 500.
}
export interface UpdateLecturerRequest {
  // Tương ứng UpdateLecturerProfileRequest Java; PUT theo Lecturer ID, không nhận field ngoài danh sách này.
  // Bỏ field/null giữ nguyên, {} không đổi dữ liệu nghiệp vụ; vẫn cần JWT/User/phiên hợp lệ.
  fullName?: Nullable<string>; // Không blank, <=255 trước trim.
  dateOfBirth?: Nullable<LocalDate>; // Ngày trong quá khứ.
  email?: Nullable<string>; // Chuẩn hóa trim/lowercase, <=255; chuỗi rỗng/trắng xóa User.email.
  phone?: Nullable<string>; // <=255 trước trim; chuỗi trắng thành chuỗi rỗng.
  citizenId?: Nullable<string>; // Đúng 12 chữ số sau bỏ whitespace; chuỗi trắng không hợp lệ.
  teachingSubjectIds?: Nullable<ID[]>; // Thay toàn bộ tập môn; [] bị từ chối, từng ID dương/không null.
  // ID lặp được gộp, mọi môn phải ACTIVE/chưa xóa; bỏ/null giữ cả môn lịch sử đã ngừng/ẩn.
  reason?: Nullable<string>; // <=500 trước trim, tùy chọn; không dùng statusReason của sinh viên.
}
export interface CreateLecturerResponse {
  lecturer: LecturerDetailResponse;
  warnings: string[];
  notificationStatus: AccountNotificationStatus;
  notificationError: Nullable<string>;
}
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
  subjectCode: string; // Mã đã cấp. Dữ liệu có thể gồm cả mã cũ và mã dạng CSDL0237.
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
  // BE tự cấp mã từ tên học phần và số thứ tự chung, ví dụ CSDL0237.
  subjectName: string;
  credits: number; // Số nguyên 1..5.
  totalTeachingPeriods: number; // FE gửi số nguyên dương; BE dùng chuyển đổi Integer mặc định trước khi kiểm tra >=1.
  description?: Nullable<string>;
}
export interface UpdateSubjectRequest {
  subjectCode?: Nullable<string>; // Bỏ hoặc bằng mã hiện tại; khác mã bị từ chối.
  subjectName: string;
  credits: number; // Số nguyên 1..5.
  totalTeachingPeriods?: Nullable<number>; // Bỏ/null giữ nguyên; có giá trị chuyển đổi như POST và phải >=1; không đổi khi môn còn lịch thuộc kỳ chưa kết thúc.
  description?: Nullable<string>; // Bỏ/null xóa mô tả cũ.
}
export interface SubjectActionRequest {
  reason: string; // Bắt buộc và không được để trống.
  confirmed: boolean; // Phải true khi gọi deactivate hoặc DELETE. Khi reason hợp lệ, thiếu hoặc false trả 4209.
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
  semesterCode: string; // Mã mới dạng HK1_2026_2027. Mã đã cấp có thể là HK_1_2026_2027.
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
  maxCapacity?: number; // FE gửi số nguyên dương; bỏ dùng defaultCapacity hiện hành, null không hợp lệ. BE chuyển Integer mặc định.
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
  subjects: SubjectClassesRequest[]; // >= 1 phần tử, không phần tử null. Mỗi subjectId dương xuất hiện một lần.
}
export interface UpdateModuleClassRequest {
  maxCapacity: number; // FE gửi số nguyên; sau chuyển Integer mặc định phải dương, <= maximumCapacity hiện hành và >= currentSize.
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
// Dùng nguyên chuỗi moduleClassCode từ BE. Ví dụ mã mới MC15CSDL0237001 hoặc MC15CSDL0237-1000.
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
  // Các ID lọc tùy chọn phải dương. Lỗi phân trang được trả trước lỗi ID, cùng mã 1001.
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
// YAML chung khai báo grade-scale, được nạp khi khởi động; thiếu/sai thang khi ghi trả 503/4508.
// Thang và cách áp dụng khi cấu hình đổi xem API_SPECIFICATION.md mục 7.8; GET giữ hệ 4 đã lưu.
// PATCH/import còn được phép tính lại theo thang hiện hành, kể cả gửi lại đúng điểm thi cũ.
// Chưa có API quản trị thang/trọng số; backend vẫn tính quá trình/thi theo 0,3/0,7.

// Danh sách chọn lớp cụ thể phải có ít nhất một ID dương. Với selectAll=true, danh sách được bỏ hoặc để rỗng.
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

// Scheduling — phương án nháp và lịch chính thức; không chứa đăng ký hoặc phân bổ sinh viên.
export interface CreateTimetablePlanRequest {
  pinnedModuleClassIds?: ID[]; // Trường tương thích. Gửi {} để BE tự giữ tất cả lớp có lịch chính thức.
  additionalSubjects?: TimetableAdditionalSubjectRequest[] | null; // Lần đầu bỏ field để BE lấy gợi ý; lượt sau gửi số lớp bổ sung.
}
export interface TimetableAdditionalSubjectRequest {
  subjectId: ID; // Dương và không lặp trong additionalSubjects.
  additionalClassCount: number; // Số nguyên dương.
}
export interface ApplyTimetablePlanRequest { expectedRevision: number; }
export interface TimetableSubjectPhaseResponse { subjectId: ID; subjectCode: string; phase: 1 | 2; }
export interface TimetableSessionResponse {
  moduleClassId: Nullable<ID>; // Null với lớp dự kiến chưa được lưu.
  draftClassId: Nullable<ID>; // Khóa dương dùng trong phương án; null với lớp đã lưu.
  moduleClassCode: string;
  sessionIndex: number;
  lecturerId: Nullable<ID>;
  lecturerName: Nullable<string>;
  roomId: Nullable<ID>;
  roomCode: Nullable<string>;
  date: Nullable<LocalDate>;
  shift: number; // 1..4 ở phương án hợp lệ.
  lessonOrderStart: number;
  lessonOrderEnd: number;
  startTime: Nullable<LocalTime>; // Null khi ca trong phương án chẩn đoán chưa được gán hợp lệ.
  endTime: Nullable<LocalTime>;
}
export interface TimetableAllocationResponse {
  phaseOneStart: LocalDate;
  phaseOneEnd: LocalDate;
  phaseTwoStart: Nullable<LocalDate>;
  phaseTwoEnd: Nullable<LocalDate>;
  subjects: TimetableSubjectPhaseResponse[];
  sessions: TimetableSessionResponse[];
}
export interface TimetablePlanResponse {
  id: ID;
  semesterId: ID;
  revision: number;
  state: TimetablePlanState;
  hardPenalty: Nullable<number>;
  softPenalty: Nullable<number>;
  violations: string[];
  allocation: Nullable<TimetableAllocationResponse>;
  createdAt: LocalDateTime;
  updatedAt: LocalDateTime;
  moduleClassIdsToSchedule: ID[]; // ID thật của lớp được xếp. Sau áp dụng, dùng để mở đăng ký đúng nhóm lớp.
  canApply: boolean; // Còn phải đối chiếu revision và dữ liệu hiện tại tại bước apply.
  draftModuleClasses: DraftTimetableModuleClassResponse[]; // Dùng xem trước; rỗng sau khi đã áp dụng.
}
export interface DraftTimetableModuleClassResponse {
  draftClassId: ID;
  moduleClassCode: string;
  subjectId: ID;
  subjectCode: string;
  maxCapacity: number;
}
export interface TimetableResponse {
  semesterId: ID;
  appliedPlanId: Nullable<ID>;
  phaseOneStart: Nullable<LocalDate>;
  phaseOneEnd: Nullable<LocalDate>;
  phaseTwoStart: Nullable<LocalDate>;
  phaseTwoEnd: Nullable<LocalDate>;
  subjects: TimetableSubjectPhaseResponse[];
  moduleClasses: ModuleClassResponse[];
}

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
  semesterTargetGpa: Nullable<number>;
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

// Lịch cá nhân chỉ dành cho STUDENT hoặc LECTURER theo endpoint; tra lịch lớp theo mã dành cho ACADEMIC_ADMIN.
export interface WeeklyTimetableQuery { weekStartDate: LocalDate; } // Thứ Hai, tuần phải giao ngày kỳ.
export interface ModuleClassWeeklyTimetableQuery extends WeeklyTimetableQuery {
  moduleClassCode: string; // Bắt buộc cho semesterWeekly; khớp chính xác sau trim, không phân biệt hoa thường.
  // Nhập mã nghiệp vụ, không dùng ID; thiếu/trống trả 400/1001, không thuộc kỳ hoặc đã hủy/ẩn trả 404/4301.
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
  capacity: number; // FE gửi số nguyên dương; BE chuyển Integer mặc định, không giới hạn 80.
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

// AI — Agent SSE có tool GPA kỳ, tiên quyết, điểm thi, diễn biến học tập và mục tiêu tốt nghiệp; popup độc lập.
export type KnowledgeSourceStatus = "PROCESSING" | "ACTIVE" | "INACTIVE" | "FAILED" | "DELETED";
export interface CitationResponse {
  referenceCode: Nullable<string>; // Mã tham chiếu nội bộ, có thể null với nguồn cũ.
  chunkId: Nullable<ID>;
  sourceId: Nullable<ID>;
  sourceTitle: string;
  pageNumber: Nullable<number>;
  snippet: Nullable<string>; // Null khi nguồn không còn khả dụng.
  sourceAvailable: boolean; // FE giữ câu trả lời, đánh dấu nguồn không còn khả dụng khi false.
}
export interface ChatResponse {
  sessionId: string;
  messageId: string;
  content: string; // Văn bản do BE cấp, có thể gồm thông tin có nguồn, dữ kiện còn thiếu hoặc lời đáp ngoài phạm vi.
  citations: CitationResponse[];
  payload?: Nullable<AdvisorMessagePayloadResponse>; // content vẫn là text; payload khôi phục bảng và ngữ cảnh.
}
export interface AdvisorChatRequest {
  message: string; // Không blank, tối đa 2.000 ký tự.
  clientRequestId: string; // UUID bắt buộc; giữ nguyên khi cần xác định request gửi trùng.
  sessionId?: Nullable<string>; // Dùng cùng ID khi hỏi tiếp để router đọc lịch sử. Tối đa 20 ký tự; bỏ/null/blank chỉ tạo phiên khi lưu xong.
  model?: Nullable<string>; // Model trả lời hoặc chạy Agent từ chatConfig. Bỏ/null dùng model chat mặc định.
  think?: Nullable<boolean>; // Thinking cho bước trả lời. Bỏ/null dùng mặc định khi model hỗ trợ công tắc.
}
export interface AdvisorChatModelResponse {
  name: string;
  supportsThinking: boolean;
}
export interface AdvisorChatConfigResponse {
  defaultModel: string; // Giá trị do BE cấu hình. Nếu vắng trong models, FE yêu cầu chọn model khả dụng.
  thinkDefault: boolean;
  models: AdvisorChatModelResponse[];
}
// Body chỉ nhận các field của AdvisorChatRequest. Danh tính luôn lấy từ JWT.
// BE chọn nhà cung cấp, model và khóa phân loại từ cấu hình máy chủ. Lỗi cấu hình, lỗi API hoặc thiếu action hợp lệ phát agent.error 4605.
// Công cụ nhanh điền mẫu vào ô chat. Model intent phân loại theo message cuối cùng đã gửi và chuyển tác vụ học vụ cho Agent.
// Với yêu cầu kết hợp, BE đưa các đoạn tài liệu tìm được cho Agent tự chọn tool và giữ kết quả tool khi thiếu nguồn.
// BE tự đọc các cặp hỏi–đáp gần nhất của sessionId theo giới hạn cấu hình máy chủ.
// Công cụ được BE cấp cho model; thiếu đầu vào có thể hỏi rõ, thiếu capability/kết quả thì nêu giới hạn.
// Prompt hướng dẫn chỉ gọi tool cần thiết; FE không giả định số lượng/thứ tự tool hoặc luôn có payload hồ sơ.
// Phạm vi và giới hạn của chỉ dẫn chọn tool xem API_SPECIFICATION.md mục 11.
// Lời đáp chat/What-If được prompt yêu cầu dùng tiếng Việt; ngoại lệ tên/mã và giới hạn xem cùng mục 11.
// Mô tả tool/tham số gửi model dùng tiếng Anh; nhãn displayMessage của trace vẫn bằng tiếng Việt.
// Quy tắc dùng tool chung ở prompt academic-agent; cách xử lý đầu vào riêng ở mô tả tool/tham số, xem cùng mục 11.
// Popup What-If độc lập chat: không tạo session/message, không có cờ khóa môn.
export interface GpaSimulationRequest {
  // BE tự xác định kỳ hiện tại; không gửi semesterId hoặc mục tiêu từ FE.
  snapshotRef: string; // 64 ký tự hex từ snapshot; 409/4801 khi dữ liệu ảnh hưởng phép tính đã đổi.
  assumptions: {
    enrollmentId: ID; // Số nguyên JSON dương, đúng một phần tử cho mỗi lượt canAdjustGrade=true.
    grade4: number; // Chỉ nhận điểm trong gradeOptions, không nhận nhãn điểm chữ hoặc chuỗi số.
  }[]; // Tối đa 1.000; [] khi không còn lượt cần giả định. Không gửi lượt đã công bố.
}
export interface GpaSimulationSnapshotResponse {
  snapshotRef: string;
  observedAt: LocalDateTime;
  semester: SemesterResponse;
  historyComplete: boolean;
  scopeNotice: string;
  requiredGraduationCredits: Nullable<number>;
  graduationTargetGpa: Nullable<number>;
  semesterTargetGpa: Nullable<number>; // Hai mục tiêu chỉ đọc; muốn đổi quay lại Profile qua PATCH /students/me.
  defaultGrade4: number; // Option tại floor(gradeOptions.length / 2), dùng khởi tạo mọi slider chưa có kết quả.
  gradeOptions: { grade4: number; letters: string[] }[]; // Tăng dần, không trùng hệ 4; A/A+ tách riêng theo thang hiện hành tại mục 7.8 API specification.
  courses: {
    enrollmentId: ID;
    subjectId: ID;
    subjectCode: string;
    subjectName: string;
    credits: number;
    canAdjustGrade: boolean;
    actualGrade4: Nullable<number>;
    actualGradeLetter: Nullable<string>;
  }[];
}
export interface GpaSimulationPreviewResponse {
  snapshotRef: string;
  semesterId: ID;
  calculatedAt: LocalDateTime;
  semesterGpa: Nullable<number>;
  cumulativeGpa: Nullable<number>; // Null khi chưa đủ lịch sử; không suy thành 0.
  accumulatedCredits: Nullable<number>;
  semesterCredits: number;
  semesterTargetGpa: Nullable<number>;
  meetsSemesterTarget: Nullable<boolean>;
  semesterTargetGap: Nullable<number>;
  graduationTargetGpa: Nullable<number>;
  requiredGraduationCredits: Nullable<number>;
  historyComplete: boolean;
  scopeNotice: string;
  courses: {
    enrollmentId: ID;
    subjectCode: string;
    subjectName: string;
    credits: number;
    hasPublishedGrade: boolean;
    grade4: number;
    gradeLetters: string[];
  }[];
}
export interface GpaSimulationCommentResponse {
  preview: GpaSimulationPreviewResponse;
  comment: string; // Lời thoại tạm, render văn bản; không có sessionId/messageId và không lưu vào history.
}
// Dữ liệu JSON trong data: của từng SSE event. Nối text theo thứ tự và hiển thị dưới dạng văn bản thuần.
export type GpaSimulationCommentStreamEvent =
  | { event: "simulation.preview"; data: { preview: GpaSimulationPreviewResponse; summary: string } }
  | { event: "simulation.delta"; data: { text: string } }
  | { event: "simulation.completed"; data: Record<string, never> }
  | { event: "simulation.error"; data: { code: number; message: string } };

export type CourseGradeComparison = "EXACT" | "AT_MOST" | "AT_LEAST" | "REMOVE" | "UNSPECIFIED";
export interface CourseGradeCondition {
  courseReference: Nullable<string>;
  enrollmentId: Nullable<ID>; // Chỉ tham chiếu lượt BE đã cung cấp, không phải Student ID.
  comparison: CourseGradeComparison;
  gradeLetter: Nullable<string>; // REMOVE không cần điểm; các nhãn được đối chiếu thang Enrollment.
  // Môn đã công bố ưu tiên nhãn khi xét điều kiện; giữ hệ 4 lịch sử để tính GPA, không coi A cũ là A+.
}
export type GpaGoalStatus = "SOLVED" | "INFEASIBLE" | "SEARCH_LIMIT_REACHED" | "NEEDS_CLARIFICATION" | "TARGET_NOT_SET" | "NO_COURSES";
export interface GpaGoalResponse {
  status: GpaGoalStatus;
  snapshot: GpaSimulationSnapshotResponse; // Giữ môn, tín chỉ, thang, kỳ và mục tiêu đã dùng; không phải dữ liệu hiện hành khi đọc lịch sử.
  conditions: CourseGradeCondition[]; // Điều kiện người dùng đã xác nhận; không lấy điểm solver đề xuất làm điều kiện.
  pendingConditions: CourseGradeCondition[]; // Cần giải quyết trước khi tính; giữ qua câu hỏi làm rõ.
  preview: Nullable<GpaSimulationPreviewResponse>; // Chỉ có khi SOLVED, đã tính lại bằng cùng policy preview.
  maximumPossibleSemesterGpa: Nullable<number>; // Cận trên theo toàn bộ điều kiện và điểm đã công bố.
  optimal: boolean; // SOLVED nhưng false: có phương án hợp lệ, chưa chứng minh tối ưu trong ngân sách.
  evaluatedAssignments: number;
  calculatedAt: LocalDateTime;
  message: string; // Giải thích/trạng thái từ BE; không suy kết luận chỉ từ HTTP 200.
}
// SEMESTER_OVERVIEW áp dụng cho toàn bộ môn đăng ký kỳ hiện tại với courseReferences=[]; COURSE_IMPACT áp dụng cho môn được chọn.
export type PrerequisiteAnalysisScope = "SEMESTER_OVERVIEW" | "COURSE_IMPACT";
export type PrerequisiteAnalysisStatus = "COMPLETED" | "NEEDS_CLARIFICATION" | "DATA_INCOMPLETE" | "SEARCH_LIMIT_REACHED";
export type AcademicRequirementStatus = "SATISFIED" | "BLOCKED" | "INSUFFICIENT_DATA";
export interface PrerequisiteSubjectReferenceResponse {
  subjectId: ID;
  subjectCode: Nullable<string>;
  subjectName: string;
}
export interface PrerequisiteDependencyImpactResponse {
  subject: PrerequisiteSubjectReferenceResponse;
  path: PrerequisiteSubjectReferenceResponse[]; // Từ môn đang xét đến môn phụ thuộc; một đường ngắn nhất mỗi đích.
  status: AcademicRequirementStatus;
}
export interface PrerequisiteCourseImpactResponse {
  enrollmentId: Nullable<ID>; // Null khi phân tích môn CTĐT chưa đăng ký kỳ này.
  subject: PrerequisiteSubjectReferenceResponse;
  registeredInCurrentSemester: boolean;
  hasPublishedGrade: boolean;
  hasPassingResult: boolean; // Đã có kết quả đạt không muộn hơn kỳ hiện tại, kể cả lượt học đã ẩn.
  prerequisiteStatus: AcademicRequirementStatus; // Điều kiện đầu vào trước kỳ, khác impactStatus.
  prerequisites: { subject: PrerequisiteSubjectReferenceResponse; passedBeforeSemester: Nullable<boolean> }[];
  failureAssumptionApplicable: boolean; // False nếu đã có kết quả đạt; không xóa thành tích đã hoàn thành.
  impactStatus: AcademicRequirementStatus;
  directImpacts: PrerequisiteDependencyImpactResponse[];
  indirectImpacts: PrerequisiteDependencyImpactResponse[];
}
export interface PrerequisiteImpactResponse {
  status: PrerequisiteAnalysisStatus;
  scope: PrerequisiteAnalysisScope;
  semester: Nullable<SemesterResponse>;
  historyComplete: boolean;
  graphComplete: boolean;
  prerequisiteStatus: AcademicRequirementStatus;
  impactStatus: AcademicRequirementStatus;
  courseReferences: string[];
  pendingCourseReferences: string[];
  courses: PrerequisiteCourseImpactResponse[]; // Mỗi hàng là một giả định độc lập, không gán F cả kỳ.
  calculatedAt: LocalDateTime;
  scopeNotice: Nullable<string>;
  message: string;
}
export type MinimumExamScoreStatus = "SOLVED" | "UNREACHABLE" | "NEEDS_CLARIFICATION";
export interface CourseGradeScaleResponse {
  bands: { minimumScore: number; letter: string; grade4: number }[];
}
export interface MinimumExamScoreGradeThreshold {
  targetGradeLetter: string;
  targetMinimumScore10: number;
  reachable: boolean;
  minimumExamScore: Nullable<number>;
  minimumExamScoreTwoDecimals: Nullable<number>; // Dùng để hiển thị mốc an toàn với hai chữ số.
}
export interface MinimumExamScoreResponse {
  status: MinimumExamScoreStatus;
  subjectName?: Nullable<string>; // Tên môn chỉ có thể xuất hiện trong payload lịch sử cũ.
  componentScore1: Nullable<number>;
  componentScore2: Nullable<number>; // TP2, còn gọi là điểm giữa kỳ. Đây là điểm nhập thử, 0 là điểm hợp lệ.
  processScore: Nullable<number>;
  targetGradeLetter: Nullable<string>; // Từ mức này trở lên. Dấu + phân biệt hai mốc, ví dụ D và D+.
  targetMinimumScore10: Nullable<number>;
  minimumExamScore: Nullable<number>; // Điểm thi KTHP theo bước 0,001 khi giải một mốc điểm chữ.
  minimumExamScoreTwoDecimals: Nullable<number>; // “Điểm thi KTHP cần đạt” trong popup khi nhập hai chữ số.
  achievedCourseScore10: Nullable<number>;
  achievedGradeLetter: Nullable<string>;
  maximumCourseScore10: Nullable<number>; // Tổng kết khi thi 10; chứng minh UNREACHABLE nếu vẫn dưới mục tiêu.
  maximumGradeLetter: Nullable<string>;
  gradeScale: Nullable<CourseGradeScaleResponse>; // Thang Enrollment tại thời điểm tính.
  gradeThresholds?: Nullable<MinimumExamScoreGradeThreshold[]>; // Có bảng khi người dùng chỉ nhập TP1 và TP2.
  calculatedAt: LocalDateTime;
  message: string;
}
export interface AdvisorMessagePayloadResponse {
  schemaVersion: 1 | 2 | 3; // BE ghi phiên bản 3; vẫn đọc phiên bản 1, 2 và text cũ.
  type: "eduhub.advisor.message";
  text: string;
  clarification: boolean; // Đánh dấu câu hỏi làm rõ đã lưu khi còn thiếu chủ đề hoặc chi tiết cần thiết. Backend dùng dấu hiệu này ở lượt tiếp theo.
  displayText?: Nullable<string>; // Phần chữ đã chốt để hiển thị giống nhau khi chat xong và khi mở lịch sử.
  academicProfile: Nullable<AdvisorAcademicProfileResponse>;
  gpaGoal: Nullable<GpaGoalResponse>;
  prerequisiteImpact?: Nullable<PrerequisiteImpactResponse>;
  examScore?: Nullable<MinimumExamScoreResponse>;
  academicProgress?: Nullable<AcademicProgressResponse>;
  graduationGoal?: Nullable<GraduationGoalResponse>;
  sourceWarning?: Nullable<string>; // Hiển thị ở dòng cuối nếu thiếu nguồn. text đã bỏ phần giải thích quy chế thiếu căn cứ.
}
// Hai tool này vẫn đi qua streamChat và nhận điều kiện học vụ từ message.
export interface AcademicProgressResponse {
  historyComplete: boolean;
  scopeNotice: Nullable<string>;
  cumulativeGpa: Nullable<number>;
  accumulatedCredits: Nullable<number>;
  requiredGraduationCredits: Nullable<number>;
  creditsToRequirement: Nullable<number>; // Khoảng thiếu so ngưỡng, không phải số tín chỉ mới dùng tính GPA.
  latestFailedCredits: Nullable<number>; // Null nếu lịch sử chưa đầy đủ; dùng các lượt tính GPA mới nhất.
  observedRetakenSubjectCount: number; // Đếm môn có nhiều lượt trong phần lịch sử hiển thị, loại hủy/ẩn/tương lai.
  completedSemesterGpaChange: Nullable<number>; // Kỳ hoàn tất gần nhất trừ kỳ hoàn tất liền trước; chỉ khi đủ lịch sử và đủ điểm.
  semesters: {
    semesterId: ID; semesterName: Nullable<string>; startDate: LocalDate;
    ended: boolean; resultsComplete: boolean;
    courseCount: number; gradedCourseCount: number; registeredCredits: number; gradedCredits: number;
    semesterGpa: Nullable<number>;
  }[]; // Kỳ đã bắt đầu, mới nhất trước; kết quả kỳ đang học có thể chỉ là một phần.
  latestFailedCourses: {
    enrollmentId: ID; subjectId: ID; subjectCode: string; subjectName: string; credits: number;
  }[]; // Với lịch sử thiếu, chỉ là các kết quả chưa đạt quan sát được; không khẳng định đã thống kê toàn khóa.
  calculatedAt: LocalDateTime;
  message: string;
}
export type GraduationGoalStatus = "ANALYZED" | "UNREACHABLE" | "TARGET_NOT_SET" | "NEEDS_CLARIFICATION" | "DATA_INCOMPLETE";
export interface GraduationGoalResponse {
  status: GraduationGoalStatus;
  curriculumId: Nullable<ID>;
  historyComplete: boolean;
  targetGpa: Nullable<number>; // Tool đọc mục tiêu tốt nghiệp đã lưu trong Profile, giữ null nếu chưa đặt.
  cumulativeGpa: Nullable<number>;
  currentGradedCredits: Nullable<number>; // Null khi chưa đọc được đủ nguồn; 0 nghĩa đã đọc và chưa có tín chỉ tính GPA.
  requiredGraduationCredits: Nullable<number>;
  electiveCourseReferences: string[]; // Các mã tự chọn đã đối chiếu, không phải toàn bộ danh mục.
  electiveSelectionConfirmed: boolean;
  pendingElectiveCourseReferences: string[];
  availableElectiveCourses: { subjectId: ID; subjectCode: string; subjectName: string; credits: number }[];
  remainingCourses: {
    subjectId: ID; subjectCode: string; subjectName: string; subjectType: "REQUIRED" | "ELECTIVE"; credits: number;
    registeredEnrollmentId: Nullable<ID>;
    replacedEnrollmentId: Nullable<ID>; replacedCredits: Nullable<number>; replacedGrade4: Nullable<number>;
  }[]; // Gồm môn bắt buộc chưa đạt, tự chọn đã chọn và môn đang đăng ký; không đề xuất cải thiện môn đã đạt.
  remainingCredits: Nullable<number>;
  projectedGradedCredits: Nullable<number>; // Loại điểm/tín chỉ lượt cũ bị thay thế khi học lại.
  requiredAverageGrade4: Nullable<number>; // Cận toán học, làm tròn lên 6 chữ số; từng môn vẫn cần đạt điểm hợp lệ.
  maximumGrade4: Nullable<number>; // Mức cao nhất của thang Enrollment hiện hành.
  maximumPossibleGpa: Nullable<number>;
  meetsTargetAtMaximum: Nullable<boolean>;
  calculatedAt: LocalDateTime;
  scopeNotice: string; // Luôn hiển thị: chỉ xét GPA theo kế hoạch, chưa xác nhận mọi điều kiện tốt nghiệp.
  message: string;
}
export interface AdvisorAcademicProfileResponse {
  currentSemesterId: Nullable<ID>;
  currentSemesterName: Nullable<string>;
  cumulativeGpa: Nullable<number>;
  currentSemesterGpa: Nullable<number>;
  accumulatedCredits: Nullable<number>;
  requiredGraduationCredits: Nullable<number>;
  currentRegisteredCredits: Nullable<number>;
  graduationTargetGpa: Nullable<number>;
  semesterTargetGpa: Nullable<number>;
  currentSemesterCourseCount: number;
  currentSemesterGradedCourseCount: number;
  historyComplete: boolean;
  scopeNotice: Nullable<string>;
  observedAt: LocalDateTime; // Thời điểm đọc theo giờ Việt Nam, chưa phải revision mô phỏng.
}
export type AdvisorRequestState = "RUNNING" | "COMPLETED" | "CANCELLED" | "FAILED" | "LIMIT_REACHED";
export interface AdvisorRequestStatusResponse {
  requestId: string; // UUID do BE cấp.
  clientRequestId: string;
  sessionId: Nullable<string>;
  state: AdvisorRequestState;
  startedAt: LocalDateTime;
  finishedAt: Nullable<LocalDateTime>;
  lastSequence: number;
  modelCalls: number;
  toolCalls: number;
  reservedTokens: number; // Ước lượng bảo thủ; không phải số token thực tế tính phí.
  stopReason: Nullable<string>;
  errorCode: Nullable<number>;
  response: Nullable<ChatResponse>; // Chỉ có khi COMPLETED.
  academicProfile: Nullable<AdvisorAcademicProfileResponse>; // Có thể là kết quả đọc tạm ở lượt chưa hoàn tất.
}
export type AdvisorToolName = "getAcademicProfile" | "searchAcademicKnowledge" | "solveGpaGoal" | "analyzePrerequisiteImpact" | "solveExamScore"
  | "getAcademicProgress" | "analyzeGraduationGoal";
export interface AdvisorToolEventResponse {
  toolCallId: string;
  toolName: AdvisorToolName;
}
export type AdvisorUiComponentResponse =
  | { type: "academic_profile"; schemaVersion: 1; payload: AdvisorAcademicProfileResponse }
  | { type: "gpa_goal"; schemaVersion: 1; payload: GpaGoalResponse }
  | { type: "prerequisite_impact"; schemaVersion: 1; payload: PrerequisiteImpactResponse }
  | { type: "exam_score"; schemaVersion: 1; payload: MinimumExamScoreResponse }
  | { type: "academic_progress"; schemaVersion: 1; payload: AcademicProgressResponse }
  | { type: "graduation_goal"; schemaVersion: 1; payload: GraduationGoalResponse }
  | { type: "knowledge_sources"; schemaVersion: 1; payload: CitationResponse[] };
export interface AdvisorEventResponse<TPayload> {
  requestId: string;
  sessionId: Nullable<string>; // Có thể null đến lúc lưu thành công phiên mới.
  sequence: number; // Tăng từ 1; SSE id bằng sequence dạng chuỗi.
  data: TPayload;
}
export interface AdvisorEventPayloads {
  "agent.started": { clientRequestId: string };
  "agent.heartbeat": Record<string, never>;
  "agent.intent_preview": { displayMessage: string; text?: string; replace?: boolean }; // BE phát lời mở đầu hoặc chuyển giao khi router sinh văn bản khả dụng, tương ứng trước và sau agent.intent_classified. displayMessage tích lũy trong từng đoạn.
  "agent.intent_classified": { displayMessage: string }; // Hiện “Đã xác định yêu cầu” giữa lời mở đầu và lời chuyển giao.
  "tool.started": AdvisorToolEventResponse & { displayMessage: string }; // Phát khi backend tra cứu trực tiếp hoặc tool do model gọi bắt đầu chạy.
  "tool.completed": AdvisorToolEventResponse;
  "tool.failed": AdvisorToolEventResponse & { code: number; displayMessage: string };
  "agent.synthesizing": { displayMessage: string }; // Hiện khi model xử lý kết quả tool. Gỡ khi chạy tool mới, có text hoặc kết thúc.
  "text.preview": { text: string; replace: boolean }; // Phát dần câu trả lời từ model Ollama hoặc lời đáp ngoài phạm vi từ router. Nếu nguồn mất hiệu lực trước lúc lưu, replace=true thay đoạn xem trước bằng nội dung đã lưu.
  "agent.verifying": { displayMessage: string }; // FE hiện tối thiểu 3 giây trước khi hiển thị kết quả thành công.
  "ui.component": AdvisorUiComponentResponse;
  "context.updated": { academicProfile: AdvisorAcademicProfileResponse } | { gpaGoal: GpaGoalResponse }
    | { prerequisiteImpact: PrerequisiteImpactResponse } | { examScore: MinimumExamScoreResponse }
    | { academicProgress: AcademicProgressResponse } | { graduationGoal: GraduationGoalResponse };
  "text.delta": { delta: string }; // Backend hậu kiểm văn bản và tách nguồn riêng trước khi phát.
  "agent.completed": ChatResponse; // Chốt nội dung đã lưu, nguồn, dữ liệu học vụ và payload.sourceWarning. Nếu thiếu nguồn, dùng content đã hậu kiểm.
  "agent.cancelled": { reason: string };
  "agent.limit_reached": { reason: string };
  "agent.error": { reason: "ERROR"; code: number; message: string };
}
// "event" lấy từ dòng event:; "data" là JSON của dòng data:, không bọc ApiResponse.
export type AdvisorSseEvent = {
  [TEventName in keyof AdvisorEventPayloads]: {
    event: TEventName;
    data: AdvisorEventResponse<AdvisorEventPayloads[TEventName]>;
  };
}[keyof AdvisorEventPayloads];
// fetch POST + Bearer; text đã buffer/hậu kiểm, trace tool phát thật; không có replay Last-Event-ID.
// 409/4612 có field error requestId để GET status. Registry runtime retention 10 phút, mất khi restart.
// GET status/POST cancel trả ApiResponse và no-store; request không có/của người khác cùng 404/4611.
// 503/4613 + Retry-After:10 khi hết suất; 429/4606 + Retry-After:60 theo quota User ID.
// CORS expose Retry-After để fetch khác origin đọc được thời gian chờ.
export interface ChatHistoryMessageResponse {
  messageId: string;
  role: "USER" | "ASSISTANT";
  content: string;
  sentAt: Nullable<LocalDateTime>;
  citations: CitationResponse[];
  payload?: Nullable<AdvisorMessagePayloadResponse>; // Text cũ trả null/vắng; phiên bản chưa hiểu vẫn hiển thị content.
}
export interface ChatSessionSummaryResponse {
  sessionId: string;
  title: string;
  topicType: "KNOWLEDGE";
  pinned: boolean; // Ưu tiên nhóm đã ghim trước phân trang, rồi startedAt/ID giảm dần trong mỗi nhóm.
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
  keyword?: string; // Chỉ tìm tiêu đề; nhóm ghim đứng trước, mọi bộ lọc vẫn áp dụng cho cả hai nhóm.
  fromDate?: LocalDate;
  toDate?: LocalDate; // Gồm cả ngày cuối, không trước fromDate và trước năm 9999.
}
export interface UpdateChatSessionPinRequest {
  pinned: boolean; // Bắt buộc true/false; không nhận null/chuỗi/số hoặc field khác. Gửi lại cùng trạng thái không đổi metadata.
}
export interface RenameChatSessionRequest {
  title: string; // Chuỗi bắt buộc; NFC, trim/gộp khoảng trắng trước validation, 1..255 đơn vị UTF-16. Không nhận key khác.
}
// PATCH đổi tên/ghim trả ChatSessionSummaryResponse; DELETE trả ApiResponse<void>, đều no-store và chỉ cho chủ sở hữu STUDENT.
// Phiên không có/đã xóa/thuộc người khác cùng 404/4602. Xóa mềm giữ tin nhắn/trích dẫn, không tự cancel Agent.
// Sau đổi tên/ghim/xóa tải lại danh sách theo bộ lọc hiện tại; xóa phiên đang mở thì bỏ lựa chọn/event muộn, status runtime vẫn theo retention.
export interface UploadKnowledgeSourceForm {
  file: File; // PDF có văn bản/DOCX/TXT UTF-8; mặc định tối đa 20 MB. Chưa OCR PDF scan.
  title: string; // Không blank, <=255.
  documentType: string; // Không blank, <=50.
  effectiveDate: LocalDate;
  expiryDate?: LocalDate; // Không trước effectiveDate.
  prevSourceId?: ID;
  confirmSimilar?: boolean; // Chỉ gửi true sau khi admin xác nhận cảnh báo cho cùng file.
}
export interface KnowledgeSourceUploadMatchResponse {
  id: ID;
  title: string;
  originalFilename: Nullable<string>;
  effectiveDate: Nullable<LocalDate>;
}
export interface SimilarKnowledgeSourceResponse extends KnowledgeSourceUploadMatchResponse {
  similarityPercent: number; // Điểm 0–100, JSON luôn có một chữ số sau dấu chấm, làm tròn HALF_UP.
  canReplace: boolean; // Nếu true, có thể chọn id này làm prevSourceId; BE kiểm tra lại khi lưu.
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
export type KnowledgeSourceUploadApiResponse =
  | ApiSuccess<KnowledgeSourceSimilarUploadResponse> // HTTP 200, chờ người dùng quyết định.
  | ApiSuccess<KnowledgeSourceResponse & { status: "PROCESSING" }> // HTTP 202, đã lưu.
  | ApiError<KnowledgeSourceDuplicateUploadResponse>; // HTTP 409/4607 có thể kèm nguồn trùng.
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
  embeddingModelVersion: Nullable<string>; // Metadata cũ. Worker Ollama ghi null khi nạp hoặc xử lý lại.
  chunkCount: number; // Số chunk đã lập chỉ mục, tính cả các chunk có nội dung lặp ở ranh giới.
}
// Upload dùng API_URLS.ai.knowledgeSources. Khi xác nhận, gửi cùng file qua cùng POST với confirmSimilar=true.
// Sau khi upload/reprocess trả 202, poll GET để nhận ACTIVE/FAILED. GET lịch sử có Cache-Control no-store.
// HTTP 401/4000 hoặc 401/4009 trước SSE và agent.error với data.code = 4000 đều đi qua luồng xác thực chung.
// Dùng cặp token hiện tại và tối đa một lần refresh đồng thời. Sau khi SSE bắt đầu, để người dùng chủ động gửi lại.
// Nếu refresh xác nhận phiên đã hết hoặc bị thu hồi, đóng stream, xóa thông tin đăng nhập và chuyển tới route đăng nhập.
// agent.error có data.code = 4609 yêu cầu tải lại hội thoại trước khi gửi lại.

// URL đã gồm /api/v1; query và HTTP method theo API_SPECIFICATION.md.
const API_BASE_PATH = "/api/v1";
const encodePathId = (id: ID): string => encodeURIComponent(String(id));
// URL có thể dùng chung giữa các role; quyền được xác định theo phương thức và nhóm API tại API_SPECIFICATION.md.
export const API_URLS = {
  cohorts: {
    list: API_BASE_PATH + "/cohorts", // GET trả CohortResponse[], ID giảm dần; có cả khóa cũ.
    create: API_BASE_PATH + "/cohorts", // POST CreateCohortRequest, 201 trả CohortResponse trong ApiResponse.
    updateEndYear: (id: ID) => API_BASE_PATH + "/cohorts/" + encodePathId(id), // PATCH, 200 trả CohortResponse.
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
    whatIfSnapshot: API_BASE_PATH + "/ai/what-if/snapshot", // GET kỳ hiện tại, không có query chọn kỳ.
    whatIfPreview: API_BASE_PATH + "/ai/what-if/preview", // POST GpaSimulationRequest, không gọi model.
    whatIfAnalyze: API_BASE_PATH + "/ai/what-if/analyze", // POST trả JSON với nhận xét hoàn chỉnh.
    whatIfAnalyzeStream: API_BASE_PATH + "/ai/what-if/analyze/stream", // POST để nhận preview và nhận xét qua SSE.
    chatConfig: API_BASE_PATH + "/ai/chat/config", // GET danh sách model local có tool calling.
    streamChat: API_BASE_PATH + "/ai/chat/stream", // SSE có timeout tối đa 900 giây. Xem API_SPECIFICATION.md mục 11.
    chatRequest: (requestId: string) => API_BASE_PATH + "/ai/chat-requests/" + encodeURIComponent(requestId),
    cancelChatRequest: (requestId: string) => API_BASE_PATH + "/ai/chat-requests/" + encodeURIComponent(requestId) + "/cancel",
    // AiChatSessionController đọc/tìm, đổi tên, ghim và xóa hội thoại; gửi tiếp qua streamChat với cùng sessionId.
    sessions: API_BASE_PATH + "/ai/sessions",
    session: (sessionId: string) => API_BASE_PATH + "/ai/sessions/" + encodeURIComponent(sessionId),
    renameSession: (sessionId: string) => API_BASE_PATH + "/ai/sessions/" + encodeURIComponent(sessionId) + "/title", // PATCH.
    updateSessionPin: (sessionId: string) => API_BASE_PATH + "/ai/sessions/" + encodeURIComponent(sessionId) + "/pin", // PATCH.
    deleteSession: (sessionId: string) => API_BASE_PATH + "/ai/sessions/" + encodeURIComponent(sessionId), // DELETE, không body.
    knowledgeSources: API_BASE_PATH + "/ai/documents",
    knowledgeSource: (sourceId: ID) => API_BASE_PATH + "/ai/documents/" + encodePathId(sourceId),
    deactivateSource: (sourceId: ID) => API_BASE_PATH + "/ai/documents/" + encodePathId(sourceId) + "/deactivate",
    activateSource: (sourceId: ID) => API_BASE_PATH + "/ai/documents/" + encodePathId(sourceId) + "/activate",
    reprocessSource: (sourceId: ID) => API_BASE_PATH + "/ai/documents/" + encodePathId(sourceId) + "/reprocess",
    deleteSource: (sourceId: ID) => API_BASE_PATH + "/ai/documents/" + encodePathId(sourceId),
    downloadSource: (sourceId: ID) => API_BASE_PATH + "/ai/documents/" + encodePathId(sourceId) + "/download", // GET bytes, ACADEMIC_ADMIN; lỗi 404/4610 khi thiếu tệp gốc.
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
    planByScope: API_BASE_PATH + "/student-admissions/plans/by-scope", // GET majorId/cohortId; mở hoặc tải lại plan đầy đủ.
    createPlanFromFile: API_BASE_PATH + "/student-admissions/plans/import",
    applyScenario: (planId: ID) => API_BASE_PATH + "/student-admissions/plans/" + encodePathId(planId) + "/scenario", // POST ApplyAdmissionScenarioRequest, trả PREVIEWED và revision mới.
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
    list: API_BASE_PATH + "/lecturers", // GET trả PageResponse<LecturerSimpleResponse>, query lọc khoa dùng facultyCode.
    create: API_BASE_PATH + "/lecturers",
    detail: (id: ID) => API_BASE_PATH + "/lecturers/" + encodePathId(id), // GET trả LecturerDetailResponse.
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
    // Tương thích màn cũ trong thời gian chuyển sang registrationPage.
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
    semesterWeekly: (semesterId: ID) => API_BASE_PATH + "/semesters/" + encodePathId(semesterId) + "/weekly-timetable", // GET ModuleClassWeeklyTimetableQuery; chỉ trả lịch lớp khớp mã trong kỳ.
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
