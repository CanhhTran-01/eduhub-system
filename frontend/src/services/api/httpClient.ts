import type { ApiResponse, FieldErrorDetail } from "../../types/dto";
import {
  ENDPOINTS,
  type KnowledgeSourceUploadApiResponse,
} from "./backendContract";
import { newOperationId } from "../../utils/notifications";
import { logOperationFailure, logRequestProgress } from "../../utils/logger";
import {
  ApiError,
  classifyHttpFailure,
  formatApiFailure,
  isBearerFailure,
  requestContext,
} from "./apiFailure";

export { ApiError } from "./apiFailure";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim().replace(
  /\/+$/,
  "",
);
export const backendEnabled = import.meta.env?.VITE_AUTH_MODE === "api";

/** Paths/methods must come from the backend Controller once implemented. */
async function request<T>(
  path: string,
  init: RequestInit,
  accessToken: string | undefined,
  readResponse: (response: Response) => T | Promise<T>,
  accept = "application/json",
): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const context = {
    ...requestContext(path, method),
    clientOperationId: newOperationId(),
  };
  const writes =
    ["POST", "PATCH", "PUT", "DELETE"].includes(method) &&
    ![
      "login",
      "refresh",
      "exportStudents",
      "simulationPreview",
      "simulationAnalyze",
      "whatIfAnalyzeStream",
    ].includes(context.operation);
  let sent = false;
  let response: Response | undefined;
  try {
    if (API_BASE_URL === undefined)
      throw new ApiError("", undefined, undefined, [], undefined, "runtime");
    const headers = new Headers(init.headers);
    if (
      init.body &&
      !(init.body instanceof FormData) &&
      !headers.has("Content-Type")
    )
      headers.set("Content-Type", "application/json");
    headers.set("Accept", accept);
    if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
    if (init.signal?.aborted) throw init.signal.reason;
    sent = true;
    logRequestProgress(context);
    response = await fetch(`${API_BASE_URL}/${path.replace(/^\//, "")}`, {
      ...init,
      headers,
    });
    logRequestProgress(context, response.status);
    return await readResponse(response);
  } catch (cause) {
    const name = cause instanceof Error ? cause.name : undefined;
    const kind =
      name === "TimeoutError"
        ? "timeout"
        : init.signal?.aborted || name === "AbortError"
          ? "aborted"
          : response
            ? "response"
            : sent
              ? "network"
              : "runtime";
    const error =
      cause instanceof ApiError
        ? cause
        : new ApiError("", response?.status, undefined, [], undefined, kind);
    error.context = context;
    error.outcomeUnknown =
      writes &&
      sent &&
      (["network", "timeout", "aborted"].includes(error.kind) ||
        (error.kind === "response" && !!response?.ok));
    error.message = formatApiFailure(error);
    // Lỗi xác thực Bearer do luồng phiên xử lý sau khi thử refresh theo contract.
    if (
      !(accessToken && isBearerFailure(error)) &&
      context.operation !== "refresh"
    )
      logOperationFailure(error);
    throw error;
  }
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  accessToken?: string,
  expectData = false,
): Promise<T | undefined> {
  return request(path, init, accessToken, async (response) => {
    const data = await responseData<T>(response);
    if (expectData && data == null)
      throw new ApiError(
        "",
        response.status,
        undefined,
        [],
        undefined,
        "response",
      );
    return data;
  });
}

export function apiUploadKnowledge(form: FormData, accessToken: string) {
  const { url, method } = ENDPOINTS.uploadKnowledge;
  return request(url, { method, body: form }, accessToken, async (response) => {
    const body =
      await responseEnvelope<KnowledgeSourceUploadApiResponse>(response);
    if (response.status === 409 && !body.success && body.code === 4607) {
      const source =
        body.data?.status === "DUPLICATE" ? body.data.duplicateSource : undefined;
      return {
        status: "DUPLICATE" as const,
        duplicateSource:
          source && Number.isSafeInteger(source.id) && source.id > 0
            ? source
            : undefined,
      };
    }

    if (!response.ok || !body.success) throw responseFailure(response, body);
    const { data } = body;
    if (
      response.status === 200 &&
      data?.status === "SIMILAR" &&
      Array.isArray(data.similarSources)
    )
      return data;
    if (
      response.status === 202 &&
      data?.status === "PROCESSING" &&
      Number.isSafeInteger(data.id) &&
      data.id > 0
    )
      return data;
    throw unexpectedResponse(response);
  });
}

function unexpectedResponse(response: Response) {
  return new ApiError(
    "",
    response.status,
    undefined,
    [],
    undefined,
    "response",
  );
}

export async function apiEventStream(
  path: string,
  init: RequestInit,
  accessToken: string,
) {
  return request(
    path,
    init,
    accessToken,
    async (response) => {
      const type = contentType(response);
      if (!response.ok || isJson(type)) await responseData(response);
      if (!response.body || type !== "text/event-stream")
        throw unexpectedResponse(response);
      return response.body;
    },
    "text/event-stream, application/json",
  );
}

const spreadsheetType =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function contentType(response: Response) {
  return (response.headers.get("Content-Type") ?? "")
    .split(";", 1)[0]
    .trim()
    .toLowerCase();
}

function isJson(type: string) {
  return type === "application/json" || type.endsWith("+json");
}

export async function apiDownload(
  path: string,
  accessToken: string,
  fallbackName: string,
) {
  return request(
    path,
    {},
    accessToken,
    async (response) => {
      const type = contentType(response);
      if (!response.ok || isJson(type)) {
        await responseData(response);
        throw unexpectedResponse(response);
      }
      if (type === "text/html" || type === "application/xhtml+xml")
        throw unexpectedResponse(response);
      const disposition = response.headers.get("Content-Disposition") ?? "";
      const blob = await response.blob();
      if (!disposition && (!type || type === "application/octet-stream")) {
        const prefix = (await blob.slice(0, 256).text()).trimStart();
        if (
          prefix.startsWith("{") ||
          /^<!doctype html|^<html[\s>]/i.test(prefix)
        ) {
          await responseData(
            new Response(blob, {
              status: response.status,
              headers: response.headers,
            }),
          );
          throw unexpectedResponse(response);
        }
      }
      const encodedName =
        /(?:^|;)\s*filename\*\s*=\s*UTF-8'[^']*'([^;]+)/i.exec(
          disposition,
        )?.[1];
      const plainName =
        /(?:^|;)\s*filename\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;]+))/i.exec(
          disposition,
        );
      let filename =
        plainName?.[1]?.replace(/\\(["\\])/g, "$1") ??
        plainName?.[2]?.trim() ??
        fallbackName;
      if (encodedName) {
        try {
          filename = decodeURIComponent(encodedName.trim());
        } catch {
          // Fall back to filename when filename* is malformed.
        }
      }
      return { blob, filename };
    },
    "*/*",
  );
}

export async function apiSpreadsheet(
  path: string,
  init: RequestInit,
  accessToken: string,
) {
  return request(
    path,
    init,
    accessToken,
    async (response) => {
      if (response.ok && contentType(response) === spreadsheetType) {
        const blob = await response.blob();
        const signature = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
        if (
          signature[0] === 0x50 &&
          signature[1] === 0x4b &&
          signature[2] === 3 &&
          signature[3] === 4
        )
          return blob;
        await responseData(
          new Response(blob, {
            status: response.status,
            headers: response.headers,
          }),
        );
      } else await responseData(response);
      throw unexpectedResponse(response);
    },
    `${spreadsheetType}, application/json`,
  );
}

async function responseData<T>(response: Response): Promise<T | undefined> {
  if (response.status === 204) return undefined;
  const body = await responseEnvelope<ApiResponse<T>>(response);
  if (!response.ok || !body.success) throw responseFailure(response, body);
  return body.data;
}

async function responseEnvelope<T extends { success: boolean }>(
  response: Response,
): Promise<T> {
  let body: T;
  try {
    body = await response.json();
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === "AbortError" || error.name === "TimeoutError")
    )
      throw error;
    throw unexpectedResponse(response);
  }
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    typeof body.success !== "boolean"
  )
    throw unexpectedResponse(response);
  return body;
}

function responseFailure(
  response: Response,
  body: Partial<Pick<ApiResponse<unknown>, "code" | "errors" | "message">>,
) {
  const code = Number.isSafeInteger(body.code) ? body.code! : undefined;
  const kind = classifyHttpFailure(response.status, code);
  const errors: FieldErrorDetail[] =
    response.status < 500 ||
    [4317, 4325, 4413, 4702, 4703].includes(code ?? 0)
      ? Array.isArray(body.errors) &&
        (code === undefined ||
          kind === "business-rule" ||
          [4317, 4325, 4413, 4702, 4703].includes(code))
        ? body.errors
            .filter(
              (item) =>
                item &&
                typeof item.field === "string" &&
                typeof item.message === "string",
            )
            .map(({ field, message }) => ({ field, message }))
        : []
      : [];
  const error = new ApiError(
    "",
    response.status,
    code,
    errors,
    response.headers.get("Retry-After") ?? undefined,
    kind,
  );
  // Enrollment errors can include the conflicting class and lesson in the envelope message.
  if (
    kind === "business-rule" &&
    response.status >= 400 && response.status < 500 &&
    code !== undefined && code >= 4401 && code <= 4415 &&
    typeof body.message === "string"
  ) {
    error.businessDetail = body.message.trim() || undefined;
  }
  return error;
}
