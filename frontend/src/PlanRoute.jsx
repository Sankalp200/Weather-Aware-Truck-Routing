import { useEffect, useState } from "react";
import RouteMap from "./RouteMap";
import { CheckIcon, PauseIcon, PlayIcon, SwapIcon } from "./icons";
import {
  LEVELS,
  RISK_COLORS,
  ROUTE_COLORS,
  duration,
  formatClock,
  formatTime,
  riskColor,
  riskSegments,
} from "./utils";

function RiskPill({ level }) {
  return (
    <span className="pill">
      <span className="dot" style={{ background: riskColor(level) }} />
      {level}
    </span>
  );
}

function RiskBar({ summary, tall }) {
  return (
    <span className={"risk-bar" + (tall ? " tall" : "")}>
      {riskSegments(summary).map((s) => (
        <span key={s.level} style={{ width: s.width, background: s.color }} />
      ))}
    </span>
  );
}

function Segmented({ label, options, value, onChange }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          className={value === v ? "on" : ""}
          aria-pressed={value === v}
          onClick={() => onChange(v)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export default function PlanRoute({ form, setForm, data, selected, setSelected, hour, setHour, loading, error, onSearch }) {
  const [heat, setHeat] = useState(true);
  const [tab, setTab] = useState("checkpoints");
  const [playing, setPlaying] = useState(false);

  // Play moves the slider forward one hour at a time.
  useEffect(() => {
    if (!playing) return;
    if (hour >= 48) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setHour(hour + 1), 450);
    return () => clearTimeout(t);
  }, [playing, hour, setHour]);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  function submit(e) {
    e.preventDefault();
    setPlaying(false);
    onSearch(form);
  }

  const ranked = data ? data.ranking.map((id) => data.routes[id]) : [];
  const cur = data ? data.routes[selected] : null;
  const s = cur ? cur.summary : null;
  const arrival = cur ? cur.checkpoints[cur.checkpoints.length - 1].eta : null;
  const sliderTime = data ? new Date(new Date(data.depart).getTime() + hour * 3600000).toISOString() : null;
  const rankOf = (id) => (data ? data.ranking.indexOf(id) + 1 : 0);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="crumb">
            {data ? `Routing / ${form.origin} → ${form.destination}` : "Routing"}
          </span>
          <h1>Plan a route</h1>
        </div>
        {data && (
          <span className="pill">
            <span className="dot" style={{ background: "#047857" }} />
            Forecast checked {formatClock(data.fetchedAt)}
          </span>
        )}
      </div>

      <div className="plan-grid">
        <div className="plan-left">
          <form className="card form" onSubmit={submit}>
            <span className="card-title">Trip</span>
            <div className="field">
              <label htmlFor="origin">Origin</label>
              <input id="origin" value={form.origin} onChange={set("origin")} required />
            </div>
            <button
              type="button"
              className="swap"
              aria-label="Swap origin and destination"
              onClick={() => setForm({ ...form, origin: form.destination, destination: form.origin })}
            >
              <SwapIcon size={14} />
            </button>
            <div className="field">
              <label htmlFor="destination">Destination</label>
              <input id="destination" value={form.destination} onChange={set("destination")} required />
            </div>
            <div className="field">
              <label htmlFor="depart">Departure</label>
              <input id="depart" type="datetime-local" value={form.depart} onChange={set("depart")} required />
            </div>
            <div className="field">
              <label htmlFor="load">Load (lb)</label>
              <input id="load" type="number" min="0" step="500" value={form.load} onChange={set("load")} required />
            </div>
            <div className="field">
              <span className="label">Check weather every</span>
              <Segmented
                label="Checkpoint spacing"
                options={[[10, "10 mi"], [25, "25 mi"], [50, "50 mi"]]}
                value={Number(form.step)}
                onChange={(v) => setForm({ ...form, step: v })}
              />
            </div>
            <button className="btn-primary" disabled={loading}>
              {loading ? "Finding routes…" : "Find routes"}
            </button>
            {error ? (
              <p className="error" role="alert">{error}</p>
            ) : (
              <p className="hint">Weather is read for the hour the truck reaches each checkpoint.</p>
            )}
          </form>

          {data && (
            <section className="route-list" aria-label="Routes">
              <div className="section-head">
                <span className="card-title">Routes</span>
                <span className="muted">{ranked.length} found · safest first</span>
              </div>
              {ranked.map((r) => {
                const on = r.id === selected;
                const rs = r.summary;
                return (
                  <button
                    key={r.id}
                    type="button"
                    className={"route-card" + (on ? " selected" : "")}
                    aria-pressed={on}
                    onClick={() => setSelected(r.id)}
                  >
                    <span className="route-card-top">
                      <span className="swatch" style={{ background: ROUTE_COLORS[r.id] }} />
                      <b>{r.name}</b>
                      {r.id === data.best && <span className="badge-good">Recommended</span>}
                      <span className="spacer" />
                      {on && (
                        <span className="selected-tag">
                          <CheckIcon size={14} /> Selected
                        </span>
                      )}
                    </span>
                    <span className="route-card-meta">
                      {rs.miles} mi · {duration(rs.hours)} · arrives {formatTime(r.checkpoints[r.checkpoints.length - 1].eta)}
                    </span>
                    <RiskBar summary={rs} />
                    <span className="route-card-risk">
                      <span className="dot" style={{ background: riskColor(rs.worst) }} />
                      Worst: {rs.worst} · Avg risk {rs.avg_risk.toFixed(2)}
                    </span>
                  </button>
                );
              })}
            </section>
          )}
        </div>

        <div className="plan-right">
          {data && (
            <div className="kpis">
              <div className="kpi">
                <span className="eyebrow">Distance</span>
                <b>{s.miles} mi</b>
                <small>{cur.name}, rank {rankOf(cur.id)} of {ranked.length}</small>
              </div>
              <div className="kpi">
                <span className="eyebrow">Drive time</span>
                <b>{duration(s.hours)}</b>
                <small>Departs {formatTime(data.depart)}</small>
              </div>
              <div className="kpi">
                <span className="eyebrow">Arrives</span>
                <b>{formatClock(arrival)}</b>
                <small>{new Date(arrival).toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" })}</small>
              </div>
              <div className="kpi">
                <span className="eyebrow">Worst risk</span>
                <b>{s.worst}</b>
                <small>Avg risk {s.avg_risk.toFixed(2)} of 4</small>
              </div>
              <div className="kpi">
                <span className="eyebrow">High+ miles</span>
                <b>{(s.high_miles + s.severe_miles + s.no_travel_miles).toFixed(1)}</b>
                <small>High, Severe, No Travel</small>
              </div>
            </div>
          )}

          <section className="card map-card" aria-label="Route map">
            <div className="card-head">
              <span className="card-title">Route map</span>
              <div className="legend">
                {LEVELS.map((l, i) => (
                  <span key={l}>
                    <i style={{ background: RISK_COLORS[i] }} />
                    {l}
                  </span>
                ))}
              </div>
              <span className="spacer" />
              {data && (
                <Segmented
                  label="Map layers"
                  options={[[true, "Heatmap"], [false, "Routes only"]]}
                  value={heat}
                  onChange={setHeat}
                />
              )}
            </div>
            <div className="map-wrap">
              <RouteMap data={data} selected={selected} setSelected={setSelected} hour={hour} heat={heat} />
              {!data && (
                <div className="map-empty">
                  <b>{loading ? "Finding routes…" : "No trip yet"}</b>
                  <span>
                    {loading
                      ? "Getting routes and the weather along them. This takes about 10–25 seconds."
                      : "Enter a trip and press Find routes to see three routes and the weather along them."}
                  </span>
                </div>
              )}
            </div>
            {data && (
              <div className="scrubber">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={playing ? "Pause" : "Play through the next 48 hours"}
                  onClick={() => {
                    if (!playing && hour >= 48) setHour(0);
                    setPlaying(!playing);
                  }}
                >
                  {playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
                </button>
                <div className="scrubber-track">
                  <label htmlFor="hour" className="sr-only">
                    Hours after departure
                  </label>
                  <input
                    id="hour"
                    type="range"
                    min="0"
                    max="48"
                    value={hour}
                    onChange={(e) => {
                      setPlaying(false);
                      setHour(Number(e.target.value));
                    }}
                  />
                  <div className="ticks">
                    <span>DEPART</span>
                    <span>+12H</span>
                    <span>+24H</span>
                    <span>+36H</span>
                    <span>+48H</span>
                  </div>
                </div>
                <div className="scrubber-label">
                  <b>+{hour}h after departure</b>
                  <small>{formatTime(sliderTime)} · heatmap and trucks</small>
                </div>
              </div>
            )}
          </section>

          {data && (
            <section className="card" aria-label="Route data">
              <div className="card-head">
                <Segmented
                  label="Data views"
                  options={[["checkpoints", "Checkpoints"], ["compare", "Compare routes"], ["timeline", "Risk timeline"]]}
                  value={tab}
                  onChange={setTab}
                />
                <span className="spacer" />
                <span className="muted">
                  {tab === "checkpoints" && `${cur.name} · ${cur.checkpoints.length} checkpoints every ${form.step} mi`}
                  {tab === "compare" && `All ${ranked.length} routes, safest first`}
                  {tab === "timeline" && "Risk along each route at arrival time"}
                </span>
              </div>

              {tab === "checkpoints" && (
                <div className="table-wrap tall">
                  <table>
                    <thead>
                      <tr>
                        <th>Mile</th>
                        <th>Truck arrives</th>
                        <th className="num">Wind (mph)</th>
                        <th className="num">Rain (in/hr)</th>
                        <th className="num">Snow (in/hr)</th>
                        <th>Risk at arrival</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cur.checkpoints.map((c, i) => (
                        <tr key={i}>
                          <td className="num-l">{c.mile.toFixed(1)}</td>
                          <td className="soft">{formatTime(c.eta)}</td>
                          <td className="num">{c.wind.toFixed(1)}</td>
                          <td className="num">{c.rain.toFixed(2)}</td>
                          <td className="num">{c.snow.toFixed(2)}</td>
                          <td>
                            <RiskPill level={c.risk} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {tab === "compare" && (
                <>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Route</th>
                          <th className="num">Distance</th>
                          <th className="num">Drive time</th>
                          <th>Arrives</th>
                          <th>Worst</th>
                          <th className="num">Avg risk</th>
                          <th style={{ width: "32%" }}>Miles by risk</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ranked.map((r) => {
                          const rs = r.summary;
                          return (
                            <tr key={r.id} className="clickable" onClick={() => setSelected(r.id)}>
                              <td>
                                <span className="route-name">
                                  <span className="swatch" style={{ background: ROUTE_COLORS[r.id] }} />
                                  <b>{r.name}</b>
                                  {r.id === data.best && <span className="badge-good">Recommended</span>}
                                </span>
                              </td>
                              <td className="num">{rs.miles} mi</td>
                              <td className="num">{duration(rs.hours)}</td>
                              <td className="soft">{formatTime(r.checkpoints[r.checkpoints.length - 1].eta)}</td>
                              <td>
                                <RiskPill level={rs.worst} />
                              </td>
                              <td className="num">{rs.avg_risk.toFixed(2)}</td>
                              <td>
                                <RiskBar summary={rs} tall />
                                <small className="bar-note">
                                  {riskSegments(rs)
                                    .map((x) => `${LEVELS[x.level]} ${Math.round(x.miles)}`)
                                    .join(" · ")}{" "}
                                  mi
                                </small>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p className="card-foot">
                    Ranked by No Travel miles, then Severe miles, High miles, average risk and drive time. Fewest is
                    safest.
                  </p>
                </>
              )}

              {tab === "timeline" && (
                <div className="timeline">
                  {ranked.map((r) => (
                    <div key={r.id} className="timeline-row">
                      <b>{r.name}</b>
                      <div className="timeline-blocks">
                        {r.checkpoints.map((c, i) => (
                          <span
                            key={i}
                            title={`Mile ${c.mile} · ${formatTime(c.eta)} · ${c.risk}`}
                            style={{ background: RISK_COLORS[c.level] }}
                          />
                        ))}
                      </div>
                      <small>{r.summary.miles} mi</small>
                    </div>
                  ))}
                  <div className="timeline-axis">
                    <span>START</span>
                    <span>25%</span>
                    <span>50%</span>
                    <span>75%</span>
                    <span>END</span>
                  </div>
                  <p className="hint">Each block is one checkpoint, colored by the risk when the truck gets there.</p>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
