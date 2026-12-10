// Looks up a place name in the browser with Nominatim (OpenStreetMap),
// so each user has their own limit (not the server's shared one).

const cache = new Map();

export async function geocode(place) {
  const q = place.trim();
  if (cache.has(q)) return cache.get(q);
  const params = new URLSearchParams({ q, format: "json", limit: 1 });
  let res;
  try {
    res = await fetch("https://nominatim.openstreetmap.org/search?" + params);
  } catch {
    throw new Error("Could not reach the place search service. Check your internet connection.");
  }
  if (!res.ok) throw new Error("The place search service is busy (HTTP " + res.status + "). Please try again in a minute.");
  const data = await res.json();
  if (!data.length) throw new Error("Place not found: " + q);
  const point = [Number(data[0].lat), Number(data[0].lon)];
  cache.set(q, point);
  return point;
}
