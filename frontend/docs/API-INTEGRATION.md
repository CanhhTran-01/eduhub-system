# Tích hợp API frontend

Hành vi HTTP, validation và mã lỗi nằm trong [đặc tả REST](./API_SPECIFICATION.md). Kiểu dữ liệu và URL nằm trong [contract TypeScript](./fe-api-contract.ts). Khả năng backend đã cung cấp và phần còn thiếu được ghi tại [mục 10 của đặc tả](./API_SPECIFICATION.md#10-hướng-dẫn-fe-và-phần-chưa-có-rest).

## Cấu hình

Sao chép [.env.example](../.env.example) thành `.env.local` trong thư mục `frontend`:

```dotenv
VITE_AUTH_MODE=api
VITE_API_BASE_URL=/
```

[Vite](../vite.config.ts) chuyển `/api/*` sang `http://localhost:8080` khi chạy dev. Backend chạy riêng với cấu hình của môi trường. Nghiệm thu bằng tài khoản backend cấp cho từng vai trò. Dùng `VITE_AUTH_MODE=demo` để chạy mô phỏng cục bộ. Chế độ API báo lỗi theo response thực tế và giữ dữ liệu demo tách riêng. [AppProviders.tsx](../src/app/AppProviders.tsx)

Khi triển khai, dùng reverse proxy cùng origin cho `/api` hoặc đặt `VITE_API_BASE_URL` thành origin backend trước build. Nếu khác origin, cấu hình CORS tương ứng. Các URL đã bao gồm `/api/v1`. Biến `VITE_*` đi vào bundle công khai, vì vậy chỉ đặt cấu hình frontend được phép công khai. Khởi động lại dev server hoặc build lại sau khi đổi biến.

## HTTP, phiên và dữ liệu

- [httpClient.ts](../src/services/api/httpClient.ts) gắn Bearer, đọc `ApiResponse` và giữ mã lỗi cùng lỗi theo field. Response thành công không có dữ liệu có thể là HTTP 204 hoặc envelope vắng `data`.
- [AuthContext.tsx](../src/context/AuthContext.tsx) điều phối login, logout, đổi mật khẩu và refresh. Refresh dùng refresh token mà không gắn Bearer. Các request đồng thời dùng chung một lần refresh, thay cả hai token và gửi lại request gốc tối đa một lần. Mất phản hồi refresh có thể đã xoay token. Mã `4003` thuộc lỗi thông tin xác thực.
- Token lưu trong bộ nhớ. Tab Advisor do portal mở có thể dùng chung phiên. Tải lại trang hoặc mở tab độc lập cần đăng nhập lại. First-login buộc đổi mật khẩu và đăng nhập lại trước khi vào nghiệp vụ. Quyền mà server thực thi đọc trong đặc tả REST.
- Form API gửi đúng field của DTO. Dùng ID từ response và phân biệt trường vắng mặt, `null` và số 0. Danh sách đọc `content/pageNumber/pageSize/totalElements/totalPages/last` và về trang đầu khi đổi bộ lọc.
- Upload dùng `FormData` để trình duyệt đặt multipart boundary. Tải mẫu, xuất Excel và tải nguồn xử lý bytes khi thành công và JSON envelope khi lỗi.
- Khi revision, snapshot hoặc nguồn thay đổi, tải lại dữ liệu trước khi cho người dùng quyết định thao tác tiếp. Các quy tắc hiển thị kết quả một phần và ghi log nằm trong [chuẩn thông báo](./fe-notification-and-console-standardization.md).

## Màn hình gọi API

[backendContract.ts](../src/services/api/backendContract.ts) ánh xạ thao tác của các trang quản lý sang method và URL. Refresh, SSE, What-If và tải tệp dùng các caller chuyên biệt. Bảng dưới chỉ ra nơi bắt đầu đọc code theo luồng.

| Nhóm | Luồng đang có trong nhánh API |
|---|---|
| Phiên và hồ sơ | [AuthContext.tsx](../src/context/AuthContext.tsx): login, refresh, logout, đổi mật khẩu; [LiveAccountPage.tsx](../src/pages/auth/LiveAccountPage.tsx): GET/PATCH hồ sơ SV |
| Tài khoản | [AccountsPage.tsx](../src/pages/system-admin/AccountsPage.tsx): danh sách, GET detail trước thao tác, lock/unlock/reset |
| Sinh viên/GV/học phần/kỳ/lớp | [ListPage.tsx](../src/pages/live/ListPage.tsx), [catalog.ts](../src/pages/live/catalog.ts) và [ActionForm.tsx](../src/pages/live/ActionForm.tsx) |
| Danh mục và nhập học | [Admission.tsx](../src/pages/live/Admission.tsx), [AdministrativeClassSelect.tsx](../src/pages/live/AdministrativeClassSelect.tsx), [AdmissionDelivery.tsx](../src/pages/live/AdmissionDelivery.tsx): lookup, tạo khóa cho năm hiện tại, sửa năm kết thúc của khóa chưa có lớp, by-scope, import, chỉnh/bỏ applicant, phân bổ, confirm và mail |
| Phòng | [RoomsPage.tsx](../src/pages/academic-admin/RoomsPage.tsx): form và payload tạo/sửa theo mã phòng BE tự sinh; chưa nghiệm thu end-to-end |
| Học vụ/đăng ký | [StudentAcademics.tsx](../src/pages/live/StudentAcademics.tsx): tổng quan, kết quả theo kỳ và chương trình đào tạo; [StudentRegistration.tsx](../src/pages/live/StudentRegistration.tsx): đợt đăng ký do BE chọn, đăng ký/hủy và thử xếp lịch nháp |
| Lịch và xếp lịch | [WeeklyPage.tsx](../src/pages/live/WeeklyPage.tsx) hiển thị lịch tuần. [TimetablePlanning.tsx](../src/pages/live/TimetablePlanning.tsx) dùng gợi ý mở lớp để tạo phương án, theo dõi, áp dụng và công bố lịch. |
| Roster/điểm | [TeachingPage.tsx](../src/pages/live/TeachingPage.tsx), [CourseGrades.tsx](../src/pages/live/CourseGrades.tsx): roster, xuất Excel, điểm quá trình/thi và import/template |
| Trợ lý | [AdvisorPage.tsx](../src/pages/student/AdvisorPage.tsx), [advisorClient.ts](../src/services/api/advisorClient.ts), [live.ts](../src/pages/student/advisor/live.ts) và [simulator.ts](../src/pages/student/advisor/simulator.ts): SSE, status/cancel, lịch sử/tìm/đổi tên/ghim/xóa và What-If |
| Tri thức/cấu hình | [LiveKnowledge.tsx](../src/pages/live/LiveKnowledge.tsx): danh sách/chi tiết/upload/tải tệp/đổi trạng thái/xử lý lại/xóa; [LiveSystemConfigs.tsx](../src/pages/live/LiveSystemConfigs.tsx): đọc/sửa theo revision |

## Nghiệm thu với backend thật

Đối chiếu request, response và kết quả giao diện với đặc tả REST. Tình trạng hiện tại mới được kiểm tra ở mức mã, unit test, snapshot, HTTP/SSE giả lập và build. Cần chạy các kịch bản dưới đây với phiên và dữ liệu backend thật để kiểm chứng quyền server, transaction, ghi đồng thời, email và model.

| Nhóm | Kịch bản cần kiểm tra |
|---|---|
| Xác thực | Login đúng/sai, first-login, đổi mật khẩu, logout; access hết hạn; một refresh cho các request đồng thời, thay cả hai token; refresh mất phản hồi/không hợp lệ; tab Advisor dùng chung phiên |
| Quản trị tài khoản | Danh sách summary → GET detail → lock/unlock/reset → tải lại; thiếu email/gửi lỗi; không làm lộ mật khẩu tạm; xử lý tài khoản DISABLED và quyền server |
| Sinh viên/GV | Tạo với ID danh mục thật; warnings và mail FAILED không tạo lại hồ sơ; PUT đúng whitelist, không đổi mã/đào tạo/cảnh báo; /me phân biệt bỏ field/null/0 và hai mục tiêu GPA |
| Phòng và học phần | Backend tự sinh mã; form tạo/sửa không gửi trường cấm; mã phòng từ cơ sở–tòa–số phòng; unique, soft delete, tiên quyết/chu trình và ràng buộc lịch |
| Nhập học | Chọn scope → tra plan → tải mẫu → import → sửa/bỏ INVALID hoặc CONFLICT → phân lớp → confirm; expectedRevision; xác nhận ngoại lệ chủ động; theo dõi mail bằng progress/details |
| Xếp lịch | Mở kỳ/lớp → tạo, theo dõi hoặc dừng phương án → áp dụng đúng revision → công bố hoặc thu hồi. Kiểm tra revision cũ, phòng không đủ, sai phân công và tuần ngoài kỳ. Đối chiếu lịch SV/GV/học vụ và kiểm tra lịch cũ của lớp CLOSED/COMPLETED. |
| Đăng ký | Tiên quyết, CTĐT, scope lịch sử, xung đột ngày thực, giới hạn tín chỉ, chỗ cuối; hủy/đăng ký lại; hai request đồng thời không làm sai sĩ số |
| Điểm | Đúng vai trò/phân công; TP1/TP2 null/0/10/sai kiểu; PATCH và import lỗi không lưu một phần; thi cần quá trình; hạn khóa và công bố; SV đọc GPA/điểm đúng tài khoản |
| AI | SSE terminal/lỗi/mất kết nối/status/cancel, history payload cũ/mới, đổi tên/ghim/xóa, citation mất hiệu lực; What-If dùng snapshotRef/option thật, bỏ response muộn, không sửa điểm thật |
| Tri thức/cấu hình | Upload/poll/đổi trạng thái/xử lý lại/tải tệp; no-store; tham số theo revision, 409 tải lại và người dùng quyết định |
| HTTP và hiển thị | 401/403/409/429/500, envelope lỗi hoặc không có JSON, void không có data, multipart/blob, phân trang/filter; giao diện desktop/mobile và thông báo lỗi |

Kiểm tra thêm desktop/mobile và kích thước bundle khi nghiệm thu hiệu năng. Vite hiện báo cảnh báo kích thước chunk JavaScript. Xem [hướng dẫn phát triển](./DEVELOPMENT.md#kiểm-thử) để chạy các kiểm tra cục bộ.
