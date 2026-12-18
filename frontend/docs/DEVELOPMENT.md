# Hướng dẫn phát triển

Đọc [hướng dẫn tích hợp](./API-INTEGRATION.md), [đặc tả REST](./API_SPECIFICATION.md) và [contract TypeScript](./fe-api-contract.ts) trước khi thay đổi luồng API. Chỉ tra hai file contract trong thư mục này để xác định URL, request, response và hành vi backend.

Mã HTTP dùng [httpClient.ts](../src/services/api/httpClient.ts), [client.ts](../src/pages/live/client.ts), [AuthContext.tsx](../src/context/AuthContext.tsx) và [advisorClient.ts](../src/services/api/advisorClient.ts). [backendContract.ts](../src/services/api/backendContract.ts) ánh xạ thao tác giao diện sang URL/method. Các sai lệch còn tồn tại được ghi tại [API-AUDIT.md](./API-AUDIT.md).

[apiContract.ts](../src/services/api/apiContract.ts) là bản contract đang dùng trong mã nguồn và cần đồng bộ với bản bàn giao; [dto.ts](../src/types/dto.ts), fixtures và snapshot Java còn phục vụ các luồng demo. Không lấy mô hình demo làm request cho API thật hoặc dùng MSSV/mã lớp thay ID. Không đoán ID từ tên hiển thị.

Chạy từ thư mục gốc frontend:

```powershell
npm.cmd test
npm.cmd run build
```

Build đã bao gồm TypeScript strict. Nếu cần kiểm tra riêng, chạy `npm.cmd run typecheck`. Kiểm thử HTTP thật theo [ma trận nghiệm thu](./ACCEPTANCE-MATRIX.md); unit test, render tĩnh và snapshot không thay thế việc này.

## Bố cục và popup

Ưu tiên mở popup cho bảng chi tiết hoặc biểu mẫu thao tác khi đặt chúng trên trang chính khiến người dùng phải cuộn qua nhiều nội dung. Giữ bộ lọc và thông tin tổng quan trên trang chính để người dùng xem nhanh và chọn thao tác. Với nội dung dài, giới hạn chiều cao popup theo màn hình, cuộn phần thân và giữ nút đóng dễ tiếp cận. Tái sử dụng `PortalDialog` cho các popup dạng này để hỗ trợ đóng bằng Escape và trả tiêu điểm về nút đã mở popup.

Nhãn và thông báo khi người dùng xóa dữ liệu dùng từ “Xóa”.

## Thông báo thao tác

Dùng `useUI().notify(message)` cho thành công, tự tắt sau 2,5 giây; `notifyError(message)` cho lỗi, giữ đến khi đóng hoặc thao tác tiếp theo. Tiện ích ngoài React dùng [announce](../src/utils/notifications.ts). Lỗi form giữ nội dung tại form. Không báo thành công trước khi request hoàn tất. Xuất tệp chỉ xác nhận đã tạo tệp/bắt đầu tải, không khẳng định đã lưu trên máy người dùng.

## Quản lý tài liệu

Mô tả REST và DTO tại hai file nguồn chuẩn; tài liệu hướng dẫn dẫn liên kết đến chúng. Khi cập nhật contract, kiểm tra caller, payload, enum, null, mã lỗi, phần API chưa có và phạm vi kiểm thử. Không sửa snapshot lịch sử để làm cho kiểm thử khớp một backend khác.
