import {accountRole} from "../src/config/navigation";
import assert from "node:assert/strict";
import "./registration";
import {
  createStudent,
  updateStudent,
  registerModule,
  updateProcessScore,
  changePasswordDemo,
  chatReply,
  loginDemo,
} from "../src/services/mock/dtoService";
import {
  semesterResponse,
  studentResponses,
} from "../src/data/mock/dtoFixtures";
import {
  studentImportForm,
  scoreImportForm,
} from "../src/services/api/uploads";
import { apiRequest, apiDownload, apiSpreadsheet, ApiError } from "../src/services/api/httpClient";
const created = createStudent(
  {
    fullName: "Sinh viên kiểm thử",
    majorId: 1,
    cohortId: 1,
    administrativeClassId: 1,
  },
  studentResponses,
);
assert.equal(typeof created.id, "number");
assert.notEqual(String(created.id), created.studentCode);
assert.equal(created.activityStatus, "STUDYING");
assert.throws(() =>
  createStudent(
    { fullName: "Test", majorId: 1, cohortId: 2, administrativeClassId: 1 },
    studentResponses,
  ),
);
assert.equal(updateStudent(created, { targetGpa: 3.5 }).targetGpa, 3.5);
assert.equal(
  registerModule({ moduleClassId: 10 }).data?.enrollment.moduleClassCode,
  "INT1401.1",
);
assert.equal(
  updateProcessScore({
    enrollmentId: 1001,
    componentScore1: null,
    componentScore2: 0,
  }).data?.componentScore1,
  null,
);
assert.equal(
  updateProcessScore({
    enrollmentId: 1001,
    componentScore1: null,
    componentScore2: 0,
  }).data?.componentScore2,
  0,
);
assert.throws(() =>
  updateProcessScore({ enrollmentId: 1001, componentScore1: 11 }),
);
assert.throws(() =>
  changePasswordDemo({ newPassword: "123", confirmPassword: "123" }),
);
assert.throws(() => chatReply({ message: "a".repeat(2001) }, ""));
assert.equal(
  loginDemo({ username: "CT080101", password: "demo123" }).data?.user.username,
  "CT080101",
);
const file = new File(["excel"], "students.xlsx");
const form = studentImportForm({ majorId: 1, cohortId: 2, file });
assert.equal(form.get("majorId"), "1");
assert.equal(form.get("file"), file);
assert.equal(
  scoreImportForm({ moduleClassId: 10, file }).get("moduleClassId"),
  "10",
);
globalThis.fetch = async (_url, init) => {
  assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer token");
  return new Response(
    JSON.stringify({
      success: true,
      data: { id: 1 },
      timestamp: "2026-11-01T00:00:00",
    }),
    { status: 200 },
  );
};
assert.deepEqual(await apiRequest("/confirmed-path", {}, "token"), { id: 1 });
globalThis.fetch = async () =>
  new Response(
    JSON.stringify({
      success: false,
      code: 1001,
      message: "Validation",
      errors: [{ field: "fullName", message: "required" }],
    }),
    { status: 400 },
  );
await assert.rejects(
  apiRequest("/confirmed-path"),
  (e: unknown) =>
    e instanceof ApiError &&
    e.code === 1001 &&
    e.errors[0].field === "fullName",
);
globalThis.fetch = async () => Response.json(null, {status: 401});
await assert.rejects(apiRequest("/confirmed-path"), (e: unknown) => e instanceof ApiError && e.status === 401);
globalThis.fetch = async () => Response.json({success: false, message: "Validation", errors: [null, {field:"email", message:"Sai email"}]}, {status:400});
await assert.rejects(apiRequest("/confirmed-path"), (e: unknown) => e instanceof ApiError && e.errors.length === 1 && e.errors[0].field === "email");
globalThis.fetch = async () => new Response(null, { status: 204 });
assert.equal(await apiRequest("/confirmed-path"), undefined);
globalThis.fetch = async () => new Response("Not JSON", { status: 502 });
await assert.rejects(apiRequest("/confirmed-path"), ApiError);
console.log(
  "Contract behavior tests passed: IDs, request validation, null/zero scores, multipart, login, HTTP envelopes/errors/204.",
);

import {
  ADVISOR_NOTICE_DURATION_MS,
  notificationDuration,
  updateNotifications,
  visibleNotifications,
  type Notification,
} from "../src/utils/notifications";
assert.equal(notificationDuration("success"), 2000);
assert.equal(notificationDuration("info"), 2000);
assert.equal(notificationDuration("error"), 2000);
assert.equal(notificationDuration("loading"), null);
assert.equal(notificationDuration("warning"), 2000);
for (const tone of ["success", "info", "error", "warning"] as const) {
  assert.equal(notificationDuration(tone, ADVISOR_NOTICE_DURATION_MS), 1000);
}
assert.equal(notificationDuration("loading", ADVISOR_NOTICE_DURATION_MS), null);

const pendingNotice: Notification = { id: "1", message: "Đang lưu", tone: "loading" };
const completedNotice: Notification = { id: "1", message: "Đã lưu", tone: "success" };
const updatedQueue = updateNotifications([pendingNotice], { notice: completedNotice });
assert.deepEqual(updatedQueue, [completedNotice]);
assert.strictEqual(updateNotifications(updatedQueue, { notice: { ...completedNotice, message: "Đi muộn" } }), updatedQueue);
const distinctScopes: Notification[] = [
  { id: "1", message: "Chưa tải được", tone: "error", key: "scoreRoster:class1" },
  { id: "2", message: "Chưa tải được", tone: "error", key: "scoreRoster:class2" },
];
let queue = updateNotifications([], { notice: distinctScopes[0] });
queue = updateNotifications(queue, { notice: distinctScopes[1] });
assert.strictEqual(updateNotifications(queue, { notice: { ...distinctScopes[0], id: "3" } }), queue);
assert.equal(queue.length, 2);
const shortNotice = { ...distinctScopes[0], durationMs: ADVISOR_NOTICE_DURATION_MS };
assert.deepEqual(updateNotifications(queue, { notice: shortNotice }), [shortNotice, distinctScopes[1]]);
const retryQueue = updateNotifications([...queue, { ...pendingNotice, id: "retry" }], {
  notice: { ...distinctScopes[0], id: "retry" },
});
assert.deepEqual(retryQueue, queue);
assert.deepEqual(updateNotifications([...queue, pendingNotice], { clearLoading: true }), queue);
const queued = [pendingNotice, { ...pendingNotice, id: "2" }, { ...pendingNotice, id: "3" }, { ...distinctScopes[0], id: "4" }];
assert.deepEqual(visibleNotifications(queued).map(({ id }) => id), ["1", "2", "4"]);
assert.deepEqual(visibleNotifications(queued.filter(({id}) => id !== "4")).map(({ id }) => id), ["1", "2", "3"]);

const secretDetail = "token-do-not-log";
const apiDiagnostics: unknown[] = [];
const origWarn = console.warn, origError = console.error;
console.warn = (_heading, entry) => apiDiagnostics.push(entry);
console.error = console.warn;
try {
  globalThis.fetch = async () => Response.json({
    success: false, code: 4503, message: secretDetail,
  }, {status: 409});
  await assert.rejects(
    apiRequest("/api/v1/module-classes/987654/process-scores/import?payload=" + secretDetail, {method: "POST"}),
    (error: unknown) => error instanceof ApiError && error.kind === "business-rule" &&
      error.message.includes("chốt đăng ký") && !error.message.includes(secretDetail),
  );
  globalThis.fetch = async () => Response.json({
    success: false, code: 4502,
    errors: [{ field: "processScore", message: "Không có điểm quá trình." }],
  }, {status: 400});
  await assert.rejects(
    apiRequest("/api/v1/enrollments/987654/course-grade", {method: "PATCH"}),
    (error: unknown) => error instanceof ApiError && error.message.includes("Chưa có điểm quá trình"),
  );
  globalThis.fetch = async () => { throw new DOMException(secretDetail, "TimeoutError"); };
  await assert.rejects(
    apiRequest("/api/v1/course-grades", {method: "PATCH"}),
    (error: unknown) => error instanceof ApiError && error.outcomeUnknown &&
      error.kind === "timeout" && error.status === undefined,
  );
  await assert.rejects(
    apiRequest("/api/v1/course-grades"),
    (error: unknown) => error instanceof ApiError && !error.outcomeUnknown,
  );
  globalThis.fetch = async () => new Response(secretDetail, { status: 200, headers: { "Content-Type": "text/html" } });
  await assert.rejects(apiDownload("/api/v1/ai/documents/987654/download", "ignored", "file.txt"), ApiError);
  const excelType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  globalThis.fetch = async () => new Response(JSON.stringify({
    success: false, code: 4501, message: secretDetail,
  }), { status: 400, headers: { "Content-Type": "application/problem+json" } });
  await assert.rejects(apiSpreadsheet("/api/v1/module-classes/987654/process-scores/template", {}, "ignored"),
    (error: unknown) => error instanceof ApiError && error.code === 4501);
  globalThis.fetch = async () => new Response(new Uint8Array([0x50, 0x4b, 3, 4]), {
    headers: { "Content-Type": excelType },
  });
  assert.equal((await apiSpreadsheet("/api/v1/module-classes/987654/process-scores/template", {}, "ignored")).size, 4);
  const diagnosticOutput = JSON.stringify(apiDiagnostics);
  assert.ok(diagnosticOutput.includes("/module-classes/:id/process-scores/import"));
  assert.ok(!diagnosticOutput.includes("987654") && !diagnosticOutput.includes(secretDetail));
} finally {
  console.warn = origWarn;
  console.error = origError;
}

import { canEnterScores } from "../src/pages/live/gradeFeedback";
import { timetablePlanNotice } from "../src/pages/live/timetableFeedback";
import { admissionConfirmationNotice } from "../src/pages/live/admissionFeedback";
import { accountEmailOutcome } from "../src/pages/live/accountFeedback";
import type { TimetablePlanResponse } from "../src/services/api/backendContract";
assert.equal(canEnterScores("CLOSED"), true);
assert.equal(canEnterScores("COMPLETED"), true);
assert.equal(canEnterScores("OPEN"), false);
assert.equal(timetablePlanNotice({ id: 1, state: "STOP_REQUESTED" } as TimetablePlanResponse).tone, "loading");
assert.equal(timetablePlanNotice({ id: 1, state: "STOPPED" } as TimetablePlanResponse).tone, "info");
assert.match(timetablePlanNotice({ id: 1, state: "NO_FEASIBLE_SOLUTION" } as TimetablePlanResponse).message, /giới hạn tìm kiếm/);
const partialAdmission = admissionConfirmationNotice({
  planId: 1, revision: 2, state: "PARTIALLY_CONFIRMED", enrolled: 2, failed: 1, skipped: 3, applicants: [],
}, false, true);
assert.equal(partialAdmission.tone, "warning");
assert.match(partialAdmission.message, /2 đã nhập học, 1 thất bại, 3 bỏ qua/);
assert.match(partialAdmission.message, /Chưa tải lại/);
assert.match(accountEmailOutcome("FAILED", true, []).message, /Hồ sơ đã được tạo/);
assert.equal(accountEmailOutcome("FAILED", true, []).warning, true);
assert.match(accountEmailOutcome("SKIPPED", false, []).message, /chưa có địa chỉ email/);
console.log("Notification, API failure, score phase and partial outcome tests passed.");

import { DEMO_ACCOUNTS } from "../src/services/mock/authService";
for (const account of Object.values(DEMO_ACCOUNTS)) {
  assert.equal(
    loginDemo({ username: account.username, password: account.password }).data
      ?.user.role,
    account.wireRole,
  );
}
assert.throws(() => loginDemo({ username: "CT080101", password: "incorrect" }));
console.log("All four demo roles and invalid credentials passed.");

import {
  validateEmail,
  validatePhone,
  normalizePhone,
  validateTarget,
} from "../src/utils/profileValidation";
for (const email of ["ten@example.com", "a.b+tag@sv.eduhub.example"])
  assert.equal(validateEmail(email), "");
for (const email of [
  "",
  "a@",
  "a@localhost",
  "a..b@example.com",
  "a @example.com",
  "a@-host.com",
])
  assert.ok(validateEmail(email));
for (const phone of ["0912345678", "+84912345678", "0351234567"])
  assert.equal(validatePhone(phone), "");
for (const phone of [
  "",
  "123456789",
  "0123456789",
  "02412345678",
  "0312345678",
  "+84 912 345 678",
  "09123456789",
  "+1 9123456789",
  "09abc12345678",
])
  assert.ok(validatePhone(phone));
assert.equal(normalizePhone("+84 912 345 678"), "0912345678");
for (const gpa of ["0", "4", "3.25"]) assert.equal(validateTarget(gpa), "");
for (const gpa of ["", "-1", "4.01", "abc", "3.141"])
  assert.ok(validateTarget(gpa));
console.log(
  "Profile validation passed: email, Vietnamese phone, GPA boundaries and precision.",
);

import {
  validateNewPassword,
  validatePasswordForm,
} from "../src/utils/profileValidation";
assert.equal(validateNewPassword("a").length, 4);
assert.deepEqual(validateNewPassword("Abcdef1!"), []);
assert.ok(validateNewPassword("ABCDEFG1!").some((x) => x.includes("thường")));
const passwords = new FormData();
assert.equal(
  Object.values(validatePasswordForm(passwords)).filter((x) => x.length).length,
  3,
);
passwords.set("currentPassword", "demo123");
passwords.set("newPassword", "Abcdef1!");
passwords.set("confirmPassword", "Abcdef2!");
assert.deepEqual(validatePasswordForm(passwords).confirmPassword, [
  "Mật khẩu chưa khớp.",
]);
console.log("Password rules and simultaneous field validation passed.");

import {
  storePassword,
  verifyPassword,
} from "../src/services/mock/passwordStore";
const localValues = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => localValues.get(key) ?? null,
    setItem: (key: string, value: string) => localValues.set(key, value),
  },
});
assert.equal(await verifyPassword("test-user", "demo123"), true);
await storePassword("test-user", "ExampleNew1!");
assert.equal(await verifyPassword("test-user", "demo123"), false);
assert.equal(await verifyPassword("test-user", "ExampleNew1!"), true);
await storePassword("test-user", "ExampleReset2!");
assert.equal(await verifyPassword("test-user", "ExampleNew1!"), false);
assert.equal(await verifyPassword("test-user", "ExampleReset2!"), true);
assert.equal(await verifyPassword("other-user", "demo123"), true);
assert.ok(
  !JSON.stringify([...localValues.values()]).includes("ExampleReset2!"),
);
console.log(
  "Credential persistence passed: replace, verify, old password rejected, account isolation, no plaintext storage.",
);

// Unconnected email reset must fail without invalidating existing credentials.
import { requestPasswordReset } from "../src/services/api/passwordReset";
const beforeReset = localStorage.getItem("kma-password-verifiers-v1");
await assert.rejects(
  requestPasswordReset({ userId: 2, reason: "Quên mật khẩu" }),
  /chưa được kết nối/,
);
assert.equal(localStorage.getItem("kma-password-verifiers-v1"), beforeReset);
await assert.rejects(requestPasswordReset({ userId: 0 }), /không hợp lệ/);
console.log(
  "Email reset boundary passed: explicit unavailable error, credentials unchanged.",
);

import {
  subjectRequest,
  prerequisiteRequest,
  passwordRequest,
} from "../src/services/api/requestBuilders";
const subjectData = new FormData();
subjectData.set("subjectName", "Cơ sở dữ liệu");
subjectData.set("subjectCode", "DB101");
subjectData.set("credits", "5");
subjectData.set("status", "INACTIVE");
subjectData.set("description", "Mô tả");
assert.equal("status" in subjectRequest(subjectData, true), false);
assert.equal(subjectRequest(subjectData, false).description, "Mô tả");
for (const credits of ["0", "6", "10", "1.5"]) {
  subjectData.set("credits", credits);
  assert.throws(() => subjectRequest(subjectData, false));
}
assert.deepEqual(prerequisiteRequest([]), { prerequisiteSubjectIds: [] });
assert.deepEqual(prerequisiteRequest([4, 4, 9]), {
  prerequisiteSubjectIds: [4, 9],
});
assert.throws(() => prerequisiteRequest([0]));
const firstPassword = new FormData();
firstPassword.set("newPassword", "ExampleNew1!");
firstPassword.set("confirmPassword", "ExampleNew1!");
assert.equal(passwordRequest(firstPassword, true).currentPassword, null);
assert.deepEqual(validatePasswordForm(firstPassword, true).currentPassword, []);
assert.ok(validatePasswordForm(firstPassword, false).currentPassword.length);
assert.equal(
  passwordRequest(firstPassword, true).confirmPassword,
  "ExampleNew1!",
);
import { schedulesOverlap, scheduleEntries } from "../src/utils/classSchedules";
import { courseView, studentView } from "../src/services/adapters";
import { moduleClassResponses } from "../src/data/mock/dtoFixtures";
const multiClass = structuredClone(moduleClassResponses[0]);
const firstSlot = {
  ...multiClass.schedules[0],
  dayOfWeek: 2,
  lessonOrderStart: 1,
  lessonOrderEnd: 3,
  startDate: "2026-10-26",
  endDate: "2026-11-01",
};
const sundaySlot = { ...firstSlot, id: 8888, dayOfWeek: 8 };
multiClass.schedules = [firstSlot, sundaySlot];
assert.equal(scheduleEntries([courseView(multiClass)], "2026-10-26").length, 2);
assert.equal(scheduleEntries([courseView(multiClass)], "2026-11-02").length, 0);
assert.equal(
  schedulesOverlap(firstSlot, {
    ...firstSlot,
    startDate: "2026-11-02",
    endDate: "2026-11-08",
  }),
  false,
);
assert.equal(schedulesOverlap(firstSlot, firstSlot), true);
console.log(
  "DTO alignment passed: credits 1–5, exact request fields, empty prerequisites, first login, multiple dated schedules.",
);

import {
  prerequisiteCycle,
  allocateByScore,
  conflicts,
} from "../src/utils/academicRules";
import type { SubjectResponse } from "../src/types/dto";
const graph: SubjectResponse[] = [1, 2, 3].map((id) => ({
  id,
  subjectCode: `S${id}`,
  subjectName: `Subject ${id}`,
  credits: 3,
  status: "ACTIVE",
  description: null,
  prerequisites: [],
  requiredBy: [],
}));
graph[1].prerequisites = [graph[0]];
graph[2].prerequisites = [graph[1]];
assert.deepEqual(prerequisiteCycle(graph, 1, [3]), ["S1", "S3", "S2", "S1"]);
assert.deepEqual(prerequisiteCycle(graph, 3, []), []);
assert.deepEqual(prerequisiteCycle(graph, 1, [1]), ["S1", "S1"]);
const allocation = allocateByScore(
  [30, 29, 28, 27, 26, 25, 24].map((entranceScore) => ({ entranceScore })),
  3,
);
assert.deepEqual(
  allocation.map((g) => g.length),
  [3, 2, 2],
);
assert.equal(allocation.flat().length, 7);
assert.equal(new Set(allocation.flat()).size, 7);
assert.throws(() => allocateByScore([], 0));
const scheduled = { ...multiClass, schedules: [firstSlot] };
const clashClass = {
  ...scheduled,
  id: 999,
  moduleClassCode: "CLASH",
  schedules: [{ ...firstSlot, id: 9999 }],
};
assert.equal(conflicts([clashClass], scheduled, firstSlot).length, 1);
assert.equal(
  conflicts([{ ...clashClass, status: "CANCELLED" }], scheduled, firstSlot)
    .length,
  0,
);
assert.equal(
  conflicts([{ ...clashClass, semesterCode: "OTHER" }], scheduled, firstSlot)
    .length,
  0,
);
assert.equal(conflicts([scheduled], scheduled, firstSlot).length, 0);
import {
  prepareAccounts,
  authenticateAccount,
} from "../src/services/mock/accountProvisioning";
const newUsers = await prepareAccounts(
  [],
  [{ username: "CT202600001", fullName: "Test Student", role: "STUDENT" }],
);
const firstLogin = await authenticateAccount(
  newUsers,
  "CT202600001",
  "12345",
);
assert.equal(firstLogin.requirePasswordChange, true);
assert.equal(firstLogin.user.username, "CT202600001");
for (const [wire, expected] of [["STUDENT","student"], ["LECTURER","lecturer"], ["ACADEMIC_ADMIN","academic-admin"], ["SYSTEM_ADMIN","system-admin"]]) {
  const authenticated = await authenticateAccount(newUsers.map(user => ({...user,role:wire})), "CT202600001","12345");
  assert.equal(accountRole(authenticated.user.role),expected);
}
assert.throws(()=>accountRole("UNKNOWN"),/vai trò/i);
await assert.rejects(
  authenticateAccount(
    newUsers.map((u) => ({ ...u, status: "LOCKED" })),
    "CT202600001",
    "12345",
  ),
  /khóa/,
);
await assert.rejects(
  prepareAccounts(newUsers, [
    { username: "CT202600001", fullName: "Duplicate", role: "STUDENT" },
  ]),
  /tồn tại/,
);
await storePassword("CT202600001", "ChangedPassword1!");
await assert.rejects(
  authenticateAccount(newUsers, "CT202600001", "12345"),
  /không đúng/,
);
assert.equal(
  (
    await authenticateAccount(
      newUsers.map((u) => ({ ...u, firstLogin: false })),
      "CT202600001",
      "ChangedPassword1!",
    )
  ).requirePasswordChange,
  false,
);
console.log(
  "Academic workflows passed: prerequisite cycle path/removal, allocation, schedule conflicts, new account login, first-login gate, lock, duplicate account, password replacement.",
);
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppProviders } from "../src/app/AppProviders";
import { AppRoutes, pageRoles } from "../src/routes/AppRoutes";
import { catalog } from "../src/pages/live/catalog";
import { ActionForm, show } from "../src/pages/live/ActionForm";
import { formatDate, formatDateTime } from "../src/utils/formatDate";
import {
  academicAdminNavigation,
  lecturerNavigation,
  studentNavigation,
  systemNavigation,
  roleHome,
} from "../src/config/navigation";
import AdminLayout from "../src/layouts/AdminLayout";
import StudentLayout from "../src/layouts/StudentLayout";
import { PortalAccount } from "../src/components/common/PortalAccount";
import LoginPage from "../src/pages/auth/LoginPage";
import { ClassPlanningPage } from "../src/pages/live/ClassPlanningPage";
import { LiveAccountPage } from "../src/pages/auth/LiveAccountPage";
import {
  baseValidation,
  personFields,
} from "../src/components/academic-admin/AcademicUI";

assert.equal(formatDate("2024-02-29"), "29/02/2024");
assert.equal(formatDate("2026-02-29"), "—");
assert.equal(formatDateTime(null), "—");
assert.equal(formatDateTime("2026-12-10T01:05:09.123456"), "10/12/2026, 01:05");
assert.equal(formatDateTime("2026-12-31T18:05:59", "UTC"), "01/01/2027, 01:05");
assert.equal(formatDateTime("2026-12-31T18:05:59Z"), "01/01/2027, 01:05");
assert.equal(formatDateTime("2026-12-10T08:05:00+09:00"), "10/12/2026, 06:05");
assert.equal(show("createdAt", "2026-12-31T18:05:59"), "01/01/2027, 01:05");
assert.equal(
  show("schedules", [{ startDate: "2026-12-10", endDate: "2026-12-17" }]),
  "10/12/2026 · 17/12/2026",
);
assert.equal(show("moduleClassCode", "2026-12-10"), "2026-12-10");

assert.ok(!academicAdminNavigation.some((x) => x.id === "academic-dashboard"));
assert.equal(roleHome.student, "schedule");
assert.equal(roleHome.lecturer, "teaching-schedule");
assert.deepEqual(catalog.admin.actions[0].fields, [
  "fullName", "dateOfBirth", "email", "phone", "citizenId", "targetGpa", "statusReason",
]);
assert.ok(!catalog.admin.filters.includes("academicWarningStatus"));
assert.ok(!catalog.subjects.create?.fields.includes("subjectCode!"));
assert.ok(catalog.classes.status?.includes("CLOSED COMPLETED"));
for (const [role, items] of [
  ["academic-admin", academicAdminNavigation],
  ["student", studentNavigation],
  ["lecturer", lecturerNavigation],
  ["system-admin", systemNavigation],
] as const) {
  assert.equal(new Set(items.map((item) => item.id)).size, items.length);
  for (const item of items) assert.equal(pageRoles[item.id], role);
}
const navigate = () => {};
for (const role of ["student", "lecturer", "academic-admin", "system-admin"] as const) {
  const html = renderToStaticMarkup(
    React.createElement(PortalAccount, {
      role,
      name: "Người dùng kiểm thử",
      onChangePassword: navigate,
      onLogout: navigate,
    }),
  );
  assert.equal((html.match(/Đổi mật khẩu/g) ?? []).length, 1);
  assert.equal((html.match(/Đăng xuất/g) ?? []).length, 1);
}
for (const [action, forbidden] of [
  [catalog.admin.actions[0], ["administrativeClassId", "academicWarningStatus", "academicWarningReason"]],
  [catalog.subjects.create!, ["subjectCode"]],
  [catalog.terms.create!, []],
] as const) {
  const html = renderToStaticMarkup(
    React.createElement(
      AppProviders,
      null,
      React.createElement(ActionForm, {
        action,
        row: { id: 1 },
        done: async () => true,
        cancel: navigate,
      }),
    ),
  );
  for (const field of forbidden)
    assert.ok(!html.includes(`name="${field}"`), `${action.op} excludes ${field}`);
  if (action.op === "semesterCreate") {
    const input = html.match(/<input[^>]*name="semesterName"[^>]*>/)?.[0] ?? "";
    assert.ok(html.includes(">Kì học<"));
    assert.ok(input.includes('placeholder="Ví dụ: HK1_2023_2024"'));
    assert.ok(input.includes('value=""'));
  }
}
for (const screen of [
  React.createElement(AdminLayout, {
    page: "course-grades",
    role: "academic-admin",
    onNavigate: navigate,
    onLogout: navigate,
    children: null,
  }),
  React.createElement(AdminLayout, {
    page: "accounts",
    role: "system-admin",
    onNavigate: navigate,
    onLogout: navigate,
    children: null,
  }),
  React.createElement(StudentLayout, {
    page: "academic",
    onNavigate: navigate,
    onLogout: navigate,
    children: null,
  }),
  React.createElement(LoginPage, { onNavigate: navigate }),
]) {
  const html = renderToStaticMarkup(React.createElement(AppProviders, null, screen));
  assert.ok(html.includes(`src="${brandLogo}"`));
  assert.match(html, /EduHub/);
  assert.doesNotMatch(html, /KMA|Học viện Kỹ thuật Mật mã|Academy of Cryptography Techniques/i);
  if (html.includes('class="academic-account"')) {
    assert.match(html, /academic-account-actions/);
    const navigation = html.match(/<nav\b[\s\S]*?<\/nav>/)?.[0] ?? "";
    assert.doesNotMatch(navigation, /Đổi mật khẩu|Đăng xuất/);
  }
  if (html.includes('aria-label="Các chức năng học vụ"')) {
    for (const item of academicAdminNavigation.filter(
      (entry) => entry.id !== "academic-password",
    ))
      assert.ok(html.includes(`data-page="${item.id}"`), `${item.id} visible in header`);
    assert.doesNotMatch(html, /academic-nav-dropdown|academic-nav-group-trigger/);
  }
}

for (const page of [
  "academic",
  "profile",
  "admin",
  "admissions",
  "course-grades",
  "teachers",
  "subjects",
  "rooms",
  "terms",
  "classes",
  "class-planning",
  "academic-timetable",
  "knowledge",
  "register",
  "schedule",
  "chat",
  "chat-graduation",
  "chat-history",
  "teaching-classes",
  "teaching-schedule",
  "grades",
  "accounts",
] as const) {
  const html = renderToStaticMarkup(
    React.createElement(
      AppProviders,
      null,
      React.createElement(AppRoutes, { page, onNavigate: () => {} }),
    ),
  );
  if (page.startsWith("chat")) {
    assert.match(html, /<iframe[^>]+src="\/edu-gpt\.html"/);
  } else if (page === "academic" || page === "profile") {
    assert.ok(html.trim(), `Page ${page} renders content`);
  } else {
    assert.ok(html.includes("<h1>"), `Page ${page} renders heading`);
  }
  if (page === "teachers") {
    assert.ok(!html.includes("<th>Thao tác</th>"));
    assert.ok(!html.includes("<th>Chi tiết</th>"));
  }
}
for (const item of academicAdminNavigation.filter(
  (entry) => entry.id !== "academic-password",
)) {
  const html = renderToStaticMarkup(
    React.createElement(
      AppProviders,
      null,
      React.createElement(LiveAccountPage, {
        page: item.id,
        onNavigate: navigate,
      }),
    ),
  );
  if (item.id === "academic-timetable") {
    assert.doesNotMatch(html, /<h[12]\b/);
    assert.match(html, /Đang tải biểu mẫu/);
  } else {
    assert.match(html, /<h[12]>/, `Live page ${item.id} renders heading`);
  }
  assert.doesNotMatch(html, /đang chờ API từ backend/);
}
const livePlanning = renderToStaticMarkup(
  React.createElement(
    AppProviders,
    null,
    React.createElement(ClassPlanningPage),
  ),
);
assert.match(livePlanning, /Xếp lịch học phần/);
assert.match(livePlanning, /Đang tải biểu mẫu/);
assert.equal(academicAdminNavigation.find((item) => item.id === "terms")?.label, "Kỳ học");
const badPerson = new FormData();
badPerson.set("email", "invalid");
badPerson.set("phone", "123");
badPerson.set("citizenId", "abc");
badPerson.set("dateOfBirth", "2099-01-01");
const errors = baseValidation(personFields, badPerson);
for (const key of [
  "fullName",
  "email",
  "phone",
  "citizenId",
  "dateOfBirth",
  "facultyId",
])
  assert.ok(errors[key]?.length, `Field ${key} has inline error`);
console.log(
  "Page render passed for all academic-admin pages and student/lecturer/system-admin routes; simultaneous form validation passed.",
);

// Cross-screen domain regressions: canonical prerequisites, identity, transitions.
import {
  normalizeSubjects,
  syncClasses,
  missingPrerequisites,
  transitionStudent,
  pageIndex,
  studentScheduleConflicts,
  updateSubjectModel,
} from "../src/services/academic/domain";
import {
  subjectResponses as domainSubjects,
  moduleClassResponses as domainClasses,
  userResponses as domainUsers,
} from "../src/data/mock/dtoFixtures";
import {
  overlap as domainOverlap,
  conflicts as identityConflicts,
} from "../src/utils/academicRules";
const prerequisite = {
  ...domainSubjects[0],
  subjectName: "Tên mới",
  credits: 3,
};
const dependent = {
  ...domainSubjects[1],
  prerequisites: [
    {
      id: prerequisite.id,
      subjectCode: prerequisite.subjectCode,
      subjectName: "Tên cũ",
      credits: 2,
    },
  ],
};
const canonical = normalizeSubjects([prerequisite, dependent]);
assert.equal(canonical[1].prerequisites[0].subjectName, "Tên mới");
assert.equal(canonical[0].requiredBy[0].id, dependent.id);
assert.equal(
  syncClasses(canonical, [
    { ...domainClasses[0], subjectCode: prerequisite.subjectCode },
  ])[0].subjectName,
  "Tên mới",
);
assert.equal(missingPrerequisites(canonical[1], "CT080101", []).length, 1);
assert.throws(
  () =>
    transitionStudent(
      { ...studentResponses[0], activityStatus: "DELETED" },
      domainUsers,
      true,
      "Khôi phục",
    ),
  /đã xóa/,
);
assert.throws(
  () => transitionStudent(studentResponses[0], [], false, "Tạm khóa"),
  /Không tìm thấy/,
);
const linked = {
  ...domainUsers[0],
  username: studentResponses[0].studentCode,
  role: "STUDENT" as const,
};
const changed = transitionStudent(
  studentResponses[0],
  [linked],
  false,
  "Tạm khóa",
);
assert.equal(changed.student.activityStatus, "DEACTIVATED");
assert.equal(changed.users[0].status, "LOCKED");
assert.throws(
  () =>
    updateSubjectModel(
      prerequisite,
      { subjectName: "Tên mới", credits: 4 },
      true,
    ),
  /đã có điểm/,
);
assert.equal(pageIndex(4, 1), 0);
assert.equal(pageIndex(2, 0), 0);
const slot = {
  ...domainClasses[0].schedules[0],
  id: 100,
  dayOfWeek: 2,
  lessonOrderStart: 1,
  lessonOrderEnd: 3,
  startDate: "2026-10-01",
  endDate: "2026-12-31",
  roomCode: "ROOM-A",
};
const c1 = {
  ...domainClasses[0],
  id: 100,
  moduleClassCode: "C1",
  lecturerName: "Trùng tên",
  status: "SCHEDULED" as const,
  schedules: [slot],
};
const c2 = {
  ...c1,
  id: 200,
  moduleClassCode: "C2",
  schedules: [{ ...slot, roomCode: "ROOM-B" }],
};
assert.equal(
  identityConflicts([c1, c2], c1, slot, {
    100: { lecturerId: 1, roomType: "LECTURE" },
    200: { lecturerId: 2, roomType: "LECTURE" },
  }).length,
  0,
);
assert.equal(
  identityConflicts([c1, c2], c1, slot, {
    100: { lecturerId: 1, roomType: "LECTURE" },
    200: { lecturerId: 1, roomType: "LECTURE" },
  }).length,
  1,
);
assert.equal(
  studentScheduleConflicts(
    [c1, c2],
    c1,
    slot,
    { SV1: ["C1", "C2"] },
    domainOverlap,
  ).length,
  1,
);
assert.equal(
  studentScheduleConflicts([c1, c2], c1, slot, { SV1: ["C1"] }, domainOverlap)
    .length,
  0,
);
console.log(
  "PASS: canonical subject data, deleted student guard, linked account sync, historical grade guard, pagination, lecturer IDs, student schedule conflicts",
);

// UC-19/22/23/25: batch payload, real weekdays and publication gates.
import {
  buildOpeningRequest,
  publicationProblems,
  scheduleProblems,
} from "../src/services/academic/classPlanning";
import {
  recurringOverlap,
  weeklyClasses,
  termWeeks,
} from "../src/utils/timetable";
const batch = buildOpeningRequest(
  [
    { subjectId: 1, maxCapacity: "40" },
    { subjectId: 2, maxCapacity: 80 },
    { subjectId: 1, maxCapacity: 20 },
  ],
  true,
);
assert.deepEqual(batch, {
  subjects: [
    {
      subjectId: 1,
      confirmAdditionalClasses: true,
      classes: [{ maxCapacity: 40 }, { maxCapacity: 20 }],
    },
    {
      subjectId: 2,
      confirmAdditionalClasses: true,
      classes: [{ maxCapacity: 80 }],
    },
  ],
});
assert.throws(() =>
  buildOpeningRequest([{ subjectId: 1, maxCapacity: 81 }], false),
);
assert.throws(() =>
  buildOpeningRequest([{ subjectId: 1, maxCapacity: 1.5 }], false),
);
const weekTerm = {
  ...semesterResponse,
  startDate: "2026-11-03",
  endDate: "2026-11-15",
  isLocked: false,
};
const weekSchedule = {
  ...domainClasses[0].schedules[0],
  dayOfWeek: 2,
  lessonOrderStart: 1,
  lessonOrderEnd: 3,
  startDate: "2026-11-03",
  endDate: "2026-11-15",
};
const weekClass = {
  ...domainClasses[0],
  semesterCode: weekTerm.semesterCode,
  status: "SCHEDULED" as const,
  maxCapacity: 40,
  currentSize: 0,
  schedules: [weekSchedule],
};
assert.deepEqual(termWeeks(weekTerm), ["2026-11-02", "2026-11-09"]);
assert.equal(
  weeklyClasses([weekClass], "2026-11-02", weekTerm).length,
  0,
  "Monday before semester start is excluded",
);
assert.equal(weeklyClasses([weekClass], "2026-11-09", weekTerm).length, 1);
assert.equal(
  weeklyClasses([{ ...weekClass, status: "CANCELLED" }], "2026-11-09", weekTerm)
    .length,
  0,
);
assert.equal(
  weeklyClasses(
    [{ ...weekClass, schedules: [{ ...weekSchedule, dayOfWeek: 8 }] }],
    "2026-11-09",
    weekTerm,
  )[0].date,
  "2026-11-15",
);
assert.equal(
  recurringOverlap(
    { ...weekSchedule, startDate: "2026-11-02", endDate: "2026-11-04" },
    { ...weekSchedule, startDate: "2026-11-03", endDate: "2026-11-09" },
  ),
  false,
  "Overlapping date ranges with no common Monday are not a clash",
);
assert.equal(
  recurringOverlap(weekSchedule, {
    ...weekSchedule,
    lessonOrderStart: 3,
    lessonOrderEnd: 5,
  }),
  true,
);
assert.ok(
  scheduleProblems(
    { ...weekSchedule, startDate: "2026-11-03", endDate: "2026-11-04" },
    weekTerm,
  ).dayOfWeek,
);
assert.ok(
  publicationProblems(
    { ...weekClass, maxCapacity: 81 },
    weekTerm,
    "2026-11-03",
    [weekClass],
    [],
    {},
    [],
  ).some((x) => x.includes("1–80")),
);
assert.ok(
  publicationProblems(
    weekClass,
    { ...weekTerm, isLocked: true },
    "2026-11-03",
    [weekClass],
    [],
    {},
    [],
  ).some((x) => x.includes("khóa")),
);
console.log(
  "PASS: batch opening, weekly timetable, partial weeks, Sunday and publication guards",
);

import {
  syncLecturerAccounts,
  lecturerEmailError,
  repairSeedLecturerEmails,
} from "../src/services/academic/lecturers";
import { lecturerResponses, userResponses } from "../src/data/mock/dtoFixtures";
const linkedTeachers = syncLecturerAccounts(userResponses, lecturerResponses);
assert.equal(
  linkedTeachers.filter((u) => u.role === "LECTURER").length,
  lecturerResponses.length,
);
for (const t of lecturerResponses) {
  const accounts = linkedTeachers.filter((u) => u.username === t.lecturerCode);
  assert.equal(accounts.length, 1);
  assert.equal(accounts[0].email, t.email);
}
assert.equal(
  syncLecturerAccounts(linkedTeachers, lecturerResponses),
  linkedTeachers,
  "reconciliation is idempotent",
);
const lockedTeacher = linkedTeachers.map((u) =>
  u.username === "GV001" ? { ...u, status: "LOCKED", firstLogin: false } : u,
);
const refreshed = syncLecturerAccounts(
  lockedTeacher,
  lecturerResponses.map((t) =>
    t.lecturerCode === "GV001" ? { ...t, email: "updated@example.com" } : t,
  ),
);
assert.equal(refreshed.find((u) => u.username === "GV001")?.status, "LOCKED");
assert.equal(refreshed.find((u) => u.username === "GV001")?.firstLogin, false);
assert.ok(lecturerEmailError("", "NEW", lecturerResponses, linkedTeachers));
assert.ok(
  lecturerEmailError(
    " HUY.LQ@EDUHUB.EXAMPLE ",
    "NEW",
    lecturerResponses,
    linkedTeachers,
  ),
);
assert.equal(
  lecturerEmailError(
    "huy.lq@eduhub.example",
    "GV001",
    lecturerResponses,
    linkedTeachers,
  ),
  "",
);
const brokenTeachers = lecturerResponses.map((t) =>
  t.lecturerCode === "GV002" ? { ...t, email: "" } : t,
);
assert.equal(
  repairSeedLecturerEmails(brokenTeachers, lecturerResponses, userResponses)[1]
    .email,
  "",
);
const ownTeacher = {
  ...lecturerResponses[0],
  id: 99,
  lecturerCode: "GV099",
  fullName: "Hồ sơ tự thêm",
  email: "",
};
assert.equal(
  repairSeedLecturerEmails([ownTeacher], lecturerResponses, userResponses)[0]
    .email,
  "",
);
console.log(
  "PASS: one lecturer account per profile, email uniqueness, legacy seed repair, account lock and first-login preservation",
);

import {
  semesterCreationDates,
  semesterFormName,
  nextSemesterIdentity,
  validateSemesterFields,
} from "../src/utils/semesterValidation";
import { canPublishSemester, canScheduleSemester, pendingPublication, timetablePreview } from "../src/pages/live/timetableWorkflow";
import type { ModuleClassResponse as ScheduledModuleClass, SemesterResponse as SchedulingSemester } from "../src/services/api/backendContract";
const validTermFields = {
  semesterName: "HK_1 - 2026-2027",
  registrationStart: "2026-08-01",
  registrationEnd: "2026-08-10",
  startDate: "2026-08-11",
  endDate: "2026-12-30",
};
const compactTermFields = { ...validTermFields, semesterName: "HK1_2026_2027" };
assert.deepEqual(validateSemesterFields(validTermFields, []), {});
assert.deepEqual(validateSemesterFields(compactTermFields, []), {});
assert.equal(
  semesterFormName("Học kỳ 1 · 2026 – 2027"),
  validTermFields.semesterName,
);
assert.equal(nextSemesterIdentity([], 0).code, "KY0001");
assert.ok(
  validateSemesterFields(
    { ...validTermFields, semesterName: "Học kì 1 năm học 2026-2027" },
    [],
  ).semesterName,
);
assert.ok(
  validateSemesterFields(
    { ...validTermFields, semesterName: "HK_1 - 2026-2028" },
    [],
  ).semesterName,
);
for (const registrationEnd of ["2026-08-11", "2026-08-12"])
  assert.ok(
    validateSemesterFields({ ...validTermFields, registrationEnd }, [])
      .startDate,
  );
assert.ok(
  validateSemesterFields(
    { ...validTermFields, registrationStart: "2026-08-10" },
    [],
  ).registrationEnd,
);
const savedTerm = { ...semesterResponse, ...validTermFields };
assert.equal(semesterCreationDates([]), undefined);
assert.deepEqual(semesterCreationDates([
  savedTerm,
  { startDate: "2027-01-30", endDate: "2027-02-08" },
]), { earliestCreationDate: "2027-02-06", minimumStartDate: "2027-02-09" });
const schedulingTerm: SchedulingSemester = { ...validTermFields, id: 1, semesterCode: "HK_1_2026_2027", status: "UPCOMING", isLocked: false };
assert.equal(canScheduleSemester(schedulingTerm, "2026-07-31"), true);
assert.equal(canScheduleSemester(schedulingTerm, "2026-08-01"), false);
assert.equal(canScheduleSemester({ ...schedulingTerm, isLocked: true }, "2026-07-31"), false);
assert.equal(canPublishSemester(schedulingTerm, "2026-08-10"), true);
assert.equal(canPublishSemester(schedulingTerm, "2026-08-11"), false);

const timetableClass = (id: number, status: ScheduledModuleClass["status"]) => ({
  id, status, moduleClassCode: `DB-${id}`, subjectName: "Cơ sở dữ liệu",
}) as ScheduledModuleClass;
const draftLesson = { moduleClassId: null, draftClassId: 1, moduleClassCode: "DRAFT", sessionIndex: 0 };
const previewPlan = {
  state: "FEASIBLE",
  moduleClassIdsToSchedule: [1],
  draftModuleClasses: [1, 2].map((draftClassId) => ({ draftClassId, subjectId: 50, subjectCode: "DB", moduleClassCode: `NEW-${draftClassId}`, maxCapacity: 80 })),
  allocation: { sessions: [draftLesson, { ...draftLesson, moduleClassId: 1, draftClassId: null }, { ...draftLesson, moduleClassId: 7, draftClassId: null }] },
} as TimetablePlanResponse;
const preview = timetablePreview(previewPlan, [timetableClass(1, "UNSCHEDULED"), timetableClass(7, "OPEN")]);
assert.equal(preview.subjects.get(50)?.count, 2);
assert.deepEqual(preview.sessions.map(({ classCode }) => classCode), ["NEW-1", "DB-1"]);
assert.deepEqual(pendingPublication(
  [timetableClass(7, "OPEN"), timetableClass(21, "SCHEDULED"), timetableClass(22, "SCHEDULED")],
  { ...previewPlan, state: "APPLIED", moduleClassIdsToSchedule: [22, 7] },
).map(({ id }) => id), [22, 21]);
assert.deepEqual(
  validateSemesterFields(validTermFields, [savedTerm], savedTerm.id),
  {},
);
assert.ok(validateSemesterFields(validTermFields, [savedTerm]).semesterName);
assert.ok(validateSemesterFields(compactTermFields, [savedTerm]).semesterName);
assert.ok(
  validateSemesterFields(
    { ...validTermFields, semesterName: "HK_2 - 2026-2027" },
    [savedTerm],
  ).registrationStart,
);
console.log(
  "PASS: semester names and strict registration/study ordering for create and update",
);

assert.equal(nextSemesterIdentity([], 12).code, "KY0013");
assert.equal(
  nextSemesterIdentity([{ semesterCode: "KY0020" }], 12).code,
  "KY0021",
);

// Regressions from the full-flow audit: cross-user data and current BE payloads.
import {
  targetForStudent,
  setStudentTarget,
  savedComponents,
} from "../src/services/academic/studentAcademic";
const profiles = [
  studentView({ ...studentResponses[0], studentCode: "A", targetGpa: 3 }),
  studentView({
    ...studentResponses[0],
    id: 2,
    studentCode: "B",
    targetGpa: null,
  }),
];
const changedProfiles = setStudentTarget(profiles, "A", "3.75");
assert.equal(targetForStudent(changedProfiles, "A"), "3.75");
assert.equal(targetForStudent(changedProfiles, "B"), "");
assert.equal(targetForStudent(changedProfiles, "UNKNOWN"), "");
assert.equal(setStudentTarget(profiles, "A", "5"), profiles);
const savedScores = { CLASS1: { A: { tp1: "0", tp2: "8", note: "" } } };
assert.deepEqual(savedComponents(savedScores, "CLASS1", "A"), {
  tp1: "0",
  tp2: "8",
});
assert.deepEqual(savedComponents(savedScores, "CLASS1", "B"), {
  tp1: "—",
  tp2: "—",
});
assert.deepEqual(savedComponents(savedScores, "CLASS2", "A"), {
  tp1: "—",
  tp2: "—",
});
import { readStorage } from "../src/services/mock/storage";
localStorage.setItem(
  "status-migration-test",
  JSON.stringify({ activityStatus: "STUDING", fullName: "STUDING" }),
);
assert.deepEqual(readStorage("status-migration-test", {}), {
  activityStatus: "STUDYING",
  fullName: "STUDING",
});
const invalidIdentity = syncLecturerAccounts(
  [
    {
      id: 900,
      username: "NOEMAIL",
      fullName: "X",
      email: null,
      role: "LECTURER",
      status: "ACTIVE",
      firstLogin: false,
    },
  ],
  [{ ...lecturerResponses[0], lecturerCode: "NOEMAIL", email: "" }],
);
assert.equal(invalidIdentity[0].status, "DISABLED");
assert.equal(invalidIdentity[0].id, 900);
assert.equal(invalidIdentity[0].firstLogin, false);
import { createEduApi, semesterBody } from "../src/services/api/eduApi";
const requests: { url: string; init: RequestInit }[] = [];
globalThis.fetch = async (url, init) => {
  requests.push({ url: String(url), init: init ?? {} });
  return new Response(JSON.stringify({ success: true, data: { id: 1 } }), {
    status: 200,
  });
};
let expired = 0;
const api = createEduApi({
  getAccessToken: () => "test-token",
  onUnauthorized: () => {
    expired++;
  },
});
await api.users.lock(12, "Kiểm tra");
assert.equal(
  requests.at(-1)!.url,
  "http://test.invalid/api/v1/admin/users/12/lock",
);
assert.deepEqual(JSON.parse(String(requests.at(-1)!.init.body)), {
  reason: "Kiểm tra",
});
await api.users.resetPassword(12);
assert.equal(
  requests.at(-1)!.url,
  "http://test.invalid/api/v1/admin/users/12/reset-password",
);
assert.equal(requests.at(-1)!.init.body, undefined);
await api.users.unlock(12);
assert.equal(requests.at(-1)!.init.body, undefined);
assert.throws(() => api.users.search({ role: "LECTURER" }), /chưa hỗ trợ/);
const wireTerm = semesterBody({
  semesterName: "HK_1 - 2026-2027",
  startDate: "2026-09-01",
  endDate: "2026-12-30",
  registrationStart: "2026-08-01",
  registrationEnd: "2026-08-20",
});
assert.equal(wireTerm.semesterName, "Học kì 1 năm học 2026-2027");
assert.equal(
  semesterBody({ ...wireTerm, semesterName: "HK1_2023_2024" }).semesterName,
  "Học kì 1 năm học 2023-2024",
);
assert.ok(!("semesterCode" in wireTerm));
await api.semesters.update(3, { ...wireTerm, confirmDateChange: true });
assert.equal(
  JSON.parse(String(requests.at(-1)!.init.body)).confirmDateChange,
  true,
);
await api.subjects.search({
  keyword: "A&B",
  subjectCode: "IT",
  credits: 3,
  withoutPrerequisites: false,
  page: 0,
  size: 20,
});
assert.ok(requests.at(-1)!.url.includes("keyword=A%26B"));
assert.ok(requests.at(-1)!.url.includes("withoutPrerequisites=false"));
assert.ok(requests.at(-1)!.url.includes("subjectCode=IT"));
await api.lecturers.search({ facultyCode: " CNTT ", status: "INACTIVE", page: 0, size: 20 });
const lecturerQuery = new URL(requests.at(-1)!.url).searchParams;
assert.equal(lecturerQuery.get("facultyCode"), "CNTT");
assert.equal(lecturerQuery.get("status"), "INACTIVE");
assert.equal(lecturerQuery.has("facultyId"), false);
await api.lecturers.search({ facultyCode: "  " });
assert.equal(new URL(requests.at(-1)!.url).searchParams.has("facultyCode"), false);
await api.lecturers.detail(42);
assert.equal(requests.at(-1)!.url, "http://test.invalid/api/v1/lecturers/42");
await api.auth.logout({ refreshToken: "refresh-test" });
assert.deepEqual(JSON.parse(String(requests.at(-1)!.init.body)), {
  refreshToken: "refresh-test",
});
await api.students.update(5, { targetGpa: 0, citizenId: "012345678901" });
assert.deepEqual(JSON.parse(String(requests.at(-1)!.init.body)), {
  targetGpa: 0,
  citizenId: "012345678901",
});
globalThis.fetch = async () =>
  new Response(JSON.stringify({ success: false, message: "Expired" }), {
    status: 401,
  });
await assert.rejects(api.students.detail(5), (error: unknown) =>
  error instanceof ApiError && error.status === 401 && !error.message.includes("Expired"),
);
assert.equal(expired, 1);
console.log(
  "PASS: account isolation, score visibility, legacy status migration, invalid-account quarantine, HTTP paths/bodies/query/401",
);

import { readFileSync } from "node:fs";
import { brandLogo } from "../src/config/branding";
import { formatScore } from "../src/utils/formatScore";
import { formatTargetGpaInput } from "../src/utils/profileValidation";
import { formatAdvisorScore, advisorTerminalOutcome } from "../src/pages/student/advisor/feedback";
for (const [score, display] of [[0, "0.00"], [2, "2.00"], [3.5, "3.50"], [3.25, "3.25"], [8.275, "8.275"], [null, "—"]] as const) {
  assert.equal(formatScore(score), display);
  assert.equal(formatAdvisorScore(score), display);
}
assert.equal(formatScore("8,275"), "8.275");
assert.equal(formatScore(null, ""), "");
for (const [raw, display] of [["2", "2.00"], ["2.5", "2.50"], ["2,5", "2.50"], [",5", "0.50"], ["0", "0.00"], ["4.00", "4.00"]]) {
  assert.equal(validateTarget(raw), "");
  assert.equal(formatTargetGpaInput(raw), display);
}
for (const raw of ["2.501", "2,500", "4.01", "2e0", "2,5.0", "-1"])
  assert.notEqual(validateTarget(raw), "");
assert.equal(formatTargetGpaInput("2,501"), "2.501");
assert.equal(advisorTerminalOutcome("CANCELLED").tone, "info");
assert.equal(advisorTerminalOutcome("LIMIT_REACHED").tone, "warning");
assert.equal(advisorTerminalOutcome("FAILED").tone, "error");
assert.match(advisorTerminalOutcome("FAILED", 4609).message!, /tải lại hội thoại/);
assert.equal(advisorTerminalOutcome("COMPLETED").message, "");
import { API_URLS as canonicalApiUrls } from "../docs/fe-api-contract";
import { requestContext } from "../src/services/api/apiFailure";
import { API_URLS, ENDPOINTS } from "../src/services/api/backendContract";
import { legacyRoomCodes, roomCodeFor, roomInput, validateRoom, searchRooms } from "../src/services/academic/rooms";

const apiSpecification = readFileSync("docs/API_SPECIFICATION.md", "utf8");
const examplePathId = 7;
const normalizeDocumentedPath = (path: string) =>
  path.replace(/\{[\w-]+\}/g, String(examplePathId));
const specificationPaths = new Set(
  Array.from(
    apiSpecification.matchAll(/\/api\/v1(?:\/[\w-]+|\/\{[\w-]+\})+/g),
    ([path]) => normalizeDocumentedPath(path),
  ),
);
const canonicalPaths = Object.values(canonicalApiUrls).flatMap((endpointGroup) =>
  Object.values(endpointGroup).map((path) =>
    typeof path === "string"
      ? path
      : String(Reflect.apply(path, undefined, Array(path.length).fill(examplePathId))),
  ),
);
assert.equal(API_URLS, canonicalApiUrls);
assert.deepEqual(
  [...new Set(canonicalPaths)].filter((path) => !specificationPaths.has(path)),
  [],
  "URL trong fe-api-contract.ts phải xuất hiện trong API_SPECIFICATION.md",
);
assert.equal(ENDPOINTS.cohortUpdateEndYear.method, "PATCH");
assert.match(apiSpecification, /PATCH `\/api\/v1\/cohorts\/\{cohortId\}`/);
assert.equal(requestContext(API_URLS.ai.whatIfPreview, "POST").operation, "simulationPreview");
assert.equal(requestContext(API_URLS.ai.whatIfAnalyze, "POST").operation, "simulationAnalyze");
console.log("PASS: URL trong contract chuẩn được mô tả trong đặc tả REST");

const specificationOperations = new Set(
  Array.from(
    apiSpecification.matchAll(
      /\b(GET|POST|PUT|PATCH|DELETE)(?:[ \t]+\|)?[ \t]+`?(\/api\/v1(?:\/[\w-]+|\/\{[\w-]+\})+)/g,
    ),
    ([, method, path]) => `${method} ${normalizeDocumentedPath(path)}`,
  ),
);
const implementedOperations = Object.entries(ENDPOINTS).map(([name, endpoint]) => {
  const pathArgument = name === "admissionApplicantUpdate" || name === "admissionApplicantDelete"
    ? `${examplePathId}/applicants/${examplePathId}`
    : examplePathId;
  const path = typeof endpoint.url === "string"
    ? endpoint.url
    : String(Reflect.apply(endpoint.url, undefined, [pathArgument]));
  return `${endpoint.method} ${path}`;
});
assert.deepEqual(
  implementedOperations.filter((operation) => !specificationOperations.has(operation)),
  [],
  "Method và URL trong ENDPOINTS phải xuất hiện cùng nhau trong đặc tả REST",
);
const roomForm=new FormData();
for(const [key,value] of Object.entries({roomName:" Phòng 102 ",campus:"cs1",buildingCode:"ta1",roomNumber:" 102 ",capacity:"100"})) roomForm.set(key,value);
const payload=roomInput(roomForm);
assert.equal(roomCodeFor(payload),"CS1-TA1-102");
assert.equal(payload.campus,"CS1");
assert.equal(payload.roomNumber,"102");
assert(!("roomType" in payload || "roomCode" in payload));
assert.deepEqual(validateRoom(payload,{}),{});
const invalidRoom=validateRoom({...payload,buildingCode:"B-",roomNumber:"2A",capacity:1.5},{});
assert.deepEqual(Object.keys(invalidRoom).sort(),["buildingCode","capacity","roomNumber"]);
const oldRoom={id:7,roomCode:"A201",buildingCode:"A",roomNumber:"201",roomName:"Phòng 201",roomType:"LECTURE",campus:"CS1",capacity:105,status:"ACTIVE" as const};
assert.equal(legacyRoomCodes([oldRoom]).get("A201"),"201-A");
assert.equal(legacyRoomCodes([oldRoom,{...oldRoom,id:8,roomCode:"201-A"}]).size,0);
assert.deepEqual(searchRooms([oldRoom,{...oldRoom,id:8,deleted:true}],{keyword:"201",campus:"cs1",buildingCode:"a",minCapacity:105,status:"ACTIVE"}).map(r=>r.id),[7]);
console.log("PASS: live method/path pairs match the REST specification, along with room payload and validation checks");

import { reconcileScheduledRooms } from "../src/services/academic/rooms";
import { roomCatalog } from "../src/data/mock/catalogs";
import { moduleClassResponses as scheduledFixtures } from "../src/data/mock/dtoFixtures";
const oldRooms = roomCatalog.map(r=>({...oldRoom,...r}));
const recovered = reconcileScheduledRooms(oldRooms,scheduledFixtures)!;
for(const c of recovered.classes) for(const slot of c.schedules)
  assert(recovered.rooms.some(r=>r.roomCode===slot.roomCode),slot.roomCode);
assert.equal(new Set(recovered.rooms.map(r=>r.id)).size,recovered.rooms.length);
assert.equal(reconcileScheduledRooms(recovered.rooms,recovered.classes),undefined);
assert.equal(recovered.rooms.find(r=>r.roomCode==="201-A")?.id,101);
console.log("PASS: every scheduled demo room is represented, IDs preserved, repeated migration is a no-op");

import { roomFitsClass } from "../src/services/academic/classPlanning";
assert.equal(roomFitsClass(oldRoom, oldRoom.capacity), true);
assert.equal(roomFitsClass(oldRoom, oldRoom.capacity+1), false);
assert.equal(roomFitsClass(oldRoom, 10, "LAB"), false);
assert.equal(roomFitsClass({...oldRoom, deleted:true}, 10), false);
assert.equal(roomFitsClass({...oldRoom, status:"INACTIVE"}, 10), false);

import {
  advisorBridgeError,
  advisorRequest,
  advisorStream,
  readAdvisorFrames,
  readSimulationFrames,
  simulationStream,
} from "../src/services/api/advisorClient";

const streamedRequestId = "a10a0741-04c5-467b-9bbc-d6c54f59b963";
const streamedSessionId = "9223372036854775807";
const streamedQuestion = "Tính điểm thi tối thiểu.";
const intentClassifiedEnvelope = {
  requestId: streamedRequestId,
  sequence: 2,
  sessionId: streamedSessionId,
  data: { displayMessage: "Đã xác định yêu cầu. Tiến hành xử lý tác vụ..." },
};
const intentPreviewEnvelope = {
  ...intentClassifiedEnvelope,
  sequence: 1,
  data: {
    displayMessage: "Mình sẽ xem mức điểm thi cần đạt.",
    text: "Mình sẽ xem mức điểm thi cần đạt.",
    replace: false,
  },
};
const handoffEnvelope = {
  ...intentPreviewEnvelope,
  sequence: 3,
  data: { displayMessage: "Mình sẽ đối chiếu từng môn.", text: "Mình sẽ đối chiếu từng môn.", replace: false },
};
const synthEnvelope = {
  ...intentClassifiedEnvelope,
  sequence: 4,
  data: { displayMessage: "Đang tổng hợp câu trả lời" },
};
const streamedEnvelope = {
  requestId: streamedRequestId,
  sequence: 7,
  sessionId: streamedSessionId,
  data: { delta: "Điểm thi" },
};
const previewEnvelope = { ...streamedEnvelope, sequence: 5, data: { text: "Điểm ", replace: false } };
const verifyingEnvelope = { ...streamedEnvelope, sequence: 6, data: { displayMessage: "Đang tổng hợp các nguồn thông tin…" } };
const streamBytes = new TextEncoder().encode(
  `event:agent.intent_preview\r\nid:1\r\ndata:${JSON.stringify(intentPreviewEnvelope)}\r\n\r\n` +
  `event:agent.intent_classified\r\nid:2\r\ndata:${JSON.stringify(intentClassifiedEnvelope)}\r\n\r\n` +
  `event:agent.intent_preview\r\nid:3\r\ndata:${JSON.stringify(handoffEnvelope)}\r\n\r\n` +
  `event:agent.synthesizing\r\nid:4\r\ndata:${JSON.stringify(synthEnvelope)}\r\n\r\n` +
  `event:text.preview\r\nid:5\r\ndata:${JSON.stringify(previewEnvelope)}\r\n\r\n` +
  `event:agent.verifying\r\nid:6\r\ndata:${JSON.stringify(verifyingEnvelope)}\r\n\r\n` +
  `event:text.delta\r\nid:7\r\ndata:${JSON.stringify(streamedEnvelope)}\r\n\r\n`,
);
async function withAdvisorToken<T>(call: (token: string) => Promise<T>) {
  return call("student-token");
}
const advisorSignal = new AbortController().signal;
const chatConfig = {
  defaultModel: "qwen3:8b",
  thinkDefault: false,
  models: [
    { name: "qwen3:8b", supportsThinking: true },
    { name: "other:latest", supportsThinking: false },
  ],
};
globalThis.fetch = async (url, init) => {
  assert.equal(String(url), "http://test.invalid/api/v1/ai/chat/config");
  assert.equal(init?.method ?? "GET", "GET");
  assert.equal(init?.cache, "no-store");
  assert.equal(init?.body, undefined);
  assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer student-token");
  return new Response(JSON.stringify({ success: true, data: chatConfig }));
};
assert.deepEqual(
  await advisorRequest({ operation: "chatConfig" }, withAdvisorToken, advisorSignal),
  chatConfig,
);

const streamedArgs = {
  clientRequestId: streamedRequestId,
  sessionId: streamedSessionId,
  message: streamedQuestion,
};
for (const choices of [
  {},
  { model: "qwen3:8b", think: true },
  { model: "other:latest", think: false },
  { model: null, think: null },
]) {
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), "http://test.invalid/api/v1/ai/chat/stream");
    assert.equal(init?.method, "POST");
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer student-token");
    assert.deepEqual(JSON.parse(String(init?.body)), { ...streamedArgs, ...choices });
    return new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        for (const byte of streamBytes) controller.enqueue(Uint8Array.of(byte));
        controller.close();
      },
    }), { headers: { "Content-Type": "text/event-stream" } });
  };
  const advisorBody = await advisorStream(
    { ...streamedArgs, ...choices, studentId: 123, context: { exam: true } },
    "student-token", advisorSignal,
  );
  const advisorFrames = [];
  for await (const frame of readAdvisorFrames(advisorBody)) advisorFrames.push(frame);
  assert.deepEqual(advisorFrames, [
    { event: "agent.intent_preview", data: intentPreviewEnvelope },
    { event: "agent.intent_classified", data: intentClassifiedEnvelope },
    { event: "agent.intent_preview", data: handoffEnvelope },
    { event: "agent.synthesizing", data: synthEnvelope },
    { event: "text.preview", data: previewEnvelope },
    { event: "agent.verifying", data: verifyingEnvelope },
    { event: "text.delta", data: streamedEnvelope },
  ]);
}

globalThis.fetch = async () => { throw new Error("Không được gửi lựa chọn không hợp lệ."); };
for (const [field, value] of [["model", ""], ["model", 42], ["think", "false"]] as const) {
  await assert.rejects(
    advisorStream({ ...streamedArgs, [field]: value }, "student-token", advisorSignal),
    (error: unknown) => error instanceof ApiError && error.code === 1001 && error.errors[0]?.field === field,
  );
}

globalThis.fetch = async () => new Response(
  JSON.stringify({ success: false, code: 4605 }),
  { status: 503, headers: { "Content-Type": "application/json" } },
);
await assert.rejects(
  advisorRequest({ operation: "chatConfig" }, withAdvisorToken, advisorSignal),
  (error: unknown) => error instanceof ApiError && error.code === 4605,
);

const whatIfArgs = { snapshotRef: "a".repeat(64), assumptions: [{ enrollmentId: 42, grade4: 0 }] };
globalThis.fetch = async (url, init) => {
  assert.equal(String(url), "http://test.invalid/api/v1/ai/what-if/preview");
  assert.equal(init?.method, "POST");
  assert.deepEqual(JSON.parse(String(init.body)), whatIfArgs);
  return new Response(JSON.stringify({ success: true, data: { semesterGpa: 0 } }));
};
assert.deepEqual(await advisorRequest(
  { operation: "preview", args: whatIfArgs }, withAdvisorToken, advisorSignal,
), { semesterGpa: 0 });
globalThis.fetch = async (url, init) => {
  assert.equal(String(url), "http://test.invalid/api/v1/ai/what-if/analyze");
  assert.equal(init?.method, "POST");
  assert.deepEqual(JSON.parse(String(init?.body)), whatIfArgs);
  return new Response(JSON.stringify({ success: false, code: 4613 }), {
    status: 503,
    headers: { "Content-Type": "application/json", "Retry-After": "10" },
  });
};
await assert.rejects(
  advisorRequest(
    { operation: "analyze", args: { ...whatIfArgs, model: "other:latest", think: true } },
    withAdvisorToken, advisorSignal,
  ),
  (error: unknown) => {
    const failure = advisorBridgeError(error, "analyze");
    return "code" in failure && failure.code === 4613 && /10 giây/.test(failure.message);
  },
);

let simulationSource!: ReadableStreamDefaultController<Uint8Array>;
const simulationAbort = new AbortController();
globalThis.fetch = async (url, init) => {
  assert.equal(String(url), "http://test.invalid/api/v1/ai/what-if/analyze/stream");
  assert.equal(init?.method, "POST");
  assert.equal(init?.signal, simulationAbort.signal);
  const headers = new Headers(init?.headers);
  assert.equal(headers.get("Authorization"), "Bearer student-token");
  assert.equal(headers.get("Content-Type"), "application/json");
  assert.equal(headers.get("Accept"), "text/event-stream, application/json");
  assert.deepEqual(JSON.parse(String(init?.body)), whatIfArgs);
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      simulationSource = controller;
    },
  }), { headers: { "Content-Type": "text/event-stream; charset=UTF-8" } });
};
const simulationBody = await simulationStream(whatIfArgs, "student-token", simulationAbort.signal);
const simulationFrames = readSimulationFrames(simulationBody, simulationAbort.signal);
const gpa = { snapshotRef: whatIfArgs.snapshotRef, semesterGpa: 0 };
const summary = "GPA kỳ dự kiến là 0.00.";
const firstComment = " Gợi ý  học tập:\n";
const nextComment = "  Xem lại <b>môn học</b>.";
const sendSimulation = (text: string) => {
  for (const byte of new TextEncoder().encode(text))
    simulationSource.enqueue(Uint8Array.of(byte));
};
sendSimulation(
  `event: simulation.preview\r\ndata: ${JSON.stringify({ preview: gpa, summary })}\r\n\r\n` +
  ": keep-alive\r\n\r\n" +
  `event: simulation.delta\ndata: ${JSON.stringify({ text: firstComment })}\n\n`,
);
assert.deepEqual((await simulationFrames.next()).value, {
  event: "simulation.preview", data: { preview: gpa, summary },
});
assert.deepEqual((await simulationFrames.next()).value, {
  event: "simulation.delta", data: { text: firstComment },
});
sendSimulation(
  `event:simulation.delta\rdata:${JSON.stringify({ text: nextComment })}\r\r` +
  "event: simulation.completed\ndata: {}\n\n",
);
assert.deepEqual((await simulationFrames.next()).value, {
  event: "simulation.delta", data: { text: nextComment },
});
assert.deepEqual((await simulationFrames.next()).value, {
  event: "simulation.completed", data: {},
});
const remainingFrames = simulationFrames.next();
simulationAbort.abort();
assert.equal((await remainingFrames).done, true);
assert.equal(simulationBody.locked, false);

globalThis.fetch = async () => Response.json({ success: false, code: 4009 }, { status: 401 });
await assert.rejects(
  simulationStream(whatIfArgs, "student-token", advisorSignal),
  (error: unknown) => error instanceof ApiError && error.status === 401 && error.code === 4009,
);

await assert.rejects(advisorRequest(
  { operation: "session", args: { sessionId: "../admin" } }, withAdvisorToken, advisorSignal,
));
console.log("PASS: authenticated model config, Advisor SSE choices and synthesis, independent What-If requests");

const sessionSummary = {
  sessionId: streamedSessionId, title: "Học vụ cá nhân", pinned: false, topicType: "KNOWLEDGE",
  startedAt: "2026-11-28T08:00:00", lastMessageAt: "2026-11-28T09:00:00", lastMessage: "Lập kế hoạch học tập",
};
globalThis.fetch = async (url, init) => {
  const searchUrl = new URL(String(url));
  assert.equal(searchUrl.pathname, "/api/v1/ai/sessions");
  assert.deepEqual(Object.fromEntries(searchUrl.searchParams), {
    page: "2", size: "20", keyword: "Học vụ", fromDate: "2026-11-01", toDate: "2026-11-28",
  });
  assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer student-token");
  assert.equal(init?.cache, "no-store");
  return new Response(JSON.stringify({ success: true, data: { content: [sessionSummary], last: true } }));
};
assert.deepEqual(await advisorRequest({ operation: "sessions", args: {
  page: 2, size: 20, keyword: "  Học vụ  ", fromDate: "2026-11-01", toDate: "2026-11-28", userId: 123,
} }, withAdvisorToken, advisorSignal), { content: [sessionSummary], last: true });

globalThis.fetch = async (url, init) => {
  assert.equal(String(url), `http://test.invalid/api/v1/ai/sessions/${streamedSessionId}/title`);
  assert.equal(init?.method, "PATCH");
  assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer student-token");
  assert.deepEqual(JSON.parse(String(init?.body)), { title: "Học vụ cá nhân" });
  return new Response(JSON.stringify({ success: true, data: sessionSummary }));
};
assert.deepEqual(await advisorRequest({ operation: "renameSession", args: {
  sessionId: streamedSessionId, title: "  Học   vụ cá nhân  ", userId: 123, pinned: true,
} }, withAdvisorToken, advisorSignal), sessionSummary);

for (const pinned of [true, false]) {
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), `http://test.invalid/api/v1/ai/sessions/${streamedSessionId}/pin`);
    assert.equal(init?.method, "PATCH");
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer student-token");
    assert.deepEqual(JSON.parse(String(init?.body)), { pinned });
    return new Response(JSON.stringify({ success: true, data: { ...sessionSummary, pinned } }));
  };
  assert.deepEqual(await advisorRequest({ operation: "updateSessionPin", args: {
    sessionId: streamedSessionId, pinned, title: "Không gửi tên trong body ghim", userId: 123,
  } }, withAdvisorToken, advisorSignal), { ...sessionSummary, pinned });
}

globalThis.fetch = async (url, init) => {
  assert.equal(String(url), `http://test.invalid/api/v1/ai/sessions/${streamedSessionId}`);
  assert.equal(init?.method, "DELETE");
  assert.equal(init?.body, undefined);
  assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer student-token");
  return new Response(JSON.stringify({ success: true }), { status: 200 });
};
assert.equal(await advisorRequest({ operation: "deleteSession", args: {
  sessionId: streamedSessionId, userId: 123,
} }, withAdvisorToken, advisorSignal), undefined);

globalThis.fetch = async () => { throw new Error("Không được gửi request với đầu vào không hợp lệ."); };
for (const title of [undefined, null, 10, [], " \n ", "a".repeat(254) + "🙂"]) {
  await assert.rejects(advisorRequest({ operation: "renameSession", args: { sessionId: streamedSessionId, title } },
    withAdvisorToken, advisorSignal), (error: unknown) => error instanceof ApiError && error.code === 1001);
}
for (const pinned of [undefined, null, "true", 1, [], {}]) {
  await assert.rejects(advisorRequest({ operation: "updateSessionPin", args: { sessionId: streamedSessionId, pinned } },
    withAdvisorToken, advisorSignal), (error: unknown) => error instanceof ApiError && error.code === 1001);
}
await assert.rejects(advisorRequest({ operation: "deleteSession", args: { sessionId: "../admin" } },
  withAdvisorToken, advisorSignal));
const titleFieldErrors = [{ field: "title", message: "Tên hội thoại không hợp lệ." }];
const invalidTitle = advisorBridgeError(new ApiError("Dữ liệu không hợp lệ.", 400, 1001, titleFieldErrors));
assert.ok("errors" in invalidTitle);
assert.deepEqual(invalidTitle.errors, titleFieldErrors);
console.log("PASS: tìm hội thoại, chuẩn hóa tên, ghim/bỏ ghim, xóa HTTP 200 và validation đúng contract");
