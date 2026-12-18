# Tích hợp API frontend

Nguồn chuẩn là [API_SPECIFICATION.md](./API_SPECIFICATION.md) cho HTTP và nghiệp vụ, cùng [fe-api-contract.ts](./fe-api-contract.ts) cho kiểu dữ liệu và URL. Khi tài liệu cũ hoặc mô hình demo khác hai file này, dùng contract hiện hành và ghi nhận phần frontend cần sửa.

| Nội dung | Tài liệu |
|---|---|
| Cấu hình môi trường, HTTP, token và upload | [FE_API_INTEGRATION.md](./FE_API_INTEGRATION.md) |
| Màn hình và lời gọi API đang có | [LIVE_API_COVERAGE.md](./LIVE_API_COVERAGE.md) |
| Sai lệch frontend cần xử lý | [API-AUDIT.md](./API-AUDIT.md) |
| Mức độ sẵn sàng và giới hạn kiểm chứng | [API-READINESS.md](./API-READINESS.md) |
| Các luồng phải nghiệm thu với backend | [ACCEPTANCE-MATRIX.md](./ACCEPTANCE-MATRIX.md) |
| Kiểu dữ liệu và snapshot lịch sử | [DTO-INTEGRATION.md](./DTO-INTEGRATION.md) |
| Lớp học phần, xếp lịch và công bố | [CLASS-SCHEDULE-REVIEW.md](./CLASS-SCHEDULE-REVIEW.md) |
| Quy trình phát triển | [DEVELOPMENT.md](./DEVELOPMENT.md) |

Các bản JSON trong thư mục này là snapshot lịch sử phục vụ hồi quy demo. Chúng không mô tả API hiện hành; giữ nguyên SHA và nội dung gốc để kiểm thử còn có ý nghĩa. Không dùng số endpoint hoặc kết quả snapshot cũ để kết luận backend đã được nghiệm thu.
