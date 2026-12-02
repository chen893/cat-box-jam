import type { ContainerSkinId } from './types.ts';

export type ContainerExclusiveSource = 'checkin_day3' | 'share_gift_tier2';

export interface ContainerSkinSpec {
  id: ContainerSkinId;
  name: string;
  tagline: string;
  unlockCompletedLevels: number;
  /** 若设置，表示该容器为运营/活动限定皮肤，仅能通过对应渠道（存入 bonusUnlockedSkins）解锁 */
  exclusiveSource?: ContainerExclusiveSource;
  sealSoundStyle: 'tape' | 'shoebox_lid' | 'keycap_clack' | 'fryer_ding' | 'bag_rustle';
}

/**
 * 「万物长猫」奇葩容器图鉴（5 款主线进度容器 + 2 款限定运营容器，零冲突）：
 * - 7 日迎客签第 3 天：毛毡猫窝（felt_nest）
 * - 好友互助第 2 档：招财快递袋（lucky_pouch）
 */
export const CONTAINER_SKINS: readonly ContainerSkinSpec[] = [
  {
    id: 'standard_carton',
    name: '标准瓦楞纸箱',
    tagline: '猫界永恒快乐老家 · 附带封箱胶带 ASMR',
    unlockCompletedLevels: 0,
    sealSoundStyle: 'tape',
  },
  {
    id: 'torn_shoebox',
    name: '破角运动鞋盒',
    tagline: '明明小两号硬要塞成猫吐司',
    unlockCompletedLevels: 1,
    sealSoundStyle: 'shoebox_lid',
  },
  {
    id: 'open_laptop',
    name: '未合盖打字键盘',
    tagline: '精准踩中开机键与 Ctrl+Alt+喵',
    unlockCompletedLevels: 5,
    sealSoundStyle: 'keycap_clack',
  },
  {
    id: 'air_fryer',
    name: '空气炸锅内胆',
    tagline: '180°C 焦糖橘猫吐司刚出炉',
    unlockCompletedLevels: 12,
    sealSoundStyle: 'fryer_ding',
  },
  {
    id: 'supermarket_bag',
    name: '超市背心塑料袋',
    tagline: '哗啦啦响袋诱捕器',
    unlockCompletedLevels: 25,
    sealSoundStyle: 'bag_rustle',
  },
  {
    id: 'felt_nest',
    name: '毛毡猫窝',
    tagline: '7日签限定 · 暖绒绒一坐就不想出窝',
    unlockCompletedLevels: 0,
    exclusiveSource: 'checkin_day3',
    sealSoundStyle: 'shoebox_lid',
  },
  {
    id: 'lucky_pouch',
    name: '招财快递袋',
    tagline: '好友礼盒限定 · 金绳束口旺运特快',
    unlockCompletedLevels: 0,
    exclusiveSource: 'share_gift_tier2',
    sealSoundStyle: 'bag_rustle',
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
