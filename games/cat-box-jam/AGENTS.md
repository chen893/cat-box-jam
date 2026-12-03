# AGENTS.md — 《猫猫钻纸箱》工程架构与协作准则

> **当前项目阶段：未上线零用户（Pre-launch / Zero Live Users）** —— 严禁编写或保留任何 `LEGACY_*` 旧存档迁移垫片与废弃双套兼容分支；统一采用 `cat-box-jam-v5` 存档与 G-Set 幂等账本，淘汰的旧代码/旧字段直接连根删除（遵循 LL-008）。

本文件定义本仓库的跨端架构边界、可泛化的工程不变量（Invariants）与验收纪律，供 AI Agent 与开发者在演进功能、重构和发版时遵循。

---

## 1. 文档入口

- 项目说明与构建指南：[README.md](README.md)
- 微信构建与提审材料：[docs/release/wechat-launch-kit.md](docs/release/wechat-launch-kit.md)
- 质量提升与跨端打磨经验沉淀：[docs/quality-elevation/lessons-learned.md](docs/quality-elevation/lessons-learned.md)

---

## 2. 跨端 Monorepo 边界（3 共享包 + 2 壳产 3 端）

按**依赖方向单向收敛**划分层次，业务逻辑与平台差异通过契约注入隔离，不在共享层分支判断平台：

| 层级 / 包 | 职责与核心契约 | 运行环境边界 |
| :--- | :--- | :--- |
| `packages/core` | 玩法状态机、题库与预验题池、验关/求解器、奖励门控与埋点模型 | **纯 ES2017，零 DOM / 零 Canvas / 零 Node**（独立 `tsconfig` 强检） |
| `packages/session` | 跨端业务编排：`GameSessionController`、`StorageAdapter`、`PlatformPolicy`（局次与版本、存档读写保护、终局待办、奖励预验与结算模型） | **纯 ES2017，零 DOM / 零 Canvas**（独立 `tsconfig` 强检，可无头单测） |
| `packages/render` | Canvas 2D 盘面、美术、粒子与面单绘制；核心宿主契约 `BoardCanvasHost` | 仅依赖标准 Canvas 2D 子集，宿主能力由壳注入 |
| `apps/h5` | H5 视图壳（一壳双出：Web 试玩/E2E + 小红书小工具离线包），含音频合成与 H5 宿主适配 | DOM + CSS + Web Audio；按构建模式注入对应宿主与策略 |
| `apps/wechat-game` | 微信小游戏壳（主画布创建、纯 Canvas HUD/终局交互、微信平台适配） | 无 DOM 小游戏运行时 |

---

## 3. 核心工程不变量（泛化准则）

修改代码、接入新平台或引入新功能时，必须守住以下跨端通用原则：

1. **零重型外部引擎与受控离线自包含**
   - 严禁引入外部游戏引擎及运行时外部 CDN 图片/音频依赖；核心盘面视觉保持纯 Canvas 2D 与内联 SVG 绘制、基础音效保持实时音频合成；允许在严格体积门禁内（小红书离线 ZIP ≤ 2MB、微信主包 ≤ 4MB）引入仓库内预压缩的离线轻量媒体资产（透明 PNG 立绘、低码率循环 BGM 与短音效），加载失败时必须优雅降级至纯 Canvas / 合成音，DOM 严禁使用 Emoji 或 Unicode 图形符号。
2. **最低运行时兼容靠机器门禁，而非人工记忆**
   - 共享核心层受独立最低目标 `tsconfig` 强约束，禁用目标 WebView / 小游戏基础库缺失的高版本内置 API（包括深拷贝、新式画布/CSS 特性等，必要时在渲染或样式层提供标准回退）。
   - 发行包需经由构建后静态门禁自动校验入口模块格式、目录结构、体积预算，并确保测试桥、调试入口与开发期数据在生产产物中被编译期彻底剔除。
3. **持久化存储必须区分“缺失”与“读取异常”**
   - 任何跨端 `StorageAdapter` 仅在明确确认键不存在时返回空值；遇到容器 I/O 失败、未就绪或异常时必须向上抛错。
   - 会话层在启动读档异常时自动进入只读写保护模式（允许继续游玩，严禁写回默认进度覆盖用户既有存档）；容器平台遵循各自官方存储规范，不违规静默回退到浏览器存储。
4. **宿主资源所有权外置与降级韧性**
   - 主画布创建权、单调时钟、视口/安全区与胶囊避让、触控坐标换算、相册导出和显隐生命周期全部由外层壳负责并注入共享层，共享渲染代码不得直连宿主全局对象。
   - 离屏缓存、压缩器音频节点、系统震动、相册授权等增强能力均须支持失败后优雅降级，绝不阻断核心游玩与终局出口。
5. **异步奖励与终局状态机严禁丢入口或越权兑现**
   - 所有奖励/救场选项须先预验当前局面可执行性再展示，兑现时绑定局次与状态版本并复核核心规则资格，防止换局、重复回调或未达条件时误发；未兑现时不扣减额度。
   - 仅以平台官方明确的完成信号发放奖励，严禁将非确定性社交回调（如分享或发帖触发）作为发奖凭证；未配置外部广告位等平台能力时须隐藏对应入口或给出明确反馈，禁止静默无响应按钮。
   - 终局弹窗与辅助弹窗须通过统一的待办状态机协调，确保任意时刻至多一层模态窗且关闭辅助弹窗后终局出口始终可达。
6. **重计算离线化**
   - 耗时关卡生成与大规模模拟验证前置到构建期预验产出，运行时保持主线程瞬时响应与可预测的兜底行为。

---

## 4. 变更验收矩阵与质量把关纪律

### 4.1 常用命令

```bash
pnpm dev             # 启动本地 H5 开发服
pnpm preview         # 预览 Web 生产构建
pnpm typecheck       # 全包独立严格类型检查（含 core/session 零 DOM 强检）
pnpm build           # Web 生产构建 (dist/web/)
pnpm build:xhs       # 小红书离线包构建与静态门禁校验 (dist/xhs/ & dist/cat-box-jam-xhs.zip)
pnpm build:wechat    # 微信小游戏构建 (dist/wechat-game/)
pnpm build:all       # 三端全量构建
pnpm test:unit       # Vitest 核心与跨端会话无头单元测试
pnpm verify:levels   # 全量题库可解性、胜线回放与分题型验收
pnpm test:e2e        # 独立 E2E 构建 + Playwright 移动端端到端验收与截图
```

### 4.2 按改动范围执行的最小验收集

| 改动范围 | 必跑验收项 |
| :--- | :--- |
| `packages/core` | `pnpm typecheck` + `pnpm test:unit` + `pnpm verify:levels` |
| `packages/session` | `pnpm typecheck` + `pnpm test:unit` + `pnpm build:all` |
| `packages/render` / `apps/h5` | `pnpm typecheck` + `pnpm build:xhs` + `pnpm test:e2e` + **肉眼复核 `test-results/screenshots/`** |
| `apps/wechat-game` | `pnpm typecheck` + `pnpm build:wechat`（正式提审注入 `WX_APPID` 与 `VITE_WX_REWARDED_AD_UNIT_ID`） |

### 4.3 验收与评审纪律

- **自动化绿灯 ≠ 视觉签收**：凡涉及 Canvas 绘制、布局或 CSS 动效变更，必须在过渡动画进入稳态后抓拍并逐张查阅最新 E2E 实机截图，核查边界裁切、元素遮挡、半透明叠影、单字孤行、状态反馈连贯性与焦点样式；`<dialog>` Top Layer 开启期间的提示必须渲染在弹窗内部，严禁复用弹窗外全局 Toast。
- **本地模拟 ≠ 平台真机签收**：Playwright 仅验证 Web 模拟环境；发版前须在对应平台真机/开发者工具完成冷启动、杀进程读档恢复、安全区/半屏高度、权限拒绝降级、音频中断恢复及真实广告回调闭环验证。
- **评审与多 Agent 协作**：先对齐减法范围与模块契约再并行实现；对外部或子 Agent 评审意见须独立对照源码核实，并聚焦可复现的运行阻断、数据损坏与核心逻辑缺陷，避免低信噪比吹毛求疵。
