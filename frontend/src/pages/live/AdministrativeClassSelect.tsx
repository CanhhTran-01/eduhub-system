import { notifyOperationFailure } from "../../utils/operationFeedback";
import { useCallback, useEffect, useState } from "react";
import { useLiveRequest } from "./client";
import { useLiveData } from "./LiveData";
import type { CohortResponse, MajorResponse } from "../../services/api/backendContract";

export function useAdministrativeClassScopes(enabled: boolean) {
  const request = useLiveRequest();
  const [revision, setRevision] = useState(0);
  const loadMajors = useCallback(() => request<MajorResponse[]>("majorOptions"), [request]);
  const loadCohorts = useCallback(() => request<CohortResponse[]>("cohortOptions"), [request]);
  const majors = useLiveData(enabled ? loadMajors : undefined, revision);
  const cohorts = useLiveData(enabled ? loadCohorts : undefined, revision);
  return {
    loading: !majors || !cohorts,
    error: majors?.error || cohorts?.error,
    retry: () => setRevision((value) => value + 1),
    majorOptions: (majors?.data ?? []).map(({ id, majorCode, majorName }) => ({
      value: id,
      label: [majorCode, majorName].filter(Boolean).join(" · "),
    })),
    cohortOptions: (cohorts?.data ?? []).map(({ id, cohortCode, startYear, endYear }) => ({
      value: id,
      label: startYear != null && endYear != null
        ? `${cohortCode} · ${startYear}–${endYear}`
        : cohortCode,
    })),
  };
}

interface AdministrativeClass {
  id: number;
  className: string;
  currentSize: number | null;
  maxCapacity: number | null;
}

export function AdministrativeClassSelect({
  majorId,
  cohortId,
  name,
  initialValue = "",
  required = false,
  compact = false,
}: {
  majorId: string;
  cohortId: string;
  name: string;
  initialValue?: string;
  required?: boolean;
  compact?: boolean;
}) {
  const request = useLiveRequest();
  const [items, setItems] = useState<AdministrativeClass[]>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [value, setValue] = useState(initialValue);
  const ready = [majorId, cohortId].every(
    (v) => v.trim() !== "" && Number.isSafeInteger(Number(v)) && Number(v) > 0,
  );
  useEffect(() => {
    if (!ready) return;
    let active = true;
    setItems(undefined);
    setError("");
    const timer = setTimeout(() => {
      request<{plan: {classes: AdministrativeClass[]} | null}>(
        "admissionByScope",
        undefined,
        undefined,
        new URLSearchParams({ majorId, cohortId }),
      )
        .then((rows) => {
          if (active) setItems(rows.plan?.classes ?? []);
        })
        .catch((e) => {
          if (!active) return;
          setError("Chưa tải được danh sách lớp hành chính.");
          notifyOperationFailure(e, "tải danh sách lớp hành chính của ngành và khóa đã chọn", { shownInline: true });
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [request, majorId, cohortId, ready, retry]);
  const hint = !ready
    ? compact ? "Chọn ngành và khóa trước" : "Chọn ngành và khóa để tải danh sách lớp."
    : error
      ? "Không tải được danh sách lớp."
      : !items
        ? "Đang tải danh sách lớp…"
        : !items.length
          ? "Ngành và khóa này chưa có lớp hành chính."
          : "";
  return (
    <>
      <select
        name={name}
        required={required}
        disabled={!ready || !items || !!error || !items.length}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label="Lớp hành chính"
      >
        <option value="">
          {hint ||
            (required ? "Chọn lớp hành chính" : "Tất cả lớp")}
        </option>
        {items?.map((c) => (
          <option key={c.id} value={c.id}>
            {c.className} · {c.currentSize ?? 0} sinh viên
          </option>
        ))}
      </select>
      {hint && !compact && <small>{hint}</small>}
      {error && (
        <span>
          <button
            className="text-link"
            type="button"
            onClick={() => setRetry((n) => n + 1)}
          >
            Thử lại
          </button>
        </span>
      )}
    </>
  );
}
