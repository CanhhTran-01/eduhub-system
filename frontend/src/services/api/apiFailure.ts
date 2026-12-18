import type { FieldErrorDetail } from "../../types/dto";
import { API_URLS } from "./apiContract";

const routeMarker = "__route_id__";
type Endpoint = {
  scope: string;
  operation: string;
  template: string;
  pattern: RegExp;
};

const endpoints: Endpoint[] = Object.entries(API_URLS).flatMap(
  ([scope, group]) =>
    Object.entries(group).map(([operation, url]) => {
      const path =
        typeof url === "string"
          ? url
          : (url as (...ids: string[]) => string)(routeMarker, routeMarker);
      return {
        scope,
        operation,
        template: path.replaceAll(routeMarker, ":id"),
        pattern: new RegExp("^" + path.replaceAll(routeMarker, "[^/]+") + "$"),
      };
    }),
);
for (const [operation, path] of Object.entries({
  chatStream: "/api/v1/ai/chat/stream",
  chatStatus: `/api/v1/ai/chat-requests/${routeMarker}`,
  chatCancel: `/api/v1/ai/chat-requests/${routeMarker}/cancel`,
  simulationSnapshot: "/api/v1/ai/what-if/snapshot",
  simulationPreview: "/api/v1/ai/what-if/preview",
  simulationAnalyze: "/api/v1/ai/what-if/analyze",
})) {
  endpoints.push({
    scope: "ai",
    operation,
    template: path.replaceAll(routeMarker, ":id"),
    pattern: new RegExp("^" + path.replaceAll(routeMarker, "[^/]+") + "$"),
  });
}

const methods = ["GET", "POST", "PATCH", "PUT", "DELETE"];
export function requestContext(path: string, method: string) {
  const pathname = path.split(/[?#]/, 1)[0];
  const endpoint = endpoints.find((route) => route.pattern.test(pathname));
  return {
    scope: endpoint?.scope ?? "api",
    operation: endpoint?.operation ?? "request",
    endpointTemplate: endpoint?.template,
    method: methods.includes(method) ? method : undefined,
  };
}

export type FailureKind =
  | "business-rule"
  | "http"
  | "server"
  | "network"
  | "timeout"
  | "aborted"
  | "response"
  | "runtime"
  | "session";

export class ApiError extends Error {
  context?: ReturnType<typeof requestContext> & { clientOperationId: string };
  logged = false;
  action?: string;
  businessDetail?: string;

  constructor(
    message: string,
    public status?: number,
    public code?: number,
    public errors: FieldErrorDetail[] = [],
    public retryAfter?: string,
    public kind: FailureKind = "business-rule",
    public outcomeUnknown = false,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function isBearerFailure(error: unknown) {
  return error instanceof ApiError && error.status === 401 &&
    (error.code === 4000 || error.code === 4009);
}

const businessMessages: Record<number, string> = {
  1001: "Dữ liệu chưa hợp lệ. Hãy kiểm tra các trường được đánh dấu.",
  1002: "Yêu cầu thiếu thông tin bắt buộc.",
  4000: "Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.",
  4001: "Bạn không có quyền thực hiện thao tác này.",
  4002: "Không tìm thấy tài khoản.",
  4003: "Tên đăng nhập hoặc mật khẩu không đúng.",
  4004: "Tài khoản hiện không thể đăng nhập do đang bị khóa hoặc vô hiệu hóa.",
  4006: "Bạn cần đổi mật khẩu trước khi sử dụng chức năng này.",
  4007: "Tài khoản chưa có email. Mật khẩu hiện tại vẫn được giữ.",
  4008: "Không gửi được email đặt lại mật khẩu. Mật khẩu và phiên đăng nhập trước đó vẫn được giữ.",
  4009: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  4010: "Tài khoản đã bị vô hiệu hóa nên không thể thực hiện thao tác này.",
  4101: "Không tìm thấy hồ sơ sinh viên.",
  4102: "Không tìm thấy hồ sơ giảng viên.",
  4103: "Mã sinh viên đã được sử dụng.",
  4104: "Mã giảng viên hoặc tên đăng nhập đã được sử dụng.",
  4105: "Lớp hành chính đã đủ sĩ số.",
  4109: "Dữ liệu cấp mã ngành, khóa hoặc lớp chưa hợp lệ.",
  4110: "Dữ liệu cấp mã ngành, khóa hoặc lớp chưa hợp lệ.",
  4111: "Dữ liệu cấp mã ngành, khóa hoặc lớp chưa hợp lệ.",
  4112: "Lớp hành chính đã hết số thứ tự cấp mã sinh viên.",
  4114: "CCCD đã được sử dụng trong hồ sơ sinh viên khác.",
  4115: "Lớp hành chính không thuộc ngành và khóa của hồ sơ.",
  4116: "Khoa đã chọn không còn hoạt động.",
  4117: "Email đã được sử dụng trong hồ sơ giảng viên khác.",
  4118: "CCCD đã được sử dụng trong hồ sơ giảng viên khác.",
  4119: "Đã hết mã giảng viên khả dụng trong khoa và năm tuyển dụng.",
  4120: "GPA mục tiêu chưa hợp lệ. Hãy kiểm tra lại giá trị đã nhập.",
  4121: "Khoa chưa có mã để cấp mã giảng viên.",
  4122: "Giảng viên đã ngừng hoạt động nên không thể phân công mới.",
  4123: "Học phần còn được sử dụng trong phân công giảng dạy.",
  4124: "Năm tuyển sinh hoặc mã khóa đã được sử dụng.",
  4125: "Đã hết dải mã khóa tuyển sinh khả dụng.",
  4126: "Không tìm thấy khóa tuyển sinh.",
  4127: "Khóa đã có lớp nhập học nên không thể sửa năm kết thúc.",
  4130: "Không tìm thấy phương án nhập học.",
  4131: "Cấu hình sĩ số nhập học chưa hợp lệ.",
  4132: "Phương án nhập học đã thay đổi. Hãy tải lại và đối chiếu dữ liệu trước khi thực hiện lại.",
  4133: "Cần xác nhận ngoại lệ về lớp dự phòng hoặc sĩ số dưới tối thiểu và ghi lý do.",
  4134: "Trạng thái hiện tại của phương án chưa cho phép thao tác này.",
  4135: "Lớp được chọn không phù hợp với phương án nhập học.",
  4136: "Dữ liệu nhập học đã thay đổi. Hãy tải lại phương án để đối chiếu.",
  4137: "Có hồ sơ nhập học bị xung đột. Hãy kiểm tra các dòng được báo lỗi.",
  4138: "Tệp danh sách nhập học chưa hợp lệ.",
  4139: "Tệp danh sách nhập học thiếu thông tin bắt buộc.",
  4140: "Ngành hoặc khóa trong tệp khác với phạm vi đang chọn.",
  4141: "Ngành và khóa này đã có phương án nhập học.",
  4142: "Hồ sơ không còn trong phương án nhập học.",
  4201: "Không tìm thấy học phần.",
  4202: "Hồ sơ chưa có chương trình đào tạo phù hợp.",
  4203: "Các học phần tiên quyết tạo thành một chu trình.",
  4204: "Học phần đang được sử dụng nên chưa thể thực hiện thay đổi.",
  4205: "Mã học phần đã được sử dụng.",
  4206: "Tên học phần đã được sử dụng.",
  4207: "Học phần đã ngừng sử dụng.",
  4208: "Không thể thay đổi mã học phần đã cấp.",
  4209: "Cần xác nhận trước khi ngừng sử dụng hoặc xóa học phần.",
  4210: "Một học phần không thể là tiên quyết của chính nó.",
  4211: "Học phần tiên quyết đã ngừng sử dụng.",
  4212: "Học phần chưa đủ điều kiện ghi nhận giảng dạy.",
  4213: "Học phần vẫn có lịch trong kỳ chưa kết thúc.",
  4214: "Chương trình đào tạo có dữ liệu lộ trình chưa hợp lệ.",
  4301: "Không tìm thấy lớp học phần.",
  4302: "Kỳ học đã khóa nên không thể thực hiện thao tác này.",
  4305: "Không tìm thấy kỳ học.",
  4306: "Kỳ học này đã tồn tại.",
  4307: "Tên kỳ học chưa hợp lệ.",
  4308: "Khoảng thời gian học chưa hợp lệ.",
  4309: "Khoảng thời gian đăng ký chưa hợp lệ.",
  4310: "Khoảng thời gian học đã chọn trùng với kỳ khác.",
  4311: "Khoảng đăng ký đã chọn trùng với kỳ khác.",
  4312: "Kỳ học đã kết thúc.",
  4313: "Cần xác nhận trước khi mở thêm lớp cho học phần đã có lớp.",
  4314: "Học phần hiện chưa thể mở lớp.",
  4316: "Có học phần bị lặp trong lô mở lớp.",
  4317: "Chưa đủ dữ liệu để gợi ý mở lớp. Bạn vẫn có thể chọn học phần từ danh mục.",
  4318: "Mã hoặc số thứ tự lớp đã được sử dụng. Hãy tải lại danh sách lớp.",
  4319: "Mã kỳ này chưa hỗ trợ thống kê mở lớp.",
  4320: "Thay đổi ngày của kỳ học cần được xác nhận.",
  4321: "Lớp học phần đã bị hủy.",
  4322: "Sức chứa mới nhỏ hơn sĩ số hiện tại của lớp.",
  4323: "Lớp có lượt đăng ký nên không thể hủy.",
  4325: "Chưa đủ lịch sử đăng ký để kiểm tra điều kiện hủy lớp.",
  4326: "Không tìm thấy phòng học.",
  4327: "Mã phòng đã được sử dụng.",
  4328: "Vị trí phòng đã được sử dụng.",
  4329: "Mã phòng học chưa hợp lệ.",
  4330: "Phòng còn lịch có hiệu lực nên chưa thể ngừng sử dụng.",
  4331: "Sức chứa mới không đáp ứng lớp đã xếp vào phòng.",
  4332: "Dữ liệu đầu vào xếp lịch còn thiếu hoặc chưa hợp lệ.",
  4333: "Không tìm thấy phương án thời khóa biểu.",
  4334: "Đã có tác vụ xếp lịch đang hoạt động.",
  4335: "Trạng thái hiện tại của phương án chưa cho phép thao tác này.",
  4336: "Phương án hoặc đầu vào đã thay đổi. Hãy tải lại trước khi tiếp tục.",
  4337: "Phương án hiện chưa hợp lệ để áp dụng.",
  4338: "Kỳ đã tới ngày mở đăng ký nên không thể áp dụng thay đổi này.",
  4339: "Thay đổi sẽ làm sai lịch đã áp dụng.",
  4340: "Danh sách lớp chọn công bố hoặc thu hồi chưa hợp lệ.",
  4341: "Khoảng thời gian đăng ký đang được sử dụng.",
  4342: "Không tạo được tệp Excel danh sách sinh viên.",
  4343: "Kỳ gần nhất chưa đủ hai phần ba thời gian học.",
  4344: "Kỳ mới phải bắt đầu sau ngày kết thúc của kỳ gần nhất.",
  4401: "Không tìm thấy lượt đăng ký của bạn.",
  4402: "Thao tác hiện không khả dụng theo thời gian đăng ký hoặc trạng thái của kỳ học.",
  4403: "Bạn chưa đạt điều kiện tiên quyết của học phần.",
  4404: "Lớp học phần đã đủ sĩ số.",
  4405: "Bạn đã đăng ký học phần này.",
  4406: "Hồ sơ hiện chưa đủ điều kiện đăng ký học phần.",
  4407: "Lớp học phần nằm ngoài phạm vi khóa của bạn.",
  4408: "Học phần nằm ngoài chương trình đào tạo của bạn.",
  4409: "Bạn đã đạt học phần này.",
  4410: "Lịch của lớp trùng với lớp bạn đã đăng ký.",
  4411: "Đăng ký lớp này sẽ vượt giới hạn tín chỉ.",
  4412: "Lớp học phần hiện không mở đăng ký.",
  4413: "Chưa đủ dữ liệu học vụ để xử lý yêu cầu.",
  4414: "Cấu hình đăng ký học phần chưa hợp lệ.",
  4415: "Học phần này không thuộc phạm vi được đăng ký trong kỳ.",
  4501: "Lượt học đã khóa điểm nên không thể điều chỉnh.",
  4502: "Dữ liệu điểm chưa hợp lệ.",
  4503: "Trạng thái hiện tại của lớp không cho phép nhập điểm.",
  4504: "Tệp điểm quá trình có dữ liệu không hợp lệ. Chưa lưu thay đổi nào từ tệp này.",
  4505: "Không tạo được tệp mẫu nhập điểm quá trình.",
  4506: "Tệp điểm thi có dữ liệu không hợp lệ. Chưa lưu thay đổi nào từ tệp này.",
  4507: "Không tạo được tệp mẫu nhập điểm thi.",
  4508: "Hệ thống chưa có cấu hình thang quy đổi điểm chính thức.",
  4509: "Cấu hình thời hạn điều chỉnh điểm của hệ thống chưa hợp lệ.",
  4601: "Không tìm thấy nguồn tri thức.",
  4602: "Hội thoại không còn khả dụng.",
  4603: "Tài liệu chưa hợp lệ. Hãy kiểm tra loại tệp và thông tin tài liệu.",
  4604: "Tệp vượt quá dung lượng cho phép.",
  4605: "Dịch vụ AI chưa hoàn tất yêu cầu.",
  4606: "Bạn đã vượt giới hạn tần suất sử dụng trợ lý.",
  4607: "Tệp này đã tồn tại trong nguồn tri thức.",
  4608: "Trạng thái, chỉ mục hoặc thời hạn hiệu lực của nguồn chưa cho phép thao tác này.",
  4609: "Hội thoại đã thay đổi. Hãy tải lại hội thoại trước khi gửi lại.",
  4610: "Nguồn tri thức không còn tệp gốc để tải.",
  4611: "Không xác minh được lượt xử lý trong thời gian lưu trạng thái hiện tại.",
  4612: "Trợ lý đã tiếp nhận một lượt. Đang đối chiếu trạng thái lượt đã nhận.",
  4613: "Trợ lý hiện đã hết suất xử lý.",
  4701: "Cấu hình đã thay đổi. Hãy tải lại và đối chiếu giá trị trước khi lưu.",
  4702: "Hệ thống thiếu cấu hình cần thiết hoặc cấu hình chưa hợp lệ.",
  4703: "Thiếu bảng ánh xạ tiền tố để cấp mã hồ sơ.",
  4704: "Có xung đột khóa viết tắt trong cấu hình cấp mã.",
  4801: "Dữ liệu mô phỏng đã thay đổi. Hãy tải lại và đối chiếu các giả định.",
  4802: "Chưa đủ dữ liệu học vụ nhất quán để mô phỏng GPA.",
};
const technicalCodes = new Set([
  4008, 4214, 4342, 4414, 4505, 4507, 4508, 4509, 4605, 4702, 4703,
]);

export function isKnownBusinessCode(code: number | undefined) {
  return code !== undefined && Object.hasOwn(businessMessages, code);
}

const statusByCode: Record<number, number> = {
  4000: 401,
  4001: 403,
  4003: 401,
  4004: 403,
  4006: 403,
  4007: 400,
  4008: 502,
  4009: 401,
  4010: 409,
  4343: 409,
  4344: 409,
  4501: 400,
  4502: 400,
  4503: 409,
  4504: 400,
  4505: 500,
  4506: 400,
  4507: 500,
  4508: 503,
  4509: 503,
  4606: 429,
  4609: 409,
  4611: 404,
  4612: 409,
  4613: 503,
  4801: 409,
  4802: 503,
};

export function isExpectedBusinessCode(
  status: number | undefined,
  code: number | undefined,
) {
  if (code === undefined || !isKnownBusinessCode(code)) return false;
  if (status === undefined) return true;
  if (statusByCode[code] !== undefined) return status === statusByCode[code];
  return (
    status < 500 ||
    technicalCodes.has(code) ||
    [4317, 4325, 4413].includes(code)
  );
}

export function classifyHttpFailure(
  status: number,
  code?: number,
): FailureKind {
  if (code !== undefined && isExpectedBusinessCode(status, code))
    return technicalCodes.has(code) ? "server" : "business-rule";
  return status >= 500 ? "server" : "http";
}

export function failureKey(error: ApiError) {
  if (!isExpectedBusinessCode(error.status, error.code)) return error.kind;
  if (error.code === 4503) return "scores.classPhaseNotAllowed";
  if (error.code === 4501) return "scores.gradeLocked";
  return `business.${error.code}`;
}

export function formatApiFailure(error: ApiError): string {
  const { status, context } = error;
  const code = isExpectedBusinessCode(status, error.code)
    ? error.code
    : undefined;
  if (error.kind === "session") return businessMessages[4009];
  if (error.outcomeUnknown)
    return "Kết nối bị gián đoạn hoặc phản hồi không hợp lệ. Hãy tải lại và kiểm tra kết quả trước khi thực hiện lại.";

  if (
    code === 4001 &&
    context?.scope === "adminUsers" &&
    context.operation === "lock"
  )
    return "Không thể tự khóa tài khoản quản trị đang hoạt động cuối cùng.";
  if (code === 4001 && context?.scope === "processScores")
    return "Bạn không có quyền nhập điểm quá trình cho lớp học phần này.";
  if (code === 4001 && context?.scope === "courseGrades")
    return "Bạn không có quyền nhập điểm thi học phần.";
  if (code === 4003 && context?.operation === "changePassword")
    return "Mật khẩu hiện tại không đúng.";
  if (
    code === 4502 &&
    context?.scope === "courseGrades" &&
    error.errors.some(
      ({ field }) =>
        field === "processScore" || field.endsWith(".processScore"),
    )
  )
    return "Chưa có điểm quá trình để nhập điểm thi cho lượt học này.";
  if (code === 4501 && context?.endpointTemplate?.endsWith("/import"))
    return businessMessages[4501] + " Chưa lưu thay đổi nào từ tệp này.";
  if (code === 4503 && context?.scope === "processScores")
    return (
      businessMessages[4503] +
      " Chỉ lớp đã chốt đăng ký hoặc đã hoàn thành mới được nhập điểm quá trình."
    );
  if (code !== undefined && isKnownBusinessCode(code)) {
    const base = businessMessages[code];
    if ((code === 4606 || code === 4613) && error.retryAfter) {
      const seconds = /^\d{1,8}$/.test(error.retryAfter)
        ? Number(error.retryAfter)
        : Math.ceil((Date.parse(error.retryAfter) - Date.now()) / 1000);
      if (seconds > 0 && Number.isFinite(seconds))
        return `${base} Bạn có thể gửi lại sau ${seconds} giây.`;
    }
    return base;
  }
  if (error.kind === "runtime")
    return "Giao diện chưa gửi được yêu cầu. Hãy tải lại trang hoặc kiểm tra cấu hình kết nối.";
  if (error.kind === "network")
    return "Không kết nối được máy chủ. Hãy kiểm tra kết nối.";
  if (error.kind === "timeout")
    return "Đã hết thời gian chờ phản hồi từ máy chủ.";
  if (error.kind === "aborted") return "Yêu cầu đọc đã dừng.";
  if (error.kind === "response")
    return "Máy chủ trả dữ liệu không đúng định dạng mong đợi.";
  if (status === 403) return "Máy chủ từ chối quyền thực hiện thao tác này.";
  if (status === 404) return "Không tìm thấy dữ liệu được yêu cầu.";
  if (status === 429) return "Có quá nhiều yêu cầu trong thời gian ngắn.";
  if (error.kind === "server") return "Máy chủ chưa xử lý được yêu cầu.";
  return "Yêu cầu chưa hoàn tất. Hãy kiểm tra lại dữ liệu hoặc trạng thái hiện tại.";
}
