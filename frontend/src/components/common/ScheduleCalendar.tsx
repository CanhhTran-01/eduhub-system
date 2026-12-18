import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";
import { addDays, monday } from "../../utils/timetable";
import { ListSkeleton, Skeleton } from "./Skeleton";
import "./schedule-calendar.css";

const views = { month: "Tháng", week: "Tuần", day: "Ngày" } as const;
const weekdays = [
  "Thứ 2",
  "Thứ 3",
  "Thứ 4",
  "Thứ 5",
  "Thứ 6",
  "Thứ 7",
  "Chủ nhật",
];
const dateFormatter = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});
const todayFormatter = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
});

export const formatScheduleDate = (day: string) =>
  dateFormatter.format(new Date(`${day}T00:00:00Z`));

function shiftMonth(day: string, delta: number) {
  const date = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 10);
}

export function useScheduleCalendar(
  term: { startDate: string; endDate: string },
  { limitToTerm = true }: { limitToTerm?: boolean } = {},
) {
  const today = todayFormatter.format(new Date());
  const hasToday = today >= term.startDate && today <= term.endDate;
  const initialDate = hasToday ? today : term.startDate;
  const [view, setView] = useState<keyof typeof views>("month");
  const [selectedDate, setDate] = useState(initialDate);
  const date = limitToTerm ? clampToTerm(selectedDate) : selectedDate;
  const start =
    view === "month"
      ? shiftMonth(date, 0)
      : view === "week"
        ? monday(date)
        : date;
  const end =
    view === "month"
      ? addDays(shiftMonth(date, 1), -1)
      : view === "week"
        ? addDays(start, 6)
        : date;
  const title =
    view === "month"
      ? `Tháng ${Number(date.slice(5, 7))} năm ${date.slice(0, 4)}`
      : view === "week"
        ? `${formatScheduleDate(start)} – ${formatScheduleDate(end)}`
        : formatScheduleDate(date);

  function clampToTerm(day: string) {
    return day < term.startDate
      ? term.startDate
      : day > term.endDate
        ? term.endDate
        : day;
  }

  function move(delta: number) {
    const next =
      view === "month"
        ? shiftMonth(date, delta)
        : addDays(date, delta * (view === "week" ? 7 : 1));
    setDate(limitToTerm ? clampToTerm(next) : next);
  }

  return {
    view,
    setView,
    date,
    setDate,
    start,
    end,
    title,
    today,
    hasToday,
    initialDate,
    move,
    first: term.startDate,
    last: term.endDate,
    limitToTerm,
  };
}

export type ScheduleEvent = {
  key: string | number;
  date: string;
  subjectKey: string | number;
  subject: string;
  classCode: string;
  start: number;
  end: number;
  startTime?: string | null;
  endTime?: string | null;
  room: string;
  lecturer?: string | null;
};

function subjectColor(subject: ScheduleEvent["subjectKey"]) {
  let hash = 0;
  for (const character of String(subject)) {
    hash = (Math.imul(hash, 31) + character.charCodeAt(0)) | 0;
  }
  return (hash >>> 0) % 6;
}

export function ScheduleCalendar({
  calendar,
  events = [],
  status,
  loading = false,
  showClassCode = false,
  monthOnly = false,
  action,
  onSelect,
}: {
  calendar: ReturnType<typeof useScheduleCalendar>;
  events?: ScheduleEvent[];
  status?: ReactNode;
  loading?: boolean;
  showClassCode?: boolean;
  monthOnly?: boolean;
  action?: ReactNode;
  onSelect?: (event: ScheduleEvent) => void;
}) {
  const { view, start, end, today, first, last, limitToTerm } = calendar;
  const byDay = new Map<string, ScheduleEvent[]>();
  for (const event of events) {
    if (event.date < start || event.date > end) continue;
    const dayEvents = byDay.get(event.date) ?? [];
    if (dayEvents.length === 0) byDay.set(event.date, dayEvents);
    dayEvents.push(event);
  }
  for (const dayEvents of byDay.values()) {
    dayEvents.sort(
      (a, b) =>
        a.start - b.start ||
        a.end - b.end ||
        a.classCode.localeCompare(b.classCode),
    );
  }

  const gridStart = monday(start);
  const gridEnd = addDays(monday(end), 6);
  const rows = [];
  if (view !== "day") {
    for (let week = gridStart; week <= gridEnd; week = addDays(week, 7)) {
      rows.push(Array.from({ length: 7 }, (_, index) => addDays(week, index)));
    }
  }

  function renderEvents(day: string) {
    return byDay.get(day)?.map((event) => {
      const periods = `Tiết ${event.start}–${event.end}`;
      const time =
        event.startTime &&
        `${event.startTime}${event.endTime ? `–${event.endTime}` : ""}`;
      const entries = (
        <>
          <span className="schedule-event-time">
            {view === "month" ? event.startTime || periods : time || periods}
          </span>
          {view === "month" && showClassCode && (
            <small className="schedule-event-class-code">{event.classCode}</small>
          )}
          <strong>{event.subject}</strong>
          <span>{event.room ? `Phòng ${event.room}` : "Chưa có phòng"}</span>
          {view !== "month" && (
            <small>
              {[event.classCode, event.lecturer, time && periods]
                .filter(Boolean)
                .join(" · ")}
            </small>
          )}
        </>
      );
      const className = `schedule-event schedule-event-${subjectColor(event.subjectKey)}`;
      const description = [
        event.subject,
        event.classCode,
        time,
        periods,
        event.room && `Phòng ${event.room}`,
        event.lecturer,
      ]
        .filter(Boolean)
        .join(" · ");
      return onSelect ? (
        <button
          type="button"
          className={className}
          key={event.key}
          onClick={() => onSelect(event)}
          title={description}
        >
          {entries}
        </button>
      ) : (
        <article className={className} key={event.key} title={description}>
          {entries}
        </article>
      );
    });
  }

  return (
    <section className="schedule-calendar" aria-label="Lịch học" aria-busy={loading}>
      <div className="schedule-toolbar">
        <div
          className="schedule-navigation"
          role="group"
          aria-label="Điều hướng lịch"
        >
          <button
            type="button"
            aria-label={`${views[view]} trước`}
            disabled={limitToTerm && start <= first}
            onClick={() => calendar.move(-1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            aria-label={`${views[view]} sau`}
            disabled={limitToTerm && end >= last}
            onClick={() => calendar.move(1)}
          >
            <ChevronRight size={18} />
          </button>
          {!monthOnly && (
            <button
              type="button"
              onClick={() => calendar.setDate(calendar.initialDate)}
            >
              {calendar.hasToday ? "Hôm nay" : "Đầu kỳ"}
            </button>
          )}
        </div>
        <h3 className="schedule-title" aria-live="polite">
          {calendar.title}
        </h3>
        {!monthOnly && (
          <div
            className="schedule-views"
            role="group"
            aria-label="Chế độ xem lịch"
          >
            {Object.entries(views).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={view === value}
                onClick={() => calendar.setView(value as keyof typeof views)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {action && <div className="schedule-actions">{action}</div>}
      {view === "day" ? (
        <div className="schedule-day-view">
          {loading ? <ListSkeleton rows={3} /> : status ??
            (byDay.size ? (
              renderEvents(start)
            ) : (
              <p className="schedule-status">Ngày này chưa có buổi học.</p>
            ))}
        </div>
      ) : (
        <>
          <div
            className="schedule-scroll"
            role="region"
            aria-label="Lưới lịch, có thể cuộn ngang"
            tabIndex={0}
          >
            <table
              className={`schedule-grid schedule-grid-${view}`}
              aria-label={calendar.title}
            >
              <thead>
                <tr>
                  {weekdays.map((day) => (
                    <th key={day} scope="col">
                      {day}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row[0]}>
                    {row.map((day) => {
                      const outside =
                        day < start ||
                        day > end ||
                        (limitToTerm && (day < first || day > last));
                      const number = Number(day.slice(-2));
                      const label =
                        view === "week"
                          ? `${number}/${Number(day.slice(5, 7))}`
                          : number;
                      return (
                        <td
                          key={day}
                          className={outside ? "schedule-outside" : undefined}
                          aria-current={day === today ? "date" : undefined}
                        >
                          <div className="schedule-date">
                            {outside || monthOnly ? (
                              <span>{label}</span>
                            ) : (
                              <button
                                type="button"
                                aria-label={`Xem lịch ngày ${formatScheduleDate(day)}`}
                                onClick={() => {
                                  calendar.setDate(day);
                                  calendar.setView("day");
                                }}
                              >
                                {label}
                              </button>
                            )}
                          </div>
                          {loading && !outside && number % 3 !== 1 ? (
                            <div className="schedule-event-skeleton" aria-hidden="true">
                              <Skeleton width="48%" height={10} />
                              <Skeleton width="86%" height={13} />
                              <Skeleton width="62%" height={10} />
                            </div>
                          ) : renderEvents(day)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!loading && (status ??
            (!monthOnly && !byDay.size && (
              <p className="schedule-status">
                {views[view]} này chưa có buổi học.
              </p>
            )))}
        </>
      )}
    </section>
  );
}
