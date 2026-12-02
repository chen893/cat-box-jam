import type { LoungeCatId } from './cat-collection.ts';
import type { ContainerSkinId, DifficultyTier } from './types.ts';

/**
 * 每 5 关进度礼盒定义（Lv.5/10/15/.../60）：
 * - 普通 5 关档（5/15/25/35/45/55）：小鱼干 +3 + 阶段贴纸贺词
 * - 每 10 关大礼盒（10/20/30/40/50/60）：小鱼干 +6 + 章底大礼盒
 */
export interface ProgressMilestoneChest {
  readonly levelMilestone: number;
  readonly isGrand: boolean;
  readonly title: string;
  readonly fishTreats: number;
  readonly stickerLabel: string;
}

export const PROGRESS_MILESTONE_CHESTS: readonly ProgressMilestoneChest[] = [
  { levelMilestone: 5, isGrand: false, title: '新手封箱补给盒', fishTreats: 3, stickerLabel: '初露猫爪贴' },
  { levelMilestone: 10, isGrand: true, title: '第一章满贯大礼盒', fishTreats: 6, stickerLabel: '阳光驿站金章' },
  { levelMilestone: 15, isGrand: false, title: '暗管分拣补给盒', fishTreats: 3, stickerLabel: '管道探险贴' },
  { levelMilestone: 20, isGrand: true, title: '第二章满贯大礼盒', fishTreats: 6, stickerLabel: '分拣王牌金章' },
  { levelMilestone: 25, isGrand: false, title: '胶带车间补给盒', fishTreats: 3, stickerLabel: '撕带解压贴' },
  { levelMilestone: 30, isGrand: true, title: '第三章满贯大礼盒', fishTreats: 6, stickerLabel: '封印克星金章' },
  { levelMilestone: 35, isGrand: false, title: '午夜快线补给盒', fishTreats: 3, stickerLabel: '夜班猫灯贴' },
  { levelMilestone: 40, isGrand: true, title: '第四章满贯大礼盒', fishTreats: 6, stickerLabel: '午夜盲线金章' },
  { levelMilestone: 45, isGrand: false, title: '旗舰枢纽补给盒', fishTreats: 3, stickerLabel: '双洞大师贴' },
  { levelMilestone: 50, isGrand: true, title: '第五章满贯大礼盒', fishTreats: 6, stickerLabel: '旗舰掌柜金章' },
  { levelMilestone: 55, isGrand: false, title: '总舵冲刺补给盒', fishTreats: 3, stickerLabel: '冲刺锦旗贴' },
  { levelMilestone: 60, isGrand: true, title: '传奇总舵终极大礼盒', fishTreats: 8, stickerLabel: '传奇总舵金章' },
] as const;

export function getMilestoneChestForLevel(levelMilestone: number): ProgressMilestoneChest | null {
  for (let i = 0; i < PROGRESS_MILESTONE_CHESTS.length; i++) {
    if (PROGRESS_MILESTONE_CHESTS[i]!.levelMilestone === levelMilestone) {
      return PROGRESS_MILESTONE_CHESTS[i]!;
    }
  }
  return null;
}

export function getNextMilestoneChest(completedMainCount: number): ProgressMilestoneChest | null {
  for (let i = 0; i < PROGRESS_MILESTONE_CHESTS.length; i++) {
    if (PROGRESS_MILESTONE_CHESTS[i]!.levelMilestone > completedMainCount) {
      return PROGRESS_MILESTONE_CHESTS[i]!;
    }
  }
  return null;
}

/**
 * 7 日驿站迎客签（纯本地日期防回拨：仅当 today > lastCheckInDate 允许签下一天）：
 * - 第 3 天送限定容器「毛毡猫窝」(felt_nest)
 * - 第 7 天送限定主子「蜜桃奶酥」(peach_mochi)
 */
export interface CheckInDayReward {
  readonly day: number;
  readonly title: string;
  readonly fishTreats: number;
  readonly unlockContainerId: ContainerSkinId | null;
  readonly unlockCatId: LoungeCatId | null;
}

export const CHECKIN_DAY_REWARDS: readonly CheckInDayReward[] = [
  { day: 1, title: '第 1 天 · 迎客小鱼干', fishTreats: 2, unlockContainerId: null, unlockCatId: null },
  { day: 2, title: '第 2 天 · 双倍小鱼干', fishTreats: 3, unlockContainerId: null, unlockCatId: null },
  { day: 3, title: '第 3 天 · 限定毛毡猫窝', fishTreats: 2, unlockContainerId: 'felt_nest', unlockCatId: null },
  { day: 4, title: '第 4 天 · 午后茶歇鱼干', fishTreats: 4, unlockContainerId: null, unlockCatId: null },
  { day: 5, title: '第 5 天 · 驿站加餐鱼干', fishTreats: 4, unlockContainerId: null, unlockCatId: null },
  { day: 6, title: '第 6 天 · 豪华小鱼干罐', fishTreats: 5, unlockContainerId: null, unlockCatId: null },
  { day: 7, title: '第 7 天 · 限定主子蜜桃奶酥', fishTreats: 6, unlockContainerId: null, unlockCatId: 'peach_mochi' },
] as const;

export function getCheckInRewardForDay(day: number): CheckInDayReward | null {
  for (let i = 0; i < CHECKIN_DAY_REWARDS.length; i++) {
    if (CHECKIN_DAY_REWARDS[i]!.day === day) {
      return CHECKIN_DAY_REWARDS[i]!;
    }
  }
  return null;
}

/**
 * 撸猫房满心里程碑（累计满心猫数 1 / 3 / 6 / 10 / 14 只各奖小鱼干 +4）
 */
export interface HeartMilestoneReward {
  readonly requiredMaxedCats: number;
  readonly title: string;
  readonly fishTreats: number;
}

export const HEART_MILESTONE_REWARDS: readonly HeartMilestoneReward[] = [
  { requiredMaxedCats: 1, title: '初获芳心', fishTreats: 4 },
  { requiredMaxedCats: 3, title: '猫咖熟客', fishTreats: 4 },
  { requiredMaxedCats: 6, title: '资深铲屎官', fishTreats: 4 },
  { requiredMaxedCats: 10, title: '万猫迷掌柜', fishTreats: 4 },
  { requiredMaxedCats: 14, title: '全员满心总舵主', fishTreats: 6 },
] as const;

/**
 * 连胜火焰档位（3 / 5 / 10 档）：
 * 仅提供火焰徽章 + 结算小鱼干加成 / 每局额外 1 次免费提示，绝不改动初始 5 垫与盘面可解模型！
 */
export interface WinStreakBonusInfo {
  readonly tier: 0 | 1 | 2 | 3;
  readonly badgeLabel: string;
  readonly bonusFishTreats: number;
  readonly extraFreeHints: number;
}

export function resolveWinStreakBonus(winStreak: number): WinStreakBonusInfo {
  if (winStreak >= 10) {
    return {
      tier: 3,
      badgeLabel: '金焰连胜',
      bonusFishTreats: 2,
      extraFreeHints: 1,
    };
  }
  if (winStreak >= 5) {
    return {
      tier: 2,
      badgeLabel: '烈焰连胜',
      bonusFishTreats: 1,
      extraFreeHints: 1,
    };
  }
  if (winStreak >= 3) {
    return {
      tier: 1,
      badgeLabel: '连胜火焰',
      bonusFishTreats: 1,
      extraFreeHints: 0,
    };
  }
  return {
    tier: 0,
    badgeLabel: '',
    bonusFishTreats: 0,
    extraFreeHints: 0,
  };
}

/**
 * 首通小鱼干基础收益：普通关 +1，加急关或每 10 关章底关 +2；每日残局 +2
 */
export function resolveFirstClearFishTreats(
  levelNumber: number,
  tier: DifficultyTier,
  isDaily: boolean
): number {
  if (isDaily) return 2;
  if (tier === 'crux' || (levelNumber > 0 && levelNumber % 10 === 0)) {
    return 2;
  }
  return 1;
}
