import type {
  AcademicProgressResponse,
  AdvisorAcademicProfileResponse,
  AdvisorMessagePayloadResponse,
  ChatResponse,
  CitationResponse,
  GpaGoalResponse,
  GraduationGoalResponse,
  MinimumExamScoreResponse,
  PrerequisiteDependencyImpactResponse,
  PrerequisiteImpactResponse,
  PrerequisiteSubjectReferenceResponse,
} from "../../../../docs/fe-api-contract";

import { esc, ico, renderStatusBadge, requireElement } from "./dom";
import { formatDate } from "../../../utils/formatDate";

import { formatAdvisorScore } from "./feedback";

import { createAdvisorStreamingDots, renderAdvisorText } from "./response";
import { revealAdvisorResults } from "./reveal";
import { advisorResultLink } from "./result-details";

export type AdvisorAnswer = {
  content: string;
  payload?: Partial<AdvisorMessagePayloadResponse> | null;
  citations?: ChatResponse["citations"];
};

const subject = (
  value:
    | { subjectCode: string | null; subjectName: string | null }
    | null
    | undefined,
) =>
  value
    ? [value.subjectCode, value.subjectName].filter(Boolean).join(" · ")
    : "";
const label = {
  SATISFIED: "Đáp ứng",
  BLOCKED: "Bị chặn",
  INSUFFICIENT_DATA: "Thiếu dữ liệu",
};
const comparison = {
  EXACT: "đúng",
  AT_MOST: "tối đa",
  AT_LEAST: "ít nhất",
  REMOVE: "bỏ điều kiện",
  UNSPECIFIED: "chưa rõ",
};

function table(headers: string[], rows: (string | number | null)[][]) {
  if (!rows.length) return "";
  return `<div class="live-advisor-table" data-advisor-reveal><table><thead><tr>${headers.map((item) => `<th scope="col">${esc(item)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((row) => `<tr data-advisor-reveal>${row.map((item) => `<td>${esc(item)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function card(title: string, content: string) {
  return `<section class="live-advisor-card"><h3 data-advisor-reveal>${esc(title)}</h3>${content}</section>`;
}

function resultCard(title: string, icon: string, content: string, badge = "") {
  return `<section class="result live-advisor-result">
    <div class="result-head" data-advisor-reveal>${ico(icon)} ${esc(title)}${badge ? '<span class="spacer"></span>' + badge : ""}</div>
    ${content}</section>`;
}

function metrics(items: [string, string | number][]) {
  return `<div class="result-kpis" data-advisor-reveal>${items
    .map(
      ([title, value]) => `
    <div data-advisor-reveal><small>${esc(title)}</small><strong>${esc(value)}</strong></div>`,
    )
    .join("")}</div>`;
}

function resultLinks(...items: string[]) {
  const links = items.join("");
  return links ? `<div class="advisor-result-links" data-advisor-reveal>${links}</div>` : "";
}

type PrerequisiteTreeNode = {
  subject: PrerequisiteSubjectReferenceResponse;
  children: Map<number, PrerequisiteTreeNode>;
  impact?: {
    relationship: "Trực tiếp" | "Gián tiếp";
    status: PrerequisiteDependencyImpactResponse["status"];
  };
};

function prerequisiteImpactTree(
  course: PrerequisiteImpactResponse["courses"][number],
  directImpacts: PrerequisiteDependencyImpactResponse[],
  indirectImpacts: PrerequisiteDependencyImpactResponse[],
) {
  const roots = new Map<number, PrerequisiteTreeNode>();
  let maximumDepth = 0;
  for (const [relationship, impacts] of [
    ["Trực tiếp", directImpacts],
    ["Gián tiếp", indirectImpacts],
  ] as const) {
    for (const impact of impacts) {
      // Chỉ gộp những môn cùng nhánh. Một môn có thể xuất hiện ở nhiều đường khác nhau.
      const path = impact.path?.length ? impact.path
        : relationship === "Trực tiếp" ? [course.subject, impact.subject] : [impact.subject];
      let siblings = roots;
      for (const [index, courseReference] of path.entries()) {
        let node = siblings.get(courseReference.subjectId);
        if (!node) {
          node = { subject: courseReference, children: new Map() };
          siblings.set(courseReference.subjectId, node);
        }
        if (index === path.length - 1) node.impact = { relationship, status: impact.status };
        siblings = node.children;
      }
      maximumDepth = Math.max(maximumDepth, path.length - 1);
    }
  }
  return { roots, maximumDepth };
}

function renderPrerequisiteTree(nodes: Map<number, PrerequisiteTreeNode>): string {
  return `<ul>${Array.from(nodes.values(), ({ subject: course, children, impact }) => `<li>
    <div class="advisor-impact-node">
      <span class="advisor-impact-subject">
        <strong>${esc(course.subjectName || course.subjectCode || "Học phần")}</strong>
        ${course.subjectName && course.subjectCode ? `<small class="advisor-impact-code">${esc(course.subjectCode)}</small>` : ""}
      </span>
      ${impact ? `<span class="advisor-impact-status"><small>${impact.relationship}</small>${renderStatusBadge(
        label[impact.status], impact.status === "SATISFIED" ? "success" : "warning",
      )}</span>` : ""}
    </div>
    ${children.size ? renderPrerequisiteTree(children) : ""}
  </li>`).join("")}</ul>`;
}

function goalStatus(goal: GpaGoalResponse) {
  if (goal.preview?.meetsSemesterTarget === true) return "Đạt mục tiêu kỳ";
  if (goal.preview?.meetsSemesterTarget === false)
    return "Chưa đạt mục tiêu kỳ";
  return (
    {
      TARGET_NOT_SET: "Chưa đặt mục tiêu kỳ",
      NO_COURSES: "Chưa có học phần",
      INFEASIBLE: "Không thể đạt theo điều kiện",
      SEARCH_LIMIT_REACHED: "Chưa tìm được phương án",
      NEEDS_CLARIFICATION: "Cần xác nhận điều kiện",
      SOLVED: "",
    }[goal.status] ?? ""
  );
}

export function goalBadge(goal: GpaGoalResponse) {
  const status = goalStatus(goal);
  return status
    ? renderStatusBadge(status, goal.preview?.meetsSemesterTarget === true ? "success" : "warning")
    : "";
}

function gpaCard(goal: GpaGoalResponse, explanation: string) {
  const { preview, snapshot } = goal;
  const courses = preview?.courses ?? [];
  const grades = courses.length
    ? `<div class="live-advisor-table" data-advisor-reveal><table>
    <thead><tr><th scope="col">Học phần</th><th scope="col">TC</th><th scope="col">Điểm chữ</th><th scope="col">Hệ 4</th></tr></thead>
    <tbody>${courses
      .map(
        (row) => `<tr data-advisor-reveal>
      <td>${esc([row.subjectCode, row.subjectName].filter(Boolean).join(" · "))}
        <small class="muted live-grade-origin">${row.hasPublishedGrade ? "Đã công bố" : "Giả định"}</small>
      </td><td>${esc(row.credits)}</td>
      <td><span class="grade${row.grade4 === 0 ? " bad" : row.grade4 >= 3.5 ? " good" : ""}">${esc(row.gradeLetters?.join("/") || "—")}</span></td>
      <td>${formatAdvisorScore(row.grade4)}</td></tr>`,
      )
      .join("")}</tbody></table></div>`
    : "";
  const kpis = preview
    ? metrics([
        ["GPA học kỳ", formatAdvisorScore(preview.semesterGpa)],
        ["GPA tích lũy cuối kỳ", formatAdvisorScore(preview.cumulativeGpa)],
        ["Mục tiêu học kỳ", formatAdvisorScore(preview.semesterTargetGpa)],
      ])
    : "";
  const restrictions = table(
    ["Điều kiện", "Mức điểm", "Trạng thái"],
    [
      [goal.conditions, "Đã áp dụng"] as const,
      [goal.pendingConditions, "Cần xác nhận"] as const,
    ].flatMap(([items, status]) =>
      (items ?? []).map((item) => [
        item.courseReference ||
          snapshot?.courses?.find(
            (row) => row.enrollmentId === item.enrollmentId,
          )?.subjectCode ||
          "Học phần",
        [comparison[item.comparison], item.gradeLetter]
          .filter(Boolean)
          .join(" "),
        status,
      ]),
    ),
  );
  const upper =
    goal.maximumPossibleSemesterGpa == null
      ? ""
      : `<p>GPA kỳ tối đa theo điều kiện: ${formatAdvisorScore(goal.maximumPossibleSemesterGpa)}</p>`;
  const notes = [
    goal.optimal === false &&
      preview &&
      "Đã tìm được phương án đáp ứng, chưa chứng minh tối ưu.",
  ].filter(Boolean);
  return (
    resultCard(
      "Kịch bản học tập",
      "book",
      `
    ${snapshot?.semester?.semesterName ? `<p class="live-result-context muted" data-advisor-reveal>${esc(snapshot.semester.semesterName)}</p>` : ""}
    ${!preview && goal.message ? `<p class="live-result-context" data-advisor-reveal>${esc(goal.message)}</p>` : ""}
    ${kpis}
    ${resultLinks(
      advisorResultLink(`Phương án điểm · ${courses.length} học phần`, grades),
      advisorResultLink("Điều kiện và phạm vi tính", restrictions + upper + notes.map((note) => `<p>${esc(note)}</p>`).join("")),
      explanation,
    )}
  `,
      goalBadge(goal),
    ) +
    `<div class="actions">
    ${goal.status === "TARGET_NOT_SET" ? `<button type="button" class="btn" data-act="openStudentProfile">Đặt mục tiêu học kỳ</button>` : ""}
    ${preview ? `<button type="button" class="btn" data-draft="Hãy tính lại phương án GPA kỳ này với điều kiện sau: ">${ico("target")} Đổi điều kiện</button>` : ""}
    <button type="button" class="btn" data-act="edit">${ico("sliders")} Mở What-If</button>
  </div>`
  );
}

function prerequisiteCard(result: PrerequisiteImpactResponse) {
  const courses = (result.courses ?? []).map((row, index) => {
    const directImpacts = row.directImpacts ?? [];
    const indirectImpacts = row.indirectImpacts ?? [];
    const currentResult = row.hasPassingResult
      ? renderStatusBadge("Đã đạt", "success")
      : row.hasPublishedGrade ? renderStatusBadge("Chưa đạt", "warning") : "";
    const inputs = (row.prerequisites ?? []).map(({ subject: course, passedBeforeSemester }) =>
      `<li><span>${esc(subject(course))}</span><small>${passedBeforeSemester === true ? "Đã đạt" : passedBeforeSemester === false ? "Chưa đạt" : "Chưa đủ dữ liệu"}</small></li>`).join("");
    const inputStatus = renderStatusBadge(
      label[row.prerequisiteStatus], row.prerequisiteStatus === "SATISFIED" ? "success" : "warning",
    );
    let impactContent = "<p>Đã có kết quả đạt; không áp dụng giả định trượt.</p>";
    if (row.failureAssumptionApplicable) {
      const { roots, maximumDepth } = prerequisiteImpactTree(row, directImpacts, indirectImpacts);
      impactContent = `<div class="advisor-impact-heading">
        <strong>Nếu không đạt học phần này</strong>
        ${roots.size ? `<span>${directImpacts.length} trực tiếp · ${indirectImpacts.length} gián tiếp</span>` : ""}
      </div>
      ${roots.size ? `<div class="advisor-impact-tree" style="--advisor-tree-depth: ${maximumDepth}">${renderPrerequisiteTree(roots)}</div>`
        : "<p>Không ghi nhận học phần bị ảnh hưởng.</p>"}`;
    }
    const isExpanded = index === 0;
    const panelId = `advisor-course-panel-${index}`;
    return `<section class="advisor-course-branch">
      <button type="button" class="advisor-course-toggle" aria-expanded="${isExpanded}" aria-controls="${panelId}">
        <span class="advisor-impact-subject">
          <strong>${esc(row.subject.subjectName || row.subject.subjectCode || "Học phần")}</strong>
          ${row.subject.subjectName && row.subject.subjectCode ? `<small class="advisor-impact-code">${esc(row.subject.subjectCode)}</small>` : ""}
        </span>
        ${currentResult}
      </button>
      <div class="advisor-course-panel" id="${panelId}"${isExpanded ? "" : " inert"}>
        <div class="advisor-course-panel-content">
          <div class="advisor-course-body">
            <div class="advisor-course-input-heading"><strong>Điều kiện đầu vào</strong>${inputStatus}</div>
            ${inputs ? `<ul class="advisor-inputs">${inputs}</ul>` : '<p class="muted">Không có điều kiện đầu vào được ghi nhận.</p>'}
            ${impactContent}
          </div>
        </div>
      </div>
    </section>`;
  });
  return resultCard(
    "Phân tích tiên quyết",
    "network",
    `<div class="result-body" data-advisor-reveal><p data-advisor-reveal>${esc(result.message)}</p>
    ${result.scopeNotice ? `<p class="muted" data-advisor-reveal>${esc(result.scopeNotice)}</p>` : ""}
    ${courses.length ? resultLinks(advisorResultLink(
      `Chi tiết tiên quyết · ${courses.length} học phần`,
      `<div class="advisor-course-map">${courses.join("")}</div>`,
    )) : ""}
    </div>`,
  );
}

function examScoreDetails(exam: MinimumExamScoreResponse) {
  const safeScore = exam.minimumExamScoreTwoDecimals;
  const achievedScore = exam.achievedCourseScore10;
  const grade = (letter: string | null) => letter ? `<span class="advisor-detail-badge">${esc(letter)}</span>` : "";
  const solved = exam.minimumExamScore != null;
  const summary = solved
    ? `<div class="advisor-exam-primary">
        <span>${safeScore != null ? "Điểm thi KTHP cần đạt" : "Điểm thi tối thiểu"}</span>
        <strong>${formatAdvisorScore(safeScore ?? exam.minimumExamScore)}</strong>
      </div>
      ${achievedScore != null ? `<div class="advisor-exam-outcome">
        <span>${safeScore == null || safeScore === exam.minimumExamScore
          ? "Tổng kết dự kiến" : `Tổng kết khi thi ${formatAdvisorScore(exam.minimumExamScore)}`}</span>
        <strong>${formatAdvisorScore(achievedScore)}</strong>${grade(exam.achievedGradeLetter)}
      </div>` : ""}`
    : exam.status === "UNREACHABLE" && exam.maximumCourseScore10 != null
      ? `<div class="advisor-exam-outcome">
          <span>Tổng kết cao nhất khi thi 10</span>
          <strong>${formatAdvisorScore(exam.maximumCourseScore10)}</strong>${grade(exam.maximumGradeLetter)}
        </div>`
      : "";
  return `<div class="advisor-exam-detail-panel">
    ${summary}
    <dl class="advisor-exam-inputs">
      <div><dt>TP1</dt><dd>${formatAdvisorScore(exam.componentScore1)}</dd></div>
      <div><dt>TP2</dt><dd>${formatAdvisorScore(exam.componentScore2)}</dd></div>
    </dl>
  </div>`;
}

function examCard(exam: MinimumExamScoreResponse) {
  const { gradeThresholds } = exam;
  if (Array.isArray(gradeThresholds) && gradeThresholds.length) {
    const rows = [...gradeThresholds]
      .sort((first, second) => second.targetMinimumScore10 - first.targetMinimumScore10)
      .map((threshold) => [
        threshold.targetGradeLetter,
        formatAdvisorScore(threshold.targetMinimumScore10),
        threshold.reachable
          ? formatAdvisorScore(threshold.minimumExamScore)
          : "Chưa thể đạt kể cả khi thi 10",
        threshold.reachable ? formatAdvisorScore(threshold.minimumExamScoreTwoDecimals) : "—",
      ]);
    return resultCard(
      "Điểm thi tối thiểu theo từng mức điểm chữ",
      "calc",
      `<div class="result-body" data-advisor-reveal>
        ${metrics([
          ["TP1", formatAdvisorScore(exam.componentScore1)],
          ["TP2", formatAdvisorScore(exam.componentScore2)],
          ["Điểm quá trình", formatAdvisorScore(exam.processScore)],
        ])}
        ${table(["Điểm chữ", "Ngưỡng hệ 10", "Điểm thi tối thiểu", "Nếu nhập 2 chữ số thập phân"], rows)}
      </div>`,
    );
  }

  const courseResult = (score: number | null, letter: string | null) =>
    [formatAdvisorScore(score), letter].filter(Boolean).join(" · ");
  const solved = exam.minimumExamScore != null;
  const summary = solved || exam.maximumCourseScore10 != null
    ? `<div class="advisor-score-flow" data-advisor-reveal aria-label="Quá trình, kết quả và mục tiêu">
        <div><small>Quá trình</small><strong>${formatAdvisorScore(exam.processScore)}</strong></div>
        <span class="advisor-score-connector" aria-hidden="true"></span>
        ${solved
          ? `<div><small>Thi tối thiểu</small><strong>${formatAdvisorScore(exam.minimumExamScore)}</strong></div>`
          : `<div><small>Tổng kết cao nhất khi thi 10</small><strong>${esc(courseResult(exam.maximumCourseScore10, exam.maximumGradeLetter))}</strong></div>`}
        <span class="advisor-score-connector" aria-hidden="true"></span>
        <div><small>Mục tiêu</small><strong>${esc(exam.targetGradeLetter ?? "—")}</strong><small>≥ ${formatAdvisorScore(exam.targetMinimumScore10)} hệ 10</small></div>
      </div>`
    : "";
  return resultCard(
    "Điểm thi tối thiểu",
    "calc",
    `<div class="result-body" data-advisor-reveal>
      ${exam.subjectName ? `<p data-advisor-reveal><strong>${esc(exam.subjectName)}</strong></p>` : ""}
      <p data-advisor-reveal>${esc(exam.message)}</p>
      ${summary}
      <div class="advisor-exam-details" data-advisor-reveal>
        ${advisorResultLink("Chi tiết điểm", examScoreDetails(exam), "Chi tiết điểm và cách nhập")}
      </div>
      </div>`,
  );
}

function profileCard(profile: AdvisorAcademicProfileResponse) {
  return card(
    "Hồ sơ học vụ",
    metrics([
      ["GPA kỳ", formatAdvisorScore(profile.currentSemesterGpa)],
      ["GPA tích lũy", formatAdvisorScore(profile.cumulativeGpa)],
      ["Tín chỉ tích lũy", profile.accumulatedCredits ?? "—"],
      ["Mục tiêu kỳ", formatAdvisorScore(profile.semesterTargetGpa)],
    ]),
  );
}

function academicProgressCard(progress: AcademicProgressResponse) {
  const change = progress.completedSemesterGpaChange;
  const semesters = (progress.semesters ?? []).map((row) =>
    `<div class="advisor-timeline-item" data-advisor-reveal>
      <span class="advisor-timeline-dot" aria-hidden="true"></span>
      <div><strong>${esc(row.semesterName || formatDate(row.startDate))}</strong>
        <small>${!row.ended ? "Đang học" : row.resultsComplete ? "Đã đủ điểm" : "Còn thiếu điểm"}
          · ${esc(row.gradedCourseCount)}/${esc(row.courseCount)} môn có điểm · ${esc(row.gradedCredits)}/${esc(row.registeredCredits)} TC</small></div>
      <span class="advisor-timeline-gpa">${formatAdvisorScore(row.semesterGpa)}<small>GPA kỳ</small></span>
    </div>`);
  const failed = table(
    ["Học phần", "Tín chỉ"],
    (progress.latestFailedCourses ?? []).map((row) => [
      subject(row),
      row.credits,
    ]),
  );
  return resultCard(
    "Diễn biến học tập",
    "book",
    `
    ${metrics([
      ["GPA tích lũy", formatAdvisorScore(progress.cumulativeGpa)],
      [
        "Tín chỉ tích lũy",
        `${progress.accumulatedCredits ?? "—"} / ${progress.requiredGraduationCredits ?? "—"}`,
      ],
      [
        "Thay đổi GPA giữa hai kỳ đã đủ điểm",
        `${(change ?? 0) > 0 ? "+" : ""}${formatAdvisorScore(change)}`,
      ],
    ])}
    <div class="result-body" data-advisor-reveal>
      <p data-advisor-reveal>Tín chỉ còn thiếu so với ngưỡng tốt nghiệp: <strong>${esc(progress.creditsToRequirement ?? "—")}</strong>
        · Số môn có nhiều lượt học ghi nhận được: <strong>${esc(progress.observedRetakenSubjectCount ?? "—")}</strong></p>
      ${semesters.length ? "" : "<p data-advisor-reveal>Chưa có kết quả học kỳ trong phạm vi dữ liệu.</p>"}
      ${progress.scopeNotice ? `<p class="muted" data-advisor-reveal>${esc(progress.scopeNotice)}</p>` : ""}
      ${resultLinks(
        advisorResultLink(
          `Kết quả theo học kỳ · ${semesters.length} kỳ`,
          semesters.length ? `<div class="advisor-semester-timeline">${semesters.join("")}</div>` : "",
          "Kết quả theo học kỳ · Mới nhất trước",
        ),
        advisorResultLink(
          `Học phần chưa đạt${progress.historyComplete ? "" : " đã ghi nhận"}${progress.latestFailedCredits == null ? "" : ` · ${progress.latestFailedCredits} tín chỉ`}`,
          failed,
        ),
      )}
    </div>`,
    progress.historyComplete
      ? renderStatusBadge("Đủ lịch sử", "success")
      : renderStatusBadge("Lịch sử chưa đầy đủ", "warning"),
  );
}

function graduationGoalCard(goal: GraduationGoalResponse) {
  const statuses = {
    ANALYZED: "Đã phân tích",
    UNREACHABLE: "Chưa thể đạt theo kế hoạch",
    TARGET_NOT_SET: "Chưa đặt mục tiêu",
    NEEDS_CLARIFICATION: "Cần xác nhận môn tự chọn",
    DATA_INCOMPLETE: "Dữ liệu chưa đầy đủ",
  };
  const status = statuses[goal.status];
  const remainingCourses = goal.remainingCourses ?? [];
  const remaining = table(
    ["Học phần", "Nhóm", "Tín chỉ", "Lượt học"],
    remainingCourses.map((row) => [
      subject(row),
      row.subjectType === "ELECTIVE" ? "Tự chọn" : "Bắt buộc",
      row.credits,
      row.replacedEnrollmentId != null
        ? `Học lại · thay điểm ${formatAdvisorScore(row.replacedGrade4)} hệ 4`
        : row.registeredEnrollmentId != null
          ? "Đã đăng ký"
          : "Dự kiến",
    ]),
  );
  const electives = table(
    ["Học phần tự chọn", "Tín chỉ"],
    (goal.availableElectiveCourses ?? []).map((row) => [
      subject(row),
      row.credits,
    ]),
  );
  const selected = goal.electiveCourseReferences ?? [];
  const pending = goal.pendingElectiveCourseReferences ?? [];

  return resultCard(
    "Phân tích mục tiêu tốt nghiệp",
    "target",
    `
    ${metrics([
      ["GPA mục tiêu", formatAdvisorScore(goal.targetGpa)],
      [
        "Trung bình hệ 4 cần đạt",
        formatAdvisorScore(goal.requiredAverageGrade4),
      ],
      ["GPA tối đa theo kế hoạch", formatAdvisorScore(goal.maximumPossibleGpa)],
    ])}
    <div class="result-body" data-advisor-reveal>
      ${goal.message ? `<p data-advisor-reveal>${esc(goal.message)}</p>` : ""}
      ${goal.remainingCredits == null ? "" : `<p>Tín chỉ trong kế hoạch còn lại: <strong>${esc(goal.remainingCredits)}</strong></p>`}
      ${selected.length ? `<p>Môn tự chọn đã đối chiếu: ${esc(selected.join(", "))}${goal.electiveSelectionConfirmed ? " · Đã xác nhận" : " · Chờ xác nhận"}</p>` : ""}
      ${pending.length ? `<p>Cần làm rõ lựa chọn: ${esc(pending.join(", "))}</p>` : ""}
      ${resultLinks(
        advisorResultLink(`Học phần còn lại trong kế hoạch · ${remainingCourses.length}`, remaining),
        advisorResultLink("Danh mục học phần tự chọn", electives),
      )}
      ${goal.status === "TARGET_NOT_SET" ? '<div class="actions"><button type="button" class="btn" data-act="openStudentProfile">Đặt GPA mục tiêu tốt nghiệp</button></div>' : ""}
    </div>`,
    status
      ? renderStatusBadge(status, goal.status === "ANALYZED" ? "success" : "warning")
      : "",
  );
}

export function advisorPayload(row: AdvisorAnswer) {
  const payload = row.payload;
  if (
    payload?.type === "eduhub.advisor.message" &&
    [1, 2, 3].includes(payload.schemaVersion ?? 0)
  )
    return payload;
}

function academicArtifacts(payload: AdvisorAnswer["payload"], gpaExplanation: string) {
  return payload
    ? [
        payload.gpaGoal && gpaCard(payload.gpaGoal, gpaExplanation),
        payload.prerequisiteImpact &&
          prerequisiteCard(payload.prerequisiteImpact),
        payload.examScore && examCard(payload.examScore),
        payload.academicProgress &&
          academicProgressCard(payload.academicProgress),
        payload.graduationGoal && graduationGoalCard(payload.graduationGoal),
        payload.academicProfile &&
          !payload.gpaGoal &&
          profileCard(payload.academicProfile),
      ]
        .filter(Boolean)
        .join("")
    : "";
}

const citationArticleHeading = /^Điều\s+(\d+[a-z]?)\s*[.):–—-]\s+\S/iu;
const citationDocumentReference = /^(?:Quyết định|Thông tư|Nghị định|Luật)\s+(?:số\s+)?\d/iu;

function citationDocumentHeading(line: string) {
  return /\p{L}/u.test(line) && line === line.toLocaleUpperCase("vi");
}

function citationStandaloneLine(line: string) {
  return /^(?:Điều|Chương|Mục|Phần)\s+\S/iu.test(line)
    || citationDocumentReference.test(line) || citationDocumentHeading(line);
}

function citationBlockStart(line: string) {
  return citationStandaloneLine(line) || /^(?:\d+[.)]|[a-zđ]\)|[-–—•])\s+/iu.test(line);
}

function cleanCitationLines(originalLines: string[], pageNumber: number | null) {
  const lines = [...originalLines];
  const pageLabel = `Trang ${pageNumber}`.toLocaleLowerCase("vi");
  const trimBlankEdges = () => {
    while (lines[0] === "") lines.shift();
    while (lines.at(-1) === "") lines.pop();
  };
  trimBlankEdges();
  if (pageNumber != null && lines.length > 1) {
    if (lines[0].toLocaleLowerCase("vi") === pageLabel) lines.shift();
    const firstLine = lines[0];
    const nextBlock = lines.find((line, index) => index > 0 && line) ?? "";
    // Số đứng riêng trước một tiêu đề có thể là số trang in, lệch một trang so với PDF.
    if (/^\d+$/u.test(firstLine) && lines[1] === "" && citationStandaloneLine(nextBlock)
      && (Number(firstLine) === pageNumber || Number(firstLine) === pageNumber - 1)) lines.shift();
    if (lines.at(-1)?.toLocaleLowerCase("vi") === pageLabel) lines.pop();
    trimBlankEdges();
  }
  const firstLine = lines[0] ?? "";
  const nextBlock = lines.find((line, index) => index > 0 && line) ?? "";
  // Chỉ gỡ phần đuôi của tiêu đề viết hoa khi ngay sau nó là dòng số hiệu văn bản.
  const clippedHeading = citationDocumentHeading(firstLine)
    && /^(?:\p{Lu}\p{M}*\s+)?CỦA\s+\p{Lu}/u.test(firstLine)
    && citationDocumentReference.test(nextBlock);
  const clippedSentence = /^\p{Ll}[\p{L}\p{M} ]{0,47}\.$/u.test(firstLine)
    && citationBlockStart(nextBlock);
  if (clippedHeading || clippedSentence) lines.shift();
  if (lines.length > 1 && /^(?:\d+[.)]|[a-zđ]\))$/iu.test(lines.at(-1) ?? "")) lines.pop();
  trimBlankEdges();

  const lastLine = lines.at(-1) ?? "";
  const endsWithArticleReference = citationDocumentReference.test(lastLine) && /·\s*Trang gốc\s+\d/iu.test(lastLine);
  let lastHeadingIndex = lines.length - 1;
  if (endsWithArticleReference) {
    lastHeadingIndex--;
    while (lines[lastHeadingIndex] === "") lastHeadingIndex--;
  }
  // Tiêu đề điều kế tiếp có thể còn sót ở cuối đoạn dù thân điều đã bị cắt.
  if (lastHeadingIndex > 0 && citationArticleHeading.test(lines[lastHeadingIndex])
    && lines.slice(0, lastHeadingIndex).some((line) => line && !citationStandaloneLine(line))) {
    lines.splice(lastHeadingIndex);
    trimBlankEdges();
  }
  return lines;
}

function focusCitationArticle(lines: string[], content: string, citation: CitationResponse, isOnlySource: boolean) {
  const answer = content.toLocaleLowerCase("vi");
  const title = citation.sourceTitle.trim().toLocaleLowerCase("vi");
  if (!isOnlySource && (!title || !answer.includes(title))) return null;
  const references = [...answer.matchAll(/(?<![\p{L}\p{N}])điều\s+(\d+[a-z]?)(?![\p{L}\p{N}])(\s*(?:[-–—]|đến|và|,)\s*\d+)?/gu)];
  const articleNumbers = new Set(references.map((match) => match[1]));
  if (articleNumbers.size !== 1 || references.some((match) => match[2])) return null;
  const headings = lines.flatMap((line, index) => {
    const article = line.match(citationArticleHeading)?.[1];
    return article ? [{ article: article.toLowerCase(), index }] : [];
  });
  const matchingHeadings = headings.filter(({ article }) => articleNumbers.has(article));
  if (matchingHeadings.length !== 1) return null;
  const start = matchingHeadings[0].index;
  let end = headings.find(({ index }) => index > start)?.index ?? lines.length;
  // Dòng tên văn bản ngay trước điều tiếp theo thuộc về điều đó.
  if (end < lines.length && end - 2 > start && citationDocumentHeading(lines[end - 2])
    && citationDocumentReference.test(lines[end - 1])) end -= 2;
  return end - start > 1 && (start > 0 || end < lines.length) ? lines.slice(start, end) : null;
}

function formatCitationExcerpt(lines: string[]) {
  const paragraphs: string[] = [];
  let previousLine = "";
  for (const line of lines) {
    if (!line && !previousLine) continue;
    if (!line || !previousLine || citationBlockStart(line) || citationStandaloneLine(previousLine)
      || /[.!?;:]$/u.test(previousLine)) {
      paragraphs.push(line);
    } else {
      paragraphs[paragraphs.length - 1] += ` ${line}`;
    }
    previousLine = line;
  }
  return paragraphs.join("\n").trim();
}

function citationSnippet(citation: CitationResponse, content: string, isOnlySource: boolean) {
  const original = citation.sourceAvailable ? citation.snippet?.trim() : "";
  if (!original) {
    return `<p class="advisor-source-excerpt">${citation.sourceAvailable
      ? "Nguồn này không có đoạn trích để hiển thị." : "Nguồn này không còn khả dụng."}</p>`;
  }
  const originalLines = original.split(/\r\n?|\n/u).map((line) => line.trim());
  const cleanedLines = cleanCitationLines(originalLines, citation.pageNumber);
  const focusedLines = focusCitationArticle(cleanedLines, content, citation, isOnlySource);
  const excerpt = formatCitationExcerpt(focusedLines ?? cleanedLines) || original;
  return `<p class="advisor-source-excerpt">${esc(excerpt)}</p>`;
}

function createCitationList(citations: CitationResponse[], content: string) {
  if (!citations.length) return;
  const list = document.createElement("div");
  list.className = "advisor-source-list";
  list.setAttribute("role", "group");
  list.setAttribute("aria-label", "Nguồn");
  list.innerHTML = `<span class="advisor-source-label">Nguồn:</span>
    ${citations.map((citation) =>
      advisorResultLink(citation.sourceTitle, citationSnippet(citation, content, citations.length === 1),
        citation.sourceTitle, citation.pageNumber),
    ).join("")}`;
  return list;
}

function appendSourceWarning(container: HTMLElement, sourceWarning?: string | null) {
  if (typeof sourceWarning !== "string" || !sourceWarning.trim()) return;
  const warning = document.createElement("p");
  warning.className = "advisor-source-warning";
  const emphasis = document.createElement("em");
  emphasis.textContent = sourceWarning;
  warning.append(emphasis);
  container.append(warning);
  return warning;
}

function readCitations(citations: unknown): CitationResponse[] | undefined {
  if (!Array.isArray(citations)) return;
  const areCitationsValid = citations.every((citation: unknown) => {
    if (!citation || typeof citation !== "object") return false;
    const fields = citation as Record<string, unknown>;
    return typeof fields.sourceTitle === "string" && fields.sourceTitle.trim().length > 0
      && typeof fields.sourceAvailable === "boolean"
      && (fields.referenceCode == null || typeof fields.referenceCode === "string")
      && (fields.snippet == null || typeof fields.snippet === "string")
      && (fields.pageNumber == null || Number.isInteger(fields.pageNumber))
      && (fields.sourceId == null || Number.isInteger(fields.sourceId))
      && (fields.chunkId == null || Number.isInteger(fields.chunkId));
  });
  if (areCitationsValid) return citations;
}

const MINIMUM_SOURCE_LOADING_MS = 3000;

export function createAdvisorSources(
  container: HTMLElement,
  onUpdate: () => void,
  onSettled: () => void,
) {
  let startedAt: number | undefined;
  let citations: CitationResponse[] | null | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let loading: HTMLElement | undefined;
  let loadingDots: HTMLElement | undefined;
  let loadingSkeleton: HTMLElement | undefined;
  let isSettled = false;
  let completed = false;
  let revealing = false;
  let renderResults: (() => HTMLElement) | undefined;
  let confirmedAnswer: AdvisorAnswer | undefined;
  let results: HTMLElement | undefined;
  let cancelReveal: (() => void) | undefined;

  function showLoadingIndicators(status: HTMLElement) {
    loadingDots = createAdvisorStreamingDots();
    loadingSkeleton = document.createElement("span");
    loadingSkeleton.className = "advisor-source-skeleton";
    loadingSkeleton.setAttribute("aria-hidden", "true");
    for (let index = 0; index < 2; index++) {
      const bar = document.createElement("span");
      bar.className = "advisor-skeleton-bar";
      loadingSkeleton.append(bar);
    }
    status.append(loadingDots, loadingSkeleton);
  }

  function stopLoading() {
    clearTimeout(timer);
    timer = undefined;
    loadingDots?.remove();
    loadingDots = undefined;
    loadingSkeleton?.remove();
    loadingSkeleton = undefined;
  }

  function settle() {
    if (isSettled) return;
    stopLoading();
    loading?.remove();
    container.setAttribute("aria-busy", "false");
    results?.setAttribute("aria-busy", "false");
    isSettled = true;
    onSettled();
  }

  function showSourcesIfReady() {
    // Both structured results and sources wait for the same gate, including SSE recovery.
    if (isSettled || revealing || !completed || startedAt === undefined || citations === undefined) return;
    const remainingMs = MINIMUM_SOURCE_LOADING_MS - (performance.now() - startedAt);
    if (remainingMs > 0) {
      timer ??= setTimeout(() => {
        timer = undefined;
        showSourcesIfReady();
      }, remainingMs);
      return;
    }

    revealing = true;
    loadingSkeleton?.remove();
    loadingSkeleton = undefined;
    results = renderResults?.();
    results?.setAttribute("aria-busy", "true");
    const roots = results ? Array.from(results.children) as HTMLElement[] : [];
    let sources: HTMLElement | undefined;
    if (citations === null) {
      const error = document.createElement("p");
      error.className = "advisor-stream-status";
      error.setAttribute("role", "status");
      error.textContent = "Không thể hiển thị nguồn tham chiếu.";
      sources = error;
    } else {
      sources = createCitationList(citations, confirmedAnswer?.content ?? "");
    }
    if (sources) {
      (results ?? container).append(sources);
      roots.push(sources);
    }
    const warning = appendSourceWarning(results ?? container, confirmedAnswer?.payload?.sourceWarning);
    if (warning) roots.push(warning);
    cancelReveal = revealAdvisorResults(roots, onUpdate, () => {
      settle();
      onUpdate();
    });
  }

  function beginVerification() {
    if (isSettled || startedAt !== undefined) return;
    loading = document.createElement("p");
    loading.className = "advisor-stream-status";
    loading.setAttribute("role", "status");
    loading.textContent = "Đang tổng hợp các nguồn thông tin";
    showLoadingIndicators(loading);
    container.append(loading);
    container.setAttribute("aria-busy", "true");
    startedAt = performance.now();
    onUpdate();
    showSourcesIfReady();
  }

  return {
    beginVerification,
    stopLoading,
    receive(componentCitations: unknown) {
      citations ??= readCitations(componentCitations);
      showSourcesIfReady();
    },
    complete(
      confirmedCitations: unknown,
      prepareResults?: () => HTMLElement,
      answer?: AdvisorAnswer,
    ) {
      citations = readCitations(confirmedCitations) ?? citations ?? null;
      completed = true;
      renderResults = prepareResults;
      confirmedAnswer = answer;
      // Phản hồi đã lưu xác nhận Ollama sinh xong nếu SSE ngắt hoặc không gửi agent.verifying.
      if (startedAt === undefined) beginVerification();
      else {
        // A stop request can race with an already-saved result; resume its presentation.
        if (loading && !loadingDots && !isSettled && !revealing)
          showLoadingIndicators(loading);
        showSourcesIfReady();
      }
      return citations ?? [];
    },
    cancel() {
      cancelReveal?.();
      renderResults = undefined;
      container.replaceChildren();
      settle();
    },
  };
}

export function finish(
  node: HTMLElement,
  row: AdvisorAnswer,
  { streamedText }: { streamedText?: string } = {},
) {
  const payload = advisorPayload(row);
  const extras = requireElement(node, ".extras");
  const isLiveAnswer = streamedText !== undefined;
  const savedDisplayText = isLiveAnswer ? null : payload?.displayText;
  const gpaExplanation = payload?.gpaGoal && row.content && row.content !== streamedText
    ? advisorResultLink(
      "Xem giải thích đầy đủ",
      `<div class="prose" data-advisor-result-prose>${esc(row.content)}</div>`,
      "Giải thích đầy đủ",
    ) : "";
  extras.innerHTML = academicArtifacts(payload, gpaExplanation);
  if (savedDisplayText != null) {
    renderAdvisorText(requireElement(node, ".prose"), savedDisplayText);
  } else if (payload?.gpaGoal) {
    if (!isLiveAnswer) requireElement(node, ".prose").hidden = true;
  } else if (!isLiveAnswer) {
    renderAdvisorText(requireElement(node, ".prose"), row.content);
  }
  const copyText = streamedText ?? savedDisplayText ?? row.content;
  if (copyText)
    extras.insertAdjacentHTML(
      "beforeend",
      `<div class="msg-actions"><button type="button" data-copy="${esc(copyText)}" title="Sao chép câu trả lời" aria-label="Sao chép câu trả lời">${ico("copy")}</button></div>`,
    );
  if (!isLiveAnswer) {
    const sources = createCitationList(row.citations ?? [], row.content);
    if (sources) extras.append(sources);
    appendSourceWarning(extras, payload?.sourceWarning);
  }
}
