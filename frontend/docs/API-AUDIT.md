# Rà soát kết nối API

Chuẩn đối chiếu: [API_SPECIFICATION.md](./API_SPECIFICATION.md) và [fe-api-contract.ts](./fe-api-contract.ts) được đồng bộ từ BE. Phạm vi là frontend trong repository này, không kiểm thử hoặc sửa source/database backend.

## Kết quả về phạm vi

Các nhóm nghiệp vụ chính đã có caller trong nhánh API. Đối chiếu hằng URL cùng caller riêng cho refresh, SSE/What-If, tải Excel và tệp nguồn cho thấy các đường dẫn trong API_URLS chuẩn đều có biểu diễn ở FE. [LIVE_API_COVERAGE.md](./LIVE_API_COVERAGE.md) ghi rõ nguồn gọi. Đây là kiểm tra ở mức mã, không phải tỷ lệ nghiệp vụ hoạt động đúng.

## Sai lệch cần sửa

| Mức | Vị trí | Sai lệch và ảnh hưởng |
|---|---|---|
| Vừa | [apiContract.ts](../src/services/api/apiContract.ts), [backendContract.ts](../src/services/api/backendContract.ts), [LiveChat.tsx](../src/pages/live/LiveChat.tsx) | Bản kiểu chạy còn AiIntent/ChatRequest và chat JSON cũ, thiếu payload/SSE/What-If mới. LiveChat không thuộc route chat đang dùng; không coi endpoint POST /ai/chat là API còn hỗ trợ. Advisor hiện hành đã dùng SSE qua client riêng. |
| Thấp | [vite.config.ts](../vite.config.ts), [App.tsx](../src/app/App.tsx) | Bundle JavaScript hiện tập trung trong một chunk lớn; build có cảnh báo vượt ngưỡng 500 kB. Cần cân nhắc lazy load theo khu vực khi xử lý hiệu năng. |

Các dòng trên là việc còn mở. Form không lỗi compile vẫn có thể sai runtime do dùng Row/unknown hoặc type assertion thay vì DTO request/response thật.

## Đã đồng bộ ở frontend, chờ nghiệm thu với backend thật

- [catalog.ts](../src/pages/live/catalog.ts) và [ActionForm.tsx](../src/pages/live/ActionForm.tsx): form sửa sinh viên chỉ gửi trường PUT cho phép; bỏ lọc cảnh báo không còn trong search. Chuyển lớp/đánh giá cảnh báo chưa có API nên không giả lập nút cập nhật. Tạo học phần không gửi `subjectCode` do BE tự sinh.
- [rooms.ts](../src/services/academic/rooms.ts) và [RoomsPage.tsx](../src/pages/academic-admin/RoomsPage.tsx): form phòng dùng `campus`, `buildingCode`, `roomNumber`, `roomName`, `capacity`; không gửi `roomCode`, kiểm tra mã sinh tự động và giữ demo room cũ.
- [AdmissionApplicants.tsx](../src/pages/live/AdmissionApplicants.tsx): sửa/xóa chỉ cho `INVALID` hoặc `CONFLICT`; PATCH gửi `null` khi xóa giá trị tùy chọn.
- [AdmissionDelivery.tsx](../src/pages/live/AdmissionDelivery.tsx): đọc progress/details, dừng polling khi hoàn tất hoặc tạm ngừng gửi; chỉ hiện trạng thái tải khi thực sự chưa có dữ liệu.
- [AccountsPage.tsx](../src/pages/system-admin/AccountsPage.tsx): danh sách đọc summary đúng kiểu, xem chi tiết qua GET detail; bổ sung lọc trạng thái và Admin hệ thống.
- [catalog.ts](../src/pages/live/catalog.ts) và [ListPage.tsx](../src/pages/live/ListPage.tsx): lọc đủ `CLOSED`/`COMPLETED`, không cho sửa/hủy lớp `COMPLETED`.
- [AdminLayout.tsx](../src/layouts/AdminLayout.tsx), [navigation.ts](../src/config/navigation.ts) và [AppRoutes.tsx](../src/routes/AppRoutes.tsx): toàn bộ chức năng học vụ hiện thành tab trực tiếp; trang điểm thi demo không còn route rỗng. Bộ test kiểm tra các route và tab.

## Giới hạn kiểm chứng

Build/TypeScript và bộ test hiện có đã chạy thành công sau khi chuẩn hóa tài liệu và cập nhật trang chủ. Kiểm thử snapshot dựa trên dữ liệu Java lịch sử; phần đối chiếu bảng ENDPOINTS chỉ kiểm tra tài liệu khớp hằng khai báo, không tự chứng minh route có trên BE hoặc nút gửi đúng body. Cần nghiệm thu bằng [ma trận](./ACCEPTANCE-MATRIX.md).

Ở lần kiểm tra tiếp theo, backend localhost:8080 đã hoạt động: GET students không Bearer trả HTTP 401, success=false và code=4000 đúng envelope. Chưa có phiên tài khoản thật để xác nhận HTTP nghiệp vụ toàn luồng, dữ liệu thật, email, model, transaction hoặc phân quyền server. Các giới hạn backend còn được mô tả trong đặc tả; không tự bổ sung endpoint hoặc mở rộng quyền từ FE.

Kiểm tra helper phòng với dữ liệu CS1/TA1/102 xác nhận body chỉ có trường BE nhận và mã hiển thị sinh thành CS1-TA1-102. Thử kiểm tra TypeScript bằng contract chuẩn trong bộ nhớ phát hiện các tham chiếu intent ở LiveChat và API_URLS.ai.chat trong backendContract không còn hợp lệ; phép kiểm tra không thay đổi mã nguồn. Trang chủ đã được kiểm tra desktop/mobile: không còn hai khu vực đã gỡ hoặc liên kết mồ côi, không tràn ngang/lỗi JavaScript, menu và hộp thoại hỗ trợ hoạt động.
