import {
  allocateVaultItemUid,
  AuroraWorld,
  CHAPTER_IDS,
  claimCurrentBountyInVault,
  clampChapterId,
  computeLoadoutPreviewStats,
  CORE_RELIC_META,
  countMergeableGroups,
  createEmptyBountyStats,
  createStarterVault,
  DIFFICULTY_INFO,
  equipBestInVault,
  evaluateBountyStatus,
  getChapterInfo,
  getLoadoutPowerScore,
  makeWeaponGear,
  mergeAllInVault,
  RARITY_META,
  RARITY_ORDER,
  recordDiscoveredValuables,
  resolvePlayerLoadout,
  resolveValuableEmbryoRarity,
  SAFEBOX_UPGRADE_COSTS,
  SeededRng,
  sellAllValuablesInVault,
  sortVaultItems,
  TOTAL_BOUNTY_STEPS,
  VALUABLE_IDS,
  VALUABLE_META,
  WEAPON_GEAR_META,
  WEAPON_IDS,
  type BountyStats,
  type BountyStatusView,
  type ChapterId,
  type ChapterInfo,
  type ClaimBountyOutcome,
  type CoreRelicKind,
  type DifficultyId,
  type DifficultyInfo,
  type GearCategory,
  type GearItem,
  type LoadoutPreviewStats,
  type LootRarity,
  type MetaBonus,
  type PlayerLoadout,
  type RaidSettlement,
  type ValuableKind,
  type ValuableSourceKind,
  type VaultState,
  type WeaponId,
} from '@aurora-voxel/core';
import {
  VAULT_STORAGE_KEY,
  type RewardedAdAdapter,
  type RewardedAdPlacement,
  type RewardedAdRequest,
  type RewardedAdResult,
  type StorageAdapter,
} from './adapters.ts';
import {
  CODEX_ORDER,
  MAX_CHAPTER_COUNT,
  META_ITEMS,
  SUPPLY_CRATE_COST,
  type WorkshopIconKey,
} from './meta.ts';

const VALID_CATEGORIES: readonly GearCategory[] = ['weapon', 'core', 'valuable'];
const VALID_WEAPONS: readonly WeaponId[] = WEAPON_IDS;
const VALID_CORES: readonly CoreRelicKind[] = ['aegis', 'thruster', 'prism'];
const VALID_VALUABLES: readonly ValuableKind[] = VALUABLE_IDS;
const MAX_STORED_AD_KEYS = 96;
const MAX_STORED_COMMITTED_RUNS = 256;

export interface WorkshopItemView {
  key: keyof MetaBonus;
  name: string;
  iconKey: WorkshopIconKey;
  level: number;
  maxLevel: number;
  cost: number;
  maxed: boolean;
  canBuy: boolean;
  description: string;
}

export interface CodexItemView {
  kind: ValuableKind;
  name: string;
  chapter: ChapterId;
  sourceKind: ValuableSourceKind;
  sourceHint: string;
  embryoRarityLabel: string;
  rarity: LootRarity;
  unlocked: boolean;
  baseDisplayValue: number;
  firstBonus: number;
  lore: string;
  placeholderItem: GearItem;
}

export interface ChapterOptionView {
  id: ChapterId;
  shortTab: string;
  name: string;
  subtitle: string;
  hazardKind: ChapterInfo['hazardKind'];
  hazardLabel: string;
  bossId: ChapterInfo['bossId'];
  bossName: string;
  bossCounterHint: string;
  recommendedPower: number;
  rewardMult: number;
  multLabel: string;
  unlocked: boolean;
  isHighestUnlocked: boolean;
  cleared: boolean;
  selected: boolean;
  unlockHint: string;
}

export interface CampViewModel {
  stardustBank: number;
  powerScore: number;
  safeBoxSlots: number;
  safeBoxMaxSlots: number;
  safeBoxUpgradeCost: number | null;
  canUpgradeSafeBox: boolean;
  supplyCrateCost: number;
  canBuySupplyCrate: boolean;
  selectedDifficulty: DifficultyId;
  difficultyInfo: DifficultyInfo;
  underPowered: boolean;
  selectedChapter: ChapterId;
  selectedChapterInfo: ChapterInfo;
  chapters: readonly ChapterOptionView[];
  unlockedChapter: number;
  clearedChapters: readonly number[];
  trackedWeaponId: WeaponId | null;
  loadout: PlayerLoadout;
  previewStats: LoadoutPreviewStats;
  unequippedItems: readonly GearItem[];
  totalItemCount: number;
  mergeableGroups: number;
  valuableCount: number;
  valuableSellPreview: number;
  armoryAlertCount: number;
  workshopItems: readonly WorkshopItemView[];
  codexItems: readonly CodexItemView[];
  codexUnlockedCount: number;
  codexTotalCount: number;
  discoveredValuables: readonly ValuableKind[];
  bounty: BountyStatusView;
  nextMilestoneText: string;
  runs: number;
  extractions: number;
  readOnlyProtected: boolean;
  lastLoadError: string | null;
  lastSaveError: string | null;
  storageWarningText: string | null;
}

export type SessionCommand =
  | { type: 'select_difficulty'; difficulty: DifficultyId }
  | { type: 'select_chapter'; chapter: number }
  | { type: 'set_tracked_weapon'; weaponId: WeaponId | null }
  | { type: 'equip_item'; uid: string; slot?: 'primary' | 'secondary' | 'core' }
  | { type: 'equip_best' }
  | { type: 'upgrade_workshop'; key: keyof MetaBonus }
  | { type: 'upgrade_safebox' }
  | { type: 'merge_all' }
  | { type: 'sell_all_valuables' }
  | { type: 'buy_supply_crate' }
  | { type: 'claim_bounty' }
  | { type: 'start_raid'; seedOffset?: number }
  | { type: 'commit_raid_settlement'; runId: number; settlement: RaidSettlement }
  | { type: 'unlock_next_chapter'; clearedChapter: number };

export interface MergeAllOutcome {
  mergedCount: number;
  created: GearItem[];
  topCreated: GearItem | null;
  alreadyEquipped: boolean;
}

export interface SellValuablesOutcome {
  soldCount: number;
  stardustEarned: number;
}

export interface SupplyCrateOutcome {
  item: GearItem;
  prevPower: number;
  powerDelta: number;
}

export interface StartRaidOutcome {
  runId: number;
  seed: number;
  world: AuroraWorld;
}

export interface CommitSettlementOutcome {
  committed: boolean;
  duplicate: boolean;
  codexBonusStardust: number;
  newlyDiscovered: ValuableKind[];
  forgeEmbryos: GearItem[];
  tutorialBonusItems: GearItem[];
}

export interface SessionCommandResult {
  ok: boolean;
  persisted: boolean;
  mergeOutcome?: MergeAllOutcome;
  sellOutcome?: SellValuablesOutcome;
  crateOutcome?: SupplyCrateOutcome;
  bountyOutcome?: ClaimBountyOutcome;
  raidOutcome?: StartRaidOutcome;
  settlementOutcome?: CommitSettlementOutcome;
}

export type RewardedAdRejectReason =
  | 'granted'
  | 'cancelled'
  | 'failed'
  | 'no_adapter'
  | 'in_flight'
  | 'stale_run'
  | 'duplicate_request'
  | 'already_consumed'
  | 'invalid_target_state';

export interface RewardedAdClaimOutcome {
  granted: boolean;
  reason: RewardedAdRejectReason;
  requestId?: string;
  cancelled?: boolean;
  error?: string;
}

export interface AuroraSessionOptions {
  storage: StorageAdapter;
  adAdapter?: RewardedAdAdapter;
  storageKey?: string;
}

function cloneGearItem(item: GearItem): GearItem {
  const copy: GearItem = {
    uid: item.uid,
    category: item.category,
    rarity: item.rarity,
    name: item.name,
    value: item.value,
    power: item.power,
  };
  if (item.weaponId) copy.weaponId = item.weaponId;
  if (item.coreKind) copy.coreKind = item.coreKind;
  if (item.valuableKind) copy.valuableKind = item.valuableKind;
  return copy;
}

export function cloneVaultState(v: VaultState): VaultState {
  const clampedSelected = Math.max(1, Math.min(v.unlockedChapter, v.selectedChapter ?? 1));
  return {
    version: 2,
    nextItemSeq: v.nextItemSeq,
    nextRunSeq: v.nextRunSeq,
    stardustBank: v.stardustBank,
    safeBoxSlots: v.safeBoxSlots,
    items: v.items.map(cloneGearItem),
    equippedPrimaryUid: v.equippedPrimaryUid,
    equippedSecondaryUid: v.equippedSecondaryUid,
    equippedCoreUid: v.equippedCoreUid,
    trackedWeaponId: v.trackedWeaponId,
    unlockedChapter: v.unlockedChapter,
    selectedChapter: clampedSelected,
    clearedChapters: [...v.clearedChapters],
    committedRunIds: [...v.committedRunIds],
    consumedAdKeys: [...v.consumedAdKeys],
    meta: {
      dashLevel: v.meta.dashLevel,
      reviveLevel: v.meta.reviveLevel,
      hpLevel: v.meta.hpLevel,
      attackLevel: v.meta.attackLevel ?? 0,
      fortuneLevel: v.meta.fortuneLevel ?? 0,
    },
    runs: v.runs,
    extractions: v.extractions,
    totalLootValue: v.totalLootValue,
    discoveredValuables: [...v.discoveredValuables],
    bountyStep: v.bountyStep ?? 0,
    bountyStats: {
      totalKills: v.bountyStats?.totalKills ?? 0,
      totalAbyssKills: v.bountyStats?.totalAbyssKills ?? 0,
      totalParries: v.bountyStats?.totalParries ?? 0,
      sideVaultsOpened: v.bountyStats?.sideVaultsOpened ?? 0,
      mergesCompleted: v.bountyStats?.mergesCompleted ?? 0,
      synergiesAwakened: v.bountyStats?.synergiesAwakened ?? 0,
      depth2Extractions: v.bountyStats?.depth2Extractions ?? 0,
      hardcoreExtractions: v.bountyStats?.hardcoreExtractions ?? 0,
    },
  };
}

function isFiniteNonNegInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && Math.floor(n) === n;
}

function parseStrictGearItem(raw: unknown): GearItem {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid GearItem entry');
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.uid !== 'string' || obj.uid.length === 0) {
    throw new Error('Invalid GearItem uid');
  }
  if (typeof obj.category !== 'string' || VALID_CATEGORIES.indexOf(obj.category as GearCategory) < 0) {
    throw new Error('Invalid GearItem category');
  }
  if (typeof obj.rarity !== 'string' || RARITY_ORDER.indexOf(obj.rarity as LootRarity) < 0) {
    throw new Error('Invalid GearItem rarity');
  }
  if (typeof obj.name !== 'string' || obj.name.length === 0) {
    throw new Error('Invalid GearItem name');
  }
  if (typeof obj.value !== 'number' || !Number.isFinite(obj.value) || obj.value < 0) {
    throw new Error('Invalid GearItem value');
  }
  if (typeof obj.power !== 'number' || !Number.isFinite(obj.power) || obj.power < 0) {
    throw new Error('Invalid GearItem power');
  }
  const category = obj.category as GearCategory;
  const out: GearItem = {
    uid: obj.uid,
    category,
    rarity: obj.rarity as LootRarity,
    name: obj.name,
    value: Math.round(obj.value),
    power: Math.round(obj.power),
  };
  if (category === 'weapon') {
    if (typeof obj.weaponId !== 'string' || VALID_WEAPONS.indexOf(obj.weaponId as WeaponId) < 0) {
      throw new Error('Invalid weapon GearItem weaponId');
    }
    out.weaponId = obj.weaponId as WeaponId;
  } else if (category === 'core') {
    if (typeof obj.coreKind !== 'string' || VALID_CORES.indexOf(obj.coreKind as CoreRelicKind) < 0) {
      throw new Error('Invalid core GearItem coreKind');
    }
    out.coreKind = obj.coreKind as CoreRelicKind;
  } else {
    if (typeof obj.valuableKind !== 'string' || VALID_VALUABLES.indexOf(obj.valuableKind as ValuableKind) < 0) {
      throw new Error('Invalid valuable GearItem valuableKind');
    }
    out.valuableKind = obj.valuableKind as ValuableKind;
  }
  return out;
}

/**
 * Strict v2 Vault parser (Zero legacy save migration by Pre-launch guardrail).
 * Throws an Error on any corrupt JSON or schema mismatch so AuroraSession engages read-only protection.
 */
export function parseStrictVaultV2(rawJson: string): VaultState {
  if (typeof rawJson !== 'string' || rawJson.trim().length === 0) {
    throw new Error('Empty vault payload');
  }
  const parsed: unknown = JSON.parse(rawJson);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Vault root must be an object');
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 2) {
    throw new Error(`Unsupported vault schema version: ${String(obj.version)}`);
  }
  if (!isFiniteNonNegInt(obj.nextItemSeq) || obj.nextItemSeq < 1) {
    throw new Error('Invalid nextItemSeq');
  }
  if (!isFiniteNonNegInt(obj.nextRunSeq) || obj.nextRunSeq < 1) {
    throw new Error('Invalid nextRunSeq');
  }
  if (!isFiniteNonNegInt(obj.stardustBank)) {
    throw new Error('Invalid stardustBank');
  }
  if (!isFiniteNonNegInt(obj.safeBoxSlots) || obj.safeBoxSlots < 1 || obj.safeBoxSlots > 3) {
    throw new Error('Invalid safeBoxSlots');
  }
  if (!Array.isArray(obj.items) || obj.items.length === 0) {
    throw new Error('Invalid items list');
  }
  const seenUids = new Set<string>();
  const items: GearItem[] = [];
  for (let i = 0; i < obj.items.length; i++) {
    const item = parseStrictGearItem(obj.items[i]);
    if (seenUids.has(item.uid)) {
      throw new Error(`Duplicate item uid in vault: ${item.uid}`);
    }
    seenUids.add(item.uid);
    items.push(item);
  }
  if (!obj.meta || typeof obj.meta !== 'object') {
    throw new Error('Invalid meta block');
  }
  const rawMeta = obj.meta as Record<string, unknown>;
  const meta: MetaBonus = {
    dashLevel: Math.min(2, Math.max(0, isFiniteNonNegInt(rawMeta.dashLevel) ? rawMeta.dashLevel : 0)),
    reviveLevel: Math.min(2, Math.max(0, isFiniteNonNegInt(rawMeta.reviveLevel) ? rawMeta.reviveLevel : 0)),
    hpLevel: Math.min(5, Math.max(0, isFiniteNonNegInt(rawMeta.hpLevel) ? rawMeta.hpLevel : 0)),
    attackLevel: Math.min(5, Math.max(0, isFiniteNonNegInt(rawMeta.attackLevel) ? rawMeta.attackLevel : 0)),
    fortuneLevel: Math.min(3, Math.max(0, isFiniteNonNegInt(rawMeta.fortuneLevel) ? rawMeta.fortuneLevel : 0)),
  };

  let trackedWeaponId: WeaponId | null = null;
  if (obj.trackedWeaponId !== null && obj.trackedWeaponId !== undefined) {
    if (typeof obj.trackedWeaponId !== 'string' || VALID_WEAPONS.indexOf(obj.trackedWeaponId as WeaponId) < 0) {
      throw new Error('Invalid trackedWeaponId');
    }
    trackedWeaponId = obj.trackedWeaponId as WeaponId;
  }

  if (!isFiniteNonNegInt(obj.unlockedChapter) || obj.unlockedChapter < 1 || obj.unlockedChapter > MAX_CHAPTER_COUNT) {
    throw new Error('Invalid unlockedChapter');
  }
  let selectedChapter = 1;
  if (obj.selectedChapter !== undefined) {
    if (!isFiniteNonNegInt(obj.selectedChapter) || obj.selectedChapter < 1 || obj.selectedChapter > MAX_CHAPTER_COUNT) {
      throw new Error('Invalid selectedChapter');
    }
    selectedChapter = Math.max(1, Math.min(obj.unlockedChapter, obj.selectedChapter));
  } else {
    selectedChapter = Math.max(1, Math.min(obj.unlockedChapter, 1));
  }
  if (!Array.isArray(obj.clearedChapters) || !Array.isArray(obj.committedRunIds) || !Array.isArray(obj.consumedAdKeys)) {
    throw new Error('Invalid ledger arrays');
  }
  if (!Array.isArray(obj.discoveredValuables)) {
    throw new Error('Invalid discoveredValuables');
  }

  const clearedChapters: number[] = [];
  for (let i = 0; i < obj.clearedChapters.length; i++) {
    const ch = obj.clearedChapters[i];
    if (isFiniteNonNegInt(ch) && ch >= 1 && ch <= MAX_CHAPTER_COUNT && clearedChapters.indexOf(ch) < 0) {
      clearedChapters.push(ch);
    }
  }
  const committedRunIds: number[] = [];
  for (let i = 0; i < obj.committedRunIds.length; i++) {
    const rId = obj.committedRunIds[i];
    if (isFiniteNonNegInt(rId) && rId >= 1 && committedRunIds.indexOf(rId) < 0) {
      committedRunIds.push(rId);
    }
  }
  const consumedAdKeys: string[] = [];
  for (let i = 0; i < obj.consumedAdKeys.length; i++) {
    const ak = obj.consumedAdKeys[i];
    if (typeof ak === 'string' && ak.length > 0 && consumedAdKeys.indexOf(ak) < 0) {
      consumedAdKeys.push(ak);
    }
  }
  const discoveredValuables: ValuableKind[] = [];
  for (let i = 0; i < obj.discoveredValuables.length; i++) {
    const vk = obj.discoveredValuables[i];
    if (typeof vk === 'string' && VALID_VALUABLES.indexOf(vk as ValuableKind) >= 0) {
      if (discoveredValuables.indexOf(vk as ValuableKind) < 0) {
        discoveredValuables.push(vk as ValuableKind);
      }
    }
  }

  let bountyStep = 0;
  if (obj.bountyStep !== undefined) {
    if (!isFiniteNonNegInt(obj.bountyStep) || obj.bountyStep > TOTAL_BOUNTY_STEPS) {
      throw new Error('Invalid bountyStep');
    }
    bountyStep = obj.bountyStep;
  }

  const bountyStats: BountyStats = createEmptyBountyStats();
  if (obj.bountyStats !== undefined) {
    if (!obj.bountyStats || typeof obj.bountyStats !== 'object' || Array.isArray(obj.bountyStats)) {
      throw new Error('Invalid bountyStats');
    }
    const rawBs = obj.bountyStats as Record<string, unknown>;
    const statKeys: Array<keyof BountyStats> = [
      'totalKills',
      'totalAbyssKills',
      'totalParries',
      'sideVaultsOpened',
      'mergesCompleted',
      'synergiesAwakened',
      'depth2Extractions',
      'hardcoreExtractions',
    ];
    for (let k = 0; k < statKeys.length; k++) {
      const key = statKeys[k]!;
      const val = rawBs[key];
      if (val !== undefined) {
        if (!isFiniteNonNegInt(val)) {
          throw new Error(`Invalid bountyStats.${key}`);
        }
        bountyStats[key] = val;
      }
    }
  }

  const vault: VaultState = {
    version: 2,
    nextItemSeq: obj.nextItemSeq,
    nextRunSeq: obj.nextRunSeq,
    stardustBank: obj.stardustBank,
    safeBoxSlots: obj.safeBoxSlots,
    items,
    equippedPrimaryUid: typeof obj.equippedPrimaryUid === 'string' ? obj.equippedPrimaryUid : null,
    equippedSecondaryUid: typeof obj.equippedSecondaryUid === 'string' ? obj.equippedSecondaryUid : null,
    equippedCoreUid: typeof obj.equippedCoreUid === 'string' ? obj.equippedCoreUid : null,
    trackedWeaponId,
    unlockedChapter: obj.unlockedChapter,
    selectedChapter,
    clearedChapters,
    committedRunIds,
    consumedAdKeys,
    meta,
    runs: isFiniteNonNegInt(obj.runs) ? obj.runs : 0,
    extractions: isFiniteNonNegInt(obj.extractions) ? obj.extractions : 0,
    totalLootValue: isFiniteNonNegInt(obj.totalLootValue) ? obj.totalLootValue : 0,
    discoveredValuables,
    bountyStep,
    bountyStats,
  };
  sortVaultItems(vault);
  return vault;
}

export function formatAdTargetKey(placement: RewardedAdPlacement, runId: number, targetId: string): string {
  return `${placement}:${runId}:${targetId}`;
}

export class AuroraSession {
  private readonly storage: StorageAdapter;
  private adAdapter: RewardedAdAdapter | null;
  private readonly storageKey: string;

  private vault: VaultState;
  private selectedDifficulty: DifficultyId = 'standard';
  private selectedChapter = 1;
  private activeRunId = 0;
  private activeWorld: AuroraWorld | null = null;

  private nextAdReqSeq = 0;
  private adInFlight = false;
  private readonly consumedAdTargets = new Set<string>();
  private readonly retiredRequestIds = new Set<string>();

  readOnlyProtected = false;
  lastLoadError: string | null = null;
  lastSaveError: string | null = null;

  constructor(options: AuroraSessionOptions) {
    this.storage = options.storage;
    this.adAdapter = options.adAdapter ?? null;
    this.storageKey = options.storageKey ?? VAULT_STORAGE_KEY;

    try {
      const raw = this.storage.getItem(this.storageKey);
      if (raw === null) {
        this.vault = createStarterVault();
        sortVaultItems(this.vault);
        this.readOnlyProtected = false;
        this.lastLoadError = null;
        this.persist();
      } else {
        this.vault = parseStrictVaultV2(raw);
        this.readOnlyProtected = false;
        this.lastLoadError = null;
      }
    } catch (err) {
      this.readOnlyProtected = true;
      this.lastLoadError = err instanceof Error ? err.message : String(err);
      this.vault = createStarterVault();
      sortVaultItems(this.vault);
    }

    this.selectedChapter = clampChapterId(
      Math.max(1, Math.min(this.vault.unlockedChapter, this.vault.selectedChapter || 1)),
    );
    this.vault.selectedChapter = this.selectedChapter;
    for (let i = 0; i < this.vault.consumedAdKeys.length; i++) {
      this.consumedAdTargets.add(this.vault.consumedAdKeys[i]!);
    }
  }

  setAdAdapter(adapter: RewardedAdAdapter | null): void {
    this.adAdapter = adapter;
  }

  getVault(): Readonly<VaultState> {
    return this.vault;
  }

  getSnapshot(): {
    vault: VaultState;
    selectedDifficulty: DifficultyId;
    selectedChapter: number;
    activeRunId: number;
    readOnlyProtected: boolean;
    lastLoadError: string | null;
    lastSaveError: string | null;
  } {
    return {
      vault: cloneVaultState(this.vault),
      selectedDifficulty: this.selectedDifficulty,
      selectedChapter: this.selectedChapter,
      activeRunId: this.activeRunId,
      readOnlyProtected: this.readOnlyProtected,
      lastLoadError: this.lastLoadError,
      lastSaveError: this.lastSaveError,
    };
  }

  getActiveRunId(): number {
    return this.activeRunId;
  }

  getActiveWorld(): AuroraWorld | null {
    return this.activeWorld;
  }

  getSelectedDifficulty(): DifficultyId {
    return this.selectedDifficulty;
  }

  getSelectedChapter(): number {
    return this.selectedChapter;
  }

  isAdInFlight(): boolean {
    return this.adInFlight;
  }

  isAdTargetConsumed(placement: RewardedAdPlacement, runId: number, targetId: string): boolean {
    if (this.consumedAdTargets.has(formatAdTargetKey(placement, runId, targetId))) {
      return true;
    }
    if (placement === 'double_chest_appraisal') {
      if (this.consumedAdTargets.has(formatAdTargetKey('double_chest_appraisal', runId, '__run_limit__'))) {
        return true;
      }
      if (this.activeWorld && this.activeWorld.runId === runId && this.activeWorld.doubleChestAppraisalUsed) {
        return true;
      }
    }
    return false;
  }

  canOfferRewardedAd(placement: RewardedAdPlacement, runId: number, targetId: string): boolean {
    if (this.adInFlight || runId <= 0 || runId !== this.activeRunId) return false;
    return !this.isAdTargetConsumed(placement, runId, targetId);
  }

  createPreviewWorld(seed = 20261129): AuroraWorld {
    const loadout = resolvePlayerLoadout(this.vault);
    return new AuroraWorld(
      seed,
      loadout.meta,
      this.selectedDifficulty,
      loadout.primary.weaponId ?? 'pistol',
      loadout,
      1,
      clampChapterId(this.selectedChapter),
    );
  }

  private persist(): boolean {
    if (this.readOnlyProtected) {
      return false;
    }
    try {
      const payload = JSON.stringify(this.vault);
      this.storage.setItem(this.storageKey, payload);
      this.lastSaveError = null;
      return true;
    } catch (err) {
      this.lastSaveError = err instanceof Error ? err.message : String(err);
      return false;
    }
  }

  dispatch(command: SessionCommand): SessionCommandResult {
    switch (command.type) {
      case 'select_difficulty': {
        this.selectedDifficulty = command.difficulty;
        return { ok: true, persisted: false };
      }

      case 'select_chapter': {
        const requested = Math.floor(command.chapter);
        if (
          !Number.isFinite(requested) ||
          requested < 1 ||
          requested > MAX_CHAPTER_COUNT ||
          requested > this.vault.unlockedChapter
        ) {
          return { ok: false, persisted: false };
        }
        const nextCh = clampChapterId(requested);
        if (this.selectedChapter === nextCh && this.vault.selectedChapter === nextCh) {
          return { ok: true, persisted: false };
        }
        this.selectedChapter = nextCh;
        this.vault.selectedChapter = nextCh;
        return { ok: true, persisted: this.persist() };
      }

      case 'set_tracked_weapon': {
        if (command.weaponId !== null && VALID_WEAPONS.indexOf(command.weaponId) < 0) {
          return { ok: false, persisted: false };
        }
        if (this.vault.trackedWeaponId === command.weaponId) {
          return { ok: true, persisted: false };
        }
        this.vault.trackedWeaponId = command.weaponId;
        return { ok: true, persisted: this.persist() };
      }

      case 'equip_item': {
        const item = this.vault.items.find((it) => it.uid === command.uid);
        if (!item || item.category === 'valuable') {
          return { ok: false, persisted: false };
        }
        if (item.category === 'core') {
          if (command.slot && command.slot !== 'core') {
            return { ok: false, persisted: false };
          }
          if (command.slot === 'core') {
            if (this.vault.equippedCoreUid === item.uid) {
              return { ok: true, persisted: false };
            }
            this.vault.equippedCoreUid = item.uid;
          } else {
            this.vault.equippedCoreUid = this.vault.equippedCoreUid === item.uid ? null : item.uid;
          }
        } else if (item.category === 'weapon') {
          if (command.slot === 'core') {
            return { ok: false, persisted: false };
          }
          if (command.slot === 'primary') {
            if (this.vault.equippedPrimaryUid === item.uid) {
              return { ok: true, persisted: false };
            }
            if (this.vault.equippedSecondaryUid === item.uid) {
              const prevPrimary = this.vault.equippedPrimaryUid;
              this.vault.equippedPrimaryUid = item.uid;
              this.vault.equippedSecondaryUid = prevPrimary;
            } else {
              const prevPrimary = this.vault.equippedPrimaryUid;
              this.vault.equippedPrimaryUid = item.uid;
              if (!this.vault.equippedSecondaryUid && prevPrimary) {
                this.vault.equippedSecondaryUid = prevPrimary;
              }
            }
          } else if (command.slot === 'secondary') {
            if (this.vault.equippedSecondaryUid === item.uid) {
              return { ok: true, persisted: false };
            }
            if (this.vault.equippedPrimaryUid === item.uid) {
              if (!this.vault.equippedSecondaryUid) {
                return { ok: false, persisted: false };
              }
              const prevSecondary = this.vault.equippedSecondaryUid;
              this.vault.equippedSecondaryUid = item.uid;
              this.vault.equippedPrimaryUid = prevSecondary;
            } else {
              this.vault.equippedSecondaryUid = item.uid;
            }
          } else {
            if (this.vault.equippedPrimaryUid === item.uid) {
              // Already primary: keep equipped
            } else if (this.vault.equippedSecondaryUid === item.uid) {
              const prevPrimary = this.vault.equippedPrimaryUid;
              this.vault.equippedPrimaryUid = item.uid;
              this.vault.equippedSecondaryUid = prevPrimary;
            } else {
              const curPrimary = this.vault.items.find((i) => i.uid === this.vault.equippedPrimaryUid);
              const curSecondary = this.vault.items.find((i) => i.uid === this.vault.equippedSecondaryUid);
              if (curPrimary && curPrimary.weaponId === item.weaponId) {
                this.vault.equippedPrimaryUid = item.uid;
              } else if (curSecondary && curSecondary.weaponId === item.weaponId) {
                this.vault.equippedSecondaryUid = this.vault.equippedPrimaryUid;
                this.vault.equippedPrimaryUid = item.uid;
              } else if (!this.vault.equippedSecondaryUid) {
                this.vault.equippedSecondaryUid = item.uid;
              } else {
                const prevPrimary = this.vault.equippedPrimaryUid;
                this.vault.equippedPrimaryUid = item.uid;
                this.vault.equippedSecondaryUid = prevPrimary;
              }
            }
          }
        }
        sortVaultItems(this.vault);
        return { ok: true, persisted: this.persist() };
      }

      case 'equip_best': {
        const changed = equipBestInVault(this.vault);
        if (!changed) return { ok: false, persisted: false };
        return { ok: true, persisted: this.persist() };
      }

      case 'upgrade_workshop': {
        const def = META_ITEMS.find((m) => m.key === command.key);
        if (!def) return { ok: false, persisted: false };
        const lvl = this.vault.meta[def.key] ?? 0;
        if (lvl >= def.maxLevel) return { ok: false, persisted: false };
        const cost = def.costs[lvl]!;
        if (this.vault.stardustBank < cost) return { ok: false, persisted: false };
        this.vault.stardustBank -= cost;
        this.vault.meta[def.key] = lvl + 1;
        return { ok: true, persisted: this.persist() };
      }

      case 'upgrade_safebox': {
        if (this.vault.safeBoxSlots >= 3) return { ok: false, persisted: false };
        const cost = SAFEBOX_UPGRADE_COSTS[this.vault.safeBoxSlots - 1] ?? 950;
        if (this.vault.stardustBank < cost) return { ok: false, persisted: false };
        this.vault.stardustBank -= cost;
        this.vault.safeBoxSlots += 1;
        return { ok: true, persisted: this.persist() };
      }

      case 'merge_all': {
        const res = mergeAllInVault(this.vault);
        if (res.mergedCount <= 0) {
          return {
            ok: false,
            persisted: false,
            mergeOutcome: { mergedCount: 0, created: [], topCreated: null, alreadyEquipped: false },
          };
        }
        const persisted = this.persist();
        const top = res.created[res.created.length - 1] ?? null;
        const alreadyEquipped = Boolean(
          top &&
            (top.uid === this.vault.equippedPrimaryUid ||
              top.uid === this.vault.equippedSecondaryUid ||
              top.uid === this.vault.equippedCoreUid),
        );
        return {
          ok: true,
          persisted,
          mergeOutcome: {
            mergedCount: res.mergedCount,
            created: res.created.map(cloneGearItem),
            topCreated: top ? cloneGearItem(top) : null,
            alreadyEquipped,
          },
        };
      }

      case 'sell_all_valuables': {
        const res = sellAllValuablesInVault(this.vault);
        if (res.soldCount <= 0) {
          return { ok: false, persisted: false, sellOutcome: { soldCount: 0, stardustEarned: 0 } };
        }
        return {
          ok: true,
          persisted: this.persist(),
          sellOutcome: res,
        };
      }

      case 'buy_supply_crate': {
        if (this.vault.stardustBank < SUPPLY_CRATE_COST) {
          return { ok: false, persisted: false };
        }
        const prevLoadout = resolvePlayerLoadout(this.vault);
        const prevPower = getLoadoutPowerScore(prevLoadout);
        this.vault.stardustBank -= SUPPLY_CRATE_COST;

        const crateUid = allocateVaultItemUid(this.vault, 'v');
        const rngSeed =
          (Math.imul(this.vault.nextItemSeq, 2654435761) ^
            Math.imul(this.vault.runs + 1, 2246822519) ^
            0x9e3779b9) >>>
          0;
        const rng = new SeededRng(rngSeed);

        const crateRoll = rng.next();
        const salvageRarity: LootRarity =
          crateRoll > 0.985 ? 'rare' : crateRoll > 0.85 ? 'uncommon' : 'common';
        const cores: readonly CoreRelicKind[] = ['aegis', 'thruster', 'prism'];
        let rolled: GearItem;
        if (rng.next() < 0.58) {
          const wpn = VALID_WEAPONS[Math.floor(rng.next() * VALID_WEAPONS.length) % VALID_WEAPONS.length]!;
          const rMeta = RARITY_META[salvageRarity];
          const wMeta = WEAPON_GEAR_META[wpn];
          rolled = {
            uid: crateUid,
            category: 'weapon',
            weaponId: wpn,
            rarity: salvageRarity,
            name: wMeta.name,
            value: Math.round(wMeta.baseValue * rMeta.valueMult),
            power: Math.round(100 * rMeta.powerMult),
          };
        } else {
          const core = cores[Math.floor(rng.next() * cores.length) % cores.length]!;
          const rMeta = RARITY_META[salvageRarity];
          const cMeta = CORE_RELIC_META[core];
          rolled = {
            uid: crateUid,
            category: 'core',
            coreKind: core,
            rarity: salvageRarity,
            name: cMeta.name,
            value: Math.round(cMeta.baseValue * rMeta.valueMult),
            power: Math.round(85 * rMeta.powerMult),
          };
        }

        this.vault.items.push(rolled);
        sortVaultItems(this.vault);
        const persisted = this.persist();

        const curLoadout = resolvePlayerLoadout(this.vault);
        const currentSlotPower =
          rolled.category === 'core'
            ? (curLoadout.core?.power ?? 0)
            : Math.min(curLoadout.primary.power, curLoadout.secondary?.power ?? 0);
        const powerDelta = rolled.power - currentSlotPower;

        return {
          ok: true,
          persisted,
          crateOutcome: {
            item: cloneGearItem(rolled),
            prevPower,
            powerDelta,
          },
        };
      }

      case 'start_raid': {
        const runId = Math.max(1, Math.floor(this.vault.nextRunSeq));
        this.vault.nextRunSeq = runId + 1;
        const persisted = this.persist();

        const offset = Math.floor(command.seedOffset ?? 0);
        const seed = ((20261129 + Math.imul(runId, 104729) + offset) >>> 0) || 20261129;
        const loadout = resolvePlayerLoadout(this.vault);
        const world = new AuroraWorld(
          seed,
          loadout.meta,
          this.selectedDifficulty,
          loadout.primary.weaponId ?? 'pistol',
          loadout,
          runId,
          clampChapterId(this.selectedChapter),
        );
        this.activeRunId = runId;
        this.activeWorld = world;
        return {
          ok: true,
          persisted,
          raidOutcome: { runId, seed, world },
        };
      }

      case 'commit_raid_settlement': {
        const out = this.commitRaidSettlement(command.runId, command.settlement);
        return {
          ok: out.committed,
          persisted: out.committed ? this.lastSaveError === null && !this.readOnlyProtected : false,
          settlementOutcome: out,
        };
      }

      case 'claim_bounty': {
        const claimed = claimCurrentBountyInVault(this.vault);
        if (!claimed) {
          return { ok: false, persisted: false };
        }
        const persisted = this.persist();
        return {
          ok: true,
          persisted,
          bountyOutcome: {
            claimedStepNumber: claimed.claimedStepNumber,
            title: claimed.title,
            stardustEarned: claimed.stardustEarned,
            grantedItem: claimed.grantedItem ? cloneGearItem(claimed.grantedItem) : null,
            nextBounty: claimed.nextBounty,
          },
        };
      }

      case 'unlock_next_chapter': {
        const ch = Math.max(1, Math.min(MAX_CHAPTER_COUNT, Math.floor(command.clearedChapter)));
        let changed = false;
        if (this.vault.clearedChapters.indexOf(ch) < 0) {
          this.vault.clearedChapters.push(ch);
          this.vault.clearedChapters.sort((a, b) => a - b);
          changed = true;
        }
        const nextUnlocked = Math.min(MAX_CHAPTER_COUNT, ch + 1);
        if (nextUnlocked > this.vault.unlockedChapter) {
          this.vault.unlockedChapter = nextUnlocked;
          changed = true;
        }
        return { ok: changed, persisted: changed ? this.persist() : false };
      }
    }
  }

  /**
   * Idempotent Raid Settlement Commit:
   * Guarantees the same `runId` can NEVER credit Stardust or Vault items more than once.
   */
  commitRaidSettlement(runId: number, settlement: RaidSettlement): CommitSettlementOutcome {
    const validRunId = Math.floor(runId);
    if (!Number.isFinite(validRunId) || validRunId < 1) {
      return {
        committed: false,
        duplicate: false,
        codexBonusStardust: 0,
        newlyDiscovered: [],
        forgeEmbryos: [],
        tutorialBonusItems: [],
      };
    }
    if (this.vault.committedRunIds.indexOf(validRunId) >= 0) {
      return {
        committed: false,
        duplicate: true,
        codexBonusStardust: 0,
        newlyDiscovered: [],
        forgeEmbryos: [],
        tutorialBonusItems: [],
      };
    }

    const prevExtractions = this.vault.extractions;
    this.vault.committedRunIds.push(validRunId);
    if (this.vault.committedRunIds.length > MAX_STORED_COMMITTED_RUNS) {
      this.vault.committedRunIds.splice(0, this.vault.committedRunIds.length - MAX_STORED_COMMITTED_RUNS);
    }

    this.vault.stardustBank += Math.max(0, Math.round(settlement.keptStardust));
    this.vault.runs += 1;
    if (settlement.extracted) {
      this.vault.extractions += 1;
    }
    this.vault.totalLootValue += Math.max(0, Math.round(settlement.keptValue));

    if (!this.vault.bountyStats) {
      this.vault.bountyStats = createEmptyBountyStats();
    }
    this.vault.bountyStats.totalKills += Math.max(0, Math.floor(settlement.kills ?? 0));
    this.vault.bountyStats.totalAbyssKills += Math.max(0, Math.floor(settlement.abyssKills ?? 0));
    this.vault.bountyStats.totalParries += Math.max(0, Math.floor(settlement.parries ?? 0));
    if (settlement.sideVaultOpened) {
      this.vault.bountyStats.sideVaultsOpened += 1;
    }
    this.vault.bountyStats.synergiesAwakened += Math.max(
      0,
      Math.floor(settlement.synergiesAwakened ?? 0),
    );
    if (settlement.extracted && (settlement.maxDepthTier ?? 1) >= 2) {
      this.vault.bountyStats.depth2Extractions += 1;
    }
    if (
      settlement.extracted &&
      (settlement.difficulty === 'hardcore' || settlement.difficulty === 'abyss')
    ) {
      this.vault.bountyStats.hardcoreExtractions += 1;
    }

    if (
      typeof settlement.clearedChapter === 'number' &&
      Number.isFinite(settlement.clearedChapter) &&
      settlement.clearedChapter >= 1 &&
      settlement.clearedChapter <= MAX_CHAPTER_COUNT
    ) {
      const ch = Math.floor(settlement.clearedChapter);
      if (this.vault.clearedChapters.indexOf(ch) < 0) {
        this.vault.clearedChapters.push(ch);
        this.vault.clearedChapters.sort((a, b) => a - b);
      }
      const nextUnlocked = Math.min(MAX_CHAPTER_COUNT, ch + 1);
      if (nextUnlocked > this.vault.unlockedChapter) {
        this.vault.unlockedChapter = nextUnlocked;
      }
    }

    const existingUids = new Set<string>(this.vault.items.map((it) => it.uid));
    for (let i = 0; i < settlement.keptItems.length; i++) {
      const kept = settlement.keptItems[i]!;
      if (existingUids.has(kept.uid)) continue;
      existingUids.add(kept.uid);
      this.vault.items.push(cloneGearItem(kept));
    }

    // First-Extraction Tutorial Merge Bonus: grant 2 Uncommon Pistols on very first successful extraction (1+2=3 -> Rare Blue!)
    const tutorialBonusItems: GearItem[] = [];
    if (prevExtractions === 0 && settlement.extracted) {
      for (let b = 0; b < 2; b++) {
        const bonusGear = makeWeaponGear('pistol', 'uncommon', this.vault);
        this.vault.items.push(bonusGear);
        tutorialBonusItems.push(cloneGearItem(bonusGear));
      }
    }

    const codexRes = recordDiscoveredValuables(this.vault, settlement.keptItems);
    sortVaultItems(this.vault);
    this.persist();

    return {
      committed: true,
      duplicate: false,
      codexBonusStardust: codexRes.bonusStardust,
      newlyDiscovered: codexRes.newlyDiscovered,
      forgeEmbryos: codexRes.forgeEmbryos.map(cloneGearItem),
      tutorialBonusItems,
    };
  }

  createAdRequest(
    placement: RewardedAdPlacement,
    targetId: string,
    runId = this.activeRunId,
  ): RewardedAdRequest {
    this.nextAdReqSeq += 1;
    return {
      placement,
      runId,
      targetId,
      requestId: `ad_${runId}_${placement}_${this.nextAdReqSeq}`,
    };
  }

  async requestRewardedAd(
    placement: RewardedAdPlacement,
    targetId: string,
    onGrant?: () => boolean,
  ): Promise<RewardedAdClaimOutcome> {
    if (!this.adAdapter) {
      return { granted: false, reason: 'no_adapter' };
    }
    if (this.adInFlight) {
      return { granted: false, reason: 'in_flight' };
    }
    if (this.activeRunId <= 0) {
      return { granted: false, reason: 'stale_run' };
    }
    if (this.isAdTargetConsumed(placement, this.activeRunId, targetId)) {
      return { granted: false, reason: 'already_consumed' };
    }

    const req = this.createAdRequest(placement, targetId, this.activeRunId);
    this.adInFlight = true;
    try {
      const res = await this.adAdapter.showRewardedAd(req);
      return this.resolveRewardedAdCallback(req, res, onGrant);
    } catch (err) {
      this.retiredRequestIds.add(req.requestId);
      return {
        granted: false,
        reason: 'failed',
        requestId: req.requestId,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      this.adInFlight = false;
    }
  }

  /**
   * Validates `runId + targetId + requestId` and enforces strict one-time reward execution.
   * Safe against cancelled ads, duplicate SDK callbacks, and late callbacks after starting a new raid.
   */
  resolveRewardedAdCallback(
    req: RewardedAdRequest,
    result: RewardedAdResult,
    onGrant?: () => boolean,
  ): RewardedAdClaimOutcome {
    if (this.retiredRequestIds.has(req.requestId)) {
      return { granted: false, reason: 'duplicate_request', requestId: req.requestId };
    }
    this.retiredRequestIds.add(req.requestId);

    if (req.runId <= 0 || req.runId !== this.activeRunId) {
      return { granted: false, reason: 'stale_run', requestId: req.requestId };
    }

    const targetKey = formatAdTargetKey(req.placement, req.runId, req.targetId);
    const runLimitKey =
      req.placement === 'double_chest_appraisal'
        ? formatAdTargetKey('double_chest_appraisal', req.runId, '__run_limit__')
        : null;
    if (this.consumedAdTargets.has(targetKey) || (runLimitKey !== null && this.consumedAdTargets.has(runLimitKey))) {
      return { granted: false, reason: 'already_consumed', requestId: req.requestId };
    }

    if (!result.completed) {
      return {
        granted: false,
        reason: result.cancelled ? 'cancelled' : 'failed',
        requestId: req.requestId,
        cancelled: Boolean(result.cancelled),
        error: result.error,
      };
    }

    let applied = false;
    if (onGrant) {
      applied = onGrant();
    } else if (req.placement === 'emergency_revive') {
      if (this.activeWorld && this.activeWorld.runId === req.runId) {
        applied = this.activeWorld.useEmergencyRevive();
      }
    } else if (req.placement === 'reroll_upgrade') {
      if (this.activeWorld && this.activeWorld.runId === req.runId) {
        applied = this.activeWorld.adRerollUpgrades();
      }
    } else if (req.placement === 'double_chest_appraisal') {
      if (this.activeWorld && this.activeWorld.runId === req.runId) {
        applied = this.activeWorld.claimDoubleChestAppraisal() !== null;
      }
    }

    if (!applied) {
      return { granted: false, reason: 'invalid_target_state', requestId: req.requestId };
    }

    const keysToRecord = runLimitKey !== null ? [targetKey, runLimitKey] : [targetKey];
    let ledgerChanged = false;
    for (let k = 0; k < keysToRecord.length; k++) {
      const key = keysToRecord[k]!;
      this.consumedAdTargets.add(key);
      if (this.vault.consumedAdKeys.indexOf(key) < 0) {
        this.vault.consumedAdKeys.push(key);
        ledgerChanged = true;
      }
    }
    if (ledgerChanged) {
      if (this.vault.consumedAdKeys.length > MAX_STORED_AD_KEYS) {
        const removed = this.vault.consumedAdKeys.splice(0, this.vault.consumedAdKeys.length - MAX_STORED_AD_KEYS);
        for (let i = 0; i < removed.length; i++) {
          this.consumedAdTargets.delete(removed[i]!);
        }
      }
      this.persist();
    }

    return { granted: true, reason: 'granted', requestId: req.requestId };
  }

  private computeNextMilestoneText(loadout: PlayerLoadout, power: number, mergeableGroups: number): string {
    if (mergeableGroups > 0) {
      return `下步目标：你有 ${mergeableGroups} 组装备可「三合一」升阶，立刻点击合成提升战力！`;
    }
    const valSum = this.vault.items
      .filter((i) => i.category === 'valuable')
      .reduce((s, i) => s + i.value, 0);
    if (valSum > 0) {
      const earned = Math.round(valSum * (1 + (this.vault.meta.fortuneLevel ?? 0) * 0.1));
      return `下步目标：出售库存古董可获 ✦${earned}，用于工坊升级或开箱`;
    }
    if (this.vault.safeBoxSlots < 3) {
      const cost = SAFEBOX_UPGRADE_COSTS[this.vault.safeBoxSlots - 1] ?? 950;
      const need = Math.max(0, cost - this.vault.stardustBank);
      return need === 0
        ? `下步目标：星尘已够！前往「工坊与保险箱」扩容第 ${this.vault.safeBoxSlots + 1} 格保险箱`
        : `下步目标：再攒 ✦${need} 扩容第 ${this.vault.safeBoxSlots + 1} 格保险箱（阵亡保底更稳）`;
    }
    if (this.vault.unlockedChapter < MAX_CHAPTER_COUNT) {
      const curChInfo = getChapterInfo(this.vault.unlockedChapter);
      if (power < curChInfo.recommendedPower) {
        return `下步目标：战力提升至 ${curChInfo.recommendedPower}（当前 ${power}），稳推「${curChInfo.name}」第 4 岛 ${curChInfo.bossName}`;
      }
      const nextChInfo = getChapterInfo(this.vault.unlockedChapter + 1);
      return `下步目标：讨伐第 ${curChInfo.id} 章第 4 岛「${curChInfo.bossName}」，授印解锁「${nextChInfo.name}（${nextChInfo.multLabel}）」！`;
    }
    const topChInfo = getChapterInfo(MAX_CHAPTER_COUNT);
    if (power < topChInfo.recommendedPower) {
      return `下步目标：战力冲刺 ${topChInfo.recommendedPower}（当前 ${power}），决战第 5 章「${topChInfo.bossName}」`;
    }
    void loadout;
    return `下步目标：点亮全部古董图鉴（${this.vault.discoveredValuables.length}/${CODEX_ORDER.length}）并深潜 D2+ 合成传世金装！`;
  }

  getCampViewModel(): CampViewModel {
    sortVaultItems(this.vault);
    const loadout = resolvePlayerLoadout(this.vault);
    const powerScore = getLoadoutPowerScore(loadout);
    const previewStats = computeLoadoutPreviewStats(this.vault);
    const difficultyInfo = DIFFICULTY_INFO[this.selectedDifficulty];
    const selectedChId = clampChapterId(
      Math.max(1, Math.min(this.vault.unlockedChapter, this.selectedChapter)),
    );
    const selectedChapterInfo = getChapterInfo(selectedChId);
    const requiredPower = Math.max(selectedChapterInfo.recommendedPower, difficultyInfo.recommendedPower);
    const underPowered = powerScore < requiredPower;

    const clearedSet = new Set<number>(this.vault.clearedChapters);
    const chapters: ChapterOptionView[] = CHAPTER_IDS.map((chId) => {
      const info = getChapterInfo(chId);
      const unlocked = chId <= this.vault.unlockedChapter;
      const prevInfo = chId > 1 ? getChapterInfo(chId - 1) : info;
      return {
        id: chId,
        shortTab: info.shortTab,
        name: info.name,
        subtitle: info.subtitle,
        hazardKind: info.hazardKind,
        hazardLabel: info.hazardLabel,
        bossId: info.bossId,
        bossName: info.bossName,
        bossCounterHint: info.bossCounterHint,
        recommendedPower: info.recommendedPower,
        rewardMult: info.rewardMult,
        multLabel: info.multLabel,
        unlocked,
        isHighestUnlocked: chId === this.vault.unlockedChapter,
        cleared: clearedSet.has(chId),
        selected: chId === selectedChId,
        unlockHint: unlocked
          ? `${info.subtitle} · 首领「${info.bossName}」`
          : `🔒 击败第 ${chId - 1} 章第 4 岛 Boss「${prevInfo.bossName}」解锁`,
      };
    });

    const safeBoxUpgradeCost =
      this.vault.safeBoxSlots >= 3 ? null : (SAFEBOX_UPGRADE_COSTS[this.vault.safeBoxSlots - 1] ?? 950);
    const canUpgradeSafeBox =
      safeBoxUpgradeCost !== null && this.vault.stardustBank >= safeBoxUpgradeCost;

    const eqUids = new Set<string>();
    if (this.vault.equippedPrimaryUid) eqUids.add(this.vault.equippedPrimaryUid);
    if (this.vault.equippedSecondaryUid) eqUids.add(this.vault.equippedSecondaryUid);
    if (this.vault.equippedCoreUid) eqUids.add(this.vault.equippedCoreUid);

    const unequippedItems = this.vault.items
      .filter((it) => !eqUids.has(it.uid))
      .map(cloneGearItem);

    const mergeableGroups = countMergeableGroups(this.vault);
    const valuables = this.vault.items.filter((i) => i.category === 'valuable');
    const fortuneMult = 1 + (this.vault.meta.fortuneLevel ?? 0) * 0.1;
    const valuableSellPreview = Math.round(valuables.reduce((s, i) => s + i.value, 0) * fortuneMult);

    const workshopItems: WorkshopItemView[] = META_ITEMS.map((def) => {
      const level = this.vault.meta[def.key] ?? 0;
      const maxed = level >= def.maxLevel;
      const cost = maxed ? 0 : def.costs[level]!;
      const canBuy = !maxed && this.vault.stardustBank >= cost;
      return {
        key: def.key,
        name: def.name,
        iconKey: def.iconKey,
        level,
        maxLevel: def.maxLevel,
        cost,
        maxed,
        canBuy,
        description: def.describe(level),
      };
    });

    const discovered = new Set<ValuableKind>(this.vault.discoveredValuables);
    const codexItems: CodexItemView[] = CODEX_ORDER.map((vk) => {
      const vm = VALUABLE_META[vk];
      const unlocked = discovered.has(vk);
      const baseDisplayValue = Math.round(vm.baseValue * RARITY_META[vm.minRarity].valueMult);
      const embryoRarity = resolveValuableEmbryoRarity(vm.sourceKind);
      return {
        kind: vk,
        name: vm.name,
        chapter: vm.chapter,
        sourceKind: vm.sourceKind,
        sourceHint: vm.sourceHint,
        embryoRarityLabel: RARITY_META[embryoRarity].shortLabel,
        rarity: vm.minRarity,
        unlocked,
        baseDisplayValue,
        firstBonus: vm.firstBonus,
        lore: vm.lore,
        placeholderItem: {
          uid: `codex_${vk}`,
          category: 'valuable',
          valuableKind: vk,
          rarity: vm.minRarity,
          name: vm.name,
          value: baseDisplayValue,
          power: 0,
        },
      };
    });
    const bounty = evaluateBountyStatus(this.vault);

    let storageWarningText: string | null = null;
    if (this.readOnlyProtected) {
      storageWarningText = '存档读取异常，已启用只读保护锁（当次可正常游玩，不覆写本地旧数据）';
    } else if (this.lastSaveError) {
      storageWarningText = '本地存储空间或权限受限，最新进度暂未写入磁盘';
    }

    // Touch CORE_RELIC_META to keep core catalog linked cleanly
    void CORE_RELIC_META;

    return {
      stardustBank: this.vault.stardustBank,
      powerScore,
      safeBoxSlots: this.vault.safeBoxSlots,
      safeBoxMaxSlots: 3,
      safeBoxUpgradeCost,
      canUpgradeSafeBox,
      supplyCrateCost: SUPPLY_CRATE_COST,
      canBuySupplyCrate: this.vault.stardustBank >= SUPPLY_CRATE_COST,
      selectedDifficulty: this.selectedDifficulty,
      difficultyInfo,
      underPowered,
      selectedChapter: selectedChId,
      selectedChapterInfo,
      chapters,
      unlockedChapter: this.vault.unlockedChapter,
      clearedChapters: [...this.vault.clearedChapters],
      trackedWeaponId: this.vault.trackedWeaponId,
      loadout,
      previewStats,
      unequippedItems,
      totalItemCount: this.vault.items.length,
      mergeableGroups,
      valuableCount: valuables.length,
      valuableSellPreview,
      armoryAlertCount: mergeableGroups + valuables.length,
      workshopItems,
      codexItems,
      codexUnlockedCount: discovered.size,
      codexTotalCount: CODEX_ORDER.length,
      discoveredValuables: [...this.vault.discoveredValuables],
      bounty,
      nextMilestoneText: this.computeNextMilestoneText(loadout, powerScore, mergeableGroups),
      runs: this.vault.runs,
      extractions: this.vault.extractions,
      readOnlyProtected: this.readOnlyProtected,
      lastLoadError: this.lastLoadError,
      lastSaveError: this.lastSaveError,
      storageWarningText,
    };
  }
}
