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
- [`config/urls.py`](config/urls.py) – the routes: `/api/plan/` and `/api/searches/`
- [`api/models.py`](api/models.py) – [`Search`](api/models.py#L4): one saved route search
- [`api/migrations/`](api/migrations/) – database table for `Search`
- [`api/views.py`](api/views.py) – [`plan`](api/views.py#L9) reads the query, calls [`plan_trip`](api/logic.py#L236), saves the search, returns JSON; [`searches`](api/views.py#L47) lists recent searches
- [`api/logic.py`](api/logic.py) – all the routing, weather and risk logic

## Outside APIs (free, no keys)
- **Nominatim** (OpenStreetMap) – place name → coordinates
- **OSRM** – driving routes
- **Open-Meteo** – hourly wind (mph), rain and snow (in/hr)

## Endpoint: `GET /api/plan/`
Query parameters:
- `origin` – required, e.g. `Denver, CO`
- `destination` – required, e.g. `Salt Lake City, UT`
- `depart` – ISO date-time; defaults to now (UTC)
- `load` – load weight in lb; defaults to 0
- `step` – checkpoint gap: 10, 25 or 50 miles; anything else becomes 25

Example:
```
curl "http://localhost:8000/api/plan/?origin=Denver,CO&destination=Salt%20Lake%20City,UT&load=35000&step=25"
```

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

## How [`plan_trip`](api/logic.py#L236) works (in [`logic.py`](api/logic.py))
1. [`geocode`](api/logic.py#L13) – turns origin and destination into coordinates
2. [`get_routes`](api/logic.py#L45) – asks OSRM for up to 3 routes; if fewer, adds routes through a point beside the midpoint
3. [`make_checkpoints`](api/logic.py#L67) – a checkpoint every 10 / 25 / 50 miles + one at the end
   - ETA = departure + drive time × fraction of route done
4. [`corridor_grid`](api/logic.py#L204) – builds the 24 × 24 heatmap grid (squares about 11 × 17 miles), keeps only cells near a route
5. [`fetch_weather`](api/logic.py#L94) – one Open-Meteo call per 100 points
   - Forecasts are cached for 30 minutes, so repeat searches make almost no calls
   - Heatmap squares that contain a checkpoint are not fetched (they use the checkpoints)
   - If Open-Meteo's free limit (about 600 places a minute) is hit, the app says to wait a minute
6. [`weather_at`](api/logic.py#L126) – picks the forecast hour matching each ETA
7. [`risk_level`](api/logic.py#L173) – worst of wind / rain / snow, then load rules
8. [`hourly_levels`](api/logic.py#L225) – risk for each hour 0–48, for every checkpoint and heatmap square
   - A square that has checkpoints inside it uses the worst checkpoint each hour ([`find_cell`](api/logic.py#L229)), so the heatmap always matches the dots
9. [`summarize`](api/logic.py#L184) – adds up miles in each risk level
10. Routes are sorted and the first is recommended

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
