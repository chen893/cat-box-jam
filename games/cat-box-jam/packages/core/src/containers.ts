import type { ContainerSkinId } from './types.ts';

export interface ContainerSkinSpec {
  id: ContainerSkinId;
  name: string;
  tagline: string;
  unlockCompletedLevels: number;
  sealSoundStyle: 'tape' | 'shoebox_lid' | 'keycap_clack' | 'fryer_ding' | 'bag_rustle';
}

/**
 * 「万物长猫」奇葩容器图鉴（随通关进度解锁至少 4 种奇葩容器，可在局内替换标准纸箱）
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
] as const;

export function isContainerUnlocked(
  skinId: ContainerSkinId,
  completedLevelsCount: number,
  bonusUnlockedSkins: readonly ContainerSkinId[] = []
): boolean {
  if (bonusUnlockedSkins.indexOf(skinId) !== -1) return true;
  const spec = CONTAINER_SKINS.find((s) => s.id === skinId);
  if (!spec) return false;
  return completedLevelsCount >= spec.unlockCompletedLevels;
}
