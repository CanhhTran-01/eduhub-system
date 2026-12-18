import { useCallback, useState } from "react";
import type {
  ModuleClassCapacityResponse,
  ModuleClassResponse,
  SubjectResponse,
  TimetableAdditionalSubjectRequest,
} from "../../services/api/backendContract";
import { DataStatus, DataTable, useLiveData } from "./LiveData";
import {
  matchesTimetableSearch,
  TimetableListDialog,
} from "./TimetableListDialog";
import { readAllPages, useLiveRequest } from "./client";

export function AdditionalClassesDialog({
  classes,
  additional,
  onSave,
  onClose,
}: {
  classes: ModuleClassResponse[];
  additional: TimetableAdditionalSubjectRequest[];
  onSave: (additional: TimetableAdditionalSubjectRequest[]) => void;
  onClose: () => void;
}) {
  const request = useLiveRequest();
  const [revision, retry] = useState(0);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(
    () =>
      new Map(
        additional.map((item) => [
          item.subjectId,
          String(item.additionalClassCount),
        ]),
      ),
  );
  const load = useCallback(
    (active: () => boolean) =>
      Promise.all([
        request<ModuleClassCapacityResponse>("moduleClassConfiguration"),
        readAllPages<SubjectResponse>(
          request,
          "subjectsSearch",
          new URLSearchParams({ status: "ACTIVE" }),
          active,
        ),
      ]),
    [request],
  );
  const catalog = useLiveData(load, revision, false, {
    action: "tải học phần và cấu hình sức chứa",
  });
  const [capacity, subjects] = catalog?.data ?? [];
  const counts = new Map<number, number>();
  for (const item of classes)
    counts.set(item.subjectId, (counts.get(item.subjectId) ?? 0) + 1);
  return (
    <TimetableListDialog
      title="Tạo lớp học phần mới"
      subtitle="Các lớp dự kiến sẽ được tạo khi áp dụng lịch."
      onClose={onClose}
    >
      {(terms) =>
        capacity && subjects ? (
          <form
            className="timetable-additional-form"
            onSubmit={(event) => {
              event.preventDefault();
              const next: TimetableAdditionalSubjectRequest[] = [];
              for (const subject of subjects) {
                const count = Number(selected.get(subject.id) ?? 0);
                if (
                  !Number.isSafeInteger(count) ||
                  count < 0 ||
                  count > 2_147_483_647
                ) {
                  setError(
                    `Nhập số lớp bổ sung hợp lệ cho ${subject.subjectName}.`,
                  );
                  return;
                }
                if (count > 0)
                  next.push({
                    subjectId: subject.id,
                    additionalClassCount: count,
                  });
              }
              onSave(next);
            }}
          >
            <DataTable
              headers={[
                "Học phần",
                "Số lớp đã có",
                "Sức chứa mỗi lớp mới",
                "Bổ sung",
              ]}
              emptyMessage={
                terms.length
                  ? "Không tìm thấy học phần phù hợp."
                  : "Chưa có học phần đang hoạt động."
              }
              rows={subjects
                .filter((subject) =>
                  matchesTimetableSearch(
                    terms,
                    subject.subjectCode,
                    subject.subjectName,
                  ),
                )
                .map((subject) => ({
                  id: subject.id,
                  cells: [
                    `${subject.subjectCode} · ${subject.subjectName}`,
                    counts.get(subject.id) ?? 0,
                    capacity.defaultCapacity,
                    <input
                      type="number"
                      min={0}
                      step={1}
                      className="additional-class-count"
                      aria-label={`Số lớp bổ sung cho ${subject.subjectName}`}
                      value={selected.get(subject.id) ?? "0"}
                      onChange={(event) => {
                        const value = event.target.value;
                        setSelected((previous) =>
                          new Map(previous).set(subject.id, value),
                        );
                      }}
                    />,
                  ],
                }))}
            />
            {error && <p role="alert">{error}</p>}
            <div className="dialog-actions">
              <button className="btn primary" type="submit">
                Lưu thay đổi
              </button>
            </div>
          </form>
        ) : (
          <>
            <DataStatus
              error={catalog?.error}
              variant="table"
              rows={4}
              columns={4}
            />
            {catalog?.error && (
              <button
                className="btn"
                type="button"
                onClick={() => retry((n) => n + 1)}
              >
                Thử lại
              </button>
            )}
          </>
        )
      }
    </TimetableListDialog>
  );
}
