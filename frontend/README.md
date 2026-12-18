# EduHub frontend

Ứng dụng React + TypeScript cho sinh viên, giảng viên, Admin học vụ và Admin hệ thống.

Nguồn chuẩn tích hợp là [API_SPECIFICATION.md](./docs/API_SPECIFICATION.md) và [fe-api-contract.ts](./docs/fe-api-contract.ts). [Mục lục tài liệu](./docs/API-INTEGRATION.md) dẫn tới cấu hình, phạm vi kết nối, sai lệch đã phát hiện và kịch bản nghiệm thu.

## Chạy với backend

Sao chép [.env.example](./.env.example) thành `.env.local`:

```dotenv
VITE_AUTH_MODE=api
VITE_API_BASE_URL=/
```

```powershell
npm.cmd ci
npm.cmd run dev
```

Mở `http://localhost:5173`. Dev proxy chuyển `/api/*` sang backend `http://localhost:8080`; backend chạy riêng với cấu hình môi trường phù hợp. Đăng nhập bằng tài khoản thật do backend cấp, không dùng tài khoản demo để nghiệm thu API.

Token ở bộ nhớ, có refresh; tải lại trang cần đăng nhập lại. Tab Advisor do portal mở có thể dùng chung phiên. First-login buộc đổi mật khẩu. Chế độ API không rơi về mock khi backend lỗi.

Production cần reverse proxy cho `/api` hoặc cấu hình origin backend trước build, không kèm `/api/v1`. Không đưa secret/database password vào VITE_*. Chi tiết tại [hướng dẫn chạy](./docs/FE_API_INTEGRATION.md).

## Chế độ demo

Đặt `VITE_AUTH_MODE=demo` rồi khởi động lại Vite. Dữ liệu được lưu trong trình duyệt, tách khỏi API thật.

| Vai trò | Tài khoản | Mật khẩu |
|---|---|---|
| Sinh viên | CT080101 | demo123 |
| Giảng viên | GV001 | demo123 |
| Admin học vụ | hocvu | demo123 |
| Admin hệ thống | admin | demo123 |

## Kiểm tra

```powershell
npm.cmd test
npm.cmd run build
```

Build gồm kiểm tra TypeScript. Test hiện có dùng snapshot lịch sử, dữ liệu demo và HTTP/SSE giả lập; không thay nghiệm thu backend thật. [Báo cáo rà soát](./docs/API-AUDIT.md) ghi các form/payload còn lệch contract mới. [Ma trận nghiệm thu](./docs/ACCEPTANCE-MATRIX.md) liệt kê luồng cần kiểm chứng.

Trang chủ có giới thiệu tính năng, đăng nhập, biểu mẫu và hỗ trợ; không còn khu vực thông báo hoặc kế hoạch học vụ minh họa. Các màn nghiệp vụ và trạng thái kết nối xem [LIVE_API_COVERAGE.md](./docs/LIVE_API_COVERAGE.md).
