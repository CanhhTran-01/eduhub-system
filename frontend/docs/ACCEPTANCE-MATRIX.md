# Nghiệm thu tích hợp frontend

Dùng [đặc tả REST](./API_SPECIFICATION.md) và [contract TypeScript](./fe-api-contract.ts) làm kết quả mong đợi. Trạng thái hiện tại: chưa nghiệm thu toàn luồng với backend thật; các lỗi đã biết tại [API-AUDIT.md](./API-AUDIT.md).

| Nhóm | Kịch bản cần kiểm tra |
|---|---|
| Xác thực | Login đúng/sai, first-login, đổi mật khẩu, logout; access hết hạn; một refresh cho các request đồng thời, thay cả hai token; refresh mất phản hồi/không hợp lệ; tab Advisor dùng chung phiên |
| Quản trị tài khoản | Danh sách summary → GET detail → lock/unlock/reset → tải lại; thiếu email/gửi lỗi; không làm lộ mật khẩu tạm; xử lý tài khoản DISABLED và quyền server |
| Sinh viên/GV | Tạo với ID danh mục thật; warnings và mail FAILED không tạo lại hồ sơ; PUT đúng whitelist, không đổi mã/đào tạo/cảnh báo; /me phân biệt bỏ field/null/0 và hai mục tiêu GPA |
| Phòng và học phần | Backend tự sinh mã; form tạo/sửa không gửi trường cấm; mã phòng từ cơ sở–tòa–số phòng; unique, soft delete, tiên quyết/chu trình và ràng buộc lịch |
| Nhập học | Chọn scope → tra plan → tải mẫu → import → sửa/bỏ INVALID hoặc CONFLICT → phân lớp → confirm; expectedRevision; xác nhận ngoại lệ chủ động; theo dõi mail bằng progress/details |
| Xếp lịch | Mở kỳ/lớp → tạo/poll/dừng phương án → áp dụng revision mới → công bố/thu hồi; lịch SV/GV/học vụ khớp; lớp CLOSED/COMPLETED và lịch cũ còn đọc được |
| Đăng ký | Tiên quyết, CTĐT, scope lịch sử, xung đột ngày thực, giới hạn tín chỉ, chỗ cuối; hủy/đăng ký lại; hai request đồng thời không làm sai sĩ số |
| Điểm | Đúng vai trò/phân công; TP1/TP2 null/0/10/sai kiểu; PATCH và import lỗi không lưu một phần; thi cần quá trình; hạn khóa và công bố; SV đọc GPA/điểm đúng tài khoản |
| AI | SSE terminal/lỗi/mất kết nối/status/cancel, history payload cũ/mới, đổi tên/ghim/xóa, citation mất hiệu lực; What-If dùng snapshotRef/option thật, bỏ response muộn, không sửa điểm thật |
| Tri thức/cấu hình | Upload/poll/đổi trạng thái/xử lý lại/tải tệp; no-store; tham số theo revision, 409 tải lại và người dùng quyết định |
| HTTP và hiển thị | 401/403/409/429/500, envelope lỗi hoặc không có JSON, void không có data, multipart/blob, phân trang/filter; giao diện desktop/mobile và thông báo lỗi |

Unit/snapshot/mock, build và kiểm tra giao diện riêng lẻ không xác nhận transaction, concurrency database, email, CORS production hoặc model thật.
