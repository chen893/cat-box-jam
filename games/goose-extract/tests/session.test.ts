import { describe, expect, it } from 'vitest';
import {
  ARMOR_SPECS,
  BAG_UPGRADE_RECIPE,
  BASE_BAG_SLOTS,
  BASE_SAFEBOX_SLOTS,
  DEFAULT_COSMETIC,
  DEFAULT_WEAPON_MODS,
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
  getItemDef,
  type ArmorTier,
  type BagItem,
  type CosmeticLoadout,
  type DoorEntity,
  type EnemyEntity,
  type ExtractionZone,
  type LoadoutConfig,
  type MapId,
  type PlayerInput,
  type RunSettlement,
  type SimEvent,
  type TrophyId,
  type WeaponId,
  type WeaponMods,
  type WorldSnapshot,
} from '../packages/core/src/index.ts';
import {
  COPY_BUTTONS,
  COPY_GOALS,
  COPY_NOTICES,
  COPY_TITLES,
  GooseSessionController,
  PROFILE_STORAGE_KEY,
  createMemoryStorageAdapter,
  createRollingOpIdGenerator,
  type ProfileState,
  type StorageAdapter,
} from '../packages/session/src/index.ts';

const DT = 1 / 60;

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

function makeInput(overrides: Partial<PlayerInput> = {}): PlayerInput {
  return { ...IDLE_INPUT, ...overrides };
}

function makeProfileJson(overrides: Partial<ProfileState> = {}): string {
  const base: ProfileState = {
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
    equippedMods: { ...DEFAULT_WEAPON_MODS },
    armorTier: 0,
    armorDurability: 0,
    grenades: 1,
    goalClaimed: false,
    goal2Claimed: false,
    completedGoalIds: [],
    defeatedBosses: [],
    unlockedVaults: [],
    collectedTrophyIds: [],
    cosmetic: { ...DEFAULT_COSMETIC },
    selectedMapId: 'bus_alley',
    settledRunIds: [],
    appliedOpIds: [],
    nextRunSeq: 1,
    revision: 0,
    pendingRaidCarry: null,
    muted: false,
    ...overrides,
  };
  return JSON.stringify(base);
}

function makeSettlement(
  overrides: Partial<RunSettlement> & { runId: string; extracted: boolean },
): RunSettlement {
  return {
    durationSec: 30,
    kills: 0,
    items: [],
    safeboxItems: [],
    rawCashCarried: 0,
    cash: 0,
    totalValue: null,
    armorTier: 0,
    armorDurability: 0,
    grenadesLeft: 1,
    bossesDefeated: [],
    vaultsUnlocked: [],
    ...overrides,
  };
}

function createSpyStorage(initial?: Record<string, string>) {
  const inner = createMemoryStorageAdapter(initial);
  const writes: { key: string; value: string }[] = [];
  const adapter: StorageAdapter = {
    read(key: string): string | null {
      return inner.read(key);
    },
    write(key: string, value: string): void {
      writes.push({ key, value });
      inner.write(key, value);
    },
  };
  return { adapter, writes };
}

/**
 * Controlled deterministic stub world for exact settlement, hideout-station,
 * safebox, boss HUD, and minimap tests without mutating GooseWorld internals.
 */
function createControlledWorldStub(config: {
  settlement?: RunSettlement | null;
  phase?: WorldSnapshot['phase'];
  interactPrompt?: WorldSnapshot['interactPrompt'];
  cash?: number;
  bagMaxSlots?: number;
  safeboxMaxSlots?: number;
  bag?: BagItem[];
  safebox?: BagItem[];
  armorTier?: ArmorTier;
  armorDurability?: number;
  grenades?: number;
  stormIntensity?: number;
  sandstormIntensity?: number;
  enemies?: EnemyEntity[];
  doors?: DoorEntity[];
  extractionZones?: ExtractionZone[];
  playerPos?: { x: number; z: number };
}) {
  const realWorld = new GooseWorld(7);
  let lastResetArgs: {
    seed: number;
    mapId?: MapId;
    loadout?: LoadoutConfig;
  } | null = null;
  let currentPhase: WorldSnapshot['phase'] = config.phase ?? 'playing';
  let currentSettlement: RunSettlement | null = config.settlement ?? null;
  let currentPrompt: WorldSnapshot['interactPrompt'] =
    config.interactPrompt ?? null;
  let currentBagMax = config.bagMaxSlots ?? BASE_BAG_SLOTS;
  let currentSafeboxMax = config.safeboxMaxSlots ?? BASE_SAFEBOX_SLOTS;
  let currentWeaponId: WeaponId = 'short_rifle';
  let currentMods: WeaponMods = { ...DEFAULT_WEAPON_MODS };
  let currentCosmetic: CosmeticLoadout = { ...DEFAULT_COSMETIC };
  let currentArmorTier: ArmorTier = config.armorTier ?? 0;
  let currentArmorDur =
    config.armorDurability ?? ARMOR_SPECS[currentArmorTier].maxDurability;
  let currentGrenades = config.grenades ?? 1;
  const currentBag: BagItem[] = config.bag ? config.bag.slice() : [];
  const currentSafebox: BagItem[] = config.safebox
    ? config.safebox.slice()
    : [];
  let openContainerId: string | null = null;
  const currentCash = config.cash ?? 0;

  let throwGrenadeCalls = 0;
  const moveBagToSafeboxCalls: string[] = [];
  const moveSafeboxToBagCalls: string[] = [];
  const takeLootToSafeboxCalls: string[] = [];

  const applyLoadout = (loadout?: Partial<LoadoutConfig>) => {
    if (!loadout) return;
    if (loadout.bagMaxSlots !== undefined) {
      currentBagMax = loadout.bagMaxSlots;
    }
    if (loadout.safeboxMaxSlots !== undefined) {
      currentSafeboxMax = loadout.safeboxMaxSlots;
    }
    if (loadout.weaponId !== undefined) {
      currentWeaponId = loadout.weaponId;
    }
    if (loadout.mods !== undefined) {
      currentMods = {
        optic:
          loadout.mods.optic !== undefined
            ? Boolean(loadout.mods.optic)
            : currentMods.optic,
        extMag:
          loadout.mods.extMag !== undefined
            ? Boolean(loadout.mods.extMag)
            : currentMods.extMag,
        silencer:
          loadout.mods.silencer !== undefined
            ? Boolean(loadout.mods.silencer)
            : currentMods.silencer,
      };
    }
    if (loadout.armorTier !== undefined) {
      currentArmorTier = loadout.armorTier;
    }
    if (loadout.armorDurability !== undefined) {
      currentArmorDur = loadout.armorDurability;
    }
    if (loadout.grenades !== undefined) {
      currentGrenades = loadout.grenades;
    }
    if (loadout.cosmetic !== undefined) {
      currentCosmetic = { ...loadout.cosmetic };
    }
  };

  const stub = {
    map: realWorld.map,
    reset(seed?: number, mapId?: MapId, loadout?: LoadoutConfig): void {
      lastResetArgs = {
        seed: seed ?? 7,
        mapId,
        loadout,
      };
      applyLoadout(loadout);
      currentBag.length = 0;
      currentSafebox.length = 0;
      if (loadout?.carriedKeys) {
        for (let i = 0; i < loadout.carriedKeys.length; i += 1) {
          currentBag.push({
            uid: `carried_key_${i}`,
            itemId: loadout.carriedKeys[i]!,
            count: 1,
          });
        }
      }
      if (loadout?.carriedMedkits) {
        for (let i = 0; i < loadout.carriedMedkits; i += 1) {
          currentBag.push({
            uid: `carried_medkit_${i}`,
            itemId: 'medkit',
            count: 1,
          });
        }
      }
      currentPhase = 'playing';
      currentSettlement = null;
    },
    applyLoadout(loadout: Partial<LoadoutConfig>): void {
      applyLoadout(loadout);
    },
    step(_dt: number, _input: PlayerInput): SimEvent[] {
      return [];
    },
    getSnapshot(): WorldSnapshot {
      const base = realWorld.getSnapshot();
      return {
        ...base,
        phase: currentPhase,
        player: {
          ...base.player,
          x: config.playerPos ? config.playerPos.x : base.player.x,
          z: config.playerPos ? config.playerPos.z : base.player.z,
          cash: currentCash,
          bagMaxSlots: currentBagMax,
          bag: currentBag.slice(),
          safeboxMaxSlots: currentSafeboxMax,
          safebox: currentSafebox.slice(),
          weaponId: currentWeaponId,
          mods: { ...currentMods },
          armorTier: currentArmorTier,
          armorDurability: currentArmorDur,
          armorMaxDurability: ARMOR_SPECS[currentArmorTier].maxDurability,
          grenades: currentGrenades,
          maxGrenades: MAX_CARRIED_GRENADES,
          cosmetic: { ...currentCosmetic },
          openContainerId,
        },
        enemies: config.enemies ?? base.enemies,
        doors: config.doors ?? base.doors,
        extractionZones: config.extractionZones ?? base.extractionZones,
        stormIntensity: config.stormIntensity ?? 0,
        sandstormIntensity: config.sandstormIntensity ?? 0,
        interactPrompt: currentPrompt,
        settlement: currentSettlement,
      };
    },
    takeLootSlot(_containerId: string, _slotUid: string): SimEvent[] {
      return [];
    },
    takeLootSlotToSafebox(slotUid: string, _containerId?: string): SimEvent[] {
      takeLootToSafeboxCalls.push(slotUid);
      return [
        {
          type: 'loot_taken',
          itemId: 'gold_egg',
          rarity: 'gold',
          isCurrency: false,
          value: getItemDef('gold_egg').value,
        },
      ];
    },
    moveBagToSafebox(uid: string): boolean {
      moveBagToSafeboxCalls.push(uid);
      const idx = currentBag.findIndex((i) => i.uid === uid);
      if (idx === -1 || currentSafeboxMax <= 0) {
        return false;
      }
      if (currentSafebox.length < currentSafeboxMax) {
        const [item] = currentBag.splice(idx, 1);
        currentSafebox.push(item!);
        return true;
      }
      // Atomic 1-for-1 swap matching real GooseWorld
      const fromBag = currentBag[idx]!;
      const fromSafe = currentSafebox[0]!;
      currentBag[idx] = fromSafe;
      currentSafebox[0] = fromBag;
      return true;
    },
    moveSafeboxToBag(uid: string): boolean {
      moveSafeboxToBagCalls.push(uid);
      const idx = currentSafebox.findIndex((i) => i.uid === uid);
      if (idx === -1 || currentBag.length >= currentBagMax) {
        return false;
      }
      const [item] = currentSafebox.splice(idx, 1);
      currentBag.push(item!);
      return true;
    },
    throwGrenade(): SimEvent[] {
      if (currentGrenades <= 0) return [];
      throwGrenadeCalls += 1;
      currentGrenades -= 1;
      return [
        {
          type: 'grenade_thrown',
          ownerFaction: 'player',
          x: 0,
          z: 0,
          targetX: 5,
          targetZ: 0,
        },
      ];
    },
    useQuickHeal(): SimEvent[] {
      return [];
    },
    toggleDoor(_doorId: string): SimEvent[] {
      return [];
    },
    openContainer(id: string): boolean {
      openContainerId = id;
      return true;
    },
    closeContainer(): void {
      openContainerId = null;
    },
  };

  return {
    world: stub as unknown as GooseWorld,
    setSettlement(next: RunSettlement | null, phase: WorldSnapshot['phase']) {
      currentSettlement = next;
      currentPhase = phase;
    },
    setInteractPrompt(next: WorldSnapshot['interactPrompt']) {
      currentPrompt = next;
    },
    setOpenContainerId(id: string | null) {
      openContainerId = id;
    },
    getLastResetArgs() {
      return lastResetArgs;
    },
    getThrowGrenadeCalls() {
      return throwGrenadeCalls;
    },
    getMoveBagToSafeboxCalls() {
      return moveBagToSafeboxCalls;
    },
    getMoveSafeboxToBagCalls() {
      return moveSafeboxToBagCalls;
    },
    getTakeLootToSafeboxCalls() {
      return takeLootToSafeboxCalls;
    },
  };
}

/** Steers the real player goose along straight waypoints via GooseSessionController.step(). */
function steerSessionTo(
  session: GooseSessionController,
  waypoints: readonly { x: number; z: number }[],
  maxSteps = 1800,
): SimEvent[] {
  const events: SimEvent[] = [];
  let wpIdx = 0;
  for (let i = 0; i < maxSteps && wpIdx < waypoints.length; i += 1) {
    const snap = session.getWorld().getSnapshot();
    if (snap.phase !== 'playing') break;
    const wp = waypoints[wpIdx]!;
    const dx = wp.x - snap.player.x;
    const dz = wp.z - snap.player.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.45) {
      wpIdx += 1;
      continue;
    }
    const stepEvents = session.step(
      DT,
      makeInput({
        moveX: dx / dist,
        moveZ: dz / dist,
        aimX: wp.x,
        aimZ: wp.z,
      }),
    );
    events.push(...stepEvents);
  }
  return events;
}

describe('GooseSessionController — Hard Economic Redline (Zero Arbitrage)', () => {
  it('enforces offer.price > sellValue * quantity for EVERY item in MERCHANT_CATALOG', () => {
    expect(MERCHANT_CATALOG.length).toBeGreaterThanOrEqual(10);
    for (const offer of MERCHANT_CATALOG) {
      expect(offer.price).toBeGreaterThan(0);
      if (offer.itemId !== undefined) {
        const sellValue = getItemDef(offer.itemId).value;
        const qty = offer.quantity ?? 1;
        expect(offer.price).toBeGreaterThan(sellValue * qty);
      }
    }
  });

  it('prevents buy-and-resell profit loop on merchant stash items', () => {
    const storage = createMemoryStorageAdapter({
      [PROFILE_STORAGE_KEY]: makeProfileJson({ cash: 1000 }),
    });
    const session = new GooseSessionController({ storage, skipTitleCover: true });

    const cashBefore = session.getProfile().cash;
    expect(session.buyMerchantOffer('buy_medkit', 'op_arb_1')).toBe(true);
    const boughtUid = session.getProfile().stash[0]!.uid;
    expect(session.sellStashItem(boughtUid, 'op_arb_sell_1')).toBe(true);
    expect(session.getProfile().cash).toBeLessThan(cashBefore);
  });
});

describe('GooseSessionController — Storage Read-Only Lock & Clean Schema v2 (LL-015)', () => {
  it('enters isReadOnlyLocked=true when StorageAdapter.read throws and NEVER calls write', () => {
    let writeCount = 0;
    const brokenStorage: StorageAdapter = {
      read(): string | null {
        throw new Error('EIO: storage read failed');
      },
      write(): void {
        writeCount += 1;
      },
    };

    const stub = createControlledWorldStub({
      phase: 'extracted',
      settlement: makeSettlement({
        runId: 'run_readonly_1',
        extracted: true,
        items: [{ uid: 'w1', itemId: 'wrench', count: 1 }],
        rawCashCarried: 120,
        cash: 120,
        totalValue: 205,
      }),
    });

    const session = new GooseSessionController({
      storage: brokenStorage,
      initialScreen: 'raid',
      worldFactory: () => stub.world,
    });

    expect(session.isReadOnlyLocked).toBe(true);
    expect(session.getHudViewModel().readOnlyNotice).toBe(COPY_TITLES.readOnly);

    // Trigger every write-producing operation; none may invoke storage.write
    session.commitRunSettlement();
    session.setMuted(true);
    session.enterHideout();
    expect(session.claimPrimaryGoal()).toBe(false);
    expect(session.buyBagUpgrade(true)).toBe(false);
    expect(session.buyMerchantOffer('buy_armor_1')).toBe(false);
    expect(session.clearJunkStash()).toBe(0);
    expect(writeCount).toBe(0);
    expect(session.isReadOnlyLocked).toBe(true);
  });

  it('locks read-only on corrupted JSON, legacy schemaVersion=1, or invalid enums without wiping storage', () => {
    const badPayloads = [
      '{"schemaVersion":2,"cash":',
      JSON.stringify({ schemaVersion: 1, cash: 500, stash: [] }),
      JSON.stringify({ schemaVersion: 99, cash: 500 }),
      makeProfileJson({ equippedWeapon: 'laser' as WeaponId }),
      makeProfileJson({ selectedMapId: 'hideout_yard' as 'bus_alley' }),
      makeProfileJson({
        cosmetic: { featherColor: 'purple' as 'snow', helmetStyle: 'steel' },
      }),
      makeProfileJson({
        cosmetic: { featherColor: 'snow', helmetStyle: 'crown' as 'steel' },
      }),
      makeProfileJson({ armorTier: 5 as ArmorTier }),
      makeProfileJson({ grenades: 99 }),
      makeProfileJson({ collectedTrophyIds: ['not_a_trophy' as TrophyId] }),
      (() => {
        const obj = JSON.parse(makeProfileJson()) as Record<string, unknown>;
        delete obj.collectedTrophyIds;
        return JSON.stringify(obj);
      })(),
    ];

    for (const raw of badPayloads) {
      let writeCount = 0;
      const badStorage: StorageAdapter = {
        read: () => raw,
        write: () => {
          writeCount += 1;
        },
      };
      const session = new GooseSessionController(badStorage);
      expect(session.isReadOnlyLocked).toBe(true);
      expect(session.getHudViewModel().readOnlyNotice).toBe('只读');
      session.selectRaidMap('freight_yard');
      session.setCosmetic({ featherColor: 'charcoal' });
      session.setMuted(true);
      expect(session.buyMerchantOffer('buy_medkit')).toBe(false);
      expect(writeCount).toBe(0);
    }
  });
});

describe('GooseSessionController — Black-Market Merchant, opId Dedup & Clear Junk', () => {
  it('buys armor, grenade pack, keys, weapons & mods with atomic persist and opId deduplication', () => {
    const { adapter, writes } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({ cash: 3000, grenades: 0 }),
    });
    const session = new GooseSessionController({
      storage: adapter,
      skipTitleCover: true,
    });

    // 1. Buy tier-1 armor -> equips full durability
    expect(session.buyMerchantOffer('buy_armor_1', 'op_arm1')).toBe(true);
    expect(writes.length).toBe(1);
    expect(session.getProfile().armorTier).toBe(1);
    expect(session.getProfile().armorDurability).toBe(
      ARMOR_SPECS[1].maxDurability,
    );
    expect(session.drainEvents()).toEqual([{ type: 'upgrade_stamp' }]);

    // Duplicate opId rejected -> no cash spent, no write
    const cashAfterArm1 = session.getProfile().cash;
    expect(session.buyMerchantOffer('buy_armor_2', 'op_arm1')).toBe(false);
    expect(session.getProfile().cash).toBe(cashAfterArm1);
    expect(writes.length).toBe(1);

    // Cannot rebuy same tier armor while full durability
    expect(session.buyMerchantOffer('buy_armor_1', 'op_arm1_dup')).toBe(false);

    // Can upgrade to tier-2 armor
    expect(session.buyMerchantOffer('buy_armor_2', 'op_arm2')).toBe(true);
    expect(session.getProfile().armorTier).toBe(2);
    expect(session.getProfile().armorDurability).toBe(
      ARMOR_SPECS[2].maxDurability,
    );

    // Cannot downgrade to tier-1 while tier-2 is at full durability
    expect(session.buyMerchantOffer('buy_armor_1', 'op_arm_down')).toBe(false);

    // 2. Buy grenade packs -> 0 -> 2 -> capped at 3 -> full rejects
    expect(session.buyMerchantOffer('buy_grenade_pack', 'op_gren1')).toBe(true);
    expect(session.getProfile().grenades).toBe(2);
    expect(session.buyMerchantOffer('buy_grenade_pack', 'op_gren2')).toBe(true);
    expect(session.getProfile().grenades).toBe(MAX_CARRIED_GRENADES);
    expect(session.buyMerchantOffer('buy_grenade_pack', 'op_gren3')).toBe(false);

    // 3. Buy keys & medkit into stash
    expect(session.buyMerchantOffer('buy_office_key', 'op_k1')).toBe(true);
    expect(session.buyMerchantOffer('buy_port_key', 'op_k2')).toBe(true);
    expect(session.buyMerchantOffer('buy_medkit', 'op_m1')).toBe(true);
    expect(session.getProfile().stash.map((i) => i.itemId)).toEqual([
      'office_key',
      'port_key',
      'medkit',
    ]);

    // 4. Buy SMG & DMR -> unlocked & auto-equipped; cannot buy twice
    expect(session.equipWeapon('smg')).toBe(false);
    expect(session.buyMerchantOffer('buy_smg', 'op_smg')).toBe(true);
    expect(session.getProfile().unlockedWeapons).toContain('smg');
    expect(session.getProfile().equippedWeapon).toBe('smg');
    expect(session.buyMerchantOffer('buy_smg', 'op_smg_2')).toBe(false);

    expect(session.buyMerchantOffer('buy_dmr', 'op_dmr')).toBe(true);
    expect(session.getProfile().equippedWeapon).toBe('dmr');
    expect(session.equipWeapon('smg')).toBe(true);
    expect(session.getProfile().equippedWeapon).toBe('smg');

    // 5. Buy optic & silencer mods -> auto-enabled & toggleable
    expect(session.toggleWeaponMod('optic')).toBe(false); // locked
    expect(session.buyMerchantOffer('buy_optic', 'op_optic')).toBe(true);
    expect(session.getProfile().unlockedMods).toContain('optic');
    expect(session.getProfile().equippedMods.optic).toBe(true);
    expect(session.buyMerchantOffer('buy_optic', 'op_optic_2')).toBe(false);

    expect(session.toggleWeaponMod('optic')).toBe(true);
    expect(session.getProfile().equippedMods.optic).toBe(false);
    expect(session.toggleWeaponMod('optic')).toBe(true);
    expect(session.getProfile().equippedMods.optic).toBe(true);

    // Reload from persisted storage -> entire schemaVersion=2 state restored cleanly
    const reloaded = new GooseSessionController({
      storage: adapter,
      skipTitleCover: true,
    });
    expect(reloaded.isReadOnlyLocked).toBe(false);
    expect(reloaded.getProfile().armorTier).toBe(2);
    expect(reloaded.getProfile().grenades).toBe(3);
    expect(reloaded.getProfile().unlockedWeapons).toContain('smg');
    expect(reloaded.getProfile().unlockedWeapons).toContain('dmr');
    expect(reloaded.getProfile().unlockedMods).toContain('optic');
    expect(reloaded.getProfile().equippedMods.optic).toBe(true);
    // Persisted opId still prevents replay after reload
    expect(reloaded.buyMerchantOffer('buy_medkit', 'op_m1')).toBe(false);
  });

  it('clearJunkStash sells ONLY non-wanted ordinary junk in 1 atomic write and preserves gold, keys, armor & wanted materials', () => {
    const { adapter, writes } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        cash: 10,
        bagUpgraded: false, // wrench is wanted
        shotgunUnlocked: false, // battery is wanted
        safeboxUpgraded: false, // radio is wanted
        stash: [
          { uid: 'j_nut', itemId: 'nut', count: 1 }, // junk (35)
          { uid: 'j_bis', itemId: 'biscuit', count: 1 }, // junk (40)
          { uid: 'j_ket', itemId: 'ketchup', count: 1 }, // junk (55)
          { uid: 'w_wr', itemId: 'wrench', count: 1 }, // wanted
          { uid: 'w_bat', itemId: 'battery', count: 1 }, // wanted
          { uid: 'w_rad', itemId: 'radio', count: 1 }, // wanted
          { uid: 'g_egg', itemId: 'gold_egg', count: 1 }, // gold
          { uid: 'k_off', itemId: 'office_key', count: 1 }, // key
          { uid: 'a_1', itemId: 'armor_1', count: 1 }, // armor
        ],
      }),
    });

    const session = new GooseSessionController({
      storage: adapter,
      skipTitleCover: true,
    });

    session.openHideoutStation('stash');
    const vmBefore = session.getHideoutOverlayViewModel()!;
    expect(vmBefore.clearJunkCount).toBe(3);
    expect(vmBefore.clearJunkValueText).toBe(
      `$${getItemDef('nut').value + getItemDef('biscuit').value + getItemDef('ketchup').value}`,
    );

    const sold = session.clearJunkStash('op_clear_1');
    expect(sold).toBe(3);
    expect(writes.length).toBe(1);
    expect(session.getProfile().cash).toBe(
      10 +
        getItemDef('nut').value +
        getItemDef('biscuit').value +
        getItemDef('ketchup').value,
    );
    expect(session.getProfile().stash.map((i) => i.uid)).toEqual([
      'w_wr',
      'w_bat',
      'w_rad',
      'g_egg',
      'k_off',
      'a_1',
    ]);
    expect(session.drainEvents()).toEqual([{ type: 'cash_sell', amount: 130 }]);

    // Calling again with nothing left returns 0 and writes nothing
    expect(session.clearJunkStash('op_clear_2')).toBe(0);
    expect(writes.length).toBe(1);

    // Zero-value hiding when clearJunkCount === 0
    const vmAfter = session.getHideoutOverlayViewModel()!;
    expect(vmAfter.clearJunkCount).toBe(0);
    expect(vmAfter.clearJunkValueText).toBeNull();
  });

  it('protects gold items with two-step sell confirmation even after bring_gold is claimed', () => {
    const { adapter, writes } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        goal2Claimed: true,
        completedGoalIds: ['bring_gold'],
        stash: [{ uid: 'g1', itemId: 'gold_egg', count: 1 }],
      }),
    });

    const session = new GooseSessionController({
      storage: adapter,
      skipTitleCover: true,
    });

    // 1st click only enters confirmation state; opId is NOT burned yet
    expect(session.sellStashItem('g1', 'op_sell_gold')).toBe(false);
    expect(writes.length).toBe(0);
    expect(session.getProfile().stash.length).toBe(1);

    // 2nd click confirms and sells
    expect(session.sellStashItem('g1', 'op_sell_gold')).toBe(true);
    expect(writes.length).toBe(1);
    expect(session.getProfile().stash.length).toBe(0);
    expect(session.getProfile().cash).toBe(getItemDef('gold_egg').value);
  });
});

describe('GooseSessionController — Safebox, Armor, Grenades, Key Conservation & Settlement', () => {
  it('preserves safebox items 100% on BOTH extraction AND defeat, with strict runId idempotency', () => {
    // 1. Defeat with gold_egg in safebox + nut in bag (bag lost, safebox kept!)
    const { adapter, writes } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        cash: 20,
        armorTier: 2,
        armorDurability: ARMOR_SPECS[2].maxDurability,
        grenades: 2,
      }),
    });

    const stubDefeat = createControlledWorldStub({
      phase: 'defeated',
      settlement: makeSettlement({
        runId: 'run_safebox_defeat_1',
        extracted: false,
        items: [{ uid: 'lost_bag', itemId: 'radio', count: 1 }],
        safeboxItems: [{ uid: 'sb_gold', itemId: 'gold_egg', count: 1 }],
        rawCashCarried: 101,
        cash: 0,
        totalValue: null,
        armorTier: 2,
        armorDurability: 40,
        grenadesLeft: 0,
        bossesDefeated: ['captain_goose'],
      }),
    });

    const s1 = new GooseSessionController({
      storage: adapter,
      initialScreen: 'raid',
      worldFactory: () => stubDefeat.world,
    });

    s1.commitRunSettlement();
    expect(writes.length).toBe(1);

    const p1 = s1.getProfile();
    // Safebox gold_egg kept in stash; bag radio lost!
    expect(p1.stash.map((i) => i.itemId)).toEqual(['gold_egg']);
    // 50% cash floor: 20 + floor(101 * 0.5) = 70
    expect(p1.cash).toBe(70);
    // Defeat breaks armor to 0!
    expect(p1.armorTier).toBe(0);
    expect(p1.armorDurability).toBe(0);
    // Grenades left saved as 0 (next deployRaid will grant 1 free)
    expect(p1.grenades).toBe(0);
    // Boss kill milestone persisted even on defeat
    expect(p1.defeatedBosses).toEqual(['captain_goose']);

    const vm1 = s1.getSettlementViewModel()!;
    expect(vm1.extracted).toBe(false);
    expect(vm1.floorCashText).toBe('$50');
    expect(vm1.totalValueNumber).toBe(getItemDef('gold_egg').value + 50);
    expect(vm1.totalValueText).toBe(`$${getItemDef('gold_egg').value + 50}`);
    expect(vm1.safeboxItems.length).toBe(1);
    expect(vm1.safeboxItems[0]!.itemId).toBe('gold_egg');
    expect(vm1.highlightGoldItem).toEqual({
      itemId: 'gold_egg',
      name: '金鹅蛋',
      valueText: `$${getItemDef('gold_egg').value}`,
    });
    expect(vm1.bossesDefeatedNames).toEqual([COPY_TITLES.bossCaptain]);

    // Repeat settlement with same runId -> strict no-op (no duplicate gold_egg!)
    s1.commitRunSettlement();
    s1.commitRunSettlement();
    expect(writes.length).toBe(1);
    expect(s1.getProfile().stash.length).toBe(1);

    // 2. Deploying next raid with 0 grenades automatically grants 1 free starting grenade
    s1.deployRaid(555, 'bus_alley');
    expect(stubDefeat.getLastResetArgs()?.loadout?.grenades).toBe(1);

    // 3. Extraction preserves remaining armor durability, grenades, safebox + bag items & vault unlock
    stubDefeat.setSettlement(
      makeSettlement({
        runId: 'run_safebox_extract_2',
        extracted: true,
        items: [{ uid: 'bag_wr', itemId: 'wrench', count: 1 }],
        safeboxItems: [{ uid: 'sb_gpu', itemId: 'gpu_card', count: 1 }],
        rawCashCarried: 60,
        cash: 60,
        totalValue: 60 + getItemDef('wrench').value + getItemDef('gpu_card').value,
        armorTier: 3,
        armorDurability: 87,
        grenadesLeft: 2,
        vaultsUnlocked: ['freight_yard'],
      }),
      'extracted',
    );
    s1.commitRunSettlement();
    expect(writes.length).toBe(3);

    const p2 = s1.getProfile();
    expect(p2.stash.map((i) => i.itemId)).toEqual([
      'gold_egg',
      'gpu_card',
      'wrench',
    ]);
    expect(p2.armorTier).toBe(3);
    expect(p2.armorDurability).toBe(87);
    expect(p2.grenades).toBe(2);
    expect(p2.unlockedVaults).toEqual(['freight_yard']);

    // Idempotent check again
    s1.commitRunSettlement();
    expect(writes.length).toBe(3);
    expect(s1.getProfile().stash.length).toBe(3);
  });

  it('converts full-stash safebox overflow 100% into cash on defeat (never swallows items)', () => {
    const fullStash: BagItem[] = [];
    for (let i = 0; i < STASH_CAPACITY; i += 1) {
      fullStash.push({ uid: `full_${i}`, itemId: 'nut', count: 1 });
    }
    const { adapter, writes } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({ cash: 10, stash: fullStash }),
    });
    const stub = createControlledWorldStub({
      phase: 'defeated',
      settlement: makeSettlement({
        runId: 'run_sb_overflow',
        extracted: false,
        safeboxItems: [{ uid: 'sb_egg', itemId: 'gold_egg', count: 1 }],
        rawCashCarried: 0,
      }),
    });
    const session = new GooseSessionController({
      storage: adapter,
      initialScreen: 'raid',
      worldFactory: () => stub.world,
    });

    session.commitRunSettlement();
    expect(writes.length).toBe(1);
    expect(session.getProfile().stash.length).toBe(STASH_CAPACITY);
    expect(session.getProfile().cash).toBe(10 + getItemDef('gold_egg').value);
    expect(session.getSettlementViewModel()!.overflowCashText).toBe(
      `$${getItemDef('gold_egg').value}`,
    );
  });

  it('conserves vault keys on deployRaid (withdraws matching key from stash into carriedKeys without duplication)', () => {
    const { adapter, writes } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        stash: [
          { uid: 'k_off', itemId: 'office_key', count: 1 },
          { uid: 'k_port', itemId: 'port_key', count: 1 },
        ],
      }),
    });
    const stub = createControlledWorldStub({});
    const session = new GooseSessionController({
      storage: adapter,
      skipTitleCover: true,
      worldFactory: () => stub.world,
    });

    // Deploy to freight_yard -> withdraws port_key ONLY, leaves office_key in stash, single atomic write
    session.deployRaid(9001, 'freight_yard');
    expect(writes.length).toBe(1);
    expect(stub.getLastResetArgs()?.loadout?.carriedKeys).toEqual(['port_key']);
    expect(session.getProfile().stash.map((i) => i.itemId)).toEqual([
      'office_key',
    ]);
  });

  it('forwards throwGrenade, moveBagToSafebox, moveSafeboxToBag, and takeLootSlotToSafebox to world', () => {
    const stub = createControlledWorldStub({
      bag: [{ uid: 'b_egg', itemId: 'gold_egg', count: 1 }],
      safebox: [],
      grenades: 2,
    });
    const session = new GooseSessionController({
      storage: createMemoryStorageAdapter(),
      initialScreen: 'raid',
      worldFactory: () => stub.world,
    });

    expect(session.moveBagToSafebox('b_egg')).toBe(true);
    expect(stub.getMoveBagToSafeboxCalls()).toEqual(['b_egg']);
    expect(session.getHudViewModel().safeboxCountText).toBe('1/1');

    expect(session.moveSafeboxToBag('b_egg')).toBe(true);
    expect(stub.getMoveSafeboxToBagCalls()).toEqual(['b_egg']);
    expect(session.getHudViewModel().safeboxCountText).toBe('0/1');

    stub.setOpenContainerId('crate_1');
    expect(session.takeLootSlotToSafebox('slot_gold')).toBe(true);
    expect(stub.getTakeLootToSafeboxCalls()).toEqual(['slot_gold']);
    expect(session.drainEvents().some((e) => e.type === 'loot_taken')).toBe(true);

    expect(session.throwGrenade()).toBe(true);
    expect(stub.getThrowGrenadeCalls()).toBe(1);
    expect(session.drainEvents().some((e) => e.type === 'grenade_thrown')).toBe(
      true,
    );
  });
});

describe('GooseSessionController — 4 Workbench Upgrades & 6-Stage Rolling Goals', () => {
  it('supports safebox upgrade (1->2) and stash upgrade (12->24) via material OR cash fallback', () => {
    const { adapter, writes } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        cash: STASH_UPGRADE_RECIPE.cashFallbackCost,
        stash: [{ uid: 'rad_1', itemId: 'radio', count: 1 }],
      }),
    });
    const stub = createControlledWorldStub({});
    const session = new GooseSessionController({
      storage: adapter,
      skipTitleCover: true,
      worldFactory: () => stub.world,
    });

    // Safebox upgrade via radio material
    expect(session.buySafeboxUpgrade(false, 'op_sb_up')).toBe(true);
    expect(session.getProfile().safeboxUpgraded).toBe(true);
    expect(session.getProfile().stash.length).toBe(0);
    expect(session.buySafeboxUpgrade(false, 'op_sb_up')).toBe(false);

    // Stash upgrade via cash fallback ($340)
    expect(session.buyStashUpgrade(true, 'op_st_up')).toBe(true);
    expect(session.getProfile().stashUpgraded).toBe(true);
    expect(session.getProfile().cash).toBe(0);
    expect(writes.length).toBe(2);

    session.openHideoutStation('stash');
    const vm = session.getHideoutOverlayViewModel()!;
    expect(vm.stashCapacity).toBe(UPGRADED_STASH_CAPACITY);
    expect(vm.stashCountText).toBe(`0/${UPGRADED_STASH_CAPACITY}`);
    expect(vm.safeboxUpgrade.upgraded).toBe(true);
    expect(vm.stashUpgrade.upgraded).toBe(true);

    // Deploying raid passes safeboxMaxSlots=2
    session.deployRaid(4242);
    expect(stub.getLastResetArgs()?.loadout?.safeboxMaxSlots).toBe(
      UPGRADED_SAFEBOX_SLOTS,
    );
    expect(session.getHudViewModel().safeboxMaxSlots).toBe(
      UPGRADED_SAFEBOX_SLOTS,
    );
  });

  it('surfaces at most 2 active rolling goals at once and advances through all 6 stages cleanly', () => {
    const { adapter } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        cash: 0,
        stash: [
          { uid: 'w1', itemId: 'wrench', count: 1 },
          { uid: 'g1', itemId: 'gold_egg', count: 1 },
        ],
        defeatedBosses: ['captain_goose', 'desert_bandit', 'snow_sniper'],
        unlockedVaults: ['freight_yard'],
      }),
    });
    const session = new GooseSessionController({
      storage: adapter,
      skipTitleCover: true,
    });
    session.openHideoutStation('workbench');

    // Stage 0: activeGoals shows [bring_wrench, bring_gold]
    let active = session.getHideoutOverlayViewModel()!.activeGoals;
    expect(active.map((g) => g.id)).toEqual(['bring_wrench', 'bring_gold']);
    expect(active[0]!.canClaim).toBe(true);

    // Claim #1 bring_wrench -> promotes kill_captain immediately!
    expect(session.claimGoal('bring_wrench', 'op_g1')).toBe(true);
    expect(session.claimGoal('bring_wrench', 'op_g1_dup')).toBe(false);
    active = session.getHideoutOverlayViewModel()!.activeGoals;
    expect(active.map((g) => g.id)).toEqual(['bring_gold', 'kill_captain']);

    // Claim #2 bring_gold -> promotes unlock_freight_vault
    expect(session.claimGoal('bring_gold', 'op_g2')).toBe(true);
    active = session.getHideoutOverlayViewModel()!.activeGoals;
    expect(active.map((g) => g.id)).toEqual([
      'kill_captain',
      'unlock_freight_vault',
    ]);

    // Claim #3 kill_captain -> promotes kill_bandit
    expect(session.claimGoal('kill_captain', 'op_g3')).toBe(true);
    active = session.getHideoutOverlayViewModel()!.activeGoals;
    expect(active.map((g) => g.id)).toEqual([
      'unlock_freight_vault',
      'kill_bandit',
    ]);

    // Claim #4 unlock_freight_vault -> promotes kill_sniper
    expect(session.claimGoal('unlock_freight_vault', 'op_g4')).toBe(true);
    active = session.getHideoutOverlayViewModel()!.activeGoals;
    expect(active.map((g) => g.id)).toEqual(['kill_bandit', 'kill_sniper']);

    // Claim #5 kill_bandit -> only [kill_sniper] left
    expect(session.claimGoal('kill_bandit', 'op_g5')).toBe(true);
    active = session.getHideoutOverlayViewModel()!.activeGoals;
    expect(active.map((g) => g.id)).toEqual(['kill_sniper']);

    // Claim #6 kill_sniper -> all 6 completed, activeGoals is []
    expect(session.claimGoal('kill_sniper', 'op_g6')).toBe(true);
    active = session.getHideoutOverlayViewModel()!.activeGoals;
    expect(active).toEqual([]);

    const expectedTotalReward = ROLLING_GOALS.reduce(
      (sum, g) => sum + g.rewardCash,
      0,
    );
    expect(session.getProfile().cash).toBe(expectedTotalReward);
    expect(session.getProfile().completedGoalIds.length).toBe(6);
  });
});

describe('GooseSessionController — Iter 4 HUD, Loot Safebox & Tactical Minimap ViewModels', () => {
  it('populates activeBoss, nearestExtraction, storm/sandstorm, armor, grenades, loot safebox & minimap accurately', () => {
    const bossNearby: EnemyEntity = {
      id: 'boss_1',
      faction: 'guard_goose',
      x: 10,
      z: 0,
      vx: 0,
      vz: 0,
      yaw: 0,
      hp: 150,
      maxHp: 300,
      alive: true,
      state: 'alert',
      alertTimer: 0,
      fireCooldown: 0,
      hitFlashTimer: 0,
      honkCooldown: 0,
      waypoints: [],
      waypointIndex: 0,
      investigateTarget: null,
      targetEntityId: null,
      visibleToPlayer: false, // within 22m (dist = 10m) so still shown!
      lootDropId: null,
      isBoss: true,
      bossKind: 'captain_goose',
      bossName: '保安队长',
    };
    const vaultDoor: DoorEntity = {
      id: 'vault_door_1',
      label: '金库门',
      x: 14,
      z: -6,
      halfW: 1.2,
      halfD: 0.25,
      height: 2.6,
      open: false,
      openAnim: 0,
      axis: 'x',
      lockedKeyId: 'office_key',
      unlocked: false,
    };
    const extractions: ExtractionZone[] = [
      { id: 'ext_far', x: 30, z: 0, radius: 2.5, active: true },
      { id: 'ext_inactive', x: 3, z: 0, radius: 2.5, active: false },
      { id: 'ext_near', x: 0, z: 12, radius: 2.5, active: true },
    ];

    const stub = createControlledWorldStub({
      playerPos: { x: 0, z: 0 },
      armorTier: 2,
      armorDurability: ARMOR_SPECS[2].maxDurability * 0.5,
      grenades: 2,
      stormIntensity: 0.65,
      sandstormIntensity: 0.3,
      bag: [{ uid: 'b1', itemId: 'wrench', count: 1 }],
      safebox: [{ uid: 's1', itemId: 'gold_egg', count: 1 }],
      enemies: [bossNearby],
      doors: [vaultDoor],
      extractionZones: extractions,
    });

    const session = new GooseSessionController({
      storage: createMemoryStorageAdapter(),
      initialScreen: 'raid',
      worldFactory: () => stub.world,
    });

    const hud = session.getHudViewModel();
    expect(hud.armorTier).toBe(2);
    expect(hud.armorRatio).toBeCloseTo(0.5, 4);
    expect(hud.grenades).toBe(2);
    expect(hud.maxGrenades).toBe(MAX_CARRIED_GRENADES);
    expect(hud.safeboxCountText).toBe('1/1');
    expect(hud.safeboxMaxSlots).toBe(1);
    expect(hud.stormIntensity).toBeCloseTo(0.65, 4);
    expect(hud.sandstormIntensity).toBeCloseTo(0.3, 4);
    expect(hud.activeBoss).toEqual({
      id: 'boss_1',
      bossKind: 'captain_goose',
      name: '保安队长',
      hpRatio: 0.5,
    });
    expect(hud.nearestExtraction).toEqual({
      id: 'ext_near',
      worldX: 0,
      worldZ: 12,
      distanceMeters: 12,
    });

    // Loot overlay bagOnly exposes safeboxSlots
    const lootVm = session.getLootOverlayViewModel(true)!;
    expect(lootVm.safeboxCountText).toBe('1/1');
    expect(lootVm.safeboxMaxSlots).toBe(1);
    expect(lootVm.safeboxSlots.length).toBe(1);
    expect(lootVm.safeboxSlots[0]!.itemId).toBe('gold_egg');
    expect(lootVm.safeboxSlots[0]!.isGold).toBe(true);

    // Minimap ViewModel in raid
    const minimap = session.getMinimapViewModel()!;
    expect(minimap).not.toBeNull();
    expect(minimap.obstacles.length).toBeGreaterThan(0);
    expect(minimap.bosses).toEqual([
      { x: 10, z: 0, name: '保安队长', alive: true },
    ]);
    expect(minimap.vaults).toEqual([
      { x: 14, z: -6, unlocked: false, keyLabel: '门卡' },
    ]);
    expect(minimap.extractions.length).toBe(3);
    expect(minimap.extractions[2]!.distanceMeters).toBe(12);

    // In hideout, minimap returns null
    session.enterHideout();
    expect(session.getMinimapViewModel()).toBeNull();
  });
});

describe('GooseSessionController — Core Regression Coverage (Settlement, Hideout, Single Event Pipeline & 4 Maps)', () => {
  it('commits normal extraction in one atomic write, handles stash overflow, and enforces defeat 50% floor', () => {
    const existingStash: BagItem[] = [];
    for (let i = 0; i < STASH_CAPACITY - 1; i += 1) {
      existingStash.push({ uid: `old_${i}`, itemId: 'nut', count: 1 });
    }
    const { adapter, writes } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({ cash: 100, stash: existingStash }),
    });

    const extractedItems: BagItem[] = [
      { uid: 'ext_low', itemId: 'nut', count: 1 },
      { uid: 'ext_high', itemId: 'gold_egg', count: 1 },
      { uid: 'ext_mid', itemId: 'radio', count: 1 },
    ];
    const expectedOverflowCash =
      getItemDef('radio').value + getItemDef('nut').value;
    const expectedTotalValue =
      40 +
      getItemDef('gold_egg').value +
      getItemDef('radio').value +
      getItemDef('nut').value;

    const stub = createControlledWorldStub({
      phase: 'extracted',
      settlement: makeSettlement({
        runId: 'run_overflow_1',
        extracted: true,
        items: extractedItems,
        rawCashCarried: 40,
        cash: 40,
        totalValue: expectedTotalValue,
      }),
    });

    const session = new GooseSessionController({
      storage: adapter,
      initialScreen: 'raid',
      worldFactory: () => stub.world,
    });

    session.commitRunSettlement();
    expect(writes.length).toBe(1);

    const profile = session.getProfile();
    expect(profile.stash.length).toBe(STASH_CAPACITY);
    expect(profile.stash[STASH_CAPACITY - 1]!.itemId).toBe('gold_egg');
    expect(profile.cash).toBe(100 + 40 + expectedOverflowCash);

    const vm = session.getSettlementViewModel()!;
    expect(vm.overflowCashText).toBe(`$${expectedOverflowCash}`);
    expect(vm.floorCashText).toBeNull();
    expect(vm.totalValueNumber).toBe(expectedTotalValue);
    expect(vm.totalValueText).toBe(`$${expectedTotalValue}`);
  });

  it('enforces zero-value hiding on HUD & settlement while always showing $0 wallet in hideout workbench/merchant (R-P1-1)', () => {
    const stub = createControlledWorldStub({
      cash: 0,
      phase: 'extracted',
      settlement: makeSettlement({
        runId: 'run_empty_extract',
        extracted: true,
        rawCashCarried: 0,
        totalValue: null,
      }),
    });

    const session = new GooseSessionController({
      storage: createMemoryStorageAdapter(),
      initialScreen: 'hideout',
      worldFactory: () => stub.world,
    });

    expect(session.getHudViewModel().cashText).toBeNull();
    expect(session.getHudViewModel().quickHeal).toBeNull();
    session.openHideoutStation('workbench');
    const wbVm = session.getHideoutOverlayViewModel()!;
    expect(wbVm.cashText).toBe('$0');
    expect(wbVm.upgrade.cashRatioText).toBe(`缺$${BAG_UPGRADE_RECIPE.cashFallbackCost}`);
    expect(wbVm.shotgunUpgrade.cashRatioText).toBe(
      `缺$${SHOTGUN_UPGRADE_RECIPE.cashFallbackCost}`,
    );
    expect(wbVm.safeboxUpgrade.cashRatioText).toBe(
      `缺$${SAFEBOX_UPGRADE_RECIPE.cashFallbackCost}`,
    );
    expect(wbVm.stashUpgrade.cashRatioText).toBe(
      `缺$${STASH_UPGRADE_RECIPE.cashFallbackCost}`,
    );
    expect(wbVm.clearJunkValueText).toBeNull();

    session.openHideoutStation('merchant');
    const merchVm = session.getHideoutOverlayViewModel()!;
    expect(merchVm.cashText).toBe('$0');
    session.closeHideoutOverlay();

    session.commitRunSettlement();
    const settleVm = session.getSettlementViewModel()!;
    expect(settleVm.totalValueNumber).toBe(0);
    expect(settleVm.totalValueText).toBeNull();
    expect(settleVm.overflowCashText).toBeNull();
    expect(settleVm.floorCashText).toBeNull();

    const serialized = JSON.stringify({
      hud: session.getHudViewModel(),
      settlement: settleVm,
    });
    expect(serialized.includes('+0')).toBe(false);
    expect(serialized.includes('$0')).toBe(false);
  });

  it('supports hideout interactNearest for stash, workbench, merchant, mirror, and deploy_gate', () => {
    const stub = createControlledWorldStub({
      interactPrompt: {
        kind: 'merchant',
        targetId: 'station_merchant',
        actionLabel: '黑市',
        x: 3,
        z: 2,
      },
    });
    const session = new GooseSessionController({
      storage: createMemoryStorageAdapter(),
      skipTitleCover: true,
      worldFactory: () => stub.world,
    });

    expect(session.interactNearest()).toBe(true);
    const merchVm = session.getHideoutOverlayViewModel()!;
    expect(merchVm.kind).toBe('merchant');
    expect(merchVm.title).toBe(COPY_TITLES.merchant);
    expect(merchVm.merchantOffers.length).toBe(MERCHANT_CATALOG.length);
    session.closeHideoutOverlay();

    stub.setInteractPrompt({
      kind: 'deploy_gate',
      targetId: 'station_gate',
      actionLabel: '出发',
      x: 0,
      z: -4,
    });
    expect(session.interactNearest()).toBe(true);
    expect(session.getHideoutOverlayViewModel()?.kind).toBe('deploy');
  });

  it('supports bag upgrade, shotgun upgrade, cold-start cover, cosmetics & all 4 raid maps end-to-end', () => {
    const { adapter } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        cash:
          BAG_UPGRADE_RECIPE.cashFallbackCost +
          SHOTGUN_UPGRADE_RECIPE.cashFallbackCost,
      }),
    });
    const session = new GooseSessionController({
      storage: adapter,
      initialSeed: 101,
    });

    expect(session.getHudViewModel().titleCoverVisible).toBe(true);
    session.dismissTitleCover();
    expect(session.getHudViewModel().titleCoverVisible).toBe(false);
    expect(session.drainEvents().some((e) => e.type === 'goose_honk')).toBe(
      true,
    );

    expect(session.buyBagUpgrade(true)).toBe(true);
    expect(session.buyShotgunUpgrade(true)).toBe(true);
    expect(session.getProfile().bagUpgraded).toBe(true);
    expect(session.getProfile().shotgunUnlocked).toBe(true);
    expect(session.getProfile().unlockedWeapons).toContain('pump_shotgun');
    expect(session.getProfile().equippedWeapon).toBe('pump_shotgun');

    session.setCosmetic({ featherColor: 'cream', helmetStyle: 'bucket' });
    expect(session.getProfile().cosmetic).toEqual({
      featherColor: 'cream',
      helmetStyle: 'bucket',
    });

    const allRaidMaps = [
      'bus_alley',
      'freight_yard',
      'desert_depot',
      'snow_outpost',
    ] as const;
    for (let i = 0; i < allRaidMaps.length; i += 1) {
      const mapId = allRaidMaps[i]!;
      session.selectRaidMap(mapId);
      session.deployRaid(1000 + i, mapId);
      expect(session.getScreen()).toBe('raid');
      expect(session.getHudViewModel().mapId).toBe(mapId);
      expect(session.getWorld().map.id).toBe(mapId);
      expect(session.getHudViewModel().bagMaxSlots).toBe(UPGRADED_BAG_SLOTS);
      session.enterHideout();
    }

    // Real hideout steer test
    const stashStation = session
      .getWorld()
      .map.stations.find((s) => s.kind === 'stash');
    expect(stashStation).toBeDefined();
    steerSessionTo(session, [{ x: stashStation!.x, z: stashStation!.z }], 600);
    expect(session.getHudViewModel().interactPrompt?.kind).toBe('stash');
    expect(session.interactNearest()).toBe(true);
    expect(session.getHideoutOverlayViewModel()?.kind).toBe('stash');
  });

  it('claims primary & secondary goals via shortcut methods and preserves single event pipeline', () => {
    const { adapter } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        cash: 15,
        stash: [
          { uid: 'w1', itemId: 'wrench', count: 1 },
          { uid: 'g1', itemId: 'gold_egg', count: 1 },
        ],
      }),
    });
    const session = new GooseSessionController({
      storage: adapter,
      skipTitleCover: true,
    });

    expect(session.claimPrimaryGoal()).toBe(true);
    expect(session.getProfile().goalClaimed).toBe(true);
    expect(session.claimSecondaryGoal()).toBe(true);
    expect(session.getProfile().goal2Claimed).toBe(true);
    expect(session.getProfile().cash).toBe(
      15 + PRIMARY_GOAL_DEF.rewardCash + SECONDARY_GOAL_DEF.rewardCash,
    );
    expect(session.drainEvents().filter((e) => e.type === 'cash_sell').length).toBe(
      2,
    );
    expect(session.step(DT, IDLE_INPUT).some((e) => e.type === 'cash_sell')).toBe(
      false,
    );
  });
});

describe('GooseSessionController — Wave 3 Economic Integrity, Conservation & Real-World Contract Tests', () => {
  it('[P0-1] blocks bring_gold goal arbitrage via merchant vault keys or armor_3', () => {
    const storage = createMemoryStorageAdapter({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        cash: 600,
        stash: [{ uid: 'arm3_1', itemId: 'armor_3', count: 1 }],
      }),
    });
    const session = new GooseSessionController({
      storage,
      skipTitleCover: true,
    });

    // Buy both gold-rarity vault keys from merchant
    expect(session.buyMerchantOffer('buy_office_key', 'op_p01_k1')).toBe(true);
    expect(session.buyMerchantOffer('buy_port_key', 'op_p01_k2')).toBe(true);
    const cashAfterKeys = session.getProfile().cash;
    expect(session.getProfile().stash.map((i) => i.itemId)).toEqual([
      'armor_3',
      'office_key',
      'port_key',
    ]);

    // Workbench must NOT allow claiming bring_gold with keys or armor_3!
    session.openHideoutStation('workbench');
    const wbVm = session.getHideoutOverlayViewModel()!;
    const bringGoldVm = wbVm.activeGoals.find((g) => g.id === 'bring_gold')!;
    expect(bringGoldVm.canClaim).toBe(false);

    expect(session.claimGoal('bring_gold', 'op_p01_claim_1')).toBe(false);
    expect(session.claimSecondaryGoal('op_p01_claim_2')).toBe(false);
    expect(session.getProfile().cash).toBe(cashAfterKeys);
    expect(session.getProfile().stash.length).toBe(3);
  });

  it('[P0-2] protects medkit from clearJunkStash, auto-carries 1 medkit into raid bag, and auto-equips highest stash armor when unarmored', () => {
    const { adapter } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        cash: 500,
        armorTier: 0,
        armorDurability: 0,
        stash: [
          { uid: 'j_nut', itemId: 'nut', count: 1 },
          { uid: 'a_1', itemId: 'armor_1', count: 1 },
          { uid: 'a_3', itemId: 'armor_3', count: 1 },
        ],
      }),
    });
    const session = new GooseSessionController({
      storage: adapter,
      skipTitleCover: true,
    });

    // Buy medkit into stash
    expect(session.buyMerchantOffer('buy_medkit', 'op_p02_med')).toBe(true);
    expect(session.getProfile().stash.some((i) => i.itemId === 'medkit')).toBe(
      true,
    );

    // clearJunkStash sells nut ONLY and preserves medkit & stash armors
    session.openHideoutStation('stash');
    expect(session.getHideoutOverlayViewModel()!.clearJunkCount).toBe(1);
    expect(session.clearJunkStash('op_p02_junk')).toBe(1);
    expect(session.getProfile().stash.map((i) => i.itemId)).toEqual([
      'armor_1',
      'armor_3',
      'medkit',
    ]);

    // Deploy into raid with REAL GooseWorld -> withdraws 1 medkit into raid bag & equips highest armor (armor_3)
    session.deployRaid(7001, 'bus_alley');
    const profileInRaid = session.getProfile();
    expect(profileInRaid.stash.map((i) => i.itemId)).toEqual(['armor_1']);
    expect(profileInRaid.armorTier).toBe(3);
    expect(profileInRaid.armorDurability).toBe(ARMOR_SPECS[3].maxDurability);

    const worldSnap = session.getWorld().getSnapshot();
    expect(worldSnap.player.bag.map((b) => b.itemId)).toEqual(['medkit']);
    expect(worldSnap.player.armorTier).toBe(3);
    expect(worldSnap.player.armorDurability).toBe(ARMOR_SPECS[3].maxDurability);
    expect(session.getHudViewModel().quickHeal).toEqual({
      itemId: 'medkit',
      countText: '1',
    });
  });

  it('[P0-3] returns unconsumed key, medkit & undamaged auto-equipped armor on pause hideout/restart, without duplicating consumed items', () => {
    const { adapter, writes } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        armorTier: 0,
        armorDurability: 0,
        stash: [
          { uid: 'k_port', itemId: 'port_key', count: 1 },
          { uid: 'm_1', itemId: 'medkit', count: 1 },
          { uid: 'a_2', itemId: 'armor_2', count: 1 },
        ],
      }),
    });
    const session = new GooseSessionController({
      storage: adapter,
      skipTitleCover: true,
    });

    // 1. Deploy to freight_yard -> all 3 withdrawn into active raid
    session.deployRaid(8001, 'freight_yard');
    expect(session.getProfile().stash).toEqual([]);
    expect(session.getWorld().getSnapshot().player.bag.map((i) => i.itemId)).toEqual([
      'port_key',
      'medkit',
    ]);
    expect(session.getWorld().getSnapshot().player.armorTier).toBe(2);

    // 2. Mid-raid pause -> Restart (deployRaid) must NOT swallow port_key, medkit or armor_2!
    session.setPaused(true);
    session.deployRaid(8002, 'freight_yard');
    expect(session.getProfile().stash).toEqual([]);
    expect(session.getWorld().getSnapshot().player.bag.map((i) => i.itemId)).toEqual([
      'port_key',
      'medkit',
    ]);
    expect(session.getWorld().getSnapshot().player.armorTier).toBe(2);

    // 3. Mid-raid pause -> Return to hideout (enterHideout) atomically returns all 3 undamaged items!
    const writesBeforeReturn = writes.length;
    session.setPaused(true);
    session.enterHideout();
    expect(writes.length).toBe(writesBeforeReturn + 1);
    const afterReturn = session.getProfile();
    expect(afterReturn.armorTier).toBe(0);
    expect(afterReturn.armorDurability).toBe(0);
    expect(afterReturn.stash.map((i) => i.itemId).sort()).toEqual([
      'armor_2',
      'medkit',
      'port_key',
    ]);

    // 4. Counter-case: if key is consumed in raid before aborting, key is NOT returned (zero duplication!)
    const storageConsumed = createMemoryStorageAdapter({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        stash: [
          { uid: 'k_off', itemId: 'office_key', count: 1 },
          { uid: 'm_2', itemId: 'medkit', count: 1 },
        ],
      }),
    });
    const s2 = new GooseSessionController({
      storage: storageConsumed,
      skipTitleCover: true,
    });
    s2.deployRaid(1024, 'bus_alley');
    // Walk to guardhouse door and unlock it (consumes office_key)
    steerSessionTo(s2, [
      { x: -16.0, z: -17.4 },
      { x: 11.8, z: -17.4 },
      { x: 11.8, z: -12.9 },
    ]);
    expect(s2.interactNearest()).toBe(true);
    expect(s2.drainEvents().some((e) => e.type === 'door_unlocked')).toBe(true);
    expect(
      s2.getWorld().getSnapshot().player.bag.some((i) => i.itemId === 'office_key'),
    ).toBe(false);

    // Pause -> enterHideout: only unconsumed medkit returns, consumed office_key stays gone
    s2.enterHideout();
    expect(s2.getProfile().stash.map((i) => i.itemId)).toEqual(['medkit']);
  });

  it('[P1-2] forbids downgrading damaged higher-tier armor to lower-tier armor in merchant & ViewModel', () => {
    const storage = createMemoryStorageAdapter({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        cash: 1000,
        armorTier: 3,
        armorDurability: 55, // Damaged Tier-3 (55/140)
      }),
    });
    const session = new GooseSessionController({
      storage,
      skipTitleCover: true,
    });

    session.openHideoutStation('merchant');
    const offers = session.getHideoutOverlayViewModel()!.merchantOffers;
    const arm1 = offers.find((o) => o.id === 'buy_armor_1')!;
    const arm2 = offers.find((o) => o.id === 'buy_armor_2')!;
    const arm3 = offers.find((o) => o.id === 'buy_armor_3')!;

    expect(arm1.owned).toBe(true);
    expect(arm1.canAfford).toBe(false);
    expect(arm2.owned).toBe(true);
    expect(arm2.canAfford).toBe(false);
    expect(arm3.owned).toBe(false);
    expect(arm3.canAfford).toBe(true);

    expect(session.buyMerchantOffer('buy_armor_1', 'op_down_1')).toBe(false);
    expect(session.buyMerchantOffer('buy_armor_2', 'op_down_2')).toBe(false);
    expect(session.getProfile().armorTier).toBe(3);
    expect(session.getProfile().armorDurability).toBe(55);
    expect(session.getProfile().cash).toBe(1000);

    // Same-tier repair of damaged Tier-3 still works
    expect(session.buyMerchantOffer('buy_armor_3', 'op_rep_3')).toBe(true);
    expect(session.getProfile().armorTier).toBe(3);
    expect(session.getProfile().armorDurability).toBe(
      ARMOR_SPECS[3].maxDurability,
    );
    expect(session.getProfile().cash).toBe(1000 - 580);
  });

  it('[P1-3] prorates buy_grenade_pack to $60 and label 手雷×1 when holding 2 grenades (zero swallowed cash)', () => {
    const storage = createMemoryStorageAdapter({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        cash: 60, // Exactly half price!
        grenades: 2,
      }),
    });
    const session = new GooseSessionController({
      storage,
      skipTitleCover: true,
    });

    session.openHideoutStation('merchant');
    const offer2 = session
      .getHideoutOverlayViewModel()!
      .merchantOffers.find((o) => o.id === 'buy_grenade_pack')!;
    expect(offer2.label).toBe('手雷×1');
    expect(offer2.price).toBe(60);
    expect(offer2.priceText).toBe('$60');
    expect(offer2.owned).toBe(false);
    expect(offer2.canAfford).toBe(true);

    expect(session.buyMerchantOffer('buy_grenade_pack', 'op_g_half')).toBe(true);
    expect(session.getProfile().grenades).toBe(MAX_CARRIED_GRENADES);
    expect(session.getProfile().cash).toBe(0);

    const offerFull = session
      .getHideoutOverlayViewModel()!
      .merchantOffers.find((o) => o.id === 'buy_grenade_pack')!;
    expect(offerFull.owned).toBe(true);
    expect(offerFull.canAfford).toBe(false);
    expect(session.buyMerchantOffer('buy_grenade_pack', 'op_g_full')).toBe(
      false,
    );
  });

  it('[P1-5] enqueues loot_taken immediately on the same frame for real-world takeLootSlotToSafebox', () => {
    const session = new GooseSessionController({
      storage: createMemoryStorageAdapter(),
      skipTitleCover: true,
    });
    session.deployRaid(314, 'bus_alley');
    steerSessionTo(session, [
      { x: -16.0, z: -17.2 },
      { x: -8.0, z: -17.2 },
    ]);

    expect(session.interactNearest()).toBe(true);
    session.drainEvents();
    for (let i = 0; i < 60; i += 1) {
      session.step(DT, IDLE_INPUT);
    }

    const crate = session
      .getWorld()
      .getSnapshot()
      .containers.find((c) => c.id === 'crate_north')!;
    const itemSlot = crate.slots.find((s) => !s.taken && s.revealed && s.itemId !== 'cash')!;
    expect(itemSlot).toBeDefined();

    expect(session.takeLootSlotToSafebox(itemSlot.uid)).toBe(true);
    const immediate = session.drainEvents();
    expect(immediate.length).toBe(1);
    expect(immediate[0]).toMatchObject({
      type: 'loot_taken',
      itemId: itemSlot.itemId,
      isCurrency: false,
    });
    // Subsequent step must NOT emit a duplicate loot_taken
    expect(
      session.step(DT, IDLE_INPUT).some((e) => e.type === 'loot_taken'),
    ).toBe(false);
  });

  it('[P1-9] reports safeboxValue + floorCash on defeat settlement and null when both are zero', () => {
    const stubEmpty = createControlledWorldStub({
      phase: 'defeated',
      settlement: makeSettlement({
        runId: 'run_defeat_zero',
        extracted: false,
        safeboxItems: [],
        rawCashCarried: 0,
      }),
    });
    const sZero = new GooseSessionController({
      storage: createMemoryStorageAdapter(),
      initialScreen: 'raid',
      worldFactory: () => stubEmpty.world,
    });
    sZero.commitRunSettlement();
    const vmZero = sZero.getSettlementViewModel()!;
    expect(vmZero.extracted).toBe(false);
    expect(vmZero.totalValueNumber).toBe(0);
    expect(vmZero.totalValueText).toBeNull();
    expect(vmZero.floorCashText).toBeNull();
    expect(vmZero.overflowCashText).toBeNull();
  });

  it('[P1-12] syncs real GooseWorld via applyLoadout() in hideout and blocks equipWeapon/toggleWeaponMod during raid', () => {
    const storage = createMemoryStorageAdapter({
      [PROFILE_STORAGE_KEY]: makeProfileJson({ cash: 2000 }),
    });
    const session = new GooseSessionController({
      storage,
      skipTitleCover: true,
    });

    expect(session.buyMerchantOffer('buy_smg', 'op_real_smg')).toBe(true);
    expect(session.buyMerchantOffer('buy_ext_mag', 'op_real_mag')).toBe(true);
    expect(session.buyMerchantOffer('buy_armor_2', 'op_real_arm2')).toBe(true);

    const hideoutSnap = session.getWorld().getSnapshot();
    expect(hideoutSnap.player.weaponId).toBe('smg');
    expect(hideoutSnap.player.mods.extMag).toBe(true);
    expect(hideoutSnap.player.maxAmmo).toBe(Math.ceil(28 * 1.35));
    expect(hideoutSnap.player.ammo).toBe(Math.ceil(28 * 1.35));
    expect(hideoutSnap.player.armorTier).toBe(2);
    expect(hideoutSnap.player.armorMaxDurability).toBe(
      ARMOR_SPECS[2].maxDurability,
    );
    expect(hideoutSnap.player.armorDurability).toBe(
      ARMOR_SPECS[2].maxDurability,
    );

    // During raid, equipWeapon & toggleWeaponMod must be rejected
    session.deployRaid(555, 'bus_alley');
    expect(session.equipWeapon('short_rifle')).toBe(false);
    expect(session.toggleWeaponMod('ext_mag')).toBe(false);
    expect(session.getProfile().equippedWeapon).toBe('smg');
    expect(session.getProfile().equippedMods.extMag).toBe(true);
  });
});

describe('GooseSessionController — Iter 5 Trophy Wall & Achievement Cosmetic Unlocks', () => {
  it('initializes empty trophy wall (0/8) and rejects locked achievement cosmetics silently without writing storage', () => {
    const { adapter, writes } = createSpyStorage();
    const session = new GooseSessionController({
      storage: adapter,
      skipTitleCover: true,
    });

    expect(session.getProfile().collectedTrophyIds).toEqual([]);
    session.openHideoutStation('mirror');
    const vm = session.getHideoutOverlayViewModel()!;

    expect(vm.trophyCountText).toBe(`0/${TROPHY_CATALOG.length}`);
    expect(vm.trophies.length).toBe(TROPHY_CATALOG.length);
    expect(vm.trophies.every((t) => !t.collected)).toBe(true);
    expect(vm.cosmeticUnlocks).toEqual({
      feathers: {
        snow: true,
        cream: true,
        charcoal: true,
        gold_plume: false,
      },
      helmets: {
        steel: true,
        hardhat: true,
        bucket: true,
        boss_crown: false,
        nvg: false,
      },
    });

    // Attempting to equip locked gold_plume / boss_crown / nvg must silently preserve current cosmetic with zero writes
    expect(() => {
      session.setCosmetic({ featherColor: 'gold_plume' });
      session.setCosmetic({ helmetStyle: 'boss_crown' });
      session.setCosmetic({ helmetStyle: 'nvg' });
      session.setCosmetic({
        featherColor: 'gold_plume',
        helmetStyle: 'boss_crown',
      });
    }).not.toThrow();

    expect(session.getProfile().cosmetic).toEqual(DEFAULT_COSMETIC);
    expect(writes.length).toBe(0);
  });

  it('auto-collects trophies from extracted bag/safebox loot, defeated bosses, and historical defeatedBosses, and excludes lost bag items on defeat', () => {
    // Start with historical defeatedBoss (harbor_juggernaut) not yet mirrored in collectedTrophyIds
    const { adapter } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        defeatedBosses: ['harbor_juggernaut'],
        collectedTrophyIds: [],
      }),
    });

    // Run 1: Extraction with gold_egg in bag, office_key in safebox, and captain_goose defeated
    const stub = createControlledWorldStub({
      phase: 'extracted',
      settlement: makeSettlement({
        runId: 'run_trophy_extract_1',
        extracted: true,
        items: [
          { uid: 'b_egg', itemId: 'gold_egg', count: 1 },
          { uid: 'b_nut', itemId: 'nut', count: 1 },
        ],
        safeboxItems: [{ uid: 'sb_key', itemId: 'office_key', count: 1 }],
        bossesDefeated: ['captain_goose'],
      }),
    });

    const session = new GooseSessionController({
      storage: adapter,
      initialScreen: 'raid',
      worldFactory: () => stub.world,
    });

    session.commitRunSettlement();
    const afterExtract = session.getProfile();
    expect(afterExtract.collectedTrophyIds).toEqual([
      'office_key',
      'gold_egg',
      'harbor_juggernaut',
      'captain_goose',
    ]);

    session.enterHideout();
    session.openHideoutStation('mirror');
    const vm1 = session.getHideoutOverlayViewModel()!;
    expect(vm1.trophyCountText).toBe('4/8');
    expect(vm1.trophies.find((t) => t.id === 'gold_egg')?.collected).toBe(true);
    expect(vm1.trophies.find((t) => t.id === 'office_key')?.collected).toBe(true);
    expect(vm1.trophies.find((t) => t.id === 'captain_goose')?.collected).toBe(true);
    expect(
      vm1.trophies.find((t) => t.id === 'harbor_juggernaut')?.collected,
    ).toBe(true);
    expect(vm1.trophies.find((t) => t.id === 'gpu_card')?.collected).toBe(false);
    expect(vm1.trophies.find((t) => t.id === 'port_key')?.collected).toBe(false);
    expect(vm1.cosmeticUnlocks.feathers.gold_plume).toBe(true);
    expect(vm1.cosmeticUnlocks.helmets.boss_crown).toBe(true);
    expect(vm1.cosmeticUnlocks.helmets.nvg).toBe(false);

    // Run 2: Defeat with gpu_card in safebox (KEPT), port_key in regular bag (LOST), and snow_sniper defeated
    session.deployRaid(2026, 'snow_outpost');
    stub.setSettlement(
      makeSettlement({
        runId: 'run_trophy_defeat_2',
        extracted: false,
        items: [{ uid: 'lost_port_key', itemId: 'port_key', count: 1 }],
        safeboxItems: [{ uid: 'sb_gpu', itemId: 'gpu_card', count: 1 }],
        bossesDefeated: ['snow_sniper'],
      }),
      'defeated',
    );
    session.commitRunSettlement();

    const afterDefeat = session.getProfile();
    expect(afterDefeat.collectedTrophyIds).toEqual([
      'office_key',
      'gold_egg',
      'harbor_juggernaut',
      'captain_goose',
      'gpu_card',
      'snow_sniper',
    ]);
    // Lost regular-bag port_key MUST NOT be collected on defeat!
    expect(afterDefeat.collectedTrophyIds).not.toContain('port_key');

    session.enterHideout();
    session.openHideoutStation('mirror');
    const vm2 = session.getHideoutOverlayViewModel()!;
    expect(vm2.trophyCountText).toBe('6/8');
    expect(vm2.trophies.find((t) => t.id === 'gpu_card')?.collected).toBe(true);
    expect(vm2.trophies.find((t) => t.id === 'snow_sniper')?.collected).toBe(true);
    expect(vm2.trophies.find((t) => t.id === 'port_key')?.collected).toBe(false);
    expect(vm2.cosmeticUnlocks.feathers.gold_plume).toBe(true);
    expect(vm2.cosmeticUnlocks.helmets.boss_crown).toBe(true);
    expect(vm2.cosmeticUnlocks.helmets.nvg).toBe(true);
  });

  it('equips and persists unlocked gold_plume, boss_crown & nvg cosmetics across full reload', () => {
    const { adapter, writes } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        defeatedBosses: ['captain_goose', 'snow_sniper'],
        collectedTrophyIds: ['captain_goose', 'snow_sniper'],
      }),
    });

    const session = new GooseSessionController({
      storage: adapter,
      skipTitleCover: true,
    });

    // 2 defeated bosses unlock gold_plume (even without gold_egg), boss_crown, and nvg
    session.openHideoutStation('mirror');
    const vm = session.getHideoutOverlayViewModel()!;
    expect(vm.cosmeticUnlocks.feathers.gold_plume).toBe(true);
    expect(vm.cosmeticUnlocks.helmets.boss_crown).toBe(true);
    expect(vm.cosmeticUnlocks.helmets.nvg).toBe(true);

    session.setCosmetic({
      featherColor: 'gold_plume',
      helmetStyle: 'boss_crown',
    });
    expect(writes.length).toBe(1);
    expect(session.getProfile().cosmetic).toEqual({
      featherColor: 'gold_plume',
      helmetStyle: 'boss_crown',
    });
    expect(session.getWorld().getSnapshot().player.cosmetic).toEqual({
      featherColor: 'gold_plume',
      helmetStyle: 'boss_crown',
    });

    // Reload from persisted storage -> valid schema v2, zero read-only lock
    const reloaded1 = new GooseSessionController({
      storage: adapter,
      skipTitleCover: true,
    });
    expect(reloaded1.isReadOnlyLocked).toBe(false);
    expect(reloaded1.getProfile().cosmetic).toEqual({
      featherColor: 'gold_plume',
      helmetStyle: 'boss_crown',
    });
    expect(reloaded1.getProfile().collectedTrophyIds).toEqual([
      'captain_goose',
      'snow_sniper',
    ]);

    // Switch helmet to nvg and verify persistence across reload
    reloaded1.setCosmetic({ helmetStyle: 'nvg' });
    expect(writes.length).toBe(2);
    const reloaded2 = new GooseSessionController({
      storage: adapter,
      skipTitleCover: true,
    });
    expect(reloaded2.isReadOnlyLocked).toBe(false);
    expect(reloaded2.getProfile().cosmetic).toEqual({
      featherColor: 'gold_plume',
      helmetStyle: 'nvg',
    });
  });
});

describe('GooseSessionController — Iter 6 Sol Audit Regression Suite (P0-01, P0-02, P1-01..P1-04)', () => {
  it('[P0-01] keeps container open on repeated interactNearest() and closes only via explicit closeContainer()', () => {
    const session = new GooseSessionController({
      storage: createMemoryStorageAdapter(),
      skipTitleCover: true,
    });
    session.deployRaid(314, 'bus_alley');
    steerSessionTo(session, [
      { x: -16.0, z: -17.2 },
      { x: -8.0, z: -17.2 },
    ]);

    // 1st interact opens crate_north
    expect(session.interactNearest()).toBe(true);
    expect(session.getHudViewModel().openContainerId).toBe('crate_north');
    expect(
      session.drainEvents().some((e) => e.type === 'container_opened'),
    ).toBe(true);

    // 2nd & 3rd interact (e.g. duplicate touch/pointer events) MUST keep container open!
    expect(session.interactNearest()).toBe(true);
    expect(session.getHudViewModel().openContainerId).toBe('crate_north');
    expect(session.drainEvents()).toEqual([]);

    expect(session.interactNearest()).toBe(true);
    expect(session.getHudViewModel().openContainerId).toBe('crate_north');

    // Explicit closeContainer() closes it cleanly
    session.closeContainer();
    expect(session.getHudViewModel().openContainerId).toBeNull();
  });

  it('[P0-02] mints unique persisted runId across cold restarts on identical route, credits BOTH runs, and transitions to settlement', () => {
    const storage = createMemoryStorageAdapter();

    const runIdenticalRoute = (): {
      session: GooseSessionController;
      runId: string;
      runCash: number;
    } => {
      const session = new GooseSessionController({
        storage,
        skipTitleCover: true,
      });
      // Default seed sequence (no explicit seed passed — exact cold-restart repro!)
      session.deployRaid();

      // Walk to crate_north, open, reveal, take all loot
      steerSessionTo(session, [
        { x: -16.0, z: -17.2 },
        { x: -8.0, z: -17.2 },
      ]);
      expect(session.interactNearest()).toBe(true);
      for (let i = 0; i < 50; i += 1) {
        session.step(DT, IDLE_INPUT);
      }
      const taken = session.takeAllRevealedLoot();
      expect(taken.length).toBeGreaterThan(0);
      const runCash = session.getWorld().getSnapshot().player.cash;
      expect(runCash).toBeGreaterThan(0);

      // Walk to NE extraction zone and hold 3s
      steerSessionTo(session, [
        { x: 10.5, z: -18.8 },
        { x: 24.5, z: -21.6 },
        { x: 30.8, z: -21.8 },
      ]);
      for (let i = 0; i < 210 && session.getScreen() === 'raid'; i += 1) {
        session.step(DT, IDLE_INPUT);
      }

      const snap = session.getWorld().getSnapshot();
      expect(snap.phase).toBe('extracted');
      expect(snap.settlement).not.toBeNull();
      expect(session.getScreen()).toBe('settlement');
      expect(session.getSettlementViewModel()).not.toBeNull();
      return { session, runId: snap.settlement!.runId, runCash };
    };

    const first = runIdenticalRoute();
    const cashAfterRun1 = first.session.getProfile().cash;
    const stashAfterRun1 = first.session.getProfile().stash.length;
    expect(first.runId.startsWith('run_1_')).toBe(true);
    expect(cashAfterRun1).toBe(first.runCash);
    expect(first.session.getProfile().nextRunSeq).toBe(2);

    // Restart brand-new controller on the exact same StorageAdapter and repeat identical route
    const second = runIdenticalRoute();
    expect(second.runId.startsWith('run_2_')).toBe(true);
    expect(second.runId).not.toBe(first.runId);
    expect(second.session.getScreen()).toBe('settlement');
    expect(second.session.getProfile().cash).toBe(cashAfterRun1 + second.runCash);
    expect(second.session.getProfile().stash.length).toBeGreaterThan(stashAfterRun1);
    expect(second.session.getProfile().settledRunIds).toContain(first.runId);
    expect(second.session.getProfile().settledRunIds).toContain(second.runId);
  });

  it('[P0-02] decouples payout idempotency from UI transition when commitRunSettlement sees an already-settled runId', () => {
    const { adapter, writes } = createSpyStorage({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        cash: 150,
        stash: [],
        settledRunIds: ['run_dup_already_paid'],
      }),
    });
    const stub = createControlledWorldStub({
      phase: 'extracted',
      settlement: makeSettlement({
        runId: 'run_dup_already_paid',
        extracted: true,
        items: [{ uid: 'dup_egg', itemId: 'gold_egg', count: 1 }],
        rawCashCarried: 300,
        cash: 300,
        totalValue: 980,
      }),
    });
    stub.setOpenContainerId('crate_north');

    const session = new GooseSessionController({
      storage: adapter,
      initialScreen: 'raid',
      worldFactory: () => stub.world,
    });

    session.commitRunSettlement();

    // UI MUST still transition to settlement & clear open container without double-crediting!
    expect(session.getScreen()).toBe('settlement');
    expect(session.getSettlementViewModel()).not.toBeNull();
    expect(session.getSettlementViewModel()!.extracted).toBe(true);
    expect(session.getWorld().getSnapshot().player.openContainerId).toBeNull();
    expect(session.getProfile().cash).toBe(150);
    expect(session.getProfile().stash).toEqual([]);
    expect(writes.length).toBe(0);
  });

  it('[P1-02] writes back damaged/broken equipped armor & spent grenades on pause abort/redeploy, blocks starter grenade farming, and reconciles hard-closed carry on boot', () => {
    // 1. Equipped Tier-2 armor (72 dur) + 2 grenades -> damaged in real combat + throw 1 grenade -> Pause -> enterHideout
    const storage1 = createMemoryStorageAdapter({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        armorTier: 2,
        armorDurability: ARMOR_SPECS[2].maxDurability, // 72
        grenades: 2,
      }),
    });
    const s1 = new GooseSessionController({
      storage: storage1,
      skipTitleCover: true,
    });
    s1.deployRaid(606, 'bus_alley');
    expect(s1.getWorld().getSnapshot().player.armorDurability).toBe(72);
    expect(s1.getWorld().getSnapshot().player.grenades).toBe(2);

    // Throw 1 grenade (2 -> 1)
    expect(s1.throwGrenade()).toBe(true);
    expect(s1.getWorld().getSnapshot().player.grenades).toBe(1);

    // Walk into dog_2 fire until armor takes real damage (e.g. 72 -> <= 52) while still alive
    steerSessionTo(s1, [
      { x: -22.1, z: -9.5 },
      { x: -21.0, z: 1.5 },
    ]);
    for (let i = 0; i < 400 && s1.getWorld().getSnapshot().phase === 'playing'; i += 1) {
      const snap = s1.getWorld().getSnapshot();
      if (snap.player.armorDurability <= 52) break;
      const dog = snap.enemies.find((e) => e.id === 'dog_2' && e.alive);
      if (dog) {
        const dx = dog.x - snap.player.x;
        const dz = dog.z - snap.player.z;
        const d = Math.hypot(dx, dz);
        s1.step(
          DT,
          d > 2.5
            ? makeInput({ moveX: dx / d, moveZ: dz / d, aimX: dog.x, aimZ: dog.z })
            : IDLE_INPUT,
        );
      } else {
        s1.step(DT, IDLE_INPUT);
      }
    }
    const damagedDur = s1.getWorld().getSnapshot().player.armorDurability;
    expect(damagedDur).toBeGreaterThan(0);
    expect(damagedDur).toBeLessThan(72);

    // Pause -> Return to hideout: MUST persist damaged durability & 1 grenade (NEVER restore 72 / 2!)
    s1.setPaused(true);
    s1.enterHideout();
    expect(s1.getProfile().armorTier).toBe(2);
    expect(s1.getProfile().armorDurability).toBe(damagedDur);
    expect(s1.getProfile().grenades).toBe(1);
    expect(s1.getProfile().pendingRaidCarry).toBeNull();

    // 2. Broken armor + mid-raid redeploy (deployRaid): MUST write back 0/0 armor & spent grenade
    s1.deployRaid(606, 'bus_alley');
    expect(s1.throwGrenade()).toBe(true); // 1 -> 0
    steerSessionTo(s1, [
      { x: -22.1, z: -9.5 },
      { x: -21.0, z: 1.5 },
    ]);
    for (let i = 0; i < 600 && s1.getWorld().getSnapshot().phase === 'playing'; i += 1) {
      const snap = s1.getWorld().getSnapshot();
      if (snap.player.armorTier === 0) break;
      const dog = snap.enemies.find((e) => e.id === 'dog_2' && e.alive);
      if (dog) {
        const dx = dog.x - snap.player.x;
        const dz = dog.z - snap.player.z;
        const d = Math.hypot(dx, dz);
        s1.step(
          DT,
          d > 2.5
            ? makeInput({ moveX: dx / d, moveZ: dz / d, aimX: dog.x, aimZ: dog.z })
            : IDLE_INPUT,
        );
      } else {
        s1.step(DT, IDLE_INPUT);
      }
    }
    expect(s1.getWorld().getSnapshot().player.alive).toBe(true);
    expect(s1.getWorld().getSnapshot().player.armorTier).toBe(0);
    expect(s1.getWorld().getSnapshot().player.armorDurability).toBe(0);

    // Mid-raid redeploy -> profile & new world both have broken armor (0/0), owned grenades = 0 (world grants 1 starter)
    s1.deployRaid(607, 'bus_alley');
    expect(s1.getProfile().armorTier).toBe(0);
    expect(s1.getProfile().armorDurability).toBe(0);
    expect(s1.getProfile().grenades).toBe(0);
    expect(s1.getWorld().getSnapshot().player.armorTier).toBe(0);
    expect(s1.getWorld().getSnapshot().player.grenades).toBe(1); // free starter

    // 3. Free starter grenade (0 -> 1) MUST NOT grant permanent owned grenades on abort!
    s1.setPaused(true);
    s1.enterHideout();
    expect(s1.getProfile().grenades).toBe(0);

    // 4. Auto-equipped stash armor damaged in raid MUST NOT return undamaged copy to stash
    const storageAuto = createMemoryStorageAdapter({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        armorTier: 0,
        armorDurability: 0,
        stash: [{ uid: 'stash_arm2', itemId: 'armor_2', count: 1 }],
      }),
    });
    const sAuto = new GooseSessionController({
      storage: storageAuto,
      skipTitleCover: true,
    });
    sAuto.deployRaid(606, 'bus_alley');
    expect(sAuto.getProfile().stash).toEqual([]);
    expect(sAuto.getWorld().getSnapshot().player.armorTier).toBe(2);
    steerSessionTo(sAuto, [
      { x: -22.1, z: -9.5 },
      { x: -21.0, z: 1.5 },
    ]);
    for (let i = 0; i < 400 && sAuto.getWorld().getSnapshot().phase === 'playing'; i += 1) {
      const snap = sAuto.getWorld().getSnapshot();
      if (snap.player.armorDurability < 72) break;
      const dog = snap.enemies.find((e) => e.id === 'dog_2' && e.alive);
      if (dog) {
        const dx = dog.x - snap.player.x;
        const dz = dog.z - snap.player.z;
        const d = Math.hypot(dx, dz);
        sAuto.step(
          DT,
          d > 2.5
            ? makeInput({ moveX: dx / d, moveZ: dz / d, aimX: dog.x, aimZ: dog.z })
            : IDLE_INPUT,
        );
      } else {
        sAuto.step(DT, IDLE_INPUT);
      }
    }
    const autoDamagedDur = sAuto.getWorld().getSnapshot().player.armorDurability;
    expect(autoDamagedDur).toBeLessThan(72);
    sAuto.enterHideout();
    expect(sAuto.getProfile().stash.some((i) => i.itemId === 'armor_2')).toBe(false);
    expect(sAuto.getProfile().armorTier).toBe(autoDamagedDur > 0 ? 2 : 0);
    expect(sAuto.getProfile().armorDurability).toBe(autoDamagedDur);

    // 5. Cold startup reconciliation after hard-close mid-raid returns persisted carry cleanly
    const storageCrash = createMemoryStorageAdapter({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        armorTier: 0,
        armorDurability: 0,
        stash: [
          { uid: 'k_off', itemId: 'office_key', count: 1 },
          { uid: 'm_1', itemId: 'medkit', count: 1 },
          { uid: 'a_1', itemId: 'armor_1', count: 1 },
        ],
      }),
    });
    const crashedSession = new GooseSessionController({
      storage: storageCrash,
      skipTitleCover: true,
    });
    crashedSession.deployRaid(901, 'bus_alley');
    expect(crashedSession.getProfile().stash).toEqual([]);
    expect(crashedSession.getProfile().pendingRaidCarry).not.toBeNull();

    // Simulate hard-close: boot a fresh controller on the same storage
    const recovered = new GooseSessionController({
      storage: storageCrash,
      skipTitleCover: true,
    });
    expect(recovered.isReadOnlyLocked).toBe(false);
    expect(recovered.getProfile().pendingRaidCarry).toBeNull();
    expect(recovered.getProfile().armorTier).toBe(0);
    expect(recovered.getProfile().stash.map((i) => i.itemId).sort()).toEqual([
      'armor_1',
      'medkit',
      'office_key',
    ]);
  });

  it('[P1-03] rolls back in-memory profile and locks read-only when storage.write throws during merchant buy or stash sell', () => {
    // 1. Throw during buyMerchantOffer
    const inner1 = createMemoryStorageAdapter({
      [PROFILE_STORAGE_KEY]: makeProfileJson({ cash: 500, stash: [] }),
    });
    let shouldThrow1 = true;
    const throwingStorage1: StorageAdapter = {
      read: (k) => inner1.read(k),
      write: (k, v) => {
        if (shouldThrow1) {
          throw new Error('QuotaExceededError');
        }
        inner1.write(k, v);
      },
    };
    const s1 = new GooseSessionController({
      storage: throwingStorage1,
      skipTitleCover: true,
    });
    expect(s1.buyMerchantOffer('buy_office_key', 'op_fail_buy')).toBe(false);
    expect(s1.isReadOnlyLocked).toBe(true);
    expect(s1.getProfile().cash).toBe(500);
    expect(s1.getProfile().stash).toEqual([]);
    expect(s1.drainEvents()).toEqual([]);

    // 2. Throw during sellStashItem
    const inner2 = createMemoryStorageAdapter({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        cash: 100,
        stash: [{ uid: 'n1', itemId: 'nut', count: 1 }],
      }),
    });
    const throwingStorage2: StorageAdapter = {
      read: (k) => inner2.read(k),
      write: () => {
        throw new Error('DiskFullError');
      },
    };
    const s2 = new GooseSessionController({
      storage: throwingStorage2,
      skipTitleCover: true,
    });
    expect(s2.sellStashItem('n1', 'op_fail_sell')).toBe(false);
    expect(s2.isReadOnlyLocked).toBe(true);
    expect(s2.getProfile().cash).toBe(100);
    expect(s2.getProfile().stash.map((i) => i.uid)).toEqual(['n1']);
    expect(s2.drainEvents()).toEqual([]);
  });

  it('[P1-03] protects multi-tab progress: Tab B calling setMuted(true) never clobbers Tab A purchases or extracted cash/stash', () => {
    const sharedStorage = createMemoryStorageAdapter({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        cash: 1000,
        stash: [],
        muted: false,
      }),
    });

    // Both tabs load at revision 0
    const tabA = new GooseSessionController({
      storage: sharedStorage,
      skipTitleCover: true,
    });
    const tabB = new GooseSessionController({
      storage: sharedStorage,
      skipTitleCover: true,
    });

    // Tab A buys office_key ($180 -> cash $820, stash: [office_key]) and extracts a real raid
    expect(tabA.buyMerchantOffer('buy_office_key', 'op_tabA_key')).toBe(true);
    tabA.deployRaid(314, 'bus_alley');
    steerSessionTo(tabA, [
      { x: -16.0, z: -17.2 },
      { x: -8.0, z: -17.2 },
    ]);
    expect(tabA.interactNearest()).toBe(true);
    for (let i = 0; i < 50; i += 1) {
      tabA.step(DT, IDLE_INPUT);
    }
    tabA.takeAllRevealedLoot();
    steerSessionTo(tabA, [
      { x: 10.5, z: -18.8 },
      { x: 24.5, z: -21.6 },
      { x: 30.8, z: -21.8 },
    ]);
    for (let i = 0; i < 210 && tabA.getScreen() === 'raid'; i += 1) {
      tabA.step(DT, IDLE_INPUT);
    }
    expect(tabA.getScreen()).toBe('settlement');

    const expectedCash = tabA.getProfile().cash;
    const expectedStash = tabA.getProfile().stash;
    const expectedRevisionA = tabA.getProfile().revision;
    expect(expectedCash).toBeGreaterThan(820);
    expect(expectedStash.length).toBeGreaterThan(0);

    // Tab B (still stale at revision 0!) toggles mute
    tabB.setMuted(true);

    // Verify storage retains 100% of Tab A's cash & stash AND Tab B's mute flag with bumped revision
    const reloaded = new GooseSessionController({
      storage: sharedStorage,
      skipTitleCover: true,
    });
    expect(reloaded.isReadOnlyLocked).toBe(false);
    expect(reloaded.getProfile().muted).toBe(true);
    expect(reloaded.getProfile().cash).toBe(expectedCash);
    expect(reloaded.getProfile().stash).toEqual(expectedStash);
    expect(reloaded.getProfile().revision).toBe(expectedRevisionA + 1);
  });

  it('[P1-04] collects Boss Crate (头目箱) slot-2 cash past blocked key/gold slots when bag is full and reports accurate canTakeAnyRevealedLoot', () => {
    const storage = createMemoryStorageAdapter({
      [PROFILE_STORAGE_KEY]: makeProfileJson({
        unlockedWeapons: ['short_rifle', 'dmr'],
        equippedWeapon: 'dmr',
        armorTier: 3,
        armorDurability: ARMOR_SPECS[3].maxDurability,
        grenades: MAX_CARRIED_GRENADES,
      }),
    });
    const session = new GooseSessionController({
      storage,
      skipTitleCover: true,
    });
    session.deployRaid(404, 'bus_alley');

    // Fill bag completely by looting containers or using a 1-slot custom world? Let's use real world + real Boss Crate!
    // First defeat boss_captain_goose on bus_alley
    steerSessionTo(session, [
      { x: -16.0, z: -17.4 },
      { x: 11.5, z: -17.4 },
      { x: 11.5, z: -6.5 },
    ]);
    for (let i = 0; i < 480 && session.getWorld().getSnapshot().phase === 'playing'; i += 1) {
      const snap = session.getWorld().getSnapshot();
      const boss = snap.enemies.find((e) => e.id === 'boss_captain_goose');
      if (!boss || !boss.alive) break;
      const dx = boss.x - snap.player.x;
      const dz = boss.z - snap.player.z;
      const dist = Math.hypot(dx, dz);
      session.step(
        DT,
        makeInput({
          moveX: dist > 7.5 ? dx / dist : 0,
          moveZ: dist > 7.5 ? dz / dist : 0,
          aimX: boss.x,
          aimZ: boss.z,
          firing: true,
          grenadePressed: i === 2,
        }),
      );
    }

    const bossDrop = session
      .getWorld()
      .getSnapshot()
      .containers.find((c) => c.id === 'drop_boss_captain_goose')!;
    expect(bossDrop).toBeDefined();
    expect(bossDrop.label).toBe('头目箱');
    expect(bossDrop.slots.map((s) => s.itemId)).toEqual([
      'office_key',
      'gold_egg',
      'cash',
      'medkit',
    ]);

    // Walk to Boss Crate and open it
    steerSessionTo(session, [{ x: bossDrop.x, z: bossDrop.z }], 600);
    expect(session.getWorld().openContainer('drop_boss_captain_goose')).toBe(true);

    // Before reveal completes, nothing can be taken yet
    expect(session.getLootOverlayViewModel(false)!.canTakeAnyRevealedLoot).toBe(false);

    // Reveal all 4 slots (0.65s)
    for (let i = 0; i < 40; i += 1) {
      session.step(DT, IDLE_INPUT);
    }

    // Take slot 3 (medkit) into bag and shrink bagMaxSlots to 1 so bag is 100% FULL (1/1)!
    const revealedDrop = session
      .getWorld()
      .getSnapshot()
      .containers.find((c) => c.id === 'drop_boss_captain_goose')!;
    expect(session.takeLootSlot(revealedDrop.slots[3]!.uid)).toBe(true);
    session.getWorld().applyLoadout({ bagMaxSlots: 1, safeboxMaxSlots: 1 });
    expect(session.getWorld().getSnapshot().player.bag.length).toBe(1);
    expect(session.getWorld().getSnapshot().player.bagMaxSlots).toBe(1);

    // Remaining untaken slots in Boss Crate: [0: office_key, 1: gold_egg, 2: cash]
    // Even though bag is FULL (1/1), slot 2 is cash -> canTakeAnyRevealedLoot MUST be true!
    const vmFullBefore = session.getLootOverlayViewModel(false)!;
    expect(vmFullBefore.canTakeAnyRevealedLoot).toBe(true);

    const cashBefore = session.getWorld().getSnapshot().player.cash;
    const expectedCashGain = revealedDrop.slots[2]!.count;

    // takeAllRevealedLoot MUST skip blocked slot 0 (office_key) & slot 1 (gold_egg) and STILL collect slot 2 (cash)!
    const taken = session.takeAllRevealedLoot();
    expect(taken).toEqual([
      { uid: revealedDrop.slots[2]!.uid, itemId: 'cash' },
    ]);
    expect(session.getWorld().getSnapshot().player.cash).toBe(
      cashBefore + expectedCashGain,
    );

    // Now only office_key & gold_egg remain with full bag -> canTakeAnyRevealedLoot MUST be false!
    expect(session.getLootOverlayViewModel(false)!.canTakeAnyRevealedLoot).toBe(false);

    // Put office_key into empty safebox (1/1), then safebox + bag are BOTH full -> gold_egg to safebox MUST fail atomically!
    expect(session.takeLootSlotToSafebox(revealedDrop.slots[0]!.uid)).toBe(true);
    expect(session.takeLootSlotToSafebox(revealedDrop.slots[1]!.uid)).toBe(false);
    expect(session.getWorld().getSnapshot().player.bag.length).toBe(1);
    expect(session.getWorld().getSnapshot().player.safebox.length).toBe(1);
  });

  it('[P1-01] createRollingOpIdGenerator deduplicates across 959ms/960ms bucket boundary, mints new opId after 320ms, and isolates distinct sessionNonce', () => {
    const genA = createRollingOpIdGenerator('sess_a', 320);

    const opAt959 = genA.next('buy_office_key', 959);
    // 1ms later across old 320ms modulo bucket boundary (960 = 3 * 320) -> MUST be exact same opId!
    expect(genA.next('buy_office_key', 960)).toBe(opAt959);
    // 319ms later -> still within rolling 320ms window -> exact same opId
    expect(genA.next('buy_office_key', 1278)).toBe(opAt959);

    // >= 320ms later -> NEW opId!
    const opAt1279 = genA.next('buy_office_key', 1279);
    expect(opAt1279).not.toBe(opAt959);

    // Different actionKey within window -> distinct opId
    const opOtherAction = genA.next('buy_medkit', 1280);
    expect(opOtherAction).not.toBe(opAt1279);

    // Distinct sessionNonce at identical timestamps -> NEVER collides!
    const genB = createRollingOpIdGenerator('sess_b', 320);
    const opB959 = genB.next('buy_office_key', 959);
    expect(opB959).not.toBe(opAt959);
    expect(genB.next('buy_office_key', 960)).toBe(opB959);
  });

  it('exposes item $ valueText on revealed loot/bag/safebox slots, raid pauseLootWarning only with unextracted bag/cash, and settlement readOnlyNotice only when write-locked', () => {
    const session = new GooseSessionController({
      storage: createMemoryStorageAdapter(),
      initialScreen: 'raid',
      initialSeed: 20260418,
    });

    expect(session.getHudViewModel().pauseLootWarning).toBeNull();

    const world = session.getWorld();
    const crate = world.getSnapshot().containers[0]!;
    steerSessionTo(session, [{ x: crate.x, z: crate.z }], 300);
    expect(world.openContainer(crate.id)).toBe(true);

    const beforeReveal = session.getLootOverlayViewModel(false)!;
    for (const slot of beforeReveal.containerSlots) {
      if (!slot.revealed) {
        expect(slot.valueText).toBeNull();
      }
    }

    for (let i = 0; i < 45; i += 1) {
      session.step(DT, IDLE_INPUT);
    }

    const revealedVm = session.getLootOverlayViewModel(false)!;
    const revealedNonCash = revealedVm.containerSlots.filter(
      (s) => s.revealed && !s.taken && s.itemId !== 'cash',
    );
    expect(revealedNonCash.length).toBeGreaterThan(0);
    for (const slot of revealedNonCash) {
      expect(slot.valueText).toBe(`$${getItemDef(slot.itemId).value}`);
    }

    const firstSlot = revealedNonCash[0]!;
    expect(session.takeLootSlotToSafebox(firstSlot.uid)).toBe(true);
    expect(session.getLootOverlayViewModel(false)!.safeboxSlots[0]!.valueText).toBe(
      `$${getItemDef(firstSlot.itemId).value}`,
    );
    if (session.getWorld().getSnapshot().player.bag.length === 0 && session.getWorld().getSnapshot().player.cash === 0) {
      expect(session.getHudViewModel().pauseLootWarning).toBeNull();
    }

    session.takeAllRevealedLoot();
    const afterTakeVm = session.getLootOverlayViewModel(true)!;
    for (const b of afterTakeVm.bagSlots) {
      expect(b.valueText).toBe(`$${getItemDef(b.itemId).value}`);
    }
    expect(session.getHudViewModel().pauseLootWarning).toBe(COPY_NOTICES.pauseLootLossWarning);

    const normalStub = createControlledWorldStub({
      phase: 'extracted',
      settlement: makeSettlement({
        runId: 'run_settle_normal',
        extracted: true,
        rawCashCarried: 80,
      }),
    });
    const normalSettleSession = new GooseSessionController({
      storage: createMemoryStorageAdapter(),
      initialScreen: 'raid',
      worldFactory: () => normalStub.world,
    });
    normalSettleSession.commitRunSettlement();
    expect(normalSettleSession.getSettlementViewModel()!.readOnlyNotice).toBeNull();

    const brokenStorage: StorageAdapter = {
      read() {
        throw new Error('storage read failure');
      },
      write() {
        throw new Error('storage write failure');
      },
    };
    const lockedStub = createControlledWorldStub({
      phase: 'defeated',
      settlement: makeSettlement({
        runId: 'run_settle_locked',
        extracted: false,
        rawCashCarried: 40,
      }),
    });
    const lockedSession = new GooseSessionController({
      storage: brokenStorage,
      initialScreen: 'raid',
      worldFactory: () => lockedStub.world,
    });
    expect(lockedSession.isReadOnlyLocked).toBe(true);
    lockedSession.commitRunSettlement();
    expect(lockedSession.getSettlementViewModel()!.readOnlyNotice).toBe(
      COPY_NOTICES.settlementReadOnlyNotice,
    );
  });

  it('stops at hideout furniture collider edges and opens all stations via interactNearest from stopped position', () => {
    const cases = [
      { promptKind: 'stash', overlayKind: 'stash', fx: -4.4, fz: -1.1 },
      { promptKind: 'workbench', overlayKind: 'workbench', fx: 3.6, fz: -2.4 },
      { promptKind: 'merchant', overlayKind: 'merchant', fx: -5.15, fz: 3.78 },
      { promptKind: 'mirror', overlayKind: 'mirror', fx: 5.36, fz: 2.38 },
      { promptKind: 'deploy_gate', overlayKind: 'deploy', fx: 0.0, fz: -5.15 },
    ] as const;

    for (const c of cases) {
      const session = new GooseSessionController({
        storage: createMemoryStorageAdapter(),
        skipTitleCover: true,
      });
      for (let i = 0; i < 95; i += 1) {
        const snap = session.getWorld().getSnapshot();
        const dx = c.fx - snap.player.x;
        const dz = c.fz - snap.player.z;
        const dist = Math.hypot(dx, dz);
        session.step(
          DT,
          makeInput({
            moveX: dist > 1e-4 ? dx / dist : 0,
            moveZ: dist > 1e-4 ? dz / dist : 0,
            aimX: c.fx,
            aimZ: c.fz,
          }),
        );
      }
      const stopped = session.getWorld().getSnapshot();
      expect(
        Math.hypot(stopped.player.x - c.fx, stopped.player.z - c.fz),
        `${c.promptKind} must stop outside furniture center`,
      ).toBeGreaterThan(0.75);
      expect(session.getHudViewModel().interactPrompt?.kind).toBe(c.promptKind);
      expect(session.interactNearest()).toBe(true);
      expect(session.getHideoutOverlayViewModel()?.kind).toBe(c.overlayKind);
      session.closeHideoutOverlay();
    }
  });
});
