> **当前项目阶段：未上线零用户（Pre-launch / Zero Live Users）** —— 允许直接重构存档结构与配置，**严禁编写任何 `LEGACY_*` 旧存档兼容迁移代码**。

# 暴躁大鹅摸金（Goose Extract）跨端架构与验收准则

## 一、反 AI 味与 3A 质感硬红线（高于一切功能扩展）

1. **视觉与纹理纪律**：
   - 采用 **3D 像素微缩玩具风**：Three.js 3D 几何 + 暖冷分离布光 + 紧跟主角 `26m` 单张 `1024px` 柔阴影 + 清晰接地 AO；**严禁开启全屏后处理（Bloom / SSAO / DOF）与堆叠多动态点光源**；
   - 像素纹理强制 **`magFilter = NearestFilter`（放大锐利像素）+ `minFilter = LinearMipmapLinearFilter`（缩小走预滤层级防斜移闪烁）**；2D 背包图标与 3D 场景共享同一套像素调色板与尺度，禁用写实 AI 插画与单色滤镜伪换皮。
2. **精确遮挡红线（严禁粗糙 1D 距离表）**：
   - 地面扇形暗影使用**基于墙角顶点的 2D 可见多边形（Visibility Polygon）**；墙体立面与墙顶按眼点至表面高度独立判定，迎面容差仅给首撞迎面，严禁薄墙背面漏光、墙顶黑带跳动或隔墙泄位（血条/影子/枪管）；屋顶 `4×4 Bayer` 渐隐仅改绘制、不改物理与视线遮挡。
3. **极简 HUD 铁律**：
   - 局内常驻 UI 总覆盖面积 **`≤ 12%`（计入可见触控件）**；屏幕顶部 `15%` 高度区域 `0` 文字；局内按钮 `≤ 2` 字、物品名 `≤ 4` 字、禁止长段教程弹窗与词条小作文；
   - 开箱/背包时中央 `≥ 35%` 宽度完整透出活体 3D 实景与大鹅，支持肉眼察觉威胁并随时秒关箱跑路，单格 `≥ 48×48px`。

## 二、跨端工程硬红线

1. **`packages/core` 纯 ES2017 零宿主依赖确定性仿真**：
   - 锁定 `target: "ES2017"`、`lib: ["ES2017"]`，严禁出现 `window`、`document`、`localStorage`、`Math.random`、`Date.now`、`performance.now` 及 Three.js / Node.js 依赖；
   - 遮挡几何、墙高、门开关状态、可见多边形、子弹碰撞、AI 真实双阵营感知与撤离幂等结算只保留唯一真源，**严禁编写定时脚本演戏伪造活体生态**。
2. **`packages/session` 纯 ES2017 双端共享状态机**：
   - 零 DOM，可选奖励/提示在 ViewModel 层建模为 `T | null`，零值返回 `null` 不渲染；
   - `StorageAdapter` 严格区分“键不存在返回 `null`”与“读取报错上抛开启只读写保护”。
3. **`packages/render` 性能、帧时间与包体预算**：
   - 按需具名导入 `three`（禁 `import * as THREE`）；动态/跨区 `InstancedMesh` 显式设 `frustumCulled = false`；销毁几何体与材质必调 `.dispose()`；
   - 稳态 **`Draw Call <= 45`**、活跃三角面 **`<= 55k`**；最低目标真机 10 分钟循环运行末 3 分钟 `≥ 95%` 帧在 60Hz 周期内、禁止连续漏刷 3 帧；阶段 1 小样包体 **`<= 2.5 MB`**，完整微信零 DOM 首包 **`<= 4.0 MB`**；生产包零 `__*Debug` 后门与模拟占位窗。

## 三、验收与阶段门禁

- 严格执行 [`docs/goals/aaa-acceptance-standard.md`](docs/goals/aaa-acceptance-standard.md) 四层标准与仓库 [`docs/retrospective/project-checklist.md`](../../docs/retrospective/project-checklist.md) 的 `Tier L` 流程：
  - 阶段 0 规格与验收标准未经用户签收前不写业务代码；
  - 阶段 1 先交付「巴士货巷 + 1 把 3A 短步枪 + 两拍透视开箱 + 真实双阵营感知」小样并通过三闸门验收，再扩全图、藏身处与微信壳。
