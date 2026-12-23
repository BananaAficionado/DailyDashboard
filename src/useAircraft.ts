import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { normalizeAircraft, type Aircraft } from "./aircraft";
import { mockAircraft } from "./mocks";
import { isMockMode, isTauri } from "./platform";
import type { WeatherLocation } from "./weatherApi";

const RADIUS_NM = "100";

async function fetchAircraft(url: string, apiKey?: string) {
  if (isTauri()) return invoke<unknown>("fetch_adsb", { url, apiKey: apiKey || null });
  const headers = apiKey ? { "x-rapidapi-key": apiKey, "x-rapidapi-host": new URL(url).host } : undefined;
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`ADS-B request failed: ${response.status}`);
  return response.json();
}

/** Polls the ADS-B feed while the aircraft widget is visible. */
export function useAircraft({ location, urlTemplate, apiKey, visible }: {
  location?: WeatherLocation;
  urlTemplate: string;
  apiKey?: string;
  visible: boolean;
}) {
  const [aircraft, setAircraft] = useState<Aircraft[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!location || !visible) return;
    let active = true;
    const load = async () => {
      if (isMockMode()) {
        setAircraft(mockAircraft(location));
        return;
      }
      const url = urlTemplate
        .replace("{lat}", location.latitude.toFixed(5))
        .replace("{lon}", location.longitude.toFixed(5))
        .replace("{radius}", RADIUS_NM);
      try {
        const data = await fetchAircraft(url, apiKey);
        if (!active) return;
        setAircraft(normalizeAircraft(data));
        setError("");
      } catch (err) {
        if (active) setError(String(err).replace(/^Error:\s*/, ""));
      }
    };
    void load();
    const timer = window.setInterval(load, isMockMode() ? 750 : 10_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [location, urlTemplate, apiKey, visible]);

  return { aircraft, error };
}
