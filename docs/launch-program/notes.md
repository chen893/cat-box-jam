# 上架与品质打磨追踪（猫猫钻纸箱 · 暴躁大鹅摸金）

本文件由主协调 Agent 单独维护，其他 Agent 不写。

## 目标与范围收敛

两款游戏均为**纯单机小游戏**，聚焦两件事：
1. **游戏质量与真实游玩体验打磨**（首局上手、触控手感、难度递进、诚实评价、经济闭环、性能帧率、存档与包体瘦身）。
2. **真正可提审上架微信小游戏的硬门槛**（纯单机备案零隐私 API、真机零黑屏/零卡死、健康游戏忠告与适龄提示、安全区避让、包体余量、基础原生分享与热更新守卫）。

明确不做：
- **暂不接数据埋点与后台统计配置**（不接 `wx.reportEvent` / We分析事件，同时砍掉《猫猫钻纸箱》占存档 96% 的未上传本地死遥测）。
- 不 push、不上传微信后台、不提审。

## 盲测与协作纪律

- **后续黑盒盲测统一走 `tmux` + `codex exec -m gpt-6.2-sol`**：通过 [run-codex-blind-qa.sh](run-codex-blind-qa.sh) 运行，内核 `alarm(1800)` 硬限时 **30 分钟**，超时自动发送停止指令并清理进程。
- **跨模型独立验收（Verifier）**：Gemini Worker 完成提交后，由 OpenAI `codex exec -m gpt-6.2-sol` 对当前 head 独立审查并跑全量门禁，通过后由主协调 Agent 唯一合入 `main`。

## 阶段进度

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| 0 | 基线：两款游戏当前代码过门禁后提交进 git | 完成（`e2d1d4a`、`162ec62`） |
| 1 | 摸底：合规调研、双游戏白盒审计、首轮黑盒盲测 | 完成（产出 4 份完整报告 + 大鹅触控死锁根因定位） |
| 2 | 修复与体验打磨：4 个独立单元（G1、G2、C1、C2）并行 worktree 实施与跨模型验证合入 | 进行中（G1 已提待验，G2/C1/C2 并行开发中） |
| 3 | 终验：`tmux + codex gpt-6.2-sol` 30 分钟限时黑盒盲测复验、双端构建门禁、真机签收清单 | 待开始 |

## 阶段 1 体验与上架关键根因汇总

1. **《暴躁大鹅摸金》H5 触控摇杆静置 2 秒后首拖死锁（P0 体验阻断）**：`input-controller.ts` 中静置超过 `RECENT_TOUCH_WINDOW_MS` 后，先到达的 `pointerdown(touch)` 以 `'pointer'` 抢占摇杆，0.1ms 后到达的同指 `touchstart` 刷新 `lastNativeTouchMs` 却因摇杆非空提前返回，导致后续 `touchmove` 与 `pointermove` 双双丢弃整段拖拽。
2. **《暴躁大鹅摸金》微信真机首帧与注销黑屏（P0 上架阻断）**：`wx.createCanvas()` 无 `addEventListener`，且无 `self` 全局对象导致 Three r162 `WebGLRenderer` 构造与 `WebGLAnimation.stop()` 抛错；缺《健康游戏忠告》；横屏未读 `safeArea`；交战 HUD 每帧整屏重传纹理；拾取格缺 `$` 价值展示、暂停重开无丢包提醒、风暴夜视偏暗。
3. **《猫猫钻纸箱》纯单机备案阻碍、包体贴线与 `onShow` 重放（P0/P1 上架与性能）**：包内含 `wx.saveImageToPhotosAlbum`（属隐私表接口，阻碍纯单机免 ICP 先行发布）；`4,054,042 B` 包体含 `3.06 MB` 未量化撸猫 PNG 且冷启动全量解码；`onShow` 重放启动 `query` 会重置关卡；本地死遥测占存档 `144 KB`（96%）拖慢每步读写。
4. **《猫猫钻纸箱》首玩 24 分钟留存痛点（P1 体验）**：偷看一眼「今日残局」会把首页主按钮劫持成「继续残局」并锁在未解锁章节；前 9 关无新机制、帮助无限免费且「已满」仍能无限点提示、用 5 次提示+回退仍评「一气呵成」；小鱼干缺少消耗出口、5 关礼盒仅 `+1` 鱼干；顶栏选箱后水平重排导致连点误选。

## 单元与 Worker 台账

| 单元 | 角色 / 模型 | Worktree / 分支 | 核心交付 | 状态 |
| --- | --- | --- | --- | --- |
| G1 | Owner (`8fc2436e`) + Verifier (`deepseek-v4-pro`) | `g1-wx-runtime-guard` (`feat/goose-wx-runtime-guard`) | 微信画布与 `self` 垫片、健康忠告+12+、主循环防冻结、热更/GC 守卫 | 已验证合入 `main`（`2d2b386`） |
| C1 | Owner (`bf06b57b`) + Verifier (`deepseek-v4-pro`) | `c1-wx-standalone-slim` (`feat/cbj-wx-standalone-slim`) | `onShow` 防重放、零隐私 API 单机门禁、PNG 量化瘦身与懒加载、多指与热更容错 | 已验证合入 `main`（`d6583f0`，包体 `1.43 MB`） |
| G2 | Owner (`791840e8`) | `g2-touch-ux-polish` (`feat/goose-touch-ux-polish`) | H5 摇杆死锁修复、横屏 `safeArea`、HUD 降频与自适应降级、原生分享、物品 `$` 价值与夜视/重开提醒 | 已完成 3/4 个提交（`8db5bf6`..`cf1ced7`），收尾中 |
| C2 | Owner (`abcdacaa`) | `c2-core-ux-pacing` (`feat/cbj-core-ux-pacing`) | 砍死遥测、首页主按钮防劫持、前章机制递进、提示上限修复、诚实评价、鱼干出口、货架原地补位 | 已完成 2/3 个提交（`f47cd22`..`3a181f5`），收尾中 |
