import type { ClockAgendaItem } from "./ClockWidget";
import { meetingMinutes } from "./calendarLayout.ts";
import { addDays, dateFromKey, dateKeyInTimeZone } from "./dates.ts";

export type CalendarEvent = {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  calendarId?: string;
  calendarSummary?: string;
  calendarColor?: string;
  start: { date?: string; dateTime?: string; timeZone?: string };
  end: { date?: string; dateTime?: string; timeZone?: string };
  attendees?: { email?: string; displayName?: string; responseStatus?: string; self?: boolean }[];
  organizer?: { email?: string; displayName?: string; self?: boolean };
  htmlLink?: string;
  hangoutLink?: string;
};

export type CalendarSource = {
  id: string;
  summary: string;
  backgroundColor?: string;
  selected?: boolean;
  primary?: boolean;
  accessRole?: string;
};

export function isMyCalendarSource(source: CalendarSource) {
  return Boolean(source.primary) || source.accessRole === "owner" || source.accessRole === "writer";
}

/**
 * The calendars to show. Saved ids that match none of the current calendars belong to a
 * previously connected account, so they are ignored; an empty saved list means "show nothing".
 */
export function selectedSources(sources: CalendarSource[], selectedIds?: string[]) {
  if (selectedIds) {
    const selected = sources.filter((source) => selectedIds.includes(source.id));
    if (selected.length || !selectedIds.length) return selected;
  }
  return sources.filter((source) => source.selected !== false);
}

export function eventStartDate(event: CalendarEvent) {
  return new Date(event.start.dateTime || `${event.start.date}T00:00:00`);
}

export function eventStartKey({ start }: CalendarEvent, timeZone: string) {
  return start.dateTime ? dateKeyInTimeZone(new Date(start.dateTime), timeZone) : start.date || "";
}

export function formatEventTime({ start }: CalendarEvent, timeZone: string) {
  return start.dateTime ? new Date(start.dateTime).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone }) : "All day";
}

/** The event's day and time, collapsed to one date or hour where start and end share it. */
export function formatEventWhen({ start, end }: CalendarEvent, timeZone: string) {
  const day = { weekday: "short", month: "short", day: "numeric" } as const;
  if (!start.dateTime) {
    const first = dateFromKey(start.date || "");
    // All-day end dates are exclusive.
    const last = end.date && end.date > (start.date || "") ? addDays(dateFromKey(end.date), -1) : first;
    return { date: new Intl.DateTimeFormat([], day).formatRange(first, last), time: "All day" };
  }
  const first = new Date(start.dateTime), last = new Date(end.dateTime || start.dateTime);
  const time = { hour: "numeric", minute: "2-digit", timeZone } as const;
  return dateKeyInTimeZone(first, timeZone) === dateKeyInTimeZone(last, timeZone)
    ? { date: first.toLocaleDateString([], { ...day, timeZone }), time: new Intl.DateTimeFormat([], time).formatRange(first, last) }
    : { date: new Intl.DateTimeFormat([], { ...day, ...time }).formatRange(first, last), time: "" };
}

const MEETING_LINK = /https:\/\/(?:[\w-]+\.)*(?:zoom\.us|teams\.microsoft\.com|teams\.live\.com|meet\.google\.com|webex\.com)\/[^\s<>"')]+/i;

/** Where to join: the provider's own link, or a known video service mentioned in the location or notes. */
export function meetingLink({ hangoutLink, location, description }: CalendarEvent) {
  return [hangoutLink, location, description].map((text) => text?.match(MEETING_LINK)?.[0]).find(Boolean)?.replace(/&amp;/g, "&");
}

/** Whether an event touches a local day, given as YYYY-MM-DD. */
export function eventOnDay(event: CalendarEvent, dayKey: string, timeZone: string) {
  const { start, end } = event;
  if (start.dateTime) return meetingMinutes(event, dayKey, timeZone) !== null;
  return Boolean(start.date) && dayKey >= start.date! && (end.date && end.date > start.date! ? dayKey < end.date : dayKey === start.date);
}

export function matchesSearch({ summary, location, calendarSummary }: CalendarEvent, query: string) {
  const needle = query.trim().toLowerCase();
  return [summary, location, calendarSummary].some((text) => text?.toLowerCase().includes(needle));
}

export function stripHtml(value: string) {
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

export function clockAgendaItem(event: CalendarEvent): ClockAgendaItem {
  return {
    id: event.id,
    title: event.summary || "Untitled event",
    description: event.description,
    location: event.location,
    calendarName: event.calendarSummary,
    organizer: event.organizer?.displayName || event.organizer?.email,
    attendees: event.attendees?.filter(({ self }) => !self).map(({ displayName, email }) => displayName || email || "").filter(Boolean),
    startDate: event.start.date,
    startDateTime: event.start.dateTime,
    endDate: event.end.date,
    endDateTime: event.end.dateTime,
    color: event.calendarColor,
  };
}
