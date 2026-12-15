/* 星图 · Atlas · 星台仪表舱（时钟 / 日期 / 农历节气 / 天气） */
(function () {
  "use strict";

  var SVGNS = "http://www.w3.org/2000/svg";
  var CITY_KEY = "hub.city";
  var WX_KEY = "hub.wx";
  var WX_TTL = 15 * 60 * 1000;          /* 天气缓存 15 分钟 */
  var DEFAULT_CITY = { lat: 39.9042, lon: 116.4074, name: "北京" };

  var el = {};
  var city = null;        /* { lat, lon, name, tz } */
  var pinnedCity = "";     /* 站点配置里指定的固定城市 */
  var wx = null;          /* 最近一次天气数据 */
  var wxTimer = null;
  var searchTimer = null;
  var dialParts = null;   /* 表盘各部件引用 */

  /* ── 小工具 ─────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function svgEl(name, attrs) {
    var n = document.createElementNS(SVGNS, name);
    for (var k in attrs) {
      if (Object.prototype.hasOwnProperty.call(attrs, k)) n.setAttribute(k, attrs[k]);
    }
    return n;
  }
  function store(key, val) {
    try {
      if (val === undefined) { return JSON.parse(localStorage.getItem(key) || "null"); }
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { /* 隐私模式下存不了，忽略 */ }
    return null;
  }

  /* ── 农历 / 节气 ─────────────────────────── */
  /* 1900-2100 农历压缩表：低 4 位闰月天数，12 位各月大小，第 17 位闰月是否 30 天 */
  var LUNAR_INFO = [
    0x04bd8,0x04ae0,0x0a570,0x054d5,0x0d260,0x0d950,0x16554,0x056a0,0x09ad0,0x055d2,
    0x04ae0,0x0a5b6,0x0a4d0,0x0d250,0x1d255,0x0b540,0x0d6a0,0x0ada2,0x095b0,0x14977,
    0x04970,0x0a4b0,0x0b4b5,0x06a50,0x06d40,0x1ab54,0x02b60,0x09570,0x052f2,0x04970,
    0x06566,0x0d4a0,0x0ea50,0x06e95,0x05ad0,0x02b60,0x186e3,0x092e0,0x1c8d7,0x0c950,
    0x0d4a0,0x1d8a6,0x0b550,0x056a0,0x1a5b4,0x025d0,0x092d0,0x0d2b2,0x0a950,0x0b557,
    0x06ca0,0x0b550,0x15355,0x04da0,0x0a5b0,0x14573,0x052b0,0x0a9a8,0x0e950,0x06aa0,
    0x0aea6,0x0ab50,0x04b60,0x0aae4,0x0a570,0x05260,0x0f263,0x0d950,0x05b57,0x056a0,
    0x096d0,0x04dd5,0x04ad0,0x0a4d0,0x0d4d4,0x0d250,0x0d558,0x0b540,0x0b6a0,0x195a6,
    0x095b0,0x049b0,0x0a974,0x0a4b0,0x0b27a,0x06a50,0x06d40,0x0af46,0x0ab60,0x09570,
    0x04af5,0x04970,0x064b0,0x074a3,0x0ea50,0x06b58,0x05ac0,0x0ab60,0x096d5,0x092e0,
    0x0c960,0x0d954,0x0d4a0,0x0da50,0x07552,0x056a0,0x0abb7,0x025d0,0x092d0,0x0cab5,
    0x0a950,0x0b4a0,0x0baa4,0x0ad50,0x055d9,0x04ba0,0x0a5b0,0x15176,0x052b0,0x0a930,
    0x07954,0x06aa0,0x0ad50,0x05b52,0x04b60,0x0a6e6,0x0a4e0,0x0d260,0x0ea65,0x0d530,
    0x05aa0,0x076a3,0x096d0,0x04afb,0x04ad0,0x0a4d0,0x1d0b6,0x0d250,0x0d520,0x0dd45,
    0x0b5a0,0x056d0,0x055b2,0x049b0,0x0a577,0x0a4b0,0x0aa50,0x1b255,0x06d20,0x0ada0,
    0x14b63,0x09370,0x049f8,0x04970,0x064b0,0x168a6,0x0ea50,0x06b20,0x1a6c4,0x0aae0,
    0x0a2e0,0x0d2e3,0x0c960,0x0d557,0x0d4a0,0x0da50,0x05d55,0x056a0,0x0a6d0,0x055d4,
    0x052d0,0x0a9b8,0x0a950,0x0b4a0,0x0b6a6,0x0ad50,0x055a0,0x0aba4,0x0a5b0,0x052b0,
    0x0b273,0x06930,0x07337,0x06aa0,0x0ad50,0x14b55,0x04b60,0x0a570,0x054e4,0x0d160,
    0x0e968,0x0d520,0x0daa0,0x16aa6,0x056d0,0x04ae0,0x0a9d4,0x0a2d0,0x0d150,0x0f252,
    0x0d520
  ];
  var TERMS = ["小寒","大寒","立春","雨水","惊蛰","春分","清明","谷雨","立夏","小满","芒种","夏至",
               "小暑","大暑","立秋","处暑","白露","秋分","寒露","霜降","立冬","小雪","大雪","冬至"];
  var S_TERM = [0,21208,42467,63836,85337,107014,128867,150921,173149,195551,218072,240693,
                263343,285989,308563,331033,353350,375494,397447,419210,440795,462224,483532,504758];
  var L_MONTH = ["正月","二月","三月","四月","五月","六月","七月","八月","九月","十月","冬月","腊月"];
  var L_DAY = ["初一","初二","初三","初四","初五","初六","初七","初八","初九","初十",
               "十一","十二","十三","十四","十五","十六","十七","十八","十九","二十",
               "廿一","廿二","廿三","廿四","廿五","廿六","廿七","廿八","廿九","三十"];
  var GAN = ["甲","乙","丙","丁","戊","己","庚","辛","壬","癸"];
  var ZHI = ["子","丑","寅","卯","辰","巳","午","未","申","酉","戌","亥"];
  var ANIMAL = ["鼠","牛","虎","兔","龙","蛇","马","羊","猴","鸡","狗","猪"];

  function lYearDays(y) {
    var sum = 348;
    for (var i = 0x8000; i > 0x8; i >>= 1) { sum += (LUNAR_INFO[y - 1900] & i) ? 1 : 0; }
    return sum + leapDays(y);
  }
  function leapMonth(y) { return LUNAR_INFO[y - 1900] & 0xf; }
  function leapDays(y) {
    if (!leapMonth(y)) return 0;
    return (LUNAR_INFO[y - 1900] & 0x10000) ? 30 : 29;
  }
  function monthDays(y, m) {
    return (LUNAR_INFO[y - 1900] & (0x10000 >> m)) ? 30 : 29;
  }

  /* 公历 → 农历 */
  function solar2lunar(y, m, d) {
    var offset = Math.floor((new Date(y, m - 1, d) - new Date(1900, 0, 31)) / 86400000);
    var i, temp = 0;
    for (i = 1900; i < 2101 && offset > 0; i++) {
      temp = lYearDays(i);
      offset -= temp;
    }
    if (offset < 0) { offset += temp; i--; }
    var year = i;
    var leap = leapMonth(i);
    var isLeap = false;
    for (i = 1; i < 13 && offset > 0; i++) {
      if (leap > 0 && i === leap + 1 && !isLeap) {
        i--; isLeap = true; temp = leapDays(year);
      } else {
        temp = monthDays(year, i);
      }
      if (isLeap && i === leap + 1) { isLeap = false; }
      offset -= temp;
    }
    if (offset === 0 && leap > 0 && i === leap + 1) {
      if (isLeap) { isLeap = false; } else { isLeap = true; i--; }
    }
    if (offset < 0) { offset += temp; i--; }
    var gz = (y - 1864) % 60;
    return {
      monthName: (isLeap ? "闰" : "") + L_MONTH[i - 1],
      dayName: L_DAY[offset],
      ganzhi: GAN[gz % 10] + ZHI[gz % 12],
      animal: ANIMAL[gz % 12]
    };
  }

  /* 第 n 个节气落在当月几日 */
  function termDay(y, n) {
    var ms = 31556925974.7 * (y - 1900) + S_TERM[n] * 60000 + Date.UTC(1900, 0, 6, 2, 5);
    return new Date(ms).getUTCDate();
  }
  /* 今天是不是节气；不是的话，下一个节气还有几天 */
  function termInfo(y, m, d) {
    var i, days;
    for (i = 0; i < 24; i++) {
      var tm = Math.floor(i / 2) + 1;
      var td = termDay(y, i);
      if (tm !== m) continue;
      if (td === d) return { today: TERMS[i], days: 0 };
      if (td > d) {
        days = td - d;
        return { today: null, next: TERMS[i], days: days };
      }
    }
    /* 本月没有剩余节气，看下个月 */
    for (i = 0; i < 24; i++) {
      var tm2 = Math.floor(i / 2) + 1;
      var td2 = termDay(y, i);
      if (tm2 > m) {
        var dim = new Date(y, tm2, 0).getDate();
        return { today: null, next: TERMS[i], days: (dim - d) + td2 };
      }
    }
    return { today: null, next: TERMS[0], days: null };
  }

  /* ── 问候语 ─────────────────────────────── */
  function greeting(h) {
    if (h < 5) return "夜深了";
    if (h < 9) return "早上好";
    if (h < 11) return "上午好";
    if (h < 13) return "中午好";
    if (h < 18) return "下午好";
    if (h < 23) return "晚上好";
    return "夜深了";
  }

  /* ── 表盘 ───────────────────────────────── */
  var R_DAY = 84;   /* 日弧半径 */
  var R_MIN = 74;   /* 分钟刻度半径 */
  var DIAL = { cx: 100, cy: 100 };

  function buildDial() {
    var svg = el.dial;
    if (!svg) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    var defs = svgEl("defs", {});
    var grad = svgEl("linearGradient", { id: "arcGrad", gradientUnits: "userSpaceOnUse", x1: "10", y1: "10", x2: "190", y2: "190" });
    [["0%", "#f0883e"], ["50%", "#7c8cff"], ["100%", "#b388ff"]].forEach(function (st) {
      grad.appendChild(svgEl("stop", { offset: st[0], "stop-color": st[1] }));
    });
    defs.appendChild(grad);
    svg.appendChild(defs);

    /* 底圈 */
    svg.appendChild(svgEl("circle", { cx: DIAL.cx, cy: DIAL.cy, r: R_DAY, class: "dial-track" }));

    /* 白昼弧（整段）与已过的白昼（亮段），pathLength=360 让单位变成角度 */
    var dayArc = svgEl("circle", {
      cx: DIAL.cx, cy: DIAL.cy, r: R_DAY, pathLength: "360",
      transform: "rotate(-90 " + DIAL.cx + " " + DIAL.cy + ")",
      class: "dial-arc"
    });
    svg.appendChild(dayArc);
    var dayArcNow = svgEl("circle", {
      cx: DIAL.cx, cy: DIAL.cy, r: R_DAY, pathLength: "360",
      transform: "rotate(-90 " + DIAL.cx + " " + DIAL.cy + ")",
      class: "dial-arc dial-arc-now"
    });
    svg.appendChild(dayArcNow);

    /* 24 小时刻度：0 点在正上方，顺时针 */
    var ticks = [];
    for (var h = 0; h < 24; h++) {
      var major = h % 6 === 0;
      var a = (h / 24) * Math.PI * 2 - Math.PI / 2;
      var r1 = major ? R_DAY + 4 : R_DAY + 2;
      var line = svgEl("line", {
        x1: DIAL.cx + Math.cos(a) * r1,
        y1: DIAL.cy + Math.sin(a) * r1,
        x2: DIAL.cx + Math.cos(a) * (R_DAY + 8),
        y2: DIAL.cy + Math.sin(a) * (R_DAY + 8),
        class: major ? "dial-hr major" : "dial-hr"
      });
      svg.appendChild(line);
      ticks.push(line);
    }

    /* 60 分钟刻度环 */
    var minTicks = [];
    for (var m = 0; m < 60; m++) {
      var am = (m / 60) * Math.PI * 2 - Math.PI / 2;
      var mr = m % 5 === 0 ? R_MIN - 5 : R_MIN - 3;
      var t = svgEl("line", {
        x1: DIAL.cx + Math.cos(am) * mr,
        y1: DIAL.cy + Math.sin(am) * mr,
        x2: DIAL.cx + Math.cos(am) * R_MIN,
        y2: DIAL.cy + Math.sin(am) * R_MIN,
        class: "dial-min"
      });
      svg.appendChild(t);
      minTicks.push(t);
    }

    /* 日出 / 日落 标记 */
    var sunUp = svgEl("circle", { cx: 0, cy: 0, r: 3.2, class: "dial-sunrise" });
    var sunDown = svgEl("circle", { cx: 0, cy: 0, r: 3.2, class: "dial-sunset" });
    svg.appendChild(sunUp);
    svg.appendChild(sunDown);

    /* 当前时刻的光点 */
    var nowDot = svgEl("circle", { cx: DIAL.cx, cy: DIAL.cy - R_DAY, r: 4, class: "dial-now" });
    svg.appendChild(nowDot);

    dialParts = { dayArc: dayArc, dayArcNow: dayArcNow, minTicks: minTicks, sunUp: sunUp, sunDown: sunDown, nowDot: nowDot };
  }

  /* 把 0-24 的时刻映射成表盘角度（0 点在正上方，顺时针） */
  function angleOf(hourFloat) {
    return (hourFloat / 24) * 360 - 90;
  }
  function placeDot(node, hourFloat, radius) {
    var a = angleOf(hourFloat) * Math.PI / 180;
    node.setAttribute("cx", DIAL.cx + Math.cos(a) * radius);
    node.setAttribute("cy", DIAL.cy + Math.sin(a) * radius);
  }

  /* 城市当地的 HH:MM（表盘上画的是"当地天色"） */
  function cityHours(tz) {
    if (!tz) {
      var n = new Date();
      return n.getHours() + n.getMinutes() / 60 + n.getSeconds() / 3600;
    }
    try {
      var parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: tz, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
      }).formatToParts(new Date());
      var map = {};
      parts.forEach(function (p) { map[p.type] = p.value; });
      var h = parseInt(map.hour, 10);
      if (h === 24) h = 0;
      return h + parseInt(map.minute, 10) / 60 + parseInt(map.second, 10) / 3600;
    } catch (e) {
      var n2 = new Date();
      return n2.getHours() + n2.getMinutes() / 60;
    }
  }

  /* ── 天气图标 ───────────────────────────── */
  var ICONS = {
    sun: '<circle cx="12" cy="12" r="4.1" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.4 5.4l1.7 1.7M16.9 16.9l1.7 1.7M18.6 5.4l-1.7 1.7M7.1 16.9l-1.7 1.7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    partly: '<circle cx="8.6" cy="8" r="3.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8.6 2.6v1.6M4 8H2.4M4.9 4.4 3.7 3.2M14.8 8h-1.6M12.4 4.4l1.2-1.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M9.4 19.4h7.4a3.3 3.3 0 0 0 .2-6.6 4.6 4.6 0 0 0-8.9-1.1 3.4 3.4 0 0 0 1.3 7.7z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
    cloud: '<path d="M7.4 19h9.3a3.6 3.6 0 0 0 .3-7.2 5.2 5.2 0 0 0-10-1.3A3.7 3.7 0 0 0 7.4 19z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    overcast: '<path d="M6.6 15.4h7.6a3.1 3.1 0 0 0 .3-6.2 4.5 4.5 0 0 0-8.7-1.1 3.2 3.2 0 0 0 .8 7.3z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" opacity=".75"/><path d="M9.2 19.6h8.1a3.4 3.4 0 0 0 .3-6.8 4.9 4.9 0 0 0-9.5-1.2 3.5 3.5 0 0 0 1.1 8z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    rain: '<path d="M7.4 15.6h9.3a3.6 3.6 0 0 0 .3-7.2 5.2 5.2 0 0 0-10-1.3A3.7 3.7 0 0 0 7.4 15.6z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8.6 18.2l-.9 2.4M12 18.2l-.9 2.4M15.4 18.2l-.9 2.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    drizzle: '<path d="M7.4 15.6h9.3a3.6 3.6 0 0 0 .3-7.2 5.2 5.2 0 0 0-10-1.3A3.7 3.7 0 0 0 7.4 15.6z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9 18.4v1.4M12.2 18.4v1.4M15.4 18.4v1.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    snow: '<path d="M7.4 15.2h9.3a3.6 3.6 0 0 0 .3-7.2 5.2 5.2 0 0 0-10-1.3A3.7 3.7 0 0 0 7.4 15.2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8.8 19.4v2M7.6 20.4h2.4M12 19v2.4M10.8 20.2h2.4M15.2 19.4v2M14 20.4h2.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
    sleet: '<path d="M7.4 15.4h9.3a3.6 3.6 0 0 0 .3-7.2 5.2 5.2 0 0 0-10-1.3A3.7 3.7 0 0 0 7.4 15.4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8.6 18l-.7 2.2M15.4 18l-.7 2.2M12 18v2.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    fog: '<path d="M4 9.4h11M7 12.6h13M4 15.8h10M8 19h11" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    storm: '<path d="M7.4 14.8h9.3a3.6 3.6 0 0 0 .3-7.2 5.2 5.2 0 0 0-10-1.3A3.7 3.7 0 0 0 7.4 14.8z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M13.2 16.2l-3 4.2h2.6l-1.8 3.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'
  };
  var WX_MAP = {
    0: ["晴", "sun"], 1: ["少云", "partly"], 2: ["多云", "partly"], 3: ["阴", "overcast"],
    45: ["雾", "fog"], 48: ["雾凇", "fog"],
    51: ["毛毛雨", "drizzle"], 53: ["毛毛雨", "drizzle"], 55: ["毛毛雨", "drizzle"],
    56: ["冻雨", "sleet"], 57: ["冻雨", "sleet"],
    61: ["小雨", "rain"], 63: ["中雨", "rain"], 65: ["大雨", "rain"],
    66: ["冻雨", "sleet"], 67: ["冻雨", "sleet"],
    71: ["小雪", "snow"], 73: ["中雪", "snow"], 75: ["大雪", "snow"], 77: ["米雪", "snow"],
    80: ["阵雨", "rain"], 81: ["阵雨", "rain"], 82: ["暴雨", "rain"],
    85: ["阵雪", "snow"], 86: ["阵雪", "snow"],
    95: ["雷阵雨", "storm"], 96: ["雷阵雨", "storm"], 99: ["雷暴冰雹", "storm"]
  };

  /* ── 天气拉取 ───────────────────────────── */
  function weatherUrl(c, extra) {
    return "https://api.open-meteo.com/v1/forecast?latitude=" + c.lat +
      "&longitude=" + c.lon +
      "&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,is_day" +
      "&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset" +
      (extra || "") +
      "&timezone=auto&forecast_days=1";
  }

  function fetchWeather(c) {
    var url = weatherUrl(c, "&hourly=temperature_2m");
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  /* 读缓存，过期就重新拉 */
  function loadWeather(c) {
    var cached = store(WX_KEY);
    if (cached && cached.lat === c.lat && cached.lon === c.lon && Date.now() - cached.ts < WX_TTL) {
      wx = cached.data;
      paintWeather();
      refreshWeather(c);
      return;
    }
    paintWeatherLoading();
    refreshWeather(c);
  }

  function refreshWeather(c) {
    fetchWeather(c).then(function (data) {
      wx = data;
      store(WX_KEY, { lat: c.lat, lon: c.lon, ts: Date.now(), data: data });
      paintWeather();
      paintDial();
      if (wxTimer) clearInterval(wxTimer);
      wxTimer = setInterval(function () { refreshWeather(c); }, 15 * 60 * 1000);
    }).catch(function (err) {
      paintWeatherError(err);
    });
  }

  function paintWeatherLoading() {
    if (el.wxDesc) el.wxDesc.textContent = "正在获取天气…";
  }

  function paintWeatherError(err) {
    if (el.wxDesc) el.wxDesc.textContent = "天气获取失败，稍后重试";
    if (el.wxIcon) el.wxIcon.innerHTML = '<svg viewBox="0 0 24 24" width="34" height="34">' + ICONS.fog + "</svg>";
    if (el.wxTemp) el.wxTemp.innerHTML = "--<span class=\"wx-deg\">°</span>";
    if (el.wxFeel) el.wxFeel.textContent = "--°";
    if (el.wxHum) el.wxHum.textContent = "--%";
    if (el.wxWind) el.wxWind.textContent = "--";
    if (el.wxDay) el.wxDay.textContent = "--";
    if (el.wxSpark) el.wxSpark.innerHTML = "";
    if (el.chipTemp) el.chipTemp.textContent = "--°";
    if (el.chipIco) {
      el.chipIco.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14">' + ICONS.fog + "</svg>";
      el.chipIco.className = "chip-ico";
    }
  }

  /* 把天气画出来 */
  function paintWeather() {
    if (!wx || !wx.current) return;
    var cur = wx.current;
    var day = wx.daily || {};
    var code = cur.weather_code;
    var meta = WX_MAP[code] || ["未知", "cloud"];

    if (el.wxIcon) {
      el.wxIcon.innerHTML = '<svg viewBox="0 0 24 24" width="34" height="34">' + (ICONS[meta[1]] || ICONS.cloud) + "</svg>";
      el.wxIcon.className = "wx-icon wx-" + meta[1];
    }
    if (el.chipIco) {
      el.chipIco.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14">' + (ICONS[meta[1]] || ICONS.cloud) + "</svg>";
      el.chipIco.className = "chip-ico wx-" + meta[1];
    }
    if (el.chipTemp) el.chipTemp.textContent = Math.round(cur.temperature_2m) + "°";
    if (el.wxTemp) {
      el.wxTemp.innerHTML = Math.round(cur.temperature_2m) + "<span class=\"wx-deg\">°</span>";
    }
    if (el.wxDesc) {
      var dayMax = day.temperature_2m_max ? Math.round(day.temperature_2m_max[0]) : null;
      var dayMin = day.temperature_2m_min ? Math.round(day.temperature_2m_min[0]) : null;
      el.wxDesc.textContent = meta[0] + (dayMax !== null ? " · " + dayMin + "° / " + dayMax + "°" : "");
    }
    if (el.wxFeel) el.wxFeel.textContent = Math.round(cur.apparent_temperature) + "°";
    if (el.wxHum) el.wxHum.textContent = cur.relative_humidity_2m + "%";
    if (el.wxWind) el.wxWind.textContent = Math.round(cur.wind_speed_10m) + " km/h";

    /* 日出日落 */
    var sunrise = (day.sunrise && day.sunrise[0] || "").split("T")[1] || "";
    var sunset = (day.sunset && day.sunset[0] || "").split("T")[1] || "";
    if (el.wxSunrise) el.wxSunrise.textContent = sunrise ? sunrise.slice(0, 5) : "--:--";
    if (el.wxSunset) el.wxSunset.textContent = sunset ? sunset.slice(0, 5) : "--:--";

    var hours = dayLength(sunrise, sunset);
    if (el.wxDay) el.wxDay.textContent = hours || "--";

    /* 白昼进度条 */
    if (el.wxSunFill) {
      var pct = 0;
      if (sunrise && sunset) {
        var nowMin = new Date().getHours() * 60 + new Date().getMinutes();
        var s = toMinutes(sunrise), e = toMinutes(sunset);
        if (e > s) pct = clamp((nowMin - s) / (e - s), 0, 1) * 100;
      }
      el.wxSunFill.style.width = pct.toFixed(1) + "%";
    }

    paintSpark();
  }

  function toMinutes(hhmm) {
    var p = String(hhmm).split(":");
    return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
  }
  function dayLength(sunrise, sunset) {
    if (!sunrise || !sunset) return "";
    var m = toMinutes(sunset) - toMinutes(sunrise);
    if (m <= 0) return "";
    var h = Math.floor(m / 60), mm = m % 60;
    return h + "h" + pad(mm);
  }

  /* 一日温度曲线 */
  function paintSpark() {
    if (!el.wxSpark) return;
    var hourly = wx.hourly;
    if (!hourly || !hourly.temperature_2m || !hourly.temperature_2m.length) { el.wxSpark.innerHTML = ""; return; }
    var vals = hourly.temperature_2m;
    var W = 240, H = 44, PAD = 4;
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (max - min < 1) { max = min + 1; }
    var step = W / (vals.length - 1);
    var pts = vals.map(function (v, i) {
      var x = i * step;
      var y = PAD + (H - PAD * 2) * (1 - (v - min) / (max - min));
      return x.toFixed(1) + "," + y.toFixed(1);
    });
    var now = new Date();
    var nowIdx = clamp(now.getHours(), 0, vals.length - 1);
    var nx = nowIdx * step;
    var ny = PAD + (H - PAD * 2) * (1 - (vals[nowIdx] - min) / (max - min));

    var defs = '<defs><linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#7c8cff" stop-opacity=".38"/>' +
      '<stop offset="100%" stop-color="#7c8cff" stop-opacity="0"/></linearGradient></defs>';
    el.wxSpark.innerHTML = defs +
      '<path d="M0,' + H + " L" + pts.join(" L") + " L" + W + "," + H + ' Z" fill="url(#sparkFill)"/>' +
      '<polyline points="' + pts.join(" ") + '" fill="none" stroke="#7c8cff" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<circle cx="' + nx.toFixed(1) + '" cy="' + ny.toFixed(1) + '" r="2.6" fill="#fff" stroke="#7c8cff" stroke-width="1.4" vector-effect="non-scaling-stroke"/>';
  }

  /* ── 表盘随时间刷新 ─────────────────────── */
  function paintDial() {
    if (!dialParts) return;
    var now = new Date();
    var localH = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
    var ch = city ? cityHours(city.tz) : localH;

    /* 白昼弧 */
    var day = (wx && wx.daily) ? wx.daily : null;
    var sunrise = day && day.sunrise ? day.sunrise[0].split("T")[1] : "";
    var sunset = day && day.sunset ? day.sunset[0].split("T")[1] : "";
    if (sunrise && sunset) {
      var s = toMinutes(sunrise) / 60, e = toMinutes(sunset) / 60;
      var len = (e - s) / 24 * 360;
      var start = angleOf(s) + 90;   /* rotate(-90) 之后的角度偏移 */
      dialParts.dayArc.setAttribute("stroke-dasharray", len + " 360");
      dialParts.dayArc.setAttribute("stroke-dashoffset", -start);
      dialParts.dayArc.classList.add("is-on");
      placeDot(dialParts.sunUp, s, R_DAY);
      placeDot(dialParts.sunDown, e, R_DAY);
      dialParts.sunUp.classList.add("is-on");
      dialParts.sunDown.classList.add("is-on");

      /* 已经走过的白昼 */
      var elapsed = clamp((ch - s), 0, e - s) / 24 * 360;
      dialParts.dayArcNow.setAttribute("stroke-dasharray", elapsed + " 360");
      dialParts.dayArcNow.setAttribute("stroke-dashoffset", -start);
      dialParts.dayArcNow.classList.add("is-on");
    } else {
      dialParts.dayArc.classList.remove("is-on");
      dialParts.dayArcNow.classList.remove("is-on");
      dialParts.sunUp.classList.remove("is-on");
      dialParts.sunDown.classList.remove("is-on");
    }

    /* 当前时刻光点（当地） */
    placeDot(dialParts.nowDot, ch, R_DAY);

    /* 分钟刻度环：点亮已过去的秒数 */
    var sec = now.getSeconds();
    for (var i = 0; i < 60; i++) {
      var on = i < sec;
      if (dialParts.minTicks[i].classList.contains("on") !== on) {
        dialParts.minTicks[i].classList.toggle("on", on);
      }
    }
  }

  /* ── 时钟 / 日期 ────────────────────────── */
  function tick() {
    var now = new Date();
    var h = now.getHours(), m = now.getMinutes(), s = now.getSeconds();
    if (el.ckTime) el.ckTime.innerHTML = pad(h) + ":" + pad(m);
    if (el.ckSec) el.ckSec.textContent = pad(s);
    if (el.chipClock) el.chipClock.textContent = pad(h) + ":" + pad(m);
    if (el.ckTz) el.ckTz.textContent = tzLabel();
    paintDial();
    paintDate(now);
  }

  function tzLabel() {
    var name = city ? city.name : "本地";
    var off = tzOffsetLabel();
    var same = city && sameZone();
    if (same) return off + " · " + name;
    /* 选的城市和本地时区不同 → 把当地时间也写出来 */
    if (city && city.tz) {
      var parts = new Intl.DateTimeFormat("zh-CN", { timeZone: city.tz, hour: "2-digit", minute: "2-digit", hour12: false });
      var t = parts.format(new Date());
      return name + " " + t + " · " + off;
    }
    return off;
  }

  function tzOffsetLabel() {
    var mins = -new Date().getTimezoneOffset();
    var sign = mins < 0 ? "-" : "+";
    mins = Math.abs(mins);
    return "GMT" + sign + pad(Math.floor(mins / 60)) + (mins % 60 ? ":" + pad(mins % 60) : "");
  }

  function sameZone() {
    if (!city || !city.tz) return true;
    try {
      var local = Intl.DateTimeFormat("en-US", { timeZone: city.tz, timeZoneName: "short" }).formatToParts(new Date());
      var s = "";
      local.forEach(function (p) { if (p.type === "timeZoneName") s = p.value; });
      return s.indexOf("GMT") === 0 || s === "UTC";
    } catch (e) { return true; }
  }

  function paintDate(now) {
    if (!el.ckDateMain || !el.ckDateSub || !el.ckGreet) return;
    var y = now.getFullYear(), m = now.getMonth() + 1, d = now.getDate();
    var week = ["星期日","星期一","星期二","星期三","星期四","星期五","星期六"][now.getDay()];
    var lunar = solar2lunar(y, m, d);
    var term = termInfo(y, m, d);

    el.ckGreet.textContent = greeting(now.getHours());
    el.ckDateMain.textContent = y + "年" + m + "月" + d + "日 " + week;

    var sub = "农历" + lunar.ganzhi + "年 " + lunar.monthName + lunar.dayName;
    if (term.today) {
      sub += " · 今日" + term.today;
    } else if (term.next) {
      sub += " · 距" + term.next + (term.days > 0 ? " " + term.days + " 天" : "");
    }
    sub += " · " + lunar.animal + "年";
    el.ckDateSub.textContent = sub;
  }

  /* ── 城市 ───────────────────────────────── */
  function setCity(c, save) {
    city = c;
    if (el.ckCityName) el.ckCityName.textContent = c.name;
    if (save) store(CITY_KEY, c);
    paintDial();
    loadWeather(c);
  }

  /* 定位顺序：本地存的 → 配置固定城市 → IP 粗定位 → 默认城市 */
  function resolveCity() {
    var saved = store(CITY_KEY);
    if (saved && typeof saved.lat === "number" && typeof saved.lon === "number") {
      var nm = saved.name || "已选城市";
      setCity({ lat: saved.lat, lon: saved.lon, name: nm, tz: saved.tz }, false);
      /* 老缓存里可能是英文地名，顺手换成中文 */
      localizeCity(nm).then(function (zh) {
        if (zh && zh !== nm && city && city.name === nm) {
          city.name = zh;
          if (el.ckCityName) el.ckCityName.textContent = zh;
        }
      });
      return;
    }
    /* 站点配置里写了固定城市就优先用它 */
    if (pinnedCity) {
      usePinned();
      return;
    }
    if (el.ckCityName) el.ckCityName.textContent = "定位中…";
    locateByIp()
      .then(function (c) {
        return reverseName(c.lat, c.lon)
          .then(function (name) { return name ? name : localizeCity(c.name); })
          .then(function (name) {
            c.name = name || c.name;
            return c;
          });
      })
      .then(function (c) {
        /* 异步定位期间配置可能才到，配置城市优先 */
        if (pinnedCity && !manualCity()) { usePinned(); return; }
        setCity(c, true);
      })
      .catch(function () {
        if (pinnedCity && !manualCity()) { usePinned(); return; }
        setCity({ lat: DEFAULT_CITY.lat, lon: DEFAULT_CITY.lon, name: DEFAULT_CITY.name, tz: "Asia/Shanghai" }, true);
      });
  }

  /* IP 粗定位：ipwho.is 被限流时换 geojs；两者经纬度可能是字符串 */
  function locateByIp() {
    return fetch("https://ipwho.is/", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) {
        if (!j || !j.success) throw new Error("定位失败");
        var lat = parseFloat(j.latitude), lon = parseFloat(j.longitude);
        if (isNaN(lat) || isNaN(lon)) throw new Error("定位失败");
        return { lat: lat, lon: lon, name: j.city || "当前位置", tz: j.timezone || "Asia/Shanghai" };
      })
      .catch(function () {
        return fetch("https://get.geojs.io/v1/ip/geo.json", { cache: "no-cache" })
          .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
          .then(function (j) {
            var lat = parseFloat(j.latitude), lon = parseFloat(j.longitude);
            if (isNaN(lat) || isNaN(lon)) throw new Error("定位失败");
            return { lat: lat, lon: lon, name: j.city || j.region || "当前位置", tz: j.timezone || "Asia/Shanghai" };
          });
      });
  }

  /* 把英文地名换成中文：先走 Open-Meteo 地理编码 */
  function localizeCity(name) {
    if (!name || !/[\x00-\x7F]+/.test(name)) return Promise.resolve(name);
    return fetch("https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(name) + "&count=1&language=zh&format=json", { cache: "no-cache" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var list = (j && j.results) ? j.results : [];
        return list.length ? list[0].name : name;
      })
      .catch(function () { return name; });
  }

  /* 城市名 → 坐标（Open-Meteo 地理编码，免密钥） */
  function geocodeCity(q) {
    return fetch("https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(q) + "&count=1&language=zh&format=json", { cache: "no-cache" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var c = (j && j.results) ? j.results[0] : null;
        if (!c) throw new Error("没找到这个地名");
        return { lat: c.latitude, lon: c.longitude, name: c.name, tz: c.timezone };
      });
  }

  /* 访客手动选过的城市（手动选择优先于站点默认城市） */
  function manualCity() {
    var saved = store(CITY_KEY);
    return saved && saved.manual ? saved : null;
  }

  /* 用配置里的固定城市 */
  function usePinned() {
    if (!pinnedCity) return;
    geocodeCity(pinnedCity).then(function (c) {
      setCity(c, false);
    }).catch(function () { /* 查不到就保持当前城市 */ });
  }

  /* 反查地名（BigDataCloud 免密钥，浏览器直连） */
  function reverseName(lat, lon) {
    return fetch("https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=" + lat + "&longitude=" + lon + "&localityLanguage=zh", { cache: "no-cache" })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        return (j.city || j.locality || j.principalSubdivision || "").replace(/[市区]$/, "") || null;
      })
      .catch(function () { return null; });
  }

  /* 浏览器定位（用户点了"定位"才请求权限） */
  function locateMe() {
    if (!navigator.geolocation) { toast("这个浏览器不支持定位"); return; }
    if (el.ckLocate) el.ckLocate.textContent = "定位中…";
    navigator.geolocation.getCurrentPosition(function (pos) {
      var lat = pos.coords.latitude, lon = pos.coords.longitude;
      reverseName(lat, lon).then(function (name) {
        setCity({ lat: lat, lon: lon, name: name || "当前位置", tz: "Asia/Shanghai", manual: true }, true);
        if (el.ckLocate) el.ckLocate.textContent = "定位";
        closeSearch();
      });
    }, function () {
      if (el.ckLocate) el.ckLocate.textContent = "定位";
      toast("定位被拒绝，已保留原城市");
    }, { timeout: 9000, maximumAge: 600000 });
  }

  /* 城市搜索 */
  function searchCity(q) {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      if (!q || !q.trim()) { if (el.ckResults) el.ckResults.innerHTML = ""; return; }
      fetch("https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(q.trim()) + "&count=6&language=zh&format=json", { cache: "no-cache" })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var list = (j && j.results) ? j.results : [];
          if (!el.ckResults) return;
          if (!list.length) { el.ckResults.innerHTML = '<li class="ck-none">没找到这个地名</li>'; return; }
          el.ckResults.innerHTML = list.map(function (c, i) {
            var label = c.name + (c.admin1 ? " · " + c.admin1 : "") + (c.country ? " · " + c.country : "");
            return '<li><button type="button" data-i="' + i + '">' + label + "</button></li>";
          }).join("");
          var buttons = el.ckResults.querySelectorAll("button");
          Array.prototype.forEach.call(buttons, function (b) {
            b.addEventListener("click", function () {
              var c = list[parseInt(b.getAttribute("data-i"), 10)];
              setCity({ lat: c.latitude, lon: c.longitude, name: c.name, tz: c.timezone, manual: true }, true);
              if (el.ckSearchInput) el.ckSearchInput.value = "";
              if (el.ckResults) el.ckResults.innerHTML = "";
              closeSearch();
            });
          });
        })
        .catch(function () {
          if (el.ckResults) el.ckResults.innerHTML = '<li class="ck-none">搜索失败，稍后再试</li>';
        });
    }, 320);
  }

  function openSearch() {
    if (!el.ckSearch) return;
    el.ckSearch.hidden = false;
    if (el.ckCityBtn) el.ckCityBtn.setAttribute("aria-expanded", "true");
    if (el.ckSearchInput) { el.ckSearchInput.value = ""; el.ckSearchInput.focus(); }
  }
  function closeSearch() {
    if (!el.ckSearch) return;
    el.ckSearch.hidden = true;
    if (el.ckCityBtn) el.ckCityBtn.setAttribute("aria-expanded", "false");
  }

  function toast(msg) {
    var t = $("toast");
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    t.classList.add("is-show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () {
      t.classList.remove("is-show");
      setTimeout(function () { t.hidden = true; }, 320);
    }, 2600);
  }

  /* ── 启动 ───────────────────────────────── */
  function init() {
    el = {
      dial: $("ckDial"),
      ckTime: $("ckTime"),
      ckSec: $("ckSec"),
      ckTz: $("ckTz"),
      ckGreet: $("ckGreet"),
      ckDateMain: $("ckDateMain"),
      ckDateSub: $("ckDateSub"),
      ckCityBtn: $("ckCityBtn"),
      ckCityName: $("ckCityName"),
      ckLocate: $("ckLocate"),
      ckSearch: $("ckSearch"),
      ckSearchInput: $("ckSearchInput"),
      ckResults: $("ckResults"),
      wxIcon: $("wxIcon"),
      wxTemp: $("wxTemp"),
      wxDesc: $("wxDesc"),
      wxFeel: $("wxFeel"),
      wxHum: $("wxHum"),
      wxWind: $("wxWind"),
      wxDay: $("wxDay"),
      wxSunrise: $("wxSunrise"),
      wxSunset: $("wxSunset"),
      wxSunFill: $("wxSunFill"),
      wxSpark: $("wxSpark"),
      chipIco: $("chipIco"),
      chipTemp: $("chipTemp"),
      chipClock: $("chipClock"),
      ckAuto: $("ckAuto"),
      ckRefresh: $("ckRefresh")
    };

    buildDial();
    tick();
    setInterval(tick, 1000);

    resolveCity();

    if (el.ckCityBtn) {
      el.ckCityBtn.addEventListener("click", function () {
        if (el.ckSearch && !el.ckSearch.hidden) { closeSearch(); } else { openSearch(); }
      });
    }
    if (el.ckSearchInput) {
      el.ckSearchInput.addEventListener("input", function () { searchCity(el.ckSearchInput.value); });
      el.ckSearchInput.addEventListener("keydown", function (e) {
        if (e.key === "Escape") closeSearch();
      });
    }
    if (el.ckLocate) el.ckLocate.addEventListener("click", locateMe);

    /* 清单加载完才知道站点有没有配固定城市 */
    document.addEventListener("atlas:data", function (e) {
      var json = (e && e.detail) || {};
      var pin = (json.weather && json.weather.city) || "";
      if (!pin) return;
      pinnedCity = pin;
      if (manualCity()) return;   /* 访客自己选过城市就不动 */
      usePinned();
    });
    if (el.ckRefresh) el.ckRefresh.addEventListener("click", function () {
      if (!city) return;
      store(WX_KEY, null);
      paintWeatherLoading();
      refreshWeather(city);
      toast("天气已刷新");
    });
    if (el.ckAuto) el.ckAuto.addEventListener("click", function () {
      if (el.ckAuto) el.ckAuto.textContent = "定位中…";
      locateByIp()
        .then(function (c) {
          return reverseName(c.lat, c.lon)
            .then(function (name) { return name ? name : localizeCity(c.name); })
            .then(function (name) {
              c.name = name || c.name;
              return c;
            });
        })
        .then(function (c) {
          setCity(c, true);
          if (el.ckAuto) el.ckAuto.textContent = "自动定位";
          closeSearch();
          toast("已切换到 " + c.name);
        })
        .catch(function (err) {
          if (el.ckAuto) el.ckAuto.textContent = "自动定位";
          toast("自动定位失败：" + ((err && err.message) || "未知错误"));
        });
    });
    document.addEventListener("click", function (e) {
      if (!el.ckSearch || el.ckSearch.hidden) return;
      if (el.ckSearch.contains(e.target) || (el.ckCityBtn && el.ckCityBtn.contains(e.target))) return;
      closeSearch();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
