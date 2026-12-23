import { useEffect, useRef, useState } from "react";
import { mockWeather } from "./mocks";
import { isMockMode } from "./platform";
import { useLocalClock } from "./useLocalClock";
import { weatherLocalTime, type WeatherData } from "./weather";
import { fetchWeather, weatherClockNow, type WeatherLocation } from "./weatherApi";

const RETRY_MS = 60_000;

function initialWeather() {
  const loading = new URLSearchParams(window.location.search).get("weatherState") === "loading";
  return isMockMode() && !loading ? mockWeather() : null;
}

export function useWeather(location: WeatherLocation | undefined, onError: (error: unknown) => void) {
  const [weather, setWeather] = useState<WeatherData | null>(initialWeather);
  const { now } = useLocalClock(weather?.timezone, weatherClockNow);
  const loadedLocation = useRef("");
  const localDate = weatherLocalTime(now, weather?.timezone)?.date;

  useEffect(() => {
    if (isMockMode()) return;
    if (!location) {
      setWeather(null);
      loadedLocation.current = "";
      return;
    }
    const locationKey = `${location.latitude},${location.longitude}`;
    if (loadedLocation.current === locationKey && weather?.days[0]?.date === localDate) return;
    const controller = new AbortController();
    let retry: number | undefined, pending = false, complete = false;
    const refresh = async () => {
      if (controller.signal.aborted || pending || complete) return;
      window.clearTimeout(retry);
      pending = true;
      try {
        const loaded = await fetchWeather(location, controller.signal);
        if (controller.signal.aborted) return;
        loadedLocation.current = locationKey;
        setWeather(loaded);
        // The provider may briefly serve yesterday's cached response at midnight.
        complete = loaded.days[0]?.date === weatherLocalTime(weatherClockNow(), loaded.timezone)?.date;
        if (!complete) retry = window.setTimeout(refresh, RETRY_MS);
      } catch (error) {
        if (!controller.signal.aborted) {
          onError(error);
          retry = window.setTimeout(refresh, RETRY_MS);
        }
      } finally { pending = false; }
    };
    void refresh();
    window.addEventListener("online", refresh);
    return () => {
      controller.abort();
      window.clearTimeout(retry);
      window.removeEventListener("online", refresh);
    };
  }, [location, localDate, onError]);

  return { weather, now };
}
