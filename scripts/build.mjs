#!/usr/bin/env node
/** 把需要发布的静态资源汇总到 _site/ */
import { rm, mkdir, cp, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const OUT = resolve(ROOT, "_site");

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

await cp(resolve(ROOT, "index.html"), resolve(OUT, "index.html"));
await cp(resolve(ROOT, "assets"), resolve(OUT, "assets"), { recursive: true });
await cp(resolve(ROOT, "data"), resolve(OUT, "data"), { recursive: true });
await writeFile(resolve(OUT, ".nojekyll"), "", "utf8");
await writeFile(
  resolve(OUT, "404.html"),
  "<!doctype html><meta charset=\"utf-8\"><meta http-equiv=\"refresh\" content=\"0; url=./\"><title>服务总台</title><p>跳回 <a href=\"./\">服务总台</a>…",
  "utf8"
);

console.log("✓ 构建完成 → " + OUT);
