import type { ItemDef, ItemKind } from './types.ts';

/**
 * Unified Item Catalog — strictly <= 4 CJK chars, everyday grounded loot + tactical supplies + gold treasures.
 * Two-beat reveal: normal = 0.18s..0.22s, gold = 0.58s..0.65s.
 * Every sellable item's `value` is strictly lower than its Black-Market Merchant buy price (zero arbitrage).
 */
export const ITEM_DEFS: Record<ItemKind, ItemDef> = {
  cash: {
    id: 'cash',
    name: '钞票',
    rarity: 'normal',
    value: 1,
    isCurrency: true,
    revealSec: 0.18,
  },
  bandage: {
    id: 'bandage',
    name: '绷带',
    rarity: 'normal',
    value: 45,
    healAmount: 30,
    revealSec: 0.2,
  },
  medkit: {
    id: 'medkit',
    name: '急救箱',
    rarity: 'normal',
    value: 110,
    healAmount: 65,
    revealSec: 0.22,
  },
  wrench: {
    id: 'wrench',
    name: '扳手',
    rarity: 'normal',
    value: 85,
    revealSec: 0.2,
  },
  nut: {
    id: 'nut',
    name: '螺母',
    rarity: 'normal',
    value: 35,
    revealSec: 0.18,
  },
  battery: {
    id: 'battery',
    name: '旧电池',
    rarity: 'normal',
    value: 95,
    revealSec: 0.2,
  },
  biscuit: {
    id: 'biscuit',
    name: '苏打饼',
    rarity: 'normal',
    value: 40,
    healAmount: 18,
    revealSec: 0.18,
  },
  ketchup: {
    id: 'ketchup',
    name: '番茄酱',
    rarity: 'normal',
    value: 55,
    revealSec: 0.2,
  },
  radio: {
    id: 'radio',
    name: '收音机',
    rarity: 'normal',
    value: 210,
    revealSec: 0.22,
  },
  gold_egg: {
    id: 'gold_egg',
    name: '金鹅蛋',
    rarity: 'gold',
    value: 680,
    revealSec: 0.65,
  },
  gpu_card: {
    id: 'gpu_card',
    name: '旧矿卡',
    rarity: 'gold',
    value: 520,
    revealSec: 0.65,
  },
  office_key: {
    id: 'office_key',
    name: '门卡',
    rarity: 'gold',
    value: 110,
    isKey: true,
    revealSec: 0.58,
  },
  port_key: {
    id: 'port_key',
    name: '港钥',
    rarity: 'gold',
    value: 140,
    isKey: true,
    revealSec: 0.58,
  },
  grenade: {
    id: 'grenade',
    name: '手雷',
    rarity: 'normal',
    value: 40,
    isGrenade: true,
    revealSec: 0.2,
  },
  armor_1: {
    id: 'armor_1',
    name: '轻甲',
    rarity: 'normal',
    value: 90,
    armorTier: 1,
    revealSec: 0.22,
  },
  armor_2: {
    id: 'armor_2',
    name: '战甲',
    rarity: 'normal',
    value: 180,
    armorTier: 2,
    revealSec: 0.22,
  },
  armor_3: {
    id: 'armor_3',
    name: '重甲',
    rarity: 'gold',
    value: 290,
    armorTier: 3,
    revealSec: 0.62,
  },
};

export const ALL_ITEM_IDS: readonly ItemKind[] = [
  'cash',
  'bandage',
  'medkit',
  'wrench',
  'nut',
  'battery',
  'biscuit',
  'ketchup',
  'radio',
  'gold_egg',
  'gpu_card',
  'office_key',
  'port_key',
  'grenade',
  'armor_1',
  'armor_2',
  'armor_3',
];

export function getItemDef(id: ItemKind): ItemDef {
  return ITEM_DEFS[id];
}
