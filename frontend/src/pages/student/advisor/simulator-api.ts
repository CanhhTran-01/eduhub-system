import type {
  GpaSimulationPreviewResponse,
  GpaSimulationRequest,
} from "../../../../docs/fe-api-contract";
import type { AdvisorFrame } from "../../../services/api/advisorProtocol";

import type { AdvisorBridge } from "./bridge";

import { ceil, courses, fmt, letters, readProfileGoals, vals } from "./demo";

export type SimulatorGrade = { code: string; points: number | null };
export type SimulatorCourse = {
  courseAttemptId: string;
  enrollmentId?: number;
  name: string;
  credits: number;
  status: "PUBLISHED" | "PENDING";
  actualGrade: string | null;
  defaultGrade?: string;
  allowedGrades: SimulatorGrade[];
};
export type SimulatorSnapshot = {
  snapshotId: string;
  semesterName?: string | null;
  termGoal: number | null;
  graduationGoal: number | null;
  courses: SimulatorCourse[];
};
export type SimulatorDraft = Record<string, string>;
type DemoSimulatorPreview = {
  snapshotId: string;
  termGpa: string;
  cumulativeGpa: string;
  requiredRemainingGpa: string;
  remainingCredits: number;
  termGoal: string;
  graduationGoal: string;
  meetsTermGoal: boolean;
  termGap: string;
  remainingFeasible: boolean;
  resolved: (SimulatorCourse & { gradeCode: string; points: number })[];
};
export type SimulatorPreview =
  DemoSimulatorPreview | GpaSimulationPreviewResponse;
export type SimulatorApi = {
  live: boolean;
  getSnapshot: () => Promise<SimulatorSnapshot>;
  preview: (
    snapshot: SimulatorSnapshot,
    draft: SimulatorDraft,
  ) => Promise<SimulatorPreview>;
  analyze: (
    snapshot: SimulatorSnapshot,
    draft: SimulatorDraft,
    signal: AbortSignal,
    onFrame: (frame: AdvisorFrame<"analyzeStream">) => void,
  ) => Promise<void>;
};
export const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createLiveSimulator(bridge: AdvisorBridge): SimulatorApi {
  function input(
    snapshot: SimulatorSnapshot,
    draft: SimulatorDraft,
  ): GpaSimulationRequest {
    return {
      snapshotRef: snapshot.snapshotId,
      assumptions: snapshot.courses
        .filter((course) => course.status === "PENDING")
        .map((course) => {
          const grade = course.allowedGrades.find(
            ({ code }) => code === draft[course.courseAttemptId],
          );
          if (course.enrollmentId === undefined || grade?.points == null)
            throw Error("Giả định điểm không hợp lệ.");
          return { enrollmentId: course.enrollmentId, grade4: grade.points };
        }),
    };
  }
  return {
    live: true,
    async getSnapshot() {
      const snapshot = await bridge.request("snapshot", undefined);
      const options = snapshot.gradeOptions.map(({ grade4, letters }) => ({
        code: letters.join("/"),
        points: grade4,
      }));
      return {
        snapshotId: snapshot.snapshotRef,
        semesterName: snapshot.semester.semesterName,
        termGoal: snapshot.semesterTargetGpa,
        graduationGoal: snapshot.graduationTargetGpa,
        courses: snapshot.courses.map((row) => ({
          courseAttemptId: String(row.enrollmentId),
          enrollmentId: row.enrollmentId,
          name: `${row.subjectCode} · ${row.subjectName}`,
          credits: row.credits,
          status: row.canAdjustGrade ? "PENDING" : "PUBLISHED",
          actualGrade: row.actualGradeLetter ?? "—",
          defaultGrade: options.find(
            ({ points }) => points === snapshot.defaultGrade4,
          )?.code,
          allowedGrades: row.canAdjustGrade
            ? options
            : [
                {
                  code: row.actualGradeLetter ?? "—",
                  points: row.actualGrade4,
                },
              ],
        })),
      };
    },
    preview: (snapshot, draft) =>
      bridge.request("preview", input(snapshot, draft)),
    async analyze(snapshot, draft, signal, onFrame) {
      signal.throwIfAborted();
      const analysis = bridge.start("analyzeStream", input(snapshot, draft), onFrame);
      signal.addEventListener("abort", analysis.abort, { once: true });
      try {
        await analysis.promise;
      } finally {
        signal.removeEventListener("abort", analysis.abort);
      }
    },
  };
}

export function createDemoSimulator(): SimulatorApi {
  const snapshotId = "demo-2026-1-v3";
  // Extended simulator-only mock for testing a 10-course semester; chat demo remains unchanged.
  const semesterCourses = [
    ...courses,
    "Operating Systems",
    "Web Development",
    "Information Security",
    "IT Project Management",
  ];
  const published: Record<number, string> = { 2: "C+", 6: "B" };
  const gradeOptions = [
    ...letters
      .filter((code) => code !== "A")
      .map((code) => ({ code, points: vals[letters.indexOf(code)] })),
    { code: "A", points: 3.8 },
    { code: "A+", points: 4 },
  ];
  const records = semesterCourses.map<SimulatorCourse>((name, i) => ({
    courseAttemptId: "attempt-" + (i + 1),
    name,
    credits: 3,
    status: published[i] ? "PUBLISHED" : "PENDING",
    actualGrade: published[i] || null,
    allowedGrades: gradeOptions,
  }));
  const load = () => ({
    snapshotId,
    courses: structuredClone(records),
    ...readProfileGoals(),
    priorGpaCredits: 60,
    priorQualityPoints: 162,
    plannedCredits: 120,
  });
  function validateAndCalculate(
    snapshot: SimulatorSnapshot,
    draft: SimulatorDraft,
  ): DemoSimulatorPreview {
    const snap = load();
    if (snapshot.snapshotId !== snap.snapshotId)
      throw Error("Dữ liệu học vụ đã thay đổi. Hãy mở lại popup.");
    const pending = snap.courses.filter((c) => c.status === "PENDING");
    if (
      Object.keys(draft).length !== pending.length ||
      pending.some((course) => !Object.hasOwn(draft, course.courseAttemptId))
    ) {
      throw Error("Thiếu hoặc thừa giả định điểm.");
    }
    let termPoints = 0,
      termCredits = 0;
    const resolved = snap.courses.map((c) => {
      const code =
          c.status === "PUBLISHED" ? c.actualGrade : draft[c.courseAttemptId],
        g = c.allowedGrades.find((g) => g.code === code);
      if (!g || g.points == null) throw Error("Mức điểm không hợp lệ.");
      termPoints += g.points * c.credits;
      termCredits += c.credits;
      return { ...c, gradeCode: g.code, points: g.points };
    });
    // Demo only: all attempts are distinct, GPA-bearing courses, no retakes.
    const cumulativeCredits = snap.priorGpaCredits + termCredits,
      cumulativePoints = snap.priorQualityPoints + termPoints,
      remainingCredits = snap.plannedCredits - cumulativeCredits;
    const term = termPoints / termCredits,
      cum = cumulativePoints / cumulativeCredits,
      remain =
        (snap.graduationGoal * snap.plannedCredits - cumulativePoints) /
        remainingCredits;
    return {
      snapshotId,
      termGpa: fmt(term),
      cumulativeGpa: fmt(cum),
      requiredRemainingGpa: fmt(Math.max(0, ceil(remain))),
      remainingCredits,
      termGoal: fmt(snap.termGoal),
      graduationGoal: fmt(snap.graduationGoal),
      meetsTermGoal: term + 1e-9 >= snap.termGoal,
      termGap: fmt(Math.max(0, snap.termGoal - term)),
      remainingFeasible: remain <= 4 + 1e-9,
      resolved,
    };
  }
  return {
    live: false,
    // GET /what-if/snapshot
    async getSnapshot() {
      await delay(180);
      return load();
    },
    // POST /what-if/preview — deterministic, no LLM
    async preview(snapshot, draft) {
      await delay(230);
      return validateAndCalculate(snapshot, draft);
    },
    // Mô phỏng nhận xét với cùng giao diện nhận đoạn văn bản như chế độ API.
    async analyze(snapshot, draft, signal, onFrame) {
      await delay(350);
      const verified = validateAndCalculate(snapshot, draft);
      await delay(650);
      const weak = verified.resolved
        .filter((c) => c.status === "PENDING")
        .sort((a, b) => a.points - b.points)[0];
      const spring = verified.resolved[0];
      const sentences = [
        `Với bộ điểm bạn vừa chọn, GPA kỳ dự kiến là ${verified.termGpa} và GPA tích lũy là ${verified.cumulativeGpa}. `,
        verified.meetsTermGoal
          ? `Bạn đã đạt mục tiêu kỳ ${verified.termGoal} trong giả định. `
          : `Bạn còn thiếu ${verified.termGap} GPA so với mục tiêu ${verified.termGoal}. `,
      ];
      if (!verified.meetsTermGoal && weak && weak.points < 4)
        sentences.push(`Hãy cân nhắc cải thiện ${weak.name} (${weak.gradeCode}). `);
      if (spring.gradeCode === "F")
        sentences.push("Spring Boot có điểm F; cần kiểm tra ảnh hưởng tới Microservices. ");
      sentences.push(
        verified.remainingFeasible
          ? `Để hướng tới GPA tốt nghiệp ${verified.graduationGoal}, ${verified.remainingCredits} TC tiếp theo cần trung bình ít nhất ${verified.requiredRemainingGpa}.`
          : `Mục tiêu tốt nghiệp ${verified.graduationGoal} vượt khả năng của kế hoạch mẫu nếu không có thay đổi khác.`,
      );
      for (const text of sentences) {
        await delay(140);
        signal.throwIfAborted();
        onFrame({ event: "simulation.delta", data: { text } });
      }
    },
  };
}
