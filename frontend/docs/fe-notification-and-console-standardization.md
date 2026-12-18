# Yêu cầu chuẩn hóa thông báo và log console trên FE EduHub

## 1. Mục tiêu, phạm vi và nguồn đối chiếu

Chuẩn hóa **toàn bộ phản hồi của các luồng đang có trên giao diện FE**: thành công, thông tin, cảnh báo, đang xử lý, kết quả một phần, bị từ chối, hủy và lỗi. Mọi thông báo thao tác phải đi qua **một hệ thống toast dùng chung, tại góc trên bên phải**, theo hướng thẻ thông báo gọn, ít gây gián đoạn như Claude web trước đây. Đồng thời chuẩn hóa log console để chẩn đoán đúng nguyên nhân, đúng mức độ và không lộ dữ liệu nhạy cảm.

Đây là **yêu cầu triển khai FE**, không phải mô tả tính năng đã hoàn thành. Chỉ việc tạo tài liệu này không thay đổi hành vi ứng dụng.

Nguồn tích hợp duy nhất:

- [API_SPECIFICATION.md](../docs/fe-contract/API_SPECIFICATION.md): hành vi, validation, mã lỗi, xác thực và giới hạn nghiệp vụ.
- [fe-api-contract.ts](../docs/fe-contract/fe-api-contract.ts): kiểu dữ liệu và URL.

Checkout dùng để viết tài liệu chưa có thư mục `samples/edu-hub-fe/`, nên chưa kiểm kê được component, thư viện toast, lời gọi console hoặc nhánh giao diện thực tế. Các bảng bên dưới bao phủ nhóm luồng trong contract; khi triển khai phải đối chiếu thêm **mọi luồng thực sự tồn tại trong FE**, kể cả thao tác chỉ chạy ở trình duyệt. Không coi danh sách này là bằng chứng FE đã có đầy đủ các chức năng đó.

Phạm vi thay đổi là cách phân loại, diễn đạt, hiển thị và ghi log. Giữ nguyên nghiệp vụ, URL, payload, xác thực, phân quyền và dữ liệu. Không sửa BE, tự thêm API, giả lập thao tác thành công hoặc mở rộng các tính năng chưa được cung cấp. Nếu contract chưa đủ để xác định nguyên nhân, ghi rõ giới hạn tại nhánh liên quan và tiếp tục phần không phụ thuộc.

## 2. Một nơi hiển thị thông báo cho toàn ứng dụng

### 2.1. Tổ chức hiển thị

- Mount đúng một vùng toast ở cấp gốc ứng dụng, hoạt động trên màn đăng nhập, layout có đăng nhập, trang con, modal và drawer. Không mount lại theo route hoặc theo từng module.
- Mọi thông báo thao tác dùng cùng API thông báo. Chuyển các thông báo rải rác bằng `alert`, snackbar, banner thành công/lỗi, thông báo dưới nút và các hệ toast riêng về vùng chung này.
- Không gọi thư viện toast trực tiếp từ từng service/API client hoặc tự dựng thẻ thông báo trong từng màn. Tái sử dụng thư viện hiện có nếu đáp ứng yêu cầu; gom quy tắc chung trước khi cân nhắc dependency mới.
- Toast là phản hồi bổ sung. Nút vẫn phản ánh trạng thái đang gửi/không khả dụng; bảng vẫn phản ánh dữ liệu đã tải và kết quả mới nhất. Không dùng toast làm nơi lưu duy nhất của dữ liệu nghiệp vụ.
- Phân biệt toast trên giao diện với email nhập học, email cấp tài khoản và email reset mật khẩu. Chuẩn hóa toast không thay đổi cơ chế gửi email hoặc tạo thêm hệ thống thông báo đẩy.

### 2.2. Ranh giới giữa thông báo, dữ liệu và xác nhận

| Nội dung | Cách xử lý |
|---|---|
| Kết quả thao tác, cảnh báo nghiệp vụ, lỗi tải, lỗi lưu, thông tin tiến trình đáng chú ý | Hiển thị qua toast chung |
| Lỗi validation tại input | Một toast tóm tắt sau lần submit không hợp lệ; giữ dấu lỗi và mô tả sát field để người dùng sửa đúng chỗ. Không toast theo từng phím gõ, blur hoặc từng field |
| Lỗi Excel, lỗi theo hàng/lớp, danh sách cảnh báo dài | Toast tóm tắt kèm “Xem chi tiết”; giữ đầy đủ nội dung có cấu trúc trong form, bảng kết quả hoặc hộp chi tiết. Không tạo thêm banner báo cùng kết quả |
| Dữ liệu rỗng, điểm chưa nhập, trạng thái lớp, trạng thái email, số liệu tiến trình | Hiển thị đúng tại bảng/thẻ dữ liệu. Nếu cần thông báo sau thao tác chủ động của người dùng thì dùng toast chung; không tự biến chúng thành lỗi |
| `scopeNotice` hoặc cảnh báo phạm vi dữ liệu bắt buộc | Phát toast có thể đọc lại chi tiết, không tự đóng trước khi người dùng có thể xem; gắn với đúng phạm vi dữ liệu. Giữ nhãn phạm vi trong dữ liệu khi cần hiểu kết quả, không tạo hệ banner thông báo riêng |
| Xác nhận thao tác phá hủy hoặc chấp nhận ngoại lệ | Giữ dialog xác nhận có lựa chọn rõ ràng. Toast không thay thế quyết định của người dùng |
| Nội dung chat, bảng phân tích AI, trích dẫn và dấu hiệu tiến trình tool | Là nội dung của chức năng, tiếp tục hiển thị tại vùng làm việc; thông báo vận hành của chức năng vẫn đi qua toast |

Không xóa lỗi field, báo cáo từng dòng hoặc nội dung nghiệp vụ chỉ để đưa mọi thứ vào một câu toast. Yêu cầu tập trung áp dụng cho **thông báo phản hồi**, không làm mất dữ liệu cần đọc/sửa tại chỗ.

## 3. Quy cách toast

### 3.1. Vị trí và hình thức

- Desktop: cố định góc trên bên phải, cách mép trên/phải khoảng 24 px và tính đến safe area. Chiều rộng khoảng 360–400 px, không vượt viewport.
- Mobile: vẫn dùng cùng vùng ở phía trên, cách mép khoảng 16 px, chiều rộng vừa màn hình; không che nút thao tác quan trọng hoặc tạo cuộn ngang.
- Thẻ nền theo theme, viền mảnh, bo góc khoảng 12 px, bóng nhẹ, khoảng cách giữa các thẻ khoảng 8–12 px. Dùng token giao diện hiện có và hỗ trợ theme đang có trong ứng dụng.
- Mỗi thẻ gồm icon trạng thái, tiêu đề ngắn, mô tả khi cần, nút đóng và tối đa một hành động chính có ý nghĩa. Không dùng màu làm dấu hiệu duy nhất.
- Toast nằm trên modal/drawer và không bị cắt bởi `overflow` của trang. Không chiếm focus khi xuất hiện; chỉ nút đóng/hành động nhận focus theo thao tác bàn phím.
- Nội dung render như văn bản an toàn. Không đưa HTML từ response hoặc `Error.message` vào DOM. Không cắt mất nguyên nhân quan trọng; nội dung dài phải mở được chi tiết.

Đây là định hướng hình thức theo yêu cầu “giống Claude web ngày trước”, không phải yêu cầu sao chép chính xác một phiên bản giao diện chưa có ảnh tham chiếu.

### 3.2. Loại, thời gian và khả năng tiếp cận

| Loại | Khi dùng | Hành vi mặc định |
|---|---|---|
| `success` | Đã xác nhận thao tác hoàn tất đúng mục tiêu | Tự đóng sau khoảng 5 giây |
| `info` | Thông tin trung tính, không có thay đổi, hủy theo yêu cầu đã được xác nhận | Tự đóng sau khoảng 5 giây; thông tin bắt buộc cần đọc giữ đến khi đóng |
| `warning` | Thành công kèm lưu ý, kết quả một phần, điều kiện nghiệp vụ chưa đáp ứng | Khoảng 8 giây; giữ đến khi đóng nếu cần quyết định hoặc nội dung quan trọng |
| `error` | Thao tác thất bại, lỗi hạ tầng hoặc không xác định được kết quả thao tác ghi | Giữ đến khi đóng; cung cấp hướng xử lý phù hợp |
| `loading` | Thao tác đang chờ phản hồi hoặc tác vụ nền chưa kết thúc | Không tự đóng theo timer; cập nhật cùng toast khi biết kết quả |

- Với thao tác nhanh, không cần nháy một toast loading trước khi hiện kết quả. Có thể chỉ hiện loading nếu chờ quá khoảng 800 ms; đây là tham số trải nghiệm, không phải timeout nghiệp vụ.
- Dừng timer khi hover, focus nằm trong toast hoặc tab không hiển thị. Tôn trọng thiết lập giảm chuyển động.
- Có nút đóng với tên truy cập rõ nghĩa, dùng được bằng bàn phím. Thông báo thông thường dùng live region lịch sự; lỗi cần chú ý được công bố phù hợp, không đọc lại cùng nội dung sau mỗi lần render.
- Tối đa ba thẻ cùng lúc. Phần còn lại xếp hàng, gom các sự kiện lặp cùng nguyên nhân/phạm vi; không âm thầm bỏ lỗi quan trọng. Toast loading không được chặn việc nhìn thấy lỗi mới.
- Không để toast tồn tại vô hạn do component đã unmount mà không chốt trạng thái. Đóng toast loading chỉ là đóng phần hiển thị, không đồng nghĩa hủy request/tác vụ.

### 3.3. Chống trùng và giữ đúng ngữ cảnh

- Một thao tác có một định danh nội bộ và tối đa một toast kết quả cuối. Loading → kết quả là cập nhật cùng toast, không tạo hai thẻ cho cùng thao tác.
- Khóa chống trùng dựa trên thao tác, đối tượng/phạm vi và nguyên nhân; không chỉ dựa trên câu chữ. Hai thao tác khác nhau trên hai lớp không được vô tình gộp thành một.
- Nhiều request cùng thất bại do một phiên đăng nhập hết hiệu lực chỉ tạo một thông báo phiên và một lần điều hướng.
- Polling không phát toast ở mỗi lần gọi hoặc mỗi phần trăm tiến độ. Thông báo khi bắt đầu theo yêu cầu, chuyển trạng thái đáng chú ý hoặc kết thúc; lỗi poll cùng nguyên nhân được gom, không báo tác vụ đã thất bại chỉ vì không đọc được trạng thái.
- Khi chuyển lớp, kỳ, ngành–khóa, hội thoại hoặc đóng popup: bỏ phản hồi đọc đến muộn của phạm vi cũ. Không hiện “Đã tải/đã lưu” nhầm lên đối tượng đang xem.
- Với thao tác ghi đã gửi, chuyển trang không chứng minh thao tác đã hủy. Nếu kết quả đến sau điều hướng và vẫn cần thông báo, toast phải nêu đúng đối tượng; không sửa dữ liệu của màn mới bằng response cũ.
- Giữ thông báo kết quả cần thiết qua điều hướng như đổi mật khẩu → đăng nhập. Gỡ toast đang tải hoặc cảnh báo chỉ có nghĩa ở phạm vi cũ; không phát lại kết quả đã thông báo chỉ vì component remount.

## 4. Chuẩn hóa kết quả trước khi tạo câu thông báo

### 4.1. Phân biệt các trạng thái

Mỗi luồng phải phân biệt được: chưa thao tác, đang kiểm tra/tải, đang gửi, đã được tiếp nhận nhưng còn xử lý, thành công, thành công kèm cảnh báo, thành công một phần, bị từ chối theo nghiệp vụ, lỗi kỹ thuật, hủy đã xác nhận và chưa xác định được kết quả.

Không gộp các trạng thái trên vào một boolean `hasError`, một mảng mặc định `[]` hoặc một câu “Có lỗi xảy ra”. Đặc biệt:

- Chỉ kết luận không có dữ liệu khi request tương ứng thành công và dữ liệu thực sự rỗng. Chưa tải, đang tải và tải lỗi không phải dữ liệu rỗng.
- `HTTP 200` không bảo đảm toàn bộ dòng đã thành công hoặc email đã gửi. Đọc `success`, payload nghiệp vụ, bộ đếm, `warnings` và trạng thái tương ứng.
- `HTTP 201` xác nhận tạo mới theo contract; `HTTP 202` chỉ xác nhận tiếp nhận, chưa khẳng định tác vụ hoàn tất.
- Điểm `0`, mục tiêu GPA `0`, `null` và field không có mặt mang ý nghĩa khác nhau. Không dùng kiểm tra truthy để tạo nội dung.
- Thành công của thao tác ghi và thành công của lần tải lại sau đó là hai kết quả. Nếu đã lưu nhưng reload lỗi, thông báo “Đã lưu thay đổi, nhưng chưa tải lại được dữ liệu mới”; không báo “Lưu thất bại” rồi cho gửi lại.
- Mất phản hồi, timeout hoặc abort sau khi đã gửi request ghi có thể khiến kết quả chưa xác định. Dùng “Chưa xác định được kết quả {thao tác}. Hãy tải lại/kiểm tra trạng thái trước khi thực hiện lại.” Không khẳng định “Chưa lưu gì” nếu contract và response không chứng minh điều đó.

### 4.2. Căn cứ chọn nguyên nhân

Ưu tiên căn cứ theo từng loại kết quả:

1. Response nghiệp vụ hoặc trạng thái tác vụ từ API đúng phạm vi: `success`, `state`, bộ đếm, cờ khả dụng, trạng thái gửi, trạng thái khóa.
2. Với response lỗi: **endpoint/thao tác + HTTP status + mã nghiệp vụ + `errors` có cấu trúc**. HTTP status và mã nghiệp vụ là hai trường khác nhau.
3. Kiểm tra FE có đủ dữ liệu làm căn cứ: loại tệp, dung lượng, field bắt buộc hoặc điều kiện được contract công bố. Chỉ dùng để hỗ trợ trước khi gửi; server vẫn quyết định tại lúc xử lý.
4. Fallback an toàn khi không đủ căn cứ: nêu thao tác và giới hạn đang biết, không tự suy nguyên nhân.

Không so sánh `message === "Success"`, không dùng `message.includes(...)`, không suy nghiệp vụ chỉ từ `status >= 400`, nút disabled, độ dài danh sách đã lọc hoặc một giá trị state cũ. Không tự đặt field API như `canUploadScores` khi contract chưa có.

Một mã có thể bao phủ nhiều nguyên nhân. Ví dụ `4402` gồm chưa tới ngày đăng ký, hết thời gian và kỳ khóa; `4001` còn có quy tắc chống tự khóa admin cuối cùng. Chỉ dùng câu chi tiết khi endpoint và dữ liệu đủ xác định; nếu chưa đủ, giữ câu tổng quát đúng phạm vi và chi tiết nghiệp vụ an toàn đã được contract công bố, không bịa một nguyên nhân cụ thể.

`message`/`errors[].message` của lỗi nghiệp vụ đã xác định có thể bổ sung chi tiết và được render như text. Mã lạ, lỗi proxy/HTML, exception, lỗi parse hoặc response hạ tầng phải dùng fallback đã chuẩn hóa; không đưa nguyên response lên toast.

### 4.3. Một nơi chịu trách nhiệm cho mỗi kết quả

Luồng xử lý chung:

```text
Thao tác trên giao diện
  → gọi API / chạy thao tác cục bộ
  → chuẩn hóa response hoặc failure
  → xác định kết quả nghiệp vụ trong đúng ngữ cảnh
  → chọn nội dung và mức thông báo
  → cập nhật một toast qua nơi điều phối chung
  → ghi một log phù hợp nếu cần chẩn đoán
```

- API client chuẩn hóa HTTP, JSON, blob, lỗi kết nối và xác thực; không tự phát toast lỗi rồi ném tiếp cho trang phát lần nữa.
- Nơi điều phối thao tác biết mục tiêu nghiệp vụ và quyết định kết quả. Danh mục câu thông báo, nơi render toast và logger dùng chung; không rải bản sao câu chữ vào nhiều component.
- Luồng phiên đăng nhập có nơi xử lý tập trung. Nhánh này phát thông báo phiên rồi đánh dấu kết quả đã xử lý để các request phụ không thông báo lặp.
- Error boundary/runtime error cũng đi qua cùng cơ chế báo lỗi nếu ứng dụng còn render được vùng toast. Khi ứng dụng không thể render, giữ fallback phục hồi tối thiểu có nút tải lại; không dựng thêm một hệ toast cạnh tranh.
- Tên thành phần triển khai phải thể hiện trách nhiệm, chẳng hạn `normalizeApiFailure`, `resolveOperationNotification`, `notifyOperationOutcome`, `logOperationFailure`. Đây là gợi ý trách nhiệm, không yêu cầu tạo một file/class cho từng hàm.

## 5. Quy tắc viết nội dung

Một thông báo phải trả lời được: **thao tác nào, trên đối tượng nào, kết quả gì, nguyên nhân đã biết là gì, người dùng có thể làm gì tiếp**. Chỉ đưa thông tin có căn cứ; không bắt buộc kéo dài câu khi tiêu đề đã đủ rõ.

- Viết tiếng Việt có dấu, nhất quán “lớp học phần”, “lượt học”, “điểm quá trình”, “điểm thi học phần”, “phương án”, “hồ sơ”. Dùng “nhập điểm từ tệp” thay cho “upload” khi cần diễn đạt kết quả nghiệp vụ.
- Tiêu đề nêu kết quả: “Đã cập nhật điểm quá trình”, “Chưa thể nhập điểm”, “Chưa xác định được kết quả lưu”. Mô tả nêu nguyên nhân và bước tiếp theo nếu có.
- Tránh “Thành công”, “Lỗi”, “Không được”, “Không có dữ liệu”, “Upload thất bại” đứng riêng khi chưa nói rõ đối tượng hoặc công đoạn.
- Không đổi lỗi quyền thành lỗi phiên; lỗi mạng thành sai mật khẩu; dữ liệu thiếu thành số 0; tác vụ chưa tìm được phương án thành chắc chắn vô nghiệm.
- Không khẳng định “Đã gửi email” cho trạng thái chờ/bỏ qua/lỗi; không khẳng định người nhận đã đọc chỉ vì hệ thống ghi `SENT`.
- Không đề xuất nút “Thử lại”, “Gửi lại email”, “Mở khóa”, “Gia hạn” khi hành động đó không có trong contract hoặc có thể lặp thao tác ghi chưa rõ kết quả.
- Nội dung mặc định lấy từ danh mục thông báo tập trung, có tham số ngữ cảnh an toàn. Không đưa mật khẩu, token, CCCD, điểm chi tiết hoặc nội dung email vào toast.
- Chi tiết lỗi nhập điểm có thể hiển thị tại bảng/hộp chi tiết được phép xem; không đưa nguyên bảng điểm hoặc toàn bộ tệp vào toast/log.

### 5.1. Trường hợp trọng tâm: không cho nhập điểm từ tệp

**Không dùng chung một lý do “Lớp không có sinh viên nên không thể upload điểm” cho mọi nhánh bị chặn.**

Theo contract hiện tại, nhập điểm quá trình cho phép lớp `CLOSED` hoặc `COMPLETED` và chỉ lấy lượt học `REGISTERED`. `CLOSED` nghĩa đóng đăng ký/chốt danh sách; **không phải trạng thái cấm nhập điểm**. `ModuleClass.COMPLETED` cũng không có nghĩa sinh viên đã đạt môn. Khóa điểm thuộc từng lượt học, khác trạng thái lớp và cờ khóa kỳ.

Ví dụ “lớp đã đóng nên không được upload” phải được kiểm tra lại theo **đúng hành động và quy tắc thật**. Nếu một luồng khác thực sự cấm thao tác do đã đóng thì nói đúng điều đó; không áp quy tắc giả định này cho nhập điểm hiện tại.

| Tình huống đã xác định | Thông báo phù hợp | Điều cần tránh |
|---|---|---|
| Chưa chọn lớp | `info`: “Hãy chọn lớp học phần trước khi nhập điểm.” | Kết luận lớp rỗng |
| Đang tải bảng nhập điểm | Loading theo quy tắc chung: “Đang tải danh sách nhập điểm của lớp {mã lớp}…” | Kiểm tra mảng mặc định rỗng để báo không có sinh viên |
| Request bảng nhập điểm thất bại | `error`: “Không tải được danh sách nhập điểm. Hãy thử tải lại.”; ưu tiên nguyên nhân xác thực/quyền nếu API đã xác định | Đổi lỗi tải thành không có sinh viên |
| Sai giai đoạn lớp, API trả `409/4503` | `warning`: “Trạng thái hiện tại của lớp không cho phép nhập điểm.”; mô tả theo luồng điểm quá trình/điểm thi đang thực hiện | Nói không có sinh viên, hoặc chặn chỉ vì `CLOSED` |
| GET điểm quá trình thành công, đúng phạm vi, `students=[]` | `info` khi cần phản hồi thao tác: “Không có lượt học đang đăng ký đủ điều kiện nhập điểm quá trình trong lớp này.” | Khẳng định lớp chưa từng có sinh viên; roster lịch sử có thể vẫn có người đã hoàn tất |
| Không có quyền hoặc không đúng phân công ở API nhập điểm quá trình, `403/4001` | `warning`: “Bạn không được phép nhập điểm quá trình cho lớp này.” | Gán thành hết phiên, lớp đóng hoặc danh sách rỗng |
| Lượt học đã khóa điểm, `400/4501` | `warning`: “Lượt học đã khóa điểm nên không thể điều chỉnh.”; nếu là lô, nói rõ cả lô bị từ chối theo contract | Dùng “lớp đã đóng”; tự suy có API mở khóa |
| Nhập điểm thi nhưng thiếu điểm quá trình, `4502` kèm lỗi `processScore` | `warning`: “Chưa có điểm quá trình để nhập điểm thi cho lượt học này.” | Nói điểm thi sai định dạng hoặc tự gán điểm quá trình bằng 0 |
| Tệp sai cấu trúc, khác lớp/kỳ, sai MSSV hoặc điểm không hợp lệ | `warning`: “Tệp điểm {loại điểm} có dữ liệu không hợp lệ. Chưa lưu thay đổi nào từ tệp này.”; mở chi tiết lỗi | Chỉ nói “Upload lỗi”; báo đã lưu một phần khi API từ chối cả lô |
| Danh sách tìm điểm thi rỗng sau lọc/phân trang | Empty state đúng phạm vi; khi tìm kiếm chủ động có thể `info`: “Không có lượt học phù hợp với bộ lọc hiện tại.” | Suy toàn bộ lớp không có sinh viên hoặc toàn bộ lượt học đều đã khóa |
| Đủ điều kiện và API nhập thành công | `success`: “Đã cập nhật điểm {loại điểm} cho lớp {mã lớp}.”; chỉ thêm số lượng nếu response đủ xác định | Tự lấy tổng sĩ số làm số người đã được cập nhật |

Nếu có nhiều điều kiện chặn cùng lúc: nêu điều kiện API đã trả hoặc điều kiện chắc chắn từ dữ liệu đang kiểm tra; chỉ bổ sung nguyên nhân khác khi đã được xác nhận. Lỗi sai trạng thái xảy ra trước khi tải roster không cho phép suy tiếp “không có sinh viên”.

## 6. Ma trận áp dụng cho các nhóm luồng

Các câu dưới đây là mẫu để thống nhất ngữ nghĩa, không thay thế chi tiết contract. Khi một màn có thêm thao tác cục bộ như sao chép, kiểm tra tệp, đóng bản nháp hoặc điều hướng sau lưu, áp dụng cùng quy tắc; chỉ thông báo thành công sau khi thao tác thực sự thành công.

### 6.1. Xác thực, tài khoản và hồ sơ

| Luồng / kết quả | Yêu cầu thông báo |
|---|---|
| Đăng nhập thông thường | Phản hồi thành công nếu luồng đang có thông báo, không thông báo lặp sau điều hướng. `401/4003`: “Tên đăng nhập hoặc mật khẩu không đúng”; không coi là access token hết hạn |
| Đăng nhập cần đổi mật khẩu | `info`: “Bạn cần đổi mật khẩu trước khi sử dụng hệ thống.”; không báo đã vào được các chức năng nghiệp vụ |
| Tài khoản bị khóa, `4004` | Nói tài khoản hiện không thể đăng nhập theo chi tiết được cung cấp; không tự hứa “15 phút nữa” hoặc gán khóa tạm khi response không phân biệt |
| Bearer hết hạn / refresh | Xử lý theo luồng refresh ở mục 2 của API specification, chỉ một refresh đang chạy; thành công tiếp tục thao tác, không tạo toast hết phiên. Khi buộc đăng nhập lại, chỉ một toast cho cả nhóm request. Không tự retry refresh token đã dùng khi mất phản hồi |
| JWT chỉ đổi mật khẩu, `4006` | Hướng tới đổi mật khẩu/đăng xuất; không báo thiếu role chung hoặc cố refresh để nâng quyền |
| Đổi mật khẩu thành công | `success`: “Đã đổi mật khẩu. Vui lòng đăng nhập lại.”; giữ toast qua điều hướng. Lỗi policy giữ errors theo field |
| Đăng xuất | Chỉ nói server đã đăng xuất/thu hồi phiên sau response xác nhận. Nếu FE chỉ xóa token cục bộ do request lỗi: “Đã xóa thông tin đăng nhập trên thiết bị này; chưa xác nhận được việc thu hồi phiên trên máy chủ.” |
| Khóa / mở khóa tài khoản | Nêu đúng tài khoản và thao tác. Mở khóa không phục hồi phiên cũ; `DISABLED` không phải trạng thái có thể kích hoạt bằng unlock |
| Không thể tự khóa admin cuối cùng | Giữ đúng lý do bảo vệ tài khoản quản trị, không đổi `4001` ở nhánh này thành “Bạn không có quyền truy cập” |
| Reset mật khẩu | Thành công nói đã đặt lại và đã thực hiện bước gửi email theo response, không hiển thị mật khẩu. `4007`: thiếu email; `4008`: gửi email lỗi và reset bị rollback. Không đánh đồng với tạo hồ sơ rồi gửi mail lỗi sau commit |
| Tạo sinh viên / giảng viên | Đọc cả hồ sơ, `warnings`, `notificationStatus`, `notificationError`. `FAILED`/`SKIPPED` của email: một toast cảnh báo “Đã tạo hồ sơ, nhưng email cấp tài khoản chưa được gửi…” với đúng lý do đã xác định; không báo tạo thất bại hoặc cho POST tạo lại |
| Cập nhật hồ sơ quản trị / hồ sơ cá nhân / mục tiêu GPA | Thông báo đúng trường/ngữ cảnh được lưu. Không diễn đạt xóa mục tiêu như đã đặt GPA bằng 0; giữ phân biệt field vắng mặt, `null` và giá trị theo từng API |
| Sửa hồ sơ bị từ chối do field cấm, trùng CCCD/email hoặc phạm vi dữ liệu | Giữ form và lỗi field; toast tóm tắt đúng nguyên nhân. Không báo toàn bộ hồ sơ đã mất hoặc tự chuyển sang API khác để vượt điều kiện |

### 6.2. Nhập học, phân lớp và tiến trình email

| Luồng / kết quả | Yêu cầu thông báo |
|---|---|
| Tra phương án theo ngành–khóa, `plan=null` | Trạng thái chưa tạo phương án, không phải lỗi. Không toast “Tải thất bại” hoặc tự tạo phương án |
| Import danh sách ban đầu | Thông báo đã tiếp nhận/đọc danh sách và cần chọn kịch bản; `DRAFT`, dòng `INVALID`/`CONFLICT` vẫn cần xử lý. Không nói đã tạo sinh viên, cấp tài khoản hoặc gửi email |
| Chọn / đổi kịch bản, điều chỉnh phân bổ | Nói đã cập nhật phương án xem trước/phân bổ phần chờ. Cảnh báo dự phòng, dưới tối thiểu, phòng học phải giữ đúng ý nghĩa; không tự xác nhận thay người dùng |
| Bổ sung / sửa / bỏ hồ sơ thành công | Nêu thao tác đã hoàn tất; nếu response bỏ lựa chọn kịch bản thì thêm hướng dẫn chọn lại. “Bỏ hồ sơ khỏi phương án” khác xóa sinh viên/tài khoản |
| Revision cũ hoặc dữ liệu thay đổi | Cảnh báo cần tải lại và đối chiếu; không tự gửi lại request ghi với revision mới |
| Xác nhận nhập học | Dựa vào `enrolled`, `failed`, `skipped` và state. Chỉ báo thành công toàn bộ khi kết quả chứng minh; có lỗi từng dòng thì toast cảnh báo kèm số liệu và mở chi tiết |
| Sau xác nhận có hàng đợi email | Nói đã nhập học và email đang chờ xử lý nếu đúng kết quả; không gộp “đã nhập học” với “đã gửi email” |
| Tiến trình gửi email | Phân biệt `PENDING`, `WAITING_RETRY`, `SENT`, `PERMANENTLY_FAILED`, `SKIPPED`. `isComplete=true`/100% nghĩa kết thúc xử lý, không phải tất cả đã gửi thành công |
| Công tắc gửi tắt / không có thông báo | `dispatchEnabled=false`: nói hệ thống đang tắt gửi, mail chờ chưa hoàn tất. `isComplete=true` và tổng bằng 0: “Không có thông báo cần xử lý”; không báo gửi thành công 0/0 |
| Không đọc được tiến trình | Thông báo chưa cập nhật được trạng thái; giữ dữ liệu cuối và đánh dấu chưa mới nhất, không suy email gửi lỗi. Không thêm retry/resend thủ công khi chưa có API |

### 6.3. Danh mục, kỳ học, lớp học phần, lịch và đăng ký

| Luồng / kết quả | Yêu cầu thông báo |
|---|---|
| Danh sách, tìm kiếm, bộ lọc, dropdown và chi tiết | Tải thành công không cần toast liên tục. Tìm kiếm chủ động không có kết quả là `info` nếu cần thông báo. Chi tiết không tồn tại, danh sách rỗng và tải lỗi là ba tình huống khác nhau |
| Tạo khóa, học phần, phòng; sửa học phần/phòng/kỳ; đổi trạng thái phòng | Nêu đúng đối tượng và hành động. HTTP 201 là thành công tạo mới; không dựa vào chuỗi `message` chung |
| Tiên quyết, ngừng dùng/xóa môn, ngừng dùng/xóa phòng | Phân biệt tự tham chiếu, chu trình, dữ liệu đang được sử dụng, lịch còn hiệu lực, sức chứa không đủ. Giữ lỗi theo field/lớp; không dùng chung câu “Dữ liệu không hợp lệ” nếu đã có nguyên nhân |
| Tạo/sửa kỳ | Phân biệt sai thứ tự ngày, chồng lấn học, chồng lấn đăng ký, kỳ đã kết thúc và thay đổi cần xác nhận. Không tự đặt `confirmDateChange=true` |
| Gợi ý mở lớp thiếu nguồn, `4317` | Cảnh báo chưa đủ dữ liệu để gợi ý; không nói không có nhu cầu, không khóa luôn thao tác mở lớp từ danh mục nếu contract vẫn cho phép |
| Tạo lô lớp, tăng/giảm sức chứa, hủy lớp | Nêu đúng kết quả; một lô nguyên tử bị từ chối không được báo tạo một phần. `4325` là thiếu lịch sử để kiểm tra hủy, không phải lớp chắc chắn chưa có đăng ký |
| Xếp lịch: `QUEUED` / `RUNNING` | Một toast loading/cập nhật trạng thái. HTTP 202 không có nghĩa đã xếp hoặc áp dụng lịch chính thức |
| Xếp lịch: `STOP_REQUESTED` / `STOPPED` | “Đã gửi yêu cầu dừng” khác “Đã dừng xếp lịch”. Dừng vẫn có thể giữ phương án hợp lệ để xem xét, không tự coi là thất bại |
| Xếp lịch: `FEASIBLE` / `NO_FEASIBLE_SOLUTION` / `FAILED` / `INTERRUPTED` | Phân biệt đã tìm được phương án, chưa tìm được trong giới hạn, tác vụ lỗi và tác vụ gián đoạn. Không khẳng định vô nghiệm từ `NO_FEASIBLE_SOLUTION` |
| Áp dụng lịch | Chỉ báo “Đã áp dụng lịch chính thức” khi API xác nhận `APPLIED`. Revision cũ/đầu vào đã đổi yêu cầu tải lại, không tự áp dụng bản mới |
| Công bố / thu hồi công bố | Nêu số lớp thực sự đổi từ `changedClassCount`; bằng 0 là không có thay đổi, dùng `info`. Lô bị từ chối không báo công bố một phần; giữ lỗi theo lớp |
| Đăng ký / hủy đăng ký | Thành công kèm `warnings` dưới tín chỉ tối thiểu vẫn là đã đăng ký/hủy thành công và có lưu ý. Không gọi lại thao tác chỉ vì cảnh báo |
| Đăng ký bị từ chối | Phân biệt thời gian/kỳ khóa, lớp không mở, lớp đầy, tiên quyết chưa đạt, môn đã đạt, trùng đăng ký, trùng lịch, vượt tín chỉ, ngoài CTĐT, ngoài phạm vi và thiếu dữ liệu; dùng code cùng ngữ cảnh, không tự tách nguyên nhân khi cùng code chưa đủ thông tin |
| Xem lịch tuần | Phân biệt lớp chưa có lịch (`unscheduledClasses`), tuần không có buổi học, mã lớp không tồn tại trong kỳ và request tải lỗi; không báo chung “Không có thời khóa biểu” |
| CTĐT, học vụ, bảng điểm, GPA | CTĐT chưa gắn khác CTĐT rỗng; lịch sử chưa đủ khác chưa học; GPA chưa có là `null`, khác 0. Phải thể hiện phạm vi dữ liệu và GPA mới có một phần kết quả khi response xác định |

### 6.4. Điểm, tệp, cấu hình và AI

| Luồng / kết quả | Yêu cầu thông báo |
|---|---|
| Nhập điểm trực tiếp / từ tệp | Áp dụng mục 5.1. Nhập điểm quá trình chỉ sửa đúng lượt `REGISTERED`; không nhầm roster lịch sử với bảng được nhập điểm |
| Lỗi theo dòng Excel / dòng trên form | Giữ `errors[].field`. `rows[6]` là dòng Excel thật, không cộng offset; `students[index]` là vị trí trong request, không phải số dòng Excel; `moduleClasses[ID]` là ID theo contract, không mặc định chỉ số mảng |
| Cập nhật điểm thi thành công | Nêu đã lưu điểm thi/kết quả; khóa ngay sau lưu nếu response trả `gradeLocked=true` là kết quả hợp lệ. Không báo lỗi chỉ vì hết quyền chỉnh sửa sau công bố |
| Cấu hình thang điểm / hạn điều chỉnh sai | `4508`/`4509`: lỗi cấu hình phía hệ thống, không đổ cho điểm nhập hoặc file người dùng |
| Tải mẫu / xuất danh sách / tải nguồn tri thức | Thành công đọc bytes và khởi tạo tải mới nói “Đã bắt đầu tải tệp…”; không nói tệp đã được lưu trên máy. Nếu thực sự dùng cơ chế có xác nhận ghi tệp thì thông báo theo mức xác nhận đó |
| Tải tệp bị lỗi | Lỗi trả JSON/blob chứa JSON phải được chuẩn hóa như API khác; không lưu response lỗi thành `.xlsx`/tệp gốc. Lớp rỗng vẫn có thể xuất XLSX hợp lệ theo contract |
| Cấu hình hệ thống | Lưu cả lô thành công mới báo đã cập nhật. `4701`: cấu hình đã đổi, cần tải lại; `4702`: cấu hình thiếu/sai; `4703`: thiếu mapping cấp mã; `4704`: xung đột khóa viết tắt. Không báo chung lỗi mạng hoặc tự chọn giá trị thay thế |
| Chat SSE | HTTP 200 chỉ mở stream. `agent.completed` xác nhận hoàn tất; `agent.cancelled`, `agent.limit_reached`, `agent.error` là các kết quả khác nhau. Mỗi lượt chỉ chốt một thông báo vận hành cuối nếu cần |
| Tool / heartbeat trong chat | Không toast cho từng heartbeat, text delta hoặc tool thành công. `tool.failed` không tự kết luận cả lượt Agent thất bại; giữ dấu hiệu lỗi tool trong nội dung và chờ kết quả toàn lượt |
| Mất stream / gửi trùng / dừng Agent | Khi có requestId, dùng API status để xác minh; `4612` là đối chiếu lượt đã nhận, không chạy model lại. Abort fetch không chứng minh cancel đã thành công; cancel có thể trả kết quả đã `COMPLETED` |
| Hội thoại đổi trong lúc xử lý / quản lý hội thoại | `4609`: tải lại hội thoại trước khi gửi lại tường minh. Đổi tên, ghim, bỏ ghim, xóa chỉ báo thành công sau response; xóa hội thoại không đồng nghĩa tác vụ Agent đã bị hủy |
| Giới hạn/quá tải AI | `429/4606` và `503/4613` phân biệt vượt tần suất với hết suất. Dùng `Retry-After` nếu có, không tự gửi lại hoặc bịa thời gian chờ |
| What-If / nhận xét AI | Preview là mô phỏng, không “đã lưu điểm”. Preview dùng được nhưng nhận xét AI lỗi thì chỉ báo lỗi phần nhận xét. `4801` cần tải snapshot mới và đối chiếu giả định; `4802` là dữ liệu chưa đủ, không GPA 0 |
| Kết quả tool GPA / tiên quyết / điểm thi | Phân biệt thiếu mục tiêu, cần làm rõ, không có môn, dữ liệu thiếu, đạt giới hạn tìm kiếm và kết quả đã xác minh. `SEARCH_LIMIT_REACHED` không phải bất khả thi; nội dung phân tích hiển thị tại kết quả chức năng, không biến mọi trạng thái thành toast lỗi |
| Upload / xử lý lại nguồn tri thức | HTTP 202: “Đã tiếp nhận tài liệu, đang xử lý”; theo dõi `PROCESSING` → `ACTIVE`/`FAILED`. Không nói tài liệu đã sẵn sàng ngay sau upload; không bịa phần trăm tiến độ |
| Bật / tắt / xóa / tải nguồn tri thức | Nêu đúng trạng thái và hành động; tệp gốc có thể tải ở trạng thái chưa ACTIVE theo contract. Tệp trùng, sai loại, quá dung lượng, nguồn hết hiệu lực hoặc không còn tệp gốc là các nguyên nhân riêng |

## 7. Chuẩn log console

### 7.1. Mục tiêu và mức log

Tạo một logger dùng chung, có cấu trúc, có ngữ cảnh và có giới hạn theo môi trường. Không để `console.log(error)`/`console.error(error)` rải trong mọi `catch`, không log cùng lỗi từ interceptor, hook và component. Mức toast phản ánh điều người dùng cần biết; mức log phản ánh nhu cầu chẩn đoán, hai mức không bắt buộc giống nhau.

| Mức | Khi dùng |
|---|---|
| `debug` | Diễn biến kỹ thuật phục vụ phát triển như bắt đầu/kết thúc request, loại phản hồi cũ; tắt mặc định ở production |
| `info` | Mốc vận hành cần thiết và an toàn khi có nhu cầu; không log mọi lần render, GET thành công hoặc thao tác nhập liệu |
| `warn` | Tình huống dự kiến cần chẩn đoán như bị từ chối nghiệp vụ, xung đột revision, giới hạn tần suất hoặc lỗi kết nối đã nhận diện; log một lần cho mỗi thao tác/sự cố có ý nghĩa |
| `error` | Lỗi ngoài dự kiến: exception runtime, lỗi parse/schema response, lỗi hạ tầng/server hoặc bất biến bị vi phạm |

Validation do FE bắt trước khi gửi, hủy chủ động đã xác nhận và tìm kiếm không có kết quả thông thường **không cần log lỗi**. Không ghi `console.error` chỉ vì HTTP 400/409. Không ghi success giả để làm console “sạch”; lỗi kỹ thuật cần chẩn đoán vẫn phải được ghi đúng mức.

Production chỉ ghi metadata an toàn cần thiết và lỗi đã lọc; không bật debug bằng dữ liệu người dùng có thể điều khiển. Không ghi đè toàn bộ `console` để che lỗi. Browser có thể tự ghi request mạng thất bại; không cam kết loại bỏ các log do trình duyệt tạo bằng cách chặn console của ứng dụng.

### 7.2. Cấu trúc log gợi ý

Tập trung trách nhiệm chuẩn hóa và lọc dữ liệu tại logger; không thêm một tầng file cho từng field. Các field có thể dùng:

| Field | Ý nghĩa |
|---|---|
| `scope`, `operation`, `phase` | Module/chức năng, hành động cụ thể, giai đoạn xảy ra |
| `clientOperationId` | Định danh FE của thao tác để nối log và chống lặp; không giả là trace ID từ server |
| `outcome`, `failureKind` | Bị từ chối, lỗi kỹ thuật hoặc chưa xác định; nhóm nguyên nhân đã chuẩn hóa |
| `httpStatus`, `businessCode` | Chỉ ghi khi thực sự có; không gán mã HTTP cho lỗi chưa có response |
| `method`, `endpointTemplate` | Method và đường dẫn mẫu; loại query nhạy cảm, không log nguyên URL |
| `notificationKey` | Khóa nội dung đã chọn, giúp kiểm tra một nguyên nhân có bị map sang câu khác hay không |
| `fieldPaths`, `invalidFieldCount` | Đường dẫn field đã được allowlist và số field lỗi; không kèm giá trị nhập |
| `serverRequestId` | Chỉ ghi nếu response thực sự cung cấp; hiện envelope chung không cam kết có field này |

Ví dụ log một lần cho lỗi sai giai đoạn lớp khi nhập điểm quá trình:

```json
{
  "level": "warn",
  "scope": "process-scores",
  "operation": "importProcessScores",
  "phase": "response",
  "clientOperationId": "<định danh thao tác FE>",
  "outcome": "rejected",
  "failureKind": "business-rule",
  "httpStatus": 409,
  "businessCode": 4503,
  "method": "POST",
  "endpointTemplate": "/api/v1/module-classes/:moduleClassId/process-scores/import",
  "notificationKey": "processScores.classPhaseNotAllowed"
}
```

### 7.3. Dữ liệu không được ghi

- Không log access/refresh token, header `Authorization`, cookie, mật khẩu, hash, dữ liệu local/session storage hoặc toàn bộ auth state.
- Không log CCCD đầy đủ, email/số điện thoại/họ tên trong payload, toàn bộ hồ sơ sinh viên/giảng viên, điểm/ghi chú chi tiết, nội dung email, chat, prompt, file, blob hoặc FormData.
- Không truyền nguyên error object của thư viện HTTP vào console: object có thể chứa headers, request body và response. Chỉ lấy field đã allowlist; đường dẫn field do API trả cũng phải được lọc trước khi log.
- Stack phục vụ debug ở development chỉ xuất sau khi lọc dữ liệu nhạy cảm. Production không ghi raw stack, raw exception message hoặc response body có thể chứa SQL, đường dẫn nội bộ hay dữ liệu người dùng.
- Không `JSON.stringify` toàn request/response/error để “đủ thông tin”. Chuẩn hóa lỗi không phải sao chép dữ liệu vào log.
- Gom log khi nhiều request lỗi do cùng sự cố phiên/kết nối hoặc một polling lặp lại; giữ được mốc bắt đầu, thay đổi nguyên nhân và khôi phục khi cần, không spam mỗi lần poll.

## 8. Trình tự triển khai trên FE

1. **Kiểm kê tại source FE thực tế.** Tìm các API toast/notification, `alert`, banner, thông báo trong form/modal, lời gọi `console.*`, `catch`, interceptor, callback success/error, callback polling và SSE. Ghi nhận đủ luồng từ đăng nhập đến các chức năng theo role và thao tác cục bộ; không chỉ tìm chuỗi “lỗi”. Dùng ma trận ở mục 6 đối chiếu, không mở rộng sang source BE.
2. **Chốt nơi dùng chung trong cấu trúc hiện có.** Tái sử dụng host/provider, API client và logger thích hợp; đưa host lên gốc nếu cần. Không cài thêm một hệ toast thứ hai hoặc tạo nhiều lớp wrapper cùng trách nhiệm.
3. **Chuẩn hóa failure và kết quả.** Phân biệt response JSON, bytes, SSE, lỗi mạng, timeout, abort, lỗi parse, nghiệp vụ và trạng thái tác vụ. Giữ errors theo field, dữ liệu kết quả một phần và khả năng chưa xác định của thao tác ghi.
4. **Gom nội dung thông báo theo ngữ cảnh.** Dùng khóa ngữ nghĩa như `processScores.classPhaseNotAllowed`, `processScores.noEligibleEnrollments`, `courseGrades.gradeLocked`; cùng một điều kiện dùng cùng nội dung, các điều kiện khác nhau không dùng chung khóa chỉ vì cùng disable nút.
5. **Chuyển từng luồng sang cơ chế chung.** Chỉ định nơi phát kết quả cuối, chặn thông báo/log trùng, giữ dữ liệu nhập và lỗi chi tiết. Xử lý các nhánh success, info, warning, pending, cancel và unknown cùng với error.
6. **Kiểm tra điều hướng và bất đồng bộ.** Xử lý response cũ, refresh đồng thời, polling, kết thúc SSE, đóng modal/popup và reload sau ghi. Không tự retry thao tác ghi hoặc tự chấp nhận các cờ xác nhận.
7. **Rà soát phần thay đổi.** Loại các đường thông báo cũ đã thay thế; giữ nguyên comment người dùng viết để học. Comment/TODO mới bằng tiếng Việt có dấu. Ghi TODO đúng chỗ cho giới hạn contract thực sự còn thiếu, không dùng TODO để bỏ dở nội dung thuộc yêu cầu này.

Không cần chép lại toàn bộ bảng mã lỗi vào tài liệu mới. Contract tiếp tục là nơi mô tả API; danh mục thông báo FE chịu trách nhiệm chọn câu theo thao tác và dữ liệu thật.

## 9. Tiêu chí nghiệm thu

### 9.1. Hiển thị và tính nhất quán

- [ ] Toàn ứng dụng chỉ có một vùng toast góc trên bên phải, kể cả đăng nhập, modal/drawer và sau điều hướng.
- [ ] Mọi thông báo thao tác thuộc các luồng hiện có đã được rà soát, gồm success/info/warning/loading/partial/cancel/error/unknown; không chỉ các khối `catch`.
- [ ] Không còn `alert`, banner hoặc toast riêng phát cùng kết quả. Lỗi field, dữ liệu bảng và dialog xác nhận vẫn đầy đủ đúng vai trò.
- [ ] Mỗi thao tác chỉ chốt một toast kết quả; không có cặp toast thành công + thất bại do reload sau lưu hoặc toast lặp từ interceptor và trang.
- [ ] Toast dùng được bằng bàn phím/trình đọc màn hình, đúng theme, không che modal quan trọng, không tràn trên mobile; timer và giảm chuyển động hoạt động đúng.

### 9.2. Ngữ nghĩa bắt buộc phải kiểm tra

- [ ] Lớp sai giai đoạn có sinh viên không bị báo thành không có sinh viên; lớp `CLOSED`/`COMPLETED` không bị chặn nhập điểm chỉ vì tên trạng thái.
- [ ] Đang tải, tải lỗi, chưa chọn lớp, roster lịch sử có người và bảng nhập điểm không có lượt `REGISTERED` được phân biệt.
- [ ] Khóa điểm theo lượt học, thiếu điểm quá trình, lỗi file, sai quyền/phân công và không có kết quả do bộ lọc tạo đúng thông báo riêng.
- [ ] Điểm/GPA bằng 0, chưa có điểm/mục tiêu, field vắng mặt và `null` được diễn đạt đúng theo API.
- [ ] Import điểm sai một dòng thông báo chưa lưu cả lô; lỗi hiển thị đúng dòng Excel thật. Nhập học thành công một phần giữ đúng số liệu từng kết quả.
- [ ] Tạo SV/GV thành công nhưng email lỗi không cho tạo lại; reset email lỗi không bị nhầm với tình huống tạo hồ sơ đã commit.
- [ ] HTTP 202, hàng đợi email, 100% hoàn tất xử lý, `SENT`, `FAILED` và dừng đang chờ xác nhận không bị gộp thành hoàn tất thành công.
- [ ] Timeout/mất mạng/abort sau khi gửi ghi không khẳng định chưa lưu; không tự lặp request. Lỗi tải trạng thái không bị gán thành tác vụ thất bại.
- [ ] Hết phiên được xử lý một lần; `4003` ở đăng nhập không thành hết phiên; `4001` bảo vệ admin cuối cùng không thành thiếu quyền chung.
- [ ] Phương án nháp khác lịch chính thức; hết ngân sách tìm kiếm khác vô nghiệm; tuần không có buổi khác lớp chưa có lịch; thiếu lịch sử khác dữ liệu rỗng.
- [ ] Preview/mô phỏng và nhận xét AI không bị diễn đạt thành lưu điểm thật. `tool.failed` khác terminal lỗi, hủy Agent phải được xác minh theo trạng thái thực.
- [ ] Chuyển lớp/kỳ/ngành–khóa, đóng popup và xóa hội thoại không khiến response/event cũ tạo thông báo hoặc ghi dữ liệu sang phạm vi mới.
- [ ] Tải mẫu/xuất file xử lý đúng bytes và JSON lỗi, không hứa tệp đã được lưu xuống máy khi trình duyệt chưa xác nhận.
- [ ] Mã lạ, HTML/proxy, JSON sai và lỗi kết nối có fallback cụ thể theo thao tác, không lộ chi tiết nội bộ hoặc bịa nguyên nhân.

### 9.3. Log và xác minh triển khai

- [ ] Các lỗi cần chẩn đoán đi qua logger chung, đúng mức; không còn log nguyên request/response/error hoặc lặp cùng lỗi qua nhiều tầng.
- [ ] Log không có thông tin xác thực, PII, điểm chi tiết, nội dung chat/email/tệp; production không bật log debug.
- [ ] Unit test FE tập trung vào các rủi ro thật: chọn nguyên nhân khác nhau khi cùng chặn nút, partial success, null/0, blob lỗi, kết quả ghi chưa xác định, chống trùng, response cũ và trạng thái SSE/polling. Mock API, không gọi BE/DB thật.
- [ ] Chạy lint/typecheck/build và unit test phù hợp với công cụ FE hiện có; kiểm tra giao diện desktop/mobile và thao tác bàn phím. Không bổ sung integration test hoặc chạy Maven/kiểm thử BE cho thay đổi này.
- [ ] Phần bàn giao triển khai nêu rõ luồng đã rà soát, kiểm tra đã chạy và giới hạn contract còn lại. Không mô tả tài liệu này hoặc mock test như bằng chứng đã kiểm chứng runtime BE.
