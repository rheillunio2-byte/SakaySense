/* SakaySense: mode comparison and commuter dashboard, built only from real calculations and stored data. */
(function () {
  "use strict";
  const SS = (window.SakaySense = window.SakaySense || {});
  const { $, el, formatPeso, formatKm } = SS.util;

  /** One row per estimated mode, cheapest first; modes without a fare go last. */
  function rows(planned) {
    if (!planned || planned.tooClose) return [];
    return planned.estimates.map((e) => ({ mode: e.mode, fare: e.fare, minutes: e.minutes, km: planned.roadKm }))
      .sort((a, b) => (a.fare === null ? 1 : b.fare === null ? -1 : a.fare - b.fare));
  }
  const time = (m) => (Array.isArray(m) ? `${m[0]}–${m[1]} min` : m ? String(m) : "Unknown");

  function compare(planned) {
    const list = rows(planned);
    $("compare").hidden = !list.length;
    $("compareBody").replaceChildren(...list.map((r) => el("tr", {},
      el("th", { scope: "row", text: SS.FARE_MODEL.modes[r.mode].label }),
      el("td", { text: r.fare === null ? "Ask operator" : formatPeso(r.fare) }),
      el("td", { text: time(r.minutes) }),
      el("td", { text: "≈ " + formatKm(r.km) }))));
  }

  function init({ onPick }) {
    const render = () => {
      const { saved, recent } = SS.Saved.list(), places = SS.Prefs.list().length;
      const trips = saved.length ? saved : recent;
      $("dashSummary").textContent = trips.length || places
        ? `Saved trips: ${saved.length}. Recent searches: ${recent.length}. Favorite places: ${places}.`
        : "Nothing here yet. Plan a trip and save it to see it here.";
      $("dashTrips").replaceChildren(...trips.slice(0, 5).map((t) => {
        const category = $("passengerCategory").value;
        const planned = SS.Routes.plan(t.origin, t.destination, category);
        const jeep = rows(planned).find((r) => r.mode === "jeepney");
        const cost = jeep && jeep.fare !== null ? ` (sample jeepney round trip ≈ ${formatPeso(jeep.fare * 2)})` : "";
        return el("li", {}, el("button", { type: "button", class: "trip-chip", on: { click: () => onPick(t) } }, `${t.origin.name} → ${t.destination.name}${cost}`));
      }));
    };
    const net = () => { $("offlineNote").hidden = navigator.onLine !== false; };
    document.addEventListener("ss:data", render);
    $("passengerCategory").addEventListener("change", render);
    window.addEventListener("online", net);
    window.addEventListener("offline", net);
    render(); net();
  }
  SS.Dashboard = { init, compare, rows };
})();
