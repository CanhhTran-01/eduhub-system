# Trang chủ công khai EduHub

Trang gồm banner tính năng, giới thiệu theo vai trò, đăng nhập, biểu mẫu và hỗ trợ. Thanh trên cùng hiển thị “Cổng thông tin học tập”. Phần thông báo đào tạo và kế hoạch học vụ đã được gỡ cùng dữ liệu minh họa, bộ lọc, phím tắt và liên kết tương ứng.

- [HomePage.tsx](./HomePage.tsx) gắn bố cục vào React và dùng useAuth để đăng nhập. Tài khoản đã xác thực có nút vào khu vực theo vai trò; first-login được App chuyển sang đổi mật khẩu.
- [home.html](./home.html) và [homeBehavior.ts](./homeBehavior.ts) chứa nội dung công khai, hộp thoại, tab vai trò và banner luân phiên. Quy trình biểu mẫu còn là nội dung hướng dẫn minh họa.
- [home.css](./home.css) và [integration.css](./integration.css) giới hạn CSS trong trang chủ. Ảnh banner ở [assets](./assets); khai báo font dùng chung ở [src/styles](../../styles) và file font ở [src/assets/fonts](../../assets/fonts).

Mục quên mật khẩu hướng dẫn liên hệ quản trị viên. Contract API và trạng thái tích hợp được quản lý tại [docs](../../../docs/API-INTEGRATION.md).
