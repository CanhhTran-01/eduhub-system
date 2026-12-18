# API transport

Nguồn chuẩn là [đặc tả REST](../../../docs/API_SPECIFICATION.md) và [contract TypeScript](../../../docs/fe-api-contract.ts). [Hướng dẫn cấu hình](../../../docs/FE_API_INTEGRATION.md), [caller đang có](../../../docs/LIVE_API_COVERAGE.md) và [sai lệch cần sửa](../../../docs/API-AUDIT.md) mô tả trạng thái hiện hành.

[httpClient.ts](./httpClient.ts) xử lý ApiResponse, ApiError, Bearer, 204, multipart, Excel, tải tệp và SSE. VITE_API_BASE_URL là origin BE hoặc prefix proxy; các URL đã gồm /api/v1.

[AuthContext.tsx](../../context/AuthContext.tsx) điều phối login/logout/đổi mật khẩu và refresh một lần tại một thời điểm. [client.ts](../../pages/live/client.ts) gọi ENDPOINTS qua withAccessToken; [advisorClient.ts](./advisorClient.ts) phục vụ SSE/status/cancel/What-If và lịch sử. Không tự fallback về mock.

[apiContract.ts](./apiContract.ts) và [eduApi.ts](./eduApi.ts) còn phần contract cũ; không dùng các type demo hoặc hằng POST /ai/chat làm căn cứ backend hỗ trợ. Các form phải gửi đúng whitelist của bản bàn giao mới.
