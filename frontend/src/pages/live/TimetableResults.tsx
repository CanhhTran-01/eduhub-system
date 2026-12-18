import { useId, useState, type ComponentProps } from "react";
import { Maximize2 } from "lucide-react";
import type {
  ModuleClassResponse,
  TimetablePlanResponse,
} from "../../services/api/backendContract";
import { Pager } from "../../components/academic-admin/AcademicUI";
import { StatusBadge } from "../../components/common";
import { useTabIndicator } from "../../hooks/useTabIndicator";
import { displaySemesterDate } from "../../utils/semesterValidation";
import { getStatus } from "../../utils/statusLabels";
import { DataTable } from "./LiveData";
import {
  matchesTimetableSearch,
  TimetableListDialog,
} from "./TimetableListDialog";
import { timetablePreview } from "./timetableWorkflow";

const PREVIEW_SIZE = 5;
const PAGE_SIZE = 20;

type TableProps = ComponentProps<typeof DataTable>;
type TimetableRow = TableProps["rows"][number] & { searchText?: string };
type TimetableTableData = Omit<TableProps, "rows"> & { rows: TimetableRow[] };

function PaginatedTimetable({ rows, ...table }: TimetableTableData) {
  const [page, setPage] = useState(0);
  const currentPage = Math.min(
    page,
    Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1),
  );
  return (
    <>
      <DataTable
        key={currentPage}
        {...table}
        rows={rows.slice(
          currentPage * PAGE_SIZE,
          (currentPage + 1) * PAGE_SIZE,
        )}
      />
      {rows.length > PAGE_SIZE ? (
        <Pager
          total={rows.length}
          page={currentPage}
          setPage={setPage}
          size={PAGE_SIZE}
        />
      ) : (
        <p className="timetable-dialog-result-count" role="status">
          {rows.length} kết quả
        </p>
      )}
    </>
  );
}

function TimetableResultDialog({
  title,
  subtitle,
  table,
  onClose,
}: {
  title: string;
  subtitle?: string;
  table: TimetableTableData;
  onClose: () => void;
}) {
  return (
    <TimetableListDialog title={title} subtitle={subtitle} onClose={onClose}>
      {(terms) => {
        const rows = terms.length
          ? table.rows.filter(({ searchText, cells }) =>
              matchesTimetableSearch(
                terms,
                searchText,
                ...cells.filter(
                  (cell) =>
                    typeof cell === "string" || typeof cell === "number",
                ),
              ),
            )
          : table.rows;

        return (
          <PaginatedTimetable
            key={terms.join(" ")}
            {...table}
            rows={rows}
            emptyMessage={
              terms.length
                ? "Không tìm thấy kết quả phù hợp."
                : table.emptyMessage
            }
          />
        );
      }}
    </TimetableListDialog>
  );
}

type TimetableList = TimetableTableData & {
  id: string;
  label: string;
  title?: string;
  unit: string;
};

function TimetableListTabs({ lists }: { lists: TimetableList[] }) {
  const scope = useId();
  const [selected, setSelected] = useState(
    () => (lists.find((list) => list.rows.length > 0) ?? lists[0])?.id,
  );
  const [expanded, setExpanded] = useState<string>();
  const tabs = useTabIndicator(selected ?? "");
  const current = lists.find((list) => list.id === selected) ?? lists[0];
  const fullList = lists.find((list) => list.id === expanded);

  return (
    <div className="timetable-results timetable-list-tabs">
      <div
        ref={tabs}
        className="timetable-preview-tabs"
        role="tablist"
        aria-label="Danh sách xếp lịch"
        data-slide-tabs
      >
        {lists.map((list, index) => (
          <button
            key={list.id}
            id={`${scope}-tab-${list.id}`}
            type="button"
            role="tab"
            aria-selected={current?.id === list.id}
            aria-controls={`${scope}-panel-${list.id}`}
            tabIndex={current?.id === list.id ? 0 : -1}
            onClick={() => setSelected(list.id)}
            onKeyDown={(event) => {
              let next: number;
              switch (event.key) {
                case "ArrowRight":
                  next = (index + 1) % lists.length;
                  break;
                case "ArrowLeft":
                  next = (index - 1 + lists.length) % lists.length;
                  break;
                case "Home":
                  next = 0;
                  break;
                case "End":
                  next = lists.length - 1;
                  break;
                default:
                  return;
              }
              event.preventDefault();
              setSelected(lists[next].id);
              tabs.current
                ?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
                [next]?.focus();
            }}
          >
            {list.label}
            <span className="timetable-tab-count">{list.rows.length}</span>
          </button>
        ))}
        <span className="portal-tab-indicator" aria-hidden="true" />
      </div>
      {lists.map((list) => (
        <section
          key={list.id}
          id={`${scope}-panel-${list.id}`}
          className="timetable-preview-panel"
          role="tabpanel"
          aria-labelledby={`${scope}-tab-${list.id}`}
          tabIndex={0}
          hidden={current?.id !== list.id}
        >
          <DataTable
            headers={list.headers}
            rows={list.rows.slice(0, PREVIEW_SIZE)}
            emptyMessage={list.emptyMessage}
          />
          <div className="timetable-preview-footer">
            <p>
              Hiển thị {Math.min(PREVIEW_SIZE, list.rows.length)} /{" "}
              {list.rows.length} {list.unit}
            </p>
            {list.rows.length > 0 && (
              <button
                type="button"
                className="btn"
                aria-haspopup="dialog"
                onClick={() => setExpanded(list.id)}
              >
                <Maximize2 size={15} aria-hidden="true" />
                Xem toàn bộ ({list.rows.length})
              </button>
            )}
          </div>
        </section>
      ))}
      {fullList && (
        <TimetableResultDialog
          title={fullList.title ?? fullList.label}
          table={fullList}
          onClose={() => setExpanded(undefined)}
        />
      )}
    </div>
  );
}

type Meeting = {
  id: string;
  date: string | null;
  dateLabel: string;
  period: number;
  timeLabel: string;
  classCode: string;
  subject: string | null;
  subjectCode?: string | null;
  lecturer: string | null;
  room: string | null;
  status?: ModuleClassResponse["status"];
};

function timeLabel(session: {
  startTime: string | null;
  endTime: string | null;
  lessonOrderStart: number;
  lessonOrderEnd: number;
}) {
  const { startTime, endTime, lessonOrderStart, lessonOrderEnd } = session;
  return startTime && endTime
    ? `${startTime}–${endTime}`
    : `Tiết ${lessonOrderStart}–${lessonOrderEnd}`;
}

function meetingTable(
  meetings: Meeting[],
  official = false,
): TimetableTableData {
  const sorted = [...meetings].sort(
    (a, b) =>
      (a.date ?? "").localeCompare(b.date ?? "") ||
      a.period - b.period ||
      a.classCode.localeCompare(b.classCode),
  );
  return {
    headers: [
      "Ngày học",
      "Giờ học",
      "Lớp học phần",
      "Học phần",
      "Giảng viên",
      "Phòng",
      ...(official ? ["Trạng thái lớp"] : []),
    ],
    rows: sorted.map((item) => {
      const statusLabel =
        item.status === "SCHEDULED"
          ? "Chờ mở đăng ký"
          : getStatus(item.status).label;
      return {
        id: item.id,
        searchText: [
          item.date,
          item.subjectCode,
          official ? statusLabel : "",
        ].join(" "),
        cells: [
          item.dateLabel,
          item.timeLabel,
          item.classCode,
          item.subject,
          item.lecturer,
          item.room,
          ...(official
            ? [<StatusBadge status={item.status} label={statusLabel} />]
            : []),
        ],
      };
    }),
    emptyMessage: "Chưa có buổi học.",
  };
}

export function TimetablePreview({
  plan,
  classes,
}: {
  plan: TimetablePlanResponse;
  classes: ModuleClassResponse[];
}) {
  const { subjects, sessions } = timetablePreview(plan, classes);
  const subjectNames = new Map(
    classes.map((item) => [item.subjectId, item.subjectName]),
  );
  const subjectRows = [...subjects].map(
    ([id, { subjectCode, maxCapacity, count }]) => ({
      id,
      cells: [
        subjectNames.get(id)
          ? `${subjectCode} · ${subjectNames.get(id)}`
          : subjectCode,
        count,
        maxCapacity,
      ],
    }),
  );
  const meetings = sessions.map(
    ({ session, classKey, classCode, subject }) => ({
      id: `${classKey}-${session.sessionIndex}`,
      date: session.date,
      dateLabel: session.date ? displaySemesterDate(session.date) : "—",
      period: session.lessonOrderStart,
      timeLabel: timeLabel(session),
      classCode,
      subject,
      lecturer: session.lecturerName,
      room: session.roomCode,
    }),
  );
  return (
    <TimetableListTabs
      lists={[
        {
          id: "subjects",
          label: "Lớp dự kiến theo học phần",
          unit: "học phần",
          headers: ["Học phần", "Số lớp dự kiến", "Sức chứa mỗi lớp"],
          rows: subjectRows,
          emptyMessage: "Không có lớp dự kiến mới trong lượt này.",
        },
        {
          id: "meetings",
          label: "Các buổi được xếp",
          title: "Các buổi được xếp trong lượt này",
          unit: "buổi học",
          ...meetingTable(meetings),
        },
      ]}
    />
  );
}

export function OfficialTimetableLists({
  classes,
  pending,
}: {
  classes: ModuleClassResponse[];
  pending: ModuleClassResponse[];
}) {
  return (
    <TimetableListTabs
      lists={[
        {
          id: "pending",
          label: "Lớp chờ mở đăng ký",
          unit: "lớp học phần",
          headers: ["Mã lớp", "Học phần"],
          rows: pending.map((item) => ({
            id: item.id,
            cells: [item.moduleClassCode, item.subjectName ?? item.subjectCode],
            searchText: item.subjectCode ?? undefined,
          })),
          emptyMessage: "Không có lớp chờ mở đăng ký.",
        },
        {
          id: "official",
          label: "Lịch chính thức",
          title: "Thời khóa biểu chính thức",
          unit: "buổi học",
          ...officialTimetable(classes),
        },
      ]}
    />
  );
}

export function ExistingTimetableDialog({
  classes,
  onClose,
}: {
  classes: ModuleClassResponse[];
  onClose: () => void;
}) {
  return (
    <TimetableResultDialog
      title="Các lớp đã xếp"
      subtitle="Các lớp này được giữ nguyên trong lượt xếp tiếp theo."
      table={officialTimetable(classes)}
      onClose={onClose}
    />
  );
}

function officialTimetable(classes: ModuleClassResponse[]) {
  return meetingTable(
    classes.flatMap((item) =>
      item.schedules.map((session) => {
        const from =
          session.startDate && displaySemesterDate(session.startDate);
        const to = session.endDate && displaySemesterDate(session.endDate);
        const weekday =
          session.dayOfWeek === 8 ? "Chủ nhật" : `Thứ ${session.dayOfWeek}`;
        return {
          id: `${item.id}-${session.id}`,
          date: session.startDate,
          dateLabel:
            from && to && from !== to
              ? `${weekday} · ${from}–${to}`
              : (from ?? to ?? weekday),
          period: session.lessonOrderStart,
          timeLabel: timeLabel(session),
          classCode: item.moduleClassCode,
          subject: item.subjectName ?? item.subjectCode,
          subjectCode: item.subjectCode,
          lecturer: item.lecturerName,
          room: session.roomCode,
          status: item.status,
        };
      }),
    ),
    true,
  );
}
