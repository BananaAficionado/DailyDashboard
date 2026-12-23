import { normalizeCalendarView, type CalendarViewMode } from "./calendarLayout";
import type { ClockFaceMode } from "./ClockWidget";
import { normalizeTimeZone } from "./dates";
import type { DisplayBinding } from "./DisplayLockSetting";
import { normalizeIcalCalendarUrl } from "./icalFeed";
import type { IdleBackgroundKind, SlideshowFit } from "./IdleBackgrounds";
import { normalizeSpotifyMode, type SpotifyControlMode } from "./spotifyLocal";
import type { WeatherLocation } from "./weatherApi";
import { normalizeWidgetLayout, type WidgetLayout } from "./widgetLayout";

export type EnvConfig = {
  spotifyClientId?: string;
  spotifyClientSecret?: string;
  googleClientId?: string;
  googleClientSecret?: string;
  microsoftClientId?: string;
  microsoftTenant?: string;
};

export type StoredSettings = EnvConfig & {
  calendarId?: string;
  googleCalendarTimeZone?: string;
  calendarViewMode?: CalendarViewMode;
  icalCalendarUrl?: string;
  spotifyRedirectUri?: string;
  spotifyHideAlbumArt?: boolean;
  spotifyControlMode?: SpotifyControlMode;
  displayLock?: DisplayBinding | null;
  googleRedirectUri?: string;
  microsoftRedirectUri?: string;
  codexAccountEmail?: string;
  codexApprovalMode?: CodexApprovalMode;
  codexOpenUrl?: string;
  codexWebUrl?: string;
  terminalWorkingDirectory?: string;
  weatherLocation?: WeatherLocation;
  widgetLayout?: WidgetLayout;
  selectedCalendarIds?: string[];
  appScale?: AppScale;
  adsbLocation?: WeatherLocation;
  adsbApiUrl?: string;
  adsbApiKey?: string;
  adsbGraphicOnly?: boolean;
  idleBackground?: IdleBackgroundKind;
  idleMapLocation?: WeatherLocation;
  idleSlideshowFolder?: string;
  idleSlideshowFit?: SlideshowFit;
  updatePreference?: UpdatePreference;
  startupUpdatePolicyVersion?: number;
  githubUpdateToken?: string;
  clockTimeZone?: string;
  clockFaceMode?: ClockFaceMode;
};

type AppScale = 75 | 100 | 125 | 150 | 175 | 200;
type UpdatePreference = "notify" | "auto-download" | "auto-install" | "ignore";
export type CodexApprovalMode = "on-request" | "auto-review" | "never";
const LEGACY_SPOTIFY_REDIRECT_URI = "http://127.0.0.1:420/callback";
export const DEFAULT_SPOTIFY_REDIRECT_URI = "http://127.0.0.1:4200/callback";
export const DEFAULT_GOOGLE_REDIRECT_URI = "http://127.0.0.1:8911";
export const DEFAULT_MICROSOFT_REDIRECT_URI = "http://localhost:8912";
export const DEFAULT_CODEX_OPEN_URL = "codex://threads/new";
export const DEFAULT_CODEX_WEB_URL = "https://chatgpt.com/codex";
export const DEFAULT_ADSB_API_URL = "https://api.adsb.lol/v2/lat/{lat}/lon/{lon}/dist/{radius}";
export const APP_SCALES: AppScale[] = [75, 100, 125, 150, 175, 200];
export const APP_VERSION = "V0.5.15";

export const CODEX_APPROVAL_LABELS: Record<CodexApprovalMode, string> = {
  "on-request": "Ask first",
  "auto-review": "Auto review",
  never: "Never ask",
};

export function googleClientSource(settings: StoredSettings, env: EnvConfig) {
  return settings.googleClientId ? "Settings" : env.googleClientId ? "keys.env" : "Not configured";
}

export function normalizeAppScale(value?: number): AppScale {
  return APP_SCALES.includes(value as AppScale) ? value as AppScale : 100;
}

export function normalizeIdleBackground(value?: string): IdleBackgroundKind {
  if (value === "reactive") return "stars";
  return ["waves", "fish", "stars", "topographic", "slideshow"].includes(value || "") ? value as IdleBackgroundKind : "waves";
}

export function normalizeSlideshowFit(value?: string): SlideshowFit {
  return value === "contain" ? "contain" : "crop";
}

export function normalizeUpdatePreference(value?: string): UpdatePreference {
  return ["notify", "auto-download", "auto-install", "ignore"].includes(value || "") ? value as UpdatePreference : "notify";
}

export function normalizeClockTimeZone(value?: string) {
  if (!value || value === "system") return "system";
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: value }).format();
    return value;
  } catch {
    return "system";
  }
}

export function normalizeClockFaceMode(value?: string): ClockFaceMode | undefined {
  return value === "analog" || value === "digital" ? value : undefined;
}

export function normalizeSettings(settings: StoredSettings): StoredSettings {
  return {
    ...settings,
    googleClientId: settings.googleClientId?.trim(),
    googleClientSecret: settings.googleClientSecret?.trim(),
    microsoftClientId: settings.microsoftClientId?.trim(),
    microsoftTenant: settings.microsoftTenant?.trim() || "common",
    googleRedirectUri: settings.googleRedirectUri?.trim(),
    microsoftRedirectUri: settings.microsoftRedirectUri?.trim() || DEFAULT_MICROSOFT_REDIRECT_URI,
    googleCalendarTimeZone: normalizeTimeZone(settings.googleCalendarTimeZone),
    calendarViewMode: normalizeCalendarView(settings.calendarViewMode),
    icalCalendarUrl: normalizeIcalCalendarUrl(settings.icalCalendarUrl),
    spotifyHideAlbumArt: Boolean(settings.spotifyHideAlbumArt),
    spotifyControlMode: normalizeSpotifyMode(settings.spotifyControlMode),
    spotifyClientId: settings.spotifyClientId?.trim(),
    spotifyClientSecret: settings.spotifyClientSecret?.trim(),
    spotifyRedirectUri: normalizeSpotifyRedirect(settings.spotifyRedirectUri),
    codexAccountEmail: settings.codexAccountEmail?.trim(),
    codexApprovalMode: normalizeCodexApprovalMode(settings.codexApprovalMode),
    codexOpenUrl: normalizeCodexOpenUrl(settings.codexOpenUrl),
    codexWebUrl: normalizeCodexWebUrl(settings.codexWebUrl),
    terminalWorkingDirectory: settings.terminalWorkingDirectory?.trim(),
    calendarId: settings.calendarId?.trim() || "primary",
    weatherLocation: settings.weatherLocation,
    appScale: normalizeAppScale(settings.appScale),
    adsbLocation: settings.adsbLocation,
    adsbApiUrl: settings.adsbApiUrl?.trim() || DEFAULT_ADSB_API_URL,
    adsbApiKey: settings.adsbApiKey?.trim(),
    adsbGraphicOnly: Boolean(settings.adsbGraphicOnly),
    idleBackground: normalizeIdleBackground(settings.idleBackground),
    idleMapLocation: settings.idleMapLocation,
    idleSlideshowFolder: settings.idleSlideshowFolder?.trim(),
    idleSlideshowFit: normalizeSlideshowFit(settings.idleSlideshowFit),
    updatePreference: normalizeUpdatePreference(settings.updatePreference),
    startupUpdatePolicyVersion: 2,
    githubUpdateToken: settings.githubUpdateToken?.trim(),
    clockTimeZone: normalizeClockTimeZone(settings.clockTimeZone),
    clockFaceMode: normalizeClockFaceMode(settings.clockFaceMode),
    widgetLayout: normalizeWidgetLayout(settings.widgetLayout),
    selectedCalendarIds: Array.isArray(settings.selectedCalendarIds)
      ? settings.selectedCalendarIds.filter((id) => typeof id === "string" && id.trim()).map((id) => id.trim())
      : undefined,
  };
}

export function normalizeSpotifyRedirect(uri?: string) {
  const trimmed = uri?.trim();
  if (!trimmed || trimmed === LEGACY_SPOTIFY_REDIRECT_URI) {
    return DEFAULT_SPOTIFY_REDIRECT_URI;
  }
  return trimmed;
}

export function normalizeCodexApprovalMode(mode?: string): CodexApprovalMode {
  return mode === "auto-review" || mode === "never" ? mode : "on-request";
}

export function normalizeCodexOpenUrl(url?: string) {
  const trimmed = url?.trim();
  if (!trimmed) {
    return DEFAULT_CODEX_OPEN_URL;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "codex:" || parsed.protocol === "https:" ? trimmed : DEFAULT_CODEX_OPEN_URL;
  } catch {
    return DEFAULT_CODEX_OPEN_URL;
  }
}

export function normalizeCodexWebUrl(url?: string) {
  const trimmed = url?.trim();
  if (!trimmed) {
    return DEFAULT_CODEX_WEB_URL;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" ? trimmed : DEFAULT_CODEX_WEB_URL;
  } catch {
    return DEFAULT_CODEX_WEB_URL;
  }
}
