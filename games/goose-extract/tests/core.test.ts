import { describe, expect, it } from 'vitest';
import {
  ALL_ITEM_IDS,
  ARMOR_SPECS,
  DEFAULT_COSMETIC,
  GooseWorld,
  ITEM_DEFS,
  PRIMARY_GOAL_DEF,
  WEAPON_MOD_SPECS,
  WEAPON_SPECS,
  castAimRay,
  computeVisibilityPolygon,
  createBusAlleyMap,
  createDesertDepotMap,
  createFreightYardMap,
  createHideoutYardMap,
  createSnowOutpostMap,
  hasLineOfSight,
  raycastBullet,
  type MapDef,
  type ObstacleBox,
  type PlayerInput,
  type RaidMapId,
  type SimEvent,
} from '../packages/core/src/index.ts';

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
};

const DT = 1 / 60;

function makeInput(overrides: Partial<PlayerInput> = {}): PlayerInput {
  return { ...IDLE_INPUT, ...overrides };
}

/** Steers the player along straight waypoints using real movement inputs (no teleporting). */
function steerPlayerTo(
  world: GooseWorld,
  waypoints: readonly { x: number; z: number }[],
  maxSteps = 1800,
  extra?: (stepIdx: number) => Partial<PlayerInput>,
): SimEvent[] {
  const allEvents: SimEvent[] = [];
  let wpIdx = 0;
  for (let i = 0; i < maxSteps && wpIdx < waypoints.length; i++) {
    const snap = world.getSnapshot();
    if (snap.phase !== 'playing') break;
    const wp = waypoints[wpIdx]!;
    const dx = wp.x - snap.player.x;
    const dz = wp.z - snap.player.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.45) {
      wpIdx++;
      continue;
    }
    const base = makeInput({
      moveX: dx / dist,
      moveZ: dz / dist,
      aimX: wp.x,
      aimZ: wp.z,
      ...(extra ? extra(i) : {}),
    });
    const evs = world.step(DT, base);
    allEvents.push(...evs);
  }
  return allEvents;
}

describe('Goose Extract Core Simulation', () => {
  it('verifies map geometry, surfaces, guaranteed gold safe, and strict copy budgets', () => {
    for (const seed of [1, 42, 20260418, 99999]) {
      const map = createBusAlleyMap(seed);
      expect(map.width).toBe(72);
      expect(map.depth).toBe(54);
      expect(map.tileSize).toBe(1.5);
      expect(map.containers.length).toBeGreaterThanOrEqual(11);
      expect(map.doors.length).toBeGreaterThanOrEqual(2);
      expect(map.roofZones.length).toBeGreaterThanOrEqual(2);

      // Surfaces cover all 4 ground types (including both indoor buildings)
      expect(map.getSurfaceAt(-21.5, -14.5)).toBe('grass');
      expect(map.getSurfaceAt(-2.0, 2.0)).toBe('asphalt');
      expect(map.getSurfaceAt(-7.5, -17.2)).toBe('dirt');
      expect(map.getSurfaceAt(17.5, -13.0)).toBe('indoor');
      expect(map.getSurfaceAt(-0.5, 21.0)).toBe('indoor');

      // Guardhouse safe must always contain a gold treasure (gold_egg or gpu_card)
      const safe = map.containers.find((c) => c.id === 'safe_office');
      expect(safe).toBeDefined();
      const hasGold = safe!.slots.some((s) => s.itemId === 'gold_egg' || s.itemId === 'gpu_card');
      expect(hasGold).toBe(true);

      // Copy budget: every container label <= 4 CJK chars
      for (const container of map.containers) {
        expect(container.label.length).toBeGreaterThan(0);
        expect(container.label.length).toBeLessThanOrEqual(4);
      }
    }

    // Copy budget: every item name <= 4 CJK chars
    for (const id of ALL_ITEM_IDS) {
      const def = ITEM_DEFS[id];
      expect(def.name.length).toBeGreaterThan(0);
      expect(def.name.length).toBeLessThanOrEqual(4);
    }

    // Copy budget: interact labels <= 2 CJK chars
    const world = new GooseWorld(7, 'bus_alley', { carriedKeys: ['office_key'] });
    steerPlayerTo(world, [
      { x: -15.5, z: -17.2 },
      { x: -8.2, z: -17.2 },
    ]);
    const cratePrompt = world.getSnapshot().interactPrompt;
    expect(cratePrompt).not.toBeNull();
    expect(cratePrompt!.actionLabel.length).toBeLessThanOrEqual(2);

    steerPlayerTo(world, [
      { x: 11.8, z: -17.2 },
      { x: 11.8, z: -12.9 },
    ]);
    const lockedDoorPrompt = world.getSnapshot().interactPrompt;
    expect(lockedDoorPrompt).not.toBeNull();
    expect(lockedDoorPrompt!.kind).toBe('door');
    expect(lockedDoorPrompt!.actionLabel).toBe('开锁');
    expect(lockedDoorPrompt!.lockedKeyId).toBe('office_key');
    expect(lockedDoorPrompt!.actionLabel.length).toBeLessThanOrEqual(2);

    world.toggleDoor('door_office');
    const openDoorPrompt = world.getSnapshot().interactPrompt;
    expect(openDoorPrompt).not.toBeNull();
    expect(openDoorPrompt!.actionLabel).toBe('关门');
    expect(openDoorPrompt!.actionLabel.length).toBeLessThanOrEqual(2);
  });

  it('causal door occlusion test: closed door blocks LOS & bullets, open door allows both along the same line', () => {
    const seed = 1024;
    const worldClosed = new GooseWorld(seed, 'bus_alley', { carriedKeys: ['office_key'] });
    const worldOpen = new GooseWorld(seed, 'bus_alley', { carriedKeys: ['office_key'] });

    // Move both players to stand right outside the NE brick guardhouse iron door (x=13.3, z=-12.9)
    const approachPath = [
      { x: -16.0, z: -17.4 },
      { x: 11.6, z: -17.4 },
      { x: 11.6, z: -12.9 },
    ];
    steerPlayerTo(worldClosed, approachPath);
    steerPlayerTo(worldOpen, approachPath);

    // Unlock & open door ONLY in worldOpen
    const doorEvents = worldOpen.toggleDoor('door_office');
    expect(doorEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'door_unlocked', doorId: 'door_office', keyId: 'office_key' }),
        expect.objectContaining({ type: 'door_toggled', doorId: 'door_office', open: true }),
      ]),
    );

    const snapClosed = worldClosed.getSnapshot();
    const snapOpen = worldOpen.getSnapshot();

    // 1. Direct LOS check along identical segment through doorway
    expect(
      hasLineOfSight(11.6, -12.9, 18.5, -12.9, worldClosed.map.obstacles, snapClosed.doors),
    ).toBe(false);
    expect(
      hasLineOfSight(11.6, -12.9, 18.5, -12.9, worldOpen.map.obstacles, snapOpen.doors),
    ).toBe(true);

    // 2. Direct bullet raycast check along identical segment
    const rayClosed = raycastBullet(
      11.6,
      -12.9,
      20.5,
      -12.9,
      worldClosed.map.obstacles,
      snapClosed.doors,
    );
    expect(rayClosed.hit).toBe(true);
    expect(rayClosed.material).toBe('metal');
    expect(rayClosed.x).toBeLessThanOrEqual(13.35);

    const rayOpen = raycastBullet(
      11.6,
      -12.9,
      20.5,
      -12.9,
      worldOpen.map.obstacles,
      snapOpen.doors,
    );
    expect(rayOpen.hit).toBe(false);

    // 3. Visibility polygon must extend deeper east through the open doorway than when closed
    const visClosed = computeVisibilityPolygon(
      11.6,
      -12.9,
      0,
      16.5,
      Math.PI / 3,
      2.8,
      worldClosed.map.obstacles,
      snapClosed.doors,
    );
    const visOpen = computeVisibilityPolygon(
      11.6,
      -12.9,
      0,
      16.5,
      Math.PI / 3,
      2.8,
      worldOpen.map.obstacles,
      snapOpen.doors,
    );
    const maxEastClosed = Math.max(
      ...visClosed.vertices
        .filter((v) => Math.abs(v.z - -12.9) < 0.6)
        .map((v) => v.x),
    );
    const maxEastOpen = Math.max(
      ...visOpen.vertices
        .filter((v) => Math.abs(v.z - -12.9) < 0.6)
        .map((v) => v.x),
    );
    expect(maxEastClosed).toBeLessThanOrEqual(13.35);
    expect(maxEastOpen).toBeGreaterThan(20.0);

    // 4. Actual shot fired inside simulation: closed door stops bullet at x <= 13.35 (metal),
    //    open door lets bullet pass cleanly into the room to hit the far brick east wall (x >= 21.0)
    const fireClosedEvents: SimEvent[] = [];
    const fireOpenEvents: SimEvent[] = [];
    for (let i = 0; i < 30; i++) {
      const inp = makeInput({
        aimX: 22.0,
        aimZ: -12.9,
        firing: i === 0,
      });
      fireClosedEvents.push(...worldClosed.step(DT, inp));
      fireOpenEvents.push(...worldOpen.step(DT, inp));
    }

    const wallHitClosed = fireClosedEvents.find((e) => e.type === 'hit_wall' && e.isPlayer);
    const wallHitOpen = fireOpenEvents.find((e) => e.type === 'hit_wall' && e.isPlayer);
    expect(wallHitClosed).toBeDefined();
    expect(wallHitOpen).toBeDefined();
    if (wallHitClosed?.type === 'hit_wall' && wallHitOpen?.type === 'hit_wall') {
      expect(wallHitClosed.material).toBe('metal');
      expect(wallHitClosed.x).toBeLessThanOrEqual(13.35);

      expect(wallHitOpen.material).toBe('brick');
      expect(wallHitOpen.x).toBeGreaterThan(21.0);
    }

    // 5. Walking into open guardhouse triggers roof zone fade & indoor surface
    steerPlayerTo(worldOpen, [{ x: 16.5, z: -12.9 }]);
    const insideSnap = worldOpen.getSnapshot();
    expect(insideSnap.player.x).toBeGreaterThan(15.0);
    expect(insideSnap.player.insideRoofZoneId).toBe('roof_office');
    expect(insideSnap.player.surface).toBe('indoor');
  });

  it('zero bullet penetration through solid walls and strict hit_wall vs hit_enemy separation', () => {
    const world = new GooseWorld(555);
    // Player spawns at (-21.5, -14.5), solid wall nw_ruin_east sits at x in [-14.55, -13.45], z in [-15.3, -9.9]
    const collected: SimEvent[] = [];
    for (let i = 0; i < 45; i++) {
      collected.push(
        ...world.step(
          DT,
          makeInput({
            aimX: -5.0,
            aimZ: -14.0,
            firing: i < 12,
          }),
        ),
      );
    }

    const wallHits = collected.filter((e) => e.type === 'hit_wall');
    const enemyHits = collected.filter((e) => e.type === 'hit_enemy');
    expect(wallHits.length).toBeGreaterThanOrEqual(2);
    expect(enemyHits.length).toBe(0);

    for (const hit of wallHits) {
      if (hit.type === 'hit_wall') {
        // Must stop on the west face of nw_ruin_east, never penetrate past x = -14.5
        expect(hit.x).toBeLessThanOrEqual(-14.5);
        expect(hit.material).toBe('brick');
      }
    }

    // Sandbag half-cover lets sight and bullets pass cleanly
    const sandbag = world.map.obstacles.find((o) => o.id === 'sandbag_mid_1')!;
    expect(sandbag.height).toBe(1.1);
    expect(sandbag.blocksSight).toBe(false);
    expect(sandbag.blocksBullet).toBe(false);
    expect(
      hasLineOfSight(
        sandbag.x,
        sandbag.z - 2,
        sandbag.x,
        sandbag.z + 2,
        world.map.obstacles,
        world.getSnapshot().doors,
      ),
    ).toBe(true);
    expect(
      raycastBullet(
        sandbag.x,
        sandbag.z - 2,
        sandbag.x,
        sandbag.z + 2,
        world.map.obstacles,
        world.getSnapshot().doors,
      ).hit,
    ).toBe(false);
  });

  it('keeps player completely safe standing idle in NW spawn for over 10 seconds', () => {
    const world = new GooseWorld(2026);
    for (let i = 0; i < 60 * 12; i++) {
      world.step(DT, IDLE_INPUT);
    }
    const snap = world.getSnapshot();
    expect(snap.phase).toBe('playing');
    expect(snap.player.alive).toBe(true);
    expect(snap.player.hp).toBe(snap.player.maxHp);
  });

  it('causal dual-faction test (same seed): Route A 0-kill rat extract < 30s vs Route B early gunfire lure alters clash', () => {
    const seed = 20260418;

    // --- Route A: Stealth north rat route -> loot 1 item from crate_north -> extract NE in < 30s with 0 kills ---
    const worldA = new GooseWorld(seed);
    steerPlayerTo(worldA, [
      { x: -16.5, z: -17.2 },
      { x: -8.2, z: -17.2 },
    ]);

    expect(worldA.openContainer('crate_north')).toBe(true);
    // Wait long enough for 2 slots (cash + bandage) to reveal
    for (let i = 0; i < 50; i++) {
      worldA.step(DT, IDLE_INPUT);
    }
    const crateA = worldA.getSnapshot().containers.find((c) => c.id === 'crate_north')!;
    const cashSlot = crateA.slots.find((s) => s.itemId === 'cash')!;
    const itemSlot = crateA.slots.find((s) => s.itemId !== 'cash' && s.revealed)!;
    expect(cashSlot.revealed).toBe(true);
    expect(itemSlot).toBeDefined();

    worldA.takeLootSlot('crate_north', cashSlot.uid);
    worldA.takeLootSlot('crate_north', itemSlot.uid);
    worldA.closeContainer();

    // Sprint east along north lane to NE extraction zone (30.8, -21.8)
    steerPlayerTo(worldA, [
      { x: 10.5, z: -18.8 },
      { x: 24.5, z: -21.6 },
      { x: 30.8, z: -21.8 },
    ]);

    // Hold inside NE extraction circle for 3.2s
    for (let i = 0; i < 200 && worldA.getSnapshot().phase === 'playing'; i++) {
      worldA.step(DT, IDLE_INPUT);
    }

    const snapA = worldA.getSnapshot();
    expect(snapA.phase).toBe('extracted');
    expect(snapA.settlement).not.toBeNull();
    expect(snapA.settlement!.extracted).toBe(true);
    expect(snapA.settlement!.kills).toBe(0);
    expect(snapA.settlement!.durationSec).toBeLessThan(30);
    expect(snapA.settlement!.items.length).toBeGreaterThanOrEqual(1);
    expect(snapA.settlement!.totalValue).not.toBeNull();
    expect(snapA.settlement!.totalValue!).toBeGreaterThan(0);

    // --- Baseline undisturbed AI run (same seed) to observe natural faction clash ---
    const worldBaseline = new GooseWorld(seed);
    for (let i = 0; i < 60 * 18; i++) {
      worldBaseline.step(DT, IDLE_INPUT);
    }
    const baseSnap = worldBaseline.getSnapshot();
    expect(baseSnap.factionClashShots).toBeGreaterThan(0);
    expect(baseSnap.firstClashTimeSec).not.toBeNull();
    expect(baseSnap.firstClashPos).not.toBeNull();

    // --- Route B (same seed): Player advances south-east & fires early to lure patrol squad ---
    const worldB = new GooseWorld(seed);
    steerPlayerTo(worldB, [
      { x: -16.0, z: -16.0 },
      { x: -2.0, z: -16.0 },
      { x: -1.5, z: -10.5 },
    ]);
    // Fire warning bursts near the central break (within 20m hearing radius of guard_1 & dog_2)
    for (let i = 0; i < 60 * 3; i++) {
      worldB.step(
        DT,
        makeInput({
          aimX: 10.0,
          aimZ: -5.5,
          firing: i % 15 === 0,
        }),
      );
    }
    // Continue simulating up to 18s total
    while (worldB.getSnapshot().timeSec < 18 && worldB.getSnapshot().phase === 'playing') {
      worldB.step(DT, IDLE_INPUT);
    }
    const snapB = worldB.getSnapshot();

    // Causal proof: player disruption must genuinely change clash timing, position, or shot count
    const timeChanged =
      snapB.firstClashTimeSec === null ||
      Math.abs(snapB.firstClashTimeSec - baseSnap.firstClashTimeSec!) > 0.15;
    const posChanged =
      snapB.firstClashPos === null ||
      Math.hypot(
        snapB.firstClashPos.x - baseSnap.firstClashPos!.x,
        snapB.firstClashPos.z - baseSnap.firstClashPos!.z,
      ) > 0.5;
    const shotsChanged = snapB.factionClashShots !== baseSnap.factionClashShots;

    expect(timeChanged || posChanged || shotsChanged).toBe(true);
  });

  it('enforces two-beat reveal, idempotent single-credit looting, currency non-slot rule, and >4.2m hysteresis auto-close', () => {
    const world = new GooseWorld(314);
    steerPlayerTo(world, [
      { x: -16.0, z: -17.2 },
      { x: -8.0, z: -17.2 },
    ]);

    expect(world.openContainer('crate_north')).toBe(true);
    const beforeReveal = world.getSnapshot().containers.find((c) => c.id === 'crate_north')!;
    const slot0 = beforeReveal.slots[0]!; // cash
    const slot1 = beforeReveal.slots[1]!; // bandage

    // Cannot take before revealed
    expect(world.takeLootSlot('crate_north', slot0.uid)).toEqual([]);
    expect(world.getSnapshot().player.cash).toBe(0);

    // Step 0.25s -> cash (0.18s) reveals, normal item (0.20s) starts revealing
    const revealEvents: SimEvent[] = [];
    for (let i = 0; i < 15; i++) {
      revealEvents.push(...world.step(DT, IDLE_INPUT));
    }
    expect(
      revealEvents.some((e) => e.type === 'loot_revealed' && e.slotUid === slot0.uid),
    ).toBe(true);

    // Take cash once -> goes directly to wallet, occupies 0 bag slots
    const takeCash1 = world.takeLootSlot('crate_north', slot0.uid);
    expect(takeCash1.length).toBe(1);
    expect(takeCash1[0]).toMatchObject({ type: 'loot_taken', isCurrency: true });
    const cashAfterFirst = world.getSnapshot().player.cash;
    expect(cashAfterFirst).toBeGreaterThan(0);
    expect(world.getSnapshot().player.bag.length).toBe(0);

    // Idempotent duplicate take on same cash slot -> empty events, no double credit
    const takeCash2 = world.takeLootSlot('crate_north', slot0.uid);
    expect(takeCash2).toEqual([]);
    expect(world.getSnapshot().player.cash).toBe(cashAfterFirst);

    // Wait for slot1 (bandage) to reveal
    for (let i = 0; i < 18; i++) {
      world.step(DT, IDLE_INPUT);
    }
    const takeItem1 = world.takeLootSlot('crate_north', slot1.uid);
    expect(takeItem1.length).toBe(1);
    expect(takeItem1[0]).toMatchObject({ type: 'loot_taken', isCurrency: false, itemId: 'bandage' });
    expect(world.getSnapshot().player.bag.length).toBe(1);

    // Idempotent duplicate take on non-currency slot -> empty events, still 1 item
    const takeItem2 = world.takeLootSlot('crate_north', slot1.uid);
    expect(takeItem2).toEqual([]);
    expect(world.getSnapshot().player.bag.length).toBe(1);

    // Hysteresis: stepping 3.6m away from crate_north (-7.5, -17.2) keeps container OPEN (<= 4.2m)
    steerPlayerTo(world, [{ x: -3.9, z: -17.2 }]);
    expect(world.getSnapshot().player.openContainerId).toBe('crate_north');

    // Walk > 4.2m away from crate_north (-7.5, -17.2) -> container auto-closes
    steerPlayerTo(world, [{ x: -2.8, z: -17.2 }]);
    expect(world.getSnapshot().player.openContainerId).toBeNull();
  });

  it('resets extraction timer immediately upon leaving zone, settles idempotently once at 3.0s, and hides zero value as null', () => {
    const world = new GooseWorld(808);
    // Walk straight to NE extraction zone with 0 loot (0 cash, 0 bag items)
    steerPlayerTo(world, [
      { x: -16.0, z: -17.6 },
      { x: 10.5, z: -18.8 },
      { x: 24.5, z: -21.6 },
      { x: 30.8, z: -21.8 },
    ]);

    // Hold inside circle for ~2.0s
    for (let i = 0; i < 120; i++) {
      world.step(DT, IDLE_INPUT);
    }
    const midSnap = world.getSnapshot();
    expect(midSnap.phase).toBe('playing');
    expect(midSnap.player.extractTimer).toBeGreaterThan(1.8);
    expect(midSnap.player.extractZoneId).toBe('extract_ne');

    // Step outside the circle (radius is 2.0m, move west to x=27.0)
    steerPlayerTo(world, [{ x: 27.0, z: -21.8 }]);
    const leftSnap = world.getSnapshot();
    expect(leftSnap.player.extractTimer).toBe(0);
    expect(leftSnap.player.extractZoneId).toBeNull();
    expect(leftSnap.phase).toBe('playing');

    // Re-enter and hold full 3.0s
    steerPlayerTo(world, [{ x: 30.8, z: -21.8 }]);
    const endEvents: SimEvent[] = [];
    for (let i = 0; i < 240; i++) {
      endEvents.push(...world.step(DT, IDLE_INPUT));
    }

    const runEndedEvents = endEvents.filter((e) => e.type === 'run_ended');
    expect(runEndedEvents.length).toBe(1);
    expect(runEndedEvents[0]).toEqual({ type: 'run_ended', extracted: true });

    const finalSnap = world.getSnapshot();
    expect(finalSnap.phase).toBe('extracted');
    expect(finalSnap.settlement).not.toBeNull();
    expect(finalSnap.settlement!.totalValue).toBeNull(); // Zero-value hiding rule

    // Subsequent steps after extraction are strict no-ops (idempotent settlement)
    const extraEvents = world.step(DT, IDLE_INPUT);
    expect(extraEvents).toEqual([]);
    expect(world.getSnapshot().settlement).toEqual(finalSnap.settlement);
  });

  it('records sudden-stop impulse, dodge roll movement, spread recovery, and deterministic replay', () => {
    const w1 = new GooseWorld(777);
    const w2 = new GooseWorld(777);

    // Run east for 0.35s then suddenly stop
    for (let i = 0; i < 21; i++) {
      const inp = makeInput({ moveX: 1, moveZ: 0, aimX: 0, aimZ: -14.5 });
      w1.step(DT, inp);
      w2.step(DT, inp);
    }
    w1.step(DT, IDLE_INPUT);
    w2.step(DT, IDLE_INPUT);

    const stopSnap = w1.getSnapshot();
    expect(stopSnap.player.stopImpulseX).toBeGreaterThan(1.0);
    // Byte-equivalent determinism across two worlds with same seed
    expect(stopSnap).toEqual(w2.getSnapshot());

    // Fire 3 bursts to bloom spread, then pause > 90ms and confirm exponential convergence
    for (let i = 0; i < 20; i++) {
      w1.step(DT, makeInput({ aimX: -10, aimZ: -17, firing: true }));
    }
    const bloomedSpread = w1.getSnapshot().player.spreadDeg;
    expect(bloomedSpread).toBeGreaterThan(2.5);

    for (let i = 0; i < 30; i++) {
      w1.step(DT, IDLE_INPUT);
    }
    expect(w1.getSnapshot().player.spreadDeg).toBeLessThan(bloomedSpread);

    // Dodge roll covers ~3.2m over 0.34s
    const preRollX = w1.getSnapshot().player.x;
    w1.step(DT, makeInput({ moveX: 1, moveZ: 0, rollPressed: true }));
    for (let i = 0; i < 22; i++) {
      w1.step(DT, IDLE_INPUT);
    }
    const rollDist = Math.abs(w1.getSnapshot().player.x - preRollX);
    expect(rollDist).toBeGreaterThan(2.6);
    expect(rollDist).toBeLessThan(3.5);
  });

  it('triggers 1.75x flank/backstab crit when attacking enemy outside +/-65 deg facing cone and supports reset', () => {
    const world = new GooseWorld(909);
    // Flank south via the west exit right behind dog_2 (spawns at -17.5, 1.5 walking east, yaw = 0)
    steerPlayerTo(world, [
      { x: -22.1, z: -9.5 },
      { x: -21.5, z: 1.5 },
    ]);

    const combatEvents: SimEvent[] = [];
    for (let i = 0; i < 60; i++) {
      const snap = world.getSnapshot();
      const target = snap.enemies.find((e) => e.id === 'dog_2' && e.alive);
      if (!target) break;
      combatEvents.push(
        ...world.step(
          DT,
          makeInput({
            aimX: target.x,
            aimZ: target.z,
            firing: i % 8 === 0,
          }),
        ),
      );
    }

    const firstHit = combatEvents.find(
      (e): e is Extract<SimEvent, { type: 'hit_enemy' }> =>
        e.type === 'hit_enemy' && e.isPlayer && e.enemyId === 'dog_2',
    );
    expect(firstHit).toBeDefined();
    expect(firstHit!.crit).toBe(true);
    expect(firstHit!.damage).toBe(
      Math.round(WEAPON_SPECS.short_rifle.damage * WEAPON_SPECS.short_rifle.critMultiplier),
    );

    // Reset cleanly restores full initial state
    world.reset(909);
    const resetSnap = world.getSnapshot();
    expect(resetSnap.timeSec).toBe(0);
    expect(resetSnap.phase).toBe('playing');
    expect(resetSnap.player.x).toBe(world.map.playerSpawn.x);
    expect(resetSnap.player.z).toBe(world.map.playerSpawn.z);
    expect(resetSnap.enemies.every((e) => e.alive)).toBe(true);
  });

  it('loads compact 5-station hideout_yard reachable within 5 steps (<=5.5m) including merchant, mirror & bright-front stash, disables firing, and emits station prompts', () => {
    const map = createHideoutYardMap();
    expect(map.id).toBe('hideout_yard');
    expect(map.mode).toBe('hideout');
    expect(map.width).toBe(15);
    expect(map.depth).toBe(11);
    expect(map.tileSize).toBe(1.5);
    expect(map.playerSpawn).toEqual({ x: 0, z: 1.0 });
    expect(map.initialEnemies.length).toBe(0);
    expect(map.extractionZones.length).toBe(0);
    expect(map.stations.length).toBe(5);

    // Distinct 4 ground surfaces inside yard
    expect(map.getSurfaceAt(0, 1.0)).toBe('asphalt');
    expect(map.getSurfaceAt(-3.2, 0.3)).toBe('dirt');
    expect(map.getSurfaceAt(3.6, -2.4)).toBe('indoor');
    expect(map.getSurfaceAt(5.8, 4.2)).toBe('grass');

    // Perimeter red brick walls with height 1.9m and 2.8m central north opening
    const brickWalls = map.obstacles.filter((o) => o.kind === 'brick_wall');
    expect(brickWalls.length).toBe(5);
    for (const wall of brickWalls) {
      expect(wall.height).toBe(1.9);
    }
    const northLeft = brickWalls.find((w) => w.id === 'hideout_wall_n_left')!;
    const northRight = brickWalls.find((w) => w.id === 'hideout_wall_n_right')!;
    const gateGap = (northRight.x - northRight.halfW) - (northLeft.x + northLeft.halfW);
    expect(gateGap).toBeCloseTo(2.8, 5);

    // All 4 stations <= 5.5m from spawn (mirror <= 5.0m) and obey copy budgets
    for (const st of map.stations) {
      const dist = Math.hypot(st.x - map.playerSpawn.x, st.z - map.playerSpawn.z);
      expect(dist).toBeLessThanOrEqual(5.5);
      expect(st.label.length).toBeLessThanOrEqual(4);
      expect(st.actionLabel.length).toBeLessThanOrEqual(2);
    }

    // Stash interaction point sits in bright open SE front, clearly decoupled from stash box AABB
    const stashBox = map.obstacles.find((o) => o.id === 'hideout_stash_box')!;
    const stashStation = map.stations.find((s) => s.id === 'station_stash')!;
    expect(stashStation.x).toBeCloseTo(-3.2, 4);
    expect(stashStation.z).toBeCloseTo(0.3, 4);
    expect(stashStation.x - (stashBox.x + stashBox.halfW)).toBeGreaterThanOrEqual(1.5);

    const mirrorStation = map.stations.find((s) => s.id === 'station_mirror')!;
    expect(mirrorStation).toEqual({
      id: 'station_mirror',
      kind: 'mirror',
      label: '小镜子',
      actionLabel: '换装',
      x: 4.3,
      z: 2.2,
      radius: 2.2,
    });
    expect(
      Math.hypot(mirrorStation.x - map.playerSpawn.x, mirrorStation.z - map.playerSpawn.z),
    ).toBeLessThanOrEqual(5.0);

    const world = new GooseWorld(20260417, 'hideout_yard');
    expect(world.getMapId()).toBe('hideout_yard');
    expect(world.getMapMode()).toBe('hideout');

    // Full bright yard visibility and firing disabled in hideout
    const initSnap = world.getSnapshot();
    expect(initSnap.visibility.footAuraRadius).toBeGreaterThanOrEqual(20);
    expect(initSnap.visibility.halfConeRad).toBeCloseTo(Math.PI, 5);
    expect(initSnap.interactPrompt).toBeNull();

    const ammoBefore = initSnap.player.ammo;
    const hideoutFireEvents = world.step(DT, makeInput({ firing: true, reloadPressed: true }));
    expect(hideoutFireEvents.some((e) => e.type === 'shot_fired' || e.type === 'dry_fire')).toBe(
      false,
    );
    expect(world.getSnapshot().player.ammo).toBe(ammoBefore);

    // Walk to each of the 4 stations and verify exact InteractPrompt
    steerPlayerTo(world, [{ x: -3.2, z: 0.3 }]);
    expect(world.getSnapshot().interactPrompt).toEqual({
      kind: 'stash',
      targetId: 'station_stash',
      actionLabel: '仓库',
      x: -3.2,
      z: 0.3,
    });

    steerPlayerTo(world, [
      { x: 0, z: 0 },
      { x: 3.6, z: -2.4 },
    ]);
    expect(world.getSnapshot().interactPrompt).toEqual({
      kind: 'workbench',
      targetId: 'station_workbench',
      actionLabel: '整备',
      x: 3.6,
      z: -2.4,
    });

    steerPlayerTo(world, [{ x: 0.0, z: -4.1 }]);
    expect(world.getSnapshot().interactPrompt).toEqual({
      kind: 'deploy_gate',
      targetId: 'station_deploy',
      actionLabel: '出发',
      x: 0.0,
      z: -4.1,
    });

    steerPlayerTo(world, [
      { x: 1.5, z: 0.5 },
      { x: 4.3, z: 2.2 },
    ]);
    expect(world.getSnapshot().interactPrompt).toEqual({
      kind: 'mirror',
      targetId: 'station_mirror',
      actionLabel: '换装',
      x: 4.3,
      z: 2.2,
    });

    steerPlayerTo(world, [
      { x: 0.0, z: 2.5 },
      { x: -4.2, z: 2.8 },
    ]);
    expect(world.getSnapshot().interactPrompt).toEqual({
      kind: 'merchant',
      targetId: 'station_merchant',
      actionLabel: '黑市',
      x: -4.2,
      z: 2.8,
    });
  });

  it('guarantees at least 1 wrench inside bus_alley toolbox beside the teal bus across seeds', () => {
    for (const seed of [1, 7, 42, 314, 1024, 20260417, 99999]) {
      const map = createBusAlleyMap(seed);
      const busToolbox = map.containers.find((c) => c.id === 'toolbox_bus');
      expect(busToolbox).toBeDefined();
      expect(busToolbox!.kind).toBe('toolbox');
      const wrenchSlots = busToolbox!.slots.filter(
        (s) => s.itemId === PRIMARY_GOAL_DEF.requiredItemId && s.count >= 1,
      );
      expect(wrenchSlots.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('implements WEAPON_SPECS spread bloom, >=90ms exponential recovery, and dry_fire on empty mag', () => {
    const world = new GooseWorld(20260417, 'bus_alley');
    const rifleSpec = WEAPON_SPECS.short_rifle;
    expect(world.getSnapshot().player.spreadDeg).toBeCloseTo(rifleSpec.baseSpreadDeg, 5);

    const spreadAfterShot: number[] = [];
    let shotsFired = 0;
    for (let i = 0; i < 160 && shotsFired < 7; i++) {
      const evs = world.step(DT, makeInput({ aimX: -10, aimZ: -17, firing: true }));
      if (evs.some((e) => e.type === 'shot_fired')) {
        shotsFired++;
        spreadAfterShot.push(world.getSnapshot().player.spreadDeg);
      }
    }

    // Spread blooms monotonically by spreadPerShotDeg up to maxSpreadDeg
    expect(spreadAfterShot[0]).toBeCloseTo(
      rifleSpec.baseSpreadDeg + rifleSpec.spreadPerShotDeg,
      4,
    );
    expect(spreadAfterShot[1]).toBeCloseTo(
      rifleSpec.baseSpreadDeg + rifleSpec.spreadPerShotDeg * 2,
      4,
    );
    expect(spreadAfterShot[6]).toBeCloseTo(rifleSpec.maxSpreadDeg, 4);

    // Pause > 90ms until converged back to baseSpreadDeg
    for (let i = 0; i < 60; i++) {
      world.step(DT, IDLE_INPUT);
    }
    expect(world.getSnapshot().player.spreadDeg).toBeCloseTo(rifleSpec.baseSpreadDeg, 4);

    // Drain remaining rounds then pull trigger on empty mag -> dry_fire before reload_start
    let dryEvents: SimEvent[] = [];
    for (let i = 0; i < 400; i++) {
      const snap = world.getSnapshot();
      if (snap.player.ammo === 0 && !snap.player.reloading) {
        dryEvents = world.step(DT, makeInput({ aimX: -10, aimZ: -17, firing: true }));
        break;
      }
      world.step(DT, makeInput({ aimX: -10, aimZ: -17, firing: true }));
    }

    const dryIdx = dryEvents.findIndex((e) => e.type === 'dry_fire');
    const reloadIdx = dryEvents.findIndex((e) => e.type === 'reload_start');
    expect(dryIdx).toBeGreaterThanOrEqual(0);
    expect(reloadIdx).toBeGreaterThan(dryIdx);
    expect(world.getSnapshot().player.reloading).toBe(true);
  });

  it('enforces faction audio accuracy: stray_dog emits dog_yelp with 0 goose_honk; player hit emits hit_player + player goose_honk in same frame', () => {
    // 1. Frontal (non-crit) player shot on stray_dog (dog_2)
    const worldDog = new GooseWorld(505, 'bus_alley');
    // Walk down unobstructed west exit right into dog_2's corridor so it turns to face the player
    steerPlayerTo(worldDog, [
      { x: -22.1, z: -9.5 },
      { x: -21.0, z: 1.5 },
      { x: -15.5, z: 1.5 },
    ]);

    let dogHitFrameEvents: SimEvent[] = [];
    for (let i = 0; i < 180; i++) {
      const snap = worldDog.getSnapshot();
      const dog = snap.enemies.find((e) => e.id === 'dog_2' && e.alive);
      if (!dog) break;
      const dx = dog.x - snap.player.x;
      const dz = dog.z - snap.player.z;
      const dist = Math.hypot(dx, dz);
      // Wait until dog_2 is facing player (within +/-50 deg) so the shot is a frontal non-crit hit
      const angleToPlayer = Math.atan2(snap.player.z - dog.z, snap.player.x - dog.x);
      const facingDiff = Math.abs(
        Math.atan2(Math.sin(angleToPlayer - dog.yaw), Math.cos(angleToPlayer - dog.yaw)),
      );
      const dogFacingPlayer = dog.visibleToPlayer && facingDiff < (50 * Math.PI) / 180;
      const evs = worldDog.step(
        DT,
        makeInput({
          moveX: !dogFacingPlayer && dist > 2.2 ? dx / dist : 0,
          moveZ: !dogFacingPlayer && dist > 2.2 ? dz / dist : 0,
          aimX: dog.x,
          aimZ: dog.z,
          firing: dogFacingPlayer && i % 6 === 0,
        }),
      );
      if (evs.some((e) => e.type === 'hit_enemy' && e.enemyId === 'dog_2' && e.isPlayer)) {
        dogHitFrameEvents = evs;
        break;
      }
    }

    const dogHit = dogHitFrameEvents.find(
      (e): e is Extract<SimEvent, { type: 'hit_enemy' }> =>
        e.type === 'hit_enemy' && e.enemyId === 'dog_2' && e.isPlayer,
    );
    expect(dogHit).toBeDefined();
    expect(dogHit!.faction).toBe('stray_dog');
    expect(dogHit!.crit).toBe(false);

    const dogYelp = dogHitFrameEvents.find(
      (e): e is Extract<SimEvent, { type: 'dog_yelp' }> => e.type === 'dog_yelp',
    );
    expect(dogYelp).toBeDefined();
    expect(dogYelp!.occluded).toBe(false);

    // Zero goose_honk from hitting a stray_dog
    const dogFrameHonks = dogHitFrameEvents.filter((e) => e.type === 'goose_honk');
    expect(dogFrameHonks.length).toBe(0);

    // 2. Player taking enemy fire emits hit_player + goose_honk(kind='hit', isPlayer=true, occluded=false) in the exact same frame
    const worldHit = new GooseWorld(606, 'bus_alley');
    steerPlayerTo(worldHit, [
      { x: -22.1, z: -9.5 },
      { x: -21.0, z: 1.5 },
    ]);

    let sameFrameVerified = false;
    for (let i = 0; i < 300 && worldHit.getSnapshot().phase === 'playing'; i++) {
      const snap = worldHit.getSnapshot();
      const dog = snap.enemies.find((e) => e.id === 'dog_2' && e.alive);
      let inp = IDLE_INPUT;
      if (dog) {
        const dx = dog.x - snap.player.x;
        const dz = dog.z - snap.player.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 2.2) {
          inp = makeInput({ moveX: dx / dist, moveZ: dz / dist, aimX: dog.x, aimZ: dog.z });
        }
      }
      const evs = worldHit.step(DT, inp);
      const hasPlayerHit = evs.some((e) => e.type === 'hit_player');
      if (hasPlayerHit) {
        const hasPlayerHonk = evs.some(
          (e) =>
            e.type === 'goose_honk' &&
            e.kind === 'hit' &&
            e.isPlayer === true &&
            e.occluded === false,
        );
        expect(hasPlayerHonk).toBe(true);
        sameFrameVerified = true;
        break;
      }
    }
    expect(sameFrameVerified).toBe(true);
  });

  it('emits extract_tick(3) on the very first frame inside extraction zone and completes 3 -> 2 -> 1 heartbeat sequence', () => {
    const world = new GooseWorld(809, 'bus_alley');
    // Walk just outside NE extraction zone (center 30.8, -21.8, radius 2.0 -> west edge 28.8)
    steerPlayerTo(world, [
      { x: -16.0, z: -17.6 },
      { x: 10.5, z: -18.8 },
      { x: 24.5, z: -21.6 },
      { x: 27.4, z: -21.8 },
    ]);
    expect(world.getSnapshot().player.extractTimer).toBe(0);

    // Walk into extraction zone and check the very first frame timer transitions 0 -> >0
    let firstFrameTick: number | null = null;
    const allTicks: number[] = [];
    for (let i = 0; i < 260 && world.getSnapshot().phase === 'playing'; i++) {
      const snapBefore = world.getSnapshot();
      const inZoneBefore = snapBefore.player.extractTimer > 0;
      const dx = 30.8 - snapBefore.player.x;
      const evs = world.step(
        DT,
        dx > 0.3 ? makeInput({ moveX: 1, moveZ: 0, aimX: 30.8, aimZ: -21.8 }) : IDLE_INPUT,
      );
      for (const e of evs) {
        if (e.type === 'extract_tick') {
          allTicks.push(e.secondsLeft);
          if (!inZoneBefore && firstFrameTick === null) {
            firstFrameTick = e.secondsLeft;
          }
        }
      }
    }

    expect(firstFrameTick).toBe(3);
    expect(allTicks).toEqual([3, 2, 1]);
    expect(world.getSnapshot().phase).toBe('extracted');
  });

  it('supports reset(seed, mapId, loadout) with bagMaxSlots=12, auto-face container, anti-saturation stop impulse, and defeat rawCashCarried + unique runId', () => {
    const world = new GooseWorld(100, 'hideout_yard', { bagMaxSlots: 9 });
    expect(world.getMapId()).toBe('hideout_yard');
    expect(world.getLoadout().bagMaxSlots).toBe(9);

    world.reset(200, 'bus_alley', { bagMaxSlots: 12 });
    expect(world.getMapId()).toBe('bus_alley');
    expect(world.getMapMode()).toBe('raid');
    expect(world.getLoadout().bagMaxSlots).toBe(12);
    expect(world.getSnapshot().player.bagMaxSlots).toBe(12);

    // Anti-saturation single-frame sudden-stop impulse: spikes on stop frame, clears on next idle frame
    for (let i = 0; i < 18; i++) {
      world.step(DT, makeInput({ moveX: 1, moveZ: 0, aimX: 0, aimZ: -14.5 }));
    }
    world.step(DT, IDLE_INPUT);
    const stopImpulse1 = world.getSnapshot().player.stopImpulseX;
    expect(stopImpulse1).toBeGreaterThan(1.0);
    expect(stopImpulse1).toBeLessThanOrEqual(2.2);

    world.step(DT, IDLE_INPUT);
    expect(world.getSnapshot().player.stopImpulseX).toBe(0);

    // Walk to crate_north, deliberately face away (west), open container -> auto-faces crate center
    steerPlayerTo(world, [
      { x: -16.0, z: -17.2 },
      { x: -9.0, z: -17.2 },
    ]);
    world.step(DT, makeInput({ aimX: -20, aimZ: -17.2 }));
    expect(Math.cos(world.getSnapshot().player.aimYaw)).toBeLessThan(-0.9);

    expect(world.openContainer('crate_north')).toBe(true);
    const snapFacing = world.getSnapshot();
    const crate = snapFacing.containers.find((c) => c.id === 'crate_north')!;
    const expectedYaw = Math.atan2(crate.z - snapFacing.player.z, crate.x - snapFacing.player.x);
    expect(snapFacing.player.aimYaw).toBeCloseTo(expectedYaw, 4);

    // Loot cash from crate_north
    for (let i = 0; i < 20; i++) {
      world.step(DT, IDLE_INPUT);
    }
    const cashSlot = world
      .getSnapshot()
      .containers.find((c) => c.id === 'crate_north')!
      .slots.find((s) => s.itemId === 'cash')!;
    world.takeLootSlot('crate_north', cashSlot.uid);
    world.closeContainer();
    const carriedCash = world.getSnapshot().player.cash;
    expect(carriedCash).toBeGreaterThan(0);

    // Walk cleanly down the unobstructed east corridor into guard patrol fire until defeated
    steerPlayerTo(world, [
      { x: 11.8, z: -17.2 },
      { x: 11.8, z: -5.5 },
      { x: 10.2, z: -2.0 },
    ]);
    for (let i = 0; i < 900 && world.getSnapshot().phase === 'playing'; i++) {
      const snap = world.getSnapshot();
      const nearest = snap.enemies
        .filter((e) => e.alive)
        .sort(
          (a, b) =>
            Math.hypot(a.x - snap.player.x, a.z - snap.player.z) -
            Math.hypot(b.x - snap.player.x, b.z - snap.player.z),
        )[0];
      if (nearest) {
        const dx = nearest.x - snap.player.x;
        const dz = nearest.z - snap.player.z;
        const dist = Math.hypot(dx, dz);
        world.step(
          DT,
          dist > 3.5
            ? makeInput({ moveX: dx / dist, moveZ: dz / dist, aimX: nearest.x, aimZ: nearest.z })
            : IDLE_INPUT,
        );
      } else {
        world.step(DT, IDLE_INPUT);
      }
    }

    const defeatSnap = world.getSnapshot();
    expect(defeatSnap.phase).toBe('defeated');
    expect(defeatSnap.settlement).not.toBeNull();
    expect(defeatSnap.settlement!.extracted).toBe(false);
    expect(defeatSnap.settlement!.rawCashCarried).toBe(carriedCash);
    expect(defeatSnap.settlement!.cash).toBe(0);
    expect(defeatSnap.settlement!.totalValue).toBeNull();
    expect(defeatSnap.settlement!.runId.length).toBeGreaterThan(0);

    const firstRunId = defeatSnap.settlement!.runId;

    // Reset with same seed & extract -> distinct unique runId
    world.reset(200, 'bus_alley', { bagMaxSlots: 12 });
    steerPlayerTo(world, [
      { x: -16.0, z: -17.6 },
      { x: 10.5, z: -18.8 },
      { x: 24.5, z: -21.6 },
      { x: 30.8, z: -21.8 },
    ]);
    for (let i = 0; i < 220 && world.getSnapshot().phase === 'playing'; i++) {
      world.step(DT, IDLE_INPUT);
    }
    const secondSnap = world.getSnapshot();
    expect(secondSnap.phase).toBe('extracted');
    expect(secondSnap.settlement!.runId).not.toBe(firstRunId);
  });

  it('validates bus_alley doorway clear width >= 1.8m and extraction zones clear of solid walls', () => {
    const map = createBusAlleyMap(2026);
    const wTop = map.obstacles.find((o) => o.id === 'office_wall_w_top')!;
    const wBot = map.obstacles.find((o) => o.id === 'office_wall_w_bot')!;
    const clearWidth = (wBot.z - wBot.halfD) - (wTop.z + wTop.halfD);
    expect(clearWidth).toBeGreaterThanOrEqual(1.8);

    const sLeft = map.obstacles.find((o) => o.id === 'shed_wall_n_left')!;
    const sRight = map.obstacles.find((o) => o.id === 'shed_wall_n_right')!;
    const shedClearWidth = (sRight.x - sRight.halfW) - (sLeft.x + sLeft.halfW);
    expect(shedClearWidth).toBeGreaterThanOrEqual(1.8);

    // Extraction circles must never overlap any solid wall/obstacle AABB
    const solidWalls = map.obstacles.filter((o) => o.blocksSight);
    for (const zone of map.extractionZones) {
      for (const wall of solidWalls) {
        const cx = Math.max(wall.x - wall.halfW, Math.min(zone.x, wall.x + wall.halfW));
        const cz = Math.max(wall.z - wall.halfD, Math.min(zone.z, wall.z + wall.halfD));
        const dist = Math.hypot(zone.x - cx, zone.z - cz);
        expect(dist).toBeGreaterThanOrEqual(zone.radius + 0.15);
      }
    }
  });

  it('validates freight_yard geometry (84x62, zero pines), wall-clear triple extractions, dual dockhouses, deterministic toolboxes & gold safes, 10s safe SW spawn, and 0-kill Route A < 30s', () => {
    for (const seed of [7, 42, 20260418, 99999]) {
      const map = createFreightYardMap(seed);
      expect(map.id).toBe('freight_yard');
      expect(map.mode).toBe('raid');
      expect(map.width).toBe(84);
      expect(map.depth).toBe(62);
      expect(map.tileSize).toBe(1.5);
      expect(map.containers.length).toBeGreaterThanOrEqual(13);
      expect(map.doors.length).toBeGreaterThanOrEqual(2);
      expect(map.roofZones.length).toBeGreaterThanOrEqual(2);
      expect(map.extractionZones.length).toBe(3);

      // Industrial seaport has ZERO pine trees
      expect(map.obstacles.filter((o) => o.kind === 'pine_tree').length).toBe(0);

      // Industrial dock ground surfaces (asphalt / dirt / indoor)
      expect(map.getSurfaceAt(-35.5, 24.5)).toBe('asphalt');
      expect(map.getSurfaceAt(-4.0, 4.0)).toBe('asphalt');
      expect(map.getSurfaceAt(-35.5, -24.5)).toBe('dirt');
      expect(map.getSurfaceAt(26.0, -10.0)).toBe('indoor');
      expect(map.getSurfaceAt(26.0, 10.0)).toBe('indoor');

      // Copy budget: container labels <= 4 chars
      for (const c of map.containers) {
        expect(c.label.length).toBeGreaterThan(0);
        expect(c.label.length).toBeLessThanOrEqual(4);
      }

      // Both east dockhouse doorways clear width >= 1.8m
      const dTop = map.obstacles.find((o) => o.id === 'fy_dock_wall_w_top')!;
      const dBot = map.obstacles.find((o) => o.id === 'fy_dock_wall_w_bot')!;
      expect((dBot.z - dBot.halfD) - (dTop.z + dTop.halfD)).toBeGreaterThanOrEqual(1.8);

      const cTop = map.obstacles.find((o) => o.id === 'fy_customs_wall_w_top')!;
      const cBot = map.obstacles.find((o) => o.id === 'fy_customs_wall_w_bot')!;
      expect((cBot.z - cBot.halfD) - (cTop.z + cTop.halfD)).toBeGreaterThanOrEqual(1.8);

      // All 3 extraction zones >= 1.8m from solid walls and never clip into wall AABBs
      const solidWalls: ObstacleBox[] = map.obstacles.filter((o) => o.blocksSight);
      for (const zone of map.extractionZones) {
        for (const wall of solidWalls) {
          const cx = Math.max(wall.x - wall.halfW, Math.min(zone.x, wall.x + wall.halfW));
          const cz = Math.max(wall.z - wall.halfD, Math.min(zone.z, wall.z + wall.halfD));
          const dist = Math.hypot(zone.x - cx, zone.z - cz);
          expect(dist).toBeGreaterThanOrEqual(Math.max(1.8, zone.radius + 0.5));
        }
      }

      // Deterministic battery & wrench in alley toolbox
      const alleyToolbox = map.containers.find((c) => c.id === 'fy_toolbox_alley')!;
      expect(alleyToolbox.slots.some((s) => s.itemId === 'battery')).toBe(true);
      expect(alleyToolbox.slots.some((s) => s.itemId === 'wrench')).toBe(true);

      // Deterministic gold treasures inside BOTH east brick dock guardhouses
      const safeNorth = map.containers.find((c) => c.id === 'fy_safe_dockhouse')!;
      expect(safeNorth.slots.some((s) => s.itemId === 'gold_egg' || s.itemId === 'gpu_card')).toBe(true);
      const safeSouth = map.containers.find((c) => c.id === 'fy_safe_customs')!;
      expect(safeSouth.slots.some((s) => s.itemId === 'gold_egg' || s.itemId === 'gpu_card')).toBe(true);
    }

    // 1. SW spawn 12s idle safety + natural dual-faction clash
    const worldIdle = new GooseWorld(20260418, 'freight_yard');
    for (let i = 0; i < 60 * 12; i++) {
      worldIdle.step(DT, IDLE_INPUT);
    }
    const idleSnap = worldIdle.getSnapshot();
    expect(idleSnap.phase).toBe('playing');
    expect(idleSnap.player.alive).toBe(true);
    expect(idleSnap.player.hp).toBe(idleSnap.player.maxHp);
    expect(idleSnap.factionClashShots).toBeGreaterThan(0);

    // 2. Route A (same seed): 0-kill west/north rat route -> loot >= 1 item -> extract north < 30s
    const worldA = new GooseWorld(20260418, 'freight_yard');
    steerPlayerTo(worldA, [
      { x: -35.5, z: 16.5 },
      { x: -33.5, z: 12.5 },
      { x: -37.5, z: 2.0 },
      { x: -33.5, z: -9.0 },
      { x: -37.5, z: -19.0 },
      { x: -35.5, z: -23.5 },
    ]);
    expect(worldA.openContainer('fy_crate_west')).toBe(true);
    for (let i = 0; i < 50; i++) {
      worldA.step(DT, IDLE_INPUT);
    }
    const westCrate = worldA.getSnapshot().containers.find((c) => c.id === 'fy_crate_west')!;
    const cashSlot = westCrate.slots.find((s) => s.itemId === 'cash')!;
    const itemSlot = westCrate.slots.find((s) => s.itemId !== 'cash' && s.revealed)!;
    expect(cashSlot.revealed).toBe(true);
    expect(itemSlot).toBeDefined();
    worldA.takeLootSlot('fy_crate_west', cashSlot.uid);
    worldA.takeLootSlot('fy_crate_west', itemSlot.uid);
    worldA.closeContainer();

    // S-curve along north rat lane into north pier extraction zone (-2.0, -25.8)
    steerPlayerTo(worldA, [
      { x: -24.5, z: -23.8 },
      { x: -13.5, z: -27.5 },
      { x: -2.0, z: -25.8 },
    ]);
    for (let i = 0; i < 210 && worldA.getSnapshot().phase === 'playing'; i++) {
      worldA.step(DT, IDLE_INPUT);
    }
    const snapA = worldA.getSnapshot();
    expect(snapA.phase).toBe('extracted');
    expect(snapA.settlement).not.toBeNull();
    expect(snapA.settlement!.kills).toBe(0);
    expect(snapA.settlement!.items.length).toBeGreaterThanOrEqual(1);
    expect(snapA.settlement!.durationSec).toBeLessThan(30);
    expect(snapA.player.hp).toBe(snapA.player.maxHp);
  });

  it('implements pump_shotgun contract (6 mag, 0.62s interval, 1 ammo -> 5 pellets in fan, 1 shot_fired event, WEAPON_SPECS crit) & cosmetic loadout', () => {
    const shotgunSpec = WEAPON_SPECS.pump_shotgun;
    const world = new GooseWorld(2026, 'bus_alley', {
      bagMaxSlots: 12,
      weaponId: 'pump_shotgun',
      cosmetic: { featherColor: 'charcoal', helmetStyle: 'bucket' },
    });

    const initSnap = world.getSnapshot();
    expect(initSnap.player.weaponId).toBe('pump_shotgun');
    expect(initSnap.player.cosmetic).toEqual({ featherColor: 'charcoal', helmetStyle: 'bucket' });
    expect(initSnap.player.maxAmmo).toBe(shotgunSpec.maxAmmo);
    expect(initSnap.player.ammo).toBe(shotgunSpec.maxAmmo);
    expect(initSnap.player.reloadDuration).toBeCloseTo(shotgunSpec.reloadDuration, 4);
    expect(world.getLoadout()).toMatchObject({
      bagMaxSlots: 12,
      weaponId: 'pump_shotgun',
      cosmetic: { featherColor: 'charcoal', helmetStyle: 'bucket' },
    });

    // Aim cleanly north-east into open spawn space so pellets don't hit walls on frame 1
    const aimTargetX = initSnap.player.x + 10;
    const aimTargetZ = initSnap.player.z - 2;
    const expectedAimYaw = Math.atan2(aimTargetZ - initSnap.player.z, aimTargetX - initSnap.player.x);

    const shotEvents = world.step(
      DT,
      makeInput({ aimX: aimTargetX, aimZ: aimTargetZ, firing: true }),
    );
    const snapAfterShot = world.getSnapshot();

    // Strictly 1 ammo deducted
    expect(snapAfterShot.player.ammo).toBe(shotgunSpec.maxAmmo - 1);

    // Strictly 1 shot_fired event with weaponId = 'pump_shotgun'
    const shotFiredEvents = shotEvents.filter((e) => e.type === 'shot_fired');
    expect(shotFiredEvents.length).toBe(1);
    expect(shotFiredEvents[0]).toMatchObject({
      type: 'shot_fired',
      faction: 'player',
      weaponId: 'pump_shotgun',
      isPlayer: true,
    });

    // Strictly 5 pellets spawned in +/-10 deg fan with WEAPON_SPECS damage
    expect(snapAfterShot.projectiles.length).toBe(shotgunSpec.pellets);
    const pelletAnglesDeg: number[] = [];
    for (const proj of snapAfterShot.projectiles) {
      expect(proj.damage).toBe(shotgunSpec.damage);
      expect(proj.ttl).toBeLessThanOrEqual(shotgunSpec.range / shotgunSpec.projectileSpeed + 0.01);
      const pYaw = Math.atan2(proj.vz, proj.vx);
      const diffDeg =
        (Math.atan2(Math.sin(pYaw - expectedAimYaw), Math.cos(pYaw - expectedAimYaw)) * 180) /
        Math.PI;
      expect(Math.abs(diffDeg)).toBeLessThanOrEqual(shotgunSpec.baseSpreadDeg + 0.05);
      pelletAnglesDeg.push(diffDeg);
    }
    // Fan actually spans across left & right of center
    expect(Math.min(...pelletAnglesDeg)).toBeLessThan(-6);
    expect(Math.max(...pelletAnglesDeg)).toBeGreaterThan(6);

    // Pump-action cadence: cannot fire again during 0.50s (30 frames), fires cleanly once 0.62s elapses
    let earlyShots = 0;
    for (let i = 0; i < 30; i++) {
      const evs = world.step(DT, makeInput({ aimX: aimTargetX, aimZ: aimTargetZ, firing: true }));
      earlyShots += evs.filter((e) => e.type === 'shot_fired').length;
    }
    expect(earlyShots).toBe(0);
    expect(world.getSnapshot().player.ammo).toBe(5);

    let secondShotFired = false;
    for (let i = 0; i < 12; i++) {
      const evs = world.step(DT, makeInput({ aimX: aimTargetX, aimZ: aimTargetZ, firing: true }));
      if (evs.some((e) => e.type === 'shot_fired')) {
        secondShotFired = true;
        break;
      }
    }
    expect(secondShotFired).toBe(true);
    expect(world.getSnapshot().player.ammo).toBe(4);

    // Verify default short_rifle emits weaponId = 'short_rifle' and DEFAULT_COSMETIC
    const rifleWorld = new GooseWorld(2026, 'bus_alley');
    expect(rifleWorld.getSnapshot().player.weaponId).toBe('short_rifle');
    expect(rifleWorld.getSnapshot().player.cosmetic).toEqual(DEFAULT_COSMETIC);
    const rifleShotEvs = rifleWorld.step(
      DT,
      makeInput({ aimX: -10, aimZ: -17, firing: true }),
    );
    expect(rifleShotEvs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'shot_fired',
          weaponId: 'short_rifle',
          isPlayer: true,
        }),
      ]),
    );

    // Verify pump_shotgun flank/backstab crit multiplier = WEAPON_SPECS.pump_shotgun.critMultiplier
    const critWorld = new GooseWorld(909, 'bus_alley', { weaponId: 'pump_shotgun' });
    steerPlayerTo(critWorld, [
      { x: -22.1, z: -9.5 },
      { x: -21.0, z: 1.5 },
    ]);
    let shotgunCritHit: Extract<SimEvent, { type: 'hit_enemy' }> | undefined;
    for (let i = 0; i < 60 && !shotgunCritHit; i++) {
      const snap = critWorld.getSnapshot();
      const target = snap.enemies.find((e) => e.id === 'dog_2' && e.alive);
      if (!target) break;
      const evs = critWorld.step(
        DT,
        makeInput({
          aimX: target.x,
          aimZ: target.z,
          firing: i === 0,
        }),
      );
      shotgunCritHit = evs.find(
        (e): e is Extract<SimEvent, { type: 'hit_enemy' }> =>
          e.type === 'hit_enemy' && e.isPlayer && e.enemyId === 'dog_2',
      );
    }
    expect(shotgunCritHit).toBeDefined();
    expect(shotgunCritHit!.crit).toBe(true);
    expect(shotgunCritHit!.damage).toBe(
      Math.round(shotgunSpec.damage * shotgunSpec.critMultiplier),
    );
  });

  it('guarantees fairness P0: off-FOV / behind-back enemy emits outsidePlayerFov ripple + threat audio BEFORE damaging player, and hit_player includes fromX/fromZ', () => {
    const world = new GooseWorld(606, 'bus_alley');
    // Walk down west corridor into dog_2's lane, then deliberately face AWAY (west) so dog_2 approaches from behind (outside forward FOV cone)
    steerPlayerTo(world, [
      { x: -22.1, z: -9.5 },
      { x: -21.0, z: 1.5 },
    ]);

    let firstOffFovRippleTime: number | null = null;
    let firstThreatAudioTime: number | null = null;
    let firstPlayerHitTime: number | null = null;
    let firstPlayerHit: Extract<SimEvent, { type: 'hit_player' }> | null = null;
    let attackerPosAtHit: { x: number; z: number } | null = null;

    for (let i = 0; i < 360 && world.getSnapshot().phase === 'playing'; i++) {
      const snapBefore = world.getSnapshot();
      const dog = snapBefore.enemies.find((e) => e.id === 'dog_2' && e.alive);
      if (!dog) break;

      // Always aim directly AWAY from dog_2 (behind the player's back) while stepping close enough to engage
      const dx = dog.x - snapBefore.player.x;
      const dz = dog.z - snapBefore.player.z;
      const dist = Math.hypot(dx, dz);
      const awayAimX = snapBefore.player.x - dx;
      const awayAimZ = snapBefore.player.z - dz;

      const evs = world.step(
        DT,
        makeInput({
          moveX: dist > 4.2 ? dx / dist : 0,
          moveZ: dist > 4.2 ? dz / dist : 0,
          aimX: awayAimX,
          aimZ: awayAimZ,
        }),
      );

      const snapAfter = world.getSnapshot();
      if (
        firstOffFovRippleTime === null &&
        snapAfter.ripples.some((r) => r.faction !== 'player' && r.outsidePlayerFov === true)
      ) {
        firstOffFovRippleTime = snapAfter.timeSec;
      }

      if (
        firstThreatAudioTime === null &&
        evs.some(
          (e) =>
            e.type === 'dog_yelp' ||
            (e.type === 'goose_honk' && !e.isPlayer && e.kind === 'alert'),
        )
      ) {
        firstThreatAudioTime = snapAfter.timeSec;
      }

      const hitEv = evs.find(
        (e): e is Extract<SimEvent, { type: 'hit_player' }> => e.type === 'hit_player',
      );
      if (hitEv) {
        firstPlayerHitTime = snapAfter.timeSec;
        firstPlayerHit = hitEv;
        const attacker = snapAfter.enemies.find((e) => e.id === 'dog_2');
        if (attacker) {
          attackerPosAtHit = { x: attacker.x, z: attacker.z };
        }
        break;
      }
    }

    expect(firstOffFovRippleTime).not.toBeNull();
    expect(firstThreatAudioTime).not.toBeNull();
    expect(firstPlayerHitTime).not.toBeNull();
    // Causal order: player MUST receive off-FOV visual ripple AND threat vocalization strictly BEFORE taking damage
    expect(firstOffFovRippleTime!).toBeLessThan(firstPlayerHitTime!);
    expect(firstThreatAudioTime!).toBeLessThan(firstPlayerHitTime!);
    // Windup window gives >= 0.35s reaction warning before the first bullet lands
    expect(firstPlayerHitTime! - firstThreatAudioTime!).toBeGreaterThanOrEqual(0.35);

    // hit_player must carry attacker source coordinates (fromX, fromZ) for directional hit arc
    expect(firstPlayerHit).not.toBeNull();
    expect(typeof firstPlayerHit!.fromX).toBe('number');
    expect(typeof firstPlayerHit!.fromZ).toBe('number');
    expect(Number.isFinite(firstPlayerHit!.fromX)).toBe(true);
    expect(Number.isFinite(firstPlayerHit!.fromZ)).toBe(true);
    if (attackerPosAtHit) {
      expect(
        Math.hypot(
          firstPlayerHit!.fromX! - attackerPosAtHit.x,
          firstPlayerHit!.fromZ! - attackerPosAtHit.z,
        ),
      ).toBeLessThan(1.5);
    }
  });

  it('validates all 4 large raid maps (>=72x54m, >=11 containers, 10s idle spawn safety, wall-clear extractions, guaranteed gold & dual-faction clash)', () => {
    const specs: readonly {
      id: RaidMapId;
      width: number;
      depth: number;
      minContainers: number;
      expectedExtracts: number;
      minDoors: number;
      factory: (seed: number) => MapDef;
    }[] = [
      {
        id: 'bus_alley',
        width: 72,
        depth: 54,
        minContainers: 11,
        expectedExtracts: 2,
        minDoors: 2,
        factory: createBusAlleyMap,
      },
      {
        id: 'freight_yard',
        width: 84,
        depth: 62,
        minContainers: 13,
        expectedExtracts: 3,
        minDoors: 2,
        factory: createFreightYardMap,
      },
      {
        id: 'desert_depot',
        width: 88,
        depth: 64,
        minContainers: 15,
        expectedExtracts: 3,
        minDoors: 2,
        factory: createDesertDepotMap,
      },
      {
        id: 'snow_outpost',
        width: 84,
        depth: 62,
        minContainers: 14,
        expectedExtracts: 3,
        minDoors: 2,
        factory: createSnowOutpostMap,
      },
    ];

    for (const spec of specs) {
      for (const seed of [17, 20260418, 99999]) {
        const map = spec.factory(seed);
        expect(map.id).toBe(spec.id);
        expect(map.mode).toBe('raid');
        expect(map.width).toBe(spec.width);
        expect(map.depth).toBe(spec.depth);
        expect(map.width).toBeGreaterThanOrEqual(72);
        expect(map.depth).toBeGreaterThanOrEqual(54);
        expect(map.containers.length).toBeGreaterThanOrEqual(spec.minContainers);
        expect(map.extractionZones.length).toBe(spec.expectedExtracts);
        expect(map.doors.length).toBeGreaterThanOrEqual(spec.minDoors);
        expect(map.roofZones.length).toBeGreaterThanOrEqual(spec.minDoors);

        // Copy budget & deterministic gold container + wrench/battery availability
        let goldSafeCount = 0;
        let hasWrench = false;
        let hasBattery = false;
        for (const c of map.containers) {
          expect(c.label.length).toBeGreaterThan(0);
          expect(c.label.length).toBeLessThanOrEqual(4);
          if (c.kind === 'safe' && c.slots.some((s) => s.itemId === 'gold_egg' || s.itemId === 'gpu_card')) {
            goldSafeCount += 1;
          }
          if (c.slots.some((s) => s.itemId === 'wrench')) hasWrench = true;
          if (c.slots.some((s) => s.itemId === 'battery')) hasBattery = true;

          // Containers must never be buried inside any obstacle
          for (const obs of map.obstacles) {
            const inside =
              Math.abs(c.x - obs.x) < obs.halfW && Math.abs(c.z - obs.z) < obs.halfD;
            expect(inside).toBe(false);
          }
        }
        expect(goldSafeCount).toBeGreaterThanOrEqual(1);
        expect(hasWrench).toBe(true);
        expect(hasBattery).toBe(true);

        // Player spawn & initial enemy spawns must never overlap any obstacle
        for (const obs of map.obstacles) {
          const spawnOverlap =
            Math.abs(map.playerSpawn.x - obs.x) < obs.halfW + 0.4 &&
            Math.abs(map.playerSpawn.z - obs.z) < obs.halfD + 0.4;
          expect(spawnOverlap).toBe(false);
          for (const enemy of map.initialEnemies) {
            const enemyOverlap =
              Math.abs(enemy.x - obs.x) < obs.halfW + 0.35 &&
              Math.abs(enemy.z - obs.z) < obs.halfD + 0.35;
            expect(enemyOverlap).toBe(false);
          }
        }

        // Extraction zones must stay strictly clear of solid walls
        const solidWalls = map.obstacles.filter((o) => o.blocksSight);
        for (const zone of map.extractionZones) {
          for (const wall of solidWalls) {
            const cx = Math.max(wall.x - wall.halfW, Math.min(zone.x, wall.x + wall.halfW));
            const cz = Math.max(wall.z - wall.halfD, Math.min(zone.z, wall.z + wall.halfD));
            const dist = Math.hypot(zone.x - cx, zone.z - cz);
            expect(dist).toBeGreaterThanOrEqual(zone.radius + 0.4);
          }
        }
      }

      // World routing, 12s idle spawn safety, and active dual-faction clash
      const world = new GooseWorld(20260418, spec.id);
      expect(world.getMapId()).toBe(spec.id);
      for (let i = 0; i < 60 * 12; i++) {
        world.step(DT, IDLE_INPUT);
      }
      const snap12 = world.getSnapshot();
      expect(snap12.phase).toBe('playing');
      expect(snap12.player.alive).toBe(true);
      expect(snap12.player.hp).toBe(snap12.player.maxHp);

      // Run up to 18s total to confirm natural guard_goose vs stray_dog gunfight
      for (let i = 0; i < 60 * 6 && world.getSnapshot().factionClashShots === 0; i++) {
        world.step(DT, IDLE_INPUT);
      }
      const snap18 = world.getSnapshot();
      expect(snap18.factionClashShots).toBeGreaterThan(0);
      expect(snap18.firstClashTimeSec).not.toBeNull();
    }
  });

  it('enforces distinct biome structures across desert_depot (zero pines/grass, dual bus + sandbag ring) and snow_outpost (dense pine forest, overturned bus + dual heated outposts)', () => {
    // 1. Desert Depot: zero pine_tree & zero grass anywhere on the 88x64 map
    const desert = createDesertDepotMap(2026);
    expect(desert.obstacles.filter((o) => o.kind === 'pine_tree').length).toBe(0);
    expect(desert.obstacles.filter((o) => o.kind === 'bus_teal').length).toBe(2);
    expect(desert.obstacles.filter((o) => o.kind === 'sandbag').length).toBeGreaterThanOrEqual(8);

    let desertHasDirt = false;
    let desertHasAsphalt = false;
    let desertHasIndoor = false;
    for (let x = -42; x <= 42; x += 2) {
      for (let z = -30; z <= 30; z += 2) {
        const surf = desert.getSurfaceAt(x, z);
        expect(surf).not.toBe('grass');
        if (surf === 'dirt') desertHasDirt = true;
        if (surf === 'asphalt') desertHasAsphalt = true;
        if (surf === 'indoor') desertHasIndoor = true;
      }
    }
    expect(desertHasDirt).toBe(true);
    expect(desertHasAsphalt).toBe(true);
    expect(desertHasIndoor).toBe(true);

    // Desert doorway clear widths >= 2.0m
    const supTop = desert.obstacles.find((o) => o.id === 'dd_supply_wall_e_top')!;
    const supBot = desert.obstacles.find((o) => o.id === 'dd_supply_wall_e_bot')!;
    expect((supBot.z - supBot.halfD) - (supTop.z + supTop.halfD)).toBeCloseTo(2.4, 4);
    const garLeft = desert.obstacles.find((o) => o.id === 'dd_garage_wall_n_left')!;
    const garRight = desert.obstacles.find((o) => o.id === 'dd_garage_wall_n_right')!;
    expect((garRight.x - garRight.halfW) - (garLeft.x + garLeft.halfW)).toBeCloseTo(2.4, 4);

    // 2. Snow Outpost: dense frosted pine forest + all 4 ground types + dual heated brick outposts
    const snow = createSnowOutpostMap(2026);
    expect(snow.obstacles.filter((o) => o.kind === 'pine_tree').length).toBeGreaterThanOrEqual(20);
    expect(snow.obstacles.filter((o) => o.kind === 'bus_teal').length).toBe(1);
    expect(snow.getSurfaceAt(-35.5, 0.0)).toBe('grass');
    expect(snow.getSurfaceAt(-4.5, 0.0)).toBe('asphalt');
    expect(snow.getSurfaceAt(-20.0, -13.0)).toBe('dirt');
    expect(snow.getSurfaceAt(-1.0, -21.0)).toBe('indoor');
    expect(snow.getSurfaceAt(29.0, 0.0)).toBe('indoor');

    // Snow doorway clear widths == 2.4m
    const northLeft = snow.obstacles.find((o) => o.id === 'so_north_wall_s_left')!;
    const northRight = snow.obstacles.find((o) => o.id === 'so_north_wall_s_right')!;
    expect((northRight.x - northRight.halfW) - (northLeft.x + northLeft.halfW)).toBeCloseTo(2.4, 4);
    const eastTop = snow.obstacles.find((o) => o.id === 'so_east_wall_w_top')!;
    const eastBot = snow.obstacles.find((o) => o.id === 'so_east_wall_w_bot')!;
    expect((eastBot.z - eastBot.halfD) - (eastTop.z + eastTop.halfD)).toBeCloseTo(2.4, 4);
  });

  // ============================================================================
  // Iter 4 Core Engine & 4-Map Differentiation Tests
  // ============================================================================

  it('castAimRay truth source: stops on closed door (ignoring openAnim), passes open door, passes chain_fence, stops on solid wall & gantry_pillar', () => {
    const busMap = createBusAlleyMap(42);
    const closedDoors = busMap.doors.map((d) => ({ ...d, open: false, openAnim: 0.99 }));
    const openDoors = busMap.doors.map((d) => ({ ...d, open: true, openAnim: 0.0 }));

    // Closed door (even with openAnim=0.99) strictly blocks castAimRay at door slab x <= 13.35
    const hitClosed = castAimRay(busMap, closedDoors, 11.6, -12.9, 1, 0, 12);
    expect(hitClosed.blocked).toBe(true);
    expect(hitClosed.hitX).toBeLessThanOrEqual(13.35);
    expect(hitClosed.distance).toBeLessThan(2.0);

    // Open door (even with openAnim=0.0) allows ray into room until hitting east brick wall at x ~ 21.4
    const hitOpen = castAimRay(busMap, openDoors, 11.6, -12.9, 1, 0, 12);
    expect(hitOpen.blocked).toBe(true);
    expect(hitOpen.hitX).toBeGreaterThan(21.0);
    expect(hitOpen.distance).toBeGreaterThan(9.0);

    // Solid wall stops ray cleanly
    const hitWall = castAimRay(busMap, closedDoors, -21.5, -14.5, 1, 0, 20);
    expect(hitWall.blocked).toBe(true);
    expect(hitWall.hitX).toBeLessThanOrEqual(-14.5);

    // Freight Yard: chain_fence allows sight & bullets & castAimRay while blocking movement
    const freightMap = createFreightYardMap(42);
    const fence = freightMap.obstacles.find((o) => o.kind === 'chain_fence')!;
    expect(fence).toBeDefined();
    expect(fence.blocksMove).toBe(true);
    expect(fence.blocksSight).toBe(false);
    expect(fence.blocksBullet).toBe(false);

    const fenceRay = castAimRay(freightMap, freightMap.doors, fence.x, fence.z - 2.0, 0, 1, 4.0);
    expect(fenceRay.blocked).toBe(false);
    expect(fenceRay.distance).toBeCloseTo(4.0, 4);
    expect(
      hasLineOfSight(fence.x, fence.z - 2.0, fence.x, fence.z + 2.0, freightMap.obstacles, freightMap.doors),
    ).toBe(true);
    expect(
      raycastBullet(fence.x, fence.z - 2.0, fence.x, fence.z + 2.0, freightMap.obstacles, freightMap.doors).hit,
    ).toBe(false);

    // Freight Yard: gantry_pillar blocks castAimRay on pillar, passes cleanly through center arch (z=0)
    const pillar = freightMap.obstacles.find((o) => o.id === 'fy_gantry_pillar_n')!;
    expect(pillar.kind).toBe('gantry_pillar');
    expect(pillar.blocksMove).toBe(true);
    expect(pillar.blocksBullet).toBe(true);
    const pillarHit = castAimRay(freightMap, freightMap.doors, 10.0, pillar.z, 1, 0, 6.0);
    expect(pillarHit.blocked).toBe(true);
    expect(pillarHit.hitX).toBeCloseTo(pillar.x - pillar.halfW, 2);

    const archPass = castAimRay(freightMap, freightMap.doors, 10.0, 0.0, 1, 0, 6.0);
    expect(archPass.blocked).toBe(false);
  });

  it('verifies all 4 raid maps have unique named Boss, locked vault door, vault treasures, red barrels, and signature landmarks', () => {
    const configs: readonly {
      map: MapDef;
      bossKind: string;
      bossName: string;
      bossHp: number;
      vaultDoorId: string;
      vaultKeyId: string;
      minBarrels: number;
      landmarkKind?: ObstacleBox['kind'];
    }[] = [
      {
        map: createBusAlleyMap(2026),
        bossKind: 'captain_goose',
        bossName: '保安队长',
        bossHp: 240,
        vaultDoorId: 'door_office',
        vaultKeyId: 'office_key',
        minBarrels: 5,
      },
      {
        map: createFreightYardMap(2026),
        bossKind: 'harbor_juggernaut',
        bossName: '港务铁甲',
        bossHp: 300,
        vaultDoorId: 'fy_door_customs',
        vaultKeyId: 'port_key',
        minBarrels: 6,
        landmarkKind: 'gantry_pillar',
      },
      {
        map: createDesertDepotMap(2026),
        bossKind: 'desert_bandit',
        bossName: '荒漠匪首',
        bossHp: 280,
        vaultDoorId: 'dd_door_supply',
        vaultKeyId: 'office_key',
        minBarrels: 7,
        landmarkKind: 'fuel_canopy',
      },
      {
        map: createSnowOutpostMap(2026),
        bossKind: 'snow_sniper',
        bossName: '雪岭猎手',
        bossHp: 260,
        vaultDoorId: 'so_door_east',
        vaultKeyId: 'port_key',
        minBarrels: 4,
        landmarkKind: 'campfire',
      },
    ];

    for (const cfg of configs) {
      const bosses = cfg.map.initialEnemies.filter((e) => e.isBoss);
      expect(bosses.length).toBe(1);
      expect(bosses[0]!.bossKind).toBe(cfg.bossKind);
      expect(bosses[0]!.bossName).toBe(cfg.bossName);
      expect(bosses[0]!.maxHp).toBe(cfg.bossHp);

      const vaultDoor = cfg.map.doors.find((d) => d.id === cfg.vaultDoorId);
      expect(vaultDoor).toBeDefined();
      expect(vaultDoor!.lockedKeyId).toBe(cfg.vaultKeyId);
      expect(vaultDoor!.unlocked).toBe(false);
      expect(vaultDoor!.open).toBe(false);

      expect(cfg.map.barrels).toBeDefined();
      expect(cfg.map.barrels!.length).toBeGreaterThanOrEqual(cfg.minBarrels);
      for (const b of cfg.map.barrels!) {
        expect(b.radius).toBeCloseTo(0.48, 4);
        expect(b.hp).toBe(35);
        expect(b.maxHp).toBe(35);
      }

      if (cfg.landmarkKind) {
        expect(cfg.map.obstacles.some((o) => o.kind === cfg.landmarkKind)).toBe(true);
      }
    }

    // Verify guaranteed vault safes contain armor + gold
    const busSafe = createBusAlleyMap(2026).containers.find((c) => c.id === 'safe_office')!;
    expect(busSafe.slots.some((s) => s.itemId === 'armor_1' || s.itemId === 'armor_2')).toBe(true);
    const fySafe = createFreightYardMap(2026).containers.find((c) => c.id === 'fy_safe_customs')!;
    expect(fySafe.slots.some((s) => s.itemId === 'gpu_card')).toBe(true);
    expect(fySafe.slots.some((s) => s.itemId === 'armor_3')).toBe(true);
    const ddSafe = createDesertDepotMap(2026).containers.find((c) => c.id === 'dd_safe_supply')!;
    expect(ddSafe.slots.some((s) => s.itemId === 'armor_2')).toBe(true);
    expect(ddSafe.slots.some((s) => s.itemId === 'grenade')).toBe(true);
    const soSafe = createSnowOutpostMap(2026).containers.find((c) => c.id === 'so_safe_east')!;
    expect(soSafe.slots.some((s) => s.itemId === 'gold_egg')).toBe(true);
    expect(soSafe.slots.some((s) => s.itemId === 'armor_3')).toBe(true);
  });

  it('detonates red barrels when shot and triggers chain explosion on adjacent barrels within 4.2m', () => {
    const world = new GooseWorld(77, 'bus_alley', { weaponId: 'dmr' });
    // Walk down west lane toward ba_barrel_bus_1 (-5.2, 6.8) which sits 2.4m from ba_barrel_bus_2 (-5.2, 9.2)
    steerPlayerTo(world, [
      { x: -22.1, z: -9.5 },
      { x: -21.0, z: 2.5 },
      { x: -5.2, z: 2.5 },
    ]);

    const blastEvents: SimEvent[] = [];
    for (let i = 0; i < 40; i++) {
      blastEvents.push(
        ...world.step(DT, makeInput({ aimX: -5.2, aimZ: 6.8, firing: i === 0 })),
      );
      if (blastEvents.filter((e) => e.type === 'barrel_exploded').length >= 2) break;
    }

    const explodedIds = blastEvents
      .filter((e): e is Extract<SimEvent, { type: 'barrel_exploded' }> => e.type === 'barrel_exploded')
      .map((e) => e.barrelId);
    expect(explodedIds).toContain('ba_barrel_bus_1');
    expect(explodedIds).toContain('ba_barrel_bus_2');

    const snap = world.getSnapshot();
    expect(snap.barrels.find((b) => b.id === 'ba_barrel_bus_1')!.exploded).toBe(true);
    expect(snap.barrels.find((b) => b.id === 'ba_barrel_bus_2')!.exploded).toBe(true);
  });

  it('supports thrown grenades (starting >=1 even when loadout.grenades=0, 1.1s fuse, grenade_thrown/grenade_exploded, chains barrels)', () => {
    const world = new GooseWorld(88, 'bus_alley', { grenades: 0 });
    expect(world.getSnapshot().player.grenades).toBe(1);

    // Move near ba_barrel_bus_1 (-5.2, 6.8) and throw grenade via input.grenadePressed
    steerPlayerTo(world, [
      { x: -22.1, z: -9.5 },
      { x: -21.0, z: 2.5 },
      { x: -5.2, z: 2.5 },
    ]);

    const allEvents: SimEvent[] = [];
    allEvents.push(
      ...world.step(DT, makeInput({ aimX: -5.2, aimZ: 6.8, grenadePressed: true })),
    );
    expect(world.getSnapshot().player.grenades).toBe(0);
    expect(world.getSnapshot().grenades.length).toBe(1);
    expect(allEvents.some((e) => e.type === 'grenade_thrown')).toBe(true);

    // Step 1.2s for 1.1s fuse detonation
    for (let i = 0; i < 75; i++) {
      allEvents.push(...world.step(DT, IDLE_INPUT));
    }
    expect(allEvents.some((e) => e.type === 'grenade_exploded')).toBe(true);
    expect(allEvents.some((e) => e.type === 'barrel_exploded' && e.barrelId === 'ba_barrel_bus_1')).toBe(true);
    expect(world.getSnapshot().grenades.length).toBe(0);
  });

  it('enforces Armor Tier 1-3 real damage reduction, durability drain, and armor_broken at 0 durability', () => {
    const runHitTest = (armorTier: 0 | 1 | 2 | 3, armorDurability?: number) => {
      const world = new GooseWorld(606, 'bus_alley', { armorTier, armorDurability });
      steerPlayerTo(world, [
        { x: -22.1, z: -9.5 },
        { x: -21.0, z: 1.5 },
      ]);
      const collected: SimEvent[] = [];
      for (let i = 0; i < 360 && world.getSnapshot().phase === 'playing'; i++) {
        const snap = world.getSnapshot();
        const dog = snap.enemies.find((e) => e.id === 'dog_2' && e.alive);
        let inp = IDLE_INPUT;
        if (dog) {
          const dx = dog.x - snap.player.x;
          const dz = dog.z - snap.player.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 2.2) {
            inp = makeInput({ moveX: dx / dist, moveZ: dz / dist, aimX: dog.x, aimZ: dog.z });
          }
        }
        const evs = world.step(DT, inp);
        collected.push(...evs);
        if (evs.some((e) => e.type === 'hit_player')) {
          break;
        }
      }
      return { snap: world.getSnapshot(), events: collected };
    };

    const res0 = runHitTest(0);
    const res1 = runHitTest(1);
    const res2 = runHitTest(2);
    const res3 = runHitTest(3);

    const hit0 = res0.events.find((e): e is Extract<SimEvent, { type: 'hit_player' }> => e.type === 'hit_player')!;
    const hit1 = res1.events.find((e): e is Extract<SimEvent, { type: 'hit_player' }> => e.type === 'hit_player')!;
    const hit2 = res2.events.find((e): e is Extract<SimEvent, { type: 'hit_player' }> => e.type === 'hit_player')!;
    const hit3 = res3.events.find((e): e is Extract<SimEvent, { type: 'hit_player' }> => e.type === 'hit_player')!;

    expect(hit0.damage).toBe(14);
    expect(hit1.damage).toBeLessThan(hit0.damage);
    expect(hit2.damage).toBeLessThan(hit1.damage);
    expect(hit3.damage).toBeLessThan(hit2.damage);
    expect(hit3.armorAbsorbed).toBe(Math.round(14 * ARMOR_SPECS[3].damageReduction));
    const expectedDurLoss = Math.max(4, Math.round(14 * 0.78));
    expect(res3.snap.player.armorDurability).toBe(ARMOR_SPECS[3].maxDurability - expectedDurLoss);

    // Low durability armor shatters and emits armor_broken, resetting armorTier to 0
    const lowDurRes = runHitTest(2, 2);
    expect(lowDurRes.events.some((e) => e.type === 'armor_broken')).toBe(true);
    expect(lowDurRes.snap.player.armorTier).toBe(0);
    expect(lowDurRes.snap.player.armorDurability).toBe(0);
  });

  it('supports all 4 weapons (short_rifle, pump_shotgun, smg, dmr) and 3 mods (optic, extMag, silencer)', () => {
    const smgWorld = new GooseWorld(101, 'bus_alley', {
      weaponId: 'smg',
      mods: { optic: true, extMag: true, silencer: true },
    });
    const smgSnap = smgWorld.getSnapshot();
    expect(smgSnap.player.maxAmmo).toBe(
      Math.ceil(WEAPON_SPECS.smg.maxAmmo * (1 + WEAPON_MOD_SPECS.ext_mag.magBonusRatio)),
    );
    expect(smgSnap.visibility.sightRange).toBeCloseTo(
      16.5 + WEAPON_MOD_SPECS.optic.sightBonusMeters,
      4,
    );
    expect(smgSnap.player.spreadDeg).toBeCloseTo(
      WEAPON_SPECS.smg.baseSpreadDeg *
        WEAPON_MOD_SPECS.optic.spreadScale *
        WEAPON_MOD_SPECS.silencer.spreadScale,
      4,
    );

    const smgShotEvs = smgWorld.step(DT, makeInput({ aimX: -10, aimZ: -17, firing: true }));
    expect(smgShotEvs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'shot_fired', weaponId: 'smg', silenced: true }),
      ]),
    );
    const smgRipple = smgWorld.getSnapshot().ripples.find((r) => r.kind === 'gunshot')!;
    expect(smgRipple.maxRadius).toBeCloseTo(
      WEAPON_SPECS.smg.gunshotRadius * WEAPON_MOD_SPECS.silencer.noiseScale,
      4,
    );

    // DMR high damage, 2.0x crit, long range, slower cadence, +4.0m bare sight bonus
    const dmrWorld = new GooseWorld(102, 'bus_alley', { weaponId: 'dmr' });
    expect(dmrWorld.getSnapshot().player.maxAmmo).toBe(WEAPON_SPECS.dmr.maxAmmo);
    expect(dmrWorld.getSnapshot().visibility.sightRange).toBeCloseTo(16.5 + 4.0, 4);
    const dmrEvs = dmrWorld.step(DT, makeInput({ aimX: -10, aimZ: -17, firing: true }));
    expect(dmrEvs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'shot_fired', weaponId: 'dmr', silenced: false }),
      ]),
    );
    const dmrProj = dmrWorld.getSnapshot().projectiles[0]!;
    expect(dmrProj.damage).toBe(WEAPON_SPECS.dmr.damage);
    expect(dmrProj.critMultiplier).toBe(WEAPON_SPECS.dmr.critMultiplier);
  });

  it('performs atomic safebox moves/swaps/loot-to-safebox and 100% preserves safeboxItems on defeat', () => {
    const world = new GooseWorld(314, 'bus_alley', {
      safeboxMaxSlots: 1,
      armorTier: 2,
    });
    steerPlayerTo(world, [
      { x: -16.0, z: -17.2 },
      { x: -8.0, z: -17.2 },
    ]);
    expect(world.openContainer('crate_north')).toBe(true);
    for (let i = 0; i < 80; i++) {
      world.step(DT, IDLE_INPUT);
    }

    const crate = world.getSnapshot().containers.find((c) => c.id === 'crate_north')!;
    const slot1 = crate.slots[1]!; // bandage
    const slot2 = crate.slots[2]!; // normal item
    expect(slot1.revealed).toBe(true);
    expect(slot2.revealed).toBe(true);

    // Take slot1 directly into safebox -> returns immediate loot_taken event
    const safeTakeEvents = world.takeLootSlotToSafebox(slot1.uid);
    expect(safeTakeEvents.length).toBe(1);
    expect(safeTakeEvents[0]).toMatchObject({
      type: 'loot_taken',
      itemId: slot1.itemId,
      isCurrency: false,
    });
    expect(world.getSnapshot().player.safebox.length).toBe(1);
    expect(world.getSnapshot().player.safebox[0]!.uid).toBe(slot1.uid);

    // Take slot2 into bag, then atomic swap into full 1-slot safebox
    world.takeLootSlot('crate_north', slot2.uid);
    expect(world.moveBagToSafebox(slot2.uid)).toBe(true);
    const afterSwap = world.getSnapshot().player;
    expect(afterSwap.safebox.length).toBe(1);
    expect(afterSwap.safebox[0]!.uid).toBe(slot2.uid);
    expect(afterSwap.bag.length).toBe(1);
    expect(afterSwap.bag[0]!.uid).toBe(slot1.uid);

    // Move back to bag and return slot2 to safebox before defeat
    expect(world.moveSafeboxToBag(slot2.uid)).toBe(true);
    expect(world.getSnapshot().player.safebox.length).toBe(0);
    expect(world.moveBagToSafebox(slot2.uid)).toBe(true);
    world.closeContainer();

    // Walk into enemy fire until defeated
    steerPlayerTo(world, [
      { x: 11.8, z: -17.2 },
      { x: 11.8, z: -5.5 },
      { x: 10.2, z: -2.0 },
    ]);
    for (let i = 0; i < 1200 && world.getSnapshot().phase === 'playing'; i++) {
      const snap = world.getSnapshot();
      const nearest = snap.enemies
        .filter((e) => e.alive)
        .sort(
          (a, b) =>
            Math.hypot(a.x - snap.player.x, a.z - snap.player.z) -
            Math.hypot(b.x - snap.player.x, b.z - snap.player.z),
        )[0];
      if (nearest) {
        const dx = nearest.x - snap.player.x;
        const dz = nearest.z - snap.player.z;
        const dist = Math.hypot(dx, dz);
        world.step(
          DT,
          dist > 3.0 ? makeInput({ moveX: dx / dist, moveZ: dz / dist }) : IDLE_INPUT,
        );
      } else {
        world.step(DT, IDLE_INPUT);
      }
    }

    const defeatSnap = world.getSnapshot();
    expect(defeatSnap.phase).toBe('defeated');
    expect(defeatSnap.settlement!.items).toEqual([]);
    expect(defeatSnap.settlement!.safeboxItems.length).toBe(1);
    expect(defeatSnap.settlement!.safeboxItems[0]!.uid).toBe(slot2.uid);
    expect(defeatSnap.settlement!.armorTier).toBe(0);
    expect(defeatSnap.settlement!.armorDurability).toBe(0);
  });

  it('enforces atomic vault key door unlock (from bag or safebox) and denial without key via interactNearest()', () => {
    // 1. Without key -> denied, door stays closed
    const worldNoKey = new GooseWorld(55, 'bus_alley');
    steerPlayerTo(worldNoKey, [
      { x: -16.0, z: -17.4 },
      { x: 11.8, z: -17.4 },
      { x: 11.8, z: -12.9 },
    ]);
    expect(worldNoKey.getSnapshot().interactPrompt).toMatchObject({
      kind: 'door',
      targetId: 'door_office',
      actionLabel: '开锁',
      lockedKeyId: 'office_key',
    });
    const denyEvents = worldNoKey.interactNearest();
    expect(denyEvents).toEqual([
      expect.objectContaining({
        type: 'door_locked_deny',
        doorId: 'door_office',
        requiredKeyId: 'office_key',
      }),
    ]);
    expect(worldNoKey.getSnapshot().doors.find((d) => d.id === 'door_office')!.open).toBe(false);

    // 2. With office_key moved into safebox -> atomically consumes key, unlocks & opens door, records vaultsUnlocked
    const worldWithKey = new GooseWorld(55, 'bus_alley', { carriedKeys: ['office_key'] });
    const keyUid = worldWithKey.getSnapshot().player.bag[0]!.uid;
    expect(worldWithKey.moveBagToSafebox(keyUid)).toBe(true);
    expect(worldWithKey.getSnapshot().player.safebox.length).toBe(1);

    steerPlayerTo(worldWithKey, [
      { x: -16.0, z: -17.4 },
      { x: 11.8, z: -17.4 },
      { x: 11.8, z: -12.9 },
    ]);
    const unlockEvents = worldWithKey.interactNearest();
    expect(unlockEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'door_unlocked',
          doorId: 'door_office',
          keyId: 'office_key',
          mapId: 'bus_alley',
        }),
        expect.objectContaining({
          type: 'door_toggled',
          doorId: 'door_office',
          open: true,
        }),
      ]),
    );
    const unlockedSnap = worldWithKey.getSnapshot();
    expect(unlockedSnap.player.safebox.length).toBe(0);
    const door = unlockedSnap.doors.find((d) => d.id === 'door_office')!;
    expect(door.unlocked).toBe(true);
    expect(door.open).toBe(true);

    // Extract to verify vaultsUnlocked is recorded on RunSettlement
    steerPlayerTo(worldWithKey, [
      { x: 11.8, z: -18.8 },
      { x: 24.5, z: -21.6 },
      { x: 30.8, z: -21.8 },
    ]);
    for (let i = 0; i < 210 && worldWithKey.getSnapshot().phase === 'playing'; i++) {
      worldWithKey.step(DT, IDLE_INPUT);
    }
    expect(worldWithKey.getSnapshot().settlement!.vaultsUnlocked).toContain('bus_alley');
  });

  it('implements snow ice inertial sliding, desert 45s sandstorm cycle (33..45s), and 95s storm night ramp', () => {
    // 1. Snow Outpost frozen ice lake surface & inertial coasting
    const snowWorld = new GooseWorld(99, 'snow_outpost');
    expect(snowWorld.map.getSurfaceAt(4.0, 8.2)).toBe('ice');
    // Walk onto the frozen ice lake around (4.0, 8.2), routing cleanly around spawn cover & pines
    steerPlayerTo(snowWorld, [
      { x: -31.0, z: 3.5 },
      { x: -29.5, z: 10.5 },
      { x: -12.0, z: 11.2 },
      { x: 2.0, z: 11.2 },
      { x: 4.0, z: 8.2 },
    ]);
    expect(snowWorld.getSnapshot().player.surface).toBe('ice');
    expect(snowWorld.getSnapshot().player.onIce).toBe(true);

    // Accelerate east on ice then release keys -> must coast forward with inertia!
    for (let i = 0; i < 40; i++) {
      snowWorld.step(DT, makeInput({ moveX: 1, moveZ: 0 }));
    }
    const speedBeforeStop = Math.hypot(
      snowWorld.getSnapshot().player.vx,
      snowWorld.getSnapshot().player.vz,
    );
    expect(speedBeforeStop).toBeGreaterThan(5.0);

    snowWorld.step(DT, IDLE_INPUT);
    const speedAfter1FrameIdle = Math.hypot(
      snowWorld.getSnapshot().player.vx,
      snowWorld.getSnapshot().player.vz,
    );
    expect(speedAfter1FrameIdle).toBeGreaterThan(speedBeforeStop * 0.8);

    // 2. Desert Depot sandstorm cycle (0 before 33s, peaks at 1.0 around 39s reducing sightRange by 25%, returns to 0 after 45s)
    const desertWorld = new GooseWorld(100, 'desert_depot');
    const clearSight = desertWorld.getSnapshot().visibility.sightRange;
    expect(desertWorld.getSnapshot().sandstormIntensity).toBe(0);

    // Advance to 39s (in 0.1s steps -> 390 steps)
    for (let i = 0; i < 390; i++) {
      desertWorld.step(0.1, IDLE_INPUT);
    }
    const stormPeakSnap = desertWorld.getSnapshot();
    expect(stormPeakSnap.sandstormIntensity).toBeCloseTo(1.0, 3);
    expect(stormPeakSnap.visibility.sightRange).toBeCloseTo(clearSight * 0.75, 2);

    // Advance to 46s -> back to 0
    for (let i = 0; i < 70; i++) {
      desertWorld.step(0.1, IDLE_INPUT);
    }
    expect(desertWorld.getSnapshot().sandstormIntensity).toBe(0);

    // 3. 95s storm night ramp -> 0 at 94s, 0.5 at 105s, 1.0 at 116s+ with storm_phase events
    const stormEvents: SimEvent[] = [];
    // Currently at 46s; advance 48s to 94s
    for (let i = 0; i < 480; i++) {
      stormEvents.push(...desertWorld.step(0.1, IDLE_INPUT));
    }
    expect(desertWorld.getSnapshot().stormIntensity).toBe(0);

    // Advance 11s to 105s -> ~0.5
    for (let i = 0; i < 110; i++) {
      stormEvents.push(...desertWorld.step(0.1, IDLE_INPUT));
    }
    expect(desertWorld.getSnapshot().stormIntensity).toBeCloseTo(0.5, 2);

    // Advance 11s to 116s -> 1.0
    for (let i = 0; i < 110; i++) {
      stormEvents.push(...desertWorld.step(0.1, IDLE_INPUT));
    }
    expect(desertWorld.getSnapshot().stormIntensity).toBe(1);
    expect(stormEvents.some((e) => e.type === 'storm_phase')).toBe(true);
  });

  it('defeating named Boss emits boss_defeated, spawns drop box with vault key + gold, and records settlement.bossesDefeated', () => {
    const world = new GooseWorld(404, 'bus_alley', {
      weaponId: 'dmr',
      armorTier: 3,
      grenades: 3,
    });
    // Flank east along north lane and south into courtyard to engage boss_captain_goose
    steerPlayerTo(world, [
      { x: -16.0, z: -17.4 },
      { x: 11.5, z: -17.4 },
      { x: 11.5, z: -6.5 },
    ]);

    const battleEvents: SimEvent[] = [];
    for (let i = 0; i < 480 && world.getSnapshot().phase === 'playing'; i++) {
      const snap = world.getSnapshot();
      const boss = snap.enemies.find((e) => e.id === 'boss_captain_goose');
      if (!boss || !boss.alive) break;
      const dx = boss.x - snap.player.x;
      const dz = boss.z - snap.player.z;
      const dist = Math.hypot(dx, dz);
      const evs = world.step(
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
      battleEvents.push(...evs);
    }

    const bossDefeatedEv = battleEvents.find(
      (e): e is Extract<SimEvent, { type: 'boss_defeated' }> => e.type === 'boss_defeated',
    );
    expect(bossDefeatedEv).toBeDefined();
    expect(bossDefeatedEv!.bossKind).toBe('captain_goose');
    expect(bossDefeatedEv!.bossName).toBe('保安队长');

    const postSnap = world.getSnapshot();
    const bossDrop = postSnap.containers.find((c) => c.id === 'drop_boss_captain_goose');
    expect(bossDrop).toBeDefined();
    expect(bossDrop!.slots.some((s) => s.itemId === 'office_key')).toBe(true);
    expect(bossDrop!.slots.some((s) => s.itemId === 'gold_egg')).toBe(true);

    // Extract to verify bossesDefeated is recorded on RunSettlement
    steerPlayerTo(world, [
      { x: 11.5, z: -18.8 },
      { x: 24.5, z: -21.6 },
      { x: 30.8, z: -21.8 },
    ]);
    for (let i = 0; i < 210 && world.getSnapshot().phase === 'playing'; i++) {
      world.step(DT, IDLE_INPUT);
    }
    expect(world.getSnapshot().phase).toBe('extracted');
    expect(world.getSnapshot().settlement!.bossesDefeated).toContain('captain_goose');
  });

  // ============================================================================
  // Wave 3 Core Boundary & Integrity Tests (P0-2, P1-4, P1-5, P1-12, P2-1, P2-2)
  // ============================================================================

  it('blocks explosion damage across closed vault door / solid wall while dealing damage when door is open (P1-4)', () => {
    const seed = 1024;
    const approachAndThrow = (closeDoorAfterThrow: boolean) => {
      const world = new GooseWorld(seed, 'bus_alley', {
        carriedKeys: ['office_key'],
        grenades: 1,
      });
      // Walk to guardhouse door, unlock & open it, step just inside at (14.4, -12.9)
      steerPlayerTo(world, [
        { x: -16.0, z: -17.4 },
        { x: 11.8, z: -17.4 },
        { x: 11.8, z: -12.9 },
      ]);
      expect(world.toggleDoor('door_office').some((e) => e.type === 'door_unlocked')).toBe(true);
      steerPlayerTo(world, [{ x: 14.6, z: -12.9 }]);
      expect(world.getSnapshot().player.x).toBeGreaterThan(14.0);

      // Throw grenade west through the open doorway to (12.0, -12.9) (~2.6m away, well within 4.0m blast radius)
      const throwEvs = world.throwGrenade(12.0, -12.9);
      expect(throwEvs.some((e) => e.type === 'grenade_thrown')).toBe(true);

      if (closeDoorAfterThrow) {
        const closeEvs = world.toggleDoor('door_office');
        expect(closeEvs).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ type: 'door_toggled', doorId: 'door_office', open: false }),
          ]),
        );
      }

      // Step 1.25s until grenade detonates
      const allEvs: SimEvent[] = [];
      for (let i = 0; i < 75; i++) {
        allEvs.push(...world.step(DT, IDLE_INPUT));
      }
      return { snap: world.getSnapshot(), events: allEvs };
    };

    const closedRes = approachAndThrow(true);
    const openRes = approachAndThrow(false);

    expect(closedRes.events.some((e) => e.type === 'grenade_exploded')).toBe(true);
    expect(openRes.events.some((e) => e.type === 'grenade_exploded')).toBe(true);

    // Closed metal vault door MUST block explosion blast completely
    expect(closedRes.events.some((e) => e.type === 'hit_player')).toBe(false);
    expect(closedRes.snap.player.hp).toBe(closedRes.snap.player.maxHp);

    // Open doorway lets the identical explosion damage the player cleanly
    expect(openRes.events.some((e) => e.type === 'hit_player')).toBe(true);
    expect(openRes.snap.player.hp).toBeLessThan(openRes.snap.player.maxHp);
  });

  it('rejects remote or closed-container looting in takeLootSlot & takeLootSlotToSafebox (P1-5)', () => {
    const world = new GooseWorld(314, 'bus_alley');
    steerPlayerTo(world, [
      { x: -16.0, z: -17.2 },
      { x: -8.0, z: -17.2 },
    ]);

    expect(world.openContainer('crate_north')).toBe(true);
    for (let i = 0; i < 50; i++) {
      world.step(DT, IDLE_INPUT);
    }
    const crate = world.getSnapshot().containers.find((c) => c.id === 'crate_north')!;
    const cashSlot = crate.slots.find((s) => s.itemId === 'cash' && s.revealed)!;
    const itemSlot = crate.slots.find((s) => s.itemId !== 'cash' && s.revealed)!;

    // 1. Close container while still nearby -> both take methods must reject
    world.closeContainer();
    expect(world.takeLootSlot('crate_north', cashSlot.uid)).toEqual([]);
    expect(world.takeLootSlotToSafebox(itemSlot.uid, 'crate_north')).toEqual([]);
    expect(world.getSnapshot().player.cash).toBe(0);
    expect(world.getSnapshot().player.safebox.length).toBe(0);

    // 2. Open container, pass a different remote containerId / remote slotUid -> rejected (no map-wide scan!)
    expect(world.openContainer('crate_north')).toBe(true);
    const remoteCrate = world.getSnapshot().containers.find((c) => c.id !== 'crate_north')!;
    const remoteSlot = remoteCrate.slots[0]!;
    expect(world.takeLootSlot(remoteCrate.id, remoteSlot.uid)).toEqual([]);
    expect(world.takeLootSlotToSafebox(remoteSlot.uid, remoteCrate.id)).toEqual([]);
    expect(world.takeLootSlotToSafebox(remoteSlot.uid)).toEqual([]);

    // 3. Walk > 4.2m away -> auto-closed and remote looting strictly rejected
    steerPlayerTo(world, [{ x: -2.8, z: -17.2 }]);
    expect(world.getSnapshot().player.openContainerId).toBeNull();
    expect(world.takeLootSlot('crate_north', cashSlot.uid)).toEqual([]);
    expect(world.takeLootSlotToSafebox(itemSlot.uid, 'crate_north')).toEqual([]);
  });

  it('supports carriedMedkits in LoadoutConfig and full public applyLoadout() derived-stat sync (P0-2 & P1-12)', () => {
    const world = new GooseWorld(77, 'bus_alley', {
      carriedKeys: ['office_key'],
      carriedMedkits: 1,
    });
    const initSnap = world.getSnapshot();
    expect(initSnap.player.bag.map((b) => b.itemId)).toEqual(['office_key', 'medkit']);
    expect(world.getLoadout().carriedMedkits).toBe(1);

    // Public applyLoadout() synchronously updates weapon, mods, ammo, reload, spread, armor, capacities, cosmetic & vision
    world.applyLoadout({
      weaponId: 'smg',
      mods: { optic: true, extMag: true, silencer: true },
      armorTier: 3,
      armorDurability: 92,
      bagMaxSlots: 12,
      safeboxMaxSlots: 2,
      grenades: 2,
      cosmetic: { featherColor: 'charcoal', helmetStyle: 'bucket' },
    });

    const synced = world.getSnapshot();
    const expectedMaxAmmo = Math.ceil(
      WEAPON_SPECS.smg.maxAmmo * (1 + WEAPON_MOD_SPECS.ext_mag.magBonusRatio),
    );
    expect(synced.player.weaponId).toBe('smg');
    expect(synced.player.mods).toEqual({ optic: true, extMag: true, silencer: true });
    expect(synced.player.maxAmmo).toBe(expectedMaxAmmo);
    expect(synced.player.ammo).toBe(expectedMaxAmmo);
    expect(synced.player.reloadDuration).toBeCloseTo(WEAPON_SPECS.smg.reloadDuration, 4);
    expect(synced.player.spreadDeg).toBeCloseTo(
      WEAPON_SPECS.smg.baseSpreadDeg *
        WEAPON_MOD_SPECS.optic.spreadScale *
        WEAPON_MOD_SPECS.silencer.spreadScale,
      4,
    );
    expect(synced.player.armorTier).toBe(3);
    expect(synced.player.armorDurability).toBe(92);
    expect(synced.player.armorMaxDurability).toBe(ARMOR_SPECS[3].maxDurability);
    expect(synced.player.bagMaxSlots).toBe(12);
    expect(synced.player.safeboxMaxSlots).toBe(2);
    expect(synced.player.grenades).toBe(2);
    expect(synced.player.cosmetic).toEqual({ featherColor: 'charcoal', helmetStyle: 'bucket' });
    expect(synced.visibility.sightRange).toBeCloseTo(
      16.5 + WEAPON_MOD_SPECS.optic.sightBonusMeters,
      4,
    );
  });

  it('adds physical collision boxes for hideout merchant stall & mirror without blocking interaction (P2-1)', () => {
    const map = createHideoutYardMap();
    const merchantBox = map.obstacles.find((o) => o.id === 'hideout_merchant_stall');
    const mirrorBox = map.obstacles.find((o) => o.id === 'hideout_mirror_stand');
    expect(merchantBox).toBeDefined();
    expect(merchantBox!.blocksMove).toBe(true);
    expect(mirrorBox).toBeDefined();
    expect(mirrorBox!.blocksMove).toBe(true);

    const world = new GooseWorld(20260417, 'hideout_yard');
    // Attempt to walk straight through the mirror stand at (5.35, 2.35) -> player must be blocked outside box
    steerPlayerTo(
      world,
      [
        { x: 4.3, z: 2.2 },
        { x: 5.35, z: 2.35 },
      ],
      180,
    );
    const snapMirror = world.getSnapshot();
    expect(snapMirror.player.x).toBeLessThan(mirrorBox!.x - mirrorBox!.halfW);
    expect(snapMirror.interactPrompt?.kind).toBe('mirror');

    // Attempt to walk straight into merchant stall at (-5.05, 3.62) -> player must be blocked outside box
    steerPlayerTo(
      world,
      [
        { x: 0.0, z: 2.5 },
        { x: -4.2, z: 2.8 },
        { x: -5.05, z: 3.62 },
      ],
      240,
    );
    const snapMerchant = world.getSnapshot();
    const insideMerchant =
      Math.abs(snapMerchant.player.x - merchantBox!.x) < merchantBox!.halfW &&
      Math.abs(snapMerchant.player.z - merchantBox!.z) < merchantBox!.halfD;
    expect(insideMerchant).toBe(false);
    expect(snapMerchant.interactPrompt?.kind).toBe('merchant');
  });

  it('emits loot_taken when picking up grenades into grenade stock even when bag is completely full (P2-2)', () => {
    // 1-slot bag pre-filled with 1 carried medkit (full bag), 2 grenades (room for 1 more)
    const world = new GooseWorld(55, 'bus_alley', {
      bagMaxSlots: 1,
      carriedMedkits: 1,
      grenades: 2,
      armorTier: 3,
    });
    expect(world.getSnapshot().player.bag.length).toBe(1);
    expect(world.getSnapshot().player.grenades).toBe(2);

    // Walk to bus_alley south shed military box at (-3.6, 21.8) via door_shed (-0.5, 17.3)
    steerPlayerTo(world, [
      { x: -22.1, z: -9.5 },
      { x: -21.0, z: 10.5 },
      { x: -12.0, z: 13.5 },
      { x: -0.5, z: 14.5 },
      { x: -0.5, z: 16.0 },
    ]);
    expect(world.toggleDoor('door_shed').some((e) => e.type === 'door_toggled')).toBe(true);
    steerPlayerTo(world, [
      { x: -0.5, z: 20.5 },
      { x: -2.8, z: 21.0 },
    ]);
    expect(world.openContainer('milbox_shed')).toBe(true);
    for (let i = 0; i < 60; i++) {
      world.step(DT, IDLE_INPUT);
    }
    const milbox = world.getSnapshot().containers.find((c) => c.id === 'milbox_shed')!;
    const grenSlot = milbox.slots.find((s) => s.itemId === 'grenade' && s.revealed)!;
    expect(grenSlot).toBeDefined();

    const evs = world.takeLootSlot('milbox_shed', grenSlot.uid);
    expect(evs.length).toBe(1);
    expect(evs[0]).toMatchObject({ type: 'loot_taken', itemId: 'grenade' });
    expect(world.getSnapshot().player.grenades).toBe(3);
  });

  // ============================================================================
  // Wave 4 Balance, Fast-Loot Hysteresis, Breakable Armor & 4-Map Spawn Landmark Tests
  // ============================================================================

  it('Wave 4: guarantees 3.4m prompt, 3.2m+ open, 4.2m auto-close hysteresis, and 0.18-0.22s / 0.58-0.65s reveal speeds', () => {
    for (const id of ALL_ITEM_IDS) {
      const def = ITEM_DEFS[id];
      if (def.rarity === 'gold') {
        expect(def.revealSec).toBeGreaterThanOrEqual(0.58);
        expect(def.revealSec).toBeLessThanOrEqual(0.65);
      } else {
        expect(def.revealSec).toBeGreaterThanOrEqual(0.18);
        expect(def.revealSec).toBeLessThanOrEqual(0.22);
      }
    }

    const world = new GooseWorld(314, 'bus_alley');
    // crate_north sits at (-7.5, -17.2). Walk to (-10.2, -17.2) so player stops ~3.1m away (within 3.2m/3.4m!)
    steerPlayerTo(world, [
      { x: -16.0, z: -17.2 },
      { x: -10.2, z: -17.2 },
    ]);
    const snap = world.getSnapshot();
    const dist = Math.hypot(snap.player.x - -7.5, snap.player.z - -17.2);
    expect(dist).toBeGreaterThan(2.5);
    expect(dist).toBeLessThanOrEqual(3.4);
    expect(snap.interactPrompt).toMatchObject({
      kind: 'container',
      targetId: 'crate_north',
      actionLabel: '翻箱',
    });
    expect(world.openContainer('crate_north')).toBe(true);
    expect(world.getSnapshot().player.openContainerId).toBe('crate_north');
  });

  it('Wave 4: enforces 4-weapon specialization and breaks full Tier-1/2/3 armor before player death in real firefights', () => {
    expect(WEAPON_SPECS.short_rifle).toMatchObject({
      damage: 26,
      fireInterval: 0.14,
      maxAmmo: 18,
      range: 18,
      moveSpeedScale: 1.0,
    });
    expect(WEAPON_SPECS.pump_shotgun).toMatchObject({
      damage: 19,
      pellets: 5,
      fireInterval: 0.58,
      maxAmmo: 6,
      range: 11.5,
    });
    expect(WEAPON_SPECS.pump_shotgun.damage * WEAPON_SPECS.pump_shotgun.pellets).toBe(95);
    expect(WEAPON_SPECS.smg).toMatchObject({
      damage: 14,
      fireInterval: 0.072,
      maxAmmo: 28,
      range: 11.5,
      moveSpeedScale: 1.08,
    });
    expect(WEAPON_SPECS.dmr).toMatchObject({
      damage: 62,
      fireInterval: 0.42,
      maxAmmo: 10,
      range: 25,
      critMultiplier: 2.0,
    });

    // Full-durability Tier-1 armor genuinely shatters BEFORE player dies in live combat
    const world = new GooseWorld(606, 'bus_alley', { armorTier: 1 });
    steerPlayerTo(world, [
      { x: -22.1, z: -9.5 },
      { x: -21.0, z: 1.5 },
    ]);
    let armorBrokeWhileAlive = false;
    for (let i = 0; i < 600 && world.getSnapshot().phase === 'playing'; i++) {
      const snap = world.getSnapshot();
      const dog = snap.enemies.find((e) => e.id === 'dog_2' && e.alive);
      let inp = IDLE_INPUT;
      if (dog) {
        const dx = dog.x - snap.player.x;
        const dz = dog.z - snap.player.z;
        const d = Math.hypot(dx, dz);
        if (d > 2.5) {
          inp = makeInput({ moveX: dx / d, moveZ: dz / d, aimX: dog.x, aimZ: dog.z });
        }
      }
      const evs = world.step(DT, inp);
      if (evs.some((e) => e.type === 'armor_broken')) {
        const afterSnap = world.getSnapshot();
        expect(afterSnap.player.alive).toBe(true);
        expect(afterSnap.player.hp).toBeGreaterThan(0);
        expect(afterSnap.player.armorTier).toBe(0);
        armorBrokeWhileAlive = true;
        break;
      }
    }
    expect(armorBrokeWhileAlive).toBe(true);
  });

  it('Wave 4: verifies 22m extraction beacon sound ripple, 9-11 enemies per map, and <=16m first-screen distinct landmarks on all 4 maps', () => {
    // 1. Extraction emits 22m gunshot-class sound ripple on tick
    const extWorld = new GooseWorld(809, 'bus_alley');
    steerPlayerTo(extWorld, [
      { x: -16.0, z: -17.6 },
      { x: 10.5, z: -18.8 },
      { x: 24.5, z: -21.6 },
      { x: 30.8, z: -21.8 },
    ]);
    const snapExt = extWorld.getSnapshot();
    expect(
      snapExt.ripples.some((r) => r.faction === 'player' && r.kind === 'gunshot' && r.maxRadius === 22),
    ).toBe(true);

    // 2. All 4 maps have 9..11 enemies (including 1 Boss) and distinct landmarks within <= 16m of playerSpawn
    const nearSpawn = (map: MapDef, kinds: readonly ObstacleBox['kind'][]) =>
      map.obstacles.some(
        (o) =>
          kinds.includes(o.kind) &&
          Math.hypot(o.x - map.playerSpawn.x, o.z - map.playerSpawn.z) <= 16.0,
      );

    const bus = createBusAlleyMap(2026);
    expect(bus.initialEnemies.length).toBeGreaterThanOrEqual(9);
    expect(bus.initialEnemies.length).toBeLessThanOrEqual(11);
    expect(nearSpawn(bus, ['bus_teal'])).toBe(true);
    expect(nearSpawn(bus, ['brick_wall'])).toBe(true);
    expect(
      bus.barrels!.some((b) => Math.hypot(b.x - bus.playerSpawn.x, b.z - bus.playerSpawn.z) <= 16.0),
    ).toBe(true);

    const freight = createFreightYardMap(2026);
    expect(freight.initialEnemies.length).toBeGreaterThanOrEqual(9);
    expect(freight.initialEnemies.length).toBeLessThanOrEqual(11);
    expect(nearSpawn(freight, ['gantry_pillar'])).toBe(true);
    expect(nearSpawn(freight, ['chain_fence'])).toBe(true);
    expect(nearSpawn(freight, ['container_yellow', 'container_rust'])).toBe(true);
    expect(
      freight.barrels!.some(
        (b) => Math.hypot(b.x - freight.playerSpawn.x, b.z - freight.playerSpawn.z) <= 16.0,
      ),
    ).toBe(true);

    const desert = createDesertDepotMap(2026);
    expect(desert.initialEnemies.length).toBeGreaterThanOrEqual(9);
    expect(desert.initialEnemies.length).toBeLessThanOrEqual(11);
    expect(nearSpawn(desert, ['fuel_canopy'])).toBe(true);
    expect(nearSpawn(desert, ['sandbag'])).toBe(true);
    expect(nearSpawn(desert, ['brick_wall'])).toBe(true);
    expect(
      desert.barrels!.filter(
        (b) => Math.hypot(b.x - desert.playerSpawn.x, b.z - desert.playerSpawn.z) <= 16.0,
      ).length,
    ).toBeGreaterThanOrEqual(3);

    const snow = createSnowOutpostMap(2026);
    expect(snow.initialEnemies.length).toBeGreaterThanOrEqual(9);
    expect(snow.initialEnemies.length).toBeLessThanOrEqual(11);
    expect(nearSpawn(snow, ['campfire'])).toBe(true);
    expect(nearSpawn(snow, ['brick_wall'])).toBe(true);
    expect(nearSpawn(snow, ['pine_tree'])).toBe(true);
    // Sparkling ice pond within <= 12m of spawn
    expect(snow.getSurfaceAt(-32.5, -10.2)).toBe('ice');
    expect(Math.hypot(-32.5 - snow.playerSpawn.x, -10.2 - snow.playerSpawn.z)).toBeLessThanOrEqual(12.0);
  });

  it('reveals multi-slot containers concurrently (normal <= 0.25s, all slots including gold <= 0.65s)', () => {
    const world = new GooseWorld(314, 'bus_alley');
    steerPlayerTo(world, [
      { x: -16.0, z: -17.2 },
      { x: -8.0, z: -17.2 },
    ]);
    expect(world.openContainer('crate_north')).toBe(true);

    // Step 0.25s -> all normal slots reveal concurrently without sequential stall
    for (let i = 0; i < 15; i++) {
      world.step(DT, IDLE_INPUT);
    }
    const crateMid = world.getSnapshot().containers.find((c) => c.id === 'crate_north')!;
    const revealedMid = crateMid.slots.filter((s) => s.revealed).length;
    expect(revealedMid).toBeGreaterThanOrEqual(2);

    // Step to 0.65s total -> every slot (even gold) is fully revealed
    for (let i = 0; i < 25; i++) {
      world.step(DT, IDLE_INPUT);
    }
    const crateDone = world.getSnapshot().containers.find((c) => c.id === 'crate_north')!;
    expect(crateDone.slots.every((s) => s.revealed)).toBe(true);
  });

  // ============================================================================
  // Iter 6 Audit Regression Coverage (P0-01, P0-02, P1-04, Armor T1-T3, Boss Crate)
  // ============================================================================

  it('Iter 6: Boss Crate (头目箱) reveals normal slots (~0.2s) before gold/key slots (~0.6s), completes <= 0.65s, and emits loot_revealed once per slot', () => {
    const world = new GooseWorld(404, 'bus_alley', {
      weaponId: 'dmr',
      armorTier: 3,
      grenades: 3,
    });
    steerPlayerTo(world, [
      { x: -16.0, z: -17.4 },
      { x: 11.5, z: -17.4 },
      { x: 11.5, z: -6.5 },
    ]);

    for (let i = 0; i < 480 && world.getSnapshot().phase === 'playing'; i++) {
      const snap = world.getSnapshot();
      const boss = snap.enemies.find((e) => e.id === 'boss_captain_goose');
      if (!boss || !boss.alive) break;
      const dx = boss.x - snap.player.x;
      const dz = boss.z - snap.player.z;
      const dist = Math.hypot(dx, dz);
      world.step(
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

    const bossDropBefore = world
      .getSnapshot()
      .containers.find((c) => c.id === 'drop_boss_captain_goose');
    expect(bossDropBefore).toBeDefined();
    expect(bossDropBefore!.label).toBe('头目箱');
    expect(bossDropBefore!.slots.map((s) => s.itemId)).toEqual([
      'office_key',
      'gold_egg',
      'cash',
      'medkit',
    ]);

    // Walk up to Boss Crate and open it
    steerPlayerTo(world, [{ x: bossDropBefore!.x, z: bossDropBefore!.z }], 600);
    expect(world.openContainer('drop_boss_captain_goose')).toBe(true);

    // Collect all loot_revealed events across the reveal lifecycle
    const revealEvents: Extract<SimEvent, { type: 'loot_revealed' }>[] = [];

    // Step 0.25s (15 frames): normal slots (cash 0.18s, medkit 0.22s) MUST be revealed,
    // while gold/key slots (office_key 0.58s, gold_egg 0.65s) MUST still be unrevealed!
    for (let i = 0; i < 15; i++) {
      const evs = world.step(DT, IDLE_INPUT);
      for (const ev of evs) {
        if (ev.type === 'loot_revealed' && ev.containerId === 'drop_boss_captain_goose') {
          revealEvents.push(ev);
        }
      }
    }

    const midCrate = world
      .getSnapshot()
      .containers.find((c) => c.id === 'drop_boss_captain_goose')!;
    expect(midCrate.slots[0]!.revealed).toBe(false); // office_key (0.58s)
    expect(midCrate.slots[1]!.revealed).toBe(false); // gold_egg (0.65s)
    expect(midCrate.slots[2]!.revealed).toBe(true); // cash (0.18s)
    expect(midCrate.slots[3]!.revealed).toBe(true); // medkit (0.22s)

    // Step 0.40s more (24 frames -> 39 frames = 0.65s total): ALL 4 slots MUST be revealed!
    for (let i = 0; i < 24; i++) {
      const evs = world.step(DT, IDLE_INPUT);
      for (const ev of evs) {
        if (ev.type === 'loot_revealed' && ev.containerId === 'drop_boss_captain_goose') {
          revealEvents.push(ev);
        }
      }
    }

    const doneCrate = world
      .getSnapshot()
      .containers.find((c) => c.id === 'drop_boss_captain_goose')!;
    expect(doneCrate.slots.every((s) => s.revealed)).toBe(true);

    // Extra ticks must NOT emit duplicate loot_revealed events
    for (let i = 0; i < 10; i++) {
      const evs = world.step(DT, IDLE_INPUT);
      for (const ev of evs) {
        if (ev.type === 'loot_revealed' && ev.containerId === 'drop_boss_captain_goose') {
          revealEvents.push(ev);
        }
      }
    }
    expect(revealEvents.length).toBe(4);
    expect(new Set(revealEvents.map((e) => e.slotUid)).size).toBe(4);
  });

  it('Iter 6: verifies Tier-1, Tier-2, AND Tier-3 armor damage reduction scaling and shatter-before-death in live combat', () => {
    const results: Record<1 | 2 | 3, { firstHitDamage: number; firstHitAbsorbed: number; hpOnBreak: number }> = {
      1: { firstHitDamage: 0, firstHitAbsorbed: 0, hpOnBreak: 0 },
      2: { firstHitDamage: 0, firstHitAbsorbed: 0, hpOnBreak: 0 },
      3: { firstHitDamage: 0, firstHitAbsorbed: 0, hpOnBreak: 0 },
    };

    for (const tier of [1, 2, 3] as const) {
      const world = new GooseWorld(606, 'bus_alley', { armorTier: tier });
      expect(world.getSnapshot().player.armorTier).toBe(tier);
      expect(world.getSnapshot().player.armorDurability).toBe(ARMOR_SPECS[tier].maxDurability);

      steerPlayerTo(world, [
        { x: -22.1, z: -9.5 },
        { x: -21.0, z: 1.5 },
      ]);

      let sawFirstHit = false;
      let brokeWhileAlive = false;

      for (let i = 0; i < 1200 && world.getSnapshot().phase === 'playing'; i++) {
        const snap = world.getSnapshot();
        const dog = snap.enemies.find((e) => e.id === 'dog_2' && e.alive);
        let inp = IDLE_INPUT;
        if (dog) {
          const dx = dog.x - snap.player.x;
          const dz = dog.z - snap.player.z;
          const d = Math.hypot(dx, dz);
          if (d > 2.5) {
            inp = makeInput({ moveX: dx / d, moveZ: dz / d, aimX: dog.x, aimZ: dog.z });
          }
        }
        const evs = world.step(DT, inp);
        for (const ev of evs) {
          if (!sawFirstHit && ev.type === 'hit_player') {
            sawFirstHit = true;
            results[tier].firstHitDamage = ev.damage;
            results[tier].firstHitAbsorbed = ev.armorAbsorbed ?? 0;
          }
          if (ev.type === 'armor_broken') {
            const afterSnap = world.getSnapshot();
            expect(afterSnap.player.alive).toBe(true);
            expect(afterSnap.player.hp).toBeGreaterThan(0);
            expect(afterSnap.player.armorTier).toBe(0);
            expect(afterSnap.player.armorDurability).toBe(0);
            results[tier].hpOnBreak = afterSnap.player.hp;
            brokeWhileAlive = true;
          }
        }
        if (brokeWhileAlive) break;
      }

      expect(sawFirstHit).toBe(true);
      expect(brokeWhileAlive).toBe(true);
    }

    // Higher tier strictly absorbs more damage per hit and reduces HP damage taken
    expect(results[1].firstHitAbsorbed).toBeGreaterThan(0);
    expect(results[2].firstHitAbsorbed).toBeGreaterThan(results[1].firstHitAbsorbed);
    expect(results[3].firstHitAbsorbed).toBeGreaterThan(results[2].firstHitAbsorbed);
    expect(results[3].firstHitDamage).toBeLessThan(results[2].firstHitDamage);
    expect(results[2].firstHitDamage).toBeLessThan(results[1].firstHitDamage);
  });

  it('Iter 6: propagates custom LoadoutConfig.runId to settlement, keeps open container on repeat interactNearest, and enforces atomic safebox take when full', () => {
    // 1. Custom runId propagation on constructor and reset
    const world = new GooseWorld(808, 'bus_alley', { runId: 'run_42_808' });
    const extractRoute = [
      { x: -16.0, z: -17.6 },
      { x: 10.5, z: -18.8 },
      { x: 24.5, z: -21.6 },
      { x: 30.8, z: -21.8 },
    ];
    steerPlayerTo(world, extractRoute);
    for (let i = 0; i < 210 && world.getSnapshot().phase === 'playing'; i++) {
      world.step(DT, IDLE_INPUT);
    }
    expect(world.getSnapshot().phase).toBe('extracted');
    expect(world.getSnapshot().settlement!.runId).toBe('run_42_808');

    // Reset with new custom runId
    world.reset(808, 'bus_alley', { runId: 'run_43_808' });
    steerPlayerTo(world, extractRoute);
    for (let i = 0; i < 210 && world.getSnapshot().phase === 'playing'; i++) {
      world.step(DT, IDLE_INPUT);
    }
    expect(world.getSnapshot().settlement!.runId).toBe('run_43_808');

    // Reset without loadout must NOT reuse stale custom runId
    world.reset(808, 'bus_alley');
    steerPlayerTo(world, extractRoute);
    for (let i = 0; i < 210 && world.getSnapshot().phase === 'playing'; i++) {
      world.step(DT, IDLE_INPUT);
    }
    expect(world.getSnapshot().settlement!.runId).not.toBe('run_43_808');

    // 2. Repeated interactNearest() on open container keeps it open (P0-01) & atomic full-safebox + full-bag rejection (P1-04)
    const lootWorld = new GooseWorld(314, 'bus_alley', {
      bagMaxSlots: 1,
      safeboxMaxSlots: 1,
      carriedMedkits: 1,
    });
    steerPlayerTo(lootWorld, [
      { x: -16.0, z: -17.2 },
      { x: -8.0, z: -17.2 },
    ]);
    const openEvs = lootWorld.interactNearest();
    expect(openEvs.some((e) => e.type === 'container_opened')).toBe(true);
    expect(lootWorld.getSnapshot().player.openContainerId).toBe('crate_north');

    // Repeat interactNearest() MUST NOT close container
    expect(lootWorld.interactNearest()).toEqual([]);
    expect(lootWorld.getSnapshot().player.openContainerId).toBe('crate_north');

    for (let i = 0; i < 50; i++) {
      lootWorld.step(DT, IDLE_INPUT);
    }
    const crate = lootWorld.getSnapshot().containers.find((c) => c.id === 'crate_north')!;
    const nonCashSlots = crate.slots.filter((s) => s.itemId !== 'cash' && s.revealed);
    expect(nonCashSlots.length).toBeGreaterThanOrEqual(2);

    // Fill safebox (bag is already full with 1/1 carried medkit)
    expect(lootWorld.takeLootSlotToSafebox(nonCashSlots[0]!.uid).length).toBe(1);
    expect(lootWorld.getSnapshot().player.safebox.length).toBe(1);
    expect(lootWorld.getSnapshot().player.bag.length).toBe(1);

    // Now BOTH safebox and bag are full -> takeLootSlotToSafebox MUST fail atomically without modifying bag/safebox/slot
    const rejected = lootWorld.takeLootSlotToSafebox(nonCashSlots[1]!.uid);
    expect(rejected).toEqual([]);
    const afterReject = lootWorld.getSnapshot();
    expect(afterReject.player.safebox.length).toBe(1);
    expect(afterReject.player.bag.length).toBe(1);
    expect(
      afterReject.containers
        .find((c) => c.id === 'crate_north')!
        .slots.find((s) => s.uid === nonCashSlots[1]!.uid)!.taken,
    ).toBe(false);
  });

  it('blocks walking through all hideout courtyard furniture footprints with height <= 1.0 while keeping >= 0.9m interact margin', () => {
    const map = createHideoutYardMap();
    const propColliders = map.obstacles.filter((o) => o.kind !== 'brick_wall');
    expect(propColliders.length).toBeGreaterThanOrEqual(4);

    for (const prop of propColliders) {
      expect(prop.height, `${prop.id} height must be <= 1.0`).toBeLessThanOrEqual(1.0);
      expect(prop.blocksSight, `${prop.id} must not block sight`).toBe(false);
      expect(prop.blocksBullet, `${prop.id} must not block bullets`).toBe(false);
      expect(prop.blocksMove, `${prop.id} must block walking`).toBe(true);

      const dxSpawn = Math.max(0, Math.abs(map.playerSpawn.x - prop.x) - prop.halfW);
      const dzSpawn = Math.max(0, Math.abs(map.playerSpawn.z - prop.z) - prop.halfD);
      expect(Math.hypot(dxSpawn, dzSpawn), `${prop.id} must keep spawn clear`).toBeGreaterThan(1.5);
    }

    const targets = [
      { kind: 'stash', stationId: 'station_stash', colliderId: 'hideout_stash_locker', fx: -4.4, fz: -1.1 },
      { kind: 'workbench', stationId: 'station_workbench', colliderId: 'hideout_workbench_desk', fx: 3.6, fz: -2.4 },
      { kind: 'merchant', stationId: 'station_merchant', colliderId: 'hideout_merchant_stall', fx: -5.15, fz: 3.78 },
      { kind: 'mirror', stationId: 'station_mirror', colliderId: 'hideout_mirror_stand', fx: 5.36, fz: 2.38 },
      { kind: 'deploy_gate', stationId: 'station_deploy', colliderId: 'hideout_deploy_gate', fx: 0.0, fz: -5.15 },
    ] as const;

    for (const t of targets) {
      const world = new GooseWorld(20260417, 'hideout_yard');
      expect(world.getSnapshot().interactPrompt).toBeNull();

      const collider = map.obstacles.find((o) => o.id === t.colliderId);
      expect(collider, `missing collider ${t.colliderId}`).toBeDefined();
      const box = collider!;
      const station = map.stations.find((s) => s.id === t.stationId)!;

      let minDistToFurnitureCenter = Infinity;
      for (let step = 0; step < 95; step++) {
        const snap = world.getSnapshot();
        const dx = t.fx - snap.player.x;
        const dz = t.fz - snap.player.z;
        const dist = Math.hypot(dx, dz);
        if (dist < minDistToFurnitureCenter) {
          minDistToFurnitureCenter = dist;
        }
        world.step(
          DT,
          makeInput({
            moveX: dist > 1e-4 ? dx / dist : 0,
            moveZ: dist > 1e-4 ? dz / dist : 0,
            aimX: t.fx,
            aimZ: t.fz,
          }),
        );
      }

      const stopped = world.getSnapshot();
      expect(
        minDistToFurnitureCenter,
        `${t.kind} must not pass through furniture center`,
      ).toBeGreaterThanOrEqual(Math.min(box.halfW, box.halfD) + 0.41);
      const clampedX = Math.max(box.x - box.halfW, Math.min(stopped.player.x, box.x + box.halfW));
      const clampedZ = Math.max(box.z - box.halfD, Math.min(stopped.player.z, box.z + box.halfD));
      expect(
        Math.hypot(stopped.player.x - clampedX, stopped.player.z - clampedZ),
        `${t.kind} player circle must stop outside collider edge`,
      ).toBeGreaterThanOrEqual(0.41);

      expect(stopped.interactPrompt?.kind).toBe(t.kind);
      const distToStation = Math.hypot(stopped.player.x - station.x, stopped.player.z - station.z);
      expect(
        station.radius - distToStation,
        `${t.kind} interact radius must reach >= 0.9m beyond stopped position`,
      ).toBeGreaterThanOrEqual(0.9);
    }
  });
});
