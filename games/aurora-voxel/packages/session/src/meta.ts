import { SAFEBOX_UPGRADE_COSTS, VALUABLE_IDS, type MetaBonus, type ValuableKind } from '@aurora-voxel/core';

export { SAFEBOX_UPGRADE_COSTS };

export const SUPPLY_CRATE_COST = 120;
export const MAX_CHAPTER_COUNT = 5;

export const CODEX_ORDER: readonly ValuableKind[] = VALUABLE_IDS;

export type WorkshopIconKey = 'vital' | 'aim' | 'dash' | 'shield' | 'stardust';

export interface WorkshopMetaDef {
  key: keyof MetaBonus;
  name: string;
  iconKey: WorkshopIconKey;
  maxLevel: number;
  costs: readonly number[];
  describe: (level: number) => string;
}

export const META_ITEMS: readonly WorkshopMetaDef[] = [
  {
    key: 'hpLevel',
    name: '气血强化',
    iconKey: 'vital',
    maxLevel: 5,
    costs: [80, 140, 220, 340, 500],
    describe: (l) => (l >= 5 ? '生命 +100 (满级)' : `生命 +${l * 20} → +${(l + 1) * 20}`),
  },
  {
    key: 'attackLevel',
    name: '星穹火力',
    iconKey: 'aim',
    maxLevel: 5,
    costs: [100, 180, 280, 420, 620],
    describe: (l) => (l >= 5 ? '伤害 +30% (满级)' : `伤害 +${l * 6}% → +${(l + 1) * 6}%`),
  },
  {
    key: 'dashLevel',
    name: '星步冲刺',
    iconKey: 'dash',
    maxLevel: 2,
    costs: [180, 420],
    describe: (l) => (l === 0 ? '解锁 2 段冲刺' : l === 1 ? '冲刺冷却 -15%' : '2 段 + 冷却 -15%'),
  },
  {
    key: 'reviveLevel',
    name: '免死星盾',
    iconKey: 'shield',
    maxLevel: 2,
    costs: [260, 580],
    describe: (l) => (l === 0 ? '每局触发 1 次免死' : l === 1 ? '免死回 62% 血与满盾' : '回 62% 血与满盾'),
  },
  {
    key: 'fortuneLevel',
    name: '寻宝直觉',
    iconKey: 'stardust',
    maxLevel: 3,
    costs: [140, 280, 480],
    describe: (l) => (l >= 3 ? '星尘收益 +30% (满级)' : `星尘收益 +${l * 10}% → +${(l + 1) * 10}%`),
  },
];
