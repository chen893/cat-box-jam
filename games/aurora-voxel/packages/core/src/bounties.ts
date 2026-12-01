import {
  CORE_RELIC_META,
  createEmptyBountyStats,
  getRarityRank,
  makeCoreGear,
  makeWeaponGear,
  RARITY_META,
  sortVaultItems,
  WEAPON_GEAR_META,
} from './loot.ts';
import {
  WEAPON_IDS,
  type CoreRelicKind,
  type GearItem,
  type LootRarity,
  type VaultState,
  type WeaponId,
} from './types.ts';

export type BountyRewardGearSpec =
  | { category: 'weapon'; rarity: LootRarity }
  | { category: 'core'; coreKind: CoreRelicKind; rarity: LootRarity };

export interface BountyStepDef {
  id: string;
  stepNumber: number;
  title: string;
  target: number;
  rewardStardust: number;
  rewardGear: BountyRewardGearSpec | null;
  evaluateProgress: (vault: Readonly<VaultState>) => number;
}

export interface BountyStatusView {
  stepIndex: number;
  stepNumber: number;
  totalSteps: number;
  id: string;
  title: string;
  progressCurrent: number;
  progressTarget: number;
  rewardStardust: number;
  rewardGearPreview: string | null;
  canClaim: boolean;
  allCompleted: boolean;
}

export interface ClaimBountyOutcome {
  claimedStepNumber: number;
  title: string;
  stardustEarned: number;
  grantedItem: GearItem | null;
  nextBounty: BountyStatusView;
}

function getTotalWorkshopLevels(vault: Readonly<VaultState>): number {
  const m = vault.meta;
  return (
    (m.hpLevel || 0) +
    (m.attackLevel || 0) +
    (m.dashLevel || 0) +
    (m.reviveLevel || 0) +
    (m.fortuneLevel || 0)
  );
}

function getBestWeaponRarityRank(vault: Readonly<VaultState>): number {
  let best = 0;
  for (let i = 0; i < vault.items.length; i++) {
    const it = vault.items[i]!;
    if (it.category !== 'weapon') continue;
    const r = getRarityRank(it.rarity);
    if (r > best) best = r;
  }
  return best;
}

function countDistinctLegendaryWeapons(vault: Readonly<VaultState>): number {
  const seen: WeaponId[] = [];
  for (let i = 0; i < vault.items.length; i++) {
    const it = vault.items[i]!;
    if (it.category === 'weapon' && it.rarity === 'legendary' && it.weaponId) {
      if (seen.indexOf(it.weaponId) < 0) {
        seen.push(it.weaponId);
      }
    }
  }
  return seen.length;
}

function hasClearedChapter(vault: Readonly<VaultState>, ch: number): number {
  return vault.clearedChapters.indexOf(ch) >= 0 ? 1 : 0;
}

export const TOTAL_BOUNTY_STEPS = 20;

export const BOUNTY_CHAIN: readonly BountyStepDef[] = [
  {
    id: 'bounty_01',
    stepNumber: 1,
    title: '完成1次安全撤离',
    target: 1,
    rewardStardust: 60,
    rewardGear: null,
    evaluateProgress: (v) => v.extractions,
  },
  {
    id: 'bounty_02',
    stepNumber: 2,
    title: '完成1次三合一升阶',
    target: 1,
    rewardStardust: 70,
    rewardGear: { category: 'weapon', rarity: 'uncommon' },
    evaluateProgress: (v) =>
      Math.max(
        v.bountyStats ? v.bountyStats.mergesCompleted : 0,
        getBestWeaponRarityRank(v) >= getRarityRank('rare') ? 1 : 0,
      ),
  },
  {
    id: 'bounty_03',
    stepNumber: 3,
    title: '累计击败25名敌军',
    target: 25,
    rewardStardust: 80,
    rewardGear: null,
    evaluateProgress: (v) =>
      Math.max(v.bountyStats ? v.bountyStats.totalKills : 0, v.extractions >= 2 ? 25 : 0),
  },
  {
    id: 'bounty_04',
    stepNumber: 4,
    title: '星穹工坊强化达2级',
    target: 2,
    rewardStardust: 80,
    rewardGear: { category: 'core', coreKind: 'aegis', rarity: 'uncommon' },
    evaluateProgress: (v) => getTotalWorkshopLevels(v),
  },
  {
    id: 'bounty_05',
    stepNumber: 5,
    title: '讨伐①章赤铜守窑像',
    target: 1,
    rewardStardust: 100,
    rewardGear: { category: 'weapon', rarity: 'uncommon' },
    evaluateProgress: (v) => hasClearedChapter(v, 1),
  },
  {
    id: 'bounty_06',
    stepNumber: 6,
    title: '收录2件星穹古董',
    target: 2,
    rewardStardust: 90,
    rewardGear: null,
    evaluateProgress: (v) => v.discoveredValuables.length,
  },
  {
    id: 'bounty_07',
    stepNumber: 7,
    title: '开启1次侧翼秘宝金匣',
    target: 1,
    rewardStardust: 100,
    rewardGear: { category: 'weapon', rarity: 'uncommon' },
    evaluateProgress: (v) =>
      Math.max(
        v.bountyStats ? v.bountyStats.sideVaultsOpened : 0,
        Math.floor(v.discoveredValuables.length / 3),
      ),
  },
  {
    id: 'bounty_08',
    stepNumber: 8,
    title: '讨伐②章双腹陶蟾',
    target: 1,
    rewardStardust: 110,
    rewardGear: { category: 'core', coreKind: 'thruster', rarity: 'rare' },
    evaluateProgress: (v) => hasClearedChapter(v, 2),
  },
  {
    id: 'bounty_09',
    stepNumber: 9,
    title: '随身保险箱扩至2格',
    target: 2,
    rewardStardust: 110,
    rewardGear: null,
    evaluateProgress: (v) => v.safeBoxSlots,
  },
  {
    id: 'bounty_10',
    stepNumber: 10,
    title: '持有1把史诗紫武',
    target: 1,
    rewardStardust: 120,
    rewardGear: { category: 'weapon', rarity: 'uncommon' },
    evaluateProgress: (v) => (getBestWeaponRarityRank(v) >= getRarityRank('epic') ? 1 : 0),
  },
  {
    id: 'bounty_11',
    stepNumber: 11,
    title: '讨伐③章悬帆星鳐',
    target: 1,
    rewardStardust: 130,
    rewardGear: { category: 'weapon', rarity: 'rare' },
    evaluateProgress: (v) => hasClearedChapter(v, 3),
  },
  {
    id: 'bounty_12',
    stepNumber: 12,
    title: '觉醒1次合体超武',
    target: 1,
    rewardStardust: 130,
    rewardGear: null,
    evaluateProgress: (v) =>
      Math.max(
        v.bountyStats ? v.bountyStats.synergiesAwakened : 0,
        Math.floor(v.extractions / 6),
      ),
  },
  {
    id: 'bounty_13',
    stepNumber: 13,
    title: '展台点亮6件古董',
    target: 6,
    rewardStardust: 140,
    rewardGear: { category: 'weapon', rarity: 'rare' },
    evaluateProgress: (v) => v.discoveredValuables.length,
  },
  {
    id: 'bounty_14',
    stepNumber: 14,
    title: '讨伐④章折镜圣鹤',
    target: 1,
    rewardStardust: 150,
    rewardGear: { category: 'weapon', rarity: 'rare' },
    evaluateProgress: (v) => hasClearedChapter(v, 4),
  },
  {
    id: 'bounty_15',
    stepNumber: 15,
    title: '红门D2+深潜撤离1次',
    target: 1,
    rewardStardust: 160,
    rewardGear: { category: 'core', coreKind: 'prism', rarity: 'rare' },
    evaluateProgress: (v) => (v.bountyStats ? v.bountyStats.depth2Extractions : 0),
  },
  {
    id: 'bounty_16',
    stepNumber: 16,
    title: '讨伐⑤章天衡窑主',
    target: 1,
    rewardStardust: 180,
    rewardGear: { category: 'weapon', rarity: 'rare' },
    evaluateProgress: (v) => hasClearedChapter(v, 5),
  },
  {
    id: 'bounty_17',
    stepNumber: 17,
    title: '铸造第1把传世金武',
    target: 1,
    rewardStardust: 190,
    rewardGear: { category: 'weapon', rarity: 'uncommon' },
    evaluateProgress: (v) => countDistinctLegendaryWeapons(v),
  },
  {
    id: 'bounty_18',
    stepNumber: 18,
    title: '展台点亮12件古董',
    target: 12,
    rewardStardust: 200,
    rewardGear: { category: 'weapon', rarity: 'uncommon' },
    evaluateProgress: (v) => v.discoveredValuables.length,
  },
  {
    id: 'bounty_19',
    stepNumber: 19,
    title: '保险箱3格且工坊14级',
    target: 17,
    rewardStardust: 220,
    rewardGear: { category: 'core', coreKind: 'aegis', rarity: 'rare' },
    evaluateProgress: (v) =>
      Math.min(3, v.safeBoxSlots) + Math.min(14, getTotalWorkshopLevels(v)),
  },
  {
    id: 'bounty_20',
    stepNumber: 20,
    title: '全15古董与3把金武',
    target: 18,
    rewardStardust: 280,
    rewardGear: { category: 'weapon', rarity: 'epic' },
    evaluateProgress: (v) =>
      Math.min(15, v.discoveredValuables.length) + Math.min(3, countDistinctLegendaryWeapons(v)),
  },
];

function resolveBountyWeaponTarget(vault: Readonly<VaultState>): WeaponId {
  if (vault.trackedWeaponId && WEAPON_IDS.indexOf(vault.trackedWeaponId) >= 0) {
    return vault.trackedWeaponId;
  }
  for (let i = 0; i < WEAPON_IDS.length; i++) {
    const wid = WEAPON_IDS[i]!;
    let hasLeg = false;
    for (let j = 0; j < vault.items.length; j++) {
      const it = vault.items[j]!;
      if (it.category === 'weapon' && it.weaponId === wid && it.rarity === 'legendary') {
        hasLeg = true;
        break;
      }
    }
    if (!hasLeg) return wid;
  }
  return 'pistol';
}

export function describeBountyGearReward(
  spec: BountyRewardGearSpec | null,
  vault: Readonly<VaultState>,
): string | null {
  if (!spec) return null;
  const rShort = RARITY_META[spec.rarity].shortLabel;
  if (spec.category === 'weapon') {
    if (vault.trackedWeaponId) {
      return `${rShort}·${WEAPON_GEAR_META[vault.trackedWeaponId].name}`;
    }
    return `${rShort}阶主武`;
  }
  return `${rShort}·${CORE_RELIC_META[spec.coreKind].name}`;
}

export function evaluateBountyStatus(vault: Readonly<VaultState>): BountyStatusView {
  const rawStep = typeof vault.bountyStep === 'number' ? Math.floor(vault.bountyStep) : 0;
  const stepIndex = Math.max(0, Math.min(BOUNTY_CHAIN.length, rawStep));
  if (stepIndex >= BOUNTY_CHAIN.length) {
    return {
      stepIndex: BOUNTY_CHAIN.length,
      stepNumber: BOUNTY_CHAIN.length,
      totalSteps: BOUNTY_CHAIN.length,
      id: 'bounty_complete',
      title: '20阶星穹悬赏已圆满达成',
      progressCurrent: 20,
      progressTarget: 20,
      rewardStardust: 0,
      rewardGearPreview: null,
      canClaim: false,
      allCompleted: true,
    };
  }

  const def = BOUNTY_CHAIN[stepIndex]!;
  const rawProg = Math.max(0, Math.floor(def.evaluateProgress(vault)));
  const progressCurrent = Math.min(def.target, rawProg);
  const canClaim = rawProg >= def.target;
  return {
    stepIndex,
    stepNumber: def.stepNumber,
    totalSteps: BOUNTY_CHAIN.length,
    id: def.id,
    title: def.title,
    progressCurrent,
    progressTarget: def.target,
    rewardStardust: def.rewardStardust,
    rewardGearPreview: describeBountyGearReward(def.rewardGear, vault),
    canClaim,
    allCompleted: false,
  };
}

export function claimCurrentBountyInVault(vault: VaultState): ClaimBountyOutcome | null {
  if (!vault.bountyStats) {
    vault.bountyStats = createEmptyBountyStats();
  }
  const status = evaluateBountyStatus(vault);
  if (status.allCompleted || !status.canClaim) {
    return null;
  }
  const def = BOUNTY_CHAIN[status.stepIndex]!;
  vault.stardustBank += def.rewardStardust;

  let grantedItem: GearItem | null = null;
  if (def.rewardGear) {
    if (def.rewardGear.category === 'weapon') {
      const targetWeapon = resolveBountyWeaponTarget(vault);
      const minted = makeWeaponGear(targetWeapon, def.rewardGear.rarity, vault);
      vault.items.push(minted);
      grantedItem = { ...minted };
    } else {
      const minted = makeCoreGear(def.rewardGear.coreKind, def.rewardGear.rarity, vault);
      vault.items.push(minted);
      grantedItem = { ...minted };
    }
    sortVaultItems(vault);
  }

  vault.bountyStep = Math.min(BOUNTY_CHAIN.length, status.stepIndex + 1);
  return {
    claimedStepNumber: status.stepNumber,
    title: status.title,
    stardustEarned: def.rewardStardust,
    grantedItem,
    nextBounty: evaluateBountyStatus(vault),
  };
}
