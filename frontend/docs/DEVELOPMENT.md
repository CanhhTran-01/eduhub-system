# Hướng dẫn phát triển

Dùng [đặc tả REST](./API_SPECIFICATION.md) và [contract TypeScript](./fe-api-contract.ts) khi chỉnh API. [apiContract.ts](../src/services/api/apiContract.ts) xuất lại bảng URL chuẩn. [dto.ts](../src/types/dto.ts) và dữ liệu mô phỏng phục vụ luồng demo. Khi viết form, lấy ID từ response và dùng đúng kiểu request của API. Xem [hướng dẫn tích hợp](./API-INTEGRATION.md) để tìm cấu hình và caller theo màn hình.

## Bố cục và popup

Ưu tiên mở popup cho bảng chi tiết hoặc biểu mẫu thao tác khi đặt chúng trên trang chính khiến người dùng phải cuộn qua nhiều nội dung. Giữ bộ lọc và thông tin tổng quan trên trang chính để người dùng xem nhanh và chọn thao tác. Với nội dung dài, giới hạn chiều cao popup theo màn hình, cuộn phần thân và giữ nút đóng dễ tiếp cận. Tái sử dụng `PortalDialog` cho các popup dạng này để hỗ trợ đóng bằng Escape và trả tiêu điểm về nút đã mở popup.

Nhãn và thông báo khi người dùng xóa dữ liệu dùng từ “Xóa”.

## Thông báo thao tác

[UIContext](../src/context/UIContext.tsx) cung cấp `notify` và `notifyError` cho React. Mã ngoài React dùng [announce](../src/utils/notifications.ts). Dùng [chuẩn thông báo và log](./fe-notification-and-console-standardization.md) khi sửa phản hồi thao tác, lỗi field và kết quả tải tệp.

## Kiểm thử

Chạy từ thư mục `frontend`:

```powershell
npm.cmd test
npm.cmd run build
```

`npm test` kiểm tra demo, HTTP/SSE giả lập, URL và method đã khai báo trong đặc tả REST. [dto-snapshot.ts](../tests/dto-snapshot.ts) dùng [snapshot Java lịch sử](../tests/develop-contract.json) làm fixture hồi quy. Giữ SHA và nội dung gốc của fixture để các kiểm tra DTO demo còn ý nghĩa. DTO và kiểu enum của API hiện tại theo contract chuẩn.

`npm run build` kiểm tra TypeScript và tạo bundle. Dùng `npm.cmd run typecheck` khi cần chạy riêng TypeScript. [Checklist nghiệm thu](./API-INTEGRATION.md#nghiệm-thu-với-backend-thật) dành cho HTTP thật và kết quả nghiệp vụ.

## Quản lý tài liệu

Khi contract đổi, đối chiếu caller, payload, enum, giá trị vắng mặt và `null`, mã lỗi và phạm vi kiểm thử. Ghi hành vi API tại hai tệp contract và dẫn liên kết từ hướng dẫn.
