/* SakaySense — application entry point.
 * Wires the modules in /js together. Everything is initialised exactly once (guarded) so
 * event listeners can never be registered twice.
 */
(function () {
  "use strict";
  const SS = window.SakaySense;
  const { $, el, toast, formatKm } = SS.util;
  if (SS.__started) return;
  SS.__started = true;

  const state = { origin: null, destination: null, category: "regular", planned: null };
  let originField, destField;

  /* ---------- small UI helpers ---------- */
  function updateHero() {
    $("heroFrom").textContent = state.origin ? state.origin.name : "Choose your location";
    $("heroTo").textContent = state.destination ? state.destination.name : "Where to?";
  }

  function showHint() {
    $("routeResults").replaceChildren(el("span", { class: "result-hint" }, "Popular destinations: ",
      ...[["sm-cdo", "SM Uptown"], ["sm-downtown", "SM Downtown"], ["agora-terminal", "Agora"], ["ustp", "USTP"]].map(([id, name]) =>
        el("button", { type: "button", dataset: { place: id }, text: name }))));
    state.planned = null;
    SS.Dashboard.compare(null);
    roadSeq += 1; handlers.road = null; // cancel any road lookup still in flight
    SS.Map.clearRoute();
    SS.Fare.setTrip(null);
  }

  function describeMap() {
    const o = state.origin, d = state.destination;
    $("mapSummary").textContent = o && d
      ? `Map showing ${o.name} (A) and ${d.name} (B), about ${formatKm(SS.util.haversineKm(o, d))} apart in a straight line.`
      : o ? `Map centred on ${o.name} (A).` : d ? `Map centred on ${d.name} (B).` : "Map of Cagayan de Oro. Choose a starting point and a destination to see them here.";
  }

  /* Handlers shared by every render of the result cards. `road` / `roadStatus` are updated as the road path loads. */
  const handlers = {
    road: null, roadStatus: "idle",
    saveTrip() {
      const res = SS.Saved.toggleSaved(state.origin, state.destination);
      SS.Saved.render();
      toast({ saved: "Trip saved on this device.", removed: "Saved trip removed.", full: "Saved trips are full (20). Remove one first.", invalid: "This trip can't be saved (e.g. 'My current location')." }[res]);
    },
    async shareTrip() {
      const res = await SS.Share.share(state.origin, state.destination);
      const msg = { shared: "Trip shared.", copied: "Trip link copied. Paste it anywhere to share.", invalid: "This trip can't be shared (e.g. 'My current location').", failed: "Couldn't copy the link. Try again or copy the address bar." }[res];
      if (msg) toast(msg);
    },
    reportIncorrect({ origin, dest, label }) {
      SS.Reports.prefill({ location: `${origin.name} → ${dest.name}`, issue: "Incorrect route or fare info", details: `About: ${label}. ` });
    },
    useDistance(p) {
      SS.Fare.setDistance(p.roadKm);
      $("fares").scrollIntoView({ behavior: SS.util.prefersReducedMotion() ? "auto" : "smooth" });
      toast("Distance set from your planned trip.");
    },
  };

  let roadSeq = 0;

  function renderResults() {
    const planned = SS.Routes.render($("routeResults"), state.origin, state.destination, state.category, handlers);
    state.planned = planned;
    SS.Dashboard.compare(planned);
    if (!planned.tooClose) SS.Fare.setTrip({ km: planned.roadKm, from: state.origin.name, to: state.destination.name });
    else SS.Fare.setTrip(null);
    return planned;
  }

  /* Fetch the road-following path; fall back to the straight link (already on the map) if it fails. */
  async function loadRoad(token) {
    const o = state.origin, d = state.destination;
    const hit = SS.Roads.cached(o, d);
    if (!hit) { handlers.roadStatus = "loading"; $("mapSummary").textContent = "Finding the road path…"; renderResults(); }
    try {
      const road = hit || await SS.Roads.route(o, d);
      if (token !== roadSeq) return; // a newer search replaced this one
      handlers.road = road; handlers.roadStatus = "ready";
      SS.Map.setRoute(road.coords, SS.Roads.keyOf(o, d));
      renderResults();
      $("mapSummary").textContent = `Road path from ${o.name} (A) to ${d.name} (B): about ${formatKm(road.km)} by road.`;
    } catch (err) {
      if (token !== roadSeq) return;
      handlers.road = null; handlers.roadStatus = "failed";
      renderResults();
      $("mapSummary").textContent = `Road path unavailable${err && err.message ? " (" + err.message + ")" : ""}. Showing a straight link instead.`;
    }
  }

  function findRoutes() {
    if (!state.origin || !state.destination) {
      if (!state.origin) originField.showError("Choose a starting point from the suggestions.");
      if (!state.destination) destField.showError("Choose a destination from the suggestions.");
      toast("Please choose both locations.");
      return;
    }
    const token = ++roadSeq;
    handlers.road = SS.Roads.cached(state.origin, state.destination);
    handlers.roadStatus = handlers.road ? "ready" : "idle";
    const planned = renderResults();
    if (SS.Saved.addRecent(state.origin, state.destination)) SS.Saved.render();
    if (!planned.tooClose) loadRoad(token);
    else SS.Map.clearRoute();
  }

  /* Load a recent/saved trip into both fields, then plan it. */
  function loadTrip(trip) {
    originField.setPlace(trip.origin, true);
    destField.setPlace(trip.destination, true);
    state.origin = trip.origin; state.destination = trip.destination;
    SS.Map.setPoint("origin", trip.origin);
    SS.Map.setPoint("destination", trip.destination);
    updateHero(); describeMap(); findRoutes();
  }

  function onPlaceChange(kind, place) {
    state[kind] = place;
    SS.Map.setPoint(kind, place);
    updateHero();
    describeMap();
    if (state.origin && state.destination) findRoutes();
    else showHint();
  }

  /* ---------- geolocation (only after the user presses the button AND grants permission) ---------- */
  function useMyLocation() {
    const btn = $("useLocation");
    if (!("geolocation" in navigator)) { originField.showError("Your browser doesn't support location sharing."); return; }
    btn.disabled = true;
    btn.classList.add("is-busy");
    originField.showError("");
    $("originStatus").textContent = "Waiting for your browser's location permission…";
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        btn.disabled = false; btn.classList.remove("is-busy");
        const { latitude: lat, longitude: lng, accuracy } = pos.coords;
        const place = { name: "My current location", address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, lat, lng, accuracy, id: "geolocation" };
        originField.setPlace(place);
        // Optional nicety: look up a street address. If it fails we simply keep the coordinates.
        SS.Geocoder.reverse(lat, lng).then((found) => {
          if (!found || !state.origin || state.origin.id !== "geolocation") return;
          state.origin.address = found.name && found.address ? `${found.name}, ${found.address}` : (found.address || found.name);
          SS.Map.setPoint("origin", state.origin, { quiet: true }); // refresh popup text without moving the map
        }).catch(() => {});
      },
      (err) => {
        btn.disabled = false; btn.classList.remove("is-busy");
        const messages = {
          1: "Location permission was denied. You can still type your starting point, or allow location access in your browser's site settings.",
          2: "Your location couldn't be determined. Please type your starting point instead.",
          3: "Finding your location took too long. Please try again or type your starting point.",
        };
        let msg = messages[err.code] || "Couldn't get your location.";
        if (!window.isSecureContext) msg += " (Location sharing only works on https:// or http://localhost.)";
        originField.showError(msg);
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 });
  }

  /* ---------- init ---------- */
  function initPlanner() {
    const outside = $("searchOutside");
    const getOutside = () => outside.checked;

    originField = SS.LocationField.create({
      input: $("originInput"), list: $("originList"), clearBtn: $("originClear"), status: $("originStatus"),
      getOutside, label: "Starting point", onChange: (p) => onPlaceChange("origin", p),
    });
    destField = SS.LocationField.create({
      input: $("destinationInput"), list: $("destinationList"), clearBtn: $("destinationClear"), status: $("destinationStatus"),
      getOutside, label: "Destination", onChange: (p) => onPlaceChange("destination", p),
    });

    outside.addEventListener("change", () => { originField.refresh(); destField.refresh(); });

    $("swapRoute").addEventListener("click", () => {
      const o = state.origin, d = state.destination;
      const oText = $("originInput").value, dText = $("destinationInput").value;
      // Swap selected places silently, then update map/results once.
      originField.setPlace(d, true);
      destField.setPlace(o, true);
      // Keep any unselected typed text swapped too.
      if (!d && dText) { $("originInput").value = dText; $("originClear").hidden = false; }
      if (!o && oText) { $("destinationInput").value = oText; $("destinationClear").hidden = false; }
      state.origin = d; state.destination = o;
      SS.Map.setPoint("origin", d);
      SS.Map.setPoint("destination", o);
      updateHero(); describeMap();
      if (state.origin && state.destination) findRoutes(); else showHint();
    });

    $("useLocation").addEventListener("click", useMyLocation);
    $("routeForm").addEventListener("submit", (e) => { e.preventDefault(); findRoutes(); });

    // Passenger category shared with the fare estimator
    $("passengerCategory").addEventListener("change", (e) => {
      state.category = e.target.value;
      SS.Fare.setCategory(state.category);
      if (state.origin && state.destination) findRoutes();
    });

    // Delegated: popular-destination chips (re-created whenever the hint is shown)
    $("routeResults").addEventListener("click", (e) => {
      const chip = e.target.closest("[data-place]");
      if (chip) destField.chooseSuggestionById(chip.dataset.place);
    });
  }

  /* Gentle reveal-on-scroll and a header that gains a shadow once the page scrolls. Skipped for reduced motion. */
  function initMotion() {
    const header = document.querySelector(".topbar");
    const onScroll = () => header && header.classList.toggle("is-scrolled", window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    if (SS.util.prefersReducedMotion() || !("IntersectionObserver" in window)) return;
    const targets = document.querySelectorAll(".section-head, .transport-card, .fare-copy, .fare-calculator, .report-list, .report-form, .closing-cta, .planner-panel, .map-panel");
    document.documentElement.classList.add("js-reveal");
    const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    targets.forEach((t, i) => { t.classList.add("reveal"); t.style.setProperty("--d", `${(i % 3) * 90}ms`); io.observe(t); });
  }

  /* Light / dark theme. The early script in <head> sets the first value; this wires the toggle. */
  function initTheme() {
    const btn = $("themeToggle"), meta = document.querySelector('meta[name="theme-color"]');
    const apply = (t) => {
      document.documentElement.dataset.theme = t;
      btn.setAttribute("aria-pressed", String(t === "dark"));
      btn.setAttribute("aria-label", t === "dark" ? "Switch to light mode" : "Switch to dark mode");
      btn.firstElementChild.textContent = t === "dark" ? "☀" : "☾";
      if (meta) meta.setAttribute("content", t === "dark" ? "#050d18" : "#081b33");
    };
    apply(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    btn.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      apply(next);
      SS.util.storageSet("sakaysense-theme", next);
    });
  }

  /* Highlight the section in view on the mobile bottom bar. */
  function initBottomNav() {
    const links = [...document.querySelectorAll("#bottomNav a")];
    if (!links.length || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      links.forEach((a) => a.classList.toggle("is-active", a.dataset.sec === e.target.id));
    }), { rootMargin: "-40% 0px -50% 0px" });
    links.forEach((a) => { const sec = document.getElementById(a.dataset.sec); if (sec) io.observe(sec); });
  }

  function initChrome() {
    initTheme();
    initBottomNav();
    if (SS.util.prefersReducedMotion()) { const dot = document.querySelector(".hero-dot"); if (dot) dot.remove(); }
    initMotion();
    $("year").textContent = new Date().getFullYear();
    const toggle = $("menuToggle"), nav = $("mobileNav");
    const setMenu = (open) => { nav.hidden = !open; toggle.setAttribute("aria-expanded", String(open)); toggle.textContent = open ? "✕" : "☰"; };
    toggle.addEventListener("click", () => setMenu(nav.hidden));
    nav.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !nav.hidden) { setMenu(false); toggle.focus(); } });
    $("planTripBtn").addEventListener("click", () => $("route-search").scrollIntoView({ behavior: SS.util.prefersReducedMotion() ? "auto" : "smooth" }));
  }

  /* Installable app + offline shell (only on https:// or localhost). */
  function initInstall() {
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
    const btn = $("installBtn");
    let deferred = null;
    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; if (btn) btn.hidden = false; });
    if (btn) btn.addEventListener("click", async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; btn.hidden = true; });
    window.addEventListener("appinstalled", () => { if (btn) btn.hidden = true; });
  }

  function start() {
    initChrome();
    SS.Map.init($("map"));
    SS.Fare.init({
      onCategoryChange(value) {
        state.category = value;
        $("passengerCategory").value = value;
        if (state.origin && state.destination) findRoutes();
      },
    });
    SS.Reports.getTripPlace = (which) => (which === "origin" ? state.origin : state.destination);
    SS.Reports.init();
    initPlanner();
    SS.Saved.init({ onPick: loadTrip });
    describeMap();
    showHint();
    const shared = SS.Share.decode(location.hash);
    if (shared) { loadTrip(shared); $("route-search").scrollIntoView({ behavior: "auto" }); toast("Opened a shared trip."); }
    SS.Prefs.init({ getDestination: () => state.destination, pick: (p) => destField.setPlace(p) });
    SS.Dashboard.init({ onPick: loadTrip });
    initInstall();
    SS.__app = { state, findRoutes }; // handy for debugging in the console
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
