import { SAFEBOX_UPGRADE_COSTS, type MetaBonus, type ValuableKind } from '@aurora-voxel/core';

export { SAFEBOX_UPGRADE_COSTS };

export const SUPPLY_CRATE_COST = 120;
export const MAX_CHAPTER_COUNT = 5;

export const CODEX_ORDER: readonly ValuableKind[] = [
  'shard',
  'astrolabe',
  'kiln_heart',
  'celestial_seal',
];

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
    describe: (l) => (l >= 5 ? '已满：气血 +100' : `当前 +${l * 20} → +${(l + 1) * 20} 血`),
  },
  {
    key: 'attackLevel',
    name: '星穹火力',
    iconKey: 'aim',
    maxLevel: 5,
    costs: [100, 180, 280, 420, 620],
    describe: (l) => (l >= 5 ? '已满：伤害 +30%' : `当前 +${l * 6}% → +${(l + 1) * 6}% 伤`),
  },
  {
    key: 'dashLevel',
    name: '星步冲刺',
    iconKey: 'dash',
    maxLevel: 2,
    costs: [180, 420],
    describe: (l) => (l === 0 ? '解锁二段冲刺充能' : l === 1 ? '下级：冲刺冷却 -15%' : '已满：二段+冷却-15%'),
  },
  {
    key: 'reviveLevel',
    name: '免死星盾',
    iconKey: 'shield',
    maxLevel: 2,
    costs: [260, 580],
    describe: (l) => (l === 0 ? '每局濒死触发1次免死' : l === 1 ? '下级：触发回62%血+满盾' : '已满：回62%血+满盾'),
  },
  {
    key: 'fortuneLevel',
    name: '寻宝直觉',
    iconKey: 'stardust',
    maxLevel: 3,
    costs: [140, 280, 480],
    describe: (l) => (l >= 3 ? '已满：星尘/古董 +30%' : `星尘/卖价 +${l * 10}%→+${(l + 1) * 10}%`),
  },
];
