#!/usr/bin/env node
/**
 * 服务总台 · 清单生成脚本
 *
 * 1. 扫描 owner 名下的公开仓库
 * 2. 查出每个仓库的 Pages 部署地址
 * 3. 合并 config/sites.config.json 里的手写补充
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
  const pinnedList = config.pinned || [];

  const candidates = [];
  for (const repo of repos) {
    if (repo.fork) continue;
    if (repo.private) continue;
    if (repo.name === HUB_REPO) continue;
    if (hidden.indexOf(OWNER + "/" + repo.name) >= 0) continue;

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
      key: OWNER + "/" + repo.name,
      name: repo.name,
      displayName: (config.displayName && config.displayName[OWNER + "/" + repo.name]) || repo.name,
      url: url,
      repoUrl: repo.html_url,
      description: repo.description || "",
      note: (config.notes && config.notes[OWNER + "/" + repo.name]) || "",
      language: repo.language || "",
      topics: repo.topics || [],
      tags: (config.tags && config.tags[OWNER + "/" + repo.name]) || [],
      pinned: pinnedList.indexOf(OWNER + "/" + repo.name) >= 0,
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
      pinned: !!extra.pinned,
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
    site.checkedAt = now;
    if (r.finalUrl && r.finalUrl !== site.url) site.finalUrl = r.finalUrl;
  }

  candidates.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return (b.pushedAt || "").localeCompare(a.pushedAt || "");
  });

  const out = {
    generatedAt: now,
    checkedAt: now,
    owner: OWNER,
    hub: "https://" + OWNER + ".github.io/",
    count: candidates.length,
    sites: candidates
  };

  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(out, null, 2) + "\n", "utf8");
  console.log("✓ 已写入 " + OUT + "（" + candidates.length + " 个服务，" + candidates.filter((c) => c.status === "ok").length + " 个在线）");
}

main().catch((err) => {
  console.error("✗ 失败：" + err.message);
  process.exit(1);
});
