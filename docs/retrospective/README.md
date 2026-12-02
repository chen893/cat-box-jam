# 两个小游戏开发复盘与 AI Agent 工程方法库

这个目录整理了本仓库已完成的两款小游戏——**《猫猫钻纸箱》**和**《极光浮岛 / 星穹浮窑》**——从立项、多轮推翻重做、黑盒盲测到最终收口的完整复盘，以及从中提炼出来的一套减少返工的 AI Agent 开发办法。

---

## 一、文件清单与阅读指南

| 序号 | 文件 | 讲什么 | 什么时候看 |
| :---: | :--- | :--- | :--- |
| 1 | **[retrospective-report.md](file:///Users/chen/Documents/ChatGPT/微信游戏/docs/retrospective/retrospective-report.md)** | **两款游戏完整复盘报告**：盘点现有材料与缺失边界，按时间线还原两个项目踩坑、推翻重做和收敛的全过程（含撸猫房五次改版、极光浮岛六轮演变及当前仓库遗留尾巴）。 | 想了解两个项目完整来龙去脉时 |
| 2 | **[root-cause-analysis.md](file:///Users/chen/Documents/ChatGPT/微信游戏/docs/retrospective/root-cause-analysis.md)** | **反复返工的根因分析**：先排除三个表面借口，总结出 **7 个真正的根本原因**，并对 **10 个典型返工案例**逐一按七个问题拆开讲透。 | 想弄明白“为什么一开始没定准、为什么测试全绿还是到处穿帮”时 |
| 3 | **[cross-project-comparison.md](file:///Users/chen/Documents/ChatGPT/微信游戏/docs/retrospective/cross-project-comparison.md)** | **跨项目横向对比**：对比 2D 解谜与 3D 实时动作搜打撤的差异，区分 9 个共同通病、各自独有问题，解释为什么前作写了 `AGENTS.md` 新作还是踩了坑，划清正常迭代与无谓返工的界限。 | 做新游戏选题评估、判断技术风险时 |
| 4 | **[agent-development-methodology.md](file:///Users/chen/Documents/ChatGPT/微信游戏/docs/retrospective/agent-development-methodology.md)** | **面向未来项目的开发方法论**：按 `Tier S / M / L` 三档控制流程轻重，拆解 **阶段 0 ～ 阶段 5** 每个阶段的目标、做法、完成标准与人机分工，涵盖指标真实性审查、资产诚实原则、去锚定减法盲测、三道终审闸门与中途清旧账规矩。 | 规划新项目工作流、安排多 Agent 协作时 |
| 5 | **[project-checklist.md](file:///Users/chen/Documents/ChatGPT/微信游戏/docs/retrospective/project-checklist.md)** | **分阶段执行检查表**：把方法论压成一张能直接打勾核对的操作清单，涵盖指标与红线审查、核心 4 屏样图与 30 秒手感小样、ViewModel 与数值/文案自动门禁、单功能垂直切片、去锚定减法盲测与人类 3 分钟实机签收。 | **每次开新项目或做大改动时放手边逐项打勾** |
| 6 | **[lessons-learned.csv](file:///Users/chen/Documents/ChatGPT/微信游戏/docs/retrospective/lessons-learned.csv)** | **结构化经验库（CSV）**：收录 26 条实战经验（含成功、失败、决策、工作流、验证五类与领域标签），如实区分 `已验证` 和 `待验证假设`。 | **新任务立项时按标签检索避坑，完工后追加新经验** |
| 7 | **[independent-review.md](file:///Users/chen/Documents/ChatGPT/微信游戏/docs/retrospective/independent-review.md)** | **独立评审记录归档**：保存全新上下文只读 Review Agent 对首版复盘成果的挑刺报告与已修正项说明。 | 查阅本套方法论自身的交叉审查记录时 |

---

## 二、开新项目时怎么用这套资料？

1. **动工前花 5 分钟定档查表、先做减法**：打开 [`project-checklist.md`](file:///Users/chen/Documents/ChatGPT/微信游戏/docs/retrospective/project-checklist.md) 选定 `Tier S / M / L` 档位，再去 [`lessons-learned.csv`](file:///Users/chen/Documents/ChatGPT/微信游戏/docs/retrospective/lessons-learned.csv) 按相关“领域标签”检索历史坑点，把指标真实性结论、文案与资产诚实预算及避坑红线直接写进 `docs/goals/<名称>.md`。
2. **先过核心 4 屏与 30 秒手感小样，再写门禁和业务切片**：先看主页、局内、胜利、失败 4 屏手机视口样图与 30 秒真实手感小样，在游戏目录 `AGENTS.md` 开头写清项目阶段与平台合规红线，再按单功能垂直切片推进并双端同步对齐。
3. **交活前走三道互不信任闸门**：跑通机器全量门禁（含策略、经济、文案与资产完整性），用 [`blind-blackbox-qa`](file:///Users/chen/.agents/skills/blind-blackbox-qa/SKILL.md) 跑去锚定减法盲测（不喂设计文档、不打百分制分），经全新只读会话复核跨端一致与文档数字同步，最后完成人类 3 分钟真机实玩签收，再把新经验补回 CSV 表并同步本页计数。
