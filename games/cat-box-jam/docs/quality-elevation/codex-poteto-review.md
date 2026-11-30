只读审查了《猫猫钻纸箱》的工作区差异和未跟踪源码。确认了四项 P1，涉及双标签页存档、旧版解锁权益、好友挑战覆盖主线残局，以及磁铁救场放行无解盘面。P0 为 0 项。未修改文件。

## 1. 应用的原则

| 原则 | 影响的判断 |
|---|---|
| Boundary Discipline、Type System Discipline | 在存档、挑战口令和微信回调的入口核对数据与错误。旧版权益需要在读档时迁移，日期需要在解析时验证，取消和失败需要有不同结果。 |
| Make Operations Idempotent、Separate Before Serializing Shared State | 分别验证了重放同一份存档和两个控制器交错写入。前者去重成功，后者既能丢领取记录，也能恢复已消耗余额。 |
| Fix Root Causes、Minimize Reader Load | 将救场问题定位到最终候选漏验，将微信热切入问题定位到重复开局和绕过统一重置流程。 |
| Test Behavior, Not Implementation、Prove It Works | 通过实际引擎、会话、存储和微信入口检查胜负、余额、恢复步数及回调结果。用内存构建检查生产包。 |
| Explain the Number | 将 63/63 的验关结果限定在脚本实际断言的范围。分档胜率来自固定种子的 Bot 模拟。 |
| unslop | 只保留可复现的失败、具体影响和最小修法。 |

## 2. 已确认问题

### P1

1. **双标签页同时保存会丢礼盒，顺序保存也会恢复已花余额。** 两个控制器共用一个存档，在任一个写入前各拆一份不同礼盒。两次都返回成功，重读只剩一份，丢失的单号可以再领。另一次复现中，A 把小鱼干从 4 用到 3 并落盘，B 只改静音，重读又变成 4。合并发生在排队写入之前，而且合并只补发奖励，缺少扣款记录。最小修法是把领取和消费作为带唯一 ID 的操作提交，在同一事务内重读、去重并更新余额。单纯把读取移进 Promise 回调仍挡不住独立标签页交错提交。 [controller.ts:464](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/controller.ts:464) · [storage.ts:369](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/storage.ts:369)

2. **升级会重新锁住旧玩家已获得的猫和容器。** 用旧版 20 关全通存档启动。此前已装备的超市塑料袋和奶油变成默认纸箱与大橘，两件物品都重新上锁。基线的门槛是 10 和 18 关，新门槛是 25 和 38 关，存档键保持一致。读档阶段直接按新门槛校验旧装备。最小修法是在校验装备前，按旧版规则一次性迁移已获得的权益。 [storage.ts:178](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/storage.ts:178) · [containers.ts:44](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/core/src/containers.ts:44) · [cat-collection.ts:286](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/core/src/cat-collection.ts:286)

3. **打开好友挑战会覆盖正在玩的主线残局。** 主线 Lv.1 走一步并落盘，打开 `L25-help`。主线关号仍是 1，唯一的 `activeRun` 已被换成 Lv.25 零步盘面。刷新恢复 Lv.25，再回 Lv.1 只能从零步开始。挑战结算还有一处关联错误，单独赢 Lv.60 时，面单就盖 `ALL CLEAR`，此时主线解锁上限仍为 1。最小修法是给主线与挑战独立的续局快照，并按主线实际完成情况决定全通印章。 [controller.ts:269](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/controller.ts:269) · [controller.ts:349](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/controller.ts:349) · [controller.ts:580](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/controller.ts:580) · [receipt-poster.ts:51](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/render/src/receipt-poster.ts:51)

4. **Lv.32 磁铁救场通过预验后仍然无解。** 依次点 `c-1,c-7,tc-1-1,c-4,tc-1-2,c-17,c-18,c-2,c-3,c-14,c-13,c-5,c-6,c-8,c-9`。死局会展示磁铁选项，兑现消耗一次救场并开启第六垫。逐一执行剩余合法操作，只能到达 3 个进行中状态，无一通关。磁铁兜底在验解失败后扩大猫垫容量，随即返回成功。最小修法是重新验解最终候选，失败时保持原盘面并隐藏该选项。 [engine.ts:1033](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/core/src/engine.ts:1033) · [controller.ts:1077](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/controller.ts:1077) · [controller.ts:1227](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/controller.ts:1227)

### P2

- **付费提示会扣券却不给指引，已买到的指引也会在刷新时消失。** Lv.4 用过免费提示后点 `c-1,c-2,c-7,c-14`。盘面仍在进行中，兑付返回成功，礼盒券 `1→0`，指引为空。小红书每日额度同样实测 `3→2`。Lv.2 买到指引后立即刷新，券已扣，盘面仍在原步，指引消失。另实测模拟广告开始后同局移动一步，旧 `stateVersion` 的奖励仍可兑现。最小修法是展示前预验、兑现时校验局次与版本，拿到指引后才扣费，并保存该盘面待使用的指引。 [controller.ts:288](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/controller.ts:288) · [controller.ts:1180](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/controller.ts:1180) · [main.ts:1382](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/h5/src/main.ts:1382)

- **求解器默认把合法的满垫盘面判成无解。** Lv.3 点 `c-2,c-11,c-1,c-4,c-8,c-9,c-5` 后为 `5/5 playing`。默认求解返回无解，指定峰值上限 5 后，按 `c-3,c-6,c-7,c-10` 实际通关。此时合法操作枚举还提前列出了会被引擎拒绝的 `c-6`。最小修法是默认采用 `state.maxSlots`，在验关脚本显式保留 4 垫目标，并让合法操作枚举遵循满垫规则。 [solver.ts:165](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/core/src/solver.ts:165) · [solver.ts:186](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/core/src/solver.ts:186)

- **续局恢复棋盘后，档案停在刷新前。** Lv.1 走一步后刷新，再走完余下八步。棋盘以 9 步获胜，档案仍记 1 步，本次尝试仍为 `in_progress`。刷新前的撞臀也未计入面单。恢复分支重建了记录器，却没有绑定原尝试，还清空了结算指标。最小修法是按存档中的尝试标识恢复记录，并恢复影响结算的局内指标。 [controller.ts:265](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/controller.ts:265) · [telemetry.ts:35](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/core/src/telemetry.ts:35)

- **旧档展示的驿站单号会在第一次保存时换号。** 读入一个没有 `stationCode` 的旧档，读取页面要展示的单号，再切换静音。第二次解析同一份旧档生成新号，合并把新号当成已落盘的权威值。实测原先展示的自己的单号随后通过了好友兑换。新玩家首次写盘前刷新也会换号。最小修法是首次生成后落盘，再开放发送入口。合并只接纳存档中实际存在的单号。 [storage.ts:246](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/storage.ts:246) · [storage.ts:373](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/storage.ts:373) · [controller.ts:335](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/controller.ts:335)

- **不存在的日期可以结算每日残局并领取首胜。** `D20261301-help` 与 `D20261302-help` 均被接受。实际通关后得到两笔奖励，档案增加两次每日通关。口令只校验数字位数，选题用字符串哈希，结算又按各自的字符串 ID 去重。最小修法是解析时校验真实日历日期并规范化日期 ID。 [share-gifts.ts:205](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/core/src/share-gifts.ts:205) · [levels.ts:884](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/core/src/levels.ts:884) · [controller.ts:1003](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/controller.ts:1003)

- **微信重复收到同一挑战参数会清空当前挑战。** 用微信宿主桩启动 `L25-help`，通过实际触控走一步，再触发带相同参数的 `onShow`，落盘步数从 1 变成 0。该分支还跳过统一重置，首次进入看不到挑战目标条。从撸猫室热切入时也没有解除撸猫音量设置。最小修法是同一挑战进行中时直接续局，新挑战共用退出撸猫室和重置关卡的流程。另有两处功能差异，微信转发只带礼盒或猫咪参数，终局无法发出 H5 支持的战书与求助，棋盘也没有单步提示入口。 [game.ts:379](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/wechat-game/src/game.ts:379) · [game.ts:405](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/wechat-game/src/game.ts:405) · [game.ts:435](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/wechat-game/src/game.ts:435) · [game.ts:1314](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/wechat-game/src/game.ts:1314)

- **微信拍立得导出失败时按钮静默，原生调用抛错时 Promise 悬空。** 宿主桩让 PNG 导出回调失败，适配器返回 `false`，点击处理器丢弃结果。让原生分享方法在异步导出回调中同步抛错，异常逃逸、Promise 未完成、相册回退也未执行。最小修法是在回调内捕获原生调用错误，返回成功、取消或失败，并让游戏界面显示失败反馈。取消继续保持无副作用。 [wx-adapter.ts:429](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/wechat-game/src/wx-adapter.ts:429) · [wx-adapter.ts:471](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/wechat-game/src/wx-adapter.ts:471) · [game.ts:1009](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/wechat-game/src/game.ts:1009)

- **重新生成 60 关会破坏共享关卡模块。** 生成器覆盖整个 `levels.ts`，模板漏掉会话依赖的 `cloneLevelDefinition`。模板中的每日残局函数把 `{ seed, level }` 当成关卡读取。提取原模板并在内存中用真实题池执行，结果在 `template.cats.map` 抛错。最小修法是让生成器只输出紧凑关卡数据，手写模块继续负责克隆和每日选题。 [generate-60-levels.ts:290](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/scripts/generate-60-levels.ts:290) · [generate-60-levels.ts:437](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/scripts/generate-60-levels.ts:437) · [daily-pool.ts:3](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/core/src/daily-pool.ts:3)

- **Web 和小红书生产包保留了 URL 诊断开关。** 两个内存构建都保留 `?debug=1` 分支和 JSON 面板。打开带该参数的档案页即可覆盖生产策略并显示诊断数据。最小修法是用显式诊断构建模式编译裁剪查询分支和面板，并将两者纳入产物检查。 [main.ts:266](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/h5/src/main.ts:266) · [main.ts:2090](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/h5/src/main.ts:2090) · [index.html:552](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/h5/index.html:552)

### P3

- **救场承诺退 2 只，实际退了 3 只。** Lv.15 点 `c-13,c-2,c-15,c-11,c-8,c-4,c-3,c-14,c-12,c-5,c-9` 后兑付退猫，事件确实返回 3 只。用预验结果里的实际数量生成两端文案。 [engine.ts:706](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/core/src/engine.ts:706) · [engine.ts:1155](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/core/src/engine.ts:1155)
- **拍立得取景窗裁掉锦鲤立绘底部。** 428 像素高的立绘从相片顶部下移 114 像素，裁剪框高 492 像素，底部 50 像素落在框外。对应区域在锦鲤原图上有 6,848 个完全不透明的像素。按可用照片区域等比缩放并定位立绘。 [cat-share-card.ts:248](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/render/src/cat-share-card.ts:248) · [cat-share-card.ts:279](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/render/src/cat-share-card.ts:279)
- **验关绿灯放过了难度分档偏差。** 按生成器的固定种子和每关 160 局重跑，34 个主线样本落在各自目标区间外。Lv.30 为 136/160，卡点关目标上限为 42%。验关脚本只拒绝零胜率和前五关爽关胜率过低。让生成器与验关脚本共用区间和种子，回退结果显式标记为偏离。 [generate-60-levels.ts:132](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/scripts/generate-60-levels.ts:132) · [verify-levels.ts:47](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/scripts/verify-levels.ts:47)

基线已有一条 P1 存档问题。Web 适配器将读异常转成缺键。我注入一次启动读异常，恢复读写后仅切换静音，原存档的关卡指针就被写回 Lv.1。应让适配器传播读取异常，触发会话已有的写保护。 [web-host.ts:5](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/h5/src/platform/web-host.ts:5) · [controller.ts:256](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/controller.ts:256)

## 3. 已排除的风险与验证边界

- **满垫直进箱和连续解锁。** 实跑五垫占满仍保留可直进箱的盘面。异色猫被拒绝且盘面保持原样，同色猫能封箱并排空相应猫垫。新档赢 Lv.60 好友挑战后，连续解锁上限仍为 Lv.1。 [engine.ts:602](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/core/src/engine.ts:602) · [engine.ts:652](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/core/src/engine.ts:652) · [controller.ts:310](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/controller.ts:310)
- **重复合并与常规写保护。** 同一份含好友码和挑战奖励的快照连续合并两次，第二次没有增加余额。会话收到适配器抛出的读异常时成功进入写保护。微信真实广告入口会在回调后复核局次和状态版本。 [storage.ts:388](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/session/src/storage.ts:388) · [session.test.ts:126](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/tests/session.test.ts:126) · [game.ts:542](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/wechat-game/src/game.ts:542)
- **访客退出和分享取消。** 微信宿主桩验证了锁定猫可以预览，点击领养入口后回到棋盘，原生转发也切回常规参数。分享取消未触发相册保存，菜单缺失和非取消失败各触发一次回退。H5 的分享反馈节点在对应 `<dialog>` 内，终局待办会在辅助弹窗关闭后重新检查。 [game.ts:1038](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/wechat-game/src/game.ts:1038) · [wx-adapter.ts:448](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/wechat-game/src/wx-adapter.ts:448) · [main.ts:887](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/h5/src/main.ts:887) · [index.html:647](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/apps/h5/index.html:647)
- **共享绘制路径。** 实际调用确认隐藏时可强制重绘，普通帧会跳过。位图场景发出 28 次条带绘制，缺少猫图时海报入口返回空图并走矢量回退。拍立得为 `720×960`，注入的太阳码进入右下绘制位。 [board-renderer.ts:1292](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/render/src/board-renderer.ts:1292) · [pet-cat-renderer.ts:293](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/render/src/pet-cat-renderer.ts:293) · [pet-cat-renderer.ts:1839](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/render/src/pet-cat-renderer.ts:1839) · [cat-share-card.ts:127](/Users/chen/Documents/ChatGPT/微信游戏/games/cat-box-jam/packages/render/src/cat-share-card.ts:127)

六组 TypeScript 检查通过，38 项单测通过，双 Bot 验关通过 63/63。内存构建与现有产物逐文件比对一致。小红书 ZIP 为 **1,041,892 字节**，微信主包为 **1,209,846 字节**，均低于预算。小红书产物保留经典脚本入口且没有测试桥。浏览器像素验收、微信真机分享入口和真实广告回调本次未验证。