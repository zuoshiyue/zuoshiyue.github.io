#!/usr/bin/env node
/** 把需要发布的静态资源汇总到 _site/ */
import { rm, mkdir, cp, writeFile, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const OUT = resolve(ROOT, "_site");

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

// 给静态资源加版本戳，避免部署后浏览器仍命中旧缓存
const stamp = new Date().toISOString().replace(/[^0-9]/g, "").slice(0, 14);
let html = await readFile(resolve(ROOT, "index.html"), "utf8");
html = html.split('href="assets/css/style.css"').join('href="assets/css/style.css?v=' + stamp + '"');
html = html.split('src="assets/js/app.js"').join('src="assets/js/app.js?v=' + stamp + '"');
html = html.split('src="assets/js/hud.js"').join('src="assets/js/hud.js?v=' + stamp + '"');
await writeFile(resolve(OUT, "index.html"), html, "utf8");
await cp(resolve(ROOT, "assets"), resolve(OUT, "assets"), { recursive: true });
await cp(resolve(ROOT, "data"), resolve(OUT, "data"), { recursive: true });
await writeFile(resolve(OUT, ".nojekyll"), "", "utf8");
await writeFile(
  resolve(OUT, "404.html"),
  "<!doctype html><meta charset=\"utf-8\"><meta http-equiv=\"refresh\" content=\"0; url=./\"><title>星图</title><p>跳回 <a href=\"./\">星图</a>…",
  "utf8"
);

console.log("✓ 构建完成 → " + OUT);
