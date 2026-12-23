import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Bot,
  CalendarDays,
  CloudSun,
  LayoutGrid,
  ListMusic,
  Maximize2,
  Plane,
  RefreshCcw,
  Settings,
  Terminal,
  X,
} from "lucide-react";
import { normalizeCalendarView } from "./calendarLayout";
import { calendarTimeZoneOptions, normalizeTimeZone } from "./dates";
import { DisplayLockSetting } from "./DisplayLockSetting";
import { maskClientId, type Provider } from "./oauth";
import { openExternal } from "./platform";
import {
  APP_SCALES,
  APP_VERSION,
  CODEX_APPROVAL_LABELS,
  DEFAULT_ADSB_API_URL,
  DEFAULT_CODEX_OPEN_URL,
  DEFAULT_CODEX_WEB_URL,
  DEFAULT_GOOGLE_REDIRECT_URI,
  DEFAULT_MICROSOFT_REDIRECT_URI,
  DEFAULT_SPOTIFY_REDIRECT_URI,
  type EnvConfig,
  googleClientSource,
  normalizeAppScale,
  normalizeCodexApprovalMode,
  normalizeIdleBackground,
  normalizeSlideshowFit,
  normalizeUpdatePreference,
  type StoredSettings,
} from "./settings";
import { normalizeSpotifyMode } from "./spotifyLocal";
import type { Accounts } from "./useAccounts";
import type { AppUpdates } from "./useAppUpdates";
import { currentWeatherLocation, findWeatherLocation, friendlyWeatherError, type WeatherLocation } from "./weatherApi";
import { addWidgetToLayout, WIDGET_FEATURE_FLAGS, WIDGET_LABELS, type WidgetLayout } from "./widgetLayout";

/** City lookup shared by every setting that stores a location. */
function LocationSearch({ label, placeholder = "City or suburb", onSelect }: {
  label: string;
  placeholder?: string;
  onSelect: (location: WeatherLocation) => void;
}) {
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  async function select(find: () => Promise<WeatherLocation | null>) {
    setSearching(true);
    setError("");
    try {
      const location = await find();
      if (location) {
        onSelect(location);
        setQuery("");
      }
    } catch (err) {
      setError(friendlyWeatherError(err));
    } finally {
      setSearching(false);
    }
  }
  const search = () => select(() => findWeatherLocation(query));

  return (
    <>
      <div className="setup-grid weather-settings-grid">
        <label>
          <span>{label}</span>
          <input
            value={query}
            placeholder={placeholder}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              void search();
            }}
          />
        </label>
        <div className="weather-settings-actions">
          <button onClick={search}>{searching ? "Searching" : "Search"}</button>
          <button onClick={() => select(currentWeatherLocation)}>Use Location</button>
        </div>
      </div>
      {error ? <p className="error-line">{error}</p> : null}
    </>
  );
}

function TextField({ label, hint, onChange, ...input }: {
  label: string;
  hint?: string;
  value: string;
  type?: "password" | "url";
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label>
      <span>{label}</span>
      <input {...input} onChange={(event) => onChange(event.target.value)} />
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

export function SetupOverlay({ settings, env, accounts, updates, error, widgetLayout, onSave, onClose, onConnect, onDisconnect, onSaveLayout, onOpenCodex, onToggleFullscreen }: {
  settings: StoredSettings;
  env: EnvConfig;
  accounts: Accounts;
  updates: AppUpdates;
  error: string;
  widgetLayout: WidgetLayout;
  onSave: (settings: StoredSettings) => Promise<void>;
  onClose: () => void;
  onConnect: (provider: Provider) => Promise<void>;
  onDisconnect: (provider: Provider) => void;
  onSaveLayout: (layout: WidgetLayout) => Promise<void>;
  onOpenCodex: () => void;
  onToggleFullscreen: () => void;
}) {
  const googleConnected = Boolean(accounts.tokens.google);
  const microsoftConnected = Boolean(accounts.tokens.microsoft);
  const spotifyConnected = Boolean(accounts.tokens.spotify);
  const [draft, setDraft] = useState<StoredSettings>({
    calendarId: "primary",
    googleCalendarTimeZone: normalizeTimeZone(settings.googleCalendarTimeZone),
    spotifyRedirectUri: DEFAULT_SPOTIFY_REDIRECT_URI,
    googleRedirectUri: DEFAULT_GOOGLE_REDIRECT_URI,
    microsoftRedirectUri: DEFAULT_MICROSOFT_REDIRECT_URI,
    codexApprovalMode: "on-request",
    codexOpenUrl: DEFAULT_CODEX_OPEN_URL,
    codexWebUrl: DEFAULT_CODEX_WEB_URL,
    microsoftTenant: "common",
    ...settings,
  });
  const update = (patch: Partial<StoredSettings>) => setDraft((current) => ({ ...current, ...patch }));
  const [activeSection, setActiveSection] = useState("application");
  const [displayLockSupported, setDisplayLockSupported] = useState(false);
  const [saveState, setSaveState] = useState("");
  const [updateError, setUpdateError] = useState("");
  const showUpdateError = (error: unknown) => setUpdateError(String(error));
  const { available, previous, downloaded, busy: updateBusy } = updates;
  const panelRef = useRef<HTMLElement>(null);
  const settingsSections = [
    { id: "application", label: "General", icon: Settings, enabled: true },
    { id: "appearance", label: "Appearance", icon: LayoutGrid, enabled: true },
    { id: "updates", label: "Updates", icon: RefreshCcw, enabled: true },
    { id: "calendar", label: "Calendars", icon: CalendarDays, enabled: WIDGET_FEATURE_FLAGS.calendar },
    { id: "spotify", label: "Music", icon: ListMusic, enabled: WIDGET_FEATURE_FLAGS.spotify },
    { id: "weather", label: "Weather", icon: CloudSun, enabled: WIDGET_FEATURE_FLAGS.weather },
    { id: "aircraft", label: "Aircraft", icon: Plane, enabled: WIDGET_FEATURE_FLAGS.aircraft },
    { id: "codex", label: "Codex", icon: Bot, enabled: WIDGET_FEATURE_FLAGS.codex },
    { id: "terminal", label: "Terminal", icon: Terminal, enabled: WIDGET_FEATURE_FLAGS.terminal },
    { id: "layout", label: "Widgets", icon: LayoutGrid, enabled: true },
  ].filter((section) => section.enabled);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLButtonElement>(".settings-close-button")?.focus();
    return () => previousFocus?.focus();
  }, []);

  function handleDialogKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
    }
    if (event.key !== "Tab") return;
    const controls = [...(panelRef.current?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]'
    ) || [])].filter((element) => element.getClientRects().length > 0);
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  const [calendarAdvancedOpen, setCalendarAdvancedOpen] = useState(false);
  const [spotifyAdvancedOpen, setSpotifyAdvancedOpen] = useState(false);
  const [folderError, setFolderError] = useState("");

  useEffect(() => { setSaveState(""); }, [draft]);

  async function save() {
    setSaveState("Saving…");
    try {
      await onSave(draft);
      setSaveState("Settings saved");
    } catch {
      setSaveState("Could not save. Try again.");
    }
  }

  async function saveThenConnect(provider: Provider) {
    await onSave(draft);
    await onConnect(provider);
  }

  async function saveThenOpenCodex() {
    onOpenCodex();
    await onSave(draft);
  }

  async function chooseSlideshowFolder() {
    try {
      const folder = await invoke<string | null>("select_slideshow_folder");
      if (folder) {
        update({ idleSlideshowFolder: folder });
        await onSave({ ...draft, idleSlideshowFolder: folder });
      }
    } catch (err) {
      setFolderError(`Could not open the folder picker: ${String(err)}`);
    }
  }

  return (
    <div className="setup-backdrop">
      <section className="setup-panel" ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="settings-title" onKeyDown={handleDialogKeyDown}>
        <header>
          <div><h2 id="settings-title">Settings</h2><p>Make this dashboard yours.</p></div>
          <button className="icon-button settings-close-button" onClick={onClose} title="Close">
            <X size={18} />
          </button>
        </header>
        <div className="settings-body">
        <nav className="settings-nav" aria-label="Settings sections">
          {settingsSections.map(({ id, label, icon: Icon }) => (
            <button key={id} className={activeSection === id ? "selected" : ""}
              aria-current={activeSection === id ? "page" : undefined}
              aria-controls={`settings-${id}`}
              onClick={() => { setActiveSection(id); panelRef.current?.querySelector(".settings-content")?.scrollTo(0, 0); }}>
              <Icon size={16} /><span>{label}</span>
            </button>
          ))}
          <small>Daily Dashboard<br />Version {APP_VERSION}</small>
        </nav>
        <div className="settings-content" onChange={() => setSaveState("")}>
        <section id="settings-application" hidden={activeSection !== "application"} className="settings-section">
          <div className="provider-panel">
            <div>
              <strong>Application</strong>
              <span>Window controls</span>
              <small>Version {APP_VERSION}</small>
            </div>
            <button className="settings-action-button" disabled={displayLockSupported && Boolean(draft.displayLock)} title={displayLockSupported && draft.displayLock ? "Unlock the dedicated display to change fullscreen" : undefined} onClick={onToggleFullscreen}>
              <Maximize2 size={16} />
              <span>Toggle Full Screen</span>
            </button>
          </div>
          <div className="scale-setting">
            <label htmlFor="application-scale">Application scale <strong>{normalizeAppScale(draft.appScale)}%</strong></label>
            <input
              id="application-scale"
              type="range"
              min="0"
              max={APP_SCALES.length - 1}
              step="1"
              value={APP_SCALES.indexOf(normalizeAppScale(draft.appScale))}
              onChange={(event) => update({ appScale: APP_SCALES[Number(event.target.value)] })}
            />
            <div>{APP_SCALES.map((scale) => <button key={scale} className={normalizeAppScale(draft.appScale) === scale ? "selected" : ""} onClick={() => update({ appScale: scale })}>{scale}%</button>)}</div>
          </div>
          <DisplayLockSetting value={draft.displayLock} onChange={displayLock => update({ displayLock })} onSupported={setDisplayLockSupported} />
        </section>
        <section id="settings-appearance" hidden={activeSection !== "appearance"} className="settings-section">
          <div className="provider-panel"><div><strong>Appearance</strong><span>Backgrounds when all widgets are hidden</span></div></div>
          <div className="idle-settings">
            <label>
              <span>No-widgets background</span>
              <select value={normalizeIdleBackground(draft.idleBackground)} onChange={(event) => update({ idleBackground: normalizeIdleBackground(event.target.value) })}>
                <option value="waves">Waves (original)</option>
                <option value="fish">Pixel fish pond</option>
                <option value="stars">Location-aware night sky</option>
                <option value="topographic">Panning topographic map</option>
                <option value="slideshow">Album slideshow</option>
              </select>
            </label>
            {["topographic", "stars"].includes(normalizeIdleBackground(draft.idleBackground)) ? (
              <LocationSearch label="Background location" placeholder={draft.idleMapLocation?.name} onSelect={(idleMapLocation) => update({ idleMapLocation })} />
            ) : null}
            {normalizeIdleBackground(draft.idleBackground) === "slideshow" ? <>
            <div className="folder-setting">
              <div><span>Slideshow album folder</span><small>{draft.idleSlideshowFolder || "No folder selected"}</small></div>
              <button onClick={chooseSlideshowFolder}>Choose folder</button>
            </div>
            <label>
              <span>Slideshow image fit</span>
              <select value={normalizeSlideshowFit(draft.idleSlideshowFit)} onChange={(event) => update({ idleSlideshowFit: normalizeSlideshowFit(event.target.value) })}>
                <option value="crop">Crop to fit</option>
                <option value="contain">Shrink to fit with blurred background</option>
              </select>
            </label>
            </> : null}
            {folderError ? <p className="error-line">{folderError}</p> : null}
          </div>
        </section>
        <section id="settings-updates" hidden={activeSection !== "updates"} className="settings-section">
          <div className="provider-panel"><div><strong>Updates</strong><span>Daily Dashboard {APP_VERSION}</span></div></div>
          <div className="update-settings">
            <label>
              <span>Updates on Dashboard startup</span>
              <select value={normalizeUpdatePreference(draft.updatePreference)} onChange={(event) => update({ updatePreference: normalizeUpdatePreference(event.target.value) })}>
                <option value="notify">Notify me only (default)</option>
                <option value="auto-download">Download on startup; install manually</option>
                <option value="auto-install" disabled={!updates.canAutoInstall}>Automatically download and install on startup{!updates.canAutoInstall ? " (Windows only)" : ""}</option>
                <option value="ignore">Disable update checks</option>
              </select>
            </label>
            <p className="setup-note">Automatic downloads and installation are off by default. Dashboard checks stable GitHub releases on launch and notifies you when an update is available. Public releases need no account or token; private releases need optional access credentials below. Choose an automatic mode above to opt in, or Notify me only to opt out while keeping notifications. Save to apply. Recovery launches skip update checks.</p>
            <details className="private-update-access"><summary>Private-repository access (optional)</summary><label><span>GitHub token · Contents: read</span><input type="password" value={draft.githubUpdateToken || ""} autoComplete="off" onChange={event => update({ githubUpdateToken: event.target.value })} /></label><small>Public releases work without an account or token. Use this only while the releases are private.</small></details>
            <div className="update-actions">
              <button disabled={updateBusy} onClick={() => onSave(draft).then(() => updates.check(draft.githubUpdateToken)).catch(showUpdateError)}>Check now</button>
              {available ? <button onClick={() => openExternal(available.releaseUrl).catch(showUpdateError)}>View release</button> : null}
              {available && !downloaded ? <button disabled={updateBusy || !available.assetUrl} onClick={() => updates.download().catch(showUpdateError)}>Download {available.version}</button> : null}
              {downloaded && updates.canAutoInstall ? <button disabled={updateBusy} onClick={() => updates.install(false).catch(showUpdateError)}>Install now</button> : null}
              {downloaded && updates.canAutoInstall ? <button disabled={updateBusy} onClick={() => updates.install(true).catch(showUpdateError)}>Install next reboot</button> : null}
            </div>
            {updates.status ? <small className="update-status">{updates.status}</small> : null}
            {available?.notes ? <details><summary>What’s new in {available.version}</summary><p>{available.notes.slice(0, 1200)}</p></details> : null}
            <div className="rollback-settings">
              <div>
                <strong>Rollback</strong>
                <small>Restore the immediately previous stable release. Automatic installation pauses after rollback so the older version can stay installed. Your dashboard settings are retained.</small>
              </div>
              <div className="update-actions">
                <button disabled={updateBusy} onClick={() => onSave(draft).then(() => updates.checkForRollback(draft.githubUpdateToken)).catch(showUpdateError)}>
                  {previous ? "Refresh previous release" : "Find previous release"}
                </button>
                {previous ? (
                  <button className="rollback-button" disabled={updateBusy || !previous.assetUrl || !updates.canAutoInstall} onClick={() => updates.rollback().catch(showUpdateError)}>
                    Rollback to {previous.version}
                  </button>
                ) : null}
              </div>
            </div>
          </div>
          {updateError ? <p className="error-line" role="alert">{updateError}</p> : null}
        </section>
        {WIDGET_FEATURE_FLAGS.calendar ? <section id="settings-calendar" hidden={activeSection !== "calendar"} className="settings-section calendar-settings-group">
          <div className="calendar-display-summary"><strong>Calendar display</strong><span>Work shows Monday–Friday, 9 AM–6 PM. Day and Week can also show all 24 hours.</span><label>Calendar view<select value={normalizeCalendarView(draft.calendarViewMode)} onChange={event => update({ calendarViewMode: normalizeCalendarView(event.target.value) })}><option value="day">Day</option><option value="work">Work · Monday–Friday</option><option value="week">Week · Sunday–Saturday</option></select></label></div>
          <div className="calendar-settings-subgroup">
          <div className="provider-panel">
            <div>
              <strong>Google Calendar</strong>
              <span>{googleConnected ? "Live sync connected" : "Live sync"}</span>
              {calendarAdvancedOpen ? <small>{googleClientSource(settings, env)}: {maskClientId(accounts.clients.google.id)}</small> : null}
            </div>
            <button onClick={() => saveThenConnect("google")} className={googleConnected ? "connected" : ""}>
              {googleConnected ? "Google Connected" : "Sign in with Google"}
            </button>
          </div>
          <div className="setup-grid single">
            <TextField label="Calendar ID" value={draft.calendarId || "primary"} onChange={(calendarId) => update({ calendarId })} />
            <label>
              <span>Calendar Timezone</span>
              <select
                value={normalizeTimeZone(draft.googleCalendarTimeZone)}
                onChange={(event) => update({ googleCalendarTimeZone: event.target.value })}
              >
                {calendarTimeZoneOptions().map((timeZone) => (
                  <option key={timeZone} value={timeZone}>{timeZone}</option>
                ))}
              </select>
            </label>
          </div>
          <button className="advanced-toggle" onClick={() => setCalendarAdvancedOpen((open) => !open)}>
            {calendarAdvancedOpen ? "Hide Calendar Advanced" : "Calendar Advanced"}
          </button>
          {calendarAdvancedOpen ? (
            <div className="setup-grid advanced-grid">
              <TextField label="Google Client ID" value={draft.googleClientId || ""} placeholder={env.googleClientId ? "Loaded from keys.env" : "Google OAuth client ID"} onChange={(googleClientId) => update({ googleClientId })} />
              <TextField label="Google Client Secret" type="password" value={draft.googleClientSecret || ""} placeholder={env.googleClientSecret ? "Loaded from keys.env" : "Only needed for Web clients"} onChange={(googleClientSecret) => update({ googleClientSecret })} />
              <TextField label="Google Redirect URI" value={draft.googleRedirectUri || DEFAULT_GOOGLE_REDIRECT_URI} onChange={(googleRedirectUri) => update({ googleRedirectUri })} />
            </div>
          ) : null}
          {googleConnected ? <button className="section-secondary" onClick={() => onDisconnect("google")}>Clear Google</button> : null}
          </div>

        <div className="calendar-settings-subgroup">
          <div className="provider-panel">
            <div>
              <strong>Microsoft Calendar</strong>
              <span>{microsoftConnected ? "Microsoft Graph connected" : "Microsoft 365 / Outlook"}</span>
              <small>Sign in through Microsoft Entra in the system browser</small>
            </div>
            <button onClick={() => saveThenConnect("microsoft")} className={microsoftConnected ? "connected" : ""}>
              {microsoftConnected ? "Microsoft Connected" : "Sign in with Microsoft"}
            </button>
          </div>
          <div className="setup-grid advanced-grid single">
            <TextField label="Microsoft Application ID" value={draft.microsoftClientId || ""} placeholder={env.microsoftClientId ? "Loaded from keys.env" : "Entra application client ID"} onChange={(microsoftClientId) => update({ microsoftClientId })} />
            <TextField label="Microsoft Tenant" value={draft.microsoftTenant || "common"} placeholder="common" onChange={(microsoftTenant) => update({ microsoftTenant })} />
            <TextField label="Microsoft Redirect URI" value={draft.microsoftRedirectUri || DEFAULT_MICROSOFT_REDIRECT_URI} onChange={(microsoftRedirectUri) => update({ microsoftRedirectUri })} />
          </div>
          {microsoftConnected ? <button className="section-secondary" onClick={() => onDisconnect("microsoft")}>Clear Microsoft</button> : null}
        </div>

        <div className="calendar-settings-subgroup">
          <div className="provider-panel">
            <div>
              <strong>iCalendar</strong>
              <span>{draft.icalCalendarUrl ? "Read-only feed" : "Public calendar feed"}</span>
              <small>No sign-in, application ID, or Microsoft tenant required</small>
            </div>
            {draft.icalCalendarUrl ? <button onClick={() => update({ icalCalendarUrl: undefined })}>Clear Feed</button> : null}
          </div>
          <div className="setup-grid single">
            <TextField label="iCalendar URL" type="url" value={draft.icalCalendarUrl || ""} placeholder="https://calendar.example.com/public.ics" onChange={(icalCalendarUrl) => update({ icalCalendarUrl })} />
          </div>
          <p className="setup-note">Paste a public .ics or webcal:// link. The calendar is read-only and refreshed with the dashboard.</p>
        </div>
        </section> : null}

        {WIDGET_FEATURE_FLAGS.spotify ? <section id="settings-spotify" hidden={activeSection !== "spotify"} className="settings-section">
          <div className="provider-panel">
            <div>
              <strong>Spotify</strong>
              <span>{spotifyConnected ? "Playback connected" : "Playback controls"}</span>
              <small>{env.spotifyClientId ? "Client defaults loaded from keys.env" : "Client credentials saved in Settings"}</small>
            </div>
            <button onClick={() => saveThenConnect("spotify")} className={spotifyConnected ? "connected" : ""}>
              {spotifyConnected ? "Spotify Connected" : "Connect Spotify"}
            </button>
          </div>
          <div className="setup-grid single music-source-setting"><label><span>Playback controls</span><select value={normalizeSpotifyMode(draft.spotifyControlMode)} onChange={event => update({ spotifyControlMode: normalizeSpotifyMode(event.target.value) })}><option value="auto">Automatic · local Spotify first</option><option value="local">Local Spotify only · no Web API</option><option value="api">Spotify Web API</option></select></label></div>
          <p className="setup-note">Local playback and track details work without an API login. Like/save and full controls use the optional Spotify client connector.</p>
          <div className="music-connector-actions"><button onClick={() => invoke<string | null>("export_spotify_connector").then(path => setSaveState(path ? "Connector saved. Follow the setup guide to install it in Spotify." : "")).catch(error => setSaveState(String(error)))}>Export local connector</button><button onClick={() => openExternal("https://github.com/BananaAficionado/DailyDashboard/blob/main/integrations/spotify/README.md")}>Setup guide</button></div>
          <label className="checkbox-setting music-art-setting"><input type="checkbox" checked={Boolean(draft.spotifyHideAlbumArt)} onChange={event => update({ spotifyHideAlbumArt: event.target.checked })} /> Hide album art and expand media controls</label>
          <div className="setup-grid">
            <TextField label="Spotify Client ID" value={draft.spotifyClientId || ""} placeholder={env.spotifyClientId ? "Loaded from keys.env" : "Spotify client ID"} onChange={(spotifyClientId) => update({ spotifyClientId })} />
            <TextField label="Spotify Client Secret" type="password" value={draft.spotifyClientSecret || ""} placeholder={env.spotifyClientSecret ? "Loaded from keys.env" : "Optional for PKCE"} onChange={(spotifyClientSecret) => update({ spotifyClientSecret })} />
          </div>
          <button className="advanced-toggle" onClick={() => setSpotifyAdvancedOpen((open) => !open)}>
            {spotifyAdvancedOpen ? "Hide Spotify Advanced" : "Spotify Advanced"}
          </button>
          {spotifyAdvancedOpen ? (
            <div className="setup-grid advanced-grid single">
              <TextField label="Spotify Redirect URI" value={draft.spotifyRedirectUri || DEFAULT_SPOTIFY_REDIRECT_URI} onChange={(spotifyRedirectUri) => update({ spotifyRedirectUri })} />
            </div>
          ) : null}
          {spotifyConnected ? <button className="section-secondary" onClick={() => onDisconnect("spotify")}>Clear Spotify</button> : null}
        </section> : null}

        {WIDGET_FEATURE_FLAGS.weather ? <section id="settings-weather" hidden={activeSection !== "weather"} className="settings-section">
          <div className="provider-panel">
            <div>
              <strong>Weather</strong>
              <span>{draft.weatherLocation ? "Location configured" : "Location needed"}</span>
              <small>{draft.weatherLocation ? `${draft.weatherLocation.name}${draft.weatherLocation.admin1 ? `, ${draft.weatherLocation.admin1}` : ""}` : "Set this from the Weather widget"}</small>
            </div>
            {draft.weatherLocation ? (
              <button onClick={() => update({ weatherLocation: undefined })}>Clear Location</button>
            ) : null}
          </div>
          <LocationSearch label="Weather Location" onSelect={(weatherLocation) => update({ weatherLocation })} />
        </section> : null}

        {WIDGET_FEATURE_FLAGS.aircraft ? <section id="settings-aircraft" hidden={activeSection !== "aircraft"} className="settings-section">
          <div className="provider-panel">
            <div>
              <strong>Live Aircraft (ADS-B)</strong>
              <span>{draft.adsbLocation ? "Location configured" : draft.weatherLocation ? "Using weather location" : "Location needed"}</span>
              <small>ADSB.lol by default; ADSB Exchange-compatible endpoints can be configured below.</small>
            </div>
            {draft.adsbLocation ? <button onClick={() => update({ adsbLocation: undefined })}>Use Weather Location</button> : null}
          </div>
          <LocationSearch label="Aircraft Map Location" onSelect={(adsbLocation) => update({ adsbLocation })} />
          <div className="setup-grid">
            <TextField label="API URL Template" value={draft.adsbApiUrl || DEFAULT_ADSB_API_URL} hint="Use {lat}, {lon} and {radius} placeholders." onChange={(adsbApiUrl) => update({ adsbApiUrl })} />
            <TextField label="API Key (optional)" type="password" value={draft.adsbApiKey || ""} placeholder="RapidAPI / provider key" onChange={(adsbApiKey) => update({ adsbApiKey })} />
          </div>
          <label className="checkbox-setting"><input type="checkbox" checked={Boolean(draft.adsbGraphicOnly)} onChange={(event) => update({ adsbGraphicOnly: event.target.checked })} /> Aircraft graphics only by default</label>
        </section> : null}

        {WIDGET_FEATURE_FLAGS.codex ? <section id="settings-codex" hidden={activeSection !== "codex"} className="settings-section">
          <div className="provider-panel">
            <div>
              <strong>Codex</strong>
              <span>{draft.codexAccountEmail ? "OpenAI account noted" : "OpenAI account"}</span>
              <small>{draft.codexAccountEmail || "Sign in through Codex"}</small>
            </div>
            <button onClick={saveThenOpenCodex}>Open Codex</button>
          </div>
          <div className="setup-grid">
            <TextField label="OpenAI Account Email" value={draft.codexAccountEmail || ""} placeholder="you@example.com" onChange={(codexAccountEmail) => update({ codexAccountEmail })} />
            <label>
              <span>Action Approvals</span>
              <select
                value={normalizeCodexApprovalMode(draft.codexApprovalMode)}
                onChange={(event) => update({ codexApprovalMode: normalizeCodexApprovalMode(event.target.value) })}
              >
                {Object.entries(CODEX_APPROVAL_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="setup-grid advanced-grid single">
            <TextField label="Codex Open URL" value={draft.codexOpenUrl || DEFAULT_CODEX_OPEN_URL} onChange={(codexOpenUrl) => update({ codexOpenUrl })} />
            <TextField label="Codex Web URL" value={draft.codexWebUrl || DEFAULT_CODEX_WEB_URL} onChange={(codexWebUrl) => update({ codexWebUrl })} />
          </div>
        </section> : null}

        {WIDGET_FEATURE_FLAGS.terminal ? <section id="settings-terminal" hidden={activeSection !== "terminal"} className="settings-section">
          <div className="provider-panel">
            <div>
              <strong>Command Line</strong>
              <span>System shell</span>
              <small>{draft.terminalWorkingDirectory?.trim() || "Default working directory"}</small>
            </div>
          </div>
          <div className="setup-grid single">
            <TextField label="Working Directory" value={draft.terminalWorkingDirectory || ""} placeholder="Leave blank for the app default" onChange={(terminalWorkingDirectory) => update({ terminalWorkingDirectory })} />
          </div>
        </section> : null}

        <section id="settings-layout" hidden={activeSection !== "layout"} className="layout-settings">
          <strong>Visible Widgets</strong>
          <div className="widget-order">
            {widgetLayout.order.map((widget) => (
              <button
                key={widget}
                className={widgetLayout.visible.includes(widget) ? "selected" : ""}
                aria-pressed={widgetLayout.visible.includes(widget)}
                onClick={() => {
                  const nextLayout = widgetLayout.visible.includes(widget)
                    ? { ...widgetLayout, visible: widgetLayout.visible.filter((item) => item !== widget) }
                    : addWidgetToLayout(widgetLayout, widget);
                  setDraft((current) => ({ ...current, widgetLayout: nextLayout }));
                  onSaveLayout(nextLayout).catch(() => setSaveState("Could not save widget visibility. Try again."));
                }}
              >
                {WIDGET_LABELS[widget]}
              </button>
            ))}
          </div>
        </section>
        {activeSection === "calendar" || activeSection === "spotify" ? <p className="setup-note">Redirect URIs must use http://127.0.0.1 with port 1024 or higher.</p> : null}
        </div>
        </div>
        <footer className="settings-footer">
          <div role="status" aria-live="polite">{error || saveState || accounts.status || (activeSection === "layout" ? "Widget visibility saves immediately." : "Changes apply when you save.")}</div>
          <button className="settings-save" onClick={save} disabled={saveState === "Saving…"}>Save settings</button>
        </footer>
      </section>
    </div>
  );
}
