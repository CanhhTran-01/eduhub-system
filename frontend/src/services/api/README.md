# API transport

Nguồn chuẩn là [đặc tả REST](../../../docs/API_SPECIFICATION.md) và [contract TypeScript](../../../docs/fe-api-contract.ts). [Hướng dẫn tích hợp](../../../docs/API-INTEGRATION.md) tập trung cấu hình, các màn gọi API và checklist nghiệm thu.

[httpClient.ts](./httpClient.ts) xử lý ApiResponse, ApiError, Bearer, 204, multipart, Excel, tải tệp và SSE. VITE_API_BASE_URL là origin BE hoặc prefix proxy; các URL đã gồm /api/v1.

[AuthContext.tsx](../../context/AuthContext.tsx) điều phối login/logout/đổi mật khẩu và refresh một lần tại một thời điểm. [client.ts](../../pages/live/client.ts) gọi ENDPOINTS qua withAccessToken; [advisorClient.ts](./advisorClient.ts) phục vụ SSE/status/cancel/What-If và lịch sử. Không tự fallback về mock.

[apiContract.ts](./apiContract.ts) xuất lại bảng URL từ contract chuẩn. Khi tích hợp form mới, lấy kiểu request/response từ contract chuẩn và chỉ gửi các trường được đặc tả cho thao tác.
