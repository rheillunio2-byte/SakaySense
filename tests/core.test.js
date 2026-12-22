// Run with: node --test   (no dependencies; Node 18+)
const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");

global.window = global;
global.localStorage = (() => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), clear: () => m.clear() }; })();
["utils", "data", "fare-rules", "routes-data", "roads", "fare", "guide", "routes", "saved", "share", "reports", "prefs", "dashboard", "enhance"].forEach((f) => require(path.join("..", "SakaySense", "js", f + ".js")));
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

test("roads: parses an OSRM response into [lat,lng] coords with km and minutes", () => {
  const r = SS.Roads.parse({ code: "Ok", routes: [{ distance: 5230, duration: 780, geometry: { coordinates: [[124.64, 8.48], [124.65, 8.49]] } }] });
  assert.deepStrictEqual(r.coords, [[8.48, 124.64], [8.49, 124.65]]);
  assert.ok(Math.abs(r.km - 5.23) < 1e-9);
  assert.strictEqual(r.minutes, 13);
});
test("roads: rejects bad or empty responses", () => {
  assert.strictEqual(SS.Roads.parse(null), null);
  assert.strictEqual(SS.Roads.parse({ code: "NoRoute", routes: [] }), null);
  assert.strictEqual(SS.Roads.parse({ code: "Ok", routes: [{ distance: 1, geometry: { coordinates: [[1, 2]] } }] }), null);
  assert.strictEqual(SS.Roads.parse({ code: "Ok", routes: [{ distance: 1, geometry: { coordinates: [[1, "x"], [2, 3]] } }] }), null);
});
test("routes: a real road distance replaces the straight-line estimate", () => {
  const o = { lat: 8.4778, lng: 124.6459 }, d = { lat: 8.4562, lng: 124.6307 };
  const est = SS.Routes.plan(o, d, "regular"), real = SS.Routes.plan(o, d, "regular", { roadKm: 6.5 });
  assert.strictEqual(est.roadSource, "estimate");
  assert.strictEqual(real.roadSource, "osrm");
  assert.strictEqual(real.roadKm, 6.5);
});

test("share: a trip survives encode → decode", () => {
  const o = { name: "Cogon Market", lat: 8.4778, lng: 124.6459 }, d = { name: "SM City CDO", lat: 8.4562, lng: 124.6307 };
  const t = SS.Share.decode("#" + SS.Share.encode(o, d));
  assert.strictEqual(t.origin.name, "Cogon Market");
  assert.ok(Math.abs(t.destination.lat - 8.4562) < 1e-6);
});
test("share: bad, tampered or private links are rejected", () => {
  assert.strictEqual(SS.Share.decode("#explore"), null);
  assert.strictEqual(SS.Share.decode("#trip=%7Bnot-json"), null);
  assert.strictEqual(SS.Share.decode("#trip=" + encodeURIComponent(JSON.stringify({ o: ["A", "x", 1], d: ["B", 1, 2] }))), null);
  assert.strictEqual(SS.Share.encode({ name: "My current location", id: "geolocation", lat: 8.4, lng: 124.6 }, { name: "B", lat: 8.5, lng: 124.7 }), null);
});
test("guide: gives steps for a normal trip and none for a very short one", () => {
  const o = { name: "A", lat: 8.4778, lng: 124.6459 }, d = { name: "B", lat: 8.4562, lng: 124.6307 };
  const steps = SS.Guide.steps(SS.Routes.plan(o, d, "student"), "jeepney", "student", o, d);
  assert.ok(steps.length >= 5);
  assert.ok(steps.some((x) => /Para po/.test(x.text)));
  assert.deepStrictEqual(SS.Guide.steps(SS.Routes.plan(o, { name: "C", lat: 8.47781, lng: 124.64591 }, "regular"), "jeepney", "regular", o, d), []);
});

test("places: SM malls use bundled verified coordinates inside Cagayan de Oro", () => {
  const byId = (id) => SS.PLACE_SUGGESTIONS.find((p) => p.id === id);
  for (const id of ["sm-cdo", "sm-downtown"]) {
    const p = byId(id);
    assert.ok(Number.isFinite(p.lat) && Number.isFinite(p.lng), id + " has coordinates");
    assert.ok(p.lat > 8.3 && p.lat < 8.7 && p.lng > 124.4 && p.lng < 124.9, id + " is in CDO");
    assert.ok(/^https:\/\//.test(p.source), id + " cites a source");
  }
  assert.ok(byId("sm-cdo").aliases.includes("sm city cagayan de oro"), "old mall name still finds it");
  assert.notStrictEqual(byId("sm-cdo").lng, byId("sm-downtown").lng);
});
test("places: Agora tries several names, then an approximate fallback", () => {
  const a = SS.PLACE_SUGGESTIONS.find((p) => p.id === "agora-terminal");
  assert.ok(a.queries.length >= 3);
  assert.ok(a.fallback && /Approximate/i.test(a.fallback.address));
});

test("favorites: add, reject duplicates and bad places, remove, clear", () => {
  global.localStorage.clear();
  global.localStorage.removeItem = (k) => global.localStorage.setItem(k, "null");
  const p = { name: "USTP", lat: 8.4857, lng: 124.6565 };
  assert.strictEqual(SS.Prefs.add(p), "saved");
  assert.strictEqual(SS.Prefs.add(p), "exists");
  assert.strictEqual(SS.Prefs.add({ name: "bad", lat: 999, lng: 0 }), "invalid");
  assert.strictEqual(SS.Prefs.add({ ...p, id: "geolocation" }), "invalid");
  SS.Prefs.remove(p);
  assert.strictEqual(SS.Prefs.list().length, 0);
  SS.Prefs.add(p);
  SS.Prefs.clearAll();
  assert.strictEqual(SS.Prefs.list().length, 0);
});

test("comparison: cheapest first, matches fare calc, empty when too close", () => {
  const o = { name: "A", lat: 8.4857, lng: 124.6565 }, d = { name: "B", lat: 8.45, lng: 124.62 };
  const list = SS.Dashboard.rows(SS.Routes.plan(o, d, "regular"));
  assert.ok(list.length >= 2);
  list.forEach((r, i) => {
    assert.strictEqual(r.fare, SS.Fare.calc(r.mode, "regular", r.km).total);
    if (i) assert.ok(r.fare >= list[i - 1].fare);
  });
  assert.deepStrictEqual(SS.Dashboard.rows(SS.Routes.plan(o, o, "regular")), []);
});

test("guide search matches every word, ignoring case", () => {
  assert.ok(SS.Enhance.matches("Jeepney fare tips", "FARE jeep"));
  assert.ok(!SS.Enhance.matches("Jeepney fare tips", "taxi"));
  assert.ok(SS.Enhance.matches("anything", "  "));
});
