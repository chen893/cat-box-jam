import type { LoungeCatId } from './cat-collection.ts';
import type { ContainerSkinId, DifficultyTier } from './types.ts';

/**
 * 每 5 关进度礼盒定义（Lv.5/10/15/.../60）：
 * 配合 60 关首通 (+1) 与 7 日签到 (+6)，使全周期保底小鱼干总产出控制在满心总需求（59）的 1.42 倍以内
 */
export interface ProgressMilestoneChest {
  readonly levelMilestone: number;
  readonly isGrand: boolean;
  readonly title: string;
  readonly fishTreats: number;
  readonly bonusHints?: number;
  readonly stickerLabel: string;
}

export const PROGRESS_MILESTONE_CHESTS: readonly ProgressMilestoneChest[] = [
  { levelMilestone: 5, isGrand: false, title: '5 关礼盒', fishTreats: 3, bonusHints: 1, stickerLabel: '5 关印记' },
  { levelMilestone: 10, isGrand: true, title: '10 关大礼盒', fishTreats: 2, bonusHints: 1, stickerLabel: '第 1 章印记' },
  { levelMilestone: 15, isGrand: false, title: '15 关礼盒', fishTreats: 1, bonusHints: 1, stickerLabel: '15 关印记' },
  { levelMilestone: 20, isGrand: true, title: '20 关大礼盒', fishTreats: 1, bonusHints: 1, stickerLabel: '第 2 章印记' },
  { levelMilestone: 25, isGrand: false, title: '25 关礼盒', fishTreats: 1, bonusHints: 1, stickerLabel: '25 关印记' },
  { levelMilestone: 30, isGrand: true, title: '30 关大礼盒', fishTreats: 1, bonusHints: 1, stickerLabel: '第 3 章印记' },
  { levelMilestone: 35, isGrand: false, title: '35 关礼盒', fishTreats: 1, bonusHints: 1, stickerLabel: '35 关印记' },
  { levelMilestone: 40, isGrand: true, title: '40 关大礼盒', fishTreats: 1, bonusHints: 1, stickerLabel: '第 4 章印记' },
  { levelMilestone: 45, isGrand: false, title: '45 关礼盒', fishTreats: 1, bonusHints: 1, stickerLabel: '45 关印记' },
  { levelMilestone: 50, isGrand: true, title: '50 关大礼盒', fishTreats: 1, bonusHints: 1, stickerLabel: '第 5 章印记' },
  { levelMilestone: 55, isGrand: false, title: '55 关礼盒', fishTreats: 1, bonusHints: 1, stickerLabel: '55 关印记' },
  { levelMilestone: 60, isGrand: true, title: '60 关通关大礼盒', fishTreats: 2, bonusHints: 1, stickerLabel: '全关通关' },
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
 * 7 日签到（纯本地日期校验：仅当 today > lastCheckInDate 允许签下一天）：
 * - 第 3 天送限定容器「毛毡猫窝」(felt_nest)
 * - 第 7 天送限定猫咪「蜜桃奶酥」(peach_mochi)
 */
export interface CheckInDayReward {
  readonly day: number;
  readonly title: string;
  readonly fishTreats: number;
  readonly unlockContainerId: ContainerSkinId | null;
  readonly unlockCatId: LoungeCatId | null;
}

export const CHECKIN_DAY_REWARDS: readonly CheckInDayReward[] = [
  { day: 1, title: '第 1 天', fishTreats: 1, unlockContainerId: null, unlockCatId: null },
  { day: 2, title: '第 2 天', fishTreats: 1, unlockContainerId: null, unlockCatId: null },
  { day: 3, title: '第 3 天', fishTreats: 0, unlockContainerId: 'felt_nest', unlockCatId: null },
  { day: 4, title: '第 4 天', fishTreats: 1, unlockContainerId: null, unlockCatId: null },
  { day: 5, title: '第 5 天', fishTreats: 1, unlockContainerId: null, unlockCatId: null },
  { day: 6, title: '第 6 天', fishTreats: 2, unlockContainerId: null, unlockCatId: null },
  { day: 7, title: '第 7 天', fishTreats: 0, unlockContainerId: null, unlockCatId: 'peach_mochi' },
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
 * 撸猫房满心里程碑（1 / 3 / 6 / 10 / 15 只全员满心）
 */
export interface HeartMilestoneReward {
  readonly requiredMaxedCats: number;
  readonly title: string;
  readonly fishTreats: number;
}

export const HEART_MILESTONE_REWARDS: readonly HeartMilestoneReward[] = [
  { requiredMaxedCats: 1, title: '初遇猫缘', fishTreats: 1 },
  { requiredMaxedCats: 3, title: '撸猫常客', fishTreats: 1 },
  { requiredMaxedCats: 6, title: '猫窝熟人', fishTreats: 1 },
  { requiredMaxedCats: 10, title: '吸猫达人', fishTreats: 1 },
  { requiredMaxedCats: 15, title: '全员满心', fishTreats: 0 },
] as const;

/**
 * 连胜火焰档位（3 / 5 / 10 档）：
 * 提供火焰徽章与额外局内免费提示，避免无上限鱼干通胀
 */
export interface WinStreakBonusInfo {
  readonly tier: 0 | 1 | 2 | 3;
  readonly badgeLabel: string;
  readonly bonusFishTreats: number;
  readonly extraFreeHint: boolean;
}

export function getWinStreakBonus(streak: number): WinStreakBonusInfo {
  if (streak >= 10) {
    return {
      tier: 3,
      badgeLabel: '10 连胜',
      bonusFishTreats: 0,
      extraFreeHint: true,
    };
  }
  if (streak >= 5) {
    return {
      tier: 2,
      badgeLabel: '5 连胜',
      bonusFishTreats: 0,
      extraFreeHint: true,
    };
  }
  if (streak >= 3) {
    return {
      tier: 1,
      badgeLabel: '3 连胜',
      bonusFishTreats: 0,
      extraFreeHint: false,
    };
  }
  return {
    tier: 0,
    badgeLabel: '',
    bonusFishTreats: 0,
    extraFreeHint: false,
  };
}

/**
 * 主线首通固定产出 1 条小鱼干，每日残局首通产出 1 条小鱼干
 */
export function getMainFirstClearFishReward(_tier: DifficultyTier): number {
  return 1;
}

export function resolveFirstClearFishTreats(
  _levelNumber: number,
  _tier: DifficultyTier,
  _isDaily: boolean
): number {
  return 1;
}
