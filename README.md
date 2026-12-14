# 服务总台 · Hub

zuoshiyue 的个人服务导航台，托管在 GitHub Pages 根域名：<https://zuoshiyue.github.io/>

## 它做什么

- **自动发现**：常驻调度每 15 分钟扫描一次 `zuoshiyue` 名下的公开仓库，找出哪些开了 Pages（或填了外部主页），自动推导出访问地址并生成卡片。你新部署一个仓库，它自己就出现在导航里，不用手动登记。
- **定时巡检**：每次刷新时并发请求每个服务首页，记下 HTTP 状态码与耗时，卡片右上角显示绿点（在线）/ 红点（异常）；常驻调度每 15 分钟巡检一轮。
- **手写补充**：`config/sites.config.json` 里可以改显示名、写备注、加标签，或挂上不在 GitHub Pages 上的外部服务。

## 目录结构

```
.
├── index.html                  # 单页站点
├── assets/
│   ├── css/style.css           # 深/浅双主题样式
│   └── js/app.js               # 清单渲染、筛选、搜索、状态展示
├── config/sites.config.json    # 手写补充配置（显示名/备注/标签/外部服务）
├── data/sites.json             # 自动生成的清单（含健康状态）
├── scripts/
│   ├── discover.mjs            # 扫描 + 巡检 + 合并配置 → data/sites.json
│   └── build.mjs               # 汇总 _site/
└── .github/workflows/
    ├── pages.yml             # 定时/推送触发的刷新与发布
    └── keepalive.yml         # 常驻调度，每 15 分钟触发一次 pages.yml
```

## 本地开发

```bash
npm run dev        # 本地静态服务器（4321 端口）
npm run discover   # 手动刷新清单与健康状态
npm run build      # 产出 _site/
```

刷新清单需要 GitHub API 配额，建议带上 token：

```bash
GITHUB_TOKEN=ghp_xxx npm run discover
```

## 注意

- 根路径由本仓库（`zuoshiyue.github.io`）独占；各子项目仍由各自仓库发布在 `/<repo-name>/` 路径下，互不影响。
- 绿点红点只反映巡检时刻的 HTTP 响应，不代表服务内部功能正常。
- GitHub Actions 的定时任务常有排队延迟，实际执行时间可能比设定时间晚若干小时。

## License

MIT
