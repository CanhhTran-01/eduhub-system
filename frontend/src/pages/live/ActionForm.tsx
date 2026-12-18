import type {
  FacultyResponse,
  CreateStudentResponse,
  CreateLecturerResponse,
  SubjectSimpleResponse,
} from "../../services/api/backendContract";
import { TeachingSubjectPicker } from "./TeachingSubjectPicker";
import {
  Detail,
  EditForm,
  str,
  type Field,
} from "../../components/academic-admin/AcademicUI";
import { PrerequisiteChoices } from "../academic-admin/SubjectsPage";
import type {
  ModuleClassCapacityResponse,
  SubjectResponse,
} from "../../services/api/backendContract";
import { useCallback, useState } from "react";
import { accountEmailOutcome } from "./accountFeedback";
import { operationActions } from "./operationActions";
import { ApiError } from "../../services/api/httpClient";
import { formatScore } from "../../utils/formatScore";
import { formatDate, formatDateTime } from "../../utils/formatDate";
import {
  formatTargetGpaInput,
  validateTarget,
} from "../../utils/profileValidation";
import { semesterWireName } from "../../services/api/eduApi";
import {
  displaySemesterDate,
  semesterCreationNotice,
  semesterFormName,
  semesterNameExample,
  semesterStartNotice,
} from "../../utils/semesterValidation";
import { validDate } from "../../utils/timetable";
import { today } from "../../context/AcademicContext";
import { names, labels, type Action, type Row } from "./catalog";
import { readAllPages, useLiveRequest } from "./client";
import { DataStatus, useLiveData } from "./LiveData";
import {
  AdministrativeClassSelect,
  useAdministrativeClassScopes,
} from "./AdministrativeClassSelect";
import "./action-form.css";

const createSections: Partial<Record<Action["op"], Record<string, string>>> = {
  studentCreate: {
    fullName: "Thông tin cá nhân",
    dateOfBirth: "Thông tin cá nhân",
    gender: "Thông tin cá nhân",
    citizenId: "Thông tin cá nhân",
    email: "Liên hệ",
    phone: "Liên hệ",
    majorId: "Thông tin đào tạo",
    cohortId: "Thông tin đào tạo",
    trainingType: "Thông tin đào tạo",
    entranceScore: "Thông tin đào tạo",
    reason: "Thông tin đào tạo",
  },
  lecturerCreate: {
    fullName: "Thông tin cá nhân",
    dateOfBirth: "Thông tin cá nhân",
    citizenId: "Thông tin cá nhân",
    email: "Liên hệ",
    phone: "Liên hệ",
    facultyId: "Thông tin công tác",
    recruitmentYear: "Thông tin công tác",
    reason: "Thông tin công tác",
  },
  lecturerUpdate: {
    fullName: "Thông tin cá nhân",
    dateOfBirth: "Thông tin cá nhân",
    citizenId: "Thông tin cá nhân",
    email: "Liên hệ",
    phone: "Liên hệ",
    reason: "Ghi nhận cập nhật",
  },
  semesterCreate: {
    semesterName: "Thông tin kỳ học",
    registrationStart: "Thời gian đăng ký",
    registrationEnd: "Thời gian đăng ký",
    startDate: "Thời gian học",
    endDate: "Thời gian học",
  },
  subjectCreate: {
    subjectName: "Thông tin học phần",
    credits: "Khối lượng học tập",
    totalTeachingPeriods: "Khối lượng học tập",
    description: "Khối lượng học tập",
  },
};
const createSubmit: Partial<Record<Action["op"], string>> = {
  studentCreate: "Thêm sinh viên",
  lecturerCreate: "Thêm giảng viên",
  semesterCreate: "Tạo kỳ học",
  subjectCreate: "Thêm học phần",
};
const regularTrainingType = "CHINH_QUY";
const studentTrainingOptions = [
  regularTrainingType,
  "LIEN_THONG",
  "VAN_BANG_2",
].map((value) => ({
  value,
  label: labels[value],
  disabled: value !== regularTrainingType,
}));

export function errorMap(e: unknown) {
  const fields: Record<string, string> = {};
  if (e instanceof ApiError)
    for (const item of e.errors)
      fields[item.field] = [fields[item.field], item.message]
        .filter(Boolean)
        .join(" ");
  return fields;
}

const dateFields = [
  "dateOfBirth",
  "registrationStart",
  "registrationEnd",
  "startDate",
  "endDate",
];

function displayFieldDate(key: string, value: unknown) {
  if (typeof value !== "string") return;
  if (dateFields.includes(key)) return formatDate(value);
  if (key === "createdAt" || key === "updatedAt") {
    return formatDateTime(value, "UTC");
  }
}

export function show(key: string, v: unknown): string {
  if (v == null || v === "") return "—";
  if (Array.isArray(v))
    return (
      v
        .map((x) =>
          x && typeof x === "object"
            ? (x.subjectName ??
              Object.entries(x)
                .map(([field, value]) => displayFieldDate(field, value) ?? value)
                .join(" · "))
            : x,
        )
        .join(", ") || "—"
    );
  if (typeof v === "boolean") return v ? "Có" : "Không";
  if (["entranceScore", "targetGpa", "semesterTargetGpa"].includes(key))
    return formatScore(
      typeof v === "number" || typeof v === "string" ? v : null,
    );
  if (key === "semesterName") return semesterFormName(String(v));
  return displayFieldDate(key, v) ?? labels[String(v)] ?? String(v);
}
export const fieldType = (k: string) =>
  (k.endsWith("Id") && k !== "citizenId") ||
  [
    "entranceScore",
    "maxCapacity",
    "credits",
    "totalTeachingPeriods",
    "recruitmentYear",
  ].includes(k)
    ? "number"
    : dateFields.includes(k)
      ? "date"
      : k === "email"
        ? "email"
        : "text";
function initial(k: string, row: Row) {
  if (k === "prerequisiteSubjectIds")
    return ((row.prerequisites as Row[]) ?? []).map((x) => x.id).join(", ");
  if (k === "semesterName" && row[k]) return semesterFormName(String(row[k]));
  if (k === "targetGpa") return formatTargetGpaInput(String(row[k] ?? ""));
  if (["reason", "statusReason"].includes(k)) return "";
  return String(row[k] ?? "");
}
export function ActionForm({
  action,
  row = {},
  done,
  cancel,
  showTitle = true,
  onBusyChange,
  semesterCreation,
}: {
  action: Action;
  row?: Row;
  done: () => Promise<boolean>;
  cancel: () => void;
  showTitle?: boolean;
  onBusyChange?: (busy: boolean) => void;
  semesterCreation?: {
    earliestCreationDate?: string;
    minimumStartDate?: string;
    onRejected: (date?: string) => void;
  };
}) {
  const request = useLiveRequest();
  const subjectAction = action.op === "subjectDeactivate" || action.op === "subjectDelete";
  const [serverStartDate, setServerStartDate] = useState<string>();
  const minimumStartDate = serverStartDate ?? semesterCreation?.minimumStartDate;
  const needsCapacity = action.op === "moduleClassUpdate";
  const [capacityRevision, retryCapacity] = useState(0);
  const loadCapacity = useCallback(
    () => request<ModuleClassCapacityResponse>("moduleClassConfiguration"),
    [request],
  );
  const capacity = useLiveData(
    needsCapacity ? loadCapacity : undefined,
    capacityRevision,
  );
  const lecturerSubjects = ["lecturerCreate", "lecturerUpdate"].includes(
    action.op,
  );
  const editingLecturer = action.op === "lecturerUpdate";
  const isPrereq = action.op === "subjectSetPrerequisites";
  const studentClassForm = action.op === "studentCreate";
  const scopes = useAdministrativeClassScopes(studentClassForm);
  const [classScope, setClassScope] = useState({ majorId: "", cohortId: "" });
  const initialSubjects =
    ((lecturerSubjects ? row.teachingSubjects : row.prerequisites) as
      SubjectSimpleResponse[] | undefined) ?? [];
  const [selected, setSelected] = useState(() =>
    initialSubjects.map(({ id }) => id),
  );
  const [subjectRevision, retrySubjects] = useState(0);
  const loadSubjects = useCallback(
    (active: () => boolean) =>
      readAllPages<SubjectResponse>(
        request,
        "subjectsSearch",
        new URLSearchParams({ status: "ACTIVE" }),
        active,
      ),
    [request],
  );
  const subjectCatalog = useLiveData(
    isPrereq || lecturerSubjects ? loadSubjects : undefined,
    subjectRevision,
  );
  const options = subjectCatalog?.data;
  const loadError = subjectCatalog?.error;
  const activeSubjectIds = new Set(options?.map(({ id }) => id));
  const historicalSubjects = initialSubjects.filter(
    ({ id }) => !activeSubjectIds.has(id),
  );
  const [facultyRevision, retryFaculties] = useState(0);
  const loadFaculties = useCallback(
    () => request<FacultyResponse[]>("facultyOptions"),
    [request],
  );
  const faculties = useLiveData(
    action.op === "lecturerCreate" ? loadFaculties : undefined,
    facultyRevision,
  );
  const fields: Field[] = action.fields
    .filter(
      (f) =>
        f !== "prerequisiteSubjectIds" &&
        !f.startsWith("teachingSubjectIds") &&
        !(studentClassForm && f.replace("!", "") === "administrativeClassId"),
    )
    .map((f) => {
      const key = f.replace("!", "");
      const fixedTrainingType = studentClassForm && key === "trainingType";
      const isNewSemesterName =
        action.op === "semesterCreate" && key === "semesterName";
      return {
        key,
        section: createSections[action.op]?.[key],
        wide:
          !!createSections[action.op] &&
          ["reason", "description", "semesterName"].includes(key),
        label: isNewSemesterName
          ? "Kì học"
          : (
              { facultyId: "Khoa", majorId: "Ngành", cohortId: "Khóa" } as Record<
                string,
                string
              >
            )[key] ?? names[key],
        placeholder: isNewSemesterName
          ? `Ví dụ: ${semesterNameExample}`
          : undefined,
        type: key === "targetGpa" ? "target-gpa" : fieldType(key),
        required: f.endsWith("!"),
        max:
          key === "maxCapacity" ? capacity?.data?.maximumCapacity : undefined,
        hint:
          key === "citizenId" && action.op === "studentCreate"
            ? "Nhập đủ 12 chữ số CCCD, giữ nguyên số 0 ở đầu."
            : undefined,
        value: fixedTrainingType ? regularTrainingType : initial(key, row),
        hidePlaceholder: fixedTrainingType,
        step: key === "entranceScore" ? "0.01" : "1",
        options:
          key === "facultyId"
            ? (faculties?.data ?? [])
                .filter((item) => item.active)
                .map((item) => ({
                  value: String(item.id),
                  label: item.facultyName,
                }))
            : key === "majorId" && studentClassForm
              ? scopes.majorOptions
              : key === "cohortId" && studentClassForm
                ? scopes.cohortOptions
                : fixedTrainingType
                  ? studentTrainingOptions
                  : undefined,
      };
    });
  function parse(f: FormData) {
    const body: Row = {},
      err: Record<string, string> = {};
    for (const field of action.fields) {
      const k = field.replace("!", ""),
        raw = String(f.get(k) ?? "").trim(),
        type = fieldType(k);
      if (k === "teachingSubjectIds") {
        const unchanged =
          selected.length === initialSubjects.length &&
          initialSubjects.every(({ id }) => selected.includes(id));
        if (editingLecturer && unchanged) continue;
        if (!options)
          err._form = "Hãy tải danh mục học phần trước khi lưu danh sách.";
        else if (!selected.length)
          err._form = "Chọn ít nhất một học phần giảng dạy.";
        else if (selected.some((subjectId) => !activeSubjectIds.has(subjectId)))
          err._form =
            "Hãy bỏ các học phần ngoài danh mục đang mở trước khi lưu danh sách mới.";
        else body[k] = selected;
        continue;
      }
      if (field.endsWith("!") && !raw) err[k] = "Vui lòng điền trường này.";
      if (k === "prerequisiteSubjectIds") {
        body[k] = selected;
        continue;
      }
      if (
        ["studentUpdate", "myStudentUpdate", "lecturerUpdate"].includes(
          action.op,
        ) &&
        (k === "targetGpa" ? formatTargetGpaInput(raw) : raw) ===
          initial(k, row).trim()
      )
        continue;
      const limitedReason =
        (k === "reason" &&
          (lecturerSubjects || action.op === "studentCreate")) ||
        k === "statusReason";
      if (
        (limitedReason && raw.length > 500) ||
        (["fullName", "email", "citizenId", "phone"].includes(k) &&
          raw.length > 255)
      )
        err[k] = "Nội dung vượt quá độ dài cho phép.";
      if (!raw) {
        if (editingLecturer) {
          if (k === "email" || k === "phone") body[k] = "";
          if (k === "fullName" || k === "citizenId")
            err[k] = "Vui lòng nhập thông tin hợp lệ.";
          continue;
        }
        if (action.op === "studentUpdate" && ["email", "fullName"].includes(k))
          err[k] = "Vui lòng nhập thông tin hợp lệ.";
        if (action.op === "myStudentUpdate") body[k] = null;
        else if (action.op === "subjectUpdate" && k === "description")
          body[k] = null;
        else if (
          [
            "academicWarningReason",
            "academicWarningStatus",
            "description",
          ].includes(k)
        )
          body[k] = "";
        continue;
      }
      if (k === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw))
        err[k] = "Email chưa hợp lệ.";
      if (
        k === "phone" &&
        !lecturerSubjects &&
        !/^(?:0|\+84)(?:3[2-9]|5[25689]|7[06-9]|8[1-9]|9[0-9])\d{7}$/.test(raw)
      )
        err[k] = "Số điện thoại di động Việt Nam chưa hợp lệ.";
      if (k === "targetGpa") {
        const message = validateTarget(raw);
        if (message) err[k] = message;
        else body[k] = Number(formatTargetGpaInput(raw));
      } else if (lecturerSubjects && k === "citizenId") {
        const citizenId = raw.replace(/\s/g, "");
        if (!/^\d{12}$/.test(citizenId))
          err[k] = "CCCD phải có đúng 12 chữ số.";
        body[k] = citizenId;
      } else if (type === "number") {
        const n = Number(raw);
        if (
          !Number.isFinite(n) ||
          n < 0 ||
          ((k.endsWith("Id") ||
            k === "credits" ||
            k === "maxCapacity" ||
            k === "totalTeachingPeriods") &&
            (!Number.isSafeInteger(n) || n < 1)) ||
          (k === "credits" && n > 5) ||
          (k === "maxCapacity" &&
            capacity?.data &&
            n > capacity.data.maximumCapacity) ||
          (k === "recruitmentYear" && (n < 1000 || !/^\d{4}$/.test(raw)))
        )
          err[k] = "Giá trị ngoài phạm vi cho phép.";
        body[k] = n;
      } else if (k === "semesterName") {
        try {
          body[k] = semesterWireName(raw);
        } catch {
          err[k] = `Nhập theo dạng ${semesterNameExample}, với hai năm liên tiếp.`;
        }
      } else body[k] = raw;
    }
    if (body.registrationStart) {
      for (const [a, b] of [
        ["registrationStart", "registrationEnd"],
        ["registrationEnd", "startDate"],
        ["startDate", "endDate"],
      ])
        if (String(body[a]) >= String(body[b]))
          err[b] = "Ngày này phải sau " + names[a].toLowerCase() + ".";
    }
    if (minimumStartDate && validDate(String(body.startDate)) && String(body.startDate) < minimumStartDate)
      err.startDate = semesterStartNotice(minimumStartDate);
    if (
      (lecturerSubjects || action.op === "studentUpdate") &&
      body.dateOfBirth &&
      String(body.dateOfBirth) >= new Date().toLocaleDateString("sv-SE")
    )
      err.dateOfBirth = "Ngày sinh phải trong quá khứ.";
    return { err, body };
  }
  function reviewSemesterDates(data: FormData) {
    const changes = (["startDate", "endDate"] as const).flatMap((key) => {
      const previousDate = initial(key, row);
      const nextDate = str(data, key);
      if (nextDate === previousDate) return [];
      const previous = validDate(previousDate) ? displaySemesterDate(previousDate) : "—";
      return [[names[key], `${previous} → ${displaySemesterDate(nextDate)}`] as [string, string]];
    });
    if (!changes.length) return;
    return {
      title: "Xác nhận đổi ngày học",
      content: (
        <>
          <p>Thay đổi ngày học có thể ảnh hưởng đến lịch của các lớp trong kỳ {show("semesterCode", row.semesterCode)}.</p>
          <Detail items={changes} />
        </>
      ),
      submit: "Xác nhận đổi ngày",
    };
  }
  return (
    <>
      {showTitle && (
        <h2>
          {action.title}
          {!subjectAction && (row.studentCode || row.subjectCode || row.moduleClassCode)
            ? " · " +
              String(row.studentCode || row.subjectCode || row.moduleClassCode)
            : ""}
        </h2>
      )}
      {subjectAction && (
        <>
          <p><strong>{show("subjectCode", row.subjectCode)} · {show("subjectName", row.subjectName)}</strong></p>
          <p>
            {action.op === "subjectDelete"
              ? "Học phần sẽ bị xóa khỏi danh mục. Hệ thống vẫn lưu lịch sử học phần."
              : "Học phần sẽ chuyển sang trạng thái ngừng sử dụng và không thể dùng để mở lớp mới."}
          </p>
        </>
      )}
      {studentClassForm && scopes.loading && !scopes.error && (
        <DataStatus variant="form" rows={2} />
      )}
      {studentClassForm && scopes.error && (
        <p role="alert">
          {scopes.error}{" "}
          <button type="button" className="btn" onClick={scopes.retry}>
            Tải lại ngành và khóa
          </button>
        </p>
      )}
      {action.op === "lecturerCreate" && (
        <>
          {!faculties && <DataStatus variant="list" rows={3} />}
          {faculties?.error && (
            <p role="alert">
              {faculties.error}{" "}
              <button
                type="button"
                className="btn"
                onClick={() => retryFaculties((n) => n + 1)}
              >
                Tải lại khoa
              </button>
            </p>
          )}
          {faculties?.data && !faculties.data.some(({ active }) => active) && (
            <p>Chưa có khoa đang hoạt động để thêm giảng viên.</p>
          )}
        </>
      )}
      {needsCapacity && !capacity?.data ? (
        <>
          <DataStatus error={capacity?.error} variant="form" rows={3} />
          {capacity?.error && (
            <button className="btn" onClick={() => retryCapacity((n) => n + 1)}>
              Thử lại
            </button>
          )}
          <button className="btn" onClick={cancel}>
            Đóng
          </button>
        </>
      ) : isPrereq && !options ? (
        <>
          <DataStatus error={loadError} variant="list" rows={4} />
          {loadError && (
            <button
              type="button"
              className="btn"
              onClick={() => retrySubjects((n) => n + 1)}
            >
              Thử lại
            </button>
          )}
          <button className="btn" onClick={cancel}>
            Đóng
          </button>
        </>
      ) : (
        <EditForm
          fields={fields}
          onBusyChange={onBusyChange}
          onValuesChange={
            studentClassForm
              ? (data) =>
                  setClassScope({
                    majorId: String(data.get("majorId") ?? ""),
                    cohortId: String(data.get("cohortId") ?? ""),
                  })
              : undefined
          }
          close={cancel}
          submit={
            createSubmit[action.op] ??
            (subjectAction
              ? action.title
              : isPrereq
                ? "Lưu môn tiên quyết"
                : action.fields.length
                  ? "Lưu thay đổi"
                  : "Xác nhận")
          }
          confirmSave={action.op === "semesterUpdate" ? reviewSemesterDates : undefined}
          validate={(f, errors) => {
            if (lecturerSubjects) {
              // Áp dụng quy tắc của hồ sơ giảng viên và giữ nguyên dữ liệu cũ.
              delete errors.phone;
              delete errors.citizenId;
              if (editingLecturer)
                for (const { key } of fields)
                  if (
                    String(f.get(key) ?? "").trim() === initial(key, row).trim()
                  )
                    delete errors[key];
            }
            for (const [key, text] of Object.entries(parse(f).err))
              errors[key] = [text];
            if (
              action.op === "studentCreate" &&
              !f.get("administrativeClassId")
            )
              errors._form = ["Chọn ngành, khóa và lớp hành chính hợp lệ."];
            if (semesterCreation?.earliestCreationDate && today() < semesterCreation.earliestCreationDate)
              errors._form = [semesterCreationNotice(semesterCreation.earliestCreationDate)];
            return errors;
          }}
          operationLabel={operationActions[action.op]}
          save={async (f, operation, confirmed) => {
            const { body } = parse(f);
            if (subjectAction) body.confirmed = true;
            if (action.op === "semesterUpdate" && confirmed) body.confirmDateChange = true;
            type ActionResult = Partial<
              Pick<CreateStudentResponse | CreateLecturerResponse, "warnings" | "notificationStatus">
            >;
            let result: ActionResult | undefined;
            try {
              result = await request<ActionResult | undefined>(
                action.op, row.id as number, action.fields.length ? body : undefined,
              );
            } catch (error) {
              if (semesterCreation && error instanceof ApiError && error.status === 409) {
                if (error.code === 4343) {
                  const date = error.errors.find(({ field }) => field === "earliestCreationDate")?.message;
                  semesterCreation.onRejected(validDate(date) ? date : undefined);
                  if (validDate(date)) {
                    operation?.finish(semesterCreationNotice(date), "warning", "Chưa thể tạo kỳ học");
                    cancel();
                    return;
                  }
                }
                if (error.code === 4344) {
                  const detail = error.errors.find(({ field }) => field === "startDate");
                  if (detail && validDate(detail.message)) {
                    setServerStartDate(detail.message);
                    detail.message = semesterStartNotice(detail.message);
                  }
                  semesterCreation.onRejected();
                }
              }
              throw error;
            }
            const refreshed = await done();
            const outcome = accountEmailOutcome(
              result?.notificationStatus,
              Boolean(body.email),
              Array.isArray(result?.warnings) ? result.warnings : [],
            );
            const description = [
              outcome.message,
              !refreshed
                ? "Đã lưu thay đổi, nhưng chưa tải lại được danh sách mới."
                : "",
            ]
              .filter(Boolean)
              .join(" ");
            operation?.finish(
              description,
              outcome.warning || !refreshed ? "warning" : "success",
              `Đã ${operationActions[action.op]}`,
              { details: outcome.details },
            );
          }}
        >
          {studentClassForm && (
            <section className="student-class-picker">
              <h3>Chọn lớp hành chính</h3>
              <label>
                Lớp hành chính *
                <AdministrativeClassSelect
                  key={`${classScope.majorId}:${classScope.cohortId}`}
                  majorId={classScope.majorId}
                  cohortId={classScope.cohortId}
                  name="administrativeClassId"
                  required
                />
              </label>
            </section>
          )}
          {action.op === "studentUpdate" && (
            <p className="muted">
              Chuyển lớp và đánh giá cảnh báo học vụ chưa được hỗ trợ trong biểu
              mẫu này.
            </p>
          )}
          {lecturerSubjects && (
            <>
              {options ? (
                <TeachingSubjectPicker
                  subjects={options}
                  historicalSubjects={historicalSubjects}
                  selected={selected}
                  onChange={setSelected}
                />
              ) : (
                <section className="teaching-picker">
                  <h3>Học phần có thể giảng dạy</h3>
                  <DataStatus error={loadError} variant="list" rows={4} />
                  {loadError && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => retrySubjects((n) => n + 1)}
                    >
                      Tải lại học phần
                    </button>
                  )}
                </section>
              )}
            </>
          )}
          {isPrereq && (
            <PrerequisiteChoices
              subjects={(options ?? []).filter((s) => s.id !== row.id)}
              selected={selected}
              setSelected={setSelected}
            />
          )}
        </EditForm>
      )}
    </>
  );
}
