/* SakaySense — Leaflet + OpenStreetMap map wrapper.
 * Degrades gracefully: if Leaflet fails to load (offline / blocked CDN) every method is a safe no-op
 * and a message is shown in place of the map; the rest of the app keeps working.
 */
(function () {
  "use strict";
  const SS = (window.SakaySense = window.SakaySense || {});
  const { el, prefersReducedMotion } = SS.util;

  const state = { map: null, markers: {}, circle: null, line: null, road: null, roadKey: null, anim: null, userMoved: false, container: null, tileErrors: 0, noticeEl: null };

  function pinIcon(kind, letter) {
    return L.divIcon({
      className: `ss-pin ss-pin-${kind}`,
      html: `<span><b>${letter}</b></span>`,
      iconSize: [34, 42],
      iconAnchor: [17, 40],
      popupAnchor: [0, -36],
    });
  }

  function makeControl(position, build) {
    const Control = L.Control.extend({
      onAdd() {
        const node = build();
        L.DomEvent.disableClickPropagation(node);
        L.DomEvent.disableScrollPropagation(node);
        return node;
      },
    });
    return new Control({ position });
  }

  function showFallback(message) {
    if (!state.container) return;
    state.container.classList.add("map-unavailable");
    state.container.replaceChildren(el("div", { class: "map-fallback", role: "alert" },
      el("strong", { text: "Map unavailable" }),
      el("p", { text: message }),
      el("p", { text: "Search, route estimates, the fare estimator and delay reports still work." })));
  }

  function init(container) {
    state.container = container;
    if (!container) return false;
    if (state.map) return true;
    if (!window.L || typeof L.map !== "function") {
      showFallback("The map library could not be loaded. Check your internet connection and reload the page.");
      return false;
    }
    const map = L.map(container, { center: [SS.CDO.center.lat, SS.CDO.center.lng], zoom: SS.CDO.zoom, minZoom: 3, worldCopyJump: true, zoomAnimation: false /* programmatic fits during a zoom animation are silently dropped by Leaflet, which left the trip off-screen */ });
    state.map = map;

    // Basemaps that need NO API key. (CARTO's free raster tiles now require a key, and OpenStreetMap's own tile
    // server rejects requests without a valid Referer — e.g. a page opened from file:// — so neither is the default.)
    // Default: Esri World Street Map. Alternatives are available from the layers button.
    const tiles = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19, attribution: "Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ, USGS, and the GIS user community",
    }).addTo(map);
    const osmCredit = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
    const osmTiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: osmCredit, referrerPolicy: "origin" });
    const topoTiles = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
      maxZoom: 17, subdomains: "abc",
      attribution: osmCredit + ', SRTM | &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a> (CC-BY-SA)',
    });
    const hotTiles = L.tileLayer("https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png", { maxZoom: 19, subdomains: "abc", attribution: osmCredit + ', Tiles <a href="https://www.hotosm.org/" target="_blank" rel="noopener">HOT</a>' });
    const layers = { "Street map (Esri)": tiles, "OpenStreetMap Standard": osmTiles, "OpenStreetMap Humanitarian": hotTiles, "Topographic (OpenTopoMap)": topoTiles };
    const remembered = layers[SS.util.storageGet("sakaysense-maplayer", "")];
    if (remembered && remembered !== tiles) { tiles.remove(); remembered.addTo(map); }
    // Save only the person's own pick, not an automatic fallback after tile errors.
    container.addEventListener("change", (e) => {
      const label = e.target.closest(".leaflet-control-layers-base label");
      if (label) SS.util.storageSet("sakaysense-maplayer", label.textContent.trim());
    });
    const grow = (on) => {
      container.classList.toggle("is-large", on);
      const b = container.querySelector("#mapSizeBtn");
      if (b) { b.textContent = on ? "Smaller map" : "Larger map"; b.setAttribute("aria-pressed", String(on)); }
    };
    makeControl("topleft", () => el("button", { type: "button", class: "map-btn", id: "mapSizeBtn", "aria-pressed": "false", on: { click: () => grow(!container.classList.contains("is-large")) } }, "Larger map")).addTo(map);
    container.addEventListener("keydown", (e) => { if (e.key === "Escape") grow(false); });
    L.control.layers({ "Street map (Esri)": tiles, "OpenStreetMap Standard": osmTiles, "OpenStreetMap Humanitarian": hotTiles, "Topographic (OpenTopoMap)": topoTiles }, null, { position: "topright", collapsed: true }).addTo(map);

    /* Basemap failover: if the active basemap never loads (blocked network, ad blocker, provider outage), the map
     * switches to the next free provider instead of staying gray. A manual choice in the layers menu is respected. */
    const chain = [tiles, osmTiles, hotTiles, topoTiles];
    let active = remembered || tiles, loaded = 0;
    function failover(reason) {
      const next = chain[chain.indexOf(active) + 1];
      if (!next) { notice("Map tiles couldn't load from any provider. Check your connection or ad blocker — search, fares and road paths still work."); return false; }
      map.removeLayer(active); next.addTo(map);
      active = next; loaded = 0; state.tileErrors = 0;
      notice(`${reason} Switched to another basemap.`);
      return true;
    }
    map.on("baselayerchange", (e) => { active = e.layer; loaded = 0; state.tileErrors = 0; notice(""); });
    chain.forEach((layer) => {
      layer.on("tileload", () => { if (layer !== active) return; loaded += 1; state.tileErrors = 0; if (loaded === 1) notice(""); });
      layer.on("tileerror", () => {
        if (layer !== active) return;
        state.tileErrors += 1;
        if (loaded === 0 && state.tileErrors >= 3) failover("Map tiles didn't load.");
        else if (loaded > 0 && state.tileErrors === 6) notice("Some map tiles couldn't load. Check your connection, or switch basemap with the layers button.");
      });
    });
    // Silent failures (requests that hang) never raise tileerror, so also watch the clock.
    let checks = 0;
    const watch = setInterval(() => {
      checks += 1;
      if (loaded > 0 || checks > chain.length + 1) { clearInterval(watch); return; }
      failover("Map tiles are taking too long.");
    }, 7000);
    // Gray-map classic: the map was created before its box had a final size.
    map.whenReady(() => { [0, 250, 800].forEach((ms) => setTimeout(() => { map.invalidateSize(); if (!state.userMoved) fit(); }, ms)); });
    window.addEventListener("load", () => map.invalidateSize());

    L.control.scale({ imperial: false, position: "bottomright" }).addTo(map);

    // Quick actions (top right)
    makeControl("topright", () => el("div", { class: "map-actions" },
      el("button", { type: "button", class: "map-btn", title: "Recenter on Cagayan de Oro", "aria-label": "Recenter map on Cagayan de Oro", on: { click: recenter } }, "◎ ", el("span", { text: "CDO" })),
      el("button", { type: "button", class: "map-btn", id: "mapFitBtn", title: "Fit both locations", "aria-label": "Zoom to show origin and destination", on: { click: fit } }, "⤢ ", el("span", { text: "Fit trip" })),
    )).addTo(map);

    // Legend (bottom left)
    makeControl("bottomleft", () => {
      const open = false; // collapsed by default so it never hides the route
      return el("details", { class: "map-legend", open },
        el("summary", { text: "Legend" }),
        el("ul", {},
          el("li", {}, el("i", { class: "lg lg-origin", text: "A" }), "Starting point"),
          el("li", {}, el("i", { class: "lg lg-dest", text: "B" }), "Destination"),
          el("li", {}, el("i", { class: "lg lg-road" }), "Road path (driving, via OpenStreetMap)"),
          el("li", {}, el("i", { class: "lg lg-line" }), "Straight link (shown if road path is unavailable)")));
    }).addTo(map);

    // Notice strip (tile errors etc.)
    state.noticeEl = el("div", { class: "map-notice", role: "status", hidden: true });
    container.appendChild(state.noticeEl);

    // Re-measure, and re-fit the trip, whenever the map box changes size (unless the person has already panned it).
    map.on("dragstart", () => { state.userMoved = true; });
    const onResize = () => { map.invalidateSize(); if (!state.userMoved) fit(); };
    if (window.ResizeObserver) new ResizeObserver(onResize).observe(container);
    else window.addEventListener("resize", onResize);
    return true;
  }

  function notice(text) {
    if (!state.noticeEl) return;
    state.noticeEl.textContent = text;
    state.noticeEl.hidden = !text;
  }

  function popupNode(place, role) {
    return el("div", { class: "map-popup" },
      el("small", { text: role }),
      el("strong", { text: place.name }),
      place.address ? el("p", { text: place.address }) : null);
  }

  /** kind: "origin" | "destination"; place: {name,address,lat,lng,accuracy?} or null to remove. */
  function setPoint(kind, place, opts) {
    if (!state.map) return;
    if (!(opts && opts.quiet)) { clearRoute(); state.userMoved = false; }
    const existing = state.markers[kind];
    if (existing) { existing.remove(); delete state.markers[kind]; }
    if (kind === "origin" && state.circle) { state.circle.remove(); state.circle = null; }
    if (place) {
      const isOrigin = kind === "origin";
      const role = isOrigin ? "Starting point" : "Destination";
      const marker = L.marker([place.lat, place.lng], {
        icon: pinIcon(isOrigin ? "origin" : "dest", isOrigin ? "A" : "B"),
        title: `${role}: ${place.name}`,
        alt: `${role}: ${place.name}`,
        keyboard: true,
        riseOnHover: true,
      }).addTo(state.map);
      marker.bindPopup(popupNode(place, role));
      state.markers[kind] = marker;
      if (isOrigin && place.accuracy && place.accuracy < 5000) {
        state.circle = L.circle([place.lat, place.lng], { radius: place.accuracy, color: "#0e7890", weight: 1, fillOpacity: 0.08, interactive: false }).addTo(state.map);
      }
    }
    if (!(opts && opts.quiet)) refresh();
  }

  function refresh() {
    const map = state.map;
    if (!map) return;
    if (state.line) { state.line.remove(); state.line = null; }
    const o = state.markers.origin, d = state.markers.destination;
    const animate = !prefersReducedMotion();
    if (o && d) {
      if (state.road) { fit(); return; } // a road path is already shown
      state.line = L.polyline([o.getLatLng(), d.getLatLng()], { color: "#0e7890", weight: 3, opacity: 0.85, dashArray: "6 9", interactive: true })
        .bindTooltip("Straight-line link only — not a transit route", { sticky: true })
        .addTo(map);
      fit();
    } else if (o || d) {
      map.setView((o || d).getLatLng(), Math.max(map.getZoom(), 15), { animate });
    } else {
      recenter();
    }
  }

  function fit() {
    const map = state.map;
    if (!map) return;
    if (state.road && state.roadBounds) { map.fitBounds(state.roadBounds, { padding: [70, 70], maxZoom: 16, animate: !prefersReducedMotion() }); return; }
    const o = state.markers.origin, d = state.markers.destination;
    const animate = !prefersReducedMotion();
    if (o && d) map.fitBounds(L.latLngBounds([o.getLatLng(), d.getLatLng()]), { padding: [70, 70], maxZoom: 16, animate });
    else if (o || d) map.setView((o || d).getLatLng(), 15, { animate });
    else recenter();
  }

  function recenter() {
    if (!state.map) return;
    state.map.setView([SS.CDO.center.lat, SS.CDO.center.lng], SS.CDO.zoom, { animate: !prefersReducedMotion() });
  }

  function stopAnim() { if (state.anim) { cancelAnimationFrame(state.anim.raf); if (state.anim.dot) state.anim.dot.remove(); state.anim = null; } }

  function clearRoute() {
    stopAnim();
    if (state.road) { state.road.remove(); state.road = null; }
    if (state.casing) { state.casing.remove(); state.casing = null; }
    state.roadKey = null;
    state.roadBounds = null;
  }

  /** Draw a road-following path (array of [lat,lng]). The line draws itself, then a small dot travels along it.
   *  Same key twice in a row is a no-op (e.g. when only the passenger category changes). */
  function setRoute(coords, key) {
    const map = state.map;
    if (!map || !Array.isArray(coords) || coords.length < 2) return false;
    if (key && key === state.roadKey && state.road) return true;
    clearRoute();
    state.userMoved = false;
    if (state.line) { state.line.remove(); state.line = null; }
    state.roadKey = key || null;
    state.roadBounds = L.latLngBounds(coords); // full path, because the line is drawn progressively
    const reduce = prefersReducedMotion();
    state.casing = L.polyline(reduce ? coords : [coords[0]], { color: "#ffffff", weight: 9, opacity: 0.95, lineCap: "round", lineJoin: "round", interactive: false }).addTo(map);
    state.road = L.polyline(reduce ? coords : [coords[0]], { color: "#0e7890", weight: 5, opacity: 0.95, lineCap: "round", lineJoin: "round" })
      .bindTooltip("Road path (driving) — jeepneys, buses and motorelas may use different streets", { sticky: true }).addTo(map);
    // markers stay above the path
    Object.values(state.markers).forEach((m) => m.setZIndexOffset(1000));
    map.fitBounds(L.latLngBounds(coords), { padding: [70, 70], maxZoom: 16, animate: !reduce });
    if (reduce) return true;

    const anim = (state.anim = { raf: 0, dot: null });
    const total = coords.length, DRAW_MS = Math.min(1400, 600 + total * 1.2), t0 = performance.now();
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    const frame = (now) => {
      if (state.anim !== anim) return;
      const t = Math.min(1, (now - t0) / DRAW_MS), n = Math.max(2, Math.floor(ease(t) * total));
      const part = coords.slice(0, n);
      state.road.setLatLngs(part); state.casing.setLatLngs(part);
      if (t < 1) { anim.raf = requestAnimationFrame(frame); return; }
      // traveller dot loops along the finished path
      anim.dot = L.circleMarker(coords[0], { radius: 6, color: "#fff", weight: 3, fillColor: "#daa520", fillOpacity: 1, interactive: false }).addTo(map);
      const LOOP_MS = 6000, t1 = performance.now();
      const run = (tt) => {
        if (state.anim !== anim) return;
        const p = ((tt - t1) % LOOP_MS) / LOOP_MS;
        anim.dot.setLatLng(coords[Math.min(total - 1, Math.floor(p * total))]);
        anim.raf = requestAnimationFrame(run);
      };
      anim.raf = requestAnimationFrame(run);
    };
    anim.raf = requestAnimationFrame(frame);
    return true;
  }

  function invalidate() { if (state.map) state.map.invalidateSize(); }

  SS.Map = { init, setPoint, setRoute, clearRoute, fit, recenter, invalidate, isAvailable: () => !!state.map, _state: state };
})();
