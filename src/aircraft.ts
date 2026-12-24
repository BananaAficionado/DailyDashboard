import { objectValue, stringValue } from "./json";

export type Aircraft = {
  id: string;
  flight: string;
  registration: string;
  aircraftType: string;
  latitude: number;
  longitude: number;
  altitude: number | null;
  onGround: boolean;
  speed: number | null;
  heading: number;
  verticalRate: number | null;
};

export function normalizeAircraft(value: unknown): Aircraft[] {
  const root = objectValue(value);
  const candidates = Array.isArray(root?.ac) ? root.ac : Array.isArray(root?.aircraft) ? root.aircraft : [];
  return candidates.flatMap((entry): Aircraft[] => {
    const item = objectValue(entry);
    const latitude = numberValue(item?.lat ?? item?.latitude);
    const longitude = numberValue(item?.lon ?? item?.longitude);
    if (!item || latitude == null || longitude == null) return [];
    return [{
      id: stringValue(item.hex) || stringValue(item.icao) || `${latitude}-${longitude}`,
      flight: stringValue(item.flight).trim() || stringValue(item.callsign).trim(),
      registration: stringValue(item.r) || stringValue(item.registration),
      aircraftType: stringValue(item.t) || stringValue(item.type),
      latitude,
      longitude,
      altitude: numberValue(item.alt_baro ?? item.altitude),
      onGround: item.alt_baro === "ground" || item.altitude === "ground",
      speed: numberValue(item.gs ?? item.speed),
      heading: numberValue(item.track ?? item.heading) || 0,
      verticalRate: numberValue(item.baro_rate ?? item.vertical_rate),
    }];
  });
}

function numberValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && value !== "ground") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function formatAltitude(value: number | null) {
  return value == null ? "—" : `${Math.round(value).toLocaleString()} ft`;
}

export function formatSpeed(value: number | null) {
  return value == null ? "—" : `${Math.round(value)} kt`;
}
