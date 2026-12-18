import { RefreshCw } from "lucide-react";
import { Skeleton, TableSkeleton } from "../../components/common/Skeleton";
import { StatusBadge } from "../../components/common/StatusBadge";
import { announce } from "../../utils/notifications";
import { getStatus } from "../../utils/statusLabels";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AdmissionNotificationDetailResponse,
  AdmissionNotificationProgressResponse,
  AdmissionPlanResponse,
  NotificationDeliveryState,
  PageResponse,
} from "../../services/api/backendContract";
import { useLiveRequest } from "./client";
import { DataTable, useLiveData } from "./LiveData";

const deliveryStates: NotificationDeliveryState[] = [
  "PENDING", "WAITING_RETRY", "SENT", "PERMANENTLY_FAILED", "SKIPPED",
];
const deliveryLabel = (state: NotificationDeliveryState) =>
  state === "PENDING" ? "Chờ gửi" : getStatus(state).label;

export function AdmissionDelivery({ plan }: { plan: AdmissionPlanResponse }) {
  const request = useLiveRequest();
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState("");
  const [revision, refresh] = useState(0);
  const previousProgress = useRef<AdmissionNotificationProgressResponse>(undefined);
  const loadProgress = useCallback(
    () =>
      request<AdmissionNotificationProgressResponse>(
        "admissionProgress",
        plan.id,
      ),
    [request, plan.id],
  );
  const loadDetails = useCallback(async () => {
    const query = new URLSearchParams({ page: String(page), size: "20" });
    if (filter) query.set("deliveryState", filter);
    const rows = await request<
      PageResponse<AdmissionNotificationDetailResponse>
    >("admissionNotificationDetails", plan.id, undefined, query);
    return { page, filter, rows };
  }, [request, plan.id, page, filter]);

  const progress = useLiveData(loadProgress, revision, false, {
    keepPreviousData: true,
    action: "tải tiến độ gửi email nhập học",
  });
  const details = useLiveData(loadDetails, revision, false, {
    keepPreviousData: true,
    action: "tải danh sách email nhập học",
  });
  const status = progress?.data;
  const sample = details?.data;
  const rows =
    sample?.page === page && sample.filter === filter ? sample.rows : undefined;
  const refreshing = Boolean(progress?.pending || details?.pending);
  const canPoll = plan.canViewEmailProgress || plan.state === "CONFIRMING";
  useEffect(() => {
    if (!status || previousProgress.current === status) return;
    const previous = previousProgress.current;
    previousProgress.current = status;
    if (previous && !previous.isComplete && status.isComplete && status.totalNotifications > 0) {
      const warning = status.permanentlyFailedCount > 0 || status.skippedCount > 0;
      announce(`${status.sentCount} đã gửi, ${status.permanentlyFailedCount} thất bại, ${status.skippedCount} bỏ qua.`,
        warning ? "warning" : "success", "Đã kết thúc xử lý email nhập học",
        { key: `admission.emailComplete:${plan.id}` });
    }
  }, [plan.id, status]);
  useEffect(() => {
    if (
      !canPoll ||
      !status?.dispatchEnabled ||
      status.isComplete ||
      refreshing ||
      progress?.error ||
      details?.error
    )
      return;
    const timer = window.setTimeout(() => refresh((n) => n + 1), 5000);
    return () => window.clearTimeout(timer);
  }, [canPoll, status, refreshing, progress?.error, details?.error]);

  return (
    <>
      {progress?.error && (
        <p className="admission-note" role="alert">{progress.error}</p>
      )}
      {status ? (
        <>
          <p className="admission-note">
            {status.isComplete && status.totalNotifications === 0
              ? "Không có thông báo cần xử lý."
              : `${status.completedCount} / ${status.totalNotifications} email đã xử lý${status.totalNotifications > 0 ? ` · ${status.completionPercentage}%` : ""}`}
            {progress?.error && " · Dữ liệu lần đọc trước"}
          </p>
          {status.totalNotifications > 0 && (
            <progress
              className="admission-progress"
              max={status.totalNotifications}
              value={status.completedCount}
              aria-label="Tiến độ xử lý email"
            />
          )}
          <dl className="admission-metrics">
            {[
              ["Đã gửi", status.sentCount],
              ["Chờ gửi", status.pendingCount],
              ["Chờ gửi lại", status.retryWaitingCount],
              ["Gửi thất bại", status.permanentlyFailedCount],
              ["Bỏ qua", status.skippedCount],
            ].map(([label, count]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{count}</dd>
              </div>
            ))}
          </dl>
          {!status.dispatchEnabled && !status.isComplete && (
            <p className="admission-note">
              Hệ thống đang tạm ngừng gửi email nhập học. Email còn chờ sẽ được xử lý khi hệ thống bật gửi trở lại.
            </p>
          )}
        </>
      ) : !progress?.error && (
        <div className="admission-progress-skeleton" role="status" aria-label="Đang tải tiến độ gửi thông báo">
          <Skeleton width="min(16rem, 80%)" height={14} />
          <Skeleton height="0.6rem" />
          <div className="admission-metrics">
            {Array.from({ length: 5 }, (_, index) => (
              <div key={index}>
                <Skeleton width="70%" height={10} />
                <Skeleton width="30%" height={16} />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="admission-delivery-tools">
        <label>
          Trạng thái gửi
          <select
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
              setPage(0);
            }}
          >
            <option value="">Tất cả trạng thái</option>
            {deliveryStates.map((state) => (
              <option key={state} value={state}>
                {deliveryLabel(state)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn"
          disabled={refreshing}
          onClick={() => refresh((n) => n + 1)}
        >
          <RefreshCw size={15} aria-hidden="true" /> Làm mới
        </button>
      </div>
      {details?.error && (
        <p className="admission-note" role="alert">{details.error}</p>
      )}
      {rows ? (
        <>
          {details?.error && <small>Dữ liệu lần đọc trước</small>}
          <DataTable
            headers={[
              "Họ và tên",
              "MSSV",
              "Trạng thái",
              "Số lần thất bại",
              "Chi tiết",
            ]}
            rows={rows.content.map((item) => ({
              id: item.id,
              cells: [
                item.fullName,
                item.studentCode,
                <StatusBadge status={item.deliveryState} label={deliveryLabel(item.deliveryState)} />,
                item.failureCount,
                item.error,
              ],
            }))}
            emptyMessage={
              filter
                ? "Chưa có email ở trạng thái này."
                : "Chưa có email thông báo cho đợt nhập học này."
            }
          />
          {rows.totalPages > 1 && (
            <nav
              className="admission-pagination"
              aria-label="Phân trang thông báo"
            >
              <button
                type="button"
                className="btn"
                disabled={!page || refreshing}
                onClick={() => setPage((n) => n - 1)}
              >
                Trang trước
              </button>
              <span>
                Trang {page + 1} / {rows.totalPages}
              </span>
              <button
                type="button"
                className="btn"
                disabled={rows.last || refreshing}
                onClick={() => setPage((n) => n + 1)}
              >
                Trang sau
              </button>
            </nav>
          )}
        </>
      ) : !details?.error && (
        <TableSkeleton rows={5} columns={5} />
      )}
    </>
  );
}
