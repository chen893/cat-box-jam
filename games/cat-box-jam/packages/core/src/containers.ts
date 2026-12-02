import type { ContainerSkinId } from './types.ts';

export type ContainerExclusiveSource = 'checkin_day3';

export interface ContainerSkinSpec {
  id: ContainerSkinId;
  name: string;
  tagline: string;
  unlockCompletedLevels: number;
  /** 若设置，表示该容器仅能通过对应签到活动（存入 bonusUnlockedSkins）解锁 */
  exclusiveSource?: ContainerExclusiveSource;
  sealSoundStyle: 'tape' | 'shoebox_lid' | 'keycap_clack' | 'fryer_ding' | 'bag_rustle';
}

/**
 * 7 款容器图鉴（6 款主线进度容器 + 1 款 7 日签到第 3 天限定容器）
 */
export const CONTAINER_SKINS: readonly ContainerSkinSpec[] = [
  {
    id: 'standard_carton',
    name: '瓦楞纸箱',
    tagline: '猫咪最爱的经典纸箱',
    unlockCompletedLevels: 0,
    sealSoundStyle: 'tape',
  },
  {
    id: 'torn_shoebox',
    name: '运动鞋盒',
    tagline: '小两号也要硬挤进去',
    unlockCompletedLevels: 1,
    sealSoundStyle: 'shoebox_lid',
  },
  {
    id: 'open_laptop',
    name: '笔记本键盘',
    tagline: '一屁股坐上去最暖和',
    unlockCompletedLevels: 5,
    sealSoundStyle: 'keycap_clack',
  },
  {
    id: 'air_fryer',
    name: '空气炸锅胆',
    tagline: '刚好装下一团小面包',
    unlockCompletedLevels: 12,
    sealSoundStyle: 'fryer_ding',
  },
  {
    id: 'supermarket_bag',
    name: '超市塑料袋',
    tagline: '一拎就哗啦啦响',
    unlockCompletedLevels: 24,
    sealSoundStyle: 'bag_rustle',
  },
  {
    id: 'lucky_pouch',
    name: '招财锦袋',
    tagline: '金绳一拉，稳稳装箱',
    unlockCompletedLevels: 36,
    sealSoundStyle: 'bag_rustle',
  },
  {
    id: 'felt_nest',
    name: '毛毡猫窝',
    tagline: '7 日签到第 3 天解锁',
    unlockCompletedLevels: 0,
    exclusiveSource: 'checkin_day3',
    sealSoundStyle: 'shoebox_lid',
  },
] as const;

export function isContainerUnlocked(
  skinId: ContainerSkinId,
  completedLevelsCount: number,
  bonusUnlockedSkins: readonly ContainerSkinId[] = []
): boolean {
  if (bonusUnlockedSkins.indexOf(skinId) !== -1) return true;
  const spec = CONTAINER_SKINS.find((s) => s.id === skinId);
  if (!spec) return false;
  if (spec.exclusiveSource) return false;
  return completedLevelsCount >= spec.unlockCompletedLevels;
}
