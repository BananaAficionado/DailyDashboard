import { formatWeatherTime, type WeatherDay, weatherLocalTime } from "./weather";

export function formatForecastDay(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}

export function formatGraphHour(value: string, compact = false, timeZone?: string) {
  const formatted = formatWeatherTime(value, timeZone, true);
  return compact ? formatted.replace(/\s/g, "").toLowerCase() : formatted;
}

export function solarTimeX(value: string | undefined, hourly: WeatherDay["hourly"]) {
  if (!value || hourly.length < 2) {
    return null;
  }
  const target = weatherLocalTime(value);
  const start = weatherLocalTime(hourly[0].time);
  const end = weatherLocalTime(hourly[hourly.length - 1].time);
  if (!target || !start || !end || end.minutes <= start.minutes) return null;
  return Math.max(0, Math.min(100, (target.minutes - start.minutes) / (end.minutes - start.minutes) * 100));
}

export function weatherCurrentTimeX(now: Date, timeZone: string | undefined, hourly: WeatherDay["hourly"]) {
  if (hourly.length < 2) return null;
  const current = weatherLocalTime(now, timeZone);
  const start = weatherLocalTime(hourly[0].time, timeZone);
  const end = weatherLocalTime(hourly[hourly.length - 1].time, timeZone);
  if (!current || !start || !end || current.date !== start.date || end.minutes <= start.minutes) return null;
  return Math.max(0, Math.min(100, (current.minutes - start.minutes) / (end.minutes - start.minutes) * 100));
}

export function smoothPath(points: { x: number; y: number }[]) {
  if (!points.length) {
    return "";
  }
  if (points.length === 1) {
    return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  }
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)} L ${points[1].x.toFixed(2)} ${points[1].y.toFixed(2)}`;
  }

  const path = [`M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`];
  for (let index = 0; index < points.length - 1; index += 1) {
    const previous = points[index - 1] || points[index];
    const current = points[index];
    const next = points[index + 1];
    const afterNext = points[index + 2] || next;
    const controlOne = {
      x: current.x + (next.x - previous.x) / 6,
      y: current.y + (next.y - previous.y) / 6,
    };
    const controlTwo = {
      x: next.x - (afterNext.x - current.x) / 6,
      y: next.y - (afterNext.y - current.y) / 6,
    };
    path.push(`C ${controlOne.x.toFixed(2)} ${controlOne.y.toFixed(2)}, ${controlTwo.x.toFixed(2)} ${controlTwo.y.toFixed(2)}, ${next.x.toFixed(2)} ${next.y.toFixed(2)}`);
  }
  return path.join(" ");
}

export function temperatureGradientStops(minTemp: number, maxTemp: number) {
  const range = maxTemp - minTemp;
  const stopCount = 96;
  if (range <= 0.1) {
    const colour = temperatureColour(minTemp);
    return [
      { offset: "0%", colour },
      { offset: "100%", colour },
    ];
  }

  return Array.from({ length: stopCount + 1 }, (_, index) => {
    const ratio = index / stopCount;
    const temp = minTemp + range * ratio;
    return {
      offset: `${(ratio * 100).toFixed(1)}%`,
      colour: temperatureColour(temp),
    };
  });
}

export function temperatureColour(temp: number) {
  if (temp <= 14) {
    return "#2f80ff";
  }
  if (temp < 20) {
    return mixHex("#2f80ff", "#ffe066", smoothRatio((temp - 14) / 6));
  }
  if (temp < 26) {
    return mixHex("#ffe066", "#ff9f43", smoothRatio((temp - 20) / 6));
  }
  if (temp < 32) {
    return mixHex("#ff9f43", "#ef476f", smoothRatio((temp - 26) / 6));
  }
  return "#ef476f";
}

function smoothRatio(ratio: number) {
  const clamped = Math.max(0, Math.min(1, ratio));
  return clamped * clamped * (3 - 2 * clamped);
}

function mixHex(from: string, to: string, ratio: number) {
  const parse = (hex: string) => [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
  const [fromRed, fromGreen, fromBlue] = parse(from);
  const [toRed, toGreen, toBlue] = parse(to);
  const mix = (start: number, end: number) => Math.round(start + (end - start) * Math.max(0, Math.min(1, ratio)));
  return `#${[mix(fromRed, toRed), mix(fromGreen, toGreen), mix(fromBlue, toBlue)].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}
