import math
import time
from datetime import datetime, timedelta, timezone

import requests

HEADERS = {"User-Agent": "truck-routing-college-project"}
LEVELS = ["Low", "Moderate", "High", "Severe", "No Travel"]
HOURS = 49  # heatmap / slider covers 0-48 hours after departure
GRID = 24  # heatmap grid is GRID x GRID cells over the trip area


def geocode(place):
    r = requests.get(
        "https://nominatim.openstreetmap.org/search",
        params={"q": place, "format": "json", "limit": 1},
        headers=HEADERS,
        timeout=20,
    )
    data = r.json()
    if not data:
        raise ValueError("Place not found: " + place)
    return float(data[0]["lat"]), float(data[0]["lon"])


def osrm(points):
    coords = ";".join(f"{lon},{lat}" for lat, lon in points)
    params = {"overview": "full", "geometries": "geojson"}
    if len(points) == 2:
        params["alternatives"] = "3"
    r = requests.get("https://router.project-osrm.org/route/v1/driving/" + coords, params=params, timeout=30)
    data = r.json()
    if data.get("code") != "Ok":
        return []
    routes = []
    for rt in data["routes"]:
        routes.append({
            "coords": [[c[1], c[0]] for c in rt["geometry"]["coordinates"]],
            "miles": rt["distance"] / 1609.34,
            "hours": rt["duration"] / 3600,
        })
    return routes


def get_routes(a, b):
    routes = osrm([a, b])
    mid_lat = (a[0] + b[0]) / 2
    mid_lon = (a[1] + b[1]) / 2
    dlat = b[0] - a[0]
    dlon = b[1] - a[1]
    for side in [0.15, -0.15, 0.3, -0.3]:
        if len(routes) >= 3:
            break
        via = (mid_lat - dlon * side, mid_lon + dlat * side)
        extra = osrm([a, via, b])
        if extra and all(abs(extra[0]["miles"] - r["miles"]) > 2 for r in routes):
            routes.append(extra[0])
    return routes[:3]


def haversine(p, q):
    lat1, lon1, lat2, lon2 = map(math.radians, [p[0], p[1], q[0], q[1]])
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 3958.8 * 2 * math.asin(math.sqrt(h))


def make_checkpoints(route, step, depart):
    coords = route["coords"]
    total = sum(haversine(coords[i - 1], coords[i]) for i in range(1, len(coords)))
    points = []
    done = 0
    next_mark = 0
    for i, c in enumerate(coords):
        if i > 0:
            done += haversine(coords[i - 1], c)
        if done >= next_mark or i == len(coords) - 1:
            frac = done / total if total else 0
            points.append({
                "lat": c[0],
                "lon": c[1],
                "mile": round(route["miles"] * frac, 1),
                "eta": depart + timedelta(hours=route["hours"] * frac),
            })
            next_mark += step
    return points


# Forecasts already fetched, kept for 30 minutes: {(lat, lon): (time fetched, hourly data)}.
# Repeat searches then cost no Open-Meteo calls (free plan: about 600 locations a minute).
WEATHER_CACHE = {}
CACHE_SECONDS = 30 * 60


def fetch_weather(points):
    keys = [(round(p[0], 3), round(p[1], 3)) for p in points]
    now = time.time()
    missing = list(dict.fromkeys(k for k in keys if k not in WEATHER_CACHE or now - WEATHER_CACHE[k][0] > CACHE_SECONDS))
    for i in range(0, len(missing), 100):
        chunk = missing[i:i + 100]
        r = requests.get(
            "https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": ",".join(str(k[0]) for k in chunk),
                "longitude": ",".join(str(k[1]) for k in chunk),
                "hourly": "wind_speed_10m,rain,snowfall",
                "wind_speed_unit": "mph",
                "precipitation_unit": "inch",
                "timezone": "GMT",
                "forecast_days": 7,
            },
            timeout=60,
        )
        data = r.json()
        if r.status_code == 429:
            reason = data.get("reason", "") if isinstance(data, dict) else ""
            print(f"Open-Meteo 429 for {len(chunk)} places: {reason}", flush=True)
            raise ValueError("Weather service limit reached (" + (reason or "too many requests") + "). "
                             "Please wait a minute and try again.")
        if isinstance(data, dict) and data.get("error"):
            raise ValueError("Weather service error: " + str(data.get("reason", "unknown")))
        if isinstance(data, dict):
            data = [data]
        for k, d in zip(chunk, data):
            WEATHER_CACHE[k] = (now, d["hourly"])
    return [WEATHER_CACHE[k][1] for k in keys]


def weather_at(hourly, when):
    start = datetime.fromisoformat(hourly["time"][0]).replace(tzinfo=timezone.utc)
    idx = int((when - start).total_seconds() // 3600)
    idx = max(0, min(idx, len(hourly["time"]) - 1))
    return {
        "wind": hourly["wind_speed_10m"][idx] or 0,
        "rain": hourly["rain"][idx] or 0,
        "snow": hourly["snowfall"][idx] or 0,
    }


def wind_level(w):
    if w >= 55:
        return 4
    if w >= 45:
        return 3
    if w >= 35:
        return 2
    if w >= 25:
        return 1
    return 0


def rain_level(r):
    if r > 1.0:
        return 4
    if r >= 0.5:
        return 3
    if r >= 0.25:
        return 2
    if r >= 0.1:
        return 1
    return 0


def snow_level(s):
    if s > 3.0:
        return 4
    if s >= 2.0:
        return 3
    if s >= 1.0:
        return 2
    if s >= 0.5:
        return 1
    return 0


def risk_level(w, load):
    level = max(wind_level(w["wind"]), rain_level(w["rain"]), snow_level(w["snow"]))
    if w["wind"] >= 55:
        level = 4
    elif w["wind"] >= 45 and load > 30000:
        level = 4
    elif w["wind"] >= 35 and load > 40000:
        level = max(level, 3)
    return level


def summarize(route, checkpoints):
    miles = [0, 0, 0, 0, 0]
    for i in range(1, len(checkpoints)):
        seg = checkpoints[i]["mile"] - checkpoints[i - 1]["mile"]
        level = max(checkpoints[i]["level"], checkpoints[i - 1]["level"])
        miles[level] += seg
    avg = sum(c["level"] for c in checkpoints) / len(checkpoints)
    return {
        "miles": round(route["miles"], 1),
        "hours": round(route["hours"], 2),
        "low_miles": round(miles[0], 1),
        "moderate_miles": round(miles[1], 1),
        "high_miles": round(miles[2], 1),
        "severe_miles": round(miles[3], 1),
        "no_travel_miles": round(miles[4], 1),
        "avg_risk": round(avg, 2),
        "worst": LEVELS[max(c["level"] for c in checkpoints)],
    }


def corridor_grid(routes):
    lats = [c[0] for r in routes for c in r["coords"]]
    lons = [c[1] for r in routes for c in r["coords"]]
    min_lat, max_lat = min(lats) - 0.5, max(lats) + 0.5
    min_lon, max_lon = min(lons) - 0.5, max(lons) + 0.5
    n = GRID
    dlat = (max_lat - min_lat) / n
    dlon = (max_lon - min_lon) / n
    samples = [c for r in routes for c in r["coords"][::20]]
    # keep cells within about 1.8 cell-widths of a route (same band as before, smaller cells)
    near = max(dlat, dlon) * 69 * 1.8
    cells = []
    for i in range(n):
        for j in range(n):
            lat = min_lat + dlat * (i + 0.5)
            lon = min_lon + dlon * (j + 0.5)
            if min(haversine((lat, lon), s) for s in samples) <= near:
                cells.append({"lat": lat, "lon": lon, "dlat": dlat, "dlon": dlon})
    return cells


def hourly_levels(hourly, depart, load):
    return [risk_level(weather_at(hourly, depart + timedelta(hours=h)), load) for h in range(HOURS)]


def find_cell(cells, lat, lon):
    for cell in cells:
        if abs(lat - cell["lat"]) <= cell["dlat"] / 2 and abs(lon - cell["lon"]) <= cell["dlon"] / 2:
            return cell
    return None


def plan_trip(origin, destination, depart, load, step):
    a = geocode(origin)
    b = geocode(destination)
    routes = get_routes(a, b)
    if not routes:
        raise ValueError("No route found between these places")

    all_checkpoints = [make_checkpoints(r, step, depart) for r in routes]
    cells = corridor_grid(routes)

    # A cell that a route passes through is coloured from the checkpoints inside it
    # (worst one each hour), so the heatmap always agrees with the checkpoint dots.
    # Those cells need no weather of their own, which saves Open-Meteo calls.
    for cps in all_checkpoints:
        for c in cps:
            cell = find_cell(cells, c["lat"], c["lon"])
            if cell:
                cell.setdefault("cps", []).append(c)
    open_cells = [cell for cell in cells if "cps" not in cell]

    points = [(c["lat"], c["lon"]) for cps in all_checkpoints for c in cps]
    points += [(c["lat"], c["lon"]) for c in open_cells]
    weather = fetch_weather(points)

    k = 0
    result_routes = []
    for idx, route in enumerate(routes):
        cps = all_checkpoints[idx]
        for c in cps:
            w = weather_at(weather[k], c["eta"])
            c["levels"] = hourly_levels(weather[k], depart, load)
            k += 1
            c.update(w)
            c["level"] = risk_level(w, load)
            c["risk"] = LEVELS[c["level"]]
            c["eta"] = c["eta"].isoformat()
        result_routes.append({
            "id": idx,
            "name": "Route " + "ABC"[idx],
            "coords": route["coords"],
            "checkpoints": cps,
            "summary": summarize(route, cps),
        })

    for cell in open_cells:
        cell["levels"] = hourly_levels(weather[k], depart, load)
        k += 1
    for cell in cells:
        cps = cell.pop("cps", None)
        if cps:
            cell["levels"] = [max(c["levels"][h] for c in cps) for h in range(HOURS)]

    ranked = sorted(result_routes, key=lambda r: (
        r["summary"]["no_travel_miles"],
        r["summary"]["severe_miles"],
        r["summary"]["high_miles"],
        r["summary"]["avg_risk"],
        r["summary"]["hours"],
    ))
    return {
        "routes": result_routes,
        "best": ranked[0]["id"],
        "ranking": [r["id"] for r in ranked],
        "heatmap": cells,
        "depart": depart.isoformat(),
    }
