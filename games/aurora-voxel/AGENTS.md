> **当前项目阶段：未上线零用户（Pre-launch / Zero Live Users）** —— 允许直接重构存档结构与配置，**严禁编写任何 LEGACY_* 旧存档兼容迁移代码**。

# 星穹浮窑（Aurora Voxel）跨端架构与验收准则

## 核心跨端架构红线

1. **`packages/core` 纯 ES2017 零宿主依赖确定性仿真**：
   - 严格锁定 `target: "ES2017"`、`lib: ["ES2017"]`，严禁出现 `window`、`document`、`localStorage`、`Math.random`、`Date.now`、`performance.now`、`structuredClone` 及任何 Three.js / Node.js 依赖。
   - 全部战斗、SDF 浮岛物理与掉落均通过固定步长 `world.step(dt, input)` 与 `SeededRng` 确定性推进。
   - 装备 `uid` 严格无全局临时自增撞号：仓库内锻造/补给箱统一递增持久字段 `vault.nextItemSeq`，局内掉落统一按 `runId + dropSeq`（`r${runId}_d${dropSeq}`）确定性生成。
   - 武器**永久品阶**（`weaponPermanentRarities` / `weaponPowerMults`，仅源自出征永久配装）与**局内临时超频等级**（`weaponOverclockTiers: 1 | 2 | 3`）严格分账，局内试用拾取武器或选卡超频绝不篡改永久品阶属性。

2. **`packages/session` 纯 ES2017 双端共享状态机**：
   - 严格锁定 `target: "ES2017"`、`lib: ["ES2017"]`，零 DOM / 零宿主时钟与随机，由 Web/H5 主端与微信小游戏副壳 100% 共享。
   - 统一通过 `AuroraSession.dispatch(command)` 与只读 `CampViewModel` 管理永久仓库（存储键 `aurora_voxel_vault_v2`）、5 项星穹工坊强化、保险箱扩容、三合一锻造、定向武器追踪、章节解锁、悬赏与古董图鉴（卖出古董后永久保留图鉴解锁记录）及按 `committedRunIds` 去重的幂等结算。
   - `StorageAdapter` 严格区分“键不存在（返回 `null`，初始化新档）”与“读取或 JSON 解析异常（抛出错误，`AuroraSession` 捕获后开启 `readOnlyProtected = true` 只读保护锁，允许当次内存游玩但拒绝覆写磁盘防洗档；`setItem` 失败如实记录 `lastSaveError` 供界面内联提示）”。
   - `RewardedAdAdapter` 按 `runId + targetId + requestId` 强校验并记录已消费凭据，杜绝取消误发奖、重复回调或跨局迟到回调污染。

3. **`packages/render` 窄宿主契约与合批性能预算**：
   - 锁定 `three@0.162.0` 并具名按需导入（严禁 `import * as THREE from 'three'`）；通过窄 `RenderHost` 画布接口解耦浏览器专属 DOM 假设，为微信小游戏唯一 WebGL 主画布铺平道路。
   - 跨区域 `InstancedMesh` 必须显式设置 `frustumCulled = false`；动态销毁几何体与材质必须调用 `.dispose()`。
   - 启用 `renderer.info.autoReset = false` 并在每帧渲染入口 `renderer.info.reset()`，通过 `renderer.getFrameStats()` 精确采样整帧（阴影 + 场景 + 特效）指标，确保稳态常驻 **`Draw Call <= 50`**、活跃三角面 **`<= 65k`**。

4. **交互、安全与包体门禁**：
   - 微缩体素星穹青铜浮窑视觉体系；模态弹窗内的提示与确认面板（含本地 0.5s 模拟激励面板）必须内联渲染在当前模态窗内部，严禁调用原生 `window.confirm` 或外层漂浮 Toast；CSS 直接修改原选择器，禁止在文件尾部堆叠覆盖补丁。
   - 生产构建严禁残留 `__auroraDebug`、`__auroraStats` 或任何瞬移/秒怪/刷钱调试后门（开发态只读性能探针必须置于 `if (!import.meta.env.PROD)` 内由构建摇树剔除）。
   - 包体硬红线：Web/H5 构建产物 `dist/web <= 3.5 MB`，微信小游戏壳 `apps/wechat-game <= 4.0 MB`；`apps/h5/public/icons/` 与代码引用保持 1:1 零缺图、零孤儿废图、零 `.svg` 残留。

## 验收命令

工作目录固定在 `games/aurora-voxel`：

```bash
pnpm typecheck && pnpm test:unit && pnpm build && pnpm verify:pack
```
