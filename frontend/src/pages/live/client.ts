import { useAuth } from "../../context/AuthContext";
import {
  apiRequest,
  apiSpreadsheet,
  apiDownload,
  apiUploadKnowledge,
} from "../../services/api/httpClient";
import { ENDPOINTS } from "../../services/api/backendContract";
import type { Op } from "./catalog";
import { useCallback } from "react";
import { ApiError } from "../../services/api/httpClient";
import { announce, type beginOperation } from "../../utils/notifications";
import { operationActions } from "./operationActions";

const voidOperations = new Set<Op>([
  "adminUserLock", "adminUserUnlock", "adminUserResetPassword",
  "subjectDelete", "roomDelete", "deleteKnowledge", "deleteChatSession",
]);
export function useLiveRequest() {
  const { withAccessToken } = useAuth();
  return useCallback(
    async function request<T>(
      op: Op,
      id?: number | string,
      body?: unknown,
      query?: URLSearchParams,
    ): Promise<T> {
      const { url, method } = ENDPOINTS[op];
      if (typeof url === "function" && id == null)
        throw Error("Thiếu mã bản ghi.");
      const path =
        typeof url === "string"
          ? url
          : typeof id === "string"
            ? (url as (s: string) => string)(id)
            : (url as (n: number) => string)(id!);
      try {
        return await withAccessToken(token =>
          apiRequest<T>(
            path + (query?.size ? "?" + query : ""),
            { method, body: body instanceof FormData ? body : JSON.stringify(body) },
            token,
            !voidOperations.has(op),
          ),
        ) as T;
      } catch (error) {
        if (error instanceof ApiError) error.action = operationActions[op];
        throw error;
      }
    },
    [withAccessToken],
  );
}

export function useLiveKnowledgeUpload() {
  const { withAccessToken } = useAuth();
  return (form: FormData) => withAccessToken((token) => apiUploadKnowledge(form, token));
}

function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);

}

export function useLiveSpreadsheet() {
  const { withAccessToken } = useAuth();
  return async (
    path: string, filename: string, init: RequestInit = {}, operation?: ReturnType<typeof beginOperation>,
  ) => {
    const blob = await withAccessToken(token => apiSpreadsheet(path, init, token));
    saveFile(blob, filename);
    if (operation) operation.finish("Trình duyệt đã bắt đầu tải tệp Excel.");
    else announce("Trình duyệt đã bắt đầu tải tệp Excel.");
  };
}

export function useLiveDownload() {
  const { withAccessToken } = useAuth();
  return async (path: string, fallbackName: string, operation?: ReturnType<typeof beginOperation>) => {
    const { blob, filename } = await withAccessToken(token => apiDownload(path, token, fallbackName));
    saveFile(blob, filename);
    if (operation) operation.finish("Trình duyệt đã bắt đầu tải tệp.");
    else announce("Trình duyệt đã bắt đầu tải tệp.");
  };
}

export async function readAllPages<T>(
  request: ReturnType<typeof useLiveRequest>,
  op: Op,
  filters = new URLSearchParams(),
  active = () => true,
) {
  const rows: T[] = [];
  const q = new URLSearchParams(filters);
  q.set("size", "100");
  for (let page = 0; active(); page++) {
    q.set("page", String(page));
    const r = await request<
      import("../../services/api/backendContract").PageResponse<T>
    >(op, undefined, undefined, q);
    rows.push(...r.content);
    if (r.last || page + 1 >= r.totalPages) break;
  }
  return rows;
}
