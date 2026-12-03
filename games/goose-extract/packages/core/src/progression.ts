import { getItemDef } from './items.ts';
import type {
  ArmorTier,
  BossKind,
  CosmeticLoadout,
  FeatherColorId,
  GoalDef,
  GoalId,
  HelmetStyleId,
  ItemKind,
  MerchantOfferDef,
  TrophyDef,
  TrophyId,
  UpgradeRecipeDef,
  WeaponId,
  WeaponModId,
  WeaponMods,
} from './types.ts';

export const STASH_CAPACITY = 12;
export const UPGRADED_STASH_CAPACITY = 24;
export const BASE_BAG_SLOTS = 9;
export const UPGRADED_BAG_SLOTS = 12;
export const BASE_SAFEBOX_SLOTS = 1;
export const UPGRADED_SAFEBOX_SLOTS = 2;
export const MAX_CARRIED_GRENADES = 3;
export const DEFEAT_CASH_FLOOR_RATIO = 0.5;
export const STORM_NIGHT_START_SEC = 95;
export const STORM_NIGHT_RAMP_SEC = 20;

export const DEFAULT_COSMETIC: CosmeticLoadout = {
  featherColor: 'snow',
  helmetStyle: 'steel',
};

export const DEFAULT_WEAPON_MODS: WeaponMods = {
  optic: false,
  extMag: false,
  silencer: false,
};

export interface ArmorSpec {
  readonly tier: ArmorTier;
  readonly itemId: ItemKind | null;
  /** Strictly <= 4 CJK chars */
  readonly name: string;
  /** Fraction of incoming damage absorbed by armor (0..0.55) */
  readonly damageReduction: number;
  readonly maxDurability: number;
}

export const ARMOR_SPECS: Record<ArmorTier, ArmorSpec> = {
  0: { tier: 0, itemId: null, name: '无甲', damageReduction: 0, maxDurability: 0 },
  1: { tier: 1, itemId: 'armor_1', name: '轻甲', damageReduction: 0.25, maxDurability: 42 },
  2: { tier: 2, itemId: 'armor_2', name: '战甲', damageReduction: 0.38, maxDurability: 72 },
  3: { tier: 3, itemId: 'armor_3', name: '重甲', damageReduction: 0.52, maxDurability: 110 },
};

export interface WeaponSpec {
  readonly id: WeaponId;
  /** Strictly <= 4 CJK chars */
  readonly name: string;
  readonly fireInterval: number;
  readonly maxAmmo: number;
  readonly reloadDuration: number;
  readonly damage: number;
  readonly pellets: number;
  readonly projectileSpeed: number;
  readonly range: number;
  readonly baseSpreadDeg: number;
  readonly spreadPerShotDeg: number;
  readonly maxSpreadDeg: number;
  readonly moveSpeedScale: number;
  readonly critMultiplier: number;
  readonly gunshotRadius: number;
}

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  short_rifle: {
    id: 'short_rifle',
    name: '短步枪',
    fireInterval: 0.14,
    maxAmmo: 18,
    reloadDuration: 1.35,
    damage: 26,
    pellets: 1,
    projectileSpeed: 28,
    range: 18,
    baseSpreadDeg: 1.2,
    spreadPerShotDeg: 1.65,
    maxSpreadDeg: 9.5,
    moveSpeedScale: 1.0,
    critMultiplier: 1.5,
    gunshotRadius: 15,
  },
  pump_shotgun: {
    id: 'pump_shotgun',
    name: '短霰弹',
    fireInterval: 0.58,
    maxAmmo: 6,
    reloadDuration: 1.55,
    damage: 19,
    pellets: 5,
    projectileSpeed: 24,
    range: 11.5,
    baseSpreadDeg: 10.0,
    spreadPerShotDeg: 2.2,
    maxSpreadDeg: 14.0,
    moveSpeedScale: 0.96,
    critMultiplier: 1.4,
    gunshotRadius: 17,
  },
  smg: {
    id: 'smg',
    name: '冲锋枪',
    fireInterval: 0.072,
    maxAmmo: 28,
    reloadDuration: 1.25,
    damage: 14,
    pellets: 1,
    projectileSpeed: 26,
    range: 11.5,
    baseSpreadDeg: 2.1,
    spreadPerShotDeg: 1.15,
    maxSpreadDeg: 10.5,
    moveSpeedScale: 1.08,
    critMultiplier: 1.4,
    gunshotRadius: 13.5,
  },
  dmr: {
    id: 'dmr',
    name: '精步枪',
    fireInterval: 0.42,
    maxAmmo: 10,
    reloadDuration: 1.5,
    damage: 62,
    pellets: 1,
    projectileSpeed: 36,
    range: 25,
    baseSpreadDeg: 0.5,
    spreadPerShotDeg: 1.3,
    maxSpreadDeg: 5.5,
    moveSpeedScale: 0.93,
    critMultiplier: 2.0,
    gunshotRadius: 18,
  },
};

export interface WeaponModSpec {
  readonly id: WeaponModId;
  /** Strictly <= 2 CJK chars */
  readonly label: string;
  readonly sightBonusMeters: number;
  readonly spreadScale: number;
  readonly magBonusRatio: number;
  readonly noiseScale: number;
}

export const WEAPON_MOD_SPECS: Record<WeaponModId, WeaponModSpec> = {
  optic: {
    id: 'optic',
    label: '瞄具',
    sightBonusMeters: 3.5,
    spreadScale: 0.8,
    magBonusRatio: 0,
    noiseScale: 1,
  },
  ext_mag: {
    id: 'ext_mag',
    label: '扩匣',
    sightBonusMeters: 0,
    spreadScale: 1,
    magBonusRatio: 0.35,
    noiseScale: 1,
  },
  silencer: {
    id: 'silencer',
    label: '消音',
    sightBonusMeters: 0,
    spreadScale: 0.95,
    magBonusRatio: 0,
    noiseScale: 0.55,
  },
};

export const BAG_UPGRADE_RECIPE: UpgradeRecipeDef = {
  id: 'bag_expand_12',
  label: '扩格背囊',
  materialItemId: 'wrench',
  materialCount: 1,
  cashFallbackCost: 240,
  targetBagSlots: UPGRADED_BAG_SLOTS,
};

export const SHOTGUN_UPGRADE_RECIPE: UpgradeRecipeDef = {
  id: 'unlock_shotgun',
  label: '短管霰弹',
  materialItemId: 'battery',
  materialCount: 1,
  cashFallbackCost: 320,
};

export const SAFEBOX_UPGRADE_RECIPE: UpgradeRecipeDef = {
  id: 'safebox_expand_2',
  label: '保险扩格',
  materialItemId: 'radio',
  materialCount: 1,
  cashFallbackCost: 540,
  targetSafeboxSlots: UPGRADED_SAFEBOX_SLOTS,
};

export const STASH_UPGRADE_RECIPE: UpgradeRecipeDef = {
  id: 'stash_expand_24',
  label: '仓库扩容',
  materialItemId: 'wrench',
  materialCount: 1,
  cashFallbackCost: 420,
  targetStashCapacity: UPGRADED_STASH_CAPACITY,
};

/**
 * 6-stage rolling short goals (strictly <= 12 CJK chars each).
 * Session surfaces up to 2 active incomplete goals at once.
 */
export const ROLLING_GOALS: readonly GoalDef[] = [
  {
    id: 'bring_wrench',
    summary: '大巴旁带回1把扳手',
    requiredItemId: 'wrench',
    requiredCount: 1,
    rewardCash: 180,
  },
  {
    id: 'bring_gold',
    summary: '带出任意1件金物',
    requiredRarity: 'gold',
    requiredCount: 1,
    rewardCash: 280,
  },
  {
    id: 'kill_captain',
    summary: '击败货巷保安队长',
    requiredBossKind: 'captain_goose',
    requiredCount: 1,
    rewardCash: 420,
  },
  {
    id: 'unlock_freight_vault',
    summary: '南港开启钥匙金库',
    requiredVaultMapId: 'freight_yard',
    requiredCount: 1,
    rewardCash: 540,
  },
  {
    id: 'kill_bandit',
    summary: '击败荒漠匪首',
    requiredBossKind: 'desert_bandit',
    requiredCount: 1,
    rewardCash: 680,
  },
  {
    id: 'kill_sniper',
    summary: '击败雪岭猎手',
    requiredBossKind: 'snow_sniper',
    requiredCount: 1,
    rewardCash: 850,
  },
];

export const PRIMARY_GOAL_DEF: GoalDef = ROLLING_GOALS[0];
export const SECONDARY_GOAL_DEF: GoalDef = ROLLING_GOALS[1];

export function getGoalDef(id: GoalId): GoalDef {
  for (let i = 0; i < ROLLING_GOALS.length; i += 1) {
    if (ROLLING_GOALS[i].id === id) {
      return ROLLING_GOALS[i];
    }
  }
  return ROLLING_GOALS[0];
}

/**
 * Black-Market Merchant catalog.
 * HARD ECONOMIC INVARIANT: every item offer has `price > sellValue * quantity` (zero arbitrage!).
 */
export const MERCHANT_CATALOG: readonly MerchantOfferDef[] = [
  { id: 'buy_armor_1', label: '轻甲', category: 'gear', price: 160, itemId: 'armor_1', armorTier: 1, quantity: 1 },
  { id: 'buy_armor_2', label: '战甲', category: 'gear', price: 340, itemId: 'armor_2', armorTier: 2, quantity: 1 },
  { id: 'buy_armor_3', label: '重甲', category: 'gear', price: 580, itemId: 'armor_3', armorTier: 3, quantity: 1 },
  { id: 'buy_grenade_pack', label: '手雷×2', category: 'supply', price: 120, itemId: 'grenade', quantity: 2 },
  { id: 'buy_medkit', label: '急救箱', category: 'supply', price: 160, itemId: 'medkit', quantity: 1 },
  { id: 'buy_office_key', label: '门卡', category: 'supply', price: 180, itemId: 'office_key', quantity: 1 },
  { id: 'buy_port_key', label: '港钥', category: 'supply', price: 240, itemId: 'port_key', quantity: 1 },
  { id: 'buy_smg', label: '冲锋枪', category: 'weapon', price: 560, weaponId: 'smg' },
  { id: 'buy_dmr', label: '精步枪', category: 'weapon', price: 780, weaponId: 'dmr' },
  { id: 'buy_optic', label: '瞄具', category: 'mod', price: 260, modId: 'optic' },
  { id: 'buy_ext_mag', label: '扩匣', category: 'mod', price: 280, modId: 'ext_mag' },
  { id: 'buy_silencer', label: '消音', category: 'mod', price: 300, modId: 'silencer' },
];

/**
 * Determines whether an item should display the 6x6px amber anti-miss-sell micro-badge
 * in loot boxes, raid bag, and hideout stash.
 */
export function isItemWanted(
  itemId: ItemKind,
  bagUpgraded: boolean,
  goalClaimed: boolean,
  shotgunUnlocked = true,
  goal2Claimed = true,
  safeboxUpgraded = true,
  stashUpgraded = true
): boolean {
  if (!bagUpgraded && itemId === BAG_UPGRADE_RECIPE.materialItemId) {
    return true;
  }
  if (!goalClaimed && itemId === PRIMARY_GOAL_DEF.requiredItemId) {
    return true;
  }
  if (!shotgunUnlocked && itemId === SHOTGUN_UPGRADE_RECIPE.materialItemId) {
    return true;
  }
  if (!safeboxUpgraded && itemId === SAFEBOX_UPGRADE_RECIPE.materialItemId) {
    return true;
  }
  if (!stashUpgraded && itemId === STASH_UPGRADE_RECIPE.materialItemId) {
    return true;
  }
  const def = getItemDef(itemId);
  if (!goal2Claimed && def.rarity === 'gold' && !def.isKey && !def.armorTier) {
    return true;
  }
  if (def.isKey) {
    return true;
  }
  return false;
}

/**
 * 8-slot Gold Trophy & Boss Collection Wall (strictly <= 4 CJK chars each).
 */
export const TROPHY_CATALOG: readonly TrophyDef[] = [
  { id: 'gold_egg', kind: 'loot', label: '金鹅蛋', itemId: 'gold_egg' },
  { id: 'gpu_card', kind: 'loot', label: '旧矿卡', itemId: 'gpu_card' },
  { id: 'office_key', kind: 'loot', label: '门卡', itemId: 'office_key' },
  { id: 'port_key', kind: 'loot', label: '港钥', itemId: 'port_key' },
  { id: 'captain_goose', kind: 'boss', label: '保安队长', bossKind: 'captain_goose' },
  { id: 'harbor_juggernaut', kind: 'boss', label: '港务铁甲', bossKind: 'harbor_juggernaut' },
  { id: 'desert_bandit', kind: 'boss', label: '荒漠匪首', bossKind: 'desert_bandit' },
  { id: 'snow_sniper', kind: 'boss', label: '雪岭猎手', bossKind: 'snow_sniper' },
];

export function isFeatherUnlocked(
  feather: FeatherColorId,
  collectedTrophies: readonly TrophyId[],
  defeatedBosses: readonly BossKind[]
): boolean {
  if (feather === 'gold_plume') {
    return collectedTrophies.indexOf('gold_egg') !== -1 || defeatedBosses.length >= 2;
  }
  return true;
}

export function isHelmetUnlocked(
  helmet: HelmetStyleId,
  defeatedBosses: readonly BossKind[]
): boolean {
  if (helmet === 'boss_crown') {
    return (
      defeatedBosses.indexOf('captain_goose') !== -1 ||
      defeatedBosses.indexOf('harbor_juggernaut') !== -1
    );
  }
  if (helmet === 'nvg') {
    return (
      defeatedBosses.indexOf('desert_bandit') !== -1 ||
      defeatedBosses.indexOf('snow_sniper') !== -1
    );
  }
  return true;
}
