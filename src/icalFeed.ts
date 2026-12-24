import type { CalendarEvent, CalendarSource } from "./calendarEvents";
import { addDays, dateKey, startOfDay } from "./dates";
import { expandIcalRecurrence, icalDateKey } from "./icalRecurrence";

type IcalProperty = {
  name: string;
  value: string;
  params: Record<string, string>;
};

type IcalComponent = Record<string, IcalProperty[]>;

export function normalizeIcalCalendarUrl(value?: string) {
  const trimmed = value?.trim();
  if (!trimmed) {
    return "";
  }
  if (trimmed.startsWith("webcal://")) {
    return `https://${trimmed.slice("webcal://".length)}`;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

export function parseIcalendarFeed(text: string, feedUrl: string, visibleDays: Date[]): { source: CalendarSource; events: CalendarEvent[] } {
  const lines = text
    .replace(/\r\n[ \t]/g, "")
    .replace(/\n[ \t]/g, "")
    .split(/\r?\n/);
  const feedProperty = (name: string) => lines.map(parseIcalProperty).find((property) => property?.name === name)?.value;
  const source: CalendarSource = {
    id: "ical",
    summary: feedProperty("X-WR-CALNAME") || icalHostName(feedUrl),
    backgroundColor: feedProperty("X-APPLE-CALENDAR-COLOR") || "#c084fc",
    selected: true,
    accessRole: "reader",
  };
  const components: IcalComponent[] = [];
  let current: IcalComponent | null = null;

  const finishEvent = () => {
    if (current) components.push(current);
    current = null;
  };

  lines.forEach((line) => {
    const upper = line.toUpperCase();
    if (upper === "BEGIN:VEVENT") {
      current = {};
      return;
    }
    if (upper === "END:VEVENT") {
      finishEvent();
      return;
    }
    if (current) {
      const property = parseIcalProperty(line);
      if (property) {
        (current[property.name] ||= []).push(property);
      }
    }
  });
  finishEvent();
  const firstVisible = visibleDays[0];
  const lastVisible = visibleDays[visibleDays.length - 1];
  const windowStart = addDays(startOfDay(firstVisible), -1);
  const windowEnd = addDays(startOfDay(lastVisible), 2);
  const firstProperty = (component: IcalComponent, name: string) => component[name]?.[0];
  const uidOf = (component: IcalComponent, index = 0) => firstProperty(component, "UID")?.value || `${dateKey(new Date())}-${index}`;
  const exceptionComponents = components.filter((component) => firstProperty(component, "RECURRENCE-ID"));
  const exceptions = new Map<string, IcalComponent>();
  exceptionComponents.forEach((component, index) => {
    const recurrenceId = firstProperty(component, "RECURRENCE-ID");
    const parsed = recurrenceId ? parseIcalDate(recurrenceId) : null;
    if (parsed) exceptions.set(`${uidOf(component, index)}:${icalDateKey(parsed)}`, component);
  });
  const usedExceptions = new Set<IcalComponent>();
  const events: CalendarEvent[] = [];

  const addComponentEvent = (component: IcalComponent, start: CalendarEvent["start"], end: CalendarEvent["end"], id: string, fallback?: IcalComponent) => {
    const property = (name: string) => firstProperty(component, name) || (fallback ? firstProperty(fallback, name) : undefined);
    if (property("STATUS")?.value.toUpperCase() === "CANCELLED") return;
    events.push({
      id,
      summary: property("SUMMARY")?.value || "Untitled",
      description: property("DESCRIPTION")?.value,
      location: property("LOCATION")?.value,
      calendarId: source.id,
      calendarSummary: source.summary,
      calendarColor: source.backgroundColor,
      start,
      end,
      htmlLink: property("URL")?.value,
    });
  };

  components.filter((component) => !firstProperty(component, "RECURRENCE-ID")).forEach((component, index) => {
    const startProperty = firstProperty(component, "DTSTART");
    const start = startProperty ? parseIcalDate(startProperty) : null;
    if (!start) return;
    const endProperty = firstProperty(component, "DTEND");
    const end = endProperty ? parseIcalDate(endProperty) || start : start;
    const uid = uidOf(component, index);
    const exdates = (component.EXDATE || []).flatMap((property) => property.value.split(",").map((value) => parseIcalDate({ ...property, value })).filter((value): value is CalendarEvent["start"] => Boolean(value)));
    const occurrences = expandIcalRecurrence({
      start,
      end,
      rrule: firstProperty(component, "RRULE")?.value,
      exdates,
      windowStart,
      windowEnd,
    });
    occurrences.forEach((occurrence) => {
      const exception = exceptions.get(`${uid}:${occurrence.key}`);
      if (exception) {
        usedExceptions.add(exception);
        const exceptionStartProperty = firstProperty(exception, "DTSTART");
        const exceptionStart = exceptionStartProperty ? parseIcalDate(exceptionStartProperty) : occurrence.start;
        const exceptionEndProperty = firstProperty(exception, "DTEND");
        const exceptionEnd = exceptionEndProperty ? parseIcalDate(exceptionEndProperty) || occurrence.end : occurrence.end;
        if (exceptionStart && exceptionEnd) addComponentEvent(exception, exceptionStart, exceptionEnd, `ical:${uid}:${occurrence.key}`, component);
        return;
      }
      addComponentEvent(component, occurrence.start, occurrence.end, `ical:${uid}:${occurrence.key}`);
    });
  });

  exceptionComponents.filter((component) => !usedExceptions.has(component)).forEach((component, index) => {
    const startProperty = firstProperty(component, "DTSTART");
    const start = startProperty ? parseIcalDate(startProperty) : null;
    const endProperty = firstProperty(component, "DTEND");
    const end = endProperty ? parseIcalDate(endProperty) : start;
    if (!start || !end) return;
    const startDate = new Date(start.dateTime || `${start.date}T00:00:00`);
    const endDate = new Date(end.dateTime || `${end.date}T00:00:00`);
    if (startDate < windowEnd && endDate >= windowStart) addComponentEvent(component, start, end, `ical:${uidOf(component, index)}:${icalDateKey(start)}`);
  });
  return { source, events };
}

function parseIcalProperty(line: string): IcalProperty | null {
  const separator = line.indexOf(":");
  if (separator < 1) {
    return null;
  }
  const head = line.slice(0, separator).split(";");
  const params: Record<string, string> = {};
  head.slice(1).forEach((part) => {
    const equals = part.indexOf("=");
    if (equals > 0) {
      params[part.slice(0, equals).toUpperCase()] = part.slice(equals + 1).replace(/^"|"$/g, "");
    }
  });
  return {
    name: head[0].toUpperCase(),
    value: icalTextValue(line.slice(separator + 1)),
    params,
  };
}

function icalTextValue(value: string) {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

function parseIcalDate(property: IcalProperty): { date?: string; dateTime?: string; timeZone?: string } | null {
  const value = property.value.trim();
  if (property.params.VALUE === "DATE" || /^\d{8}$/.test(value)) {
    const match = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
    return match ? { date: `${match[1]}-${match[2]}-${match[3]}` } : null;
  }
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(value);
  if (!match) {
    return null;
  }
  const dateTime = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}${match[7] ? "Z" : ""}`;
  return { dateTime, timeZone: property.params.TZID };
}

function icalHostName(feedUrl: string) {
  try {
    return new URL(feedUrl).hostname || "iCalendar";
  } catch {
    return "iCalendar";
  }
}
