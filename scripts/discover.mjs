#!/usr/bin/env node
/**
 * 星图 · Atlas · 清单生成脚本
 *
 * 1. 扫描 owner 名下的公开仓库
 * 2. 查出每个仓库的 Pages 部署地址
 * 3. 合并 config/sites.config.json 里的手写补充（显示名 / 备注 / 标签 / 分类）
 * 4. 并发请求各服务首页做一次存活检测
 * 5. 写出 data/sites.json
 *
 * 用法：node scripts/discover.mjs
 * 可选环境变量：GITHUB_TOKEN（提高 API 配额）、OWNER（默认读仓库名）
 */

import { writeFile, mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const OUT = resolve(ROOT, "data", "sites.json");
const CONFIG = resolve(ROOT, "config", "sites.config.json");
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";

const OWNER = process.env.OWNER || "zuoshiyue";
const HUB_REPO = "zuoshiyue.github.io";
const UA = "hub-discover-bot";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function apiHeaders(extra) {
  const h = { "User-Agent": UA, Accept: "application/vnd.github+json", ...(extra || {}) };
  if (TOKEN) h.Authorization = "Bearer " + TOKEN;
  return h;
}

async function api(path) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch("https://api.github.com" + path, { headers: apiHeaders() });
      if (res.status === 404) return null;
      if (res.status === 403 || res.status === 429) {
        await sleep(3000 * (attempt + 1));
        continue;
      }
      if (!res.ok) throw new Error(path + " HTTP " + res.status);
      return await res.json();
    } catch (err) {
      if (attempt === 2) {
        console.error("  ! " + path + " 请求失败：" + err.message);
        return null;
      }
      await sleep(1500);
    }
  }
  return null;
}

/* 存活检测：只取响应头，不下载正文 */
async function probe(url) {
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "User-Agent": UA + " (health-probe)", "Cache-Control": "no-cache" }
    });
    clearTimeout(timer);
    const latency = Date.now() - started;
    if (res.body && typeof res.body.cancel === "function") {
      try { res.body.cancel(); } catch (e) {}
    }
    const ok = res.status >= 200 && res.status < 400;
    return { status: ok ? "ok" : "bad", statusCode: res.status, latencyMs: latency, finalUrl: res.url };
  } catch (err) {
    clearTimeout(timer);
    return { status: "bad", statusCode: 0, latencyMs: Date.now() - started, error: err.message };
  }
}

async function probeAll(sites) {
  const results = new Map();
  const queue = sites.slice();
  async function worker() {
    while (queue.length) {
      const site = queue.shift();
      // 有些站点（论坛 / 英文攻略站）会拦自动探活，配置里标了 skipCheck 就不探
      if (site.skipCheck) {
        results.set(site.key, { status: "skipped", statusCode: 0, latencyMs: 0 });
        console.log("  · " + site.name + " → 跳过探活（配置 skipCheck）");
        continue;
      }
      const r = await probe(site.url);
      results.set(site.key, r);
      console.log("  · " + site.name + " → " + r.status + " (" + r.statusCode + ", " + r.latencyMs + "ms)");
      await sleep(200);
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  return results;
}

async function main() {
  console.log("▶ 扫描 " + OWNER + " 的公开仓库…");
  const repos = await api("/users/" + OWNER + "/repos?per_page=100&sort=pushed");
  if (!repos) {
    console.error("✗ 无法获取仓库列表，保留旧清单");
    process.exit(1);
  }

  const config = JSON.parse(await readFile(CONFIG, "utf8"));
  const hidden = config.hidden || [];
  const categories = Array.isArray(config.categories) ? config.categories : [];
  const catIndex = new Map();
  categories.forEach((c, i) => catIndex.set(c.id, i));

  const candidates = [];
  for (const repo of repos) {
    if (repo.fork) continue;
    if (repo.private) continue;
    if (repo.name === HUB_REPO) continue;
    const key = OWNER + "/" + repo.name;
    if (hidden.indexOf(key) >= 0) continue;

    let pages = null;
    try {
      const res = await fetch("https://api.github.com/repos/" + OWNER + "/" + repo.name + "/pages", { headers: apiHeaders() });
      if (res.ok) pages = await res.json();
    } catch (err) {
      /* 无 Pages 的仓库忽略即可 */
    }

    let url = pages && pages.html_url ? pages.html_url : "";
    let origin = "pages";
    if (!url && repo.homepage && repo.homepage.indexOf("github.com") < 0) {
      url = repo.homepage;
      origin = "homepage";
    }
    if (!url) continue;
    if (new URL(url).pathname === "/") continue; // 根路径是导航站本身

    candidates.push({
      key: key,
      name: repo.name,
      displayName: (config.displayName && config.displayName[key]) || repo.name,
      url: url,
      repoUrl: repo.html_url,
      description: repo.description || "",
      note: (config.notes && config.notes[key]) || "",
      language: repo.language || "",
      topics: repo.topics || [],
      tags: (config.tags && config.tags[key]) || [],
      category: (config.category && config.category[key]) || "self",
      order: (config.order && config.order[key]) || 0,
      skipCheck: false,
      origin: origin,
      pushedAt: repo.pushed_at || "",
      status: "unknown",
      statusCode: 0,
      latencyMs: 0,
      checkedAt: ""
    });
  }

  for (const extra of config.extra || []) {
    candidates.push({
      key: "extra:" + (extra.name || extra.url),
      name: extra.name || extra.url,
      displayName: extra.displayName || extra.name || extra.url,
      url: extra.url,
      repoUrl: extra.repoUrl || "",
      description: extra.description || "",
      note: extra.note || extra.description || "",
      language: extra.language || "",
      topics: [],
      tags: extra.tags || [],
      category: extra.category || "other",
      order: typeof extra.order === "number" ? extra.order : 0,
      skipCheck: !!extra.skipCheck,
      origin: "manual",
      pushedAt: extra.pushedAt || "",
      status: "unknown",
      statusCode: 0,
      latencyMs: 0,
      checkedAt: ""
    });
  }

  console.log("▶ 检出 " + candidates.length + " 个服务，开始健康巡检…");
  const probeResults = await probeAll(candidates);
  const now = new Date().toISOString();
  for (const site of candidates) {
    const r = probeResults.get(site.key);
    if (!r) continue;
    site.status = r.status;
    site.statusCode = r.statusCode;
    site.latencyMs = r.latencyMs;
    if (r.status !== "skipped") site.checkedAt = now;
    if (r.finalUrl && r.finalUrl !== site.url) site.finalUrl = r.finalUrl;
  }

  // 先按分类排序，分类内再按 order 升序，最后按最近推送时间倒序
  candidates.sort((a, b) => {
    const ca = catIndex.has(a.category) ? catIndex.get(a.category) : categories.length;
    const cb = catIndex.has(b.category) ? catIndex.get(b.category) : categories.length;
    if (ca !== cb) return ca - cb;
    if (a.order !== b.order) return a.order - b.order;
    return (b.pushedAt || "").localeCompare(a.pushedAt || "");
  });

  const out = {
    generatedAt: now,
    checkedAt: now,
    owner: OWNER,
    hub: "https://" + OWNER + ".github.io/",
    count: candidates.length,
    weather: config.weather && config.weather.city ? { city: config.weather.city } : {},
    categories: categories.map((c) => ({ id: c.id, name: c.name, desc: c.desc || "" })),
    sites: candidates
  };

  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(out, null, 2) + "\n", "utf8");
  const okCount = candidates.filter((c) => c.status === "ok").length;
  console.log("✓ 已写入 " + OUT + "（" + candidates.length + " 个服务，" + okCount + " 个在线，" +
    candidates.filter((c) => c.status === "skipped").length + " 个跳过探活）");
}

main().catch((err) => {
  console.error("✗ 失败：" + err.message);
  process.exit(1);
});
