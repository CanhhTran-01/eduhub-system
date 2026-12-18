# Nhúng chuông thông báo vào cổng sinh viên EduHub

Tài liệu mô tả phần tích hợp cần triển khai trong `eduhub-fe` cho thông báo công bố lịch học phần và cập nhật điểm thi. Dùng bản widget `v0.1.0` đã phát hành.

## Cài và đặt chuông

```bash
npm install "github:CanhhTran-01/notification-bell-widget#v0.1.0"
```

1. Import `NotificationBell`, `NotificationProvider` và stylesheet `notification-bell-widget/styles.css`. Commit dependency và lockfile cùng thay đổi tích hợp.
2. Đặt chuông cạnh thông tin tài khoản trong [StudentLayout](../src/layouts/StudentLayout.tsx). Layout này được dùng lại cho giảng viên qua `AdminLayout`, nên chỉ mount provider và chuông khi `role === "student"`, có phiên thật, có `session.user.id` và đã hoàn thành bước đổi mật khẩu lần đầu. Đặt một provider cho chuông trong phiên hiện tại. Màn trợ lý AI đang có nhánh layout riêng; bản thực hành đặt chuông ở header cổng sinh viên.
3. Truyền `recipientId` là `String(session.user.id)` và `apiBaseUrl` là `/api/v1` khi chạy qua proxy cùng origin. ID này là User ID từ phiên đăng nhập EduHub, khớp `recipient.userId` do `eduhub-system` gửi.
4. Thử với backend thật và tài khoản test. Điểm bắt đầu của luồng là thao tác công bố hoặc cập nhật điểm bên học vụ. FE đọc thông báo từ Notification Service và dữ liệu lịch, điểm từ API EduHub hiện có.

## Mở đúng màn hình

Dùng `onNotificationClick` và `getNotificationTarget(notification)`, sau đó gọi `onNavigate` hiện có của EduHub theo bảng sau. [LiveAccountPage](../src/pages/auth/LiveAccountPage.tsx) đã có trang đích cho cả hai page ID.

| `action.type` | `entityId` | Điều hướng trong lần thực hành |
| --- | --- | --- |
| `TIMETABLE_PUBLICATION` | ID kỳ học | `onNavigate("register")` để xem Đăng ký học phần và lịch lớp đã công bố. Nếu kỳ thông báo khác kỳ đang hiển thị, giữ kỳ hợp lệ mà màn đăng ký trả về. |
| `COURSE_GRADE` | `enrollmentId` của sinh viên | `onNavigate("academic")` tới Học vụ cá nhân. Dùng dữ liệu bảng điểm theo phiên hiện tại. Nếu triển khai chọn hoặc đánh dấu một dòng, đối chiếu ID với dữ liệu bảng điểm được trả về. |

Hai màn hiện có là mức điều hướng tối thiểu. Với action thiếu dữ liệu hoặc loại chưa hỗ trợ, giữ trang hiện tại. Với trang học vụ đang mở sẵn, kiểm tra kết quả tải mới sau khi nhận thông báo để tránh hiển thị bảng điểm đã cũ.

## Kết nối local và môi trường triển khai

[Vite config hiện tại](../vite.config.ts) chuyển `/api` tới EduHub System cổng `8080`. Thêm proxy cụ thể `/api/v1/users/notifications` **trước** quy tắc `/api`, trỏ tới Notification Service local mặc định ở `http://localhost:8081`. Giữ nguyên đường dẫn khi chuyển tiếp. Quy tắc này cần phục vụ REST lẫn SSE tại `/api/v1/users/notifications/stream/subscribe/{recipientId}`.

Staging và production dùng reverse proxy hoặc gateway cùng origin hỗ trợ SSE lâu dài và tắt buffering. EduHub đang dùng Bearer cho API nghiệp vụ, còn widget `v0.1.0` dùng native `EventSource` và chưa có chỗ truyền Bearer header vào REST hay SSE. Trước khi dùng dữ liệu thật, chốt cách gateway hoặc backend xác thực phiên và kiểm tra `recipientId` cho cả hai luồng. Bản thực hành với Notification Service theo cấu hình demo dùng tài khoản và dữ liệu test.

## Nghiệm thu

- Sinh viên nhận đúng sự kiện, số chưa đọc tăng và bấm thông báo mở đúng trang. Tài khoản sinh viên ngoài phạm vi giữ danh sách của riêng mình.
- Tài khoản giảng viên, học vụ, quản trị và sinh viên đang ở bước đổi mật khẩu lần đầu nằm ngoài phạm vi nhúng.
- Đổi tài khoản hoặc đăng xuất rồi đăng nhập lại hiển thị dữ liệu của phiên mới. Mô phỏng gián đoạn SSE và xác nhận badge đồng bộ lại khi kết nối phục hồi.
- Thông báo điểm chỉ có nội dung báo cập nhật. Giá trị điểm nằm ở bảng điểm đọc theo phiên sinh viên.
