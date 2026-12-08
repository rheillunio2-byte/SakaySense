/* SakaySense — shareable trip links. A trip is encoded in the URL hash (#trip=...), so a link opens the same
 * origin → destination on any device. Only place names and coordinates are included; "My current location" is never shared.
 * Everything decoded from a link is re-validated before use. */
(function () {
  "use strict";
  const SS = (window.SakaySense = window.SakaySense || {});
  const PREFIX = "trip=";
  const rnd = (n) => Math.round(n * 1e5) / 1e5;

  function encode(origin, dest) {
    const t = SS.Saved._clean({ origin, destination: dest });
    if (!t) return null;
    const pack = (p) => [p.name.slice(0, 60), rnd(p.lat), rnd(p.lng)];
    return PREFIX + encodeURIComponent(JSON.stringify({ o: pack(t.origin), d: pack(t.destination) }));
  }

  /** Returns {origin, destination} or null. Never throws. */
  function decode(hash) {
    try {
      const h = String(hash || "").replace(/^#/, "");
      if (!h.startsWith(PREFIX) || h.length > 2000) return null;
      const data = JSON.parse(decodeURIComponent(h.slice(PREFIX.length)));
      const unpack = (a) => (Array.isArray(a) && typeof a[0] === "string" ? { name: a[0], address: "", lat: a[1], lng: a[2] } : null);
      return SS.Saved._clean({ origin: unpack(data.o), destination: unpack(data.d) });
    } catch (e) { return null; }
  }

  const urlFor = (enc) => `${location.href.split("#")[0]}#${enc}`;

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* fall through */ }
    try {
      const ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  /** Returns "shared" | "copied" | "cancelled" | "invalid" | "failed". */
  async function share(origin, dest) {
    const enc = encode(origin, dest);
    if (!enc) return "invalid";
    const url = urlFor(enc);
    if (navigator.share) {
      try { await navigator.share({ title: "SakaySense trip", text: `${origin.name} → ${dest.name}`, url }); return "shared"; }
      catch (e) { if (e && e.name === "AbortError") return "cancelled"; }
    }
    return (await copyText(url)) ? "copied" : "failed";
  }

  SS.Share = { encode, decode, share };
})();
