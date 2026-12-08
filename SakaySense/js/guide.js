/* SakaySense — plain-language commuter instructions for a planned trip.
 * Built only from numbers the app already has (distance, estimated fare/time) plus general commuting etiquette.
 * It never names a specific route, stop or schedule — no verified route data exists yet. */
(function () {
  "use strict";
  const SS = (window.SakaySense = window.SakaySense || {});
  const { el, formatKm, formatPeso } = SS.util;

  function steps(p, mode, category, origin, dest) {
    if (!p || p.tooClose) return [];
    const est = p.estimates.find((e) => e.mode === mode) || p.estimates[0];
    if (!est) return [];
    const info = SS.TRAVEL_MODEL.modes[est.mode];
    const sample = SS.FARE_MODEL.meta.status !== "official";
    const fare = est.fare === null ? "Ask the driver for the fare (this distance is beyond the sample model)." : `About ${formatPeso(est.fare)} for a ${SS.FARE_MODEL.categories[category]} passenger${sample ? " (sample rate)" : ""}.`;
    const out = [
      { title: "Go to the road", text: `Walk to the nearest main road or terminal around ${origin.name}, and look for a ${info.label.split(" ")[0].toLowerCase()} heading toward ${dest.name}.` },
      { title: "Check before you board", text: "Read the signboard and ask the driver or conductor if they pass your destination. SakaySense has no verified route list yet, so always confirm." },
      { title: "Pay your fare", text: `${fare} Pass your payment forward and say “Bayad po.” Carry coins and small bills, and bring a valid ID if you claim a student or senior discount.` },
      { title: "Get off safely", text: `Your trip is about ${formatKm(p.roadKm)} by road, roughly ${est.minutes[0]}–${est.minutes[1]} min on assumed speeds (waiting not included). Say “Para po” a little before ${dest.name} and wait for the vehicle to stop.` },
    ];
    out.push({ title: "If it doesn't reach your stop", text: "Ask where to transfer. Each ride is charged separately, so your total fare may be higher than one estimate." });
    est.notes.forEach((n) => out.push({ title: "Heads-up", text: n }));
    return out;
  }

  function render(p, mode, category, origin, dest) {
    const list = steps(p, mode, category, origin, dest);
    if (!list.length) return null;
    return el("details", { class: "guide", open: true },
      el("summary", {}, "How to make this trip"),
      el("ol", {}, list.map((s) => el("li", {}, el("strong", { text: s.title }), el("span", { text: s.text })))),
      el("p", { class: "guide-note", text: "General commuter guidance, not official instructions." }));
  }

  SS.Guide = { steps, render };
})();
