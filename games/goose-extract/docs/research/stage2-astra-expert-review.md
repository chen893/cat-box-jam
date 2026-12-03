**总评裁决｜CONDITIONAL PASS（修完 P0 即可开工）。** 货巷小样已有拒签记录，而现有 `verify-pack` 在微信产物缺席时仍报 PASS。直接四路开工，会把手感欠账和跨端失败一起推迟到合并日。[阶段 1 裁决](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/qa_reports/connoisseur-verdict.md:3) · [项目准入条件](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/AGENTS.md:32)

**P0｜阻断开工**

1. **范围失控。** 三点小院值得保留，三键自动跑、滚动任务、三项各三级升级却同时引入导航、文案、经济和存档工时。保留走近交互与快捷直达，取消自动跑，先交付一个目标、一次可购买升级，同步收窄 F6。另须定满仓规则：15 格背包向 12 格仓库“100% 入仓”，仓满时如何兑现？[范围方案](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/docs/goals/stage2-minimal-architecture-plan.md:12)
2. **验收会给出两种答案。** F5 的 21–30ms、F2 的 34–43px 均落在通过线与否决线之间。统一为音画差 `≤20ms`、互动热区高 `≥44px`，越界即败。F1 须把 20 次短按限定在武器就绪时，另测冷却中松手不补射；当前射击间隔约 105ms。V10 的“一毫秒分清”改用首枪音画片段遮标盲辨。补回“视野外无声学预警致死一次即败”。[验收表](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/docs/goals/wechat-aaa-acceptance-standard.md:35) · [射速](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/packages/core/src/world.ts:53) · [标尺](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/taste_standards/goose-extract/agent_eval_rubric.md:24)
3. **四路接口尚未冻结。** `reset` 写死货巷，互动类型仅门/箱，死亡结算已将现金清零，H5 点击拿物丢弃返回事件。先冻结地图与配装入口、点位命令、唯一事件出口、含 `runId` 与原始现金的结算凭据；Session 将余额、仓库、已结算 ID 同次写入。主责人独占包清单、锁文件和共享导出。[重置](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/packages/core/src/world.ts:383) · [结算](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/packages/core/src/world.ts:617) · [互动](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/packages/core/src/types.ts:269) · [拿物](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/apps/h5/src/main.ts:1297)
4. **渲染与微信缺落地证据。** 静态场景已按材质合批，多批仍投影。先列货巷交火主通道与阴影 DC，再给弹孔留预算，合计上限 45。微信须冻结 WebGL 主画布、离屏 2D HUD 合成及触控坐标契约。此次只读实跑 `verify-pack`，仅有 `dist/web`（650,513 字节）即通过；脚本还写死扫描 core 物品名。改验双包入口、大小及共享词表，补无 DOM 冷启动、首帧、触控冒烟。[合批](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/packages/render/src/models.ts:667) · [画布](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/packages/render/src/renderer.ts:257) · [验包](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/scripts/verify-pack.mjs:6)

**P1｜高 ROI 加固**

- M5 锁定机型、微信版本与实际渲染分辨率，保留逐帧时间。切图泄漏在预热后往返同一场景比较，并查实例缓冲释放。

**开工前必勾**

- [ ] 货巷阶段 1 三闸门复验签收，有真机记录。
- [ ] 缩减后的 F6、满仓及失败保底各有预期结果。
- [ ] 四路用同一契约样例跑通拿物、死亡、重复结算。
- [ ] DC 预算有基线，缺微信包必红，微信首帧可操作。