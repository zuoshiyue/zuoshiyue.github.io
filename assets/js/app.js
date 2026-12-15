/* 服务总台 · 前端逻辑（极简卡片导航） */
(function () {
  "use strict";

  var DATA_URL = "data/sites.json";
  var THEME_KEY = "hub.theme";

  var GRADIENTS = [
    ["#7c8cff", "#b388ff"],
    ["#37d3c0", "#7c8cff"],
    ["#f0883e", "#f85149"],
    ["#3fb950", "#37d3c0"],
    ["#db61a2", "#b388ff"],
    ["#58a6ff", "#37d3c0"]
  ];

  var el = {};
  var sites = [];

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s === undefined || s === null ? "" : s)
      .split("&").join("&amp;")
      .split("<").join("&lt;")
      .split(">").join("&gt;")
      .split('"').join("&quot;")
      .split("'").join("&#39;");
  }

  function isCJK(s) {
    return /[\u4e00-\u9fa5\u3040-\u30ff]/.test(s);
  }

  function monogram(name) {
    var clean = String(name || "?").replace(/[-_\s]+/g, " ").trim();
    if (!clean) return "?";
    if (isCJK(clean)) return clean.slice(0, 2);
    var parts = clean.split(" ");
    if (parts.length > 1) return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  }

  function pathOf(url) {
    try {
      var u = new URL(url);
      return u.pathname || "/";
    } catch (e) {
      return url || "";
    }
  }

  function fmtClock(iso) {
    var t = Date.parse(iso);
    if (isNaN(t)) return "";
    var d = new Date(t);
    function p(n) { return n < 10 ? "0" + n : "" + n; }
    return p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function tile(site, index) {
    var name = site.displayName || site.name || "未命名";
    var g = GRADIENTS[index % GRADIENTS.length];
    var status = site.status === "ok" ? "ok" : (site.status === "down" || site.status === "bad" ? "bad" : "unknown");
    var statusText = status === "ok" ? "在线" : (status === "bad" ? "异常" : "未知");
    return (
      '<a class="tile" href="' + esc(site.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(name) + ' · 新标签打开">' +
        '<span class="tile-icon" style="background:linear-gradient(135deg,' + g[0] + "," + g[1] + ')">' + esc(monogram(name)) + "</span>" +
        '<span class="tile-name">' + esc(name) + "</span>" +
        '<span class="tile-foot">' +
          '<span class="dot ' + status + '" title="' + statusText + '"></span>' +
          '<span class="tile-path">' + esc(pathOf(site.url)) + "</span>" +
          '<span class="tile-arrow" aria-hidden="true">↗</span>' +
        "</span>" +
      "</a>"
    );
  }

  function render(list) {
    if (!el.grid) return;
    el.grid.innerHTML = list.map(tile).join("");
  }

  function showState(ico, title, desc, canRetry) {
    if (!el.stateBox) return;
    el.stateBox.hidden = false;
    if (el.stateIco) el.stateIco.textContent = ico;
    if (el.stateTitle) el.stateTitle.textContent = title;
    if (el.stateDesc) el.stateDesc.textContent = desc || "";
    if (el.stateRetry) el.stateRetry.hidden = !canRetry;
  }

  function hideState() {
    if (el.stateBox) el.stateBox.hidden = true;
  }

  function paintFoot(meta) {
    if (!el.footMeta) return;
    var n = (meta && meta.count) || sites.length;
    var when = fmtClock(meta && meta.checkedAt);
    el.footMeta.textContent = "zuoshiyue · GitHub Pages 导航 · " + n + " 个服务" + (when ? " · 更新于 " + when : "");
  }

  function load() {
    if (el.grid) {
      el.grid.innerHTML =
        '<div class="skel"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div>';
    }
    fetch(DATA_URL, { cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (json) {
        sites = json.sites || [];
        hideState();
        render(sites);
        paintFoot(json);
      })
      .catch(function (err) {
        if (el.grid) el.grid.innerHTML = "";
        showState("🛰", "清单加载失败", (err && err.message) || "请稍后重试", true);
      });
  }

  function setupTheme() {
    var btn = $("themeBtn");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (e) {
        /* 存不下就算了，主题仍然生效 */
      }
    });
  }

  function setupKeys() {
    document.addEventListener("keydown", function (e) {
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === "t" || e.key === "T") {
        var btn = $("themeBtn");
        if (btn) btn.click();
      }
    });
  }

  function init() {
    el = {
      grid: $("grid"),
      stateBox: $("stateBox"),
      stateIco: $("stateIco"),
      stateTitle: $("stateTitle"),
      stateDesc: $("stateDesc"),
      stateRetry: $("stateRetry"),
      footMeta: $("footMeta"),
      themeBtn: $("themeBtn")
    };
    if (el.stateRetry) el.stateRetry.addEventListener("click", load);
    setupTheme();
    setupKeys();
    load();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
