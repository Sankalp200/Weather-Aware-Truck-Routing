import { useMemo } from "react";
import { CircleMarker, MapContainer, Marker, Polyline, Popup, Rectangle, TileLayer, Tooltip } from "react-leaflet";
import L from "leaflet";
import { truckMarkerHtml } from "./icons";
import { LEVELS, RISK_COLORS, ROUTE_COLORS, cumulative, formatTime, pointAt } from "./utils";

const TRUCK = L.divIcon({ className: "truck-icon", html: truckMarkerHtml(false), iconSize: [26, 20], iconAnchor: [13, 10] });
const TRUCK_ACTIVE = L.divIcon({ className: "truck-icon", html: truckMarkerHtml(true), iconSize: [34, 26], iconAnchor: [17, 13] });

export default function RouteMap({ data, selected, setSelected, hour, heat }) {
  const allCoords = data ? data.routes.flatMap((r) => r.coords) : null;
  const paths = useMemo(() => (data ? data.routes.map((r) => cumulative(r.coords)) : []), [data]);
  // Selected route is drawn last so it sits on top.
  const order = data ? [...data.routes.filter((r) => r.id !== selected), data.routes[selected]] : [];

  return (
    <MapContainer
      key={data ? data.search_id ?? data.depart : "empty"}
      className="map"
      preferCanvas
      scrollWheelZoom={false}
      {...(data ? { bounds: allCoords, boundsOptions: { padding: [24, 24] } } : { center: [39.5, -98.35], zoom: 4 })}
    >
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      />

      {data &&
        heat &&
        data.heatmap.map((c, i) => {
          const level = c.levels[hour];
          return (
            <Rectangle
              key={i}
              bounds={[
                [c.lat - c.dlat / 2, c.lon - c.dlon / 2],
                [c.lat + c.dlat / 2, c.lon + c.dlon / 2],
              ]}
              pathOptions={{ color: RISK_COLORS[level], fillOpacity: level === 0 ? 0.18 : 0.4, weight: 0 }}
            />
          );
        })}

      {order.map((r) => {
        const on = r.id === selected;
        return (
          <Polyline
            key={"line" + r.id}
            positions={r.coords}
            pathOptions={{ color: ROUTE_COLORS[r.id], weight: on ? 6 : 4, opacity: on ? 1 : 0.45 }}
            eventHandlers={{ click: () => setSelected(r.id) }}
          />
        );
      })}

      {order.map((r) =>
        r.checkpoints.map((c, i) => {
          const on = r.id === selected;
          return (
            <CircleMarker
              key={r.id + "-" + i}
              center={[c.lat, c.lon]}
              radius={on ? 6 : 4}
              pathOptions={{
                color: "#ffffff",
                weight: 1.5,
                fillColor: RISK_COLORS[c.level],
                fillOpacity: on ? 1 : 0.75,
                opacity: on ? 1 : 0.7,
              }}
            >
              <Popup>
                <div className="popup">
                  <b>
                    {r.name} · Mile {c.mile}
                  </b>
                  <span>
                    <i style={{ background: RISK_COLORS[c.level] }} />
                    {c.risk} when the truck arrives
                  </span>
                  <span>Arrives {formatTime(c.eta)}</span>
                  <span>
                    Wind {c.wind} mph · Rain {c.rain} in/hr · Snow {c.snow} in/hr
                  </span>
                  <small>
                    Weather here at +{hour}h: {LEVELS[c.levels[hour]]}
                  </small>
                </div>
              </Popup>
            </CircleMarker>
          );
        })
      )}

      {order.map((r) => {
        const on = r.id === selected;
        const frac = Math.min(hour / r.summary.hours, 1);
        const pos = pointAt(r.coords, paths[r.id], frac);
        return (
          <Marker
            key={"truck" + r.id + on}
            position={pos}
            icon={on ? TRUCK_ACTIVE : TRUCK}
            zIndexOffset={on ? 1000 : 0}
            eventHandlers={{ click: () => setSelected(r.id) }}
          >
            <Tooltip direction="top" offset={[0, -12]} permanent={on} className="truck-tip">
              {r.name} · {frac >= 1 ? "Arrived" : "Mile " + Math.round(r.summary.miles * frac)}
            </Tooltip>
          </Marker>
        );
      })}
    </MapContainer>
  );
}
