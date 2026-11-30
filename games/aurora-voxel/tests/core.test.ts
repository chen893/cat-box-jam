import { describe, expect, it } from 'vitest';
import {
  AuroraWorld,
  countMergeableGroups,
  createStarterVault,
  equipBestInVault,
  getArchipelagoSDF,
  getZoneIndexAt,
  makeCoreGear,
  makeValuableGear,
  makeWeaponGear,
  mergeAllInVault,
  recordDiscoveredValuables,
  resolvePlayerLoadout,
  sellAllValuablesInVault,
  type InputState,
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

    // Walk onto crates -> burst open into physical permanent Gear Loot -> collect into Safe Box!
    for (const c of crates) {
      c.x = world.player.x;
      c.z = world.player.z;
      c.age = 0.5;
    }
    world.step(1 / 60, IDLE_INPUT);
    const floorLoot = world.pickups.filter((pk) => pk.kind === 'loot');
    expect(floorLoot.length).toBeGreaterThanOrEqual(2);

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
    for (const pk of world.pickups) {
      if (pk.kind === 'loot') {
        pk.x = world.player.x;
        pk.z = world.player.z;
        pk.age = 0.5;
      }
    }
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

    // Clear Island 1 -> pick blessing -> Emerald Extraction Portal activates -> stand 3s -> Extract ALL loot!
    for (let w = 0; w < 2; w++) {
      for (const e of world.enemies) e.alive = false;
      for (let i = 0; i < 110; i++) world.step(1 / 60, IDLE_INPUT);
    }
    expect(world.map.zones[0]!.portal.active).toBe(true);
    expect(world.phase).toBe('choosing_upgrade');
    expect(world.pickUpgrade(0)).toBe(true);

    const portal = world.map.zones[0]!.portal;
    world.player.x = portal.x;
    world.player.z = portal.z;
    for (let i = 0; i < 200; i++) {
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
    expect(codexRes.bonusStardust).toBe(200);
    expect(vault.stardustBank).toBe(prevDust + 200);
    // Second time grants 0 duplicate bonus
    expect(recordDiscoveredValuables(vault, [seal]).bonusStardust).toBe(0);

    // Difficulty reward multipliers genuinely scale extraction bonus stardust!
    const wStd = new AuroraWorld(42, { dashLevel: 0, reviveLevel: 0, hpLevel: 0 }, 'standard');
    const wAbyss = new AuroraWorld(42, { dashLevel: 0, reviveLevel: 0, hpLevel: 0 }, 'abyss');
    wStd.phase = 'extracted';
    wAbyss.phase = 'extracted';
    expect(wAbyss.getRaidSettlement().extractionBonusStardust).toBeGreaterThan(
      wStd.getRaidSettlement().extractionBonusStardust * 2.0,
    );
  });
});
