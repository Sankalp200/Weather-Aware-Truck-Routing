// Risk levels 0-4 and their colors (light green to dark red, darker at each level).
export const LEVELS = ["Low", "Moderate", "High", "Severe", "No Travel"];
export const RISK_COLORS = ["#34d399", "#fdba74", "#f97316", "#dc2626", "#7f1d1d"];
export const ROUTE_COLORS = ["#6366f1", "#16151f", "#0ea5e9"];

export function riskColor(name) {
  return RISK_COLORS[LEVELS.indexOf(name)];
}

export function nowLocal() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

// ISO time -> datetime-local input value
export function toLocalInput(iso) {
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export function formatTime(iso) {
  return new Date(iso).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
}

export function formatDate(iso) {
  return new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function formatClock(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function duration(hours) {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return `${h}h ${m}m`;
}

export function timeAgo(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? "Yesterday" : `${d} days ago`;
}

export function number(n) {
  return Number(n).toLocaleString();
}

function miles(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLon = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

// Running distance along a route, used to place the truck.
export function cumulative(coords) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + miles(coords[i - 1], coords[i]));
  return cum;
}

// Point that is `frac` (0..1) of the way along the route.
export function pointAt(coords, cum, frac) {
  const target = frac * cum[cum.length - 1];
  let lo = 1;
  let hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  const span = cum[lo] - cum[lo - 1] || 1;
  const t = Math.min(Math.max((target - cum[lo - 1]) / span, 0), 1);
  const a = coords[lo - 1];
  const b = coords[lo];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

// Miles at each risk level, as bar segments.
export function riskSegments(summary) {
  const m = [summary.low_miles, summary.moderate_miles, summary.high_miles, summary.severe_miles, summary.no_travel_miles];
  const total = m.reduce((a, b) => a + b, 0) || 1;
  return m
    .map((v, i) => ({ level: i, miles: v, width: `${(v / total) * 100}%`, color: RISK_COLORS[i] }))
    .filter((s) => s.miles > 0);
}
