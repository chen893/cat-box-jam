# 猫猫钻纸箱（Cat Box Jam）

竖屏单手操作的 Canvas 2D + Web Audio 轻度益智解谜小游戏。**零重型游戏引擎、离线自包含轻量媒体资产（仓库内预压缩撸猫立绘与音效，加载失败优雅降级至纯 Canvas 与合成音）**，基于 `pnpm` Monorepo 一套共享内核同时交付 **Web 端、小红书小工具离线包（~1.00 MiB ZIP）与微信小游戏工程包（~3.85 MiB 主包）**。

---

## 核心特性

- **真猫三层视觉编码**：5 种盘面猫咪（橘猫、三花、暹罗、奶牛、玄猫）搭配纯色针织肚兜与几何图标，兼顾治愈手绘风格与手机小屏瞬间辨识。
- **数学验证的 60 关主线 + 12 题每日残局**：6 大章节共 60 关主线与 12 题每日残局全部通过 **A\* 精确求解器 + 聪明人类 Bot（160 局/关）+ 贪心 Bot（120 局/关）** 三重验关，零拓扑死锁；每日残局按本地日期轮换，连续 12 天不重复。
- **五大盘面机关**：呼呼睡猫（撞臀或邻格溜过惊醒）、猫隧道（清空洞口自动钻猫）、钻纸袋猫（前方首次清空探头亮色）、胶带封印猫（封满第 1 箱自动撕开）与精选关盲盒传送带。
- **7 款容器与 15 只猫咪收集**：含瓦楞纸箱、运动鞋盒、笔记本键盘、空气炸锅胆、超市塑料袋、招财锦袋与 7 日签到限定毛毡猫窝，配差异化封箱音效；撸猫房内置 15 只猫咪与 3 至 5 颗爱心投喂收集，全部通过单机闯关、每日残局与 7 日签到解锁，无假社交门槛。
- **3:4 热敏纸《猫快递面单》与猫咪拍立得**：纯 Canvas 2D 实时绘制晒单梗图与猫咪拍立得，支持自定义猫咪印章与自愿保存分享。
- **跨端合规与自动门禁**：全路径零 `structuredClone`、`roundRect` 自动降级 `arcTo`、容器读档失败自动开启写保护；Web 生产包与小红书离线包自动剔除测试桥、假广告与调试面板，并由构建后纯净门禁强检。

---

## Monorepo 架构（3 共享包 + 2 壳产 3 端）

```text
.
├── packages/
│   ├── core/            # 纯 ES2017 TS（独立 tsconfig 强检零 DOM / 零 Node）
│   │                    # 状态机、60 关数据、12 题每日池、逆向生关器、A*/双 Bot 验关器、经济与容器规则
│   ├── session/         # 纯 ES2017 TS（零 DOM / 零 Canvas）
│   │                    # 跨端会话控制器、共享文案源 GAME_COPY、异步 Storage + 写保护、三端策略配置
│   └── render/          # 跨端 Canvas 2D 渲染层
│                        # BoardCanvasHost 宿主抽象、离屏底盘缓存、棋盘/主页/撸猫室与面单/拍立得绘制
├── apps/
│   ├── h5/              # 壳 1（一壳双出）：Web 生产包 + 小红书小工具 classic/IIFE 离线 ZIP
│   └── wechat-game/     # 壳 2：微信小游戏工程（主画布由壳首次 wx.createCanvas() 创建、纯 Canvas UI 与激励视频）
├── assets/media/        # 仓库内离线预压缩 BGM、短音效与 H5 撸猫 WebP 立绘
├── scripts/             # 离线生关脚本 (generate-60-levels.ts) 与全量双 Bot 验关脚本 (verify-levels.ts)
├── tests/               # Vitest 核心/会话/微信/撸猫测试与结构化门禁套件 (gates.test.ts)
└── e2e/                 # Playwright 移动端竖屏端到端验收与截图脚本
```

---

## 环境要求与快速开始

- **Node.js**：`22+`（原生运行 TypeScript 验关脚本）
- **pnpm**：`10+`

以下开发、测试和构建命令均在 `games/cat-box-jam/` 中执行。

```bash
# 从合集根目录进入游戏目录
cd games/cat-box-jam

# 安装依赖并链接 workspace 包
pnpm install

# 启动本地 H5 开发服务器 (http://localhost:5173)
pnpm dev

# 构建并预览 Web 生产包 (http://localhost:4173)
pnpm build
pnpm preview
```

---

## 三端构建与交付产物

| 目标平台 | 构建命令 | 产物位置 | 说明 |
| :--- | :--- | :--- | :--- |
| **Web 生产包** | `pnpm build` | `dist/web/` | 纯净 Web 生产包，自动运行 `check-web-dist.mjs` 强检无测试桥、无假广告、无诊断面板；本地每日 3 次免费救场额度 |
| **小红书小工具** | `pnpm build:xhs` | `dist/xhs/`<br>`dist/cat-box-jam-xhs.zip` | ES2017 classic/IIFE 根目录直出，自动校验无 `type="module"`、无 `assets/`、无测试桥泄露、`< 2MB`（当前 ~1.00 MiB ZIP）；采用小红书容器异步 Storage（不回退 `localStorage`） |
| **微信小游戏** | `WX_APPID=wx... VITE_WX_REWARDED_AD_UNIT_ID=adunit-xxx pnpm build:wechat` | `dist/wechat-game/` | 输出 `game.js`、`game.json`、`project.config.json` 与 `media/`（当前 ~3.85 MiB，自动门禁 `<= 4 MiB`）；`WX_APPID` 仅注入产物，不写回源码仓；未传广告位 ID 时优雅回退每日 3 次免费额度 |
| **三端全量构建** | `pnpm build:all` | `dist/{web,xhs,wechat-game}` + `.zip` | 依次完成全包类型检查与三端生产构建 |

在 Vercel 部署 Web 版时，将项目根目录设为 `games/cat-box-jam`。构建命令和产物路径由该目录下的 `vercel.json` 定义。

---

## 自动化验证命令

```bash
# 全 6 个独立 tsconfig 严格类型检查（含 packages/core 与 packages/session 零 DOM 强检）
pnpm typecheck

# Vitest 核心、跨端会话、微信运行时、撸猫渲染与结构化门禁单测（51 项断言）
pnpm test:unit

# 全量 72 关（60 主线 + 12 每日池）A* + 双 Bot 强门禁验关
pnpm verify:levels

# 构建带 E2E 桥的临时包 -> Playwright 移动端全链路验收与截图 -> 自动重建纯净 Web 生产包
pnpm test:e2e
```

---

## 开发约束与扩展文档

- **硬性约束**：禁止引入重型游戏引擎与运行时外部 CDN 依赖；`packages/core/` 与 `packages/session/` 禁止引入 DOM/Node API 或 `structuredClone`；凡修改关卡、机关或生关器逻辑，必须重新通过 `pnpm test:unit` 与 `pnpm verify:levels`。
- **代码与模块索引**：[AGENTS.md](AGENTS.md)
- **MVP 目标与验收规格**：[docs/goals/cat-box-jam-web-mvp.md](docs/goals/cat-box-jam-web-mvp.md)

## License

[MIT](LICENSE)
