/* 星图 · Atlas · 前端逻辑（分类卡片导航） */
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
  var categories = [];
  var hubHost = "";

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

  /* 中文名取前两个字，英文名取首字母组合 */
  function monogram(name) {
    var clean = String(name || "?").replace(/[-_\s]+/g, " ").trim();
    if (!clean) return "?";
    var words = clean.split(" ").filter(Boolean);
    var head = words[0] || clean;
    if (isCJK(head)) return head.slice(0, 2);
    if (words.length > 1 && /[A-Za-z0-9]/.test(words[1].charAt(0))) {
      return (head.charAt(0) + words[1].charAt(0)).toUpperCase();
    }
    return head.slice(0, 2).toUpperCase();
  }

  /* 卡片右下角的坐标：自建服务看路径，外部服务看域名 */
  function coordinateOf(url) {
    try {
      var u = new URL(url);
      var host = u.host.replace(/^www\./, "");
      var p = u.pathname || "/";
      if (host === hubHost) {
        var seg = p.replace(/^\/+|\/+$/g, "");
        return seg || host;
      }
      return host;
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

  function statusOf(site) {
    if (site.status === "ok") return { cls: "ok", text: "在线" };
    if (site.status === "bad" || site.status === "down") return { cls: "bad", text: "异常" };
    if (site.status === "skipped") return { cls: "unknown", text: "未检测" };
    return { cls: "unknown", text: "未知" };
  }

  function tile(site, index) {
    var name = site.displayName || site.name || "未命名";
    var g = GRADIENTS[index % GRADIENTS.length];
    var st = statusOf(site);
    var desc = site.note || site.description || "";
    var tags = (site.tags || []).slice(0, 3);
    var tagHtml = tags.length
      ? '<span class="tile-tags">' + tags.map(function (t) {
          return '<span class="chip">' + esc(t) + "</span>";
        }).join("") + "</span>"
      : "";
    return (
      '<a class="tile" href="' + esc(site.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(name) + ' · 新标签打开">' +
        '<span class="tile-head">' +
          '<span class="tile-icon" style="background:linear-gradient(135deg,' + g[0] + "," + g[1] + ')">' + esc(monogram(name)) + "</span>" +
          '<span class="tile-name">' + esc(name) + "</span>" +
        "</span>" +
        (desc ? '<span class="tile-desc">' + esc(desc) + "</span>" : '<span class="tile-desc"></span>') +
        '<span class="tile-foot">' +
          tagHtml +
          '<span class="tile-coord">' + esc(coordinateOf(site.url)) + "</span>" +
        "</span>" +
        '<span class="tile-beacon" title="' + st.text + '"><span class="dot ' + st.cls + '"></span></span>' +
      "</a>"
    );
  }

  /* 按配置里的分类顺序分组；配置里没有的分类排到最后 */
  function groupByCategory(list) {
    var order = [];
    var map = {};
    categories.forEach(function (c) {
      var id = c.id;
      if (!id || map[id]) return;
      map[id] = { id: id, name: c.name || id, desc: c.desc || "", items: [] };
      order.push(id);
    });
    list.forEach(function (site) {
      var id = site.category || "other";
      if (!map[id]) {
        map[id] = { id: id, name: id, desc: "", items: [] };
        order.push(id);
      }
      map[id].items.push(site);
    });
    return order
      .map(function (id) { return map[id]; })
      .filter(function (g) { return g.items.length > 0; });
  }

  function render(list) {
    if (!el.grid) return;
    var groups = groupByCategory(list);
    var counter = 0;
    el.grid.innerHTML = groups.map(function (g) {
      var tiles = g.items.map(function (site) {
        return tile(site, counter++);
      }).join("");
      return (
        '<section class="section">' +
          '<div class="section-head">' +
            '<h2 class="section-title">' + esc(g.name) + "</h2>" +
            (g.desc ? '<span class="section-desc">' + esc(g.desc) + "</span>" : "") +
            '<span class="section-count">' + g.items.length + " 个</span>" +
          "</div>" +
          '<div class="grid">' + tiles + "</div>" +
        "</section>"
      );
    }).join("");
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
    el.footMeta.textContent = "zuoshiyue · 星图 · " + n + " 个服务" + (when ? " · 更新于 " + when : "");
  }

  function load() {
    if (el.grid) {
      el.grid.innerHTML =
        '<div class="grid"><div class="skel"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    }
    fetch(DATA_URL, { cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (json) {
        sites = json.sites || [];
        categories = json.categories || [];
        try { hubHost = new URL(json.hub || "").host.replace(/^www\./, ""); } catch (e) { hubHost = ""; }
        hideState();
        render(sites);
        paintFoot(json);
        try {
          document.dispatchEvent(new CustomEvent("atlas:data", { detail: json }));
        } catch (e) { /* 顶栏 HUD 收不到就用默认定位 */ }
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
