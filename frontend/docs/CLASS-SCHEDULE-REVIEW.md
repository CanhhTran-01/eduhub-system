# Lớp học phần và thời khóa biểu

Nguồn nghiệp vụ là [mục 7 của đặc tả](./API_SPECIFICATION.md#7-lớp-học-phần) và các kiểu Scheduling trong [fe-api-contract.ts](./fe-api-contract.ts). Bản mô phỏng cục bộ không quy định hành vi backend.

| Luồng | Frontend và contract |
|---|---|
| Tra cứu, xem chi tiết, đổi sức chứa, hủy lớp | [ListPage.tsx](../src/pages/live/ListPage.tsx), [catalog.ts](../src/pages/live/catalog.ts), [ActionForm.tsx](../src/pages/live/ActionForm.tsx) |
| Mở lớp theo lô, xem nhu cầu | [Opening.tsx](../src/pages/live/Opening.tsx); lấy defaultCapacity/maximumCapacity từ API cấu hình, môn ACTIVE và kỳ hợp lệ |
| Tạo/xem/dừng/áp dụng phương án | [TimetablePlanning.tsx](../src/pages/live/TimetablePlanning.tsx); poll trạng thái, áp dụng bằng expectedRevision |
| Công bố/thu hồi toàn kỳ | Cùng màn xếp lịch; gửi selectAll để backend kiểm tra toàn tập |
| Lịch tuần SV/GV/học vụ | [WeeklyPage.tsx](../src/pages/live/WeeklyPage.tsx), đọc nguồn theo tài khoản hoặc toàn kỳ |
| Lịch chính thức toàn kỳ | [SemesterSummaries.tsx](../src/pages/live/SemesterSummaries.tsx) |
| Roster và xuất Excel | [TeachingPage.tsx](../src/pages/live/TeachingPage.tsx); quyền và phân công do server kiểm tra |

Mở lớp gửi subjects/classes/maxCapacity, không kèm giảng viên, phòng hoặc lịch. Sức chứa không cố định 80 trong FE. Việc tạo lớp thành công chưa tạo lịch; phương án nháp cũng chưa thay lịch chính thức.

Solver phân công tự động từ môn có thể dạy, phòng và tổng tiết. Chỉ tạo/áp dụng trước registrationStart và khi tập lớp đáp ứng điều kiện server. Bốn ca/giờ, hai đợt, khoảng nghỉ và các giới hạn được mô tả trong đặc tả; không dùng quy tắc xếp lịch thủ công của demo thay cho solver. Áp dụng kiểm tra lại revision và toàn đầu vào; giữ lịch cũ khi phương án lỗi hoặc chưa được áp dụng.

ModuleClassStatus có UNSCHEDULED/SCHEDULED/OPEN/CLOSED/COMPLETED/CANCELLED. COMPLETED chỉ kết thúc lịch giảng dạy, khác Enrollment.COMPLETED là đạt học phần. Hiện bộ lọc quản lý lớp trong FE chưa liệt kê CLOSED/COMPLETED; xem [API-AUDIT.md](./API-AUDIT.md).

Công bố SCHEDULED → OPEN không mở đăng ký sớm hơn ngày của kỳ. Thu hồi chỉ khi không còn đăng ký hiệu lực và server cho phép. Không có endpoint sửa lịch thủ công riêng sau công bố, restore lớp hoặc khóa/mở kỳ. API lịch thật đã trả schedules; không còn giả định schedules luôn rỗng.

Lịch tuần nhận weekStartDate là thứ Hai, phải giao khoảng ngày kỳ. Lịch lặp cũ có thể có Chủ nhật; không suy rằng cùng thứ/ca luôn trùng nếu khác ngày/đợt. Giờ HH:mm giữ giờ Việt Nam. API trả dữ liệu chính thức, không phải phương án nháp.

Kiểm chứng cần gồm mở lớp → xếp lịch → áp dụng → công bố → đăng ký/hủy → lịch của SV/GV/học vụ khớp nhau, cùng các trường hợp revision cũ, lịch ngoài kỳ, phòng không đủ và sai phân công. [Ma trận nghiệm thu](./ACCEPTANCE-MATRIX.md) phân biệt việc này với test demo/snapshot.
