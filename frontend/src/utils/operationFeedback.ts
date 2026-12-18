import {
  ApiError,
  failureKey,
  formatApiFailure,
} from "../services/api/apiFailure";
import { logFrontendEvent, logOperationFailure } from "./logger";
import {
  announce,
  type beginOperation,
  type NotificationTone,
} from "./notifications";

export class UserActionError extends Error {}

function redactNoticeDetail(detail: string) {
  return detail
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email đã ẩn]")
    .replace(/\b\d{12}\b/g, "[mã định danh đã ẩn]")
    .replace(
      /\bBearer\s+\S+|\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/gi,
      "[thông tin xác thực đã ẩn]",
    );
}

export function failureNotice(error: unknown, action: string) {
  const api = error instanceof ApiError ? error : undefined;
  const label = api?.action && action === "lưu thay đổi" ? api.action : action;
  const title = api?.outcomeUnknown
    ? `Chưa xác định được kết quả ${label}`
    : `Chưa thể ${label}`;
  const message = api
    ? formatApiFailure(api)
    : error instanceof UserActionError
      ? error.message
      : "Giao diện gặp sự cố. Hãy tải lại trang và kiểm tra trạng thái.";
  const tone: NotificationTone =
    api?.kind === "business-rule" ||
    api?.kind === "http" ||
    error instanceof UserActionError
      ? "warning"
      : "error";
  return {
    title,
    message,
    tone,
    suppressed:
      api?.kind === "session" ||
      (api?.kind === "aborted" && !api.outcomeUnknown),
  };
}

export function notifyOperationFailure(
  error: unknown,
  action: string,
  options: {
    operation?: ReturnType<typeof beginOperation>;
    key?: string;
    details?: readonly string[];
    atomicImport?: boolean;
    shownInline?: true | readonly ApiError["errors"][number][];
  } = {},
) {
  const {
    title,
    message: reason,
    tone,
    suppressed,
  } = failureNotice(error, action);
  if (suppressed) {
    options.operation?.cancel();
    return;
  }

  if (error instanceof ApiError && error.context) logOperationFailure(error);
  else if (!(error instanceof ApiError || error instanceof UserActionError))
    logFrontendEvent("runtime");
  const { shownInline } = options;
  if (shownInline === true) {
    options.operation?.cancel();
    return;
  }
  const apiDetails =
    error instanceof ApiError
      ? error.errors.filter((detail) => !shownInline?.includes(detail))
      : undefined;
  if (
    shownInline?.length &&
    apiDetails?.length === 0 &&
    error instanceof ApiError &&
    !error.outcomeUnknown &&
    (error.kind === "business-rule" || error.kind === "http")
  ) {
    options.operation?.cancel();
    return;
  }
  const details =
    options.details ??
    apiDetails?.map(({ field, message }) => {
      const row = /^rows\[(\d+)\](?:\.(.+))?$/.exec(field);
      if (row)
        return `Dòng Excel ${row[1]}${row[2] ? ` · ${row[2]}` : ""}: ${message}`;
      const student = /^students\[(\d+)\](?:\.(.+))?$/.exec(field);
      if (student)
        return `Mục sinh viên ${Number(student[1]) + 1}${student[2] ? ` · ${student[2]}` : ""}: ${message}`;
      return `${field ? `${field}: ` : ""}${message}`;
    });
  const rejected =
    error instanceof ApiError &&
    error.kind === "business-rule" &&
    !error.outcomeUnknown;
  const message =
    options.atomicImport &&
    rejected &&
    ![4501, 4504, 4506].includes(error.code ?? 0)
      ? `${reason} Chưa lưu thay đổi nào từ tệp này.`
      : reason;
  const key = `${options.key ?? action}:${error instanceof ApiError ? failureKey(error) : "runtime"}`;
  const businessDetail = error instanceof ApiError ? error.businessDetail : undefined;
  const noticeDetails =
    businessDetail &&
    businessDetail !== reason &&
    !details?.includes(businessDetail) &&
    !shownInline?.some(({ message }) => message === businessDetail)
      ? [businessDetail, ...(details ?? [])]
      : details;
  const metadata = { key, details: noticeDetails?.map(redactNoticeDetail) };
  if (options.operation)
    return options.operation.finish(message, tone, title, metadata);
  else return announce(message, tone, title, metadata);
}
