import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink, Search, Video, X } from "lucide-react";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  type CalendarEvent,
  type CalendarSource,
  eventOnDay,
  eventStartDate,
  eventStartKey,
  formatEventWhen,
  isMyCalendarSource,
  matchesSearch,
  meetingLink,
  stripHtml,
} from "./calendarEvents";
import { type CalendarViewMode, meetingMinutes, normalizeCalendarView, WORK_END, WORK_START } from "./calendarLayout";
import { CalendarTimeline } from "./CalendarTimeline";
import { dateFromKey, dateKey } from "./dates";
import type { Calendar } from "./useCalendar";
import type { WidgetSize } from "./widgetLayout";

const VIEWS: Array<{ id: CalendarViewMode; label: string; title?: string }> = [
  { id: "day", label: "Day" },
  { id: "work", label: "Work", title: "Work: Monday–Friday, 9 AM–6 PM" },
  { id: "week", label: "Week" },
];

export function CalendarPanel({ calendar, size, viewMode, timeZone, onViewModeChange, onSelectSources, onOpenLink, onOpenSettings, onClose }: {
  calendar: Calendar;
  size: WidgetSize;
  viewMode: CalendarViewMode;
  timeZone: string;
  onViewModeChange: (mode: CalendarViewMode) => void;
  onSelectSources: (ids: string[]) => void;
  onOpenLink: (url: string) => void;
  onOpenSettings: () => void;
  onClose: () => void;
}) {
  const { days, events, sources, activeIds, now } = calendar;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [matchIndex, setMatchIndex] = useState(-1);
  const searching = query !== null;
  const selected = events.find((event) => event.id === selectedId);

  // Events are reloaded for each new range, so details from the previous one no longer apply.
  useEffect(() => setSelectedId(null), [days]);

  const shown = useMemo(() => query?.trim() ? events.filter((event) => matchesSearch(event, query)) : events, [events, query]);
  const matches = useMemo(() => {
    if (!query?.trim()) return [];
    const onScreen = (event: CalendarEvent) => days.map(dateKey).some((day) => {
      if (!eventOnDay(event, day, timeZone)) return false;
      const minutes = viewMode === "work" ? meetingMinutes(event, day, timeZone) : null;
      return !minutes || (minutes.start < WORK_END && minutes.end > WORK_START);
    });
    return shown.filter(onScreen).sort((a, b) => eventStartDate(a).getTime() - eventStartDate(b).getTime());
  }, [days, query, shown, timeZone, viewMode]);

  function changeQuery(next: string | null) {
    setQuery(next);
    setMatchIndex(-1);
  }

  function goToNextMatch() {
    if (!matches.length) return;
    const index = (matchIndex + 1) % matches.length;
    setMatchIndex(index);
    calendar.goToDate(dateFromKey(eventStartKey(matches[index], timeZone)));
    if (viewMode !== "work") onViewModeChange("day");
  }

  return (
    <section className={`calendar-panel calendar-widget-size-${size} ${searching ? "is-searching" : ""}`}>
      <header className="topbar">
        <button className="today-button" onClick={calendar.goToToday}>Today</button>
        <button className="icon-button" title="Previous" onClick={() => calendar.step(-1)}><ChevronLeft size={18} /></button>
        <button className="icon-button" title="Next" onClick={() => calendar.step(1)}><ChevronRight size={18} /></button>
        <h1 className="date-heading">{formatMonths(days, size === "tall" || size === "half")}</h1>
        {searching ? (
          <div className="calendar-search" role="search">
            <input
              value={query}
              onChange={(event) => changeQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") goToNextMatch();
                if (event.key !== "Escape") return;
                event.stopPropagation();
                changeQuery(null);
              }}
              placeholder="Search events"
              aria-label="Search events"
              autoFocus
            />
            <output>{query.trim() ? matches.length ? `${matches.length} found` : "No matches" : ""}</output>
          </div>
        ) : null}
        <button className={`icon-button ${searching ? "active" : ""}`} title="Search" aria-expanded={searching} onClick={() => changeQuery(searching ? null : "")}>
          <Search size={16} />
        </button>
        <button
          className={`icon-button calendar-sources-button ${sourcesOpen ? "active" : ""}`}
          title={sourcesOpen ? "Hide calendars" : "Show calendars"}
          aria-expanded={sourcesOpen}
          onClick={() => setSourcesOpen((open) => !open)}
        >
          <CalendarDays size={16} />
        </button>
        <div className="segmented">
          {VIEWS.map(({ id, label, title }) => (
            <button key={id} className={viewMode === id ? "selected" : ""} aria-pressed={viewMode === id} title={title} onClick={() => onViewModeChange(id)}>{label}</button>
          ))}
        </div>
        <select className="calendar-view-select" aria-label="Calendar view" value={viewMode} onChange={(event) => onViewModeChange(normalizeCalendarView(event.target.value))}>
          {VIEWS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
        <button className="icon-button" title="Hide Calendar" onClick={onClose}><X size={16} /></button>
      </header>

      <div className={`calendar-card ${sourcesOpen ? "sources-open" : "sources-collapsed"}`}>
        <CalendarTimeline
          days={days}
          events={shown}
          timeZone={timeZone}
          now={now}
          workMode={viewMode === "work"}
          selectedId={selectedId}
          onSelect={(id) => setSelectedId((current) => current === id ? null : id)}
        />
        {sourcesOpen ? (
          <CalendarSources
            sources={sources}
            activeIds={activeIds}
            onSelect={onSelectSources}
            onOpenSettings={onOpenSettings}
            onClose={() => setSourcesOpen(false)}
          />
        ) : null}
        {selected ? (
          <>
            <button className="calendar-event-backdrop" aria-label="Close meeting details" onClick={() => setSelectedId(null)} />
            <CalendarEventDetails key={selected.id} event={selected} timeZone={timeZone} onOpenLink={onOpenLink} onClose={() => setSelectedId(null)} />
          </>
        ) : null}
      </div>
    </section>
  );
}

/** "December 2026", or both months when the visible days cross into another. */
function formatMonths(days: Date[], narrow: boolean) {
  const first = days[0], last = days[days.length - 1];
  const month = narrow || first.getMonth() !== last.getMonth() ? "short" : "long";
  return new Intl.DateTimeFormat([], { month, year: "numeric" }).formatRange(first, last);
}

function closeOnEscape(onClose: () => void) {
  return (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    onClose();
  };
}

function CalendarSources({ sources, activeIds, onSelect, onOpenSettings, onClose }: {
  sources: CalendarSource[];
  activeIds: Set<string>;
  onSelect: (ids: string[]) => void;
  onOpenSettings: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const closeOutside = ({ target }: PointerEvent) => {
      if (target instanceof Element && !ref.current?.contains(target) && !target.closest(".calendar-sources-button")) onClose();
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [onClose]);

  function setVisible(group: CalendarSource[], visible: boolean) {
    const next = new Set(activeIds);
    group.forEach(({ id }) => visible ? next.add(id) : next.delete(id));
    onSelect([...next]);
  }

  const groups = [
    { title: "My calendars", sources: sources.filter(isMyCalendarSource) },
    { title: "Other calendars", sources: sources.filter((source) => !isMyCalendarSource(source)) },
  ].filter((group) => group.sources.length);

  return (
    <aside ref={ref} className="calendar-source-sidebar" aria-label="Calendars" onKeyDown={closeOnEscape(onClose)}>
      <div className="source-panel-content">
        {groups.map(({ title, sources: group }) => {
          const allVisible = group.every(({ id }) => activeIds.has(id));
          return (
            <section className="calendar-source-group" key={title}>
              <header>
                <span>{title}</span>
                <button onClick={() => setVisible(group, !allVisible)}>{allVisible ? "Hide all" : "Show all"}</button>
              </header>
              {group.map((source) => (
                <label className="source-row" key={source.id} title={source.summary}>
                  <input
                    type="checkbox"
                    style={{ accentColor: source.backgroundColor }}
                    checked={activeIds.has(source.id)}
                    onChange={(event) => setVisible([source], event.target.checked)}
                  />
                  <span>{source.summary}</span>
                </label>
              ))}
            </section>
          );
        })}
        {groups.length ? null : (
          <div className="calendar-sources-empty">
            <p>No calendars connected.</p>
            <button onClick={onOpenSettings}>Open Settings</button>
          </div>
        )}
      </div>
    </aside>
  );
}

function CalendarEventDetails({ event, timeZone, onOpenLink, onClose }: {
  event: CalendarEvent;
  timeZone: string;
  onOpenLink: (url: string) => void;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => previousFocus?.focus();
  }, []);
  const title = event.summary || "Untitled event";
  const when = formatEventWhen(event, timeZone);
  const joinUrl = meetingLink(event);
  const calendarUrl = event.htmlLink?.startsWith("https://") ? event.htmlLink : undefined;
  const facts = [
    // A location that is only the meeting link is already covered by the Join button.
    { label: "Location", text: event.location?.trim() === joinUrl ? undefined : event.location },
    { label: "Organiser", text: event.organizer?.displayName || event.organizer?.email },
    { label: "Attendees", text: event.attendees?.filter(({ self }) => !self).map(({ displayName, email }) => displayName || email).filter(Boolean).join(", ") },
    { label: "Notes", text: event.description && stripHtml(event.description) },
  ].filter(({ text }) => text);

  return (
    <section className="calendar-event-dialog" role="dialog" aria-label={title} style={{ "--event-color": event.calendarColor }} onKeyDown={closeOnEscape(onClose)}>
      <header>
        <div>
          <small>{event.calendarSummary || "Calendar event"}</small>
          <h2>{title}</h2>
          <p>{[when.date, when.time].filter(Boolean).join(" · ")}</p>
        </div>
        <button ref={closeRef} className="icon-button" title="Close event details" onClick={onClose}><X size={16} /></button>
      </header>
      {joinUrl || calendarUrl ? (
        <div className="event-actions">
          {joinUrl ? <button className="primary" title={joinUrl} onClick={() => onOpenLink(joinUrl)}><Video size={14} /> Join meeting</button> : null}
          {calendarUrl ? <button onClick={() => onOpenLink(calendarUrl)}><ExternalLink size={14} /> Open in calendar</button> : null}
        </div>
      ) : null}
      {facts.length ? (
        <dl className="event-details">
          {facts.map(({ label, text }) => <div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}
        </dl>
      ) : null}
    </section>
  );
}
