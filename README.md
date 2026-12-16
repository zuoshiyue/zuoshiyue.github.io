# 星图 · Atlas

> zuoshiyue 的个人导航站：自动发现名下 Pages 服务、定时巡检健康状态，顶栏带时钟、农历节气与天气仪表舱。托管在 GitHub Pages 根域名。

🔗 在线站点：<https://zuoshiyue.github.io/> · 源码：<https://github.com/zuoshiyue/zuoshiyue.github.io>

## ✨ 核心能力

- **自动发现**：常驻调度每 15 分钟扫描 `zuoshiyue` 名下的公开仓库，找出开了 Pages（或填了外部主页）的，自动推导访问地址并生成卡片；新部署的仓库自己就出现在导航里，无需手动登记
- **星台仪表舱**：顶部玻璃面板——左侧问候 / 日期 / 农历节气，中间实时时钟 + 星盘式表盘（24 小时日弧标出日出日落），右侧天气 / 体感 / 湿度 / 风速 / 白昼时长 / 一日温度曲线，可搜索切换城市或用当前位置定位
- **定时巡检**：每次刷新并发请求每个服务首页，记下 HTTP 状态码与耗时，卡片右下角显示绿点（在线）/ 红点（异常）/ 灰点（未检测）
- **分类导航**：首页按「我的服务」「娱乐」「游戏 · 明日方舟」「游戏 · 魔兽世界」等分类分组展示
- **手写补充**：`config/sites.config.json` 可改显示名、写备注、加标签、调整分类，或挂上非 Pages 的外部服务

## 🏗 项目结构

```
.
├── index.html                  # 单页站点
├── assets/
│   ├── css/style.css           # 深/浅双主题样式
│   └── js/app.js               # 清单渲染、分类分组、主题切换
│       js/hud.js               # 星台仪表舱：时钟、农历节气、天气
├── config/sites.config.json    # 手写补充配置（显示名/备注/标签/分类/外部服务）
├── data/sites.json             # 自动生成的清单（含分类与健康状态）
├── scripts/
│   ├── discover.mjs            # 扫描 + 巡检 + 合并配置 → data/sites.json
│   └── build.mjs               # 汇总 _site/
└── .github/workflows/
    ├── pages.yml               # 定时/推送触发的刷新与发布
    └── keepalive.yml           # 常驻调度，每 15 分钟触发一次 pages.yml
```

## 🔧 配置说明（config/sites.config.json）

| 字段 | 作用 |
| --- | --- |
| `categories` | 分类定义：`id` / `name`（分组标题）/ `desc`（副标题）。数组顺序即首页分组顺序 |
| `displayName` | 按 `owner/repo` 覆盖显示名 |
| `notes` | 按 `owner/repo` 写卡片备注 |
| `tags` | 按 `owner/repo` 加卡片标签 |
| `category` | 按 `owner/repo` 指定所属分类的 `id` |
| `hidden` | 需要从导航里剔除的 `owner/repo` |
| `extra` | 手工登记的外部服务 |
| `weather.city` | 仪表舱固定城市，填「上海」就固定显示上海；留空按访客 IP 自动定位 |

`extra` 里每一项支持：

```json
{
  "name": "bilibili",
  "url": "https://www.bilibili.com/",
  "displayName": "哔哩哔哩",
  "description": "弹幕视频社区，番剧新番、ACG 内容与 UP 主创意。",
  "category": "fun",
  "order": 1,
  "tags": ["视频", "二次元", "社区"],
  "skipCheck": false
}
```

- `category` 对应 `categories` 里的 `id`；没写就落到最后的「other」分组。
- `order` 控制同一分类内的先后，默认 0。
- `skipCheck: true` 表示该站会拦自动探活（论坛、英文攻略站、微博等），跳过后显示为中性灰点，不会误报「异常」。

## 🚀 快速开始

```bash
npm run dev        # 本地静态服务器（4321 端口）
npm run discover   # 手动刷新清单与健康状态
npm run build      # 产出 _site/
```

刷新清单需要 GitHub API 配额，建议带上 token：

```bash
GITHUB_TOKEN=ghp_xxx npm run discover
```

## 📦 部署

push 到 `main` → 由 GitHub Actions 刷新清单并发布到根域名 Pages；`keepalive.yml` 每 15 分钟接力触发一次刷新。

## 🛠 技术约束与已知限制

- 根路径由本仓库独占；各子项目仍由各自仓库发布在 `/<repo-name>/` 路径下，互不影响。
- 绿点红点只反映巡检时刻的 HTTP 响应，不代表服务内部功能正常；灰点表示该站跳过了探活。
- GitHub Actions 的定时任务常有排队延迟，实际执行时间可能比设定时间晚若干小时。
- 城市优先级：访客手动选过的城市 > `weather.city` 配置 > 访客 IP 自动定位。
- 天气与城市数据来自 [Open-Meteo](https://open-meteo.com/)（免密钥、无需注册），IP 粗定位用 ipwho.is / geojs，地名反查用 BigDataCloud —— 全部由浏览器直连，不回传本站服务器；选定的城市存在浏览器 localStorage 里。

## 📄 License

MIT
