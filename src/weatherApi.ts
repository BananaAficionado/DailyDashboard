import { isMockMode } from "./platform";
import { buildWeatherDays, type WeatherData } from "./weather";

export type WeatherLocation = {
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  admin1?: string;
};

export function weatherClockNow() {
  if (isMockMode()) {
    const preview = new Date(new URLSearchParams(window.location.search).get("weatherTime") || "2026-07-07T12:00:00+10:00");
    if (Number.isFinite(preview.getTime())) return preview;
  }
  return new Date();
}

const LOCATION_ERRORS: Record<number, string> = {
  1: "Location permission was denied. Search for a city instead or allow location access for Daily Dashboard.",
  2: "Your current location is unavailable. Search for a city instead.",
  3: "Location lookup timed out. Search for a city instead.",
};

export function friendlyWeatherError(error: unknown) {
  // GeolocationPositionError is not an Error, so its numeric code is the only reliable marker.
  const code = Number((error as Partial<GeolocationPositionError> | null)?.code);
  return LOCATION_ERRORS[code] || (error instanceof Error ? error.message : String(error));
}

export function weatherAlertText(precipMm: number, uvIndex: number, probability: number) {
  if (precipMm >= 20) {
    return "Heavy rain expected";
  }
  if (uvIndex >= 8) {
    return "High UV";
  }
  if (precipMm > 0 || probability >= 50) {
    return "Rain likely";
  }
  return "";
}

export async function fetchWeather(location: WeatherLocation, signal?: AbortSignal): Promise<WeatherData> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    current: "temperature_2m,apparent_temperature,precipitation",
    hourly: "temperature_2m,apparent_temperature,precipitation,precipitation_probability",
    daily: "temperature_2m_max,temperature_2m_min,uv_index_max,precipitation_sum,precipitation_probability_max,sunrise,sunset",
    timezone: "auto",
    forecast_days: "5",
    past_hours: "24",
  }).toString();
  const response = await fetch(url, { signal, cache: "no-cache" });
  if (!response.ok) throw new Error(`Weather request failed: ${response.status}`);
  const data = await response.json();

  const days = buildWeatherDays(data);
  const today = days[0];
  const currentTime = String(data.current?.time || "");
  const hours: string[] = data.hourly?.time || [];
  return {
    timezone: typeof data.timezone === "string" ? data.timezone : undefined,
    currentTemp: Math.round(data.current?.temperature_2m ?? 0),
    feelsLikeTemp: Math.round(data.current?.apparent_temperature ?? data.current?.temperature_2m ?? 0),
    minTemp: today?.minTemp ?? 0,
    maxTemp: today?.maxTemp ?? 0,
    uvIndex: today?.uvIndex ?? 0,
    precipTotal: today?.precipTotal ?? 0,
    precipProbability: today?.precipProbability ?? 0,
    hourlyPrecip: (today?.hourly || []).map((hour) => ({ time: hour.time, value: hour.precip })),
    rainHistory: hours
      .map((time, index) => ({ time, value: Number(data.hourly?.precipitation?.[index] ?? 0) }))
      .filter((hour) => !currentTime || hour.time <= currentTime)
      .slice(-24),
    days,
  };
}

export async function findWeatherLocation(query: string): Promise<WeatherLocation | null> {
  const name = query.trim();
  if (!name) return null;
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.search = new URLSearchParams({ name, count: "1", language: "en", format: "json" }).toString();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Location search failed: ${response.status}`);
  const result = (await response.json()).results?.[0];
  if (!result) throw new Error(`No weather location found for "${name}"`);
  return {
    name: result.name,
    latitude: result.latitude,
    longitude: result.longitude,
    country: result.country,
    admin1: result.admin1,
  };
}

export async function currentWeatherLocation(): Promise<WeatherLocation> {
  if (!navigator.geolocation) throw new Error("Location services are not available in this webview.");
  const { coords } = await new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: false, timeout: 10_000 });
  });
  return describeLocation(coords.latitude, coords.longitude);
}

/** Names a coordinate pair, falling back to the numbers when reverse geocoding is unavailable. */
async function describeLocation(latitude: number, longitude: number): Promise<WeatherLocation> {
  try {
    const url = new URL("https://geocoding-api.open-meteo.com/v1/reverse");
    url.search = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), count: "1", language: "en", format: "json" }).toString();
    const response = await fetch(url);
    const result = response.ok ? (await response.json()).results?.[0] : null;
    if (result?.name) return { name: result.name, latitude, longitude, country: result.country, admin1: result.admin1 };
  } catch {
    // The coordinates below still work without a name.
  }
  return { name: `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`, latitude, longitude };
}
