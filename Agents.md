# Agents.md — 《猫猫钻纸箱》项目文档与代码索引

本文件为 AI Agent 与开发者提供《猫猫钻纸箱》（Cat Box Jam）项目的文档索引、架构边界与验证入口。

---

## 1. 核心文档索引

| 文档 | 路径 | 说明 |
| :--- | :--- | :--- |
| 项目说明 | [README.md](README.md) | 项目定位、快速运行命令、自动化验证命令与目录总览 |
| 目标与验收规格 | [docs/goals/cat-box-jam-web-mvp.md](docs/goals/cat-box-jam-web-mvp.md) | Commander's Intent、核心玩法与纸箱/卡槽规则、20 关递进节奏与 3 大机关、真猫视觉与 5 大微交互、激励视频防崩闭环、验证证据要求及硬性约束 |

---

## 2. 代码模块索引

### 核心逻辑层（`src/core/` — 纯 TS，严禁依赖 DOM / Canvas / 浏览器 API）
- `src/core/types.ts`：盘面、猫咪、纸箱、机关、存档与事件类型定义
- `src/core/engine.ts`：核心玩法状态机（点击滑出、撞臀回弹、3 大机关、进箱/猫垫暂存、死局与复活逻辑）
- `src/core/levels.ts`：20 个主线关卡配置与每日残局种子配置
- `src/core/generator.ts`：逆向 DAG 防死锁生关器
- `src/core/solver.ts`：双 Bot 验关器（A* 精确求解器 + 拟人贪心 Bot）
- `src/core/rng.ts`：确定性随机数生成器（用于每日残局与验关复现）
- `src/core/ad-gate.ts`：模拟激励视频广告门控（含 `abort` 严禁发奖与单关复活上限）
- `src/core/containers.ts`：「万物长猫」奇葩容器配置与解锁进度
- `src/core/telemetry.ts`：本地关卡点击诊断埋点与 JSON 导出数据结构

### 渲染与音频层（`src/render/`、`src/audio/`、`src/ui/`）
- `src/render/board-renderer.ts`：纯 Canvas 2D 盘面渲染、动画与 DPR 缩放
- `src/render/cat-art.ts`：真猫三层视觉编码（品种外形 + 纯色带图标小肚兜 + 纸箱封箱胶带）与 5 大微交互绘制
- `src/render/receipt-poster.ts`：3:4 热敏纸《猫快递面单》晒单图生成器
- `src/audio/sound-engine.ts`：纯 Web Audio API 实时合成音效（猫叫、哈气、撕胶带 ASMR 等）
- `src/ui/icons.ts`：界面内联图标定义

### 应用入口与样式
- `index.html`：单页入口、竖屏 HUD 与原生 `<dialog>` 弹窗结构
- `src/main.ts`：游戏主循环、触控桥接、本地存档与弹窗交互编排
- `src/style.css`：竖屏手机自适应布局与样式

### 脚本与测试
- `scripts/verify-levels.ts`：无头双 Bot 验关脚本（校验 20 关 + 3 每日残局 100% 可解与难度梯度）
- `tests/core.test.ts`：Vitest 单元测试（状态机、三大机关、广告 `abort`、复活必有解）
- `e2e/cat-box-jam.spec.ts`：Playwright 移动端无头 Chromium 端到端测试与截图验收

### 构建与工程配置
- `package.json`：脚本与开发依赖（Vite、TypeScript、Vitest、Playwright）
- `vite.config.ts`：Vite 构建配置（`base: './'`，输出至 `dist/`）
- `tsconfig.json` / `vitest.config.ts` / `playwright.config.ts`：类型检查与测试配置

---

## 3. 常用开发与验证命令

```bash
pnpm dev             # 启动本地 Vite 开发服务器 (port 5173)
pnpm build           # TypeScript 类型检查 + 生产构建 (输出 dist/)
pnpm preview         # 预览构建产物 (port 4173)
pnpm typecheck       # 仅执行 tsc --noEmit
pnpm test:unit       # 运行 Vitest 核心单元测试
pnpm verify:levels   # 运行双 Bot 验关脚本 (A* + 拟人贪心 Bot)
pnpm test:e2e        # 构建并运行 Playwright 端到端验收测试
```

---

## 4. 硬性架构约束（修改代码前必读）

1. **零外部重型依赖**：禁止引入 Cocos / Phaser / Pixi 等外部游戏引擎，禁止依赖外部图片与音频文件；全部使用纯 Canvas 2D 绘制与 Web Audio 实时合成。
2. **核心层纯净解耦**：`src/core/` 必须与 DOM、Canvas 及平台 SDK 完全解耦，便于后续接入微信小游戏或小红书小工具等 `PlatformAdapter`。
3. **移动端适配**：严格按 `dpr = Math.min(window.devicePixelRatio, 2)` 物理像素缩放，适配 `375×667` 至 `430×932` 竖屏视口。
4. **关卡修改必验关**：凡调整关卡配置、机关规则或生关器逻辑，必须重新执行 `pnpm test:unit` 与 `pnpm verify:levels`，确保 100% 可解且无拓扑死锁。

---

## 5. 跨端发布参考（小红书小工具）

- **发布入口**：小红书创作服务平台 → Builder Hub → 小工具（以根目录直出 `index.html` 的纯离线 `.zip` 上传，建议 2MB 以内、上限 10MB）。
- **待适配要点**：
  1. `vite.config.ts` 构建目标由 `es2022` 降级为 `es2017` 以兼容 Android WebView 61+。
  2. 《猫快递面单》保存接入 `window.xhs.miniTool.saveImageToPhotosAlbum`（非小红书环境降级为 `<a download>`），可选接入 `postNote` 晒单。
  3. 模拟激励视频广告弹窗（`ad-dialog`）需替换为适合小红书小工具的原生交互/复活机制。
  4. 顶部 HUD 增加小红书容器安全区/胶囊栏避让（`env(safe-area-inset-top)` 或 `getWindowInfo()`）。
  5. 检查原生 `<dialog>` / `closedby` 在低版本 WebView 下的兼容性，并在正式包中隐藏开发期诊断埋点导出入口。
