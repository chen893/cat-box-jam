# 猫猫钻纸箱（Cat Box Jam）

竖屏单手操作的纯 Canvas 2D + Web Audio 轻度益智解谜小游戏。**零外部游戏引擎、零外部图片与音频文件**，基于 `pnpm` Monorepo 一套共享内核同时交付 **Web 端、小红书小工具离线包（~57 KB ZIP）与微信小游戏工程包**。

---

## 核心特性

- **真猫三层视觉编码**：5 种真猫花色（橘猫、三花、暹罗、奶牛、玄猫）+ 高对比纯色针织肚兜 + 纯白几何图标，兼顾治愈绘本手感与手机小屏瞬间辨识。
- **数学验证的 20 关主线 + 0ms 每日残局**：20 关全部通过 **A\* 精确求解器 + 拟人贪心 Bot（320 局/关）** 双重验关，零拓扑死锁；每日残局使用构建期预验题池（12 题），按本地日期 0ms 确定性出题。
- **3 大真猫机关**：呼呼睡猫（撞臀 / 邻格溜过惊醒）、猫隧道（清空洞口自动钻猫）、钻纸袋猫（前方首次清空探头亮色）。
- **「万物长猫」奇葩容器与猫咖 ASMR**：随通关解锁 5 款容器（标准瓦楞纸箱、破角运动鞋盒、未合盖打字键盘、空气炸锅内胆、超市背心塑料袋），全链路 Web Audio 实时合成共振峰猫叫、C 大调五声音阶连击升调与差异化封箱 ASMR。
- **3:4 热敏纸《猫快递面单》**：纯 Canvas 2D 实时绘制晒单梗图，支持热敏吐纸动画、6 种动态朱砂红章（含 4/5 绝境反杀「极限卡点王」）、容器 × 猫种联动备注与撞臀哈气记录。
- **跨端合规与安全兜底**：全路径零 `structuredClone`、`roundRect` 自动降级 `arcTo`、容器读档失败自动开启写保护（不覆盖老存档）、小红书端移除测试桥与分享换奖励。

---

## Monorepo 架构（3 共享包 + 2 壳产 3 端）

```text
.
├── packages/
│   ├── core/            # 纯 ES2017 TS（独立 tsconfig 强检零 DOM / 零 Node）
│   │                    # 状态机、20 关、每日预验题池、逆向生关器、A*/贪心验关器、容器与埋点
│   ├── session/         # 纯 ES2017 TS（零 DOM / 零 Canvas）
│   │                    # 跨端会话控制器、异步 Storage + 写保护、三端策略配置、Combo/反杀/终局待办
│   └── render/          # 跨端 Canvas 2D 渲染层
│                        # BoardCanvasHost 宿主抽象、离屏底盘缓存（失败直绘回退）、真猫绘制、零 DOM 面单绘制
├── apps/
│   ├── h5/              # 壳 1（一壳双出）：Web 研发/试玩/E2E + 小红书小工具 classic/IIFE 离线 ZIP
│   └── wechat-game/     # 壳 2：微信小游戏工程（主画布由壳首次 wx.createCanvas() 创建、纯 Canvas HUD 与激励视频）
├── scripts/             # 无头双 Bot 验关脚本 (verify-levels.ts)
├── tests/               # Vitest 核心状态机与跨端会话单元测试 (core.test.ts / session.test.ts)
└── e2e/                 # Playwright 移动端竖屏全链路端到端测试与截图验收
```

---

## 环境要求与快速开始

- **Node.js**：`22+`（需支持原生运行 TypeScript 验关脚本）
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
| **Web 试玩 / E2E** | `pnpm build` | `dist/web/` | 标准 Web 生产包（保留 E2E 诊断桥与模拟广告流程） |
| **小红书小工具** | `pnpm build:xhs` | `dist/xhs/`<br>`dist/cat-box-jam-xhs.zip` | ES2017 classic/IIFE 根目录直出，自动校验无 `type="module"`、无 `assets/`、无测试桥泄露、`< 2MB`（当前 ~57 KB）；采用小红书容器异步 Storage（9.46+ 不回退 `localStorage`）与本地每日免费救场额度 |
| **微信小游戏** | `WX_APPID=wx... VITE_WX_REWARDED_AD_UNIT_ID=adunit-xxx pnpm build:wechat` | `dist/wechat-game/` | 输出 `game.js`、`game.json`、`project.config.json`；`WX_APPID` 注入产物 appid（未传则残留 `touristappid`，CLI 无法打开/上传）；未传入广告位 ID 时自动隐藏非限免视频按钮并给出明确提示。发布链路见 `scripts/wechat-release.sh` |
| **三端全量构建** | `pnpm build:all` | `dist/{web,xhs,wechat-game}` + `.zip` | 依次完成全包类型检查与三端互不覆盖的生产构建 |

在 Vercel 部署 Web 版时，将项目的根目录设为 `games/cat-box-jam`。构建命令和产物路径由该目录下的 `vercel.json` 定义。

---

## 自动化验证命令

```bash
# 全 6 个独立 tsconfig 严格类型检查（含 packages/core 与 packages/session 零 DOM 强检）
pnpm typecheck

# Vitest 核心与跨端会话单元测试（含无 structuredClone 冒烟、Lv.10 末步反杀、读档写保护）
pnpm test:unit

# 双 Bot 无头验关（A* 精确求解 + 拟人贪心 320 局/关，校验 20 主线 + 3 每日残局）
pnpm verify:levels

# 构建 Web 包并运行 Playwright 移动端无头 Chromium 端到端测试与实机截图
pnpm test:e2e
```

---

## 开发约束与扩展文档

- **硬性约束**：禁止引入重型游戏引擎与外部图片/音频素材；`packages/core/` 与 `packages/session/` 禁止引入 DOM/Node API 或 `structuredClone`；凡修改关卡、机关或生关器逻辑，必须重新通过 `pnpm test:unit` 与 `pnpm verify:levels`。
- **代码与模块索引**：[AGENTS.md](AGENTS.md)
- **MVP 目标与验收规格**：[docs/goals/cat-box-jam-web-mvp.md](docs/goals/cat-box-jam-web-mvp.md)

## License

[MIT](LICENSE)
