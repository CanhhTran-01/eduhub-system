package com.eduhub.shared.exception;

import lombok.AllArgsConstructor;
import lombok.Getter;
import org.springframework.http.HttpStatus;

@Getter
@AllArgsConstructor
public enum ErrorCode {

    // General
    UNEXPECTED_ERROR(1000, "Lỗi hệ thống", HttpStatus.INTERNAL_SERVER_ERROR),
    VALIDATION_ERROR(1001, "Dữ liệu đầu vào không hợp lệ", HttpStatus.BAD_REQUEST),
    MISSING_PARAMETER(1002, "Thiếu tham số bắt buộc", HttpStatus.BAD_REQUEST),
    METHOD_NOT_ALLOWED(1003, "Phương thức HTTP không được hỗ trợ", HttpStatus.METHOD_NOT_ALLOWED),
    ENDPOINT_NOT_FOUND(1004, "Không tìm thấy API", HttpStatus.NOT_FOUND),

    // Identity
    USER_NOT_FOUND(4002, "Không tìm thấy người dùng", HttpStatus.NOT_FOUND),
    INVALID_CREDENTIALS(4003, "Sai thông tin đăng nhập", HttpStatus.UNAUTHORIZED),
    ACCOUNT_LOCKED(4004, "Tài khoản đã bị khóa", HttpStatus.FORBIDDEN),
    PASSWORD_POLICY_VIOLATION(4005, "Mật khẩu không đạt chính sách bảo mật", HttpStatus.BAD_REQUEST),
    FIRST_LOGIN_REQUIRED(4006, "Bắt buộc đổi mật khẩu lần đầu", HttpStatus.FORBIDDEN),
    ACCOUNT_EMAIL_MISSING(4007, "Tài khoản chưa có email nhận thông báo", HttpStatus.BAD_REQUEST),
    PASSWORD_EMAIL_FAILED(4008, "Không gửi được email mật khẩu tạm", HttpStatus.BAD_GATEWAY),
    SESSION_EXPIRED(4009, "Phiên làm việc đã hết hạn", HttpStatus.UNAUTHORIZED),
    DISABLED_ACCOUNT_OPERATION_NOT_ALLOWED(
            4010, "Tài khoản đã vô hiệu hóa, không thể khóa, mở khóa hoặc đặt lại mật khẩu", HttpStatus.CONFLICT),

    // People
    STUDENT_NOT_FOUND(4101, "Không tìm thấy sinh viên", HttpStatus.NOT_FOUND),
    LECTURER_NOT_FOUND(4102, "Không tìm thấy giảng viên", HttpStatus.NOT_FOUND),
    DUPLICATE_STUDENT_CODE(4103, "MSSV đã tồn tại", HttpStatus.CONFLICT),
    DUPLICATE_LECTURER_CODE(4104, "Mã giảng viên đã tồn tại", HttpStatus.CONFLICT),
    CLASS_CAPACITY_EXCEEDED(4105, "Lớp đã đầy sức chứa", HttpStatus.BAD_REQUEST),
    INVALID_STUDENT_CODE_MAJOR(4109, "Mã ngành phải gồm các chữ cái theo danh mục ngành", HttpStatus.BAD_REQUEST),
    INVALID_STUDENT_CODE_COHORT(4110, "Khóa học cần có số thứ tự định danh từ 01 đến 99", HttpStatus.BAD_REQUEST),
    INVALID_STUDENT_CODE_CLASS(4111, "Tên lớp hoặc số thứ tự lớp không hợp lệ (01 đến 99)", HttpStatus.BAD_REQUEST),
    STUDENT_CODE_SEQUENCE_EXCEEDED(4112, "Số thứ tự MSSV trong lớp đã vượt 99", HttpStatus.CONFLICT),
    DUPLICATE_STUDENT_EMAIL(4113, "Email sinh viên đã tồn tại", HttpStatus.CONFLICT),
    DUPLICATE_STUDENT_CITIZEN_ID(4114, "CCCD sinh viên đã tồn tại", HttpStatus.CONFLICT),
    STUDENT_CLASS_MISMATCH(4115, "Ngành, hệ đào tạo hoặc khóa không khớp với lớp", HttpStatus.BAD_REQUEST),
    COHORT_ALREADY_EXISTS(4124, "Khóa tuyển sinh đã tồn tại", HttpStatus.CONFLICT),
    COHORT_CODE_SEQUENCE_EXCEEDED(4125, "Đã hết dải 99 mã khóa tuyển sinh", HttpStatus.CONFLICT),
    COHORT_NOT_FOUND(4126, "Không tìm thấy khóa tuyển sinh", HttpStatus.NOT_FOUND),
    COHORT_END_YEAR_LOCKED_BY_CLASSES(
            4127, "Khóa đã có lớp nhập học nên không thể sửa năm kết thúc", HttpStatus.CONFLICT),
    ADMISSION_PLAN_ALREADY_EXISTS(
            4141, "Ngành và khóa đã có phương án; hãy mở lại để nhập bổ sung", HttpStatus.CONFLICT),
    ADMISSION_APPLICANT_NOT_FOUND(4142, "Không tìm thấy hồ sơ trong phương án", HttpStatus.NOT_FOUND),
    ADMISSION_PLAN_NOT_FOUND(4130, "Không tìm thấy phương án nhập học", HttpStatus.NOT_FOUND),
    ADMISSION_INVALID_CAPACITY(
            4131, "Cấu hình sĩ số không hợp lệ hoặc vượt giới hạn định danh", HttpStatus.BAD_REQUEST),
    ADMISSION_STALE_PLAN(4132, "Phương án đã thay đổi, hãy tải lại trước khi xác nhận", HttpStatus.CONFLICT),
    ADMISSION_WARNING_CONFIRMATION_REQUIRED(
            4133, "Cần xác nhận dự phòng hoặc ghi lý do chấp nhận dưới tối thiểu", HttpStatus.CONFLICT),
    ADMISSION_INVALID_STATE(4134, "Trạng thái phương án không cho phép thao tác này", HttpStatus.CONFLICT),
    ADMISSION_CLASS_UNAVAILABLE(4135, "Lớp không phù hợp, đã có sinh viên hoặc đã được sử dụng", HttpStatus.CONFLICT),
    ADMISSION_DATA_CHANGED(4136, "Dữ liệu nhập học đã thay đổi, cần kiểm tra lại danh sách", HttpStatus.CONFLICT),
    ADMISSION_APPLICATION_CONFLICT(4137, "Mã hồ sơ hoặc CCCD có dữ liệu xung đột", HttpStatus.CONFLICT),
    ADMISSION_IMPORT_INVALID(4138, "File phải là XLSX đúng mẫu và không chứa công thức", HttpStatus.BAD_REQUEST),
    ADMISSION_IMPORT_METADATA_REQUIRED(
            4139,
            "File thiếu thông tin ngành/khóa hoặc không đúng mẫu mới; hãy tải lại mẫu theo ngành và khóa đã chọn",
            HttpStatus.BAD_REQUEST),
    ADMISSION_IMPORT_SCOPE_MISMATCH(
            4140, "Ngành hoặc khóa trong file không khớp với ngành và khóa đã chọn", HttpStatus.BAD_REQUEST),

    // Curriculum
    INVALID_TARGET_GPA(4120, "GPA mục tiêu phải từ 0 đến 4", HttpStatus.BAD_REQUEST),
    FACULTY_NOT_ACTIVE(4116, "Khoa không tồn tại hoặc đã ngừng hoạt động", HttpStatus.BAD_REQUEST),
    DUPLICATE_LECTURER_EMAIL(4117, "Email giảng viên đã tồn tại", HttpStatus.CONFLICT),
    DUPLICATE_LECTURER_CITIZEN_ID(4118, "CCCD giảng viên đã tồn tại", HttpStatus.CONFLICT),
    LECTURER_CODE_EXHAUSTED(
            4119, "Đã hết dải 999 mã giảng viên trong cùng khoa và năm tuyển dụng", HttpStatus.CONFLICT),
    INVALID_LECTURER_CODE_FACULTY(4121, "Khoa chưa có mã định danh hợp lệ để cấp MSGV", HttpStatus.BAD_REQUEST),
    SUBJECT_NOT_TEACHABLE(4212, "Môn có thể dạy phải đang hoạt động và chưa bị xóa", HttpStatus.BAD_REQUEST),
    SUBJECT_SCHEDULE_IN_USE(
            4213, "Môn có lịch chưa kết thúc, không được đổi tổng tiết hoặc ngừng sử dụng", HttpStatus.CONFLICT),
    LECTURER_NOT_AVAILABLE(4122, "Giảng viên đã ngừng hoạt động, không thể phân công mới", HttpStatus.CONFLICT),
    LECTURER_TEACHING_ASSIGNMENT_IN_USE(
            4123, "Không được gỡ môn còn được dùng trong phân công giảng dạy", HttpStatus.CONFLICT),
    SUBJECT_NOT_FOUND(4201, "Không tìm thấy học phần", HttpStatus.NOT_FOUND),
    CURRICULUM_NOT_FOUND(4202, "Không tìm thấy chương trình đào tạo", HttpStatus.NOT_FOUND),
    CURRICULUM_DATA_INCOMPLETE(
            4214, "Lộ trình chương trình đào tạo chưa đầy đủ hoặc không hợp lệ", HttpStatus.SERVICE_UNAVAILABLE),
    PREREQUISITE_CYCLE(4203, "Phát hiện chu trình tiên quyết", HttpStatus.BAD_REQUEST),
    SUBJECT_IN_USE(4204, "Học phần đang được sử dụng", HttpStatus.CONFLICT),
    DUPLICATE_SUBJECT_CODE(4205, "Mã học phần đã tồn tại", HttpStatus.CONFLICT),
    DUPLICATE_SUBJECT_NAME(4206, "Tên học phần đã tồn tại", HttpStatus.CONFLICT),
    SUBJECT_NOT_ACTIVE(4207, "Chỉ được cập nhật học phần đang sử dụng", HttpStatus.CONFLICT),
    SUBJECT_CODE_IMMUTABLE(4208, "Không được thay đổi mã học phần", HttpStatus.CONFLICT),
    SUBJECT_ACTION_NOT_CONFIRMED(4209, "Cần xác nhận thao tác trước khi thực hiện", HttpStatus.BAD_REQUEST),
    PREREQUISITE_SELF_REFERENCE(4210, "Học phần không thể là tiên quyết của chính nó", HttpStatus.BAD_REQUEST),
    PREREQUISITE_NOT_ACTIVE(4211, "Môn tiên quyết phải ở trạng thái đang sử dụng", HttpStatus.BAD_REQUEST),

    // Scheduling
    MODULE_CLASS_NOT_FOUND(4301, "Không tìm thấy lớp học phần", HttpStatus.NOT_FOUND),
    SEMESTER_LOCKED(4302, "Kỳ học đã khóa", HttpStatus.BAD_REQUEST),
    ROOM_CONFLICT(4303, "Xung đột phòng học", HttpStatus.CONFLICT),
    LECTURER_CONFLICT(4304, "Giảng viên bị trùng lịch", HttpStatus.CONFLICT),
    SEMESTER_NOT_FOUND(4305, "Không tìm thấy kỳ học", HttpStatus.NOT_FOUND),
    DUPLICATE_SEMESTER_NAME(4306, "Tên kỳ học đã tồn tại", HttpStatus.CONFLICT),
    INVALID_SEMESTER_NAME(
            4307,
            "Tên kỳ học phải theo mẫu Học kì 1 năm học 2026-2027, số kỳ dương và hai năm liên tiếp",
            HttpStatus.BAD_REQUEST),
    INVALID_SEMESTER_DATES(4308, "Ngày bắt đầu kỳ học phải trước ngày kết thúc", HttpStatus.BAD_REQUEST),
    INVALID_REGISTRATION_PERIOD(
            4309,
            "Ngày mở đăng ký phải trước ngày đóng; cả hai phải trước ngày bắt đầu kỳ học",
            HttpStatus.BAD_REQUEST),
    SEMESTER_DATE_OVERLAP(4310, "Thời gian học chồng lấn với kỳ học khác", HttpStatus.CONFLICT),
    SEMESTER_REGISTRATION_OVERLAP(4311, "Thời gian đăng ký chồng lấn với kỳ học khác", HttpStatus.CONFLICT),
    SEMESTER_ENDED(4312, "Kỳ học đã kết thúc, chỉ được xem thông tin", HttpStatus.CONFLICT),
    MODULE_CLASS_CONFIRMATION_REQUIRED(4313, "Học phần đã có lớp trong kỳ, cần xác nhận mở thêm", HttpStatus.CONFLICT),
    SUBJECT_NOT_OPENABLE(4314, "Chỉ được mở lớp cho học phần đang sử dụng", HttpStatus.CONFLICT),
    DUPLICATE_BATCH_SUBJECT(4316, "Một học phần chỉ được xuất hiện một lần trong lô", HttpStatus.BAD_REQUEST),
    PLANNING_DATA_UNAVAILABLE(
            4317,
            "Nguồn dữ liệu sinh viên, chương trình đào tạo hoặc lịch sử học chưa sẵn sàng/đầy đủ",
            HttpStatus.SERVICE_UNAVAILABLE),
    MODULE_CLASS_CODE_CONFLICT(
            4318, "Mã hoặc STT lớp học phần đã được sử dụng, hãy tải lại dữ liệu", HttpStatus.CONFLICT),
    PLANNING_SEMESTER_UNSUPPORTED(4319, "Thống kê hiện hỗ trợ học kỳ 1 và 2 trong năm học", HttpStatus.BAD_REQUEST),
    SEMESTER_DATE_CHANGE_CONFIRMATION_REQUIRED(
            4320, "Kỳ có lớp chưa hủy, cần xác nhận thay đổi ngày học", HttpStatus.CONFLICT),
    MODULE_CLASS_CANCELLED(4321, "Lớp học phần đã hủy, chỉ được xem thông tin", HttpStatus.CONFLICT),
    MODULE_CLASS_CAPACITY_BELOW_SIZE(4322, "Sức chứa mới không được nhỏ hơn sĩ số hiện có", HttpStatus.CONFLICT),
    MODULE_CLASS_HAS_ENROLLMENTS(4323, "Lớp đã phát sinh đăng ký, không được hủy", HttpStatus.CONFLICT),
    MODULE_CLASS_ENROLLMENT_DATA_UNAVAILABLE(
            4325, "Chưa có nguồn lịch sử đăng ký đầy đủ để kiểm tra hủy lớp", HttpStatus.SERVICE_UNAVAILABLE),

    ROOM_NOT_FOUND(4326, "Không tìm thấy phòng học", HttpStatus.NOT_FOUND),
    DUPLICATE_ROOM_CODE(4327, "Mã phòng đã tồn tại", HttpStatus.CONFLICT),
    DUPLICATE_ROOM_LOCATION(4328, "Cơ sở, tòa nhà và số phòng đã tồn tại", HttpStatus.CONFLICT),
    INVALID_ROOM_CODE(4329, "Mã phòng phải có dạng CS1-TA1-102 và không vượt quá 50 ký tự", HttpStatus.BAD_REQUEST),
    ROOM_IN_USE(
            4330, "Phòng có lịch học thuộc kỳ chưa kết thúc, không được ngừng sử dụng hoặc xóa", HttpStatus.CONFLICT),
    ROOM_CAPACITY_BELOW_CLASS(4331, "Sức chứa phòng nhỏ hơn sức chứa tối đa của lớp đang xếp", HttpStatus.CONFLICT),

    TIMETABLE_INVALID_INPUT(4332, "Chưa đủ dữ liệu hợp lệ để xếp thời khóa biểu", HttpStatus.BAD_REQUEST),
    TIMETABLE_PLAN_NOT_FOUND(4333, "Không tìm thấy phương án thời khóa biểu", HttpStatus.NOT_FOUND),
    TIMETABLE_SOLVER_BUSY(4334, "Đang có tác vụ xếp lịch, hãy đợi hoặc dừng tác vụ hiện tại", HttpStatus.CONFLICT),
    TIMETABLE_STATE_CONFLICT(4335, "Trạng thái phương án hoặc lớp không cho phép thao tác", HttpStatus.CONFLICT),
    TIMETABLE_STALE_PLAN(
            4336, "Phương án hoặc dữ liệu đầu vào đã thay đổi, hãy tải lại và xếp lại", HttpStatus.CONFLICT),
    TIMETABLE_INVALID_ALLOCATION(4337, "Phương án chưa đáp ứng đầy đủ các điều kiện xếp lịch", HttpStatus.CONFLICT),
    TIMETABLE_REGISTRATION_STARTED(4338, "Chỉ được xếp hoặc thay lịch trước khi mở đăng ký", HttpStatus.CONFLICT),
    TIMETABLE_SCHEDULE_IN_USE(4339, "Thay đổi làm ảnh hưởng lịch đã áp dụng", HttpStatus.CONFLICT),
    MODULE_CLASS_PUBLICATION_INVALID(4340, "Các lớp được chọn chưa đủ điều kiện công bố", HttpStatus.CONFLICT),
    REGISTRATION_PERIOD_IN_USE(
            4341, "Không được đổi khoảng đăng ký khi kỳ có lớp đã công bố hoặc chốt", HttpStatus.CONFLICT),
    MODULE_CLASS_EXPORT_FAILED(
            4342, "Không thể tạo tệp danh sách sinh viên, vui lòng thử lại", HttpStatus.INTERNAL_SERVER_ERROR),
    SEMESTER_CREATION_TOO_EARLY(4343, "Kỳ gần nhất chưa đi đủ hai phần ba thời gian học", HttpStatus.CONFLICT),
    SEMESTER_MUST_FOLLOW_LATEST(4344, "Kỳ mới phải bắt đầu sau khi kỳ gần nhất kết thúc", HttpStatus.CONFLICT),

    // Enrollment
    ENROLLMENT_NOT_FOUND(4401, "Không tìm thấy đăng ký", HttpStatus.NOT_FOUND),
    REGISTRATION_CLOSED(4402, "Đã hết thời gian đăng ký", HttpStatus.BAD_REQUEST),
    PREREQUISITE_NOT_MET(4403, "Chưa đủ điều kiện tiên quyết", HttpStatus.BAD_REQUEST),
    CAPACITY_FULL(4404, "Lớp học phần đã hết chỗ", HttpStatus.CONFLICT),
    ALREADY_ENROLLED(4405, "Đã đăng ký lớp học phần này", HttpStatus.CONFLICT),
    ENROLLMENT_STUDENT_INELIGIBLE(4406, "Hồ sơ sinh viên không đủ điều kiện đăng ký", HttpStatus.CONFLICT),
    ENROLLMENT_SCOPE_UNSUPPORTED(4407, "Khóa học chưa thuộc phạm vi dữ liệu được hỗ trợ", HttpStatus.CONFLICT),
    ENROLLMENT_SUBJECT_NOT_IN_CURRICULUM(
            4408, "Học phần không thuộc chương trình đào tạo của sinh viên", HttpStatus.CONFLICT),
    ENROLLMENT_SUBJECT_COMPLETED(4409, "Sinh viên đã đạt học phần này", HttpStatus.CONFLICT),
    ENROLLMENT_SCHEDULE_CONFLICT(4410, "Lịch học trùng với lớp đã đăng ký", HttpStatus.CONFLICT),
    ENROLLMENT_CREDIT_LIMIT_EXCEEDED(4411, "Tổng tín chỉ vượt giới hạn đăng ký của kỳ", HttpStatus.CONFLICT),
    ENROLLMENT_CLASS_NOT_OPEN(4412, "Lớp học phần chưa mở hoặc đã đóng đăng ký", HttpStatus.CONFLICT),
    ENROLLMENT_DATA_INCOMPLETE(
            4413, "Dữ liệu đăng ký hoặc chương trình đào tạo chưa đầy đủ", HttpStatus.SERVICE_UNAVAILABLE),
    ENROLLMENT_CONFIGURATION_INVALID(4414, "Cấu hình đăng ký học phần không hợp lệ", HttpStatus.INTERNAL_SERVER_ERROR),
    ENROLLMENT_SUBJECT_OUTSIDE_REGISTRATION_PLAN(
            4415, "Học phần chưa thuộc phạm vi đăng ký của kỳ này", HttpStatus.CONFLICT),

    // Academic
    GRADE_LOCKED(4501, "Điểm đã bị khóa", HttpStatus.BAD_REQUEST),
    INVALID_SCORE(4502, "Điểm không hợp lệ", HttpStatus.BAD_REQUEST),
    PROCESS_SCORE_CLASS_NOT_READY(
            4503, "Chỉ nhập điểm cho lớp đã chốt danh sách hoặc kết thúc giảng dạy", HttpStatus.CONFLICT),
    PROCESS_SCORE_IMPORT_INVALID(4504, "Tệp điểm quá trình không hợp lệ", HttpStatus.BAD_REQUEST),
    PROCESS_SCORE_TEMPLATE_FAILED(4505, "Không tạo được mẫu điểm quá trình", HttpStatus.INTERNAL_SERVER_ERROR),
    COURSE_GRADE_IMPORT_INVALID(4506, "Tệp điểm thi học phần không hợp lệ", HttpStatus.BAD_REQUEST),
    COURSE_GRADE_TEMPLATE_FAILED(4507, "Không tạo được mẫu điểm thi học phần", HttpStatus.INTERNAL_SERVER_ERROR),
    COURSE_GRADE_CONFIGURATION_INVALID(
            4508, "Thang quy đổi điểm học phần chưa được cấu hình hợp lệ", HttpStatus.SERVICE_UNAVAILABLE),
    COURSE_GRADE_LOCK_CONFIGURATION_INVALID(
            4509, "Thời hạn điều chỉnh điểm chưa được cấu hình hợp lệ", HttpStatus.SERVICE_UNAVAILABLE),

    // AI
    KNOWLEDGE_SOURCE_NOT_FOUND(4601, "Không tìm thấy nguồn tri thức", HttpStatus.NOT_FOUND),
    CHAT_SESSION_NOT_FOUND(4602, "Không tìm thấy phiên hội thoại", HttpStatus.NOT_FOUND),
    INVALID_AI_DOCUMENT(
            4603, "Tài liệu phải là PDF, DOCX hoặc TXT hợp lệ và có văn bản trích xuất được", HttpStatus.BAD_REQUEST),
    AI_DOCUMENT_TOO_LARGE(4604, "Tài liệu vượt quá dung lượng cho phép", HttpStatus.BAD_REQUEST),
    AI_SERVICE_UNAVAILABLE(4605, "Dịch vụ trợ lý AI hiện không khả dụng", HttpStatus.SERVICE_UNAVAILABLE),
    AI_RATE_LIMIT_EXCEEDED(4606, "Bạn đã hỏi quá nhanh, vui lòng chờ trước khi gửi tiếp", HttpStatus.TOO_MANY_REQUESTS),
    KNOWLEDGE_SOURCE_DUPLICATE(4607, "Tệp đã được nạp vào một nguồn tri thức", HttpStatus.CONFLICT),
    KNOWLEDGE_SOURCE_STATE_INVALID(
            4608, "Nguồn tri thức chưa sẵn sàng hoặc không phù hợp với thao tác", HttpStatus.CONFLICT),
    CHAT_SESSION_CHANGED(4609, "Hội thoại đã có tin nhắn mới, vui lòng gửi lại câu hỏi", HttpStatus.CONFLICT),
    KNOWLEDGE_SOURCE_FILE_NOT_FOUND(4610, "Nguồn tri thức không còn tệp gốc để tải", HttpStatus.NOT_FOUND),
    AI_CHAT_REQUEST_NOT_FOUND(4611, "Không tìm thấy lượt xử lý trợ lý", HttpStatus.NOT_FOUND),
    AI_CHAT_REQUEST_CONFLICT(4612, "Lượt chat đã được gửi hoặc đang có lượt khác xử lý", HttpStatus.CONFLICT),
    AI_ADVISOR_CAPACITY_EXCEEDED(4613, "Trợ lý đang bận, vui lòng thử lại sau", HttpStatus.SERVICE_UNAVAILABLE),

    // Cấu hình tham số hệ thống
    SYSTEM_CONFIG_CHANGED(4701, "Cấu hình đã thay đổi, vui lòng tải lại", HttpStatus.CONFLICT),
    SYSTEM_CONFIG_UNAVAILABLE(4702, "Tham số hệ thống chưa được cấu hình hợp lệ", HttpStatus.SERVICE_UNAVAILABLE),
    CODE_PREFIX_MAPPING_MISSING(
            4703, "Chưa cấu hình tiền tố sinh mã; vui lòng liên hệ SYSTEM_ADMIN", HttpStatus.SERVICE_UNAVAILABLE),
    CODE_PREFIX_MAPPING_AMBIGUOUS(
            4704, "Khóa viết tắt trùng giữa các tên danh mục, cần đối soát trước khi cấp mã", HttpStatus.CONFLICT),

    // Mô phỏng học vụ
    GPA_SIMULATION_SNAPSHOT_CHANGED(4801, "Dữ liệu học vụ đã thay đổi, vui lòng tải lại mô phỏng", HttpStatus.CONFLICT),
    GPA_SIMULATION_DATA_INVALID(
            4802, "Dữ liệu học vụ chưa đủ hoặc không nhất quán để mô phỏng", HttpStatus.SERVICE_UNAVAILABLE),

    // Security
    UNAUTHENTICATED(4000, "Vui lòng đăng nhập", HttpStatus.UNAUTHORIZED),
    UNAUTHORIZED(4001, "Không có quyền truy cập", HttpStatus.FORBIDDEN);

    private final int code;
    private final String message;
    private final HttpStatus httpStatus;
}
