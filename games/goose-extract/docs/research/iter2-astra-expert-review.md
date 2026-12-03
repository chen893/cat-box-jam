**总评裁决｜CONDITIONAL PASS（修完 P0 即开工）**。只读核对方案与仓库源码。Iter 1 的 13 项编号齐全，但撤离环返工和强制音画取证均有漏项。[原报告](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/qa_reports/iter1-comprehensive-connoisseur-report.md:81)

**P0｜阻断开工的硬伤**

1. **触控。** 构造器内 `setTouchMode` 同步回调 `syncUi`，此时 `this.input` 尚未赋值。须赋值后再启动触控同步。摇杆已有四类释放处理，也已清除定位样式。先按同一 `pointerId` 追踪释放事件，验双指松左手后下一帧移动归零、右手仍能瞄准。[入口](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/apps/h5/src/main.ts:85) · [输入](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/apps/h5/src/input/input-controller.ts:423)
2. **公平性。** 敌人已有脚步波纹，但遮挡标记只查墙，渲染会丢弃无遮挡的锥外波纹，敌人还能先开火再迈步。须区分墙挡与锥外，用同种子验证背后近敌、墙后转角均先见波纹、先闻威胁声，再受伤。红弧只能反馈已发生的伤害。[仿真](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/packages/core/src/world.ts:642) · [渲染过滤](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/packages/render/src/renderer.ts:1608)
3. **渲染。** 光锥已有平滑融合，改系数须过 360° 慢转。补回撤离环离墙与柔光呼吸。仓库棚与交互点共坐标，须拆开定位，验无遮挡零噪点、棚下全身可见。弹孔外推已是 0.028m，拟降至 0.025m，须核对贴花是否埋进凸肋。开门后门扇已退出碰撞，Core 须验门框净宽，Render 验近门渐隐。[光锥](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/packages/render/src/fov-mask.ts:67) · [棚体](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/packages/render/src/models.ts:1370) · [弹孔](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/packages/render/src/renderer.ts:1885)
4. **范围与预算。** 标尺既限三点位又准镜子，F6 仍定一目标一升级，第四点位与双目标双升级须先签收新口径。封面标题限中下、回院不重弹。双端按 844×390 验顶部 15% 零字、按钮≤2字、物名≤4字、常驻 HUD≤12%（旧触控近箱已达 9.63%）。南港五弹丸交火叠绿烟须实测含阴影 DC≤45、Tris≤55k，预热往返五次资源净增零。[标尺](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/taste_standards/goose-extract/agent_eval_rubric.md:14) · [验收标准](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/docs/goals/wechat-aaa-acceptance-standard.md:40)
5. **并行。** 标题四路、实列五包。先锁定 Core 地图、装备与事件签名，Session 选图、重来及双端面板状态，约定一枪扣一发、五弹丸、一次枪声，并指定跨端联调负责人。[分工表](/Users/chen/Documents/ChatGPT/微信游戏/games/goose-extract/docs/goals/iter2-complete-boutique-plan.md:76)

**P1｜高 ROI 加固**

- 13 项逐项绑定证据，补齐 10 秒原速音画、20 连点与 P95≤67ms、真机 10 分钟热稳态及隔墙盲听。
- 先用货巷一局验通触控、预警、进门、撤离，再扩南港。两图各验零击杀带物 30 秒撤离。