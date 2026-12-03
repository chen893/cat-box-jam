import {
  ALL_ITEM_IDS,
  ARMOR_SPECS,
  BAG_UPGRADE_RECIPE,
  BASE_BAG_SLOTS,
  BASE_SAFEBOX_SLOTS,
  DEFAULT_COSMETIC,
  DEFAULT_WEAPON_MODS,
  DEFEAT_CASH_FLOOR_RATIO,
  GooseWorld,
  MAX_CARRIED_GRENADES,
  MERCHANT_CATALOG,
  PRIMARY_GOAL_DEF,
  ROLLING_GOALS,
  SAFEBOX_UPGRADE_RECIPE,
  SECONDARY_GOAL_DEF,
  SHOTGUN_UPGRADE_RECIPE,
  STASH_CAPACITY,
  STASH_UPGRADE_RECIPE,
  TROPHY_CATALOG,
  UPGRADED_BAG_SLOTS,
  UPGRADED_SAFEBOX_SLOTS,
  UPGRADED_STASH_CAPACITY,
  getGoalDef,
  getItemDef,
  isFeatherUnlocked,
  isHelmetUnlocked,
  isItemWanted,
  type ArmorTier,
  type BagItem,
  type BossKind,
  type CosmeticLoadout,
  type FeatherColorId,
  type GoalDef,
  type GoalId,
  type HelmetStyleId,
  type HideoutStationKind,
  type InteractPrompt,
  type ItemKind,
  type ItemRarity,
  type KeyItemId,
  type LoadoutConfig,
  type LootSlot,
  type MapId,
  type MerchantOfferDef,
  type MerchantOfferId,
  type PlayerInput,
  type PlayerState,
  type RaidMapId,
  type RunSettlement,
  type SimEvent,
  type TrophyId,
  type UpgradeRecipeDef,
  type WeaponId,
  type WeaponModId,
  type WeaponMods,
} from '@goose-extract/core';
import { COPY_BUTTONS, COPY_GOALS, COPY_NOTICES, COPY_TITLES } from './copy-table.ts';
import type {
  AppScreen,
  BagSlotViewModel,
  CosmeticUnlocksViewModel,
  GoalViewModel,
  GooseSessionApi,
  HideoutOverlayKind,
  HideoutOverlayViewModel,
  HideoutStashSlotViewModel,
  HudViewModel,
  LootOverlayViewModel,
  LootSlotViewModel,
  MerchantOfferViewModel,
  MinimapObstacleRect,
  MinimapViewModel,
  PendingRaidCarry,
  ProfileState,
  SettlementItemViewModel,
  SettlementViewModel,
  StorageAdapter,
  TakenLootEntry,
  TrophyEntryViewModel,
  UpgradeCardViewModel,
} from './types.ts';

export const PROFILE_STORAGE_KEY = 'goose_extract_profile_v2';

const DEFAULT_INITIAL_SEED = 20260418;
const MAX_SETTLED_RUN_IDS = 128;
const MAX_APPLIED_OP_IDS = 256;
const BOSS_HUD_DETECT_RANGE = 22;

const IDLE_INPUT: PlayerInput = {
  moveX: 0,
  moveZ: 0,
  aimX: 0,
  aimZ: 0,
  firing: false,
  rollPressed: false,
  reloadPressed: false,
  interactPressed: false,
  healPressed: false,
  grenadePressed: false,
};

const VALID_WEAPONS: readonly WeaponId[] = [
  'short_rifle',
  'pump_shotgun',
  'smg',
  'dmr',
];

const VALID_MODS: readonly WeaponModId[] = ['optic', 'ext_mag', 'silencer'];

const VALID_RAID_MAPS: readonly RaidMapId[] = [
  'bus_alley',
  'freight_yard',
  'desert_depot',
  'snow_outpost',
];

const VALID_BOSS_KINDS: readonly BossKind[] = [
  'captain_goose',
  'harbor_juggernaut',
  'desert_bandit',
  'snow_sniper',
];

const VALID_GOAL_IDS: readonly GoalId[] = [
  'bring_wrench',
  'bring_gold',
  'kill_captain',
  'unlock_freight_vault',
  'kill_bandit',
  'kill_sniper',
];

const VALID_TROPHY_IDS: readonly TrophyId[] = TROPHY_CATALOG.map((entry) => entry.id);

export interface GooseSessionOptions {
  readonly storage?: StorageAdapter;
  readonly initialSeed?: number;
  readonly initialScreen?: 'hideout' | 'raid';
  /** When true, skips the cold-start hideout title cover (defaults to false). */
  readonly skipTitleCover?: boolean;
  /** Optional world factory (defaults to GooseWorld); useful for deterministic tests. */
  readonly worldFactory?: (
    seed: number,
    mapId: MapId,
    loadout: LoadoutConfig,
  ) => GooseWorld;
}

interface SettlementCache {
  readonly extracted: boolean;
  readonly totalValueNumber: number;
  readonly overflowCash: number;
  readonly floorCash: number;
  readonly items: readonly BagItem[];
  readonly safeboxItems: readonly BagItem[];
  readonly bossesDefeated: readonly BossKind[];
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function formatCash(amount: number): string {
  return `$${amount}`;
}

function formatCashRatioText(cash: number, cost: number): string {
  if (cash <= 0) {
    return `缺$${cost}`;
  }
  return `$${cash}/$${cost}`;
}

function nextDeterministicSeed(seed: number): number {
  const next = (Math.imul(seed ^ 0x9e3779b9, 1664525) + 1013904223) >>> 0;
  return next === 0 ? 1 : next;
}

function isStorageAdapter(value: unknown): value is StorageAdapter {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as StorageAdapter).read === 'function' &&
    typeof (value as StorageAdapter).write === 'function'
  );
}

function isInList<T extends string>(list: readonly T[], value: unknown): value is T {
  if (typeof value !== 'string') {
    return false;
  }
  for (let i = 0; i < list.length; i += 1) {
    if (list[i] === value) {
      return true;
    }
  }
  return false;
}

function isValidItemKind(value: unknown): value is ItemKind {
  return isInList(ALL_ITEM_IDS, value);
}

function isValidWeaponId(value: unknown): value is WeaponId {
  return isInList(VALID_WEAPONS, value);
}

function isValidWeaponModId(value: unknown): value is WeaponModId {
  return isInList(VALID_MODS, value);
}

function isValidRaidMapId(value: unknown): value is RaidMapId {
  return isInList(VALID_RAID_MAPS, value);
}

function isValidBossKind(value: unknown): value is BossKind {
  return isInList(VALID_BOSS_KINDS, value);
}

function isValidGoalId(value: unknown): value is GoalId {
  return isInList(VALID_GOAL_IDS, value);
}

function isValidTrophyId(value: unknown): value is TrophyId {
  return isInList(VALID_TROPHY_IDS, value);
}

function isValidArmorTier(value: unknown): value is ArmorTier {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

function isValidFeatherColor(value: unknown): value is FeatherColorId {
  return (
    value === 'snow' ||
    value === 'cream' ||
    value === 'charcoal' ||
    value === 'gold_plume'
  );
}

function isValidHelmetStyle(value: unknown): value is HelmetStyleId {
  return (
    value === 'steel' ||
    value === 'hardhat' ||
    value === 'bucket' ||
    value === 'boss_crown' ||
    value === 'nvg'
  );
}

function cloneCosmetic(cosmetic: CosmeticLoadout): CosmeticLoadout {
  return {
    featherColor: cosmetic.featherColor,
    helmetStyle: cosmetic.helmetStyle,
  };
}

function cloneWeaponMods(mods: WeaponMods): WeaponMods {
  return {
    optic: mods.optic,
    extMag: mods.extMag,
    silencer: mods.silencer,
  };
}

function cloneBagItems(items: readonly BagItem[]): BagItem[] {
  const out: BagItem[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i]!;
    out.push({ uid: it.uid, itemId: it.itemId, count: it.count });
  }
  return out;
}

function clonePendingRaidCarry(
  carry: PendingRaidCarry | null,
): PendingRaidCarry | null {
  if (carry === null) {
    return null;
  }
  return {
    runId: carry.runId,
    equippedArmorTier: carry.equippedArmorTier,
    equippedArmorDurability: carry.equippedArmorDurability,
    autoArmorFromStashUid: carry.autoArmorFromStashUid,
    autoArmorTier: carry.autoArmorTier,
    autoArmorDurability: carry.autoArmorDurability,
    playerGrenadesTaken: carry.playerGrenadesTaken,
    grantedStarterGrenade: carry.grantedStarterGrenade,
    carriedKeys: cloneBagItems(carry.carriedKeys),
    carriedMedkits: cloneBagItems(carry.carriedMedkits),
  };
}

function armorTierToItemId(
  tier: ArmorTier,
): 'armor_1' | 'armor_2' | 'armor_3' | null {
  if (tier === 1) return 'armor_1';
  if (tier === 2) return 'armor_2';
  if (tier === 3) return 'armor_3';
  return null;
}

function trimIdList(ids: readonly string[], maxLen: number): string[] {
  return ids.length > maxLen ? ids.slice(ids.length - maxLen) : ids.slice();
}

function canTakeContainerSlot(player: PlayerState, slot: LootSlot): boolean {
  if (!slot.revealed || slot.taken) {
    return false;
  }
  const def = getItemDef(slot.itemId);
  if (def.isCurrency) {
    return true;
  }
  if (def.isGrenade && player.grenades < player.maxGrenades) {
    return true;
  }
  if (def.armorTier !== undefined) {
    const curMax =
      player.armorMaxDurability ?? ARMOR_SPECS[player.armorTier].maxDurability;
    if (
      def.armorTier > player.armorTier ||
      (def.armorTier === player.armorTier && player.armorDurability < curMax)
    ) {
      return true;
    }
  }
  return player.bag.length < player.bagMaxSlots;
}

function mergeUniqueStrings<T extends string>(
  existing: readonly T[],
  incoming: readonly T[],
): T[] {
  const out = existing.slice();
  for (let i = 0; i < incoming.length; i += 1) {
    const val = incoming[i]!;
    if (out.indexOf(val) === -1) {
      out.push(val);
    }
  }
  return out;
}

function collectTrophiesFromSettlement(
  existing: readonly TrophyId[],
  keptItems: readonly BagItem[],
  defeatedBosses: readonly BossKind[],
): TrophyId[] {
  const incoming: TrophyId[] = [];
  for (let i = 0; i < keptItems.length; i += 1) {
    const itemId = keptItems[i]!.itemId;
    for (let j = 0; j < TROPHY_CATALOG.length; j += 1) {
      const def = TROPHY_CATALOG[j]!;
      if (def.kind === 'loot' && def.itemId === itemId) {
        incoming.push(def.id);
        break;
      }
    }
  }
  for (let i = 0; i < defeatedBosses.length; i += 1) {
    const bossKind = defeatedBosses[i]!;
    for (let j = 0; j < TROPHY_CATALOG.length; j += 1) {
      const def = TROPHY_CATALOG[j]!;
      if (def.kind === 'boss' && def.bossKind === bossKind) {
        incoming.push(def.id);
        break;
      }
    }
  }
  return mergeUniqueStrings(existing, incoming);
}

function createDefaultProfile(): ProfileState {
  return {
    schemaVersion: 2,
    cash: 0,
    stash: [],
    stashUpgraded: false,
    bagUpgraded: false,
    safeboxUpgraded: false,
    shotgunUnlocked: false,
    unlockedWeapons: ['short_rifle'],
    equippedWeapon: 'short_rifle',
    unlockedMods: [],
    equippedMods: cloneWeaponMods(DEFAULT_WEAPON_MODS),
    armorTier: 0,
    armorDurability: 0,
    grenades: 1,
    goalClaimed: false,
    goal2Claimed: false,
    completedGoalIds: [],
    defeatedBosses: [],
    unlockedVaults: [],
    collectedTrophyIds: [],
    cosmetic: cloneCosmetic(DEFAULT_COSMETIC),
    selectedMapId: 'bus_alley',
    settledRunIds: [],
    appliedOpIds: [],
    nextRunSeq: 1,
    revision: 0,
    pendingRaidCarry: null,
    muted: false,
  };
}

function cloneProfile(profile: ProfileState): ProfileState {
  return {
    schemaVersion: 2,
    cash: profile.cash,
    stash: cloneBagItems(profile.stash),
    stashUpgraded: profile.stashUpgraded,
    bagUpgraded: profile.bagUpgraded,
    safeboxUpgraded: profile.safeboxUpgraded,
    shotgunUnlocked: profile.shotgunUnlocked,
    unlockedWeapons: profile.unlockedWeapons.slice(),
    equippedWeapon: profile.equippedWeapon,
    unlockedMods: profile.unlockedMods.slice(),
    equippedMods: cloneWeaponMods(profile.equippedMods),
    armorTier: profile.armorTier,
    armorDurability: profile.armorDurability,
    grenades: profile.grenades,
    goalClaimed: profile.goalClaimed,
    goal2Claimed: profile.goal2Claimed,
    completedGoalIds: profile.completedGoalIds.slice(),
    defeatedBosses: profile.defeatedBosses.slice(),
    unlockedVaults: profile.unlockedVaults.slice(),
    collectedTrophyIds: profile.collectedTrophyIds.slice(),
    cosmetic: cloneCosmetic(profile.cosmetic),
    selectedMapId: profile.selectedMapId,
    settledRunIds: profile.settledRunIds.slice(),
    appliedOpIds: profile.appliedOpIds.slice(),
    nextRunSeq: profile.nextRunSeq,
    revision: profile.revision,
    pendingRaidCarry: clonePendingRaidCarry(profile.pendingRaidCarry),
    muted: profile.muted,
  };
}

function parseBagItemList(raw: unknown, label: string): BagItem[] {
  if (!Array.isArray(raw)) {
    throw new Error(`Invalid ${label} array`);
  }
  const out: BagItem[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const entry: unknown = raw[i];
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error(`Invalid ${label} entry`);
    }
    const item = entry as Record<string, unknown>;
    if (typeof item.uid !== 'string' || item.uid.length === 0) {
      throw new Error(`Invalid ${label} item uid`);
    }
    if (!isValidItemKind(item.itemId)) {
      throw new Error(`Invalid ${label} itemId`);
    }
    if (
      typeof item.count !== 'number' ||
      !Number.isFinite(item.count) ||
      item.count < 1 ||
      Math.floor(item.count) !== item.count
    ) {
      throw new Error(`Invalid ${label} item count`);
    }
    out.push({
      uid: item.uid,
      itemId: item.itemId,
      count: item.count,
    });
  }
  return out;
}

function parsePendingRaidCarry(raw: unknown): PendingRaidCarry | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid pendingRaidCarry');
  }
  const c = raw as Record<string, unknown>;
  if (typeof c.runId !== 'string' || c.runId.length === 0) {
    throw new Error('Invalid pendingRaidCarry.runId');
  }
  if (!isValidArmorTier(c.equippedArmorTier)) {
    throw new Error('Invalid pendingRaidCarry.equippedArmorTier');
  }
  const eqMax = ARMOR_SPECS[c.equippedArmorTier].maxDurability;
  if (
    typeof c.equippedArmorDurability !== 'number' ||
    !Number.isFinite(c.equippedArmorDurability) ||
    c.equippedArmorDurability < 0 ||
    c.equippedArmorDurability > eqMax
  ) {
    throw new Error('Invalid pendingRaidCarry.equippedArmorDurability');
  }
  if (
    c.autoArmorFromStashUid !== null &&
    (typeof c.autoArmorFromStashUid !== 'string' ||
      c.autoArmorFromStashUid.length === 0)
  ) {
    throw new Error('Invalid pendingRaidCarry.autoArmorFromStashUid');
  }
  if (!isValidArmorTier(c.autoArmorTier)) {
    throw new Error('Invalid pendingRaidCarry.autoArmorTier');
  }
  const autoMax = ARMOR_SPECS[c.autoArmorTier].maxDurability;
  if (
    typeof c.autoArmorDurability !== 'number' ||
    !Number.isFinite(c.autoArmorDurability) ||
    c.autoArmorDurability < 0 ||
    c.autoArmorDurability > autoMax
  ) {
    throw new Error('Invalid pendingRaidCarry.autoArmorDurability');
  }
  if (
    typeof c.playerGrenadesTaken !== 'number' ||
    !Number.isFinite(c.playerGrenadesTaken) ||
    c.playerGrenadesTaken < 0 ||
    c.playerGrenadesTaken > MAX_CARRIED_GRENADES ||
    Math.floor(c.playerGrenadesTaken) !== c.playerGrenadesTaken
  ) {
    throw new Error('Invalid pendingRaidCarry.playerGrenadesTaken');
  }
  if (typeof c.grantedStarterGrenade !== 'boolean') {
    throw new Error('Invalid pendingRaidCarry.grantedStarterGrenade');
  }
  const carriedKeys = parseBagItemList(c.carriedKeys, 'pendingRaidCarry.carriedKeys');
  const carriedMedkits = parseBagItemList(
    c.carriedMedkits,
    'pendingRaidCarry.carriedMedkits',
  );
  return {
    runId: c.runId,
    equippedArmorTier: c.equippedArmorTier,
    equippedArmorDurability: c.equippedArmorDurability,
    autoArmorFromStashUid: c.autoArmorFromStashUid,
    autoArmorTier: c.autoArmorTier,
    autoArmorDurability: c.autoArmorDurability,
    playerGrenadesTaken: c.playerGrenadesTaken,
    grantedStarterGrenade: c.grantedStarterGrenade,
    carriedKeys,
    carriedMedkits,
  };
}

function parseAndValidateProfile(raw: string): ProfileState {
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Invalid profile root');
  }
  const obj = parsed as Record<string, unknown>;

  if (obj.schemaVersion !== 2) {
    throw new Error('Unsupported schemaVersion');
  }
  if (
    typeof obj.cash !== 'number' ||
    !Number.isFinite(obj.cash) ||
    obj.cash < 0 ||
    Math.floor(obj.cash) !== obj.cash
  ) {
    throw new Error('Invalid cash value');
  }
  if (typeof obj.stashUpgraded !== 'boolean') {
    throw new Error('Invalid stashUpgraded flag');
  }
  if (typeof obj.bagUpgraded !== 'boolean') {
    throw new Error('Invalid bagUpgraded flag');
  }
  if (typeof obj.safeboxUpgraded !== 'boolean') {
    throw new Error('Invalid safeboxUpgraded flag');
  }
  if (typeof obj.shotgunUnlocked !== 'boolean') {
    throw new Error('Invalid shotgunUnlocked flag');
  }
  if (typeof obj.goalClaimed !== 'boolean') {
    throw new Error('Invalid goalClaimed flag');
  }
  if (typeof obj.goal2Claimed !== 'boolean') {
    throw new Error('Invalid goal2Claimed flag');
  }
  if (typeof obj.muted !== 'boolean') {
    throw new Error('Invalid muted flag');
  }

  if (!Array.isArray(obj.unlockedWeapons) || obj.unlockedWeapons.length === 0) {
    throw new Error('Invalid unlockedWeapons');
  }
  const unlockedWeapons: WeaponId[] = [];
  for (let i = 0; i < obj.unlockedWeapons.length; i += 1) {
    const w: unknown = obj.unlockedWeapons[i];
    if (!isValidWeaponId(w)) {
      throw new Error('Invalid unlockedWeapon entry');
    }
    if (unlockedWeapons.indexOf(w) === -1) {
      unlockedWeapons.push(w);
    }
  }
  if (!isValidWeaponId(obj.equippedWeapon)) {
    throw new Error('Invalid equippedWeapon');
  }
  if (unlockedWeapons.indexOf(obj.equippedWeapon) === -1) {
    throw new Error('equippedWeapon not in unlockedWeapons');
  }

  if (!Array.isArray(obj.unlockedMods)) {
    throw new Error('Invalid unlockedMods');
  }
  const unlockedMods: WeaponModId[] = [];
  for (let i = 0; i < obj.unlockedMods.length; i += 1) {
    const m: unknown = obj.unlockedMods[i];
    if (!isValidWeaponModId(m)) {
      throw new Error('Invalid unlockedMod entry');
    }
    if (unlockedMods.indexOf(m) === -1) {
      unlockedMods.push(m);
    }
  }

  if (
    typeof obj.equippedMods !== 'object' ||
    obj.equippedMods === null ||
    Array.isArray(obj.equippedMods)
  ) {
    throw new Error('Invalid equippedMods');
  }
  const modsObj = obj.equippedMods as Record<string, unknown>;
  if (
    typeof modsObj.optic !== 'boolean' ||
    typeof modsObj.extMag !== 'boolean' ||
    typeof modsObj.silencer !== 'boolean'
  ) {
    throw new Error('Invalid equippedMods flags');
  }
  const equippedMods: WeaponMods = {
    optic: modsObj.optic,
    extMag: modsObj.extMag,
    silencer: modsObj.silencer,
  };

  if (!isValidArmorTier(obj.armorTier)) {
    throw new Error('Invalid armorTier');
  }
  const maxArmorDur = ARMOR_SPECS[obj.armorTier].maxDurability;
  if (
    typeof obj.armorDurability !== 'number' ||
    !Number.isFinite(obj.armorDurability) ||
    obj.armorDurability < 0 ||
    obj.armorDurability > maxArmorDur
  ) {
    throw new Error('Invalid armorDurability');
  }

  if (
    typeof obj.grenades !== 'number' ||
    !Number.isFinite(obj.grenades) ||
    obj.grenades < 0 ||
    obj.grenades > MAX_CARRIED_GRENADES ||
    Math.floor(obj.grenades) !== obj.grenades
  ) {
    throw new Error('Invalid grenades count');
  }

  if (!Array.isArray(obj.completedGoalIds)) {
    throw new Error('Invalid completedGoalIds');
  }
  const completedGoalIds: GoalId[] = [];
  for (let i = 0; i < obj.completedGoalIds.length; i += 1) {
    const g: unknown = obj.completedGoalIds[i];
    if (!isValidGoalId(g)) {
      throw new Error('Invalid completedGoalId entry');
    }
    if (completedGoalIds.indexOf(g) === -1) {
      completedGoalIds.push(g);
    }
  }

  if (!Array.isArray(obj.defeatedBosses)) {
    throw new Error('Invalid defeatedBosses');
  }
  const defeatedBosses: BossKind[] = [];
  for (let i = 0; i < obj.defeatedBosses.length; i += 1) {
    const b: unknown = obj.defeatedBosses[i];
    if (!isValidBossKind(b)) {
      throw new Error('Invalid defeatedBoss entry');
    }
    if (defeatedBosses.indexOf(b) === -1) {
      defeatedBosses.push(b);
    }
  }

  if (!Array.isArray(obj.unlockedVaults)) {
    throw new Error('Invalid unlockedVaults');
  }
  const unlockedVaults: RaidMapId[] = [];
  for (let i = 0; i < obj.unlockedVaults.length; i += 1) {
    const v: unknown = obj.unlockedVaults[i];
    if (!isValidRaidMapId(v)) {
      throw new Error('Invalid unlockedVault entry');
    }
    if (unlockedVaults.indexOf(v) === -1) {
      unlockedVaults.push(v);
    }
  }

  if (!Array.isArray(obj.collectedTrophyIds)) {
    throw new Error('Invalid collectedTrophyIds');
  }
  const collectedTrophyIds: TrophyId[] = [];
  for (let i = 0; i < obj.collectedTrophyIds.length; i += 1) {
    const t: unknown = obj.collectedTrophyIds[i];
    if (!isValidTrophyId(t)) {
      throw new Error('Invalid collectedTrophyId entry');
    }
    if (collectedTrophyIds.indexOf(t) === -1) {
      collectedTrophyIds.push(t);
    }
  }

  if (
    typeof obj.cosmetic !== 'object' ||
    obj.cosmetic === null ||
    Array.isArray(obj.cosmetic)
  ) {
    throw new Error('Invalid cosmetic loadout');
  }
  const cosObj = obj.cosmetic as Record<string, unknown>;
  if (!isValidFeatherColor(cosObj.featherColor)) {
    throw new Error('Invalid cosmetic featherColor');
  }
  if (!isValidHelmetStyle(cosObj.helmetStyle)) {
    throw new Error('Invalid cosmetic helmetStyle');
  }
  const cosmetic: CosmeticLoadout = {
    featherColor: cosObj.featherColor,
    helmetStyle: cosObj.helmetStyle,
  };

  if (!isValidRaidMapId(obj.selectedMapId)) {
    throw new Error('Invalid selectedMapId');
  }

  const maxStashCapacity = obj.stashUpgraded
    ? UPGRADED_STASH_CAPACITY
    : STASH_CAPACITY;
  if (!Array.isArray(obj.stash) || obj.stash.length > maxStashCapacity) {
    throw new Error('Invalid stash array');
  }
  const stash: BagItem[] = [];
  for (let i = 0; i < obj.stash.length; i += 1) {
    const entry: unknown = obj.stash[i];
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error('Invalid stash entry');
    }
    const item = entry as Record<string, unknown>;
    if (typeof item.uid !== 'string' || item.uid.length === 0) {
      throw new Error('Invalid stash item uid');
    }
    if (!isValidItemKind(item.itemId)) {
      throw new Error('Invalid stash itemId');
    }
    if (
      typeof item.count !== 'number' ||
      !Number.isFinite(item.count) ||
      item.count < 1 ||
      Math.floor(item.count) !== item.count
    ) {
      throw new Error('Invalid stash item count');
    }
    stash.push({
      uid: item.uid,
      itemId: item.itemId,
      count: item.count,
    });
  }

  if (!Array.isArray(obj.settledRunIds)) {
    throw new Error('Invalid settledRunIds');
  }
  const settledRunIds: string[] = [];
  for (let i = 0; i < obj.settledRunIds.length; i += 1) {
    const runId: unknown = obj.settledRunIds[i];
    if (typeof runId !== 'string' || runId.length === 0) {
      throw new Error('Invalid settledRunId entry');
    }
    settledRunIds.push(runId);
  }

  if (!Array.isArray(obj.appliedOpIds)) {
    throw new Error('Invalid appliedOpIds');
  }
  const appliedOpIds: string[] = [];
  for (let i = 0; i < obj.appliedOpIds.length; i += 1) {
    const opId: unknown = obj.appliedOpIds[i];
    if (typeof opId !== 'string' || opId.length === 0) {
      throw new Error('Invalid appliedOpId entry');
    }
    appliedOpIds.push(opId);
  }

  let nextRunSeq = 1;
  if (obj.nextRunSeq !== undefined) {
    if (
      typeof obj.nextRunSeq !== 'number' ||
      !Number.isFinite(obj.nextRunSeq) ||
      obj.nextRunSeq < 1 ||
      Math.floor(obj.nextRunSeq) !== obj.nextRunSeq
    ) {
      throw new Error('Invalid nextRunSeq');
    }
    nextRunSeq = obj.nextRunSeq;
  }

  let revision = 0;
  if (obj.revision !== undefined) {
    if (
      typeof obj.revision !== 'number' ||
      !Number.isFinite(obj.revision) ||
      obj.revision < 0 ||
      Math.floor(obj.revision) !== obj.revision
    ) {
      throw new Error('Invalid revision');
    }
    revision = obj.revision;
  }

  const pendingRaidCarry = parsePendingRaidCarry(obj.pendingRaidCarry);

  return {
    schemaVersion: 2,
    cash: obj.cash,
    stash,
    stashUpgraded: obj.stashUpgraded,
    bagUpgraded: obj.bagUpgraded,
    safeboxUpgraded: obj.safeboxUpgraded,
    shotgunUnlocked: obj.shotgunUnlocked,
    unlockedWeapons,
    equippedWeapon: obj.equippedWeapon,
    unlockedMods,
    equippedMods,
    armorTier: obj.armorTier,
    armorDurability: obj.armorDurability,
    grenades: obj.grenades,
    goalClaimed: obj.goalClaimed,
    goal2Claimed: obj.goal2Claimed,
    completedGoalIds,
    defeatedBosses,
    unlockedVaults,
    collectedTrophyIds,
    cosmetic,
    selectedMapId: obj.selectedMapId,
    settledRunIds,
    appliedOpIds,
    nextRunSeq,
    revision,
    pendingRaidCarry,
    muted: obj.muted,
  };
}

function withdrawOneStashItem(
  stash: readonly BagItem[],
  itemId: ItemKind,
): { nextStash: BagItem[]; withdrawn: BagItem } | null {
  let foundIdx = -1;
  for (let i = 0; i < stash.length; i += 1) {
    const it = stash[i]!;
    if (it.itemId === itemId && it.count > 0) {
      foundIdx = i;
      break;
    }
  }
  if (foundIdx < 0) {
    return null;
  }
  const nextStash: BagItem[] = [];
  let withdrawn: BagItem | null = null;
  for (let i = 0; i < stash.length; i += 1) {
    const it = stash[i]!;
    if (i === foundIdx) {
      if (it.count === 1) {
        withdrawn = { uid: it.uid, itemId: it.itemId, count: 1 };
      } else {
        withdrawn = {
          uid: `${it.uid}_carry`,
          itemId: it.itemId,
          count: 1,
        };
        nextStash.push({
          uid: it.uid,
          itemId: it.itemId,
          count: it.count - 1,
        });
      }
    } else {
      nextStash.push({ uid: it.uid, itemId: it.itemId, count: it.count });
    }
  }
  if (withdrawn === null) {
    return null;
  }
  return { nextStash, withdrawn };
}

function countStashItem(stash: readonly BagItem[], itemId: ItemKind): number {
  let total = 0;
  for (let i = 0; i < stash.length; i += 1) {
    const item = stash[i]!;
    if (item.itemId === itemId) {
      total += item.count;
    }
  }
  return total;
}

function consumeStashItems(
  stash: readonly BagItem[],
  itemId: ItemKind,
  requiredCount: number,
): BagItem[] | null {
  if (countStashItem(stash, itemId) < requiredCount) {
    return null;
  }
  let remaining = requiredCount;
  const next: BagItem[] = [];
  for (let i = 0; i < stash.length; i += 1) {
    const item = stash[i]!;
    if (item.itemId === itemId && remaining > 0) {
      if (item.count <= remaining) {
        remaining -= item.count;
      } else {
        next.push({
          uid: item.uid,
          itemId: item.itemId,
          count: item.count - remaining,
        });
        remaining = 0;
      }
    } else {
      next.push({
        uid: item.uid,
        itemId: item.itemId,
        count: item.count,
      });
    }
  }
  return next;
}

function matchesGoalRarity(itemId: ItemKind, rarity: ItemRarity): boolean {
  const def = getItemDef(itemId);
  if (def.rarity !== rarity) {
    return false;
  }
  if (rarity === 'gold' && (def.isKey || def.armorTier !== undefined)) {
    return false;
  }
  return true;
}

function countStashByRarity(
  stash: readonly BagItem[],
  rarity: ItemRarity,
): number {
  let total = 0;
  for (let i = 0; i < stash.length; i += 1) {
    const item = stash[i]!;
    if (matchesGoalRarity(item.itemId, rarity)) {
      total += item.count;
    }
  }
  return total;
}

/**
 * Consumes items matching goal rarity (strictly excluding keys & armor when rarity === 'gold',
 * matching `isItemWanted` so buying vault keys cannot arbitrage `bring_gold`).
 */
function consumeStashByRarity(
  stash: readonly BagItem[],
  rarity: ItemRarity,
  requiredCount: number,
): BagItem[] | null {
  if (countStashByRarity(stash, rarity) < requiredCount) {
    return null;
  }
  let remaining = requiredCount;
  const next: BagItem[] = [];
  for (let i = 0; i < stash.length; i += 1) {
    const item = stash[i]!;
    if (matchesGoalRarity(item.itemId, rarity) && remaining > 0) {
      if (item.count <= remaining) {
        remaining -= item.count;
      } else {
        next.push({
          uid: item.uid,
          itemId: item.itemId,
          count: item.count - remaining,
        });
        remaining = 0;
      }
    } else {
      next.push({
        uid: item.uid,
        itemId: item.itemId,
        count: item.count,
      });
    }
  }
  return next;
}

function sumItemsValue(items: readonly BagItem[]): number {
  let total = 0;
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i]!;
    total += getItemDef(it.itemId).value * it.count;
  }
  return total;
}

function hasUid(items: readonly BagItem[], uid: string): boolean {
  for (let i = 0; i < items.length; i += 1) {
    if (items[i]!.uid === uid) {
      return true;
    }
  }
  return false;
}

function makeUniqueStashUid(
  baseUid: string,
  prefix: string,
  existing: readonly BagItem[],
): string {
  if (!hasUid(existing, baseUid)) {
    return baseUid;
  }
  const withPrefix = `${prefix}_${baseUid}`;
  if (!hasUid(existing, withPrefix)) {
    return withPrefix;
  }
  let suffix = 2;
  while (hasUid(existing, `${withPrefix}_${suffix}`)) {
    suffix += 1;
  }
  return `${withPrefix}_${suffix}`;
}

function returnItemToStash(
  stash: BagItem[],
  itemId: ItemKind,
  count: number,
  uidBase: string,
  stashCap: number,
): boolean {
  if (count <= 0) {
    return false;
  }
  if (stash.length < stashCap) {
    stash.push({
      uid: makeUniqueStashUid(uidBase, 'ret', stash),
      itemId,
      count,
    });
    return true;
  }
  for (let i = 0; i < stash.length; i += 1) {
    const existing = stash[i]!;
    if (existing.itemId === itemId) {
      stash[i] = {
        uid: existing.uid,
        itemId: existing.itemId,
        count: existing.count + count,
      };
      return true;
    }
  }
  return false;
}

function getPreferredKeyForMap(mapId: RaidMapId): KeyItemId {
  if (mapId === 'freight_yard' || mapId === 'snow_outpost') {
    return 'port_key';
  }
  return 'office_key';
}

function resolveBossName(kind: BossKind): string {
  switch (kind) {
    case 'captain_goose':
      return COPY_TITLES.bossCaptain;
    case 'harbor_juggernaut':
      return COPY_TITLES.bossHarbor;
    case 'desert_bandit':
      return COPY_TITLES.bossBandit;
    case 'snow_sniper':
      return COPY_TITLES.bossSniper;
  }
}

function resolveGoalSummary(goal: GoalDef): string {
  switch (goal.id) {
    case 'bring_wrench':
      return COPY_GOALS.bringWrench;
    case 'bring_gold':
      return COPY_GOALS.bringGold;
    case 'kill_captain':
      return COPY_GOALS.killCaptain;
    case 'unlock_freight_vault':
      return COPY_GOALS.unlockFreightVault;
    case 'kill_bandit':
      return COPY_GOALS.killBandit;
    case 'kill_sniper':
      return COPY_GOALS.killSniper;
  }
}

function resolvePromptActionLabel(prompt: InteractPrompt): string {
  switch (prompt.kind) {
    case 'container':
      return COPY_BUTTONS.loot;
    case 'door':
      if (
        prompt.lockedKeyId !== undefined ||
        prompt.actionLabel === COPY_BUTTONS.unlockDoor
      ) {
        return COPY_BUTTONS.unlockDoor;
      }
      return prompt.actionLabel === COPY_BUTTONS.closeDoor
        ? COPY_BUTTONS.closeDoor
        : COPY_BUTTONS.openDoor;
    case 'stash':
      return COPY_BUTTONS.stash;
    case 'workbench':
      return COPY_BUTTONS.workbench;
    case 'merchant':
      return COPY_BUTTONS.merchant;
    case 'mirror':
      return COPY_BUTTONS.mirror;
    case 'deploy_gate':
      return COPY_BUTTONS.deploy;
  }
}

function resolveHideoutOverlayTitle(
  kind: Exclude<HideoutOverlayKind, null>,
): string {
  switch (kind) {
    case 'stash':
      return COPY_TITLES.stash;
    case 'workbench':
      return COPY_TITLES.workbench;
    case 'merchant':
      return COPY_TITLES.merchant;
    case 'mirror':
      return COPY_TITLES.mirror;
    case 'deploy':
      return COPY_TITLES.deploySelect;
  }
}

function findMerchantOffer(offerId: MerchantOfferId): MerchantOfferDef | null {
  for (let i = 0; i < MERCHANT_CATALOG.length; i += 1) {
    if (MERCHANT_CATALOG[i]!.id === offerId) {
      return MERCHANT_CATALOG[i]!;
    }
  }
  return null;
}

function isHideoutStationPrompt(kind: InteractPrompt['kind']): kind is HideoutStationKind {
  return (
    kind === 'stash' ||
    kind === 'workbench' ||
    kind === 'merchant' ||
    kind === 'mirror' ||
    kind === 'deploy_gate'
  );
}

export function createMemoryStorageAdapter(
  initial?: Record<string, string>,
): StorageAdapter {
  const store: Record<string, string> = {};
  if (initial) {
    const keys = Object.keys(initial);
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i]!;
      const v = initial[k];
      if (typeof v === 'string') {
        store[k] = v;
      }
    }
  }
  return {
    read(key: string): string | null {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key]! : null;
    },
    write(key: string, value: string): void {
      store[key] = value;
    },
  };
}

/**
 * Pure ES2017 cross-platform session controller for 《暴躁大鹅摸金 (Goose Extract)》.
 *
 * Event delivery contract (single event pipeline, zero lost or duplicated events):
 * - Immediate UI actions append their `SimEvent[]` to an internal queue.
 * - `drainEvents()` atomically drains and clears any queued immediate events.
 * - `step(dt, input)` atomically drains any remaining queued immediate events, steps the world,
 *   and returns `[...queuedImmediateEvents, ...worldStepEvents]`.
 */
export class GooseSessionController implements GooseSessionApi {
  private readonly storage: StorageAdapter;
  private readonly world: GooseWorld;
  private _isReadOnlyLocked: boolean;
  private profile: ProfileState;
  private screen: AppScreen;
  private currentMapId: MapId;
  private currentSeed: number;
  private titleCoverVisible: boolean;
  private paused: boolean;
  private hideoutOverlay: HideoutOverlayKind;
  private pendingConfirmSellUid: string | null;
  private lastSettlement: SettlementCache | null;
  private pendingImmediateEvents: SimEvent[];
  private merchantPurchaseSeq: number;
  private settlementRecorded: boolean;

  constructor(
    storageOrOptions?: StorageAdapter | GooseSessionOptions,
    initialSeed?: number,
  ) {
    let storage: StorageAdapter | undefined;
    let seed = initialSeed;
    let initialScreen: 'hideout' | 'raid' = 'hideout';
    let skipTitleCover = false;
    let worldFactory: GooseSessionOptions['worldFactory'];

    if (isStorageAdapter(storageOrOptions)) {
      storage = storageOrOptions;
    } else if (storageOrOptions !== undefined) {
      storage = storageOrOptions.storage;
      if (seed === undefined && storageOrOptions.initialSeed !== undefined) {
        seed = storageOrOptions.initialSeed;
      }
      if (storageOrOptions.initialScreen !== undefined) {
        initialScreen = storageOrOptions.initialScreen;
      }
      if (storageOrOptions.skipTitleCover !== undefined) {
        skipTitleCover = storageOrOptions.skipTitleCover;
      }
      worldFactory = storageOrOptions.worldFactory;
    }

    this.storage = storage ?? createMemoryStorageAdapter();
    this.currentSeed = seed !== undefined ? seed : DEFAULT_INITIAL_SEED;
    this._isReadOnlyLocked = false;
    this.profile = this.loadInitialProfile();
    if (!this._isReadOnlyLocked && this.profile.pendingRaidCarry !== null) {
      this.reconcilePendingCarryOnStartup();
    }
    this.screen = initialScreen;
    this.currentMapId =
      initialScreen === 'hideout' ? 'hideout_yard' : this.profile.selectedMapId;
    this.titleCoverVisible = initialScreen === 'hideout' && !skipTitleCover;
    this.paused = false;
    this.hideoutOverlay = null;
    this.pendingConfirmSellUid = null;
    this.lastSettlement = null;
    this.pendingImmediateEvents = [];
    this.merchantPurchaseSeq = 1;
    this.settlementRecorded = false;

    const loadout =
      initialScreen === 'raid'
        ? this.buildLoadout([], true)
        : this.buildLoadout([], false);
    if (worldFactory) {
      this.world = worldFactory(this.currentSeed, this.currentMapId, loadout);
    } else {
      this.world = new GooseWorld(this.currentSeed, this.currentMapId, loadout);
    }
    this.ensureWorldLoadoutSynced();
  }

  get isReadOnlyLocked(): boolean {
    return this._isReadOnlyLocked;
  }

  getWorld(): GooseWorld {
    return this.world;
  }

  getScreen(): AppScreen {
    return this.screen;
  }

  getProfile(): ProfileState {
    return cloneProfile(this.profile);
  }

  private getStashCapacity(): number {
    return this.profile.stashUpgraded ? UPGRADED_STASH_CAPACITY : STASH_CAPACITY;
  }

  private getTargetBagSlots(): number {
    return this.profile.bagUpgraded ? UPGRADED_BAG_SLOTS : BASE_BAG_SLOTS;
  }

  private getTargetSafeboxSlots(): number {
    return this.profile.safeboxUpgraded
      ? UPGRADED_SAFEBOX_SLOTS
      : BASE_SAFEBOX_SLOTS;
  }

  private buildLoadout(
    carriedKeys: KeyItemId[] = [],
    forRaid = false,
    carriedMedkits = 0,
    runId?: string,
  ): LoadoutConfig {
    const grenades = forRaid
      ? this.profile.grenades <= 0
        ? 1
        : Math.min(MAX_CARRIED_GRENADES, this.profile.grenades)
      : this.profile.grenades;

    const out: LoadoutConfig = {
      bagMaxSlots: this.getTargetBagSlots(),
      safeboxMaxSlots: this.getTargetSafeboxSlots(),
      weaponId: this.profile.equippedWeapon,
      mods: cloneWeaponMods(this.profile.equippedMods),
      armorTier: this.profile.armorTier,
      armorDurability: this.profile.armorDurability,
      grenades,
      carriedKeys: carriedKeys.slice(),
      carriedMedkits: Math.max(0, Math.floor(carriedMedkits)),
      cosmetic: cloneCosmetic(this.profile.cosmetic),
    };
    if (runId !== undefined && runId.length > 0) {
      out.runId = runId;
    }
    return out;
  }

  private hasAppliedOp(opId?: string): boolean {
    return (
      typeof opId === 'string' &&
      opId.length > 0 &&
      this.profile.appliedOpIds.indexOf(opId) !== -1
    );
  }

  private appendAppliedOp(opId?: string): string[] {
    if (typeof opId !== 'string' || opId.length === 0) {
      return this.profile.appliedOpIds.slice();
    }
    const next = this.profile.appliedOpIds.concat([opId]);
    return next.length > MAX_APPLIED_OP_IDS
      ? next.slice(next.length - MAX_APPLIED_OP_IDS)
      : next;
  }

  private withProfile(patch: Partial<ProfileState>): ProfileState {
    return {
      schemaVersion: 2,
      cash: patch.cash !== undefined ? patch.cash : this.profile.cash,
      stash:
        patch.stash !== undefined
          ? patch.stash
          : cloneBagItems(this.profile.stash),
      stashUpgraded:
        patch.stashUpgraded !== undefined
          ? patch.stashUpgraded
          : this.profile.stashUpgraded,
      bagUpgraded:
        patch.bagUpgraded !== undefined
          ? patch.bagUpgraded
          : this.profile.bagUpgraded,
      safeboxUpgraded:
        patch.safeboxUpgraded !== undefined
          ? patch.safeboxUpgraded
          : this.profile.safeboxUpgraded,
      shotgunUnlocked:
        patch.shotgunUnlocked !== undefined
          ? patch.shotgunUnlocked
          : this.profile.shotgunUnlocked,
      unlockedWeapons:
        patch.unlockedWeapons !== undefined
          ? patch.unlockedWeapons.slice()
          : this.profile.unlockedWeapons.slice(),
      equippedWeapon:
        patch.equippedWeapon !== undefined
          ? patch.equippedWeapon
          : this.profile.equippedWeapon,
      unlockedMods:
        patch.unlockedMods !== undefined
          ? patch.unlockedMods.slice()
          : this.profile.unlockedMods.slice(),
      equippedMods:
        patch.equippedMods !== undefined
          ? cloneWeaponMods(patch.equippedMods)
          : cloneWeaponMods(this.profile.equippedMods),
      armorTier:
        patch.armorTier !== undefined ? patch.armorTier : this.profile.armorTier,
      armorDurability:
        patch.armorDurability !== undefined
          ? patch.armorDurability
          : this.profile.armorDurability,
      grenades:
        patch.grenades !== undefined ? patch.grenades : this.profile.grenades,
      goalClaimed:
        patch.goalClaimed !== undefined
          ? patch.goalClaimed
          : this.profile.goalClaimed,
      goal2Claimed:
        patch.goal2Claimed !== undefined
          ? patch.goal2Claimed
          : this.profile.goal2Claimed,
      completedGoalIds:
        patch.completedGoalIds !== undefined
          ? patch.completedGoalIds.slice()
          : this.profile.completedGoalIds.slice(),
      defeatedBosses:
        patch.defeatedBosses !== undefined
          ? patch.defeatedBosses.slice()
          : this.profile.defeatedBosses.slice(),
      unlockedVaults:
        patch.unlockedVaults !== undefined
          ? patch.unlockedVaults.slice()
          : this.profile.unlockedVaults.slice(),
      collectedTrophyIds:
        patch.collectedTrophyIds !== undefined
          ? patch.collectedTrophyIds.slice()
          : this.profile.collectedTrophyIds.slice(),
      cosmetic:
        patch.cosmetic !== undefined
          ? cloneCosmetic(patch.cosmetic)
          : cloneCosmetic(this.profile.cosmetic),
      selectedMapId:
        patch.selectedMapId !== undefined
          ? patch.selectedMapId
          : this.profile.selectedMapId,
      settledRunIds:
        patch.settledRunIds !== undefined
          ? patch.settledRunIds.slice()
          : this.profile.settledRunIds.slice(),
      appliedOpIds:
        patch.appliedOpIds !== undefined
          ? patch.appliedOpIds.slice()
          : this.profile.appliedOpIds.slice(),
      nextRunSeq:
        patch.nextRunSeq !== undefined
          ? patch.nextRunSeq
          : this.profile.nextRunSeq,
      revision:
        patch.revision !== undefined ? patch.revision : this.profile.revision,
      pendingRaidCarry:
        patch.pendingRaidCarry !== undefined
          ? clonePendingRaidCarry(patch.pendingRaidCarry)
          : clonePendingRaidCarry(this.profile.pendingRaidCarry),
      muted: patch.muted !== undefined ? patch.muted : this.profile.muted,
    };
  }

  private isWanted(itemId: ItemKind): boolean {
    return isItemWanted(
      itemId,
      this.profile.bagUpgraded,
      this.profile.goalClaimed,
      this.profile.shotgunUnlocked,
      this.profile.goal2Claimed,
      this.profile.safeboxUpgraded,
      this.profile.stashUpgraded,
    );
  }

  private isJunkStashItem(item: BagItem): boolean {
    if (item.itemId === 'medkit') {
      return false;
    }
    const def = getItemDef(item.itemId);
    if (def.rarity === 'gold') {
      return false;
    }
    if (def.isKey) {
      return false;
    }
    if (def.armorTier !== undefined) {
      return false;
    }
    if (this.isWanted(item.itemId)) {
      return false;
    }
    return true;
  }

  private isGoalCompleted(goalId: GoalId): boolean {
    if (this.profile.completedGoalIds.indexOf(goalId) !== -1) {
      return true;
    }
    if (goalId === 'bring_wrench' && this.profile.goalClaimed) {
      return true;
    }
    if (goalId === 'bring_gold' && this.profile.goal2Claimed) {
      return true;
    }
    return false;
  }

  private canClaimGoalDef(goal: GoalDef): boolean {
    if (this.isGoalCompleted(goal.id)) {
      return false;
    }
    if (goal.requiredItemId !== undefined) {
      return (
        countStashItem(this.profile.stash, goal.requiredItemId) >=
        goal.requiredCount
      );
    }
    if (goal.requiredRarity !== undefined) {
      return (
        countStashByRarity(this.profile.stash, goal.requiredRarity) >=
        goal.requiredCount
      );
    }
    if (goal.requiredBossKind !== undefined) {
      return this.profile.defeatedBosses.indexOf(goal.requiredBossKind) !== -1;
    }
    if (goal.requiredVaultMapId !== undefined) {
      return this.profile.unlockedVaults.indexOf(goal.requiredVaultMapId) !== -1;
    }
    return false;
  }

  private buildGoalViewModel(goal: GoalDef): GoalViewModel {
    const completed = this.isGoalCompleted(goal.id);
    const canClaim = !completed && this.canClaimGoalDef(goal);
    return {
      id: goal.id,
      summary: resolveGoalSummary(goal),
      completed,
      canClaim,
      rewardCashText: formatCash(goal.rewardCash),
      actionLabel: completed ? COPY_BUTTONS.done : COPY_BUTTONS.claim,
    };
  }

  private syncWorldLoadout(): void {
    this.world.applyLoadout(this.buildLoadout([], this.screen === 'raid'));
  }

  private ensureWorldLoadoutSynced(): void {
    const snap = this.world.getSnapshot();
    if (
      snap.player.weaponId === undefined ||
      snap.player.cosmetic === undefined
    ) {
      this.syncWorldLoadout();
    }
  }

  private loadInitialProfile(): ProfileState {
    try {
      const raw = this.storage.read(PROFILE_STORAGE_KEY);
      if (raw === null) {
        return createDefaultProfile();
      }
      if (typeof raw !== 'string') {
        this._isReadOnlyLocked = true;
        return createDefaultProfile();
      }
      return parseAndValidateProfile(raw);
    } catch {
      this._isReadOnlyLocked = true;
      return createDefaultProfile();
    }
  }

  private mergeExternalProfileProgress(
    external: ProfileState,
    prevLocal: ProfileState,
    localNext: ProfileState,
  ): ProfileState {
    const stashUpgraded = external.stashUpgraded || localNext.stashUpgraded;
    const stashCap = stashUpgraded ? UPGRADED_STASH_CAPACITY : STASH_CAPACITY;
    const cashDelta = localNext.cash - prevLocal.cash;
    let nextCash = Math.max(0, external.cash + cashDelta);

    // Compute local stash removals and additions relative to prevLocal
    const localNextByUid: Record<string, BagItem> = {};
    for (let i = 0; i < localNext.stash.length; i += 1) {
      const it = localNext.stash[i]!;
      localNextByUid[it.uid] = it;
    }
    const prevLocalByUid: Record<string, BagItem> = {};
    for (let i = 0; i < prevLocal.stash.length; i += 1) {
      const it = prevLocal.stash[i]!;
      prevLocalByUid[it.uid] = it;
    }

    const mergedStash: BagItem[] = [];
    for (let i = 0; i < external.stash.length; i += 1) {
      const extItem = external.stash[i]!;
      const prevItem = prevLocalByUid[extItem.uid];
      if (prevItem !== undefined) {
        const afterItem = localNextByUid[extItem.uid];
        if (afterItem === undefined) {
          // Locally removed/consumed
          continue;
        }
        const deltaCount = afterItem.count - prevItem.count;
        const nextCount = extItem.count + deltaCount;
        if (nextCount > 0) {
          mergedStash.push({
            uid: extItem.uid,
            itemId: extItem.itemId,
            count: nextCount,
          });
        }
      } else {
        mergedStash.push({
          uid: extItem.uid,
          itemId: extItem.itemId,
          count: extItem.count,
        });
      }
    }

    // Append items newly added locally
    for (let i = 0; i < localNext.stash.length; i += 1) {
      const it = localNext.stash[i]!;
      if (prevLocalByUid[it.uid] === undefined) {
        if (mergedStash.length < stashCap) {
          mergedStash.push({
            uid: makeUniqueStashUid(it.uid, 'mrg', mergedStash),
            itemId: it.itemId,
            count: it.count,
          });
        } else {
          nextCash += getItemDef(it.itemId).value * it.count;
        }
      }
    }

    const armorChanged =
      localNext.armorTier !== prevLocal.armorTier ||
      localNext.armorDurability !== prevLocal.armorDurability;
    const grenadesChanged = localNext.grenades !== prevLocal.grenades;
    const weaponChanged = localNext.equippedWeapon !== prevLocal.equippedWeapon;
    const modsChanged =
      localNext.equippedMods.optic !== prevLocal.equippedMods.optic ||
      localNext.equippedMods.extMag !== prevLocal.equippedMods.extMag ||
      localNext.equippedMods.silencer !== prevLocal.equippedMods.silencer;
    const cosmeticChanged =
      localNext.cosmetic.featherColor !== prevLocal.cosmetic.featherColor ||
      localNext.cosmetic.helmetStyle !== prevLocal.cosmetic.helmetStyle;
    const mapChanged = localNext.selectedMapId !== prevLocal.selectedMapId;
    const mutedChanged = localNext.muted !== prevLocal.muted;
    const carryChanged =
      localNext.pendingRaidCarry !== prevLocal.pendingRaidCarry;

    return {
      schemaVersion: 2,
      cash: nextCash,
      stash: mergedStash,
      stashUpgraded,
      bagUpgraded: external.bagUpgraded || localNext.bagUpgraded,
      safeboxUpgraded: external.safeboxUpgraded || localNext.safeboxUpgraded,
      shotgunUnlocked: external.shotgunUnlocked || localNext.shotgunUnlocked,
      unlockedWeapons: mergeUniqueStrings(
        external.unlockedWeapons,
        localNext.unlockedWeapons,
      ),
      equippedWeapon: weaponChanged
        ? localNext.equippedWeapon
        : external.equippedWeapon,
      unlockedMods: mergeUniqueStrings(
        external.unlockedMods,
        localNext.unlockedMods,
      ),
      equippedMods: cloneWeaponMods(
        modsChanged ? localNext.equippedMods : external.equippedMods,
      ),
      armorTier: armorChanged ? localNext.armorTier : external.armorTier,
      armorDurability: armorChanged
        ? localNext.armorDurability
        : external.armorDurability,
      grenades: grenadesChanged ? localNext.grenades : external.grenades,
      goalClaimed: external.goalClaimed || localNext.goalClaimed,
      goal2Claimed: external.goal2Claimed || localNext.goal2Claimed,
      completedGoalIds: mergeUniqueStrings(
        external.completedGoalIds,
        localNext.completedGoalIds,
      ),
      defeatedBosses: mergeUniqueStrings(
        external.defeatedBosses,
        localNext.defeatedBosses,
      ),
      unlockedVaults: mergeUniqueStrings(
        external.unlockedVaults,
        localNext.unlockedVaults,
      ),
      collectedTrophyIds: mergeUniqueStrings(
        external.collectedTrophyIds,
        localNext.collectedTrophyIds,
      ),
      cosmetic: cloneCosmetic(
        cosmeticChanged ? localNext.cosmetic : external.cosmetic,
      ),
      selectedMapId: mapChanged
        ? localNext.selectedMapId
        : external.selectedMapId,
      settledRunIds: trimIdList(
        mergeUniqueStrings(external.settledRunIds, localNext.settledRunIds),
        MAX_SETTLED_RUN_IDS,
      ),
      appliedOpIds: trimIdList(
        mergeUniqueStrings(external.appliedOpIds, localNext.appliedOpIds),
        MAX_APPLIED_OP_IDS,
      ),
      nextRunSeq: Math.max(external.nextRunSeq, localNext.nextRunSeq),
      revision: Math.max(external.revision, localNext.revision),
      pendingRaidCarry: clonePendingRaidCarry(
        carryChanged ? localNext.pendingRaidCarry : external.pendingRaidCarry,
      ),
      muted: mutedChanged ? localNext.muted : external.muted,
    };
  }

  private makeOpConflictResolver(
    prevProfile: ProfileState,
    opId?: string,
  ): (external: ProfileState) => ProfileState | null {
    const localNext = this.profile;
    const cashDelta = localNext.cash - prevProfile.cash;
    return (external: ProfileState): ProfileState | null => {
      if (
        typeof opId === 'string' &&
        opId.length > 0 &&
        external.appliedOpIds.indexOf(opId) !== -1
      ) {
        return null;
      }
      if (cashDelta < 0 && external.cash + cashDelta < 0) {
        return null;
      }
      return this.mergeExternalProfileProgress(external, prevProfile, localNext);
    };
  }

  /**
   * Atomic persistence with strict rollback on write error and multi-tab revision
   * conflict protection (P1-03). Returns `true` iff storage write succeeded.
   */
  private persist(
    prevProfile: ProfileState,
    resolveConflict?: (external: ProfileState) => ProfileState | null,
  ): boolean {
    if (this._isReadOnlyLocked) {
      this.profile = prevProfile;
      return false;
    }

    let candidate = this.profile;
    let nextRevision = prevProfile.revision + 1;

    try {
      const externalRaw = this.storage.read(PROFILE_STORAGE_KEY);
      if (externalRaw !== null) {
        if (typeof externalRaw !== 'string') {
          throw new Error('Invalid external profile payload');
        }
        const external = parseAndValidateProfile(externalRaw);
        if (external.revision > prevProfile.revision) {
          if (resolveConflict !== undefined) {
            const merged = resolveConflict(external);
            if (merged === null) {
              this.profile = external;
              return false;
            }
            candidate = merged;
          } else {
            candidate = this.mergeExternalProfileProgress(
              external,
              prevProfile,
              this.profile,
            );
          }
          nextRevision = Math.max(prevProfile.revision, external.revision) + 1;
        }
      }
    } catch {
      this._isReadOnlyLocked = true;
      this.profile = prevProfile;
      return false;
    }

    const toWrite: ProfileState = {
      ...candidate,
      revision: nextRevision,
    };

    try {
      this.storage.write(PROFILE_STORAGE_KEY, JSON.stringify(toWrite));
      this.profile = toWrite;
      return true;
    } catch {
      this._isReadOnlyLocked = true;
      this.profile = prevProfile;
      return false;
    }
  }

  /**
   * Reconciles a persisted `pendingRaidCarry` left behind by a hard-closed mid-raid session.
   * Returns carried keys, medkits, and auto-equipped stash armor if stash has space, then clears carry.
   */
  private reconcilePendingCarryOnStartup(): void {
    const carry = this.profile.pendingRaidCarry;
    if (this._isReadOnlyLocked || carry === null) {
      return;
    }
    const prevProfile = this.profile;
    const stashCap = this.getStashCapacity();
    const nextStash = cloneBagItems(this.profile.stash);
    let nextArmorTier: ArmorTier = this.profile.armorTier;
    let nextArmorDurability = this.profile.armorDurability;

    for (let i = 0; i < carry.carriedKeys.length; i += 1) {
      const keyItem = carry.carriedKeys[i]!;
      returnItemToStash(nextStash, keyItem.itemId, keyItem.count, keyItem.uid, stashCap);
    }
    for (let i = 0; i < carry.carriedMedkits.length; i += 1) {
      const medItem = carry.carriedMedkits[i]!;
      returnItemToStash(nextStash, medItem.itemId, medItem.count, medItem.uid, stashCap);
    }
    if (carry.autoArmorFromStashUid !== null && carry.autoArmorTier > 0) {
      const armorItemId = armorTierToItemId(carry.autoArmorTier);
      if (
        armorItemId !== null &&
        returnItemToStash(
          nextStash,
          armorItemId,
          1,
          carry.autoArmorFromStashUid,
          stashCap,
        )
      ) {
        nextArmorTier = 0;
        nextArmorDurability = 0;
      }
    }

    this.profile = this.withProfile({
      stash: nextStash,
      armorTier: nextArmorTier,
      armorDurability: nextArmorDurability,
      pendingRaidCarry: null,
    });
    this.persist(prevProfile);
  }

  private enqueueEvents(events: readonly SimEvent[]): void {
    for (let i = 0; i < events.length; i += 1) {
      this.pendingImmediateEvents.push(events[i]!);
    }
  }

  private resetWorld(
    seed: number,
    mapId: MapId,
    carriedKeys: KeyItemId[] = [],
    forRaid = false,
    carriedMedkits = 0,
    runId?: string,
  ): void {
    this.world.reset(
      seed,
      mapId,
      this.buildLoadout(carriedKeys, forRaid, carriedMedkits, runId),
    );
    this.ensureWorldLoadoutSynced();
  }

  /**
   * Reconciles an unsettled mid-raid abort (Pause -> Hideout or mid-raid Redeploy):
   * - Writes back ACTUAL remaining equipped armor durability (broken -> 0/0, never restores pre-raid armor).
   * - Writes back ACTUAL remaining player-owned grenades (free starter grenade stays 0; never restores thrown grenades).
   * - Returns unspent carried keys, medkits, and undamaged auto-equipped stash armor; damaged/broken auto-armor
   *   keeps remaining durability or drops cleanly without restoring an undamaged copy.
   * - Clears `pendingRaidCarry = null`.
   */
  private reclaimUnsettledRaidCarry(persistNow: boolean): boolean {
    if (
      this._isReadOnlyLocked ||
      this.screen !== 'raid' ||
      this.settlementRecorded ||
      this.profile.pendingRaidCarry === null
    ) {
      return false;
    }

    const carry = this.profile.pendingRaidCarry;
    const snap = this.world.getSnapshot();
    if (snap.phase !== 'playing') {
      return false;
    }

    const prevProfile = this.profile;
    const allHeld = snap.player.bag.concat(snap.player.safebox ?? []);
    const stashCap = this.getStashCapacity();
    const nextStash = cloneBagItems(this.profile.stash);

    // 1. Return unspent carried keys
    for (let k = 0; k < carry.carriedKeys.length; k += 1) {
      const carriedKey = carry.carriedKeys[k]!;
      let hasCarriedKey = false;
      for (let i = 0; i < allHeld.length; i += 1) {
        const it = allHeld[i]!;
        if (
          it.itemId === carriedKey.itemId &&
          it.uid.indexOf('carried_key_') === 0 &&
          it.count > 0
        ) {
          hasCarriedKey = true;
          break;
        }
      }
      if (hasCarriedKey) {
        returnItemToStash(
          nextStash,
          carriedKey.itemId,
          carriedKey.count,
          carriedKey.uid,
          stashCap,
        );
      }
    }

    // 2. Return unspent carried medkits
    if (carry.carriedMedkits.length > 0) {
      let remainingCarriedMedkits = 0;
      for (let i = 0; i < allHeld.length; i += 1) {
        const it = allHeld[i]!;
        if (
          it.itemId === 'medkit' &&
          it.uid.indexOf('carried_medkit_') === 0 &&
          it.count > 0
        ) {
          remainingCarriedMedkits += it.count;
        }
      }
      const toReturn = Math.min(
        carry.carriedMedkits.length,
        remainingCarriedMedkits,
      );
      for (let m = 0; m < toReturn; m += 1) {
        const orig = carry.carriedMedkits[m]!;
        returnItemToStash(nextStash, 'medkit', 1, orig.uid, stashCap);
      }
    }

    // 3. Write back ACTUAL remaining armor (no free repair or undamaged clone on abort)
    const liveTierRaw: ArmorTier = isValidArmorTier(snap.player.armorTier)
      ? snap.player.armorTier
      : 0;
    const liveMaxDur = ARMOR_SPECS[liveTierRaw].maxDurability;
    const liveDur =
      liveTierRaw > 0
        ? clamp(snap.player.armorDurability, 0, liveMaxDur)
        : 0;
    const effectiveLiveTier: ArmorTier = liveDur > 0 ? liveTierRaw : 0;
    const effectiveLiveDur = liveDur > 0 ? liveDur : 0;

    let nextArmorTier: ArmorTier = 0;
    let nextArmorDurability = 0;

    if (carry.autoArmorFromStashUid !== null && carry.autoArmorTier > 0) {
      const fullDur = ARMOR_SPECS[carry.autoArmorTier].maxDurability;
      const armorItemId = armorTierToItemId(carry.autoArmorTier);
      const undamaged =
        effectiveLiveTier === carry.autoArmorTier &&
        effectiveLiveDur >= fullDur;
      if (
        undamaged &&
        armorItemId !== null &&
        returnItemToStash(
          nextStash,
          armorItemId,
          1,
          carry.autoArmorFromStashUid,
          stashCap,
        )
      ) {
        nextArmorTier = 0;
        nextArmorDurability = 0;
      } else if (effectiveLiveTier === 0 || effectiveLiveDur <= 0) {
        nextArmorTier = 0;
        nextArmorDurability = 0;
      } else if (effectiveLiveTier === carry.autoArmorTier) {
        nextArmorTier = carry.autoArmorTier;
        nextArmorDurability = Math.min(carry.autoArmorDurability, effectiveLiveDur);
      } else if (effectiveLiveTier < carry.autoArmorTier) {
        nextArmorTier = effectiveLiveTier;
        nextArmorDurability = effectiveLiveDur;
      } else {
        nextArmorTier = carry.autoArmorTier;
        nextArmorDurability = Math.min(carry.autoArmorDurability, effectiveLiveDur);
      }
    } else if (carry.equippedArmorTier > 0) {
      if (effectiveLiveTier === 0 || effectiveLiveDur <= 0) {
        nextArmorTier = 0;
        nextArmorDurability = 0;
      } else if (effectiveLiveTier === carry.equippedArmorTier) {
        nextArmorTier = carry.equippedArmorTier;
        nextArmorDurability = Math.min(
          carry.equippedArmorDurability,
          effectiveLiveDur,
        );
      } else if (effectiveLiveTier < carry.equippedArmorTier) {
        nextArmorTier = effectiveLiveTier;
        nextArmorDurability = effectiveLiveDur;
      } else {
        // Player looted higher-tier armor mid-raid; aborting never upgrades or repairs pre-raid armor
        nextArmorTier = carry.equippedArmorTier;
        nextArmorDurability = carry.equippedArmorDurability;
      }
    }

    // 4. Write back ACTUAL remaining player-owned grenades (starter grenade cannot be farmed!)
    const liveGrenades = clamp(
      Math.floor(snap.player.grenades ?? 0),
      0,
      MAX_CARRIED_GRENADES,
    );
    const nextGrenades = carry.grantedStarterGrenade
      ? 0
      : Math.min(carry.playerGrenadesTaken, liveGrenades);

    this.profile = this.withProfile({
      stash: nextStash,
      armorTier: nextArmorTier,
      armorDurability: nextArmorDurability,
      grenades: nextGrenades,
      pendingRaidCarry: null,
    });

    if (persistNow) {
      return this.persist(prevProfile);
    }
    return true;
  }

  dismissTitleCover(): void {
    if (!this.titleCoverVisible) {
      return;
    }
    this.titleCoverVisible = false;
    const snap = this.world.getSnapshot();
    this.pendingImmediateEvents.push({
      type: 'goose_honk',
      kind: 'dodge',
      x: snap.player.x,
      z: snap.player.z,
      isPlayer: true,
      occluded: false,
    });
  }

  enterHideout(): void {
    if (this.screen === 'raid' && !this.settlementRecorded) {
      this.reclaimUnsettledRaidCarry(true);
    }
    this.settlementRecorded = false;
    this.titleCoverVisible = false;
    this.paused = false;
    this.hideoutOverlay = null;
    this.pendingConfirmSellUid = null;
    this.lastSettlement = null;
    this.screen = 'hideout';
    this.currentMapId = 'hideout_yard';
    this.resetWorld(this.currentSeed, 'hideout_yard', [], false, 0);
  }

  selectRaidMap(mapId: RaidMapId): void {
    if (!isValidRaidMapId(mapId)) {
      return;
    }
    if (this.profile.selectedMapId === mapId) {
      return;
    }
    const prevProfile = this.profile;
    this.profile = this.withProfile({ selectedMapId: mapId });
    this.persist(prevProfile, (external) => ({
      ...cloneProfile(external),
      selectedMapId: mapId,
    }));
  }

  deployRaid(seed?: number, mapId?: RaidMapId): void {
    const prevProfileBeforeReclaim = this.profile;
    if (this.screen === 'raid' && !this.settlementRecorded) {
      this.reclaimUnsettledRaidCarry(false);
    }
    this.settlementRecorded = false;

    let targetMapId: RaidMapId = this.profile.selectedMapId;
    let nextSelectedMapId: RaidMapId = this.profile.selectedMapId;

    if (mapId !== undefined && isValidRaidMapId(mapId)) {
      targetMapId = mapId;
      if (this.profile.selectedMapId !== mapId) {
        nextSelectedMapId = mapId;
      }
    }

    const resolvedSeed =
      seed !== undefined ? seed : nextDeterministicSeed(this.currentSeed);
    const runSeq = this.profile.nextRunSeq;
    const runId = `run_${runSeq}_${resolvedSeed}`;

    // Record player's pre-raid equipped armor & owned grenades before stash auto-equip
    const preEquippedArmorTier: ArmorTier = this.profile.armorTier;
    const preEquippedArmorDurability = this.profile.armorDurability;
    const ownedGrenades = clamp(
      Math.floor(this.profile.grenades),
      0,
      MAX_CARRIED_GRENADES,
    );
    const grantedStarterGrenade = ownedGrenades === 0;
    const playerGrenadesTaken = ownedGrenades;

    // Conservation withdrawals: at most 1 matching vault key, 1 tactical medkit,
    // and highest-tier stash armor when player currently has armorTier === 0.
    const carriedKeyItems: BagItem[] = [];
    const carriedMedkitItems: BagItem[] = [];
    let workingStash: BagItem[] = cloneBagItems(this.profile.stash);
    let stashModified = false;
    let nextArmorTier: ArmorTier = preEquippedArmorTier;
    let nextArmorDurability = preEquippedArmorDurability;
    let autoArmorFromStashUid: string | null = null;
    let autoArmorTier: ArmorTier = 0;
    let autoArmorDurability = 0;

    if (!this._isReadOnlyLocked) {
      const preferredKey = getPreferredKeyForMap(targetMapId);
      const keyResult = withdrawOneStashItem(workingStash, preferredKey);
      if (keyResult !== null) {
        carriedKeyItems.push(keyResult.withdrawn);
        workingStash = keyResult.nextStash;
        stashModified = true;
      }

      const medkitResult = withdrawOneStashItem(workingStash, 'medkit');
      if (medkitResult !== null) {
        carriedMedkitItems.push(medkitResult.withdrawn);
        workingStash = medkitResult.nextStash;
        stashModified = true;
      }

      if (nextArmorTier === 0) {
        const armorCandidates: readonly {
          readonly itemId: 'armor_1' | 'armor_2' | 'armor_3';
          readonly tier: 1 | 2 | 3;
        }[] = [
          { itemId: 'armor_3', tier: 3 },
          { itemId: 'armor_2', tier: 2 },
          { itemId: 'armor_1', tier: 1 },
        ];
        for (let i = 0; i < armorCandidates.length; i += 1) {
          const cand = armorCandidates[i]!;
          const armorResult = withdrawOneStashItem(workingStash, cand.itemId);
          if (armorResult !== null) {
            workingStash = armorResult.nextStash;
            nextArmorTier = cand.tier;
            nextArmorDurability = ARMOR_SPECS[cand.tier].maxDurability;
            autoArmorFromStashUid = armorResult.withdrawn.uid;
            autoArmorTier = cand.tier;
            autoArmorDurability = nextArmorDurability;
            stashModified = true;
            break;
          }
        }
      }
    }

    const pendingRaidCarry: PendingRaidCarry = {
      runId,
      equippedArmorTier: preEquippedArmorTier,
      equippedArmorDurability: preEquippedArmorDurability,
      autoArmorFromStashUid,
      autoArmorTier,
      autoArmorDurability,
      playerGrenadesTaken,
      grantedStarterGrenade,
      carriedKeys: cloneBagItems(carriedKeyItems),
      carriedMedkits: cloneBagItems(carriedMedkitItems),
    };

    let effectiveRunId = runId;
    if (!this._isReadOnlyLocked) {
      this.profile = this.withProfile({
        selectedMapId: nextSelectedMapId,
        stash: stashModified ? workingStash : undefined,
        armorTier: nextArmorTier,
        armorDurability: nextArmorDurability,
        nextRunSeq: runSeq + 1,
        pendingRaidCarry,
      });
      const ok = this.persist(prevProfileBeforeReclaim, (external) => {
        const merged = this.mergeExternalProfileProgress(
          external,
          prevProfileBeforeReclaim,
          this.profile,
        );
        const conflictSeq = Math.max(runSeq, external.nextRunSeq);
        const conflictRunId = `run_${conflictSeq}_${resolvedSeed}`;
        return {
          ...merged,
          nextRunSeq: conflictSeq + 1,
          pendingRaidCarry: {
            ...clonePendingRaidCarry(pendingRaidCarry)!,
            runId: conflictRunId,
          },
        };
      });
      if (ok && this.profile.pendingRaidCarry !== null) {
        effectiveRunId = this.profile.pendingRaidCarry.runId;
      } else if (!ok) {
        carriedKeyItems.length = 0;
        carriedMedkitItems.length = 0;
      }
    }

    const carriedKeys: KeyItemId[] = [];
    for (let i = 0; i < carriedKeyItems.length; i += 1) {
      carriedKeys.push(carriedKeyItems[i]!.itemId as KeyItemId);
    }
    const carriedMedkits = carriedMedkitItems.length;

    this.currentSeed = resolvedSeed;
    this.titleCoverVisible = false;
    this.paused = false;
    this.hideoutOverlay = null;
    this.pendingConfirmSellUid = null;
    this.lastSettlement = null;
    this.screen = 'raid';
    this.currentMapId = targetMapId;
    this.resetWorld(
      this.currentSeed,
      targetMapId,
      carriedKeys,
      true,
      carriedMedkits,
      effectiveRunId,
    );
  }

  drainEvents(): readonly SimEvent[] {
    if (this.pendingImmediateEvents.length === 0) {
      return [];
    }
    return this.pendingImmediateEvents.splice(0);
  }

  step(dt: number, input: PlayerInput): readonly SimEvent[] {
    const immediate =
      this.pendingImmediateEvents.length > 0
        ? this.pendingImmediateEvents.splice(0)
        : [];

    if (this.paused || this.screen === 'settlement') {
      return immediate;
    }

    if (this.screen === 'hideout') {
      if (this.titleCoverVisible) {
        const coverIdleInput: PlayerInput = {
          moveX: 0,
          moveZ: 0,
          aimX: input.aimX,
          aimZ: input.aimZ,
          firing: false,
          rollPressed: false,
          reloadPressed: false,
          interactPressed: false,
          healPressed: false,
          grenadePressed: false,
        };
        const worldEvents = this.world.step(dt, coverIdleInput);
        return immediate.length === 0 ? worldEvents : immediate.concat(worldEvents);
      }

      if (this.hideoutOverlay !== null) {
        if (Math.abs(input.moveX) > 0.15 || Math.abs(input.moveZ) > 0.15) {
          this.closeHideoutOverlay();
        }
      }

      if (input.interactPressed && this.hideoutOverlay === null) {
        const prompt = this.world.getSnapshot().interactPrompt;
        if (prompt !== null && isHideoutStationPrompt(prompt.kind)) {
          this.openHideoutStation(prompt.kind);
        }
      }

      const hideoutInput: PlayerInput = {
        moveX: this.hideoutOverlay !== null ? 0 : input.moveX,
        moveZ: this.hideoutOverlay !== null ? 0 : input.moveZ,
        aimX: input.aimX,
        aimZ: input.aimZ,
        firing: false,
        rollPressed: this.hideoutOverlay !== null ? false : input.rollPressed,
        reloadPressed: false,
        interactPressed: false,
        healPressed: false,
        grenadePressed: false,
      };

      const worldEvents = this.world.step(dt, hideoutInput);
      return immediate.length === 0 ? worldEvents : immediate.concat(worldEvents);
    }

    // Raid simulation step
    const worldEvents = this.world.step(dt, input);
    const snap = this.world.getSnapshot();
    if (snap.phase !== 'playing' && snap.settlement !== null) {
      this.commitRunSettlement();
    }

    return immediate.length === 0 ? worldEvents : immediate.concat(worldEvents);
  }

  takeLootSlot(slotUid: string): boolean {
    if (this.screen !== 'raid' || this.paused) {
      return false;
    }
    const snap = this.world.getSnapshot();
    const containerId = snap.player.openContainerId;
    if (containerId === null) {
      return false;
    }
    const events = this.world.takeLootSlot(containerId, slotUid);
    if (events.length === 0) {
      return false;
    }
    this.enqueueEvents(events);
    return true;
  }

  takeAllRevealedLoot(): readonly TakenLootEntry[] {
    if (this.screen !== 'raid' || this.paused) {
      return [];
    }
    const snap = this.world.getSnapshot();
    if (snap.phase !== 'playing') {
      return [];
    }
    const containerId = snap.player.openContainerId;
    if (containerId === null) {
      return [];
    }
    let container = null;
    for (let i = 0; i < snap.containers.length; i += 1) {
      if (snap.containers[i]!.id === containerId) {
        container = snap.containers[i]!;
        break;
      }
    }
    if (container === null) {
      return [];
    }

    const taken: TakenLootEntry[] = [];
    for (let i = 0; i < container.slots.length; i += 1) {
      const slot = container.slots[i]!;
      if (!slot.revealed || slot.taken) {
        continue;
      }
      if (this.takeLootSlot(slot.uid)) {
        taken.push({ uid: slot.uid, itemId: slot.itemId });
      }
    }
    return taken;
  }

  takeLootSlotToSafebox(slotUid: string): boolean {
    if (this.screen !== 'raid' || this.paused) {
      return false;
    }
    const snap = this.world.getSnapshot();
    const containerId = snap.player.openContainerId;
    if (containerId === null) {
      return false;
    }
    const events = this.world.takeLootSlotToSafebox(slotUid, containerId);
    if (events.length === 0) {
      return false;
    }
    this.enqueueEvents(events);
    return true;
  }

  moveBagToSafebox(uid: string): boolean {
    if (this.screen !== 'raid' || this.paused) {
      return false;
    }
    return this.world.moveBagToSafebox(uid);
  }

  moveSafeboxToBag(uid: string): boolean {
    if (this.screen !== 'raid' || this.paused) {
      return false;
    }
    return this.world.moveSafeboxToBag(uid);
  }

  useQuickHeal(itemId?: 'bandage' | 'medkit' | 'biscuit'): boolean {
    if (this.screen !== 'raid' || this.paused) {
      return false;
    }
    const events = this.world.useQuickHeal(itemId);
    if (events.length === 0) {
      return false;
    }
    this.enqueueEvents(events);
    return true;
  }

  throwGrenade(): boolean {
    if (this.screen !== 'raid' || this.paused) {
      return false;
    }
    const events = this.world.throwGrenade();
    if (events.length === 0) {
      return false;
    }
    this.enqueueEvents(events);
    return true;
  }

  closeContainer(): void {
    if (this.screen === 'raid') {
      this.world.closeContainer();
    }
  }

  interactNearest(): boolean {
    if (this.paused || this.screen === 'settlement') {
      return false;
    }
    const snap = this.world.getSnapshot();
    const prompt = snap.interactPrompt;
    if (prompt === null) {
      return false;
    }

    if (this.screen === 'hideout') {
      if (isHideoutStationPrompt(prompt.kind)) {
        this.openHideoutStation(prompt.kind);
        return true;
      }
      return false;
    }

    // Raid interactions
    if (prompt.kind === 'door') {
      const events = this.world.toggleDoor(prompt.targetId);
      if (events.length === 0) {
        return false;
      }
      this.enqueueEvents(events);
      return true;
    }

    if (prompt.kind === 'container') {
      if (snap.player.openContainerId === prompt.targetId) {
        return true;
      }
      const opened = this.world.openContainer(prompt.targetId);
      if (!opened) {
        return false;
      }
      // Flush world's queued container_opened event at dt=0 without advancing simulation time,
      // ensuring drainEvents() receives it immediately and step() will never duplicate it.
      const flushed = this.world.step(0, IDLE_INPUT);
      if (flushed.length > 0) {
        this.enqueueEvents(flushed);
      }
      return true;
    }

    return false;
  }

  openHideoutStation(kind: HideoutStationKind): void {
    if (this.screen !== 'hideout') {
      return;
    }
    this.titleCoverVisible = false;
    this.pendingConfirmSellUid = null;
    if (kind === 'deploy_gate') {
      this.hideoutOverlay = 'deploy';
      return;
    }
    this.hideoutOverlay = kind;
  }

  closeHideoutOverlay(): void {
    this.hideoutOverlay = null;
    this.pendingConfirmSellUid = null;
  }

  sellStashItem(uid: string, opId?: string): boolean {
    if (this._isReadOnlyLocked || this.hasAppliedOp(opId)) {
      return false;
    }

    let target: BagItem | null = null;
    for (let i = 0; i < this.profile.stash.length; i += 1) {
      const item = this.profile.stash[i]!;
      if (item.uid === uid) {
        target = item;
        break;
      }
    }
    if (target === null) {
      return false;
    }

    const def = getItemDef(target.itemId);
    const needsConfirm = this.isWanted(target.itemId) || def.rarity === 'gold';
    if (needsConfirm && this.pendingConfirmSellUid !== uid) {
      this.pendingConfirmSellUid = uid;
      return false;
    }

    const gain = def.value * target.count;
    const nextStash: BagItem[] = [];
    for (let i = 0; i < this.profile.stash.length; i += 1) {
      const item = this.profile.stash[i]!;
      if (item.uid !== uid) {
        nextStash.push({ uid: item.uid, itemId: item.itemId, count: item.count });
      }
    }

    const prevProfile = this.profile;
    this.profile = this.withProfile({
      cash: this.profile.cash + gain,
      stash: nextStash,
      appliedOpIds: this.appendAppliedOp(opId),
    });
    if (!this.persist(prevProfile, this.makeOpConflictResolver(prevProfile, opId))) {
      return false;
    }
    this.pendingConfirmSellUid = null;
    this.pendingImmediateEvents.push({ type: 'cash_sell', amount: gain });
    return true;
  }

  clearJunkStash(opId?: string): number {
    if (this._isReadOnlyLocked || this.hasAppliedOp(opId)) {
      return 0;
    }

    const kept: BagItem[] = [];
    let soldCount = 0;
    let totalGain = 0;

    for (let i = 0; i < this.profile.stash.length; i += 1) {
      const item = this.profile.stash[i]!;
      if (this.isJunkStashItem(item)) {
        soldCount += 1;
        totalGain += getItemDef(item.itemId).value * item.count;
      } else {
        kept.push({ uid: item.uid, itemId: item.itemId, count: item.count });
      }
    }

    if (soldCount === 0) {
      return 0;
    }

    const prevProfile = this.profile;
    this.profile = this.withProfile({
      cash: this.profile.cash + totalGain,
      stash: kept,
      appliedOpIds: this.appendAppliedOp(opId),
    });
    if (!this.persist(prevProfile, this.makeOpConflictResolver(prevProfile, opId))) {
      return 0;
    }
    this.pendingConfirmSellUid = null;
    this.pendingImmediateEvents.push({ type: 'cash_sell', amount: totalGain });
    return soldCount;
  }

  private resolveGrenadePackTerms(offer: MerchantOfferDef): {
    readonly qty: number;
    readonly price: number;
    readonly label: string;
  } {
    const fullQty = offer.quantity ?? 2;
    const room = Math.max(0, MAX_CARRIED_GRENADES - this.profile.grenades);
    if (room === 1 && fullQty >= 2) {
      return {
        qty: 1,
        price: Math.floor(offer.price / 2),
        label: '手雷×1',
      };
    }
    return {
      qty: fullQty,
      price: offer.price,
      label: offer.label,
    };
  }

  buyMerchantOffer(offerId: MerchantOfferId, opId?: string): boolean {
    if (this._isReadOnlyLocked || this.hasAppliedOp(opId)) {
      return false;
    }

    const offer = findMerchantOffer(offerId);
    if (offer === null) {
      return false;
    }
    const effectivePrice =
      offer.id === 'buy_grenade_pack'
        ? this.resolveGrenadePackTerms(offer).price
        : offer.price;
    if (this.profile.cash < effectivePrice) {
      return false;
    }

    // 1. Weapon purchase
    if (offer.weaponId !== undefined) {
      if (this.profile.unlockedWeapons.indexOf(offer.weaponId) !== -1) {
        return false;
      }
      const prevProfile = this.profile;
      const nextUnlocked = this.profile.unlockedWeapons.concat([offer.weaponId]);
      this.profile = this.withProfile({
        cash: this.profile.cash - offer.price,
        unlockedWeapons: nextUnlocked,
        equippedWeapon: offer.weaponId,
        shotgunUnlocked:
          this.profile.shotgunUnlocked || offer.weaponId === 'pump_shotgun',
        appliedOpIds: this.appendAppliedOp(opId),
      });
      if (!this.persist(prevProfile, this.makeOpConflictResolver(prevProfile, opId))) {
        return false;
      }
      this.pendingConfirmSellUid = null;
      this.pendingImmediateEvents.push({ type: 'upgrade_stamp' });
      if (this.screen === 'hideout') {
        this.syncWorldLoadout();
      }
      return true;
    }

    // 2. Weapon mod purchase
    if (offer.modId !== undefined) {
      if (this.profile.unlockedMods.indexOf(offer.modId) !== -1) {
        return false;
      }
      const prevProfile = this.profile;
      const nextMods = cloneWeaponMods(this.profile.equippedMods);
      if (offer.modId === 'optic') {
        nextMods.optic = true;
      } else if (offer.modId === 'ext_mag') {
        nextMods.extMag = true;
      } else if (offer.modId === 'silencer') {
        nextMods.silencer = true;
      }
      this.profile = this.withProfile({
        cash: this.profile.cash - offer.price,
        unlockedMods: this.profile.unlockedMods.concat([offer.modId]),
        equippedMods: nextMods,
        appliedOpIds: this.appendAppliedOp(opId),
      });
      if (!this.persist(prevProfile, this.makeOpConflictResolver(prevProfile, opId))) {
        return false;
      }
      this.pendingConfirmSellUid = null;
      this.pendingImmediateEvents.push({ type: 'upgrade_stamp' });
      if (this.screen === 'hideout') {
        this.syncWorldLoadout();
      }
      return true;
    }

    // 3. Armor purchase (strictly forbid downgrading damaged higher-tier armor)
    if (offer.armorTier !== undefined) {
      if (this.profile.armorTier > offer.armorTier) {
        return false;
      }
      const currentMaxDur = ARMOR_SPECS[this.profile.armorTier].maxDurability;
      if (
        this.profile.armorTier === offer.armorTier &&
        this.profile.armorDurability >= currentMaxDur
      ) {
        return false;
      }
      const prevProfile = this.profile;
      const targetMaxDur = ARMOR_SPECS[offer.armorTier].maxDurability;
      this.profile = this.withProfile({
        cash: this.profile.cash - offer.price,
        armorTier: offer.armorTier,
        armorDurability: targetMaxDur,
        appliedOpIds: this.appendAppliedOp(opId),
      });
      if (!this.persist(prevProfile, this.makeOpConflictResolver(prevProfile, opId))) {
        return false;
      }
      this.pendingConfirmSellUid = null;
      this.pendingImmediateEvents.push({ type: 'upgrade_stamp' });
      if (this.screen === 'hideout') {
        this.syncWorldLoadout();
      }
      return true;
    }

    // 4. Grenade pack purchase (prorate price to half when only 1 slot remains)
    if (offer.id === 'buy_grenade_pack') {
      if (this.profile.grenades >= MAX_CARRIED_GRENADES) {
        return false;
      }
      const prevProfile = this.profile;
      const terms = this.resolveGrenadePackTerms(offer);
      const nextGrenades = Math.min(
        MAX_CARRIED_GRENADES,
        this.profile.grenades + terms.qty,
      );
      this.profile = this.withProfile({
        cash: this.profile.cash - terms.price,
        grenades: nextGrenades,
        appliedOpIds: this.appendAppliedOp(opId),
      });
      if (!this.persist(prevProfile, this.makeOpConflictResolver(prevProfile, opId))) {
        return false;
      }
      this.pendingConfirmSellUid = null;
      this.pendingImmediateEvents.push({
        type: 'cash_sell',
        amount: terms.price,
      });
      if (this.screen === 'hideout') {
        this.syncWorldLoadout();
      }
      return true;
    }

    // 5. Consumable / Key into stash
    if (offer.itemId !== undefined) {
      const cap = this.getStashCapacity();
      if (this.profile.stash.length >= cap) {
        return false;
      }
      const prevProfile = this.profile;
      const nextStash = cloneBagItems(this.profile.stash);
      const baseUid = `merchant_${offer.itemId}_${this.merchantPurchaseSeq}`;
      const uid = makeUniqueStashUid(baseUid, 'm', nextStash);
      nextStash.push({
        uid,
        itemId: offer.itemId,
        count: offer.quantity ?? 1,
      });

      this.profile = this.withProfile({
        cash: this.profile.cash - offer.price,
        stash: nextStash,
        appliedOpIds: this.appendAppliedOp(opId),
      });
      if (!this.persist(prevProfile, this.makeOpConflictResolver(prevProfile, opId))) {
        return false;
      }
      this.merchantPurchaseSeq += 1;
      this.pendingConfirmSellUid = null;
      this.pendingImmediateEvents.push({
        type: 'cash_sell',
        amount: offer.price,
      });
      return true;
    }

    return false;
  }

  buyBagUpgrade(useCashFallback: boolean, opId?: string): boolean {
    if (this._isReadOnlyLocked || this.hasAppliedOp(opId)) {
      return false;
    }
    if (this.profile.bagUpgraded) {
      return false;
    }

    const prevProfile = this.profile;
    if (!useCashFallback) {
      const nextStash = consumeStashItems(
        this.profile.stash,
        BAG_UPGRADE_RECIPE.materialItemId,
        BAG_UPGRADE_RECIPE.materialCount,
      );
      if (nextStash === null) {
        return false;
      }
      this.profile = this.withProfile({
        stash: nextStash,
        bagUpgraded: true,
        appliedOpIds: this.appendAppliedOp(opId),
      });
    } else {
      if (this.profile.cash < BAG_UPGRADE_RECIPE.cashFallbackCost) {
        return false;
      }
      this.profile = this.withProfile({
        cash: this.profile.cash - BAG_UPGRADE_RECIPE.cashFallbackCost,
        bagUpgraded: true,
        appliedOpIds: this.appendAppliedOp(opId),
      });
    }

    if (!this.persist(prevProfile, this.makeOpConflictResolver(prevProfile, opId))) {
      return false;
    }
    this.pendingConfirmSellUid = null;
    this.pendingImmediateEvents.push({ type: 'upgrade_stamp' });
    if (this.screen === 'hideout') {
      this.syncWorldLoadout();
    }
    return true;
  }

  buyShotgunUpgrade(useCashFallback: boolean, opId?: string): boolean {
    if (this._isReadOnlyLocked || this.hasAppliedOp(opId)) {
      return false;
    }
    if (this.profile.shotgunUnlocked) {
      return false;
    }

    const prevProfile = this.profile;
    const nextUnlocked = mergeUniqueStrings(this.profile.unlockedWeapons, [
      'pump_shotgun',
    ]);

    if (!useCashFallback) {
      const nextStash = consumeStashItems(
        this.profile.stash,
        SHOTGUN_UPGRADE_RECIPE.materialItemId,
        SHOTGUN_UPGRADE_RECIPE.materialCount,
      );
      if (nextStash === null) {
        return false;
      }
      this.profile = this.withProfile({
        stash: nextStash,
        shotgunUnlocked: true,
        unlockedWeapons: nextUnlocked,
        equippedWeapon: 'pump_shotgun',
        appliedOpIds: this.appendAppliedOp(opId),
      });
    } else {
      if (this.profile.cash < SHOTGUN_UPGRADE_RECIPE.cashFallbackCost) {
        return false;
      }
      this.profile = this.withProfile({
        cash: this.profile.cash - SHOTGUN_UPGRADE_RECIPE.cashFallbackCost,
        shotgunUnlocked: true,
        unlockedWeapons: nextUnlocked,
        equippedWeapon: 'pump_shotgun',
        appliedOpIds: this.appendAppliedOp(opId),
      });
    }

    if (!this.persist(prevProfile, this.makeOpConflictResolver(prevProfile, opId))) {
      return false;
    }
    this.pendingConfirmSellUid = null;
    this.pendingImmediateEvents.push({ type: 'upgrade_stamp' });
    if (this.screen === 'hideout') {
      this.syncWorldLoadout();
    }
    return true;
  }

  buySafeboxUpgrade(useCashFallback: boolean, opId?: string): boolean {
    if (this._isReadOnlyLocked || this.hasAppliedOp(opId)) {
      return false;
    }
    if (this.profile.safeboxUpgraded) {
      return false;
    }

    const prevProfile = this.profile;
    if (!useCashFallback) {
      const nextStash = consumeStashItems(
        this.profile.stash,
        SAFEBOX_UPGRADE_RECIPE.materialItemId,
        SAFEBOX_UPGRADE_RECIPE.materialCount,
      );
      if (nextStash === null) {
        return false;
      }
      this.profile = this.withProfile({
        stash: nextStash,
        safeboxUpgraded: true,
        appliedOpIds: this.appendAppliedOp(opId),
      });
    } else {
      if (this.profile.cash < SAFEBOX_UPGRADE_RECIPE.cashFallbackCost) {
        return false;
      }
      this.profile = this.withProfile({
        cash: this.profile.cash - SAFEBOX_UPGRADE_RECIPE.cashFallbackCost,
        safeboxUpgraded: true,
        appliedOpIds: this.appendAppliedOp(opId),
      });
    }

    if (!this.persist(prevProfile, this.makeOpConflictResolver(prevProfile, opId))) {
      return false;
    }
    this.pendingConfirmSellUid = null;
    this.pendingImmediateEvents.push({ type: 'upgrade_stamp' });
    if (this.screen === 'hideout') {
      this.syncWorldLoadout();
    }
    return true;
  }

  buyStashUpgrade(useCashFallback: boolean, opId?: string): boolean {
    if (this._isReadOnlyLocked || this.hasAppliedOp(opId)) {
      return false;
    }
    if (this.profile.stashUpgraded) {
      return false;
    }

    const prevProfile = this.profile;
    if (!useCashFallback) {
      const nextStash = consumeStashItems(
        this.profile.stash,
        STASH_UPGRADE_RECIPE.materialItemId,
        STASH_UPGRADE_RECIPE.materialCount,
      );
      if (nextStash === null) {
        return false;
      }
      this.profile = this.withProfile({
        stash: nextStash,
        stashUpgraded: true,
        appliedOpIds: this.appendAppliedOp(opId),
      });
    } else {
      if (this.profile.cash < STASH_UPGRADE_RECIPE.cashFallbackCost) {
        return false;
      }
      this.profile = this.withProfile({
        cash: this.profile.cash - STASH_UPGRADE_RECIPE.cashFallbackCost,
        stashUpgraded: true,
        appliedOpIds: this.appendAppliedOp(opId),
      });
    }

    if (!this.persist(prevProfile, this.makeOpConflictResolver(prevProfile, opId))) {
      return false;
    }
    this.pendingConfirmSellUid = null;
    this.pendingImmediateEvents.push({ type: 'upgrade_stamp' });
    return true;
  }

  equipWeapon(weaponId: WeaponId): boolean {
    if (this.screen !== 'hideout') {
      return false;
    }
    if (!isValidWeaponId(weaponId)) {
      return false;
    }
    if (this.profile.unlockedWeapons.indexOf(weaponId) === -1) {
      return false;
    }
    if (this.profile.equippedWeapon === weaponId) {
      this.syncWorldLoadout();
      return true;
    }
    const prevProfile = this.profile;
    this.profile = this.withProfile({ equippedWeapon: weaponId });
    if (
      !this.persist(prevProfile, (external) => {
        if (external.unlockedWeapons.indexOf(weaponId) === -1) {
          return null;
        }
        return {
          ...cloneProfile(external),
          equippedWeapon: weaponId,
        };
      })
    ) {
      return false;
    }
    this.syncWorldLoadout();
    return true;
  }

  toggleWeaponMod(modId: WeaponModId): boolean {
    if (this.screen !== 'hideout') {
      return false;
    }
    if (!isValidWeaponModId(modId)) {
      return false;
    }
    if (this.profile.unlockedMods.indexOf(modId) === -1) {
      return false;
    }
    const prevProfile = this.profile;
    const nextMods = cloneWeaponMods(this.profile.equippedMods);
    if (modId === 'optic') {
      nextMods.optic = !nextMods.optic;
    } else if (modId === 'ext_mag') {
      nextMods.extMag = !nextMods.extMag;
    } else if (modId === 'silencer') {
      nextMods.silencer = !nextMods.silencer;
    }

    this.profile = this.withProfile({ equippedMods: nextMods });
    if (
      !this.persist(prevProfile, (external) => {
        if (external.unlockedMods.indexOf(modId) === -1) {
          return null;
        }
        const mergedMods = cloneWeaponMods(external.equippedMods);
        if (modId === 'optic') mergedMods.optic = nextMods.optic;
        else if (modId === 'ext_mag') mergedMods.extMag = nextMods.extMag;
        else if (modId === 'silencer') mergedMods.silencer = nextMods.silencer;
        return {
          ...cloneProfile(external),
          equippedMods: mergedMods,
        };
      })
    ) {
      return false;
    }
    this.syncWorldLoadout();
    return true;
  }

  claimPrimaryGoal(opId?: string): boolean {
    return this.claimGoal(PRIMARY_GOAL_DEF.id, opId);
  }

  claimSecondaryGoal(opId?: string): boolean {
    return this.claimGoal(SECONDARY_GOAL_DEF.id, opId);
  }

  claimGoal(goalId: GoalId, opId?: string): boolean {
    if (this._isReadOnlyLocked || this.hasAppliedOp(opId)) {
      return false;
    }
    if (!isValidGoalId(goalId)) {
      return false;
    }
    if (this.isGoalCompleted(goalId)) {
      return false;
    }

    const def = getGoalDef(goalId);
    let nextStash: BagItem[] | undefined;

    if (def.requiredItemId !== undefined) {
      const consumed = consumeStashItems(
        this.profile.stash,
        def.requiredItemId,
        def.requiredCount,
      );
      if (consumed === null) {
        return false;
      }
      nextStash = consumed;
    } else if (def.requiredRarity !== undefined) {
      const consumed = consumeStashByRarity(
        this.profile.stash,
        def.requiredRarity,
        def.requiredCount,
      );
      if (consumed === null) {
        return false;
      }
      nextStash = consumed;
    } else if (def.requiredBossKind !== undefined) {
      if (this.profile.defeatedBosses.indexOf(def.requiredBossKind) === -1) {
        return false;
      }
    } else if (def.requiredVaultMapId !== undefined) {
      if (this.profile.unlockedVaults.indexOf(def.requiredVaultMapId) === -1) {
        return false;
      }
    } else {
      return false;
    }

    const prevProfile = this.profile;
    const nextCompleted = mergeUniqueStrings(this.profile.completedGoalIds, [
      goalId,
    ]);

    this.profile = this.withProfile({
      cash: this.profile.cash + def.rewardCash,
      stash: nextStash,
      goalClaimed: this.profile.goalClaimed || goalId === 'bring_wrench',
      goal2Claimed: this.profile.goal2Claimed || goalId === 'bring_gold',
      completedGoalIds: nextCompleted,
      appliedOpIds: this.appendAppliedOp(opId),
    });
    if (!this.persist(prevProfile, this.makeOpConflictResolver(prevProfile, opId))) {
      return false;
    }
    this.pendingConfirmSellUid = null;
    this.pendingImmediateEvents.push({
      type: 'cash_sell',
      amount: def.rewardCash,
    });
    return true;
  }

  setCosmetic(cosmetic: Partial<CosmeticLoadout>): void {
    const nextFeatherColor =
      cosmetic.featherColor !== undefined &&
      isValidFeatherColor(cosmetic.featherColor) &&
      isFeatherUnlocked(
        cosmetic.featherColor,
        this.profile.collectedTrophyIds,
        this.profile.defeatedBosses,
      )
        ? cosmetic.featherColor
        : this.profile.cosmetic.featherColor;
    const nextHelmetStyle =
      cosmetic.helmetStyle !== undefined &&
      isValidHelmetStyle(cosmetic.helmetStyle) &&
      isHelmetUnlocked(cosmetic.helmetStyle, this.profile.defeatedBosses)
        ? cosmetic.helmetStyle
        : this.profile.cosmetic.helmetStyle;

    if (
      nextFeatherColor === this.profile.cosmetic.featherColor &&
      nextHelmetStyle === this.profile.cosmetic.helmetStyle
    ) {
      if (this.screen === 'hideout') {
        this.syncWorldLoadout();
      }
      return;
    }

    const prevProfile = this.profile;
    const nextCosmetic: CosmeticLoadout = {
      featherColor: nextFeatherColor,
      helmetStyle: nextHelmetStyle,
    };
    this.profile = this.withProfile({ cosmetic: nextCosmetic });
    if (
      !this.persist(prevProfile, (external) => ({
        ...cloneProfile(external),
        cosmetic: cloneCosmetic(nextCosmetic),
      }))
    ) {
      return;
    }
    if (this.screen === 'hideout') {
      this.syncWorldLoadout();
    }
  }

  commitRunSettlement(): void {
    const settlement: RunSettlement | null = this.world.getSnapshot().settlement;
    if (settlement === null) {
      return;
    }

    const safeboxItems: readonly BagItem[] = settlement.safeboxItems ?? [];
    const regularItems: readonly BagItem[] = settlement.extracted
      ? settlement.items
      : [];

    const incomingBosses: BossKind[] = [];
    const rawBosses = settlement.bossesDefeated ?? [];
    for (let i = 0; i < rawBosses.length; i += 1) {
      const b = rawBosses[i];
      if (isValidBossKind(b) && incomingBosses.indexOf(b) === -1) {
        incomingBosses.push(b);
      }
    }

    const carriedCash = Math.max(0, settlement.rawCashCarried);
    const floorCash = settlement.extracted
      ? 0
      : Math.floor(carriedCash * DEFEAT_CASH_FLOOR_RATIO);
    const safeboxValue = sumItemsValue(safeboxItems);
    const computedExtractTotal =
      carriedCash + sumItemsValue(regularItems) + safeboxValue;
    const extractTotalValueNumber =
      settlement.totalValue !== null && settlement.totalValue > 0
        ? Math.max(settlement.totalValue, computedExtractTotal)
        : computedExtractTotal;

    const buildSettlementCache = (overflowCash: number): SettlementCache =>
      settlement.extracted
        ? {
            extracted: true,
            totalValueNumber: extractTotalValueNumber,
            overflowCash,
            floorCash: 0,
            items: cloneBagItems(regularItems),
            safeboxItems: cloneBagItems(safeboxItems),
            bossesDefeated: incomingBosses,
          }
        : {
            extracted: false,
            totalValueNumber: safeboxValue + floorCash,
            overflowCash,
            floorCash,
            items: [],
            safeboxItems: cloneBagItems(safeboxItems),
            bossesDefeated: incomingBosses,
          };

    const finalizeSettlementUi = (cache: SettlementCache | null): void => {
      if (cache !== null) {
        this.lastSettlement = cache;
      }
      this.world.closeContainer();
      this.settlementRecorded = true;
      this.paused = false;
      this.hideoutOverlay = null;
      this.pendingConfirmSellUid = null;
      this.screen = 'settlement';
    };

    // Decoupled idempotency guard (P0-02): never double-credit cash/stash/trophies for an
    // already-settled runId, YET always transition UI cleanly to 'settlement' so ended raids never freeze!
    if (this.profile.settledRunIds.indexOf(settlement.runId) !== -1) {
      finalizeSettlementUi(
        this.lastSettlement === null ? buildSettlementCache(0) : null,
      );
      return;
    }

    if (this._isReadOnlyLocked) {
      finalizeSettlementUi(buildSettlementCache(0));
      return;
    }

    const prevProfile = this.profile;
    const nextSettledRunIds = this.profile.settledRunIds.concat([
      settlement.runId,
    ]);
    const trimmedSettledRunIds =
      nextSettledRunIds.length > MAX_SETTLED_RUN_IDS
        ? nextSettledRunIds.slice(
            nextSettledRunIds.length - MAX_SETTLED_RUN_IDS,
          )
        : nextSettledRunIds;

    const nextDefeatedBosses = mergeUniqueStrings(
      this.profile.defeatedBosses,
      incomingBosses,
    );

    const incomingVaults: RaidMapId[] = [];
    const rawVaults = settlement.vaultsUnlocked ?? [];
    for (let i = 0; i < rawVaults.length; i += 1) {
      const v = rawVaults[i];
      if (isValidRaidMapId(v) && incomingVaults.indexOf(v) === -1) {
        incomingVaults.push(v);
      }
    }
    const nextUnlockedVaults = mergeUniqueStrings(
      this.profile.unlockedVaults,
      incomingVaults,
    );

    const keptItemsForTrophies = safeboxItems.concat(regularItems);
    const nextCollectedTrophyIds = collectTrophiesFromSettlement(
      this.profile.collectedTrophyIds,
      keptItemsForTrophies,
      nextDefeatedBosses,
    );

    // Deposit kept items into stash (safebox items ALWAYS kept on extract AND defeat;
    // regular items kept on extract). Deterministic value-descending sort; overflow converts 100% to cash.
    const toDeposit: {
      item: BagItem;
      totalValue: number;
      fromSafebox: boolean;
      origIdx: number;
    }[] = [];
    for (let i = 0; i < safeboxItems.length; i += 1) {
      const item = safeboxItems[i]!;
      toDeposit.push({
        item,
        totalValue: getItemDef(item.itemId).value * item.count,
        fromSafebox: true,
        origIdx: i,
      });
    }
    for (let i = 0; i < regularItems.length; i += 1) {
      const item = regularItems[i]!;
      toDeposit.push({
        item,
        totalValue: getItemDef(item.itemId).value * item.count,
        fromSafebox: false,
        origIdx: safeboxItems.length + i,
      });
    }
    toDeposit.sort((a, b) => {
      if (b.totalValue !== a.totalValue) {
        return b.totalValue - a.totalValue;
      }
      if (a.fromSafebox !== b.fromSafebox) {
        return a.fromSafebox ? -1 : 1;
      }
      return a.origIdx - b.origIdx;
    });

    const stashCap = this.getStashCapacity();
    const nextStash = cloneBagItems(this.profile.stash);
    let remainingSlots = Math.max(0, stashCap - nextStash.length);
    let overflowCash = 0;

    for (let i = 0; i < toDeposit.length; i += 1) {
      const entry = toDeposit[i]!;
      if (remainingSlots > 0) {
        const uniqueUid = makeUniqueStashUid(
          entry.item.uid,
          settlement.runId,
          nextStash,
        );
        nextStash.push({
          uid: uniqueUid,
          itemId: entry.item.itemId,
          count: entry.item.count,
        });
        remainingSlots -= 1;
      } else {
        overflowCash += entry.totalValue;
      }
    }

    const rawGrenadesLeft =
      typeof settlement.grenadesLeft === 'number' &&
      Number.isFinite(settlement.grenadesLeft)
        ? Math.floor(settlement.grenadesLeft)
        : this.profile.grenades;
    const nextGrenades = clamp(rawGrenadesLeft, 0, MAX_CARRIED_GRENADES);

    if (settlement.extracted) {
      const rawTier: ArmorTier = isValidArmorTier(settlement.armorTier)
        ? settlement.armorTier
        : 0;
      const maxDur = ARMOR_SPECS[rawTier].maxDurability;
      const rawDur =
        typeof settlement.armorDurability === 'number' &&
        Number.isFinite(settlement.armorDurability)
          ? clamp(settlement.armorDurability, 0, maxDur)
          : 0;
      const nextArmorTier: ArmorTier = rawDur > 0 ? rawTier : 0;
      const nextArmorDurability = rawDur > 0 ? rawDur : 0;

      const nextCash = this.profile.cash + carriedCash + overflowCash;

      this.profile = this.withProfile({
        cash: nextCash,
        stash: nextStash,
        armorTier: nextArmorTier,
        armorDurability: nextArmorDurability,
        grenades: nextGrenades,
        defeatedBosses: nextDefeatedBosses,
        unlockedVaults: nextUnlockedVaults,
        collectedTrophyIds: nextCollectedTrophyIds,
        settledRunIds: trimmedSettledRunIds,
        pendingRaidCarry: null,
      });
    } else {
      const nextCash = this.profile.cash + floorCash + overflowCash;

      this.profile = this.withProfile({
        cash: nextCash,
        stash: nextStash,
        armorTier: 0,
        armorDurability: 0,
        grenades: nextGrenades,
        defeatedBosses: nextDefeatedBosses,
        unlockedVaults: nextUnlockedVaults,
        collectedTrophyIds: nextCollectedTrophyIds,
        settledRunIds: trimmedSettledRunIds,
        pendingRaidCarry: null,
      });
    }

    this.persist(prevProfile, (external) => {
      if (external.settledRunIds.indexOf(settlement.runId) !== -1) {
        return null;
      }
      return this.mergeExternalProfileProgress(
        external,
        prevProfile,
        this.profile,
      );
    });

    finalizeSettlementUi(buildSettlementCache(overflowCash));
  }

  setPaused(paused: boolean): void {
    if (this.screen === 'settlement') {
      this.paused = false;
      return;
    }
    this.paused = paused;
  }

  setMuted(muted: boolean): void {
    if (this.profile.muted === muted) {
      return;
    }
    const prevProfile = this.profile;
    this.profile = this.withProfile({ muted });
    this.persist(prevProfile, (external) => ({
      ...cloneProfile(external),
      muted,
    }));
  }

  private buildUpgradeCardViewModel(
    recipe: UpgradeRecipeDef,
    label: string,
    upgraded: boolean,
  ): UpgradeCardViewModel {
    const hasMaterial =
      countStashItem(this.profile.stash, recipe.materialItemId) >=
      recipe.materialCount;
    return {
      id: recipe.id,
      label,
      upgraded,
      materialItemId: recipe.materialItemId,
      materialName: getItemDef(recipe.materialItemId).name,
      hasMaterial,
      cashFallbackCost: recipe.cashFallbackCost,
      cashRatioText: formatCashRatioText(
        this.profile.cash,
        recipe.cashFallbackCost,
      ),
      canAffordCash: this.profile.cash >= recipe.cashFallbackCost,
      actionLabel: upgraded ? COPY_BUTTONS.done : COPY_BUTTONS.upgrade,
    };
  }

  private buildMerchantOfferViewModel(
    offer: MerchantOfferDef,
  ): MerchantOfferViewModel {
    let owned = false;
    let actionLabel: string = COPY_BUTTONS.buy;
    let effectivePrice = offer.price;
    let effectiveLabel = offer.label;

    if (offer.weaponId !== undefined) {
      owned = this.profile.unlockedWeapons.indexOf(offer.weaponId) !== -1;
      if (owned) {
        actionLabel =
          this.profile.equippedWeapon === offer.weaponId
            ? COPY_BUTTONS.equipped
            : COPY_BUTTONS.owned;
      }
    } else if (offer.modId !== undefined) {
      owned = this.profile.unlockedMods.indexOf(offer.modId) !== -1;
      if (owned) {
        actionLabel = COPY_BUTTONS.owned;
      }
    } else if (offer.armorTier !== undefined) {
      const currentMaxDur = ARMOR_SPECS[this.profile.armorTier].maxDurability;
      const hasHigherArmor = this.profile.armorTier > offer.armorTier;
      const hasSameFullArmor =
        this.profile.armorTier === offer.armorTier &&
        this.profile.armorDurability >= currentMaxDur;
      owned = hasHigherArmor || hasSameFullArmor;
      if (owned) {
        actionLabel =
          this.profile.armorTier === offer.armorTier
            ? COPY_BUTTONS.equipped
            : COPY_BUTTONS.owned;
      }
    } else if (offer.id === 'buy_grenade_pack') {
      owned = this.profile.grenades >= MAX_CARRIED_GRENADES;
      if (owned) {
        actionLabel = COPY_BUTTONS.done;
      } else {
        const terms = this.resolveGrenadePackTerms(offer);
        effectivePrice = terms.price;
        effectiveLabel = terms.label;
      }
    }

    const needsStashSpace =
      offer.itemId !== undefined &&
      offer.armorTier === undefined &&
      offer.id !== 'buy_grenade_pack';
    const hasStashSpace =
      !needsStashSpace || this.profile.stash.length < this.getStashCapacity();

    return {
      id: offer.id,
      label: effectiveLabel,
      category: offer.category,
      price: effectivePrice,
      priceText: formatCash(effectivePrice),
      owned,
      canAfford: !owned && hasStashSpace && this.profile.cash >= effectivePrice,
      itemId: offer.itemId,
      weaponId: offer.weaponId,
      modId: offer.modId,
      actionLabel,
    };
  }

  getHudViewModel(): HudViewModel {
    const snap = this.world.getSnapshot();
    const p = snap.player;
    const bagMaxSlots = Math.max(p.bagMaxSlots, this.getTargetBagSlots());
    const safeboxItems = p.safebox ?? [];
    const safeboxMaxSlots = Math.max(
      p.safeboxMaxSlots ?? 0,
      this.getTargetSafeboxSlots(),
    );
    const coverActive = this.screen === 'hideout' && this.titleCoverVisible;

    const hpRatio = p.maxHp > 0 ? clamp(p.hp / p.maxHp, 0, 1) : 0;
    const armorTier: ArmorTier =
      this.screen === 'raid'
        ? isValidArmorTier(p.armorTier)
          ? p.armorTier
          : 0
        : this.profile.armorTier;
    const armorMaxDur =
      this.screen === 'raid'
        ? p.armorMaxDurability ?? ARMOR_SPECS[armorTier].maxDurability
        : ARMOR_SPECS[armorTier].maxDurability;
    const armorDur =
      this.screen === 'raid'
        ? p.armorDurability ?? 0
        : this.profile.armorDurability;
    const armorRatio =
      armorMaxDur > 0 ? clamp(armorDur / armorMaxDur, 0, 1) : 0;

    const ammoText = `${p.ammo}/${p.maxAmmo}`;
    const isLowAmmo = p.ammo <= Math.ceil(p.maxAmmo * 0.25);
    const reloadProgress = p.reloading
      ? clamp(p.reloadTimer / Math.max(0.05, p.reloadDuration), 0, 1)
      : null;

    const grenades =
      this.screen === 'raid' ? (p.grenades ?? 0) : this.profile.grenades;
    const maxGrenades =
      this.screen === 'raid'
        ? (p.maxGrenades ?? MAX_CARRIED_GRENADES)
        : MAX_CARRIED_GRENADES;

    let extractProgress: HudViewModel['extractProgress'] = null;
    if (this.screen === 'raid' && snap.phase === 'playing' && p.extractTimer > 0) {
      const dur = Math.max(0.1, p.extractDuration);
      const ratio = clamp(p.extractTimer / dur, 0, 1);
      const left = Math.max(0, dur - p.extractTimer);
      extractProgress = {
        ratio,
        secondsLeftText: left.toFixed(1),
      };
    }

    const displayCash = this.screen === 'raid' ? p.cash : this.profile.cash;
    const cashText = displayCash > 0 ? formatCash(displayCash) : null;

    let medkitCount = 0;
    let bandageCount = 0;
    let biscuitCount = 0;
    for (let i = 0; i < p.bag.length; i += 1) {
      const item = p.bag[i]!;
      if (item.itemId === 'medkit') medkitCount += item.count;
      else if (item.itemId === 'bandage') bandageCount += item.count;
      else if (item.itemId === 'biscuit') biscuitCount += item.count;
    }
    const totalHeal = medkitCount + bandageCount + biscuitCount;
    const quickHeal: HudViewModel['quickHeal'] =
      totalHeal > 0
        ? {
            itemId:
              medkitCount > 0
                ? 'medkit'
                : bandageCount > 0
                  ? 'bandage'
                  : 'biscuit',
            countText: String(totalHeal),
          }
        : null;

    let activeBoss: HudViewModel['activeBoss'] = null;
    if (this.screen === 'raid' && snap.phase === 'playing') {
      let bestDist = Infinity;
      for (let i = 0; i < snap.enemies.length; i += 1) {
        const e = snap.enemies[i]!;
        if (!e.alive || !e.isBoss || !e.bossKind) {
          continue;
        }
        const dx = e.x - p.x;
        const dz = e.z - p.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (e.visibleToPlayer || dist <= BOSS_HUD_DETECT_RANGE) {
          if (dist < bestDist) {
            bestDist = dist;
            activeBoss = {
              id: e.id,
              bossKind: e.bossKind,
              name: e.bossName ?? resolveBossName(e.bossKind),
              hpRatio: e.maxHp > 0 ? clamp(e.hp / e.maxHp, 0, 1) : 0,
            };
          }
        }
      }
    }

    let nearestExtraction: HudViewModel['nearestExtraction'] = null;
    if (this.screen === 'raid' && snap.phase === 'playing') {
      let bestDist = Infinity;
      for (let i = 0; i < snap.extractionZones.length; i += 1) {
        const z = snap.extractionZones[i]!;
        if (!z.active) {
          continue;
        }
        const dx = z.x - p.x;
        const dz = z.z - p.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < bestDist) {
          bestDist = dist;
          nearestExtraction = {
            id: z.id,
            worldX: z.x,
            worldZ: z.z,
            distanceMeters: Math.round(dist),
          };
        }
      }
    }

    let interactPrompt: HudViewModel['interactPrompt'] = null;
    if (
      snap.interactPrompt !== null &&
      !this.paused &&
      !coverActive &&
      this.screen !== 'settlement' &&
      this.hideoutOverlay === null
    ) {
      const pr = snap.interactPrompt;
      interactPrompt = {
        targetId: pr.targetId,
        kind: pr.kind,
        actionLabel: resolvePromptActionLabel(pr),
        worldX: pr.x,
        worldZ: pr.z,
        lockedKeyId: pr.lockedKeyId,
      };
    }

    const pauseLootWarning =
      this.screen === 'raid' && (p.bag.length > 0 || p.cash > 0)
        ? COPY_NOTICES.pauseLootLossWarning
        : null;

    return {
      screen: this.screen,
      mapId: this.currentMapId,
      titleCoverVisible: coverActive,
      weaponId: this.profile.equippedWeapon,
      mods: cloneWeaponMods(this.profile.equippedMods),
      cosmetic: cloneCosmetic(this.profile.cosmetic),
      paused: this.paused,
      pauseLootWarning,
      readOnlyNotice: this._isReadOnlyLocked ? COPY_TITLES.readOnly : null,
      hpRatio,
      armorTier,
      armorRatio,
      ammoText,
      isLowAmmo,
      reloadProgress,
      grenades,
      maxGrenades,
      extractProgress,
      cashText,
      quickHeal,
      bagCountText: `${p.bag.length}/${bagMaxSlots}`,
      bagMaxSlots,
      safeboxCountText: `${safeboxItems.length}/${safeboxMaxSlots}`,
      safeboxMaxSlots,
      stormIntensity: clamp(snap.stormIntensity ?? 0, 0, 1),
      sandstormIntensity: clamp(snap.sandstormIntensity ?? 0, 0, 1),
      activeBoss,
      nearestExtraction,
      interactPrompt,
      openContainerId: this.screen === 'raid' ? p.openContainerId : null,
    };
  }

  getLootOverlayViewModel(bagOnly: boolean): LootOverlayViewModel | null {
    if (this.screen !== 'raid' || this.paused) {
      return null;
    }
    const snap = this.world.getSnapshot();
    if (snap.phase !== 'playing') {
      return null;
    }

    const p = snap.player;
    let openContainer = null;
    if (p.openContainerId !== null) {
      for (let i = 0; i < snap.containers.length; i += 1) {
        if (snap.containers[i]!.id === p.openContainerId) {
          openContainer = snap.containers[i]!;
          break;
        }
      }
    }

    if (!bagOnly && openContainer === null) {
      return null;
    }

    const bagMaxSlots = Math.max(p.bagMaxSlots, this.getTargetBagSlots());
    const bagSlots: BagSlotViewModel[] = p.bag.map((item) => {
      const def = getItemDef(item.itemId);
      const val = def.value * item.count;
      return {
        uid: item.uid,
        itemId: item.itemId,
        name: def.name,
        countText: item.count > 1 ? String(item.count) : null,
        valueText: val > 0 ? formatCash(val) : null,
        isGold: def.rarity === 'gold',
        wanted: this.isWanted(item.itemId),
      };
    });

    const rawSafebox = p.safebox ?? [];
    const safeboxMaxSlots = Math.max(
      p.safeboxMaxSlots ?? 0,
      this.getTargetSafeboxSlots(),
    );
    const safeboxSlots: BagSlotViewModel[] = rawSafebox.map((item) => {
      const def = getItemDef(item.itemId);
      const val = def.value * item.count;
      return {
        uid: item.uid,
        itemId: item.itemId,
        name: def.name,
        countText: item.count > 1 ? String(item.count) : null,
        valueText: val > 0 ? formatCash(val) : null,
        isGold: def.rarity === 'gold',
        wanted: this.isWanted(item.itemId),
      };
    });

    const containerSlots: LootSlotViewModel[] = [];
    let canTakeAnyRevealedLoot = false;
    if (!bagOnly && openContainer !== null) {
      for (let i = 0; i < openContainer.slots.length; i += 1) {
        const slot = openContainer.slots[i]!;
        if (!canTakeAnyRevealedLoot && canTakeContainerSlot(p, slot)) {
          canTakeAnyRevealedLoot = true;
        }
        const def = getItemDef(slot.itemId);
        const val = def.value * slot.count;
        let countText: string | null = null;
        if (def.isCurrency) {
          countText = val > 0 ? formatCash(val) : null;
        } else if (slot.count > 1) {
          countText = String(slot.count);
        }
        containerSlots.push({
          uid: slot.uid,
          itemId: slot.itemId,
          name: def.name,
          countText,
          valueText: slot.revealed && val > 0 ? formatCash(val) : null,
          isGold: def.rarity === 'gold',
          revealed: slot.revealed,
          taken: slot.taken,
          revealProgress: clamp(slot.revealProgress, 0, 1),
          wanted: slot.revealed && this.isWanted(slot.itemId),
        });
      }
    }

    return {
      bagOnly: bagOnly || openContainer === null,
      containerLabel:
        !bagOnly && openContainer !== null ? openContainer.label : null,
      bagCountText: `${p.bag.length}/${bagMaxSlots}`,
      bagMaxSlots,
      bagSlots,
      safeboxCountText: `${rawSafebox.length}/${safeboxMaxSlots}`,
      safeboxMaxSlots,
      safeboxSlots,
      containerSlots,
      canTakeAnyRevealedLoot,
    };
  }

  getHideoutOverlayViewModel(): HideoutOverlayViewModel | null {
    if (
      this.screen !== 'hideout' ||
      this.hideoutOverlay === null ||
      this.paused
    ) {
      return null;
    }

    const stashCapacity = this.getStashCapacity();
    const stashSlots: HideoutStashSlotViewModel[] = [];
    let clearJunkCount = 0;
    let clearJunkValue = 0;

    for (let i = 0; i < this.profile.stash.length; i += 1) {
      const item = this.profile.stash[i]!;
      const def = getItemDef(item.itemId);
      const value = def.value * item.count;
      if (this.isJunkStashItem(item)) {
        clearJunkCount += 1;
        clearJunkValue += value;
      }
      stashSlots.push({
        uid: item.uid,
        itemId: item.itemId,
        name: def.name,
        value,
        valueText: formatCash(value),
        isGold: def.rarity === 'gold',
        wanted: this.isWanted(item.itemId),
        pendingConfirmSell: this.pendingConfirmSellUid === item.uid,
      });
    }

    // Up to 2 active incomplete rolling goals
    const activeGoals: GoalViewModel[] = [];
    for (let i = 0; i < ROLLING_GOALS.length && activeGoals.length < 2; i += 1) {
      const g = ROLLING_GOALS[i]!;
      if (!this.isGoalCompleted(g.id)) {
        activeGoals.push(this.buildGoalViewModel(g));
      }
    }

    const merchantOffers: MerchantOfferViewModel[] = [];
    for (let i = 0; i < MERCHANT_CATALOG.length; i += 1) {
      merchantOffers.push(this.buildMerchantOfferViewModel(MERCHANT_CATALOG[i]!));
    }

    const cosmeticUnlocks: CosmeticUnlocksViewModel = {
      feathers: {
        snow: isFeatherUnlocked(
          'snow',
          this.profile.collectedTrophyIds,
          this.profile.defeatedBosses,
        ),
        cream: isFeatherUnlocked(
          'cream',
          this.profile.collectedTrophyIds,
          this.profile.defeatedBosses,
        ),
        charcoal: isFeatherUnlocked(
          'charcoal',
          this.profile.collectedTrophyIds,
          this.profile.defeatedBosses,
        ),
        gold_plume: isFeatherUnlocked(
          'gold_plume',
          this.profile.collectedTrophyIds,
          this.profile.defeatedBosses,
        ),
      },
      helmets: {
        steel: isHelmetUnlocked('steel', this.profile.defeatedBosses),
        hardhat: isHelmetUnlocked('hardhat', this.profile.defeatedBosses),
        bucket: isHelmetUnlocked('bucket', this.profile.defeatedBosses),
        boss_crown: isHelmetUnlocked('boss_crown', this.profile.defeatedBosses),
        nvg: isHelmetUnlocked('nvg', this.profile.defeatedBosses),
      },
    };

    const trophies: TrophyEntryViewModel[] = [];
    let collectedTrophyCount = 0;
    for (let i = 0; i < TROPHY_CATALOG.length; i += 1) {
      const entry = TROPHY_CATALOG[i]!;
      const collected =
        this.profile.collectedTrophyIds.indexOf(entry.id) !== -1;
      if (collected) {
        collectedTrophyCount += 1;
      }
      trophies.push({
        id: entry.id,
        kind: entry.kind,
        label: entry.label,
        collected,
        itemId: entry.itemId,
      });
    }

    return {
      kind: this.hideoutOverlay,
      title: resolveHideoutOverlayTitle(this.hideoutOverlay),
      cashText: formatCash(this.profile.cash),
      cashValue: this.profile.cash,
      stashCapacity,
      stashCountText: `${this.profile.stash.length}/${stashCapacity}`,
      stashSlots,
      goal: this.buildGoalViewModel(PRIMARY_GOAL_DEF),
      secondaryGoal: this.buildGoalViewModel(SECONDARY_GOAL_DEF),
      activeGoals,
      upgrade: this.buildUpgradeCardViewModel(
        BAG_UPGRADE_RECIPE,
        COPY_TITLES.bagUpgrade,
        this.profile.bagUpgraded,
      ),
      shotgunUpgrade: this.buildUpgradeCardViewModel(
        SHOTGUN_UPGRADE_RECIPE,
        COPY_TITLES.shotgunUpgrade,
        this.profile.shotgunUnlocked,
      ),
      safeboxUpgrade: this.buildUpgradeCardViewModel(
        SAFEBOX_UPGRADE_RECIPE,
        COPY_TITLES.safeboxUpgrade,
        this.profile.safeboxUpgraded,
      ),
      stashUpgrade: this.buildUpgradeCardViewModel(
        STASH_UPGRADE_RECIPE,
        COPY_TITLES.stashUpgrade,
        this.profile.stashUpgraded,
      ),
      unlockedWeapons: this.profile.unlockedWeapons.slice(),
      equippedWeapon: this.profile.equippedWeapon,
      shotgunUnlocked: this.profile.shotgunUnlocked,
      unlockedMods: this.profile.unlockedMods.slice(),
      equippedMods: cloneWeaponMods(this.profile.equippedMods),
      armorTier: this.profile.armorTier,
      armorDurability: this.profile.armorDurability,
      armorMaxDurability: ARMOR_SPECS[this.profile.armorTier].maxDurability,
      grenades: this.profile.grenades,
      maxGrenades: MAX_CARRIED_GRENADES,
      merchantOffers,
      clearJunkCount,
      clearJunkValueText:
        clearJunkValue > 0 ? formatCash(clearJunkValue) : null,
      cosmetic: cloneCosmetic(this.profile.cosmetic),
      cosmeticUnlocks,
      trophies,
      trophyCountText: `${collectedTrophyCount}/${TROPHY_CATALOG.length}`,
      selectedMapId: this.profile.selectedMapId,
    };
  }

  getMinimapViewModel(): MinimapViewModel | null {
    if (this.screen !== 'raid') {
      return null;
    }
    const snap = this.world.getSnapshot();
    const map = this.world.map;
    const p = snap.player;

    const obstacles: MinimapObstacleRect[] = [];
    for (let i = 0; i < map.obstacles.length; i += 1) {
      const o = map.obstacles[i]!;
      obstacles.push({
        x: o.x,
        z: o.z,
        halfW: o.halfW,
        halfD: o.halfD,
        kind: o.kind,
      });
    }

    const bosses: {
      readonly x: number;
      readonly z: number;
      readonly name: string;
      readonly alive: boolean;
    }[] = [];
    for (let i = 0; i < snap.enemies.length; i += 1) {
      const e = snap.enemies[i]!;
      if (e.isBoss && e.bossKind) {
        bosses.push({
          x: e.x,
          z: e.z,
          name: e.bossName ?? resolveBossName(e.bossKind),
          alive: e.alive,
        });
      }
    }

    const vaults: {
      readonly x: number;
      readonly z: number;
      readonly unlocked: boolean;
      readonly keyLabel: string;
    }[] = [];
    for (let i = 0; i < snap.doors.length; i += 1) {
      const d = snap.doors[i]!;
      if (d.lockedKeyId !== undefined) {
        vaults.push({
          x: d.x,
          z: d.z,
          unlocked: Boolean(d.unlocked),
          keyLabel: getItemDef(d.lockedKeyId).name,
        });
      }
    }

    const extractions: {
      readonly id: string;
      readonly x: number;
      readonly z: number;
      readonly active: boolean;
      readonly distanceMeters: number;
    }[] = [];
    for (let i = 0; i < snap.extractionZones.length; i += 1) {
      const z = snap.extractionZones[i]!;
      const dx = z.x - p.x;
      const dz = z.z - p.z;
      extractions.push({
        id: z.id,
        x: z.x,
        z: z.z,
        active: z.active,
        distanceMeters: Math.round(Math.sqrt(dx * dx + dz * dz)),
      });
    }

    return {
      mapId: map.id,
      width: map.width,
      depth: map.depth,
      playerX: p.x,
      playerZ: p.z,
      playerYaw: p.aimYaw,
      obstacles,
      bosses,
      vaults,
      extractions,
    };
  }

  getSettlementViewModel(): SettlementViewModel | null {
    if (this.screen !== 'settlement' || this.lastSettlement === null) {
      return null;
    }

    const s = this.lastSettlement;
    const toSettlementItem = (item: BagItem): SettlementItemViewModel => {
      const def = getItemDef(item.itemId);
      return {
        itemId: item.itemId,
        name: def.name,
        countText: item.count > 1 ? String(item.count) : null,
        isGold: def.rarity === 'gold',
        value: def.value * item.count,
      };
    };

    const itemsVm = s.items.map(toSettlementItem);
    const safeboxVm = s.safeboxItems.map(toSettlementItem);

    // Find highest-value gold item kept in this run
    const allKept = s.safeboxItems.concat(s.items);
    let highlightGoldItem: SettlementViewModel['highlightGoldItem'] = null;
    let bestGoldVal = -1;
    for (let i = 0; i < allKept.length; i += 1) {
      const item = allKept[i]!;
      const def = getItemDef(item.itemId);
      if (def.rarity !== 'gold') {
        continue;
      }
      const val = def.value * item.count;
      if (val > bestGoldVal) {
        bestGoldVal = val;
        highlightGoldItem = {
          itemId: item.itemId,
          name: def.name,
          valueText: formatCash(val),
        };
      }
    }

    const bossesDefeatedNames: string[] = [];
    for (let i = 0; i < s.bossesDefeated.length; i += 1) {
      bossesDefeatedNames.push(resolveBossName(s.bossesDefeated[i]!));
    }

    return {
      title: s.extracted ? COPY_TITLES.extracted : COPY_TITLES.defeated,
      extracted: s.extracted,
      totalValueNumber: s.totalValueNumber,
      totalValueText:
        s.totalValueNumber > 0 ? formatCash(s.totalValueNumber) : null,
      overflowCashText:
        s.overflowCash > 0 ? formatCash(s.overflowCash) : null,
      floorCashText: s.floorCash > 0 ? formatCash(s.floorCash) : null,
      items: itemsVm,
      safeboxItems: safeboxVm,
      highlightGoldItem,
      bossesDefeatedNames,
      readOnlyNotice: this._isReadOnlyLocked
        ? COPY_NOTICES.settlementReadOnlyNotice
        : null,
      primaryActionLabel: COPY_BUTTONS.toHideout,
      secondaryActionLabel: COPY_BUTTONS.retry,
    };
  }
}
