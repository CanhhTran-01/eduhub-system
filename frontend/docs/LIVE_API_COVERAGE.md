# Kết nối API của frontend

Nguồn chuẩn: [API_SPECIFICATION.md](./API_SPECIFICATION.md) và [fe-api-contract.ts](./fe-api-contract.ts). Cấu hình chạy tại [FE_API_INTEGRATION.md](./FE_API_INTEGRATION.md); sai lệch payload/hành vi tại [API-AUDIT.md](./API-AUDIT.md). Khai báo URL không chứng minh luồng đã hoạt động với backend thật.

## Caller theo màn hình

| Nhóm | Luồng đang có trong nhánh API |
|---|---|
| Phiên và hồ sơ | [AuthContext.tsx](../src/context/AuthContext.tsx): login, refresh, logout, đổi mật khẩu; [LiveAccountPage.tsx](../src/pages/auth/LiveAccountPage.tsx): GET/PATCH hồ sơ SV |
| Tài khoản | [AccountsPage.tsx](../src/pages/system-admin/AccountsPage.tsx): danh sách, GET detail trước thao tác, lock/unlock/reset |
| Sinh viên/GV/học phần/kỳ/lớp | [ListPage.tsx](../src/pages/live/ListPage.tsx), [catalog.ts](../src/pages/live/catalog.ts), [ActionForm.tsx](../src/pages/live/ActionForm.tsx); [Opening.tsx](../src/pages/live/Opening.tsx) mở lớp |
| Danh mục và nhập học | [Admission.tsx](../src/pages/live/Admission.tsx), [AdministrativeClassSelect.tsx](../src/pages/live/AdministrativeClassSelect.tsx), [AdmissionDelivery.tsx](../src/pages/live/AdmissionDelivery.tsx): lookup, tạo khóa cho năm hiện tại, sửa năm kết thúc của khóa chưa có lớp, by-scope, import, chỉnh/bỏ applicant, phân bổ, confirm và mail |
| Phòng | [RoomsPage.tsx](../src/pages/academic-admin/RoomsPage.tsx): form và payload tạo/sửa theo mã phòng BE tự sinh; chưa nghiệm thu end-to-end |
| Học vụ/đăng ký | [StudentAcademics.tsx](../src/pages/live/StudentAcademics.tsx): tổng quan, kết quả theo kỳ và chương trình đào tạo; [StudentRegistration.tsx](../src/pages/live/StudentRegistration.tsx): đợt đăng ký do BE chọn, đăng ký/hủy và thử xếp lịch nháp |
| Lịch và xếp lịch | [WeeklyPage.tsx](../src/pages/live/WeeklyPage.tsx), [TimetablePlanning.tsx](../src/pages/live/TimetablePlanning.tsx): lịch tuần/chính thức, tạo/xem/dừng/áp dụng phương án, công bố/thu hồi |
| Roster/điểm | [TeachingPage.tsx](../src/pages/live/TeachingPage.tsx), [CourseGrades.tsx](../src/pages/live/CourseGrades.tsx): roster, xuất Excel, điểm quá trình/thi và import/template |
| Trợ lý | [AdvisorPage.tsx](../src/pages/student/AdvisorPage.tsx), [advisorClient.ts](../src/services/api/advisorClient.ts), [live.ts](../src/pages/student/advisor/live.ts) và [simulator.ts](../src/pages/student/advisor/simulator.ts): SSE, status/cancel, lịch sử/tìm/đổi tên/ghim/xóa và What-If |
| Tri thức/cấu hình | [LiveKnowledge.tsx](../src/pages/live/LiveKnowledge.tsx): danh sách/chi tiết/upload/tải tệp/đổi trạng thái/xử lý lại/xóa; [LiveSystemConfigs.tsx](../src/pages/live/LiveSystemConfigs.tsx): đọc/sửa theo revision |

## Khai báo trong ENDPOINTS

Bảng kiểm tra khai báo của [backendContract.ts](../src/services/api/backendContract.ts); các thao tác nhị phân, refresh và SSE có caller riêng ở mục sau. Mức đúng payload/trạng thái UI xem báo cáo rà soát.

| Method | Path |
|---|---|
| GET | `/api/v1/admin/system-configs` |
| PATCH | `/api/v1/admin/system-configs` |
| GET | `/api/v1/admin/users` |
| POST | `/api/v1/admin/users/{id}/lock` |
| POST | `/api/v1/admin/users/{id}/reset-password` |
| POST | `/api/v1/admin/users/{id}/unlock` |
| GET | `/api/v1/ai/documents` |
| POST | `/api/v1/ai/documents` |
| DELETE | `/api/v1/ai/documents/{id}` |
| POST | `/api/v1/ai/documents/{id}/activate` |
| POST | `/api/v1/ai/documents/{id}/deactivate` |
| POST | `/api/v1/ai/documents/{id}/reprocess` |
| GET | `/api/v1/ai/sessions` |
| GET | `/api/v1/ai/sessions/{id}` |
| PATCH | `/api/v1/ai/sessions/{id}/title` |
| PATCH | `/api/v1/ai/sessions/{id}/pin` |
| DELETE | `/api/v1/ai/sessions/{id}` |
| POST | `/api/v1/auth/change-password` |
| POST | `/api/v1/auth/login` |
| POST | `/api/v1/auth/logout` |
| GET | `/api/v1/lecturers` |
| POST | `/api/v1/lecturers` |
| GET | `/api/v1/lecturers/me/semesters/{id}/timetable` |
| GET | `/api/v1/lecturers/{id}` |
| PUT | `/api/v1/lecturers/{id}` |
| GET | `/api/v1/module-classes` |
| GET | `/api/v1/module-classes/configuration` |
| GET | `/api/v1/module-classes/{id}` |
| PATCH | `/api/v1/module-classes/{id}` |
| POST | `/api/v1/module-classes/{id}/cancel` |
| GET | `/api/v1/module-classes/{id}/process-scores` |
| PATCH | `/api/v1/module-classes/{id}/process-scores` |
| POST | `/api/v1/module-classes/{id}/process-scores/import` |
| GET | `/api/v1/module-classes/{id}/roster` |
| GET | `/api/v1/rooms` |
| POST | `/api/v1/rooms` |
| DELETE | `/api/v1/rooms/{id}` |
| GET | `/api/v1/rooms/{id}` |
| PUT | `/api/v1/rooms/{id}` |
| PATCH | `/api/v1/rooms/{id}/status` |
| GET | `/api/v1/semesters` |
| POST | `/api/v1/semesters` |
| GET | `/api/v1/semesters/{id}` |
| PUT | `/api/v1/semesters/{id}` |
| POST | `/api/v1/semesters/{id}/module-classes/batch` |
| GET | `/api/v1/semesters/{id}/module-classes/export-options` |
| POST | `/api/v1/semesters/{id}/module-classes/publish` |
| POST | `/api/v1/semesters/{id}/module-classes/withdraw-publication` |
| GET | `/api/v1/semesters/{id}/opening-subjects` |
| POST | `/api/v1/semesters/{id}/timetable-plans` |
| GET | `/api/v1/semesters/{id}/weekly-timetable` |
| GET | `/api/v1/student-admissions/configuration` |
| POST | `/api/v1/student-admissions/plans/import` |
| POST | `/api/v1/student-admissions/plans/{id}/scenario` |
| PATCH | `/api/v1/student-admissions/plans/{id}/allocation` |
| POST | `/api/v1/student-admissions/plans/{id}/applicants` |
| POST | `/api/v1/student-admissions/plans/{id}/confirm` |
| GET | `/api/v1/students` |
| POST | `/api/v1/students` |
| GET | `/api/v1/students/me` |
| PATCH | `/api/v1/students/me` |
| GET | `/api/v1/students/me/academic` |
| GET | `/api/v1/students/me/academic/transcript` |
| GET | `/api/v1/students/me/curriculum` |
| GET | `/api/v1/students/me/registration` |
| GET | `/api/v1/students/me/registration/schedule-options` |
| POST | `/api/v1/students/me/enrollments` |
| POST | `/api/v1/students/me/enrollments/{id}/drop` |
| GET | `/api/v1/students/me/semesters/{id}/timetable` |
| GET | `/api/v1/students/{id}` |
| PUT | `/api/v1/students/{id}` |
| GET | `/api/v1/subjects` |
| POST | `/api/v1/subjects` |
| DELETE | `/api/v1/subjects/{id}` |
| GET | `/api/v1/subjects/{id}` |
| PUT | `/api/v1/subjects/{id}` |
| POST | `/api/v1/subjects/{id}/deactivate` |
| POST | `/api/v1/subjects/{id}/prerequisites` |
| GET | `/api/v1/timetable-plans/{id}` |
| POST | `/api/v1/timetable-plans/{id}/apply` |
| POST | `/api/v1/timetable-plans/{id}/stop` |
| GET | `/api/v1/majors` |
| GET | `/api/v1/cohorts` |
| GET | `/api/v1/faculties` |
| GET | `/api/v1/student-admissions/plans/by-scope` |
| PATCH | `/api/v1/student-admissions/plans/{planId}/applicants/{applicantId}` |
| DELETE | `/api/v1/student-admissions/plans/{planId}/applicants/{applicantId}` |
| GET | `/api/v1/student-admissions/plans/{id}/notifications/progress` |
| GET | `/api/v1/student-admissions/plans/{id}/notifications/details` |
| GET | `/api/v1/admin/users/{id}` |
| GET | `/api/v1/ai/documents/{id}` |
| GET | `/api/v1/course-grades` |
| PATCH | `/api/v1/enrollments/{id}/course-grade` |
| POST | `/api/v1/module-classes/{id}/course-grades/import` |
| GET | `/api/v1/students/me/academic/registration` |
| GET | `/api/v1/semesters/{semesterId}/timetable` |
| POST | `/api/v1/cohorts` |
| PATCH | `/api/v1/cohorts/{cohortId}` |
| GET | `/api/v1/training-types` |

Khai báo cũ còn tồn tại trong mã, chưa được BE hỗ trợ và không thuộc route Advisor hiện hành:

| Method | Path | Trạng thái |
|---|---|---|
| POST | `/api/v1/ai/chat` | Cũ; dùng chat/stream ở caller Advisor |

## Caller chuyên biệt ngoài bảng ENDPOINTS

| Đường dẫn | Method | Caller |
|---|---|---|
| `/api/v1/auth/refresh` | POST | AuthContext |
| `/api/v1/ai/chat/stream` | POST SSE | advisorClient |
| `/api/v1/ai/chat-requests/{requestId}` | GET | advisorClient |
| `/api/v1/ai/chat-requests/{requestId}/cancel` | POST | advisorClient |
| `/api/v1/ai/what-if/snapshot` | GET | advisorClient |
| `/api/v1/ai/what-if/preview` | POST | advisorClient |
| `/api/v1/ai/what-if/analyze` | POST | advisorClient |
| `/api/v1/student-admissions/template` | GET XLSX | Admission |
| `/api/v1/module-classes/{id}/students/export` | POST XLSX | TeachingPage |
| `/api/v1/module-classes/{id}/process-scores/template` | GET XLSX | TeachingPage |
| `/api/v1/module-classes/{id}/course-grades/template` | GET XLSX | CourseGrades |
| `/api/v1/ai/documents/{id}/download` | GET bytes | LiveKnowledge |

Backend đã có các nhóm trên; phần chưa có REST tra [mục 10](./API_SPECIFICATION.md#10-hướng-dẫn-fe-và-phần-chưa-có-rest). Chưa nghiệm thu toàn luồng với database/email/model thật; không đổi lỗi nguồn dữ liệu thành kết quả rỗng hoặc fallback demo.
