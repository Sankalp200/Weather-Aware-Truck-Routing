import { useState } from "react";
import { SearchIcon } from "./icons";
import { duration, formatDate, number, riskColor, timeAgo } from "./utils";

export default function RecentSearches({ searches, onOpen, onNew }) {
  const [filter, setFilter] = useState("");
  const q = filter.trim().toLowerCase();
  const rows = q
    ? searches.filter((s) => (s.origin + " " + s.destination).toLowerCase().includes(q))
    : searches;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="crumb">Saved automatically each time you plan a route</span>
          <h1>Recent searches</h1>
        </div>
        <button type="button" className="btn-primary compact" onClick={onNew}>
          Plan a route
        </button>
      </div>

      <section className="card" aria-label="Recent searches">
        <div className="card-head">
          <span className="card-title">
            {searches.length} {searches.length === 1 ? "search" : "searches"}
          </span>
          <span className="spacer" />
          <div className="search-field">
            <SearchIcon size={16} />
            <label htmlFor="filter" className="sr-only">
              Filter by city
            </label>
            <input
              id="filter"
              placeholder="Filter by city"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
        </div>

        {searches.length === 0 ? (
          <div className="empty">
            <b>No searches yet</b>
            <span>Plan a route and it will show up here, so you can open it again later.</span>
          </div>
        ) : rows.length === 0 ? (
          <div className="empty">
            <b>No matches</b>
            <span>No search has a city matching “{filter}”.</span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="wide">
              <thead>
                <tr>
                  <th>Lane</th>
                  <th>Departure</th>
                  <th className="num">Load (lb)</th>
                  <th>Recommended</th>
                  <th className="num">Distance</th>
                  <th className="num">Drive time</th>
                  <th>Worst risk</th>
                  <th>Searched</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const r = s.summary || {};
                  return (
                    <tr key={s.id}>
                      <td>
                        <span className="lane">
                          <b>
                            {s.origin} → {s.destination}
                          </b>
                          <small>
                            Every {s.step} mi · {r.routes} {r.routes === 1 ? "route" : "routes"}
                          </small>
                        </span>
                      </td>
                      <td className="soft nowrap">{formatDate(s.depart)}</td>
                      <td className="num">{number(s.load)}</td>
                      <td>{r.best}</td>
                      <td className="num nowrap">{r.miles} mi</td>
                      <td className="num nowrap">{duration(r.hours)}</td>
                      <td>
                        <span className="pill">
                          <span className="dot" style={{ background: riskColor(r.worst) }} />
                          {r.worst}
                        </span>
                      </td>
                      <td className="muted nowrap" title={new Date(s.created).toLocaleString()}>
                        {timeAgo(s.created)}
                      </td>
                      <td className="right">
                        <button type="button" className="btn-outline" onClick={() => onOpen(s)}>
                          Open
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="card-foot">Open runs the search again with the latest forecast.</p>
      </section>
    </div>
  );
}
