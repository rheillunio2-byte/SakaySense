/* SakaySense — recent searches and saved trips (this browser only, via localStorage).
 * Only place name/address/coordinates are stored. "My current location" is never saved (privacy).
 * Stored data is re-validated on every read, so corrupted or hand-edited storage cannot break the UI. */
(function () {
  "use strict";
  const SS = (window.SakaySense = window.SakaySense || {});
  const { $, el, storageGet, storageSet, toast } = SS.util;
  const RECENT = "sakaysense-recent", SAVED = "sakaysense-saved", MAX_RECENT = 5, MAX_SAVED = 20;
  let onPick = null;

  function cleanPlace(p) {
    if (!p || typeof p.name !== "string" || !p.name.trim()) return null;
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng) || Math.abs(p.lat) > 90 || Math.abs(p.lng) > 180) return null;
    if (p.id === "geolocation") return null;
    return { name: p.name.trim().slice(0, 120), address: typeof p.address === "string" ? p.address.slice(0, 200) : "", lat: p.lat, lng: p.lng, suggestionId: typeof p.suggestionId === "string" ? p.suggestionId : undefined };
  }
  function cleanTrip(t) {
    const origin = cleanPlace(t && t.origin), destination = cleanPlace(t && t.destination);
    return origin && destination ? { origin, destination } : null;
  }
  const r4 = (n) => n.toFixed(4);
  const keyOf = (t) => `${r4(t.origin.lat)},${r4(t.origin.lng)}>${r4(t.destination.lat)},${r4(t.destination.lng)}`;
  function read(key) {
    const raw = storageGet(key, []);
    return (Array.isArray(raw) ? raw : []).map(cleanTrip).filter(Boolean);
  }

  function addRecent(origin, destination) {
    const t = cleanTrip({ origin, destination });
    if (!t) return false;
    const list = read(RECENT).filter((x) => keyOf(x) !== keyOf(t));
    list.unshift(t);
    storageSet(RECENT, list.slice(0, MAX_RECENT));
    return true;
  }
  const isSaved = (o, d) => { const t = cleanTrip({ origin: o, destination: d }); return !!t && read(SAVED).some((x) => keyOf(x) === keyOf(t)); };

  /** Toggle; returns "saved" | "removed" | "invalid" | "full". */
  function toggleSaved(origin, destination) {
    const t = cleanTrip({ origin, destination });
    if (!t) return "invalid";
    const list = read(SAVED);
    const i = list.findIndex((x) => keyOf(x) === keyOf(t));
    if (i >= 0) { list.splice(i, 1); storageSet(SAVED, list); return "removed"; }
    if (list.length >= MAX_SAVED) return "full";
    list.unshift(t);
    return storageSet(SAVED, list) ? "saved" : "invalid";
  }

  function chip(trip, kind) {
    const label = `${trip.origin.name} → ${trip.destination.name}`;
    const open = el("button", { type: "button", class: "trip-chip", title: label, on: { click: () => onPick && onPick(trip) } }, label);
    if (kind !== "saved") return el("li", {}, open);
    const remove = el("button", { type: "button", class: "trip-chip-x", "aria-label": `Remove saved trip ${label}`, on: { click: () => { toggleSaved(trip.origin, trip.destination); render(); toast("Saved trip removed."); } } }, "×");
    return el("li", { class: "has-x" }, open, remove);
  }

  function render() {
    const box = $("tripShortcuts");
    if (!box) return;
    const recent = read(RECENT), saved = read(SAVED);
    box.hidden = !recent.length && !saved.length;
    const group = (title, trips, kind, extra) => trips.length ? el("div", { class: "trip-group" },
      el("div", { class: "trip-group-head" }, el("small", { text: title }), extra || null),
      el("ul", {}, trips.map((t) => chip(t, kind)))) : null;
    const clear = el("button", { type: "button", class: "btn-link", on: { click: () => { storageSet(RECENT, []); render(); } } }, "Clear");
    box.replaceChildren(...[group("SAVED TRIPS", saved, "saved"), group("RECENT SEARCHES", recent, "recent", clear)].filter(Boolean));
  }

  function init(opts) { onPick = (opts && opts.onPick) || null; render(); }

  SS.Saved = { init, render, addRecent, toggleSaved, isSaved, _clean: cleanTrip, list: () => ({ saved: read(SAVED), recent: read(RECENT) }) };
})();
