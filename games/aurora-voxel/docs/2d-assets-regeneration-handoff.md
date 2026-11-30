# 《星穹浮窑（Aurora Voxel）》2D 素材重制与精修交接任务书

- **交接对象**：待 `youmind-image-workbench` 完成重构后，负责接手优化《星穹浮窑》2D 素材的执行 Agent
- **关联前置文档**：
  - 生图工作台重构反馈规格：[youmind-workbench-feedback.md](file:///Users/chen/Documents/ChatGPT/微信游戏/games/aurora-voxel/docs/youmind-workbench-feedback.md)
  - 生图工作台仓库路径：`/Users/chen/Documents/ChatGPT/youmind-调研生图/youmind-image-workbench`
  - 游戏素材落盘目录：`/Users/chen/Documents/ChatGPT/微信游戏/games/aurora-voxel/apps/h5/public/icons`
  - 游戏图标映射代码：[apps/h5/src/icons.ts](file:///Users/chen/Documents/ChatGPT/微信游戏/games/aurora-voxel/apps/h5/src/icons.ts)、[apps/h5/src/main.ts](file:///Users/chen/Documents/ChatGPT/微信游戏/games/aurora-voxel/apps/h5/src/main.ts)

---

## 一、背景与总体目标

《星穹浮窑》当前 2D 图标存在明显的**画风断层与局部瑕疵**：
1. **扁平几何 SVG 与厚涂 2.5D 位图混排**：局内三选一升级弹窗、仓库与结算界面中，部分武器/古董（`wpn_railgun.svg`、`val_shard.svg`、`val_kiln_heart.svg`）、全部 **9 枚星神祝福技能图标**以及**结算胜负大徽章**仍是程序员手写的 `<svg>` 几何多边形，与同屏精绘的 `wpn_pistol.png`、`val_seal.png` 放在一起显得十分简陋。
2. **存量 PNG 存在裁切硬边、错图与白边毛刺**：例如现有的 `wpn_railgun.png` 实际画的是一把宝剑（导致代码被迫退回引用 `.svg`），`crest_defeat.png` 是一张画风违和的红眼恐怖白面具，另有 4 张存量 PNG 存在画布边缘一刀切截断、6 张存在深色底可见的白边锯齿。
3. **少量高频 UI 图标被跨语义混用**：例如拿补给木箱 `ui_crate.png` 充当局内背包图标、拿撤离传送门 `ui_portal.png` 充当三合一合成图标。

**本轮接手目标**：依托重构后的 `youmind-image-workbench`，在不改变游戏玩法与 UI 布局的前提下，统一将粗糙 SVG 与问题 PNG 升级为高辨识度、风格严丝合缝的 **「厚涂 2.5D 星铸暗金青铜 + 高饱和青晶/琥珀发光能量核」** 标准透明资产，并完成代码接线与验收。

---

## 二、全局美术基准（Art Bible & 规格硬约束）

在生图工作台启动任务时，**直接上传以下 3 张现成标杆图标作为全局风格锚点（`styleAnchorAssetIds`）**：
- `apps/h5/public/icons/wpn_pistol.png`（武器金属倒角与青蓝能量腔标杆）
- `apps/h5/public/icons/wpn_shotgun.png`（重金属暗部层次与暖橙炉火发光标杆）
- `apps/h5/public/icons/val_seal.png`（古董温润玉质与暗金底座标杆）

### 统一技术规格
- **标准图标画布尺寸**：普通装备/技能/UI 图标统一为 **`144×144` RGBA PNG**（与存量 20 张 PNG 完全一致）；结算大徽章统一为 **`256×256` RGBA PNG**。
- **真实显示语境（必检背景与字号）**：
  - 游戏卡片底色为深靛蓝 **`#0F1628` / `#10172A`**（带品质色描边）；
  - 实际渲染尺寸主要为 **`36×36 px`**（背包格/技能小徽章）、**`52×52 px`**（三选一升级卡/武器按钮）与 **`88×88 px`**（结算大徽章）。
- **构图与 Alpha 铁律**：
  1. **严禁烘焙任何卡片背景框、圆角底板、地面投影、文字或游离细碎星点**，周围必须为纯正 `alpha = 0` 透明通道；
  2. 四周保留 **`10–14 px` 安全边距**（绝不允许任何光晕或尖角触碰 `0` 或 `144` 画布边界造成平齐切边）；
  3. 同一套系使用**光学面积均衡归一化**（目标有效像素面积占比 `35%–45%`），避免圆球撑满画布而细长武器/徽章缩成小点；
  4. 实心主体内部 `alpha == 255` 不透底，外缘零白边（`#FFFFFF` 锯齿）且清除 `alpha <= 8` 的残留雾噪。

---

## 三、分批执行资产清单（共 16 枚重绘 + 10 枚存量精修 + 8 枚原样保留）

### 批次 A：必须新生成 / 重绘的核心缺件（共 16 枚）

#### A1. 武器与古董 SVG 替换（3 枚，`144×144` PNG）
> 均可将同名现有 `.svg` 一并喂入工作台作为语义剪影参考，用 `wpn_pistol.png` + `val_seal.png` 锁定材质。

| 目标文件名 | 替换原资产 | 视觉构图与小尺寸辨识度要求 |
| :--- | :--- | :--- |
| `wpn_railgun.png` | 覆盖错误的宝剑旧图 `wpn_railgun.png`，并替代 `wpn_railgun.svg` | **星铸磁轨重炮**：左下至右上 45° 斜置（与手枪/散弹枪朝向一致），修长厚重的暗金青铜上下双导轨枪管，双轨间隙留出清晰负空间并凝聚高亮青蓝电弧核心，36px 下能一眼区分于双管暖橙色的 `wpn_shotgun.png`。 |
| `val_shard.png` | 替代 `val_shard.svg` | **星界棱晶**：主次分明的 2–3 根簇状多切面悬浮星界水晶（切勿画成过窄的单根细针），冷青晶面透出暖金内辉，底部带小巧青铜星托以稳固视觉重心。 |
| `val_kiln_heart.png` | 替代 `val_kiln_heart.svg` | **浮窑炉心**：星铸暗金青铜镂空球形炉笼，内部包裹熊熊燃烧的熔金赤珀核心，大块面结构清晰，不画繁琐细丝。 |

#### A2. 局内「星神祝福」技能全套图标（9 枚，`144×144` PNG）
> **生成策略**：强烈建议使用重构后工作台的 **`3×3` 九宫格同源套系生图 + 自动切分 + 光学面积均衡** 一次产出（可将 [icons.ts](file:///Users/chen/Documents/ChatGPT/微信游戏/games/aurora-voxel/apps/h5/src/icons.ts#L228-L306) 中现有 9 个 `gradSkill` SVG 导出作为构图草图参考），保证 9 枚技能在三选一升级面板中光影、轮廓厚度与体量高度统一。

| 目标文件名 | 对应 `UpgradeId` | 技能名 | 视觉主体与色彩焦点（深色底 36px/52px 一眼可辨） |
| :--- | :--- | :--- | :--- |
| `skill_multishot.png` | `multishot` | 多重星矢 | 扇形齐射的三支青金发光能量箭矢，尾部汇入小巧青铜机括底座（主色：青白 `#4DF0E6` + 暖金）。 |
| `skill_ricochet_prism.png` | `ricochet_prism` | 折射棱镜 | 居中斜悬浮的菱形青晶棱镜，一道粗壮明亮的金青折线光束在晶面上发生清晰V形弹射（主色：冰青 + 明黄光束）。 |
| `skill_homing_missiles.png` | `homing_missiles` | 追踪星弹 | 两枚带弧形金色尾焰的星铸青铜微型制导飞弹呈追猎夹角飞行，弹头镶青蓝追踪晶眼（主色：古铜橙金 + 青核）。 |
| `skill_chain_lightning.png` | `chain_lightning` | 连锁闪电 | 粗壮分叉的青白雷霆电弧贯穿画面中心（占第一视觉重心），底部衬托一枚紧凑青铜星纹圆护符（避免护符过小或电弧过细）。 |
| `skill_black_hole_grenade.png` | `black_hole_grenade` | 黑洞榴弹 | 深邃黑紫引力奇点核心外绕高反差紫金与青色吸积旋臂，外嵌三爪青铜引力环扣（主色：暗核 + 霓虹紫 `#B68AFF` + 金环）。 |
| `skill_explosive_chain.png` | `explosive_chain` | 连环爆裂 | 饱满的多重熔岩赤金星爆火球连环炸开，崩飞数块暗金青铜破片（主色：炽金黄 + 绯红橙 `#FF5C82`）。 |
| `skill_gale_slash.png` | `gale_slash` | 疾风剑气 | 一道宽厚凌厉的新月形翡翠青金旋风刀光弧刃，内嵌明亮高光刃口与气流卷纹（主色：翠青 `#2CEAA3` + 亮白金刃）。 |
| `skill_parry_nova.png` | `parry_nova` | 弹反新星 | 厚重星铸青铜纹章盾正面迸射出耀眼的四角青金冲击星芒（突出向外弹反爆发感，与静态绿核 `core_aegis.png` 明确拉开区分）。 |
| `skill_wall_quake.png` | `wall_quake` | 震墙裂波 | 居中崩裂开熔金裂隙的深色星界石壁块，两侧向外扩张两道清晰的琥珀青色弧形震荡冲击波。 |

#### A3. 结算面板大型胜负徽章（2 枚，`256×256` PNG）
> 替换 [icons.ts](file:///Users/chen/Documents/ChatGPT/微信游戏/games/aurora-voxel/apps/h5/src/icons.ts#L313-L373) 的 `ART_ICONS.victoryCrest / defeatCrest` 手写 SVG，并覆盖原磁盘上画风违和的恐怖白面具 `crest_defeat.png`。

| 目标文件名 | 用途 | 视觉设计要求 |
| :--- | :--- | :--- |
| `crest_victory.png` | 撤离成功结算顶部主徽章 | **星穹凯旋徽章**：厚涂浮雕星铸黄金星冕王冠与青玉星盘层叠徽章，镶嵌璀璨青蓝星核，庄重华丽。 |
| `crest_defeat.png` | 战败结算顶部主徽章（直接覆盖同名旧图） | **熄火残盾徽章**：斜向开裂的暗铜星盘重盾，中心星核黯淡呈暗红余烬与微弱金缮裂纹；**严禁出现人脸面具、骷髅等恐怖元素**，保持星穹器物美学。 |

#### A4. 解除 UI「一图多用」撞车的专用图标（2 枚，`144×144` PNG）
| 目标文件名 | 解决的混用问题 | 视觉设计要求 |
| :--- | :--- | :--- |
| `ui_bag.png` | 当前局内背包按钮 `ico-hud-bag` 混用了补给木箱 `ui_crate.png` | **星铸探险行囊**：深棕厚皮镶暗金青铜搭扣与青晶铭牌的饱满战利品背囊。 |
| `ui_merge.png` | 当前仓库「三合一」按钮 `btnMergeAll` 混用了撤离传送门 `ui_portal.png` | **三合一熔铸徽记**：三枚发光星晶沿三角金环向中心旋聚升阶为一枚大晶核的合成图标。 |

---

### 批次 B：存量 PNG 边缘修复与本地净边清单（共 10 枚，`144×144` PNG）

经像素级扫描（见前序报告），以下 10 枚存量图标美术底子可用，但存在**画布裁切硬边**或**白边毛刺**：

#### B1. 边缘被画布一刀切截断——需重绘补全外缘并留出 `10px+` 安全边距（4 枚）
1. `core_thruster.png`：当前 `bbox=[26, 16, 144, 122]`，**右侧机翼尖端在 `x=144` 被垂直切平**。以原图为构图参考补全右翼尖端并居中。
2. `core_prism.png`：当前 `bbox=[0, 16, 128, 116]`，**左侧金色轨道环在 `x=0` 被切平且整体偏左**。补全左环并光学居中。
3. `ui_aim.png`：当前 `bbox=[10, 9, 144, 144]`，**右侧与底侧准星尖刺在 `144` 边界被截断**。收束比例留出 `10px` 边距并去除边缘白沫。
4. `ui_crate.png`：当前 `bbox=[7, 0, 136, 132]`，**顶部背景放射光晕在 `y=0` 被生硬横切成一条直线**。收束或柔化顶部光晕边界，使其在透明画布内自然衰减归零。

#### B2. 仅需跑工作台「0.1s 本地确定性去白边（`decontaminate-matte`）+ 居中」（6 枚，禁止用大模型重绘改坏原画！）
- `ui_swap.png`（边缘白沫像素占比高达 `10.5%`，重点净边对象）
- `val_astrolabe.png`（银蓝外圈有 `69 px` 白边锯齿）
- `core_aegis.png`（`68 px` 浅白毛刺）
- `relic_shield.png`（`58 px` 浅白毛刺）
- `relic_dash.png`（`73 px` 浅白毛刺）
- `ui_portal.png`（左上尖角紧贴 `(2, 1)` 略挤且带 `89 px` 亮边噪点，执行本地净边并微缩留出 `8px` 安全边距）

---

### 批次 C：质量已达标、原样保留不动的存量资产（防过度修改护栏）

1. **8 枚优质存量 PNG（直接保留，勿重绘）**：
   - `wpn_pistol.png`、`wpn_shotgun.png`、`val_seal.png`、`relic_vital.png`、`ui_bomb.png`、`ui_safebox.png`、`ui_slash.png`、`ui_stardust.png`。
2. **顶栏与弹窗极简纯色功能按钮 SVG（保留 `ICONS.*` 矢量代码，勿改成彩绘 PNG）**：
   - [icons.ts](file:///Users/chen/Documents/ChatGPT/微信游戏/games/aurora-voxel/apps/h5/src/icons.ts) 中的 `ICONS.map`、`ICONS.soundOn`、`ICONS.soundOff`、`ICONS.pause`、`ICONS.restart`、`ICONS.close`、`ICONS.reroll`、`ICONS.heart`（祭坛回血按钮小图标）及空装备槽位底纹 `ICONS.crate`（`opacity: 0.25` 剪影占位）。这些在 `16–20px` 单色交互态下使用 `currentColor` 矢量路径最清晰锐利且零包体开销。

---

## 四、游戏侧代码接线清单（生成落盘后执行）

当上述 PNG 全部同步落盘至 `apps/h5/public/icons/` 后，只需修改以下两处前端代码并清理废弃文件：

1. **更新 [apps/h5/src/icons.ts](file:///Users/chen/Documents/ChatGPT/微信游戏/games/aurora-voxel/apps/h5/src/icons.ts)**：
   - `STUDIO_ICONS`（第 164–182 行）：
     - 将 `weapon.railgun` 从 `gearImg('wpn_railgun.svg')` 改为 `gearImg('wpn_railgun.png')`；
     - 新增 `bag: gearImg('ui_bag.png')`、`merge: gearImg('ui_merge.png')`、`victoryCrest: gearImg('crest_victory.png', 'art-svg')`；
     - 保留 `defeatCrest: gearImg('crest_defeat.png', 'art-svg')`。
   - `getGearIcon`（第 184–198 行）：
     - `kiln_heart` 改为 `gearImg('val_kiln_heart.png')`；
     - `shard` 改为 `gearImg('val_shard.png')`。
   - `UPGRADE_ICON`（第 224–306 行）：
     - 将 9 项祝福技能从 `gradSkill(...)` 全部替换为 `gearImg('skill_<upgrade_id>.png')`（确认 CSS `.up-ico .gear-art-img` 与 `.owned-ico-badge .gear-art-img` 宽高 `100%` `object-fit: contain` 自适应良好）。
   - 清理不再被引用的 `gradSkill` 辅助函数与内联 `ART_ICONS.victoryCrest / defeatCrest` SVG 字符串（注意先确认无其他文件引用）。
2. **更新 [apps/h5/src/main.ts](file:///Users/chen/Documents/ChatGPT/微信游戏/games/aurora-voxel/apps/h5/src/main.ts)**：
   - 第 340 行：`ico-hud-bag` 改为 `STUDIO_ICONS.bag`；
   - 第 778 行：`btnMergeAll` 按钮内图标改为 `STUDIO_ICONS.merge`；
   - 第 2137 行：`summaryEmblem.innerHTML = extracted ? STUDIO_ICONS.victoryCrest : STUDIO_ICONS.defeatCrest;`。
3. **删除废弃粗糙 SVG 文件**：
   - 删除 `apps/h5/public/icons/wpn_railgun.svg`、`val_shard.svg`、`val_kiln_heart.svg`。

---

## 五、交付验收标准（Acceptance Checklist）

- [ ] **包体预算合规**：对 `apps/h5/public/icons/` 下新增与更新的 PNG 执行无损/有损调色板压缩（单张 `144×144` 控制在 `15–35 KB`，`256×256` 徽章控制在 `< 65 KB`），确保 `apps/h5/dist` 构建产物远低于微信小游戏主包红线。
- [ ] **工程编译与测试全绿**：在 `/Users/chen/Documents/ChatGPT/微信游戏/games/aurora-voxel` 目录下执行 `pnpm typecheck && pnpm test:unit && pnpm build` 零报错通过。
- [ ] **实机全场景视觉核验**：启动游戏检查以下 4 个核心界面，确认无破图、无白边锯齿、无边缘切平、套系图标大小均衡：
  1. **主菜单与军械库 / 图鉴**：3 把武器、3 枚核心、4 件古董、`三合一` 按钮在 `#0F1628` 卡片格中风格完全统一；
  2. **局内战斗 HUD**：右下角磁轨炮切换显示、右上角战利品行囊 `ui_bag`、左上角状态徽章清晰锐利；
  3. **局内星神祭坛三选一升级面板 + 顶栏已选技能栏**：武器升级项与 9 枚祝福技能图标同框时无画风断层，`36px` 小徽章与 `52px` 底座均一眼可辨；
  4. **撤离成功与战败结算面板**：`crest_victory.png` 与新版 `crest_defeat.png` 居中饱满、边缘干净。
