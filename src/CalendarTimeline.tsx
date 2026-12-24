import { type CSSProperties, type FocusEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { type CalendarEvent, eventOnDay, formatEventTime, formatEventWhen } from "./calendarEvents";
import { CalendarHoverPreview } from "./CalendarHoverPreview";
import { localParts, meetingMinutes, positionMeetings, WORK_END, WORK_START } from "./calendarLayout";
import { dateKey } from "./dates";

const PREVIEW_OPEN_MS = 220;
const PREVIEW_CLOSE_MS = 180;

type Preview = { id: string; anchor: HTMLElement };

/** Hover or focus previews, delayed so that crossing the grid does not flash them. */
function useEventPreview(enabled: boolean, resetKey: unknown) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const timer = useRef<number>();
  const keep = () => window.clearTimeout(timer.current);
  const schedule = (next: Preview | null, delay: number) => {
    keep();
    timer.current = window.setTimeout(() => setPreview(next), delay);
  };
  const hide = () => { keep(); setPreview(null); };
  useEffect(() => { hide(); return keep; }, [enabled, resetKey]);

  return {
    preview: enabled ? preview : null,
    keep,
    hide,
    leave: () => schedule(null, PREVIEW_CLOSE_MS),
    show: (id: string, anchor: HTMLElement) => { if (enabled) schedule({ id, anchor }, PREVIEW_OPEN_MS); },
  };
}

function formatHour(hour: number) {
  return `${hour % 12 || 12} ${hour % 24 < 12 ? "AM" : "PM"}`;
}

export function CalendarTimeline({ days, events, timeZone, now, selectedId, workMode, onSelect }: {
  days: Date[];
  events: CalendarEvent[];
  timeZone: string;
  now: Date;
  selectedId: string | null;
  workMode: boolean;
  onSelect: (id: string) => void;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(240);
  const [fullDay, setFullDay] = useState(false);
  const { preview, show, leave, keep, hide } = useEventPreview(!selectedId, days);
  const previewEvent = preview && events.find((event) => event.id === preview.id);

  useEffect(() => {
    const grid = gridRef.current!;
    const measure = () => setHeight(Math.max(1, grid.clientHeight - 0.5));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, []);

  const showFullDay = fullDay && !workMode;
  const start = showFullDay ? 0 : WORK_START;
  const end = showFullDay ? 1440 : WORK_END;
  const hourHeight = height / ((end - start) / 60);
  const percent = (minute: number) => `${(minute - start) / (end - start) * 100}%`;

  const { key: today, minute: currentMinute } = localParts(now, timeZone);

  const columns = useMemo(() => days.map((day) => {
    const key = dateKey(day);
    return {
      day,
      key,
      dayClass: `${key === today ? "is-today" : ""} ${day.getDay() % 6 ? "" : "is-weekend"}`,
      allDay: events.filter((event) => event.start.date && eventOnDay(event, key, timeZone)),
      meetings: positionMeetings(events, key, timeZone, height, start, end, !workMode),
    };
  }), [days, events, timeZone, height, start, end, workMode, today]);
  const hasAllDay = columns.some(({ allDay }) => allDay.length);
  const outsideCount = useMemo(() => events.filter((event) => days.some((day) => {
    const minutes = meetingMinutes(event, dateKey(day), timeZone);
    return minutes && (minutes.start < WORK_START || minutes.end > WORK_END);
  })).length, [days, events, timeZone]);

  const hours = Array.from({ length: (end - start) / 60 + 1 }, (_, index) => start / 60 + index);

  const eventProps = (event: CalendarEvent) => {
    const { date, time } = formatEventWhen(event, timeZone);
    const finished = event.end.dateTime ? new Date(event.end.dateTime) <= now : Boolean(event.start.date && event.start.date < today) && !eventOnDay(event, today, timeZone);
    return {
      "data-event-id": event.id,
      "data-past": finished || undefined,
      "aria-label": [event.summary || "Untitled event", time || date].join(", "),
      "aria-describedby": preview?.id === event.id ? "calendar-hover-preview" : undefined,
      onPointerEnter: (pointer: PointerEvent<HTMLElement>) => { if (pointer.pointerType !== "touch") show(event.id, pointer.currentTarget); },
      onPointerLeave: leave,
      onFocus: (focus: FocusEvent<HTMLElement>) => show(event.id, focus.currentTarget),
      onBlur: leave,
      onClick: () => { hide(); onSelect(event.id); },
    };
  };
  const eventColor = (event: CalendarEvent) => ({ "--event-color": event.calendarColor || "var(--blue)" });

  const toggleTitle = showFullDay
    ? "Show working hours only"
    : `Show all 24 hours${outsideCount ? ` (${outsideCount} outside 9 AM–6 PM)` : ""}`;

  return (
    <div
      className={`calendar-timeline ${hourHeight < 16 ? "condensed-hours" : ""} ${hourHeight < 6 ? "minimal-hours" : ""}`}
      style={{ "--day-count": days.length }}
      data-day-count={days.length}
      data-work-mode={workMode}
      data-start-hour={start / 60}
      data-end-hour={end / 60}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !preview) return;
        event.stopPropagation();
        hide();
      }}
      onPointerLeave={leave}
    >
      <div className="day-header">
        <div className="gutter-corner">
          {workMode ? null : (
            <button className="hours-toggle" title={toggleTitle} aria-pressed={showFullDay} onClick={() => setFullDay((value) => !value)}>
              24h{!showFullDay && outsideCount ? <sup>{outsideCount}</sup> : null}
            </button>
          )}
        </div>
        {columns.map(({ day, key, dayClass }) => (
          <div key={key} data-date={key} data-weekday={day.getDay()} className={`day-heading ${dayClass}`}>
            <span>{day.toLocaleDateString([], { weekday: "short" })}</span>
            <strong>{day.getDate()}</strong>
          </div>
        ))}
      </div>

      {hasAllDay ? (
        <div className="all-day-row">
          <span className="all-day-label">All day</span>
          {columns.map(({ key, dayClass, allDay }) => (
            <div key={key} className={`all-day-cell ${dayClass}`} style={{ "--rows": Math.min(2, allDay.length), "--count": allDay.length || 1 }}>
              {allDay.map((event) => (
                <button key={event.id} className="event-pill" style={eventColor(event)} {...eventProps(event)}>{event.summary || "Untitled"}</button>
              ))}
            </div>
          ))}
        </div>
      ) : null}

      <div ref={gridRef} className="time-grid" style={{ "--hour-height": `${hourHeight}px` }}>
        <div className="time-gutter">
          {hours.map((hour, index) => (
            <span
              key={hour}
              data-major={hour % 3 === 0 || undefined}
              className={`time-label ${index === 0 ? "first" : ""} ${index === hours.length - 1 ? "last" : ""}`}
              style={{ top: percent(hour * 60) }}
            >
              {formatHour(hour)}
            </span>
          ))}
        </div>
        {columns.map(({ key, dayClass, meetings }) => (
          <div key={key} className={`day-column ${dayClass}`}>
            {key === today && currentMinute >= start && currentMinute <= end
              ? <div className="current-time-marker" aria-label="Current time" style={{ top: percent(currentMinute) }} />
              : null}
            {meetings.map(({ event, top, height: cardHeight, lane, laneCount, laneSpan, startMinute, endMinute }) => (
              <button
                key={event.id}
                className={`timed-event ${cardHeight >= 32 ? "long" : "short"} ${event.id === selectedId ? "expanded" : ""}`}
                data-start-minute={startMinute}
                data-end-minute={endMinute}
                aria-expanded={event.id === selectedId}
                style={{ ...eventColor(event), ...laneStyle(lane, laneSpan, laneCount), top, height: cardHeight }}
                {...eventProps(event)}
              >
                <strong>{event.summary || "Untitled"}</strong>
                <span>{[formatEventTime(event, timeZone), event.location].filter(Boolean).join(" · ")}</span>
              </button>
            ))}
          </div>
        ))}
      </div>

      {/* Stays mounted so that dismissing a preview can fade out. */}
      <div className="calendar-hover-backdrop" data-visible={Boolean(previewEvent)} aria-hidden="true" />
      {preview && previewEvent ? <CalendarHoverPreview event={previewEvent} anchor={preview.anchor} timeZone={timeZone} onKeep={keep} onLeave={leave} /> : null}
    </div>
  );
}

/** Splits the column into lanes, with a gap that shrinks when many meetings overlap. */
function laneStyle(lane: number, span: number, count: number): CSSProperties {
  return {
    left: `calc(${lane / count * 100}% + min(1px, ${5 / count}%))`,
    width: `calc(${span / count * 100}% - min(2px, ${10 / count}%))`,
  };
}
