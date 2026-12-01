import { describe, expect, it } from 'vitest';
import {
  BOUNTY_CHAIN,
  VALUABLE_IDS,
  WEAPON_IDS,
  countMergeableGroups,
  makeCoreGear,
  makeValuableGear,
  makeWeaponGear,
  type InputState,
  type RaidSettlement,
  type WeaponId,
} from '@aurora-voxel/core';
import {
  AuroraSession,
  MemoryStorageAdapter,
  VAULT_STORAGE_KEY,
  type RewardedAdAdapter,
  type RewardedAdRequest,
  type RewardedAdResult,
  type SessionCommand,
} from '@aurora-voxel/session';

const IDLE_INPUT: InputState = {
  moveX: 0,
  moveY: 0,
  aimX: 1,
  aimY: 0,
  hasAim: true,
  firing: false,
  instantDashPressed: false,
  tacticalPressed: false,
};

describe('AuroraSession Shared Dual-Platform State Machine & Persistence Guardrails', () => {
  it('initializes clean v2 starter vault ONLY when storage key is missing (null)', () => {
    const storage = new MemoryStorageAdapter();
    expect(storage.peekRaw(VAULT_STORAGE_KEY)).toBeNull();

    const session = new AuroraSession({ storage });
    expect(session.readOnlyProtected).toBe(false);
    expect(session.lastLoadError).toBeNull();

    const vm = session.getCampViewModel();
    expect(vm.stardustBank).toBe(120);
    expect(vm.safeBoxSlots).toBe(1);
    expect(vm.unlockedChapter).toBe(1);
    expect(vm.clearedChapters).toEqual([]);
    expect(vm.trackedWeaponId).toBeNull();
    expect(vm.totalItemCount).toBe(3);

    const savedRaw = storage.peekRaw(VAULT_STORAGE_KEY);
    expect(savedRaw).not.toBeNull();
    const parsed = JSON.parse(savedRaw!) as { version: number; nextItemSeq: number; nextRunSeq: number };
    expect(parsed.version).toBe(2);
    expect(parsed.nextItemSeq).toBe(4);
    expect(parsed.nextRunSeq).toBe(1);
  });

  it('activates readOnlyProtected on read error or corrupt JSON and NEVER overwrites disk data', () => {
    const preciousCorruptOrLockedPayload = '{"corrupted_json": true, broken';
    const storage = new MemoryStorageAdapter({
      [VAULT_STORAGE_KEY]: preciousCorruptOrLockedPayload,
    });

    const session = new AuroraSession({ storage });
    expect(session.readOnlyProtected).toBe(true);
    expect(session.lastLoadError).toBeTruthy();
    expect(session.getCampViewModel().storageWarningText).toContain('只读保护锁');

    // In-memory gameplay still works smoothly
    expect(session.dispatch({ type: 'upgrade_workshop', key: 'hpLevel' }).ok).toBe(true);
    expect(session.getVault().meta.hpLevel).toBe(1);

    // Disk MUST remain 100% untouched (zero writes!)
    expect(storage.writeCount).toBe(0);
    expect(storage.peekRaw(VAULT_STORAGE_KEY)).toBe(preciousCorruptOrLockedPayload);

    // Also verify thrown storage.getItem error triggers readOnlyProtected without writing
    const throwingStorage = new MemoryStorageAdapter({
      [VAULT_STORAGE_KEY]: '{"precious":"save"}',
    });
    throwingStorage.throwOnGet = new Error('SecurityError: storage blocked');
    const session2 = new AuroraSession({ storage: throwingStorage });
    expect(session2.readOnlyProtected).toBe(true);
    session2.dispatch({ type: 'set_tracked_weapon', weaponId: 'railgun' });
    expect(throwingStorage.writeCount).toBe(0);
    expect(throwingStorage.peekRaw(VAULT_STORAGE_KEY)).toBe('{"precious":"save"}');

    // Verify setItem quota error records lastSaveError for inline UI notice
    const quotaStorage = new MemoryStorageAdapter();
    const session3 = new AuroraSession({ storage: quotaStorage });
    expect(session3.readOnlyProtected).toBe(false);
    quotaStorage.throwOnSet = new Error('QuotaExceededError');
    const upRes = session3.dispatch({ type: 'upgrade_workshop', key: 'hpLevel' });
    expect(upRes.ok).toBe(true);
    expect(upRes.persisted).toBe(false);
    expect(session3.lastSaveError).toContain('QuotaExceededError');
    expect(session3.getCampViewModel().storageWarningText).toBeTruthy();
  });

  it('maintains monotonic item & run UIDs across reloads so 3-to-1 merge NEVER deletes bystander gear', () => {
    const storage = new MemoryStorageAdapter();

    // Session 1: Give stardust, buy 2 supply crates, and extract raid 1 loot
    const s1 = new AuroraSession({ storage });
    const r1 = s1.dispatch({ type: 'start_raid', seedOffset: 7 }).raidOutcome!;
    expect(r1.runId).toBe(1);

    // Channel 1.2s lockpick on Island 1 crates at safe south shore to generate deterministic r1_d* drops
    r1.world.player.x = 0;
    r1.world.player.z = 11.5;
    for (const pk of r1.world.pickups) {
      if (pk.kind === 'chest' && pk.zoneId === 0) {
        pk.x = r1.world.player.x;
        pk.z = r1.world.player.z;
        pk.age = 1.0;
      }
    }
    for (let i = 0; i < 165; i++) {
      r1.world.player.x = 0;
      r1.world.player.z = 11.5;
      r1.world.step(1 / 60, IDLE_INPUT);
    }
    r1.world.phase = 'extracted';
    const settle1 = r1.world.getRaidSettlement();
    expect(settle1.keptItems.length).toBeGreaterThanOrEqual(2);
    expect(settle1.keptItems.every((it) => it.uid.startsWith('r1_d'))).toBe(true);
    expect(s1.commitRaidSettlement(r1.runId, settle1).committed).toBe(true);
    expect(s1.dispatch({ type: 'buy_supply_crate' }).ok).toBe(true);

    // Simulate full browser reload -> Session 2 boots from persisted storage!
    const s2 = new AuroraSession({ storage });
    expect(s2.readOnlyProtected).toBe(false);
    const r2 = s2.dispatch({ type: 'start_raid', seedOffset: 11 }).raidOutcome!;
    expect(r2.runId).toBe(2);

    // Bank 3 common pistols across reload + 1 precious epic railgun bystander
    const bystanderEpicRail = makeWeaponGear('railgun', 'epic', 'r2_d1');
    const p1 = makeWeaponGear('pistol', 'common', 'r2_d2');
    const p2 = makeWeaponGear('pistol', 'common', 'r2_d3');
    const p3 = makeWeaponGear('pistol', 'common', 'r2_d4');
    const settle2: RaidSettlement = {
      extracted: true,
      keptItems: [bystanderEpicRail, p1, p2, p3],
      lostItems: [],
      keptStardust: 300,
      extractionBonusStardust: 80,
      keptValue: bystanderEpicRail.value + p1.value * 3,
      lostValue: 0,
    };
    expect(s2.commitRaidSettlement(r2.runId, settle2).committed).toBe(true);

    // Simulate another reload -> Session 3 merges all 3-to-1 groups!
    const s3 = new AuroraSession({ storage });
    const countBefore = s3.getVault().items.length;
    const allUidsBefore = s3.getVault().items.map((i) => i.uid);
    expect(new Set(allUidsBefore).size).toBe(allUidsBefore.length); // Zero UID collisions!

    const mergeRes = s3.dispatch({ type: 'merge_all' });
    expect(mergeRes.ok).toBe(true);
    expect(mergeRes.mergeOutcome!.mergedCount).toBeGreaterThanOrEqual(1);
    // Bystander Epic Railgun MUST remain intact, and every UID in vault remains globally unique!
    expect(s3.getVault().items.some((i) => i.uid === 'r2_d1')).toBe(true);
    const uidsAfter = s3.getVault().items.map((i) => i.uid);
    expect(new Set(uidsAfter).size).toBe(uidsAfter.length);
    // Each 3-to-1 merge reduces total item count by exactly 2 * mergedCount (never 3+ from accidental UID collision!)
    expect(s3.getVault().items.length).toBe(countBefore - mergeRes.mergeOutcome!.mergedCount * 2);
  });

  it('commits raid settlement idempotently per runId and preserves Antique Codex after selling valuables', () => {
    const storage = new MemoryStorageAdapter();
    const session = new AuroraSession({ storage });
    const { runId } = session.dispatch({ type: 'start_raid', seedOffset: 0 }).raidOutcome!;

    const seal = makeValuableGear('celestial_seal', 'legendary', `r${runId}_d1`);
    const settlement: RaidSettlement = {
      extracted: true,
      keptItems: [seal],
      lostItems: [],
      keptStardust: 150,
      extractionBonusStardust: 40,
      keptValue: seal.value,
      lostValue: 0,
    };

    const first = session.commitRaidSettlement(runId, settlement);
    expect(first.committed).toBe(true);
    expect(first.duplicate).toBe(false);
    expect(first.codexBonusStardust).toBe(160);
    expect(first.forgeEmbryos.length).toBe(1);
    expect(first.forgeEmbryos[0]?.rarity).toBe('epic');

    const dustAfterFirst = session.getVault().stardustBank;
    const runsAfterFirst = session.getVault().runs;
    const itemCountAfterFirst = session.getVault().items.length;

    // Duplicate commit of the SAME runId MUST be rejected with zero extra stardust/items/runs!
    const second = session.commitRaidSettlement(runId, settlement);
    expect(second.committed).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(session.getVault().stardustBank).toBe(dustAfterFirst);
    expect(session.getVault().runs).toBe(runsAfterFirst);
    expect(session.getVault().items.length).toBe(itemCountAfterFirst);

    // Selling all valuables earns Stardust while permanently keeping discoveredValuables codex lit!
    const sellOut = session.dispatch({ type: 'sell_all_valuables' }).sellOutcome!;
    expect(sellOut.soldCount).toBe(1);
    expect(session.getVault().discoveredValuables).toContain('celestial_seal');
    expect(session.getCampViewModel().codexUnlockedCount).toBe(1);
  });

  it('enforces RewardedAdAdapter completion, cancellation, duplicate callback & stale-run idempotency', async () => {
    const storage = new MemoryStorageAdapter();
    let nextAdResult: RewardedAdResult = { completed: false, cancelled: true };
    const capturedRequests: RewardedAdRequest[] = [];

    const adAdapter: RewardedAdAdapter = {
      async showRewardedAd(req: RewardedAdRequest): Promise<RewardedAdResult> {
        capturedRequests.push(req);
        return nextAdResult;
      },
    };

    const session = new AuroraSession({ storage, adAdapter });
    const { runId, world } = session.dispatch({ type: 'start_raid', seedOffset: 3 }).raidOutcome!;

    // Put world into defeat state
    world.phase = 'defeat';
    world.player.hp = 0;

    // 1. Cancelled ad MUST NOT revive player and MUST allow subsequent retry!
    const cancelOut = await session.requestRewardedAd('emergency_revive', 'defeat_revive');
    expect(cancelOut.granted).toBe(false);
    expect(cancelOut.reason).toBe('cancelled');
    expect(world.phase).toBe('defeat');
    expect(world.player.emergencyReviveUsed).toBe(false);
    expect(session.canOfferRewardedAd('emergency_revive', runId, 'defeat_revive')).toBe(true);

    // 2. Completed ad revives player once!
    nextAdResult = { completed: true };
    const grantOut = await session.requestRewardedAd('emergency_revive', 'defeat_revive');
    expect(grantOut.granted).toBe(true);
    expect(world.phase).toBe('combat');
    expect(world.player.hp).toBe(world.player.maxHp);
    expect(session.canOfferRewardedAd('emergency_revive', runId, 'defeat_revive')).toBe(false);

    // 3. Replaying the exact same requestId OR same (placement, runId, targetId) is strictly rejected!
    const lastReq = capturedRequests[capturedRequests.length - 1]!;
    const duplicateReplay = session.resolveRewardedAdCallback(lastReq, { completed: true });
    expect(duplicateReplay.granted).toBe(false);
    expect(duplicateReplay.reason).toBe('duplicate_request');

    const secondAttemptSameTarget = await session.requestRewardedAd('emergency_revive', 'defeat_revive');
    expect(secondAttemptSameTarget.granted).toBe(false);
    expect(secondAttemptSameTarget.reason).toBe('already_consumed');

    // 4. Altar ad reroll works after free rerolls hit 0, and late callback from old runId is rejected!
    for (let w = 0; w < 2; w++) {
      for (const e of world.enemies) e.alive = false;
      for (let i = 0; i < 110; i++) world.step(1 / 60, IDLE_INPUT);
    }
    expect(world.phase).toBe('choosing_upgrade');
    while (world.player.rerollsRemaining > 0) {
      expect(world.rerollUpgrades()).toBe(true);
    }
    const altarTarget = `altar_${world.upgradeOfferSeq}`;
    const adRerollOut = await session.requestRewardedAd('reroll_upgrade', altarTarget);
    expect(adRerollOut.granted).toBe(true);
    expect(session.canOfferRewardedAd('reroll_upgrade', runId, altarTarget)).toBe(false);

    // Start a brand-new run (runId + 1) -> late callback carrying previous runId is rejected!
    const staleReq = session.createAdRequest('double_chest_appraisal', 'chest_1', runId);
    session.dispatch({ type: 'start_raid', seedOffset: 9 });
    const staleOut = session.resolveRewardedAdCallback(staleReq, { completed: true });
    expect(staleOut.granted).toBe(false);
    expect(staleOut.reason).toBe('stale_run');
  });

  it('produces 100% identical deterministic state snapshots from identical command streams', () => {
    const commands: readonly SessionCommand[] = [
      { type: 'select_difficulty', difficulty: 'hardcore' },
      { type: 'set_tracked_weapon', weaponId: 'railgun' },
      { type: 'upgrade_workshop', key: 'hpLevel' },
      { type: 'start_raid', seedOffset: 42 },
      {
        type: 'commit_raid_settlement',
        runId: 1,
        settlement: {
          extracted: true,
          keptItems: [
            makeWeaponGear('railgun', 'rare', 'r1_d1'),
            makeValuableGear('astrolabe', 'rare', 'r1_d2'),
          ],
          lostItems: [],
          keptStardust: 520,
          extractionBonusStardust: 90,
          keptValue: 260,
          lostValue: 0,
        },
      },
      { type: 'sell_all_valuables' },
      { type: 'buy_supply_crate' },
      { type: 'buy_supply_crate' },
      { type: 'equip_best' },
      { type: 'upgrade_safebox' },
      { type: 'unlock_next_chapter', clearedChapter: 1 },
      { type: 'select_chapter', chapter: 2 },
    ];

    const runStream = () => {
      const storage = new MemoryStorageAdapter();
      const session = new AuroraSession({ storage });
      for (const cmd of commands) {
        session.dispatch(cmd);
      }
      return {
        snapshot: session.getSnapshot(),
        viewModel: session.getCampViewModel(),
        rawSaved: storage.peekRaw(VAULT_STORAGE_KEY),
      };
    };

    const a = runStream();
    const b = runStream();

    expect(a.snapshot).toEqual(b.snapshot);
    expect(a.viewModel).toEqual(b.viewModel);
    expect(a.rawSaved).toBe(b.rawSaved);
  });

  it('rejects locked chapter selection and permanently preserves earned Chapter Seal even when dying in D2 Abyss Descent', () => {
    const storage = new MemoryStorageAdapter();
    const session = new AuroraSession({ storage });

    // Starter vault only has Chapter 1 unlocked -> selecting Chapter 2..5 is rejected!
    expect(session.getCampViewModel().unlockedChapter).toBe(1);
    expect(session.getCampViewModel().chapters.length).toBe(5);
    expect(session.dispatch({ type: 'select_chapter', chapter: 2 }).ok).toBe(false);
    expect(session.getSelectedChapter()).toBe(1);

    // Start Chapter 1 raid -> defeat Island 4 Boss -> enter Red Portal into D2 -> die in D2!
    const { runId, world } = session.dispatch({ type: 'start_raid', seedOffset: 77 }).raidOutcome!;
    expect(world.chapter).toBe(1);

    // Loot 1 Epic weapon (Safe Box) + 1 Rare weapon (at-risk Backpack)
    world.player.safeBox.push(makeWeaponGear('railgun', 'epic', `r${runId}_safe`));
    world.player.backpack.push(makeWeaponGear('shotgun', 'rare', `r${runId}_risk`));

    // Enter Island 4 and defeat Boss
    world.unlockedStage = 4;
    const z4 = world.map.zones[3]!;
    world.player.x = z4.cx;
    world.player.z = z4.cz + 8;
    world.step(1 / 60, IDLE_INPUT);
    for (const e of world.enemies) e.alive = false;
    for (let i = 0; i < 110; i++) world.step(1 / 60, IDLE_INPUT);
    if (world.phase === 'choosing_upgrade') world.pickUpgrade(0);
    expect(world.chapterClearedThisRun).toBe(true);

    // Step into Red Abyss Portal into D2, then suffer defeat in D2!
    expect(world.descendToNextDepth()).toBe(true);
    expect(world.depthTier).toBe(2);
    world.phase = 'defeat';
    world.player.hp = 0;

    const defeatSettlement = world.getRaidSettlement();
    expect(defeatSettlement.extracted).toBe(false);
    expect(defeatSettlement.clearedChapter).toBe(1);

    const commitRes = session.commitRaidSettlement(runId, defeatSettlement);
    expect(commitRes.committed).toBe(true);

    // Reload from persisted storage -> Safe Box item is kept, Backpack item is lost, AND Chapter 2 is UNLOCKED!
    const reloaded = new AuroraSession({ storage });
    const vm = reloaded.getCampViewModel();
    expect(vm.clearedChapters).toEqual([1]);
    expect(vm.unlockedChapter).toBe(2);
    expect(reloaded.getVault().items.some((it) => it.uid === `r${runId}_safe`)).toBe(true);
    expect(reloaded.getVault().items.some((it) => it.uid === `r${runId}_risk`)).toBe(false);

    // Selecting Chapter 2 now succeeds and spawns Chapter 2 (熔釉双炉 / glaze_toad)!
    expect(reloaded.dispatch({ type: 'select_chapter', chapter: 2 }).ok).toBe(true);
    const r2 = reloaded.dispatch({ type: 'start_raid', seedOffset: 5 }).raidOutcome!;
    expect(r2.world.chapter).toBe(2);
    expect(r2.world.map.glazeFuses.length).toBeGreaterThan(0);
  });

  it('grants double_chest_appraisal extra loot once per run via RewardedAdAdapter and blocks second chest reuse', async () => {
    const storage = new MemoryStorageAdapter();
    let adCompleted = false;
    const adAdapter: RewardedAdAdapter = {
      async showRewardedAd(): Promise<RewardedAdResult> {
        return adCompleted ? { completed: true } : { completed: false, cancelled: true };
      },
    };

    const session = new AuroraSession({ storage, adAdapter });
    const { runId, world } = session.dispatch({ type: 'start_raid', seedOffset: 19 }).raidOutcome!;
    const chests = world.pickups.filter((pk) => pk.kind === 'chest' && pk.zoneId === 0);
    expect(chests.length).toBe(2);
    const c1 = chests[0]!;
    const c2 = chests[1]!;

    // Clear Island 1 and open first chest safely
    for (let w = 0; w < 2; w++) {
      for (const e of world.enemies) e.alive = false;
      for (let i = 0; i < 110; i++) world.step(1 / 60, IDLE_INPUT);
    }
    expect(world.pickUpgrade(0)).toBe(true);
    world.player.x = c1.x;
    world.player.z = c1.z;
    for (let i = 0; i < 80; i++) world.step(1 / 60, IDLE_INPUT);
    expect(c1.alive).toBe(false);
    const countAfterFirstChest = world.player.safeBox.length + world.player.backpack.length;
    expect(countAfterFirstChest).toBe(1);

    // 1. Cancelled ad grants 0 extra items and preserves availability
    expect(session.canOfferRewardedAd('double_chest_appraisal', runId, `chest_${c1.id}`)).toBe(true);
    const cancelRes = await session.requestRewardedAd('double_chest_appraisal', `chest_${c1.id}`);
    expect(cancelRes.granted).toBe(false);
    expect(world.player.safeBox.length + world.player.backpack.length).toBe(countAfterFirstChest);
    expect(session.canOfferRewardedAd('double_chest_appraisal', runId, `chest_${c1.id}`)).toBe(true);

    // 2. Completed ad grants 1 extra item from the same chest pool!
    adCompleted = true;
    world.consumeEvents();
    const grantRes = await session.requestRewardedAd('double_chest_appraisal', `chest_${c1.id}`);
    expect(grantRes.granted).toBe(true);
    expect(world.player.safeBox.length + world.player.backpack.length).toBe(countAfterFirstChest + 1);
    expect(world.consumeEvents().some((ev) => ev.type === 'chest_double_appraised')).toBe(true);

    // 3. Opening a second chest in the SAME run MUST NOT offer or grant double_chest_appraisal again!
    world.player.x = c2.x;
    world.player.z = c2.z;
    for (let i = 0; i < 80; i++) world.step(1 / 60, IDLE_INPUT);
    expect(c2.alive).toBe(false);
    expect(session.canOfferRewardedAd('double_chest_appraisal', runId, `chest_${c2.id}`)).toBe(false);
    const secondChestAttempt = await session.requestRewardedAd('double_chest_appraisal', `chest_${c2.id}`);
    expect(secondChestAttempt.granted).toBe(false);
    expect(secondChestAttempt.reason).toBe('already_consumed');
  });

  it('supports trackedWeaponId across all 6 WEAPON_IDS (+ null clear) with persistence and rejects invalid weapon IDs', () => {
    const storage = new MemoryStorageAdapter();
    const session = new AuroraSession({ storage });

    expect(WEAPON_IDS).toEqual(['pistol', 'shotgun', 'railgun', 'chakram', 'mortar', 'tether']);
    expect(session.getVault().trackedWeaponId).toBeNull();

    for (const weaponId of WEAPON_IDS) {
      const res = session.dispatch({ type: 'set_tracked_weapon', weaponId });
      expect(res.ok).toBe(true);
      expect(session.getVault().trackedWeaponId).toBe(weaponId);

      // Reload from storage to confirm persistence across all 6 weapons
      const reloaded = new AuroraSession({ storage });
      expect(reloaded.getVault().trackedWeaponId).toBe(weaponId);

      // Raid world also inherits trackedWeaponId
      const raid = session.dispatch({ type: 'start_raid', seedOffset: 300 }).raidOutcome!;
      expect(raid.world.trackedWeaponId).toBe(weaponId);
    }

    // Clear tracking
    const clearRes = session.dispatch({ type: 'set_tracked_weapon', weaponId: null });
    expect(clearRes.ok).toBe(true);
    expect(session.getVault().trackedWeaponId).toBeNull();

    // Reject unknown weapon IDs cleanly
    const badRes = session.dispatch({
      type: 'set_tracked_weapon',
      weaponId: 'bfg_9000' as unknown as WeaponId,
    });
    expect(badRes.ok).toBe(false);
    expect(session.getVault().trackedWeaponId).toBeNull();
  });

  it('grants 2 bonus uncommon pistols on very first extraction for immediate 3-to-1 Rare Blue merge (and never on defeat or 2nd extraction)', () => {
    const storage = new MemoryStorageAdapter();
    const session = new AuroraSession({ storage });

    // Starter vault begins with 1 equipped uncommon pistol
    const initialUncommonPistols = session
      .getVault()
      .items.filter((i) => i.category === 'weapon' && i.weaponId === 'pistol' && i.rarity === 'uncommon');
    expect(initialUncommonPistols.length).toBe(1);
    expect(session.getVault().extractions).toBe(0);

    // 1. Defeat when extractions === 0 does NOT grant tutorial bonus items
    const raid1 = session.dispatch({ type: 'start_raid', seedOffset: 1 }).raidOutcome!;
    const defeatSettlement: RaidSettlement = {
      extracted: false,
      keptItems: [],
      lostItems: [],
      keptStardust: 15,
      extractionBonusStardust: 0,
      keptValue: 0,
      lostValue: 0,
    };
    const defeatRes = session.dispatch({
      type: 'commit_raid_settlement',
      runId: raid1.runId,
      settlement: defeatSettlement,
    });
    expect(defeatRes.ok).toBe(true);
    expect(defeatRes.settlementOutcome!.tutorialBonusItems.length).toBe(0);
    expect(session.getVault().extractions).toBe(0);

    // 2. Very first successful extraction grants 2 bonus uncommon pistols -> 1 + 2 = 3 ready for merge!
    const raid2 = session.dispatch({ type: 'start_raid', seedOffset: 2 }).raidOutcome!;
    const firstExtractSettlement: RaidSettlement = {
      extracted: true,
      keptItems: [],
      lostItems: [],
      keptStardust: 120,
      extractionBonusStardust: 35,
      keptValue: 0,
      lostValue: 0,
    };
    const firstRes = session.dispatch({
      type: 'commit_raid_settlement',
      runId: raid2.runId,
      settlement: firstExtractSettlement,
    });
    expect(firstRes.ok).toBe(true);
    expect(firstRes.settlementOutcome!.tutorialBonusItems.length).toBe(2);
    expect(
      firstRes.settlementOutcome!.tutorialBonusItems.every(
        (i) => i.category === 'weapon' && i.weaponId === 'pistol' && i.rarity === 'uncommon',
      ),
    ).toBe(true);
    expect(session.getVault().extractions).toBe(1);

    const readyPistols = session
      .getVault()
      .items.filter((i) => i.category === 'weapon' && i.weaponId === 'pistol' && i.rarity === 'uncommon');
    expect(readyPistols.length).toBe(3);
    expect(countMergeableGroups(session.getVault())).toBe(1);

    // Execute the immediate 3-to-1 merge into a Rare Blue pistol!
    const mergeRes = session.dispatch({ type: 'merge_all' });
    expect(mergeRes.ok).toBe(true);
    expect(mergeRes.mergeOutcome!.mergedCount).toBe(1);
    expect(mergeRes.mergeOutcome!.topCreated?.rarity).toBe('rare');
    expect(mergeRes.mergeOutcome!.topCreated?.weaponId).toBe('pistol');
    expect(session.getVault().equippedPrimaryUid).toBe(mergeRes.mergeOutcome!.topCreated?.uid);

    // 3. Second extraction does NOT repeat the one-time tutorial merge bonus
    const raid3 = session.dispatch({ type: 'start_raid', seedOffset: 3 }).raidOutcome!;
    const secondRes = session.dispatch({
      type: 'commit_raid_settlement',
      runId: raid3.runId,
      settlement: firstExtractSettlement,
    });
    expect(secondRes.ok).toBe(true);
    expect(secondRes.settlementOutcome!.tutorialBonusItems.length).toBe(0);
    expect(session.getVault().extractions).toBe(2);
  });

  it('progresses cleanly through all 20 BOUNTY_CHAIN steps with pre-achieved milestone auto-unlock, 15/15 Codex retention, and strict bounty save validation', () => {
    const storage = new MemoryStorageAdapter();
    const session = new AuroraSession({ storage });

    expect(BOUNTY_CHAIN.length).toBe(20);
    expect(session.getCampViewModel().codexTotalCount).toBe(15);
    expect(session.getCampViewModel().bounty.stepNumber).toBe(1);
    expect(session.getCampViewModel().bounty.canClaim).toBe(false);
    expect(session.dispatch({ type: 'claim_bounty' }).ok).toBe(false);

    // Pre-achieve every milestone across the 20-step chain BEFORE claiming Step 1 (zero soft-lock test!)
    session.dispatch({ type: 'set_tracked_weapon', weaponId: 'mortar' });
    const all15Relics = VALUABLE_IDS.map((vk, idx) =>
      makeValuableGear(vk, idx % 3 === 0 ? 'rare' : 'epic', `r1_val_${idx}`),
    );
    // Add 3x3 = 9 epic weapons across 3 distinct weapons so merge_all creates 3 Legendary weapons!
    const epicTrioItems = [
      makeWeaponGear('pistol', 'epic', 'r1_ep_1'),
      makeWeaponGear('pistol', 'epic', 'r1_ep_2'),
      makeWeaponGear('pistol', 'epic', 'r1_ep_3'),
      makeWeaponGear('railgun', 'epic', 'r1_er_1'),
      makeWeaponGear('railgun', 'epic', 'r1_er_2'),
      makeWeaponGear('railgun', 'epic', 'r1_er_3'),
      makeWeaponGear('chakram', 'epic', 'r1_ec_1'),
      makeWeaponGear('chakram', 'epic', 'r1_ec_2'),
      makeWeaponGear('chakram', 'epic', 'r1_ec_3'),
    ];

    for (let ch = 1; ch <= 5; ch++) {
      const { runId } = session.dispatch({ type: 'start_raid', seedOffset: ch }).raidOutcome!;
      session.commitRaidSettlement(runId, {
        extracted: true,
        keptItems: ch === 1 ? [...all15Relics, ...epicTrioItems] : [],
        lostItems: [],
        keptStardust: 2400,
        extractionBonusStardust: 120,
        keptValue: 900,
        lostValue: 0,
        clearedChapter: ch as 1 | 2 | 3 | 4 | 5,
        kills: 18,
        abyssKills: 4,
        parries: 3,
        sideVaultOpened: true,
        synergiesAwakened: 1,
        maxDepthTier: 2,
        difficulty: 'hardcore',
      });
    }

    // Merge 3 Legendary weapons, sell all 15 antiques, max SafeBox (3/3) and Workshop (>=14 levels)
    expect(session.dispatch({ type: 'merge_all' }).ok).toBe(true);
    const sellRes = session.dispatch({ type: 'sell_all_valuables' });
    expect(sellRes.ok).toBe(true);
    expect(sellRes.sellOutcome!.soldCount).toBe(15);

    // Selling all 15 antiques MUST preserve 15/15 Codex & Camp 3D Pedestals!
    expect(session.getCampViewModel().codexUnlockedCount).toBe(15);
    expect(session.getCampViewModel().discoveredValuables.length).toBe(15);

    while (session.getCampViewModel().canUpgradeSafeBox) {
      expect(session.dispatch({ type: 'upgrade_safebox' }).ok).toBe(true);
    }
    for (const key of ['hpLevel', 'attackLevel', 'dashLevel', 'reviveLevel', 'fortuneLevel'] as const) {
      while (session.dispatch({ type: 'upgrade_workshop', key }).ok) {
        // upgrade until maxed
      }
    }

    // Claim all 20 bounties sequentially without a single soft-lock!
    let totalClaimedStardust = 0;
    let grantedGearCount = 0;
    for (let step = 1; step <= 20; step++) {
      const bView = session.getCampViewModel().bounty;
      expect(bView.stepNumber).toBe(step);
      expect(bView.canClaim).toBe(true);
      expect(bView.allCompleted).toBe(false);

      const claimRes = session.dispatch({ type: 'claim_bounty' });
      expect(claimRes.ok).toBe(true);
      expect(claimRes.bountyOutcome!.claimedStepNumber).toBe(step);
      totalClaimedStardust += claimRes.bountyOutcome!.stardustEarned;
      if (claimRes.bountyOutcome!.grantedItem) {
        grantedGearCount += 1;
        if (claimRes.bountyOutcome!.grantedItem.category === 'weapon') {
          expect(claimRes.bountyOutcome!.grantedItem.weaponId).toBe('mortar');
        }
      }
    }
    expect(totalClaimedStardust).toBeGreaterThan(2500);
    expect(grantedGearCount).toBeGreaterThanOrEqual(12);

    const finalBounty = session.getCampViewModel().bounty;
    expect(finalBounty.allCompleted).toBe(true);
    expect(finalBounty.canClaim).toBe(false);
    expect(session.dispatch({ type: 'claim_bounty' }).ok).toBe(false);

    // Reload from storage and verify 20/20 bounty completion & 15/15 codex persist
    const reloaded = new AuroraSession({ storage });
    expect(reloaded.getCampViewModel().bounty.allCompleted).toBe(true);
    expect(reloaded.getCampViewModel().codexUnlockedCount).toBe(15);

    // Corrupt bountyStep (> 20) triggers strict readOnlyProtected lock
    const badBountyJson = JSON.parse(storage.peekRaw(VAULT_STORAGE_KEY)!) as Record<string, unknown>;
    badBountyJson.bountyStep = 99;
    const badStorage = new MemoryStorageAdapter({
      [VAULT_STORAGE_KEY]: JSON.stringify(badBountyJson),
    });
    const protectedSession = new AuroraSession({ storage: badStorage });
    expect(protectedSession.readOnlyProtected).toBe(true);
  });

  it('supports explicit primary, secondary, and core slot equip/swap without losing the other slot', () => {
    const storage = new MemoryStorageAdapter();
    const session = new AuroraSession({ storage });
    const starterPrimaryUid = session.getVault().equippedPrimaryUid!;
    const starterSecondaryUid = session.getVault().equippedSecondaryUid!;
    const starterCoreUid = session.getVault().equippedCoreUid!;

    const { runId } = session.dispatch({ type: 'start_raid', seedOffset: 101 }).raidOutcome!;
    const railgun = makeWeaponGear('railgun', 'rare', `r${runId}_rail`);
    const mortar = makeWeaponGear('mortar', 'epic', `r${runId}_mortar`);
    const thruster = makeCoreGear('thruster', 'rare', `r${runId}_thrust`);
    session.commitRaidSettlement(runId, {
      extracted: true,
      keptItems: [railgun, mortar, thruster],
      lostItems: [],
      keptStardust: 50,
      extractionBonusStardust: 20,
      keptValue: railgun.value + mortar.value + thruster.value,
      lostValue: 0,
    });

    // Equipping an unequipped weapon to primary preserves the existing secondary slot
    const eqPrimary = session.dispatch({ type: 'equip_item', uid: railgun.uid, slot: 'primary' });
    expect(eqPrimary.ok).toBe(true);
    expect(eqPrimary.persisted).toBe(true);
    expect(session.getVault().equippedPrimaryUid).toBe(railgun.uid);
    expect(session.getVault().equippedSecondaryUid).toBe(starterSecondaryUid);

    // Re-equipping current primary is a no-op with persisted: false
    const eqPrimarySame = session.dispatch({ type: 'equip_item', uid: railgun.uid, slot: 'primary' });
    expect(eqPrimarySame.ok).toBe(true);
    expect(eqPrimarySame.persisted).toBe(false);

    // Equipping an unequipped weapon to secondary preserves the existing primary slot
    const eqSecondary = session.dispatch({ type: 'equip_item', uid: mortar.uid, slot: 'secondary' });
    expect(eqSecondary.ok).toBe(true);
    expect(eqSecondary.persisted).toBe(true);
    expect(session.getVault().equippedPrimaryUid).toBe(railgun.uid);
    expect(session.getVault().equippedSecondaryUid).toBe(mortar.uid);

    // Promoting secondary to primary swaps primary and secondary cleanly
    const swapToPrimary = session.dispatch({ type: 'equip_item', uid: mortar.uid, slot: 'primary' });
    expect(swapToPrimary.ok).toBe(true);
    expect(swapToPrimary.persisted).toBe(true);
    expect(session.getVault().equippedPrimaryUid).toBe(mortar.uid);
    expect(session.getVault().equippedSecondaryUid).toBe(railgun.uid);

    // Demoting primary to secondary swaps primary and secondary cleanly
    const swapToSecondary = session.dispatch({ type: 'equip_item', uid: mortar.uid, slot: 'secondary' });
    expect(swapToSecondary.ok).toBe(true);
    expect(session.getVault().equippedPrimaryUid).toBe(railgun.uid);
    expect(session.getVault().equippedSecondaryUid).toBe(mortar.uid);

    // Explicit core equip replaces core and never toggle-unequips on repeat click
    const eqCore = session.dispatch({ type: 'equip_item', uid: thruster.uid, slot: 'core' });
    expect(eqCore.ok).toBe(true);
    expect(eqCore.persisted).toBe(true);
    expect(session.getVault().equippedCoreUid).toBe(thruster.uid);
    expect(session.getVault().equippedCoreUid).not.toBe(starterCoreUid);

    const eqCoreAgain = session.dispatch({ type: 'equip_item', uid: thruster.uid, slot: 'core' });
    expect(eqCoreAgain.ok).toBe(true);
    expect(eqCoreAgain.persisted).toBe(false);
    expect(session.getVault().equippedCoreUid).toBe(thruster.uid);

    // Cross-category slot mismatch is rejected
    expect(session.dispatch({ type: 'equip_item', uid: starterPrimaryUid, slot: 'core' }).ok).toBe(false);
    expect(session.dispatch({ type: 'equip_item', uid: thruster.uid, slot: 'primary' }).ok).toBe(false);
  });
});
