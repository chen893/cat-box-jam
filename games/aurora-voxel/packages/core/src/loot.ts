import type { SeededRng } from './prng.ts';
import {
  WEAPON_IDS,
  type ChapterId,
  type CoreRelicKind,
  type DifficultyId,
  type GearItem,
  type LootRarity,
  type PlayerLoadout,
  type RouteBiasKind,
  type ValuableKind,
  type VaultState,
  type WeaponId,
} from './types.ts';

export const RARITY_ORDER: readonly LootRarity[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
];

export interface RarityMeta {
  id: LootRarity;
  label: string;
  shortLabel: string;
  colorHex: string;
  colorInt: number;
  powerMult: number;
  valueMult: number;
}

export const RARITY_META: Record<LootRarity, RarityMeta> = {
  common: {
    id: 'common',
    label: '凡品',
    shortLabel: '白',
    colorHex: '#cfd8e8',
    colorInt: 0xcfd8e8,
    powerMult: 1.0,
    valueMult: 1.0,
  },
  uncommon: {
    id: 'uncommon',
    label: '精良',
    shortLabel: '绿',
    colorHex: '#3df5b0',
    colorInt: 0x3df5b0,
    powerMult: 1.24,
    valueMult: 1.7,
  },
  rare: {
    id: 'rare',
    label: '稀有',
    shortLabel: '蓝',
    colorHex: '#4dc8ff',
    colorInt: 0x4dc8ff,
    powerMult: 1.54,
    valueMult: 3.1,
  },
  epic: {
    id: 'epic',
    label: '史诗',
    shortLabel: '紫',
    colorHex: '#c278ff',
    colorInt: 0xc278ff,
    powerMult: 1.92,
    valueMult: 6.0,
  },
  legendary: {
    id: 'legendary',
    label: '传世',
    shortLabel: '金',
    colorHex: '#ffd866',
    colorInt: 0xffd866,
    powerMult: 2.42,
    valueMult: 12.5,
  },
};

export const SAFEBOX_UPGRADE_COSTS: readonly number[] = [380, 950];

export interface DifficultyInfo {
  id: DifficultyId;
  label: string;
  multLabel: string;
  rewardMult: number;
  recommendedPower: number;
  dropSummary: string;
  affixSummary: string;
}

export const DIFFICULTY_INFO: Record<DifficultyId, DifficultyInfo> = {
  standard: {
    id: 'standard',
    label: '外围勘探',
    multLabel: '1.0×',
    rewardMult: 1.0,
    recommendedPower: 280,
    dropSummary: '稳出绿/蓝 · 深岛出史诗紫装',
    affixSummary: '标准敌群 · 适合发育摸金',
  },
  hardcore: {
    id: 'hardcore',
    label: '高危深潜',
    multLabel: '1.5×',
    rewardMult: 1.5,
    recommendedPower: 420,
    dropSummary: '高爆蓝/紫 · 首领稳出紫装',
    affixSummary: '星尘×1.5 · 精英护卫增援',
  },
  abyss: {
    id: 'abyss',
    label: '绝命金库',
    multLabel: '2.2×',
    rewardMult: 2.2,
    recommendedPower: 580,
    dropSummary: '高爆史诗紫胚 · 3紫合1铸金装',
    affixSummary: '星尘×2.2 · 狂暴弹幕+双倍护卫',
  },
};

export interface WeaponGearMeta {
  name: string;
  baseValue: number;
  statHint: string;
  rangeLabel: string;
  rateLabel: string;
  roleDesc: string;
  epicTrait: string;
  legendaryTrait: string;
}

export const WEAPON_GEAR_META: Record<WeaponId, WeaponGearMeta> = {
  pistol: {
    name: '星火双铳',
    baseValue: 36,
    statHint: '连射高机动',
    rangeLabel: '中距 14m',
    rateLabel: '极快 · 移速+8%',
    roleDesc: '每4发强化穿透弹，走射拉扯灵活',
    epicTrait: '每第4发强化弹挂3.5s星火印记（易伤+25% · 减速35%）',
    legendaryTrait: '冲斩穿过星火印记目标引爆3.4m定向破崖爆冲',
  },
  shotgun: {
    name: '裂穹散弹',
    baseValue: 44,
    statHint: '破崖重击',
    rangeLabel: '近距 10m',
    rateLabel: '中速 · 强击退',
    roleDesc: '5~7发扇形重轰，专克近身群敌踹崖',
    epicTrait: '单轮命中≥3发弹片将敌人震成重锤保龄撞翻后排',
    legendaryTrait: '碎障或近距命中≥4发弹片追加6.5m宽幅破崖气浪',
  },
  railgun: {
    name: '棱镜磁轨',
    baseValue: 52,
    statHint: '穿透激光',
    rangeLabel: '远距 18.5m',
    rateLabel: '狙击 · 4连穿透',
    roleDesc: '直线贯通多敌，清桥面与阵型利器',
    epicTrait: '激光贯穿陶罐与矮墙阻挡，并自动引爆沿途火盆',
    legendaryTrait: '命中折镜或石柱触发1.35×折线反射并留2.2s电弧带',
  },
  chakram: {
    name: '回月轮刃',
    baseValue: 46,
    statHint: '折返旋刃',
    rangeLabel: '中距 11.5m',
    rateLabel: '双程穿透 · 接刃减CD',
    roleDesc: '去程切割后追踪实时走位弧线回旋，接刃缩减冷却',
    epicTrait: '回程轮刃张开3.2m旋风引力场，聚拢沿途敌群',
    legendaryTrait: '对3.6m内回程轮刃挥冲斩触发「满月拍击」1.8×暴射',
  },
  mortar: {
    name: '封釉迫击炮',
    baseValue: 50,
    statHint: '跨障重轰',
    rangeLabel: '跨障 14.5m',
    rateLabel: '高抛曲射 · 破崖爆破',
    roleDesc: '高抛越过矮墙石柱精准轰炸，强外推震崖并点爆火盆',
    epicTrait: '主弹落点留2.5s减速40%熔釉火池并点燃3.6m内火盆',
    legendaryTrait: '主弹爆裂呈120°分裂3枚次级破崖跳弹连环轰炸',
  },
  tether: {
    name: '牵星索炮',
    baseValue: 48,
    statHint: '锚定电索',
    rangeLabel: '中远 14m',
    rateLabel: '持续电脉 · 走位拖拽',
    roleDesc: '磁能星锚锁定首敌或石柱，脉冲电击并随走位横向拽崖',
    epicTrait: '双锚点≤10m拉出高压电弧绊网，麻痹减速穿行敌军',
    legendaryTrait: '持索挥出冲斩触发「切线超载」断索电爆狂甩出岛',
  },
};

export const CORE_RELIC_META: Record<
  CoreRelicKind,
  { name: string; baseValue: number; statHint: string }
> = {
  aegis: { name: '星穹护心镜', baseValue: 40, statHint: '气血 + 护盾' },
  thruster: { name: '浮窑推进器', baseValue: 40, statHint: '移速 + 冲刺' },
  prism: { name: '超载棱镜核', baseValue: 44, statHint: '伤害 + 手雷CD' },
};

export function describeCoreStats(coreKind: CoreRelicKind, rarity: LootRarity): string {
  const m = RARITY_META[rarity].powerMult;
  if (coreKind === 'aegis') {
    return `血+${Math.round(24 * m)} 盾+${Math.round(14 * m)}`;
  }
  if (coreKind === 'thruster') {
    return `速+${Math.round(7 * m)}% 冲CD-${Math.round(((0.1 * m) / 1.02) * 100)}%`;
  }
  return `伤+${Math.round(11 * m)}% 雷CD-${Math.round(((0.45 * m) / 3.8) * 100)}%`;
}

export interface LoadoutPreviewStats {
  maxHp: number;
  startShield: number;
  damageMult: number;
  moveSpeedMult: number;
  dashCharges: number;
}

export function computeLoadoutPreviewStats(vault: VaultState): LoadoutPreviewStats {
  const loadout = resolvePlayerLoadout(vault);
  const coreKind = loadout.core?.coreKind ?? null;
  const coreMult = loadout.core ? RARITY_META[loadout.core.rarity].powerMult : 0;
  const maxHp = 100 + vault.meta.hpLevel * 20 + (coreKind === 'aegis' ? Math.round(24 * coreMult) : 0);
  const startShield = coreKind === 'aegis' ? Math.round(14 * coreMult) : 0;
  const attackMetaMult = 1 + (vault.meta.attackLevel ?? 0) * 0.06;
  const damageMult = (coreKind === 'prism' ? 1 + 0.11 * coreMult : 1.0) * attackMetaMult;
  const moveSpeedMult = coreKind === 'thruster' ? 1 + 0.07 * coreMult : 1.0;
  const dashCharges = vault.meta.dashLevel >= 1 ? 2 : 1;
  return { maxHp, startShield, damageMult, moveSpeedMult, dashCharges };
}

export const VALUABLE_META: Record<
  ValuableKind,
  { name: string; minRarity: LootRarity; baseValue: number; firstBonus: number; lore: string }
> = {
  shard: { name: '曜石窑片', minRarity: 'uncommon', baseValue: 26, firstBonus: 35, lore: '浮窑崩落时残留的星釉碎片' },
  astrolabe: { name: '青瓷星盘', minRarity: 'rare', baseValue: 34, firstBonus: 60, lore: '刻有航道星轨的古青瓷浑天盘' },
  kiln_heart: { name: '极光窑心', minRarity: 'epic', baseValue: 42, firstBonus: 110, lore: '封存极光炉火的史诗结晶核心' },
  celestial_seal: { name: '传世天穹玺', minRarity: 'legendary', baseValue: 50, firstBonus: 200, lore: '星穹古国传世玉玺，撤离最高悬赏' },
};

export function allocateVaultItemUid(vault: VaultState, prefix = 'v'): string {
  const seq = Math.max(1, Math.floor(vault.nextItemSeq || 1));
  vault.nextItemSeq = seq + 1;
  return `${prefix}_${seq}`;
}

export function formatRaidDropUid(runId: number, dropSeq: number): string {
  return `r${runId}_d${dropSeq}`;
}

function resolveGearUid(uidOrVault: string | VaultState, prefix: string): string {
  if (typeof uidOrVault === 'string') return uidOrVault;
  return allocateVaultItemUid(uidOrVault, prefix);
}

export function getNextRarity(rarity: LootRarity): LootRarity | null {
  const idx = RARITY_ORDER.indexOf(rarity);
  if (idx < 0 || idx >= RARITY_ORDER.length - 1) return null;
  return RARITY_ORDER[idx + 1]!;
}

export function getRarityRank(rarity: LootRarity): number {
  return RARITY_ORDER.indexOf(rarity);
}

export function makeWeaponGear(
  weaponId: WeaponId,
  rarity: LootRarity,
  uidOrVault: string | VaultState,
): GearItem {
  const meta = WEAPON_GEAR_META[weaponId];
  const r = RARITY_META[rarity];
  return {
    uid: resolveGearUid(uidOrVault, 'v'),
    category: 'weapon',
    weaponId,
    rarity,
    name: meta.name,
    value: Math.round(meta.baseValue * r.valueMult),
    power: Math.round(100 * r.powerMult),
  };
}

export function makeCoreGear(
  coreKind: CoreRelicKind,
  rarity: LootRarity,
  uidOrVault: string | VaultState,
): GearItem {
  const meta = CORE_RELIC_META[coreKind];
  const r = RARITY_META[rarity];
  return {
    uid: resolveGearUid(uidOrVault, 'v'),
    category: 'core',
    coreKind,
    rarity,
    name: meta.name,
    value: Math.round(meta.baseValue * r.valueMult),
    power: Math.round(85 * r.powerMult),
  };
}

export function makeValuableGear(
  kind: ValuableKind,
  rarity: LootRarity,
  uidOrVault: string | VaultState,
): GearItem {
  const meta = VALUABLE_META[kind];
  const r = RARITY_META[rarity];
  return {
    uid: resolveGearUid(uidOrVault, 'v'),
    category: 'valuable',
    valuableKind: kind,
    rarity,
    name: meta.name,
    value: Math.round(meta.baseValue * r.valueMult),
    power: 0,
  };
}

/** Merge key for 3-to-1 permanent rarity upgrade (same weapon/core + same rarity) */
export function getMergeKey(item: GearItem): string | null {
  if (item.category === 'valuable') return null;
  if (item.rarity === 'legendary') return null;
  if (item.category === 'weapon' && item.weaponId) return `w:${item.weaponId}:${item.rarity}`;
  if (item.category === 'core' && item.coreKind) return `c:${item.coreKind}:${item.rarity}`;
  return null;
}

/**
 * Roll rarity by Island danger level (1..4), source (mob/crate/boss), difficulty, chapter (1..5), and depthTier.
 * HARD ECONOMY GUARDRAIL: Direct drops are strictly capped at `epic` (0% `legendary`).
 * `legendary` gear can ONLY be forged via 3-to-1 merge of 3 identical `epic` items!
 */
export function rollLootRarity(
  rng: SeededRng,
  stageIndex: number,
  source: 'enemy' | 'crate' | 'boss',
  difficulty: DifficultyId,
  chapter: ChapterId = 1,
  depthTier = 1,
): LootRarity {
  const diffBoost = difficulty === 'abyss' ? 0.16 : difficulty === 'hardcore' ? 0.08 : 0;
  const chapterBoost = Math.max(0, chapter - 1) * 0.045;
  const depthBoost = Math.max(0, depthTier - 1) * 0.09;
  const r = Math.min(0.9999, rng.next() + diffBoost + chapterBoost + depthBoost);

  if (source === 'boss') {
    if (r > 0.36) return 'epic';
    return 'rare';
  }

  if (source === 'crate') {
    if (stageIndex >= 4) {
      if (r > 0.42) return 'epic';
      return 'rare';
    }
    if (stageIndex === 3) {
      if (r > 0.6) return 'epic';
      if (r > 0.16) return 'rare';
      return 'uncommon';
    }
    if (stageIndex === 2) {
      if (r > 0.86) return 'epic';
      if (r > 0.44) return 'rare';
      if (r > 0.1) return 'uncommon';
      return 'common';
    }
    // Island 1 crate: clean Common/Uncommon starter loot with Rare/Epic upside in higher chapters/depths
    if (r > 0.96) return 'epic';
    if (r > 0.86) return 'rare';
    if (r > 0.32) return 'uncommon';
    return 'common';
  }

  // Regular / Elite enemy drops
  if (stageIndex >= 4) {
    if (r > 0.62) return 'epic';
    if (r > 0.24) return 'rare';
    return 'uncommon';
  }
  if (stageIndex === 3) {
    if (r > 0.74) return 'epic';
    if (r > 0.34) return 'rare';
    return 'uncommon';
  }
  if (stageIndex === 2) {
    if (r > 0.9) return 'epic';
    if (r > 0.56) return 'rare';
    if (r > 0.2) return 'uncommon';
    return 'common';
  }
  if (r > 0.9) return 'rare';
  if (r > 0.48) return 'uncommon';
  return 'common';
}

export interface RollLootOptions {
  uid: string;
  trackedWeaponId?: WeaponId | null;
  chapter?: ChapterId;
  depthTier?: number;
  isElite?: boolean;
  routeBias?: RouteBiasKind | null;
}

function pickWeightedWeapon(rng: SeededRng, tracked: WeaponId | null, strongTrack = false): WeaponId {
  const weapons = WEAPON_IDS;
  if (tracked && weapons.indexOf(tracked) >= 0) {
    const trackedWeight = strongTrack ? 7.2 : 4.8;
    let totalW = 0;
    const weights: number[] = [];
    for (let i = 0; i < weapons.length; i++) {
      const weight = weapons[i] === tracked ? trackedWeight : 1.0;
      weights.push(weight);
      totalW += weight;
    }
    let pick = rng.next() * totalW;
    for (let i = 0; i < weapons.length; i++) {
      pick -= weights[i]!;
      if (pick <= 0) return weapons[i]!;
    }
    return tracked;
  }
  return weapons[Math.floor(rng.next() * weapons.length) % weapons.length]!;
}

function resolveValuableKindForRarity(rng: SeededRng, rarity: LootRarity, depthTier: number): ValuableKind {
  if (rarity === 'epic') {
    return depthTier >= 2 && rng.next() < 0.35 ? 'celestial_seal' : 'kiln_heart';
  }
  return rarity === 'rare' ? 'astrolabe' : 'shard';
}

export function rollLootItem(
  rng: SeededRng,
  stageIndex: number,
  source: 'enemy' | 'crate' | 'boss',
  difficulty: DifficultyId,
  options: RollLootOptions,
): GearItem {
  const chapter = options.chapter ?? 1;
  const depthTier = options.depthTier ?? 1;
  const routeBias = options.routeBias ?? null;
  const eliteDepthOffset = (options.isElite && depthTier >= 2 ? 1 : 0) + (routeBias === 'side_vault' ? 1 : 0);
  const effectiveStage = routeBias === 'side_vault' ? Math.max(3, stageIndex + 1) : stageIndex;
  let rarity = rollLootRarity(rng, effectiveStage, source, difficulty, chapter, depthTier + eliteDepthOffset);
  if (routeBias === 'side_vault' && (rarity === 'common' || rarity === 'uncommon')) {
    rarity = 'rare';
  }
  if (routeBias === 'weapon' && source === 'crate' && stageIndex >= 2 && rarity === 'common') {
    rarity = 'uncommon';
  }

  const tracked = options.trackedWeaponId ?? null;
  const cores: CoreRelicKind[] = ['aegis', 'thruster', 'prism'];

  // Left Armory Route: Crate is 100% Weapon (with elevated trackedWeaponId weight!); Enemy strongly favors Weapons
  if (routeBias === 'weapon') {
    if (source === 'crate') {
      return makeWeaponGear(pickWeightedWeapon(rng, tracked, true), rarity, options.uid);
    }
    const rW = rng.next();
    if (rW < 0.72) {
      return makeWeaponGear(pickWeightedWeapon(rng, tracked, true), rarity, options.uid);
    }
    if (rW < 0.88) {
      const c = cores[Math.floor(rng.next() * cores.length) % cores.length]!;
      return makeCoreGear(c, rarity, options.uid);
    }
    return makeValuableGear(resolveValuableKindForRarity(rng, rarity, depthTier), rarity, options.uid);
  }

  // Right Treasure Kiln Route: Crate is 100% Antique or Core Relic; Enemy strongly favors Antiques & Cores
  if (routeBias === 'treasure') {
    if (source === 'crate') {
      if (rng.next() < 0.64) {
        return makeValuableGear(resolveValuableKindForRarity(rng, rarity, depthTier), rarity, options.uid);
      }
      const c = cores[Math.floor(rng.next() * cores.length) % cores.length]!;
      return makeCoreGear(c, rarity, options.uid);
    }
    const rT = rng.next();
    if (rT < 0.58) {
      return makeValuableGear(resolveValuableKindForRarity(rng, rarity, depthTier), rarity, options.uid);
    }
    if (rT < 0.86) {
      const c = cores[Math.floor(rng.next() * cores.length) % cores.length]!;
      return makeCoreGear(c, rarity, options.uid);
    }
    return makeWeaponGear(pickWeightedWeapon(rng, tracked, false), rarity, options.uid);
  }

  // Side Vault Grand Reliquary Chest: high-value Antique (50%), Weapon (32%), or Core Relic (18%), Rare/Epic (0% Legendary)
  if (routeBias === 'side_vault') {
    const rS = rng.next();
    if (rS < 0.5) {
      return makeValuableGear(resolveValuableKindForRarity(rng, rarity, depthTier), rarity, options.uid);
    }
    if (rS < 0.82) {
      return makeWeaponGear(pickWeightedWeapon(rng, tracked, true), rarity, options.uid);
    }
    const c = cores[Math.floor(rng.next() * cores.length) % cores.length]!;
    return makeCoreGear(c, rarity, options.uid);
  }

  const rollType = rng.next();
  const valuableThreshold = depthTier >= 2 && (source === 'boss' || options.isElite) ? 0.44 : 0.36;

  // Balanced default pool: Extraction valuables (~36-44%), weapons (~42%), core relics (~22%)
  if (rollType < valuableThreshold) {
    return makeValuableGear(resolveValuableKindForRarity(rng, rarity, depthTier), rarity, options.uid);
  }
  if (rollType < Math.min(0.84, valuableThreshold + 0.42)) {
    return makeWeaponGear(pickWeightedWeapon(rng, tracked, false), rarity, options.uid);
  }
  const c = cores[Math.floor(rng.next() * cores.length) % cores.length]!;
  return makeCoreGear(c, rarity, options.uid);
}

/** Starter vault for brand-new players: 1 Safe-Box slot (1->2->3 progression!), Uncommon Pistol + Common Shotgun + Common Core + 120 Stardust */
export function createStarterVault(): VaultState {
  const starterPistol = makeWeaponGear('pistol', 'uncommon', 'v_1');
  const starterShotgun = makeWeaponGear('shotgun', 'common', 'v_2');
  const starterCore = makeCoreGear('aegis', 'common', 'v_3');
  return {
    version: 2,
    nextItemSeq: 4,
    nextRunSeq: 1,
    stardustBank: 120,
    safeBoxSlots: 1,
    items: [starterPistol, starterShotgun, starterCore],
    equippedPrimaryUid: starterPistol.uid,
    equippedSecondaryUid: starterShotgun.uid,
    equippedCoreUid: starterCore.uid,
    trackedWeaponId: null,
    unlockedChapter: 1,
    selectedChapter: 1,
    clearedChapters: [],
    committedRunIds: [],
    consumedAdKeys: [],
    meta: { dashLevel: 0, reviveLevel: 0, hpLevel: 0, attackLevel: 0, fortuneLevel: 0 },
    runs: 0,
    extractions: 0,
    totalLootValue: 0,
    discoveredValuables: [],
  };
}

export function resolvePlayerLoadout(vault: VaultState): PlayerLoadout {
  const byId = new Map(vault.items.map((it) => [it.uid, it]));
  let primary = vault.equippedPrimaryUid ? byId.get(vault.equippedPrimaryUid) ?? null : null;
  if (!primary || primary.category !== 'weapon') {
    primary = vault.items.find((it) => it.category === 'weapon') ?? makeWeaponGear('pistol', 'common', 'fallback_pistol');
  }
  let secondary =
    vault.equippedSecondaryUid && vault.equippedSecondaryUid !== primary.uid
      ? byId.get(vault.equippedSecondaryUid) ?? null
      : null;
  if (secondary && secondary.category !== 'weapon') secondary = null;
  let core = vault.equippedCoreUid ? byId.get(vault.equippedCoreUid) ?? null : null;
  if (core && core.category !== 'core') core = null;

  return {
    primary,
    secondary,
    core,
    safeBoxSlots: Math.max(1, Math.min(3, vault.safeBoxSlots)),
    trackedWeaponId: vault.trackedWeaponId ?? null,
    meta: {
      dashLevel: vault.meta.dashLevel ?? 0,
      reviveLevel: vault.meta.reviveLevel ?? 0,
      hpLevel: vault.meta.hpLevel ?? 0,
      attackLevel: vault.meta.attackLevel ?? 0,
      fortuneLevel: vault.meta.fortuneLevel ?? 0,
    },
  };
}

export function getLoadoutPowerScore(loadout: PlayerLoadout): number {
  const p = loadout.primary.power;
  const s = loadout.secondary ? loadout.secondary.power : 0;
  const c = loadout.core ? loadout.core.power : 0;
  const m =
    loadout.meta.hpLevel * 18 +
    loadout.meta.dashLevel * 40 +
    loadout.meta.reviveLevel * 45 +
    (loadout.meta.attackLevel ?? 0) * 24 +
    (loadout.meta.fortuneLevel ?? 0) * 10;
  return p + s + c + m;
}

/** One-tap Equip Best: picks highest-power Primary weapon, distinct-type highest Secondary weapon, and best Core! */
export function equipBestInVault(vault: VaultState): boolean {
  const prevP = vault.equippedPrimaryUid;
  const prevS = vault.equippedSecondaryUid;
  const prevC = vault.equippedCoreUid;

  const weapons = vault.items
    .filter((i) => i.category === 'weapon')
    .sort((a, b) => b.power - a.power || getRarityRank(b.rarity) - getRarityRank(a.rarity));
  const cores = vault.items
    .filter((i) => i.category === 'core')
    .sort((a, b) => b.power - a.power || getRarityRank(b.rarity) - getRarityRank(a.rarity));

  if (weapons.length > 0) {
    vault.equippedPrimaryUid = weapons[0]!.uid;
    const distinctSec = weapons.find((w) => w.uid !== weapons[0]!.uid && w.weaponId !== weapons[0]!.weaponId);
    const anySec = weapons.find((w) => w.uid !== weapons[0]!.uid);
    vault.equippedSecondaryUid = (distinctSec ?? anySec)?.uid ?? null;
  }
  if (cores.length > 0) {
    vault.equippedCoreUid = cores[0]!.uid;
  }
  sortVaultItems(vault);
  return vault.equippedPrimaryUid !== prevP || vault.equippedSecondaryUid !== prevS || vault.equippedCoreUid !== prevC;
}

/** Record newly extracted/collected antiques in the permanent Antique Codex & grant first-discovery bonus! */
export function recordDiscoveredValuables(
  vault: VaultState,
  items: readonly GearItem[],
): { newlyDiscovered: ValuableKind[]; bonusStardust: number } {
  if (!Array.isArray(vault.discoveredValuables)) vault.discoveredValuables = [];
  const newlyDiscovered: ValuableKind[] = [];
  let bonusStardust = 0;
  for (const it of items) {
    if (it.category !== 'valuable' || !it.valuableKind) continue;
    if (!vault.discoveredValuables.includes(it.valuableKind)) {
      vault.discoveredValuables.push(it.valuableKind);
      newlyDiscovered.push(it.valuableKind);
      bonusStardust += VALUABLE_META[it.valuableKind].firstBonus;
    }
  }
  vault.stardustBank += bonusStardust;
  return { newlyDiscovered, bonusStardust };
}

/** Count how many 3-to-1 merges are currently available in the vault */
export function countMergeableGroups(vault: VaultState): number {
  const counts = new Map<string, number>();
  for (const item of vault.items) {
    const key = getMergeKey(item);
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let groups = 0;
  for (const cnt of counts.values()) {
    groups += Math.floor(cnt / 3);
  }
  return groups;
}

/** Perform ONE or ALL available 3-to-1 merges, keeping equipped slots upgraded automatically! */
export function mergeAllInVault(vault: VaultState): {
  mergedCount: number;
  created: GearItem[];
} {
  let mergedCount = 0;
  const created: GearItem[] = [];

  // Loop because merging 3 commons into 1 uncommon might unlock an uncommon->rare cascade!
  for (let pass = 0; pass < 8; pass++) {
    const groups = new Map<string, GearItem[]>();
    for (const item of vault.items) {
      const key = getMergeKey(item);
      if (!key) continue;
      const list = groups.get(key) ?? [];
      list.push(item);
      groups.set(key, list);
    }

    let didMergeThisPass = false;
    for (const [, list] of groups) {
      while (list.length >= 3) {
        const consumed = list.splice(0, 3);
        const sample = consumed[0]!;
        const nextRarity = getNextRarity(sample.rarity);
        if (!nextRarity) break;

        const consumedIds = new Set(consumed.map((c) => c.uid));
        vault.items = vault.items.filter((it) => !consumedIds.has(it.uid));

        const upgradedUid = allocateVaultItemUid(vault, 'v');
        const upgraded =
          sample.category === 'weapon' && sample.weaponId
            ? makeWeaponGear(sample.weaponId, nextRarity, upgradedUid)
            : makeCoreGear(sample.coreKind ?? 'aegis', nextRarity, upgradedUid);
        vault.items.push(upgraded);
        created.push(upgraded);
        mergedCount++;
        didMergeThisPass = true;

        // If any of the 3 consumed items was equipped, auto-equip the newly forged higher-tier item!
        if (vault.equippedPrimaryUid && consumedIds.has(vault.equippedPrimaryUid)) {
          vault.equippedPrimaryUid = upgraded.uid;
        } else if (vault.equippedSecondaryUid && consumedIds.has(vault.equippedSecondaryUid)) {
          vault.equippedSecondaryUid = upgraded.uid;
        }
        if (vault.equippedCoreUid && consumedIds.has(vault.equippedCoreUid)) {
          vault.equippedCoreUid = upgraded.uid;
        }
      }
    }
    if (!didMergeThisPass) break;
  }

  // Sort vault cleanly: equipped first, then rarity desc, then category
  sortVaultItems(vault);
  return { mergedCount, created };
}

export function sellAllValuablesInVault(vault: VaultState): { soldCount: number; stardustEarned: number } {
  let soldCount = 0;
  let rawSum = 0;
  const kept: GearItem[] = [];
  for (const item of vault.items) {
    if (item.category === 'valuable') {
      soldCount++;
      rawSum += item.value;
    } else {
      kept.push(item);
    }
  }
  const fortuneMult = 1 + (vault.meta.fortuneLevel ?? 0) * 0.1;
  const stardustEarned = Math.round(rawSum * fortuneMult);
  vault.items = kept;
  vault.stardustBank += stardustEarned;
  return { soldCount, stardustEarned };
}

export function sortVaultItems(vault: VaultState): void {
  const eqRank = (uid: string): number =>
    uid === vault.equippedPrimaryUid
      ? 0
      : uid === vault.equippedSecondaryUid
        ? 1
        : uid === vault.equippedCoreUid
          ? 2
          : 3;
  const catRank = (c: GearItem['category']): number => (c === 'weapon' ? 0 : c === 'core' ? 1 : 2);
  vault.items.sort((a, b) => {
    const er = eqRank(a.uid) - eqRank(b.uid);
    if (er !== 0) return er;
    const rr = getRarityRank(b.rarity) - getRarityRank(a.rarity);
    if (rr !== 0) return rr;
    const cr = catRank(a.category) - catRank(b.category);
    if (cr !== 0) return cr;
    return b.value - a.value;
  });
}

/** Sort & partition raided loot: highest-value items auto-protected inside Safe Box! */
export function rebalanceSafeBox(
  safeBox: GearItem[],
  backpack: GearItem[],
  safeBoxSlots: number,
  pinnedUids?: ReadonlySet<string>,
): { safeBox: GearItem[]; backpack: GearItem[] } {
  const all = [...safeBox, ...backpack];
  all.sort((a, b) => {
    const pa = pinnedUids?.has(a.uid) ? 1 : 0;
    const pb = pinnedUids?.has(b.uid) ? 1 : 0;
    if (pa !== pb) return pb - pa;
    const rr = getRarityRank(b.rarity) - getRarityRank(a.rarity);
    if (rr !== 0) return rr;
    return b.value - a.value;
  });
  return {
    safeBox: all.slice(0, safeBoxSlots),
    backpack: all.slice(safeBoxSlots),
  };
}
