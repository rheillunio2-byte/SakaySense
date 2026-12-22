/* SakaySense: guide search and "new version ready" notice. */
(function () {
  "use strict";
  const SS = (window.SakaySense = window.SakaySense || {});
  const { el } = SS.util;

  const matches = (text, query) => query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => text.toLowerCase().includes(w));
  SS.Enhance = { matches };
  if (typeof document === "undefined") return;

  const grid = document.querySelector(".tips-grid");
  const cards = [...document.querySelectorAll(".tip-card, .transport-card")];
  const input = el("input", { type: "search", id: "guideSearch", placeholder: "Try jeepney or fare" });
  const status = el("span", { role: "status" });
  grid.before(el("p", { class: "guide-search" }, el("label", { for: "guideSearch" }, "Search tips and transport "), input, status));
  input.addEventListener("input", () => {
    let found = 0;
    cards.forEach((c) => { c.hidden = !matches(c.textContent, input.value); if (!c.hidden) found += 1; });
    status.textContent = !input.value.trim() ? "" : found ? `Matches: ${found}` : "No matches. Try a shorter word.";
  });

  // Filter saved reports by issue type. Example (demo) entries are hidden while a filter is on.
  const reports = document.getElementById("reportList");
  const issue = document.getElementById("reportIssue");
  const filter = el("select", { id: "reportFilter" }, el("option", { value: "" }, "All reports"),
    [...issue.options].filter((o) => o.value).map((o) => el("option", { value: o.textContent }, o.textContent)));
  const none = el("p", { role: "status" });
  reports.before(el("p", { class: "guide-search" }, el("label", { for: "reportFilter" }, "Show "), filter), none);
  const applyFilter = () => {
    let shown = 0;
    [...reports.children].forEach((item) => {
      const title = item.querySelector("strong");
      item.hidden = !!filter.value && (!title || title.textContent !== filter.value);
      if (!item.hidden) shown += 1;
    });
    none.textContent = filter.value && !shown ? "No saved reports of this type." : "";
  };
  filter.addEventListener("change", applyFilter);
  new MutationObserver(applyFilter).observe(reports, { childList: true });

  const sw = navigator.serviceWorker;
  if (sw && sw.controller) {
    sw.addEventListener("controllerchange", () => {
      const note = document.getElementById("offlineNote");
      const reload = el("button", { type: "button", class: "btn-link", on: { click: () => location.reload() } }, "Reload");
      note.replaceChildren("A new version of SakaySense is ready. ", reload);
      note.hidden = false;
    }, { once: true });
  }
})();
