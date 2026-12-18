import type {
  ModuleClassResponse,
  SemesterResponse,
  TimetablePlanResponse,
} from "../../services/api/backendContract";

function semesterAllowsChanges(semester: SemesterResponse, day: string) {
  return (
    !semester.isLocked && semester.status !== "ENDED" && day <= semester.endDate
  );
}

export function canScheduleSemester(semester: SemesterResponse, day: string) {
  return (
    semesterAllowsChanges(semester, day) && day < semester.registrationStart
  );
}

export function canPublishSemester(semester: SemesterResponse, day: string) {
  return (
    semesterAllowsChanges(semester, day) && day <= semester.registrationEnd
  );
}

export function pendingPublication(
  classes: ModuleClassResponse[],
  appliedPlan?: TimetablePlanResponse,
) {
  const pending = new Map(
    classes
      .filter((item) => item.status === "SCHEDULED")
      .map((item) => [item.id, item]),
  );
  const applied =
    appliedPlan?.state === "APPLIED"
      ? appliedPlan.moduleClassIdsToSchedule
      : [];
  return [...new Set([...applied, ...pending.keys()])].flatMap((id) => {
    const item = pending.get(id);
    return item ? [item] : [];
  });
}

export function timetablePreview(
  plan: TimetablePlanResponse,
  classes: ModuleClassResponse[],
) {
  const draftById = new Map(
    plan.draftModuleClasses.map((item) => [item.draftClassId, item]),
  );
  const savedById = new Map(classes.map((item) => [item.id, item]));
  const scheduledIds = new Set(plan.moduleClassIdsToSchedule);
  const sessions = (plan.allocation?.sessions ?? []).flatMap((session) => {
    const draft =
      session.draftClassId === null
        ? undefined
        : draftById.get(session.draftClassId);
    if (draft && session.moduleClassId === null)
      return [
        {
          session,
          classKey: `draft-${draft.draftClassId}`,
          classCode: draft.moduleClassCode,
          subject: draft.subjectCode,
        },
      ];
    if (
      session.draftClassId !== null ||
      session.moduleClassId === null ||
      !scheduledIds.has(session.moduleClassId)
    )
      return [];
    const saved = savedById.get(session.moduleClassId);
    return [
      {
        session,
        classKey: `saved-${session.moduleClassId}`,
        classCode: saved?.moduleClassCode ?? session.moduleClassCode,
        subject: saved?.subjectName ?? saved?.subjectCode ?? "—",
      },
    ];
  });
  const subjects = new Map<
    number,
    { subjectCode: string; maxCapacity: number; count: number }
  >();
  for (const draft of plan.draftModuleClasses) {
    const previous = subjects.get(draft.subjectId);
    if (previous) previous.count++;
    else
      subjects.set(draft.subjectId, {
        subjectCode: draft.subjectCode,
        maxCapacity: draft.maxCapacity,
        count: 1,
      });
  }
  return { subjects, sessions };
}
