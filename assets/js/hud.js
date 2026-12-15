/* 星图 · Atlas · 顶栏 HUD：时间 / 日期 / 天气（玻璃质感）
 *
 * 天气走 Open-Meteo（免 key、CORS 开放），定位走 ipwho.is，失败时回落到北京。
 * 结果缓存进 localStorage：天气 15 分钟、定位 24 小时。
 * 若 config/sites.config.json 里配了 weather.city，则优先使用该城市。
 */
(function () {
  "use strict";

  var LOC_KEY = "hub.hud.loc";
  var WX_KEY = "hub.hud.wx";
  var WX_TTL = 15 * 60 * 1000;
  var GEO_TTL = 24 * 3600 * 1000;
  var FALLBACK = { lat: 39.9042, lon: 116.4074, city: "北京", auto: true };
  var WEEK = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

  /* WMO 天气代码 → [中文描述, 图标类型] */
  var WMO = {
    0: ["晴", "sun"],
    1: ["大部晴朗", "partly"],
    2: ["多云", "partly"],
    3: ["阴", "cloud"],
    45: ["雾", "fog"],
    48: ["雾凇", "fog"],
    51: ["毛毛雨", "rain"],
    53: ["小雨", "rain"],
    55: ["细雨", "rain"],
    56: ["冻雨", "rain"],
    57: ["冻雨", "rain"],
    61: ["小雨", "rain"],
    63: ["中雨", "rain"],
    65: ["大雨", "rain"],
    66: ["冻雨", "rain"],
    67: ["冻雨", "rain"],
    71: ["小雪", "snow"],
    73: ["中雪", "snow"],
    75: ["大雪", "snow"],
    77: ["米雪", "snow"],
    80: ["阵雨", "rain"],
    81: ["强阵雨", "rain"],
    82: ["暴雨", "rain"],
    85: ["阵雪", "snow"],
    86: ["强阵雪", "snow"],
    95: ["雷阵雨", "thunder"],
    96: ["雷阵雨伴冰雹", "thunder"],
    99: ["强雷暴冰雹", "thunder"]
  };

  /* 天气图标：描边风格，跟站点配色保持一致 */
  var ICONS = {
    sun: '<circle cx="12" cy="12" r="4.2" stroke="#ffc857"/><path d="M12 2.6v2.4M12 19v2.4M2.6 12h2.4M19 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M18.7 5.3L17 7M7 17l-1.7 1.7" stroke="#ffc857"/>',
    partly: '<circle cx="8.6" cy="9" r="2.9" stroke="#ffc857"/><path d="M8.6 3.4v1.8M3.2 9h1.8M4.8 5.2l1.3 1.3M12.4 5.2l-1.3 1.3" stroke="#ffc857"/><path d="M7.9 18.4h8.4a3.1 3.1 0 0 0 .3-6.2 4.6 4.6 0 0 0-8.8-.8 3.6 3.6 0 0 0 .1 7z" stroke="#c3cdea"/>',
    cloud: '<path d="M7.6 18.4h8.6a3.2 3.2 0 0 0 .3-6.4 4.7 4.7 0 0 0-9-.8 3.7 3.7 0 0 0 .1 7.2z" stroke="#c3cdea"/>',
    fog: '<path d="M7.6 15.4h8.6a3.2 3.2 0 0 0 .3-6.4 4.7 4.7 0 0 0-9-.8 3.7 3.7 0 0 0 .1 7.2z" stroke="#c3cdea"/><path d="M4.8 18.6h14.4M6.8 21.2h10.4" stroke="#aab6cf"/>',
    rain: '<path d="M7.6 15.4h8.6a3.2 3.2 0 0 0 .3-6.4 4.7 4.7 0 0 0-9-.8 3.7 3.7 0 0 0 .1 7.2z" stroke="#c3cdea"/><path d="M9 18.1l-.9 2.7M12.6 18.1l-.9 2.7M16.2 18.1l-.9 2.7" stroke="#58a6ff"/>',
    snow: '<path d="M7.6 15.4h8.6a3.2 3.2 0 0 0 .3-6.4 4.7 4.7 0 0 0-9-.8 3.7 3.7 0 0 0 .1 7.2z" stroke="#c3cdea"/><path d="M8.8 19.3v2.6M7.6 19.9l2.4 1.4M10 19.9l-2.4 1.4M14.6 19.3v2.6M13.4 19.9l2.4 1.4M15.8 19.9l-2.4 1.4" stroke="#b388ff"/>',
    thunder: '<path d="M7.6 15.4h8.6a3.2 3.2 0 0 0 .3-6.4 4.7 4.7 0 0 0-9-.8 3.7 3.7 0 0 0 .1 7.2z" stroke="#c3cdea"/><path d="M13 16.2l-3.2 4.6h3.1l-.9 3.2 3.4-4.7h-3.2z" stroke="#ffd166"/>'
  };

  var el = {};
  var pinnedCity = "";
  var popOpen = false;

  function $(id) { return document.getElementById(id); }

  function pad(n) { return n < 10 ? "0" + n : "" + n; }

  function store(key, val) {
    try {
      if (val === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { /* 隐私模式下写不了，忽略 */ }
  }

  function load(key) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function getJSON(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  function num(v) {
    return typeof v === "number" && isFinite(v) ? Math.round(v) : null;
  }

  /* ── 时钟 ─────────────────────────────── */
  function renderClock() {
    var d = new Date();
    if (el.tH) el.tH.textContent = pad(d.getHours());
    if (el.tM) el.tM.textContent = pad(d.getMinutes());
    if (el.tS) el.tS.textContent = pad(d.getSeconds());
    if (el.tDate) el.tDate.textContent = (d.getMonth() + 1) + "月" + d.getDate() + "日 " + WEEK[d.getDay()];
  }

  /* ── 定位 ─────────────────────────────── */
  function ipLoc() {
    return getJSON("https://ipwho.is/").then(function (j) {
      if (!j || j.success === false || typeof j.latitude !== "number") throw new Error("ip 定位失败");
      return { lat: j.latitude, lon: j.longitude, city: j.city || j.region || "当前位置", auto: true };
    }).catch(function () {
      /* 主源被限流时换备用源 */
      return getJSON("https://ipapi.co/json/").then(function (j) {
        if (!j || typeof j.latitude !== "number") throw new Error("备用 ip 定位失败");
        return { lat: j.latitude, lon: j.longitude, city: j.city || j.region || "当前位置", auto: true };
      });
    }).then(localize);
  }

  function hasCJK(s) {
    return /[\u4e00-\u9fa5]/.test(String(s || ""));
  }

  /* IP 接口给的是英文地名，借地理编码接口换成中文显示名 */
  function localize(loc) {
    if (!loc || !loc.city) return Promise.resolve(loc);
    return geoLoc(loc.city).then(function (g) {
      return { lat: loc.lat, lon: loc.lon, city: g.city, auto: loc.auto };
    }).catch(function () {
      return loc;
    });
  }

  function geoLoc(name) {
    var url = "https://geocoding-api.open-meteo.com/v1/search?count=1&language=zh&format=json&name=" + encodeURIComponent(name);
    return getJSON(url).then(function (j) {
      var r = (j.results || [])[0];
      if (!r) throw new Error("没找到这个城市");
      return { lat: r.latitude, lon: r.longitude, city: r.name, auto: false };
    });
  }

  /* IP 定位失败时的兜底：按浏览器时区粗略猜一个城市 */
  var TZ_MAP = {
    "Asia/Shanghai": ["北京", 39.9042, 116.4074],
    "Asia/Chongqing": ["重庆", 29.5630, 106.5516],
    "Asia/Harbin": ["哈尔滨", 45.8038, 126.5349],
    "Asia/Urumqi": ["乌鲁木齐", 43.8256, 87.6168],
    "Asia/Kashgar": ["喀什", 39.4704, 75.9898],
    "Asia/Hong_Kong": ["香港", 22.3193, 114.1694],
    "Asia/Macau": ["澳门", 22.1987, 113.5439],
    "Asia/Taipei": ["台北", 25.0330, 121.5654],
    "Asia/Tokyo": ["东京", 35.6762, 139.6503],
    "Asia/Seoul": ["首尔", 37.5665, 126.9780],
    "Asia/Singapore": ["新加坡", 1.3521, 103.8198],
    "Asia/Bangkok": ["曼谷", 13.7563, 100.5018],
    "Europe/London": ["伦敦", 51.5072, -0.1276],
    "Europe/Paris": ["巴黎", 48.8566, 2.3522],
    "Europe/Berlin": ["柏林", 52.5200, 13.4050],
    "Europe/Moscow": ["莫斯科", 55.7558, 37.6173],
    "America/New_York": ["纽约", 40.7128, -74.0060],
    "America/Los_Angeles": ["洛杉矶", 34.0522, -118.2437],
    "America/Chicago": ["芝加哥", 41.8781, -87.6298],
    "Australia/Sydney": ["悉尼", -33.8688, 151.2093]
  };

  function tzLoc() {
    var tz = "";
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { tz = ""; }
    var hit = TZ_MAP[tz];
    if (!hit) return null;
    return { lat: hit[1], lon: hit[2], city: hit[0], auto: true, approx: true };
  }

  function saveLoc(loc) {
    loc.at = Date.now();
    store(LOC_KEY, loc);
  }

  function resolveLoc() {
    var cached = load(LOC_KEY);
    if (cached && typeof cached.lat === "number") {
      if (!cached.auto) return Promise.resolve(cached);
      /* 时区猜出来的位置只当临时值，很快会再试真实定位 */
      var ttl = cached.approx ? GEO_TTL / 12 : GEO_TTL;
      if (Date.now() - (cached.at || 0) < ttl) {
        /* 老缓存里可能是英文地名，顺手换成中文 */
        if (!hasCJK(cached.city)) {
          return localize(cached).then(function (loc) {
            saveLoc(loc);
            return loc;
          });
        }
        return Promise.resolve(cached);
      }
      return ipLoc()
        .then(function (loc) { saveLoc(loc); return loc; })
        .catch(function () { return cached; });
    }
    if (pinnedCity) {
      return geoLoc(pinnedCity)
        .then(function (loc) { saveLoc(loc); return loc; })
        .catch(function () { return fallbackLoc(); });
    }
    return fallbackLoc();
  }

  function fallbackLoc() {
    return ipLoc()
      .then(function (loc) { saveLoc(loc); return loc; })
      .catch(function () {
        var guess = tzLoc();
        if (guess) { saveLoc(guess); return guess; }
        return FALLBACK;
      });
  }

  /* ── 天气 ─────────────────────────────── */
  function fetchWx(loc) {
    var url = "https://api.open-meteo.com/v1/forecast?latitude=" + loc.lat + "&longitude=" + loc.lon +
      "&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code" +
      "&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1";
    return getJSON(url).then(function (j) {
      var c = j.current || {};
      var daily = j.daily || {};
      var info = WMO[c.weather_code] || ["未知", "cloud"];
      return {
        temp: num(c.temperature_2m),
        feels: num(c.apparent_temperature),
        hum: num(c.relative_humidity_2m),
        desc: info[0],
        kind: info[1],
        hi: num((daily.temperature_2m_max || [])[0]),
        lo: num((daily.temperature_2m_min || [])[0]),
        city: loc.city,
        at: Date.now()
      };
    });
  }

  function iconSvg(kind) {
    var body = ICONS[kind] || ICONS.cloud;
    return '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke-width="1.6" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + "</svg>";
  }

  function renderWx(wx) {
    if (!wx) return;
    if (el.wxIco) el.wxIco.innerHTML = iconSvg(wx.kind);
    if (el.wxTemp) el.wxTemp.textContent = (wx.temp === null ? "--" : wx.temp) + "°";
    if (el.wxDesc) el.wxDesc.textContent = wx.desc;
    if (el.wxCity) el.wxCity.textContent = wx.city;
    if (el.wxBtn) {
      var tip = wx.city + " · " + (wx.temp === null ? "--" : wx.temp) + "° " + wx.desc;
      if (wx.feels !== null) tip += " · 体感 " + wx.feels + "°";
      if (wx.hum !== null) tip += " · 湿度 " + wx.hum + "%";
      if (wx.lo !== null && wx.hi !== null) tip += " · 今日 " + wx.lo + "°/" + wx.hi + "°";
      el.wxBtn.title = tip + "（点击切换城市）";
    }
  }

  function renderWxError(err) {
    if (el.wxTemp) el.wxTemp.textContent = "--°";
    if (el.wxDesc) el.wxDesc.textContent = "天气不可用";
    if (el.wxCity) el.wxCity.textContent = "离线";
    if (el.wxBtn) el.wxBtn.title = "天气获取失败：" + ((err && err.message) || "网络异常");
  }

  function refreshWx(force) {
    var cached = load(WX_KEY);
    if (!force && cached && Date.now() - (cached.at || 0) < WX_TTL) {
      renderWx(cached);
      return Promise.resolve(cached);
    }
    return resolveLoc().then(function (loc) {
      return fetchWx(loc).then(function (wx) {
        store(WX_KEY, wx);
        renderWx(wx);
        return wx;
      });
    }).catch(function (err) {
      renderWxError(err);
    });
  }

  /* ── 城市选择弹层 ─────────────────────── */
  function openPop() {
    if (!el.pop) return;
    popOpen = true;
    el.pop.classList.add("is-open");
    el.pop.setAttribute("aria-hidden", "false");
    if (el.cityInput) {
      el.cityInput.value = "";
      el.cityInput.focus();
    }
    if (el.cityList) el.cityList.innerHTML = "";
    searchCity("");
  }

  function closePop() {
    if (!el.pop) return;
    popOpen = false;
    el.pop.classList.remove("is-open");
    el.pop.setAttribute("aria-hidden", "true");
  }

  function searchCity(name) {
    if (!el.cityList) return;
    if (!name) {
      el.cityList.innerHTML = '<div class="hud-pop-empty">输入城市名，或点下面的「自动定位」</div>';
      return;
    }
    var url = "https://geocoding-api.open-meteo.com/v1/search?count=6&language=zh&format=json&name=" + encodeURIComponent(name);
    getJSON(url).then(function (j) {
      var results = j.results || [];
      if (!results.length) {
        el.cityList.innerHTML = '<div class="hud-pop-empty">没找到这个城市</div>';
        return;
      }
      el.cityList.innerHTML = "";
      results.forEach(function (r) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "hud-pop-item";
        var where = [r.admin1, r.country].filter(Boolean).join(" · ");
        btn.innerHTML = "<span>" + r.name + "</span><small>" + where + "</small>";
        btn.addEventListener("click", function () {
          saveLoc({ lat: r.latitude, lon: r.longitude, city: r.name, auto: false });
          store(WX_KEY, null);
          closePop();
          refreshWx(true);
        });
        el.cityList.appendChild(btn);
      });
    }).catch(function () {
      el.cityList.innerHTML = '<div class="hud-pop-empty">搜索失败，检查网络</div>';
    });
  }

  function setupPop() {
    if (!el.pop) return;
    if (el.wxBtn) {
      el.wxBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        if (popOpen) closePop();
        else openPop();
      });
    }
    if (el.cityInput) {
      el.cityInput.addEventListener("input", function () {
        searchCity(el.cityInput.value.trim());
      });
      el.cityInput.addEventListener("click", function (e) { e.stopPropagation(); });
    }
    if (el.cityList) {
      el.cityList.addEventListener("click", function (e) { e.stopPropagation(); });
    }
    if (el.cityAuto) {
      el.cityAuto.addEventListener("click", function (e) {
        e.stopPropagation();
        store(LOC_KEY, null);
        store(WX_KEY, null);
        closePop();
        refreshWx(true);
      });
    }
    if (el.wxRefresh) {
      el.wxRefresh.addEventListener("click", function (e) {
        e.stopPropagation();
        store(WX_KEY, null);
        closePop();
        refreshWx(true);
      });
    }
    document.addEventListener("click", function () {
      if (popOpen) closePop();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && popOpen) closePop();
    });
  }

  /* ── 启动 ─────────────────────────────── */
  function init() {
    el = {
      tH: $("tH"),
      tM: $("tM"),
      tS: $("tS"),
      tDate: $("tDate"),
      wxBtn: $("wxBtn"),
      wxIco: $("wxIco"),
      wxTemp: $("wxTemp"),
      wxDesc: $("wxDesc"),
      wxCity: $("wxCity"),
      pop: $("hudPop"),
      cityInput: $("cityInput"),
      cityList: $("cityList"),
      cityAuto: $("cityAuto"),
      wxRefresh: $("wxRefresh")
    };
    if (!el.tH && !el.wxBtn) return;

    renderClock();
    setInterval(renderClock, 1000);

    setupPop();
    refreshWx(false);
    setInterval(function () { refreshWx(true); }, 10 * 60 * 1000);

    /* 清单里配了固定城市就以它为准（app.js 拿到 data/sites.json 后广播） */
    document.addEventListener("atlas:data", function (e) {
      var json = (e && e.detail) || {};
      var cfg = json.weather || {};
      var city = cfg.city || "";
      if (city && city !== pinnedCity) {
        pinnedCity = city;
        var loc = load(LOC_KEY);
        if (!loc || loc.auto || loc.city !== city) {
          store(LOC_KEY, null);
          store(WX_KEY, null);
          refreshWx(true);
        }
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
