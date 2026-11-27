# 《猫猫钻纸箱》Web MVP（纯 Canvas 2D + 双 Bot 验关版）

竖屏单手操作的纯 HTML5 2D Canvas 解谜游戏验证版，零外部游戏引擎、零外部图片与音频文件，核心状态机（`src/core/`）与浏览器 DOM/Canvas 完全解耦。

## 快速运行与自动化验证

```bash
# 本地开发预览
pnpm dev

# 生产构建 (TypeScript 严格校验 + Vite 打包)
pnpm build

# 1. 核心状态机、三大机关、广告 abort 门控与复活后必有解单元测试
pnpm test:unit

# 2. 无头双 Bot (A* 精确求解器 + 拟人贪心 Bot × 320 局/关) 校验 20 关 + 3 每日残局种子
pnpm verify:levels

# 3. Playwright 移动端无头 Chromium 端到端全链路实测与截图生成
pnpm test:e2e
```

## 目录结构

- `src/core/`：纯逻辑内核（状态机 `engine.ts`、A* 与拟人贪心双 Bot `solver.ts`、逆向 DAG 生关器 `generator.ts`、20 关题库 `levels.ts`、模拟激励视频门控 `ad-gate.ts`、奇葩容器配置 `containers.ts`、诊断埋点 `telemetry.ts`）
- `src/render/`：纯 Canvas 2D 真猫三层视觉编码与五大微交互（`cat-art.ts`、`board-renderer.ts`）及 3:4 热敏纸《猫快递面单》生成器（`receipt-poster.ts`）
- `src/audio/`：纯 Web Audio API 实时合成猫叫、飞机耳哈气、封箱撕胶带 ASMR 等音效（`sound-engine.ts`）
- `src/main.ts` / `src/style.css` / `index.html`：竖屏手机自适应 UI、原生 `<dialog>` 弹窗闭环与触控桥接
- `scripts/verify-levels.ts`：双 Bot 数学验关与难度梯度报表脚本
- `tests/core.test.ts`：Vitest 单元测试集
- `e2e/cat-box-jam.spec.ts`：Playwright 全链路自动化验收脚本
