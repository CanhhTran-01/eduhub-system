# Mức độ sẵn sàng của frontend

[API_SPECIFICATION.md](./API_SPECIFICATION.md) và [fe-api-contract.ts](./fe-api-contract.ts) là contract hiện hành. [LIVE_API_COVERAGE.md](./LIVE_API_COVERAGE.md) mô tả các caller trong mã nguồn; [API-AUDIT.md](./API-AUDIT.md) ghi sai lệch cần sửa.

Nhánh API đã được bật qua VITE_AUTH_MODE và có màn hình cho xác thực/refresh, tài khoản, hồ sơ, danh mục, nhập học, học vụ, đăng ký, điểm, lịch, quản trị tri thức, tham số hệ thống và trợ lý SSE/What-If. Các đường dẫn hiện hành đều có biểu diễn trong lớp client hoặc caller chuyên biệt. Có URL chưa đủ chứng minh payload, trạng thái nút, quyền và kết quả đồng bộ đúng contract.

## Phần cần xử lý trước nghiệm thu

Ưu tiên các form sinh viên, phòng và học phần đang dùng trường ghi theo contract cũ; điều kiện sửa/xóa applicant; dữ liệu summary/detail tài khoản; contract AI trong mã nguồn và theo dõi email nhập học. Chi tiết và vị trí mã tại [báo cáo rà soát](./API-AUDIT.md).

Backend đã có refresh token; danh mục ngành/khoa/khóa/hệ đào tạo, tạo khóa; roster, điểm quá trình/điểm thi, lịch tuần/lịch chính thức; chat SSE, lịch sử, What-If và quản trị nguồn. Không tiếp tục đánh dấu các nhóm này là “chờ controller”.

Các tính năng chưa có REST được liệt kê tại [mục 10 của đặc tả](./API_SPECIFICATION.md#10-hướng-dẫn-fe-và-phần-chưa-có-rest): chuyển lớp/ngành và thay trạng thái SV, các CRUD danh mục còn thiếu, sửa/xóa khóa, xóa GV, khóa/mở kỳ, khôi phục bản ghi, phân công thủ công riêng và tư vấn tốt nghiệp AI. Khả năng phân tích GPA/tiên quyết/điểm thi không đồng nghĩa có API tư vấn tốt nghiệp hoàn chỉnh.

## Kiểm chứng

- `npm test` kiểm tra snapshot lịch sử, logic demo, HTTP giả lập, SSE framing và một số hành vi contract.
- `npm run build` kiểm tra TypeScript và tạo production bundle; cảnh báo kích thước bundle là vấn đề hiệu năng cần theo dõi.
- Trình duyệt có thể xác minh bố cục/điều hướng và các trường hợp response giả lập, nhưng không chứng minh API thật.
- Chưa nghiệm thu HTTP toàn luồng với backend/database/email/model thật. Backend localhost:8080 đã phản hồi ở lần kiểm tra tiếp theo; GET students không Bearer trả 401/4000 đúng envelope. Chưa có phiên tài khoản thật để kiểm tra nghiệp vụ.

Không suy ra việc chống cạnh tranh, rollback database, gửi email hoặc phân quyền toàn hệ thống từ unit test. Điều kiện triển khai production và CORS nằm tại [hướng dẫn cấu hình](./FE_API_INTEGRATION.md); kịch bản nghiệm thu nằm tại [ACCEPTANCE-MATRIX.md](./ACCEPTANCE-MATRIX.md).
