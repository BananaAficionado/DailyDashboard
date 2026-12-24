import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useMemo, useRef, useState } from "react";
import { AircraftPanel } from "./AircraftPanel";
import { clockAgendaItem, eventStartDate } from "./calendarEvents";
import { normalizeCalendarView } from "./calendarLayout";
import { CalendarPanel } from "./CalendarPanel";
import { ClockWidget } from "./ClockWidget";
import { CodexPanel } from "./CodexPanel";
import { normalizeTimeZone } from "./dates";
import { readDisplayLockInfo } from "./DisplayLockSetting";
import { IdleDashboard } from "./IdleBackgrounds";
import { MeetingReminder } from "./MeetingReminder";
import { mockConfig } from "./mocks";
import { friendlyAuthError, type Provider } from "./oauth";
import { isMockMode, isTauri, openExternal } from "./platform";
import { Rail, useRailPeek } from "./Rail";
import {
  DEFAULT_ADSB_API_URL,
  type EnvConfig,
  googleClientSource,
  normalizeAppScale,
  normalizeClockFaceMode,
  normalizeClockTimeZone,
  normalizeCodexApprovalMode,
  normalizeIdleBackground,
  normalizeSettings,
  normalizeSlideshowFit,
  type StoredSettings,
} from "./settings";
import { SetupOverlay } from "./SettingsDialog";
import { normalizeSpotifyMode } from "./spotifyLocal";
import { SpotifyPanel } from "./SpotifyPanel";
import { TerminalPanel } from "./TerminalPanel";
import { loadStoredTokens } from "./tokenStorage";
import { useAccounts } from "./useAccounts";
import { useAircraft } from "./useAircraft";
import { useAppUpdates } from "./useAppUpdates";
import { useCalendar } from "./useCalendar";
import { useCodex } from "./useCodex";
import { useErrorToast } from "./useErrorToast";
import { useSpotify } from "./useSpotify";
import { useTerminal } from "./useTerminal";
import { useWeather } from "./useWeather";
import { useWidgetDrag } from "./useWidgetDrag";
import { currentWeatherLocation, findWeatherLocation, friendlyWeatherError, type WeatherLocation } from "./weatherApi";
import { WeatherPanel } from "./WeatherPanel";
import {
  addWidgetToLayout,
  buildDashboardEntries,
  cleanWidgetStacks,
  DEFAULT_WIDGET_SIZES,
  normalizeWidgetLayout,
  type WidgetId,
  type WidgetLayout,
} from "./widgetLayout";
import { GridDropGuides, WidgetSlot } from "./WidgetSlot";

const REMINDER_LEAD_MS = 5 * 60_000;

type InitialConfig = { env: EnvConfig; settings: StoredSettings };

async function toggleFullscreen() {
  if (!isTauri()) return;
  const display = await readDisplayLockInfo();
  if (display.supported && display.binding) throw new Error("Unlock the dedicated display in Settings before changing fullscreen.");
  const appWindow = getCurrentWindow();
  await appWindow.setFullscreen(!(await appWindow.isFullscreen()));
}

export default function App() {
  const [settings, setSettings] = useState<StoredSettings>({});
  const [env, setEnv] = useState<EnvConfig>({});
  const [ready, setReady] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [dismissedReminders, setDismissedReminders] = useState<string[]>([]);
  const [dismissedUpdate, setDismissedUpdate] = useState<string | null>(null);
  const toast = useErrorToast();
  const reportError = toast.report;
  const peek = useRailPeek();

  // Saves can follow one another before React re-renders, so patches build on the last saved value.
  const latestSettings = useRef(settings);
  function applySettings(next: StoredSettings) {
    latestSettings.current = next;
    setSettings(next);
  }
  async function saveSettings(next: StoredSettings) {
    const normalized = normalizeSettings(next);
    if (isTauri()) await invoke("save_settings", { settings: normalized });
    applySettings(normalized);
  }
  function updateSettings(patch: Partial<StoredSettings>) {
    return saveSettings({ ...latestSettings.current, ...patch }).catch(reportError);
  }

  const timeZone = normalizeTimeZone(settings.googleCalendarTimeZone);
  const viewMode = normalizeCalendarView(settings.calendarViewMode);
  const spotifyMode = normalizeSpotifyMode(settings.spotifyControlMode);
  const appScale = normalizeAppScale(settings.appScale);
  const layout = normalizeWidgetLayout(settings.widgetLayout);
  const entries = buildDashboardEntries(layout);
  const aircraftLocation = settings.adsbLocation || settings.weatherLocation;

  const accounts = useAccounts(settings, env, reportError);
  const calendar = useCalendar({ settings, viewMode, timeZone, ready, accounts, onError: reportError });
  const spotify = useSpotify({ mode: spotifyMode, ready, accounts, onError: reportError });
  const { weather, now: weatherNow } = useWeather(settings.weatherLocation, reportError);
  const { aircraft, error: aircraftError } = useAircraft({
    location: aircraftLocation,
    urlTemplate: settings.adsbApiUrl || DEFAULT_ADSB_API_URL,
    apiKey: settings.adsbApiKey,
    visible: layout.visible.includes("aircraft"),
  });
  const codex = useCodex(settings, reportError);
  const terminal = useTerminal(settings.terminalWorkingDirectory);
  const updates = useAppUpdates(ready, settings.githubUpdateToken);

  const sizeOf = (widget: WidgetId) => entries.find((entry) => entry.widget === widget)?.size || DEFAULT_WIDGET_SIZES[widget];
  const saveLayout = (next: WidgetLayout) => updateSettings({ widgetLayout: next });
  const drag = useWidgetDrag(layout, sizeOf, saveLayout);

  useEffect(() => {
    async function boot() {
      try {
        if (isTauri()) {
          const initial = await invoke<InitialConfig>("load_initial_config");
          const tokens = await loadStoredTokens((command, args) => invoke(command, args), localStorage);
          setEnv(initial.env);
          accounts.restoreTokens(tokens);
          applySettings({ calendarId: "primary", ...initial.settings });
          setSetupOpen(!initial.env.googleClientId && !initial.settings.googleClientId);
        } else if (isMockMode()) {
          const mock = mockConfig();
          setEnv(mock.env);
          applySettings(mock.settings);
        } else {
          applySettings({ calendarId: "primary" });
          setSetupOpen(true);
        }
      } catch (error) {
        reportError(error);
      } finally {
        // Set together with the settings above, because data hooks start loading as soon as it is true.
        setReady(true);
      }
    }
    void boot();
  }, []);

  useEffect(() => {
    const reload = () => {
      setSetupOpen(false);
      invoke<InitialConfig>("load_initial_config").then((config) => applySettings(config.settings)).catch(reportError);
    };
    window.addEventListener("dashboard-display-unlocked", reload);
    return () => window.removeEventListener("dashboard-display-unlocked", reload);
  }, []);

  async function connect(provider: Provider) {
    toast.clear();
    try {
      await accounts.connect(provider, latestSettings.current);
      setSetupOpen(false);
    } catch (error) {
      if (!accounts.clients[provider].id) setSetupOpen(true);
      const message = error instanceof Error ? error.message : String(error);
      reportError(friendlyAuthError(message, accounts.clients.google.id, googleClientSource(settings, env)));
    }
  }

  function hideWidget(widget: WidgetId) {
    const visible = layout.visible.filter((id) => id !== widget);
    void saveLayout({ ...layout, visible, stacks: cleanWidgetStacks(layout.stacks, visible) });
  }

  function toggleWidget(widget: WidgetId) {
    if (layout.visible.includes(widget)) hideWidget(widget);
    else void saveLayout(addWidgetToLayout(layout, widget));
  }

  async function saveLocation(key: "weatherLocation" | "adsbLocation", find: () => Promise<WeatherLocation | null>) {
    try {
      const location = await find();
      if (!location) return false;
      await updateSettings({ [key]: location });
      return true;
    } catch (error) {
      reportError(friendlyWeatherError(error));
      return false;
    }
  }

  const { events, now } = calendar;
  const agenda = useMemo(() => events.map(clockAgendaItem), [events]);
  const reminder = useMemo(() => events
    .filter((event) => event.start.dateTime && !dismissedReminders.includes(event.id))
    .map((event) => ({ event, startsIn: eventStartDate(event).getTime() - now.getTime() }))
    .filter(({ startsIn }) => startsIn >= 0 && startsIn <= REMINDER_LEAD_MS)
    .sort((a, b) => a.startsIn - b.startsIn)[0]?.event, [dismissedReminders, events, now]);

  function renderWidget(widget: WidgetId) {
    const size = sizeOf(widget);
    const compact = size === "half";
    const onClose = () => hideWidget(widget);
    switch (widget) {
      case "clock":
        return (
          <ClockWidget
            size={size}
            timeZone={normalizeClockTimeZone(settings.clockTimeZone)}
            faceMode={normalizeClockFaceMode(settings.clockFaceMode)}
            agenda={agenda}
            onTimeZoneChange={(clockTimeZone) => updateSettings({ clockTimeZone })}
            onFaceModeChange={(clockFaceMode) => updateSettings({ clockFaceMode })}
            onClose={onClose}
          />
        );
      case "calendar":
        return (
          <CalendarPanel
            calendar={calendar}
            size={size}
            viewMode={viewMode}
            timeZone={timeZone}
            onViewModeChange={(calendarViewMode) => updateSettings({ calendarViewMode })}
            onSelectSources={(selectedCalendarIds) => updateSettings({ selectedCalendarIds })}
            onOpenLink={(url) => openExternal(url).catch(reportError)}
            onOpenSettings={() => setSetupOpen(true)}
            onClose={onClose}
          />
        );
      case "spotify":
        return (
          <SpotifyPanel
            playback={spotify.playback}
            isSavedTrack={spotify.isSaved}
            volumePercent={spotify.volume}
            connected={spotify.playback?.source === "local" || (spotifyMode !== "local" && Boolean(accounts.tokens.spotify))}
            localMode={spotifyMode !== "api"}
            localStatus={spotify.localStatus}
            compact={compact}
            hideAlbumArt={Boolean(settings.spotifyHideAlbumArt)}
            onHideAlbumArtChange={(spotifyHideAlbumArt) => updateSettings({ spotifyHideAlbumArt })}
            onCommand={spotify.command}
            onConnect={() => connect("spotify")}
            onOpenSpotify={() => invoke("open_local_spotify").catch(reportError)}
            onClose={onClose}
          />
        );
      case "weather":
        return (
          <WeatherPanel
            location={settings.weatherLocation}
            weather={weather}
            weatherNow={weatherNow}
            compact={compact}
            narrow={size === "tall"}
            onSearch={(query) => saveLocation("weatherLocation", () => findWeatherLocation(query))}
            onUseCurrentLocation={() => saveLocation("weatherLocation", currentWeatherLocation)}
            onClearLocation={() => updateSettings({ weatherLocation: undefined })}
            onClose={onClose}
          />
        );
      case "aircraft":
        return (
          <AircraftPanel
            aircraft={aircraft}
            error={aircraftError}
            location={aircraftLocation}
            graphicOnly={Boolean(settings.adsbGraphicOnly)}
            compact={compact}
            onGraphicOnlyChange={(adsbGraphicOnly) => updateSettings({ adsbGraphicOnly })}
            onLocationChange={(adsbLocation) => updateSettings({ adsbLocation })}
            onUseCurrentLocation={() => saveLocation("adsbLocation", currentWeatherLocation)}
            onClose={onClose}
          />
        );
      case "codex":
        return (
          <CodexPanel
            session={codex}
            now={now}
            accountEmail={settings.codexAccountEmail?.trim()}
            approvalMode={normalizeCodexApprovalMode(settings.codexApprovalMode)}
            compact={compact}
            onApprovalModeChange={(codexApprovalMode) => updateSettings({ codexApprovalMode })}
            onClose={onClose}
          />
        );
      case "terminal":
        return (
          <TerminalPanel
            session={terminal}
            compact={compact}
            wide={size === "wide" || size === "full"}
            workingDirectory={settings.terminalWorkingDirectory}
            onClose={onClose}
          />
        );
    }
  }

  return (
    <main
      className={`app-shell app-scale-${appScale} ${peek.open ? "rail-peek-open" : "rail-peek-closed"} ${arranging ? "rearrange-mode" : ""} ${drag.dragged ? "dragging-widget" : ""}`}
      style={{ "--app-scale": appScale / 100 }}
    >
      <Rail
        visible={layout.visible}
        arranging={arranging}
        peek={peek}
        onToggleWidget={toggleWidget}
        onToggleArranging={() => setArranging((current) => !current)}
        onOpenSettings={() => setSetupOpen(true)}
      />

      <section className={`dashboard-grid widget-count-${entries.length} ${entries.length ? "" : "empty-dashboard-grid"} ${drag.preview?.type === "grid" ? `grid-preview-${drag.preview.mode}` : ""}`}>
        {drag.dragged ? <GridDropGuides preview={drag.preview} /> : null}
        {entries.length ? null : (
          <IdleDashboard
            kind={normalizeIdleBackground(settings.idleBackground)}
            location={settings.idleMapLocation || settings.weatherLocation}
            slideshowFolder={settings.idleSlideshowFolder}
            slideshowFit={normalizeSlideshowFit(settings.idleSlideshowFit)}
            onKindChange={(idleBackground) => updateSettings({ idleBackground })}
            onShowWidgets={() => {
              peek.show();
              requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(".rail-button")?.focus());
            }}
          />
        )}
        {entries.map((entry) => (
          <WidgetSlot key={entry.widget} entry={entry} arranging={arranging} drag={drag} onHide={() => hideWidget(entry.widget)}>
            {renderWidget(entry.widget)}
          </WidgetSlot>
        ))}
      </section>

      {setupOpen ? (
        <SetupOverlay
          settings={settings}
          env={env}
          accounts={accounts}
          updates={updates}
          error={toast.error}
          widgetLayout={layout}
          onSave={saveSettings}
          onClose={() => setSetupOpen(false)}
          onConnect={connect}
          onDisconnect={(provider) => accounts.disconnect(provider).catch(reportError)}
          onSaveLayout={(widgetLayout) => saveSettings({ ...latestSettings.current, widgetLayout })}
          onOpenCodex={() => codex.open()}
          onToggleFullscreen={() => toggleFullscreen().catch(reportError)}
        />
      ) : null}
      {reminder ? <MeetingReminder event={reminder} timeZone={timeZone} onDismiss={() => setDismissedReminders((ids) => [...ids, reminder.id])} /> : null}
      {updates.available && dismissedUpdate !== updates.available.version && !setupOpen ? (
        <div className="update-notice" role="status" aria-live="polite">
          <span>Daily Dashboard {updates.available.version} is available.</span>
          <button onClick={() => openExternal(updates.available!.releaseUrl).catch(reportError)}>View release</button>
          <button aria-label="Dismiss update notification" onClick={() => setDismissedUpdate(updates.available!.version)}>×</button>
        </div>
      ) : null}
      {toast.error && !setupOpen ? <div className={`toast ${toast.visible ? "show" : "hide"}`}>{toast.error}</div> : null}
    </main>
  );
}
