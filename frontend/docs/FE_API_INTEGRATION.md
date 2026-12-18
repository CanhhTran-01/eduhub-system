# Chạy frontend với API hiện hành

Contract REST nằm tại [API_SPECIFICATION.md](./API_SPECIFICATION.md); kiểu dữ liệu và URL nằm tại [fe-api-contract.ts](./fe-api-contract.ts). Tài liệu này chỉ hướng dẫn cấu hình và cách sử dụng client FE. Các luồng nhập học, phòng, điểm, refresh token và AI đã thay đổi so với bản bàn giao cũ.

## Cấu hình

Sao chép [.env.example](../.env.example) thành `.env.local` trong thư mục gốc frontend:

```dotenv
VITE_AUTH_MODE=api
VITE_API_BASE_URL=/
```

```powershell
npm.cmd ci
npm.cmd run dev
```

[vite.config.ts](../vite.config.ts) chuyển `/api/*` sang `http://localhost:8080` khi chạy dev. Backend phải được chạy riêng với database/cấu hình của môi trường. Dùng tài khoản thật của từng vai trò; tài khoản demo không tự tồn tại trong backend.

Production cần reverse proxy cho `/api` hoặc đặt `VITE_API_BASE_URL` thành origin backend trước build, không thêm `/api/v1`. Biến `VITE_*` được đưa vào bundle công khai, không chứa JWT secret, mật khẩu hoặc thông tin database. Đổi biến môi trường phải khởi động lại dev server hoặc build lại.

Đặt `VITE_AUTH_MODE=demo` để chạy mô phỏng trong trình duyệt. [AppProviders.tsx](../src/app/AppProviders.tsx) tách các context demo khỏi nhánh API; lỗi HTTP không tự chuyển sang dữ liệu mock.

## HTTP và phiên đăng nhập

[httpClient.ts](../src/services/api/httpClient.ts) gắn Bearer, bóc `ApiResponse.data`, giữ mã lỗi/field errors, xử lý 204, tải Excel, tệp nhị phân và SSE. URL đã có `/api/v1`; không cộng prefix lần hai. Response void thành công có thể không có `data`.

[AuthContext.tsx](../src/context/AuthContext.tsx) đăng nhập, đổi mật khẩu, đăng xuất và xoay refresh token. Refresh không gửi Bearer, chỉ chạy một lần tại một thời điểm trong session store; thay cả hai token và gửi lại request nghiệp vụ tối đa một lần sau refresh. `4003` là sai thông tin đăng nhập/mật khẩu hiện tại, không phải tín hiệu refresh. Mất phản hồi refresh có thể đã xoay token nên không tự gửi lại token cũ.

Token nằm trong bộ nhớ. Tab Advisor do portal mở có thể dùng chung session store; tải lại trang hoặc mở tab độc lập cần đăng nhập lại. Đây là lựa chọn lưu phiên của FE, không phải backend chưa có refresh endpoint.

First-login buộc đổi mật khẩu trước khi vào nghiệp vụ. Đổi mật khẩu thành công xóa phiên và yêu cầu login lại. Phân quyền route của FE phục vụ điều hướng; phạm vi quyền mà backend thực sự bảo vệ được mô tả riêng trong đặc tả.

## JSON, phân trang và tệp

- Gửi JSON bằng đúng DTO; bỏ field không được phép thay vì gửi null. Các API có whitelist từ chối cả request chứa key cấm.
- Danh sách đọc `content/pageNumber/pageSize/totalElements/totalPages/last`; đổi bộ lọc về trang đầu.
- Upload dùng `FormData`, để trình duyệt đặt multipart boundary. Tải template/xuất Excel đọc blob khi thành công và JSON envelope khi lỗi.
- Dùng ID thật từ response. Mã học phần và mã phòng do backend cấp/tính; không gửi mã từ form tạo.
- GPA/điểm 0 khác null; mục tiêu tốt nghiệp và mục tiêu kỳ độc lập. Không tính thay điểm/GPA chính thức từ dữ liệu hiển thị.
- Lỗi revision, snapshot hoặc dữ liệu nguồn thay đổi cần tải lại và để người dùng quyết định; không tự bật cờ xác nhận hoặc lặp thao tác ghi.

Chat hiện dùng POST SSE `/api/v1/ai/chat/stream`, status/cancel và lịch sử server; popup What-If dùng ba API JSON riêng. POST `/api/v1/ai/chat` đã ngừng cung cấp. Chi tiết protocol tại [mục AI](./API_SPECIFICATION.md#11-trợ-lý-học-vụ-và-nguồn-tri-thức).

Trạng thái caller và các sai lệch còn lại: [LIVE_API_COVERAGE.md](./LIVE_API_COVERAGE.md), [API-AUDIT.md](./API-AUDIT.md). Nghiệm thu theo [ACCEPTANCE-MATRIX.md](./ACCEPTANCE-MATRIX.md); không dùng test mock để khẳng định đã kiểm chứng database, email hoặc model thật.
