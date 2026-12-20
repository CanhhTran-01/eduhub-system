# EduHub frontend

Ứng dụng React + TypeScript cho sinh viên, giảng viên, Admin học vụ và Admin hệ thống.

Nguồn chuẩn tích hợp là [API_SPECIFICATION.md](./docs/API_SPECIFICATION.md) và [fe-api-contract.ts](./docs/fe-api-contract.ts). Xem [hướng dẫn tích hợp](./docs/API-INTEGRATION.md) để tìm cấu hình, nơi gọi API và checklist nghiệm thu. Quy trình sửa và kiểm thử FE nằm trong [hướng dẫn phát triển](./docs/DEVELOPMENT.md).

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

Quy tắc proxy, CORS và biến môi trường production nằm trong [hướng dẫn cấu hình](./docs/API-INTEGRATION.md#cấu-hình).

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

Build gồm kiểm tra TypeScript. Với dữ liệu và phiên backend thật, dùng [checklist nghiệm thu](./docs/API-INTEGRATION.md#nghiệm-thu-với-backend-thật).
