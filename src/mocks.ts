import type { Aircraft } from "./aircraft";
import type { CalendarEvent, CalendarSource } from "./calendarEvents";
import { normalizeCalendarView } from "./calendarLayout";
import { addDays, dateKey, startOfWeek } from "./dates";
import type { PlaybackState } from "./spotifyMedia";
import { normalizeAppScale, type EnvConfig, type StoredSettings } from "./settings";
import type { TerminalRunResult } from "./useTerminal";
import type { WeatherData, WeatherDay } from "./weather";
import type { WeatherLocation } from "./weatherApi";
import {
  DEFAULT_WIDGET_LAYOUT,
  DEFAULT_WIDGET_SIZES,
  isWidgetId,
  isWidgetSize,
  type WidgetId,
  type WidgetLayout,
  type WidgetSize,
} from "./widgetLayout";

const mockParams = () => new URLSearchParams(window.location.search);

/** Settings for `?mock=1`; the other query parameters select a layout or widget state to preview. */
export function mockConfig(): { env: EnvConfig; settings: StoredSettings } {
  const params = mockParams();
  return {
    env: { googleClientId: "mock-google.apps.googleusercontent.com", spotifyClientId: "mock-spotify" },
    settings: {
      calendarId: "primary",
      spotifyControlMode: params.has("musicBackend") ? "local" : "auto",
      updatePreference: "notify",
      startupUpdatePolicyVersion: 2,
      appScale: normalizeAppScale(Number(params.get("scale"))),
      calendarViewMode: normalizeCalendarView(params.get("calendarView")),
      weatherLocation: params.get("weatherState") === "setup" ? undefined : mockWeatherLocation(),
      widgetLayout: mockLayout(params),
    },
  };
}

function mockLayout(params: URLSearchParams): WidgetLayout | undefined {
  const widget = params.get("widget"), widgetSize = params.get("widgetSize"), clockSize = params.get("clockSize");
  if (isWidgetId(widget) && isWidgetSize(widgetSize)) return mockWidgetLayout(widget, widgetSize);
  if (params.has("empty")) return { ...DEFAULT_WIDGET_LAYOUT, visible: [], stacks: [] };
  if (isWidgetSize(clockSize)) return mockClockWidgetLayout(clockSize);
  if (params.has("calendarTall")) {
    return { ...DEFAULT_WIDGET_LAYOUT, sizes: { ...DEFAULT_WIDGET_SIZES, calendar: "tall", spotify: "tall", weather: "tall" }, stacks: [] };
  }
  return undefined;
}

function mockWidgetLayout(widget: WidgetId, size: WidgetSize): WidgetLayout {
  const peers = DEFAULT_WIDGET_LAYOUT.order.filter(id => id !== widget);
  const [first, second] = peers;
  const order = [widget, ...peers];
  if (size === "full") return { ...DEFAULT_WIDGET_LAYOUT, order, visible: [widget], sizes: { ...DEFAULT_WIDGET_SIZES, [widget]: "full" }, stacks: [] };
  if (size === "wide") return { ...DEFAULT_WIDGET_LAYOUT, order, visible: [widget, first], sizes: { ...DEFAULT_WIDGET_SIZES, [widget]: "wide", [first]: "tall" }, stacks: [] };
  if (size === "tall") return { ...DEFAULT_WIDGET_LAYOUT, order, visible: [widget, first], sizes: { ...DEFAULT_WIDGET_SIZES, [widget]: "tall", [first]: "wide" }, stacks: [] };
  return { ...DEFAULT_WIDGET_LAYOUT, order, visible: [widget, first, second], sizes: { ...DEFAULT_WIDGET_SIZES, [widget]: "half", [first]: "half", [second]: "wide" }, stacks: [[widget, first]] };
}

function mockClockWidgetLayout(size: WidgetSize): WidgetLayout {
  const order: WidgetId[] = ["clock", "calendar", "weather", ...DEFAULT_WIDGET_LAYOUT.order.filter((widget) => widget !== "clock" && widget !== "calendar" && widget !== "weather")];
  if (size === "full") return { ...DEFAULT_WIDGET_LAYOUT, order, visible: ["clock"], sizes: { ...DEFAULT_WIDGET_SIZES, clock: "full" }, stacks: [] };
  if (size === "wide") return { ...DEFAULT_WIDGET_LAYOUT, order, visible: ["clock", "weather"], sizes: { ...DEFAULT_WIDGET_SIZES, clock: "wide", weather: "tall" }, stacks: [] };
  if (size === "tall") return { ...DEFAULT_WIDGET_LAYOUT, order, visible: ["clock", "calendar"], sizes: { ...DEFAULT_WIDGET_SIZES, clock: "tall", calendar: "wide" }, stacks: [] };
  return { ...DEFAULT_WIDGET_LAYOUT, order, visible: ["clock", "weather", "calendar"], sizes: { ...DEFAULT_WIDGET_SIZES, clock: "half", weather: "half", calendar: "wide" }, stacks: [["clock", "weather"]] };
}

export function mockTerminalCommand(command: string): TerminalRunResult {
  return {
    command,
    cwd: "/mock/dashboard",
    stdout: command === "pwd" ? "/mock/dashboard\n" : `mock$ ${command}\nBrowser preview cannot access the system shell.\n`,
    stderr: "",
    exitCode: 0,
    durationMs: 18,
  };
}

export function mockCalendarEvents(): CalendarEvent[] {
  const monday = addDays(startOfWeek(new Date()), 1);
  const timed = (dayOffset: number, hour: number, minute = 0) => {
    const date = addDays(monday, dayOffset);
    date.setHours(hour, minute, 0, 0);
    return date.toISOString();
  };
  const day = (dayOffset: number) => dateKey(addDays(monday, dayOffset));
  const stress: CalendarEvent[] = mockParams().has("calendarStress") ? [
    ...[["opening", 9, 0, 9, 30], ["overlap-a", 9, 15, 10, 0], ["overlap-b", 9, 20, 10, 30], ["short", 9, 30, 9, 35], ["midday", 12, 0, 13, 30], ["adjacent-a", 13, 30, 13, 45], ["adjacent-b", 13, 45, 14, 0], ["evening", 17, 30, 18, 0], ["six-pm", 18, 0, 18, 30], ["long", 8, 0, 19, 0], ["outside", 7, 0, 8, 0]].map(([id, sh, sm, eh, em]) => ({
      id: `mock:stress-${id}`, summary: `Stress ${id}`, calendarId: "primary", calendarSummary: "Primary", calendarColor: "#a8c7fa", start: { dateTime: timed(0, Number(sh), Number(sm)) }, end: { dateTime: timed(0, Number(eh), Number(em)) },
    })),
    ...[1, 2, 3, 4].map(index => ({ id: `mock:stress-all-day-${index}`, summary: `All day ${index}`, calendarId: "primary", start: { date: day(0) }, end: { date: day(1) } })),
  ] : [];
  return [
    ...stress,
    {
      id: "mock:project-sync",
      summary: "Project Sync",
      location: "Video call",
      calendarSummary: "Primary",
      calendarColor: "#d064e8",
      calendarId: "primary",
      start: { dateTime: timed(0, 9) },
      end: { dateTime: timed(0, 9, 30) },
    },
    {
      id: "mock:timezone-standup",
      summary: "Timezone Standup",
      location: "HW desks",
      calendarSummary: "Primary",
      calendarColor: "#d064e8",
      calendarId: "primary",
      start: { dateTime: timed(0, 9, 30) },
      end: { dateTime: timed(0, 10) },
      organizer: { displayName: "Ops Lead" },
      attendees: [{ displayName: "Alex" }, { displayName: "Sam" }],
      description: "This meeting is stored as Sunday UTC but should appear on Monday in the selected calendar timezone.",
    },
    ...["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((label, dayOffset) => ({
      id: `mock:weekday-${label.toLowerCase()}`,
      summary: label,
      location: "HW desks",
      calendarSummary: "Primary",
      calendarColor: "#d064e8",
      calendarId: "primary",
      start: { dateTime: timed(dayOffset, 10, 30) },
      end: { dateTime: timed(dayOffset, 11) },
    })),
    {
      id: "mock:design-review",
      summary: "Design Review",
      location: "Office",
      calendarSummary: "Work",
      calendarColor: "#e8c957",
      calendarId: "work",
      start: { dateTime: timed(1, 13) },
      end: { dateTime: timed(1, 14) },
    },
    {
      id: "mock:team-planning",
      summary: "Shared Team Planning",
      location: "Shared calendar",
      calendarSummary: "Team Shared",
      calendarColor: "#45d48a",
      calendarId: "team",
      start: { dateTime: timed(1, 15) },
      end: { dateTime: timed(1, 16, 30) },
    },
    {
      id: "mock:launch-window",
      summary: "Launch window",
      calendarSummary: "Primary",
      calendarColor: "#45d48a",
      calendarId: "primary",
      start: { date: day(0) },
      end: { date: day(1) },
    },
    {
      id: "mock:on-call",
      summary: "On-call cover",
      calendarSummary: "Work",
      calendarColor: "#e8c957",
      calendarId: "work",
      start: { date: day(0) },
      end: { date: day(1) },
    },
    {
      id: "mock:office-day",
      summary: "Office day",
      calendarSummary: "Team Shared",
      calendarColor: "#45d48a",
      calendarId: "team",
      start: { date: day(0) },
      end: { date: day(1) },
    },
  ];
}

export function mockCalendarSources(): CalendarSource[] {
  return [
    {
      id: "primary",
      summary: "Primary",
      backgroundColor: "#d064e8",
      selected: true,
      primary: true,
      accessRole: "owner",
    },
    {
      id: "work",
      summary: "Work",
      backgroundColor: "#e8c957",
      selected: true,
      accessRole: "writer",
    },
    {
      id: "team",
      summary: "Team Shared",
      backgroundColor: "#45d48a",
      selected: true,
      accessRole: "reader",
    },
  ];
}

export function mockPlaybackState(): PlaybackState | null {
  const params = mockParams();
  if (params.get("musicState") === "disconnected") return null;
  if (params.get("musicState") === "idle") return { ...mockPlayback(), item: null, is_playing: false };
  return mockPlayback(params.get("musicBackend"));
}

function mockPlayback(backend?: string | null): PlaybackState {
  return {
    is_playing: true,
    progress_ms: 42_000,
    device: { name: "mock device", is_active: true, volume_percent: 62 },
    source: backend ? "local" : "active",
    controls: backend ? {toggle:true,previous:true,next:true,seek:true,volume:backend === "connector",shuffle:true,repeat:true,save:backend === "connector"} : undefined,
    sampledAt: backend ? Date.now() : undefined,
    shuffle_state: false, repeat_state: 0,
    status: backend === "connector" ? "Local Spotify · Connected" : backend ? "Local Spotify · Windows" : "Playing on mock device",
    item: {
      id: "mock-track",
      uri: "spotify:track:mock-track",
      name: "Mock Dashboard Track",
      type: "track",
      subtitle: "Daily Dashboard",
      caption: "Smoke Test Sessions",
      images: [],
      duration_ms: 180_000,
    },
  };
}

export function mockWeather(): WeatherData {
  const days = mockWeatherDays();
  return {
    timezone: "Australia/Melbourne",
    currentTemp: 18,
    feelsLikeTemp: 17,
    minTemp: days[0].minTemp,
    maxTemp: days[0].maxTemp,
    uvIndex: days[0].uvIndex,
    precipTotal: days[0].precipTotal,
    precipProbability: days[0].precipProbability,
    hourlyPrecip: days[0].hourly.map((hour) => ({ time: hour.time, value: hour.precip })),
    rainHistory: days[0].hourly.map((hour) => ({ time: hour.time, value: hour.precip })).slice(-24),
    days,
  };
}

function mockWeatherDays(): WeatherDay[] {
  return Array.from({ length: 5 }, (_, dayIndex) => {
    const date = `2026-07-${String(7 + dayIndex).padStart(2, "0")}`;
    return {
      date,
      sunrise: `${date}T07:30`,
      sunset: `${date}T17:15`,
      minTemp: 11 + dayIndex,
      maxTemp: 21 + dayIndex,
      uvIndex: 3 + (dayIndex % 3),
      precipTotal: dayIndex === 0 ? 2.4 : dayIndex * 0.8,
      precipProbability: dayIndex === 0 ? 64 : 25 + dayIndex * 10,
      hourly: Array.from({ length: 24 }, (_, index) => ({
        time: `${date}T${String(index).padStart(2, "0")}:00`,
        temp: 12 + dayIndex + Math.round(Math.sin(index / 24 * Math.PI) * 8),
        feelsLike: 11 + dayIndex + Math.round(Math.sin(index / 24 * Math.PI) * 8),
        precip: index % (4 + dayIndex) === 0 ? 1.4 : index % 3 === 0 ? 0.5 : 0,
        precipProbability: index % (4 + dayIndex) === 0 ? 64 : index % 3 === 0 ? 35 : 8,
      })),
    };
  });
}

function mockWeatherLocation(): WeatherLocation {
  return {
    name: "Melbourne",
    admin1: "Victoria",
    country: "Australia",
    latitude: -37.8136,
    longitude: 144.9631,
  };
}

export function mockAircraft(location: WeatherLocation): Aircraft[] {
  const phase = Date.now() / 12_000;
  return [
    { id: "mock:vh-vyi", flight: "QFA432", registration: "VH-VYI", aircraftType: "B738", latitude: location.latitude + 0.16 + Math.sin(phase) * 0.035, longitude: location.longitude - 0.12 + Math.cos(phase) * 0.045, altitude: 18_450 + Math.round(Math.sin(phase) * 1_200), onGround: false, speed: 342, heading: 72, verticalRate: 1_280 },
    { id: "mock:vh-ueb", flight: "VOZ841", registration: "VH-UEB", aircraftType: "B38M", latitude: location.latitude - 0.09 + Math.cos(phase * 0.8) * 0.025, longitude: location.longitude + 0.21 - Math.sin(phase * 0.8) * 0.04, altitude: 8_900, onGround: false, speed: 251, heading: 318, verticalRate: -640 },
    { id: "mock:vh-ykq", flight: "JST512", registration: "VH-YKQ", aircraftType: "A320", latitude: location.latitude + 0.03 - Math.sin(phase * 0.6) * 0.018, longitude: location.longitude + 0.05 + Math.cos(phase * 0.6) * 0.026, altitude: 3_200, onGround: false, speed: 168, heading: 195, verticalRate: -920 },
  ];
}
