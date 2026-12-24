import { useEffect, useState } from "react";
import { Plane, X } from "lucide-react";
import { type Aircraft, formatAltitude, formatSpeed } from "./aircraft";
import { InteractiveMap, type MapPoint, type MapTrail, type MapTrailPoint } from "./InteractiveMap";
import { adsbAltitudeColor } from "./mapTiles";
import type { WeatherLocation } from "./weatherApi";

export function AircraftPanel({
  aircraft,
  error,
  location,
  graphicOnly,
  compact,
  onGraphicOnlyChange,
  onLocationChange,
  onUseCurrentLocation,
  onClose,
}: {
  aircraft: Aircraft[];
  error: string;
  location?: WeatherLocation;
  graphicOnly: boolean;
  compact: boolean;
  onGraphicOnlyChange: (value: boolean) => void;
  onLocationChange: (location: WeatherLocation) => void;
  onUseCurrentLocation: () => void;
  onClose: () => void;
}) {
  const fallback = location || { name: "Melbourne", latitude: -37.8136, longitude: 144.9631 };
  const [center, setCenter] = useState({ latitude: fallback.latitude, longitude: fallback.longitude });
  const [zoom, setZoom] = useState(7);
  const [monochrome, setMonochrome] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [historyByAircraft, setHistoryByAircraft] = useState<Record<string, Array<MapTrailPoint & { capturedAt: number }>>>({});
  const selected = aircraft.find((item) => item.id === selectedId) || null;

  useEffect(() => {
    if (location) setCenter({ latitude: location.latitude, longitude: location.longitude });
  }, [location?.latitude, location?.longitude]);

  useEffect(() => {
    const capturedAt = Date.now();
    setHistoryByAircraft((current) => {
      const next = { ...current };
      for (const item of aircraft) {
        const recent = (current[item.id] || []).filter((point) => capturedAt - point.capturedAt <= 60 * 60_000);
        const last = recent[recent.length - 1];
        if (!last || last.latitude !== item.latitude || last.longitude !== item.longitude || last.altitude !== item.altitude || last.onGround !== item.onGround) {
          recent.push({ latitude: item.latitude, longitude: item.longitude, altitude: item.altitude, onGround: item.onGround, capturedAt });
        }
        next[item.id] = recent.slice(-360);
      }
      return next;
    });
  }, [aircraft]);

  const points: MapPoint[] = aircraft.map((item) => ({
    id: item.id,
    latitude: item.latitude,
    longitude: item.longitude,
    heading: item.heading,
    altitude: item.altitude,
    onGround: item.onGround,
    label: graphicOnly ? undefined : item.flight || item.registration,
    title: `${item.flight || "Aircraft"} · ${formatAltitude(item.altitude)} · ${formatSpeed(item.speed)}`,
  }));
  const trails: MapTrail[] = selectedId && historyByAircraft[selectedId]?.length > 1
    ? [{ id: selectedId, points: historyByAircraft[selectedId] }]
    : [];

  return (
    <section className={`widget-panel aircraft-panel ${compact ? "compact" : ""}`}>
      <div className="aircraft-header">
        <span className="widget-title"><Plane size={16} /><span>Live Aircraft</span></span>
        <div>
          <button className={graphicOnly ? "selected" : ""} onClick={() => onGraphicOnlyChange(!graphicOnly)} title="Toggle graphic-only aircraft">Graphic only</button>
          <button className="icon-button" onClick={onClose} title="Hide Live Aircraft"><X size={18} /></button>
        </div>
      </div>
      <div className="aircraft-map-wrap">
        <InteractiveMap
          center={center}
          zoom={zoom}
          points={points}
          trails={trails}
          selectedPointId={selectedId}
          monochrome={monochrome}
          onViewChange={(nextCenter, nextZoom) => { setCenter(nextCenter); setZoom(nextZoom); }}
          onSelectPoint={setSelectedId}
          onMonochromeChange={setMonochrome}
        />
        <div className="aircraft-map-toolbar">
          <button onClick={() => { setCenter({ latitude: fallback.latitude, longitude: fallback.longitude }); setZoom(7); }}>Home</button>
          <button onClick={onUseCurrentLocation}>Use location</button>
          <button onClick={() => onLocationChange({ name: "Map centre", ...center })}>Set centre</button>
          <span>{aircraft.length} live</span>
        </div>
        {error ? <div className="map-feed-error">{error}</div> : null}
        {selected && !graphicOnly ? (
          <div className="aircraft-detail">
            <button className="icon-button" onClick={() => setSelectedId(null)} title="Close aircraft details"><X size={15} /></button>
            <Plane size={30} style={{ transform: `rotate(${selected.heading - 45}deg)` }} />
            <div><strong>{selected.flight || selected.registration || selected.id}</strong><span>{selected.aircraftType || "Unknown type"}</span></div>
            <dl>
              <div><dt>Registration</dt><dd>{selected.registration || "—"}</dd></div>
              <div><dt>Altitude</dt><dd className="aircraft-altitude-value" style={{ color: adsbAltitudeColor(selected.altitude, selected.onGround) }}>{formatAltitude(selected.altitude)}</dd></div>
              <div><dt>Speed</dt><dd>{formatSpeed(selected.speed)}</dd></div>
              <div><dt>Vertical</dt><dd>{selected.verticalRate == null ? "—" : `${Math.round(selected.verticalRate)} ft/min`}</dd></div>
            </dl>
          </div>
        ) : null}
      </div>
    </section>
  );
}
