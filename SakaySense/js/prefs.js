/* SakaySense: favorite places and settings, stored in this browser only. */
(function () {
  "use strict";
  const SS = (window.SakaySense = window.SakaySense || {});
  const { $, el, storageGet, storageSet, toast } = SS.util;
  const KEY = "sakaysense-favorites", CAT = "sakaysense-category", MAX = 12;

  const clean = (p) => {
    const t = SS.Saved._clean({ origin: p, destination: p });
    return t && t.destination;
  };
  const same = (a, b) => a.lat.toFixed(4) === b.lat.toFixed(4) && a.lng.toFixed(4) === b.lng.toFixed(4);
  function list() {
    const raw = storageGet(KEY, []);
    return (Array.isArray(raw) ? raw : []).map(clean).filter(Boolean).slice(0, MAX);
  }
  /** Returns "saved" | "exists" | "full" | "invalid" | "failed". */
  function add(place) {
    const p = clean(place), all = list();
    if (!p) return "invalid";
    if (all.some((x) => same(x, p))) return "exists";
    if (all.length >= MAX) return "full";
    return storageSet(KEY, [...all, p]) ? "saved" : "failed";
  }
  const remove = (place) => storageSet(KEY, list().filter((x) => !same(x, place)));
  function clearAll() {
    ["favorites", "category", "saved", "recent", "reports", "maplayer"].forEach((k) => {
      try { localStorage.removeItem("sakaysense-" + k); } catch (e) { /* storage blocked */ }
    });
  }

  function init({ getDestination, pick }) {
    const render = () => $("favoriteList").replaceChildren(...list().map((p) => el("li", { class: "has-x" },
      el("button", { type: "button", class: "trip-chip", on: { click: () => pick(p) } }, p.name),
      el("button", { type: "button", class: "trip-chip-x", "aria-label": `Remove ${p.name}`, on: { click: () => { remove(p); render(); } } }, "×"))));
    $("addFavorite").addEventListener("click", () => {
      const d = getDestination();
      toast(d ? { saved: "Place saved.", exists: "That place is already saved.", full: "You have 12 places. Remove one first.", invalid: "Your current location can't be saved.", failed: "This browser blocked saving." }[add(d)] : "Choose a destination first.");
      render();
    });
    const select = $("defaultCategory"), main = $("passengerCategory");
    select.replaceChildren(...[...main.options].map((o) => el("option", { value: o.value }, o.textContent)));
    const apply = (v) => { main.value = v; main.dispatchEvent(new Event("change")); };
    const stored = storageGet(CAT, null);
    if ([...main.options].some((o) => o.value === stored)) { select.value = stored; apply(stored); }
    select.addEventListener("change", () => { storageSet(CAT, select.value); apply(select.value); });
    $("clearData").addEventListener("click", (e) => {
      const b = e.currentTarget;
      if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Press again to delete places, trips and reports"; return; }
      clearAll();
      location.reload();
    });
    render();
  }
  SS.Prefs = { init, list, add, remove, clearAll };
})();
