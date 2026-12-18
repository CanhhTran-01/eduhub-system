import { useCallback, useEffect, useRef, useState } from "react";
import { Card, StatusBadge } from "../../components/common";
import { today } from "../../context/AcademicContext";
import { usePersistentState } from "../../hooks/usePersistentState";
import type {
  ApplyTimetablePlanRequest,
  CreateTimetablePlanRequest,
  ModuleClassPublicationRequest,
  ModuleClassPublicationResponse,
  SemesterResponse,
  TimetableAdditionalSubjectRequest,
  TimetablePlanResponse,
  TimetableResponse,
} from "../../services/api/backendContract";
import { ApiError } from "../../services/api/httpClient";
import { writeStorage } from "../../services/mock/storage";
import { beginOperation } from "../../utils/notifications";
import {
  failureNotice,
  notifyOperationFailure,
  UserActionError,
} from "../../utils/operationFeedback";
import { displaySemesterDate } from "../../utils/semesterValidation";
import { AdditionalClassesDialog } from "./AdditionalClassesDialog";
import { DataStatus, useLiveData } from "./LiveData";
import {
  ExistingTimetableDialog,
  OfficialTimetableLists,
  TimetablePreview,
} from "./TimetableResults";
import { useLiveRequest } from "./client";
import { activePlanStates, timetablePlanNotice } from "./timetableFeedback";
import {
  canPublishSemester,
  canScheduleSemester,
  pendingPublication,
} from "./timetableWorkflow";

const steps = ["Xếp lịch", "Xem trước và áp dụng", "Mở đăng ký"];

function TimetableProgress({
  step,
  complete,
}: {
  step: number;
  complete: boolean;
}) {
  const completed = complete ? steps.length : step;

  return (
    <div className="semester-planning-progress">
      <div
        className="semester-planning-energy-track"
        role="progressbar"
        aria-label="Tiến trình xếp lịch"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={completed}
        aria-valuetext={`Đã hoàn thành ${completed} / ${steps.length} bước`}
      >
        <span
          className="semester-planning-energy-fill"
          data-charging={completed > 0 && !complete ? "" : undefined}
          style={{ width: `${(completed / steps.length) * 100}%` }}
        />
      </div>
      <ol className="semester-planning-steps" aria-label="Các bước xếp lịch">
        {steps.map((label, index) => (
          <li
            key={label}
            className={index < completed ? "is-passed" : undefined}
            aria-current={index === step && !complete ? "step" : undefined}
          >
            <span className="semester-planning-step-number" aria-hidden="true">
              {index + 1}.
            </span>{" "}
            {label}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function TimetablePlanning({
  semester,
  day,
  userId,
}: {
  semester: SemesterResponse;
  day: string;
  userId: number;
}) {
  const request = useLiveRequest();
  const semesterId = semester.id;
  const canSchedule = canScheduleSemester(semester, day);
  const canPublish = canPublishSemester(semester, day);
  const storageKey = `eduhub-timetable:${userId}:${semesterId}`;
  const planKey = `${storageKey}:plan`;
  const additionalKey = `${storageKey}:additional`;
  const [planId, setPlanId] = usePersistentState<number | null>(planKey, null);
  const [additional, setAdditional] = usePersistentState<
    TimetableAdditionalSubjectRequest[] | null
  >(additionalKey, null);
  const [tracked, setTracked] = useState<TimetablePlanResponse>();
  const [officialRevision, refreshOfficial] = useState(0);
  const [pollError, setPollError] = useState("");
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [dialog, setDialog] = useState<"existing" | "additional">();
  const plan = tracked?.id === planId ? tracked : undefined;
  const active = !!plan && activePlanStates.has(plan.state);
  const restoring = canSchedule && !!planId && !plan;
  const loadOfficial = useCallback(
    () => request<TimetableResponse>("semesterTimetable", semesterId),
    [request, semesterId],
  );
  const official = useLiveData(loadOfficial, officialRevision, false, {
    keepPreviousData: true,
  });

  useEffect(() => {
    if (!planId || (!restoring && !active) || busy || pollError) return;
    let current = true;
    const timer = window.setTimeout(
      async () => {
        try {
          const result = await request<TimetablePlanResponse>(
            "readTimetablePlan",
            planId,
          );
          if (!current || working.current) return;
          if (result.semesterId !== semesterId || result.id !== planId) {
            setPlanId(null);
            return;
          }
          setTracked(result);
          if (result.state === "APPLIED") {
            setAdditional(null);
            refreshOfficial((n) => n + 1);
          }
        } catch (error) {
          if (!current || working.current) return;
          if (error instanceof ApiError && error.status === 404) {
            setPlanId(null);
            return;
          }
          setPollError(failureNotice(error, "tải trạng thái phương án").title);
        }
      },
      restoring ? 0 : 2500,
    );
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [
    request,
    semesterId,
    planId,
    plan,
    restoring,
    active,
    busy,
    pollError,
    setPlanId,
    setAdditional,
  ]);

  async function run(
    action: string,
    work: (operation: ReturnType<typeof beginOperation>) => Promise<void>,
  ) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    const operation = beginOperation(`Đang ${action}…`);
    try {
      await work(operation);
    } catch (error) {
      notifyOperationFailure(error, action, { operation });
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  function track(result: TimetablePlanResponse) {
    if (result.semesterId !== semesterId)
      throw new UserActionError("Phương án thuộc kỳ học khác.");
    // Keep the server receipt even if the operator switched semesters during the request.
    writeStorage(planKey, result.id);
    setTracked(result);
    setPlanId(result.id);
    setPollError("");
    if (result.state === "APPLIED") {
      writeStorage(additionalKey, null);
      setAdditional(null);
      refreshOfficial((n) => n + 1);
    }
  }

  function requireSchedulingWindow() {
    if (!canScheduleSemester(semester, today()))
      throw new UserActionError("Kỳ học đã tới hạn đăng ký hoặc đã khóa.");
  }

  function start() {
    void run("gửi yêu cầu xếp lịch", async (operation) => {
      requireSchedulingWindow();
      const body: CreateTimetablePlanRequest =
        additional === null ? {} : { additionalSubjects: additional };
      const result = await request<TimetablePlanResponse>(
        "createTimetablePlan",
        semesterId,
        body,
      );
      track(result);
      if (activePlanStates.has(result.state)) operation.cancel();
      else operation.finish(`Đã tiếp nhận phương án #${result.id}.`, "success");
    });
  }

  function stop(current: TimetablePlanResponse) {
    void run("dừng xếp lịch", async (operation) => {
      const result = await request<TimetablePlanResponse>(
        "stopTimetablePlan",
        current.id,
      );
      track(result);
      operation.finish(timetablePlanNotice(result).title, "info");
    });
  }

  function apply(current: TimetablePlanResponse) {
    void run("áp dụng lịch", async (operation) => {
      requireSchedulingWindow();
      try {
        const body: ApplyTimetablePlanRequest = {
          expectedRevision: current.revision,
        };
        const result = await request<TimetablePlanResponse>(
          "applyTimetablePlan",
          current.id,
          body,
        );
        track(result);
        if (result.state !== "APPLIED")
          throw new UserActionError("Phương án chưa được xác nhận áp dụng.");
        operation.finish("Đã áp dụng lịch.", "success");
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.status === 409 &&
          error.code === 4336
        ) {
          const latest = await request<TimetablePlanResponse>(
            "readTimetablePlan",
            current.id,
          );
          if (
            latest.revision === current.revision &&
            latest.state !== "APPLIED"
          ) {
            setPlanId(null);
            setTracked(undefined);
            refreshOfficial((n) => n + 1);
            throw new UserActionError(
              "Dữ liệu xếp lịch đã thay đổi. Hãy chạy lại để tạo phương án mới.",
            );
          }
          track(latest);
          if (latest.state === "APPLIED") {
            operation.finish("Lịch đã được áp dụng.", "success");
            return;
          }
        }
        throw error;
      }
    });
  }

  function publish(ids: number[]) {
    void run("mở đăng ký", async (operation) => {
      if (!canPublishSemester(semester, today()))
        throw new UserActionError(
          "Kỳ học đã khóa hoặc đã qua ngày kết thúc đăng ký.",
        );
      const body: ModuleClassPublicationRequest = { moduleClassIds: ids };
      const result = await request<ModuleClassPublicationResponse>(
        "publishClasses",
        semesterId,
        body,
      );
      refreshOfficial((n) => n + 1);
      operation.finish(
        `Đã mở đăng ký cho ${result.changedClassCount} lớp học phần.`,
        "success",
      );
    });
  }

  const timetable = official?.data;
  const officialOutOfDate = !!(official?.pending || official?.error);
  const awaitingAppliedTimetable =
    officialOutOfDate &&
    plan?.state === "APPLIED" &&
    timetable?.appliedPlanId !== plan.id;
  const stageBusy = busy || officialOutOfDate;
  const classes = timetable?.moduleClasses ?? [];
  const scheduled = classes.filter((item) => item.schedules.length > 0);
  const hasOfficial = !!timetable?.appliedPlanId || scheduled.length > 0;
  const pending = pendingPublication(classes, plan);
  const registrationOpen = classes.some((item) => item.status === "OPEN");
  const additionalCount =
    additional?.reduce((count, item) => count + item.additionalClassCount, 0) ??
    0;
  const preview = !!plan && (plan.state === "FEASIBLE" || plan.canApply);
  const step =
    !timetable || active || restoring
      ? 0
      : !canSchedule || plan?.state === "APPLIED"
        ? 2
        : preview
          ? 1
          : !plan && additional === null && hasOfficial
            ? 2
            : 0;
  const stepComplete =
    step === 2 &&
    !officialOutOfDate &&
    (hasOfficial || registrationOpen) &&
    (!pending.length || !canPublish);
  const showSupplement =
    !!timetable &&
    step === 0 &&
    additional !== null &&
    canSchedule &&
    !active &&
    !restoring;
  const registrationLabel =
    registrationOpen && day <= semester.registrationEnd
      ? day < semester.registrationStart
        ? "Chờ đến ngày đăng ký"
        : "Đang nhận đăng ký"
      : undefined;

  return (
    <div>
      <TimetableProgress step={step} complete={stepComplete} />
      {(!timetable || official?.error) && (
        <Card>
          <DataStatus
            error={official?.error}
            variant="table"
            rows={4}
            columns={5}
          />
          {official?.error && (
            <button
              type="button"
              className="btn"
              onClick={() => refreshOfficial((n) => n + 1)}
            >
              Tải lại lịch
            </button>
          )}
        </Card>
      )}
      {timetable && step === 0 && (
        <Card
          title={
            active ? (
              <>
                Đang xếp lịch
                <span className="timetable-running-dots" aria-hidden="true">
                  <span>.</span>
                  <span>.</span>
                  <span>.</span>
                </span>
              </>
            ) : restoring ? (
              "Đang khôi phục tiến trình xếp lịch"
            ) : (
              "Xếp lịch tự động"
            )
          }
        >
          {!active && !restoring && (
            <p>
              {showSupplement
                ? additionalCount > 0
                  ? `${additionalCount} lớp bổ sung sẽ được đưa vào lượt xếp tiếp theo.`
                  : "Nhập số lớp học phần cần bổ sung trước khi xếp lịch."
                : "Hệ thống dùng gợi ý mở lớp của kỳ để tìm phương án."}
            </p>
          )}
          {plan && !active && (
            <p role="status" className="timetable-plan-status">
              <StatusBadge
                status={plan.state}
                label={
                  plan.state === "FAILED" ? "Xếp lịch thất bại" : undefined
                }
              />
              <span>Phương án #{plan.id}</span>
            </p>
          )}
          {plan && plan.violations.length > 0 && (
            <ul className="timetable-violations">
              {plan.violations.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          )}
          {restoring && !pollError && <DataStatus />}
          {pollError && <p role="alert">{pollError}</p>}
          <div className="timetable-stage-actions timetable-scheduling-actions">
            {active && plan && (
              <div className="timetable-plan-receipt">
                <p role="status">
                  Đã tiếp nhận phương án <strong>#{plan.id}</strong>
                </p>
                <button
                  type="button"
                  className="btn"
                  disabled={busy || plan.state === "STOP_REQUESTED"}
                  onClick={() => stop(plan)}
                >
                  Dừng tiến trình
                </button>
              </div>
            )}
            {pollError && (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => setPollError("")}
              >
                Tải lại trạng thái
              </button>
            )}
            {canSchedule && !active && !restoring && (
              <button
                type="button"
                className="btn primary"
                disabled={
                  stageBusy ||
                  (showSupplement &&
                    additionalCount === 0 &&
                    !classes.some((item) => item.status === "UNSCHEDULED"))
                }
                onClick={start}
              >
                Chạy bộ xếp lịch TimeFold
              </button>
            )}
            {showSupplement && (
              <>
                <button
                  type="button"
                  className="btn"
                  disabled={stageBusy}
                  onClick={() => setDialog("existing")}
                >
                  Các lớp đã xếp
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={stageBusy}
                  onClick={() => setDialog("additional")}
                >
                  Tạo lớp học phần mới
                </button>
              </>
            )}
          </div>
        </Card>
      )}
      {step === 1 && plan && (
        <Card
          title="Xem trước phương án"
          action={
            <button
              type="button"
              className="btn primary"
              disabled={stageBusy || !plan.canApply}
              onClick={() => apply(plan)}
            >
              Áp dụng lịch
            </button>
          }
        >
          <p>
            Lớp dự kiến và lịch học sẽ được lưu khi áp dụng phương án #{plan.id}
            .
          </p>
          {!!plan.violations.length && (
            <ul className="timetable-violations">
              {plan.violations.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          )}
          <TimetablePreview
            key={`${plan.id}:${plan.revision}`}
            plan={plan}
            classes={classes}
          />
        </Card>
      )}
      {step === 2 && (
        <Card
          title="Lịch chính thức"
          action={
            <div className="timetable-stage-actions">
              {canPublish && !!pending.length && (
                <button
                  type="button"
                  className="btn primary"
                  disabled={stageBusy}
                  onClick={() => publish(pending.map((item) => item.id))}
                >
                  Mở đăng ký
                </button>
              )}
              {canSchedule && hasOfficial && (
                <button
                  type="button"
                  className="btn"
                  disabled={stageBusy}
                  onClick={() => {
                    setAdditional([]);
                    setPlanId(null);
                    setTracked(undefined);
                  }}
                >
                  Xếp lịch lại
                </button>
              )}
            </div>
          }
        >
          {registrationLabel && (
            <p className="timetable-plan-status" role="status">
              <StatusBadge
                label={registrationLabel}
                tone={day < semester.registrationStart ? "info" : "success"}
              />
              <span>
                {displaySemesterDate(semester.registrationStart)} –{" "}
                {displaySemesterDate(semester.registrationEnd)}
              </span>
            </p>
          )}
          {canSchedule && hasOfficial && (
            <p className="semester-planning-note">
              Mở đăng ký rồi vẫn có thể xếp lịch lại để thêm lớp học phần. Bạn
              chỉ có thể xếp lịch lại trước ngày bắt đầu đăng ký.
            </p>
          )}
          {awaitingAppliedTimetable ? (
            official?.pending && <DataStatus />
          ) : (
            <OfficialTimetableLists classes={scheduled} pending={pending} />
          )}
        </Card>
      )}
      {dialog === "existing" && showSupplement && (
        <ExistingTimetableDialog
          classes={scheduled}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog === "additional" && showSupplement && (
        <AdditionalClassesDialog
          classes={classes}
          additional={additional}
          onClose={() => setDialog(undefined)}
          onSave={(value) => {
            setAdditional(value);
            setDialog(undefined);
          }}
        />
      )}
    </div>
  );
}
