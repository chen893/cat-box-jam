# 暴躁大鹅摸金（Goose Extract）

横屏 3D 像素微缩玩具风俯视角 PVE 搜打撤与动作 RPG 微信小游戏，提供 **Web H5（`1.21 MiB` / `1,271,621 bytes`）** 与 **零 DOM 微信小游戏（总包 `1.12 MiB` / `1,175,385 bytes`，其中 `game.js` `960,071 bytes` + 3 份 MP3 音频 `215,249 bytes`）** 双端生产构建包，均内置安全屋/战局 BGM 与撤离凯旋音效（精确构建清单见 `dist/build-manifest.json`）。

> **当前验收边界说明**：最新 Sol-Fix 修订版已完成 6 包 TypeScript 校验、**122 项单测与合同测试**、升级版 `verify-pack.mjs` 强门禁（逐实例 `InstancedMesh` + 媒体头校验）及无头 Chromium 原生触控/WebGL 实机回归；**人类 3 分钟真机实玩签收与微信开发者工具真机原生音频/温控验证待真机终审确认**。

## 核心体验亮点（Iter 6 + Sol-Fix 修订版）

- **4 张真·生物群落大地图（满载峰值 `41–42 / 45 DC`，零透明 `DoubleSide`）**：`货巷`（红砖老街+废弃大巴）、`南港`（蓝钢龙门吊+透视铁丝网+蓝黄海运集装箱+钢板墙）、`沙站`（黄土砂岩墙+荒漠加油站罩棚+沙袋+红油桶阵+周期沙尘暴）、`雪岭`（厚雪冰凌原木墙+白顶雪松+晶莹冰湖滑行+双暖橙篝火），每图 100% 驻守差异化命名 Boss、钥匙金库房与 `95s` 风暴夜袭（含暗区可读性亮度下限保护）。
- **3D 跟班小鹅仔实体安全箱 & 大金藏品墙**：背着金锁小铁盒的 3D 小鹅仔全程随行，随身保险箱（`1→2` 格，严格原子存入不静默回退背包）死也不掉；小镜子内置动态大金/Boss 藏品墙与 3 款 Boss 成就装扮（`金羽` / `金盔` / `夜视`）。
- **深度战备经济与防漏洞状态机**：黑市商鹅（12 商品零套利、一键清仓、显式 `$` 余额、320ms 滑动窗口防双击 `opId`）、单调持久化 `runId` 与撤离结算解耦、局内护甲耐久与自有手雷真实消耗写回、写盘失败自动回滚只读锁与多标签防覆写、4 把分工武器 + 3 槽改枪 + 1~3 级真实可打碎防弹衣 + 6 条滚动短目标链 + 双端统一满包 `全收`。
- **手机横屏 3A 触控体验**：单通道触控防抖（翻箱一按即开不误关）、微信同批多指 `overlayGeneration` 隔离与孤儿摇杆复位、同源战术 SVG 图标 + 满弹暗灰态、H5 背包/保险箱/换弹 **`48×48px`** 触控热区、顶部 15% 严格零文字。

## 快速启动与微信开发者工具导入

```bash
cd games/goose-extract
pnpm install
pnpm check:all   # 6 包 TypeScript 校验 + 122 项单测与合同测试 + Web/微信双端构建 + 强门禁校验
pnpm preview     # 启动零后门生产预览服（默认 http://localhost:4176/）
# 或开发热更新：
pnpm dev
```

- **微信开发者工具导入**：直接打开 `games/goose-extract/apps/wechat-game`（已内置 `project.config.json` 指向 `dist/wechat/` 及 `game.json` 横屏配置），确保先执行 `pnpm build:wechat` 生成 `dist/wechat/game.js`（`960,071 bytes`）、`dist/wechat/game.json` 与 `dist/wechat/assets/audio/*.mp3`（合计 `1.12 MiB` / `1,175,385 bytes`）。

## 核心文档与可视化验收资产

- [Sol-Fix 审计报告（Codex gpt-6.2-sol 只读复核）](docs/research/iter6-codex-sol-methodology-review.md)
- [终版实机验收图鉴 vs 竞品标杆（PDF）](docs/research/final-visual-competitor-showcase.pdf) · [HTML](docs/research/final-visual-competitor-showcase.html)
- [竞品节奏、地图辨识度与核心数值平衡深度体检（8 页 PDF）](docs/research/competitor-pacing-balance-deep-dive.pdf) · [HTML](docs/research/competitor-pacing-balance-deep-dive.html)
- [竞品差距基线调研（PDF）](docs/research/competitor-gap-analysis.pdf) · [HTML](docs/research/competitor-gap-analysis.html)
- [Iter 6 历史黑盒记录（File 1）](qa_reports/iter6-evidence-no-verdict.md) · [Subagent A 裁决（File 2）](qa_reports/iter6-qa-verdict.md) · [3A 鉴赏官评审记录](qa_reports/iter6-comprehensive-connoisseur-report.md)
- [全量源代码方法论白盒审查报告](qa_reports/iter4-source-methodology-review.md) · [黑白盒交叉比对报告](qa_reports/iter4-blackbox-vs-whitebox-comparison.md)
- [人类视角好标准图文报告（PDF）](taste_standards/goose-extract/good_standard_report.pdf) · [下游 Agent 评估标尺](taste_standards/goose-extract/agent_eval_rubric.md)
- [工程架构与验收准则](AGENTS.md)
