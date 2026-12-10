// Gets the hourly forecast from Open-Meteo directly in the browser,
// so each user has their own Open-Meteo limit (not the server's shared one).

const URL = "https://api.open-meteo.com/v1/forecast";
const BATCH = 100; // places per request
const CACHE_MS = 30 * 60 * 1000; // reuse a place's forecast for 30 minutes

// "lat,lon" -> { at, time, wind, rain, snow }
const cache = new Map();

const key = ([lat, lon]) => lat.toFixed(3) + "," + lon.toFixed(3);

async function fetchBatch(keys) {
  const params = new URLSearchParams({
    latitude: keys.map((k) => k.split(",")[0]).join(","),
    longitude: keys.map((k) => k.split(",")[1]).join(","),
    hourly: "wind_speed_10m,rain,snowfall",
    wind_speed_unit: "mph",
    precipitation_unit: "inch",
    timezone: "GMT",
    forecast_days: 7,
  });
  const res = await fetch(URL + "?" + params);
  const json = await res.json();
  if (!res.ok || json.error) {
    const reason = json.reason || "unknown error";
    throw new Error(
      res.status === 429
        ? "Weather service limit reached (" + reason + ")."
        : "Weather service error: " + reason
    );
  }
  const list = Array.isArray(json) ? json : [json];
  const at = Date.now();
  keys.forEach((k, i) => {
    const h = list[i].hourly;
    cache.set(k, { at, time: h.time, wind: h.wind_speed_10m, rain: h.rain, snow: h.snowfall });
  });
}

// Keep only the hours the backend needs, starting at `from` ("YYYY-MM-DDTHH:MM", UTC).
function slice(f, from, hours) {
  const first = Date.parse(f.time[0] + "Z");
  let i = Math.floor((Date.parse(from + "Z") - first) / 3600000);
  i = Math.max(0, Math.min(i, f.time.length - 1));
  return {
    start: f.time[i],
    wind: f.wind.slice(i, i + hours),
    rain: f.rain.slice(i, i + hours),
    snow: f.snow.slice(i, i + hours),
  };
}

// points: [[lat, lon], ...]  ->  one forecast per point, in the same order.
export async function fetchWeather(points, from, hours) {
  const now = Date.now();
  const keys = points.map(key);
  const missing = [...new Set(keys)].filter((k) => !cache.has(k) || now - cache.get(k).at > CACHE_MS);
  const batches = [];
  for (let i = 0; i < missing.length; i += BATCH) batches.push(missing.slice(i, i + BATCH));
  await Promise.all(batches.map(fetchBatch));
  return keys.map((k) => slice(cache.get(k), from, hours));
}
