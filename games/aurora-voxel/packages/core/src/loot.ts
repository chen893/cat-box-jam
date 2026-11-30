import type { SeededRng } from './prng.ts';
import type {
  CoreRelicKind,
  DifficultyId,
  GearItem,
  LootRarity,
  PlayerLoadout,
  ValuableKind,
  VaultState,
  WeaponId,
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
  weaponTier: 1 | 2 | 3;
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
    weaponTier: 1,
  },
  uncommon: {
    id: 'uncommon',
    label: '精良',
    shortLabel: '绿',
    colorHex: '#3df5b0',
    colorInt: 0x3df5b0,
    powerMult: 1.24,
    valueMult: 1.7,
    weaponTier: 1,
  },
  rare: {
    id: 'rare',
    label: '稀有',
    shortLabel: '蓝',
    colorHex: '#4dc8ff',
    colorInt: 0x4dc8ff,
    powerMult: 1.54,
    valueMult: 3.1,
    weaponTier: 2,
  },
  epic: {
    id: 'epic',
    label: '史诗',
    shortLabel: '紫',
    colorHex: '#c278ff',
    colorInt: 0xc278ff,
    powerMult: 1.92,
    valueMult: 6.0,
    weaponTier: 3,
  },
  legendary: {
    id: 'legendary',
    label: '传世',
    shortLabel: '金',
    colorHex: '#ffd866',
    colorInt: 0xffd866,
    powerMult: 2.42,
    valueMult: 12.5,
    weaponTier: 3,
  },
};

export const WEAPON_GEAR_META: Record<
  WeaponId,
  { name: string; baseValue: number; statHint: string }
> = {
  pistol: { name: '星火双铳', baseValue: 45, statHint: '连射高机动' },
  shotgun: { name: '裂穹散弹', baseValue: 55, statHint: '破崖重击' },
  railgun: { name: '棱镜磁轨', baseValue: 62, statHint: '穿透激光' },
};

export const CORE_RELIC_META: Record<
  CoreRelicKind,
  { name: string; baseValue: number; statHint: string }
> = {
  aegis: { name: '星穹护心镜', baseValue: 50, statHint: '气血 + 护盾' },
  thruster: { name: '浮窑推进器', baseValue: 50, statHint: '移速 + 冲刺' },
  prism: { name: '超载棱镜核', baseValue: 54, statHint: '伤害 + 手雷CD' },
};

export const VALUABLE_META: Record<
  ValuableKind,
  { name: string; minRarity: LootRarity; baseValue: number }
> = {
  shard: { name: '曜石窑片', minRarity: 'uncommon', baseValue: 38 },
  astrolabe: { name: '青瓷星盘', minRarity: 'rare', baseValue: 48 },
  kiln_heart: { name: '极光窑心', minRarity: 'epic', baseValue: 58 },
  celestial_seal: { name: '传世天穹玺', minRarity: 'legendary', baseValue: 68 },
};

let uidSeq = 1;
export function createGearUid(prefix = 'g'): string {
  uidSeq = (uidSeq + 1) % 999999;
  return `${prefix}_${Date.now().toString(36)}_${uidSeq.toString(36)}`;
}

export function getNextRarity(rarity: LootRarity): LootRarity | null {
  const idx = RARITY_ORDER.indexOf(rarity);
  if (idx < 0 || idx >= RARITY_ORDER.length - 1) return null;
  return RARITY_ORDER[idx + 1]!;
}

export function getRarityRank(rarity: LootRarity): number {
  return RARITY_ORDER.indexOf(rarity);
}

export function makeWeaponGear(weaponId: WeaponId, rarity: LootRarity, uid?: string): GearItem {
  const meta = WEAPON_GEAR_META[weaponId];
  const r = RARITY_META[rarity];
  return {
    uid: uid ?? createGearUid('wpn'),
    category: 'weapon',
    weaponId,
    rarity,
    name: meta.name,
    value: Math.round(meta.baseValue * r.valueMult),
    power: Math.round(100 * r.powerMult),
  };
}

export function makeCoreGear(coreKind: CoreRelicKind, rarity: LootRarity, uid?: string): GearItem {
  const meta = CORE_RELIC_META[coreKind];
  const r = RARITY_META[rarity];
  return {
    uid: uid ?? createGearUid('core'),
    category: 'core',
    coreKind,
    rarity,
    name: meta.name,
    value: Math.round(meta.baseValue * r.valueMult),
    power: Math.round(85 * r.powerMult),
  };
}

export function makeValuableGear(kind: ValuableKind, rarity: LootRarity, uid?: string): GearItem {
  const meta = VALUABLE_META[kind];
  const r = RARITY_META[rarity];
  return {
    uid: uid ?? createGearUid('val'),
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

/** Roll rarity by Island danger level (1..4), source (mob/crate/boss), and difficulty */
export function rollLootRarity(
  rng: SeededRng,
  stageIndex: number,
  source: 'enemy' | 'crate' | 'boss',
  difficulty: DifficultyId,
): LootRarity {
  const diffBoost = difficulty === 'abyss' ? 0.14 : difficulty === 'hardcore' ? 0.07 : 0;
  const r = Math.min(0.9999, rng.next() + diffBoost);

  if (source === 'boss') {
    if (r > 0.56) return 'legendary';
    if (r > 0.14) return 'epic';
    return 'rare';
  }

  if (source === 'crate') {
    if (stageIndex >= 4) {
      if (r > 0.62) return 'legendary';
      if (r > 0.18) return 'epic';
      return 'rare';
    }
    if (stageIndex === 3) {
      if (r > 0.84) return 'legendary';
      if (r > 0.42) return 'epic';
      return 'rare';
    }
    if (stageIndex === 2) {
      if (r > 0.82) return 'epic';
      if (r > 0.34) return 'rare';
      return 'uncommon';
    }
    // Island 1 crate: juicy green/blue starter loot!
    if (r > 0.72) return 'rare';
    if (r > 0.2) return 'uncommon';
    return 'common';
  }

  // Regular / Elite enemy drops
  if (stageIndex >= 4) {
    if (r > 0.84) return 'legendary';
    if (r > 0.48) return 'epic';
    if (r > 0.16) return 'rare';
    return 'uncommon';
  }
  if (stageIndex === 3) {
    if (r > 0.92) return 'legendary';
    if (r > 0.65) return 'epic';
    if (r > 0.28) return 'rare';
    return 'uncommon';
  }
  if (stageIndex === 2) {
    if (r > 0.88) return 'epic';
    if (r > 0.48) return 'rare';
    if (r > 0.16) return 'uncommon';
    return 'common';
  }
  if (r > 0.85) return 'rare';
  if (r > 0.42) return 'uncommon';
  return 'common';
}

export function rollLootItem(
  rng: SeededRng,
  stageIndex: number,
  source: 'enemy' | 'crate' | 'boss',
  difficulty: DifficultyId,
): GearItem {
  const rarity = rollLootRarity(rng, stageIndex, source, difficulty);
  const rollType = rng.next();

  // High-value extraction valuables (~36% of drops), weapons (~42%), core relics (~22%)
  if (rollType < 0.36) {
    const valKind: ValuableKind =
      rarity === 'legendary'
        ? 'celestial_seal'
        : rarity === 'epic'
          ? 'kiln_heart'
          : rarity === 'rare'
            ? 'astrolabe'
            : 'shard';
    return makeValuableGear(valKind, rarity);
  }
  if (rollType < 0.78) {
    const weapons: WeaponId[] = ['pistol', 'shotgun', 'railgun'];
    const w = weapons[Math.floor(rng.next() * weapons.length) % weapons.length]!;
    return makeWeaponGear(w, rarity);
  }
  const cores: CoreRelicKind[] = ['aegis', 'thruster', 'prism'];
  const c = cores[Math.floor(rng.next() * cores.length) % cores.length]!;
  return makeCoreGear(c, rarity);
}

/** Starter vault for brand-new players: 1 equipped Uncommon Pistol + 1 Common Shotgun + 120 Stardust */
export function createStarterVault(): VaultState {
  const starterPistol = makeWeaponGear('pistol', 'uncommon', 'starter_pistol_1');
  const starterShotgun = makeWeaponGear('shotgun', 'common', 'starter_shotgun_1');
  const starterCore = makeCoreGear('aegis', 'common', 'starter_core_1');
  return {
    stardustBank: 120,
    safeBoxSlots: 2,
    items: [starterPistol, starterShotgun, starterCore],
    equippedPrimaryUid: starterPistol.uid,
    equippedSecondaryUid: starterShotgun.uid,
    equippedCoreUid: starterCore.uid,
    meta: { dashLevel: 0, reviveLevel: 0, hpLevel: 0 },
    runs: 0,
    extractions: 0,
    totalLootValue: 0,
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
    safeBoxSlots: Math.max(2, Math.min(3, vault.safeBoxSlots)),
    meta: { ...vault.meta },
  };
}

export function getLoadoutPowerScore(loadout: PlayerLoadout): number {
  const p = loadout.primary.power;
  const s = loadout.secondary ? loadout.secondary.power : 0;
  const c = loadout.core ? loadout.core.power : 0;
  const m = loadout.meta.hpLevel * 20 + loadout.meta.dashLevel * 45 + loadout.meta.reviveLevel * 50;
  return p + s + c + m;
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

        const upgraded =
          sample.category === 'weapon' && sample.weaponId
            ? makeWeaponGear(sample.weaponId, nextRarity)
            : makeCoreGear(sample.coreKind ?? 'aegis', nextRarity);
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
  let stardustEarned = 0;
  const kept: GearItem[] = [];
  for (const item of vault.items) {
    if (item.category === 'valuable') {
      soldCount++;
      stardustEarned += item.value;
    } else {
      kept.push(item);
    }
  }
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
