import math
from datetime import datetime, timedelta, timezone

import requests

HEADERS = {"User-Agent": "truck-routing-college-project"}
LEVELS = ["Low", "Moderate", "High", "Severe", "No Travel"]
HOURS = 49  # heatmap / slider covers 0-48 hours after departure
GRID = 24  # heatmap grid is GRID x GRID cells over the trip area


def get_json(service, url, **kwargs):
    """GET a JSON reply; if the service sends anything else, say which service failed."""
    r = requests.get(url, **kwargs)
    try:
        return r.json()
    except ValueError:
        print(f"{service} sent non-JSON (HTTP {r.status_code}): {r.text[:300]!r}", flush=True)
        raise ValueError(f"{service} is not responding properly (HTTP {r.status_code}). Please try again in a minute.")


def geocode(place):
    data = get_json(
        "The place search service (Nominatim)",
        "https://nominatim.openstreetmap.org/search",
        params={"q": place, "format": "json", "limit": 1},
        headers=HEADERS,
        timeout=20,
    )
    if not data:
        raise ValueError("Place not found: " + place)
    return float(data[0]["lat"]), float(data[0]["lon"])


def osrm(points):
    coords = ";".join(f"{lon},{lat}" for lat, lon in points)
    params = {"overview": "full", "geometries": "geojson"}
    if len(points) == 2:
        params["alternatives"] = "3"
    data = get_json("The routing service (OSRM)", "https://router.project-osrm.org/route/v1/driving/" + coords,
                    params=params, headers=HEADERS, timeout=30)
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


def weather_at(hourly, when):
    """Weather for the forecast hour that contains `when`.

    `hourly` is one place's forecast as the browser sends it:
    {"start": "YYYY-MM-DDTHH:MM" (UTC), "wind": [...], "rain": [...], "snow": [...]}, one value per hour.
    """
    start = datetime.fromisoformat(hourly["start"]).replace(tzinfo=timezone.utc)
    idx = int((when - start).total_seconds() // 3600)
    idx = max(0, min(idx, len(hourly["wind"]) - 1))
    return {
        "wind": hourly["wind"][idx] or 0,
        "rain": hourly["rain"][idx] or 0,
        "snow": hourly["snow"][idx] or 0,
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


def weather_window(depart, routes):
    """First forecast hour (UTC) and number of hours the scoring needs."""
    start = depart.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
    longest = max(r["hours"] for r in routes)
    return start, max(HOURS, math.ceil(longest) + 2)


def prepare_trip(origin, destination, depart, load, step, a=None, b=None):
    """Step 1: places, routes, checkpoints and heatmap squares.

    `a` and `b` are the (lat, lon) of origin and destination. The browser looks them up
    and sends them; if missing, the names are looked up here (for curl and local use).

    Returns the trip plus the list of places the browser must get the weather for:
    first every checkpoint (route by route), then the heatmap squares with no checkpoint.
    """
    a = a or geocode(origin)
    b = b or geocode(destination)
    routes = get_routes(a, b)
    if not routes:
        raise ValueError("No route found between these places")

    for r in routes:
        r["checkpoints"] = make_checkpoints(r, step, depart)
        for c in r["checkpoints"]:
            c["eta"] = c["eta"].isoformat()
    cells = corridor_grid(routes)
    open_cells = open_cells_of(cells, routes)

    points = [[c["lat"], c["lon"]] for r in routes for c in r["checkpoints"]]
    points += [[c["lat"], c["lon"]] for c in open_cells]
    start, hours = weather_window(depart, routes)
    return {
        "trip": {
            "origin": origin,
            "destination": destination,
            "depart": depart.isoformat(),
            "load": load,
            "step": step,
            "routes": routes,
            "cells": cells,
        },
        "points": points,
        "weather_from": start.strftime("%Y-%m-%dT%H:%M"),
        "weather_hours": hours,
    }


def open_cells_of(cells, routes):
    """Squares with no checkpoint inside. Squares that a route passes through are
    coloured from their checkpoints instead (worst one each hour), so the heatmap
    always agrees with the checkpoint dots, and they need no weather of their own."""
    taken = set()
    for r in routes:
        for c in r["checkpoints"]:
            cell = find_cell(cells, c["lat"], c["lon"])
            if cell:
                taken.add(id(cell))
    return [cell for cell in cells if id(cell) not in taken]


def score_trip(trip, weather):
    """Step 2: risk levels, route summaries, heatmap and ranking.

    `weather` holds one forecast per place, in the order prepare_trip listed them.
    """
    depart = datetime.fromisoformat(trip["depart"])
    load = float(trip["load"])
    routes = trip["routes"]
    cells = trip["cells"]
    open_cells = open_cells_of(cells, routes)
    if len(weather) != sum(len(r["checkpoints"]) for r in routes) + len(open_cells):
        raise ValueError("Weather data does not match the trip. Please search again.")

    k = 0
    result_routes = []
    for idx, route in enumerate(routes):
        cps = route["checkpoints"]
        for c in cps:
            w = weather_at(weather[k], datetime.fromisoformat(c["eta"]))
            c["levels"] = hourly_levels(weather[k], depart, load)
            k += 1
            c.update(w)
            c["level"] = risk_level(w, load)
            c["risk"] = LEVELS[c["level"]]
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
        if "levels" not in cell:
            inside = [c for r in result_routes for c in r["checkpoints"]
                      if find_cell([cell], c["lat"], c["lon"])]
            cell["levels"] = [max(c["levels"][h] for c in inside) for h in range(HOURS)]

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
