// Run with: node --test   (no dependencies; Node 18+)
const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");

global.window = global;
global.localStorage = (() => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), clear: () => m.clear() }; })();
["utils", "data", "fare-rules", "routes-data", "fare", "routes", "saved", "reports"].forEach((f) => require(path.join("..", "SakaySense", "js", f + ".js")));
const SS = window.SakaySense;

test("fare: base fare covers first baseKm", () => {
  const r = SS.Fare.calc("jeepney", "regular", 4);
  assert.strictEqual(r.total, SS.FARE_MODEL.modes.jeepney.base);
});
test("fare: extra km and 20% discount are applied", () => {
  const m = SS.FARE_MODEL.modes.bus;
  const reg = SS.Fare.calc("bus", "regular", 10);
  assert.strictEqual(reg.total, m.base + 6 * m.perKm);
  const stu = SS.Fare.calc("bus", "student", 10);
  assert.ok(Math.abs(stu.total - reg.total * (1 - SS.FARE_MODEL.discountRate)) < 1e-9);
});
test("fare: invalid input returns null", () => {
  assert.strictEqual(SS.Fare.calc("tricycle", "regular", 5), null);
  assert.strictEqual(SS.Fare.calc("jeepney", "regular", -1), null);
  assert.strictEqual(SS.Fare.calc("jeepney", "regular", NaN), null);
});
test("fare rules are flagged sample until verified", () => {
  assert.strictEqual(SS.FARE_MODEL.meta.status, "sample");
  assert.ok(SS.fareAssumptions().some((t) => /SAMPLE/.test(t)));
});
test("routes: no verified routes are shipped; estimates only", () => {
  assert.strictEqual(SS.ROUTES.length, 0);
  const p = SS.Routes.plan({ lat: 8.4822, lng: 124.6472 }, { lat: 8.4560, lng: 124.6300 }, "regular");
  assert.strictEqual(p.verified.length, 0);
  assert.strictEqual(p.estimates.length, 3);
});
test("routes: very close places suggest walking", () => {
  assert.ok(SS.Routes.plan({ lat: 8.4822, lng: 124.6472 }, { lat: 8.4823, lng: 124.6473 }, "regular").tooClose);
});
test("routes: a verified route matches in order and respects direction", () => {
  const a = { lat: 8.48, lng: 124.64 }, b = { lat: 8.49, lng: 124.65 }, c = { lat: 8.50, lng: 124.66 };
  SS.ROUTES.push({ id: "t", mode: "jeepney", bidirectional: false, matchRadiusM: 200, stops: [{ name: "A", ...a }, { name: "B", ...b }, { name: "C", ...c }] });
  assert.strictEqual(SS.Routes.matchVerified(a, c).length, 1);
  assert.deepStrictEqual(SS.Routes.matchVerified(a, c)[0].between, ["B"]);
  assert.strictEqual(SS.Routes.matchVerified(c, a).length, 0);
  SS.ROUTES.length = 0;
});
test("saved: recents dedupe, cap at 5, and skip current-location", () => {
  const P = (n, i) => ({ name: n, address: "", lat: 8.4 + i / 100, lng: 124.6 + i / 100 });
  for (let i = 0; i < 8; i++) SS.Saved.addRecent(P("O" + i, i), P("D" + i, i + 20));
  SS.Saved.addRecent(P("O7", 7), P("D7", 27));
  assert.strictEqual(JSON.parse(localStorage.getItem("sakaysense-recent")).length, 5);
  assert.strictEqual(SS.Saved.addRecent({ name: "My current location", id: "geolocation", lat: 8.4, lng: 124.6 }, P("X", 1)), false);
});
test("saved: toggling a trip saves then removes it; bad data is rejected", () => {
  const o = { name: "A", lat: 8.41, lng: 124.61 }, d = { name: "B", lat: 8.42, lng: 124.62 };
  assert.strictEqual(SS.Saved.toggleSaved(o, d), "saved");
  assert.ok(SS.Saved.isSaved(o, d));
  assert.strictEqual(SS.Saved.toggleSaved(o, d), "removed");
  assert.strictEqual(SS.Saved.toggleSaved({ name: "", lat: 1, lng: 1 }, d), "invalid");
});
test("reports: validation rules", () => {
  const V = SS.Reports.validate, now = 1e12;
  const ok = { location: "Divisoria", transport: "Jeepney", issue: "Traffic delay", details: "" };
  assert.strictEqual(V(ok, [], now), "");
  assert.match(V({ ...ok, location: "" }, [], now), /enter/);
  assert.match(V({ ...ok, location: "ab" }, [], now), /at least/);
  assert.match(V({ ...ok, details: "x".repeat(501) }, [], now), /500/);
  assert.match(V(ok, [{ ...ok, createdAt: now - 1000 }], now), /already/);
  const many = Array.from({ length: 5 }, (_, i) => ({ location: "L" + i, transport: "t", issue: "i", createdAt: now - 1000 * i }));
  assert.match(V(ok, many, now), /5 reports/);
});
