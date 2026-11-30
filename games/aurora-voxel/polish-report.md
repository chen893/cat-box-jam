# 《星穹浮窑（Aurora Voxel）》视觉与表现力精细化打磨报告

## 一、打磨目标与总体原则

本轮工作基于黑盒验收报告 [report_verify_codex_62sol.md](docs/goals/codex_verify_62sol/report_verify_codex_62sol.md) 及前序实机评测截图展开全面视觉巡检与精细化打磨。

核心准则：
- **严守产品边界**：不改动核心搜打撤规则、数值结构、四岛推进节奏与确定性仿真架构（`packages/core` 零 DOM / 零 Three 依赖，12 项核心单测 100% 通过）。
- **聚焦视觉完成度与协调性**：从天穹背景、浮岛建筑地貌、逐体素选择性自发光材质、角色与武器体素微雕、UI 空间层级、844×390 横屏零裁切排版到图标美术风格统一性，系统消除“单色白盒感”“过曝糊团”“遮挡叠字”与“画风割裂”问题。
- **兼顾性能红线**：在大幅提升场景细节密度与光影层次的同时，引入等值 AO 二维贪心合批网格（Greedy 2D Quad Meshing）与视锥 Z 轴滑动窗口裁剪，确保移动端高帧率流畅运行。

---

## 二、核心问题诊断、打磨方案与工程决策

### 1. 天穹背景与远景深渊：从“死黑蓝纯色背景”升级为“38° 俯视对齐的星穹极光深渊”
- **问题根因**：游戏采用约 `-38°` 俯视等轴测镜头，视线主要落在水平面以下（`vDir.y < 0`）；而原 `sky.ts` 的极光色带与丝带幕布位于水平面以上（`h > 0.32`），导致实机画面四周长期呈现大面积单调暗蓝死黑（`#080d1b`），《星穹浮窑》的“星穹/极光”主题在战斗中几乎不可见。
- **打磨决策**（[sky.ts](packages/render/src/sky.ts)）：
  - 重构 `skyDome` 着色器，在下视半球注入流动银河星云雾带、北向极光丝绒折幕与随岛屿主题平滑过渡的深渊辉光；
  - 将 560 颗四角星芒粒子扩展为双层景深（近岛悬浮鎏金/翡翠星尘 + 深空星野）；
  - 新增下沉式双层鎏金星盘环（`y = -11.5m / -16.5m`）与合批极光幕布，既赋予浮岛悬空纵深感，又严格控制深空明度上限，确保前景弹幕对比度不受干扰。

### 2. 四座浮岛地貌、跨岛石桥与弹坑自愈：消除“灰白几何盒”与“地面脏污黑斑”
- **问题根因**：
  1. 跨岛石桥原本是无纹理的灰白 `BoxGeometry`（`#d4ccbd`），封锁门是纯色扁平粉红矩形片，解锁引导条是刺眼纯白长条；
  2. 2 号岛“熔釉双桥堡”中央方形坑洞与 3 号岛“裂隙星环”中央圆环坑洞缺乏内部结构，视觉上像地面贴图破洞露出黑底；
  3. 爆炸弹坑（`CraterMark`）此前永久残留，随波次推进把石板地面染成一团团脏灰黑斑。
- **打磨决策**（[archipelago-mesh.ts](packages/render/src/archipelago-mesh.ts)）：
  - **石板广场镶嵌与灯火烘焙**：为浮岛台面着色器增加“星盘铜金镶嵌广场纹章”、外缘苔藓裂隙、以及 16 盏铜灯在石板地面投射的暖金呼吸光池；
  - **自愈式熔火弹坑**：弹坑初生时呈现炽热熔岩裂纹，并在 `1.8s–8.5s` 内平滑冷却消散，彻底根除地面永久脏斑；
  - **精雕石桥与符文结界门**：定制错缝条石 + 锻铜边梁 + 中央星轨凹槽桥面着色器，桥底增设承重石拱墩，桥头立起双联锻铜星灯塔柱；封锁屏障升级为菱格扫描能量结界，解锁引导升级为流动翡翠星芒导流带；
  - **2 号岛熔釉炉坑与 3 号岛裂隙星环**：为 2 号岛中央方坑增设暖赤陶砖内壁、锻铜护栏角柱与翻涌熔金釉浆着色器池底；为 3 号岛圆环内壁改用连续叠合玄武岩崖壁（消除“钢琴键”穿模缺口）并嵌入深渊青金星环。

### 3. 逐体素选择性自发光（`aEmissive`）与高耸遮挡物屏幕门透视（4×4 Bayer Dither）
- **问题根因**：
  1. 原宝箱对整块材质施加统一 `emissiveHex: 0xf5c676, emissiveIntensity: 0.35`，导致暗黑曜石箱体被洗成发灰的浅米色土砖，与金色地面光圈糊成一团；
  2. 原 3 号/4 号岛的“虚空狙击手”通体近黑（`0x141828`），在暗色石板上几近隐形；
  3. 角色走近高耸水晶簇、金柏盆景或石柱北侧时，视线易被前景高物完全挡住（见 `before/09_island3_star_ring.png`）。
- **打磨决策**（[voxel-baker.ts](packages/render/src/voxel-baker.ts)、[models.ts](packages/render/src/models.ts)、[renderer.ts](packages/render/src/renderer.ts)）：
  - **逐体素 `aEmissive` 通道**：扩展 `VoxelGridBuilder` 支持每个体素独立设定自发光强度（`0.0–1.0`），并在着色器中叠加玩具级掠射角暗部轮廓边（Grazing Contour）与微倒角高光；
  - **全套核心模型重塑**：
    - **星穹秘宝箱**：深黑曜石箱身 + 锻金箍带保持深邃高反差，仅箱缝金芒与正面翡翠星锁自发光，上方配柔和金色光柱；
    - **主角与三把主武器**：重塑 `18×24×18` 星盘匠师（宽檐兜帽阴影下的青金双眸、象牙前摆、背部发光星窑炉芯背包，营地/整备态将水晶长剑斜背于身后）；精细区分“星火双铳”（钢制顶梁内嵌青晶转轮+修长锻铜枪管）、“裂穹散弹”（胡桃木枪托+双联重铜炮管+熔火散热槽）、“棱镜磁轨”（象牙电容舱+双轨悬浮紫晶核心）；
    - **敌群与金色弹反巨弹**：虚空狙击手重构为“皇家紫瓷披风 + 锻金肩饰 + 猩红独眼”，彻底解决暗场隐身；敌方攻击预警圈由厚重不透明粉红环改为纤细高亮叠加环；可弹反巨弹升级为多面体璀璨金星核；
  - **零排序屏幕门透视（Bayer 4×4 Dither）**：当石柱、水晶簇或盆景处于摄像机与主角连线遮挡区时，自动按 4×4 Bayer 矩阵平滑半透镂空，零透明排序开销、零遮挡盲区。

### 4. 美术图标重绘与视觉语言统一：根除“恐怖写实人脸面具”与“图鉴重复占坑图”
- **问题根因**：
  1. 战败结算弹窗顶部的 `crest_defeat.png` 是一张带写实五官的暗黑人脸面具，与全作明快精致的“星穹工坊体素/珐琅徽章”画风严重冲突；
  2. 藏品图鉴 4 件古董中，`曜石窑片` 与 `青瓷星盘` 共用同一张图，`极光窑心` 与 `传世天穹玺` 共用同一张图（见 `before/04_armory_codex.png`）。
- **打磨决策**（[icons.ts](apps/h5/src/icons.ts)、[val_shard.svg](apps/h5/public/icons/val_shard.svg)、[val_kiln_heart.svg](apps/h5/public/icons/val_kiln_heart.svg)）：
  - 全新绘制《碎裂星窑金盾与绯红炉心》矢量珐琅徽章替换战败人脸面具，与胜利徽章、技能徽章形成严密统一的金属珐琅工艺体系；
  - 专门绘制 [val_shard.svg](apps/h5/public/icons/val_shard.svg)（黑曜石金缮星纹残片）与 [val_kiln_heart.svg](apps/h5/public/icons/val_kiln_heart.svg)（锻金莲座极光紫晶炉心），使 4 件古董藏品拥有 100% 独特专属立绘，并消除说明文字单字孤行折行；
  - 升级全部 9 枚局内星穹赐福矢量图标的双层渐变高光与深色描边衬底。

### 5. HUD 空间编排、横屏零裁切与关键交互细节精修
- **问题根因**：
  1. 4 号岛 Boss 战顶栏血条 `.boss-pill` 原居中悬挂于 `top: 46px`，直接压在赤铜巨像头顶（见 `before/11_island4_boss_arena.png`）；
  2. `844×390` 横屏下，工坊第二排卡片与局内 6 格满背包第二排卡片底部被视口裁切（见 `before/03_armory_workshop.png`、`before/10_raid_bag_full.png`）；
  3. 局内背包点击拾取到的武器卡片时，同时触发“局内换枪”与“强制锁入 1 格保险箱”，意外顶掉原本自动锁保的 500 价值金装；
  4. 靠近未解锁石桥引桥边缘时，误触发“桥面伏兵来袭”提示并与红色锁桥浮标叠字（见 `before/05_locked_bridge.png`）；
  5. 右上角小地图只有简陋圆圈和红白小点，缺少方位感与地形特征。
- **打磨决策**（[style.css](apps/h5/src/style.css)、[main.ts](apps/h5/src/main.ts)、[index.html](apps/h5/index.html)）：
  - **Boss 血条无遮挡停靠与镜头拉远**：横屏下将 `.boss-pill` 嵌入顶部状态栏左中留白槽位（`top: 9px, left: 35.5%`），配合 Boss 战智能镜头微拉远（`zoomOut = 1.38`），巨像冠冕、双角与光环完整呈现、零遮挡；
  - **844×390 零裁切布局**：压缩工坊卡片纵向内边距使 5 项圣物两排 100% 完整露出；将局内普通背包改为 `repeat(6, minmax(0, 1fr))` 六列单行卡片网格，满载 6 件战利品亦零滚动、零截断；
  - **“试用枪”与“锁保险箱”解耦**：为背包内武器新增独立 `.trial-pill`（`试用枪` / `执握中`）胶囊按钮，点击胶囊仅切换局内武器，点击卡片本体才切换保险箱锁定，经实机验证 `星穹护心镜 (✦500)` 在试用新枪时稳居保险箱不被顶出；
  - **军械库数值透明化与结算三按钮单行排版**：军械库新增实时 `血 · 盾 · 伤` 总览胶囊并展示圣物具体加成数值；战败/撤离结算底部三枚行动按钮统一单行不折行（`免费复活 · 续战保 ✦xxx` / `回仓库整备` / `再次出征 · 1.0×`）；
  - **星轨战术雷达小地图与锁桥提示修正**：重绘自动居中缩放的星盘小地图（含岛屿中空熔坑/星环轮廓、菱形撤离门、金箱点位、主角朝向箭头），并修正 `onBridge` 判定仅在石桥已解锁时生效。

---

## 三、渲染性能与质量指标对比

为避免模型精雕带来性能回退，我们在 [voxel-baker.ts](packages/render/src/voxel-baker.ts) 中实现了**保留逐体素微倒角与凹角 AO 对角翻转的二维贪心网格合批（Greedy 2D Quad Meshing）**，并在 [archipelago-mesh.ts](packages/render/src/archipelago-mesh.ts) 与 [renderer.ts](packages/render/src/renderer.ts) 中实现按摄像机 Z 轴视窗裁剪远端浮岛实例。

`844×390 @ DPR 1.5` 实机测量结果（`window.__auroraDebug.getStats()`）：

| 场景阶段 | 打磨前 Draw Calls | 打磨后总 Calls（含阴影通道） | 打磨前三角面 | 打磨后三角面 | 状态 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| 营地大厅（Lobby） | ~68 | **37** | ~106,500 | **37,492** | 远优于 `<=45 / <=55k` |
| 军械库 3D 检视（Armory） | ~68 | **37** | ~106,500 | **37,358** | 远优于 `<=45 / <=55k` |
| 1 号岛：启明前哨战斗 | ~71 | **47**（主通道 44） | ~112,000 | **42,982** | 满足预算 |
| 2 号岛：熔釉双桥堡战斗 | ~71 | **45**（主通道 42） | ~118,000 | **40,202** | 满足预算 |
| 3 号岛：裂隙星环战斗 | ~71 | **48**（主通道 45） | ~114,000 | **35,112** | 满足预算 |
| 4 号岛：赤铜巨像 Boss 战 | ~73 | **45**（主通道 42） | ~122,000 | **34,808** | 满足预算 |

构建与测试核验：
- `pnpm typecheck`：4 个子包全部 0 错误通过
- `pnpm test:unit`：`tests/core.test.ts` 12/12 项确定性仿真与搜打撤单测全部通过
- `pnpm build`：Web 生产包总计约 `846 kB`（gzip 后仅 `~227 kB`，远低于 `< 2 MB` 体积红线），浏览器控制台 `0` 错误、`0` 警告。

---

## 四、优化前后实机对比截图索引

全部 12 组同机位/同功能点前后对比截图归档于 `docs/polish-screenshots/`：

| 序号 | 关键位置 / 界面 | 优化前（复用验收报告截图） | 优化后（本轮实机采集） | 核心视觉变化要点 |
| :---: | :--- | :--- | :--- | :--- |
| 01 | 营地大厅与浮岛全景 | [before/01_lobby.png](docs/polish-screenshots/before/01_lobby.png) | [after/01_lobby.png](docs/polish-screenshots/after/01_lobby.png) | 星穹极光与浮岛北崖入镜、星盘镶嵌广场、铜灯暖光池、主角背剑执铳精雕 |
| 02 | 军械库 3D 转盘与配装 | [before/02_armory_gear.png](docs/polish-screenshots/before/02_armory_gear.png) | [after/02_armory_gear.png](docs/polish-screenshots/after/02_armory_gear.png) | 星火双铳钢架内嵌青晶转轮、新增 `血·盾·伤` 实时属性条、圣物显示具体数值 |
| 03 | 工坊与保险箱（横屏） | [before/03_armory_workshop.png](docs/polish-screenshots/before/03_armory_workshop.png) | [after/03_armory_workshop.png](docs/polish-screenshots/after/03_armory_workshop.png) | 844×390 下 5 张工坊圣物卡片双排 100% 完整显示，彻底消除底部裁切 |
| 04 | 古董藏品图鉴 | [before/04_armory_codex.png](docs/polish-screenshots/before/04_armory_codex.png) | [after/04_armory_codex.png](docs/polish-screenshots/after/04_armory_codex.png) | 4 件古董全部拥有专属高精度立绘，消除重复图标与单字孤行折行 |
| 05 | 跨岛石桥与封锁结界 | [before/05_locked_bridge.png](docs/polish-screenshots/before/05_locked_bridge.png) | [after/05_locked_bridge.png](docs/polish-screenshots/after/05_locked_bridge.png) | 错缝条石锻铜桥面、桥头双星灯柱、菱格能量结界、深渊星盘环、消除误报叠字 |
| 06 | 星穹赐福三选一弹窗 | [before/06_blessing_modal.png](docs/polish-screenshots/before/06_blessing_modal.png) | [after/06_blessing_modal.png](docs/polish-screenshots/after/06_blessing_modal.png) | 升级全部技能图标多阶金属渐变与深色描边衬底，卡片层级更凝练 |
| 07 | 翡翠撤离祭坛激活态 | [before/07_extraction_portal.png](docs/polish-screenshots/before/07_extraction_portal.png) | [after/07_extraction_portal.png](docs/polish-screenshots/after/07_extraction_portal.png) | 黑曜石镶金八角祭坛底座、四角翡翠方尖碑、丝带上升光柱与星轨雷达 |
| 08 | 2 号岛熔釉双桥堡战斗 | [before/08_island2_kiln_pit.png](docs/polish-screenshots/before/08_island2_kiln_pit.png) | [after/08_island2_kiln_pit.png](docs/polish-screenshots/after/08_island2_kiln_pit.png) | 中央赤陶砖壁熔金釉池、高反差黑曜石金箱、纤细叠加态自爆预警光圈 |
| 09 | 3 号岛裂隙星环探索 | [before/09_island3_star_ring.png](docs/polish-screenshots/before/09_island3_star_ring.png) | [after/09_island3_star_ring.png](docs/polish-screenshots/after/09_island3_star_ring.png) | 平滑玄武岩内环崖壁、深渊青金星轨、主角背部发光炉芯、雷达清晰呈现中空环 |
| 10 | 局内满载背包与保险箱 | [before/10_raid_bag_full.png](docs/polish-screenshots/before/10_raid_bag_full.png) | [after/10_raid_bag_full.png](docs/polish-screenshots/after/10_raid_bag_full.png) | 6 列单行零裁切排布，独立 `试用枪`/`执握中` 胶囊不顶出 500 金装保底 |
| 11 | 4 号岛赤铜巨像首领战 | [before/11_island4_boss_arena.png](docs/polish-screenshots/before/11_island4_boss_arena.png) | [after/11_island4_boss_arena.png](docs/polish-screenshots/after/11_island4_boss_arena.png) | 顶栏左中血条零遮挡 Boss 冠冕、多面体金色弹反巨弹、紫瓷狙击手清晰醒目 |
| 12 | 战败保底结算弹窗 | [before/12_defeat_settlement.png](docs/polish-screenshots/before/12_defeat_settlement.png) | [after/12_defeat_settlement.png](docs/polish-screenshots/after/12_defeat_settlement.png) | 碎裂星窑金盾徽章取代违和人脸面具、保底/失落双栏对照、底部三按钮单行齐整 |

---

## 五、独立视觉评审反馈与闭环跟进

独立视觉评审官对全量 12 组前后对比截图与代码进行了盲审并签发 **`PASS`（A- / 88 分）**（详见 [visual-review.md](visual-review.md)），同时提出了 4 项非阻塞的锦上添花挑刺点。我们在终版构建中已顺手将其中可立即落地的细节全部闭环：

1. **战败结算右栏 5–6 件战利品折行可见性**：放宽 `844×390` 横屏下 `.settle-chip-list` 的可视高度并微缩物品胶囊尺寸，确保 6 件掉落物在双行三列内完整显示，不再静默折叠到第 3 行；
2. **军械库 3/4 视角双铳轮廓分离度**：将“星火双铳”外侧青晶转轮自发光强度由 `0.92` 收敛至 `0.62–0.68` 并微调默认展示角（`armoryYaw = 0.88`），使深钢枪架清晰包裹转轮；
3. **封锁石桥屏障贴地阻断感**：在符文屏障着色器底边（`vUv.y < 0.11`）增加高饱和绯红封锁基座线，提升亮色石桥上的禁行警示锐度；
4. **触控摇杆提示与键鼠引导互斥**：当检测到键盘/鼠标输入（`inputMode === 'kbm'`）时自动隐藏左下角触控摇杆虚线圈，彻底避免双端提示同屏混现。
