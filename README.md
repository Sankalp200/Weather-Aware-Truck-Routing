# Fleet Routing – Weather-Aware Truck Routing

Plan safer truck trips. Enter an origin, a destination, a departure time and a load weight. The app finds up to three driving routes, checks the weather forecast at each checkpoint **for the hour the truck will actually be there**, scores the risk using weather and load-weight rules, and recommends the safest route.

Built with **React + Leaflet** (frontend) and **Django** (backend). It uses only free, keyless data sources.

---

## Contents

- [Features](#features)
- [Screens](#screens)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Folder structure](#folder-structure)
- [Getting started](#getting-started)
- [API reference](#api-reference)
- [How routes are scored](#how-routes-are-scored)
- [Limits and known issues](#limits-and-known-issues)
- [Troubleshooting](#troubleshooting)
- [More documentation](#more-documentation)

---

## Features

- **Three route options** for every trip, ranked safest first, with one marked **Recommended**
- **Arrival-time weather:** wind, rain and snow are read for the hour the truck reaches each checkpoint, not the departure hour
- **Load-aware risk:** heavier trucks are rated more strictly in strong wind
- **Checkpoints** every 10, 25 or 50 miles, each with a risk level from Low to No Travel
- **Weather heatmap** around the trip for every hour from 0 to 48 hours after departure
- **Time slider and play button:** move through the 48 hours and watch a truck move along each route
- **Data views:** checkpoint table, side-by-side route comparison and a risk timeline
- **Recent searches:** every search is saved and can be run again with the latest forecast
- **Works on phones:** the layout stacks on small screens

## Screens

| Screen | What it shows |
|---|---|
| **Plan a route** | Trip form, ranked route cards, summary of the selected route, map with heatmap and trucks, time slider, and tabs for Checkpoints, Compare routes and Risk timeline |
| **Recent searches** | Table of past searches (lane, departure, load, recommended route, distance, drive time, worst risk, when searched), a city filter, and **Open** to run a search again |

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite 5, Leaflet 1.9, react-leaflet 4 |
| Backend | Python 3, Django 6, `requests` |
| Database | SQLite (stores recent searches) |
| Map tiles | OpenStreetMap (shown in grey) |
| Places | Nominatim (OpenStreetMap geocoding) |
| Routes | OSRM public routing server |
| Weather | Open-Meteo hourly forecast |
| Fonts | Inter, DM Serif Display, JetBrains Mono (Google Fonts) |

## Architecture

```
┌──────────────────────────── Browser ────────────────────────────┐
│  React app                                                       │
│    App.jsx ─┬─ PlanRoute.jsx ── RouteMap.jsx (Leaflet)           │
│             └─ RecentSearches.jsx                                │
│    weather.js ─────────────────────────────────────────────────────────► Open-Meteo
└───────────────────────────────┬──────────────────────────────────┘    (hourly wind,
                                │  /api/*                                rain, snow)
┌───────────────────────────────▼──────────────────────────────────┐
│  Django API                                                      │
│    views.py   GET  /api/prepare/   → prepare_trip()              │
│               POST /api/score/     → score_trip() → save Search  │
│               GET  /api/searches/  → latest 50 searches          │
│    logic.py   places → routes → checkpoints → risk → ranking     │
│    models.py  Search  ──►  SQLite (db.sqlite3)                   │
└──────┬──────────────────────┬────────────────────────────────────┘
       ▼                      ▼
   Nominatim               OSRM
 (place → lat/lon)    (driving routes)
```

The browser gets the weather itself, not the server. Open-Meteo's free limit is counted per internet address, and hosting platforms share one address between many apps, so a server would soon hit the limit. From the browser, every user has their own limit.

In development, Vite (port 5173) forwards `/api` calls to Django (port 8000). In production, Django serves the built React app and the API from one address.

### Request flow for one search

1. The user fills in the trip form and presses **Find routes**.
2. **Prepare** – the frontend calls `GET /api/prepare/` with origin, destination, departure, load and checkpoint spacing. The backend:
   1. turns both places into coordinates (Nominatim)
   2. gets up to 3 routes (OSRM); if fewer come back, adds routes through a point beside the midpoint
   3. places checkpoints along each route and works out when the truck reaches each one
   4. builds a heatmap grid around the routes
   5. replies with the trip and the list of places that need weather (about 400)
3. **Weather** – the browser gets the hourly forecast for those places from Open-Meteo, 100 places per request, and keeps it for 30 minutes so a repeat search needs no new requests.
4. **Score** – the browser posts the trip and the weather to `POST /api/score/`. The backend:
   1. sets a risk level for each checkpoint at its arrival hour, and for each square for hours 0–48
   2. adds up miles at each risk level and ranks the routes
   3. saves a short summary of the search in the database
5. The frontend draws the result. The slider and play button reuse this one response, so no further requests are needed.

## Folder structure

```
.
├── README.md                  This file
├── run.sh                     One command to set up and start everything
│
├── backend/                   Django API
│   ├── README.md
│   ├── manage.py
│   ├── requirements.txt       django, requests
│   ├── config/                Django project
│   │   ├── settings.py
│   │   └── urls.py            /api/prepare/, /api/score/, /api/searches/
│   └── api/                   The app's code
│       ├── logic.py           Routing, weather, risk and ranking
│       ├── views.py           API endpoints
│       ├── models.py          Search (saved searches)
│       └── migrations/        Database table for Search
│
└── frontend/                  React app
    ├── README.md
    ├── index.html             Page shell and fonts
    ├── package.json
    ├── vite.config.js         Sends /api calls to the backend
    └── src/
        ├── main.jsx           Starts React
        ├── App.jsx            Sidebar, screen switching, running searches
        ├── PlanRoute.jsx      Plan a route screen
        ├── RouteMap.jsx       Map: heatmap, routes, checkpoints, trucks
        ├── RecentSearches.jsx Recent searches screen
        ├── utils.js           Colors, time formats, truck position
        ├── weather.js         Gets the forecast from Open-Meteo
        ├── icons.jsx          Icons and the truck marker
        └── App.css            All styles
```

Key files: [run.sh](run.sh) · [backend/api/logic.py](backend/api/logic.py) · [backend/api/views.py](backend/api/views.py) · [backend/api/models.py](backend/api/models.py) · [frontend/src/App.jsx](frontend/src/App.jsx) · [frontend/src/PlanRoute.jsx](frontend/src/PlanRoute.jsx) · [frontend/src/RouteMap.jsx](frontend/src/RouteMap.jsx) · [frontend/src/RecentSearches.jsx](frontend/src/RecentSearches.jsx)

## Getting started

### Requirements

- Python 3.12 or newer (needed by the current Django release)
- Node.js 18 or newer (with npm)
- Internet access (for map tiles, routing and weather)

No API keys are needed.

### Quick start (recommended)

Mac, Linux, or Windows with Git Bash:

```bash
./run.sh
```

This creates the Python environment, installs packages, sets up the database and starts both servers. Then open **http://localhost:5173**. Press `Ctrl+C` to stop.

### Manual setup

Backend (terminal 1):

```bash
cd backend
python3 -m venv venv
venv/bin/pip install -r requirements.txt
venv/bin/python manage.py migrate
venv/bin/python manage.py runserver 8000
```

Frontend (terminal 2):

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**.

### Ports

| Service | Port | Notes |
|---|---|---|
| Frontend (Vite) | 5173 | Open this in the browser |
| Backend (Django) | 8000 | The frontend forwards `/api` calls here |

## API reference

A search takes two calls, with the browser getting the weather in between.

### `GET /api/prepare/`

Finds the routes and checkpoints, and lists the places that need weather.

| Parameter | Required | Default | Description |
|---|---|---|---|
| `origin` | Yes | | Place name, e.g. `Denver, CO` |
| `destination` | Yes | | Place name, e.g. `Salt Lake City, UT` |
| `depart` | No | now | ISO date-time, e.g. `2026-12-10T17:30:00Z` |
| `load` | No | `0` | Load weight in pounds |
| `step` | No | `25` | Checkpoint spacing in miles: `10`, `25` or `50` |

Example:

```bash
curl "http://localhost:8000/api/prepare/?origin=Denver,CO&destination=Salt%20Lake%20City,UT&load=35000&step=25"
```

Response fields:

| Field | Description |
|---|---|
| `trip` | The inputs, the routes with their checkpoints and arrival times, and the heatmap squares. Send it back unchanged to `/api/score/` |
| `points` | `[lat, lon]` of every place that needs weather: all checkpoints, then the heatmap squares with no checkpoint |
| `weather_from` | First forecast hour needed (UTC), e.g. `2026-12-10T17:00` |
| `weather_hours` | Number of hours needed (at least 49) |

### `POST /api/score/`

Scores the trip with the weather and saves it to recent searches.

Request body (JSON):

```json
{
  "trip": { "...": "the trip from /api/prepare/" },
  "weather": [
    { "start": "2026-12-10T17:00", "wind": [12.1, 13.4], "rain": [0, 0.02], "snow": [0, 0] }
  ]
}
```

`weather` has one entry per place in `points`, in the same order. Each holds hourly values from `start`: wind in mph, rain and snow in inches per hour.

Response fields:

| Field | Description |
|---|---|
| `routes` | Each route's name, line coordinates, checkpoints and summary |
| `best` | Id of the recommended route |
| `ranking` | Route ids, safest first |
| `heatmap` | Grid squares, each with a risk level for hours 0–48 |
| `depart` | Departure time used |
| `search_id` | Id of the saved search |

On error the response is `{"error": "..."}` with status 400, and nothing is saved.

### `GET /api/searches/`

Returns the 50 most recent searches, newest first: `{"searches": [...]}`. Each search has its inputs (origin, destination, departure, load, spacing), when it was made, and a summary (route count, recommended route, distance, drive time, worst risk, High+ miles).

## How routes are scored

### Risk levels

| Level | Score | Color on the map |
|---|---|---|
| Low | 0 | Light green |
| Moderate | 1 | Light orange |
| High | 2 | Orange |
| Severe | 3 | Red |
| No Travel | 4 | Dark red |

Each level is darker than the one before, so they can be told apart without relying on color alone.

### Weather thresholds

Each checkpoint takes the **worst** of the three.

| Level | Wind (mph) | Rain (in/hr) | Snow (in/hr) |
|---|---|---|---|
| Low | under 25 | under 0.10 | under 0.5 |
| Moderate | 25 or more | 0.10 or more | 0.5 or more |
| High | 35 or more | 0.25 or more | 1.0 or more |
| Severe | 45 or more | 0.50 or more | 2.0 or more |
| No Travel | 55 or more | over 1.00 | over 3.0 |

### Load-weight rules

Applied after the weather level, because heavy trucks are more affected by wind.

| Wind (mph) | Load | Result |
|---|---|---|
| 55 or more | Any | No Travel |
| 45 – 54 | over 30,000 lb | No Travel |
| 35 – 44 | over 40,000 lb | At least Severe |

### Route summary

| Value | How it is worked out |
|---|---|
| Distance and drive time | From OSRM |
| Arrival time at a checkpoint | Departure + drive time × share of the route already covered |
| Worst risk | Highest level of any checkpoint |
| Average risk | Mean checkpoint score (0–4) |
| Miles per risk level | Each stretch between two checkpoints takes the worse of its two ends |

### Choosing the recommended route

Routes are sorted by these, in order. Lower is better, and a tie moves on to the next.

1. No Travel miles
2. Severe miles
3. High miles
4. Average risk
5. Drive time

Safety always comes first. Drive time only decides between routes that are equally safe.

### Heatmap

- A 24 × 24 grid around the routes (squares about 11 × 17 miles). Only squares near a route are kept.
- Squares that contain checkpoints take the worst of those checkpoints each hour, so they agree with the dots on the map.
- Other squares use the weather at their center.
- Covers 0–48 hours after departure, all loaded with the first response.

## Limits and known issues

- **Weather rate limit:** the browser fetches the weather, so the limit applies to each user's own internet address. Open-Meteo's free plan allows about 600 places a minute, and one search uses about 400, so two *different* trips within a minute may be refused. The app then asks you to try again in a minute. Repeating a search reuses the weather for 30 minutes.
- **Trusting the weather data:** the server scores whatever weather the browser sends. A user could send made-up weather, but it would only change their own result.
- **Search time:** a new search takes about 10–25 seconds because it calls three outside services.
- **Forecast range:** the heatmap covers 48 hours, and forecasts reach 7 days ahead.
- **Public servers:** Nominatim and OSRM are free public servers with fair-use limits. They are fine for development and demos, not for heavy production use.
- **Development settings:** Django runs with `DEBUG = True` and no login. Before a real deployment, turn debug off, set a secret key and allowed hosts from environment variables, and add authentication.

## Troubleshooting

| Problem | Fix |
|---|---|
| "Could not reach the server" | Start the backend on port 8000 (`./run.sh` does this) |
| "Weather service limit reached" | Wait a minute and search again |
| "Place not found" | Add a state or country, e.g. `Springfield, IL` |
| "No route found" | The places must be reachable by road |
| `no such table: api_search` | Run `venv/bin/python manage.py migrate` in `backend/` |
| Backend changes not showing | `run.sh` starts Django without auto-reload: stop it with `Ctrl+C` and run it again |

## More documentation

- [backend/README.md](backend/README.md) – backend files and how the logic works
- [frontend/README.md](frontend/README.md) – frontend files and what each screen does
