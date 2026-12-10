import { useEffect, useState } from "react";
import PlanRoute from "./PlanRoute";
import RecentSearches from "./RecentSearches";
import { ClockIcon, RouteIcon, TruckIcon } from "./icons";
import { nowLocal, toLocalInput } from "./utils";
import { fetchWeather } from "./weather";
import { geocode } from "./places";

const DEFAULT_FORM = {
  origin: "Denver, CO",
  destination: "Salt Lake City, UT",
  depart: nowLocal(),
  load: 35000,
  step: 25,
};

export default function App() {
  const [view, setView] = useState("plan");
  const [form, setForm] = useState(DEFAULT_FORM);
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(null);
  const [hour, setHour] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searches, setSearches] = useState([]);

  async function loadSearches() {
    try {
      const res = await fetch("/api/searches/");
      const json = await res.json();
      setSearches(json.searches || []);
    } catch {
      // Backend not reachable; the list stays as it is.
    }
  }

  useEffect(() => {
    loadSearches();
  }, []);

  async function runSearch(values) {
    setForm(values);
    setView("plan");
    setLoading(true);
    setError("");
    const params = new URLSearchParams({
      origin: values.origin,
      destination: values.destination,
      depart: new Date(values.depart).toISOString(),
      load: values.load,
      step: values.step,
    });
    try {
      // 1. Browser: look up both places.
      let from, to;
      try {
        [from, to] = await Promise.all([geocode(values.origin), geocode(values.destination)]);
      } catch (e) {
        setError(e.message);
        return;
      }
      params.set("from", from.join(","));
      params.set("to", to.join(","));

      // 2. Server: routes, checkpoints, heatmap squares.
      let res;
      try {
        res = await fetch("/api/prepare/?" + params);
      } catch {
        setError("Could not reach the server. Is the backend running on port 8000?");
        return;
      }
      const prep = await res.json();
      if (prep.error) {
        setError(prep.error);
        return;
      }

      // 3. Browser: hourly forecast for every checkpoint and square.
      let weather;
      try {
        weather = await fetchWeather(prep.points, prep.weather_from, prep.weather_hours);
      } catch (e) {
        if (!e.message.startsWith("Weather")) {
          setError("Could not reach the weather service. Check your internet connection.");
        } else if (/daily/i.test(e.message)) {
          setError("Daily weather limit reached for your internet connection (Open-Meteo free plan). Please try again tomorrow.");
        } else {
          setError(e.message + " Please try again in a minute.");
        }
        return;
      }

      // 4. Server: risk levels, ranking, heatmap; saves the search.
      res = await fetch("/api/score/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trip: prep.trip, weather }),
      });
      const json = await res.json();
      if (json.error) {
        setError(json.error);
        return;
      }
      setData({ ...json, fetchedAt: new Date().toISOString() });
      setSelected(json.best);
      setHour(0);
      loadSearches();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  // Re-run a saved search with a fresh forecast.
  function openSearch(s) {
    runSearch({
      origin: s.origin,
      destination: s.destination,
      depart: toLocalInput(s.depart),
      load: s.load,
      step: s.step,
    });
  }

  const nav = [
    { id: "plan", label: "Plan a route", icon: RouteIcon },
    { id: "recent", label: "Recent searches", icon: ClockIcon, count: searches.length },
  ];

  return (
    <div className="shell">
      <aside className="shell-side">
        <div className="shell-brand">
          <span className="shell-logo">
            <TruckIcon size={16} />
          </span>
          <span className="shell-brand-text">
            <b>Fleet Routing</b>
            <small>Weather-aware planning</small>
          </span>
        </div>
        <nav aria-label="Main" className="shell-nav">
          {nav.map((n) => (
            <button
              key={n.id}
              type="button"
              className={"shell-nav-item" + (view === n.id ? " active" : "")}
              aria-current={view === n.id ? "page" : undefined}
              onClick={() => {
                setView(n.id);
                if (n.id === "recent") loadSearches();
              }}
            >
              <n.icon />
              <span>{n.label}</span>
              {n.count > 0 && <span className="shell-count">{n.count}</span>}
            </button>
          ))}
        </nav>
        <div className="shell-sources">
          <span className="eyebrow">Data sources</span>
          <span>Open-Meteo · hourly forecast</span>
          <span>OSRM · routing</span>
          <span>Nominatim · places</span>
        </div>
      </aside>

      <main className="shell-main">
        {view === "plan" ? (
          <PlanRoute
            form={form}
            setForm={setForm}
            data={data}
            selected={selected}
            setSelected={setSelected}
            hour={hour}
            setHour={setHour}
            loading={loading}
            error={error}
            onSearch={runSearch}
          />
        ) : (
          <RecentSearches searches={searches} onOpen={openSearch} onNew={() => setView("plan")} />
        )}
      </main>
    </div>
  );
}
