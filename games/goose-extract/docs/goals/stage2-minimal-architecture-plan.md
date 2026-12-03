# 《暴躁大鹅摸金》阶段 2 极简核心玩法范围与低耦合并行架构方案

> **目标**：严格遵守「功能极简、质感/配置死磕 3A 级」铁律，承接 V2 基线与 [`good_standard_report.pdf`](../../taste_standards/goose-extract/good_standard_report.pdf)，在最小高密切片内补齐 **「紧凑 3 点位藏身处 ↔ 巴士货巷摸金」** 完整闭环、清零 V2 残留画面/音画/触控病灶，并落地双端共享 `packages/session` 与微信零 DOM 薄壳，为阶段 3 四路零冲突并行开发与阶段 4 双子 Agent 隔离盲测做好准备。

---

## 一、极简核心玩法范围（做减法，把工时全砸在 3A 品质）

### 1. 本轮唯一核心切片：「大鹅值班小院 ↔ 巴士货巷」3 分钟搜打撤闭环（Astra P0 极简收窄定稿）
1. **紧凑 3 点位可走动藏身处（「大鹅值班小院」· `14m × 10m` 一屏全览）**：
   - 暖黄昏红砖矮墙微缩院落（与货巷共用像素调色板、单盏 1024px 柔阴影与地面烘焙暖光池，严禁复刻图 04 冷灰工业地堡与铁丝网隔间）；
   - **仅设 3 个 5 步可达实体点位**，支持自由走过去触发，同时底部提供 3 颗 `≤2` 字单点快捷直达（**直接打开面板或触发出发，取消自动寻路**，零导航工时膨胀）：
     - **仓库箱（左）**：`3×4`（固定 `12` 格）战利品仓；单点变现得钞票；带任务/升级微标物品须二次 `确认` 防误卖；**满仓确定性规则**：撤离成功时按高价优先入库，超出 12 格的溢出物品自动按原价 **100% 折现**入钱包（零丢物、零卡死）；
     - **工作台（右上）**：本轮聚焦交付 **1 项高感知可买升级**——**`扩格背囊`（`9 → 12` 格）**，支持 **材料（`扳手 × 1`）** 或 **通用钞票兜底（`$180`）** 一键升级，购买后立即写入存档并在下一局进图生效（后续升级梯队留待下一阶段）；
     - **出发铁门（中轴）**：走近自动微推门缝、绿灯轻呼吸，交互直接出征「巴士货巷」。
   - **单核心目标**：小院内同步开放 **1 条 `≤ 12` 字核心目标**（`大巴旁带回1把扳手`，奖励 `$200`），杜绝滞后跑腿任务与滚动任务树；所需杂物在翻箱/背包/仓库左上角自动亮 **`6×6px` 琥珀防误卖微标**。
2. **「巴士货巷」3A 质感与手感死磕（不扩图、不堆枪，把现有切片磨到封神）**：
   - **视觉 6 大 3A 升级**：
     1. 消灭外围黑蓝虚空与悬浮松树（暗林落叶平铺贴图 + 暖深靛褐暗区 + 外围松树低明度退景）；
     2. 重写前景墙 Bayer 透视窗（相机→主角线段胶囊距离，中心 100% 全镂空露清晰白鹅 + 粗像素柔边，彻底消灭灰麻点糊脸与墙壳破洞）；
     3. 接地 AO 改圆角羽化暖深褐压痕 + 3D 草簇根暗尖暖渐变；
     4. 脚下光圈与扇形视野 `smooth-max` 无折角融合；
     5. 撤离烟雾与粒子去“大冰块感”（`sin(life*PI)` 胀缩归零 + 环境色淡出）；
     6. 底栏武器/背包图标统一为同调色板 24×24 描边像素图 + 墙面弹孔压痕复用池（24 槽 `InstancedMesh`，`+1 DC`）。
   - **手感/音画/触控 6 大根治**：
     1. 修通 UI 点击（拿物/回血/开关门）的 `SimEvent[]` 音频派发，彻底消灭点击静音；
     2. 修正野狗受击不发鹅叫（改独立低频犬呜）、主角中弹同步爆白羽+受击鹅叫、墙后保安鹅叫接入低通滤波；
     3. 短步枪改为“前 3 发激光点射 + 第 4 发扩圈”阶梯散布 + 空仓咔哒声；
     4. 修正 3 秒撤离圈入圈第 0 秒即响第 1 拍（完整 `3→2→1`）、消除金物钟琴 `80ms` 音画延迟、翻箱自动朝向箱子且箱空停啄、急停防饱和与钢盔滞后回弹；
     5. 重做 `844×390` 横屏双拇指触控（左半屏浮动摇杆、右摇杆轻推微吸瞄准+过阈开火、`pendingTapFire` 防极速单点吞枪、`lostpointercapture` 防粘连、全交互热区 `≥ 48px`、定锚触控互动钮 `≥ 44px`、手机端独立世界投影暴击红金 X）；
     6. 彻底清零反 AI 味残留（删除暂停页 21 字 PC 键位口诀、增高 `.loot-header` 至 `36px` 让关闭钮实测 `≥ 36px`、纯开背包补关闭钮、清除初始字面 `0`）。
   - **低挫败保护**：武器与已购升级永久保留；撤离成功 100% 入仓（超 12 格按原价 100% 折现）；受挫保留 `rawCashCarried` 并保底带回 **50% 当局原始现金**（0 元隐藏），结算仅 `回院` / `重来` 2 字双出口。

### 2. 本轮「坚决不做清单」（严防范围膨胀稀释 3A 品质）
- 坚决不做 `52×52` 扩图或第 2 张战斗地图；
- 坚决不做自动寻路导航、滚动任务链、多档多级升级树；
- 坚决不做泵动霰弹/冲锋枪/多武器库或枪械配件词条树；
- 坚决不做口渴/饥饿/体力/辐射/流血生存条、多弹种口径、小数 `kg` 负重；
- 坚决不做死一次清光装备或同图跑尸；
- 坚决不做基地落地镜换装捏脸、健身房 NPC、多层蓝图建筑；
- 坚决不做战力分、连胜分、探索百分比、多级商店 Tab、激励广告或假广告弹窗；
- 坚决不做全屏后处理（Bloom / SSAO / DOF）与多动态点光源。

---

## 二、五层低耦合跨端架构与冻结契约

```text
packages/core      (纯 ES2017 · 确定性物理/遮挡/战斗/AI/藏身处地图/升级与任务纯数据，零宿主依赖)
       ▲
packages/session   (纯 ES2017 · 跨端状态机/只读写保护 StorageAdapter/幂等账本/可空 ViewModel/共享 copy-table，零 DOM)
       ▲
   ┌───┴───────────────────┐
packages/render        packages/audio      (经 PlatformAdapter 注入画布与音频宿主，零硬编码 document/window)
   └───┬───────────────────┘
       ▼
apps/h5 (Web 极薄壳，拆 5 模块)   |   apps/wechat-game (微信零 DOM Canvas 2D 极薄壳 + 胶囊安全区避让)
```

### 1. 关键跨包接口契约（阶段 3 启动前由主 Agent 冻结提交，主责人独占包清单、锁文件与共享导出）
- **`packages/core` 冻结契约**：
  - `MapId = 'hideout_yard' | 'bus_alley'`，`MapDef.mode: 'hideout' | 'raid'`，`MapDef.stations: readonly HideoutStationDef[]`；
  - `LoadoutConfig = { readonly bagMaxSlots: number }`；`new GooseWorld(seed, mapId, loadout)` 与 `world.reset(seed, mapId, loadout)` 支持小院与货巷自由切换；
  - `InteractPrompt.kind = 'container' | 'door' | 'stash' | 'workbench' | 'deploy_gate'`；
  - `RunSettlement` 携带 `runId: string`、`extracted: boolean`、`rawCashCarried: number`（死亡不抹零）、`items: readonly BagItem[]`、`totalValue: number | null`；
  - `SimEvent` 补齐：`dry_fire`、`dog_yelp`、`upgrade_stamp`、`cash_sell`，`goose_honk` 增加 `occluded: boolean`；
  - 纯函数数据：`createHideoutYardMap()`、`BAG_UPGRADE_RECIPE`（材料 `wrench × 1` / 钞票兜底 `$180` → `12` 格）、`PRIMARY_GOAL_DEF`（`大巴旁带回1把扳手`，奖励 `$200`）、`isItemWanted(itemId, bagUpgraded, goalClaimed)`。
- **`packages/session` 冻结契约（新建纯 ES2017 包，无 `LEGACY_*`）**：
  - `StorageAdapter`：`read(key): string | null`（缺失返 `null`，异常必 `throw` 触发 `isReadOnlyLocked = true`）；`write(key, value): void`；
  - `ProfileState`（`schemaVersion: 1`）：`cash`、`stash`（上限 `12` 格）、`bagUpgraded: boolean`、`goalClaimed: boolean`、`settledRunIds: readonly string[]`、`muted: boolean`；
  - **唯一事件出口**：`GooseSessionController` 统一托管并排空 `drainEvents(): SimEvent[]`，所有点击拿物/回血/开关门/卖物/升级/步进产生的 `SimEvent` 均经同一出口交付音频与渲染，彻底杜绝壳层丢事件；
  - **原子落盘结算**：`commitRunSettlement()` 按 `runId` 幂等校验后，将新 `cash`（含满仓 100% 溢出折现或受挫 50% `rawCashCarried` 保底）、新 `stash` 与 `settledRunIds` **单次原子 `write()`** 持久化；
  - 全量可空 `T | null` ViewModel 与 `copy-table.ts` 共享文案真源（按钮 `≤ 2` 字、标题/设施/物品 `≤ 4` 字、目标 `≤ 12` 字）。
- **`packages/render` & `packages/audio` 零 DOM 与 Draw Call 预算契约**：
  - **货巷交火峰值 DC 预算拆账（含 Shadow Pass，总上限 `≤ 45`）**：静态高墙/载具合批（主 8 + 仅高体投影 4 = `12 DC`）+ 地面/暗林裙/草簇/接触影（`4 DC`）+ FOV Stencil（`3 DC`）+ 容器/门/屋顶（`<= 8 DC`）+ 主角与可见敌人（关敌人 Shadow Pass 改用接地影，`<= 10 DC`）+ 粒子/弹道/声波/撤离圈/24 槽弹孔 `InstancedMesh`（`5 DC`）+ 微信 HUD 离屏合成 Quad（`1 DC`）= **`<= 43 DC`（目标 `<= 35 DC`，小院 `<= 22 DC`）**；
  - **微信零 DOM 合成契约**：微信小游戏以 `wx.createCanvas()` 为唯一上屏 WebGL 主画布，HUD 绘制在离屏 2D Canvas（仅状态脏标时重绘），通过正交全屏 `CanvasTexture` Quad（`+1 DC`）合成至主画布；触控坐标统一由 `RenderPlatformAdapter.getViewportMetrics()` 做单次换算；
  - `AudioPlatformAdapter`：`createAudioContext(sampleRate)`、`onVisibilityChange`、`onAudioInterruption`；缺 `StereoPannerNode` 安全降级单声道。
- **双端薄壳与双包强门禁**：
  - `apps/h5/src/` 肢解上帝类，拆分为 `platform/web-host.ts`、`input/input-controller.ts`、`ui/hud-view.ts`、`ui/overlay-view.ts`、`main.ts`（`< 260` 行）；
  - `apps/wechat-game/src/` 提供零 DOM 薄壳（`wx-host.ts`、`wx-hud-canvas.ts`、`game.ts`），配套独立构建生成 `dist/wechat/game.js`（`<= 4.0 MB`），`verify-pack.mjs` **缺 `dist/wechat` 或任一包违规必红**，并由 `tests/wechat-shell.test.ts` 验证无 DOM 冷启动、首帧渲染、胶囊 `≥ 8px` 避让与触控命中。

---

## 三、阶段 3 四路零冲突并行开发任务拆解

> **前置步骤（主 Agent 独占）**：评审通过后，先执行 1 次「契约冻结 Commit」，创建 `packages/session` 骨架、导出契约类型与 `package.json` 脚本；随后并行启动 4 位继承当前模型的子 Agent，**文件写入路径严格 0 重叠**：

| 工作包 | 子 Agent 角色 | 独占修改文件路径（严禁越界） | 核心交付与自测 |
| :---: | :--- | :--- | :--- |
| **WP-A** | 核心玩法与藏身处仿真工程师 | `packages/core/src/**`<br>`tests/core.test.ts` | ① `hideout_yard` 3 点位地图与 `UPGRADE_DEFS`/`TASK_DEFS`；② 阶梯 3 发点射、空仓事件、阵营音画事件修正（野狗犬呜/主角受击鹅叫/墙后 `occluded`）、撤离第 0 秒首拍、翻箱自动朝向与防饱和急停；③ 补齐因果与经济闭环单测。 |
| **WP-B** | Session 状态机与存档架构师 | `packages/session/src/**`<br>`tests/session.test.ts` | ① 纯 ES2017 `GooseSessionController`、只读写保护 `StorageAdapter`、幂等撤离结算与 50% 受挫保底；② 仓库/卖物二次确认、工作台材料+钞票兜底升级、同步任务刷新与防误卖微标；③ 全量 `T \| null` ViewModel 与 `copy-table.ts`；④ 故障注入、零值隐藏与幂等单测。 |
| **WP-C** | 3A 视觉渲染与跨端音画工程师 | `packages/render/src/**`<br>`packages/audio/src/**`<br>`tests/render-audio-contract.test.ts` | ① 6 大 3A 视觉升级（暗林外围、胶囊射线 Bayer 透视、柔羽化 AO + 根暗尖暖草、smooth-max 光锥、缩零淡出撤离烟雾、24×24 底栏像素图标 + 24 槽弹孔池）；② 3 点位小院微缩合批与走近微动态；③ 修复 `skirtMesh`/`grassMesh` 泄露、POT 快速地面纹理、动态声波边界、`PlatformAdapter` 去 DOM；④ 5 处精准音频补齐（低通鹅叫、空仓咔哒、犬呜、0ms 金物钟琴、升级/卖物音）。 |
| **WP-D** | 双端薄壳、触控手感与门禁工程师 | `apps/h5/**`<br>`apps/wechat-game/**`<br>`scripts/verify-pack.mjs`<br>`tests/wechat-shell.test.ts` | ① 肢解 `main.ts` 并修通全部 `SimEvent[]` 派发；② 重做 `844×390` 浮动摇杆/微吸瞄准/`pendingTapFire`/`lostpointercapture`/全 `≥48px` 热区/双端暴击 X；③ 清零暂停口诀、修复 `.panel-close` 36px 裁切、接入小院极简透视 UI；④ 搭建零 DOM `apps/wechat-game` 壳（含胶囊避让）与升级全量 `verify-pack.mjs` 静态门禁。 |

---

## 四、主 Agent 合并闸门与阶段 4 隔离盲测衔接

1. **合并验证**：四路完成 → 主 Agent 统一集成对齐 → 运行全量 `pnpm check:all`（`typecheck` 全包 + `vitest run` + H5 & 微信双端构建 + 升级版 `verify-pack.mjs`）→ 生产构建启动本地预览服（零调试后门）。
2. **阶段 4 双子 Agent 隔离盲测与两段式 3A 品鉴**：
   - **子 Agent A（黑盒执行官）**：加载 `blind-blackbox-qa` Skill，零剧透（不给源码、不给设计稿、不给参考图）执行全流程黑盒测试，强制独立产出 `文件 1：客观验收文档（无结论版本）` 与 `文件 2：Agent A 验收结论`；
   - **子 Agent B（独立 3A 品鉴官）**：第一阶段仅投喂 `文件 1（无结论版本）` + 5 张参考截图 + `wechat-aaa-acceptance-standard.md` 输出无锚定独立品鉴；第二阶段再开放 `文件 2`，综合裁决输出最终《3A 级综合品鉴报告》，如有未达标项立即发起返工直到双 Agent 验收全绿。
