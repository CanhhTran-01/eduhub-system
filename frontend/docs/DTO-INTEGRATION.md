# Contract và dữ liệu kiểm thử

[fe-api-contract.ts](./fe-api-contract.ts) là nguồn chuẩn về request/query/response/URL của API hiện hành; [API_SPECIFICATION.md](./API_SPECIFICATION.md) giải thích method, validation, quyền và nghiệp vụ.

Trong mã chạy, [apiContract.ts](../src/services/api/apiContract.ts) hiện còn thiếu các kiểu SSE/What-If và payload AI mới; [backendContract.ts](../src/services/api/backendContract.ts) còn khai báo chat JSON cũ. Danh sách lỗi cần xử lý nằm tại [API-AUDIT.md](./API-AUDIT.md). Không coi việc TypeScript hiện tại biên dịch thành công là bằng chứng bản contract này đã được đồng bộ.

| Snapshot | Mục đích |
|---|---|
| [backend-contract.json](./backend-contract.json) | Bản đối chiếu Java cũ tại SHA được giữ trong file; chỉ tra cứu lịch sử |
| [develop-contract.json](./develop-contract.json) | Baseline cho [dto-snapshot.ts](../tests/dto-snapshot.ts) và các DTO demo |
| [scheduling-contract.json](./scheduling-contract.json) | Bản đối chiếu Scheduling lịch sử; bộ test hiện tại không đọc trực tiếp file này |

Snapshot giữ nguyên SHA và mã Java gốc, có metadata chỉ rõ đây là dữ liệu lịch sử. Các field như `isLast` trong Java, `AiIntent`, `lockedGrade`, request phòng hoặc mã học phần cũ không thay thế contract JSON hiện hành. Một số kiểm thử có quy tắc tương thích riêng cho boolean Jackson và citation.

Khi ghép API, kiểm tra cả kiểu/null, trường được phép ghi, field vắng mặt khác null, response void không có data, tên JSON `firstLogin`/`isLocked`/`last`, quyền và việc tải lại sau mutation. Không gửi nguyên view model hoặc dữ liệu fixtures lên backend.
