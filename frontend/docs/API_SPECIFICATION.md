# REST API và tích hợp Frontend

Đây là nguồn chuẩn về REST cho backend và frontend. [fe-api-contract.ts](./fe-api-contract.ts) giữ kiểu request/query/response và URL mà frontend dùng trực tiếp. Capability nội bộ chỉ được mô tả ở đây khi có REST endpoint.

## 1. Xác thực và quy ước chung

**Trạng thái source hiện tại:** [SecurityConfig](../../src/main/java/com/eduhub/identity/infrastructure/config/SecurityConfig.java) dùng OAuth2 Resource Server với Nimbus HS256. POST /api/v1/auth/login, POST /api/v1/auth/refresh và OPTIONS không yêu cầu Bearer; refresh tự xác thực bằng refresh token trong body. POST change-password/logout yêu cầu JWT đã xác thực; các API /api/v1/** còn lại yêu cầu JWT thông thường (token_use=ACCESS). JWT first-login (token_use=PASSWORD_CHANGE) chỉ dùng hai API đổi mật khẩu/đăng xuất; gọi API nghiệp vụ trả 403/4006, bỏ token trả 401/4000. Phân quyền role áp dụng riêng quản trị SystemConfig (mục 12), các API danh sách lớp phục vụ xuất, chi tiết roster/xuất sinh viên tại mục 7.4 điểm quá trình tại mục 7.5 và điểm thi học phần tại mục 7.8; ma trận quyền chung vẫn hoãn. Ngoài /api/v1/** vẫn permitAll, bao gồm đường xử lý lỗi/hạ tầng.

Logout/change-password, admin/users, students/me, POST students/lecturers và PUT students/{id}/lecturers/{id} nhận Jwt từ SecurityContext qua AuthenticationPrincipal, không cắt header hoặc giải mã lại JWT. Các kiểm tra User/phiên DB là quy tắc riêng, không do JwtDecoder thực hiện. Service vẫn chặn principal null; GET/PATCH students/me, POST students/lecturers và PUT students/{id}/lecturers/{id} kiểm tra người thực hiện là User ACTIVE/chưa xóa/không khóa tạm, phiên đúng chủ sở hữu/chưa revoke/còn hạn qua IdentityFacade. PUT xác định hồ sơ đích bằng Student ID hoặc Lecturer ID trên URL, khác User ID của người thực hiện.

FE gửi Authorization: Bearer <accessToken> sau login. Mặc định access token 900 giây, refresh token 7 ngày; thời hạn có thể cấu hình, FE dùng expiresIn của response. Khi access token hết hạn, FE có thể dùng endpoint refresh ở mục 2; hạn phiên được giữ từ lần login, không cộng lại sau mỗi lần refresh. JWT giữ sub=username, uid=User ID, sid=ID bản ghi refresh token hiện tại, token_use; chỉ JWT ACCESS có claim role. Resource Server kiểm tra chữ ký/hạn/mục đích JWT, không tra phiên database; principal Bearer là Jwt, khác CustomUserDetail của xác thực mật khẩu. JWT theo định dạng cũ thiếu token_use không còn hợp lệ sau cập nhật này, cần đăng nhập lại. /students/me xác định hồ sơ bằng User ID trong token; User ID, Student ID và Lecturer ID khác nhau.

| Nội dung | Contract |
|---|---|
| Origin / base path | Local mặc định http://localhost:8080; API_URLS đã gồm /api/v1, không cộng prefix lần hai |
| JSON / upload | application/json; FormData để browser tự đặt multipart boundary |
| ID | JSON number của Java Long; không thay ID bằng mã ngành/MSSV. JS number không bảo đảm chính xác mọi Long lớn |
| Ngày / timestamp | yyyy-MM-dd giữ nguyên ngày; LocalDateTime ISO không có Z. createdAt/updatedAt của audit theo UTC; timestamp envelope và các mốc nghiệp vụ khác theo Asia/Ho_Chi_Minh từ applicationClock trong TimeConfig, gồm kiểm tra ngày sinh |
| Enum / số | Enum IN HOA; số JSON number. FE gửi số nguyên cho field Integer; kiểm tra kiểu đặc thù được mô tả tại từng endpoint |
| Phân trang | page=0, size=20, page>=0/size>=1; sort cố định theo từng service; đổi filter đưa page về 0 |
| CORS | MVC cho origin pattern/header và GET/POST/PUT/PATCH/DELETE/OPTIONS theo cấu hình; token trong header, chưa có luồng cookie login |

capacity/maxCapacity trong JSON tạo/sửa phòng và lớp học phần dùng chuyển đổi Integer mặc định của Jackson: nhận chuỗi số nguyên, cắt phần lẻ của số thập phân (80.5 thành 80), từ chối boolean, dữ liệu không chuyển đổi được hoặc vượt dải Integer. FE vẫn gửi số nguyên JSON. Kiểm tra giá trị dương và giới hạn nghiệp vụ áp dụng sau chuyển đổi; quy tắc bỏ field/null được mô tả tại từng API.

Mọi bảng dưới đây ghi kiểu của body.data; JSON bọc ApiResponse, trừ SSE ở mục 11. Tải mẫu và xuất danh sách XLSX trả bytes với MIME application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, không bọc JSON. Tải tệp nguồn tri thức cũng trả bytes theo loại tệp tại mục 11. CORS expose Content-Disposition để FE đọc tên tệp và Retry-After để đọc thời gian chờ khi vượt hạn mức/hết suất.

```json
{"success":true,"message":"Success","data":{"id":1},"timestamp":"2026-11-08T10:30:00"}
```

```json
{"success":false,"code":1001,"message":"Dữ liệu đầu vào không hợp lệ","errors":[{"field":"email","message":"Email không hợp lệ"}],"path":"/api/v1/students","timestamp":"2026-11-08T10:30:00"}
```

Envelope lược field null: success thường không có code/errors/path; Void không có data. DTO nghiệp vụ vẫn có thể chứa null. HTTP status khác mã nghiệp vụ; không kiểm tra code=200 hoặc so message để quyết định thành công. errors có thể vắng mặt, field có thể là subjects[0].subjectId hoặc moduleClasses[20]. Lỗi mạng/proxy/multipart ngoài controller có thể không theo envelope, cần fallback.

PageResponse gồm content, pageNumber, pageSize, totalElements, totalPages, **last**. Trang rỗng vẫn HTTP 200. JSON UserInfoResponse là **firstLogin**, SemesterResponse là **isLocked**. Search sinh viên/giảng viên trả message không tìm thấy kết quả khi content rỗng; khi có dữ liệu thì lược field message. FE đọc content để xác định kết quả, không phụ thuộc message luôn có trong response thành công.

## 2. Identity

Nguồn: [AuthController](../../src/main/java/com/eduhub/identity/api/controller/AuthController.java), [AdminUserController](../../src/main/java/com/eduhub/identity/api/controller/AdminUserController.java).

Controller truyền trực tiếp request DTO và trả response DTO. Lỗi nghiệp vụ do IdentityAuthenticationException/IdentityAccountException biểu diễn; IdentityExceptionHandler trong api.exception xử lý cho các controller Identity. PasswordValidationException giữ errors theo field và trả 400/1001; controller không chứa ExceptionHandler. Các mã lỗi/JSON bên dưới không thay đổi do chuyển type Java.

Đổi mật khẩu kiểm tra User ACTIVE/chưa xóa, khóa tạm và refresh token cùng User chưa revoke/còn hạn; khóa User theo uid trong transaction cập nhật. Quản trị tài khoản và IdentityFacade.requireCurrentUser dùng chung CurrentUserAuthenticationService để đối chiếu uid/username, User ACTIVE/chưa xóa/không khóa tạm và phiên đúng chủ sở hữu/chưa revoke/còn hạn. Principal thiếu hoặc không đạt điều kiện trả 401/4000. Không suy rằng JwtDecoder đã kiểm tra các điều kiện database này.

| Method | URL | Request | Data | HTTP |
|---|---|---|---|---|
| POST | /api/v1/auth/login | LoginRequest | LoginResponse | 200 |
| POST | /api/v1/auth/refresh | RefreshTokenRequest, không gửi Bearer header | RefreshTokenResponse | 200 |
| POST | /api/v1/auth/logout | LogoutRequest + Bearer header | Void | 200 |
| POST | /api/v1/auth/change-password | ChangePasswordRequest + Bearer header | Void | 200 |
| GET | /api/v1/admin/users | SearchUserAccountsRequest (query) + Bearer header | `PageResponse<UserAccountSummaryResponse>` | 200 |
| GET | /api/v1/admin/users/{userId} | Không body, Bearer header | UserAccountDetailResponse | 200 |
| POST | /api/v1/admin/users/{userId}/lock | LockUserRequest + Bearer header | Void | 200 |
| POST | /api/v1/admin/users/{userId}/unlock | Không body, Bearer header | Void | 200 |
| POST | /api/v1/admin/users/{userId}/reset-password | Không body, Bearer header | Void | 200 |

- Login nhận username/password không blank, không tự trim/đổi hoa thường; AuthenticationManager/DaoAuthenticationProvider xác thực qua BCrypt. Tải User/Role có khóa hàng, giữ transaction đến khi ghi bộ đếm và tạo phiên hoàn tất. LoginResponse giữ accessToken, refreshToken, tokenType=Bearer, expiresIn, user, requirePasswordChange. user.email lấy từ tài khoản; fullName lấy hồ sơ theo role/User ID qua PeopleFacade.LoginProfile. Thiếu/đã xóa hồ sơ vẫn login với fullName=null; admin chưa có nguồn họ tên. User ID không phải ID hồ sơ.
- Username không tồn tại/password sai cùng 401/4003. Mặc định năm lần sai liên tiếp khóa tạm 15 phút; lần thứ năm vẫn 4003, lần tiếp theo khi còn khóa trả 403/4004. LOCKED/DISABLED bị từ chối trước so mật khẩu. Thành công hoặc hết khóa tạm reset bộ đếm; ghi thất bại không rollback theo lỗi trả client. Số lần và thời gian khóa có thể cấu hình. Chưa có thời điểm mở khóa trong response hoặc rate limit theo IP.
- Change-password nhận currentPassword, newPassword, confirmPassword. Service đọc firstLogin trong DB; first-login bỏ qua currentPassword, các lần khác bắt buộc nhập đúng. Thiếu/blank currentPassword trả 400/1001 theo field, không tăng bộ đếm; sai mật khẩu trả 401/4003 và dùng chung failed_login_count/locked_until với login (cùng ngưỡng/thời gian khóa). Lỗi chính sách/xác nhận không tăng số lần sai.
- Mật khẩu người dùng tự đặt phải đủ policy ngay cả lần đổi đầu tiên: tối thiểu cấu hình PASSWORD_MINIMUM_LENGTH (mặc định 8 ký tự Unicode), tối đa 72 byte UTF-8 cho BCrypt; đủ hoa/thường/số/ký tự đặc biệt, không whitespace; khác hoàn toàn username/MSSV theo so sánh phân biệt hoa/thường; confirmation khớp. Không so sánh hash/encode với đầu vào quá 72 byte. Lỗi trả 400/1001 + errors theo currentPassword/newPassword/confirmPassword. Mật khẩu tạm do hệ thống cấp/reset được miễn kiểm tra độ mạnh, không áp dụng miễn trừ đó cho mật khẩu mới người dùng tự nhập.
- Chống tái sử dụng chỉ đối chiếu mật khẩu hiện tại và một mật khẩu chính thức ngay trước đó. Đổi thông thường lưu hash hiện tại làm hash trước đó; đổi first-login không lưu hash tạm vào lịch sử. Reset giữ mật khẩu chính thức gần nhất, kể cả reset nhiều lần trước khi người dùng đổi; không có danh sách cấm mật khẩu khởi tạo hoặc lịch sử nhiều đời. Dữ liệu trước migration chưa có hash lịch sử để đối chiếu, không thể tái dựng tự động.
- Thành công cập nhật hash/ngày đổi, firstLogin=false, xóa bộ đếm/khóa tạm và revoke **toàn bộ refresh token**, gồm phiên hiện tại, trong cùng transaction. Không phát JWT mới ngay ở endpoint này. FE phải xóa cả hai token/thông tin đăng nhập và quay lại login; lần login sau mới nhận JWT ACCESS. JWT hạn chế cũ không được nâng quyền sau khi đổi mật khẩu.
- Logout nhận refreshToken trong body và access token còn hạn ở header. Trường refreshToken thiếu hoặc blank trong JSON trả 400/1001 với lỗi trường refreshToken. Resource Server xác thực access token một lần; service lấy uid/sid từ principal, khóa User trước token rồi đối chiếu chủ sở hữu, ID khớp sid và hạn refresh token trước revoke. Gọi lại với cùng cặp còn hạn vẫn thành công; thu hồi cả nhóm token đã xoay của phiên đó, không ảnh hưởng các lần login khác. FE xóa cả hai token/thông tin đăng nhập khi logout. Access token chưa hết hạn vẫn được Resource Server chấp nhận; các endpoint còn tự kiểm tra phiên database có thể từ chối phiên đã revoke. TODO(ACCESS_TOKEN_REVOCATION): cân nhắc Redis lưu jti bị thu hồi với TTL còn lại và kiểm tra khi xác thực JWT; chưa triển khai thu hồi access token tức thì.
- Bearer hết hạn trả 401/4009 với thông báo "Phiên làm việc đã hết hạn"; token sai trả 401/4000. Đường logout có access token hết hạn bị chặn trước controller, không revoke refresh token trong request đó. Lỗi security dùng ApiResponse JSON qua custom AuthenticationEntryPoint/AccessDeniedHandler, không chuyển hướng HTML.

### Duy trì đăng nhập bằng refresh token

POST `/api/v1/auth/refresh` nhận `{"refreshToken":"<token hiện tại>"}`; field bắt buộc không blank. Không gửi Authorization, đặc biệt không đính kèm access token đã hết hạn: Resource Server vẫn kiểm tra Bearer nếu client tự gửi. Endpoint không nhận username, User ID hoặc role để chọn tài khoản.

RefreshTokenResponse gồm accessToken, refreshToken, tokenType=Bearer, expiresIn (giây) và requirePasswordChange; không trả lại user. Thành công trả Cache-Control:no-store. BE kiểm tra token/chủ sở hữu còn tồn tại, token chưa xóa/chưa revoke/còn hạn và User ACTIVE/chưa xóa/không khóa tạm. Token không hợp lệ hoặc tài khoản không đạt điều kiện trả 401/4000; body thiếu/blank trả 400/1001. Lỗi hạ tầng không được chuyển thành sai thông tin đăng nhập.

Khóa User trước token rồi đọc lại trạng thái sau khóa, cùng thứ tự với đổi/reset mật khẩu và logout. Mỗi lần refresh cấp secret mới, chỉ lưu SHA-256, revoke token cũ và tạo token mới cùng nhóm trong một transaction. JWT mới dùng sid của bản ghi mới, đọc role/firstLogin hiện tại trong DB; firstLogin=true tiếp tục nhận PASSWORD_CHANGE và requirePasswordChange=true, không có authority nghiệp vụ. Lỗi cấp JWT/commit phải rollback cả lần xoay.

Hạn refresh token mới bằng expiresAt đã chốt khi login; đổi cấu hình hoặc refresh không gia hạn phiên. Thời hạn JWT mới lấy cấu hình access token hiện hành, giới hạn thêm bởi hạn phiên còn lại; FE dùng expiresIn trả về. Khi hạn phiên kết thúc phải login lại. Token cũ đã revoke bị dùng lại khi còn hạn sẽ thu hồi token đang hoạt động trong cùng nhóm rồi trả 401/4000; việc thu hồi commit trước khi trả lỗi. Các phiên login khác không bị thu hồi.

FE phải thay cả hai token sau thành công, chỉ chạy một request refresh tại một thời điểm và phối hợp giữa các tab. Request chờ refresh dùng cặp mới, sau đó có thể gửi lại request nghiệp vụ một lần; không tạo vòng lặp refresh cho chính endpoint này. Không tự gửi lại refresh token đã dùng khi mất phản hồi, vì bị xem là dùng lại và thu hồi phiên. JWT cũ vẫn có thể hợp lệ ở Resource Server tới exp, nhưng endpoint kiểm tra phiên DB sẽ từ chối sid đã revoke sau khi xoay. Cách lưu token bền vững qua đóng/mở trình duyệt do FE quyết định; BE chưa dùng cookie đăng nhập.

Job dọn giữ token đã revoke còn hạn để phát hiện dùng lại; lịch/cấu hình ở [cấu hình lịch dọn](../../src/main/java/com/eduhub/identity/infrastructure/config/RefreshTokenCleanupSchedulingConfiguration.java), schema ở [migration Identity](../../src/main/resources/db/migration/V20261210222356__create_identity_schema.sql). Unit test kiểm tra quy tắc, claims, điều phối commit/rollback và contract HTTP standalone; chưa xác nhận concurrency, transaction hoặc SQL PostgreSQL thực tế.

### Quản trị tài khoản hệ thống

AdminUserController truyền trực tiếp SearchUserAccountsRequest/LockUserRequest cho AdminUserService; không có userId trong body khóa và không nhận body reset. TypeScript giữ tên AdminUserSearchQuery/LockBody để FE dùng tiếp cùng JSON/query hiện tại. LockBody và ResetPasswordRequest Java cũ không còn được dùng.

- Search dùng chung để tải danh sách ban đầu và tra cứu: keyword tìm chuỗi con trong username **hoặc** email, trim/không phân biệt hoa thường, escape ký tự LIKE `%`, `_` và `\`. Các bộ lọc role (STUDENT/LECTURER/ACADEMIC_ADMIN/SYSTEM_ADMIN), status (ACTIVE/LOCKED/DISABLED) và firstLogin (true/false) kết hợp bằng AND; bỏ bộ lọc thì không hạn chế tương ứng. Enum phân biệt hoa/thường; giá trị không hợp lệ trả 400/1001 với field errors. firstLogin=false khác với bỏ tham số. Không tìm theo họ tên.
- Search sort ID tăng dần, loại User đã xóa mềm; page mặc định 0, size 20, page>=0/size>=1, chưa giới hạn size tối đa. Không có kết quả trả HTTP 200 với content=[]. UserAccountSummaryResponse chỉ có id, username, role, status; UserInfoResponse tiếp tục dùng cho login/facade Identity, không dùng cho danh sách quản trị.
- Chi tiết nhận User ID trên URL, trả 404/4002 khi không có/đã xóa mềm; vẫn đọc được tài khoản LOCKED/DISABLED. UserAccountDetailResponse có id, username, role, status, failedLoginCount, lockedUntil, passwordChangedAt, createdAt, updatedAt, email, firstLogin, temporarilyLocked, fullName, phone. Timestamp thuộc User; passwordChangedAt cũng được cập nhật khi reset. firstLogin=true biểu thị đang cần đổi mật khẩu, kể cả sau reset.
- temporarilyLocked được tính bằng lockedUntil khác null và lớn hơn thời điểm đọc theo giờ Việt Nam, độc lập với status=LOCKED thủ công. lockedUntil/passwordChangedAt theo giờ Việt Nam; createdAt/updatedAt vẫn theo UTC. lockedUntil đã hết hạn vẫn được trả nguyên giá trị; đọc chi tiết không tự xóa mốc khóa hoặc reset bộ đếm. Không trả mật khẩu/hash hoặc token.
- Email lấy từ User. fullName/phone đọc theo User ID qua PeopleFacade.AccountProfile: STUDENT từ Student, LECTURER từ Lecturer, loại hồ sơ đã xóa mềm nhưng giữ hồ sơ INACTIVE/DEACTIVATED. Admin chưa có nguồn hồ sơ hoặc thiếu hồ sơ tương ứng trả fullName=null, phone=null, không làm mất chi tiết tài khoản. phone chưa khai báo có thể null. Không dùng Student ID/Lecturer ID thay User ID.
- Lock nhận {reason}: trim, không blank, tối đa 500 ký tự sau trim; lỗi trả 400/1001 với errors.reason. Chuyển LOCKED và revoke mọi refresh token chưa revoke, kể cả gọi khóa lại tài khoản đã LOCKED. Không thay hồ sơ Student/Lecturer hoặc role.
- Unlock đưa ACTIVE và xóa lockedUntil/failedLoginCount; gọi với ACTIVE vẫn gỡ khóa tạm. Không phục hồi refresh token đã revoke.
- Reset sinh mật khẩu ngẫu nhiên mới mỗi lần, độc lập INITIAL_ACCOUNT_PASSWORD; lưu BCrypt, giữ lịch sử mật khẩu chính thức như phần đổi mật khẩu, đặt firstLogin=true/passwordChangedAt, gỡ lockedUntil/failedLoginCount và revoke toàn bộ phiên. Không trả mật khẩu cho FE. LOCKED vẫn giữ LOCKED sau reset, cần mở khóa riêng; tự reset được phép, phiên hiện tại cũng bị revoke. Lần login tiếp theo dùng mật khẩu tạm nhận JWT PASSWORD_CHANGE và phải đổi mật khẩu.
- Tài khoản đích không có/đã xóa trả 404/4002 ở cả ba thao tác. DISABLED bị từ chối bằng 409/4010; kích hoạt lại tài khoản không thuộc use-case mở khóa này.
- Thiếu email reset trả 400/4007 trước khi thay mật khẩu. Gửi/render email lỗi trả 502/4008, rollback mật khẩu, lịch sử, khóa tạm và revoke phiên. Gửi vẫn đồng bộ trong transaction, không có queue/retry reset. Giới hạn SMTP đã gửi nhưng DB commit lỗi được mô tả tại NOTIFICATION_README.md.

Lock/unlock giữ khóa ghi hàng role SYSTEM_ADMIN trước khóa ghi User đích, rồi mới tải/kiểm tra người thực hiện và đếm admin để tránh dùng trạng thái đã đọc trước khi chờ khóa. Chỉ khi tự khóa chính SYSTEM_ADMIN và số SYSTEM_ADMIN ACTIVE/chưa xóa <=1 mới chặn 403/4001; role khác tự khóa không bị quy tắc này chặn khi phân quyền đang hoãn. Khóa tạm không loại tài khoản khỏi phép đếm ACTIVE. Reset chỉ khóa User đích trước khi tải actor, giữ hash/lịch sử mới nhất khi tự reset hoặc cạnh tranh với đổi mật khẩu. Khóa chung role không phải kiểm tra quyền; SYSTEM_ADMIN được bootstrap tạo, thiếu role này là lỗi cấu hình/dữ liệu khởi tạo. Các luồng vô hiệu hóa/xóa/đổi role bổ sung sau này phải tuân theo cùng cơ chế bảo vệ admin cuối cùng.

FE mở màn quản trị bằng GET danh sách không bộ lọc, đổi bộ lọc thì đưa page về 0. Chọn tài khoản bằng id từ summary rồi GET chi tiết trước thao tác. Sau lock/unlock/reset thành công, tải lại chi tiết và trang danh sách đang xem để nhận trạng thái mới; tự khóa/tự reset làm phiên hiện tại không còn hợp lệ thì chuyển về login. Backend luôn kiểm tra lại điều kiện tại thời điểm thao tác, không coi trạng thái FE đang giữ là căn cứ quyết định.

**TODO(AUTHORIZATION):** chỉ SYSTEM_ADMIN có permission quản trị tài khoản được tìm kiếm, xem chi tiết và dùng các thao tác quản trị trên khi triển khai phân quyền. Hiện chưa kiểm tra role/permission; đã chấp nhận việc STUDENT/LECTURER/ACADEMIC_ADMIN có JWT ACCESS và tài khoản/phiên hợp lệ gọi các API này trên tài khoản khác, kể cả SYSTEM_ADMIN. Quy tắc tự khóa không ngăn người khác khóa admin cuối cùng ở giai đoạn chưa phân quyền. Quyền kỹ thuật của SYSTEM_ADMIN không bao gồm cập nhật hồ sơ sinh viên qua API People.

**TODO(AUDIT_LOG):** hiện chỉ ghi application log actor/đích/lý do ở lock và actor/đích ở unlock/reset, trước commit; chưa ghi bảng audit_logs và chưa coi log là bằng chứng transaction đã lưu thành công. Khi có hạ tầng audit, lưu kết quả sau commit, không lưu mật khẩu/hash/nội dung email. Unit test hiện kiểm tra quy tắc và thứ tự gọi khóa bằng mock; chưa xác nhận concurrency hoặc rollback PostgreSQL thực tế.

**NOTE — giới hạn thu hồi sau khóa tài khoản/đổi/reset mật khẩu:** hiện chấp nhận access token đã phát tiếp tục hợp lệ đến exp, giống logout. JWT ACCESS cũ vẫn có thể gọi API chỉ kiểm tra JWT, dù refresh token đã revoke; các endpoint kiểm tra phiên DB riêng (đổi mật khẩu, admin/users, students/me, POST students/lecturers, PUT students/{id}/lecturers/{id}) có thể từ chối ngay. Vì vậy “thu hồi toàn bộ refresh token, FE yêu cầu đăng nhập lại” chưa đồng nghĩa vô hiệu hóa tức thì mọi truy cập từ access token cũ. Sau reset, JWT ACCESS đã phát trước đó cũng giữ mục đích ACCESS đến hết hạn; chỉ lần login mới với mật khẩu tạm nhận JWT PASSWORD_CHANGE.

**TODO(ACCESS_TOKEN_REVOCATION):** khi sửa use-case để bắt buộc chấm dứt ngay mọi truy cập cũ, bổ sung jti và Redis lưu danh sách thu hồi với TTL còn lại, kiểm tra ở xác thực JWT và đồng bộ logout/đổi/reset mật khẩu. Chưa triển khai cơ chế này trong quyết định hiện tại. Endpoint refresh đã đọc firstLogin tại DB và giữ JWT hạn chế theo contract ở trên.

## 3. Sinh viên, hồ sơ cá nhân và giảng viên

Nguồn: [AdminStudentController](../../src/main/java/com/eduhub/people/api/controller/AdminStudentController.java), [StudentSelfController](../../src/main/java/com/eduhub/people/api/controller/StudentSelfController.java), [AdminLecturerController](../../src/main/java/com/eduhub/people/api/controller/AdminLecturerController.java).

StudentSelfController dùng StudentSelfService.getMyProfile/updateMyProfile cho sinh viên xem/sửa hồ sơ của mình theo User ID đã xác thực. AdminStudentController đọc hồ sơ theo Student ID qua StudentApplicationService.requireStudentProfile và sửa qua StudentAdminUpdateService.updateStudentProfile. Request Java tương ứng là UpdateMyProfileRequest cho PATCH /me và UpdateStudentProfileRequest cho PUT theo ID; file TS giữ tên type UpdateMyStudentProfileRequest/UpdateStudentRequest để tương thích consumer hiện có, cùng cấu trúc JSON. Phân quyền role vẫn theo TODO(AUTHORIZATION) bên dưới.

| Method | URL | Request | Data | HTTP |
|---|---|---|---|---|
| GET | /api/v1/students | StudentSearchRequest (query, gồm page/size) | `PageResponse<StudentResponse>` | 200 |
| GET | /api/v1/students/{id} | Không body | StudentResponse | 200 |
| POST | /api/v1/students | CreateStudentRequest + Bearer header | CreateStudentResponse | 200 |
| PUT | /api/v1/students/{id} | UpdateStudentProfileRequest + Bearer header | StudentResponse | 200 |
| GET | /api/v1/students/me | Bearer header | StudentResponse | 200 |
| PATCH | /api/v1/students/me | UpdateMyProfileRequest + Bearer | StudentResponse | 200 |
| GET | /api/v1/lecturers | LecturerSearchRequest (query, gồm page/size) | `PageResponse<LecturerSimpleResponse>` | 200 |
| GET | /api/v1/lecturers/{id} | Không body | LecturerDetailResponse | 200 |
| POST | /api/v1/lecturers | CreateLecturerRequest + Bearer header | CreateLecturerResponse | 200 |
| PUT | /api/v1/lecturers/{id} | UpdateLecturerProfileRequest + Bearer header | LecturerDetailResponse | 200 |

Hai API search bind toàn bộ query vào request DTO; DTO kiểm tra page>=0, size>=1 và trạng thái hợp lệ trước khi vào truy vấn. Vi phạm các ràng buộc này trả 400/1001. Sai kiểu khi bind tham số trả thêm errors theo trường. Bỏ page/size dùng 0/20, chưa giới hạn size tối đa. Trạng thái trống/bỏ tham số không lọc trạng thái; tên trạng thái phân biệt hoa/thường. Predicate nằm trong StudentSpecification/LecturerSpecification tại people.application.specification; service tổ hợp bộ lọc và tải email/tên ngành theo lô. Bộ lọc cụ thể được mô tả riêng dưới đây; hai URL search giữ nguyên.

### Danh mục khóa

GET `/api/v1/cohorts` → `CohortResponse[]` trong ApiResponse, do CohortController → CohortApplicationService thuộc People cung cấp. Trả toàn bộ khóa chưa xóa mềm, không phân trang, ID giảm dần; không có dữ liệu trả `[]`. Mỗi phần tử gồm id, cohortCode, startYear, endYear; hai năm có thể null với dữ liệu cũ. Không trả bộ đếm cấp mã hoặc entity JPA.

Giữ cả khóa cũ để mở lại plan theo ngành–khóa; có mặt trong danh sách không bảo đảm đủ điều kiện nhập học mới. API tải mẫu/upload vẫn kiểm tra dữ liệu khóa theo quy tắc hiện có. Endpoint yêu cầu JWT ACCESS theo security chain chung, không kiểm tra lại phiên DB hoặc bổ sung quyền role riêng cho thao tác đọc danh mục.

POST `/api/v1/cohorts` nhận `CreateCohortRequest`, trả HTTP **201** với `ApiResponse<CohortResponse>`:

```json
{"startYear": 2026, "endYear": 2030}
```

- Cả hai năm bắt buộc là số nguyên JSON: startYear từ 1 đến 9998, endYear từ 2 đến 9999 và endYear > startYear. Không ép chuỗi, số thập phân hoặc boolean thành năm; không mặc định thời gian đào tạo bốn năm. Các niên khóa được phép chồng lấn.
- startYear phải bằng năm hiện tại từ applicationClock theo Asia/Ho_Chi_Minh. Ví dụ trên hợp lệ về năm bắt đầu khi hệ thống đang ở năm 2026. Năm khác trả 400/1001 với lỗi ở trường startYear.
- Mỗi năm bắt đầu có một khóa dùng chung cho các ngành, kể cả khi khóa đó đã xóa mềm. Năm đã dùng trả 409/4124, errors.startYear. API không tự khôi phục khóa cũ.
- BE cấp mã K1…K99 từ STT lớn nhất đã cấp + 1, tính cả lịch sử đã xóa mềm; database trống bắt đầu K1. Không suy STT từ năm, ID hoặc số bản ghi. Mã lịch sử giữ nguyên. Nếu mã tiếp theo trùng mã lịch sử chưa đối soát STT, trả 409/4124, errors.cohortCode; hết dải 99 trả 409/4125.
- Chỉ nhận hai field trên; gửi id/cohortCode/codeSequence/majorId hoặc field khác, kể cả null, trả 400/1001 theo field. Sai năm hoặc JSON sai kiểu cũng trả 400/1001.
- Yêu cầu JWT ACCESS và kiểm tra tài khoản/phiên hiện tại qua IdentityFacade; thiếu principal trả 401/4000, JWT chỉ đổi mật khẩu trả 403/4006. TODO(AUTHORIZATION): chưa giới hạn ACADEMIC_ADMIN do ma trận role đang hoãn. createdBy/updatedBy lấy từ User đã xác thực; TODO(AUDIT_LOG): chưa ghi audit trail riêng.

Việc kiểm tra trùng, cấp mã và lưu nằm trong cùng transaction, tuần tự hóa bằng khóa bảng ngắn; ràng buộc lưu trữ nằm trong [migration People và Curriculum](../../src/main/resources/db/migration/V20261210222357__create_people_and_curriculum_schema.sql). Khóa mới xuất hiện trong GET danh mục. FE dùng ID trả về hoặc tải lại danh sách, chọn khóa/ngành rồi tải mẫu nhập học; tạo khóa không tự tạo CTĐT, plan hoặc sinh viên.

PATCH `/api/v1/cohorts/{cohortId}` nhận `UpdateCohortEndYearRequest`, trả HTTP **200** với `ApiResponse<CohortResponse>`. Ví dụ `{"endYear": 2030}`.

- Chỉ nhận endYear bắt buộc là số nguyên JSON từ 2 đến 9999 và lớn hơn startYear đã lưu. Trường vắng mặt, null, sai kiểu hoặc ngoài phạm vi trả 400/1001 với lỗi ở trường endYear. Trường khác bị từ chối theo tên trường, kể cả gửi null. Khóa cũ thiếu startYear trả 400/1001 với lỗi ở trường startYear. Có thể sửa khóa của năm trước khi đáp ứng điều kiện.
- Bất kỳ lớp hành chính đã lưu nào thuộc khóa đều chặn sửa, tính tất cả các ngành và cả lớp đã xóa mềm. BE trả 409/4127 từ lúc áp dụng kịch bản nhập học đã tạo lớp, kể cả lớp chưa có sinh viên. Nếu khóa không tồn tại hoặc đã xóa mềm, trả 404/4126.
- Yêu cầu JWT ACCESS và kiểm tra tài khoản/phiên qua IdentityFacade như POST. cohortId phải là số nguyên dương. BE ghi updatedBy khi đổi năm kết thúc. FE dùng response cập nhật nhãn niên khóa và giữ lựa chọn hiện tại. Nếu nhận 409/4127, hiển thị lý do chặn sửa. Chưa có API xóa khóa.

### Danh mục khoa

GET `/api/v1/faculties` → FacultyResponse[] gồm id, facultyCode lịch sử (có thể null), facultyName, active. Trả khoa chưa xóa mềm, giữ cả khoa inactive, sắp tên rồi ID tăng; rỗng trả []. Không phụ thuộc cấu hình tiền tố, không trả entity/metadata. Endpoint yêu cầu JWT ACCESS theo security chain chung, không kiểm tra role riêng.

### Sinh viên

Search: keyword MSSV/họ tên, majorId/cohortId/classId, activityStatus, page/size. Filter AND, ID tăng dần, không lấy soft delete; keyword hiện chưa trim/escape wildcard. StudentActivityStatus (Java) gồm STUDYING/DEACTIVATED/DELETED; chưa hỗ trợ lọc cảnh báo học vụ. Chi tiết dùng Student ID, không thấy/đã xóa 404/4101.

StudentResponse có hồ sơ, majorName/cohortCode/className/trainingType, entranceScore/targetGpa, activityStatus/academicWarningStatus/academicWarningReason/statusReason/createdAt; không có userId/majorId/cohortId/administrativeClassId/gender. statusReason hiện thường null vì mapper chưa gán. Không suy ID từ các tên trả về.

Field email trên StudentResponse, LecturerSimpleResponse và LecturerDetailResponse lấy từ User liên kết qua IdentityFacade, không lưu ở entity hồ sơ. API danh sách/tra cứu nhiều ID đọc email theo lô; /me dùng email của User vừa xác thực. Hồ sơ chưa có User hoặc User không có email trả email=null; không loại hồ sơ khỏi kết quả chỉ vì tài khoản đã khóa/xóa. Tên field email và các URL hiện có giữ nguyên.

| CreateStudentRequest | Quy tắc hiện tại |
|---|---|
| fullName | Bắt buộc, <=255, trim |
| citizenId | Bắt buộc, tối đa 32 ký tự đầu vào và đúng 12 chữ số sau khi bỏ whitespace |
| majorId/cohortId/administrativeClassId | Bắt buộc, dùng danh mục thật và khớp lớp |
| trainingType | Bỏ field mặc định CHINH_QUY; nếu gửi phải khớp hệ lớp |
| email | Tùy chọn/null/blank; nếu có email hợp lệ <=255, chuẩn hóa lowercase. Không còn chặn trùng email như tài liệu cũ |
| dateOfBirth | Tùy chọn, nếu có phải quá khứ |
| gender/phone | Tùy chọn; phone <=255; gender chưa có enum validation trong luồng đơn lẻ |
| entranceScore | Tùy chọn, không âm |
| reason | Bắt buộc, trim rồi <=500 |

StudentCreationService kiểm tra người thực hiện/phiên qua IdentityFacade, khóa lớp và kiểm tra scope/sức chứa, cấp MSSV, tạo User/Student trong transaction; sau commit mới gửi email và chỉ trả kết quả gửi trong response, không ghi kết quả vào hồ sơ. MSSV từ bộ sinh dùng chung: tên ngành bỏ dấu/lấy chữ đầu từng từ tạo khóa tra cứu (Công nghệ thông tin → CNTT), tra people.major-code-prefixes để lấy tiền tố (ví dụ CT) rồi ghép CT080101. Mapping phải được SYSTEM_ADMIN thiết lập; thiếu trả 503/4703 kèm hướng dẫn trong errors. Thêm đơn lẻ cấp STT tiếp theo, không đánh số lại người cũ. Không gửi studentCode/username/password/userId từ FE.

CreateStudentResponse là {student,warnings,notificationStatus,notificationError}. Trùng họ tên + ngày sinh chỉ cảnh báo; CCCD trùng chặn tạo. Thiếu email có thể SKIPPED; mail FAILED vẫn HTTP 200, hồ sơ/tài khoản đã lưu, không tự POST tạo lại. Không còn endpoint resend tài khoản SV cũ.

PUT do StudentAdminUpdateService điều phối, chỉ áp dụng field khác null, không phải full replace. Bỏ field hoặc gửi null giữ nguyên giá trị; {} không đổi dữ liệu nghiệp vụ. Chỉ nhận fullName/dateOfBirth/citizenId/phone/email/targetGpa và statusReason tùy chọn. Key khác đều bị từ chối bằng 400/1001 với errors theo field, kể cả null: studentCode (kể cả bằng mã cũ), administrativeClassId, majorId/cohortId/trainingType, gender/entranceScore, userId, trạng thái/cảnh báo hoặc key lạ. Request trộn trường hợp lệ với trường bị cấm bị từ chối toàn bộ; MSSV chỉ đọc trên response.

| Trường PUT | Quy tắc |
|---|---|
| fullName | Tối đa 255 ký tự trước trim; có giá trị khác null thì không được blank, trim khi lưu |
| dateOfBirth | Phải là ngày trong quá khứ |
| citizenId | Bỏ whitespace, yêu cầu đúng 12 chữ số; không trùng hồ sơ Student khác chưa xóa, loại chính Student ID đang sửa |
| phone | Tối đa 255 ký tự trước trim; trim khi lưu, chuỗi trắng thành chuỗi rỗng như /me; chưa kiểm tra định dạng số |
| email | Chuẩn hóa trước validation, email hợp lệ <=255; null/bỏ field giữ nguyên, chuỗi rỗng/trắng yêu cầu xóa User.email |
| targetGpa | Từ 0–4, tối đa hai chữ số thập phân; không làm tròn, null giữ nguyên ở PUT |
| statusReason | Lý do cập nhật tùy chọn, tối đa 500 ký tự trước trim; chỉ ghi application log, không đổi activityStatus |

PUT kiểm tra dữ liệu trước khi ghi, khóa Student theo ID rồi mới khóa User khi sửa email, cùng thứ tự với PATCH /me. Cập nhật chính instance Student đang quản lý; email ghi duy nhất qua IdentityFacade trong cùng transaction, lỗi phải rollback toàn use-case. Hồ sơ không có/đã xóa trả 404/4101; chưa có liên kết User trả 404/4002 khi yêu cầu sửa email, không tự cấp tài khoản. CCCD trùng trả 409/4114 với errors.citizenId, gồm cả khi unique constraint chặn ghi cạnh tranh; unit test chưa xác nhận concurrency/rollback database thực tế.

**TODO(STUDENT_ADMINISTRATIVE_CLASS_TRANSFER):** chuyển lớp là UC riêng, cần kiểm tra lớp đích, ngành/khóa/hệ, sức chứa, thứ tự khóa, lý do và lịch sử có hiệu lực. **TODO(STUDENT_MAJOR_TRANSFER):** cần chốt CTĐT đích, công nhận kết quả/tín chỉ và bố trí lớp mới. Hai luồng bảo toàn lịch sử nhập học, MSSV/username và bộ đếm đã cấp; chưa có API thực thi. Chọn lớp lúc tạo sinh viên và lọc danh sách theo lớp vẫn thuộc các luồng hiện có.

**TODO(AUDIT_LOG) — cập nhật hồ sơ:** hiện chỉ log actor User ID/Student ID/lý do trước commit. Khi bổ sung audit, lưu actor, các trường thay đổi, lý do, thời điểm và kết quả sau commit; không ghi mật khẩu/hash/nội dung email hoặc CCCD đầy đủ. Application log hiện tại không chứng minh transaction đã commit thành công.

**TODO(ACADEMIC_WARNING_EVALUATION):** cơ chế cảnh báo học vụ đang hoãn; UpdateStudentProfileRequest không còn academicWarningStatus/academicWarningReason và StudentSearchRequest không còn bộ lọc academicWarningStatus. Dữ liệu đã lưu và các trường cảnh báo trong StudentResponse vẫn được giữ để đọc; cập nhật hồ sơ/GPA mục tiêu không tự tính, sửa hoặc xóa cảnh báo. Khi triển khai Academic, cần có nguồn điểm/lịch sử học tập đầy đủ và chốt quy chế xét nhiều tiêu chí như GPA thực tế học kỳ/tích lũy, số tín chỉ học lại, tín chỉ nợ/không đạt và kỳ xét. Không dùng targetGpa thay GPA thực tế hoặc tự đặt ngưỡng khi chưa có quy chế. Academic sẽ đánh giá qua facade, đồng bộ trạng thái/lý do với People; đây là công việc chưa triển khai, không phải dữ liệu do client nhập tay.

GET /me xác thực User rồi tìm Student liên kết bằng User ID, không có hồ sơ/chỉ có hồ sơ đã xóa trả 404/4101. Không nhận Student ID hoặc User ID tùy chọn từ client. GET/PATCH dùng chung StudentResponse hiện có.

| Trường PATCH /me | Quy tắc |
|---|---|
| phone | Tối đa 255 ký tự trước trim; bỏ khoảng trắng hai đầu khi lưu; chưa kiểm tra định dạng số điện thoại. Chuỗi trắng lưu chuỗi rỗng như contract cũ |
| email | Email hợp lệ, tối đa 255 ký tự sau chuẩn hóa; trim/chuẩn hóa Unicode/lowercase, chuỗi rỗng hoặc trắng thành null; không yêu cầu duy nhất hoặc xác minh email |
| targetGpa | GPA mục tiêu tốt nghiệp, từ 0–4, tối đa hai chữ số thập phân; không làm tròn. null là chưa thiết lập, khác với mục tiêu 0 |
| semesterTargetGpa | GPA mục tiêu kỳ mặc định, cùng miền/độ chính xác với targetGpa; độc lập mục tiêu tốt nghiệp. Giữ qua các kỳ cho đến khi sinh viên đổi/xóa, không lưu riêng theo Semester ID |

Bỏ field giữ nguyên, gửi null xóa đúng field đó, {} không thay đổi. Cả hai mục tiêu có thể được cập nhật cùng một PATCH, ví dụ {"targetGpa":3.2,"semesterTargetGpa":3.5}. GET/PATCH trả StudentResponse có cả hai field; chưa đặt giữ null, không sao chép từ mục tiêu còn lại. semesterTargetGpa chỉ cập nhật qua PATCH /me trong phạm vi hiện tại; PUT quản trị không nhận field mới này. Key khác, kể cả có giá trị null hoặc cờ targetGpaPresent/semesterTargetGpaPresent/phonePresent/emailPresent, trả 400/1001 với errors theo field. Request trộn trường được sửa với trường khóa bị từ chối toàn bộ, không lưu phần hợp lệ. Ngày sinh, họ tên, MSSV, CCCD, lớp/ngành/khóa/hệ, trạng thái và cảnh báo học vụ chỉ xem ở /me; ngày sinh sai định dạng không phải nhánh cập nhật của API này.

PATCH khóa Student theo User ID, kiểm tra cả hai mục tiêu trước mọi thay đổi hoặc gọi Identity cập nhật email, và chỉ lưu hồ sơ nếu phone/targetGpa/semesterTargetGpa thực sự đổi; so GPA theo giá trị số, 3.2 và 3.20 không tạo cập nhật mới. Khi có field email, chỉ cập nhật User.email qua IdentityFacade trong cùng transaction; User cũng chỉ lưu khi email đổi. Sửa riêng email không gọi save Student. Bỏ field email giữ nguyên; gửi null xóa email tài khoản. Lỗi cập nhật email truyền ra để rollback toàn bộ PATCH. Xóa email gỡ email nhận thông báo tài khoản/reset mật khẩu; không đổi username, mật khẩu hoặc thu hồi phiên chỉ vì sửa email. Email lịch sử nhập học và recipient đã lưu của thông báo không bị đồng bộ theo thay đổi này.

**TODO(AUTHORIZATION) — đã chốt nghiệp vụ, chưa thực thi:** STUDENT chỉ được xem/sửa hồ sơ của chính mình tại /me, với bốn trường phone/email/targetGpa/semesterTargetGpa. Cập nhật quản trị qua PUT /students/{id} dành cho ACADEMIC_ADMIN; SYSTEM_ADMIN không có quyền cập nhật này và không có ngoại lệ vượt giới hạn của /me. Hiện chưa kiểm tra role và chưa có cấu hình động quyền sửa field theo role. Đã chấp nhận tạm thời việc STUDENT hoặc role khác có JWT ACCESS gọi PUT theo ID để sửa các trường bị khóa tại /me, kể cả hồ sơ khác; whitelist /me không ngăn đường gọi này. Không mô tả các quyền trên như đã được backend bảo vệ.

Hai mục tiêu được PeopleAcademicFacadeImpl cung cấp cho Academic/Advisor qua DTO, không cho AI truy vấn StudentRepository. Popup và hồ sơ học vụ trong Advisor chỉ đọc hai giá trị, hiển thị hướng dẫn quay lại Profile để cập nhật; không cho Agent ghi mục tiêu hoặc lấy lịch sử chat thay dữ liệu hồ sơ hiện hành.

### Giảng viên

GET /lecturers nhận keyword, lecturerCode, fullName, facultyCode, status ACTIVE/INACTIVE, page/size. Các bộ lọc kết hợp AND, sắp ID tăng và loại hồ sơ đã xóa mềm. keyword tìm mã giảng viên hoặc họ tên; lecturerCode/fullName tìm chuỗi con, trim/không phân biệt hoa thường. Response là PageResponse<LecturerSimpleResponse>; mỗi phần tử chỉ có id, lecturerCode, fullName, email, phone, facultyName, status. id là Lecturer ID để FE gọi chi tiết, không phải User ID hoặc mã giảng viên. Search đọc email theo lô, không tải môn có thể dạy.

facultyCode dùng mã danh mục Faculty.facultyCode, khớp chính xác sau trim và không phân biệt hoa thường; không tìm chuỗi con hoặc diễn giải %/_ thành wildcard. Bỏ tham số hoặc chuỗi trắng thì không lọc khoa. Có mã thì chỉ lấy giảng viên thuộc khoa chưa xóa, giữ cả khoa inactive; mã không tồn tại hoặc chỉ có trên khoa đã xóa trả HTTP 200 với content=[]. status lọc trạng thái hồ sơ giảng viên, không phải UserStatus của tài khoản. Ví dụ: GET /api/v1/lecturers?status=INACTIVE&facultyCode=CNTT&page=0&size=20.

GET /lecturers/{id} trả LecturerDetailResponse, gồm các trường của Simple và dateOfBirth, citizenId, facultyCode, recruitmentYear, teachingSubjects. Không trả facultyId, userId hoặc trạng thái/lỗi gửi tài khoản. facultyCode lấy mã danh mục còn lưu cho lịch sử, có thể null khi thiếu khoa hoặc dữ liệu cũ chưa có mã; không thay bằng tiền tố sinh MSGV. facultyName trả null khi khoa không có hoặc đã xóa mềm. Chi tiết dùng Lecturer ID; không có/đã xóa trả 404/4102. POST trả CreateLecturerResponse với lecturer là Detail; PUT cũng trả Detail. Request tạo vẫn nhận facultyId của danh mục khoa.

LecturerCreationService nhận principal đã xác thực và kiểm tra User/phiên qua IdentityFacade. Tạo bắt buộc fullName/email <=255, dateOfBirth quá khứ, facultyId của khoa ACTIVE/chưa xóa, reason không blank <=500. Email được trim/chuẩn hóa/lowercase trước validation. phone/citizenId tùy chọn <=255; CCCD nếu có phải đúng 12 chữ số sau bỏ whitespace, blank thành null. Chặn trùng email giữa giảng viên chưa xóa và trùng CCCD giảng viên; trùng tên/ngày sinh chỉ warning. Không áp đặt unique email toàn bộ User.

CreateLecturerRequest bổ sung hai field bắt buộc:

| Field | Quy tắc |
|---|---|
| recruitmentYear | Năm tuyển dụng bốn chữ số 1000–9999, không tự lấy năm hiện tại hoặc created_at |
| teachingSubjectIds | Danh sách không rỗng, từng ID dương/không null; ID lặp được gộp; toàn bộ môn phải tồn tại, ACTIVE/chưa xóa |

Tiền tố khoa lấy bằng tên khoa → khóa viết tắt → people.faculty-code-prefixes; không dùng facultyCode lịch sử để thay mapping. Thiếu mapping trả 503/4703 kèm hướng dẫn cấu hình. Theo định dạng mặc định, mã mới = [tiền tố khoa][hai số cuối năm tuyển dụng][STT 001–999 trong khoa/năm], ví dụ CT26001. Cấu hình people.lecturer-code-format được mô tả tại ARCHITECTURE.md. Username=MSGV; không nhận lecturerCode/password/User ID từ FE. Mã/username cũ giữ nguyên. Giới hạn schema/bộ đếm và dữ liệu khoa chờ đối soát ở DATABASE_DESIGN.md.

Khóa khoa rồi môn theo ID tăng dần; cấp số, tạo User/Lecturer và lưu môn có thể dạy trong một transaction. Thiếu môn trả 404/4201; môn INACTIVE/đã xóa không được chọn, lỗi gắn teachingSubjectIds. LecturerDetailResponse có recruitmentYear và teachingSubjects (SubjectSimpleResponse[]); dữ liệu cũ chưa có năm/môn trả null/[]. Đọc chi tiết hoặc hồ sơ theo tập ID lấy môn theo lô qua facade, giữ tên môn lịch sử đã ngừng/ẩn.

Sau commit gửi mail một lần, trả {lecturer,warnings,notificationStatus,notificationError}; gửi lỗi vẫn giữ hồ sơ và trả HTTP 200.

PUT /lecturers/{id} do LecturerAdminUpdateService điều phối, dùng UpdateLecturerProfileRequest (type TS: UpdateLecturerRequest), trả LecturerDetailResponse trong ApiResponse. Chấp nhận hồ sơ ACTIVE/INACTIVE chưa xóa; không có/đã xóa trả 404/4102. Bỏ field hoặc gửi null giữ nguyên; {} không đổi dữ liệu nghiệp vụ. Chỉ nhận các field sau:

| Trường PUT giảng viên | Quy tắc |
|---|---|
| fullName | Không blank, tối đa 255 ký tự trước trim |
| dateOfBirth | Ngày trong quá khứ |
| email | Trim/lowercase trước validation, email hợp lệ tối đa 255; chuỗi rỗng/trắng xóa User.email, null/bỏ field giữ nguyên |
| phone | Tối đa 255 ký tự trước trim; chuỗi trắng thành chuỗi rỗng |
| citizenId | Đúng 12 chữ số sau bỏ whitespace; chuỗi trắng không hợp lệ |
| teachingSubjectIds | Bỏ/null giữ nguyên; [] không hợp lệ. Danh sách có giá trị thay toàn bộ tập môn; từng ID dương/không null, gộp ID lặp; mọi môn phải ACTIVE/chưa xóa |
| reason | Tùy chọn, tối đa 500 ký tự trước trim; chỉ phục vụ log hiện tại, không phải statusReason của sinh viên |

Key khác bị từ chối toàn bộ bằng 400/1001 với errors theo field, kể cả key có giá trị null hoặc gửi chung field hợp lệ: lecturerCode/userId/facultyId/recruitmentYear/status/password/role/teachingSubjects/statusReason hoặc key lạ. Không đổi MSGV/username, khoa, năm tuyển dụng, trạng thái hoặc thông tin xác thực; cập nhật không gửi email.

Khóa Lecturer gốc, kiểm tra/khóa môn theo ID tăng dần nếu gửi danh sách, rồi khóa User khi đổi email. Service cập nhật chính instance đang quản lý; hồ sơ, email tài khoản và liên kết môn cùng một transaction. Giữ liên kết còn chọn, xóa mềm môn bị bỏ, khôi phục đúng bản ghi cũ khi chọn lại môn từng xóa mềm; chỉ thêm bản ghi cho cặp chưa tồn tại. Nếu bỏ/null danh sách thì giữ và hiển thị cả môn lịch sử ngừng/ẩn, không kiểm tra lại điều kiện chọn môn mới. Môn không tồn tại/đã xóa trả 404/4201; môn INACTIVE trả 400/4212; errors gắn teachingSubjectIds.

Kiểm tra trùng loại chính Lecturer ID đang sửa. Email lấy duy nhất từ User; vẫn chặn trùng với hồ sơ giảng viên INACTIVE chưa xóa, kể cả User đã khóa/xóa. Email trùng trả 409/4117, CCCD trùng trả 409/4118, có errors.email/citizenId và ánh xạ cả unique constraint tương ứng. Hồ sơ chưa liên kết User vẫn sửa được thông tin cá nhân/môn; yêu cầu đổi email trả 404/4002, không tự cấp tài khoản. Unit test chưa xác nhận rollback/concurrency/constraint PostgreSQL thực tế.

Gỡ môn còn được dùng trong phân công giảng dạy chưa hoàn tất bị chặn 409/4123 với errors.teachingSubjectIds; cần điều chỉnh phân công trước. Việc kiểm tra diễn ra khi đã giữ khóa Lecturer gốc, đồng bộ với áp dụng thời khóa biểu.

TODO(AUTHORIZATION): quyền cập nhật giảng viên dành cho ACADEMIC_ADMIN, SYSTEM_ADMIN không có ngoại lệ; hiện chỉ kiểm tra JWT/User/phiên, chưa kiểm tra role. TODO(AUDIT_LOG): hiện ghi application log actor/Lecturer ID/lý do trong transaction, chưa có audit trail hoặc bảo đảm log phản ánh commit thành công.

Không có endpoint resend SV/GV hoặc PATCH/DELETE giảng viên. Trạng thái lần gửi create có thể FAILED với ACCOUNT_NOT_AVAILABLE, INITIAL_PASSWORD_NO_LONGER_VALID, ACCOUNT_ALREADY_ACTIVATED, ACCOUNT_EMAIL_MISSING, EMAIL_TEMPLATE_RENDER_FAILED hoặc EMAIL_SEND_FAILED. Lỗi ngoài dự kiến riêng ở bước gửi sau commit cũng trả FAILED/EMAIL_SEND_FAILED; lỗi tạo dữ liệu hoặc commit không bị che và không gửi email.

Tạo SV đơn lẻ và tạo GV chỉ trả notificationStatus/notificationError trong response của thao tác; không lưu kết quả lâu dài và không tra cứu lại được sau đó. Student/Lecturer không giữ trạng thái/lỗi gửi. Nhập học vẫn có bản ghi hàng đợi/API trạng thái phục vụ retry riêng. Hai create ghi application log actor/hồ sơ/mã/lý do sau commit, chưa ghi audit trail; TODO(AUDIT_LOG) vẫn áp dụng. TODO(AUTHORIZATION): khi triển khai phân quyền, chỉ ACADEMIC_ADMIN được thêm đơn lẻ; hiện chỉ kiểm tra JWT/User/phiên, chưa kiểm tra role. Giới hạn và TODO bổ sung nguồn thông báo xem [bộ điều phối gửi thông báo nhập học](../../src/main/java/com/eduhub/notification/infrastructure/dispatch/AdmissionNotificationDispatcher.java).

## 4. Nhập học và lớp hành chính

Luồng chính ở [AdmissionController](../../src/main/java/com/eduhub/admission/api/controller/AdmissionController.java); bổ sung/sửa ở [AdmissionPlanAdjustmentController](../../src/main/java/com/eduhub/admission/api/controller/AdmissionPlanAdjustmentController.java); tab mail ở [AdmissionNotificationController](../../src/main/java/com/eduhub/admission/api/controller/AdmissionNotificationController.java). AdmissionExceptionHandler bao phủ cả ba controller. Định dạng Excel được kiểm tra bởi [bộ đọc hồ sơ nhập học](../../src/main/java/com/eduhub/admission/infrastructure/spreadsheet/AdmissionSpreadsheetReader.java).

| Method | URL | Request | Data | HTTP |
|---|---|---|---|---|
| GET | /api/v1/student-admissions/configuration | Không body | AdmissionCapacityResponse | 200 |
| GET | /api/v1/student-admissions/template | majorId/cohortId bắt buộc | XLSX bytes | 200 |
| GET | /api/v1/student-admissions/plans/by-scope | majorId/cohortId dương, bắt buộc | AdmissionPlanLookupResponse | 200 |
| POST | /api/v1/student-admissions/plans/import | Multipart majorId, cohortId, file | AdmissionPlanResponse | 200 |
| POST | /api/v1/student-admissions/plans/{id}/scenario | ApplyAdmissionScenarioRequest | AdmissionPlanResponse | 200 |
| POST | /api/v1/student-admissions/plans/{id}/applicants | Multipart expectedRevision, file bổ sung | AdmissionPlanResponse | 200 |
| PATCH | /api/v1/student-admissions/plans/{planId}/applicants/{applicantId} | UpdateAdmissionApplicantRequest | AdmissionPlanResponse | 200 |
| DELETE | /api/v1/student-admissions/plans/{planId}/applicants/{applicantId} | Query expectedRevision bắt buộc, không body | AdmissionPlanResponse | 200 |
| PATCH | /api/v1/student-admissions/plans/{id}/allocation | AdjustAdmissionAssignmentsRequest | AdmissionPlanResponse | 200 |
| POST | /api/v1/student-admissions/plans/{id}/confirm | ConfirmAdmissionEnrollmentRequest | AdmissionConfirmationResponse | 200 |
| GET | /api/v1/student-admissions/plans/{id}/notifications | Không body | AdmissionNotificationResponse[] | 200 |
| GET | /api/v1/student-admissions/plans/{id}/notifications/progress | Không body | AdmissionNotificationProgressResponse | 200 |
| GET | /api/v1/student-admissions/plans/{id}/notifications/details | SearchAdmissionNotificationsRequest query | PageResponse<AdmissionNotificationDetailResponse> | 200 |

GET /api/v1/administrative-classes, POST /api/v1/administrative-classes/from-admission-plan và POST /api/v1/student-admissions/plans/{id}/allocation/preview đã bỏ. Người dùng chọn số lớp từ các kịch bản BE trả về, không chọn lớp cụ thể hoặc tự truyền chỉ tiêu. BE chỉ chuẩn bị/phân bổ khi áp dụng lựa chọn qua endpoint scenario. Không có nhánh tạo plan từ số lượng dự kiến.

**Mở màn và upload**

- FE tải dropdown từ GET /api/v1/cohorts (mục 3) và GET /api/v1/majors (mục 5.2), chọn khóa/ngành rồi gọi by-scope. Response luôn có majorId/cohortId/plan; plan chứa đầy đủ AdmissionPlanResponse, plan=null nghĩa chưa tạo, GET không tự tạo hoặc phân lại. Mọi lần mở hoặc tải lại plan, kể cả sau xác nhận hoặc lỗi revision, đều dùng by-scope với ngành–khóa đang chọn. Plan đã có giữ ID qua các lần bổ sung và dùng cùng ID cho tab mail. Đổi một lựa chọn thì xóa dữ liệu plan/file đang chọn và tra lại; bỏ phản hồi của phạm vi cũ nếu request trước đó về muộn.
- Một ngành–khóa chỉ có một plan chưa xóa; tạo trùng trả 409/4141. Dữ liệu cũ trùng cần đối soát theo DATABASE_DESIGN.md.
- Upload ban đầu chỉ gửi majorId/cohortId/file. minCapacity/maxCapacity/reserveCapacity và tham số ngoài contract bị từ chối 400/1001 theo field. Ba ngưỡng lấy SystemConfig lúc tạo; FE chỉ hiển thị và dùng capacity đã chốt khi xem plan cũ.
- File bổ sung chỉ chứa người mới. Bản giống dữ liệu cũ bỏ qua; mã/CCCD mâu thuẫn giữ dòng mới CONFLICT, không ghi đè dòng cũ. Không gửi lại cả danh sách để thay thế. Khi CONFIRMING, bổ sung/sửa bị chặn.
- Xem [bộ tạo mẫu XLSX](../../src/main/java/com/eduhub/admission/infrastructure/spreadsheet/AdmissionSpreadsheetTemplateWriter.java) và [bộ đọc hồ sơ nhập học](../../src/main/java/com/eduhub/admission/infrastructure/spreadsheet/AdmissionSpreadsheetReader.java) để đối chiếu định dạng. Tải mẫu trả blob và Content-Disposition; lỗi vẫn ApiResponse JSON.

**Chọn kịch bản và xem phân bổ**

Upload ban đầu trả DRAFT cùng hồ sơ và scenarios; selectedClassCount=null, classes=[], các hồ sơ chờ chưa có assignedClassId, canConfirm=false. recommended=true chỉ là nhãn gợi ý; FE hiển thị các lựa chọn để người dùng bấm chọn, không tự gọi áp dụng theo nhãn này. Mỗi classCount xuất hiện một lần, có targetSizes, level NORMAL/RESERVE/BELOW_MINIMUM, reserveUsed, cảnh báo phòng và cờ recommended. [AdmissionPlanningService](../../src/main/java/com/eduhub/admission/application/service/AdmissionPlanningService.java) điều phối việc sinh và khuyến nghị kịch bản. Sau ENROLLED, mọi lựa chọn vẫn giữ nguyên lớp của người đã nhập học.

POST `/api/v1/student-admissions/plans/{id}/scenario` chỉ nhận:

```json
{"expectedRevision":3,"classCount":2}
```

expectedRevision bắt buộc là số nguyên JSON không âm; classCount bắt buộc là số nguyên JSON 1–99 lấy từ scenarios của plan đang xem. Thiếu/null, chuỗi số, số thập phân, boolean, ngoài dải hoặc field khác (kể cả targetSizes/minCapacity có giá trị null) trả 400/1001. Số lớp không thuộc các kịch bản hiện hành trả 400/1001 với errors.classCount; revision cũ trả 409/4132. BE không tự thay lựa chọn không hợp lệ bằng kịch bản khuyến nghị.

Áp dụng cần DRAFT, PREVIEWED, PARTIALLY_CONFIRMED hoặc CLASSES_READY legacy và còn hồ sơ VALID/FAILED; CONFIRMING, CONFIRMED hoặc không còn hồ sơ chờ trả 409/4134. BE khóa plan, đối chiếu revision và sĩ số, tính lại chỉ tiêu từ dữ liệu hiện hành rồi chuẩn bị lớp/phân phần chờ trong cùng transaction. Dữ liệu lớp đã đổi dùng 409/4136 như bước xác nhận. Thành công trả PREVIEWED, selectedClassCount đã chọn, classes/phân bổ mới và revision tăng một lần. Chưa tạo Student/User/MSSV hoặc gửi mail. Có thể áp dụng kịch bản khác trước xác nhận; mỗi lần đều gửi revision mới nhất, không tự gửi lại khi mất phản hồi hoặc gặp stale.

Lần đầu áp dụng kịch bản cho plan mới, BE tạo mới toàn bộ lớp theo số lớp người dùng chọn rồi phân bổ để xem preview. Phần lớp cần mở thêm luôn được tạo mới; không có bước tìm/chọn lớp trống ngoài plan. Khi chọn lại kịch bản, lớp đã liên kết với chính plan có thể được giữ và lớp có ENROLLED luôn được bảo toàn. FE gửi số lớp, không truyền ID lớp có sẵn để mở plan.

Mỗi lần import bổ sung, sửa hoặc bỏ hồ sơ thành công đều bỏ lựa chọn và gán lớp cũ của phần chờ. Nếu còn phần chờ, response trở về DRAFT với selectedClassCount=null để chọn lại; classes chỉ giữ lớp có ENROLLED, targetSize/assignedSize của chúng là số người đã nhập học. Liên kết lớp trống được bỏ, lớp thật/bộ đếm vẫn giữ. Không còn phần chờ và có ENROLLED thì giữ CONFIRMED; không có hồ sơ tính sĩ số thì DRAFT. FE thay plan bằng response mới, bỏ lựa chọn/phân bổ đang giữ trên màn hình và không dùng recommended để tự chọn lại.

**Sửa lỗi và xác nhận**

PATCH hồ sơ chỉ sửa INVALID/CONFLICT thuộc chính plan, xác định bằng applicantId thay vì mã hồ sơ hoặc CCCD đang lỗi. expectedRevision bắt buộc, số nguyên không âm. Chỉ nhận applicationCode/citizenId/fullName/dateOfBirth/gender/email/phone/entranceScore: field vắng mặt giữ nguyên, null xóa field tùy chọn; field bắt buộc không được null/trống. Không nhận state/studentId/assignedClassId/reuseAccount hoặc cờ nội bộ, kể cả null. Dữ liệu không hợp lệ trả 400/1001, errors.applicant cho kiểm tra tổng hợp của hồ sơ. Không có dòng trong plan trả 404/4142; dòng đã ENROLLED hoặc không thuộc nhóm sửa trả 409/4134. BE đối chiếu lại nhóm liên quan và trả kịch bản để chọn lại cho phần chờ sau sửa.

DELETE là thao tác “Bỏ hồ sơ khỏi phương án”, đặt xóa mềm trên INVALID/CONFLICT. expectedRevision gửi trên query, bắt buộc là số nguyên không âm; thiếu/sai kiểu/âm trả 400/1001. Chặn CONFIRMING và các trạng thái hồ sơ còn lại bằng 409/4134, revision cũ trả 409/4132. Với revision hiện hành, dòng không thuộc plan, không tồn tại hoặc đã bị bỏ trả 404/4142. BE đối chiếu lại và bỏ lựa chọn/phân bổ cũ của phần chờ trong cùng transaction rồi trả AdmissionPlanResponse với revision mới, không chứa dòng đã bỏ. Không giảm sĩ số một cách máy móc: một dòng khác có thể được gỡ CONFLICT và trở lại VALID. Người ENROLLED, hồ sơ Student/User và hàng đợi mail cũ giữ nguyên. FE thay dữ liệu màn hình bằng response mới; có thể đặt nút “Bỏ hồ sơ” cạnh nút Sửa cho INVALID/CONFLICT. [AdmissionApplicantCorrectionService](../../src/main/java/com/eduhub/admission/application/service/AdmissionApplicantCorrectionService.java) xử lý việc sửa và bỏ hồ sơ.

Điều chỉnh phân bổ nhận {expectedRevision,assignments:[{applicantId,classId}]} không rỗng, chỉ đổi người chờ trong lớp của plan. Xác nhận nhận expectedRevision/acceptReserve/acceptBelowMinimum/reason; dưới tối thiểu cần reason không blank. Dùng revision response mới nhất; stale trả 409/4132. Cảnh báo không được tự chấp nhận ở FE.

AdmissionPlanResponse giữ dữ liệu phân bổ và bổ sung:
- canConfirm, confirmationBlockReasons: gợi ý nút xác nhận; không yêu cầu tất cả dòng INVALID/CONFLICT phải hết trước khi xác nhận phần hợp lệ. BE vẫn kiểm tra dữ liệu/ngoại lệ sau khóa.
- canSelectScenario=true khi còn VALID/FAILED, có kịch bản và không CONFIRMING/CONFIRMED; chỉ là gợi ý hiển thị, API áp dụng vẫn kiểm tra lại sau khóa.
- canImportApplicants=false khi CONFIRMING.
- canViewEmailProgress=true khi có ENROLLED.
- classes mô tả phân bổ hiện hành; scenarios là các lựa chọn theo số lớp, luôn giữ sĩ số ENROLLED làm cận dưới. targetSizes đặt các lớp có ENROLLED theo thứ tự liên kết plan trước các lớp chưa nhập học; không đề xuất chuyển người đã hoàn tất để chia đều.

AdmissionConfirmationResponse trả planId/revision/state/enrolled/failed/skipped/applicants. Một dòng lỗi không rollback người thành công. FE giữ lỗi nhập học ở tab gốc và có thể mở tab mail của phần thành công.

**Tab tiến trình mail**

FE mở trang riêng gắn planId sau xác nhận, nút “Xem tiến trình gửi mail” tại tab gốc mở lại cùng trang. FE có thể poll progress mỗi 3–5 giây và ngừng khi isComplete=true; đóng/mở tab chỉ đọc dữ liệu. BE không mở tab trình duyệt hoặc kích hoạt lại gửi bằng GET.

Progress trả planId/totalNotifications/sentCount/pendingCount/retryWaitingCount/permanentlyFailedCount/skippedCount/completedCount/completionPercentage/isComplete/dispatchEnabled. Tổng lấy từ queue của các StudentAdmission đã lưu, không lấy tổng dòng import. completedCount=sentCount+permanentlyFailedCount+skippedCount; phần trăm làm tròn hai chữ số, 100% là kết thúc xử lý. Khi CONFIRMING chưa complete dù queue hiện tại đã gửi hết. Chưa có queue và chưa có kết quả xác nhận: isComplete=false; xác nhận xong nhưng không có thông báo: total=0, percentage=0, isComplete=true để FE hiện “Không có thông báo”. Công tắc gửi tắt trả dispatchEnabled=false và không biến các mail chờ thành hoàn tất.

Details query deliveryState tùy chọn: PENDING/WAITING_RETRY/SENT/PERMANENTLY_FAILED/SKIPPED; page mặc định 0, size 20, size 1–100, ID tăng. Bộ lọc áp dụng trước phân trang. Mỗi dòng gồm id/admissionId/studentId/fullName/studentCode/deliveryState/failureCount/nextAttemptAt/error/updatedAt. Họ tên/MSSV đọc hồ sơ People hiện tại; thiếu hồ sơ giữ dòng và trả null thông tin nhận diện. nextAttemptAt chỉ trả cho trạng thái còn chờ, theo giờ Việt Nam; updatedAt là audit UTC. Hai API progress/details trả Cache-Control:no-store và đọc snapshot REPEATABLE_READ. API notifications cũ giữ nguyên JSON danh sách; không dùng nó để poll toàn bộ thường xuyên.

FAILED thô ở API cũ có thể còn retry; BE phân loại WAITING_RETRY/PERMANENTLY_FAILED ở API mới. Retry/template thuộc NOTIFICATION_README.md. Không có API retry thủ công/reset bộ đếm; mail lỗi không hoàn tác ENROLLED.

## 5. Học phần và tiên quyết

Nguồn: [SubjectController](../../src/main/java/com/eduhub/curriculum/api/controller/SubjectController.java).

| Method | URL | Request | Data | HTTP |
|---|---|---|---|---|
| GET | /api/v1/subjects | SubjectSearchRequest | `PageResponse<SubjectResponse>` | 200 |
| GET | /api/v1/subjects/{id} | Không body | SubjectResponse | 200 |
| POST | /api/v1/subjects | CreateSubjectRequest | SubjectResponse | 201 |
| PUT | /api/v1/subjects/{id} | UpdateSubjectRequest | SubjectResponse | 200 |
| POST | /api/v1/subjects/{id}/deactivate | SubjectActionRequest | SubjectResponse | 200 |
| DELETE | /api/v1/subjects/{id} | SubjectActionRequest, có body | Void | 200 |
| POST | /api/v1/subjects/{id}/prerequisites | SetPrerequisiteRequest | SubjectResponse | 200 |

Search: keyword/subjectCode/subjectName chuỗi con, trim/không phân biệt hoa thường, credits nguyên dương chính xác, status, withoutPrerequisites, page/size; AND, ID tăng. withoutPrerequisites=true chỉ lấy môn chưa có quan hệ tiên quyết tới môn chưa xóa; false không lọc. Chưa escape wildcard %/_. Detail không thấy/đã xóa 404/4201. Response gồm id/code/name/credits/description/status cùng prerequisites và requiredBy trực tiếp, không phải toàn chuỗi gián tiếp; môn INACTIVE chưa xóa vẫn có thể nằm trong quan hệ đọc.

POST chỉ nhận subjectName không blank, credits 1–5 và totalTeachingPeriods bắt buộc, sau chuyển đổi sang Integer phải >=1. description tùy chọn. totalTeachingPeriods dùng chuyển đổi Integer mặc định của Jackson: nhận chuỗi số nguyên, cắt phần lẻ của số thập phân (45.5 thành 45), từ chối boolean hoặc dữ liệu không chuyển đổi được. FE vẫn nên gửi số nguyên dương. Môn mới ACTIVE, hai danh sách quan hệ rỗng. So trùng tên chính xác, chưa trim/đổi case khi tạo.

BE tự cấp `subjectCode` cho học phần mới bằng chữ cái đầu mỗi từ trong tên sau khi bỏ dấu và viết hoa, ghép với số thứ tự từ sequence chung toàn hệ thống. Ví dụ, *Cơ sở dữ liệu* với số 237 có mã `CSDL0237`. Phần chữ dùng `HP` khi tên không tạo được chữ viết tắt A–Z. Phần số có tối thiểu bốn chữ số và giữ đủ chữ số khi vượt 9999. Mã đã cấp được giữ nguyên. FE đọc mã như một chuỗi và bỏ qua trường mã khi gửi POST. Ràng buộc duy nhất tính cả bản ghi xóa mềm. Số đã cấp không được thu hồi khi rollback hoặc xóa mềm. Chưa có handler riêng cho unique cạnh tranh ở module này, FE cần fallback 500.

PUT bắt buộc subjectName và credits 1–5, chỉ sửa môn ACTIVE. totalTeachingPeriods tùy chọn: bỏ/null giữ nguyên, có giá trị dùng cùng chuyển đổi Integer và kiểm tra dương như POST; thay đổi tổng tiết khi còn lịch thuộc kỳ chưa kết thúc bị chặn 409/4213. Dữ liệu cũ thiếu tổng tiết vẫn được đọc với null và phải bổ sung trước khi xếp lịch; không suy từ tín chỉ. SubjectResponse và SubjectSimpleResponse đều có totalTeachingPeriods. Mã bất biến; có gửi subjectCode phải bằng mã hiện tại. Bỏ/null description xóa mô tả cũ. Giữ ID/status/ngày tạo/quan hệ. Đổi tín chỉ bị chặn khi môn có lớp OPEN/CLOSED thuộc kỳ chưa kết thúc; lượt Enrollment giữ snapshot tín chỉ.

Deactivate/DELETE đều nhận {reason,confirmed:true}. Reason thiếu hoặc blank trả 400/1001 với field error `reason`. Khi reason hợp lệ, confirmed thiếu hoặc false trả 400/4209. Môn còn lịch thuộc kỳ chưa kết thúc bị chặn 409/4213; môn còn là tiên quyết của môn ACTIVE/chưa xóa bị chặn 409/4204 với errors.requiredBy. Deactivate chuyển INACTIVE vẫn xem được; DELETE soft delete, không xóa lịch sử dây chuyền. Chưa kiểm tra đầy đủ điểm ở chiều curriculum; không có restore/activate endpoint.

SetPrerequisiteRequest là toàn bộ tập cuối {prerequisiteSubjectIds:[1,2]}; [] gỡ hết, thiếu/null/phần tử null/ID<=0 lỗi. Môn đích và tiên quyết phải ACTIVE/chưa xóa. Khử trùng, gỡ mềm cạnh bị bỏ, thêm lại cạnh đã gỡ tạo cạnh mới. Khóa đồ thị theo ID, kiểm tra tự tham chiếu và chu trình sau thay đổi trước lưu, gồm môn INACTIVE chưa xóa. Có thể gỡ cạnh phá chu trình cũ, nhưng chu trình nơi khác còn tồn tại vẫn chặn. Thay đổi không hồi tố điểm/đăng ký; message chu trình có đường đi mã môn. Concurrency khóa đồ thị còn cần integration test riêng.

### 5.1. Chương trình đào tạo của tôi

GET `/api/v1/students/me/curriculum` → StudentCurriculumResponse. StudentCurriculumController nhận Jwt từ AuthenticationPrincipal; StudentCurriculumQueryService kiểm tra principal/JWT ACCESS và tài khoản ACTIVE/phiên DB qua IdentityFacade. Chưa kiểm tra role; TODO(AUTHORIZATION) vẫn hoãn. User ID lấy từ principal để tìm Student; studentId/curriculumId do client gửi không chọn được hồ sơ hoặc chương trình khác.

CTĐT được xác định bằng ngành + khóa + hệ đào tạo của hồ sơ, không chỉ bằng khóa. Response có curriculumId/code/name, majorId/name, cohortId/code, trainingType, durationSemesters, requiredGraduationCredits, totalCatalogCredits và semesters. Mỗi nhóm gồm semesterNumber và subjects (subjectId/code/name/credits/subjectType REQUIRED hoặc ELECTIVE). Trả đủ nhóm từ 1 đến durationSemesters, tăng dần, kể cả nhóm subjects=[]; môn trong nhóm sắp theo mã. FE dùng accordion cho từng kỳ, không cần gọi riêng mỗi kỳ.

semesterNumber là recommendSemester trong lộ trình, không phải semesterId thực tế. totalCatalogCredits khác số tín chỉ yêu cầu tốt nghiệp; có môn tự chọn thì hai số không nhất thiết bằng nhau. Nguồn Catalog giữ môn INACTIVE còn thuộc CTĐT và loại quan hệ/môn đã xóa mềm. Tín chỉ ở đây theo danh mục hiện hành, không thay snapshot tín chỉ trên Enrollment. Thiếu Student trả 404/4101; thiếu mapping hoặc không tìm thấy CTĐT trả 404/4202; thời lượng không dương hoặc môn nằm ngoài số kỳ trả 503/4214, không bỏ môn để giả thành chương trình đầy đủ. Đọc snapshot REPEATABLE_READ, Cache-Control no-store; không ghi dữ liệu, không thêm schema.

### 5.2. Danh mục ngành

GET `/api/v1/majors` → `MajorResponse[]` trong ApiResponse, do MajorController → MajorQueryService thuộc Curriculum cung cấp. Trả toàn bộ ngành chưa xóa mềm, không phân trang, sắp majorCode tăng dần rồi ID tăng dần; không có dữ liệu trả `[]`. Mỗi phần tử gồm id, majorCode, majorName và status (`ACTIVE`/`INACTIVE`); không tải/trả quan hệ Faculty hoặc metadata entity.

Giữ ngành INACTIVE để tra phương án cũ; không lọc ngầm theo CTĐT hoặc năm nhập học. API này không thay đổi điều kiện tạo/import plan: kiểm tra trạng thái ngành khi nhập học chưa được bổ sung trong phạm vi này. Endpoint yêu cầu JWT ACCESS theo security chain chung, không kiểm tra lại phiên DB hoặc bổ sung quyền role riêng. Chưa có API tạo/sửa/xóa ngành.

### 5.3. Danh mục hệ đào tạo

GET `/api/v1/training-types` → TrainingTypeResponse[] gồm trainingType (CHINH_QUY/LIEN_THONG/VAN_BANG_2), label tiếng Việt, prefix và hasPrefixMapping. Prefix đọc từ curriculum.training-type-code-prefixes; thiếu entry vẫn trả enum với prefix=null và hasPrefixMapping=false. Endpoint yêu cầu JWT ACCESS theo security chain chung, không bổ sung role riêng. Không có CRUD enum hoặc API preview.

CurriculumCodePolicy (CTDT-CT-K8-CQ theo mapping) đã có validation/unit test nhưng chưa có luồng tạo; TODO tại policy nêu phần tích hợp còn thiếu. Chưa có REST tạo/sửa/xóa ngành/khoa/CTĐT. API tạo khóa thuộc People được mô tả tại mục 3; dữ liệu mẫu và mã cũ giữ nguyên.

## 6. Kỳ học

Nguồn: [SemesterController](../../src/main/java/com/eduhub/scheduling/api/controller/SemesterController.java).

| Method | URL | Request | Data | HTTP |
|---|---|---|---|---|
| GET | /api/v1/semesters | SemesterSearchRequest | `PageResponse<SemesterResponse>` | 200 |
| GET | /api/v1/semesters/{id} | Không body | SemesterResponse | 200 |
| POST | /api/v1/semesters | CreateSemesterRequest | SemesterResponse | 201 |
| PUT | /api/v1/semesters/{id} | UpdateSemesterRequest | SemesterResponse | 200 |

POST/PUT gửi đủ semesterName/startDate/endDate/registrationStart/registrationEnd. Tên chuẩn Học kì <số kỳ dương> năm học YYYY-YYYY, hai năm liên tiếp, năm đầu>0, không số 0 đầu số kỳ. Backend bỏ khoảng trắng ở hai đầu tên và sinh mã dạng `HK1_2026_2027` khi tạo hoặc đổi tên kỳ. Cập nhật giữ ID và cờ khóa. Mã cũ như `HK_1_2026_2027` được giữ khi sửa các ngày mà giữ nguyên tên kỳ. Client chỉ đọc mã và trạng thái từ response.

registrationStart < registrationEnd < startDate < endDate. Chồng lấn khoảng học/đăng ký kiểm riêng, hai đầu mút đóng; chung một ngày cũng xung đột. Unique tên/mã gồm soft delete. Database constraint bảo vệ ghi cạnh tranh; lỗi cạnh tranh có thể không có danh sách errors xung đột, cần tải lại.

POST tạo kỳ đầu tiên ngay khi dữ liệu hợp lệ. Các lần sau lấy kỳ chưa xóa có `startDate` lớn nhất, kể cả kỳ tương lai. Kỳ mới phải bắt đầu sau ngày kết thúc kỳ đó. Ngày cho phép tạo sớm nhất là `startDate + ceil(2 × số ngày học của kỳ / 3)` theo giờ Việt Nam. Số ngày tính cả ngày đầu và ngày cuối, gồm các ngày nghỉ. Tạo trước mốc trả `409/4343` với `errors` chứa ngày ISO ở trường `earliestCreationDate`. Yêu cầu nối ngược về trước kỳ gần nhất mà không chồng lấn trả `409/4344` với ngày bắt đầu hợp lệ sớm nhất ở trường `startDate`. Tạo và sửa kỳ dùng cùng khóa lịch kỳ ở database để tuần tự hóa việc đọc kỳ gần nhất và ghi kỳ.

Status tính theo ngày Việt Nam: UPCOMING trước startDate, ONGOING gồm ngày đầu/cuối, ENDED sau endDate. Không có registrationStatus; status không biểu thị đang mở đăng ký. Kỳ ENDED không sửa được. PUT giữ isLocked, chưa có API đổi cờ/xóa kỳ. SemesterResponse không còn lockedGrade; hạn khóa điểm thuộc từng lượt học tại mục 7.8.

Đổi startDate/endDate khi kỳ có lớp khác CANCELLED (kể cả soft delete) trả 409/4320; sau xác nhận gửi lại toàn bộ request kèm confirmDateChange=true. Xác nhận không bỏ qua kiểm tra lịch: ngày mới phải chứa mọi buổi thực tế; với lịch UC-24, thứ Hai bắt đầu đợt 1 phải giữ nguyên, vi phạm trả 409/4339. Chỉ đổi tên/khoảng đăng ký không cần cờ xác nhận đổi ngày học; đổi khoảng đăng ký vẫn bị chặn 4341 khi có lớp OPEN/CLOSED/COMPLETED. Chưa chặn isLocked như luồng mở lớp.

Search keyword mã/tên, status, page/size; trim/case-insensitive/escape wildcard, startDate DESC rồi id DESC. Lỗi chồng lấn có errors.studyPeriod/registrationPeriod. Cập nhật và mở lớp khóa cùng hàng kỳ.

## 7. Lớp học phần

Nguồn: [ModuleClassController](../../src/main/java/com/eduhub/scheduling/api/controller/ModuleClassController.java).

| Method | URL | Request | Data | HTTP |
|---|---|---|---|---|
| GET | /api/v1/semesters/{semesterId}/opening-subjects | Không body | OpeningSubjectResponse[] | 200 |
| GET | /api/v1/module-classes | ModuleClassSearchRequest | `PageResponse<ModuleClassSimpleResponse>` | 200 |
| GET | /api/v1/module-classes/{id} | Không body | ModuleClassResponse | 200 |
| POST | /api/v1/semesters/{semesterId}/module-classes/batch | CreateModuleClassesRequest | ModuleClassResponse[] | 201 |
| PATCH | /api/v1/module-classes/{id} | UpdateModuleClassRequest | ModuleClassResponse | 200 |
| POST | /api/v1/module-classes/{id}/cancel | CancelModuleClassRequest | ModuleClassResponse | 200 |

Gợi ý: khóa/kiểm tra kỳ chưa kết thúc/chưa khóa, People lấy STUDYING/chưa xóa, Curriculum map CTĐT, Enrollment cung cấp lịch sử đầy đủ. Runtime dùng facade thật mọi profile, không có DEV_FIXTURE. Không SV có thể trả rỗng; có SV mà thiếu năm/mapping/lịch sử đầy đủ trong phạm vi khóa mới trả 503/4317. Nguồn Enrollment.Planning đã có implementation thật; thông tin phạm vi tại mục 7.3.

k=2×(năm đầu năm học đích−năm nhập học)+số kỳ. Thống kê hỗ trợ kỳ 1 và kỳ 2 với cả hai dạng mã kỳ mô tả ở mục 6. REQUIRED đúng kỳ là on-time; FAILED chưa đạt ngoài kỳ là retake; recommendSemester<k và chưa có lần học là missed. COMPLETED/REGISTERED trước hoặc tại kỳ đích bị loại, DROPPED không phải chưa từng đăng ký; bỏ lịch sử tương lai, khử trùng sinh viên theo môn, không lọc theo User/endYear dự kiến. recommendedClassCount=ceil(expectedStudentCount/defaultCapacity), với defaultCapacity lấy từ SystemConfig, chưa trừ sức chứa lớp đã mở; existingClassCount đếm mọi lớp khác CANCELLED kể cả soft delete. Không dùng thống kê thay kiểm tra quyền đăng ký từng SV.

API gợi ý và tạo lô phục vụ thao tác mở lớp độc lập ở tab Lớp học phần. Tab Xếp lịch gọi trực tiếp API phương án tại mục 7.1; BE tự tính số lớp dự kiến từ gợi ý hoặc nhận số lớp bổ sung đã chọn.

Tạo lô ví dụ:

```json
{"subjects":[{"subjectId":1,"confirmAdditionalClasses":false,"classes":[{"maxCapacity":80},{"maxCapacity":50},{}]}]}
```

subjects/classes không rỗng/null/không phần tử null; mỗi subjectId dương xuất hiện một lần. maxCapacity bỏ field dùng defaultCapacity hiện hành (nguồn khởi tạo 80); nếu gửi thì chuyển về Integer theo quy ước mục 1, phải dương và <=maximumCapacity hiện hành. null hoặc giá trị không chuyển đổi được bị từ chối. Không nhận lecturerId/room/schedule/status. Khóa kỳ → môn ACTIVE/chưa xóa có khóa đọc → xác nhận lớp đã có → cấp mã/STT → lưu cả lô trong một transaction. Có lớp khác CANCELLED cần confirmAdditionalClasses=true sau khi người dùng xác nhận; 409/4313 chưa lưu một phần lô, gửi lại toàn bộ lô.

BE ghép `MC`, ID kỳ, mã học phần và STT lớp có ít nhất ba chữ số, ví dụ `MC15CSDL0237001`. Với mã học phần bắt đầu bằng chữ cái và chỉ gồm chữ cái A–Z, a–z hoặc chữ số, BE chỉ thêm `-` trước STT từ 1000 trở lên để tránh trùng mã, ví dụ `MC15CSDL0237-1000`. Mã học phần cũ ngoài dạng này có `-` ở hai đầu mã học phần để phân cách với ID kỳ và STT. STT tiếp tục theo lịch sử hủy/ẩn và mã lớp đã cấp được giữ nguyên. Lớp mới UNSCHEDULED, currentSize=0, lecturerId/lecturerName=null, schedules=[]. Có thể mở từ danh mục môn ACTIVE khi gợi ý 503; không bắt buộc gợi ý thành công. Hết thời gian đăng ký SV không đồng nghĩa cấm admin mở lớp; điều kiện là kỳ chưa kết thúc/isLocked=false.

Search keyword mã lớp, semesterId/subjectId/lecturerId dương, status, page/size; AND, trim/escape wildcard, id DESC; loại soft delete nhưng giữ CANCELLED. Danh sách trả ModuleClassSimpleResponse gồm id, moduleClassCode, subjectCode, subjectName, credits, semesterCode, lecturerName, maxCapacity, currentSize và status. Search không tải lịch và không trả schedules, semesterId/subjectId/lecturerId, classSequence hoặc dataSource; PageResponse và query giữ nguyên. lecturerName có thể null khi chưa phân công.

GET chi tiết theo ID vẫn trả ModuleClassResponse đầy đủ, gồm các ID tham chiếu, classSequence, dataSource=DATABASE và schedules. Tên môn lịch sử đọc qua Curriculum, tên giảng viên qua People nếu có ID; không lọc mất giảng viên INACTIVE. schedules đọc lịch thật chưa xóa theo lô, có thêm roomId; lịch mới dùng startDate=endDate là ngày học thực tế. Các response tạo/sửa/hủy/công bố và lịch chính thức vẫn dùng ModuleClassResponse.

PATCH {maxCapacity,reason}: cả hai bắt buộc, reason không blank, maxCapacity sau chuyển Integer theo mục 1 phải dương, <=maximumCapacity hiện hành và >=currentSize; khóa kỳ rồi lớp, giữ mã/giảng viên/status. Khi tăng maxCapacity, khóa và đọc lại mọi phòng đã xếp; không đủ sức chứa trả 409/4331 và giữ nguyên lớp. Cancel {reason} cũng cần kỳ chưa kết thúc/chưa khóa, lớp chưa CANCELLED/COMPLETED. currentSize>0 chặn 4323; sĩ số 0 vẫn cần nguồn lịch sử đầy đủ xác nhận chưa có bất kỳ Enrollment kể cả DROPPED/soft delete, thiếu nguồn trả 503/4325. Hủy đổi CANCELLED và xóa mềm lịch trong cùng transaction, giữ mã/STT/record và lịch sử. Sửa/hủy lại CANCELLED trả 409/4321; COMPLETED chỉ xem, thao tác sửa/hủy trả 409/4335. Chưa có restore/delete/transfer endpoint.

### 7.1. Xếp thời khóa biểu tự động

Bảng giờ học cố định dùng chung cho lịch chính thức và phương án nháp:

| Ca | Khoảng tiết | startTime | endTime |
|---|---|---|---|
| 1 | 1–3 | 07:00 | 09:25 |
| 2 | 4–6 | 09:30 | 11:55 |
| 3 | 7–9 | 12:35 | 15:00 |
| 4 | 10–12 | 15:05 | 17:30 |

ClassScheduleResponse và từng phần tử allocation.sessions có thêm startTime/endTime dạng chuỗi HH:mm theo giờ học tại Việt Nam, không gắn ngày hoặc offset và không chuyển sang UTC. ClassScheduleResponse có thêm shift (1–4). Lịch cũ chỉ được ánh xạ khi khoảng tiết khớp nguyên một ca; khoảng khác giữ nguyên tiết, trả shift/startTime/endTime=null. Buổi chẩn đoán chưa có ca hợp lệ cũng trả giờ null. Giờ được suy từ bảng ca khi dựng response, không lưu thêm cột giờ hoặc thay dữ liệu lịch/seed; ràng buộc xếp lịch vẫn tính theo ca/tiết.

Nguồn: [TimetableController](../../src/main/java/com/eduhub/scheduling/api/controller/TimetableController.java). Mọi API dưới đây nhận Jwt qua AuthenticationPrincipal và kiểm tra User/phiên qua IdentityFacade, kể cả khi gọi service trực tiếp. TODO(AUTHORIZATION): chưa áp dụng ma trận quyền role. Không tạo Enrollment hoặc dùng nhu cầu giao nhau sinh viên để chấm điểm.

| Method | URL | Request / Data | HTTP |
|---|---|---|---|
| POST | /api/v1/semesters/{semesterId}/timetable-plans | CreateTimetablePlanRequest → TimetablePlanResponse | 202 |
| GET | /api/v1/timetable-plans/{planId} | TimetablePlanResponse | 200 |
| POST | /api/v1/timetable-plans/{planId}/stop | Không body → TimetablePlanResponse | 200 |
| POST | /api/v1/timetable-plans/{planId}/apply | ApplyTimetablePlanRequest → TimetablePlanResponse | 200 |
| GET | /api/v1/semesters/{semesterId}/timetable | TimetableResponse, lịch chính thức | 200 |

Lần đầu gửi `{}`. Nếu kỳ chưa có lớp đã xếp và `additionalSubjects` vắng mặt hoặc là `null`, BE lấy nguồn gợi ý mở lớp và tính `max(0, recommendedClassCount - existingClassCount)` cho từng học phần. Các lớp `UNSCHEDULED` đã lưu cũng đi vào bộ giải. Lượt bổ sung gửi ví dụ `{"additionalSubjects":[{"subjectId":1,"additionalClassCount":2}]}`. Số lớp phải là số nguyên dương và mỗi học phần xuất hiện một lần. Danh sách rõ ràng, kể cả `[]`, chỉ dùng số lớp do học vụ chọn và lớp chưa xếp đã có. Khi kỳ đã có lớp được xếp và request bỏ `additionalSubjects`, BE chỉ xếp các lớp `UNSCHEDULED` đã lưu. Sức chứa lớp dự kiến lấy từ cấu hình mặc định khi tạo phương án; client chỉ gửi học phần và số lớp.

Backend giữ cố định lớp `SCHEDULED` hoặc `OPEN` có lịch chính thức, xét xung đột với lịch trong và ngoài kỳ. Trường `pinnedModuleClassIds` tương thích client cũ chỉ chấp nhận ID thuộc nhóm lớp đã được BE giữ. Lớp đã xếp giữ nguyên buổi, phòng, giảng viên, sức chứa, trạng thái và đợt học. Nếu đợt 2 đã có lịch, ngày bắt đầu đợt đó được giữ. Thiếu bản áp dụng để đối chiếu hoặc lịch cố định không khớp trả `400/4332`.

Chỉ tạo/áp dụng trước ngày `registrationStart` theo giờ Việt Nam, kỳ chưa khóa/chưa kết thúc. Các lớp chưa hủy/chưa xóa phải có `currentSize=0` và trạng thái `UNSCHEDULED`, `SCHEDULED` hoặc `OPEN`. Phương án cần ít nhất một lớp chưa xếp đã lưu hoặc một lớp dự kiến. Từ đúng ngày `registrationStart` trả `409/4338`. Mỗi môn cần tổng tiết dương, giảng viên `ACTIVE` có môn có thể dạy và phòng `ACTIVE` đủ sức chứa. Thiếu dữ liệu trả `400/4332` kèm `errors` theo môn/lớp. Thiếu nguồn gợi ý đủ tin cậy cho lượt tự động trả `503/4317`; lượt gửi số lớp bổ sung rõ ràng vẫn dùng danh mục môn và dữ liệu xếp lịch hiện hành. Số lớp dự kiến và tổng số buổi chịu giới hạn tài nguyên trước khi chạy.

Quy tắc: bốn ca 1–3/4–6/7–9/10–12, thứ Hai–thứ Bảy; số ca mỗi lớp = ceil(totalTeachingPeriods/3). Chia môn toàn kỳ thành ceil(N/2) và floor(N/2); mọi lớp cùng môn cùng đợt. Đợt 1 bắt đầu thứ Hai đầu tiên không trước startDate, mọi lớp trong đợt bắt đầu cùng tuần. Tuần tính thứ Hai–Chủ nhật, 2–4 ca/tuần/lớp, tối đa một ca/ngày, chỉ tuần cuối được một ca; không có tuần nghỉ giữa môn. Sau tuần kết thúc lớp cuối đợt 1 là hai tuần lịch đầy đủ không giảng dạy, rồi đợt 2 bắt đầu thứ Hai. Một môn chỉ dùng đợt 1; kỳ không có lớp trả lỗi. Mọi buổi trong khoảng ngày kỳ. Giãn ngày, giữ ổn định thứ/ca/phòng, giảm ca trống và cân tải giảng viên trong phương án là ưu tiên mềm; không có định mức dạy cứng hoặc cấu hình giờ thực tế bốn ca.

Timefold chạy nền một tác vụ toàn hệ thống. Tác vụ chốt bản chụp đầu vào trước khi chạy và chỉ ghi kết quả tốt nhất khi bộ giải kết thúc. Các trạng thái là `QUEUED` → `RUNNING` → `FEASIBLE` hoặc `NO_FEASIBLE_SOLUTION`; yêu cầu dừng qua `STOP_REQUESTED` đến `STOPPED`; lỗi dùng `FAILED`; quá hạn dùng `INTERRUPTED`; áp dụng dùng `APPLIED`. `NO_FEASIBLE_SOLUTION` nghĩa là chưa tìm được lịch hợp lệ trong ngân sách. Tác vụ bị ngắt hoặc restart không tự tiếp tục; được đánh dấu `INTERRUPTED` sau hạn ngân sách cộng 120 giây và lần quét phục hồi, rồi tạo phương án mới. Quá trình tạo, chạy, dừng hoặc lỗi tác vụ giữ nguyên lịch chính thức.

`TimetablePlanResponse` trả `draftModuleClasses` cho lớp dự kiến, gồm `draftClassId` dương có phạm vi trong phương án, `moduleClassCode` dự kiến, `subjectId`, `subjectCode` và `maxCapacity`. Phương án cũ giữ mã lớp dự kiến đã lưu khi áp dụng nếu kỳ, học phần và STT tính lại vẫn khớp. Trong `allocation.sessions`, buổi lớp dự kiến có `moduleClassId=null` và `draftClassId` tương ứng; buổi lớp đã lưu có `moduleClassId` và `draftClassId=null`. `moduleClassIdsToSchedule` chỉ chứa ID thật của lớp được xếp trong lượt này. FE lọc xem trước theo danh sách ID thật và các `draftClassId`. Bước xem trước chỉ có **Áp dụng lịch** khi `canApply=true`; dùng `revision` mới nhất cho `expectedRevision`. FE theo dõi `state` khi đang chạy và hiển thị `violations` nếu kết quả cuối chưa hợp lệ.

Áp dụng khóa kỳ → phương án → lớp → giảng viên → môn → phòng. BE dựng lại đầu vào từ lịch hiện tại và số lớp, sức chứa đã xem trước, đối chiếu fingerprint và kiểm tra lại hạn đăng ký. Trong một transaction, BE tạo các lớp dự kiến, cấp ID thật, lưu lịch và chuyển các lớp vừa xếp sang `SCHEDULED`, rồi đánh dấu phương án `APPLIED`. Lịch và trạng thái lớp cố định được giữ nguyên. Response sau áp dụng có `draftModuleClasses=[]` và `moduleClassIdsToSchedule` chứa đầy đủ ID thật để mở đăng ký. Gọi lại phương án `APPLIED` chỉ đọc kết quả. Revision hoặc bản chụp thay đổi trả `409/4336`; trạng thái không cho phép hoặc lịch vi phạm ràng buộc trả `409/4335` hoặc `4337`. Tạo phương án, chạy, dừng và thất bại đều giữ DB lớp học phần như trước khi chạy.

ModuleClassStatus bổ sung CLOSED (đóng đăng ký, chốt danh sách) và COMPLETED (đã qua ngày cuối lịch giảng dạy, không biểu thị điểm/đạt môn). Scheduler mặc định quét mỗi phút: OPEN chuyển CLOSED sau hết ngày registrationEnd; CLOSED chỉ chuyển COMPLETED khi có giảng viên, đủ số ca hợp lệ và đã qua ngày buổi cuối của chính lớp. Không hoàn tất lớp thiếu lịch hoặc CANCELLED/UNSCHEDULED/SCHEDULED. UC-24 chỉ chuyển SCHEDULED; công bố OPEN và đăng ký/hủy được mô tả ở mục 7.2–7.3. Không xóa lịch chính thức sau kỳ.

Unit test không chứng minh transaction, cạnh tranh PostgreSQL, migration hay hiệu năng mọi quy mô; chưa chạy integration test hoặc database thật.

### 7.2. Công bố và thu hồi công bố lớp học phần

Nguồn: ModuleClassController và ModuleClassPublicationService. Hai API nhận Jwt từ SecurityContext, kiểm tra User/phiên qua IdentityFacade; phân quyền role và audit database vẫn hoãn.

| Method | URL | Request / Data |
|---|---|---|
| POST | /api/v1/semesters/{semesterId}/module-classes/publish | ModuleClassPublicationRequest → ModuleClassPublicationResponse |
| POST | /api/v1/semesters/{semesterId}/module-classes/withdraw-publication | ModuleClassPublicationRequest → ModuleClassPublicationResponse |

Gửi danh sách ID khác rỗng để chọn lớp cụ thể, ví dụ `{"moduleClassIds":[101,102]}`. Với `selectAll=true`, bỏ `moduleClassIds` hoặc gửi `[]`. ID phải dương và khác null, ID lặp được gộp. selectAll công bố chọn mọi lớp SCHEDULED chưa xóa, selectAll thu hồi chọn mọi lớp OPEN chưa xóa; không phụ thuộc trang FE. Danh sách ID cụ thể phải cùng kỳ. Tập rỗng khi selectAll trả thành công, changedClassCount=0.

Công bố/thu hồi chỉ được thực hiện khi kỳ chưa khóa/chưa kết thúc và chưa qua ngày registrationEnd theo giờ Việt Nam. Công bố trước ngày registrationStart không cho sinh viên đăng ký sớm. Công bố kiểm tra cả tập trước khi ghi: SCHEDULED, sĩ số 0, có giảng viên hoạt động dạy được môn, lịch chính thức đủ buổi/ngày/ca hợp lệ, phòng hoạt động đủ theo maxCapacity dương đã lưu và không trùng phòng/giảng viên với lịch hiệu lực. Dùng lịch thật, không chạy solver và không coi phương án nháp là lịch chính thức. Một lớp lỗi thì từ chối toàn yêu cầu, không công bố một phần; 409/4340 giữ errors theo moduleClasses[ID].

Thành công chuyển SCHEDULED → OPEN, giữ giảng viên/lịch/ngày đăng ký. Thu hồi OPEN → SCHEDULED chỉ khi currentSize=0 và nguồn Enrollment thật xác nhận không còn REGISTERED; lượt DROPPED không chặn thu hồi. Một lớp còn đăng ký thì không thu hồi phần còn lại. Không tự hủy đăng ký hoặc xóa lịch. Gửi lại ID đã OPEN khi công bố hoặc SCHEDULED khi thu hồi không đổi trạng thái lần nữa. Response gồm semesterId, changedClassCount và moduleClasses với sĩ số/sức chứa hiện tại.

Trong tab Xếp lịch, nhãn thao tác là **Mở đăng ký** và dùng API `publish`. Sau khi áp dụng, gửi `moduleClassIds` lấy từ `moduleClassIdsToSchedule` để mở đăng ký đúng các lớp vừa xếp. Nếu áp dụng nhiều lượt trước khi mở, FE có thể gửi cả các lớp `SCHEDULED` còn chờ mở từ những lượt trước. Nếu cần thêm lớp trước `registrationStart`, lớp `OPEN` sẵn có vẫn được giữ cố định và tiếp tục ở trạng thái `OPEN`. Thu hồi công bố là thao tác độc lập và không phải một bước của luồng bổ sung. Từ ngày `registrationStart`, BE chặn tạo và áp dụng phương án mới. PUT kỳ chặn thay `registrationStart`/`registrationEnd` bằng `409/4341` nếu có lớp `OPEN`/`CLOSED`/`COMPLETED`; gửi ngày không đổi vẫn được phép. TODO(REGISTRATION_EXTENSION): gia hạn hoặc mở lại sẽ có use-case riêng để đồng bộ ngày, trạng thái lớp và danh sách đăng ký.

### 7.3. Sinh viên đăng ký và hủy đăng ký học phần

Nguồn: EnrollmentController, EnrollmentApplicationService. Mọi API nhận principal Jwt, kiểm tra tài khoản ACTIVE/phiên DB, tìm Student bằng User ID phía server. Không nhận Student ID tùy chọn. Hồ sơ phải STUDYING/chưa xóa, đủ mapping CTĐT và thuộc khóa mới được hỗ trợ. Chưa suy buộc thôi học từ chuỗi cảnh báo; đánh giá học vụ giữ phạm vi riêng.

| Method | URL | Request / Data |
|---|---|---|
| GET | /api/v1/students/me/registration | StudentRegistrationPageResponse, tự chọn kỳ cho trang Đăng ký học phần |
| GET | /api/v1/students/me/registration/schedule-options | StudentRegistrationScheduleOptionsResponse, dữ liệu cho popup thử xếp lịch |
| GET | /api/v1/students/me/semesters/{semesterId}/registration | EnrollmentRegistrationOptionsResponse, giữ trong giai đoạn chuyển FE sang API mới |
| POST | /api/v1/students/me/enrollments | `{moduleClassId}` → EnrollmentRegistrationResponse |
| POST | /api/v1/students/me/enrollments/{enrollmentId}/drop | Không body → EnrollmentRegistrationResponse |

GET trang đăng ký dùng `Cache-Control: no-store`. BE chọn kỳ chưa xóa mới nhất theo ngày bắt đầu học. Khi quản trị tạo kỳ mới, trang chuyển sang kỳ đó ngay cả khi chưa có lớp công bố. Sinh viên xem lại kết quả của kỳ đã đăng ký trong thời gian kỳ đó còn là kỳ mới nhất. Kỳ đang học có thể khác kỳ trên trang đăng ký.

- Với `PREVIEW`, đợt đăng ký chưa bắt đầu. FE hiển thị tổng quan và các lớp đã công bố đủ điều kiện để xem trước, đồng thời vô hiệu hóa đăng ký/hủy.
- Với `OPEN`, kỳ chưa khóa và ngày hiện tại thuộc khoảng đăng ký tính cả hai đầu mút theo giờ Việt Nam. FE cho thao tác với lớp đủ điều kiện. Lớp đầy vẫn hiện với nhãn “Hết chỗ”.
- Với `CLOSED`, đợt đăng ký đã hết hạn hoặc kỳ đã bị khóa. FE hiển thị tổng quan và mục Đã đăng ký ở chế độ chỉ xem. Hai nhóm gợi ý trả mảng rỗng.
- Với `NO_PERIOD`, hệ thống chưa có kỳ chưa xóa. FE hiển thị “Chưa có đợt đăng ký học phần mới”. HTTP 200, `semester` và ba giá trị tín chỉ là null, các danh sách môn, đăng ký và cảnh báo là mảng rỗng.

Ở `PREVIEW` và `OPEN`, khi hai nhóm môn và `enrollments` đều rỗng, FE vẫn hiển thị thông tin kỳ và hiện “Chưa có lớp phù hợp với bạn trong đợt này”. Dùng Học vụ cá nhân để xem các kỳ đã qua.

Khi có kỳ, `semester` gồm semesterId/semesterName/registrationStart/registrationEnd. Tính kỳ trong lộ trình theo `2 × (năm bắt đầu năm học − năm nhập học) + số kỳ`. `neededSubjects` gồm môn đúng kỳ lộ trình, môn bắt buộc quá kỳ chưa đạt hoặc môn đã trượt và chưa đạt. `advanceSubjects` gồm môn của kỳ lộ trình liền sau đã đủ tiên quyết. Loại môn đã đạt và môn đang REGISTERED ở kỳ khác, ưu tiên nhóm cần học nếu cùng thỏa hai nhóm. Chỉ trả môn có lớp OPEN trong kỳ đang xét, kể cả lớp đã hết chỗ. Mỗi môn có subjectId/subjectCode/subjectName/subjectType/credits, prerequisitesMet/missingPrerequisites và classes.

Mỗi lớp trong `classes` có `moduleClassId`, `moduleClassCode`, `lecturerName`, `remainingSeats` và `enrollmentId`. Dùng `moduleClassId` để đăng ký và `enrollmentId` để hủy. BE kiểm tra trùng lịch khi nhận yêu cầu đăng ký.

`enrollments` của trang lấy theo kỳ đang hiển thị. `PREVIEW` và `OPEN` trả lượt `REGISTERED` chưa xóa. `CLOSED` còn trả lượt `COMPLETED` và `FAILED` chưa xóa để sinh viên xem lại kết quả đăng ký sau khi đã ghi điểm. Mỗi lượt có `enrollmentId`, `subjectId`, `subjectCode`, `subjectName`, `moduleClassId`, `moduleClassCode`, `credits` đã lưu và `lecturerName` theo phân công hiện tại của lớp. `lecturerName` có thể là `null` khi lớp chưa có giảng viên hoặc hồ sơ giảng viên không còn tra được. Danh sách này vẫn trả một lượt đang hiệu lực khi môn đã nằm ngoài hai nhóm gợi ý.

Tổng quan dùng `registeredCredits` (tổng tín chỉ đã lưu của các lượt trong `enrollments`), `minimumCredits`, `maximumCredits`, `warnings` và `scope`. Ngày công bố và mốc đăng ký dùng quy tắc tại mục 7.2. Với GET cũ theo semesterId, response vẫn gồm danh sách phẳng moduleClasses và enrollments của kỳ (kể cả DROPPED), registrationAllowed phản ánh ngày/cờ khóa.

**Popup Xếp lịch theo ý thích của bạn** gọi `GET /api/v1/students/me/registration/schedule-options` khi mở. API dùng `Cache-Control: no-store` và áp dụng cùng quy tắc chọn kỳ, lọc môn và lấy lớp đã công bố như GET trang đăng ký. Response có `semesterId`, `minimumCredits`, `maximumCredits`, `neededSubjects` và `advanceSubjects`. Mỗi môn có `subjectId`, `subjectCode`, `subjectName`, `credits` và `classes`. Mỗi lớp có `moduleClassId`, `moduleClassCode`, `remainingSeats` và `schedules` theo `ClassScheduleResponse`, gồm toàn bộ buổi học của lớp. Với kỳ `CLOSED`, API vẫn trả ID kỳ và giới hạn tín chỉ, hai nhóm môn là mảng rỗng. Khi chưa có kỳ, `semesterId`, `minimumCredits` và `maximumCredits` là `null`, hai nhóm môn là mảng rỗng.

FE bắt đầu kế hoạch nháp từ danh sách chọn rỗng và xử lý chọn lớp, xóa kế hoạch, dựng lưới lịch, đếm tín chỉ và cảnh báo ngay trong popup. Dùng `subjectId` để phát hiện chọn nhiều lớp của cùng môn và dùng dữ liệu ngày, tiết trong `schedules` để kiểm tra trùng. Bản nháp chỉ tồn tại ở FE. Việc đăng ký thật tiếp tục qua API đăng ký của trang chính.

Đăng ký và hủy dùng chung registrationStart..registrationEnd, gồm cả hai ngày theo applicationClock giờ Việt Nam, kỳ không khóa. Lớp phải OPEN, có lịch và giảng viên. Đăng ký mới áp dụng phạm vi môn cần học và học vượt tối đa một kỳ như GET trang đăng ký. Ngoài phạm vi trả 409/4415. Mọi tiên quyết trực tiếp phải có lượt COMPLETED; đang học không tính đạt. Đã đạt môn thì không đăng ký lại; có REGISTERED cùng môn ở lớp/kỳ khác chưa có kết quả cũng bị chặn. Chưa học, chỉ có DROPPED hoặc đã FAILED mà chưa từng đạt được đăng ký nếu đáp ứng các điều kiện khác. Hủy lượt hiện có theo điều kiện hủy, kể cả khi môn hiện nằm ngoài phạm vi đăng ký mới. Chưa có học cải thiện, tương đương hoặc đăng ký ngoài CTĐT.

Trùng lịch xét giao ngày thực tế và khoảng tiết với mọi lớp đang REGISTERED, hỗ trợ cả lịch lặp cũ; cùng thứ/ca nhưng khác đợt ngày không mặc định trùng. Lỗi 4410 nêu mã lớp, ngày và tiết. Tổng tín chỉ dùng snapshot của lượt REGISTERED trong kỳ: vượt maximumCredits từ chối, dưới minimumCredits vẫn thành công và trả warnings. Đăng ký lại sau FAILED/DROPPED tạo lượt mới, lấy tín chỉ đang áp dụng của môn; không sửa tín chỉ lượt cũ. Hủy chuyển DROPPED, lưu droppedAt và giảm sĩ số, không xóa bản ghi. Không cho hủy đăng ký người khác; ID không thuộc sinh viên trả 404/4401.

Khóa theo thứ tự kỳ (đọc) → Student gốc → ModuleClass → Subject khi đăng ký; các facade ghi/khóa dùng MANDATORY, tham gia transaction consumer. Khóa Student tuần tự hóa hai yêu cầu của một sinh viên; khóa lớp bảo vệ chỗ cuối và sĩ số. Lưu Enrollment và tăng/giảm currentSize cùng transaction. Unique database bảo vệ REGISTERED theo sinh viên–môn–kỳ. Gửi lại đăng ký đang hiệu lực cùng lớp trả lượt hiện có, không tăng sĩ số; hủy lại DROPPED trong thời gian hợp lệ không giảm tiếp. Unit test chỉ kiểm tra điều phối/quy tắc, chưa xác nhận khóa/rollback PostgreSQL thực tế.

EnrollmentRegistrationResponse gồm enrollment, registeredCredits, minimumCredits, maximumCredits, warnings và scope. Sau khi POST thành công, FE tải lại GET trang đăng ký để đồng bộ số chỗ, danh sách đã đăng ký và tổng tín chỉ. EnrollmentResponse giữ các trường điểm (chưa nhập thì null), semesterId, subjectId, droppedAt. REGISTERED là đã đăng ký/đang học; COMPLETED là đã đạt, khác ModuleClass.COMPLETED chỉ hết lịch giảng dạy.

Phạm vi dữ liệu cấu hình bằng ENROLLMENT_FIRST_SUPPORTED_ADMISSION_YEAR. scope gồm firstSupportedAdmissionYear và notice bắt buộc FE hiển thị rằng chưa bao gồm sinh viên chưa chuyển dữ liệu. Gợi ý mở lớp chỉ tính khóa trong phạm vi, bổ sung firstSupportedAdmissionYear/excludedStudentCount/scopeNotice trên từng kết quả và message ở envelope, kể cả danh sách rỗng. historyComplete chỉ xác nhận lịch sử trong phạm vi đó. TODO(ENROLLMENT_LEGACY_HISTORY): đối soát/chuyển lịch sử khóa cũ trước mở rộng; không coi bảng rỗng là chưa học cho mọi sinh viên. Thiếu năm/mapping vẫn trả lỗi dữ liệu rõ ràng.

Cấu hình quy chế và phạm vi bắt buộc nằm trong [cấu hình backend](../../src/main/resources/application.yaml); FE dùng ngưỡng và scope do response trả về. TODO(AUTHORIZATION)/TODO(AUDIT_LOG) vẫn hoãn; kiểm tra ownership và tài khoản/phiên đã thực hiện ngay.

Mã lỗi: 4340 tập công bố/thu hồi không hợp lệ; 4341 khoảng đăng ký đang dùng; 4406 hồ sơ không đủ điều kiện; 4407 ngoài phạm vi khóa; 4408 ngoài CTĐT; 4409 đã đạt môn; 4410 trùng lịch; 4411 vượt tín chỉ; 4412 lớp không OPEN; 4413 dữ liệu chưa đủ; 4414 cấu hình sai; 4415 ngoài phạm vi môn được đăng ký của kỳ. Tiên quyết, hết chỗ và trùng đăng ký dùng 4403/4404/4405. 4402 dùng khi chưa tới ngày đăng ký, hết hạn hoặc kỳ khóa; xử lý theo mã lỗi.

### 7.4. Xem và xuất danh sách sinh viên từng lớp học phần

Nguồn: [ModuleClassRosterController](../../src/main/java/com/eduhub/scheduling/api/controller/ModuleClassRosterController.java). Admin học vụ và giảng viên dùng chung API, service và mẫu XLSX. Chỉ xuất từng lớp, không có xuất danh sách các lớp của kỳ, xuất nền hoặc tác vụ chờ tải.

| Method | URL | Request / Data |
|---|---|---|
| GET | /api/v1/semesters/{semesterId}/module-classes/export-options | ModuleClassRosterSearchRequest query → `PageResponse<ModuleClassSimpleResponse>` |
| GET | /api/v1/module-classes/{moduleClassId}/roster | ModuleClassRosterResponse gồm moduleClass và students |
| POST | /api/v1/module-classes/{moduleClassId}/students/export | ExportModuleClassStudentsRequest → XLSX bytes, HTTP 200 |

Cả ba API lấy Jwt qua AuthenticationPrincipal, chặn principal null, yêu cầu JWT ACCESS và kiểm tra tài khoản ACTIVE/chưa xóa/không khóa tạm cùng phiên DB qua IdentityFacade. Vai trò lấy từ tài khoản hiện tại trong DB: ACADEMIC_ADMIN xem/xuất mọi lớp hợp lệ trong kỳ; LECTURER chỉ xem/xuất lớp có lecturer_id đúng hồ sơ liên kết với User ID đã xác thực. Student, System Admin và vai trò khác trả 403/4001. Thiếu hồ sơ giảng viên chưa xóa cũng trả 403, không chuyển thành phạm vi toàn kỳ. Không lọc trạng thái hồ sơ giảng viên khi đọc lớp đã phân công, để vẫn xem được lịch sử. API chi tiết và xuất đều kiểm tra lại phân công; sửa ID lớp không vượt được giới hạn. Role/User ID/Lecturer ID do client gửi không quyết định quyền.

FE tìm kỳ bằng GET /api/v1/semesters?keyword=..., chọn semesterId rồi gọi export-options. Query gồm keyword/page/size, mặc định 0/20; page>=0, size>=1, ID giảm dần. keyword tìm chuỗi con trong mã lớp hoặc mã/tên học phần, trim/không phân biệt hoa thường và escape ký tự LIKE. Bộ lọc kỳ, phạm vi giảng viên, lớp chưa xóa và khác CANCELLED luôn kết hợp bằng AND tại truy vấn, trước phân trang. Kỳ không có/đã xóa trả 404/4305; không có lớp trả trang rỗng. Thay kỳ/từ khóa đưa page về 0. Từ danh sách, chọn ID lớp để xem roster rồi xuất. Các API quản lý lớp, lịch chính thức và tìm lớp cũ vẫn giữ phạm vi/phân quyền trước đây; FE của UC này phải dùng đúng API trong bảng trên.

moduleClass trong roster dùng ModuleClassResponse hiện có, gồm thông tin học phần, giảng viên và lịch. students là ModuleClassStudentResponse[] gồm enrollmentId/studentId/studentCode/fullName/componentScore1/componentScore2/processScore/note. Một dòng tương ứng một lượt học REGISTERED/COMPLETED/FAILED chưa xóa; loại DROPPED và lượt xóa mềm. Giữ tên/MSSV hiện tại từ People, kể cả hồ sơ lịch sử đã ẩn/ngừng học hoặc tài khoản bị khóa. Không tải email/CCCD hoặc áp lại điều kiện được đăng ký cho danh sách đã có. Thiếu hồ sơ liên kết trả 503/4413, không âm thầm bỏ dòng. Sắp MSSV tăng dần, bằng mã theo Enrollment ID. Điểm đọc đúng giá trị đã lưu; chưa nhập giữ null, không tính lại quá trình. note đọc từ lượt học, dữ liệu cũ/chưa ghi chú trả chuỗi rỗng; nguồn ghi tại mục 7.5.

POST xuất nhận body `{}` để lấy đủ sáu cột theo thứ tự STUDENT_CODE, FULL_NAME, COMPONENT_SCORE_1, COMPONENT_SCORE_2, PROCESS_SCORE, NOTE. Hoặc gửi `{"columns":["STUDENT_CODE","FULL_NAME","PROCESS_SCORE","NOTE"]}`: giữ thứ tự client chọn, bắt buộc có STUDENT_CODE và FULL_NAME; null/rỗng/phần tử null/trùng/mã lạ hoặc mã cột dạng số/boolean trả 400/1001. Lỗi lựa chọn cột hợp lệ về JSON nhưng thiếu cột bắt buộc/trùng có errors.columns. Không xuất thêm điểm thi, điểm tổng kết hoặc thông tin hồ sơ khác.

File có thông tin kỳ/lớp/học phần/giảng viên, số sinh viên và thời điểm xuất từ applicationClock. MSSV ghi ô text giữ số 0 đầu; điểm có giá trị ghi ô số, null để ô trống; ghi chú có nội dung ghi ô text, ghi chú rỗng để ô trống. Không ghi công thức từ dữ liệu người dùng. Lớp rỗng vẫn trả XLSX có metadata/header và thông báo "Chưa có sinh viên đăng ký". Kỳ đã kết thúc/isLocked hoặc lượt học khóa điểm không chặn thao tác đọc. Lớp không có/đã xóa trả 404/4301, CANCELLED trả 409/4321; kỳ đã xóa trả 404/4305 sau kiểm tra quyền lớp.

Xuất đồng bộ, không tạo hoặc sửa dữ liệu nghiệp vụ. ModuleClassRosterService tải snapshot DTO trong transaction read-only REPEATABLE_READ; các facade tham gia transaction đó. ModuleClassExportService dựng XLSX sau khi transaction đọc kết thúc. Response có Content-Disposition: attachment; filename=module-class-<ID>-students.xlsx và Cache-Control: no-store. FE đọc blob khi thành công, JSON ApiResponse khi lỗi; tạo file thất bại trả 500/4342 với thông báo cho thử lại. Tải lại luôn đọc nguồn hiện tại và kiểm tra quyền lại. Không áp điều kiện đầy đủ lịch sử khóa cũ của nguồn Planning để suy thêm sinh viên chưa có trong bảng đăng ký; danh sách chỉ phản ánh các lượt hệ thống đang quản lý.

Application log xuất ghi actor User ID, thời điểm, lớp, kết quả GENERATED/DENIED/FAILED; thành công có thêm kỳ, cột chọn và số dòng. GENERATED chỉ xác nhận tạo tệp, không chứng minh trình duyệt đã nhận/lưu tệp. Không log điểm, danh sách sinh viên hoặc nội dung tệp. TODO(AUDIT_LOG): lưu audit database khi có hạ tầng chung; chưa có lịch sử xuất để tra cứu qua API. Unit test kiểm tra điều phối/quyền, predicate phạm vi và mở lại XLSX bằng POI; chưa xác nhận isolation/transaction thực tế trên PostgreSQL.

### 7.5. Giảng viên nhập điểm quá trình

Nguồn: [ProcessScoreController](../../src/main/java/com/eduhub/enrollment/api/controller/ProcessScoreController.java), ProcessScoreService. Chọn kỳ qua GET /semesters; danh sách lớp theo giảng viên dùng export-options ở mục 7.4, giữ URL cũ. Bảng điểm riêng chỉ lấy các lượt REGISTERED/chưa xóa của lớp CLOSED hoặc COMPLETED. Lớp COMPLETED chỉ hết lịch giảng dạy, không đồng nghĩa sinh viên đã đạt môn.

| Method | URL | Request / Data |
|---|---|---|
| GET | /api/v1/module-classes/{moduleClassId}/process-scores | ProcessScoreRosterResponse |
| PATCH | /api/v1/module-classes/{moduleClassId}/process-scores | UpdateProcessScoresRequest → ProcessScoreRosterResponse |
| GET | /api/v1/module-classes/{moduleClassId}/process-scores/template | XLSX bytes |
| POST | /api/v1/module-classes/{moduleClassId}/process-scores/import | Multipart file bắt buộc → ProcessScoreRosterResponse |

Mọi API nhận Jwt từ AuthenticationPrincipal, service chặn principal null/JWT PASSWORD_CHANGE và kiểm tra tài khoản/phiên DB qua IdentityFacade. Chỉ role LECTURER hiện tại trong DB được gọi; thiếu hồ sơ giảng viên chưa xóa hoặc Lecturer ID khác phân công trả 403/4001. Không dùng User ID thay Lecturer ID, không nhận danh tính người thực hiện từ client, không có ngoại lệ quyền ghi cho admin. Hồ sơ INACTIVE từng được phân công không bị tự loại theo trạng thái People. Sai phân công ghi WARN với actor User ID/Class ID, không log điểm, danh sách hoặc ghi chú. Sai giai đoạn lớp trả 409/4503; lớp/kỳ không có hoặc đã xóa dùng 404/4301, 4305.

Response gồm moduleClass: {moduleClassId,moduleClassCode,semesterId,semesterCode,lecturerId,status} và students: ModuleClassStudentResponse[]. Sắp MSSV tăng dần, rồi Enrollment ID. Lớp chưa có REGISTERED trả students=[]; chưa nhập điểm giữ null. GET chỉ đọc điểm đã lưu, không tự tính lại. Thiếu hồ sơ sinh viên trả 503/4413, không bỏ dòng. Các lượt DROPPED/COMPLETED/FAILED hoặc đã xóa không thuộc bảng nhập điểm; roster lịch sử mục 7.4 vẫn giữ phạm vi trước đây.

PATCH gửi một hoặc nhiều dòng trong students, tối đa 1000, không rỗng/null/phần tử null; enrollmentId là số nguyên JSON dương, không nhận chuỗi/số thập phân. Mỗi ID chỉ một lần và phải thuộc danh sách REGISTERED của lớp. Chỉ được sửa componentScore1, componentScore2, note; field khác bị từ chối kể cả null, bao gồm tên/MSSV, điểm quá trình/thi/tổng kết và cờ hiện diện nội bộ. Ví dụ:

```json
{"students":[{"enrollmentId":10,"componentScore1":7.5},{"enrollmentId":11,"componentScore2":0,"note":"Đã kiểm tra"}]}
```

Bỏ field giữ nguyên; gửi null xóa đúng field; điểm 0 là đã nhập. TP1/TP2 phải là số JSON 0–10, tối đa ba chữ số thập phân có nghĩa; không ép chuỗi/boolean hoặc làm tròn đầu vào để vượt kiểm tra. Ghi chú phải là chuỗi/null, tối đa 500 ký tự trước trim; trim khi lưu, null/chuỗi trắng thành chuỗi rỗng. Sau ghép field với dữ liệu cũ, đủ TP1 và TP2 thì backend tính 0,3*TP1+0,7*TP2, HALF_UP một chữ số; thiếu một thành phần thì processScore=null, không giữ kết quả cũ. Lưu riêng ghi chú được phép. Không đổi điểm thi/tổng kết hoặc trạng thái REGISTERED. Yêu cầu lặp có giá trị số tương đương không đổi timestamp nếu dữ liệu khác cũng giữ nguyên.

Template nhập là định dạng riêng, không nhận mọi file xuất chọn cột ở mục 7.4. Một sheet, metadata mã lớp tại B2 và mã kỳ tại B3 phải khớp lớp đang chọn; header dòng 5 đúng thứ tự MSSV, Họ và tên, TP1, TP2, Ghi chú; dữ liệu từ dòng 6. MSSV bắt buộc ô text giữ số 0 đầu; họ tên chỉ hiển thị, không dùng đối chiếu hoặc sửa hồ sơ. Mỗi dòng không rỗng bắt buộc có cả hai điểm; nhận ô số hoặc chuỗi số với dấu chấm/phẩy thập phân. Ghi chú trống giữ nguyên ghi chú đã lưu; xóa ghi chú qua PATCH null. Sinh viên không có trong tệp giữ nguyên. Giới hạn .xlsx không rỗng, 5 MB, tối đa 1000 vị trí dòng dữ liệu kể cả khoảng trống; không nhận nhiều sheet, công thức/ô lỗi ở bất kỳ cột dữ liệu nào hoặc dữ liệu ngoài năm cột mẫu. Không tự thêm đăng ký/sinh viên theo MSSV.

Import đối chiếu MSSV với lượt REGISTERED trong chính lớp đang chọn; mã trùng trong file hoặc không thuộc lớp đều báo lỗi. Trả 400/4504 với errors[].field dạng rows[6].componentScore1 / rows[9].studentCode; số trong ngoặc là dòng Excel thực tế. Lỗi cấu trúc/metadata từ chối toàn file; lỗi từng dòng được gom với lỗi MSSV/điểm/ghi chú, từ chối toàn bộ lô, không có kết quả thành công một phần. PATCH sai dữ liệu trả 400/4502 với errors theo students[index].field; key cấm hoặc kiểu JSON sai trả 400/1001. Tải mẫu trả Content-Disposition attachment, Cache-Control no-store; lỗi dựng tệp trả 500/4505.

Đọc snapshot REPEATABLE_READ; dựng XLSX ngoài transaction đọc. Khi ghi, khóa đọc kỳ → khóa ghi lớp, kiểm tra lại phân công/giai đoạn rồi tải lượt học; kiểm tra mọi dòng trước sửa entity, flush và commit cả lô. Import đọc Excel ngoài transaction ghi; xác thực/phân công được kiểm tra trước parse và kiểm tra lại sau khóa. Không có revision phát hiện file/giao diện cũ; cập nhật cùng field hợp lệ sau cùng ghi đè giá trị trước. Unit test kiểm tra quy tắc/điều phối, chưa xác nhận khóa/rollback/isolation PostgreSQL; không chạy migration trên database trong quá trình triển khai.

Hạn khóa thuộc Enrollment theo mục 7.8 và được kiểm tra trước khi ghi cả lô; isLocked/ngày kết thúc kỳ không phải hạn nhập điểm. API quá trình vẫn chỉ sửa REGISTERED; sau khi công bố kết quả COMPLETED/FAILED, giảng viên không sửa TP1/TP2 qua API này. TODO(AUDIT_LOG): audit trước/sau chưa triển khai. TODO(LEARNING_ATTEMPT_STATUS): xem xét đổi tên EnrollmentStatus thành LearningAttemptStatus, giữ nguyên giá trị SQL/JSON. API đọc học vụ/điểm cá nhân được mô tả riêng ở mục 7.7.

### 7.6. Xem thời khóa biểu theo tuần

Nguồn: PersonalTimetableController và PersonalTimetableQueryService. Các API GET trả WeeklyTimetableResponse trong ApiResponse, Cache-Control no-store:

| Method | URL | Phạm vi dữ liệu |
|---|---|---|
| GET | `/api/v1/students/me/semesters/{semesterId}/timetable` | Lớp của các lượt học REGISTERED/COMPLETED/FAILED chưa xóa của sinh viên hiện tại; không lấy DROPPED |
| GET | `/api/v1/lecturers/me/semesters/{semesterId}/timetable` | Lớp có lecturer_id đúng hồ sơ liên kết với User hiện tại |
| GET | `/api/v1/semesters/{semesterId}/weekly-timetable` | Một lớp học phần chưa hủy/chưa xóa trong kỳ, tìm bằng query moduleClassCode bắt buộc, phục vụ màn học vụ |

Query bắt buộc weekStartDate dạng yyyy-MM-dd, là thứ Hai, năm 1–9999. Tuần thứ Hai–Chủ nhật phải giao khoảng ngày kỳ; tuần đầu/cuối có thể giao một phần. Thiếu/sai query, ID không dương hoặc tuần ngoài kỳ trả 400/1001; kỳ không có/đã xóa trả 404/4305. FE chọn tuần hiện tại hoặc tuần đầu của kỳ rồi chuyển tuần bằng cộng/trừ bảy ngày.

API phục vụ màn học vụ dùng ModuleClassWeeklyTimetableRequest, bắt buộc thêm moduleClassCode là mã nghiệp vụ của lớp, không dùng ModuleClass ID thay mã. Khớp chính xác sau trim và không phân biệt hoa thường; không tìm chuỗi con hoặc diễn giải ký tự `%`/`_` thành wildcard. Kỳ và mã được lọc ngay tại truy vấn trước khi tải lịch. Thiếu/trống mã trả 400/1001 với errors.moduleClassCode; mã không thuộc kỳ đã chọn, không có hoặc lớp đã hủy/xóa trả 404/4301 với cùng field error. Chỉ gọi API sau khi chọn kỳ và nhập mã; đổi kỳ thì xóa kết quả cũ. Ví dụ `GET /api/v1/semesters/15/weekly-timetable?moduleClassCode=MC15CSDL0237001&weekStartDate=2026-11-16`. Hai đường lịch cá nhân vẫn dùng WeeklyTimetableRequest và không yêu cầu mã lớp.

Tất cả kiểm tra principal/JWT ACCESS và User ACTIVE/phiên DB. Sinh viên/giảng viên được xác định từ User ID phía server, không từ studentId/lecturerId trong request. Không có hồ sơ trả 404/4101 hoặc 4102; có hồ sơ nhưng chưa đăng ký/phân công trả lịch rỗng. Phạm vi áp dụng tại query; tập đăng ký rỗng không chuyển thành toàn kỳ. Không lọc giảng viên INACTIVE khi đọc phân công lịch sử. TODO(AUTHORIZATION): chưa kiểm tra role, kể cả API tra lịch lớp cho học vụ; API lịch toàn kỳ/phương án cũ ở mục 7.1 giữ nguyên giới hạn quyền trước đây. Không coi các đường self là đã hoàn tất phân quyền toàn hệ thống.

Response gồm semester, weekStartDate/weekEndDate, sessions và unscheduledClasses. Mỗi session có scheduleId, moduleClassId/code, subjectId/code/name, lecturerId/name, date/dayOfWeek, lessonOrderStart/end, shift/startTime/endTime, roomId/code/buildingCode/roomNumber. Sắp ngày → tiết bắt đầu → Class ID → Schedule ID; giờ theo bảng ca mục 7.1, lịch cũ ngoài ca giữ giờ null. unscheduledClasses dùng ModuleClassSimpleResponse, chỉ gồm lớp không có dòng lịch chính thức chưa xóa trên toàn kỳ; lớp có lịch ở tuần khác không thuộc mục này.

Với API tra theo mã, sessions và unscheduledClasses chỉ thuộc đúng lớp đã tìm thấy. Lớp chưa có lịch trả HTTP 200, sessions=[] và unscheduledClasses chứa lớp đó. Lớp có lịch nhưng tuần đang xem không có buổi trả HTTP 200, cả hai danh sách rỗng; khác lỗi 404/4301 khi không tìm thấy lớp.

Nguồn là ClassSchedule hiện hành; dòng startDate=endDate là một buổi, dòng khoảng ngày được mở rộng theo đúng thứ trong phần giao tuần và ngày kỳ. Giữ lịch lặp cũ, kể cả Chủ nhật nếu có dữ liệu. Không dùng phương án nháp, không lưu lịch cá nhân, không sửa ClassSchedule. Tải lại đọc lịch mới nhất tại snapshot REPEATABLE_READ của yêu cầu; chưa có push thời gian thực. Không yêu cầu khóa mới đã chuyển đủ lịch sử để xem các đăng ký mà hệ thống thực tế đang quản lý.

### 7.7. Học vụ cá nhân và bảng học phần theo kỳ

Nguồn: StudentAcademicController, StudentAcademicQueryService và AcademicPerformancePolicy. Các GET sau trả ApiResponse, Cache-Control no-store:

| Method | URL | Response |
|---|---|---|
| GET | `/api/v1/students/me/academic` | StudentAcademicOverviewResponse: tổng quan và dữ liệu bốn thẻ đầu trang |
| GET | `/api/v1/students/me/academic/transcript` | StudentTranscriptResponse; query semesterId tùy chọn, bỏ để xem tất cả kỳ |
| GET | `/api/v1/students/me/academic/registration?semesterId=...` | StudentSemesterRegistrationResponse: đăng ký của kỳ được chỉ định, tiên quyết và tổng tín chỉ; không có học phần mở |

Service kiểm tra principal/JWT ACCESS và User ACTIVE/phiên DB rồi lấy Student bằng User ID, không nhận danh tính sinh viên đích. Chưa kiểm tra role, TODO(AUTHORIZATION) giữ nguyên. Thao tác đọc chấp nhận hồ sơ lịch sử còn liên kết/chưa xóa, không áp điều kiện STUDYING hoặc thời gian được đăng ký. Không có Student trả 404/4101. semesterId nếu gửi phải dương, hợp lệ nhưng không có/đã xóa trả 404/4305. Không âm thầm bỏ lượt học thiếu kỳ nguồn: trả 503/4413.

Overview gồm student (hồ sơ học vụ tối thiểu, không email/CCCD), currentSemester, semesters và cumulativeGpa/currentSemesterGpa/accumulatedCredits/requiredGraduationCredits/currentRegisteredCredits. currentSemester ưu tiên kỳ đang học theo ngày Việt Nam; không có kỳ đang học thì dùng kỳ đang trong khoảng đăng ký; không có cả hai trả null, currentRegisteredCredits=null. Không tự chọn kỳ gần nhất. semesters phục vụ dropdown: các kỳ có lượt học hiển thị, cộng kỳ hiện tại, sắp ngày bắt đầu giảm dần rồi ID giảm dần. Kỳ chưa có điểm vẫn nằm trong dropdown. requiredGraduationCredits=null khi chưa có CTĐT; FE ẩn tiến độ nhưng vẫn hiển thị GPA. targetGpa giữ null khi chưa đặt, nằm trong student.

currentSemesterCourseCount/currentSemesterGradedCourseCount cho biết số lượt trong kỳ và số lượt đã có kết quả, để FE phân biệt GPA một phần với chưa có điểm. Bốn thẻ luôn là số liệu hiện tại; lọc bảng kỳ cũ không làm thay đổi chúng. Cảnh báo và lý do trong student chỉ đọc giá trị People đã lưu; null không có nghĩa đã đánh giá bình thường. TODO(ACADEMIC_WARNING_EVALUATION): scheduler sẽ đánh giá/cập nhật theo quy chế sau khi có đủ nguồn điểm, không chạy đánh giá hoặc ghi dữ liệu trong GET. Sổ tay sinh viên không thuộc contract này.

Transcript có historyComplete/scopeNotice và semesters. Mỗi nhóm gồm semester, semesterGpa, cumulativeGpa, accumulatedCredits, registeredCredits, gradedCourseCount, courses. Khi không lọc chỉ trả nhóm có lượt hiển thị; khi chọn một kỳ hợp lệ chưa có lượt trả một nhóm courses=[]. Nhóm sắp kỳ mới nhất trước, course theo mã môn rồi Enrollment ID. FE gộp ô học kỳ theo số course, hoặc dùng dropdown lọc semesterId. Bảng gồm cả REGISTERED chưa có điểm, COMPLETED đã đạt và FAILED; loại DROPPED/xóa mềm. Học lại khác kỳ vẫn là dòng của đúng kỳ, không gộp mất lịch sử.

Mỗi course gồm enrollment (snapshot môn/lớp/kỳ/tín chỉ và điểm đã lưu), prerequisitesMet và prerequisites. Mỗi prerequisite có subject: SubjectSimpleResponse và passed. Tiên quyết là quan hệ hiện tại của học phần, không phải snapshot tại thời điểm đăng ký; giữ môn tiên quyết ngừng/ẩn giống đăng ký. Đã có COMPLETED lịch sử thì passed=true, chưa đạt thì false khi đủ lịch sử, còn thiếu lịch sử thì null. Không có tiên quyết thì prerequisitesMet=true; còn môn chưa xác nhận đạt và lịch sử chưa đủ thì null. Đây chỉ là thông tin tiên quyết, không bảo đảm được đăng ký. Đánh giá không hồi tố hủy lượt đã đăng ký.

registeredCredits/currentRegisteredCredits cộng snapshot tín chỉ mọi lượt REGISTERED/COMPLETED/FAILED đang hiển thị trong kỳ. Nhập điểm tổng kết không làm số tín chỉ đã đăng ký giảm; khác registeredCredits của API thao tác đăng ký mục 7.3 chỉ đếm REGISTERED để kiểm tra giới hạn. Registration response gồm semester/registeredCredits/historyComplete/scopeNotice/courses, dùng cùng dòng course của bảng học vụ, không trả danh sách học phần mở.

GPA dùng điểm hệ 4 đã lưu, có trọng số snapshot tín chỉ, tính bằng BigDecimal và HALF_UP hai chữ số tại kết quả cuối. GPA kỳ dùng các lượt COMPLETED/FAILED có kết quả của kỳ đó; F=0 vẫn tham gia mẫu số. GPA tích lũy chọn mỗi môn lượt có kết quả mới nhất theo academicYearStart → semesterNumber → registeredAt → Enrollment ID; lượt đang học chưa có kết quả không thay lượt có điểm cũ. Cumulative trong nhóm chỉ xét lịch sử đến kỳ được chọn, không lấy lượt học lại kỳ sau; overview chỉ xét kỳ đã bắt đầu theo ngày Việt Nam. Tín chỉ tích lũy chỉ cộng lượt đạt đã được chọn, không đếm trùng môn và dùng đúng snapshot của lượt đó. Không có mẫu số thì GPA=null, điểm 0 vẫn là số 0. Chưa có kết quả trong lịch sử đầy đủ thì accumulatedCredits=0.

historyComplete/firstSupportedAdmissionYear/scopeNotice trên overview và historyComplete/scopeNotice trên bảng chỉ rõ phạm vi lịch sử theo cấu hình Enrollment. Lịch sử chưa đủ vẫn đọc được lượt thực có nhưng GPA tích lũy/tín chỉ tích lũy trả null, không trình bày thành kết quả toàn khóa. GPA kỳ phản ánh riêng kết quả đang quản lý, phải đi kèm thông báo scope. Với tiên quyết, kết quả COMPLETED đã ẩn vẫn xác nhận đạt theo policy đăng ký hiện hữu; dòng xóa mềm không xuất hiện trong bảng hoặc phép tổng hợp GPA. Không coi dữ liệu rỗng khóa cũ là chưa học.

Mọi luồng chỉ đọc trong snapshot REPEATABLE_READ, không khóa ghi hoặc thêm bảng GPA. Mỗi enrollment có thêm gradePublishedAt/gradeLockAt/gradeLocked theo mục 7.8. Sau khi admin lưu điểm thành công, tải lại API đọc được điểm mới ngay, kể cả còn trong thời hạn điều chỉnh. GPA/tín chỉ/tiên quyết vẫn theo quy tắc kết quả đã lưu ở trên; chưa thay thành chỉ tính lượt khóa điểm. GET không tính lại tổng kết hoặc ghi dữ liệu. Unit test chỉ kiểm tra policy, phạm vi, điều phối và JSON/route standalone; chưa kiểm chứng isolation PostgreSQL hoặc transaction thực tế.

### 7.8. Admin học vụ nhập điểm thi và khóa theo thời hạn cấu hình

Nguồn: CourseGradeController, CourseGradeService, CourseGradePolicy và CourseGradeSpreadsheet trong module Enrollment. Mọi API nhận Jwt từ AuthenticationPrincipal, chặn principal null/JWT first-login và kiểm tra User/phiên DB qua IdentityFacade. Chỉ ACADEMIC_ADMIN hiện tại trong DB được gọi; STUDENT, LECTURER và SYSTEM_ADMIN trả 403/4001. Đây là quyền riêng của use-case, không bật ma trận quyền chung.

| Method | URL | Request / Data |
|---|---|---|
| GET | /api/v1/course-grades | SearchCourseGradesRequest query → PageResponse<CourseGradeResponse> |
| PATCH | /api/v1/enrollments/{enrollmentId}/course-grade | UpdateCourseGradeRequest → CourseGradeResponse |
| GET | /api/v1/module-classes/{moduleClassId}/course-grades/template | XLSX bytes |
| POST | /api/v1/module-classes/{moduleClassId}/course-grades/import | Multipart file → CourseGradeResponse[] của các lượt có trong tệp |

Tìm kiếm: keyword theo MSSV/họ tên, trim/không phân biệt hoa thường/escape LIKE; semesterId, subjectId, moduleClassId dương; AND trước phân trang. page mặc định 0, size 20, page>=0, size 1–100; Enrollment ID giảm dần. Với giá trị đã bind, lỗi ràng buộc trả 400/1001 kèm lỗi trường sau khi kiểm tra quyền. API trả các lỗi phân trang trước, hoặc lỗi ID đầu tiên theo thứ tự semesterId, subjectId, moduleClassId nếu phân trang hợp lệ. Mỗi dòng là một lượt REGISTERED/COMPLETED/FAILED chưa xóa; loại DROPPED, không gộp lần học lại. People cung cấp tập Student ID khớp từ khóa, không lọc sau phân trang hoặc dùng User ID thay Student ID. Không có kết quả trả trang rỗng. Search có Cache-Control: no-store.

CourseGradeResponse chứa enrollmentId/studentId/studentCode/fullName, thông tin lớp/môn/kỳ/tín chỉ snapshot, status, TP1/TP2/quá trình/thi/tổng kết hệ 10/điểm chữ/hệ 4, gradePublishedAt/gradeLockAt/gradeLocked. Thiếu hồ sơ lịch sử trả 503/4413, không bỏ dòng. Chọn đúng enrollmentId rồi PATCH để cập nhật một cá nhân; không cần upload file.

PATCH chỉ nhận finalExamScore bắt buộc là số JSON 0–10, tối đa ba chữ số thập phân có nghĩa. Bỏ field/null không phải yêu cầu xóa điểm và bị từ chối; không ép chuỗi/boolean. Key khác bị từ chối kể cả null, gồm danh tính, điểm hệ thống tính, trạng thái và mốc khóa. Lớp phải CLOSED/COMPLETED. Phải có điểm quá trình trước nhập điểm thi; thiếu trả 400/4502 với errors.processScore. Backend tính 0,3*quá trình+0,7*thi, HALF_UP một chữ số rồi quy đổi theo cấu hình; từ 4 đạt COMPLETED, dưới 4 FAILED theo constraint hiện có. Điểm 0 là đã nhập. Ghi điểm thi, các hệ điểm, đạt/rớt và mốc công bố trong cùng transaction; GET không tính lại.

Thang quy đổi bắt buộc tại enrollment.grading.grade-scale; mỗi khoảng có minimum-score, letter, grade-point. Các ngưỡng duy nhất, trong 0–10 với tối đa một chữ số thập phân; chữ thuộc A+/A/B+/B/C+/C/D+/D/F và không lặp; hệ 4 trong 0–4 với tối đa một chữ số thập phân, không giảm theo ngưỡng. F bắt đầu từ 0/hệ 4 bằng 0, khoảng đạt đầu tiên bắt đầu tại 4/hệ 4 dương. Ngưỡng là cận dưới bao gồm, khoảng kéo dài tới ngưỡng tiếp theo; có thể khai báo không theo thứ tự. YAML chung hiện đã khai báo danh sách thang quy đổi; CourseGradeSettings nạp cấu hình khi khởi động, đổi cấu hình cần khởi động lại. Môi trường thiếu/thang không hợp lệ khi ghi điểm trả 503/4508 và errors theo khóa cấu hình; đọc/search/tải mẫu vẫn hoạt động. Bảng cấu hình và giá trị trong unit test không tự chứng minh quy chế chính thức cho môi trường sử dụng. Hiện chưa có API quản trị thang quy đổi hoặc trọng số, chưa có khóa này trong SystemConfig ở mục 12; trọng số quá trình/thi vẫn cố định 0,3/0,7 trong CourseGradePolicy.

Thang YAML hiện hành quy đổi tổng kết đã làm tròn từ 8,5 đến dưới 9,0 thành A/hệ 4 là 3,8; từ 9,0 thành A+/hệ 4 là 4,0. Thay thang không tự quy đổi lại kết quả đã lưu; GPA tiếp tục dùng hệ 4 lịch sử. Mỗi lần PATCH/import còn được phép đều tính lại bằng thang hiện hành, kể cả gửi lại đúng điểm thi cũ; vì vậy hệ 4 có thể thay đổi khi cấu hình đã đổi. Chưa có phiên bản thang hoặc ngày hiệu lực riêng theo khóa/kỳ.

Lần lưu kết quả đầy đủ đầu tiên đặt gradePublishedAt theo giờ Việt Nam và gradeLockAt=gradePublishedAt+enrollment.grading.grade-correction-window. Cấu hình Duration mặc định 14d, ghi đè bằng ENROLLMENT_GRADE_CORRECTION_WINDOW; nhận 30d, 12h, 45m hoặc ISO-8601, số không kèm đơn vị tính theo ngày. Giá trị 0 khóa ngay khi công bố; null, số âm hoặc thời hạn làm tràn timestamp trả 503/4509 với errors theo khóa cấu hình trước khi sửa entity. Đổi YAML/môi trường cần khởi động lại; cấu hình được chốt một lần cho cả lô công bố mới, không tính lại hạn trên kết quả đã công bố. Trước hạn admin được điều chỉnh; sửa/import lại không gia hạn hoặc xóa mốc cũ. Tại đúng hạn trở đi, mọi đường ghi từ chối; backend so thời gian sau khi lấy khóa dữ liệu và ngay trước ghi, không phụ thuộc scheduler hoặc ứng dụng đã chạy liên tục. gradeLocked được suy khi đọc; với cấu hình 0, response cập nhật trả trạng thái đã khóa. COMPLETED/FAILED là đạt/rớt, khác trạng thái khóa. Kết quả cũ thiếu mốc công bố giữ chỉ đọc, gradeLocked=true và hai mốc null; không suy ngày công bố từ audit hoặc tự cấp thêm thời gian. Không có mở khóa/đơn khiếu nại online trong use-case này.

Template một sheet: B2 mã lớp, B3 mã kỳ; header dòng 5 đúng thứ tự MSSV, Họ và tên, Điểm thi học phần; dữ liệu từ dòng 6. Chỉ điền sẵn lượt chưa khóa, sắp MSSV rồi Enrollment ID; MSSV ô text giữ số 0 đầu, họ tên chỉ hiển thị, điểm thi có sẵn ghi ô số và chưa có để trống. Không ghi công thức từ tên. Tải XLSX có Content-Disposition và Cache-Control: no-store. Chọn kỳ/lớp bằng API semesters và export-options hiện có, không suy ID từ mã.

Import chỉ nhận XLSX không rỗng, tối đa 5 MB, một sheet, tối đa 1000 vị trí dòng dữ liệu kể cả khoảng trống. Metadata phải khớp lớp/kỳ đang chọn. Mỗi dòng nhập cần MSSV dạng text và điểm thi; điểm nhận ô số hoặc chuỗi số dấu chấm/phẩy. Không nhận công thức/ô lỗi hoặc dữ liệu ngoài ba cột. Thứ tự dòng tùy ý; chỉ cập nhật người có trong tệp, người không có giữ nguyên. MSSV trùng, không thuộc lớp, khớp nhiều lượt hoặc lượt đã khóa đều báo lỗi; không chọn lần học mới nhất, không tạo Student/Enrollment hoặc sửa tên. Ô điểm trống là thiếu dữ liệu, không đổi thành 0/xóa điểm. Gom errors theo rows[6].studentCode/finalExamScore/processScore bằng số dòng Excel thật; lỗi một dòng từ chối toàn bộ tệp, không lưu một phần. Lượt DROPPED/đã ẩn không được nhập.

Đọc snapshot REPEATABLE_READ, dựng/đọc Excel ngoài transaction giữ khóa. Khi ghi khóa đọc kỳ → khóa ghi lớp qua Scheduling.Grading rồi đọc lại lượt học, kiểm tra toàn bộ trước sửa entity/flush; facade không tự commit riêng. Import kiểm tra quyền trước parse và kiểm tra lại quyền/phạm vi sau khóa. Khóa lớp tuần tự hóa ghi đồng thời; chưa có revision phát hiện form/file cũ, cập nhật hợp lệ sau cùng thắng trong cửa sổ điều chỉnh. TODO(AUDIT_LOG): chưa ghi audit trước/sau. Unit test không xác nhận khóa/rollback/Flyway PostgreSQL thực tế; migration chỉ được chuẩn bị trong source, chưa chạy trên database.

## 8. Phòng học

Nguồn: [RoomController](../../src/main/java/com/eduhub/scheduling/api/controller/RoomController.java). Constraint/trigger và seed chỉ mô tả tại DATABASE_DESIGN.md.

| Method | URL | Request | Data | HTTP |
|---|---|---|---|---|
| GET | /api/v1/rooms | RoomSearchRequest | `PageResponse<RoomResponse>` | 200 |
| GET | /api/v1/rooms/{id} | Không body | RoomResponse | 200 |
| POST | /api/v1/rooms | CreateRoomRequest | RoomResponse | 201 |
| PUT | /api/v1/rooms/{id} | UpdateRoomRequest | RoomResponse | 200 |
| PATCH | /api/v1/rooms/{id}/status | ChangeRoomStatusRequest | RoomResponse | 200 |
| DELETE | /api/v1/rooms/{id} | Không body | Void | 200 |

| Field tạo/sửa | Quy tắc |
|---|---|
| roomCode | Chỉ đọc trên response; BE ghép campus-buildingCode-roomNumber, ví dụ CS1-TA1-102, tối đa 50 ký tự |
| roomName | Bắt buộc không blank, <=255, trim |
| buildingCode | Bắt buộc <=50; chữ/số, trim/IN HOA, ví dụ TA1 |
| campus | Bắt buộc <=100; chữ/số, trim/IN HOA, ví dụ CS1 |
| roomNumber | Bắt buộc <=50; chỉ chữ số sau trim, giữ số 0 đầu |
| capacity | Bắt buộc, sau chuyển Integer theo mục 1 phải từ 1–2147483647, độc lập giới hạn lớp 80 |

Không có roomType. Mã phòng unique toàn hệ thống và vị trí campus/buildingCode/roomNumber unique, giữ cả bản ghi soft delete. POST/PUT không nhận roomCode; BE tính lại mã từ vị trí, giữ Room ID và giữ mã lịch sử tới khi có thao tác cập nhật phòng. Sai thành phần trả errors theo field; lỗi trùng cạnh tranh được chuyển 409, không lộ SQL.

POST tạo ACTIVE. PUT gửi đủ field bắt buộc, giữ ID/status/ngày tạo, sửa được INACTIVE; campus/buildingCode/roomNumber đều bắt buộc; thay vị trí làm BE tính lại mã phòng. Sửa/status/delete khóa hàng Room; service không nhận token/actor hoặc reason, chưa log nghiệp vụ/audit riêng.

Search keyword mã/tên/cơ sở/tòa/số phòng; campus/buildingCode khớp chính xác sau chuẩn hóa; status/minCapacity nguyên dương/page/size. AND, escape wildcard, sort campus/buildingCode/roomNumber/id tăng; số phòng sort chuỗi. Bỏ status lấy cả ACTIVE/INACTIVE chưa xóa. Detail không có 404/4326; RoomResponse gồm id/roomCode/roomName/campus/buildingCode/roomNumber/capacity/status.

PATCH {status:INACTIVE} ngừng dùng, ACTIVE đưa lại; gửi trạng thái đang có thành công, không đổi timestamp. DELETE không body, reason hay confirmed, soft delete và giữ FK lịch sử; GET/delete lại 404.

- A2 (409/4330): chặn INACTIVE/xóa nếu có lịch chưa xóa, lớp chưa xóa/chưa CANCELLED và kỳ chưa xóa có endDate>=hôm nay VN; ngày cuối kỳ vẫn bị chặn, không chỉ dựa ngày kết thúc dòng lịch.
- A3 (409/4331): giảm sức chứa không được dưới maxCapacity lớp trong cùng tập lịch, không so currentSize. Bằng đúng được phép; chỉ liệt kê các lớp bị ảnh hưởng một lần.
- errors[].field=moduleClasses[<id>], message chứa mã lớp/kỳ/sức chứa. Không lưu thay đổi một phần, không tự xóa lịch để vượt lỗi. Kỳ đã kết thúc không chặn; lịch sử Room/FK vẫn đọc được.

## 9. Mã lỗi và xử lý FE

Nguồn đầy đủ: [ErrorCode](../../src/main/java/com/eduhub/shared/exception/ErrorCode.java). Bảng chỉ gồm mã liên quan contract hiện tại; enum có thể chứa mã chưa được REST dùng.

| HTTP | Code | Ý nghĩa / xử lý |
|---|---|---|
| 500 | 1000 | Lỗi hệ thống, không tự lặp thao tác ghi |
| 400 | 1001 / 1002 | Dữ liệu không hợp lệ / thiếu tham số; errors có thể có hoặc không |
| 405 / 404 | 1003 / 1004 | Sai method / endpoint không tồn tại |
| 401 | 4000 | Token, tài khoản hoặc phiên không hợp lệ. Kiểm tra cặp token hiện tại trước khi kết thúc đăng nhập. |
| 401 | 4009 | Access token hết hạn. Thử làm mới phiên theo mục 2. |
| 403 | 4001 | Quy tắc quyền, hiện còn chống tự khóa admin cuối cùng |
| 403 | 4006 | JWT first-login gọi API nghiệp vụ; chuyển sang đổi mật khẩu hoặc đăng xuất |
| 404 / 401 / 403 | 4002 / 4003 / 4004 | Không User / sai thông tin đăng nhập / tài khoản khóa; không xử lý 4003 như token hết hạn |
| 400 / 502 | 4007 / 4008 | Thiếu email reset / gửi email reset lỗi, rollback |
| 409 | 4010 | Tài khoản DISABLED không được khóa/mở khóa/reset; không dùng unlock để kích hoạt lại |
| 404 | 4101 / 4102 | Không Student / Lecturer |
| 409 | 4103 / 4104 | Trùng MSSV hoặc mã GV/username |
| 400 | 4105 / 4109 / 4110 / 4111 / 4115 | Lớp đầy / dữ liệu mã ngành/khóa/lớp sai / scope lớp không khớp |
| 409 | 4112 / 4114 | Hết STT SV trong lớp / trùng CCCD SV |
| 400 | 4116 / 4120 | Khoa không hoạt động / GPA mục tiêu sai |
| 409 | 4117 / 4118 / 4119 | Trùng email GV / CCCD GV / hết 999 MSGV trong cùng khoa/năm |
| 400 | 4121 / 4212 | Khoa thiếu mã cấp MSGV / môn không đủ điều kiện ghi nhận giảng dạy |
| 404 / 400 | 4130 / 4131 | Không plan / cấu hình sĩ số sai |
| 409 | 4132 | Revision cũ, tải lại trước thao tác |
| 409 | 4133 | Cần xác nhận dự phòng/dưới tối thiểu và reason |
| 409 | 4134 / 4135 / 4136 / 4137 | Sai trạng thái / lớp không phù hợp / dữ liệu đã đổi / hồ sơ xung đột |
| 400 | 4138 / 4139 / 4140 | File sai / thiếu metadata / ngành-khóa không khớp; giữ form và hiển thị field errors |
| 409 / 404 | 4141 / 4142 | Ngành–khóa đã có plan / không có applicant trong plan |
| 404 | 4201 | Không học phần |
| 404 / 503 | 4202 / 4214 | Chưa có CTĐT phù hợp hồ sơ / lộ trình CTĐT không hợp lệ; không hiển thị thành chương trình rỗng |
| 400 | 4203 / 4210 / 4211 | Chu trình / tự tham chiếu / tiên quyết INACTIVE |
| 409 | 4204 / 4205 / 4206 / 4207 / 4208 | Môn còn được dùng / trùng mã / trùng tên / INACTIVE / đổi mã bất biến |
| 400 | 4209 | Chưa confirmed deactivate/delete môn |
| 404 / 400 | 4301 / 4302 | Không lớp học phần / kỳ khóa |
| 404 / 409 | 4305 / 4306 | Không kỳ / trùng kỳ |
| 400 | 4307 / 4308 / 4309 | Tên kỳ / ngày học / ngày đăng ký sai |
| 409 | 4310 / 4311 / 4312 | Chồng lấn học / chồng lấn đăng ký / kỳ kết thúc |
| 409 / 400 | 4313 / 4316 | Cần xác nhận mở thêm lớp / môn lặp trong lô |
| 409 | 4314 / 4318 | Môn không mở được / mã-STT lớp trùng cạnh tranh |
| 503 / 400 | 4317 / 4319 | Nguồn lập kế hoạch thiếu / mã kỳ chưa hỗ trợ thống kê |
| 409 | 4320 / 4321 / 4322 / 4323 | Cần xác nhận đổi ngày kỳ / lớp hủy / sức chứa dưới sĩ số / lớp đã có đăng ký |
| 503 | 4325 | Thiếu lịch sử đầy đủ để hủy lớp, không giả thành thành công |
| 404 / 409 | 4326 / 4327 / 4328 | Không phòng / trùng mã phòng / trùng vị trí |
| 400 / 409 | 4329 / 4330 / 4331 | Mã phòng sai / A2 có lịch / A3 sức chứa quá thấp |
| 409 | 4213 / 4123 | Môn còn lịch thuộc kỳ chưa kết thúc / gỡ môn còn được dùng trong phân công |
| 409 | 4122 | Giảng viên ngừng hoạt động, không thể phân công mới |
| 409 | 4124 / 4125 | Trùng năm/mã khóa tuyển sinh / hết dải 99 mã khóa |
| 404 | 4126 | Khóa tuyển sinh không tồn tại hoặc đã xóa |
| 409 | 4127 | Khóa tuyển sinh đã có lớp hành chính và bị khóa sửa năm kết thúc |
| 400 / 404 | 4332 / 4333 | Đầu vào xếp lịch thiếu/sai / không có phương án |
| 409 | 4334 / 4335 / 4336 | Có tác vụ đang hoạt động / sai trạng thái / revision hoặc đầu vào đã đổi |
| 409 | 4337 / 4338 / 4339 | Phương án chưa hợp lệ / đã tới ngày mở đăng ký / sửa làm sai lịch đã áp dụng |
| 500 | 4342 | Không tạo được XLSX danh sách sinh viên; cho phép thử xuất lại |
| 409 | 4343 | Kỳ gần nhất chưa đủ hai phần ba thời gian học; xem `errors.earliestCreationDate` |
| 409 | 4344 | Kỳ mới phải nối sau kỳ gần nhất; xem ngày sớm nhất ở `errors.startDate` |
| 400 | 4501 | Lượt học đã khóa điểm, không được sửa |
| 400 | 4502 / 4504 | Dữ liệu điểm / tệp điểm quá trình không hợp lệ; xem errors theo dòng và không lưu một phần |
| 409 / 500 | 4503 / 4505 | Lớp chưa chốt danh sách / không tạo được mẫu nhập điểm |
| 400 / 500 / 503 | 4506 / 4507 / 4508 | Tệp điểm thi sai / không tạo được mẫu / chưa cấu hình thang quy đổi chính thức |
| 503 | 4509 | Thời hạn điều chỉnh điểm âm, thiếu hoặc vượt phạm vi timestamp; kiểm tra grade-correction-window |
| 409 | 4801 | Snapshot mô phỏng đã thay đổi; tải lại snapshot và đối chiếu giả định theo Enrollment ID |
| 503 | 4802 | Dữ liệu lượt học/kỳ chưa đủ hoặc không nhất quán để mô phỏng; không trình bày thành GPA bằng 0 |

4005 có trong enum nhưng lỗi password policy hiện trả 1001 + errors. 4113 không còn được dùng để chặn email trùng khi tạo SV; 4106/4107/4108 của batch admission cũ không phải contract nhập học hiện tại.

Với 4133/4313/4320, hiển thị nội dung rồi chỉ gửi cờ xác nhận sau khi người dùng đồng ý. Không tự bật trong interceptor. Với 4317/4325, hiển thị chưa đủ nguồn dữ liệu, không chuyển lỗi thành trang rỗng. Các errors theo lớp/kỳ hiển thị vùng thông báo chung, không ép vào input không tồn tại.

## 10. Hướng dẫn FE và phần chưa có REST

- Copy/import file TS cùng tài liệu này, không dùng DTO/facade Java như bằng chứng route đã có. TypeScript chỉ kiểm tra lúc viết code, không phải runtime validator.
- Login → xử lý first-login/đổi mật khẩu → login lại; duy trì phiên bằng refresh theo mục 2. Danh sách dùng content/pageNumber/last, filter bỏ giá trị null/undefined và reset page.
- Tạo SV/GV đọc warnings và notificationStatus; mail FAILED không phải tạo người thất bại. /me cần User thực sự có hồ sơ. Các tài khoản SV/GV trong seed local đăng nhập bằng MSSV/MSGV ghi tại [hướng dẫn tài khoản local](../../init-account.md).
- Ngành/khóa có API danh mục tại mục 3 và 5.2; khóa mới được tạo qua POST tại mục 3 trước khi chọn ngành–khóa. FE dùng ID từ response cho bộ chọn, không suy từ tên/index hoặc database khác. Nhập học tra plan theo ngành–khóa, hiển thị các kịch bản và chỉ yêu cầu chuẩn bị/phân lớp sau khi người dùng chọn số lớp.
- Chuẩn bị FormData bằng file/majorId/cohortId/expectedRevision phù hợp từng endpoint; không gửi ba ngưỡng sĩ số hoặc JSON.stringify(file). Tải template dùng blob khi HTTP thành công; khi lỗi đọc JSON envelope.
- Mở lớp từ môn ACTIVE không phụ thuộc gợi ý thành công; trạng thái nguồn thiếu không khóa toàn bộ màn quản lý lớp.
- Chưa có REST activate/deactivate/xóa SV; xóa GV; tạo/sửa/xóa ngành, sửa/xóa khóa, tạo/sửa/xóa khoa/CTĐT; phân công giảng viên thủ công riêng; lock/unlock kỳ hoặc restore lớp/môn/phòng. CTĐT cá nhân đã có ở mục 5.1, phân công tự động và thời khóa biểu ở mục 7.1, nhập điểm quá trình ở mục 7.5, lịch tuần/học vụ cá nhân ở mục 7.6–7.7, nhập điểm thi tại mục 7.8, chatbot và nguồn tri thức ở mục 11.
- Không có POST tạo một ModuleClass đơn theo thiết kế cũ; dùng batch theo kỳ. Không có retry nhập học/reset bộ đếm hoặc resend SV cũ.
- Collection Postman/sample_data local có thể lỗi thời; không dùng thay controller làm contract. Tài liệu/docs hiện bị .gitignore; chia sẻ/stage theo quyết định người dùng, không tự force-add.

Mẫu gọi JSON tối thiểu (người dùng quyết định cách lưu token ở FE):

```ts
import { API_URLS, type ApiResponse, type LoginResponse } from "./fe-api-contract";

const response = await fetch("http://localhost:8080" + API_URLS.auth.login, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ username: "<username>", password: "<password>" }),
});
const payload = await response.json() as ApiResponse<LoginResponse>;
if (!response.ok || !payload.success) {
  throw new Error(payload.message);
}
const accessToken = payload.data.accessToken;
```

Khi tích hợp, thêm fallback nếu không parse được JSON/envelope và xử lý code riêng như bảng lỗi. Ví dụ dùng placeholder, không phải tài khoản/ID bảo đảm có thật. Kiểm chứng bằng đối chiếu controller/DTO, kiểm tra TS và test phù hợp; không ghi lại các báo cáo số lượng test cũ như bằng chứng deploy hiện tại.

## 11. Trợ lý học vụ và nguồn tri thức

AiChatController cung cấp cấu hình model, chat/stream, trạng thái và hủy lượt chạy. AiChatSessionController cung cấp danh sách/tìm kiếm, lịch sử, đổi tên, ghim/bỏ ghim và xóa mềm hội thoại. AiGpaSimulationController cung cấp popup What-If độc lập chat. KnowledgeSourceController quản trị nguồn. Các service thuộc advisor.application.service. Tất cả nhận Jwt từ AuthenticationPrincipal, chặn principal null/JWT first-login và đối chiếu tài khoản/phiên DB qua IdentityFacade. Chat/quản lý hội thoại và What-If chỉ STUDENT. Quản trị nguồn chỉ ACADEMIC_ADMIN. Không có ngoại lệ cho SYSTEM_ADMIN xem hoặc thay đổi hội thoại cá nhân. Đây là kiểm tra riêng của chức năng AI, không bật ma trận quyền toàn hệ thống.

| Method | URL | Request → data | HTTP |
|---|---|---|---|
| GET | /api/v1/ai/chat/config | AdvisorChatConfigResponse | 200 |
| POST | /api/v1/ai/chat/stream | AdvisorChatRequest → text/event-stream | 200 |
| GET | /api/v1/ai/chat-requests/{requestId} | AdvisorRequestStatusResponse | 200 |
| POST | /api/v1/ai/chat-requests/{requestId}/cancel | Không body → AdvisorRequestStatusResponse | 200 |
| GET | /api/v1/ai/sessions | SearchChatSessionsRequest query → PageResponse<ChatSessionSummaryResponse> | 200 |
| GET | /api/v1/ai/sessions/{sessionId} | ChatSessionDetailResponse | 200 |
| PATCH | /api/v1/ai/sessions/{sessionId}/title | RenameChatSessionRequest → ChatSessionSummaryResponse | 200 |
| PATCH | /api/v1/ai/sessions/{sessionId}/pin | UpdateChatSessionPinRequest → ChatSessionSummaryResponse | 200 |
| DELETE | /api/v1/ai/sessions/{sessionId} | Không body → Void | 200 |
| GET | /api/v1/ai/what-if/snapshot | Không query chọn kỳ → snapshot kỳ hiện tại GpaSimulationSnapshotResponse | 200 |
| POST | /api/v1/ai/what-if/preview | GpaSimulationRequest → GpaSimulationPreviewResponse | 200 |
| POST | /api/v1/ai/what-if/analyze | GpaSimulationRequest → GpaSimulationCommentResponse (JSON) | 200 |
| POST | /api/v1/ai/what-if/analyze/stream | GpaSimulationRequest → text/event-stream | 200 |
| POST | /api/v1/ai/documents | Multipart UploadKnowledgeSourceRequest → KnowledgeSourceResponse hoặc KnowledgeSourceUploadWarningResponse | 202, 200, 409 |
| GET | /api/v1/ai/documents | SearchKnowledgeSourcesRequest query → PageResponse<KnowledgeSourceResponse> | 200 |
| GET | /api/v1/ai/documents/{sourceId} | KnowledgeSourceResponse | 200 |
| GET | /api/v1/ai/documents/{sourceId}/download | Không body → bytes tệp gốc | 200 |
| POST | /api/v1/ai/documents/{sourceId}/deactivate | Không body → KnowledgeSourceResponse | 200 |
| POST | /api/v1/ai/documents/{sourceId}/activate | Không body → KnowledgeSourceResponse | 200 |
| POST | /api/v1/ai/documents/{sourceId}/reprocess | Không body → KnowledgeSourceResponse | 202 |
| DELETE | /api/v1/ai/documents/{sourceId} | Không body → Void | 200 |

### Hội thoại và lịch sử

Chat chỉ nhận POST /api/v1/ai/chat/stream cho cả tra cứu quy chế và học vụ cá nhân. POST /api/v1/ai/chat không được cung cấp, trả 404/1004 khi request đã qua xác thực; FE dùng AdvisorChatRequest và đọc SSE thay cho ChatRequest/JSON đồng bộ.

FE mở một hội thoại bằng GET /api/v1/ai/sessions/{sessionId} để hiển thị tin nhắn đã lưu. Khi chat tiếp, gửi cùng sessionId sang POST /api/v1/ai/chat/stream và tạo clientRequestId mới cho lượt gửi đó; lượt hỏi đáp được lưu vào chính hội thoại đang mở. Phiên luôn được tra theo cả ID và User ID; không tồn tại/không thuộc mình cùng 404/4602, không trả nội dung của người khác.

ChatResponse là payload agent.completed, có sessionId/messageId dạng chuỗi, content, citations và payload nullable; không có field intent. ChatHistoryMessageResponse dùng cùng content/citations/payload, kể cả hội thoại cũ. content luôn là văn bản hiển thị, không trả JSON lưu trữ thô. Payload mới có schemaVersion=3, type=eduhub.advisor.message, giữ text, clarification và các field nullable academicProfile, gpaGoal, prerequisiteImpact, examScore, academicProgress, graduationGoal; chi tiết type ở fe-api-contract.ts. FE dựng bảng từ payload, không parse số hoặc chuỗi tiên quyết từ content. BE vẫn đọc payload phiên bản 1, 2 và text cũ; phiên bản chưa hỗ trợ chỉ lấy text, không đưa state chưa hiểu vào phép tính. Câu hỏi được chuẩn hóa; mẫu email/CCCD và thông tin xác thực rõ ràng được che trước khi truy xuất, gửi prompt và lưu lịch sử.

Mỗi citation có referenceCode, chunkId/sourceId, sourceTitle, pageNumber, snippet và sourceAvailable; không có field sectionTitle. Tên và vị trí do BE lấy từ chunk. `pageNumber` là số trang của PDF khi có và là null đối với DOCX/TXT. Thẻ nguồn hiển thị `sourceTitle` trên một dòng với chiều rộng 7 rem và dấu rút gọn khi tên dài. Phần chi tiết hiển thị tiêu đề đầy đủ, số trang khi có và đoạn trích. Câu trả lời mới và lịch sử dùng cùng cách hiển thị. `referenceCode` là metadata nội bộ. Chỉ những chunk được dẫn mới lưu MessageChunkReference. Trước commit, hệ thống khóa đọc và kiểm tra lại nguồn; nếu hết nguồn khả dụng, câu trả lời RAG thuần dùng thông báo thiếu căn cứ. Câu trả lời có payload học vụ giữ phần BE đã xác minh và bỏ phần dẫn nguồn không còn hợp lệ, không xóa phương án GPA chỉ vì nguồn RAG thay đổi.

Lịch sử khởi tạo title từ 120 ký tự Unicode đầu của câu hỏi đầu tiên; sinh viên có thể đổi lại bằng API title bên dưới. topicType=KNOWLEDGE, startedAt/lastMessageAt theo giờ Việt Nam. topicType là metadata hiện có của phiên, không phải kết quả phân loại câu hỏi hoặc căn cứ điều phối. Query keyword chỉ tìm tiêu đề hiện tại, trim/không phân biệt hoa thường/escape LIKE; fromDate/toDate lọc ngày bắt đầu phiên, gồm cả hai đầu; fromDate không sau toDate, toDate phải trước năm 9999. page/size mặc định 0/20, size tối đa 100. Danh sách và chi tiết trả thêm pinned boolean; phiên mới mặc định false. Danh sách sắp pinned giảm dần trước, rồi startedAt và ID giảm dần trong mỗi nhóm. Lọc chủ sở hữu, phiên chưa xóa, từ khóa/ngày và sắp xếp được áp dụng trước phân trang; không đưa phiên ghim nằm ngoài bộ lọc vào kết quả. Chi tiết gồm messages: messageId, role USER/ASSISTANT, content, sentAt, citations. Hai GET lịch sử có Cache-Control no-store; danh sách rỗng trả HTTP 200.

PATCH đổi tên chỉ nhận {"title":"Học vụ cá nhân"}. title bắt buộc là chuỗi JSON, được chuẩn hóa Unicode NFC, bỏ khoảng trắng hai đầu và gộp khoảng trắng liên tiếp trước validation; sau chuẩn hóa phải có nội dung, tối đa 255 đơn vị UTF-16 như String.length của Java/JavaScript. Thiếu/null/rỗng, sai kiểu, vượt độ dài hoặc key khác (kể cả pinned/userId=null) trả 400/1001 với errors theo field. Trả ChatSessionSummaryResponse có title mới, pinned và lastMessage; GET danh sách/chi tiết và tìm kiếm từ đó dùng tên mới. Không yêu cầu tiêu đề duy nhất. Đổi tên giữ nguyên ID, trạng thái ghim, startedAt/lastMessageAt, tin nhắn và payload; gửi lại tên tương đương sau chuẩn hóa không đổi metadata audit. Lượt chat đang chạy vẫn lưu theo mốc tin nhắn hiện có và không ghi đè tên người dùng đã chọn. Dùng cột title hiện có, không thêm migration.

PATCH ghim chỉ nhận {"pinned":true} hoặc {"pinned":false}; field bắt buộc là boolean JSON. Thiếu/null, chuỗi, số, mảng/object hoặc field khác (kể cả userId, title hay key có giá trị null) trả 400/1001 với errors theo field. Response là summary của chính phiên sau cập nhật, gồm pinned và lastMessage dạng text như danh sách. Gửi lại cùng trạng thái không làm đổi metadata audit hoặc mốc tin nhắn. Bỏ ghim đưa phiên về nhóm chưa ghim theo thứ tự startedAt/ID, không tạo lại phiên hoặc thay title.

DELETE không nhận body, trả ApiResponse<Void> HTTP 200, không có data. Chỉ đặt is_deleted trên phiên gốc; giữ nguyên ChatMessage, payload và MessageChunkReference. Sau xóa, phiên không còn trong danh sách/tìm kiếm, GET chi tiết, đổi tên, ghim/bỏ ghim hoặc chat tiếp; ID không tồn tại, sai định dạng, đã xóa hoặc thuộc người khác đều trả 404/4602. Xóa lại trả cùng lỗi 404/4602, không khôi phục hoặc xóa vật lý dữ liệu. Các PATCH đổi tên/ghim và DELETE có Cache-Control:no-store, lấy User ID từ principal và kiểm tra tài khoản/phiên/role như GET lịch sử; không nhận chủ sở hữu tùy chọn.

Đổi tên/ghim/xóa khóa chính phiên theo ID và chủ sở hữu trong transaction ghi ngắn, dùng cùng khóa với bước lưu lượt hỏi đáp. Nếu xóa commit trước bước lưu của Agent đang chạy, bước lưu trả agent.error code 4602 và không ghi thêm cặp tin nhắn/trích dẫn; nếu lượt đã lưu trước xóa thì dữ liệu vẫn được giữ nhưng phiên bị ẩn. DELETE không tự hủy call model đang chờ hoặc xóa registry/status runtime; muốn dừng sớm dùng API cancel hiện có. FE tải lại danh sách sau đổi tên/ghim/xóa để nhận đúng bộ lọc từ khóa và phân trang, bỏ phiên đang chọn nếu vừa xóa và bỏ event muộn của lượt cũ. TODO(AUDIT_LOG): chưa ghi audit database cho đổi tên/ghim/xóa. Unit test kiểm tra điều phối bằng mock, chưa xác nhận khóa/rollback/concurrency PostgreSQL thực tế.

Khi nguồn đã bị vô hiệu hóa, xóa hoặc hết hiệu lực, API lịch sử giữ nội dung và trả citation có `sourceAvailable=false` và `snippet=null`. Citation legacy thiếu ID chunk được đánh dấu tương tự. Adapter gửi các cặp hỏi–đáp mới nhất của đúng hội thoại theo thứ tự cũ đến mới, rồi gửi câu hỏi hiện tại. Số cặp mặc định tối đa là 5 và lấy theo cấu hình máy chủ. [Cấu hình AI](../../src/main/resources/application.yaml) Cặp RAG thuần có nguồn mất hiệu lực hoặc thiếu nguồn bị loại khỏi prompt. Với câu trả lời kết hợp, phần học vụ có thể dùng tiếp từ payload đã xác minh. Các ngữ cảnh GPA, tiên quyết, điểm thi, tiến độ và tốt nghiệp cũng chỉ được lấy từ các cặp đã chọn. Khi hỏi tiếp ngoài phạm vi đó, trợ lý hỏi lại đầu vào cần thiết. Phép tính mới vẫn đọc quy tắc và dữ liệu hiện hành từ tool sở hữu.

Có tin nhắn khác được ghi vào phiên trong lúc chờ Agent thì kết thúc qua agent.error với code 4609; FE giữ phần đã hiện và thông báo để người dùng tải lại hội thoại trước khi gửi lại. Transaction chỉ bao quanh đọc/lưu ngắn, không giữ suốt thời gian gọi model. Lượt bị lỗi/hủy/chạm giới hạn không lưu câu trả lời dở như đã hoàn tất.

### Agent và SSE — hồ sơ, quy chế và công cụ học vụ

GET `/api/v1/ai/chat/config` trả `defaultModel`, `thinkDefault` và `models` gồm các mục `{ name, supportsThinking }` trong `ApiResponse`, với `Cache-Control: no-store`. Danh sách lấy từ Ollama, chỉ gồm model đã cài local có khả năng trả lời và gọi tool. Hai họ model embedding BGE-M3 và EmbeddingGemma được loại khỏi bộ chọn. `supportsThinking` cho biết có thể điều khiển thinking bằng công tắc boolean. Khi Ollama lỗi kết nối hoặc trả lỗi, backend trả 503/4605.

FE tải `defaultModel` và `thinkDefault` từ BE khi mở chat. Xem [giá trị mặc định của cấu hình Ollama](../../src/main/resources/application.yaml). Nếu `defaultModel` vắng trong `models`, FE báo thiếu model mặc định và cho chọn model khả dụng trước khi gửi. Nếu danh sách rỗng, FE báo chưa có model dùng được. FE vô hiệu hóa công tắc khi model không hỗ trợ, khóa bộ chọn trong lượt đang chạy và giữ lịch sử cùng nội dung đang nhập khi đổi lựa chọn.

POST `/api/v1/ai/chat/stream` nhận `AdvisorChatRequest` gồm các field sau.

- `message` bắt buộc có nội dung và tối đa 2.000 ký tự.
- `clientRequestId` bắt buộc là UUID do FE tạo cho mỗi lượt.
- `sessionId` là chuỗi Long tối đa 20 ký tự để tiếp tục hội thoại của principal. Bỏ, gửi null hoặc chuỗi trắng chỉ tạo phiên khi lưu thành công, nên sessionId trong event đầu có thể null.
- `model` chọn model trả lời từ tài liệu hoặc chạy Agent, theo danh sách từ `GET /api/v1/ai/chat/config`. Bỏ hoặc gửi null dùng model chat mặc định của backend. Tên trống, sai kiểu, chưa cài hoặc thiếu khả năng gọi tool trả 400/1001 theo field `model`. Khi model mặc định chưa khả dụng, request dùng mặc định trả 503/4605.
- `think` nhận boolean JSON. Bỏ hoặc gửi null dùng mặc định khi model hỗ trợ công tắc. Sai kiểu hoặc gửi `true` với model không hỗ trợ trả 400/1001 theo field `think`.

Các field khác, kể cả studentId hoặc context mô phỏng, trả 400/1001. Danh tính lấy từ JWT. Backend xác nhận model chat trước khi mở SSE. Bước trả lời dùng lựa chọn `think` của lượt. Khi mất kết nối Ollama ở bước xác nhận model chat, backend trả 503/4605 trước SSE. Lượt tiếp theo có thể dùng lựa chọn mới với cùng `sessionId`.

Sau `agent.started`, BE kiểm tra [model phân loại đã cấu hình](../../src/main/resources/application.yaml) rồi gọi API một lần với câu hỏi đã che mẫu nhạy cảm và các cặp hội thoại đã chọn. BE gửi `currentDate` và `timeZone` lấy từ thời điểm bắt đầu lượt cho router và model trả lời. Model phân loại do backend cấu hình độc lập với trường `model`. Phản hồi nội bộ gồm `openingMessage`, object `routing` và `handoffMessage`, theo thứ tự đó. Object `routing` có `action` hợp lệ để BE chọn nhánh. Prompt yêu cầu cả hai câu cho `RUN_AGENT`, `RAG_ONLY` và `HYBRID`, với lời mở đầu nói ngắn gọn cách trình bày câu trả lời và lời chuyển giao nêu bước tiếp theo. Với `ASK_CLARIFICATION` và `OUT_OF_SCOPE`, prompt yêu cầu để trống cả hai. BE có thể tiếp tục định tuyến khi model bỏ trống lời dẫn. Cấu hình phân loại thiếu hoặc không hợp lệ, lỗi API, JSON không hợp lệ hoặc thiếu `action` hợp lệ đều kết thúc lượt bằng `agent.error` 4605.

| Hướng xử lý | Hành vi |
|---|---|
| `RAG_ONLY` | Tra tài liệu về trường và quá trình theo học, gồm thông tin tuyển sinh, nhập học, ngành và thời gian đào tạo, quy chế, khảo thí và tốt nghiệp. Prompt yêu cầu viết `searchQuery` đủ ngữ cảnh cho cả câu hỏi nối tiếp hoặc kiểm chứng thông tin trước đó. BE dùng câu hỏi gốc đã che mẫu nhạy cảm khi trường này thiếu, sai kiểu hoặc rỗng. Khi có đoạn nguồn, model trả lời từng ý có căn cứ qua `text.preview` và nêu dữ kiện còn thiếu. Nếu tra cứu rỗng, BE lưu và phát thông báo thiếu nguồn, bỏ lần gọi model trả lời. |
| `RUN_AGENT` | Đưa `taskSummary` vào ngữ cảnh để Agent tự chọn công cụ xử lý yêu cầu học vụ cụ thể. Khi phân tích mục tiêu GPA cá nhân hoặc đăng ký hiện tại, Agent tra dữ liệu đã lưu qua tool trước khi hỏi thêm. Nếu `taskSummary` thiếu, sai kiểu hoặc rỗng, dùng câu hỏi gốc đã che mẫu nhạy cảm. |
| `HYBRID` | Xử lý yêu cầu vừa đọc dữ liệu cá nhân hoặc chạy công cụ học vụ, vừa giải thích quy chế hoặc công thức. BE tra tài liệu bằng `searchQuery` rồi cấp các đoạn tìm được và `taskSummary` cho Agent. Dùng câu hỏi gốc đã che mẫu nhạy cảm khi một trong hai trường thiếu, sai kiểu hoặc rỗng. Agent vẫn gọi công cụ học vụ khi tra cứu rỗng. BE chỉ phát lời giải thích xem trước khi lượt đã có nguồn và giữ kết quả học vụ nếu phần quy chế thiếu căn cứ. |
| `ASK_CLARIFICATION` | Prompt dành nhánh này cho yêu cầu có khả năng thuộc phạm vi tư vấn nhưng lịch sử chưa đủ để xác định chủ đề hoặc còn thiếu chi tiết cần thiết chỉ người dùng mới cung cấp được. BE lưu và phát `clarifyingQuestion` với `payload.clarification=true`. Khi trường này thiếu, sai kiểu, rỗng, có định dạng không phù hợp hoặc lặp lại câu người dùng chỉ khác chữ hoa, chữ thường, khoảng trắng hoặc dấu câu, BE dùng câu hỏi làm rõ mặc định. Nếu kết quả lặp câu hỏi làm rõ gần nhất trong ngữ cảnh, BE thay bằng một câu hỏi khác. |
| `OUT_OF_SCOPE` | Router sinh `routing.outOfScopeMessage` trong cùng lần gọi phân loại. Prompt yêu cầu một câu tiếng Việt khoảng 180–220 ký tự giải thích phạm vi và gợi ý một hướng hỏi về trường hoặc việc học. BE yêu cầu lời đáp hợp lệ tối đa 280 ký tự và dùng `agent.error` 4605 nếu trường thiếu hoặc sai định dạng. |

BE định tuyến theo nội dung message đã gửi, kể cả mẫu Công cụ nhanh còn nguyên hoặc đã chỉnh. Công cụ nhanh điền mẫu vào ô chat để người dùng có thể chỉnh sửa trước khi gửi. Các cặp lịch sử giữ dấu hiệu câu trả lời trước là câu hỏi làm rõ. Prompt yêu cầu router dùng tác vụ liên quan gần nhất trong lịch sử khi sinh viên chọn phương án, bổ sung khóa tuyển sinh hoặc xác nhận dùng dữ liệu học vụ hiện tại. Hỏi công thức tính điểm học phần hoặc điểm trung bình chung thuộc `RAG_ONLY`. Model intent phân loại và gửi `taskSummary` cho model Agent ở các nhánh `RUN_AGENT` và `HYBRID`. BE bỏ qua trường dư của phản hồi phân loại. Độ dài các trường đi kèm và dấu hỏi cuối câu được hướng dẫn ở bước sinh JSON. Hủy và hết ngân sách dùng terminal của lượt. Với `RAG_ONLY`, `RUN_AGENT` và `HYBRID`, BE có thể stream lời mở đầu qua `agent.intent_preview` ngay khi model sinh. Khi object `routing` đã đầy đủ và có `action` hợp lệ, BE phát một `agent.intent_classified` với nhãn “Đã xác định yêu cầu”. Lời chuyển giao tiếp tục qua `agent.intent_preview` và được tính độ dài phần đã gửi từ đầu đoạn. Hai đoạn văn bản phát theo cụm từ đã che mẫu nhạy cảm. BE bắt đầu xử lý nhánh sau khi nhận và kiểm tra toàn bộ JSON. Với `OUT_OF_SCOPE`, sau khi đọc được action, BE phát từng phần lời đáp khả dụng qua `text.preview` ngay trong lúc router sinh văn bản. Nhánh hỏi lại và nhánh ngoài phạm vi phát `text.delta` và `agent.completed` sau khi lưu. Model trả lời từ Ollama cũng phát văn bản đang sinh qua `text.preview`. Với `RAG_ONLY` và `HYBRID`, ngay trước lúc backend tra cứu trực tiếp, `tool.started` thêm bước “Đang tra cứu tài liệu học vụ…” sau lời chuyển giao. Các lần model gọi tool trong nhánh Agent cũng phát trace thực thi. Cấu hình và cách tính ngân sách nằm tại [cấu hình Advisor](../../src/main/resources/application.yaml).

Ở nhánh Agent, `getAcademicProfile` đọc tổng quan GPA, tín chỉ và hai mục tiêu của principal. `searchAcademicKnowledge` nhận query 1–2.000 ký tự và dùng cùng cơ chế retrieval với nhánh tra trực tiếp. Các tool còn lại gồm `solveGpaGoal`, `analyzePrerequisiteImpact`, `solveExamScore`, `getAcademicProgress` và `analyzeGraduationGoal`. `RUN_AGENT` và `HYBRID` cùng nhận chỉ dẫn chọn tool theo kết quả người dùng cần, kèm schema của từng tool. Model có thể phối hợp nhiều tool trong một lượt. BE ghép kết quả học vụ đã xác minh và bỏ các số liệu model tự sinh trong phần kết quả. Khi có tra cứu, BE đối chiếu ID trích dẫn với các đoạn được cấp trong lượt, còn chất lượng diễn giải phụ thuộc nội dung nguồn và model.

Prompt hướng dẫn chỉ dùng capability cần cho yêu cầu hiện tại và dừng khi đủ căn cứ; quy tắc chung nằm trong `eduhub.ai.advisor.prompts.academic-agent`, cách xử lý riêng nằm trong mô tả tool/tham số. Phạm vi và giới hạn của chỉ dẫn ở [cấu hình Advisor](../../src/main/resources/application.yaml). FE hiển thị trace từ các lần thực thi thật, không giả định một số lượng/thứ tự tool cố định hoặc mọi câu trả lời đều có dữ liệu hồ sơ.

Chỉ dẫn model và mô tả tool/tham số dùng tiếng Anh. Router được hướng dẫn viết `taskSummary` ngắn bằng tiếng Anh và giữ `searchQuery` theo ngôn ngữ của tài liệu cần tra, gồm các thuật ngữ học vụ riêng biệt và số hiệu văn bản được hỏi. Các prompt yêu cầu lời đáp hiển thị bằng tiếng Việt có dấu, kể cả khi câu hỏi/ngữ cảnh dùng hoặc yêu cầu ngôn ngữ khác. Quy tắc áp dụng cho câu trả lời, câu hỏi làm rõ, thông báo giới hạn, gợi ý, nhận xét tư vấn và nhận xét What-If. Giữ nguyên khóa JSON, tên tool, identifier, enum/trạng thái, mã trích dẫn, tên môn/tên riêng và nhãn điểm chữ. Nhãn `displayMessage` của SSE dùng tiếng Việt. Yêu cầu ngôn ngữ được áp dụng qua prompt.

Retrieval cosine lấy nguồn ACTIVE, còn hiệu lực, chưa xóa và chưa bị bản mới đến hiệu lực thay thế. Nguồn và chunk phải khớp model embedding được cấu hình, vector phải khớp số chiều. Các model chat dùng chung chỉ mục của model embedding này. Mặc định Top-K=3, ngưỡng=0,60 và tối đa 5 chunk trong ngân sách 4.000 token. Embedding câu truy vấn chạy khi có nguồn khả dụng cho tra cứu `RAG_ONLY`, `HYBRID` hoặc công cụ tri thức. History hỗ trợ giải tham chiếu. BE viết đầy đủ hai loại điểm trung bình khi truy vấn dùng cách viết tắt trước khi tạo embedding. Với `RAG_ONLY` và `HYBRID`, `citations` liệt kê các đoạn đã đưa cho model còn khả dụng lúc ghi lịch sử. BE không dùng mã `[K…]` trong câu trả lời để quyết định việc lưu hai nhánh này. Nếu danh sách rỗng, kể cả khi nguồn mất hiệu lực sau lúc truy xuất, BE bỏ phần giải thích do model sinh và lưu `payload.sourceWarning`. `RAG_ONLY` dùng thông báo cố định của BE. `HYBRID` giữ phần học vụ do BE dựng từ tool. Nếu đã phát `text.preview`, BE gửi lại nội dung đã lưu với `replace=true` trước khi hoàn tất. `RUN_AGENT` đối chiếu mã trích dẫn trong đầu ra gốc của model để chọn đoạn nguồn hợp lệ. Lời đáp đã lưu và nội dung lịch sử trả về đã lọc mã trích dẫn. FE nhận các nguồn qua `citations`.

FE dùng fetch POST với Authorization Bearer và đọc text/event-stream; không dùng native EventSource GET. Thành công có Cache-Control:no-store và X-Accel-Buffering:no. Lỗi trước khi nhận request trả ApiResponse JSON với HTTP thích hợp; sau khi mở SSE, lỗi kết thúc đi qua agent.error/agent.limit_reached, không đổi HTTP status. Heartbeat agent.heartbeat khoảng 10 giây, không phải tiến độ hay tool giả.

FE đưa lỗi xác thực từ hai đường về cùng luồng đăng nhập. Trước khi mở stream, đọc `ApiResponse` JSON khi nhận HTTP 401 với mã 4000 hoặc 4009. Sau khi mở stream, đọc `data.code` trong envelope của frame `agent.error`. Mã 4000 ở đây là lỗi xác thực của lượt đang chạy và có thể xuất hiện khi cặp token đã được xoay ở tab khác. Dùng cặp token mới nhất và luồng refresh dùng chung ở mục 2. Khi refresh thành công, giữ người dùng trên trang chat. Có thể thử lại một lần nếu request bị từ chối trước SSE. Nếu lượt đã bắt đầu, dừng trạng thái đang trả lời và để người dùng chủ động gửi lại.

Khi thiếu refresh token hoặc server từ chối refresh do phiên không còn hợp lệ, FE dừng stream đang đọc, xóa thông tin đăng nhập, hiện một lần thông báo “Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.” và chuyển sang route đăng nhập bằng `replace`. Lỗi mạng, lỗi dịch vụ và terminal `agent.limit_reached` dùng thông báo riêng tại chat.

Mỗi frame có event name, id bằng sequence dạng chuỗi, data là AdvisorEventResponse: requestId UUID, sessionId chuỗi hoặc null, sequence tăng từ 1 theo request, data theo bảng. FE đọc frame qua dòng trống, ghép text.delta theo thứ tự; bỏ sequence đã xử lý và event của request cũ. Tên/nhãn tool do BE cung cấp, không lấy từ lời kể của model.

| Event | Nội dung data | Hành vi FE |
|---|---|---|
| agent.started | clientRequestId | Lưu requestId, hiện “Đang phân tích yêu cầu…” |
| agent.heartbeat | Object rỗng | Giữ kết nối, không tạo bước tool |
| agent.intent_preview | text, replace, displayMessage tích lũy của đoạn hiện tại để tương thích | Nối văn bản model intent vào đoạn trước hoặc sau bước định tuyến. Mỗi đoạn bắt đầu lại từ đầu. Khi replace=true hoặc BE chỉ gửi displayMessage, thay cả đoạn hiện tại |
| agent.intent_classified | displayMessage là “Đã xác định yêu cầu” | Chốt đoạn lời mở đầu, đánh dấu phân tích đã xong và thêm mốc định tuyến trước lời chuyển giao |
| tool.started | toolCallId, toolName, displayMessage tiếng Việt | Thêm bước thực thi khi backend tra cứu trực tiếp hoặc khi model gọi tool |
| tool.completed | toolCallId, toolName | Đánh dấu thao tác đã chạy xong, kể cả khi tra cứu trả về danh sách rỗng |
| tool.failed | toolCallId, toolName, code, displayMessage an toàn | Hiện lỗi thao tác. Lỗi tra cứu trực tiếp kết thúc lượt bằng `agent.error`. Agent có thể tiếp tục trong ngân sách khi tool do model gọi bị lỗi |
| agent.synthesizing | displayMessage là “Đang tổng hợp câu trả lời” | Hiện trạng thái chờ model xử lý kết quả tool |
| text.preview | text, replace | Nối văn bản vào đoạn đang sinh. replace=true cùng text có nội dung cập nhật đoạn hiện tại. replace=true cùng text rỗng đóng đoạn và giữ phần đã hiện khi chuyển sang tool. Nếu nguồn mất hiệu lực trước khi lưu, BE dùng `replace=true` để thay phần đã xem trước bằng nội dung hợp lệ đã lưu. |
| agent.verifying | displayMessage | Hiện “Đang tổng hợp các nguồn thông tin…” bên dưới luồng hoạt động sau khi Ollama sinh xong |
| ui.component | type, schemaVersion=1, payload | Render academic_profile, knowledge_sources, gpa_goal, prerequisite_impact, exam_score, academic_progress hoặc graduation_goal |
| context.updated | academicProfile, gpaGoal, prerequisiteImpact, examScore, academicProgress hoặc graduationGoal (mỗi event một field) | Cập nhật vùng tương ứng; giữ riêng kết quả thật, giả định GPA và điểm nhập thử |
| text.delta | delta | Nối text đã hậu kiểm |
| agent.completed | ChatResponse | Chốt bằng content/citations và ID đã lưu, tắt loading |
| agent.cancelled | reason | Dừng loading, không coi là có câu trả lời đã lưu |
| agent.limit_reached | reason | Báo đã chạm giới hạn, không tự gửi lại |
| agent.error | reason=ERROR, code, message an toàn | Hiện lỗi kết thúc; không có raw exception |

Terminal là một trong agent.completed/cancelled/limit_reached/error, loại trừ nhau. Tool đã bắt đầu nhưng bị hủy có thể thiếu completed/failed. FE chốt bước đó theo terminal. Nội dung thinking, system prompt và raw arguments ở phía backend. Khi socket mất, FE dùng GET status để tra kết quả đã lưu. Chưa có replay/resume theo Last-Event-ID.

FE giữ các nhóm bước hiển thị trong khung chat, người dùng có thể thu gọn bằng tay. Nếu lượt bị gián đoạn, FE giữ các đoạn intent đã hiện, dừng hiệu ứng sinh văn bản và đánh dấu bước đang chạy chưa hoàn tất. Các đoạn intent chỉ thuộc lượt đang hiển thị. FE lấy phần văn bản của luồng trả lời cho nút sao chép. Lịch sử hội thoại hiển thị câu trả lời đã lưu.

Backend phát `agent.synthesizing` sau khi hoàn tất vòng tool và kiểm tra ngân sách cho lần gọi model tiếp theo. Một vòng có nhiều tool chỉ phát một lần. FE xếp trạng thái phân tích, từng đoạn văn bản, bước tool và nhãn tổng hợp theo thứ tự nhận. Heartbeat giữ trạng thái kết nối.

Sự kiện `text.preview` mang phần văn bản vừa sinh từ Ollama hoặc lời đáp `OUT_OF_SCOPE` từ router sau khi BE che mẫu nhạy cảm và lọc mã trích dẫn. BE giữ lại từ đang sinh để lọc được mã bị chia giữa nhiều đoạn model gửi. Khi chuyển sang tool, FE kết thúc đoạn đang sinh và thêm bước tool phía dưới. Với các nhánh trả lời có bước hậu kiểm nguồn, dòng `agent.verifying` xuất hiện trong lúc BE kiểm tra tính khả dụng của nguồn và ghi kết quả. Khi nhận `agent.completed`, FE giữ luồng đã hiện rồi hiển thị thẻ học vụ, mục **Nguồn:** và `payload.sourceWarning` nếu có. Nguồn và cảnh báo xuất hiện sau khi dòng `agent.verifying` đã hiện ít nhất 3 giây. Cảnh báo hiển thị chữ nghiêng ở dòng cuối của câu trả lời, cả trong lượt trực tiếp và lịch sử. `ChatResponse.content` dùng khi lượt chưa có bản xem trước câu trả lời từ `text.preview` và khi mở lịch sử đã lưu. Khi lượt gián đoạn, FE dừng hiệu ứng stream, giữ phần văn bản xem trước đã hiện trong khung chat hiện tại và báo lượt chưa hoàn tất. Client chỉ hỗ trợ `text.delta` vẫn nhận phần văn bản đã lưu.

Model trả nội dung cuối bằng văn bản. Backend ghép bảng và số liệu từ kết quả tool đã xác minh. Nhận xét từ văn bản model được dùng cho diễn biến học tập và mục tiêu tốt nghiệp khi qua bộ lọc định tính.

Component `academic_profile` có payload AdvisorAcademicProfileResponse: currentSemesterId/name; cumulativeGpa/currentSemesterGpa; accumulatedCredits/requiredGraduationCredits/currentRegisteredCredits; graduationTargetGpa/semesterTargetGpa; currentSemesterCourseCount/currentSemesterGradedCourseCount; historyComplete, scopeNotice, observedAt giờ Việt Nam. Các số có thể null khi thiếu dữ liệu; 0 là số liệu hợp lệ. Không có tên, mã sinh viên, Student ID, email hoặc CCCD trong payload. observedAt không phải snapshotRef/revision. Component `knowledge_sources` dùng CitationResponse[]; `gpa_goal`, `prerequisite_impact`, `exam_score` lần lượt dùng GpaGoalResponse, PrerequisiteImpactResponse, MinimumExamScoreResponse giống các field trong payload đã lưu/agent.completed. Hai component academic_progress/graduation_goal dùng AcademicProgressResponse/GraduationGoalResponse như payload lưu lịch sử. SchemaVersion=1 của từng component độc lập phiên bản 3 của envelope message. Chỉ phát component sau khi lưu thành công; không có suggestions.ready. Kết quả mới trong GET status nằm ở response.payload khi COMPLETED, không thêm field kết quả tạm vào status.

GET `/api/v1/ai/chat-requests/{requestId}` và POST cùng đường dẫn thêm `/cancel` trả ApiResponse<AdvisorRequestStatusResponse>, no-store. Status có requestId/clientRequestId/sessionId, state RUNNING/COMPLETED/CANCELLED/FAILED/LIMIT_REACHED, startedAt/finishedAt, lastSequence, modelCalls/toolCalls/reservedTokens, stopReason/errorCode, response ChatResponse khi hoàn tất và academicProfile nếu tool đã lấy được. `toolCalls` đếm lần model gọi tool. Profile trong status lỗi/hủy chỉ là dữ liệu đọc tạm, không phải một lượt trả lời hoặc artifact đã lưu. Chỉ chủ sở hữu được xem/hủy; request không có, hết retention hoặc của người khác cùng 404/4611. Hủy trạng thái đã kết thúc trả nguyên trạng thái, không hủy lại.

Stop nên gọi /cancel ngay khi có requestId rồi abort fetch. Mất kết nối cũng dừng lượt khi servlet phát hiện; request đang chờ SDK có thể chưa giải phóng I/O ngay. BE loại kết quả muộn, chặn tool/model/lưu tiếp và giữ suất worker đến khi tác vụ thực sự thoát. Nếu transaction lưu đã bắt đầu trước thao tác hủy, hủy chờ chốt và có thể nhận COMPLETED; FE đọc status để xác định. reason/stopReason gồm USER_REQUEST, DISCONNECTED, INTERRUPTED cho hủy; DEADLINE, CONNECTION_TIMEOUT, MODEL_OR_TOKEN_BUDGET, MODEL_CALL_BUDGET, TOOL_BUDGET cho giới hạn; COMPLETED hoặc ERROR cho hai trạng thái cuối tương ứng. Không coi unit test là bằng chứng về transaction/concurrency DB thật.

Trong cùng instance, gửi lại cùng clientRequestId của một user hoặc mở thêm lượt khi user đang có worker trả 409/4612; field error `requestId` chứa UUID của lượt đã nhận. FE dùng UUID đó gọi GET status; không tự chạy lại model. Quy tắc áp dụng cả request đã hoàn tất còn retention. Trạng thái và idempotency chỉ lưu runtime tối đa 1.000 request, retention 10 phút từ terminal và chỉ dọn sau khi worker thoát; restart làm mất chúng, trả 404. Lịch sử text/citations/payload đã hoàn tất vẫn lưu bằng conversation hiện có; reload dựng lại component từ payload, không replay tool trace. Idempotency bền chưa triển khai; không thêm bảng/cột cho payload hội thoại.

Mặc định mỗi instance có một suất chung cho Agent và What-If Analyze, với tối đa một lượt Agent cho mỗi sinh viên. Hết suất hoặc đầy registry trả 503/4613, Retry-After:10 trước SSE. Quota 10 câu/phút/User ID, vượt trả 429/4606 và Retry-After:60. Mỗi lượt Agent tối đa 5 model calls gồm lần cuối không cấp tool, 8 tool calls thực thi kể cả tool lỗi, và 2 lần cùng tool + arguments chuẩn hóa. Ngân sách mặc định cho văn bản lịch sử là 2.000 token. Backend cắt theo cặp và tính cả ngữ cảnh học vụ vào ngân sách toàn prompt.

Deadline mặc định của lượt Agent là 899 giây. Kết nối SSE chừa thêm 1 giây để gửi sự kiện kết thúc, với timeout tối đa 900 giây. Một lần gọi HTTP tới Ollama có timeout tối đa 600 giây. [Cấu hình Ollama](../../src/main/resources/application.yaml)

Ngân sách dùng ước lượng CL100K_BASE. Input mỗi vòng tối đa 12.000 token gồm context/schema và dự phòng 512, output yêu cầu model tối đa 2.000, tổng reservation tối đa 30.000 cộng dồn mọi vòng. Backend reserve toàn bộ output trước mỗi call, độc lập với số token thực tế Ollama ghi nhận. Chạm budget/deadline phát limit_reached, không lưu lượt trả lời dở. Không giữ transaction DB trong lúc gọi model/tool.

### Tool đánh giá học tập và phân tích mục tiêu GPA tốt nghiệp

Hai tool dùng cùng POST `/ai/chat/stream`, auth/ownership, ngân sách, trace và terminal hiện có. Request chat vẫn chỉ có message/clientRequestId/sessionId. BE dựng số liệu từ kết quả đã kiểm chứng; model có thể trả riêng nhận xét định tính ngắn, không chứa chữ số, HTML hoặc code fence. Nhận xét sai định dạng bị bỏ, số liệu đã tính vẫn được giữ. Không thêm model call riêng hoặc dùng nội dung model làm số liệu cho component.

**getAcademicProgress.** Không nhận arguments ngoài `{}`. Academic đọc hồ sơ, lịch sử lượt học, kỳ và CTĐT trong snapshot read-only REPEATABLE_READ. Chỉ lấy kỳ đã bắt đầu theo ngày Việt Nam, giữ tín chỉ snapshot, chọn lượt có kết quả mới nhất cho tích lũy như học vụ hiện hành. Trả AcademicProgressResponse với GPA/tín chỉ, creditsToRequirement, latestFailedCredits, observedRetakenSubjectCount, completedSemesterGpaChange, semesters, latestFailedCourses, calculatedAt và thông báo phạm vi. Không có danh tính, email hoặc CCCD trong response tool.

- semesters sắp mới nhất trước; mỗi hàng có semesterId/name/startDate, ended, resultsComplete, courseCount/gradedCourseCount, registeredCredits/gradedCredits và semesterGpa. resultsComplete chỉ có nghĩa các lượt hiển thị của kỳ đã đủ kết quả, không thay historyComplete.
- completedSemesterGpaChange là GPA kỳ đã kết thúc và đủ điểm gần nhất trừ kỳ tương tự liền trước, chỉ tính khi historyComplete=true và có đủ hai kỳ. GPA kỳ đang học hoặc còn thiếu điểm không được dùng làm xu hướng hoàn tất.
- latestFailedCourses là lượt chưa đạt mới nhất của từng môn theo quy tắc tính GPA. Với lịch sử chưa đầy đủ, danh sách chỉ phản ánh phần đang quản lý; cumulativeGpa/accumulatedCredits/creditsToRequirement/latestFailedCredits và xu hướng trả null. Điểm F=0 vẫn là kết quả, không phải chưa nhập.
- observedRetakenSubjectCount đếm môn có nhiều lượt hiển thị không hủy/ẩn/tương lai; không kết luận đã thống kê đủ toàn khóa khi historyComplete=false. creditsToRequirement chỉ là khoảng thiếu tín chỉ so ngưỡng, không phải số tín chỉ mới trong mẫu số GPA hoặc xác nhận đủ điều kiện tốt nghiệp.
- Text chat tóm tắt tối đa 50 kỳ và 50 môn chưa đạt; payload giữ các hàng đã đọc. Context gửi model tối đa 12 kỳ và 50 môn, vẫn chịu ngân sách toàn prompt. Không tự đánh giá/ghi trạng thái cảnh báo hoặc suy độ khó môn.

**analyzeGraduationGoal.** Arguments chỉ có electiveCourseReferences (mảng tối đa 100 mã/tên, mỗi chuỗi không blank và tối đa 255 ký tự), electiveSelectionConfirmed và resetPlan (hai boolean JSON bắt buộc). Không nhận Student ID, mục tiêu, số tín chỉ tùy ý hoặc kỳ do model chọn. Mục tiêu đọc lại từ Student.targetGpa, null khác 0; không lấy semesterTargetGpa thay thế.

- Lần đầu chưa có lựa chọn gửi []/false/false. Nếu CTĐT có ELECTIVE, tool yêu cầu sinh viên nêu và xác nhận toàn bộ lựa chọn; không mặc định mọi môn tự chọn đều bắt buộc. Gửi tập mã đầy đủ khi thay đổi. [] và resetPlan=false giữ lựa chọn/câu hỏi làm rõ cũ; khi thay tập khác, không tự kế thừa xác nhận cũ. Muốn bỏ hết lựa chọn dùng resetPlan=true; có thể xác nhận rõ tập rỗng.
- Mã/tên khớp chính xác trước, sau đó tên chứa duy nhất; không khớp hoặc mơ hồ trả NEEDS_CLARIFICATION và pendingElectiveCourseReferences. Context giữ lựa chọn đã xác nhận hoặc đang chờ từ các cặp hội thoại được chọn. Mỗi phép tính gọi lại facade; CTĐT đổi ID yêu cầu xác nhận lại, không chuyển ngầm lựa chọn cũ. Mục tiêu/điểm/thang trong history không thay dữ liệu hiện hành.
- Academic tự dựng remainingCourses từ REQUIRED chưa đạt, ELECTIVE đã chọn và các lượt đang đăng ký. Lượt đăng ký cho kỳ sắp tới vẫn dùng tín chỉ snapshot; điểm của kỳ tương lai bị loại khỏi GPA nền. Môn sẽ đăng ký dùng tín chỉ danh mục hiện hành. Lượt đã có kết quả giữ cố định; học lại môn chưa đạt thay cả điểm và tín chỉ lượt cũ, không cộng hai lượt. Không đề xuất cải thiện môn đã đạt; kết quả đạt đã ẩn được đối chiếu mốc kỳ và yêu cầu đối soát nếu thiếu lượt tính GPA tương ứng.
- Tối đa 2.000 môn CTĐT. Thiếu lịch sử đầy đủ/CTĐT/mốc kỳ, môn trùng hoặc lượt đang học không nhất quán trả DATA_INCOMPLETE. Không có mục tiêu trả TARGET_NOT_SET và hướng dẫn Profile. Nếu kế hoạch chưa bao phủ tín chỉ yêu cầu ngay cả khi mọi môn còn lại đạt, hỏi bổ sung tự chọn hoặc báo dữ liệu chưa đủ; không tự thêm tín chỉ giả.
- GraduationGoalResponse giữ status, curriculumId, historyComplete, targetGpa/cumulativeGpa/currentGradedCredits/requiredGraduationCredits, các lựa chọn tự chọn, danh sách tự chọn khả dụng, remainingCourses, remainingCredits/projectedGradedCredits, requiredAverageGrade4/maximumGrade4/maximumPossibleGpa/meetsTargetAtMaximum, calculatedAt/scopeNotice/message. Mỗi môn còn lại có tín chỉ thực dùng, registeredEnrollmentId, replacedEnrollmentId/replacedCredits/replacedGrade4 để phân biệt lượt mới và thay thế.
- Với F là tổng điểm có trọng số của phần giữ cố định, R là tín chỉ các lượt còn lại và C là tổng tín chỉ tính GPA sau thay thế: mốc trung bình là max(0, (max(0, targetGpa−0,005)×C−F)/R), làm tròn lên sáu chữ số. R=0 trả mốc null. Đây là cận toán học theo HALF_UP hai chữ số, chưa phải phân bổ điểm rời rạc từng môn; mỗi môn vẫn phải đạt và thỏa tiên quyết.
- Cận trên gán mỗi môn còn lại mức hệ bốn cao nhất của thang Enrollment, dùng cùng phép chia GPA. UNREACHABLE chỉ khi cận trên đã làm tròn vẫn dưới mục tiêu. ANALYZED nghĩa có phân tích và phương án tất cả đạt mức cao nhất chạm mục tiêu trong kế hoạch; không chứng minh dễ đạt hoặc xác nhận đủ nhóm tự chọn, chứng chỉ, tương đương/lịch mở môn và mọi điều kiện tốt nghiệp. Luôn hiển thị scopeNotice.
- Context model tóm tắt tối đa 100 lựa chọn tự chọn; text chat tối đa 50 môn trong mỗi nhóm, payload giữ đầy đủ trong giới hạn. Không ghi mục tiêu, điểm, đăng ký, cảnh báo hoặc bảng kịch bản. Service/policy thuộc Academic; AI chỉ điều phối và nhận xét. Unit test dùng facade/model mock; chưa nghiệm thu model thật, PostgreSQL hoặc FE/proxy.

### Tool tìm phương án GPA kỳ và hỏi tiếp

Đây là tool nội bộ của Agent trên cùng POST /ai/chat/stream, không thêm endpoint hoặc field request chat. Tool nhận conditionChanges và resetConditions; mỗi điều kiện có courseReference (mã/tên môn), enrollmentId nullable chỉ khi BE đã cung cấp, comparison và gradeLetter. EXACT là đúng mức điểm, AT_MOST là tối đa, AT_LEAST là ít nhất, REMOVE gỡ điều kiện của một môn; UNSPECIFIED dùng khi câu như “đạt B” chưa rõ nghĩa. Không nhận Student ID, kỳ hoặc mục tiêu tùy chọn. Arguments sai kiểu/key lạ không chạy tool; miền điểm và đối chiếu môn được Academic kiểm tra trên dữ liệu hiện hành.

BE tự tải snapshot kỳ hiện tại và Student.semesterTargetGpa. Thiếu mục tiêu trả TARGET_NOT_SET và hướng dẫn cập nhật Profile, không lấy graduationTargetGpa thay thế; mục tiêu 0 hợp lệ. Không có kỳ hiện tại giữ lỗi 400/1001 theo snapshot, không chọn kỳ gần nhất. Kỳ không có môn trả NO_COURSES. Môn mơ hồ/không khớp, mức điểm không thuộc thang, cách so sánh chưa rõ hoặc điều kiện mâu thuẫn trả NEEDS_CLARIFICATION cùng snapshot và pendingConditions; không tự bỏ điều kiện để tìm kết quả. Điểm đã công bố luôn giữ nguyên kể cả còn hạn sửa.

Điều kiện cùng message được áp dụng đồng thời. Các thay đổi cùng một lượt học thay toàn bộ điều kiện cũ của lượt đó; nhiều điều kiện trong nhóm mới giao nhau. REMOVE không được trộn với điều kiện thêm của cùng môn. Các môn khác giữ điều kiện đã lưu; điểm solver từng đề xuất không tự trở thành điều kiện. resetConditions chỉ dùng khi người dùng yêu cầu bắt đầu lại/bỏ hết điều kiện. Khi hỏi làm rõ, Agent gửi lại đủ pendingConditions sau điều chỉnh. Khi chuyển kỳ, tool hỏi bắt đầu lại cho kỳ hiện tại, không tự chuyển ID lượt học/điều kiện kỳ cũ sang kỳ mới. GET lịch sử vẫn đọc nguyên kết quả thuộc kỳ cũ.

Với môn đã công bố có nhãn thuộc thang hiện hành, điều kiện điểm chữ được đối chiếu theo nhãn đó; GPA vẫn dùng hệ 4 đã lưu theo mục 7.8. Ví dụ A lịch sử lưu 4,0 vẫn thỏa đúng/tối đa A, nhưng không thỏa ít nhất A+. Nếu thiếu nhãn hoặc nhãn không còn trong thang, giữ đối chiếu hệ 4 đã lưu; điều kiện EXACT vẫn phải khớp nhãn khi nhãn đã có.

Solver tìm trên các điểm hệ 4 hợp lệ, ưu tiên tránh F có thể tránh rồi giảm điểm cao nhất cần đạt của các môn chưa công bố. F đã công bố hoặc bắt buộc bởi điều kiện được giữ. Đồng hạng giảm từng môn theo thứ tự mã môn/Enrollment ID, không suy độ khó hoặc tối ưu tổng điểm dư. Cận trên gán mỗi môn mức cao nhất còn hợp lệ, dùng cùng phép chia HALF_UP hai chữ số với học vụ. Trước trả SOLVED/INFEASIBLE, gọi lại preview với snapshotRef để đối chiếu nguồn và xác minh phương án/cận bằng GpaSimulationPolicy; đổi điểm, mục tiêu, thang hoặc kỳ giữa lúc tính trả 409/4801, không lưu kết quả sai.

GpaGoalResponse gồm status, snapshot, conditions, pendingConditions, preview, maximumPossibleSemesterGpa, optimal, evaluatedAssignments, calculatedAt và message. SOLVED có preview đã kiểm tra; optimal=false nghĩa phương án hợp lệ nhưng chưa chứng minh tối ưu. INFEASIBLE chỉ khi cận trên dưới mục tiêu. SEARCH_LIMIT_REACHED là chưa tìm được trong ngân sách, không phải không thể đạt. Các trạng thái nghiệp vụ này là kết quả tool và có thể được lưu trong lượt chat COMPLETED; khác agent.limit_reached do toàn lượt bị hủy/hết ngân sách, vốn không ghi câu trả lời dở. Nếu lần gọi solver mới lỗi trước khi có kết quả, BE trả chưa thể xác minh, không phát lại phương án thành công trước đó hoặc thay bằng template hồ sơ. Tích lũy thiếu lịch sử vẫn null, kết quả kỳ không bảo đảm mục tiêu tốt nghiệp.

Giới hạn solver: academic.gpa-goal-solver.maximum-evaluations mặc định 10.000, ghi đè GPA_GOAL_MAXIMUM_EVALUATIONS; execution-timeout mặc định 5s, ghi đè GPA_GOAL_EXECUTION_TIMEOUT, phải dương và không quá 10s. Tối đa tổng 1.000 điều kiện cũ và mới trong một lần tính. Tìm kiếm chạy ngoài transaction DB; kiểm tra interrupt/ngân sách giữa các lần đánh giá. Stop/deadline chung vẫn loại kết quả muộn. Payload được BE tạo và lưu nguyên tử cùng cặp hỏi đáp trong content TEXT; không ghi học vụ, mục tiêu hoặc tạo bảng kịch bản. Unit test/mock kiểm tra thuật toán, JSON, memory, SSE và điều phối; chưa kiểm chứng model thật, PostgreSQL hoặc SSE qua proxy.

### Tool phân tích tiên quyết

Tool `analyzePrerequisiteImpact` nhận scope và courseReferences (tối đa 100 mã/tên môn, mỗi chuỗi không blank và tối đa 255 ký tự); không nhận danh tính hoặc kỳ tùy chọn. `SEMESTER_OVERVIEW` dùng `courseReferences=[]` làm đầu vào đầy đủ và chỉ tạo hàng cho các môn đã đăng ký kỳ hiện tại. Chỉ dẫn cho model coi yêu cầu các môn trong kỳ này hoặc lời xác nhận phân tích cả kỳ ở lượt tiếp theo là phạm vi đã rõ. `COURSE_IMPACT` dùng khi chọn một hoặc nhiều môn trong CTĐT của sinh viên hoặc kỳ hiện tại, kể cả chưa đăng ký. Môn chưa đăng ký có `enrollmentId=null` và `registeredInCurrentSemester=false`. Đối chiếu mã/tên chính xác trước, sau đó tên chứa duy nhất. Nếu thiếu mã/tên hoặc tên không xác định được một môn duy nhất, backend trả `NEEDS_CLARIFICATION` để bổ sung thông tin.

Academic đọc snapshot read-only REPEATABLE_READ qua People, Enrollment, Curriculum và Scheduling. Dùng quan hệ tiên quyết hiện hành của CTĐT và tải tiếp các môn tiên quyết lịch sử bên ngoài CTĐT khi cần. Điều kiện đầu vào chỉ dùng kết quả COMPLETED ở kỳ bắt đầu trước kỳ hiện tại; kết quả đạt trong kỳ hiện tại có thể loại ảnh hưởng giả định trượt nhưng không mở điều kiện đầu cùng kỳ. Giữ cả kết quả đạt đã xóa mềm theo policy đăng ký, loại kỳ tương lai. Không đủ mốc kỳ/lịch sử, thiếu CTĐT hoặc đồ thị có chu trình phải báo thiếu dữ liệu, không suy từ dữ liệu rỗng thành đã thỏa hoặc chưa học.

Mỗi hàng là một giả định không đạt độc lập; không gán F đồng thời toàn kỳ hoặc sửa điều kiện GPA. Kết quả đã đạt được giữ; không lan truyền giả định xuyên qua môn phụ thuộc đã hoàn thành. directImpacts có đường hai môn, indirectImpacts dài hơn; trả một đường ngắn nhất cho mỗi môn đích để giải thích, không liệt kê mọi đường có thể. Đây là phụ thuộc học tập, chưa đủ lịch mở lớp/kế hoạch để kết luận lùi kỳ hoặc ngày tốt nghiệp.

PrerequisiteImpactResponse có status, scope, semester nullable, historyComplete, graphComplete, prerequisiteStatus, impactStatus, courseReferences/pendingCourseReferences, courses, calculatedAt, scopeNotice và message. Trạng thái từng điều kiện/ảnh hưởng là SATISFIED, BLOCKED hoặc INSUFFICIENT_DATA; passedBeforeSemester nullable, không ép null thành false. Phân biệt prerequisiteStatus (điều kiện vào kỳ) với impactStatus (khi không đạt). Trạng thái tổng status là COMPLETED, NEEDS_CLARIFICATION, DATA_INCOMPLETE hoặc SEARCH_LIMIT_REACHED; COMPLETED không có nghĩa mọi điều kiện SATISFIED. Chưa có kỳ hiện tại trả DATA_INCOMPLETE, semester=null.

Giới hạn: 2.000 môn trong đồ thị, đọc theo lô 500, tối đa 200 môn đích và chuỗi dài 64 môn cho mỗi hàng. Chạm giới hạn trả SEARCH_LIMIT_REACHED, không coi phần chưa duyệt là thỏa. Text chat tóm tắt tối đa 50 hàng và 20 chuỗi mỗi nhóm; payload vẫn giữ đầy đủ phần đã tính trong giới hạn. Văn bản học vụ ghép tối đa khoảng 18.000 ký tự, sau đó hướng dẫn xem bảng. Stop/deadline chung chặn kết quả muộn và lưu dở như các tool khác.

### Tool tính điểm thi tối thiểu

Quick Tool “Tính nhanh điểm thi KTHP” hướng dẫn nhập TP1, TP2 và điểm chữ mục tiêu. Nút “Tạo prompt nhanh” điền câu hỏi vào composer để người dùng gửi qua `AdvisorChatRequest`. Khi chat trực tiếp, người dùng cũng có thể nhập TP1 và TP2 rồi hỏi các ngưỡng điểm chữ.

Trong câu hỏi về điểm, router hiểu “điểm KTHP”, “kthp” và “hết môn” là điểm thi kết thúc học phần. “Điểm thi qua môn” đặt mục tiêu tìm điểm thi tối thiểu để đạt học phần. “Điểm giữa kỳ” và “điểm kiểm tra giữa kỳ” (kể cả cách viết “giữa kì”) là TP2.

Model gọi `solveExamScore` với `componentScore1`, `componentScore2`, `targetGradeLetter` tùy chọn và `resetInputs` boolean. TP1/TP2 là JSON number trong [0,10], tối đa ba chữ số thập phân có nghĩa. 0 là điểm hợp lệ. Thiếu điểm, điểm sai giới hạn hoặc điểm chữ không có trong thang hiện hành trả `NEEDS_CLARIFICATION`. Tính thử dùng điểm nhập trong chat. Tool đọc thang quy đổi hiện hành của Enrollment.

Khi câu hỏi mới nhất nêu trực tiếp một mục tiêu duy nhất, ví dụ “để đạt D” hoặc “mục tiêu D+”, backend ưu tiên điểm chữ đó trước mục tiêu do model truyền hoặc ngữ cảnh cũ. Dấu `+` là một phần của điểm chữ. Nếu câu hỏi nêu nhiều mức hoặc diễn đạt gián tiếp, Agent tiếp tục xác định mục tiêu theo ngữ cảnh.

Enrollment tính quá trình bằng 0,3 TP1 + 0,7 TP2 và tổng kết bằng 0,3 quá trình + 0,7 thi. Cả hai bước làm tròn HALF_UP đến một chữ số. Với mỗi mốc đã chọn, backend tìm điểm thi nhỏ nhất theo bước 0,001 trong [0,10] bằng cùng chính sách tính điểm. `minimumExamScoreTwoDecimals` là mốc làm tròn lên an toàn khi chỉ nhập hai chữ số. Ví dụ TP1 = 8, TP2 = 7 cho quá trình 7,3. Mốc A trong thang hiện tại cần 8,943 điểm thi, hoặc 8,95 nếu nhập hai chữ số.

Kết quả vẫn đi qua component `exam_score` và `MinimumExamScoreResponse` trong lịch sử. FE render theo payload:

- Nếu `gradeThresholds` có dữ liệu, hiển thị điểm quá trình và các mốc theo thứ tự giảm dần. Mỗi dòng có `targetGradeLetter`, `targetMinimumScore10`, `reachable`, `minimumExamScore` và `minimumExamScoreTwoDecimals`. Dòng `reachable=false` có hai giá trị điểm thi bằng null. Hiện “Chưa thể đạt kể cả khi thi 10” cho dòng đó.
- Nếu người dùng chỉ hỏi một mức điểm chữ, BE dùng các field kết quả một mốc hiện có. `SOLVED` có điểm thi tối thiểu. Popup chi tiết hiển thị “Điểm thi KTHP cần đạt” khi có mốc nhập hai chữ số. `UNREACHABLE` trả điểm tổng kết tối đa khi thi 10, và `NEEDS_CLARIFICATION` trả hướng dẫn bổ sung dữ liệu. FE vẫn dùng cách này cho payload cũ và có thể hiển thị `subjectName` nếu bản ghi lịch sử có giá trị.

Lần gửi đủ hai điểm bắt đầu phép tính mới. Nếu người dùng hỏi tiếp, ví dụ “đổi TP2 thành 8” hoặc “vậy nếu muốn A?”, tool có thể lấy đầu vào còn thiếu từ phép tính gần nhất trong các cặp đã chọn của đúng hội thoại. `resetInputs=true` bắt đầu lại. Các kết quả trong lịch sử giữ thang điểm và thời điểm đã tính.

### Popup What-If — snapshot, preview và nhận xét tạm

Các API `/ai/what-if/*` dùng `Cache-Control: no-store` và độc lập với hội thoại chat. Chỉ STUDENT với JWT ACCESS và tài khoản/phiên DB hợp lệ được sử dụng. Service vẫn chặn principal null. Request chỉ nhận snapshotRef và assumptions. Popup tính giả định và giữ nhận xét tạm thời. Đọc snapshot bằng transaction read-only REPEATABLE_READ. Transaction kết thúc trước khi gọi model.

**Snapshot.** GET không có tham số chọn kỳ. BE luôn xác định lại kỳ hiện tại qua Scheduling (ưu tiên kỳ đang học theo ngày Việt Nam, sau đó kỳ đang trong khoảng đăng ký); không có kỳ hiện tại trả 400/1001 với errors.semesterId, FE hiển thị thông báo chưa có kỳ khả dụng. Không tự chọn kỳ gần nhất hoặc lấy kỳ từ dropdown/history. Kỳ hiện tại chưa đăng ký môn trả courses=[]. Học vụ cá nhân/bảng điểm ngoài AI vẫn hỗ trợ đọc kỳ cũ theo contract riêng.

GpaSimulationSnapshotResponse gồm snapshotRef, observedAt, semester, historyComplete/scopeNotice, requiredGraduationCredits, graduationTargetGpa, semesterTargetGpa, defaultGrade4, gradeOptions và courses. Hai mục tiêu được đọc từ profile tại thời điểm xử lý, chỉ hiển thị và hướng dẫn quay lại Profile để đổi. Mỗi course có enrollmentId, subjectId/code/name, credits snapshot, canAdjustGrade, actualGrade4/actualGradeLetter. Chỉ lượt REGISTERED chưa có kết quả được nhập giả định; các lượt COMPLETED/FAILED đã có điểm giữ chỉ đọc, kể cả còn hạn sửa hoặc là kết quả cũ thiếu mốc công bố. Loại lượt hủy/xóa mềm như nguồn học vụ. Không giới hạn số môn theo prototype và không hardcode tên môn/tín chỉ.

gradeOptions là các điểm hệ 4 hợp lệ từ thang Enrollment, tăng dần và loại trùng theo giá trị số; letters giữ các nhãn cùng điểm nếu cấu hình có. Thang hiện hành tại mục 7.8 trả hai option riêng cho A và A+. FE dựng slider theo chỉ số option, không tự dùng bước 0,5 hoặc gộp hai nhãn này. defaultGrade4 là option ở chỉ số floor(số option/2), để khởi tạo đầy đủ giả định cho các lượt chưa có kết quả. Đây là điểm giả định khởi tạo, không phải dự báo của BE/AI. Không có cờ khóa môn trong popup.

snapshotRef là SHA-256 của chủ sở hữu và dữ liệu ảnh hưởng phép tính, gồm kỳ, các lượt đến kỳ đó, phạm vi lịch sử, thang quy đổi và mục tiêu tốt nghiệp/tín chỉ yêu cầu đang đọc. Không phải ID bản ghi hoặc token cấp quyền. Thời điểm đọc/gradeLocked không tự làm đổi reference; mỗi preview/analyze tải lại dữ liệu từ facade rồi đối chiếu reference. Điểm công bố/điều chỉnh, lượt học, thang hoặc dữ liệu nền thay đổi thì trả 409/4801.

**Đầu vào preview/analyze.** Cả hai dùng GpaSimulationRequest, chỉ nhận snapshotRef và assumptions. BE xác định lại kỳ hiện tại ở từng request; chuyển kỳ trong lúc popup mở làm snapshotRef cũ không còn hợp lệ, trả 409/4801 để tải lại. enrollmentId bắt buộc là số nguyên JSON dương; snapshotRef là 64 ký tự hex chữ thường từ snapshot. assumptions bắt buộc là mảng, tối đa 1.000 phần tử, mỗi phần tử chỉ có enrollmentId và grade4. Phải có đúng một phần tử cho mỗi lượt chưa có kết quả của kỳ hiện tại, không trùng/thiếu/thừa, không gửi lượt đã công bố hoặc của người khác. [] hợp lệ khi kỳ không còn lượt cần giả định. grade4 là số JSON thuộc gradeOptions; không nhận chuỗi, boolean, null hoặc điểm nằm giữa các option. Field lạ (kể cả semesterId/semesterTargetGpa/graduationTargetGpa/locked/sessionId/studentId=null) bị từ chối 400/1001 cùng field errors.

BE tải lại Student.semesterTargetGpa và Student.targetGpa qua People facade cho mỗi snapshot/preview/analyze; không nhận mục tiêu từ client hoặc tự fallback giữa hai loại. null là chưa đặt trong hồ sơ, 0 là mục tiêu hợp lệ riêng. Mục tiêu kỳ mặc định dùng để so sánh GPA của kỳ hiện tại, giữ nguyên qua các kỳ đến khi đổi tại Profile. Cả hai mục tiêu tham gia snapshotRef; profile đổi mục tiêu sau lúc mở popup thì 409/4801, FE tải snapshot lại. graduationTargetGpa không dùng để kết luận điều kiện tốt nghiệp.

**Preview.** Trả snapshotRef, semesterId, calculatedAt, semesterGpa/cumulativeGpa, accumulatedCredits, semesterCredits, semesterTargetGpa, meetsSemesterTarget/semesterTargetGap, graduationTargetGpa, requiredGraduationCredits, historyComplete/scopeNotice và courses đã áp giả định. Mỗi course có enrollmentId, subjectCode/name, credits, hasPublishedGrade, grade4, gradeLetters. FE hiển thị rõ điểm thật với điểm giả định. GPA kỳ dùng toàn bộ lượt của kỳ sau áp giả định; F=0 vẫn có trọng số. GPA tích lũy đến kỳ chọn lại lượt có kết quả mới nhất của mỗi môn, học lại thay điểm/tín chỉ snapshot cũ; không dùng điểm kỳ sau hoặc GPA dashboard đã làm tròn làm đầu vào. HALF_UP hai chữ số ở phép chia cuối; so mục tiêu theo GPA đã làm tròn. semesterCredits là tín chỉ các lượt đang hiển thị trong kỳ, không phải tín chỉ đã đạt.

Kỳ không có tín chỉ tính GPA trả semesterGpa=null, meetsSemesterTarget/semesterTargetGap=null. Thiếu mục tiêu cũng trả hai field đánh giá null. Lịch sử chưa đủ vẫn tính riêng kỳ đang quản lý, nhưng cumulativeGpa/accumulatedCredits=null và phải hiển thị scopeNotice. requiredGraduationCredits có thể null khi chưa gắn CTĐT. Chưa tính GPA trung bình cần cho phần học còn lại hoặc bảo đảm GPA tốt nghiệp vì chưa có kế hoạch tương lai/nhóm tự chọn/học lại đầy đủ.

**Nhận xét AI.** Cả hai endpoint phân tích tính lại preview trước khi gọi model Ollama mặc định đúng một lần, tắt thinking và dùng prompt riêng của popup. `POST /analyze` trả JSON với `data.preview` và `data.comment` đã hoàn chỉnh. `POST /analyze/stream` phát preview và nhận xét qua SSE khi model đang sinh văn bản. Số liệu GPA và mục tiêu để hiển thị lấy từ preview. FE render các đoạn nhận xét dưới dạng văn bản thuần.

**SSE What-If.** Gọi `POST /api/v1/ai/what-if/analyze/stream` bằng `fetch` với JWT Bearer, JSON body như `/analyze` và `Accept: text/event-stream, application/json`. Response thành công có `Content-Type: text/event-stream`, `Cache-Control: no-store` và `X-Accel-Buffering: no`. Mỗi frame gồm tên event và một JSON trực tiếp trong `data:`. Các dòng comment keep-alive bắt đầu bằng `:` và có thể bỏ qua.

| Event | JSON trong `data:` | Hành vi FE |
|---|---|---|
| `simulation.preview` | `{ preview: GpaSimulationPreviewResponse, summary: string }` | Hiển thị preview đúng bộ điểm và phần tổng hợp do BE tạo. |
| `simulation.delta` | `{ text: string }` | Nối nguyên văn đoạn nhận xét ngay khi nhận được, giữ khoảng trắng giữa các đoạn. |
| `simulation.completed` | `{}` | Tắt loading và đánh dấu nhận xét hoàn tất. |
| `simulation.error` | `{ code: number, message: string }` | Tắt loading và báo lỗi. Nếu đã có văn bản, đánh dấu nhận xét chưa hoàn tất. |

Lỗi xác thực, snapshot, đầu vào hoặc hết suất trước lúc mở stream trả `ApiResponse` JSON với HTTP status tương ứng. Khi response đã là SSE, lỗi backend đi qua `simulation.error` với mã 4606 nếu hết quota hoặc 4605 nếu Ollama lỗi, hết thời hạn hoặc trả rỗng. Nếu kết nối đóng trước terminal, coi lượt là gián đoạn. Popup dùng `AbortController` để dừng fetch khi đóng hoặc khi bắt đầu lượt phân tích cho bộ điểm mới.

Prompt `eduhub.ai.advisor.prompts.what-if-commentator` là cấu hình bắt buộc. Phân tích dùng chung quota theo User ID với chat (mặc định 10/phút) và cùng pool có giới hạn. Hết suất trả HTTP 503/4613 và Retry-After:10. Vượt quota trả HTTP 429/4606 với endpoint JSON hoặc `simulation.error` 4606 ở SSE. Preview và snapshot không tiêu thụ quota model. Cả hai luồng kiểm tra ngân sách đầu vào trước khi gọi Ollama và dùng thời hạn `AI_ADVISOR_EXECUTION_TIMEOUT` của lượt. SSE chuyển tiếp đoạn văn bản của model ngay khi có, giới hạn theo `eduhub.ai.advisor.maximum-simulation-comment-characters` (mặc định 1.200 ký tự) và kết thúc khi đạt giới hạn. Đoạn văn bản SSE đi thẳng từ model, chưa qua bước hậu kiểm toàn đoạn của endpoint JSON. Hủy kết nối hoặc timeout hủy công việc model. Suất thực thi được trả khi worker thực sự thoát.

**Tích hợp FE.** Khi kéo thanh điểm, debounce `/preview` và dùng revision của popup để bỏ phản hồi cũ. Bấm Phân tích mở SSE với bộ giả định hiện tại. Hiển thị từng đoạn nhận xét ngay khi nhận và dùng terminal để chốt trạng thái. Nếu đổi điểm trong lúc xem nhận xét, đánh dấu phần nhận xét thuộc bộ điểm trước. Popup giữ nhận xét trong trạng thái cục bộ. Quick Tool tìm phương án GPA là preset câu hỏi của chat và dùng quy tắc đầu vào riêng.

### Quản trị nguồn

GET `/api/v1/ai/documents/{sourceId}/download` dùng cùng JWT ACCESS, kiểm tra User/phiên DB và quyền ACADEMIC_ADMIN như quản trị nguồn. Trả nguyên byte tệp gốc PDF/DOCX/TXT với Content-Type tương ứng, Content-Length, Content-Disposition:attachment (tên UTF-8 đã bỏ đường dẫn/ký tự điều khiển) và Cache-Control:no-store. Không bọc JSON hoặc chuyển Base64. FE có thể đặt nút tải ngay trong danh sách bằng sourceId, không cần gọi chi tiết trước; lỗi vẫn là ApiResponse JSON.

Nguồn chưa xóa và còn tệp gốc được tải kể cả PROCESSING/FAILED/INACTIVE hoặc đã hết hiệu lực; trạng thái/ngày hiệu lực chỉ giới hạn RAG. Nguồn không có/đã xóa trả 404/4601; nguồn legacy không có tệp gốc trả 404/4610. Metadata và tệp đọc cùng snapshot REPEATABLE_READ, không ghi dữ liệu hoặc chạy lại ingest. Xóa nguồn hiện tại gỡ tệp gốc nên không thể tải lại nguồn đã xóa. Không mở quyền tải này cho sinh viên qua citation.

Multipart bắt buộc `file`, `title` không blank tối đa 255, `documentType` không blank tối đa 50 và `effectiveDate` yyyy-MM-dd. `expiryDate` tùy chọn, không trước ngày hiệu lực. `prevSourceId` tùy chọn là ID dương của nguồn phiên bản trước. `confirmSimilar` là boolean tùy chọn, mặc định `false`. FE chỉ gửi `true` khi admin đã xem cảnh báo và xác nhận tiếp tục với chính file đang giữ. Chỉ PDF/DOCX/TXT, mặc định tối đa 20 MB/tệp, multipart tổng 21 MB. TXT yêu cầu UTF-8 hợp lệ. PDF yêu cầu lớp văn bản, chưa có OCR.

| Tín hiệu từ cùng một lần gọi POST | Kết quả và hành vi FE |
| --- | --- |
| 409, `success=false`, `code=4607`, `data.status=DUPLICATE` | SHA-256 trùng với một nguồn chưa xóa. `data.duplicateSource` có `id`, `title`, `originalFilename`, `effectiveDate`. `data.similarSources` rỗng. Hiện cảnh báo, dùng `id` để xem hoặc tải tệp cũ. Dừng upload. Nếu nguồn đã thay đổi sau một xung đột ghi, lỗi 4607 có thể thiếu `data`. |
| 200, `success=true`, `data.status=SIMILAR` | Còn ứng viên đạt ngưỡng. `data.similarSources` gồm tất cả nguồn đạt ngưỡng, sắp theo điểm gốc giảm dần, rồi ID giảm dần nếu bằng điểm. Mỗi ứng viên có `id`, `title`, `originalFilename`, `effectiveDate`, `similarityPercent` (số JSON từ 0–100, làm tròn HALF_UP đến đúng một chữ số sau dấu chấm, ví dụ `99.2` hoặc `100.0`) và `canReplace`. `data.duplicateSource` là null. FE giữ file, hiển thị cảnh báo và cho xem/tải bằng API sẵn có. Đóng popup giữ cảnh báo để mở lại. |
| 202, `success=true`, `data.status=PROCESSING` | Tệp đã lưu và đã xếp hàng. Đây là kết quả khi không có ứng viên đạt ngưỡng hoặc admin đã xác nhận. `data` là `KnowledgeSourceResponse`. FE hiện thông báo lưu thành công và có thể poll GET chi tiết/danh sách để theo dõi xử lý. |

Khi có cảnh báo tương đồng, admin có thể gửi lại chính file qua cùng POST với `confirmSimilar=true` để thêm độc lập, hoặc gửi thêm `prevSourceId` của ứng viên cho phép thay thế. BE vẫn kiểm tra SHA-256 và kiểm tra lại điều kiện thay thế vì trạng thái nguồn có thể đổi trong lúc chờ. `canReplace` phản ánh điều kiện tại thời điểm so, nguồn đã có bản tiếp theo đang xử lý, hoạt động hoặc vô hiệu hóa vẫn có thể được gợi ý để xem nhưng không được chọn thay thế. Hủy cảnh báo chỉ cần bỏ file bên FE. BE không tạo nguồn, ghi tệp vào kho, ghi vector hoặc xếp hàng worker ở nhánh cảnh báo.

Kiểm tra tương đồng chạy trong request upload đầu, trước transaction ghi. Tập đối chiếu gồm nguồn ACTIVE/INACTIVE chưa xóa, còn tệp gốc và có chỉ mục đầy đủ cùng model/số chiều. Nếu tập này rỗng, BE bỏ qua bước so. Khi cần so, BE trích và chia văn bản theo cùng giới hạn với worker, giữ embedding của tệp đang kiểm tra trong RAM. Điểm mặc định gồm 60% Dice trên tập cụm 5 từ liên tiếp đã chuẩn hóa và 40% độ phủ đoạn theo cosine, lấy trung bình tỷ lệ đoạn khớp của hai phía. Ngưỡng mặc định là 0,65 cho điểm tổng và 0,70 cho cosine của một cặp đoạn; cấu hình qua `eduhub.ai.rag.document-similarity-threshold` và `eduhub.ai.rag.document-semantic-match-threshold`. Điểm đo mức giống nội dung để gợi ý đối chiếu. Tệp có thể tạo embedding lần nữa trong worker sau khi được lưu. Nếu lỗi trích xuất trong bước so, trả 400/4603; nếu lỗi tạo embedding để so, trả 503/4605. Nếu đi thẳng vào hàng đợi thì lỗi đọc được báo qua trạng thái FAILED.

Admin chịu trách nhiệm chỉ nạp tài liệu đào tạo phù hợp, không nạp hồ sơ/bảng điểm cá nhân. Bước so và worker kiểm tra thêm mẫu CCCD/thông tin xác thực rõ ràng. Nguồn chưa xử lý xong không được đưa vào RAG.

KnowledgeSourceResponse có id/uploadedBy/prevSourceId, title/documentType/originalFilename, uploadedAt/effectiveDate/expiryDate, status/errorMessage, embeddingModel/embeddingModelVersion và chunkCount. `embeddingModelVersion` giữ giá trị lịch sử khi có và là null đối với lần nạp bằng Ollama. Không trả tệp gốc hoặc fileHash. Danh sách nhận keyword theo tiêu đề, status và page/size 0/20, tối đa 100; ID giảm dần. Trạng thái: PROCESSING → ACTIVE hoặc FAILED; ACTIVE ⇄ INACTIVE; xóa → DELETED, không còn trong API danh sách/chi tiết. Chỉ FAILED còn tệp gốc mới xử lý lại.

Worker riêng quét mặc định mỗi 5s, một nguồn/lần; giới hạn 2 triệu ký tự trích xuất, 1.000 trang PDF và 2.000 chunk, embedding theo lô 32. Chỉ đủ toàn bộ chỉ mục mới ACTIVE; lỗi dọn chunk chưa công bố và giữ FAILED với lý do đã lọc. Quá hạn mặc định 10m được đánh dấu FAILED; tác vụ bị mất khi restart được phục hồi thành FAILED sau ngân sách cộng 30s và lần quét tiếp theo, Admin có thể xử lý lại. Chưa hiển thị phần trăm tiến độ hoặc tự động retry.

Văn bản được chia tối đa `eduhub.ai.rag.chunk-size` token mỗi chunk, mặc định 800. Chunk kế tiếp giữ tối đa `eduhub.ai.rag.chunk-overlap` token cuối của chunk trước trong cùng ngân sách, mặc định 100. Đặt overlap bằng 0 để tắt, hoặc chọn giá trị nhỏ hơn kích thước chunk. Bộ chia ưu tiên dấu câu hoặc xuống dòng khi còn đủ nội dung, giữ nguyên ký tự Unicode và chưa chia riêng theo Điều/Chương/Mục/Khoản. Với PDF, chia và lặp nội dung trong phạm vi từng trang. Với DOCX/TXT, phạm vi là toàn bộ văn bản trích xuất. Bước so nội dung tải lên và worker nạp hoặc xử lý lại nguồn cùng dùng cách chia này. Các chunk đã lưu chỉ đổi khi nguồn được lập chỉ mục lại.

Vô hiệu hóa giữ chunk/vector để có thể bật lại. Xóa mềm nguồn/chunk và gỡ vector/tệp gốc, giữ metadata cho lịch sử. Bật lại chỉ cho nguồn có chỉ mục đầy đủ đúng model embedding và số chiều đang dùng, chưa hết hạn và không có bản thay thế. Phiên bản tài liệu mới phải có nội dung khác; bản trước được giữ đến khi bản mới hoàn tất và đến ngày hiệu lực. Không tự khôi phục bản trước khi vô hiệu hóa/xóa bản mới đã áp dụng.

Thao tác nạp/đổi trạng thái/xóa và kết quả worker có application log theo actor/source ID. Lỗi xử lý ghi thêm bước trích văn bản/chia chunk/lập chỉ mục/kích hoạt; adapter phân biệt EMBEDDING và SAVE_INDEX, ghi vị trí/số chunk, loại exception/nguyên nhân gốc, mã HTTP hoặc SQLState khi có. Log đánh dấu FAILED có lý do an toàn do worker cung cấp; không ghi hash, nội dung tệp, prompt, tham số SQL, message/stacktrace ngoại lệ hoặc payload provider. Response status/errorMessage và luồng xử lý lại giữ nguyên. TODO(AUDIT_LOG): chưa có audit database và log yêu cầu trước commit chưa chứng minh transaction đã hoàn tất.

Mã lỗi: 4601 nguồn không tồn tại; 4602 phiên không thuộc mình/không tồn tại; 4603 tài liệu không hợp lệ; 4604 quá dung lượng; 4605 dịch vụ AI lỗi/quá hạn; 4606 vượt tần suất; 4607 tệp trùng; 4608 trạng thái/chỉ mục nguồn không phù hợp; 4609 hội thoại đã thay đổi; 4610 nguồn không còn tệp gốc để tải; 4611 request Agent không tồn tại/không thuộc mình (404); 4612 request trùng hoặc sinh viên đã có lượt đang chạy (409); 4613 Agent hết suất hoặc registry đầy (503). Validation dùng 400/1001 và field errors. Unit test dùng mock và MockMvc standalone; chưa chạy model thật, SSE qua proxy, PostgreSQL/Flyway hoặc kiểm chứng concurrency/transaction thực tế.


## 12. Cấu hình tham số hệ thống

SystemConfigController trong shared.systemconfig.api.controller cung cấp API quản trị. Các module gọi trực tiếp SystemConfigService, không qua facade. SystemConfigAdministrationService kiểm tra JWT ACCESS, tài khoản/phiên DB qua IdentityFacade và role SYSTEM_ADMIN hiện tại trước khi đọc/sửa. Thiếu principal trả 401/4000; JWT first-login trả 403/4006; STUDENT/LECTURER/ACADEMIC_ADMIN trả 403/4001. Đây là quyền riêng của tính năng cấu hình, không bật ma trận quyền chung.

| Method | URL | Request → data |
|---|---|---|
| GET | /api/v1/admin/system-configs | group tùy chọn → SystemConfigResponse[] |
| PATCH | /api/v1/admin/system-configs | UpdateSystemConfigsRequest → toàn bộ SystemConfigResponse[] |
| GET | /api/v1/module-classes/configuration | Không body → ModuleClassCapacityResponse(defaultCapacity, maximumCapacity) |

Các API trên trả Cache-Control: no-store. API đọc giới hạn lớp phục vụ form Scheduling, dùng JWT ACCESS theo security chain hiện tại và chỉ trả hai giới hạn, không mở quyền đọc danh mục quản trị. Form dùng số liệu hiện hành; tạo/sửa luôn kiểm tra lại tại server.

GET quản trị không phân trang vì danh mục cố định. group thuộc ADMISSION/PEOPLE/CURRICULUM/ENROLLMENT/SCHEDULING/IDENTITY/NOTIFICATION, phân biệt hoa thường; bỏ để lấy tất cả. Mỗi phần tử có key, group, dataType, label, value, configured, revision, updatedAt, updatedBy. value là chuỗi hiệu lực; hai giới hạn tín chỉ chưa thiết lập có thể null. dataType thuộc INTEGER/BOOLEAN/DURATION/STRING/STRING_MAP. STRING_MAP vẫn truyền value là chuỗi JSON object, ví dụ JSON.stringify({CNTT:"CT"}); BE chuẩn hóa khóa/tiền tố IN HOA và cấm trùng khóa/tiền tố trong từng nhóm. Duration trả ISO-8601 như PT15M/PT168H, đầu vào nhận 15m/7d hoặc ISO-8601. configured=true nghĩa có ghi đè DB; updatedAt theo UTC, updatedBy là User ID dạng chuỗi khi được API này sửa.

| Key | Quy tắc / giá trị khởi tạo khi môi trường không ghi đè |
|---|---|
| admission.min-capacity | INTEGER 1–99, mặc định 40; không vượt max-capacity |
| admission.max-capacity | INTEGER 1–99, mặc định 50 |
| admission.reserve-capacity | INTEGER >=0, mặc định 15; max-capacity + reserve-capacity <=99 |
| admission.maximum-same-name-per-class | INTEGER 1–99, mặc định 3; mục tiêu phân bổ và cảnh báo |
| admission.student-code-format | STRING, mặc định [MaNganh][SttKhoa][SttLop][SttSVTrongLop] |
| people.lecturer-code-format | STRING, mặc định [MaKhoa][NamTuyenDung][SttGV] |
| people.major-code-prefixes | STRING_MAP, mặc định {}; tên ngành → chữ đầu từng từ bỏ dấu → khóa tra cứu; ví dụ CNTT → CT |
| people.faculty-code-prefixes | STRING_MAP, mặc định {}; tên khoa → chữ đầu từng từ bỏ dấu → khóa tra cứu |
| curriculum.training-type-code-prefixes | STRING_MAP, mặc định {}; khóa là tên enum; ví dụ CHINH_QUY → CQ, LIEN_THONG → LT, VAN_BANG_2 → VB2 |
| enrollment.registration.minimum-credits | INTEGER >=0, không có mặc định; <=maximum-credits |
| enrollment.registration.maximum-credits | INTEGER >=1, không có mặc định; thiết lập đủ cặp giới hạn |
| scheduling.module-class.default-capacity | INTEGER dương, mặc định 80; <=maximum-capacity |
| scheduling.module-class.maximum-capacity | INTEGER dương, mặc định 80; trần khi tạo/sửa lớp |
| identity.password.minimum-length | INTEGER 8–72, mặc định 8; giới hạn BCrypt 72 byte UTF-8 vẫn cố định |
| identity.authentication.max-failed-logins | INTEGER dương, mặc định 5; dùng chung login và sai mật khẩu hiện tại khi đổi mật khẩu |
| identity.authentication.temporary-lock-duration | DURATION dương từ 1 giây, mặc định 15m |
| jwt.access-token-lifetime | DURATION dương từ 1 giây, mặc định 15m |
| jwt.refresh-token-lifetime | DURATION dương từ 1 giây, mặc định 7d |
| notification.admission-enabled | BOOLEAN true/false, mặc định true; nguồn khởi tạo còn nhận alias admission.notifications-enabled |
| notification.mail.brand-name | STRING không blank, mặc định EduHub |
| notification.mail.login-url | STRING rỗng hoặc URL http(s) không có whitespace |
| notification.mail.support-email | STRING rỗng hoặc email hợp lệ |

Không có API tạo/xóa khóa tùy ý, secret hoặc ma trận role. Định dạng mã phải có đúng một lần mỗi token tương ứng; được đổi thứ tự, bổ sung chữ/số/gạch ngang/gạch dưới, không nhận token lạ/lặp hoặc whitespace. Phạm vi định danh nhập học 99 và STT giảng viên 999 giữ nguyên.

PATCH nhận 1–22 phần tử, mỗi key một lần; value bắt buộc khác null và tối đa 4096 ký tự. Chuỗi rỗng chỉ phù hợp với tham số cho phép trống. expectedRevision bắt buộc là số nguyên JSON không âm của chính key từ GET, không nhận chuỗi/boolean/token thập phân.

~~~json
{"configurations":[
  {"key":"admission.min-capacity","value":"45","expectedRevision":0},
  {"key":"admission.max-capacity","value":"55","expectedRevision":0}
]}
~~~

Backend kiểm tra cấu trúc lô trước khi khóa các dòng cấu hình theo thứ tự khóa, đối chiếu revision, kiểm tra toàn bộ giá trị sau ghép lô rồi mới sửa entity/flush trong cùng transaction. Lỗi một phần tử từ chối cả lô. Revision cũ trả 409/4701 và errors theo key; FE tải lại để người dùng quyết định, không tự ghi đè. Gửi lại cùng giá trị DB không đổi actor hoặc revision. Validation trả 400/1001; lỗi quy tắc dùng tên key, lỗi DTO dùng configurations[index].field.

DB ưu tiên hơn YAML/môi trường. Migration tạo đủ dòng với config_value=NULL để giữ cấu hình triển khai tới lần admin thiết lập đầu tiên. Hai giới hạn tín chỉ chưa có trả null trên GET, thao tác cần chúng trả 503/4702; không tự đặt quy chế hoặc chặn khởi động chỉ vì thiếu hai ngưỡng. Năm enrollment.registration.first-supported-admission-year vẫn bắt buộc ở môi trường. Thiếu dòng danh mục hoặc giá trị hiệu lực sai cũng trả 503/4702, không tự tạo dòng giả lúc đọc.

Các module lấy bản chụp mới từ DB tại phần xử lý cần cấu hình; không giữ giá trị cũ trong @Value/policy bean. Thay đổi có hiệu lực từ lần đọc tiếp theo, không sửa bản chụp đã chốt:

- Ba ngưỡng sĩ số áp dụng phương án nhập học mới, không nhận ghi đè từ request; AdmissionPlan đã lưu giữ nguyên bản chụp cấu hình.
- Định dạng/mapping áp dụng mã cấp mới, giữ MSSV/MSGV/username/tên lớp và bộ đếm đã cấp. Mapping rỗng vẫn đọc danh mục/đăng nhập được; chỉ luồng cần tiền tố còn thiếu trả 503/4703, errors chứa key và hướng dẫn SYSTEM_ADMIN vào đúng cấu hình. Hai tên tạo cùng khóa viết tắt bị chặn cấp mã bằng 409/4704; cần đối soát định danh trước khi cấp, không âm thầm dùng chung tiền tố. Tiền tố ngành/khoa chỉ A–Z, hệ đào tạo nhận thêm chữ số; tối đa 16 ký tự.
- Thời hạn JWT/phiên áp dụng phiên mới, giữ exp/expires_at đã lưu; không viết lại lockedUntil đang có.
- Hạ trần lớp không tự sửa sức chứa, phương án hoặc lịch đã lưu. Tạo/sửa mới dùng trần hiện tại; kiểm tra phòng/currentSize/lịch vẫn áp dụng.
- Tín chỉ áp dụng thao tác đăng ký tiếp theo, không tự hủy đăng ký cũ; dưới tối thiểu chỉ cảnh báo.
- Công tắc thông báo áp dụng lần kiểm tra tiếp theo ở dispatcher nhập học, không xóa queue hoặc tắt gửi đồng bộ tạo đơn lẻ/reset.

Giới hạn import, retry, ngân sách AI/solver, ca học, tỷ trọng điểm và tiền tố lớp theo ngành vẫn giữ nguồn cấu hình/luồng trước đây, chưa thuộc danh mục này. Thang quy đổi điểm thi thuộc cấu hình Enrollment tại mục 7.8; cảnh báo học vụ vẫn chưa triển khai. TODO(AUDIT_LOG): chưa có audit database cho sửa cấu hình. Unit test dùng mock/MockMvc standalone; chưa xác nhận migration, khóa, revision hoặc rollback PostgreSQL thực tế.

