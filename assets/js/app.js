/* 服务总台 · 前端逻辑 */
(function () {
  "use strict";

  var DATA_URL = "data/sites.json";
  var THEME_KEY = "hub.theme";

  var state = {
    sites: [],
    meta: {},
    status: "all",
    tag: "all",
    sort: "pinned",
    query: "",
    loading: false,
    error: ""
  };

  var el = {};
  var GRADIENTS = [
    ["#7c8cff", "#b388ff"],
    ["#37d3c0", "#7c8cff"],
    ["#f0883e", "#f85149"],
    ["#3fb950", "#37d3c0"],
    ["#db61a2", "#b388ff"],
    ["#58a6ff", "#37d3c0"]
  ];

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s === undefined || s === null ? "" : s)
      .split("&").join("&amp;")
      .split("<").join("&lt;")
      .split(">").join("&gt;")
      .split('"').join("&quot;")
      .split("'").join("&#39;");
  }

  function fmtNum(n) {
    n = Number(n);
    if (!isFinite(n) || n <= 0) return "0";
    if (n >= 1000) {
      var k = (n / 1000).toFixed(1);
      if (k.slice(-2) === ".0") k = k.slice(0, k.length - 2);
      return k + "k";
    }
    return String(Math.round(n));
  }

  function timeAgo(iso) {
    if (!iso) return "—";
    var t = Date.parse(iso);
    if (isNaN(t)) return "—";
    var diff = Math.floor((Date.now() - t) / 1000);
    if (diff < 60) return "刚刚";
    if (diff < 3600) return Math.floor(diff / 60) + " 分钟前";
    if (diff < 86400) return Math.floor(diff / 3600) + " 小时前";
    if (diff < 2592000) return Math.floor(diff / 86400) + " 天前";
    if (diff < 31536000) return Math.floor(diff / 2592000) + " 个月前";
    return Math.floor(diff / 31536000) + " 年前";
  }

  function fmtClock(iso) {
    var t = Date.parse(iso);
    if (isNaN(t)) return "";
    var d = new Date(t);
    function p(n) { return n < 10 ? "0" + n : "" + n; }
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function hash(str) {
    var h = 0;
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 100000;
    return h;
  }

  function monogram(name) {
    var clean = String(name || "?").replace(/[-_\s]+/g, " ");
    var parts = clean.split(" ");
    if (parts.length > 1) return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  }

  function pathOf(url) {
    try {
      var u = new URL(url);
      return u.pathname || "/";
    } catch (e) {
      return url;
    }
  }

  function toast(msg) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.hidden = false;
    requestAnimationFrame(function () { el.toast.classList.add("is-show"); });
    clearTimeout(toast._t);
    toast._t = setTimeout(function () {
      el.toast.classList.remove("is-show");
      setTimeout(function () { el.toast.hidden = true; }, 320);
    }, 2200);
  }

  /* ---------------- 数据 ---------------- */

  function load() {
    state.loading = true;
    state.error = "";
    paintState();
    fetch(DATA_URL, { cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (json) {
        state.sites = json.sites || [];
        state.meta = json;
        state.loading = false;
        render();
      })
      .catch(function (err) {
        state.loading = false;
        state.error = "清单读取失败（" + err.message + "）。稍后刷新重试。";
        state.sites = [];
        render();
      });
  }

  /* ---------------- 渲染 ---------------- */

  function cardHtml(site, index) {
    var grad = GRADIENTS[hash(site.key || site.name || "") % GRADIENTS.length];
    var bg = "linear-gradient(135deg," + grad[0] + "," + grad[1] + ")";
    var status = site.status || "unknown";
    var statusText = status === "ok"
      ? "在线 · HTTP " + (site.statusCode || 200) + " · " + (site.latencyMs || 0) + "ms"
      : (status === "bad" ? "异常 · HTTP " + (site.statusCode || "-") : "未探测");
    var desc = site.note || site.description || "这个服务还没有写描述。";
    var path = pathOf(site.url);
    var tags = "";
    var list = site.tags || [];
    for (var t = 0; t < list.length; t++) {
      tags += '<span class="tag accent">' + esc(list[t]) + "</span>";
    }
    if (site.language) tags += '<span class="tag">' + esc(site.language) + "</span>";
    var favicon = '<img src="' + esc(site.url) + 'favicon.ico" alt="" loading="lazy" onerror="this.remove()">';
    return '<article class="card' + (status === "bad" ? " is-down" : "") + '" data-key="' + esc(site.key) + '" style="animation-delay:' + Math.min(index * 35, 400) + 'ms">' +
      '<div class="card-head">' +
        '<span class="tile" style="background:' + bg + '"><span class="mono">' + esc(monogram(site.displayName || site.name)) + "</span>" + favicon + "</span>" +
        '<div class="card-titles">' +
          '<h3 class="card-name">' + esc(site.displayName || site.name) +
            (site.pinned ? '<span class="pill">置顶</span>' : "") +
          "</h3>" +
          '<button class="card-path" data-copy="' + esc(site.url) + '" title="点击复制完整地址">' + esc(path) + "</button>" +
        "</div>" +
        '<span class="dot ' + status + '" title="' + esc(statusText) + '"></span>' +
      "</div>" +
      '<p class="card-desc">' + esc(desc) + "</p>" +
      (tags ? '<div class="tags">' + tags + "</div>" : "") +
      '<div class="card-foot">' +
        '<span class="meta-i">' + esc(statusText) + "</span>" +
        '<span class="meta-i">更新 ' + esc(timeAgo(site.pushedAt)) + "</span>" +
        (site.repoUrl ? '<a class="repo-link" href="' + esc(site.repoUrl) + '" target="_blank" rel="noopener">源码 ↗</a>' : "") +
        '<a class="open-btn" href="' + esc(site.url) + '" target="_blank" rel="noopener">打开 ↗</a>' +
      "</div>" +
      "</article>";
  }

  function visibleSites() {
    var q = state.query.trim().toLowerCase();
    var out = [];
    for (var i = 0; i < state.sites.length; i++) {
      var s = state.sites[i];
      if (state.status === "ok" && s.status !== "ok") continue;
      if (state.status === "bad" && s.status !== "bad") continue;
      if (state.tag !== "all") {
        var tags = s.tags || [];
        if (tags.indexOf(state.tag) < 0) continue;
      }
      if (q) {
        var hay = (s.key + " " + (s.name || "") + " " + (s.displayName || "") + " " + (s.description || "") + " " + (s.note || "") + " " + (s.url || "") + " " + (s.tags || []).join(" ")).toLowerCase();
        if (hay.indexOf(q) < 0) continue;
      }
      out.push(s);
    }
    var arr = out.slice();
    if (state.sort === "status") {
      arr.sort(function (a, b) {
        var rank = { bad: 0, unknown: 1, ok: 2 };
        var ra = rank[a.status || "unknown"];
        var rb = rank[b.status || "unknown"];
        if (ra !== rb) return ra - rb;
        return (b.pushedAt || "").localeCompare(a.pushedAt || "");
      });
    } else if (state.sort === "recent") {
      arr.sort(function (a, b) { return (b.pushedAt || "").localeCompare(a.pushedAt || ""); });
    } else if (state.sort === "name") {
      arr.sort(function (a, b) { return (a.displayName || a.name || "").localeCompare(b.displayName || b.name || ""); });
    } else {
      arr.sort(function (a, b) {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return (b.pushedAt || "").localeCompare(a.pushedAt || "");
      });
    }
    return arr;
  }

  function renderGrid(list, container) {
    if (!container) return;
    if (state.loading) {
      var sk = "";
      for (var s = 0; s < 6; s++) sk += '<div class="skel"></div>';
      container.innerHTML = sk;
      return;
    }
    if (!list.length) {
      container.innerHTML = "";
      return;
    }
    var html = "";
    for (var i = 0; i < list.length; i++) html += cardHtml(list[i], i);
    container.innerHTML = html;
  }

  function animateCount(node, to) {
    var start = 0;
    var t0 = performance.now();
    function step(t) {
      var p = Math.min(1, (t - t0) / 700);
      var eased = 1 - Math.pow(1 - p, 3);
      node.textContent = fmtNum(Math.round(start + (to - start) * eased));
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function renderStats(list) {
    if (!el.statGrid) return;
    var nodes = el.statGrid.querySelectorAll(".stat-num");
    var total = state.sites.length;
    var ok = 0;
    var bad = 0;
    var latest = 0;
    for (var i = 0; i < state.sites.length; i++) {
      if (state.sites[i].status === "ok") ok++;
      if (state.sites[i].status === "bad") bad++;
      var t = Date.parse(state.sites[i].pushedAt || 0) || 0;
      if (t > latest) latest = t;
    }
    var vals = [total, ok, bad];
    for (var k = 0; k < nodes.length - 1; k++) {
      var cur = Number(nodes[k].getAttribute("data-count")) || 0;
      if (cur !== vals[k]) {
        nodes[k].setAttribute("data-count", vals[k]);
        animateCount(nodes[k], vals[k]);
      }
    }
    var last = nodes[nodes.length - 1];
    if (last) {
      last.textContent = latest ? timeAgo(new Date(latest).toISOString()) : "—";
      last.style.fontSize = "19px";
    }
    var tiles = el.statGrid.querySelectorAll(".stat-tile");
    if (tiles[1]) tiles[1].classList.add("ok");
  }

  function renderTags() {
    if (!el.tagSelect) return;
    var counts = {};
    for (var i = 0; i < state.sites.length; i++) {
      var tags = state.sites[i].tags || [];
      for (var j = 0; j < tags.length; j++) counts[tags[j]] = (counts[tags[j]] || 0) + 1;
    }
    var names = Object.keys(counts).sort();
    var opts = '<option value="all">全部 (' + state.sites.length + ")</option>";
    for (var k = 0; k < names.length; k++) opts += '<option value="' + esc(names[k]) + '">' + esc(names[k]) + " (" + counts[names[k]] + ")</option>";
    el.tagSelect.innerHTML = opts;
    el.tagSelect.value = state.tag;
  }

  function paintState() {
    if (!el.stateBox) return;
    if (state.loading) {
      el.stateBox.hidden = false;
      el.stateIco.textContent = "🛰";
      el.stateTitle.textContent = "正在读取服务清单…";
      el.stateDesc.textContent = "";
      el.stateRetry.hidden = true;
    } else if (state.error) {
      el.stateBox.hidden = false;
      el.stateIco.textContent = "⚠️";
      el.stateTitle.textContent = "清单没能拿到";
      el.stateDesc.textContent = state.error;
      el.stateRetry.hidden = false;
    } else {
      el.stateBox.hidden = true;
    }
  }

  function render() {
    var list = visibleSites();
    var pinned = list.filter(function (s) { return s.pinned; });
    var rest = list.filter(function (s) { return !s.pinned; });

    if (el.pinnedWrap) {
      if (pinned.length) {
        el.pinnedWrap.hidden = false;
        renderGrid(pinned, el.pinnedGrid);
      } else {
        el.pinnedWrap.hidden = true;
        el.pinnedGrid.innerHTML = "";
      }
    }
    renderGrid(rest, el.grid);
    if (el.allTitle) el.allTitle.innerHTML = '<span class="sec-bar"></span>' + (state.status === "bad" ? "异常服务" : (state.status === "ok" ? "在线服务" : "全部服务"));
    renderTags();
    renderStats(list);
    paintState();

    if (el.resultCount) el.resultCount.textContent = list.length + " 个服务";
    if (el.updatedChip) {
      el.updatedChip.textContent = state.meta && state.meta.generatedAt
        ? "巡检于 " + fmtClock(state.meta.generatedAt)
        : "数据加载中…";
    }
    if (el.footnote) {
      var lines = [];
      if (state.meta && state.meta.generatedAt) {
        lines.push("清单生成于 " + fmtClock(state.meta.generatedAt) + "，由 CI 扫描 " + (state.meta.owner || "zuoshiyue") + " 名下仓库与 Pages 部署状态自动生成。");
      }
      if (state.meta && state.meta.checkedAt) lines.push("健康状态检测于 " + fmtClock(state.meta.checkedAt) + "。");
      el.footnote.innerHTML = lines.map(esc).join("<br>");
    }
  }

  /* ---------------- 事件 ---------------- */

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
  }

  function tickClock() {
    if (!el.liveClock) return;
    var d = new Date();
    function p(n) { return n < 10 ? "0" + n : "" + n; }
    el.liveClock.textContent = p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
  }

  function bind() {
    document.addEventListener("click", function (ev) {
      var seg = ev.target.closest ? ev.target.closest(".seg-btn") : null;
      if (seg) {
        state.status = seg.getAttribute("data-status");
        var btns = document.querySelectorAll(".seg-btn");
        for (var i = 0; i < btns.length; i++) btns[i].classList.toggle("is-active", btns[i] === seg);
        render();
        return;
      }
      var copyBtn = ev.target.closest ? ev.target.closest("[data-copy]") : null;
      if (copyBtn) {
        ev.preventDefault();
        ev.stopPropagation();
        var val = copyBtn.getAttribute("data-copy");
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(val).then(function () {
            toast("地址已复制：" + val);
          }).catch(function () {
            toast("地址：" + val);
          });
        } else {
          toast("地址：" + val);
        }
        return;
      }
    });

    if (el.tagSelect) {
      el.tagSelect.addEventListener("change", function () {
        state.tag = el.tagSelect.value;
        render();
      });
    }
    if (el.sortSelect) {
      el.sortSelect.addEventListener("change", function () {
        state.sort = el.sortSelect.value;
        render();
      });
    }
    if (el.searchInput) {
      var timer = null;
      el.searchInput.addEventListener("input", function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          state.query = el.searchInput.value;
          render();
        }, 130);
      });
    }
    if (el.themeBtn) {
      el.themeBtn.addEventListener("click", function () {
        var cur = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
        applyTheme(cur);
      });
    }
    if (el.stateRetry) {
      el.stateRetry.addEventListener("click", function () { load(); });
    }

    document.addEventListener("keydown", function (ev) {
      var tag = (ev.target && ev.target.tagName) || "";
      var typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (ev.key === "/" && !typing) {
        ev.preventDefault();
        if (el.searchInput) el.searchInput.focus();
        return;
      }
      if (typing) return;
      if (ev.key === "t" || ev.key === "T") {
        var cur = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
        applyTheme(cur);
      }
    });
  }

  function cacheEls() {
    el.grid = $("grid");
    el.pinnedGrid = $("pinnedGrid");
    el.pinnedWrap = $("pinnedWrap");
    el.allTitle = $("allTitle");
    el.stateBox = $("stateBox");
    el.stateIco = $("stateIco");
    el.stateTitle = $("stateTitle");
    el.stateDesc = $("stateDesc");
    el.stateRetry = $("stateRetry");
    el.resultCount = $("resultCount");
    el.footnote = $("footnote");
    el.statGrid = $("statGrid");
    el.tagSelect = $("tagSelect");
    el.sortSelect = $("sortSelect");
    el.searchInput = $("searchInput");
    el.themeBtn = $("themeBtn");
    el.toast = $("toast");
    el.updatedChip = $("updatedChip");
    el.liveClock = $("liveClock");
  }

  function init() {
    cacheEls();
    bind();
    tickClock();
    setInterval(tickClock, 1000);
    render();
    load();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
