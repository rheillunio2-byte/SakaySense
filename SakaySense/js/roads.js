/* SakaySense — road-following path between two points.
 * Uses the free public OSRM demo server (OpenStreetMap data, no API key). It returns the DRIVING path
 * along real roads. Jeepneys, buses and motorelas may take different streets, so the UI labels this as a
 * road path, never as an official transit route. If the request fails the map falls back to a straight link.
 * The OSRM demo server is for light use — self-host OSRM or add a proxy/cache before a high-traffic launch. */
(function () {
  "use strict";
  const SS = (window.SakaySense = window.SakaySense || {});
  const ENDPOINT = "https://router.project-osrm.org/route/v1/driving/";
  const TIMEOUT_MS = 10000;
  const cache = new Map();

  const r5 = (n) => n.toFixed(5);
  const keyOf = (o, d) => `${r5(o.lat)},${r5(o.lng)}>${r5(d.lat)},${r5(d.lng)}`;

  /** Validate an OSRM response. Returns {coords:[[lat,lng]...], km, minutes} or null. Pure, so it can be unit-tested. */
  function parse(json) {
    const r = json && json.code === "Ok" && Array.isArray(json.routes) ? json.routes[0] : null;
    const line = r && r.geometry && r.geometry.coordinates;
    if (!Array.isArray(line) || line.length < 2 || !Number.isFinite(r.distance)) return null;
    const coords = [];
    for (const c of line) {
      if (!Array.isArray(c) || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) return null;
      coords.push([c[1], c[0]]); // GeoJSON is [lng, lat]; Leaflet wants [lat, lng]
    }
    return { coords, km: r.distance / 1000, minutes: Number.isFinite(r.duration) ? r.duration / 60 : null };
  }

  const cached = (o, d) => cache.get(keyOf(o, d)) || null;

  async function route(o, d, opts) {
    const k = keyOf(o, d);
    if (cache.has(k)) return cache.get(k);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    const outer = opts && opts.signal;
    if (outer) outer.addEventListener("abort", () => ctrl.abort(), { once: true });
    try {
      const url = `${ENDPOINT}${o.lng},${o.lat};${d.lng},${d.lat}?overview=full&geometries=geojson`;
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`Routing service returned ${res.status}`);
      const parsed = parse(await res.json());
      if (!parsed) throw new Error("No road path found between these two points.");
      cache.set(k, parsed);
      return parsed;
    } finally { clearTimeout(timer); }
  }

  SS.Roads = { route, cached, parse, keyOf };
})();
