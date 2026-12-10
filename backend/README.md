# Backend – Django API

Finds 3 truck routes, checks the weather at each checkpoint, scores the risk, picks the safest route and saves each search.

## Tech
- Python 3 + Django
- `requests` for calling outside APIs
- SQLite database (`db.sqlite3`) stores recent searches

## Run it
```
cd backend
python3 -m venv venv
venv/bin/pip install -r requirements.txt
venv/bin/python manage.py migrate
venv/bin/python manage.py runserver 8000
```
- Runs on http://localhost:8000
- `migrate` creates the database tables (only needed once, and after model changes)
- Or use [`./run.sh`](../run.sh) from the project root to start backend + frontend together

## Files
- [`config/settings.py`](config/settings.py) – Django settings
- [`config/urls.py`](config/urls.py) – the routes: `/api/prepare/`, `/api/score/` and `/api/searches/`
- [`api/models.py`](api/models.py) – [`Search`](api/models.py#L4): one saved route search
- [`api/migrations/`](api/migrations/) – database table for `Search`
- [`api/views.py`](api/views.py) – [`prepare`](api/views.py#L12) calls [`prepare_trip`](api/logic.py#L209); [`score`](api/views.py#L33) calls [`score_trip`](api/logic.py#L260) and saves the search; [`searches`](api/views.py#L63) lists recent searches
- [`api/logic.py`](api/logic.py) – all the routing, weather and risk logic

## Outside APIs (free, no keys)
- **Nominatim** (OpenStreetMap) – place name → coordinates
- **OSRM** – driving routes
- **Open-Meteo** – hourly wind (mph), rain and snow (in/hr). The **browser** calls it, not the backend: its free limit is per internet address, and hosting platforms share one address between many apps

## How a search works
1. Browser → `GET /api/prepare/` – routes, checkpoints, heatmap squares, and the places that need weather
2. Browser → Open-Meteo – hourly forecast for those places
3. Browser → `POST /api/score/` – sends the trip back with the weather; gets the scored routes

## Endpoint: `GET /api/prepare/`
Query parameters:
- `origin` – required, e.g. `Denver, CO`
- `destination` – required, e.g. `Salt Lake City, UT`
- `depart` – ISO date-time; defaults to now (UTC)
- `load` – load weight in lb; defaults to 0
- `step` – checkpoint gap: 10, 25 or 50 miles; anything else becomes 25

Example:
```
curl "http://localhost:8000/api/prepare/?origin=Denver,CO&destination=Salt%20Lake%20City,UT&load=35000&step=25"
```

Response (JSON):
- `trip` – inputs, routes with checkpoints and arrival times, heatmap squares (send it back unchanged)
- `points` – `[lat, lon]` of every place that needs weather: all checkpoints, then squares with no checkpoint
- `weather_from` – first forecast hour needed (UTC); `weather_hours` – how many hours (at least 49)

## Endpoint: `POST /api/score/`
Body (JSON): `{"trip": <from prepare>, "weather": [...]}`
- `weather` – one entry per place in `points`, same order: `{"start": "2026-12-10T17:00", "wind": [...], "rain": [...], "snow": [...]}`, one value per hour

Response (JSON):
- `routes` – list of routes, each with:
  - `name`, `coords` (the line)
  - `checkpoints` – mile, ETA, wind, rain, snow, risk level at arrival, and `levels` (risk for each hour 0–48)
  - `summary` – miles, hours, miles per risk level, average risk, worst risk
- `best` – id of the recommended route
- `ranking` – route ids from best to worst
- `heatmap` – grid cells, each with a risk level for hours 0–48
- `depart` – departure time used
- `search_id` – id of the saved search
- On error: `{"error": "..."}` with status 400 (nothing is saved)

## Endpoint: `GET /api/searches/`
- The 50 most recent searches, newest first: `{"searches": [...]}`
- Each has `id`, `origin`, `destination`, `depart`, `load`, `step`, `created` and `summary`
- `summary`: number of routes, recommended route name, its miles, hours, worst risk and High+ miles

## How a trip is planned (in [`logic.py`](api/logic.py))

[`prepare_trip`](api/logic.py#L209):
1. [`geocode`](api/logic.py#L12) – turns origin and destination into coordinates
2. [`get_routes`](api/logic.py#L44) – asks OSRM for up to 3 routes; if fewer, adds routes through a point beside the midpoint
3. [`make_checkpoints`](api/logic.py#L66) – a checkpoint every 10 / 25 / 50 miles + one at the end
   - ETA = departure + drive time × fraction of route done
4. [`corridor_grid`](api/logic.py#L170) – builds the 24 × 24 heatmap grid (squares about 11 × 17 miles), keeps only cells near a route
5. [`open_cells_of`](api/logic.py#L247) – heatmap squares with no checkpoint inside; only these need weather of their own (the others use their checkpoints)
6. Lists the places for the browser to get weather for

Then the browser gets the forecast from Open-Meteo, 100 places per request, kept for 30 minutes ([`weather.js`](../frontend/src/weather.js)).

[`score_trip`](api/logic.py#L260):

7. [`weather_at`](api/logic.py#L87) – picks the forecast hour matching each ETA
8. [`risk_level`](api/logic.py#L139) – worst of wind / rain / snow, then load rules
9. [`hourly_levels`](api/logic.py#L191) – risk for each hour 0–48, for every checkpoint and heatmap square
   - A square that has checkpoints inside it uses the worst checkpoint each hour ([`find_cell`](api/logic.py#L195)), so the heatmap always matches the dots
10. [`summarize`](api/logic.py#L150) – adds up miles in each risk level
11. Routes are sorted and the first is recommended

## Risk thresholds
- **Wind (mph):** Moderate ≥ 25 · High ≥ 35 · Severe ≥ 45 · No Travel ≥ 55
- **Rain (in/hr):** Moderate ≥ 0.10 · High ≥ 0.25 · Severe ≥ 0.50 · No Travel > 1.0
- **Snow (in/hr):** Moderate ≥ 0.5 · High ≥ 1.0 · Severe ≥ 2.0 · No Travel > 3.0
- A checkpoint takes the worst of the three

## Load rules
- Wind ≥ 55 mph → No Travel (any load)
- Wind 45–54 mph and load > 30,000 lb → No Travel
- Wind 35–44 mph and load > 40,000 lb → at least Severe

## Route ranking (lower wins)
1. No Travel miles
2. Severe miles
3. High miles
4. Average risk
5. Travel time
