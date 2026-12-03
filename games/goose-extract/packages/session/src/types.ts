import type {
  ArmorTier,
  BagItem,
  BossKind,
  CosmeticLoadout,
  FeatherColorId,
  GoalId,
  HelmetStyleId,
  HideoutStationKind,
  ItemKind,
  KeyItemId,
  MapId,
  MerchantOfferCategory,
  MerchantOfferId,
  PlayerInput,
  RaidMapId,
  SimEvent,
  TrophyId,
  UpgradeRecipeId,
  WeaponId,
  WeaponModId,
  WeaponMods,
} from '@goose-extract/core';

/**
 * Storage contract (LL-015):
 * - read(key) returns null ONLY when the key genuinely does not exist.
 * - Any I/O or JSON parse error MUST throw so the controller enters read-only lock without wiping save data.
 */
export interface StorageAdapter {
  read(key: string): string | null;
  write(key: string, value: string): void;
}

export interface PendingRaidCarry {
  readonly runId: string;
  readonly equippedArmorTier: ArmorTier;
  readonly equippedArmorDurability: number;
  readonly autoArmorFromStashUid: string | null;
  readonly autoArmorTier: ArmorTier;
  readonly autoArmorDurability: number;
  readonly playerGrenadesTaken: number;
  readonly grantedStarterGrenade: boolean;
  readonly carriedKeys: readonly BagItem[];
  readonly carriedMedkits: readonly BagItem[];
}

export interface ProfileState {
  readonly schemaVersion: 2;
  readonly cash: number;
  readonly stash: readonly BagItem[];
  readonly stashUpgraded: boolean;
  readonly bagUpgraded: boolean;
  readonly safeboxUpgraded: boolean;
  readonly shotgunUnlocked: boolean;
  readonly unlockedWeapons: readonly WeaponId[];
  readonly equippedWeapon: WeaponId;
  readonly unlockedMods: readonly WeaponModId[];
  readonly equippedMods: WeaponMods;
  readonly armorTier: ArmorTier;
  readonly armorDurability: number;
  readonly grenades: number;
  readonly goalClaimed: boolean;
  readonly goal2Claimed: boolean;
  readonly completedGoalIds: readonly GoalId[];
  readonly defeatedBosses: readonly BossKind[];
  readonly unlockedVaults: readonly RaidMapId[];
  readonly collectedTrophyIds: readonly TrophyId[];
  readonly cosmetic: CosmeticLoadout;
  readonly selectedMapId: RaidMapId;
  readonly settledRunIds: readonly string[];
  readonly appliedOpIds: readonly string[];
  readonly nextRunSeq: number;
  readonly revision: number;
  readonly pendingRaidCarry: PendingRaidCarry | null;
  readonly muted: boolean;
}

export type AppScreen = 'hideout' | 'raid' | 'settlement';
export type HideoutOverlayKind = 'stash' | 'workbench' | 'merchant' | 'mirror' | 'deploy' | null;

export interface HudViewModel {
  readonly screen: AppScreen;
  readonly mapId: MapId;
  readonly titleCoverVisible: boolean;
  readonly weaponId: WeaponId;
  readonly mods: WeaponMods;
  readonly cosmetic: CosmeticLoadout;
  readonly paused: boolean;
  readonly pauseLootWarning: string | null;
  readonly readOnlyNotice: '只读' | null;
  readonly hpRatio: number;
  readonly armorTier: ArmorTier;
  readonly armorRatio: number;
  readonly ammoText: string;
  readonly isLowAmmo: boolean;
  readonly reloadProgress: number | null;
  readonly grenades: number;
  readonly maxGrenades: number;
  readonly extractProgress: {
    readonly ratio: number;
    readonly secondsLeftText: string;
  } | null;
  /** Zero-value hiding: null when cash === 0 */
  readonly cashText: string | null;
  readonly quickHeal: {
    readonly itemId: ItemKind;
    readonly countText: string;
  } | null;
  readonly bagCountText: string;
  readonly bagMaxSlots: number;
  readonly safeboxCountText: string;
  readonly safeboxMaxSlots: number;
  readonly stormIntensity: number;
  readonly sandstormIntensity: number;
  readonly activeBoss: {
    readonly id: string;
    readonly bossKind: BossKind;
    readonly name: string;
    readonly hpRatio: number;
  } | null;
  readonly nearestExtraction: {
    readonly id: string;
    readonly worldX: number;
    readonly worldZ: number;
    readonly distanceMeters: number;
  } | null;
  readonly interactPrompt: {
    readonly targetId: string;
    readonly kind: 'container' | 'door' | HideoutStationKind;
    readonly actionLabel: string;
    readonly worldX: number;
    readonly worldZ: number;
    readonly lockedKeyId?: KeyItemId;
  } | null;
  readonly openContainerId: string | null;
}

export interface LootSlotViewModel {
  readonly uid: string;
  readonly itemId: ItemKind;
  readonly name: string;
  readonly countText: string | null;
  readonly valueText: string | null;
  readonly isGold: boolean;
  readonly revealed: boolean;
  readonly taken: boolean;
  readonly revealProgress: number;
  readonly wanted: boolean;
}

export interface BagSlotViewModel {
  readonly uid: string;
  readonly itemId: ItemKind;
  readonly name: string;
  readonly countText: string | null;
  readonly valueText: string | null;
  readonly isGold: boolean;
  readonly wanted: boolean;
}

export interface TakenLootEntry {
  readonly uid: string;
  readonly itemId: ItemKind;
}

export interface LootOverlayViewModel {
  readonly bagOnly: boolean;
  readonly containerLabel: string | null;
  readonly bagCountText: string;
  readonly bagMaxSlots: number;
  readonly bagSlots: readonly BagSlotViewModel[];
  readonly safeboxCountText: string;
  readonly safeboxMaxSlots: number;
  readonly safeboxSlots: readonly BagSlotViewModel[];
  readonly containerSlots: readonly LootSlotViewModel[];
  readonly canTakeAnyRevealedLoot: boolean;
}

export interface HideoutStashSlotViewModel {
  readonly uid: string;
  readonly itemId: ItemKind;
  readonly name: string;
  readonly value: number;
  readonly valueText: string;
  readonly isGold: boolean;
  readonly wanted: boolean;
  readonly pendingConfirmSell: boolean;
}

export interface GoalViewModel {
  readonly id: GoalId;
  readonly summary: string;
  readonly completed: boolean;
  readonly canClaim: boolean;
  readonly rewardCashText: string;
  readonly actionLabel: string;
}

export interface UpgradeCardViewModel {
  readonly id: UpgradeRecipeId;
  readonly label: string;
  readonly upgraded: boolean;
  readonly materialItemId: ItemKind;
  readonly materialName: string;
  readonly hasMaterial: boolean;
  readonly cashFallbackCost: number;
  readonly cashRatioText: string;
  readonly canAffordCash: boolean;
  readonly actionLabel: string;
}

export interface MerchantOfferViewModel {
  readonly id: MerchantOfferId;
  readonly label: string;
  readonly category: MerchantOfferCategory;
  readonly price: number;
  readonly priceText: string;
  readonly owned: boolean;
  readonly canAfford: boolean;
  readonly itemId?: ItemKind;
  readonly weaponId?: WeaponId;
  readonly modId?: WeaponModId;
  readonly actionLabel: string;
}

export interface TrophyEntryViewModel {
  readonly id: TrophyId;
  readonly kind: 'loot' | 'boss';
  readonly label: string;
  readonly collected: boolean;
  readonly itemId?: ItemKind;
}

export interface CosmeticUnlocksViewModel {
  readonly feathers: Record<FeatherColorId, boolean>;
  readonly helmets: Record<HelmetStyleId, boolean>;
}

export interface HideoutOverlayViewModel {
  readonly kind: Exclude<HideoutOverlayKind, null>;
  readonly title: string;
  readonly cashText: string | null;
  readonly cashValue: number;
  readonly stashCapacity: number;
  readonly stashCountText: string;
  readonly stashSlots: readonly HideoutStashSlotViewModel[];
  readonly goal: GoalViewModel | null;
  readonly secondaryGoal: GoalViewModel | null;
  readonly activeGoals: readonly GoalViewModel[];
  readonly upgrade: UpgradeCardViewModel;
  readonly shotgunUpgrade: UpgradeCardViewModel;
  readonly safeboxUpgrade: UpgradeCardViewModel;
  readonly stashUpgrade: UpgradeCardViewModel;
  readonly unlockedWeapons: readonly WeaponId[];
  readonly equippedWeapon: WeaponId;
  readonly shotgunUnlocked: boolean;
  readonly unlockedMods: readonly WeaponModId[];
  readonly equippedMods: WeaponMods;
  readonly armorTier: ArmorTier;
  readonly armorDurability: number;
  readonly armorMaxDurability: number;
  readonly grenades: number;
  readonly maxGrenades: number;
  readonly merchantOffers: readonly MerchantOfferViewModel[];
  readonly clearJunkCount: number;
  readonly clearJunkValueText: string | null;
  readonly cosmetic: CosmeticLoadout;
  readonly cosmeticUnlocks: CosmeticUnlocksViewModel;
  readonly trophies: readonly TrophyEntryViewModel[];
  readonly trophyCountText: string;
  readonly selectedMapId: RaidMapId;
}

export interface MinimapObstacleRect {
  readonly x: number;
  readonly z: number;
  readonly halfW: number;
  readonly halfD: number;
  readonly kind: string;
}

export interface MinimapViewModel {
  readonly mapId: MapId;
  readonly width: number;
  readonly depth: number;
  readonly playerX: number;
  readonly playerZ: number;
  readonly playerYaw: number;
  readonly obstacles: readonly MinimapObstacleRect[];
  readonly bosses: readonly {
    readonly x: number;
    readonly z: number;
    readonly name: string;
    readonly alive: boolean;
  }[];
  readonly vaults: readonly {
    readonly x: number;
    readonly z: number;
    readonly unlocked: boolean;
    readonly keyLabel: string;
  }[];
  readonly extractions: readonly {
    readonly id: string;
    readonly x: number;
    readonly z: number;
    readonly active: boolean;
    readonly distanceMeters: number;
  }[];
}

export interface SettlementItemViewModel {
  readonly itemId: ItemKind;
  readonly name: string;
  readonly countText: string | null;
  readonly isGold: boolean;
  readonly value: number;
}

export interface SettlementViewModel {
  readonly title: '安全撤离' | '行动受挫';
  readonly extracted: boolean;
  /** Numeric total value for animated roll-up */
  readonly totalValueNumber: number;
  /** Zero-value hiding: null when 0 */
  readonly totalValueText: string | null;
  /** Zero-value hiding: null when 0 */
  readonly overflowCashText: string | null;
  /** Zero-value hiding: null when 0 */
  readonly floorCashText: string | null;
  readonly items: readonly SettlementItemViewModel[];
  readonly safeboxItems: readonly SettlementItemViewModel[];
  readonly highlightGoldItem: {
    readonly itemId: ItemKind;
    readonly name: string;
    readonly valueText: string;
  } | null;
  readonly bossesDefeatedNames: readonly string[];
  readonly readOnlyNotice: string | null;
  readonly primaryActionLabel: '回院';
  readonly secondaryActionLabel: '重来';
}

export interface SessionActionResult {
  readonly ok: boolean;
  readonly events: readonly SimEvent[];
}

export interface GooseSessionApi {
  readonly isReadOnlyLocked: boolean;
  getScreen(): AppScreen;
  getProfile(): ProfileState;
  dismissTitleCover(): void;
  enterHideout(): void;
  selectRaidMap(mapId: RaidMapId): void;
  deployRaid(seed?: number, mapId?: RaidMapId): void;
  step(dt: number, input: PlayerInput): readonly SimEvent[];
  drainEvents(): readonly SimEvent[];
  takeLootSlot(slotUid: string): boolean;
  takeAllRevealedLoot(): readonly TakenLootEntry[];
  takeLootSlotToSafebox(slotUid: string): boolean;
  moveBagToSafebox(uid: string): boolean;
  moveSafeboxToBag(uid: string): boolean;
  useQuickHeal(): boolean;
  throwGrenade(): boolean;
  interactNearest(): boolean;
  closeContainer(): void;
  openHideoutStation(kind: HideoutStationKind): void;
  closeHideoutOverlay(): void;
  sellStashItem(uid: string, opId?: string): boolean;
  clearJunkStash(opId?: string): number;
  buyMerchantOffer(offerId: MerchantOfferId, opId?: string): boolean;
  buyBagUpgrade(useCashFallback: boolean, opId?: string): boolean;
  buyShotgunUpgrade(useCashFallback: boolean, opId?: string): boolean;
  buySafeboxUpgrade(useCashFallback: boolean, opId?: string): boolean;
  buyStashUpgrade(useCashFallback: boolean, opId?: string): boolean;
  equipWeapon(weaponId: WeaponId): boolean;
  toggleWeaponMod(modId: WeaponModId): boolean;
  claimPrimaryGoal(opId?: string): boolean;
  claimSecondaryGoal(opId?: string): boolean;
  claimGoal(goalId: GoalId, opId?: string): boolean;
  setCosmetic(cosmetic: Partial<CosmeticLoadout>): void;
  commitRunSettlement(): void;
  setPaused(paused: boolean): void;
  setMuted(muted: boolean): void;
  getHudViewModel(): HudViewModel;
  getLootOverlayViewModel(bagOnly: boolean): LootOverlayViewModel | null;
  getHideoutOverlayViewModel(): HideoutOverlayViewModel | null;
  getMinimapViewModel(): MinimapViewModel | null;
  getSettlementViewModel(): SettlementViewModel | null;
}
