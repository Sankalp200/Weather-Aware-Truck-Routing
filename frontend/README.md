# Frontend

React app with two screens: **Plan a route** and **Recent searches**.

## Run it

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The backend must be running on port 8000, or run [`./run.sh`](../run.sh) from the project root to start both.

## Files

| File | What it does |
|---|---|
| [`src/App.jsx`](src/App.jsx) | Sidebar, switching screens, running a search |
| [`src/PlanRoute.jsx`](src/PlanRoute.jsx) | Plan a route screen |
| [`src/RouteMap.jsx`](src/RouteMap.jsx) | The map: heatmap, routes, checkpoints, trucks |
| [`src/RecentSearches.jsx`](src/RecentSearches.jsx) | Recent searches screen |
| [`src/weather.js`](src/weather.js) | Gets the hourly forecast from Open-Meteo |
| [`src/utils.js`](src/utils.js) | Risk colors, time formats, truck position |
| [`src/icons.jsx`](src/icons.jsx) | Icons and the truck marker |
| [`src/App.css`](src/App.css) | All styles |
| [`vite.config.js`](vite.config.js) | Sends `/api` calls to the backend |

## Plan a route

- **Trip form** – origin, destination, departure, load and checkpoint spacing
- **Route cards** – ranked safest first; click one to select it
- **Summary** – distance, drive time, arrival, worst risk and High+ miles
- **Map** – routes, a weather heatmap, and checkpoint dots colored by the risk when the truck arrives
- **Time slider** – moves 0–48 hours ahead; the heatmap changes and a truck moves along each route
- **Tabs** – Checkpoints table, Compare routes, Risk timeline

## How a search runs
1. `GET /api/prepare/` – the backend finds routes, checkpoints and heatmap squares
2. The browser gets the weather for those places from Open-Meteo (kept for 30 minutes)
3. `POST /api/score/` – the backend scores the routes and saves the search

The browser gets the weather itself, so each user has their own Open-Meteo limit.

## Recent searches

- Every search is saved automatically
- Filter by city
- **Open** runs a search again with the latest forecast

## Build

```bash
npm run build
```

Output goes to `dist/`.
