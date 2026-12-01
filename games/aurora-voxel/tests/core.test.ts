import { describe, expect, it } from 'vitest';
import {
  ABYSS_DESCENT_DURATION,
  AuroraWorld,
  BOSS_EXTRACT_DURATION,
  BOUNTY_CHAIN,
  BRIDGE_COMMIT_FRACTION,
  CHAPTER_IDS,
  CHAPTER_INFO,
  CHAPTER_SIGNATURE_WEAPON,
  CHEST_LOCKPICK_DURATION,
  countMergeableGroups,
  createStarterVault,
  equipBestInVault,
  getArchipelagoSDF,
  getChapterValuableKind,
  getZoneAt,
  getZoneIndexAt,
  HOLDOUT_EXTRACTION_DURATION,
  isBridgePassable,
  makeCoreGear,
  makeValuableGear,
  makeWeaponGear,
  mergeAllInVault,
  recordDiscoveredValuables,
  resolvePlayerLoadout,
  rollLootItem,
  SeededRng,
  sellAllValuablesInVault,
  SIDE_VAULT_CHEST_DURATION,
  SIDE_VAULT_SEAL_DURATION,
  SYNERGY_DEFS,
  SYNERGY_IDS,
  VALUABLE_IDS,
  VALUABLE_META,
  WEAPON_GEAR_META,
  WEAPON_IDS,
  type ChapterId,
  type DifficultyId,
  type InputState,
  type SynergyId,
  type WeaponId,
} from '@aurora-voxel/core';
import { bakeSfxBank, encodeWavPcm16, SAMPLE_RATE } from '@aurora-voxel/audio';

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

describe('AuroraWorld Seamless Archipelago & Hardcore Combat Invariants', () => {
  it('blocks locked bridge barrier, then lets player physically walk across Bridge 1 into Island 2', () => {
    const world = new AuroraWorld(42);
    // Start on Island 1
    expect(getZoneIndexAt(world.map, world.player.x, world.player.z)).toBe(1);
    expect(world.unlockedStage).toBe(1);

    // Bridge 1 direction from Island 1 to Island 2
    const b1 = world.map.bridges[0]!;
    const dx = b1.x2 - b1.x1;
    const dz = b1.z2 - b1.z1;
    const len = Math.hypot(dx, dz);
    const ux = dx / len;
    const uz = dz / len;

    // While locked, pushing NE toward Island 2 stops before Island 2
    for (let i = 0; i < 180; i++) {
      world.step(1 / 60, { ...IDLE_INPUT, moveX: ux, moveY: uz });
    }
    expect(getZoneIndexAt(world.map, world.player.x, world.player.z)).not.toBe(2);
    expect(getArchipelagoSDF(world.map, world.player.x, world.player.z, world.unlockedStage)).toBeGreaterThanOrEqual(0.45);

    // Clear Island 1 waves -> pick upgrade -> Bridge 1 unlocks!
    for (let w = 0; w < 2; w++) {
      for (const e of world.enemies) e.alive = false;
      for (let i = 0; i < 110; i++) world.step(1 / 60, IDLE_INPUT);
    }
    expect(world.phase).toBe('choosing_upgrade');
    expect(world.pickUpgrade(0)).toBe(true);
    expect(world.phase).toBe('bridge_open');
    expect(world.unlockedStage).toBe(2);

    // Clear bridge ambush guards & physically walk across Bridge 1 straight into Island 2!
    for (const e of world.enemies) e.alive = false;
    world.player.x = b1.x1;
    world.player.z = b1.z1;
    for (let i = 0; i < 200; i++) {
      world.step(1 / 60, { ...IDLE_INPUT, moveX: ux, moveY: uz });
      if (world.stageIndex === 2) break;
    }
    expect(world.stageIndex).toBe(2);
    expect(world.phase).toBe('combat');
    expect(world.getActiveZone().shape).toBe('twin_fortress');
  });

  it('drops enemies into Island 3 hollow central abyssal pit for abyss_kill', () => {
    const world = new AuroraWorld(101);
    world.unlockedStage = 3;
    const z3 = world.map.zones[2]!;
    expect(z3.shape).toBe('ring');
    // Center of Island 3 MUST be deep negative SDF (real hollow abyss pit!)
    expect(getArchipelagoSDF(world.map, z3.cx, z3.cz, 4)).toBeLessThan(-6.0);

    const enemy = world.enemies[0]!;
    enemy.spawnTimer = 0;
    enemy.x = z3.cx;
    enemy.z = z3.cz;
    let fell = false;
    for (let i = 0; i < 90; i++) {
      world.step(1 / 60, IDLE_INPUT);
      if (world.consumeEvents().some((e) => e.type === 'abyss_kill')) {
        fell = true;
        break;
      }
    }
    expect(fell).toBe(true);
  });

  it('enforces hardcore parry rules: NO free shield, red bullets are NOT sliced/reflected, only golden orbs parry', () => {
    const world = new AuroraWorld(99);
    expect(world.player.shield).toBe(0); // No free regenerating shield!

    // Red bullet right in front of player
    world.projectiles.push({
      id: 7771,
      kind: 'enemy_orb',
      x: world.player.x + 1.4,
      y: 0.88,
      z: world.player.z,
      vx: -9,
      vy: 0,
      vz: 0,
      radius: 0.29,
      damage: 14,
      knockback: 2,
      life: 0,
      maxLife: 2,
      alive: true,
      bouncesLeft: 0,
      piercesLeft: 0,
      procCoeff: 0,
      lastHitId: -1,
    });
    // Golden orb right in front of player
    world.projectiles.push({
      id: 7777,
      kind: 'enemy_parryable',
      x: world.player.x + 1.5,
      y: 0.88,
      z: world.player.z,
      vx: -9,
      vy: 0,
      vz: 0,
      radius: 0.48,
      damage: 24,
      knockback: 6,
      life: 0,
      maxLife: 2,
      alive: true,
      bouncesLeft: 0,
      piercesLeft: 0,
      procCoeff: 0,
      lastHitId: -1,
    });

    world.step(1 / 60, { ...IDLE_INPUT, instantDashPressed: true });
    const events = world.consumeEvents();
    expect(events.some((e) => e.type === 'parry_success')).toBe(true);
    expect(world.player.parries).toBe(1);
    expect(world.player.shield).toBeGreaterThan(0); // Earned temp shield ONLY via golden parry!
    // Red bullet stays alive (cannot be sliced by sword!)
    expect(world.projectiles.find((p) => p.id === 7771)?.alive).toBe(true);
  });

  it('supports 3 distinct weapons, shrine heal risk/reward, and endless depth escalation', () => {
    const world = new AuroraWorld(2026);
    world.setWeapon('shotgun');
    world.step(1 / 60, { ...IDLE_INPUT, firing: true });
    expect(world.projectiles.filter((p) => p.kind === 'player_overcharge').length).toBe(5);

    world.player.fireCooldown = 0;
    world.setWeapon('railgun');
    world.step(1 / 60, { ...IDLE_INPUT, firing: true });
    const rail = world.projectiles.find((p) => p.kind === 'player_rail');
    expect(rail).toBeDefined();
    expect(rail!.piercesLeft).toBe(4);
    expect(world.consumeEvents().some((e) => e.type === 'rail_beam')).toBe(true);

    // Shrine heal option restores HP when damaged
    world.player.hp = 40;
    for (let w = 0; w < 2; w++) {
      for (const e of world.enemies) e.alive = false;
      for (let i = 0; i < 110; i++) world.step(1 / 60, IDLE_INPUT);
    }
    expect(world.phase).toBe('choosing_upgrade');
    expect(world.pickUpgrade(-1)).toBe(true);
    expect(world.player.hp).toBe(78);

    // Endless Depth Tier +1
    world.descendToNextDepth();
    expect(world.depthTier).toBe(2);
    expect(world.stageIndex).toBe(1);
    expect(world.unlockedStage).toBe(1);
  });

  it('punishes standing still with real lethal damage (no god-mode babysitting)', () => {
    const world = new AuroraWorld(20261129, { dashLevel: 0, reviveLevel: 0, hpLevel: 0 }, 'hardcore');
    for (let f = 0; f < 60 * 14; f++) {
      const t = world.getAutoTarget(20);
      const dx = t ? t.x - world.player.x : 1;
      const dz = t ? t.z - world.player.z : 0;
      const d = Math.hypot(dx, dz) || 1;
      world.step(1 / 60, { ...IDLE_INPUT, aimX: dx / d, aimY: dz / d, firing: true });
      if (world.phase === 'defeat') break;
    }
    // Standing still on Hardcore MUST take heavy damage or die!
    expect(world.player.hp).toBeLessThan(65);
  });

  it('smart-locks parried golden orbs onto enemies, smart-arcs grenades, and collects magnetic heal/stardust pickups', () => {
    const world = new AuroraWorld(777);
    // Let initial 0.25s spawn telegraph finish
    for (let i = 0; i < 20; i++) world.step(1 / 60, IDLE_INPUT);

    // Place a single enemy at +5m East while player dashes WEST (away from enemy!)
    world.enemies.length = 1;
    const foe = world.enemies[0]!;
    foe.x = world.player.x + 5.0;
    foe.z = world.player.z;
    foe.spawnTimer = 0;

    // Golden orb right next to player
    world.projectiles.push({
      id: 8888,
      kind: 'enemy_parryable',
      x: world.player.x + 1.5,
      y: 0.9,
      z: world.player.z,
      vx: -10,
      vy: 0,
      vz: 0,
      radius: 0.48,
      damage: 20,
      knockback: 6,
      life: 0,
      maxLife: 2,
      alive: true,
      bouncesLeft: 0,
      piercesLeft: 0,
      procCoeff: 0,
      lastHitId: -1,
    });

    // Dash WEST (aimX = -1), smart parry MUST still fire reflected orb EAST toward the enemy!
    world.step(1 / 60, { ...IDLE_INPUT, aimX: -1, aimY: 0, instantDashPressed: true });
    const reflected = world.projectiles.find((p) => p.kind === 'reflected_siege');
    expect(reflected).toBeDefined();
    expect(reflected!.vx).toBeGreaterThan(20);

    // Smart grenade (buffered cleanly through parry hitstop!) lands right on the 5m enemy!
    world.step(1 / 60, { ...IDLE_INPUT, aimX: 1, aimY: 0, tacticalPressed: true });
    for (let i = 0; i < 6; i++) world.step(1 / 60, IDLE_INPUT);
    const grenade = world.projectiles.find((p) => p.kind === 'grenade');
    expect(grenade).toBeDefined();
    expect(Math.hypot((grenade!.targetX ?? 0) - foe.x, (grenade!.targetZ ?? 0) - foe.z)).toBeLessThan(1.0);

    // Floor Heal Orb magnet-vacuums into damaged player and heals HP!
    world.player.hp = 60;
    world.pickups.push({
      id: 9999,
      kind: 'heal',
      x: world.player.x + 2.5,
      y: 0.35,
      z: world.player.z,
      vx: 0,
      vy: 0,
      vz: 0,
      value: 14,
      age: 0.3,
      alive: true,
    });
    for (let i = 0; i < 40; i++) world.step(1 / 60, IDLE_INPUT);
    expect(world.player.hp).toBeGreaterThanOrEqual(74);
  });

  it('supports progressive in-run weapon unlocks, T1->T2->T3 evolutions, and manual drag-aim grenade placement', () => {
    const world = new AuroraWorld(808);
    // Run starts cleanly with ONLY Starter T1 Pistol unlocked (no free all-3-guns target range!)
    expect(world.player.unlockedWeapons).toEqual(['pistol']);
    expect(world.player.weaponOverclockTiers.pistol).toBe(1);

    // Clear Island 1 waves -> Upgrade Slot 1 MUST offer an Armory Weapon Unlock or Evolution!
    for (let w = 0; w < 2; w++) {
      for (const e of world.enemies) e.alive = false;
      for (let i = 0; i < 110; i++) world.step(1 / 60, IDLE_INPUT);
    }
    expect(world.phase).toBe('choosing_upgrade');
    expect(world.upgradeChoices[0]?.def.weaponId).toBeDefined();
    expect(world.pickUpgrade(0)).toBe(true);

    // Verify Pistol T2 fires twin parallel bolts (2 projectiles per shot!)
    world.setWeapon('pistol');
    world.player.weaponOverclockTiers.pistol = 2;
    world.projectiles.length = 0;
    world.player.fireCooldown = 0;
    world.step(1 / 60, { ...IDLE_INPUT, firing: true });
    expect(world.projectiles.filter((p) => p.kind === 'player_spark' || p.kind === 'player_overcharge').length).toBe(2);

    // Verify manual drag-aim grenade lands at exact dragged coordinates!
    world.player.tacticalCooldown = 0;
    const gx = world.player.x - 4.0;
    const gz = world.player.z - 3.0;
    world.step(1 / 60, { ...IDLE_INPUT, tacticalPressed: true, grenadeTargetX: gx, grenadeTargetZ: gz });
    const g = world.projectiles.find((p) => p.kind === 'grenade');
    expect(g).toBeDefined();
    expect(Math.hypot((g!.targetX ?? 0) - gx, (g!.targetZ ?? 0) - gz)).toBeLessThan(0.2);
  });

  it('bakes complete 44.1kHz physical Foley sound bank and valid WAV headers offline', () => {
    expect(SAMPLE_RATE).toBe(44100);
    const bank = bakeSfxBank();
    expect(bank.parry_chime.length).toBeGreaterThan(20000);
    expect(bank.lightning_zap.length).toBeGreaterThan(4000);
    expect(bank.boss_slam.length).toBeGreaterThan(15000);
    const wav = encodeWavPcm16(bank.ceramic_break_0);
    expect(wav[0]).toBe(0x52);
    expect(wav[1]).toBe(0x49);
    expect(wav[2]).toBe(0x46);
    expect(wav[3]).toBe(0x46);
  });

  it('runs full B+ Extraction loop: permanent loadout, crate loot, auto Safe-Box protection, 3s portal extract & defeat rescue', () => {
    const vault = createStarterVault();
    const epicRail = makeWeaponGear('railgun', 'epic', 'epic_rail_test');
    vault.items.push(epicRail);
    vault.equippedPrimaryUid = epicRail.uid;
    const loadout = resolvePlayerLoadout(vault);

    const world = new AuroraWorld(2026, loadout.meta, 'standard', 'railgun', loadout, 7);
    // Brought permanent Epic Railgun (1.92x permanent power, T1 initial in-run overclock) + Secondary Shotgun + Aegis Core!
    expect(world.player.weapon).toBe('railgun');
    expect(world.player.weaponPermanentRarities.railgun).toBe('epic');
    expect(world.player.weaponOverclockTiers.railgun).toBe(1);
    expect(world.player.weaponPowerMults.railgun).toBeGreaterThan(1.8);
    expect(world.player.unlockedWeapons).toContain('shotgun');
    expect(world.player.safeBoxSlots).toBe(1);

    // Field-equipping a looted Legendary Shotgun NEVER mutates permanent rarity or permanent power multipliers!
    const lootedShotgun = makeWeaponGear('shotgun', 'legendary', 'r7_d99');
    world.player.backpack.push(lootedShotgun);
    expect(world.fieldEquipLootedWeapon('r7_d99')).toBe(true);
    expect(world.player.weapon).toBe('shotgun');
    expect(world.player.weaponPermanentRarities.shotgun).toBe('common');
    expect(world.player.weaponPowerMults.shotgun).toBe(1.0);
    expect(world.player.weaponOverclockTiers.shotgun).toBe(1);
    world.dropRaidItem('r7_d99');
    world.setWeapon('railgun');

    // Island 1 spawns 2 Raid Supply Crates!
    const crates = world.pickups.filter((pk) => pk.kind === 'chest');
    expect(crates.length).toBeGreaterThanOrEqual(2);

    // Channel 1.2s lockpick on both crates at safe south shore -> auto-appraises directly into Safe Box & Backpack!
    world.player.x = 0;
    world.player.z = 11.5;
    for (const c of crates) {
      c.x = world.player.x;
      c.z = world.player.z;
      c.age = 0.5;
    }
    for (let i = 0; i < 165; i++) {
      world.player.x = 0;
      world.player.z = 11.5;
      world.step(1 / 60, IDLE_INPUT);
    }
    expect(world.player.safeBox.length + world.player.backpack.length).toBeGreaterThanOrEqual(2);

    // Also drop a Legendary Seal to prove Auto-Safe-Box puts the highest-value item into Safe Box!
    const legSeal = makeValuableGear('celestial_seal', 'legendary', 'leg_seal_1');
    world.pickups.push({
      id: 99001,
      kind: 'loot',
      x: world.player.x,
      y: 0.35,
      z: world.player.z,
      vx: 0,
      vy: 0,
      vz: 0,
      value: legSeal.value,
      age: 0.5,
      alive: true,
      gearItem: legSeal,
      rarity: 'legendary',
    });
    world.step(1 / 60, IDLE_INPUT);
    expect(world.player.safeBox.some((it) => it.uid === 'leg_seal_1')).toBe(true);
    expect(world.player.safeBox.length).toBe(1);
    expect(world.player.backpack.length).toBeGreaterThanOrEqual(2);

    // Defeat settlement NEVER resets Safe Box to 0!
    world.phase = 'defeat';
    const defeatSettle = world.getRaidSettlement();
    expect(defeatSettle.extracted).toBe(false);
    expect(defeatSettle.keptItems.some((it) => it.uid === 'leg_seal_1')).toBe(true);
    expect(defeatSettle.lostItems.length).toBe(world.player.backpack.length);

    // Emergency Airdrop Revive rescues full backpack and resumes combat!
    expect(world.useEmergencyRevive()).toBe(true);
    expect(world.phase).toBe('combat');
    expect(world.player.hp).toBe(world.player.maxHp);
    expect(world.player.emergencyReviveUsed).toBe(true);

    // Clear Island 1 -> pick blessing -> Stage 1 has NO extraction portal; advance to Island 2 -> 12.0s holdout extracts ALL loot!
    for (let w = 0; w < 2; w++) {
      for (const e of world.enemies) e.alive = false;
      for (let i = 0; i < 110; i++) world.step(1 / 60, IDLE_INPUT);
    }
    expect(world.map.zones[0]!.portal.enabled).toBe(false);
    expect(world.map.zones[0]!.portal.active).toBe(false);
    expect(world.phase).toBe('choosing_upgrade');
    expect(world.pickUpgrade(0)).toBe(true);

    // Cross into Island 2, clear Island 2, pick blessing, and complete 12.0s holdout extraction!
    const z2 = world.map.zones[1]!;
    world.player.x = z2.cx + 12;
    world.player.z = z2.cz;
    world.step(1 / 60, IDLE_INPUT);
    expect(world.stageIndex).toBe(2);
    for (let w = 0; w < 2; w++) {
      for (const e of world.enemies) e.alive = false;
      for (let i = 0; i < 110; i++) world.step(1 / 60, IDLE_INPUT);
      if (w === 0 && world.phase === 'choosing_upgrade') {
        expect(world.pickUpgrade(0)).toBe(true);
      }
    }
    expect(z2.portal.enabled).toBe(true);
    expect(z2.portal.active).toBe(true);
    expect(world.phase).toBe('choosing_upgrade');
    expect(world.pickUpgrade(0)).toBe(true);

    world.player.x = z2.portal.x;
    world.player.z = z2.portal.z;
    world.player.maxHp = 9999;
    world.player.hp = 9999;
    for (let i = 0; i < 800; i++) {
      for (const e of world.enemies) e.alive = false;
      world.step(1 / 60, IDLE_INPUT);
      if (world.phase === 'extracted') break;
    }
    expect(world.phase).toBe('extracted');
    const extractSettle = world.getRaidSettlement();
    expect(extractSettle.extracted).toBe(true);
    expect(extractSettle.lostItems.length).toBe(0);
    expect(extractSettle.keptItems.length).toBe(world.player.safeBox.length + world.player.backpack.length);
  });

  it('supports 3-to-1 cascading Vault merges with auto-equip promotion & selling valuables for Stardust', () => {
    const vault = createStarterVault();
    // Starter already has 1 common shotgun (equipped secondary). Add 2 more common shotguns -> 3-to-1 -> uncommon!
    vault.items.push(makeWeaponGear('shotgun', 'common', vault), makeWeaponGear('shotgun', 'common', vault));
    // Add 3 uncommon aegis cores -> 1 rare aegis core!
    vault.items.push(
      makeCoreGear('aegis', 'uncommon', vault),
      makeCoreGear('aegis', 'uncommon', vault),
      makeCoreGear('aegis', 'uncommon', vault),
    );
    // Add 2 valuables to sell
    vault.items.push(
      makeValuableGear('astrolabe', 'rare', vault),
      makeValuableGear('celestial_seal', 'legendary', vault),
    );

    expect(countMergeableGroups(vault)).toBe(2);
    const mergeRes = mergeAllInVault(vault);
    expect(mergeRes.mergedCount).toBe(2);
    expect(mergeRes.created.some((i) => i.weaponId === 'shotgun' && i.rarity === 'uncommon')).toBe(true);
    expect(mergeRes.created.some((i) => i.coreKind === 'aegis' && i.rarity === 'rare')).toBe(true);
    // Secondary equipped slot automatically upgraded to the newly forged Uncommon Shotgun!
    const sec = vault.items.find((i) => i.uid === vault.equippedSecondaryUid);
    expect(sec?.weaponId).toBe('shotgun');
    expect(sec?.rarity).toBe('uncommon');

    const prevBank = vault.stardustBank;
    const sellRes = sellAllValuablesInVault(vault);
    expect(sellRes.soldCount).toBe(2);
    expect(sellRes.stardustEarned).toBeGreaterThan(600);
    expect(vault.stardustBank).toBe(prevBank + sellRes.stardustEarned);
  });

  it('keeps cleared islands 100% safe (delayed bridge ambush), blocks AFK zero-kill stardust, and clamps abyss pickups', () => {
    const vault = createStarterVault();
    const loadout = resolvePlayerLoadout(vault);
    const world = new AuroraWorld(2026, loadout.meta, 'standard', 'pistol', loadout);

    // Zero-kill defeat grants 0 stardust (no AFK farming exploit!)
    world.phase = 'defeat';
    expect(world.getRaidSettlement().keptStardust).toBe(0);

    // Resume and clear Island 1 -> pick upgrade -> ZERO bridge ambush enemies spawn while player stays on Island 1!
    world.phase = 'combat';
    for (let w = 0; w < 2; w++) {
      for (const e of world.enemies) e.alive = false;
      for (let i = 0; i < 110; i++) world.step(1 / 60, IDLE_INPUT);
    }
    expect(world.phase).toBe('choosing_upgrade');
    // With explicit loadout, blessing slot 1 MUST only offer carried weapons (pistol or shotgun), NOT unequipped railgun T1!
    const slot0 = world.upgradeChoices[0];
    if (slot0?.def.weaponId) {
      expect(['pistol', 'shotgun']).toContain(slot0.def.weaponId);
      expect(slot0.isNewWeapon).toBe(false);
    }
    expect(world.pickUpgrade(0)).toBe(true);
    expect(world.enemies.filter((e) => e.alive).length).toBe(0);

    // Stepping onto Bridge 1 triggers the 2 delayed bridge ambush guards!
    const b1 = world.map.bridges[0]!;
    const dx = b1.x2 - b1.x1;
    const dz = b1.z2 - b1.z1;
    const len = Math.hypot(dx, dz);
    world.player.x = b1.x1 + (dx / len) * 4.0;
    world.player.z = b1.z1 + (dz / len) * 4.0;
    world.step(1 / 60, IDLE_INPUT);
    expect(world.enemies.filter((e) => e.alive).length).toBe(2);

    // Pickups spawned inside Island 3 hollow central pit are clamped onto walkable ground!
    world.unlockedStage = 3;
    const z3 = world.map.zones[2]!;
    world.player.x = z3.cx + 16;
    world.player.z = z3.cz;
    world.pickups.push({
      id: 98765,
      kind: 'heal',
      x: z3.cx,
      y: 0.4,
      z: z3.cz,
      vx: 0,
      vy: 0,
      vz: 0,
      value: 14,
      age: 0.5,
      alive: true,
    });
    world.step(1 / 60, IDLE_INPUT);
    const healed = world.pickups.find((pk) => pk.id === 98765);
    expect(healed).toBeDefined();
    expect(getArchipelagoSDF(world.map, healed!.x, healed!.z, world.unlockedStage)).toBeGreaterThanOrEqual(0.3);
  });

  it('applies difficulty reward multipliers (1.0x/1.5x/2.2x), 5-track workshop bonuses, equipBestInVault & Antique Codex', () => {
    const vault = createStarterVault();
    const epicRail = makeWeaponGear('railgun', 'epic', 'ep_rail_best');
    const rarePrism = makeCoreGear('prism', 'rare', 'rare_prism_best');
    const seal = makeValuableGear('celestial_seal', 'legendary', 'seal_codex');
    vault.items.push(epicRail, rarePrism, seal);

    expect(equipBestInVault(vault)).toBe(true);
    expect(vault.equippedPrimaryUid).toBe('ep_rail_best');
    expect(vault.equippedCoreUid).toBe('rare_prism_best');

    const prevDust = vault.stardustBank;
    const codexRes = recordDiscoveredValuables(vault, [seal]);
    expect(codexRes.newlyDiscovered).toEqual(['celestial_seal']);
    expect(codexRes.bonusStardust).toBe(160);
    expect(codexRes.forgeEmbryos.length).toBe(1);
    expect(codexRes.forgeEmbryos[0]?.rarity).toBe('epic');
    expect(vault.stardustBank).toBe(prevDust + 160);
    // Second time grants 0 duplicate bonus and 0 duplicate embryos
    const secondCodexRes = recordDiscoveredValuables(vault, [seal]);
    expect(secondCodexRes.bonusStardust).toBe(0);
    expect(secondCodexRes.forgeEmbryos.length).toBe(0);

    // Difficulty reward multipliers genuinely scale extraction bonus stardust!
    const wStd = new AuroraWorld(42, { dashLevel: 0, reviveLevel: 0, hpLevel: 0 }, 'standard');
    const wAbyss = new AuroraWorld(42, { dashLevel: 0, reviveLevel: 0, hpLevel: 0 }, 'abyss');
    wStd.phase = 'extracted';
    wAbyss.phase = 'extracted';
    expect(wAbyss.getRaidSettlement().extractionBonusStardust).toBeGreaterThan(
      wStd.getRaidSettlement().extractionBonusStardust * 2.0,
    );
  });

  it('initializes all 5 Star-Realm chapters deterministically with unique arena hazards and 5 distinct Boss counter-breaks', () => {
    for (const ch of CHAPTER_IDS) {
      const wA = new AuroraWorld(202612, { dashLevel: 0, reviveLevel: 0, hpLevel: 0 }, 'standard', 'pistol', undefined, 1, ch);
      const wB = new AuroraWorld(202612, { dashLevel: 0, reviveLevel: 0, hpLevel: 0 }, 'standard', 'pistol', undefined, 1, ch);
      expect(wA.chapter).toBe(ch);
      expect(wA.map).toEqual(wB.map);
    }

    // Ch 1: bronze_colossus — front shield intact reduces front damage; parried golden orb shatters shield & stuns!
    {
      const w1 = new AuroraWorld(101, { dashLevel: 0, reviveLevel: 0, hpLevel: 0 }, 'standard', 'pistol', undefined, 1, 1);
      w1.unlockedStage = 4;
      const z4 = w1.map.zones[3]!;
      w1.player.x = z4.cx;
      w1.player.z = z4.cz + 8;
      w1.step(1 / 60, IDLE_INPUT);
      const boss = w1.enemies.find((e) => e.kind === 'boss')!;
      expect(boss).toBeDefined();
      expect(boss.bossId).toBe('bronze_colossus');
      expect(boss.bossShieldIntact).toBe(true);
      boss.spawnTimer = 0;

      // Spawn a reflected siege orb hitting Bronze Colossus -> shatters front shield & stuns!
      w1.projectiles.push({
        id: 9001,
        kind: 'reflected_siege',
        x: boss.x,
        y: 1.0,
        z: boss.z + 0.5,
        vx: 0,
        vy: 0,
        vz: -18,
        radius: 0.7,
        damage: 120,
        knockback: 4,
        life: 0,
        maxLife: 1.5,
        alive: true,
        bouncesLeft: 0,
        piercesLeft: 0,
        procCoeff: 1,
        lastHitId: -1,
      });
      w1.step(1 / 60, IDLE_INPUT);
      expect(boss.bossShieldIntact).toBe(false);
      expect(boss.stunTimer).toBeGreaterThan(2.5);
    }

    // Ch 2: glaze_toad + glaze_fuse — detonating linked brazier chains after 0.5s AND swallow-fire during inhale stuns Toad!
    {
      const w2 = new AuroraWorld(202, { dashLevel: 0, reviveLevel: 0, hpLevel: 0 }, 'standard', 'pistol', undefined, 1, 2);
      expect(w2.map.glazeFuses.length).toBeGreaterThan(0);
      const link = w2.map.glazeFuses[0]!;
      const brazierA = w2.props.find((p) => p.id === link.propIdA)!;
      const brazierB = w2.props.find((p) => p.id === link.propIdB)!;
      expect(brazierA.alive).toBe(true);
      expect(brazierB.alive).toBe(true);

      // Shoot brazierA to detonate -> spawns 0.5s glaze fuse pulse -> auto-detonates brazierB!
      w2.projectiles.push({
        id: 9101,
        kind: 'player_overcharge',
        x: brazierA.x,
        y: 0.8,
        z: brazierA.z,
        vx: 0,
        vy: 0,
        vz: -20,
        radius: 0.5,
        damage: 999,
        knockback: 0,
        life: 0,
        maxLife: 1,
        alive: true,
        bouncesLeft: 0,
        piercesLeft: 0,
        procCoeff: 1,
        lastHitId: -1,
      });
      w2.step(1 / 60, IDLE_INPUT);
      expect(brazierA.alive).toBe(false);
      expect(w2.glazePulses.length).toBeGreaterThanOrEqual(1);
      for (let i = 0; i < 40; i++) w2.step(1 / 60, IDLE_INPUT);
      expect(brazierB.alive).toBe(false);

      // Enter Island 4, put Glaze Toad into 'inhale' suction state, detonate grenade in suction cone -> swallow-fire stun!
      w2.unlockedStage = 4;
      const z4 = w2.map.zones[3]!;
      w2.player.x = z4.cx;
      w2.player.z = z4.cz + 8;
      w2.step(1 / 60, IDLE_INPUT);
      const toad = w2.enemies.find((e) => e.kind === 'boss')!;
      expect(toad.bossId).toBe('glaze_toad');
      toad.spawnTimer = 0;
      toad.facingX = 0;
      toad.facingZ = 1;
      toad.bossTelegraphKind = 'inhale';
      toad.telegraphDuration = 1.6;
      toad.telegraphTimer = 1.2;

      w2.projectiles.push({
        id: 9102,
        kind: 'grenade',
        x: toad.x,
        y: 0.15,
        z: toad.z + 5.5,
        vx: 0,
        vy: -5,
        vz: 0,
        radius: 0.4,
        damage: 80,
        knockback: 4,
        life: 0.02,
        maxLife: 1.0,
        alive: true,
        bouncesLeft: 0,
        piercesLeft: 0,
        procCoeff: 1,
        lastHitId: -1,
        targetX: toad.x,
        targetZ: toad.z + 5.5,
      });
      w2.step(1 / 30, IDLE_INPUT);
      expect(toad.stunTimer).toBeGreaterThanOrEqual(3.8);
    }

    // Ch 3: gale_manta + wind_lane — pillar shelter blocks lateral wind push & depleting ballast grounds Manta!
    {
      const w3 = new AuroraWorld(303, { dashLevel: 0, reviveLevel: 0, hpLevel: 0 }, 'standard', 'pistol', undefined, 1, 3);
      expect(w3.map.windLanes.length).toBeGreaterThan(0);
      w3.unlockedStage = 3;
      const lane = w3.map.windLanes.find((l) => l.stageIndex === 4) ?? w3.map.windLanes[0]!;
      w3.unlockedStage = lane.stageIndex;
      w3.stageIndex = lane.stageIndex;
      // Advance simTime until this lane enters 'active' phase
      for (let step = 0; step < 600; step++) {
        if (w3.getWindLaneState(lane).phase === 'active') break;
        w3.simTime += 0.05;
      }
      expect(w3.getWindLaneState(lane).phase).toBe('active');

      // Place an intact pillar right upwind of player -> player receives wind shelter (0 push) vs exposed push!
      const testPillar = w3.props.find((p) => p.kind === 'pillar' && p.alive)!;
      testPillar.stageIndex = lane.stageIndex;
      testPillar.x = lane.cx - lane.dirX * 1.6;
      testPillar.z = lane.cz - lane.dirZ * 1.6;
      w3.player.x = lane.cx;
      w3.player.z = lane.cz;
      w3.step(1 / 60, IDLE_INPUT);
      const shelteredDisp = Math.hypot(w3.player.x - lane.cx, w3.player.z - lane.cz);

      testPillar.alive = false;
      w3.player.x = lane.cx;
      w3.player.z = lane.cz;
      w3.step(1 / 60, IDLE_INPUT);
      const exposedDisp = Math.hypot(w3.player.x - lane.cx, w3.player.z - lane.cz);
      expect(shelteredDisp).toBeLessThan(0.01);
      expect(exposedDisp).toBeGreaterThan(0.04);

      // Gale Manta grounds when ballast crystals are broken or parried!
      w3.unlockedStage = 4;
      const z4 = w3.map.zones[3]!;
      w3.player.x = z4.cx;
      w3.player.z = z4.cz + 8;
      w3.step(1 / 60, IDLE_INPUT);
      const manta = w3.enemies.find((e) => e.kind === 'boss')!;
      expect(manta.bossId).toBe('gale_manta');
      expect(manta.bossAirborne).toBe(true);
      manta.spawnTimer = 0;
      w3.projectiles.push({
        id: 9301,
        kind: 'reflected_siege',
        x: manta.x,
        y: 1.0,
        z: manta.z + 0.4,
        vx: 0,
        vy: 0,
        vz: -18,
        radius: 0.7,
        damage: 999,
        knockback: 4,
        life: 0,
        maxLife: 1,
        alive: true,
        bouncesLeft: 0,
        piercesLeft: 0,
        procCoeff: 1,
        lastHitId: -1,
      });
      w3.step(1 / 60, IDLE_INPUT);
      expect(manta.bossAirborne).toBe(false);
      expect(manta.stunTimer).toBeGreaterThan(2.5);
    }

    // Ch 4: mirror_crane + mirror_panel — mirror reflects rail/parry shots and shatters Mirror-Wing Locks!
    {
      const w4 = new AuroraWorld(404, { dashLevel: 0, reviveLevel: 0, hpLevel: 0 }, 'standard', 'railgun', undefined, 1, 4);
      expect(w4.map.mirrorPanels.length).toBeGreaterThan(0);
      const panel = w4.map.mirrorPanels[0]!;
      w4.unlockedStage = panel.stageIndex;
      // Fire a rail shot into the mirror panel -> emits mirror_reflected and bends velocity!
      w4.projectiles.push({
        id: 9401,
        kind: 'player_rail',
        x: panel.x + panel.normalX * 0.8,
        y: 0.85,
        z: panel.z + panel.normalZ * 0.8,
        vx: -panel.normalX * 24,
        vy: 0,
        vz: -panel.normalZ * 24,
        radius: 0.3,
        damage: 90,
        knockback: 2,
        life: 0,
        maxLife: 1.2,
        alive: true,
        bouncesLeft: 0,
        piercesLeft: 2,
        procCoeff: 1,
        lastHitId: -1,
        mirrorBouncesLeft: 2,
      });
      w4.step(1 / 30, IDLE_INPUT);
      const evs = w4.consumeEvents();
      expect(evs.some((ev) => ev.type === 'mirror_reflected')).toBe(true);

      // Spawn Mirror Crane on Stage 4 -> 3 orbiting locks -> reflected siege orb shatters locks down to 0 -> stun!
      w4.unlockedStage = 4;
      const z4 = w4.map.zones[3]!;
      w4.player.x = z4.cx;
      w4.player.z = z4.cz + 8;
      w4.step(1 / 60, IDLE_INPUT);
      const crane = w4.enemies.find((e) => e.kind === 'boss')!;
      expect(crane.bossId).toBe('mirror_crane');
      const initialLocks = crane.bossMirrorLocks ?? 0;
      expect(initialLocks).toBeGreaterThanOrEqual(2);
      crane.spawnTimer = 0;
      for (let hit = 0; hit < initialLocks; hit++) {
        w4.projectiles.push({
          id: 9410 + hit,
          kind: 'reflected_siege',
          x: crane.x,
          y: 1.0,
          z: crane.z + 0.3,
          vx: 0,
          vy: 0,
          vz: -18,
          radius: 0.7,
          damage: 100,
          knockback: 3,
          life: 0,
          maxLife: 1,
          alive: true,
          bouncesLeft: 0,
          piercesLeft: 0,
          procCoeff: 1,
          lastHitId: -1,
        });
        for (let s = 0; s < 5; s++) w4.step(1 / 60, IDLE_INPUT);
      }
      expect(crane.bossMirrorLocks).toBe(0);
      expect(crane.stunTimer).toBeGreaterThan(2.5);
    }

    // Ch 5: celestial_kiln_lord + balance_plate — weighting balance plate triggers shockwave & tilts Boss scale beam!
    {
      const w5 = new AuroraWorld(505, { dashLevel: 0, reviveLevel: 0, hpLevel: 0 }, 'standard', 'pistol', undefined, 1, 5);
      expect(w5.map.balancePlates.length).toBeGreaterThan(0);
      w5.unlockedStage = 4;
      const z4 = w5.map.zones[3]!;
      w5.player.x = z4.cx;
      w5.player.z = z4.cz + 8;
      w5.step(1 / 60, IDLE_INPUT);
      const lord = w5.enemies.find((e) => e.kind === 'boss')!;
      expect(lord.bossId).toBe('celestial_kiln_lord');
      lord.spawnTimer = 0;

      const bossPlate = w5.map.balancePlates.find((bp) => bp.stageIndex === 4)!;
      expect(bossPlate).toBeDefined();
      w5.consumeEvents();
      w5.player.x = bossPlate.x;
      w5.player.z = bossPlate.z;
      for (let i = 0; i < 120; i++) {
        w5.player.x = bossPlate.x;
        w5.player.z = bossPlate.z;
        w5.step(1 / 60, IDLE_INPUT);
        if ((lord.bossBeamTiltedTimer ?? 0) > 0) break;
      }
      expect(lord.bossBeamTiltedTimer).toBeGreaterThan(2.0);
    }
  });

  it('enforces 12.0s holdout slow decay (0.35s/s) + single-wave anti-farming lock, Stage 4 dual portals (>=7m) & Abyss Descent', () => {
    const vault = createStarterVault();
    const loadout = resolvePlayerLoadout(vault);
    const world = new AuroraWorld(202699, loadout.meta, 'standard', 'pistol', loadout, 1, 2);

    // Advance to Stage 2 and clear it
    world.unlockedStage = 2;
    const z2 = world.map.zones[1]!;
    world.player.x = z2.cx + 12;
    world.player.z = z2.cz;
    world.step(1 / 60, IDLE_INPUT);
    for (let w = 0; w < 2; w++) {
      for (const e of world.enemies) e.alive = false;
      for (let i = 0; i < 110; i++) world.step(1 / 60, IDLE_INPUT);
      if (w === 0 && world.phase === 'choosing_upgrade') {
        expect(world.pickUpgrade(0)).toBe(true);
      }
    }
    expect(world.pickUpgrade(0)).toBe(true);
    expect(z2.portal.active).toBe(true);
    expect(z2.alarmWaveSpawned).toBe(false);

    // Step into Stage 2 extraction circle for 3.0s -> spawns exactly 1 alarm wave and reaches ~3.0s progress
    world.player.maxHp = 9999;
    world.player.hp = 9999;
    world.player.x = z2.portal.x;
    world.player.z = z2.portal.z;
    for (let i = 0; i < 180; i++) world.step(1 / 60, IDLE_INPUT);
    expect(z2.alarmWaveSpawned).toBe(true);
    const maxEnemyIdAfterFirstEntry = world.enemies.reduce((mx, e) => Math.max(mx, e.id), 0);
    expect(maxEnemyIdAfterFirstEntry).toBeGreaterThan(0);
    expect(world.extractionTimer).toBeGreaterThan(2.8);
    expect(world.extractionTimer).toBeLessThan(HOLDOUT_EXTRACTION_DURATION);

    // Step OUT of circle for 2.0s -> decays slowly at ~0.35s/s (lost ~0.7s, NOT reset to 0!)
    const timerBeforeExit = world.extractionTimer;
    world.player.x = z2.cx - 12;
    world.player.z = z2.cz;
    for (let i = 0; i < 120; i++) world.step(1 / 60, IDLE_INPUT);
    expect(world.extractionTimer).toBeGreaterThan(timerBeforeExit - 0.9);
    expect(world.extractionTimer).toBeLessThan(timerBeforeExit - 0.5);

    // Repeatedly step in & out 4 more times -> ZERO extra alarm waves ever spawn (anti-farming lock!)
    world.consumeEvents();
    for (let cycle = 0; cycle < 4; cycle++) {
      world.player.x = z2.portal.x;
      world.player.z = z2.portal.z;
      for (let i = 0; i < 10; i++) world.step(1 / 60, IDLE_INPUT);
      world.player.x = z2.cx - 12;
      world.player.z = z2.cz;
      for (let i = 0; i < 10; i++) world.step(1 / 60, IDLE_INPUT);
    }
    const reEntryEvents = world.consumeEvents();
    expect(reEntryEvents.some((ev) => ev.type === 'extraction_alarm_started')).toBe(false);
    const maxEnemyIdAfterCycles = world.enemies.reduce((mx, e) => Math.max(mx, e.id), 0);
    expect(maxEnemyIdAfterCycles).toBeLessThanOrEqual(maxEnemyIdAfterFirstEntry);

    // Stage 4 Dual Portals: Left Green Safe Extract & Right Red Abyss Descent separated by >= 7m!
    const z4 = world.map.zones[3]!;
    expect(z4.descentPortal).not.toBeNull();
    const portalGap = Math.hypot(z4.portal.x - z4.descentPortal!.x, z4.portal.z - z4.descentPortal!.z);
    expect(portalGap).toBeGreaterThanOrEqual(7.0);

    // Defeat Stage 4 Boss -> both portals activate & chapterClearedThisRun immediately unlocks Chapter 2 seal!
    world.unlockedStage = 4;
    world.player.x = z4.cx;
    world.player.z = z4.cz + 8;
    world.step(1 / 60, IDLE_INPUT);
    for (const e of world.enemies) e.alive = false;
    for (let i = 0; i < 110; i++) world.step(1 / 60, IDLE_INPUT);
    if (world.phase === 'choosing_upgrade') world.pickUpgrade(0);
    expect(z4.portal.active).toBe(true);
    expect(z4.descentPortal!.active).toBe(true);
    expect(world.chapterClearedThisRun).toBe(true);
    expect(BOSS_EXTRACT_DURATION).toBeCloseTo(2.2, 2);
    expect(ABYSS_DESCENT_DURATION).toBeCloseTo(2.5, 2);

    // Channel Red Abyss Portal for 1.2s, then step out -> instant cancel to 0!
    world.player.x = z4.descentPortal!.x;
    world.player.z = z4.descentPortal!.z;
    for (let i = 0; i < 72; i++) world.step(1 / 60, IDLE_INPUT);
    expect(world.descentTimer).toBeGreaterThan(1.0);
    world.player.x = z4.cx;
    world.player.z = z4.cz;
    world.step(1 / 60, IDLE_INPUT);
    expect(world.descentTimer).toBe(0);

    // Record pre-descent build & loot, damage HP, then stand in Red Portal full 2.5s -> descend into D2!
    world.player.maxHp = 200;
    world.player.hp = 80;
    world.player.stardust = 345;
    const bagCountBefore = world.player.safeBox.length + world.player.backpack.length;
    const upgradesBefore = world.getHudViewModel().ownedUpgrades.length;
    world.player.x = z4.descentPortal!.x;
    world.player.z = z4.descentPortal!.z;
    for (let i = 0; i < 170; i++) {
      world.step(1 / 60, IDLE_INPUT);
      if (world.depthTier === 2) break;
    }
    expect(world.depthTier).toBe(2);
    expect(world.stageIndex).toBe(1);
    expect(world.player.hp).toBeGreaterThan(80); // +35% heal applied!
    expect(world.player.stardust).toBe(345);
    expect(world.player.safeBox.length + world.player.backpack.length).toBe(bagCountBefore);
    expect(world.getHudViewModel().ownedUpgrades.length).toBe(upgradesBefore);
  });

  it('strictly caps all enemy/crate/Boss drops at Epic (0% Legendary) across 2,500+ rolls, reserving Legendary for 3-to-1 Epic merge', () => {
    const rng = new SeededRng(20261201);
    const diffs: readonly DifficultyId[] = ['standard', 'hardcore', 'abyss'];
    const sources: readonly ('enemy' | 'crate' | 'boss')[] = ['enemy', 'crate', 'boss'];
    let totalRolls = 0;
    let legendaryCount = 0;
    let epicCh1D1 = 0;
    let epicCh5D3 = 0;

    for (const ch of CHAPTER_IDS) {
      expect(CHAPTER_INFO[ch].rewardMult).toBeGreaterThanOrEqual(1.0);
      for (const diff of diffs) {
        for (const src of sources) {
          for (let depth = 1; depth <= 3; depth++) {
            for (let k = 0; k < 20; k++) {
              const item = rollLootItem(rng, 4, src, diff, {
                uid: `t_${totalRolls++}`,
                chapter: ch as ChapterId,
                depthTier: depth,
              });
              if (item.rarity === 'legendary') legendaryCount++;
              if (ch === 1 && depth === 1 && item.rarity === 'epic') epicCh1D1++;
              if (ch === 5 && depth === 3 && item.rarity === 'epic') epicCh5D3++;
            }
          }
        }
      }
    }
    expect(totalRolls).toBe(2700);
    expect(legendaryCount).toBe(0); // 100% strictly 0% legendary from any drop!
    expect(epicCh5D3).toBeGreaterThan(epicCh1D1);

    // 3 identical Epic weapons in Vault merge cleanly into 1 Legendary weapon!
    const vault = createStarterVault();
    vault.items.push(
      makeWeaponGear('railgun', 'epic', vault),
      makeWeaponGear('railgun', 'epic', vault),
      makeWeaponGear('railgun', 'epic', vault),
    );
    const mergeRes = mergeAllInVault(vault);
    expect(mergeRes.created.some((it) => it.weaponId === 'railgun' && it.rarity === 'legendary')).toBe(true);
  });

  it('builds planar zero-crossing diamond topology with >=9m dual-bridge separation, smooth SDF > 0, and 35% commitment seal', () => {
    const world = new AuroraWorld(20261202);
    const { zones, bridges } = world.map;
    expect(zones.length).toBe(9);
    expect(bridges.length).toBe(11);

    // Every branching main island (1, 2W, 2T) offers 1 Left 'weapon' bridge and 1 Right 'treasure' bridge with >= 9m shore gap
    const branchingNodeIds = ['1', '2W', '2T'] as const;
    for (const nid of branchingNodeIds) {
      const srcZone = zones.find((z) => z.nodeId === nid)!;
      const outMain = bridges.filter((b) => b.fromZoneId === srcZone.zoneId && b.routeKind !== 'side_vault');
      expect(outMain.length).toBe(2);
      const wBridge = outMain.find((b) => b.routeKind === 'weapon')!;
      const tBridge = outMain.find((b) => b.routeKind === 'treasure')!;
      expect(wBridge).toBeDefined();
      expect(tBridge).toBeDefined();
      expect(wBridge.x1).toBeLessThan(tBridge.x1);
      const shoreGap = Math.hypot(wBridge.x1 - tBridge.x1, wBridge.z1 - tBridge.z1);
      expect(shoreGap).toBeGreaterThanOrEqual(9.0);
    }

    // All 3 Stage-3 islands (3W, 3M, 3T) converge cleanly into Stage-4 Boss Citadel (4B)
    const bossZone = zones.find((z) => z.nodeId === '4B')!;
    const intoBoss = bridges.filter((b) => b.toZoneId === bossZone.zoneId);
    expect(intoBoss.map((b) => b.fromNodeId).sort()).toEqual(['3M', '3T', '3W']);

    // Verify smooth walkable SDF > 0 along every unlocked main bridge & shore junction (zero dead-corners!)
    const testMap = new AuroraWorld(20261202).map;
    for (const b of testMap.bridges) {
      if (b.routeKind === 'side_vault') continue;
      b.unlocked = true;
      for (let s = 0; s <= 40; s++) {
        const t = s / 40;
        const px = b.x1 + (b.x2 - b.x1) * t;
        const pz = b.z1 + (b.z2 - b.z1) * t;
        expect(getArchipelagoSDF(testMap, px, pz, 4)).toBeGreaterThan(1.5);
      }
    }

    // Clear Island 1 -> both outgoing bridges unlock; crossing 35% commitment line on Left weapon bridge seals Right treasure bridge!
    for (let w = 0; w < 2; w++) {
      for (const e of world.enemies) e.alive = false;
      for (let i = 0; i < 110; i++) world.step(1 / 60, IDLE_INPUT);
    }
    expect(world.pickUpgrade(0)).toBe(true);

    const leftB = bridges.find((b) => b.fromNodeId === '1' && b.routeKind === 'weapon')!;
    const rightB = bridges.find((b) => b.fromNodeId === '1' && b.routeKind === 'treasure')!;
    expect(leftB.unlocked).toBe(true);
    expect(rightB.unlocked).toBe(true);
    expect(rightB.sealedByChoice).toBe(false);

    // At 20% (< BRIDGE_COMMIT_FRACTION = 0.35), route is not yet locked
    expect(BRIDGE_COMMIT_FRACTION).toBeCloseTo(0.35, 2);
    world.player.x = leftB.x1 + (leftB.x2 - leftB.x1) * 0.2;
    world.player.z = leftB.z1 + (leftB.z2 - leftB.z1) * 0.2;
    world.step(1 / 60, IDLE_INPUT);
    expect(rightB.sealedByChoice).toBe(false);

    // Cross past 35% (t = 0.42) -> Right bridge immediately seals with bronze gate (SDF < 0 beyond gate) and prunes 2T/3T/SV_R!
    world.consumeEvents();
    world.player.x = leftB.x1 + (leftB.x2 - leftB.x1) * 0.42;
    world.player.z = leftB.z1 + (leftB.z2 - leftB.z1) * 0.42;
    world.step(1 / 60, IDLE_INPUT);
    const commitEvs = world.consumeEvents();
    expect(commitEvs.some((ev) => ev.type === 'route_committed' && ev.routeKind === 'weapon')).toBe(true);
    expect(rightB.sealedByChoice).toBe(true);
    expect(isBridgePassable(world.map, rightB, world.unlockedStage)).toBe(false);

    const midRightX = rightB.x1 + (rightB.x2 - rightB.x1) * 0.5;
    const midRightZ = rightB.z1 + (rightB.z2 - rightB.z1) * 0.5;
    expect(getArchipelagoSDF(world.map, midRightX, midRightZ, world.unlockedStage)).toBeLessThan(0);

    expect(zones.find((z) => z.nodeId === '2T')!.lockedByChoice).toBe(true);
    expect(zones.find((z) => z.nodeId === '3T')!.lockedByChoice).toBe(true);
    expect(zones.find((z) => z.nodeId === 'SV_R')!.lockedByChoice).toBe(true);
    expect(zones.find((z) => z.nodeId === '2W')!.lockedByChoice).toBeFalsy();
    expect(zones.find((z) => z.nodeId === '3W')!.lockedByChoice).toBeFalsy();
    expect(zones.find((z) => z.nodeId === '3M')!.lockedByChoice).toBeFalsy();
    expect(zones.find((z) => z.nodeId === '4B')!.lockedByChoice).toBeFalsy();
  });

  it('differentiates Left Weapon vs Right Treasure garrisons & loot bias (with trackedWeaponId boost and 0% Legendary)', () => {
    // Garrison differentiation: 2W spawns heavy sentinel/sniper guard; 2T spawns kiln braziers + roller/bomber swarm
    const wLeft = new AuroraWorld(8801);
    wLeft.unlockedStage = 2;
    const z2W = wLeft.map.zones.find((z) => z.nodeId === '2W')!;
    wLeft.player.x = z2W.cx + 12;
    wLeft.player.z = z2W.cz;
    wLeft.step(1 / 60, IDLE_INPUT);
    const leftKinds = wLeft.enemies.filter((e) => e.zoneId === z2W.zoneId).map((e) => e.kind);
    expect(leftKinds.some((k) => k === 'sentinel' || k === 'sniper')).toBe(true);

    const wRight = new AuroraWorld(8801);
    wRight.unlockedStage = 2;
    const z2T = wRight.map.zones.find((z) => z.nodeId === '2T')!;
    const braziersOn2T = wRight.props.filter((p) => p.zoneId === z2T.zoneId && p.kind === 'brazier');
    expect(braziersOn2T.length).toBeGreaterThanOrEqual(4);
    wRight.player.x = z2T.cx - 12;
    wRight.player.z = z2T.cz;
    wRight.step(1 / 60, IDLE_INPUT);
    const rightKinds = wRight.enemies.filter((e) => e.zoneId === z2T.zoneId).map((e) => e.kind);
    expect(rightKinds.some((k) => k === 'roller' || k === 'bomber')).toBe(true);

    // Loot bias: Weapon route guarantees weapons & boosts trackedWeaponId; Treasure route prioritizes antiques/cores; 0% Legendary!
    const rngBase = new SeededRng(5501);
    const rngTracked = new SeededRng(5501);
    const rngTreasure = new SeededRng(5502);
    const rngVault = new SeededRng(5503);
    let baseRailCount = 0;
    let trackedRailCount = 0;
    let treasureNonWeapon = 0;
    let legendaryTotal = 0;

    for (let i = 0; i < 240; i++) {
      const wItemBase = rollLootItem(rngBase, 2, 'crate', 'standard', {
        uid: `wb_${i}`,
        routeBias: 'weapon',
        trackedWeaponId: null,
      });
      const wItemTracked = rollLootItem(rngTracked, 2, 'crate', 'standard', {
        uid: `wt_${i}`,
        routeBias: 'weapon',
        trackedWeaponId: 'railgun',
      });
      const tItem = rollLootItem(rngTreasure, 2, 'crate', 'standard', {
        uid: `tr_${i}`,
        routeBias: 'treasure',
      });
      const svItem = rollLootItem(rngVault, 2, 'crate', 'hardcore', {
        uid: `sv_${i}`,
        routeBias: 'side_vault',
        trackedWeaponId: 'shotgun',
      });

      expect(wItemBase.category).toBe('weapon');
      expect(wItemTracked.category).toBe('weapon');
      if (wItemBase.weaponId === 'railgun') baseRailCount++;
      if (wItemTracked.weaponId === 'railgun') trackedRailCount++;
      if (tItem.category === 'valuable' || tItem.category === 'core') treasureNonWeapon++;
      if (
        wItemBase.rarity === 'legendary' ||
        wItemTracked.rarity === 'legendary' ||
        tItem.rarity === 'legendary' ||
        svItem.rarity === 'legendary'
      ) {
        legendaryTotal++;
      }
      expect(['rare', 'epic']).toContain(svItem.rarity);
    }

    expect(trackedRailCount).toBeGreaterThan(baseRailCount + 35);
    expect(trackedRailCount / 240).toBeGreaterThan(0.52);
    expect(treasureNonWeapon / 240).toBeGreaterThan(0.85);
    expect(legendaryTotal).toBe(0);
  });

  it('supports outer-flank Side Vault 25s seal break -> short bridge rise -> grand chest, and safe timeout expiry', () => {
    // 1. Break seal within 25s -> short sunken bridge rises -> walk onto SV_L and open 1.4s grand chest!
    const world = new AuroraWorld(9901);
    world.unlockedStage = 2;
    const z2W = world.map.zones.find((z) => z.nodeId === '2W')!;
    const zSvL = world.map.zones.find((z) => z.nodeId === 'SV_L')!;
    const svBridge = world.map.bridges.find((b) => b.toZoneId === zSvL.zoneId)!;
    const svMidX = (svBridge.x1 + svBridge.x2) * 0.5;
    const svMidZ = (svBridge.z1 + svBridge.z2) * 0.5;

    // Sunken before breaking seal: strictly unpassable in SDF!
    expect(svBridge.unlocked).toBe(false);
    expect(getArchipelagoSDF(world.map, svMidX, svMidZ, world.unlockedStage)).toBeLessThan(-2.0);

    // Enter 2W -> 25s seal countdown begins
    world.player.x = z2W.cx - 12;
    world.player.z = z2W.cz;
    world.step(1 / 60, IDLE_INPUT);
    expect(z2W.sideVaultState).toBe('countdown');
    expect(z2W.sideVaultTimer).toBeCloseTo(SIDE_VAULT_SEAL_DURATION - 1 / 60, 1);

    const sealProp = world.props.find((p) => p.id === z2W.sideVaultSealPropId)!;
    expect(sealProp).toBeDefined();
    expect(sealProp.alive).toBe(true);

    // Trying to walk west across the sunken bridge gap is blocked by abyss SDF
    for (let i = 0; i < 60; i++) {
      world.step(1 / 60, { ...IDLE_INPUT, moveX: -1, moveY: 0 });
    }
    expect(getZoneAt(world.map, world.player.x, world.player.z)?.nodeId).not.toBe('SV_L');

    // Shatter vault_seal with overcharge shot -> short stone bridge rises and SDF connects!
    world.consumeEvents();
    world.projectiles.push({
      id: 99501,
      kind: 'player_rail',
      x: sealProp.x + 0.4,
      y: 0.9,
      z: sealProp.z,
      vx: -30,
      vy: 0,
      vz: 0,
      radius: 0.4,
      damage: 999,
      knockback: 0,
      life: 0,
      maxLife: 0.5,
      alive: true,
      bouncesLeft: 0,
      piercesLeft: 2,
      procCoeff: 1,
      lastHitId: -1,
    });
    world.step(1 / 60, IDLE_INPUT);
    const unlockEvs = world.consumeEvents();
    expect(unlockEvs.some((ev) => ev.type === 'side_vault_unlocked')).toBe(true);
    expect(z2W.sideVaultState).toBe('unlocked');
    expect(svBridge.unlocked).toBe(true);
    expect(getArchipelagoSDF(world.map, svMidX, svMidZ, world.unlockedStage)).toBeGreaterThan(1.5);
    expect(getArchipelagoSDF(world.map, zSvL.cx, zSvL.cz, world.unlockedStage)).toBeGreaterThan(5.0);

    // Step onto SV_L and channel the 1.4s grand chest -> opens with safeForModal = true!
    expect(SIDE_VAULT_CHEST_DURATION).toBeCloseTo(1.4, 2);
    const grandChest = world.pickups.find((pk) => pk.kind === 'chest' && pk.chestVariant === 'side_vault' && pk.zoneId === zSvL.zoneId)!;
    expect(grandChest).toBeDefined();
    world.player.x = grandChest.x;
    world.player.z = grandChest.z;
    world.consumeEvents();
    let openedSafeModal = false;
    for (let i = 0; i < 95; i++) {
      world.step(1 / 60, IDLE_INPUT);
      for (const ev of world.consumeEvents()) {
        if (ev.type === 'chest_opened' && ev.chestId === grandChest.id) {
          openedSafeModal = ev.safeForModal;
        }
      }
    }
    expect(grandChest.alive).toBe(false);
    expect(openedSafeModal).toBe(true);

    // 2. Timeout expiry after 25s: seal petrifies, bridge stays sunken, and main progression never softlocks!
    const wExpire = new AuroraWorld(9902);
    wExpire.unlockedStage = 2;
    const z2T = wExpire.map.zones.find((z) => z.nodeId === '2T')!;
    const svBridgeR = wExpire.map.bridges.find((b) => b.fromZoneId === z2T.zoneId && b.routeKind === 'side_vault')!;
    wExpire.player.x = z2T.cx - 12;
    wExpire.player.z = z2T.cz;
    wExpire.player.maxHp = 9999;
    wExpire.player.hp = 9999;
    let sawExpiredEvent = false;
    for (let i = 0; i < Math.ceil((SIDE_VAULT_SEAL_DURATION + 0.6) * 60); i++) {
      wExpire.step(1 / 60, IDLE_INPUT);
      if (wExpire.consumeEvents().some((ev) => ev.type === 'side_vault_expired')) {
        sawExpiredEvent = true;
        break;
      }
    }
    expect(sawExpiredEvent).toBe(true);
    expect(z2T.sideVaultState).toBe('expired');
    expect(svBridgeR.unlocked).toBe(false);
    const expiredSeal = wExpire.props.find((p) => p.id === z2T.sideVaultSealPropId)!;
    expect(expiredSeal.sealExpired).toBe(true);

    // Clearing main enemies on 2T still unlocks outgoing Stage-3 bridges cleanly!
    for (let w = 0; w < 2; w++) {
      for (const e of wExpire.enemies) e.alive = false;
      for (let i = 0; i < 110; i++) wExpire.step(1 / 60, IDLE_INPUT);
      if (w === 0 && wExpire.phase === 'choosing_upgrade') {
        expect(wExpire.pickUpgrade(0)).toBe(true);
      }
    }
    expect(wExpire.phase).toBe('choosing_upgrade');
    expect(wExpire.pickUpgrade(0)).toBe(true);
    expect(wExpire.unlockedStage).toBe(3);
  });

  it('enforces 1.2s chest lockpick channeling, walk-out & hit interruptions, combat vs safe appraisal, and 1x double appraisal', () => {
    const world = new AuroraWorld(7701);
    expect(CHEST_LOCKPICK_DURATION).toBeCloseTo(1.2, 2);
    const chests = world.pickups.filter((pk) => pk.kind === 'chest' && pk.zoneId === 0);
    expect(chests.length).toBe(2);
    const c1 = chests[0]!;
    const c2 = chests[1]!;

    // Place c1 at safe south-west spot and c2 at south-east spot while Island 1 enemies are still alive ('combat')
    c1.x = -6;
    c1.z = 10;
    c1.age = 1.0;
    c2.x = 6;
    c2.z = 10;
    c2.age = 1.0;
    for (const e of world.enemies) {
      e.x = 0;
      e.z = -10;
      e.attackCooldown = 99;
    }

    // 1. Channel c1 for 0.7s (< 1.2s) -> not opened yet!
    world.player.x = c1.x;
    world.player.z = c1.z;
    for (let i = 0; i < 42; i++) world.step(1 / 60, IDLE_INPUT);
    expect(c1.alive).toBe(true);
    expect(c1.lockpickProgress ?? 0).toBeGreaterThan(0.6);
    expect(world.getHudViewModel().lockpickingChest?.chestId).toBe(c1.id);

    // 2. Walk outside 2.5m radius -> lockpickProgress immediately resets to 0 ('left_circle')!
    world.consumeEvents();
    world.player.x = c1.x + 3.2;
    world.player.z = c1.z;
    world.step(1 / 60, IDLE_INPUT);
    expect(c1.lockpickProgress).toBe(0);
    expect(
      world
        .consumeEvents()
        .some((ev) => ev.type === 'chest_lockpick_interrupted' && ev.reason === 'left_circle'),
    ).toBe(true);

    // 3. Re-enter c1 for 0.6s, then take effective HP damage from enemy projectile -> resets to 0 ('damaged')!
    world.player.x = c1.x;
    world.player.z = c1.z;
    world.player.shield = 0;
    for (let i = 0; i < 36; i++) world.step(1 / 60, IDLE_INPUT);
    expect(c1.lockpickProgress ?? 0).toBeGreaterThan(0.5);

    world.consumeEvents();
    world.projectiles.push({
      id: 88901,
      kind: 'enemy_orb',
      x: world.player.x,
      y: 0.8,
      z: world.player.z,
      vx: 0,
      vy: 0,
      vz: 5,
      radius: 0.45,
      damage: 12,
      knockback: 3,
      life: 0,
      maxLife: 1.0,
      alive: true,
      bouncesLeft: 0,
      piercesLeft: 0,
      procCoeff: 0,
      lastHitId: -1,
    });
    world.step(1 / 60, IDLE_INPUT);
    expect(c1.lockpickProgress).toBe(0);
    expect(
      world
        .consumeEvents()
        .some((ev) => ev.type === 'chest_lockpick_interrupted' && ev.reason === 'damaged'),
    ).toBe(true);

    // 4. Channel c1 uninterrupted after hit stun clears during active combat -> opens with safeForModal === false!
    world.player.x = c1.x;
    world.player.z = c1.z;
    world.player.vx = 0;
    world.player.vz = 0;
    let c1SafeModal: boolean | null = null;
    for (let i = 0; i < 110; i++) {
      world.player.x = c1.x;
      world.player.z = c1.z;
      world.step(1 / 60, IDLE_INPUT);
      for (const ev of world.consumeEvents()) {
        if (ev.type === 'chest_opened' && ev.chestId === c1.id) {
          c1SafeModal = ev.safeForModal;
        }
      }
    }
    expect(c1.alive).toBe(false);
    expect(c1SafeModal).toBe(false);

    // 5. Clear Island 1 ('bridge_open'), then channel c2 -> opens with safeForModal === true & supports 1x double appraisal!
    for (let w = 0; w < 2; w++) {
      for (const e of world.enemies) e.alive = false;
      for (let i = 0; i < 110; i++) world.step(1 / 60, IDLE_INPUT);
    }
    expect(world.pickUpgrade(0)).toBe(true);
    expect(world.phase).toBe('bridge_open');

    world.player.x = c2.x;
    world.player.z = c2.z;
    let c2SafeModal: boolean | null = null;
    for (let i = 0; i < 80; i++) {
      world.step(1 / 60, IDLE_INPUT);
      for (const ev of world.consumeEvents()) {
        if (ev.type === 'chest_opened' && ev.chestId === c2.id) {
          c2SafeModal = ev.safeForModal;
        }
      }
    }
    expect(c2.alive).toBe(false);
    expect(c2SafeModal).toBe(true);
    expect(world.getHudViewModel().doubleChestAppraisalAvailable).toBe(true);

    const countBeforeDouble = world.player.safeBox.length + world.player.backpack.length;
    const bonusItem = world.claimDoubleChestAppraisal();
    expect(bonusItem).not.toBeNull();
    expect(bonusItem!.rarity).not.toBe('legendary');
    expect(world.player.safeBox.length + world.player.backpack.length).toBe(countBeforeDouble + 1);
    expect(world.getHudViewModel().doubleChestAppraisalAvailable).toBe(false);
    // Strict once-per-run cap (even after descending into D2!)
    expect(world.claimDoubleChestAppraisal()).toBeNull();
    expect(world.descendToNextDepth()).toBe(true);
    expect(world.doubleChestAppraisalUsed).toBe(true);
  });

  it('implements all 6 distinct weapons (chakram return homing + catch refund, mortar high-parabola over cover, tether anchor shock & pull)', () => {
    expect(WEAPON_IDS).toEqual(['pistol', 'shotgun', 'railgun', 'chakram', 'mortar', 'tether']);
    for (const wid of WEAPON_IDS) {
      expect(WEAPON_GEAR_META[wid].epicTrait.length).toBeGreaterThan(8);
      expect(WEAPON_GEAR_META[wid].legendaryTrait.length).toBeGreaterThan(8);
    }

    const world = new AuroraWorld(9001);
    world.enemies.length = 0;
    world.props.length = 0;
    world.player.x = 0;
    world.player.z = 4.0;

    // 1. CHAKRAM: outbound pierce -> live homing return curve to moved player + catch fireCooldown refund!
    world.setWeapon('chakram');
    world.enemies.push({
      ...createDummyEnemy(9101, 0, -2.5, 400),
    });
    world.player.fireCooldown = 0;
    world.step(1 / 60, { ...IDLE_INPUT, aimX: 0, aimY: -1, firing: true });
    const chakram = world.projectiles.find((p) => p.kind === 'player_chakram')!;
    expect(chakram).toBeDefined();

    // Step outbound until enemy is pierced once and chakram transitions to returning
    const dummy = world.enemies[0]!;
    for (let i = 0; i < 32; i++) world.step(1 / 60, IDLE_INPUT);
    const hpAfterOutbound = dummy.hp;
    expect(hpAfterOutbound).toBeLessThan(400);
    expect(chakram.chakramReturning).toBe(true);

    // Move player laterally to x = +5.0 -> returning chakram curves toward live player x and catches for CD refund!
    world.player.x = 5.0;
    world.player.z = 4.0;
    world.player.fireCooldown = 0.85;
    let caught = false;
    for (let i = 0; i < 55; i++) {
      const cdBefore = world.player.fireCooldown;
      world.step(1 / 60, IDLE_INPUT);
      if (!chakram.alive) {
        // Catch refunded ~0.12s on top of normal 1/60s dt tick!
        expect(cdBefore - world.player.fireCooldown).toBeGreaterThan(0.11);
        caught = true;
        break;
      }
    }
    expect(caught).toBe(true);

    // Overclock T3 Chakram throws twin blades
    world.player.weaponOverclockTiers.chakram = 3;
    world.player.fireCooldown = 0;
    world.step(1 / 60, { ...IDLE_INPUT, aimX: 0, aimY: -1, firing: true });
    expect(world.projectiles.filter((p) => p.kind === 'player_chakram').length).toBe(2);
    world.projectiles.length = 0;

    // 2. MORTAR: high-parabola vy arc clears blocking pillar & parapet mid-flight, explodes on landing & ignites brazier!
    world.setWeapon('mortar');
    world.player.x = 0;
    world.player.z = 5.5;
    world.props.push({
      id: 9201,
      stageIndex: 1,
      zoneId: 0,
      kind: 'pillar',
      x: 0,
      z: 2.2,
      radius: 1.15,
      height: 4.2,
      rotationY: 0,
      hp: 80,
      maxHp: 80,
      alive: true,
      hitFlash: 0,
      hitDirX: 0,
      hitDirZ: 1,
      damageStage: 0,
    });
    const targetBrazier = {
      id: 9202,
      stageIndex: 1,
      zoneId: 0,
      kind: 'brazier' as const,
      x: 0,
      z: -4.8,
      radius: 0.75,
      height: 1.2,
      rotationY: 0,
      hp: 18,
      maxHp: 18,
      alive: true,
      hitFlash: 0,
      hitDirX: 0,
      hitDirZ: 1,
      damageStage: 0 as const,
    };
    world.props.push(targetBrazier);
    const mortarEnemy = createDummyEnemy(9203, 0.8, -4.6, 260);
    world.enemies.length = 0;
    world.enemies.push(mortarEnemy);
    world.player.fireCooldown = 0;
    world.step(1 / 60, { ...IDLE_INPUT, aimX: 0, aimY: -1, firing: true });
    const shell = world.projectiles.find((p) => p.kind === 'player_mortar')!;
    expect(shell).toBeDefined();
    expect(shell.vy).toBeGreaterThan(5);

    let peakY = shell.y;
    for (let i = 0; i < 45; i++) {
      world.step(1 / 60, IDLE_INPUT);
      if (shell.alive && shell.y > peakY) peakY = shell.y;
    }
    expect(peakY).toBeGreaterThan(2.0); // True parabolic arc!
    expect(shell.alive).toBe(false);
    expect(world.props[0]!.alive).toBe(true); // Blocking pillar was cleared overhead!
    expect(targetBrazier.alive).toBe(false); // Brazier ignited on landing!
    expect(mortarEnemy.hp).toBeLessThan(260);

    // 3. TETHER: anchors onto pillar OR enemy, pulses 0.45s shock damage & pulls enemies toward anchored pillar!
    world.props.length = 0;
    world.enemies.length = 0;
    world.setWeapon('tether');
    world.player.x = 0;
    world.player.z = 5.0;
    const anchorPillar = {
      id: 9301,
      stageIndex: 1,
      zoneId: 0,
      kind: 'pillar' as const,
      x: 0,
      z: -1.0,
      radius: 1.0,
      height: 4.0,
      rotationY: 0,
      hp: 90,
      maxHp: 90,
      alive: true,
      hitFlash: 0,
      hitDirX: 0,
      hitDirZ: 1,
      damageStage: 0 as const,
    };
    world.props.push(anchorPillar);
    const pulledEnemy = createDummyEnemy(9302, 4.2, -1.0, 300);
    world.enemies.push(pulledEnemy);
    world.player.fireCooldown = 0;
    world.step(1 / 60, { ...IDLE_INPUT, aimX: 0, aimY: -1, firing: true });
    for (let i = 0; i < 15; i++) world.step(1 / 60, IDLE_INPUT);
    expect(world.tetherLinks.length).toBe(1);
    expect(world.tetherLinks[0]!.anchorKind).toBe('prop');

    const startDistToPillar = Math.hypot(pulledEnemy.x - anchorPillar.x, pulledEnemy.z - anchorPillar.z);
    for (let i = 0; i < 32; i++) world.step(1 / 60, IDLE_INPUT);
    const afterDistToPillar = Math.hypot(pulledEnemy.x - anchorPillar.x, pulledEnemy.z - anchorPillar.z);
    expect(afterDistToPillar).toBeLessThan(startDistToPillar - 0.4);

    // Direct enemy tether pulses shock every 0.45s
    world.tetherLinks.length = 0;
    world.props.length = 0;
    pulledEnemy.x = 0;
    pulledEnemy.z = 0;
    const hpBeforeShock = pulledEnemy.hp;
    world.player.fireCooldown = 0;
    world.step(1 / 60, { ...IDLE_INPUT, aimX: 0, aimY: -1, firing: true });
    for (let i = 0; i < 12; i++) world.step(1 / 60, IDLE_INPUT);
    expect(world.tetherLinks.some((lk) => lk.anchorKind === 'enemy' && lk.anchorId === pulledEnemy.id)).toBe(true);
    const hpAfterHarpoon = pulledEnemy.hp;
    expect(hpAfterHarpoon).toBeLessThan(hpBeforeShock);
    for (let i = 0; i < 32; i++) world.step(1 / 60, IDLE_INPUT);
    expect(pulledEnemy.hp).toBeLessThan(hpAfterHarpoon); // 0.45s shock tick landed!
  });

  it('strictly gates all 12 Purple (epic) & Gold (legendary) weapon traits on permanent rarity (never temporary T3 overclock)', () => {
    const makeTraitWorld = (weapon: WeaponId, rarity: 'rare' | 'epic' | 'legendary', chapter: ChapterId = 1) => {
      const vault = createStarterVault();
      const gear = makeWeaponGear(weapon, rarity, `perm_${weapon}_${rarity}`);
      vault.items.push(gear);
      vault.equippedPrimaryUid = gear.uid;
      const loadout = resolvePlayerLoadout(vault);
      const w = new AuroraWorld(9400, loadout.meta, 'standard', weapon, loadout, 1, chapter);
      w.enemies.length = 0;
      w.props.length = 0;
      w.player.x = 0;
      w.player.z = 4.0;
      return w;
    };

    // 0. NEGATIVE GUARDRAIL: Rare permanent weapon + T3 temporary in-run overclock NEVER unlocks Epic or Legendary traits!
    for (const wid of WEAPON_IDS) {
      const rareW = makeTraitWorld(wid, 'rare');
      rareW.player.weaponOverclockTiers[wid] = 3;
      expect(rareW.hasPermanentWeaponTrait(wid, 'epic')).toBe(false);
      expect(rareW.hasPermanentWeaponTrait(wid, 'legendary')).toBe(false);
    }
    const rareMortar = makeTraitWorld('mortar', 'rare');
    rareMortar.player.weaponOverclockTiers.mortar = 3;
    rareMortar.enemies.push(createDummyEnemy(9401, 0, -2.5, 400));
    rareMortar.step(1 / 60, { ...IDLE_INPUT, aimX: 0, aimY: -1, firing: true });
    for (let i = 0; i < 50; i++) rareMortar.step(1 / 60, IDLE_INPUT);
    expect(rareMortar.glazePools.length).toBe(0); // No Epic glaze pool on Rare+T3!

    // 1 & 2. PISTOL Epic (4th shot 3.5s sparkMarkTimer: +25% vuln & -35% slow) + Legendary (slash mark detonation 3.4m)
    const legPistol = makeTraitWorld('pistol', 'legendary');
    const pTarget = createDummyEnemy(9411, 0, 1.2, 500);
    const pBystander = createDummyEnemy(9412, 2.4, 1.2, 500);
    legPistol.enemies.push(pTarget, pBystander);
    legPistol.player.shotCounter = 3; // Next shot is 4th overcharge!
    legPistol.step(1 / 60, { ...IDLE_INPUT, aimX: 0, aimY: -1, firing: true });
    for (let i = 0; i < 10; i++) legPistol.step(1 / 60, IDLE_INPUT);
    expect(pTarget.sparkMarkTimer ?? 0).toBeGreaterThan(3.0);

    // Marked enemy takes +25% vulnerability compared to unmarked bystander
    const unmarkedCheck = createDummyEnemy(9413, -2.4, 1.2, 500);
    legPistol.enemies.push(unmarkedCheck);
    legPistol.projectiles.push(
      makeTestBullet(9414, 0, 1.2, 0, -20, 20),
      makeTestBullet(9415, -2.4, 1.2, 0, -20, 20),
    );
    legPistol.step(1 / 60, IDLE_INPUT);
    expect(500 - unmarkedCheck.hp).toBe(20);
    // pTarget lost 25 from that 20-dmg test bullet!
    const bystanderBeforeSlash = pBystander.hp;
    legPistol.player.x = 0;
    legPistol.player.z = 2.8;
    legPistol.performSlash(0, -1);
    for (let i = 0; i < 8; i++) legPistol.step(1 / 60, IDLE_INPUT);
    expect(pTarget.sparkMarkTimer ?? 0).toBe(0); // Consumed!
    expect(pBystander.hp).toBeLessThan(bystanderBeforeSlash); // 3.4m mark blast hit bystander!

    // 3 & 4. SHOTGUN Epic (>=3 pellets bowling ram) + Legendary (close >=4 pellets / prop shatter 6.5m shockwave)
    const legShotgun = makeTraitWorld('shotgun', 'legendary');
    const frontRam = createDummyEnemy(9421, 0, 1.8, 500);
    const rearPin = createDummyEnemy(9422, 0, -0.2, 500);
    const farWaveTarget = createDummyEnemy(9423, 1.8, -1.6, 500);
    legShotgun.enemies.push(frontRam, rearPin, farWaveTarget);
    legShotgun.step(1 / 60, { ...IDLE_INPUT, aimX: 0, aimY: -1, firing: true });
    let sawRam = false;
    for (let i = 0; i < 20; i++) {
      legShotgun.step(1 / 60, IDLE_INPUT);
      if ((frontRam.ramTimer ?? 0) > 0) sawRam = true;
    }
    expect(sawRam).toBe(true);
    expect(rearPin.hp).toBeLessThan(500); // Bowling ram + shockwave hit rear enemy!
    expect(farWaveTarget.hp).toBeLessThan(500); // 6.5m cliff-breaker shockwave reached far target!

    // 5 & 6. RAILGUN Epic (pierces jar/parapet & ignites brazier) + Legendary (pillar/mirror 1.35x ricochet + 2.2s RailArcZone)
    const legRail = makeTraitWorld('railgun', 'legendary');
    const lowParapet = {
      id: 9431,
      stageIndex: 1,
      zoneId: 0,
      kind: 'parapet' as const,
      x: 0,
      z: 1.5,
      radius: 0.9,
      height: 1.1,
      rotationY: 0,
      hp: 32,
      maxHp: 32,
      alive: true,
      hitFlash: 0,
      hitDirX: 0,
      hitDirZ: -1,
      damageStage: 0 as const,
    };
    const inlineBrazier = {
      id: 9432,
      stageIndex: 1,
      zoneId: 0,
      kind: 'brazier' as const,
      x: 0,
      z: 0.2,
      radius: 0.75,
      height: 1.2,
      rotationY: 0,
      hp: 18,
      maxHp: 18,
      alive: true,
      hitFlash: 0,
      hitDirX: 0,
      hitDirZ: -1,
      damageStage: 0 as const,
    };
    const bouncePillar = {
      id: 9433,
      stageIndex: 1,
      zoneId: 0,
      kind: 'pillar' as const,
      x: 0,
      z: -6.2,
      radius: 1.05,
      height: 4.0,
      rotationY: 0,
      hp: 220,
      maxHp: 220,
      alive: true,
      hitFlash: 0,
      hitDirX: 0,
      hitDirZ: -1,
      damageStage: 0 as const,
    };
    legRail.props.push(lowParapet, inlineBrazier, bouncePillar);
    const reflectedTarget = createDummyEnemy(9434, 5.5, -1.5, 400);
    legRail.enemies.push(reflectedTarget);
    legRail.step(1 / 60, { ...IDLE_INPUT, aimX: 0, aimY: -1, firing: true });
    for (let i = 0; i < 24; i++) legRail.step(1 / 60, IDLE_INPUT);
    expect(inlineBrazier.alive).toBe(false); // Epic ignited brazier!
    expect(legRail.railArcZones.length).toBeGreaterThanOrEqual(1); // Legendary left 2.2s RailArcZone!
    expect(reflectedTarget.hp).toBeLessThan(400); // Ricochet beam struck off-axis enemy!

    // Verify RailArcZone shocks enemies crossing it
    const zoneCrosser = createDummyEnemy(
      9435,
      (legRail.railArcZones[0]!.x1 + legRail.railArcZones[0]!.x2) * 0.5,
      (legRail.railArcZones[0]!.z1 + legRail.railArcZones[0]!.z2) * 0.5,
      300,
    );
    legRail.enemies.push(zoneCrosser);
    for (let i = 0; i < 25; i++) legRail.step(1 / 60, IDLE_INPUT);
    expect(zoneCrosser.hp).toBeLessThan(300);

    // 7 & 8. CHAKRAM Epic (3.2m returning vortex pull) + Legendary (Full-Moon Slapshot <=3.6m at 1.8x speed & 1.75x dmg)
    const legChakram = makeTraitWorld('chakram', 'legendary');
    legChakram.step(1 / 60, { ...IDLE_INPUT, aimX: 0, aimY: -1, firing: true });
    const chk = legChakram.projectiles.find((p) => p.kind === 'player_chakram')!;
    for (let i = 0; i < 30; i++) {
      legChakram.step(1 / 60, IDLE_INPUT);
      if (chk.chakramReturning) break;
    }
    expect(chk.chakramReturning).toBe(true);
    const vortexMob = createDummyEnemy(9441, chk.x + 1.4, chk.z + 2.0, 400);
    vortexMob.stunTimer = 5.0;
    const startVortexX = vortexMob.x;
    legChakram.enemies.push(vortexMob);
    for (let i = 0; i < 10; i++) legChakram.step(1 / 60, IDLE_INPUT);
    expect(vortexMob.x).toBeLessThan(startVortexX - 0.08); // Pulled inward toward returning blade path!

    // Step until returning chakram is within 3.6m of player, then performSlash -> Full-Moon Slapshot!
    for (let i = 0; i < 30; i++) {
      if (Math.hypot(chk.x - legChakram.player.x, chk.z - legChakram.player.z) <= 3.4) break;
      legChakram.step(1 / 60, IDLE_INPUT);
    }
    const dmgBeforeSlap = chk.damage;
    legChakram.consumeEvents();
    legChakram.performSlash(0, -1);
    expect(chk.chakramSlapshot).toBe(true);
    expect(chk.chakramReturning).toBe(false);
    expect(chk.damage).toBeGreaterThanOrEqual(Math.round(dmgBeforeSlap * 1.7));
    expect(Math.hypot(chk.vx, chk.vz)).toBeGreaterThan(45);
    expect(legChakram.consumeEvents().some((ev) => ev.type === 'chakram_slapshot')).toBe(true);

    // 9 & 10. MORTAR Epic (2.5s GlazePoolZone: 40% slow + 0.4s burn + 3.6m brazier ignite) + Legendary (3x 120deg cluster shells)
    const legMortar = makeTraitWorld('mortar', 'legendary');
    const nearbyBrazier = {
      id: 9451,
      stageIndex: 1,
      zoneId: 0,
      kind: 'brazier' as const,
      x: 3.4,
      z: -4.8,
      radius: 0.75,
      height: 1.2,
      rotationY: 0,
      hp: 18,
      maxHp: 18,
      alive: true,
      hitFlash: 0,
      hitDirX: 0,
      hitDirZ: -1,
      damageStage: 0 as const,
    };
    legMortar.props.push(nearbyBrazier);
    legMortar.step(1 / 60, { ...IDLE_INPUT, aimX: 0, aimY: -1, firing: true });
    let sawClusterShells = 0;
    for (let i = 0; i < 45; i++) {
      legMortar.step(1 / 60, IDLE_INPUT);
      const clusters = legMortar.projectiles.filter((p) => p.kind === 'player_mortar' && p.isClusterMini).length;
      if (clusters > sawClusterShells) sawClusterShells = clusters;
    }
    expect(legMortar.glazePools.length).toBe(1);
    expect(sawClusterShells).toBe(3); // Legendary 3 cluster mini-shells!
    expect(nearbyBrazier.alive).toBe(false); // Ignited within 3.6m of GlazePool!

    const poolWalker = createDummyEnemy(9452, legMortar.glazePools[0]!.x, legMortar.glazePools[0]!.z, 300);
    legMortar.enemies.push(poolWalker);
    for (let i = 0; i < 30; i++) legMortar.step(1 / 60, IDLE_INPUT);
    expect(poolWalker.hp).toBeLessThan(300); // 0.4s burn tick!

    // 11 & 12. TETHER Epic (<=10m dual-anchor tripwire shock/slow) + Legendary (performSlash Tangent Overload snap)
    const legTether = makeTraitWorld('tether', 'legendary');
    legTether.player.weaponOverclockTiers.tether = 2;
    const anchorA = createDummyEnemy(9461, -2.5, 0, 500);
    const anchorB = createDummyEnemy(9462, 2.5, 0, 500);
    const wireCrosser = createDummyEnemy(9463, 0, 0, 500);
    legTether.enemies.push(anchorA, anchorB, wireCrosser);
    legTether.player.fireCooldown = 0;
    legTether.step(1 / 60, { ...IDLE_INPUT, aimX: -0.6, aimY: -0.8, firing: true });
    for (let i = 0; i < 12; i++) legTether.step(1 / 60, IDLE_INPUT);
    legTether.player.fireCooldown = 0;
    legTether.step(1 / 60, { ...IDLE_INPUT, aimX: 0.6, aimY: -0.8, firing: true });
    for (let i = 0; i < 28; i++) legTether.step(1 / 60, IDLE_INPUT);
    expect(legTether.tetherLinks.length).toBe(2);
    expect(wireCrosser.hp).toBeLessThan(500); // Shocked by Epic tripwire between anchorA & anchorB!

    // Perform slash -> Tangent Overload snaps all active tethers & hurls anchored enemies!
    const hpABeforeSnap = anchorA.hp;
    legTether.consumeEvents();
    legTether.performSlash(1, 0);
    expect(legTether.tetherLinks.length).toBe(0);
    expect(anchorA.hp).toBeLessThan(hpABeforeSnap);
    expect(Math.hypot(anchorA.vx, anchorA.vz)).toBeGreaterThan(15);
    expect(legTether.consumeEvents().some((ev) => ev.type === 'tether_snapped')).toBe(true);
  });

  it('delivers 5 blessing choices per 4-island run, 3.5x recipe pair-weighting, and all 4 Dual-Lv.2 Synergy Super-Weapons', () => {
    expect(SYNERGY_IDS).toEqual(['syn_cliff_plow', 'syn_kiln_nova', 'syn_astral_spear', 'syn_prism_fan']);

    // 1. Verify 5-Blessing Cadence across Stages 1..3 before entering Stage 4 Boss!
    const runWorld = new AuroraWorld(9501);
    let totalBlessingsPicked = 0;

    // Stage 1: 2 waves -> Pick 1 (Island Clear)
    for (let w = 0; w < 2; w++) {
      for (const e of runWorld.enemies) e.alive = false;
      for (let i = 0; i < 110; i++) runWorld.step(1 / 60, IDLE_INPUT);
    }
    expect(runWorld.phase).toBe('choosing_upgrade');
    expect(runWorld.getHudViewModel().midStageAltar).toBe(false);
    expect(runWorld.chooseUpgrade(0)).toBe(true);
    totalBlessingsPicked++;
    expect(runWorld.phase).toBe('bridge_open');

    // Enter Stage 2 (left weapon island) -> Wave 1 Clear = Pick 2 (Mid-Stage Altar -> resumes Wave 2!) -> Wave 2 Clear = Pick 3!
    const z2 = runWorld.map.zones[1]!;
    runWorld.player.x = z2.cx;
    runWorld.player.z = z2.cz;
    runWorld.step(1 / 60, IDLE_INPUT);
    expect(runWorld.stageIndex).toBe(2);
    for (const e of runWorld.enemies) e.alive = false;
    for (let i = 0; i < 60; i++) runWorld.step(1 / 60, IDLE_INPUT);
    expect(runWorld.phase).toBe('choosing_upgrade');
    expect(runWorld.getHudViewModel().midStageAltar).toBe(true);
    expect(runWorld.chooseUpgrade(0)).toBe(true);
    totalBlessingsPicked++;
    expect(runWorld.phase).toBe('combat');
    expect(runWorld.waveInStage).toBe(2);
    expect(runWorld.enemies.filter((e) => e.alive).length).toBeGreaterThan(0);

    for (const e of runWorld.enemies) e.alive = false;
    for (let i = 0; i < 60; i++) runWorld.step(1 / 60, IDLE_INPUT);
    expect(runWorld.phase).toBe('choosing_upgrade');
    expect(runWorld.chooseUpgrade(0)).toBe(true);
    totalBlessingsPicked++;
    expect(runWorld.phase).toBe('bridge_open');

    // Enter Stage 3 -> Wave 1 Clear = Pick 4 (Mid-Stage Altar) -> Wave 2 Clear = Pick 5!
    const outBridge = runWorld.map.bridges.find((b) => b.fromZoneId === z2.zoneId && b.unlocked)!;
    const z3 = runWorld.map.zones[outBridge.toZoneId]!;
    runWorld.player.x = z3.cx;
    runWorld.player.z = z3.cz + (z3.shape === 'ring' ? 12 : 0);
    runWorld.step(1 / 60, IDLE_INPUT);
    expect(runWorld.stageIndex).toBe(3);
    for (const e of runWorld.enemies) e.alive = false;
    for (let i = 0; i < 60; i++) runWorld.step(1 / 60, IDLE_INPUT);
    expect(runWorld.phase).toBe('choosing_upgrade');
    expect(runWorld.getHudViewModel().midStageAltar).toBe(true);
    expect(runWorld.chooseUpgrade(0)).toBe(true);
    totalBlessingsPicked++;
    expect(runWorld.phase).toBe('combat');
    expect(runWorld.waveInStage).toBe(2);

    for (const e of runWorld.enemies) e.alive = false;
    for (let i = 0; i < 60; i++) runWorld.step(1 / 60, IDLE_INPUT);
    expect(runWorld.phase).toBe('choosing_upgrade');
    expect(runWorld.chooseUpgrade(0)).toBe(true);
    totalBlessingsPicked++;
    expect(totalBlessingsPicked).toBe(5);
    expect(runWorld.unlockedStage).toBe(4);

    // 2. Pair-Weighting (3.5x) & `completesSynergy` tag check
    const weightWorld = new AuroraWorld(9502);
    weightWorld.upgradeOfferSeq = 2;
    weightWorld.player.upgrades.push('parry_nova');
    weightWorld.player.upgradeLevels.parry_nova = 2;
    weightWorld.player.upgrades.push('homing_missiles');
    weightWorld.player.upgradeLevels.homing_missiles = 1;
    let missileLv2Offers = 0;
    let sawCompletesBadge = false;
    for (let t = 0; t < 120; t++) {
      const choices = weightWorld.rollUpgradeChoices();
      const hit = choices.find((c) => c.def.id === 'homing_missiles');
      if (hit) {
        missileLv2Offers++;
        if (hit.completesSynergy === 'syn_astral_spear') sawCompletesBadge = true;
      }
    }
    // Unweighted uniform 2-3 of 8 remaining blessings would be ~30%; 3.5x pair-weighting pushes it > 62%!
    expect(missileLv2Offers / 120).toBeGreaterThan(0.58);
    expect(sawCompletesBadge).toBe(true);

    // 3. Auto-awakening + Combat Verification for ALL 4 Super-Weapons!
    const grantSynergy = (w: AuroraWorld, synId: SynergyId) => {
      const [a, b] = SYNERGY_DEFS[synId].recipe;
      w.player.upgrades = [a, b];
      w.player.upgradeLevels[a] = 2;
      w.player.upgradeLevels[b] = 1;
      w.phase = 'choosing_upgrade';
      w.upgradeChoices = [
        {
          def: {
            id: b,
            archetype: 'storm',
            archetypeLabel: 'test',
            name: b,
            tag: 'test',
            descLv1: '',
            descLv2: '',
            accent: 'gold',
          },
          nextLevel: 2,
          desc: '',
          completesSynergy: synId,
        },
      ];
      w.consumeEvents();
      expect(w.chooseUpgrade(0)).toBe(true);
      expect(w.player.activeSynergies).toContain(synId);
      expect(w.getHudViewModel().activeSynergies).toContain(synId);
      expect(w.consumeEvents().some((ev) => ev.type === 'synergy_awakened' && ev.synergyId === synId)).toBe(true);
      w.phase = 'combat';
      w.enemies.length = 0;
      w.props.length = 0;
      w.projectiles.length = 0;
    };

    // (a) syn_cliff_plow: 1.45x enlarged slash range + striking pillar triggers cross-shockwave & 1.1s lightning stun
    const wPlow = new AuroraWorld(9510);
    grantSynergy(wPlow, 'syn_cliff_plow');
    wPlow.player.x = 0;
    wPlow.player.z = 4.0;
    wPlow.props.push({
      id: 9511,
      stageIndex: 1,
      zoneId: 0,
      kind: 'pillar',
      x: 0,
      z: -1.5,
      radius: 1.0,
      height: 4.0,
      rotationY: 0,
      hp: 90,
      maxHp: 90,
      alive: true,
      hitFlash: 0,
      hitDirX: 0,
      hitDirZ: -1,
      damageStage: 0,
    });
    const lateralEnemy = createDummyEnemy(9512, 4.2, -1.5, 400);
    wPlow.enemies.push(lateralEnemy);
    wPlow.performSlash(0, -1);
    expect(wPlow.player.slashRange).toBeGreaterThan(7.8); // 3.45 * 1.6 * 1.45 = 8.0m!
    for (let i = 0; i < 6; i++) wPlow.step(1 / 60, IDLE_INPUT);
    expect(lateralEnemy.hp).toBeLessThan(400);
    expect(lateralEnemy.stunTimer).toBeGreaterThanOrEqual(1.0); // 1.1s lightning stun!

    // (b) syn_kiln_nova: black hole collapse triggers 6.2m Supernova + chain blasts + ignites braziers <= 8.5m
    const wNova = new AuroraWorld(9520);
    grantSynergy(wNova, 'syn_kiln_nova');
    const farBrazier = {
      id: 9521,
      stageIndex: 1,
      zoneId: 0,
      kind: 'brazier' as const,
      x: 7.8,
      z: 0,
      radius: 0.75,
      height: 1.2,
      rotationY: 0,
      hp: 18,
      maxHp: 18,
      alive: true,
      hitFlash: 0,
      hitDirX: 1,
      hitDirZ: 0,
      damageStage: 0 as const,
    };
    wNova.props.push(farBrazier);
    const novaEnemy = createDummyEnemy(9522, 4.8, 0, 500);
    wNova.enemies.push(novaEnemy);
    wNova.blackHoles.push({ id: 9523, x: 0, z: 0, radius: 7.6, life: 1.24, maxLife: 1.25 });
    wNova.step(1 / 60, IDLE_INPUT);
    expect(farBrazier.alive).toBe(false); // Ignited at 7.8m (<= 8.5m)!
    expect(novaEnemy.hp).toBeLessThan(380); // Supernova + pulled-enemy chain blast!

    // (c) syn_astral_spear: golden-orb parry restores 100% maxShield + fires 3 high-pierce player_astral_spear lances
    const wSpear = new AuroraWorld(9530);
    wSpear.enemies.length = 0;
    wSpear.props.length = 0;
    grantSynergy(wSpear, 'syn_astral_spear');
    wSpear.player.x = 0;
    wSpear.player.z = 4.0;
    wSpear.player.maxShield = 60;
    wSpear.player.shield = 0;
    const lineE1 = createDummyEnemy(9531, 0, 0.5, 900);
    const lineE2 = createDummyEnemy(9532, 0, -9.5, 500);
    lineE1.stunTimer = 5.0;
    lineE2.stunTimer = 5.0;
    wSpear.enemies.push(lineE1, lineE2);
    wSpear.projectiles.push({
      id: 9533,
      kind: 'enemy_parryable',
      x: 0,
      y: 0.9,
      z: 2.2,
      vx: 0,
      vy: 0,
      vz: 10,
      radius: 0.5,
      damage: 20,
      knockback: 6,
      life: 0,
      maxLife: 2.5,
      alive: true,
      bouncesLeft: 0,
      piercesLeft: 0,
      procCoeff: 0,
      lastHitId: -1,
    });
    wSpear.performSlash(0, -1);
    expect(wSpear.player.shield).toBe(60); // 100% maxShield restored!
    expect(wSpear.projectiles.filter((p) => p.kind === 'player_astral_spear').length).toBe(3);
    for (let i = 0; i < 45; i++) wSpear.step(1 / 60, IDLE_INPUT);
    expect(lineE1.hp).toBeLessThan(900);
    expect(lineE2.hp).toBeLessThan(500); // Skewered in line!

    // (d) syn_prism_fan: multishot hitting multiple targets weaves refracted rail_beam laser web slicing enemies between!
    const wFan = new AuroraWorld(9540);
    wFan.enemies.length = 0;
    wFan.props.length = 0;
    grantSynergy(wFan, 'syn_prism_fan');
    wFan.player.x = 0;
    wFan.player.z = 5.0;
    const leftHit = createDummyEnemy(9541, -1.5, -0.5, 400);
    const rightHit = createDummyEnemy(9542, 1.5, -0.5, 400);
    const midWebTarget = createDummyEnemy(9543, 0, -0.5, 400);
    wFan.enemies.push(leftHit, rightHit, midWebTarget);
    // Fire two side bolts that strike leftHit & rightHit without directly touching midWebTarget
    wFan.projectiles.push(
      makeTestBullet(9544, -1.5, 0.2, 0, -25, 14),
      makeTestBullet(9545, 1.5, 0.2, 0, -25, 14),
    );
    wFan.consumeEvents();
    for (let i = 0; i < 5; i++) wFan.step(1 / 60, IDLE_INPUT);
    const fanEvents = wFan.consumeEvents();
    expect(fanEvents.some((ev) => ev.type === 'rail_beam' && ev.colorHex === 0x7efbff)).toBe(true);
    expect(midWebTarget.hp).toBeLessThan(400); // Sliced by the woven prism laser beam between leftHit & rightHit!
  });

  it('binds all 15 antiques to Chapters 1..5 & challenge tiers (side_vault/boss/depth) and mints first-discovery Forge Embryos', () => {
    expect(VALUABLE_IDS.length).toBe(15);
    expect(BOUNTY_CHAIN.length).toBe(20);

    for (const ch of CHAPTER_IDS) {
      const sv = getChapterValuableKind(ch, 'side_vault');
      const boss = getChapterValuableKind(ch, 'boss');
      const depth = getChapterValuableKind(ch, 'depth');
      expect(sv).not.toBe(boss);
      expect(boss).not.toBe(depth);
      expect(VALUABLE_META[sv].chapter).toBe(ch);
      expect(VALUABLE_META[sv].sourceKind).toBe('side_vault');
      expect(VALUABLE_META[sv].minRarity).toBe('rare');
      expect(VALUABLE_META[sv].firstBonus).toBe(40);

      expect(VALUABLE_META[boss].chapter).toBe(ch);
      expect(VALUABLE_META[boss].sourceKind).toBe('boss');
      expect(VALUABLE_META[boss].minRarity).toBe('epic');
      expect(VALUABLE_META[boss].firstBonus).toBe(80);

      expect(VALUABLE_META[depth].chapter).toBe(ch);
      expect(VALUABLE_META[depth].sourceKind).toBe('depth');
      expect(VALUABLE_META[depth].minRarity).toBe('epic');
      expect(VALUABLE_META[depth].firstBonus).toBe(160);

      const rng = new SeededRng(9000 + ch * 137);
      let sawSv = false;
      let sawBoss = false;
      let sawDepth = false;
      for (let i = 0; i < 120; i++) {
        const dropSv = rollLootItem(rng, 2, 'crate', 'standard', {
          uid: `sv_${ch}_${i}`,
          chapter: ch,
          depthTier: 1,
          routeBias: 'side_vault',
        });
        expect(dropSv.rarity).not.toBe('legendary');
        if (dropSv.category === 'valuable') {
          expect(dropSv.valuableKind).toBe(sv);
          expect(['rare', 'epic']).toContain(dropSv.rarity);
          sawSv = true;
        }

        const dropBoss = rollLootItem(rng, 4, 'boss', 'standard', {
          uid: `bs_${ch}_${i}`,
          chapter: ch,
          depthTier: 1,
        });
        expect(dropBoss.rarity).not.toBe('legendary');
        if (dropBoss.category === 'valuable') {
          expect(dropBoss.valuableKind).toBe(boss);
          expect(dropBoss.rarity).toBe('epic');
          sawBoss = true;
        }

        const dropDepth = rollLootItem(rng, 4, 'boss', 'hardcore', {
          uid: `dp_${ch}_${i}`,
          chapter: ch,
          depthTier: 2,
          isElite: true,
        });
        expect(dropDepth.rarity).not.toBe('legendary');
        if (dropDepth.category === 'valuable') {
          expect(dropDepth.valuableKind).toBe(depth);
          expect(dropDepth.rarity).toBe('epic');
          sawDepth = true;
        }
      }
      expect(sawSv).toBe(true);
      expect(sawBoss).toBe(true);
      expect(sawDepth).toBe(true);
    }

    // Verify first-discovery Stardust (40 + 80 + 160 = 280) + Chapter Forge Embryo rarities & trackedWeaponId override!
    const vault = createStarterVault();
    vault.trackedWeaponId = 'chakram';
    const ch2Items = [
      makeValuableGear('glaze_gourd', 'rare', 'test_v1'),
      makeValuableGear('toad_censer', 'epic', 'test_v2'),
      makeValuableGear('kiln_heart', 'epic', 'test_v3'),
    ];
    const resTracked = recordDiscoveredValuables(vault, ch2Items);
    expect(resTracked.newlyDiscovered).toEqual(['glaze_gourd', 'toad_censer', 'kiln_heart']);
    expect(resTracked.bonusStardust).toBe(40 + 80 + 160);
    expect(resTracked.forgeEmbryos.map((e) => e.rarity)).toEqual(['uncommon', 'rare', 'epic']);
    expect(resTracked.forgeEmbryos.every((e) => e.weaponId === 'chakram')).toBe(true);

    // Without trackedWeaponId, falls back to CHAPTER_SIGNATURE_WEAPON[chapter]
    vault.trackedWeaponId = null;
    const resSig = recordDiscoveredValuables(vault, [makeValuableGear('crane_plume', 'epic', 'test_v4')]);
    expect(resSig.bonusStardust).toBe(80);
    expect(resSig.forgeEmbryos[0]?.weaponId).toBe(CHAPTER_SIGNATURE_WEAPON[4]);
    expect(resSig.forgeEmbryos[0]?.rarity).toBe('rare');
  });
});

function createDummyEnemy(id: number, x: number, z: number, hp: number) {
  return {
    id,
    stageIndex: 1,
    zoneId: 0,
    kind: 'sentinel' as const,
    isElite: false,
    x,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    radius: 0.72,
    hp,
    maxHp: hp,
    facingX: 0,
    facingZ: 1,
    attackCooldown: 99,
    telegraphTimer: 0,
    telegraphDuration: 0.5,
    chargeState: 'idle' as const,
    chargeDirX: 0,
    chargeDirZ: 1,
    chargeTimer: 0,
    sniperAimX: 0,
    sniperAimZ: 1,
    sniperLocked: false,
    bomberFuse: 0,
    bossPatternIndex: 0,
    bossTelegraphKind: 'none' as const,
    bossStaggerHits: 0,
    bossPhase2Triggered: false,
    hitFlash: 0,
    hitDirX: 0,
    hitDirZ: 1,
    microStunTimer: 0,
    stunTimer: 0,
    falling: false,
    fallTimer: 0,
    fallSpinX: 0,
    fallSpinZ: 0,
    spawnTimer: 0,
    spawnDuration: 0.1,
    alive: true,
    walkCycle: 0,
  };
}

function makeTestBullet(id: number, x: number, z: number, vx: number, vz: number, damage: number) {
  return {
    id,
    kind: 'player_spark' as const,
    x,
    y: 0.8,
    z,
    vx,
    vy: 0,
    vz,
    radius: 0.25,
    damage,
    knockback: 2,
    life: 0,
    maxLife: 0.5,
    alive: true,
    bouncesLeft: 0,
    piercesLeft: 0,
    procCoeff: 0,
    lastHitId: -1,
  };
}
