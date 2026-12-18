/* OSINT Briefings — zero-dependency RSS reader PWA */
(function () {
  "use strict";

  var FEED_URL = "../feed.xml";
  var PROMO_URL = "promotions.json";
  var KEYS = {
    cache: "osintApp.feedCache.v1",
    read: "osintApp.read.v1",
    saved: "osintApp.saved.v1",
    tip: "osintApp.installTipDismissed.v1",
    updated: "osintApp.lastUpdated.v1"
  };

  var $ = function (id) { return document.getElementById(id); };
  var state = { items: [], promos: null, filter: "all", query: "", read: loadSet(KEYS.read), saved: loadSet(KEYS.saved), openId: null, lastFocus: null };

  function loadSet(key) {
    try { var v = JSON.parse(localStorage.getItem(key) || "[]"); return new Set(Array.isArray(v) ? v : []); } catch (e) { return new Set(); }
  }
  function saveSet(key, set) {
    try { localStorage.setItem(key, JSON.stringify(Array.from(set))); } catch (e) {}
  }
  function lsGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function lsSet(key, val) { try { localStorage.setItem(key, val); } catch (e) {} }

  var toastTimer = null;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2200);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return legacyCopy(text);
  }
  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", "");
      ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) {}
      document.body.removeChild(ta);
      ok ? resolve() : reject(new Error("copy failed"));
    });
  }

  function feedAbsoluteUrl() { return new URL(FEED_URL, location.href).href; }

  /* ---------- Parsing ---------- */
  function decodeEntities(s) {
    if (!s) return "";
    var ta = document.createElement("textarea");
    ta.innerHTML = s;
    return ta.value;
  }
  function stripHtml(s) {
    var d = document.createElement("div");
    d.innerHTML = s || "";
    return (d.textContent || "").replace(/\s+/g, " ").trim();
  }
  function cleanSummary(s) {
    // Hide partner promo codes in the app view (feed itself is unchanged).
    return s
      .replace(/\s*(Use\s+)?promo\s+code:?\s+[A-Z0-9]{3,}\.?/gi, "")
      .replace(/\s*Use\s+code\s+[A-Z0-9]*\d[A-Z0-9]*\.?/g, "")
      .replace(/\s*\bCode\s+[A-Z0-9]*\d[A-Z0-9]*\.?/g, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  }
  function childText(node, tag) {
    var list = node.getElementsByTagName(tag);
    return list.length ? (list[0].textContent || "").trim() : "";
  }
  function categoryFor(item) {
    if (item.category) return item.category;
    var t = item.title.toLowerCase();
    if (/\.pdf($|\?)/i.test(item.link) && /white paper/.test(t)) return "White Paper (PDF)";
    if (/critical infrastructure/.test(t)) return "Critical Infrastructure";
    if (/holiday/.test(t)) return "Holiday Season 2026";
    if (/white paper/.test(t)) return "White Paper";
    if (/defcon/.test(t)) return "Strategic Threat";
    if (/thanksgiving/.test(t)) return "Threat Assessment";
    if (/airbnb|vrbo|hotel|dorm|camera/.test(t)) return "Travel & Lodging Safety";
    return /\.pdf($|\?)/i.test(item.link) ? "PDF Report" : "OSINT Briefing";
  }
  function parseFeed(xmlText) {
    var doc = new DOMParser().parseFromString(xmlText, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw new Error("Feed could not be parsed");
    var nodes = doc.getElementsByTagName("item");
    var items = [];
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var link = childText(n, "link") || childText(n, "guid");
      var guid = childText(n, "guid") || link;
      var pub = childText(n, "pubDate");
      var ts = Date.parse(pub);
      var desc = childText(n, "description");
      var enc = n.getElementsByTagNameNS("*", "encoded");
      if (!desc && enc.length) desc = enc[0].textContent || "";
      items.push({
        id: guid,
        title: decodeEntities(childText(n, "title")),
        link: link,
        pubDate: pub,
        ts: isNaN(ts) ? 0 : ts,
        summary: cleanSummary(stripHtml(desc)),
        category: childText(n, "category")
      });
    }
    items.forEach(function (it) { it.category = categoryFor(it); });
    items.sort(function (a, b) { return b.ts - a.ts; });
    return items;
  }

  var dateFmt = null, timeFmt = null;
  function fmtDate(ts) {
    if (!ts) return "";
    try {
      dateFmt = dateFmt || new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
      return dateFmt.format(new Date(ts));
    } catch (e) { return new Date(ts).toDateString(); }
  }
  function fmtUpdated(ms) {
    if (!ms) return "";
    try {
      timeFmt = timeFmt || new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      return "Updated " + timeFmt.format(new Date(ms));
    } catch (e) { return "Updated"; }
  }

  /* ---------- Rendering ---------- */
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  var bookmarkSvg = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 3h10a1 1 0 0 1 1 1v17l-6-4-6 4V4a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';

  function isUnread(it) { return !state.read.has(it.id); }

  function matches(it) {
    if (state.filter === "unread" && !isUnread(it)) return false;
    if (state.filter === "saved" && !state.saved.has(it.id)) return false;
    if (state.query) {
      var q = state.query.toLowerCase();
      return (it.title + " " + it.summary + " " + it.category).toLowerCase().indexOf(q) !== -1;
    }
    return true;
  }

  function renderCard(it) {
    var unread = isUnread(it);
    var card = el("article", "card" + (unread ? " unread" : " read"));
    card.setAttribute("tabindex", "0");
    card.setAttribute("role", "button");
    card.dataset.id = it.id;
    card.setAttribute("aria-label", (unread ? "Unread: " : "") + it.title);

    var top = el("div", "card-top");
    if (unread) top.appendChild(el("span", "pill-new", "NEW"));
    top.appendChild(el("span", "cat", it.category));
    card.appendChild(top);

    var bm = el("button", "bm" + (state.saved.has(it.id) ? " saved" : ""));
    bm.type = "button";
    bm.innerHTML = bookmarkSvg;
    bm.setAttribute("aria-label", state.saved.has(it.id) ? "Remove from saved" : "Save briefing");
    bm.setAttribute("aria-pressed", state.saved.has(it.id) ? "true" : "false");
    bm.dataset.bm = it.id;
    card.appendChild(bm);

    card.appendChild(el("span", "date", fmtDate(it.ts)));
    card.appendChild(el("h3", null, it.title));
    if (it.summary) card.appendChild(el("p", "summary", it.summary));
    return card;
  }

  function renderPromo(slot, inline) {
    if (slot.isPlaceholder) {
      var ph = el("div", "promo placeholder");
      ph.dataset.slot = slot.id;
      var head = el("div", "promo-head");
      head.appendChild(el("div", "ph-icon", "+"));
      var body = el("div", "promo-body");
      body.appendChild(el("span", "badge", slot.badge || "COMING SOON"));
      body.appendChild(el("h3", null, slot.title || "Featured App Slot — Coming Soon"));
      if (slot.tagline) body.appendChild(el("p", null, slot.tagline));
      head.appendChild(body);
      ph.appendChild(head);
      ph.appendChild(el("div", "ph-foot", "Upcoming app slot"));
      return ph;
    }
    var p = el("aside", "promo" + (inline ? " inline" : ""));
    p.dataset.slot = slot.id;
    p.setAttribute("aria-label", (slot.badge || "Featured app") + ": " + slot.title);
    var h = el("div", "promo-head");
    if (slot.icon) {
      var img = el("img", "promo-icon");
      img.src = slot.icon; img.alt = slot.title + " icon"; img.width = 64; img.height = 64; img.loading = "lazy";
      h.appendChild(img);
    }
    var b = el("div", "promo-body");
    if (slot.badge) b.appendChild(el("span", "badge", slot.badge));
    b.appendChild(el("h3", null, slot.title || ""));
    if (slot.tagline) b.appendChild(el("p", null, slot.tagline));
    h.appendChild(b);
    p.appendChild(h);
    var ctas = el("div", "promo-ctas");
    if (slot.primaryCtaUrl && slot.primaryCtaLabel) {
      var a = el("a", "cta primary", slot.primaryCtaLabel);
      a.href = slot.primaryCtaUrl; a.target = "_blank"; a.rel = "noopener";
      ctas.appendChild(a);
    }
    if (slot.secondaryCtaUrl && slot.secondaryCtaLabel) {
      var s = el("a", "secondary", slot.secondaryCtaLabel);
      s.href = slot.secondaryCtaUrl; s.target = "_blank"; s.rel = "noopener";
      ctas.appendChild(s);
    }
    p.appendChild(ctas);
    return p;
  }

  function render() {
    var feed = $("feed");
    feed.textContent = "";
    var visible = state.items.filter(matches);
    var inlineOk = state.filter === "all" && !state.query && state.promos && Array.isArray(state.promos.slots);
    var inlineSlots = inlineOk ? state.promos.slots.filter(function (s) { return s.inline && !s.isPlaceholder; }) : [];
    var after = (state.promos && state.promos.inlineAfter) || 2;

    if (!visible.length && inlineSlots.length && state.items.length && !state.query) inlineSlots = [];

    visible.forEach(function (it, i) {
      feed.appendChild(renderCard(it));
      if (inlineSlots.length && (i + 1 === Math.min(after, visible.length))) {
        inlineSlots.forEach(function (s) { feed.appendChild(renderPromo(s, true)); });
        inlineSlots = [];
      }
    });
    if (inlineSlots.length && !visible.length && !state.items.length) {
      // feed unavailable and nothing cached: still show the featured app
    }

    var empty = $("empty");
    if (!visible.length) {
      empty.hidden = false;
      if (!state.items.length) empty.textContent = "No briefings loaded yet. Tap Refresh to try again.";
      else if (state.query) empty.textContent = "No briefings match “" + state.query + "”.";
      else if (state.filter === "unread") empty.textContent = "You're all caught up — no unread briefings.";
      else if (state.filter === "saved") empty.textContent = "No saved briefings yet. Tap the bookmark on any report to save it.";
      else empty.textContent = "No briefings to show.";
    } else {
      empty.hidden = true;
    }

    // Counts + badge
    var unreadCount = state.items.filter(isUnread).length;
    var savedCount = state.items.filter(function (it) { return state.saved.has(it.id); }).length;
    $("n-all").textContent = state.items.length ? "(" + state.items.length + ")" : "";
    $("n-unread").textContent = "(" + unreadCount + ")";
    $("n-saved").textContent = "(" + savedCount + ")";
    var badge = $("unread-badge");
    badge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
    badge.hidden = unreadCount === 0;
    document.title = (unreadCount ? "(" + unreadCount + ") " : "") + "OSINT Briefings — RSS Feed App";
    if (navigator.setAppBadge) {
      try { unreadCount ? navigator.setAppBadge(unreadCount) : navigator.clearAppBadge(); } catch (e) {}
    }

    if (state.openId) updateSheetSave();
  }

  function renderPromos() {
    var grid = $("promo-grid");
    grid.textContent = "";
    if (!state.promos || !Array.isArray(state.promos.slots)) { $("featured").hidden = true; return; }
    $("featured").hidden = false;
    state.promos.slots.forEach(function (s) { grid.appendChild(renderPromo(s, false)); });
  }

  /* ---------- Reader sheet ---------- */
  function findItem(id) {
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return state.items[i];
    return null;
  }
  function updateSheetSave() {
    var btn = $("sheet-save");
    var on = state.saved.has(state.openId);
    btn.textContent = on ? "Saved ✓" : "Save";
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  }
  function openSheet(id) {
    var it = findItem(id);
    if (!it) return;
    state.openId = id;
    state.lastFocus = document.activeElement;
    state.read.add(id);
    saveSet(KEYS.read, state.read);
    $("sheet-cat").textContent = it.category;
    $("sheet-title").textContent = it.title;
    $("sheet-date").textContent = fmtDate(it.ts) + (/\.pdf($|\?)/i.test(it.link) ? " · PDF" : "");
    $("sheet-summary").textContent = it.summary || "Open the full briefing to read more.";
    var open = $("sheet-open");
    open.href = it.link;
    open.textContent = /\.pdf($|\?)/i.test(it.link) ? "Read Full Briefing (PDF)" : "Read Full Briefing";
    updateSheetSave();
    $("sheet-bg").hidden = false;
    $("sheet").hidden = false;
    document.body.style.overflow = "hidden";
    render();
    $("sheet-close").focus();
  }
  function closeSheet() {
    if (!state.openId) return;
    state.openId = null;
    $("sheet-bg").hidden = true;
    $("sheet").hidden = true;
    document.body.style.overflow = "";
    if (state.lastFocus && state.lastFocus.focus && document.contains(state.lastFocus)) {
      try { state.lastFocus.focus({ preventScroll: true }); } catch (e) {}
    }
  }
  function toggleSave(id) {
    if (state.saved.has(id)) { state.saved.delete(id); toast("Removed from saved"); }
    else { state.saved.add(id); toast("Saved"); }
    saveSet(KEYS.saved, state.saved);
    render();
  }

  /* ---------- Data loading ---------- */
  function setStatus(text) { $("status").textContent = text; }

  function loadCached() {
    var raw = lsGet(KEYS.cache);
    if (!raw) return false;
    try {
      var c = JSON.parse(raw);
      if (c && Array.isArray(c.items) && c.items.length) {
        state.items = c.items;
        setStatus(fmtUpdated(Number(lsGet(KEYS.updated)) || c.savedAt));
        return true;
      }
    } catch (e) {}
    return false;
  }

  function refresh(manual) {
    var btn = $("refresh-btn");
    btn.classList.add("spinning");
    if (manual) setStatus("Refreshing…");
    return fetch(FEED_URL + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
      .then(function (txt) {
        var items = parseFeed(txt);
        if (!items.length) throw new Error("Empty feed");
        var prevIds = new Set(state.items.map(function (i) { return i.id; }));
        var hadItems = state.items.length > 0;
        state.items = items;
        var now = Date.now();
        lsSet(KEYS.cache, JSON.stringify({ items: items, savedAt: now }));
        lsSet(KEYS.updated, String(now));
        var fresh = hadItems ? items.filter(function (i) { return !prevIds.has(i.id); }).length : 0;
        setStatus(fmtUpdated(now) + (fresh ? " · " + fresh + " new" : ""));
        if (manual) toast(fresh ? fresh + " new briefing" + (fresh > 1 ? "s" : "") : "Feed is up to date");
        render();
      })
      .catch(function () {
        if (state.items.length) setStatus("Offline · showing saved copy");
        else setStatus("Couldn't load the feed. Tap Refresh to retry.");
        if (manual) toast("Couldn't refresh the feed");
        render();
      })
      .then(function () { btn.classList.remove("spinning"); });
  }

  function loadPromos() {
    return fetch(PROMO_URL + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) {
        state.promos = j;
        lsSet("osintApp.promos.v1", JSON.stringify(j));
      })
      .catch(function () {
        try { var c = JSON.parse(lsGet("osintApp.promos.v1") || "null"); if (c) state.promos = c; } catch (e) {}
      })
      .then(function () { renderPromos(); render(); });
  }

  /* ---------- Install tip ---------- */
  function isStandalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
  }
  function setupTip() {
    var tip = $("install-tip");
    if (isStandalone() || lsGet(KEYS.tip) === "1") { tip.hidden = true; return; }
    tip.hidden = false;
    $("tip-dismiss").addEventListener("click", function () { tip.hidden = true; lsSet(KEYS.tip, "1"); });
  }

  /* ---------- Events ---------- */
  function bind() {
    $("feed").addEventListener("click", function (e) {
      var bm = e.target.closest("[data-bm]");
      if (bm) { e.stopPropagation(); toggleSave(bm.dataset.bm); return; }
      if (e.target.closest(".promo")) return;
      var card = e.target.closest(".card");
      if (card) openSheet(card.dataset.id);
    });
    $("feed").addEventListener("keydown", function (e) {
      if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("card")) {
        e.preventDefault(); openSheet(e.target.dataset.id);
      }
    });
    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (tab) {
      tab.addEventListener("click", function () {
        state.filter = tab.dataset.filter;
        Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (t) {
          var on = t === tab;
          t.classList.toggle("active", on);
          t.setAttribute("aria-selected", on ? "true" : "false");
        });
        render();
      });
    });
    var search = $("search");
    search.addEventListener("input", function () {
      state.query = search.value.trim();
      $("search-clear").hidden = !search.value;
      render();
    });
    $("search-clear").addEventListener("click", function () {
      search.value = ""; state.query = ""; $("search-clear").hidden = true; search.focus(); render();
    });
    $("mark-all").addEventListener("click", function () {
      state.items.forEach(function (it) { state.read.add(it.id); });
      saveSet(KEYS.read, state.read);
      render(); toast("All briefings marked read");
    });
    $("refresh-btn").addEventListener("click", function () { refresh(true); });
    $("copy-feed-btn").addEventListener("click", function () {
      copyText(feedAbsoluteUrl()).then(function () { toast("RSS feed URL copied"); }, function () { toast(feedAbsoluteUrl()); });
    });
    $("sheet-close").addEventListener("click", closeSheet);
    $("sheet-bg").addEventListener("click", closeSheet);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });
    $("sheet-save").addEventListener("click", function () { if (state.openId) toggleSave(state.openId); });
    $("sheet-share").addEventListener("click", function () {
      var it = findItem(state.openId);
      if (!it) return;
      if (navigator.share) {
        navigator.share({ title: it.title, text: it.title, url: it.link }).catch(function () {});
      } else {
        copyText(it.link).then(function () { toast("Link copied"); }, function () { toast(it.link); });
      }
    });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") {
        var last = Number(lsGet(KEYS.updated)) || 0;
        if (Date.now() - last > 5 * 60 * 1000) refresh(false);
      }
    });
  }

  function registerSW() {
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      window.addEventListener("load", function () {
        navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(function () {});
      });
    }
  }

  function init() {
    bind();
    setupTip();
    var hadCache = loadCached();
    render();
    if (!hadCache) setStatus("Loading briefings…");
    loadPromos();
    refresh(false);
    registerSW();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
