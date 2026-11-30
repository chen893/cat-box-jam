import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  type MeshLambertMaterial,
  type Texture,
} from 'three';
import type { EnemyKind, PickupKind, PropKind, WeaponId } from '@aurora-voxel/core';
import { createStylizedVoxelMaterial, VoxelGridBuilder } from './voxel-baker.ts';

/** Cached true-voxel geometries baked once via VoxelGridBuilder (zero runtime GC!) */
export interface BakedModelLibrary {
  playerBody: BufferGeometry;
  playerSword: BufferGeometry;
  playerGuns: Record<WeaponId, BufferGeometry>;
  pickups: Record<PickupKind, BufferGeometry>;
  parryOrb: BufferGeometry;
  missile: BufferGeometry;
  enemies: Record<EnemyKind, BufferGeometry>;
  props: Record<PropKind, BufferGeometry>;
}

let cachedLibrary: BakedModelLibrary | null = null;

export function getBakedModelLibrary(): BakedModelLibrary {
  if (cachedLibrary) return cachedLibrary;
  cachedLibrary = {
    playerBody: bakeAstrolabeArtificerBody(),
    playerSword: bakeCrystalLongblade(),
    playerGuns: {
      pistol: bakeCopperSparkPistol(),
      shotgun: bakeDragonScatterShotgun(),
      railgun: bakePrismRailLance(),
    },
    pickups: {
      stardust: bakeStardustCrystal(),
      heal: bakeEmeraldHealCrystal(),
      chest: bakeOrnateStarChest(),
      loot: bakeLootRelicCapsule(),
    },
    parryOrb: bakeParrySunOrb(),
    missile: bakeHomingMissile(),
    enemies: {
      roller: bakeRollerGolem(),
      prism: bakePrismTurret(),
      sentinel: bakeGildedSentinel(),
      sniper: bakeVoidSniper(),
      bomber: bakeKilnBomber(),
      boss: bakeBossColossus(),
    },
    props: {
      jar: bakeGlazedCeramicJars(),
      pillar: bakeTravertinePillar(),
      parapet: bakeCarvedParapet(),
      brazier: bakeExplosiveBrazier(),
    },
  };
  return cachedLibrary;
}

/**
 * Celestial Kiln Artificer — high-craft 18x24x18 micro-voxel vinyl hero:
 * flared deep-teal & obsidian cloak, ivory tabard, forged-copper pauldrons,
 * shadowed astrolabe brimmed hood with glowing cyan eyes, and glowing dorsal Star-Kiln lantern core!
 */
function bakeAstrolabeArtificerBody(): BufferGeometry {
  const b = new VoxelGridBuilder(18, 24, 18);
  // Obsidian artificer boots + brass toe-caps
  b.box(5, 0, 7, 7, 3, 10, 0x1b2234);
  b.box(10, 0, 7, 12, 3, 10, 0x1b2234);
  b.box(5, 0, 10, 7, 1, 11, 0xc98232);
  b.box(10, 0, 10, 12, 1, 11, 0xc98232);

  // Flared deep-teal & twilight-indigo artificer coat skirt
  b.box(4, 3, 6, 13, 10, 11, 0x1d5e6e);
  b.box(5, 3, 5, 12, 9, 12, 0x164959);
  b.box(3, 3, 7, 4, 6, 10, 0x164959);
  b.box(13, 3, 7, 14, 6, 10, 0x164959);
  // Gold hem trim & ivory front tabard
  b.box(6, 4, 12, 11, 11, 12, 0xefe9dc);
  b.box(7, 3, 12, 10, 3, 12, 0xd99238);
  // Forged copper waist belt + glowing star-jade buckle
  b.box(4, 6, 6, 13, 7, 12, 0xc98232);
  b.box(8, 6, 12, 9, 7, 13, 0xf5c676);
  b.set(8, 7, 13, 0x4df0e6, 0.9);
  b.set(9, 7, 13, 0x4df0e6, 0.9);

  // Upper torso & sculpted bronze-and-ivory shoulder pauldrons
  b.box(4, 10, 6, 13, 13, 11, 0x247285);
  b.box(2, 11, 6, 4, 13, 11, 0xd98a36);
  b.box(13, 11, 6, 15, 13, 11, 0xd98a36);
  b.box(2, 13, 7, 4, 14, 10, 0xf5c676);
  b.box(13, 13, 7, 15, 14, 10, 0xf5c676);
  b.box(5, 13, 5, 12, 14, 11, 0xefe9dc); // High ivory scarf collar

  // Shadowed visage under conical astrolabe artificer hat/hood + glowing cyan eyes!
  b.box(5, 14, 6, 12, 18, 11, 0x1b4d5c);
  b.box(6, 14, 10, 11, 17, 12, 0x0f1524); // Deep shadowed face hollow
  b.box(6, 15, 12, 7, 16, 12, 0x64fff6, 1.0); // Left glowing cyan eye
  b.box(10, 15, 12, 11, 16, 12, 0x64fff6, 1.0); // Right glowing cyan eye
  // Brimmed astrolabe hood & golden crown finial
  b.box(4, 18, 5, 13, 19, 13, 0x1f5b6b);
  b.box(5, 18, 13, 12, 18, 14, 0xd99238); // Golden front visor trim
  b.box(5, 19, 6, 12, 20, 11, 0x28768a);
  b.box(6, 21, 7, 11, 21, 10, 0x2f8599);
  b.box(8, 22, 8, 9, 23, 9, 0xf5c676, 0.35);

  // Dorsal Star-Kiln Lantern Backpack (looks rich & iconic from the gameplay rear camera!)
  b.box(6, 7, 3, 11, 13, 5, 0x252e45);
  b.box(6, 12, 3, 11, 13, 5, 0xd98a36);
  b.box(6, 7, 3, 11, 7, 5, 0xd98a36);
  b.box(7, 8, 2, 10, 11, 3, 0x4df0e6, 0.95); // Glowing star-kiln furnace core on back!
  b.box(8, 9, 2, 9, 10, 2, 0xd8fffc, 1.0);
  return b.bake(0.078);
}

function bakeCrystalLongblade(): BufferGeometry {
  const b = new VoxelGridBuilder(6, 4, 20);
  b.box(2, 1, 0, 3, 2, 3, 0x5c3a24); // Wrapped grip
  b.box(2, 1, 0, 3, 2, 0, 0xf5c676); // Pommel
  b.box(0, 1, 4, 5, 2, 5, 0xd98a36); // Winged bronze crossguard
  b.box(2, 1, 4, 3, 2, 5, 0x4df0e6, 0.9); // Guard gem
  b.box(2, 1, 6, 3, 2, 16, 0x3ce8d8, 0.72); // Faceted aurora crystal blade
  b.box(2, 2, 7, 3, 2, 17, 0xc8fffa, 1.0); // White-hot top razor spine
  b.box(2, 1, 17, 3, 1, 19, 0xd8fffc, 1.0); // Tapered needle tip
  return b.bake(0.068, true, false, 0);
}

/** High-Detail Steampunk Copper & Ivory Revolver ("星火双铳") — round glowing cyan cylinder + brass barrel */
function bakeCopperSparkPistol(): BufferGeometry {
  const b = new VoxelGridBuilder(7, 9, 18);
  // Ergonomic curved ivory grip + forged-brass buttplate
  b.box(2, 0, 0, 4, 1, 2, 0xd98a36);
  b.box(2, 1, 0, 4, 4, 3, 0xf0e9da);
  // Brass trigger guard & dark forged-steel receiver frame (top & bottom straps frame the cylinder!)
  b.box(3, 2, 3, 3, 3, 6, 0xc98232);
  b.box(2, 4, 2, 4, 7, 9, 0x242d42);
  b.box(2, 7, 4, 4, 7, 9, 0x35425e); // Steel top strap
  b.box(2, 7, 1, 4, 8, 3, 0xf5c676); // Cocked brass hammer
  // Recessed glowing 6-chamber cyan star-crystal cylinder (controlled outer glow so dark steel straps frame it crisply!)
  b.box(2, 5, 4, 4, 6, 8, 0x3ad8d0, 0.68);
  b.box(1, 5, 5, 5, 6, 7, 0x2ec0ba, 0.62);
  b.box(1, 5, 6, 5, 6, 6, 0xb8fffa, 0.88);
  // Sleek long forged-copper barrel shroud, dark steel underlug & golden sight rib
  b.box(2, 5, 9, 4, 7, 16, 0xd98a36);
  b.box(2, 4, 9, 4, 4, 15, 0x2c3750);
  b.box(3, 8, 9, 3, 8, 16, 0xf5c676);
  // Crisp plasma muzzle bore
  b.box(2, 5, 17, 4, 7, 17, 0xe0ae52);
  b.set(3, 6, 17, 0xb8fffa, 1.0);
  return b.bake(0.064, true, false, 0);
}

/** High-Detail Twin-Barrel Brass Dragon-Breath Shotgun ("裂穹散弹") */
function bakeDragonScatterShotgun(): BufferGeometry {
  const b = new VoxelGridBuilder(11, 9, 19);
  // Carved walnut stock + brass buttpad
  b.box(4, 0, 0, 6, 2, 2, 0xc98232);
  b.box(4, 1, 1, 6, 4, 5, 0x663f26);
  // Heavy dark-iron breech receiver + glowing kiln magma vents!
  b.box(3, 3, 4, 7, 6, 9, 0x232b40);
  b.box(2, 4, 5, 8, 5, 8, 0xff9436, 0.92);
  // Side-by-side heavy forged-copper twin barrels
  b.box(1, 4, 8, 4, 7, 17, 0xd48832);
  b.box(6, 4, 8, 9, 7, 17, 0xd48832);
  // Dark iron under-barrel pump grip & top gold dragon rib
  b.box(3, 3, 9, 7, 3, 14, 0x36415c);
  b.box(4, 7, 8, 6, 8, 15, 0xf5c676);
  // Flared golden dragon-muzzle collars + glowing ember bores
  b.box(1, 4, 18, 4, 7, 18, 0xf5c676);
  b.box(6, 4, 18, 9, 7, 18, 0xf5c676);
  b.box(2, 5, 18, 3, 6, 18, 0xffe066, 1.0);
  b.box(7, 5, 18, 8, 6, 18, 0xffe066, 1.0);
  return b.bake(0.064, true, false, 0);
}

/** High-Detail Electromagnetic Prism Rail-Lance ("棱镜磁轨") */
function bakePrismRailLance(): BufferGeometry {
  const b = new VoxelGridBuilder(9, 9, 23);
  // Sleek dark-steel stock & ivory porcelain capacitor housing
  b.box(3, 1, 0, 5, 4, 4, 0x242d42);
  b.box(2, 3, 3, 6, 6, 9, 0xf0e9dc);
  // Forged-copper optic scope with glowing cyan lens
  b.box(3, 7, 4, 5, 8, 8, 0xd98a36);
  b.set(4, 7, 8, 0x4df0e6, 1.0);
  // Twin separated electromagnetic accelerator rails (dark steel outer + glowing cyan inner!)
  b.box(0, 4, 8, 1, 6, 21, 0x2c3752);
  b.box(7, 4, 8, 8, 6, 21, 0x2c3752);
  b.box(1, 4, 9, 2, 6, 22, 0x4df0e6, 0.9);
  b.box(6, 4, 9, 7, 6, 22, 0x4df0e6, 0.9);
  // Suspended violet-magenta plasma core rod + golden coil rings
  b.box(4, 4, 9, 4, 6, 20, 0xc278ff, 1.0);
  b.box(2, 4, 11, 6, 6, 11, 0xf5c676);
  b.box(2, 4, 15, 6, 6, 15, 0xf5c676);
  b.box(3, 5, 21, 5, 5, 22, 0xe8ffff, 1.0);
  return b.bake(0.062, true, false, 0);
}

/** Faceted Golden Stardust Crystal Spire */
function bakeStardustCrystal(): BufferGeometry {
  const b = new VoxelGridBuilder(7, 9, 7);
  b.box(3, 0, 3, 3, 8, 3, 0xfff5b8, 0.95);
  b.box(2, 2, 2, 4, 6, 4, 0xf5c676, 0.75);
  b.box(1, 3, 3, 5, 5, 3, 0xffae34, 0.65);
  b.box(3, 3, 1, 3, 5, 5, 0xffae34, 0.65);
  return b.bake(0.075);
}

/** Sculpted Glowing Emerald Healing Crystal Heart-Vial */
function bakeEmeraldHealCrystal(): BufferGeometry {
  const b = new VoxelGridBuilder(8, 9, 8);
  b.box(3, 0, 3, 4, 1, 4, 0xd99238);
  b.box(2, 2, 2, 5, 6, 5, 0x3df5b0, 0.88);
  b.box(1, 3, 3, 6, 5, 4, 0x9ffff0, 1.0);
  b.box(3, 3, 1, 4, 5, 6, 0x9ffff0, 1.0);
  b.box(3, 7, 3, 4, 8, 4, 0xf6f2e8);
  return b.bake(0.076);
}

/**
 * Ornate Forged-Brass & Midnight-Obsidian Star Reliquary Coffer!
 * Uses selective emissive ONLY on the golden seam & jade star-clasp so dark obsidian & gold stay ultra-crisp!
 */
function bakeOrnateStarChest(): BufferGeometry {
  const b = new VoxelGridBuilder(14, 11, 11);
  // Forged-brass footed base frame & deep midnight-obsidian chest body
  b.box(0, 0, 0, 13, 1, 10, 0xc98232);
  b.box(1, 1, 1, 12, 5, 9, 0x1a2338);
  // Brilliant selective-emissive golden treasure seam!
  b.box(1, 5, 1, 12, 5, 9, 0xffe066, 1.0);
  // Vaulted obsidian-indigo lid + golden crown ridge
  b.box(1, 6, 1, 12, 8, 9, 0x263452);
  b.box(2, 9, 2, 11, 9, 8, 0x1e2942);
  b.box(3, 10, 3, 10, 10, 7, 0xf5c676);
  // Twin heavy forged-gold vertical straps
  b.box(2, 1, 0, 3, 9, 10, 0xe8a844);
  b.box(10, 1, 0, 11, 9, 10, 0xe8a844);
  // Front ornate star-lock plate + glowing emerald-cyan core gem!
  b.box(5, 3, 9, 8, 7, 10, 0xf5c676);
  b.box(6, 4, 10, 7, 6, 10, 0x4df0e6, 1.0);
  return b.bake(0.09);
}

/** Distinct Faceted Sun-Star Siege Orb (unmistakable golden parry target!) */
function bakeParrySunOrb(): BufferGeometry {
  const b = new VoxelGridBuilder(11, 11, 11);
  b.ellipsoid(5, 5, 5, 3.6, 3.6, 3.6, 0xffe066, 0.95);
  b.ellipsoid(5, 5, 5, 2.2, 2.2, 2.2, 0xffffff, 1.0);
  // Equatorial forged-gold star spikes
  b.box(0, 4, 4, 10, 6, 6, 0xffae34, 0.85);
  b.box(4, 4, 0, 6, 6, 10, 0xffae34, 0.85);
  b.box(4, 0, 4, 6, 10, 6, 0xfff2a6, 0.95);
  return b.bake(0.088);
}

/** Enemy 1: Obsidian-Copper Clockwork Roller Golem */
function bakeRollerGolem(): BufferGeometry {
  const b = new VoxelGridBuilder(14, 15, 14);
  // Twin spoked copper roller wheels
  b.box(1, 0, 3, 3, 5, 10, 0xc98232);
  b.box(10, 0, 3, 12, 5, 10, 0xc98232);
  b.box(0, 2, 5, 1, 3, 8, 0xf5c676);
  b.box(12, 2, 5, 13, 3, 8, 0xf5c676);
  // Rounded dark-obsidian & ivory-trimmed hull
  b.ellipsoid(6.5, 6.5, 6.5, 4.4, 4.8, 4.4, 0x252d42);
  b.box(4, 11, 4, 9, 12, 9, 0xdfd8cb);
  // Forged copper visor brow + glowing crimson Cyclops eye
  b.box(3, 8, 10, 10, 9, 11, 0xd98a36);
  b.box(4, 5, 10, 9, 7, 11, 0x111522);
  b.box(6, 6, 11, 7, 7, 11, 0xff3e6c, 1.0);
  // Clockwork golden wind-up key on top
  b.box(6, 13, 6, 7, 14, 7, 0xf5c676);
  b.box(5, 14, 6, 8, 14, 7, 0xffe066, 0.4);
  return b.bake(0.085);
}

/** Enemy 2: Floating Inverted-Pyramid Porcelain & Obsidian Prism Turret */
function bakePrismTurret(): BufferGeometry {
  const b = new VoxelGridBuilder(14, 17, 14);
  b.box(6, 1, 6, 7, 3, 7, 0x4df0e6, 0.9); // Hover thruster crystal
  b.box(5, 3, 5, 8, 5, 8, 0xc98232);
  b.box(4, 6, 4, 9, 9, 9, 0x263047);
  b.box(3, 10, 3, 10, 13, 10, 0x354260);
  b.box(4, 14, 4, 9, 15, 9, 0xebe4d6); // Ivory porcelain crown
  b.box(6, 16, 6, 7, 16, 7, 0xf5c676);
  // Floating copper stabilizer fins
  b.box(0, 9, 5, 2, 13, 8, 0xd98a36);
  b.box(11, 9, 5, 13, 13, 8, 0xd98a36);
  // Blazing crimson-magenta firing prism lens
  b.box(5, 9, 10, 8, 12, 11, 0x141826);
  b.box(6, 10, 11, 7, 11, 11, 0xff3e6c, 1.0);
  return b.bake(0.085);
}

/** Enemy 3: Gilded Heavy Porcelain Sentinel Captain */
function bakeGildedSentinel(): BufferGeometry {
  const b = new VoxelGridBuilder(18, 20, 16);
  b.box(4, 0, 5, 7, 4, 9, 0x1d2334);
  b.box(10, 0, 5, 13, 4, 9, 0x1d2334);
  // Broad obsidian & glazed-ivory armored torso
  b.box(3, 4, 4, 14, 14, 10, 0x252d44);
  b.box(5, 5, 10, 12, 13, 11, 0xeae3d4);
  b.box(7, 7, 11, 10, 10, 11, 0xd98a36);
  // Heavy gilded pauldrons + tall imperial sun-crest
  b.box(0, 10, 4, 3, 15, 10, 0xd98a36);
  b.box(14, 10, 4, 17, 15, 10, 0xd98a36);
  b.box(5, 14, 5, 12, 17, 9, 0x1c2336);
  b.box(6, 18, 6, 11, 19, 8, 0xf5c676);
  // Glowing golden eyes
  b.set(6, 15, 10, 0xffe066, 1.0);
  b.set(11, 15, 10, 0xffe066, 1.0);
  // Arm-mounted golden parry-orb siege mortar
  b.box(14, 7, 8, 17, 11, 15, 0xe6a63e);
  b.box(15, 8, 15, 16, 10, 15, 0xfff08a, 1.0);
  return b.bake(0.09);
}

/** Enemy 4: Royal Violet-Porcelain Void Rail Sniper (high-contrast against BOTH light & dark floors!) */
function bakeVoidSniper(): BufferGeometry {
  const b = new VoxelGridBuilder(12, 21, 14);
  // Stabilizer tripod legs with bronze feet
  b.box(5, 0, 4, 6, 5, 7, 0x22293e);
  b.box(2, 0, 5, 4, 3, 7, 0x353f5c);
  b.box(7, 0, 5, 9, 3, 7, 0x353f5c);
  // Slender royal-violet & ivory-porcelain chassis (never blends into dark floor!)
  b.box(3, 5, 4, 8, 16, 8, 0x3d2e68);
  b.box(4, 7, 8, 7, 14, 8, 0xe8e2d6); // Ivory front armor stripe
  b.box(1, 11, 5, 2, 16, 7, 0xb68aff, 0.55); // Glowing violet left fin
  b.box(9, 11, 5, 10, 16, 7, 0xb68aff, 0.55); // Glowing violet right fin
  b.box(4, 17, 4, 7, 20, 7, 0x584294);
  b.box(5, 20, 5, 6, 20, 6, 0xf5c676);
  // Long precision rail barrel + blazing crimson targeting lens
  b.box(5, 12, 8, 6, 14, 13, 0x22293e);
  b.box(5, 13, 13, 6, 13, 13, 0xff2a5f, 1.0);
  b.box(4, 15, 8, 7, 16, 9, 0xff2a5f, 1.0);
  return b.bake(0.088);
}

/** Enemy 5: Volatile Kiln Bomber — magma-cracked terracotta bomb pot with sparking fuse */
function bakeKilnBomber(): BufferGeometry {
  const b = new VoxelGridBuilder(14, 15, 14);
  b.box(3, 0, 5, 5, 2, 8, 0x1e2436);
  b.box(8, 0, 5, 10, 2, 8, 0x1e2436);
  b.ellipsoid(6.5, 6.2, 6.5, 5.0, 4.6, 5.0, 0xc9382e);
  // Glowing magma cracks & angry fiery eyes
  b.box(2, 6, 6, 11, 6, 7, 0xffae34, 0.85);
  b.box(4, 6, 11, 5, 7, 11, 0xffe066, 1.0);
  b.box(8, 6, 11, 9, 7, 11, 0xffe066, 1.0);
  // Forged brass rim & live sparking fuse
  b.cylinderY(6.5, 6.5, 3.2, 10, 11, 0xd98a36);
  b.box(6, 12, 6, 7, 14, 7, 0xfff599, 1.0);
  return b.bake(0.084);
}

/**
 * Enemy 6 (BOSS): Crimson-Gold Astrolabe Sanctum Sovereign ("赤铜巨像") —
 * 26x28x20 micro-voxel dreadnought with blazing furnace weakpoint, twin shoulder cannons & imperial crown!
 */
function bakeBossColossus(): BufferGeometry {
  const b = new VoxelGridBuilder(26, 28, 20);
  // Stepped obsidian-crimson pillar greaves with bronze knee-guards
  b.box(5, 0, 6, 10, 6, 13, 0x1b1528);
  b.box(15, 0, 6, 20, 6, 13, 0x1b1528);
  b.box(5, 3, 13, 10, 5, 14, 0xd98a36);
  b.box(15, 3, 13, 20, 5, 14, 0xd98a36);

  // Massive imperial crimson-lacquer & forged-bronze armored torso
  b.box(4, 6, 5, 21, 19, 14, 0x3b182c);
  b.box(6, 7, 14, 19, 18, 15, 0xd98f38);
  b.box(6, 7, 4, 19, 17, 5, 0x6e2038);
  // Exposed blazing Star-Kiln Furnace Reactor in chest!
  b.box(9, 9, 14, 16, 15, 16, 0x160d1e);
  b.box(10, 10, 15, 15, 14, 16, 0xff335f, 0.95);
  b.box(11, 11, 16, 14, 13, 17, 0xffe678, 1.0);

  // Towering twin shoulder-mounted siege plasma cannons
  b.box(0, 15, 5, 4, 23, 13, 0x8f2238);
  b.box(21, 15, 5, 25, 23, 13, 0x8f2238);
  b.box(0, 18, 13, 4, 22, 18, 0xf5c676);
  b.box(21, 18, 13, 25, 22, 18, 0xf5c676);
  b.box(1, 19, 18, 3, 21, 19, 0xff3e6c, 1.0);
  b.box(22, 19, 18, 24, 21, 19, 0xff3e6c, 1.0);

  // Heavy articulated magma-slam gauntlets
  b.box(0, 5, 8, 4, 13, 15, 0x261a32);
  b.box(21, 5, 8, 25, 13, 15, 0x261a32);
  b.box(0, 5, 14, 4, 9, 16, 0xffae34, 0.85);
  b.box(21, 5, 14, 25, 9, 16, 0xffae34, 0.85);

  // Sovereign 3-horned Astrolabe Crown & burning golden visor
  b.box(8, 19, 6, 17, 23, 13, 0x1f142b);
  b.box(9, 21, 13, 16, 22, 14, 0xffe066, 1.0);
  b.box(6, 22, 8, 8, 27, 11, 0xf5c676);
  b.box(17, 22, 8, 19, 27, 11, 0xf5c676);
  b.box(12, 23, 8, 13, 27, 11, 0xff3e6c, 0.95);
  return b.bake(0.142);
}

/** Directed sleek cyan-gold homing star-missile */
function bakeHomingMissile(): BufferGeometry {
  const b = new VoxelGridBuilder(4, 4, 10);
  b.box(1, 1, 0, 2, 2, 2, 0xffe066, 1.0);
  b.box(1, 1, 3, 2, 2, 7, 0x4df0e6, 0.8);
  b.box(0, 1, 3, 3, 2, 4, 0xd98a36);
  b.box(1, 1, 8, 2, 2, 9, 0xffffff, 1.0);
  return b.bake(0.095, true, true, 0);
}

/** Faceted Jewel-Like Relic Capsule (tinted per-instance by White/Green/Blue/Purple/Gold rarity!) */
function bakeLootRelicCapsule(): BufferGeometry {
  const b = new VoxelGridBuilder(10, 12, 10);
  b.box(2, 0, 2, 7, 1, 7, 0x2b344a);
  b.box(2, 2, 2, 7, 9, 7, 0xf2f6ff, 0.55);
  b.box(3, 3, 1, 6, 8, 8, 0xffffff, 0.75);
  b.box(1, 3, 3, 8, 8, 6, 0xffffff, 0.75);
  b.box(1, 5, 1, 8, 6, 8, 0xe2e8f4, 0.35);
  b.box(3, 10, 3, 6, 11, 6, 0xffffff, 0.95);
  return b.bake(0.092);
}

/** Prop 1: Glazed Cobalt & Vermilion Porcelain Kiln Amphora Jars */
function bakeGlazedCeramicJars(): BufferGeometry {
  const b = new VoxelGridBuilder(12, 13, 12);
  // Primary glazed ivory-and-cobalt porcelain amphora
  b.cylinderY(4.5, 4.5, 2.6, 0, 1, 0x8f4e32);
  b.ellipsoid(4.5, 5.2, 4.5, 3.8, 3.8, 3.8, 0xefe9dc);
  b.cylinderY(4.5, 4.5, 3.9, 5, 6, 0x2b6cb0); // Cobalt star-glaze band
  b.cylinderY(4.5, 4.5, 2.4, 9, 10, 0xd98a36); // Forged copper neck
  b.cylinderY(4.5, 4.5, 2.8, 11, 11, 0xebe3d3);
  b.cylinderY(4.5, 4.5, 1.6, 11, 12, 0x1a2133);
  // Companion vermilion kiln jar beside it
  b.ellipsoid(8.8, 3.2, 8.5, 2.4, 2.8, 2.4, 0xc94e38);
  b.box(8, 6, 8, 9, 6, 9, 0xf5c676);
  return b.bake(0.102);
}

/** Prop 2: Fluted Ivory Travertine Ruin Pillar with Copper Ring & Glowing Star Shard */
function bakeTravertinePillar(): BufferGeometry {
  const b = new VoxelGridBuilder(12, 19, 12);
  b.box(1, 0, 1, 10, 2, 10, 0xb8ae9c);
  b.box(2, 3, 2, 9, 3, 9, 0xcbc2b0);
  b.cylinderY(5.5, 5.5, 3.4, 4, 14, 0xe2dbcd);
  b.cylinderY(5.5, 5.5, 3.7, 9, 10, 0xd48c34); // Forged bronze band
  b.box(1, 15, 1, 10, 16, 10, 0xcfc6b4);
  b.box(4, 17, 4, 7, 18, 7, 0x4df0e6, 0.85); // Glowing crystal crown
  return b.bake(0.105);
}

/** Prop 3: Carved Cliffside Stone Parapet with Glowing Cyan Fracture Seam */
function bakeCarvedParapet(): BufferGeometry {
  const b = new VoxelGridBuilder(16, 10, 6);
  b.box(0, 0, 0, 15, 2, 5, 0x353f57);
  b.box(0, 3, 0, 15, 7, 5, 0xd8d0c0);
  b.box(1, 8, 0, 5, 9, 5, 0xe8e1d2);
  b.box(10, 8, 0, 14, 9, 5, 0xe8e1d2);
  b.box(6, 4, 0, 9, 5, 5, 0x4df0e6, 0.85);
  return b.bake(0.11);
}

/** Prop 4: Volatile Star-Crystal Copper Kiln Brazier */
function bakeExplosiveBrazier(): BufferGeometry {
  const b = new VoxelGridBuilder(10, 13, 10);
  b.box(2, 0, 2, 7, 2, 7, 0x252d42);
  b.ellipsoid(4.5, 5.5, 4.5, 3.8, 3.5, 3.8, 0xc83e38);
  b.cylinderY(4.5, 4.5, 4.0, 4, 4, 0xd98a36);
  b.cylinderY(4.5, 4.5, 3.9, 8, 8, 0xf5c676);
  b.box(3, 9, 3, 6, 11, 6, 0xff9e32, 0.95);
  b.box(4, 11, 4, 5, 12, 5, 0xfff29c, 1.0);
  return b.bake(0.102);
}

export interface PlayerVisual {
  root: Group;
  body: Group;
  shadow: Mesh;
  bodyMesh: Mesh;
  bodyMat: MeshLambertMaterial;
  swordPivot: Group;
  gunPivot: Group;
  gunMeshes: Record<WeaponId, Mesh>;
  gunTierGem: Mesh;
  gunTierGemMat: MeshBasicMaterial;
  aimRing: Group;
  aimLine: Mesh;
  bridgeCompass: Group;
  chargeOuter: Mesh;
  chargeFill: Mesh;
}

export function createPlayerVisual(shadowTex: Texture): PlayerVisual {
  const lib = getBakedModelLibrary();
  const root = new Group();
  const body = new Group();
  root.add(body);

  // Subtle grounding contact shadow
  const sh = new Mesh(
    new PlaneGeometry(1.65, 1.65).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.74 }),
  );
  sh.position.y = 0.02;
  root.add(sh);

  // High-contrast Astrolabe foot ring (merged into 1 vertex-colored BufferGeometry -> 1 draw call instead of 3!)
  const aimRing = new Group();
  aimRing.position.y = 0.04;
  const gDark = new RingGeometry(0.68, 0.9, 24).rotateX(-Math.PI / 2);
  const gHex = new RingGeometry(0.74, 0.83, 6).rotateX(-Math.PI / 2);
  gHex.translate(0, 0.005, 0);
  const gPtr = new CircleGeometry(0.22, 3).rotateX(-Math.PI / 2);
  gPtr.rotateY(Math.PI / 2);
  gPtr.translate(0, 0.01, 1.06);
  const aimParts: Array<{ geo: BufferGeometry; r: number; g: number; b: number }> = [
    { geo: gDark, r: 0.05, g: 0.08, b: 0.16 },
    { geo: gHex, r: 0.62, g: 1.0, b: 0.99 },
    { geo: gPtr, r: 0.3, g: 0.94, b: 0.9 },
  ];
  let totalVerts = 0;
  let totalIdx = 0;
  for (const pt of aimParts) {
    totalVerts += pt.geo.getAttribute('position').count;
    totalIdx += pt.geo.getIndex()!.count;
  }
  const aimPos = new Float32Array(totalVerts * 3);
  const aimCol = new Float32Array(totalVerts * 3);
  const aimIdx = new Uint16Array(totalIdx);
  let vCursor = 0;
  let iCursor = 0;
  for (const pt of aimParts) {
    const pa = pt.geo.getAttribute('position') as BufferAttribute;
    const ia = pt.geo.getIndex()!;
    aimPos.set(pa.array as Float32Array, vCursor * 3);
    for (let k = 0; k < pa.count; k++) {
      aimCol[(vCursor + k) * 3] = pt.r;
      aimCol[(vCursor + k) * 3 + 1] = pt.g;
      aimCol[(vCursor + k) * 3 + 2] = pt.b;
    }
    for (let k = 0; k < ia.count; k++) {
      aimIdx[iCursor + k] = (ia.array as Uint16Array)[k]! + vCursor;
    }
    vCursor += pa.count;
    iCursor += ia.count;
    pt.geo.dispose();
  }
  const mergedAimGeo = new BufferGeometry();
  mergedAimGeo.setAttribute('position', new BufferAttribute(aimPos, 3));
  mergedAimGeo.setAttribute('color', new BufferAttribute(aimCol, 3));
  mergedAimGeo.setIndex(new BufferAttribute(aimIdx, 1));
  const mergedAimMesh = new Mesh(
    mergedAimGeo,
    new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, transparent: true, opacity: 0.88, depthWrite: false }),
  );
  aimRing.add(mergedAimMesh);

  const aimLineGeo = new PlaneGeometry(0.16, 9.5).rotateX(-Math.PI / 2);
  aimLineGeo.translate(0, 0, 5.4);
  const aimLine = new Mesh(
    aimLineGeo,
    new MeshBasicMaterial({
      color: 0x4df0e6,
      transparent: true,
      opacity: 0.42,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  aimLine.position.y = 0.03;
  aimLine.visible = false;
  aimRing.add(aimLine);
  root.add(aimRing);

  // 3D High-Contrast Foot Compass Pointer orbiting hero toward the Unlocked Bridge!
  const bridgeCompass = new Group();
  bridgeCompass.position.y = 0.08;
  const compassOutline = new Mesh(
    new CircleGeometry(0.56, 3).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: 0x0b1020, side: DoubleSide, transparent: true, opacity: 0.82, depthWrite: false }),
  );
  compassOutline.position.z = 2.05;
  compassOutline.rotation.y = Math.PI / 2;
  compassOutline.renderOrder = 1;
  const compassArrow = new Mesh(
    new CircleGeometry(0.4, 3).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: 0x4df0e6, side: DoubleSide, transparent: true, opacity: 0.98, depthWrite: false }),
  );
  compassArrow.position.set(0, 0.02, 2.05);
  compassArrow.rotation.y = Math.PI / 2;
  compassArrow.renderOrder = 2;
  const compassTail = new Mesh(
    new PlaneGeometry(0.18, 0.52).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: 0xf5c676, side: DoubleSide, transparent: true, opacity: 0.92, depthWrite: false }),
  );
  compassTail.position.set(0, 0.015, 1.54);
  compassTail.renderOrder = 2;
  bridgeCompass.add(compassOutline, compassArrow, compassTail);
  bridgeCompass.visible = false;
  root.add(bridgeCompass);

  const chargeOuter = new Mesh(
    new RingGeometry(3.45, 3.68, 24, 1, -Math.PI * 0.42, Math.PI * 0.84).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({
      color: 0xf5b952,
      transparent: true,
      opacity: 0.78,
      side: DoubleSide,
      depthWrite: false,
    }),
  );
  chargeOuter.position.y = 0.06;
  chargeOuter.rotation.y = Math.PI * 0.5;
  chargeOuter.visible = false;
  aimRing.add(chargeOuter);

  const chargeFill = new Mesh(
    new RingGeometry(0.85, 3.5, 24, 1, -Math.PI * 0.42, Math.PI * 0.84).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({
      color: 0x4df0e6,
      transparent: true,
      opacity: 0.28,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  chargeFill.position.y = 0.055;
  chargeFill.rotation.y = Math.PI * 0.5;
  chargeFill.visible = false;
  aimRing.add(chargeFill);

  const bodyMat = createStylizedVoxelMaterial({ withFlashUniform: true });
  const bodyMesh = new Mesh(lib.playerBody, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  body.add(bodyMesh);

  // Floating Aurora Jade Crystal Longblade (strapped to back in Lobby/Armory, drawn in Combat!)
  const swordPivot = new Group();
  swordPivot.position.set(0.56, 0.72, 0.08);
  const swordMat = createStylizedVoxelMaterial();
  const swordMesh = new Mesh(lib.playerSword, swordMat);
  swordPivot.add(swordMesh);
  body.add(swordPivot);

  // 3 Distinct Sculpted Micro-Voxel Weapons (selective emissive keeps metal dark/rich and plasma glowing!)
  const gunPivot = new Group();
  gunPivot.position.set(-0.56, 0.68, 0.24);
  const gunMat = createStylizedVoxelMaterial();
  const pistolMesh = new Mesh(lib.playerGuns.pistol, gunMat);
  const shotgunMesh = new Mesh(lib.playerGuns.shotgun, gunMat);
  const railgunMesh = new Mesh(lib.playerGuns.railgun, gunMat);
  shotgunMesh.visible = false;
  railgunMesh.visible = false;

  // Floating Octahedral-style Rarity Star Gem above the equipped gun
  const gunTierGemMat = new MeshBasicMaterial({ color: 0xffe066 });
  const gunTierGem = new Mesh(new BoxGeometry(0.14, 0.14, 0.14), gunTierGemMat);
  gunTierGem.position.set(0, 0.36, 0.42);
  gunTierGem.visible = false;

  gunPivot.add(pistolMesh, shotgunMesh, railgunMesh, gunTierGem);
  body.add(gunPivot);

  return {
    root,
    body,
    shadow: sh,
    bodyMesh,
    bodyMat,
    swordPivot,
    gunPivot,
    gunMeshes: { pistol: pistolMesh, shotgun: shotgunMesh, railgun: railgunMesh },
    gunTierGem,
    gunTierGemMat,
    aimRing,
    aimLine,
    bridgeCompass,
    chargeOuter,
    chargeFill,
  };
}
