import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Clock3,
  CloudSun,
  Droplets,
  Pause,
  Play,
  Settings,
  Sun,
  Sunrise,
  Thermometer,
  X,
} from "lucide-react";
import { InteractiveMap } from "./InteractiveMap";
import {
  formatWeatherTime,
  upcomingWeatherDays,
  type WeatherData,
  type WeatherDay,
  weatherHourIndex,
  weatherLocalTime,
  weatherSolarState,
} from "./weather";
import { weatherAlertText, type WeatherLocation } from "./weatherApi";
import {
  formatForecastDay,
  formatGraphHour,
  smoothPath,
  solarTimeX,
  temperatureColour,
  temperatureGradientStops,
  weatherCurrentTimeX,
} from "./weatherChart";

export function WeatherPanel({ location, weather, weatherNow, compact, narrow, onClose, onSearch, onUseCurrentLocation, onClearLocation }: {
  location?: WeatherLocation;
  weather: WeatherData | null;
  weatherNow: Date;
  compact: boolean;
  narrow: boolean;
  onClose: () => void;
  /** Resolves to true once the location has been found and saved. */
  onSearch: (query: string) => Promise<boolean>;
  onUseCurrentLocation: () => void;
  onClearLocation: () => void;
}) {
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  async function search() {
    setSearching(true);
    if (await onSearch(query)) setQuery("");
    setSearching(false);
  }

  const weatherContentRef = useRef<HTMLDivElement>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [forecastMode, setForecastMode] = useState<"day" | "five">("day");
  const [forecastDayIndex, setForecastDayIndex] = useState(0);
  const [rainHistoryPeriod, setRainHistoryPeriod] = useState<null | "1h" | "24h">(null);
  const [page, setPage] = useState<"forecast" | "radar">("forecast");
  const [radarFrames, setRadarFrames] = useState<Array<{ host: string; path: string; time: number; forecast: boolean }>>([]);
  const [radarFrameIndex, setRadarFrameIndex] = useState(0);
  const [radarPaused, setRadarPaused] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [radarError, setRadarError] = useState("");
  const [radarCenter, setRadarCenter] = useState(() => ({ latitude: location?.latitude || -37.8136, longitude: location?.longitude || 144.9631 }));
  const [radarZoom, setRadarZoom] = useState(7);
  const [radarMonochrome, setRadarMonochrome] = useState(true);
  const radarFrame = radarFrames[radarFrameIndex] || null;
  const showSetup = !location || settingsOpen;
  const localWeatherDate = weatherLocalTime(weatherNow, weather?.timezone)?.date;
  const availableDays = weather?.days?.length ? weather.days : weather ? [{
    date: localWeatherDate || "",
    minTemp: weather.minTemp,
    maxTemp: weather.maxTemp,
    uvIndex: weather.uvIndex,
    precipTotal: weather.precipTotal,
    precipProbability: weather.precipProbability,
    hourly: weather.hourlyPrecip.map((hour) => ({ time: hour.time, temp: weather.currentTemp, feelsLike: weather.feelsLikeTemp, precip: hour.value })),
  }] : [];
  const forecastDays = upcomingWeatherDays(availableDays, weatherNow, weather?.timezone);
  const [selectionDate, setSelectionDate] = useState(localWeatherDate);
  const activeIndex = selectionDate === localWeatherDate ? Math.min(forecastDayIndex, Math.max(0, forecastDays.length - 1)) : 0;
  const activeDay = forecastDays[activeIndex];
  const isToday = activeDay?.date === localWeatherDate;
  const currentConditions = isToday && availableDays[0]?.date === localWeatherDate;
  const solar = weatherSolarState(forecastDays.find(day => day.date === localWeatherDate), weatherNow, weather?.timezone);
  const visibleRainHistory = weather?.rainHistory?.slice(rainHistoryPeriod === "1h" ? -1 : -24) || [];
  const rainHistoryTotal = visibleRainHistory.reduce((total, item) => total + item.value, 0);

  useEffect(() => { weatherContentRef.current?.scrollTo(0, 0); }, [page, rainHistoryPeriod, forecastMode, settingsOpen]);

  function cycleRainHistory() {
    setPage("forecast");
    setRainHistoryPeriod((current) => current === null ? "1h" : current === "1h" ? "24h" : null);
  }

  useEffect(() => {
    setForecastDayIndex(0);
    setSelectionDate(localWeatherDate);
  }, [localWeatherDate, location?.latitude, location?.longitude]);

  useEffect(() => {
    if (location) setRadarCenter({ latitude: location.latitude, longitude: location.longitude });
  }, [location?.latitude, location?.longitude]);

  useEffect(() => {
    if (page !== "radar") return;
    let active = true;
    const loadRadar = () => fetch("https://api.rainviewer.com/public/weather-maps.json")
      .then(async (response) => {
        if (!response.ok) throw new Error(`Radar request failed: ${response.status}`);
        const data = await response.json();
        const observed = Array.isArray(data.radar?.past) ? data.radar.past.slice(-3) : [];
        const forecast = Array.isArray(data.radar?.nowcast) ? data.radar.nowcast : [];
        const frames = [...observed.map((frame: { path: string; time: number }) => ({ ...frame, forecast: false })), ...forecast.map((frame: { path: string; time: number }) => ({ ...frame, forecast: true }))]
          .filter((frame) => typeof frame.path === "string" && Number.isFinite(frame.time))
          .map((frame) => ({ host: data.host, ...frame }));
        if (active && frames.length) {
          setRadarFrames(frames);
          setRadarFrameIndex(0);
          setRadarError("");
        } else if (active) {
          setRadarError("No radar frames are currently available");
        }
      })
      .catch((err) => active && setRadarError(String(err).replace(/^Error:\s*/, "")));
    loadRadar();
    const timer = window.setInterval(loadRadar, 5 * 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [page]);

  useEffect(() => {
    if (page !== "radar" || radarFrames.length < 2 || radarPaused) return;
    const timer = window.setInterval(() => setRadarFrameIndex((index) => (index + 1) % radarFrames.length), 1_000);
    return () => window.clearInterval(timer);
  }, [page, radarFrames.length, radarPaused]);

  return (
    <section className={`widget-panel weather-panel ${compact ? "compact" : ""} ${narrow ? "narrow" : ""} ${showSetup ? "is-setup" : ""} ${forecastMode === "five" && !rainHistoryPeriod && page === "forecast" ? "weather-five" : ""}`} data-solar-phase={solar.phase} data-forecast-date={activeDay?.date} style={{ '--weather-night': solar.night, '--weather-dawn': solar.dawn, '--weather-dusk': solar.dusk } as CSSProperties}>
      <div className="weather-header">
        <span className="weather-widget-title"><CloudSun size={16} /><span>Weather</span></span>
        <div className="weather-header-actions">
          {!showSetup ? (
            <button
              className={`weather-rain-history-toggle ${rainHistoryPeriod ? "active" : ""}`}
              onClick={cycleRainHistory}
              title={rainHistoryPeriod === null ? "Show rainfall over the past hour" : rainHistoryPeriod === "1h" ? "Show rainfall over the past 24 hours" : "Return to forecast"}
            >{rainHistoryPeriod ? `Rain ${rainHistoryPeriod}` : "Rain history"}</button>
          ) : null}
          {!showSetup ? (
            <button
              className={`weather-radar-toggle ${page === "radar" ? "active" : ""}`}
              onClick={() => { setRainHistoryPeriod(null); setPage((current) => current === "radar" ? "forecast" : "radar"); }}
              title={page === "radar" ? "Hide radar" : "Show radar"}
            >{page === "radar" ? "Forecast" : "Radar"}</button>
          ) : null}
          {showSetup && location ? (
            <button className="icon-button" title="Close weather settings" onClick={() => setSettingsOpen(false)}><ChevronLeft size={16} /></button>
          ) : location ? (
            <button className="icon-button" title="Change location" onClick={() => setSettingsOpen(true)}><Settings size={16} /></button>
          ) : null}
          <button className="icon-button" title="Hide Weather" onClick={onClose}><X size={18} /></button>
        </div>
      </div>
      <div className="weather-content" ref={weatherContentRef}>
      {showSetup ? (
        <div className="weather-setup">
          <strong>{location ? "Change weather location" : "Set weather location"}</strong>
          <input
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void search();
              }
            }}
            placeholder="City or suburb"
            aria-label="Weather location"
          />
          <div className="weather-actions">
            <button onClick={search}>{searching ? "Searching" : "Search"}</button>
            <button onClick={onUseCurrentLocation}>Use location</button>
            {location ? <button onClick={onClearLocation}>Clear</button> : null}
          </div>
        </div>
      ) : page === "radar" ? (
        <div className="weather-radar-page">
          <InteractiveMap
            center={radarCenter}
            zoom={radarZoom}
            monochrome={radarMonochrome}
            onViewChange={(nextCenter, nextZoom) => { setRadarCenter(nextCenter); setRadarZoom(nextZoom); }}
            radarTileUrl={radarFrame ? (z, x, y) => `${radarFrame.host}${radarFrame.path}/256/${z}/${x}/${y}/2/1_1.png` : undefined}
            radarMaxZoom={7}
            showAttribution={false}
            onMonochromeChange={setRadarMonochrome}
          />
          <div className="radar-map-legend" aria-label="Radar precipitation intensity"><strong>Precipitation</strong><i /><div><span>Light</span><span>Heavy</span></div></div>
          <div className="radar-caption">
            <button className="radar-playback" title={radarPaused ? "Play radar animation" : "Pause radar animation"} aria-label={radarPaused ? "Play radar animation" : "Pause radar animation"} onClick={() => setRadarPaused(value => !value)}>{radarPaused ? <Play size={12} /> : <Pause size={12} />}</button>
            <div className="radar-timeline" role="progressbar" aria-label="Radar frame" aria-valuemin={0} aria-valuemax={Math.max(1, radarFrames.length)} aria-valuenow={radarFrames.length ? radarFrameIndex + 1 : 0}><i style={{ width: `${radarFrames.length ? (radarFrameIndex + 1) / radarFrames.length * 100 : 0}%` }} /></div>
            <span>{radarFrame ? `${radarFrame.forecast ? "Forecast" : radarFrameIndex === radarFrames.length - 1 ? "Latest radar" : "Radar movement"} ${new Date(radarFrame.time * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · ${radarFrameIndex + 1}/${radarFrames.length}` : "Loading radar"}</span>
            <div className="radar-sources"><a href="https://www.rainviewer.com/" target="_blank" rel="noreferrer" aria-label="Weather data by RainViewer">RainViewer</a><span>·</span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></div>
          </div>
          {radarError ? <div className="map-feed-error">{radarError}</div> : null}
        </div>
      ) : weather && rainHistoryPeriod ? (
        <div className="rain-history-page">
          <div className="weather-location">{location.name}{location.admin1 ? `, ${location.admin1}` : ""}</div>
          <div className="rain-history-summary">
            <div><strong>{rainHistoryTotal.toFixed(1)}</strong><span> mm</span></div>
            <span>Rainfall in the past {rainHistoryPeriod === "1h" ? "hour" : "24 hours"}</span>
          </div>
          <RainHistoryGraph history={visibleRainHistory} period={rainHistoryPeriod} />
          <small className="rain-history-note">Estimated precipitation · Open-Meteo</small>
        </div>
      ) : weather && activeDay ? (
        <>
          <div className="weather-hero">
            <div className="weather-location">{location.name}<small>{location.admin1 || "Local weather"}</small></div>
            <div className="weather-main">
              <div className="weather-temperature"><small>{currentConditions ? "Current conditions" : "Daytime high"}</small><strong>{currentConditions ? weather.currentTemp : activeDay.maxTemp}°<small>C</small></strong></div>
              <span className="weather-condition-meta">{currentConditions ? `Feels like ${weather.feelsLikeTemp}°` : "Daily range"}<small>Low {activeDay.minTemp}° · High {activeDay.maxTemp}°</small></span>
            </div>
          </div>
          <div className="forecast-controls">
            <button onClick={() => setForecastDayIndex((index) => Math.max(0, index - 1))} disabled={forecastMode === "five" || activeIndex === 0} title="Previous forecast day">
              <ChevronLeft size={16} />
            </button>
            <span title={formatForecastDay(activeDay.date)}>{forecastMode === "five" ? "Next five days" : formatForecastDay(activeDay.date)}</span>
            <button onClick={() => setForecastDayIndex((index) => Math.min(forecastDays.length - 1, index + 1))} disabled={forecastMode === "five" || activeIndex >= forecastDays.length - 1} title="Next forecast day">
              <ChevronRight size={16} />
            </button>
            <button className={forecastMode === "five" ? "selected" : ""} aria-pressed={forecastMode === "five"} onClick={() => { setForecastDayIndex(0); setForecastMode((mode) => mode === "five" ? "day" : "five"); }}>5 days</button>
          </div>
          <WeatherMetricCards day={activeDay} weather={weather} isToday={isToday} currentConditions={currentConditions} now={weatherNow} />
          {isToday ? <div className="weather-alert">{weatherAlertText(activeDay.precipTotal, activeDay.uvIndex, activeDay.precipProbability)}</div> : null}
          <div className="weather-visual"><div className="weather-chart-heading"><span><Clock3 size={12} />{forecastMode === "five" ? "5-day forecast" : "Hourly forecast"}</span>{forecastMode !== "five" ? <span className="weather-chart-legend"><i className="legend-temperature" />Temperature<i className="legend-rain" />Rain</span> : null}</div>
          {forecastMode === "five" ? <FiveDayForecast days={forecastDays.slice(0, 5)} /> : <WeatherDayGraph day={activeDay} narrow={narrow} now={isToday ? weatherNow : undefined} timeZone={weather.timezone} />}</div>
        </>
      ) : (
        <div className="weather-setup">
          <strong>{location.name}</strong>
          <span role="status">Loading forecast…</span>
        </div>
      )}
      </div>
    </section>
  );
}

function WeatherMetricCards({ day, weather, isToday, currentConditions, now }: { day: WeatherDay; weather: WeatherData; isToday: boolean; currentConditions: boolean; now: Date }) {
  const uvLabel = day.uvIndex < 3 ? "Low" : day.uvIndex < 6 ? "Moderate" : day.uvIndex < 8 ? "High" : day.uvIndex < 11 ? "Very high" : "Extreme";
  const difference = weather.feelsLikeTemp - weather.currentTemp;
  const solarTime = (value?: string) => formatWeatherTime(value, weather.timezone);
  const solar = weatherSolarState(day, now, weather.timezone);
  const sun = solar.position;
  const solarLabel = sun ? `Sun ${sun.aboveHorizon ? "above" : "below"} the horizon at ${now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: weather.timezone })}` : `Daylight hours. Sunrise ${solarTime(day.sunrise)}, sunset ${solarTime(day.sunset)}`;
  return <div className="weather-metrics">
    <div className="weather-metric feels-like-card">
      <h3><Thermometer size={13} />{currentConditions ? "Feels like" : "Low temperature"}</h3>
      <strong>{currentConditions ? weather.feelsLikeTemp : day.minTemp}°</strong>
      <span className="metric-subtitle">{currentConditions ? `Actual: ${weather.currentTemp}°` : `High: ${day.maxTemp}°`}</span>
      <div className="feels-like-scale" aria-hidden="true">{currentConditions ? <i style={{ left: `${Math.max(4, Math.min(96, 50 + difference * 4))}%` }} /> : null}</div>
      <p>{currentConditions ? Math.abs(difference) < 1 ? "Similar to the actual temperature." : `Feels ${Math.abs(difference)}° ${difference < 0 ? "cooler" : "warmer"} than the actual temperature.` : "The expected daily temperature range."}</p>
    </div>
    <div className="weather-metric uv-card">
      <h3><Sun size={13} />UV index</h3><strong>{day.uvIndex}</strong><span className="metric-subtitle">{uvLabel}</span>
      <div className="uv-spectrum" role="img" aria-label={`UV index ${day.uvIndex}, ${uvLabel}`}><i style={{ left: `${Math.max(2, Math.min(98, day.uvIndex / 12 * 100))}%` }} /></div>
      <p>Daily maximum UV index.</p>
    </div>
    <div className="weather-metric precipitation-card">
      <h3><Droplets size={13} />Precipitation</h3><strong>{day.precipTotal.toFixed(1)} <small>mm</small></strong><span className="metric-subtitle">{isToday ? "Today" : "Daily total"}</span>
      <div className="rain-probability-scale" aria-hidden="true"><i style={{ width: `${day.precipProbability}%` }} /></div>
      <p>{day.precipProbability}% chance of rain.</p>
    </div>
    <div className="weather-metric sunrise-card">
      <h3><Sunrise size={13} />Sunrise</h3><strong className="solar-time">{solarTime(day.sunrise)}</strong>
      <svg className="sunrise-arc" viewBox="0 0 160 40" role="img" aria-label={solarLabel} data-solar-phase={solar.phase}>
        <path d="M8 24 Q80 -16 152 24" /><path className="solar-night-arc" d="M152 24 Q80 42 8 24" /><path className="solar-horizon" d="M0 24H160" />
        {sun ? <g className={`solar-sun ${sun.aboveHorizon ? "" : "below-horizon"}`} transform={`translate(${sun.x} ${sun.y})`}>
          <circle className="solar-sun-glow" r="7" /><circle r="3" /><path className="solar-sun-rays" d="M0 -6V-5 M0 5V6 M-6 0H-5 M5 0H6 M-4 -4L-3.5 -3.5 M3.5 3.5L4 4 M-4 4L-3.5 3.5 M3.5 -3.5L4 -4" />
        </g> : null}
      </svg>
      <p>Sunset: {solarTime(day.sunset)}</p>
    </div>
  </div>;
}

function RainHistoryGraph({ history, period }: { history: { time: string; value: number }[]; period: "1h" | "24h" }) {
  const values = history.length ? history : [{ time: new Date().toISOString(), value: 0 }];
  const max = Math.max(0.2, ...values.map((item) => item.value));
  return (
    <div className={`rain-history-graph rain-history-${period}`} aria-label={`Rainfall over the past ${period === "1h" ? "hour" : "24 hours"}`}>
      {values.map((item, index) => (
        <div className="rain-history-column" key={`${item.time}-${index}`} title={`${new Date(item.time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}: ${item.value.toFixed(1)} mm`}>
          <span style={{ height: `${Math.max(item.value > 0 ? 5 : 1, item.value / max * 100)}%` }} />
          {(period === "1h" || index % 6 === 0 || index === values.length - 1) ? <small>{new Date(item.time).toLocaleTimeString([], { hour: "numeric" })}</small> : null}
        </div>
      ))}
    </div>
  );
}

function WeatherDayGraph({ day, narrow = false, now, timeZone }: { day: WeatherDay; narrow?: boolean; now?: Date; timeZone?: string }) {
  const graphRef = useRef<HTMLDivElement>(null);
  const [graphWidth, setGraphWidth] = useState(300);
  const [inspectedIndex, setInspectedIndex] = useState<number | null>(null);
  useEffect(() => setInspectedIndex(null), [day.date]);
  useEffect(() => {
    if (!graphRef.current) return;
    const observer = new ResizeObserver(([entry]) => setGraphWidth(entry.contentRect.width));
    observer.observe(graphRef.current);
    return () => observer.disconnect();
  }, []);
  const compactLabels = graphWidth < 320;
  const tickStep = graphWidth < 180 ? 12 : graphWidth < 260 ? 8 : graphWidth < 400 ? 6 : 4;
  const hourly = day.hourly.slice(0, 24);
  const timeTicks = hourly
    .map((item, sourceIndex) => ({
      ...item,
      x: hourly.length <= 1 ? 50 : (sourceIndex / (hourly.length - 1)) * 100,
      sourceIndex,
    }))
    .filter((item) => item.sourceIndex === 0 || item.sourceIndex === hourly.length - 1 || (item.sourceIndex % tickStep === 0 && item.sourceIndex <= hourly.length - Math.max(4, tickStep * .7)));
  const maxTemp = Math.max(...hourly.map((item) => item.temp), day.maxTemp, 1);
  const minTemp = Math.min(...day.hourly.map((item) => item.temp), day.minTemp);
  const tempRange = Math.max(1, maxTemp - minTemp);
  const maxRain = Math.max(1, ...hourly.map((item) => item.precip));
  const tempPoints = hourly.map((item, index) => ({
    x: hourly.length <= 1 ? 50 : (index / (hourly.length - 1)) * 100,
    y: 94 - ((item.temp - minTemp) / tempRange) * 88,
  }));
  const tempLinePath = smoothPath(tempPoints);
  const tempAreaPath = tempPoints.length
    ? `${tempLinePath} L ${tempPoints[tempPoints.length - 1].x.toFixed(2)} 100 L ${tempPoints[0].x.toFixed(2)} 100 Z`
    : "";
  const rainPoints = hourly.map((item, index) => ({
    x: hourly.length <= 1 ? 50 : (index / (hourly.length - 1)) * 100,
    y: 94 - (item.precip / maxRain) * 88,
  }));
  const rainLinePath = smoothPath(rainPoints);
  const rainAreaPath = rainPoints.length
    ? `${rainLinePath} L ${rainPoints[rainPoints.length - 1].x.toFixed(2)} 100 L ${rainPoints[0].x.toFixed(2)} 100 Z`
    : "";
  const graphId = day.date.replace(/[^a-z0-9]/gi, "-");
  const gradientId = `temp-gradient-${graphId}`;
  const rainGradientId = `rain-gradient-${graphId}`;
  const sunriseX = solarTimeX(day.sunrise, hourly);
  const sunsetX = solarTimeX(day.sunset, hourly);
  const solarBandWidth = sunriseX !== null && sunsetX !== null ? Math.max(0, sunsetX - sunriseX) : 0;
  const currentTimeX = now ? weatherCurrentTimeX(now, timeZone, hourly) : null;
  const currentTimeLabel = now?.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone });
  const inspectedHour = inspectedIndex === null ? undefined : hourly[inspectedIndex];
  const inspectedX = inspectedIndex === null || hourly.length <= 1 ? 50 : inspectedIndex / (hourly.length - 1) * 100;
  const inspectPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    setInspectedIndex(weatherHourIndex(event.clientX, bounds.left, bounds.width, hourly.length));
  };
  const graphSolarLabel = day.sunrise && day.sunset
    ? `; sunrise ${formatGraphHour(day.sunrise, false, timeZone)}, sunset ${formatGraphHour(day.sunset, false, timeZone)}`
    : "";

  return (
    <div ref={graphRef} className={`weather-day-graph ${compactLabels || narrow ? "narrow" : ""} ${inspectedHour ? "inspecting" : ""}`} role="group" tabIndex={hourly.length ? 0 : undefined} aria-label={`Temperature and rain graph${graphSolarLabel}. Use left and right arrow keys to inspect hourly forecasts.`}
      onPointerEnter={inspectPointer} onPointerMove={inspectPointer} onPointerLeave={() => { if (document.activeElement !== graphRef.current) setInspectedIndex(null); }}
      onFocus={() => { if (hourly.length) setInspectedIndex(index => index ?? Math.round((currentTimeX ?? 0) / 100 * (hourly.length - 1))); }} onBlur={() => setInspectedIndex(null)}
      onKeyDown={event => {
        if (event.key === "Escape") { event.stopPropagation(); setInspectedIndex(null); }
        if (!hourly.length || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation();
        setInspectedIndex(index => event.key === "Home" ? 0 : event.key === "End" ? hourly.length - 1 : Math.max(0, Math.min(hourly.length - 1, (index ?? 0) + (event.key === "ArrowRight" ? 1 : -1))));
      }}>
      {sunriseX !== null && sunsetX !== null ? (
        <div
          className="weather-solar-gradient"
          style={{ left: `${sunriseX}%`, width: `${solarBandWidth}%` }}
          aria-hidden="true"
          title={`Sunrise ${formatGraphHour(day.sunrise || "", false, timeZone)}; sunset ${formatGraphHour(day.sunset || "", false, timeZone)}`}
        />
      ) : null}
      {currentTimeX !== null ? (
        <div className={`weather-current-time ${currentTimeX > 85 ? "near-end" : ""}`} style={{ left: `${currentTimeX}%` }} title={`Current time ${currentTimeLabel}`} aria-label={`Current time ${currentTimeLabel}`}>
          <span>{currentTimeLabel}</span>
        </div>
      ) : null}
      <div className="temp-curve">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`Temperature from ${Math.round(minTemp)}° to ${Math.round(maxTemp)}°`}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="1" x2="0" y2="0">
              {temperatureGradientStops(minTemp, maxTemp).map((stop) => (
                <stop key={`${stop.offset}-${stop.colour}`} offset={stop.offset} stopColor={stop.colour} />
              ))}
            </linearGradient>
          </defs>
          {tempAreaPath ? <path className="temp-area" d={tempAreaPath} fill={`url(#${gradientId})`} /> : null}
          {tempLinePath ? <path className="temp-line" d={tempLinePath} stroke={`url(#${gradientId})`} /> : null}
        </svg>
      </div>
      <div className="rain-curve">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`Rain up to ${maxRain.toFixed(1)} mm`}>
          <defs>
            <linearGradient id={rainGradientId} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#2f80ff" />
              <stop offset="55%" stopColor="#5bbcff" />
              <stop offset="100%" stopColor="#d7f3ff" />
            </linearGradient>
          </defs>
          {rainAreaPath ? <path className="rain-area" d={rainAreaPath} fill={`url(#${rainGradientId})`} /> : null}
          {rainLinePath ? <path className="rain-line" d={rainLinePath} stroke={`url(#${rainGradientId})`} /> : null}
        </svg>
      </div>
      <div className="weather-graph-time-axis" aria-label="Forecast times">
        {timeTicks.map((item) => (
          <span key={item.time} style={{ left: `${item.x}%` }} title={formatGraphHour(item.time, false, timeZone)}>{formatGraphHour(item.time, compactLabels, timeZone)}</span>
        ))}
      </div>
      {inspectedHour ? <>
        <div className="weather-graph-crosshair" style={{ left: `${inspectedX}%` }} aria-hidden="true" />
        <div className="weather-graph-readout" role="status" data-hour-index={inspectedIndex} style={{ '--inspect-x': `${inspectedX}%` } as CSSProperties}>
          <strong>{formatWeatherTime(inspectedHour.time, timeZone)}</strong>
          <div><span><Thermometer size={11} aria-hidden="true" />{Math.round(inspectedHour.temp * 10) / 10}°C</span><span aria-label={inspectedHour.precipProbability == null ? "Chance of rain unavailable" : `${inspectedHour.precipProbability}% chance of rain`}><Droplets size={11} aria-hidden="true" />{inspectedHour.precipProbability == null ? "—" : `${inspectedHour.precipProbability}%`}<small>rain</small></span></div>
        </div>
      </> : null}
    </div>
  );
}

function FiveDayForecast({ days }: { days: WeatherDay[] }) {
  const minimum = Math.min(...days.map(day => day.minTemp));
  const maximum = Math.max(...days.map(day => day.maxTemp));
  const range = Math.max(1, maximum - minimum);
  return <div className="five-day-forecast">
    {days.map(day => <div className="forecast-day" key={day.date} data-date={day.date}>
      <strong>{new Date(`${day.date}T12:00:00`).toLocaleDateString([], { weekday: "short" })}</strong>
      <span className="forecast-rain"><Droplets size={12} />{day.precipProbability}%</span>
      <span className="forecast-low">{day.minTemp}°</span>
      <div className="forecast-range" role="img" aria-label={`Low ${day.minTemp}°, high ${day.maxTemp}°`}><i style={{ left: `${(day.minTemp - minimum) / range * 100}%`, width: `${Math.max(3, (day.maxTemp - day.minTemp) / range * 100)}%`, background: `linear-gradient(90deg, ${temperatureColour(day.minTemp)}, ${temperatureColour(day.maxTemp)})` }} /></div>
      <span className="forecast-high">{day.maxTemp}°</span>
    </div>)}
  </div>;
}
