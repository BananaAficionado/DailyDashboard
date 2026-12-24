const FALLBACK_TIME_ZONES = [
  "Australia/Melbourne",
  "Australia/Sydney",
  "Australia/Brisbane",
  "Australia/Adelaide",
  "Australia/Perth",
  "Europe/London",
];

export function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function startOfWeek(date: Date) {
  return addDays(startOfDay(date), -date.getDay());
}

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function dateFromKey(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function normalizeTimeZone(timeZone?: string) {
  const fallback = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  if (!timeZone) {
    return fallback;
  }
  try {
    new Intl.DateTimeFormat(undefined, { timeZone }).format(new Date());
    return timeZone;
  } catch {
    return fallback;
  }
}

export function calendarTimeZoneOptions() {
  const { supportedValuesOf } = Intl as typeof Intl & { supportedValuesOf?: (key: "timeZone") => string[] };
  // Older webviews lack supportedValuesOf, and some engines leave UTC out of it.
  return Array.from(new Set([normalizeTimeZone(), "UTC", ...(supportedValuesOf?.("timeZone") || FALLBACK_TIME_ZONES)])).sort((a, b) => a.localeCompare(b));
}

function dateTimePartsInTimeZone(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value || 0);
  const rawHour = value("hour");
  return {
    year: value("year"),
    month: value("month"),
    day: value("day"),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: value("minute"),
    second: value("second"),
  };
}

export function dateKeyInTimeZone(date: Date, timeZone: string) {
  const parts = dateTimePartsInTimeZone(date, timeZone);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

/** The instant at which a calendar day starts in the given time zone. */
export function zonedMidnight(dayKey: string, timeZone: string) {
  const [year, month, day] = dayKey.split("-").map(Number);
  const utcMidnight = Date.UTC(year, month - 1, day);
  // The first pass can land on the wrong side of a daylight-saving change, so measure the offset again there.
  const estimate = utcMidnight - timeZoneOffsetMinutes(new Date(utcMidnight), timeZone) * 60_000;
  return new Date(utcMidnight - timeZoneOffsetMinutes(new Date(estimate), timeZone) * 60_000);
}

function timeZoneOffsetMinutes(date: Date, timeZone: string) {
  const parts = dateTimePartsInTimeZone(date, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return Math.round((asUtc - date.getTime()) / 60_000);
}

export function formatElapsed(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    return `${hours}h ${minutes % 60}m`;
  }
  return minutes ? `${minutes}m ${seconds.toString().padStart(2, "0")}s` : `${seconds}s`;
}
