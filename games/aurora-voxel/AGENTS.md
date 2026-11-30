# 极光浮岛（Aurora Voxel）架构与验收准则

## 5 条防返工架构红线

1. **`packages/core` 零 DOM / 零 Three / 零 Node / 零非确定性 API**：严格 `lib: ["ES2017"]`，禁止 `Math.random()` / `Date.now()` / `performance.now()`，全部仿真通过固定步长 `world.step(dt, input)` 推进。
2. **零外部大资产与零 WASM**：全程序化体素网格、零外部贴图与音频文件，保证未来小红书离线 ZIP `< 2 MB`、微信/抖音首包 `< 4 MB`。
3. **`packages/render` 具名按需导入 `three` + 宿主外置**：严禁 `import * as THREE from 'three'`；锁定 `three@0.162.0` 保 WebGL1/WebGL2 自动兜底；常驻 Draw Call `<= 45`、活跃三角面 `<= 55k`、碎片对象池零每帧 GC。
4. **审美与视觉红线**：严格对标自然森林苔绿有机大岛（占屏 65%–75%）+ 细密草花/萤火 + 暖黄路灯光晕 + 柔和接触影 + 深黑卡通描边潮玩体素角色 + 旋转银河与垂直极光 + 奶油白粗黑描边现代 UI；严禁荧光薄荷青塑料方盒。
5. **无状态 HUD**：UI 仅消费 `HudViewModel` 并派发语义输入，确保后续 1–2 天即可用 Canvas 2D HUD 迁入微信/抖音小游戏。

## 验收命令

```bash
pnpm typecheck
pnpm test:unit
pnpm build
```
