import { selectedSources, type CalendarEvent, type CalendarSource } from "./calendarEvents.ts";
import { addDays, dateKey, zonedMidnight } from "./dates.ts";

type MicrosoftGraphEvent = {
  id: string;
  subject?: string;
  bodyPreview?: string;
  location?: { displayName?: string };
  start: { dateTime: string };
  end: { dateTime: string };
  isAllDay?: boolean;
  webLink?: string;
  organizer?: { emailAddress?: { name?: string; address?: string } };
  attendees?: { emailAddress?: { name?: string; address?: string }; status?: { response?: string } }[];
};

const MICROSOFT_COLORS: Record<string, string> = {
  lightBlue: "#68a5ff",
  lightGreen: "#81c995",
  lightOrange: "#f6ad55",
  lightGray: "#aeb4bd",
  lightYellow: "#fdd663",
  lightTeal: "#5eead4",
  lightPink: "#f28b82",
};

function microsoftCalendarColor(color?: string) {
  return MICROSOFT_COLORS[color || ""] || "#8ab4f8";
}

function microsoftDateTime(value: string) {
  return value.endsWith("Z") ? value : `${value}Z`;
}

function microsoftEventToCalendarEvent(event: MicrosoftGraphEvent, source: CalendarSource): CalendarEvent {
  const start = event.isAllDay
    ? { date: event.start.dateTime.slice(0, 10) }
    : { dateTime: microsoftDateTime(event.start.dateTime) };
  const end = event.isAllDay
    ? { date: event.end.dateTime.slice(0, 10) }
    : { dateTime: microsoftDateTime(event.end.dateTime) };
  return {
    id: `${source.id}:${event.id}`,
    summary: event.subject || "Untitled",
    description: event.bodyPreview,
    location: event.location?.displayName,
    calendarId: source.id,
    calendarSummary: source.summary,
    calendarColor: source.backgroundColor,
    start,
    end,
    attendees: event.attendees?.map((attendee) => ({
      email: attendee.emailAddress?.address,
      displayName: attendee.emailAddress?.name,
      responseStatus: attendee.status?.response,
    })),
    organizer: event.organizer?.emailAddress
      ? { email: event.organizer.emailAddress.address, displayName: event.organizer.emailAddress.name }
      : undefined,
    htmlLink: event.webLink,
  };
}

type CalendarRequest = {
  accessToken: string;
  days: Date[];
  timeZone: string;
  selectedIds?: string[];
  signal?: AbortSignal;
  /** Called as soon as the calendar list is known, before events load. */
  onSources: (sources: CalendarSource[]) => void;
};

function visibleRange(days: Date[], timeZone: string) {
  return {
    start: zonedMidnight(dateKey(days[0]), timeZone).toISOString(),
    end: zonedMidnight(dateKey(addDays(days[days.length - 1], 1)), timeZone).toISOString(),
  };
}

/** Loads every calendar in parallel. One failing calendar is tolerated as long as another returns events. */
async function loadEvents(provider: string, sources: CalendarSource[], load: (source: CalendarSource) => Promise<CalendarEvent[]>) {
  const results = await Promise.allSettled(sources.map(load));
  const events = results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
  const failures = results.flatMap((result) => result.status === "rejected" ? [String(result.reason)] : []);
  if (failures.length && !events.length) throw new Error(`${provider} request failed: ${failures.join(", ")}`);
  return events;
}

export async function loadGoogleEvents({ accessToken, days, timeZone, selectedIds, signal, onSources }: CalendarRequest, fallbackCalendarId: string) {
  const request: RequestInit = { headers: { Authorization: `Bearer ${accessToken}` }, signal, cache: "no-cache" };
  const range = visibleRange(days, timeZone);

  const response = await fetch("https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader", request);
  const listed: CalendarSource[] = response.ok ? (await response.json()).items || [] : [];
  // A token without calendar-list access can still read the calendar named in Settings.
  const sources = listed.length
    ? listed.map(({ id, summary, backgroundColor, selected, primary, accessRole }) => ({ id, summary: summary || id, backgroundColor, selected, primary, accessRole }))
    : [{ id: fallbackCalendarId, summary: fallbackCalendarId }];
  onSources(sources);

  return loadEvents("Google Calendar", selectedSources(sources, selectedIds), async (source) => {
    const url = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(source.id)}/events`);
    url.search = new URLSearchParams({
      singleEvents: "true",
      orderBy: "startTime",
      timeMin: range.start,
      timeMax: range.end,
      timeZone,
      maxResults: "80",
    }).toString();
    const eventsResponse = await fetch(url, request);
    if (!eventsResponse.ok) throw new Error(`${source.summary}: ${eventsResponse.status}`);
    const data = await eventsResponse.json();
    return (data.items || []).map((event: CalendarEvent) => ({
      ...event,
      id: `${source.id}:${event.id}`,
      calendarId: source.id,
      calendarSummary: source.summary,
      calendarColor: source.backgroundColor,
    }));
  });
}

export async function loadMicrosoftEvents({ accessToken, days, timeZone, selectedIds, signal, onSources }: CalendarRequest) {
  const request: RequestInit = { headers: { Authorization: `Bearer ${accessToken}` }, signal, cache: "no-cache" };
  const range = visibleRange(days, timeZone);

  const response = await fetch("https://graph.microsoft.com/v1.0/me/calendars?$select=id,name,color,canEdit&$top=100", request);
  if (!response.ok) throw new Error(`Microsoft calendar list failed: ${response.status}`);
  const listed: { id: string; name?: string; color?: string; canEdit?: boolean }[] = (await response.json()).value || [];
  const sources: CalendarSource[] = listed.map((source) => ({
    id: source.id,
    summary: source.name || source.id,
    backgroundColor: microsoftCalendarColor(source.color),
    selected: true,
    accessRole: source.canEdit ? "writer" : "reader",
  }));
  onSources(sources);

  return loadEvents("Microsoft Calendar", selectedSources(sources, selectedIds), async (source) => {
    const url = new URL(`https://graph.microsoft.com/v1.0/me/calendars/${encodeURIComponent(source.id)}/calendarView`);
    url.search = new URLSearchParams({
      startDateTime: range.start,
      endDateTime: range.end,
      $top: "80",
      $orderby: "start/dateTime",
      $select: "id,subject,bodyPreview,location,start,end,isAllDay,webLink,organizer,attendees",
    }).toString();
    const eventsResponse = await fetch(url, request);
    if (!eventsResponse.ok) throw new Error(`${source.summary}: ${eventsResponse.status}`);
    const data = await eventsResponse.json();
    return (data.value || []).map((event: MicrosoftGraphEvent) => microsoftEventToCalendarEvent(event, source));
  });
}
