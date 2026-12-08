/* SakaySense — FARE RULES (the only file you need to edit when fares change).
 *
 * STATUS: SAMPLE RATES. These are the original prototype's illustrative numbers.
 * They are NOT an official LTFRB / Cagayan de Oro City fare matrix.
 *
 * Formula (applied per mode):
 *     subtotal = base + max(0, km − baseKm) × perKm
 *     total    = subtotal × (1 − discountRate)   // discountRate applies to Student / Senior only
 *
 * To update when official fares change:
 *   1. Change base / perKm per mode, baseKm, or discountRate below (PHP, kilometres).
 *   2. Set meta.status to "official", fill meta.source (document + issuing office) and meta.lastChecked (YYYY-MM-DD).
 *   3. Remove the sample wording in meta.notice. The UI and README text follow these fields.
 */
(function () {
  "use strict";
  const SS = (window.SakaySense = window.SakaySense || {});

  SS.FARE_MODEL = {
    meta: {
      status: "sample", // "sample" | "official"
      source: "Original SakaySense prototype sample rates — not from LTFRB or the City Government",
      lastChecked: null, // e.g. "2026-12-01" once verified
      notice: "Sample rates for illustration. Confirm the actual fare with the driver, operator or LTFRB.",
    },
    baseKm: 4, // kilometres covered by the base fare
    discountRate: 0.2, // Student / Senior Citizen discount (20%)
    modes: {
      jeepney: { label: "Jeepney", base: 13, perKm: 3 },
      bus: { label: "Bus (Orostco / Donsal)", base: 15, perKm: 4 },
      motorela: { label: "Motorela", base: 15, perKm: 4 },
    },
    categories: { regular: "Regular", student: "Student", senior: "Senior Citizen" },
    maxKm: 40, // beyond this the sample model is not applied
  };

  /** Plain-language assumptions shown under every fare estimate. */
  SS.fareAssumptions = function () {
    const m = SS.FARE_MODEL, meta = m.meta;
    return [
      `Rates are ${meta.status === "official" ? "official" : "SAMPLE (unverified)"} — ${meta.source}${meta.lastChecked ? ` (checked ${meta.lastChecked})` : ""}.`,
      `Base fare covers the first ${m.baseKm} km; each extra km is charged per mode.`,
      `Student and Senior Citizen fares get a ${Math.round(m.discountRate * 100)}% discount.`,
      "Distance is an estimate (straight line × 1.3) unless you set it yourself. Not a metered distance.",
      `Estimates stop at ${m.maxKm} km. Amounts are not rounded to the nearest peso coin.`,
    ];
  };
})();
