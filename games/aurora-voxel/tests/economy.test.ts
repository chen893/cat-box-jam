import { describe, expect, it } from 'vitest';
import {
  CHAPTER_IDS,
  DIFFICULTY_INFO,
   SeededRng,
  VALUABLE_IDS,
  WEAPON_IDS,
  getChapterInfo,
  getChapterValuableKind,
  makeValuableGear,
  rebalanceSafeBox,
  rollLootItem,
  type ChapterId,
  type DifficultyId,
  type GearItem,
  type RouteBiasKind,
  type WeaponId,
} from '@aurora-voxel/core';
import { AuroraSession, MemoryStorageAdapter, META_ITEMS } from '@aurora-voxel/session';

function pickNextWeaponToGraduate(session: AuroraSession): WeaponId | null {
  const items = session.getVault().items;
  let bestCandidate: WeaponId | null = null;
  let bestScore = -1;

  for (let i = 0; i < WEAPON_IDS.length; i++) {
    const wid = WEAPON_IDS[i]!;
    let hasLegendary = false;
    let epicEqScore = 0;
    for (let j = 0; j < items.length; j++) {
      const it = items[j]!;
      if (it.category !== 'weapon' || it.weaponId !== wid) continue;
      if (it.rarity === 'legendary') {
        hasLegendary = true;
        break;
      }
      if (it.rarity === 'epic') epicEqScore += 27;
      else if (it.rarity === 'rare') epicEqScore += 9;
      else if (it.rarity === 'uncommon') epicEqScore += 3;
      else epicEqScore += 1;
    }
    if (!hasLegendary && epicEqScore > bestScore) {
      bestScore = epicEqScore;
      bestCandidate = wid;
    }
  }
  return bestCandidate;
}

function countLegendaryWeapons(session: AuroraSession): number {
  const seen = new Set<WeaponId>();
  for (const it of session.getVault().items) {
    if (it.category === 'weapon' && it.rarity === 'legendary' && it.weaponId) {
      seen.add(it.weaponId);
    }
  }
  return seen.size;
}

function isAccountFullyGraduated(session: AuroraSession): boolean {
  const vm = session.getCampViewModel();
  const allWorkshopMaxed = vm.workshopItems.every((w) => w.maxed);
  return (
    countLegendaryWeapons(session) === WEAPON_IDS.length &&
    vm.codexUnlockedCount === VALUABLE_IDS.length &&
    vm.safeBoxSlots === vm.safeBoxMaxSlots &&
    allWorkshopMaxed &&
    vm.bounty.allCompleted
  );
}

describe('Aurora Voxel 3~4.5h Economy Graduation Monte Carlo Simulation', () => {
  it('graduates full accounts (6 Gold Weapons + 15/15 Antiques + Max Workshop/SafeBox + 20/20 Bounties) with median 27~32 runs and 0% direct Legendary drops', () => {
    const SEED_COUNT = 60;
    const MAX_RUNS_CAP = 85;
    const graduationRuns: number[] = [];
    let totalDirectDropsChecked = 0;
    let directLegendaryDrops = 0;

    for (let seedIdx = 1; seedIdx <= SEED_COUNT; seedIdx++) {
      const storage = new MemoryStorageAdapter();
      const session = new AuroraSession({ storage });
      const stratRng = new SeededRng((20261201 + Math.imul(seedIdx, 7919)) >>> 0);

      let runsPlayed = 0;
      while (!isAccountFullyGraduated(session) && runsPlayed < MAX_RUNS_CAP) {
        runsPlayed += 1;
        const vmBefore = session.getCampViewModel();
        const discovered = new Set(vmBefore.discoveredValuables);

        // 1. Rotate targeted weapon tracker across the 6 weapons until all 6 reach Legendary
        const targetWeapon = pickNextWeaponToGraduate(session);
        session.dispatch({ type: 'set_tracked_weapon', weaponId: targetWeapon });

        // 2. Choose chapter: unlock Chapters 1..5 first, then hunt missing chapter antiques, else farm Ch 5
        let chosenChapter: ChapterId = 1;
        const maxUnlocked = vmBefore.unlockedChapter as ChapterId;
        if (vmBefore.clearedChapters.indexOf(maxUnlocked) < 0) {
          chosenChapter = maxUnlocked;
        } else {
          let missingAntiqueCh: ChapterId | null = null;
          for (const ch of CHAPTER_IDS) {
            if (ch > maxUnlocked) break;
            const sv = getChapterValuableKind(ch, 'side_vault');
            const bs = getChapterValuableKind(ch, 'boss');
            const dp = getChapterValuableKind(ch, 'depth');
            if (!discovered.has(sv) || !discovered.has(bs) || !discovered.has(dp)) {
              missingAntiqueCh = ch;
              break;
            }
          }
          chosenChapter = missingAntiqueCh ?? maxUnlocked;
        }
        session.dispatch({ type: 'select_chapter', chapter: chosenChapter });

        // 3. Match real Camp 5-Chapter Star-Realm progression (Chapters 1..5 carry the 1.0x..2.35x scaling!)
        const chPower = getChapterInfo(chosenChapter).recommendedPower;
        const diff: DifficultyId = 'standard';
        session.dispatch({ type: 'select_difficulty', difficulty: diff });

        // 4. Launch deterministic raid via AuroraSession -> AuroraWorld
        const raidOut = session.dispatch({
          type: 'start_raid',
          seedOffset: seedIdx * 10007 + runsPlayed * 97,
        }).raidOutcome!;
        const { runId, world } = raidOut;
        const runRng = new SeededRng((raidOut.seed ^ 0x5bd1e995) >>> 0);

        const needSvRelic = !discovered.has(getChapterValuableKind(chosenChapter, 'side_vault'));
        const needDepthRelic = !discovered.has(getChapterValuableKind(chosenChapter, 'depth'));
        const routeChoice: RouteBiasKind =
          needSvRelic && stratRng.next() < 0.7 ? 'treasure' : stratRng.next() < 0.72 ? 'weapon' : 'treasure';

        let dropCounter = 0;
        const nextUid = (): string => {
          dropCounter += 1;
          return `r${runId}_sim_${dropCounter}`;
        };
        const recordAndCollect = (item: GearItem): void => {
          totalDirectDropsChecked += 1;
          if (item.rarity === 'legendary') {
            directLegendaryDrops += 1;
          }
          const combined = [...world.player.safeBox, ...world.player.backpack, item];
          combined.sort((a, b) => b.value - a.value);
          const capped = combined.slice(0, world.player.safeBoxSlots + world.player.backpackMaxSlots);
          const reb = rebalanceSafeBox(capped, [], world.player.safeBoxSlots);
          world.player.safeBox = reb.safeBox;
          world.player.backpack = reb.backpack;
        };

        const rewardMult =
          DIFFICULTY_INFO[diff].rewardMult *
          getChapterInfo(chosenChapter).rewardMult *
          (1 + (session.getVault().meta.fortuneLevel ?? 0) * 0.1);

        // Occasional Red Portal Depth 2 dive (~29% when hunting depth relic & strong enough, ~13% otherwise)
        const planDiveD2 =
          (needDepthRelic && vmBefore.powerScore >= chPower + 32 && stratRng.next() < 0.29) ||
          (!needDepthRelic && vmBefore.powerScore >= chPower + 138 && stratRng.next() < 0.13);

        let survived = true;
        const maxDepthToRun = planDiveD2 ? 2 : 1;

        for (let depth = 1; depth <= maxDepthToRun; depth++) {
          world.depthTier = depth;

          // Realistic Stage 2/3 holdout extraction (~24% early/mid runs when preserving loot)
          const stopAtStage =
            depth === 1 && (vmBefore.powerScore < chPower + 45 ? stratRng.next() < 0.28 : stratRng.next() < 0.14)
              ? 3
              : 4;
          world.stageIndex = stopAtStage;

          // Player opens ~2 chests across Islands 1..3 + collects ~1.5 mob/elite floor drops
          for (let stage = 1; stage <= 3; stage++) {
            if (stage === 2 || stratRng.next() < 0.65) {
              const crateBias: RouteBiasKind | null = stage >= 2 ? routeChoice : null;
              const crateDrop = rollLootItem(runRng, stage, 'crate', diff, {
                uid: nextUid(),
                trackedWeaponId: world.trackedWeaponId,
                chapter: chosenChapter,
                depthTier: depth,
                routeBias: crateBias,
              });
              recordAndCollect(crateDrop);
            }

            if (runRng.next() < (depth >= 2 ? 0.55 : 0.42)) {
              const crateBias: RouteBiasKind | null = stage >= 2 ? routeChoice : null;
              const mobDrop = rollLootItem(runRng, stage, 'enemy', diff, {
                uid: nextUid(),
                trackedWeaponId: world.trackedWeaponId,
                chapter: chosenChapter,
                depthTier: depth,
                isElite: stage >= 2 && runRng.next() < 0.35,
                routeBias: crateBias,
              });
              recordAndCollect(mobDrop);
            }
          }

          // Outer-Flank Side Vault Grand Chest (~36% timed 25s seal break rate)
          if (stratRng.next() < (needSvRelic ? 0.44 : 0.28)) {
            world.sideVaultOpenedThisRun = true;
            const svDrop = rollLootItem(runRng, 2, 'crate', diff, {
              uid: nextUid(),
              trackedWeaponId: world.trackedWeaponId,
              chapter: chosenChapter,
              depthTier: depth,
              isElite: true,
              routeBias: 'side_vault',
            });
            recordAndCollect(svDrop);
          }

          world.player.kills += stopAtStage === 3 ? 18 : 24;
          world.player.abyssKills += 4;
          world.player.parries += 2;
          if (depth === 1 && stopAtStage === 4 && stratRng.next() < 0.45) {
            world.player.activeSynergies = ['syn_cliff_plow'];
          }
          world.player.stardust += Math.round(
            (stopAtStage === 3 ? 75 : depth >= 2 ? 125 : 105) * rewardMult,
          );

          if (stopAtStage === 3) {
            break;
          }

          // Realistic Boss / D2 attrition check
          const powerRatio = vmBefore.powerScore / Math.max(1, chPower * (depth >= 2 ? 1.25 : 1.04));
          const winProb = Math.min(0.86, Math.max(0.52, 0.68 + (powerRatio - 1) * 0.3));
          if (runRng.next() > winProb) {
            survived = false;
            break;
          }

          // Stage 4 Boss defeated!
          world.chapterClearedThisRun = true;
          const bossDropCount = depth >= 2 ? 3 : 2;
          let droppedSigRelic = false;
          for (let b = 0; b < bossDropCount; b++) {
            let bossLoot: GearItem;
            if (b === bossDropCount - 1 && !droppedSigRelic && runRng.next() < 0.42) {
              const sigKind = getChapterValuableKind(
                chosenChapter,
                depth >= 2 ? 'depth' : 'boss',
              );
              bossLoot = makeValuableGear(sigKind, 'epic', nextUid());
            } else {
              bossLoot = rollLootItem(runRng, 4, 'boss', diff, {
                uid: nextUid(),
                trackedWeaponId: world.trackedWeaponId,
                chapter: chosenChapter,
                depthTier: depth,
                isElite: true,
              });
            }
            if (bossLoot.category === 'valuable') droppedSigRelic = true;
            recordAndCollect(bossLoot);
          }
        }

        world.phase = survived ? 'extracted' : 'defeat';
        const settlement = world.getRaidSettlement();
        const commitRes = session.dispatch({
          type: 'commit_raid_settlement',
          runId,
          settlement,
        });
        expect(commitRes.ok).toBe(true);

        // 5. Camp Post-Raid Management: Sell Antiques -> Merge -> Claim Bounties -> Upgrade Workshop/SafeBox -> Supply Crates
        session.dispatch({ type: 'sell_all_valuables' });
        session.dispatch({ type: 'merge_all' });
        session.dispatch({ type: 'equip_best' });

        // Iteratively claim bounties, upgrade Workshop/SafeBox, buy crates, and merge
        for (let pass = 0; pass < 6; pass++) {
          while (session.getCampViewModel().bounty.canClaim) {
            session.dispatch({ type: 'claim_bounty' });
          }
          session.dispatch({ type: 'merge_all' });

          // Upgrade SafeBox early (1->2->3)
          if (session.getCampViewModel().canUpgradeSafeBox) {
            session.dispatch({ type: 'upgrade_safebox' });
          }

          // Upgrade Workshop tracks (prioritizing fortune -> attack -> hp -> dash -> revive)
          const priorityKeys = [
            'fortuneLevel',
            'attackLevel',
            'hpLevel',
            'dashLevel',
            'reviveLevel',
          ] as const;
          for (const key of priorityKeys) {
            const def = META_ITEMS.find((m) => m.key === key)!;
            while ((session.getVault().meta[key] ?? 0) < def.maxLevel) {
              const r = session.dispatch({ type: 'upgrade_workshop', key });
              if (!r.ok) break;
            }
          }

          // Once Workshop & SafeBox are maxed (or when surplus stardust >= 650), spend Stardust on Supply Crates for 3-to-1 forging!
          const curVm = session.getCampViewModel();
          const allMaxed =
            curVm.safeBoxSlots === curVm.safeBoxMaxSlots &&
            curVm.workshopItems.every((w) => w.maxed);
          while (
            countLegendaryWeapons(session) < WEAPON_IDS.length &&
            session.getCampViewModel().canBuySupplyCrate &&
            (allMaxed || session.getVault().stardustBank >= 650)
          ) {
            const nextTarget = pickNextWeaponToGraduate(session);
            session.dispatch({ type: 'set_tracked_weapon', weaponId: nextTarget });
            if (!session.dispatch({ type: 'buy_supply_crate' }).ok) break;
            session.dispatch({ type: 'merge_all' });
          }

          session.dispatch({ type: 'equip_best' });
          if (!session.getCampViewModel().bounty.canClaim) break;
        }
      }

      expect(isAccountFullyGraduated(session)).toBe(true);
      graduationRuns.push(runsPlayed);
    }

    graduationRuns.sort((a, b) => a - b);
    const minRuns = graduationRuns[0]!;
    const p25Runs = graduationRuns[Math.floor(SEED_COUNT * 0.25)]!;
    const medianRuns =
      (graduationRuns[Math.floor((SEED_COUNT - 1) / 2)]! +
        graduationRuns[Math.ceil((SEED_COUNT - 1) / 2)]!) /
      2;
    const p75Runs = graduationRuns[Math.floor(SEED_COUNT * 0.75)]!;
    const maxRuns = graduationRuns[SEED_COUNT - 1]!;

    console.info(
      `[Economy Sim · ${SEED_COUNT} seeds] min=${minRuns}, p25=${p25Runs}, median=${medianRuns}, p75=${p75Runs}, max=${maxRuns}, checkedDrops=${totalDirectDropsChecked}`,
    );

    // 1. HARD GUARDRAIL: 0% direct Legendary drops across all simulated runs
    expect(totalDirectDropsChecked).toBeGreaterThan(5000);
    expect(directLegendaryDrops).toBe(0);

    // 2. GOLDEN GRADUATION CURVE: Median runs to full graduation inside 27 ~ 32 runs (within 24 ~ 35 window)
    expect(medianRuns).toBeGreaterThanOrEqual(24);
    expect(medianRuns).toBeLessThanOrEqual(35);
    expect(medianRuns).toBeGreaterThanOrEqual(27);
    expect(medianRuns).toBeLessThanOrEqual(32);
  }, 15000);
});
