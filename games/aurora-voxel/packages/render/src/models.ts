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
import type { BossId, EnemyKind, PickupKind, PropKind, ValuableKind, WeaponId } from '@aurora-voxel/core';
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
  bossBodies: Record<BossId, BufferGeometry>;
  bossSubParts: Record<BossId, BufferGeometry>;
  props: Record<PropKind, BufferGeometry>;
  antiquePedestal: BufferGeometry;
  antiqueTrophies: Record<ValuableKind, BufferGeometry>;
}

let cachedLibrary: BakedModelLibrary | null = null;

export function getBakedModelLibrary(): BakedModelLibrary {
  if (cachedLibrary) return cachedLibrary;
  const bronzeColossusBody = bakeBronzeColossusBody();
  cachedLibrary = {
    playerBody: bakeAstrolabeArtificerBody(),
    playerSword: bakeCrystalLongblade(),
    playerGuns: {
      pistol: bakeCopperSparkPistol(),
      shotgun: bakeDragonScatterShotgun(),
      railgun: bakePrismRailLance(),
      chakram: bakeMoonChakramLauncher(),
      mortar: bakeGlazeMortarCannon(),
      tether: bakeStarTetherCaster(),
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
      boss: bronzeColossusBody,
    },
    bossBodies: {
      bronze_colossus: bronzeColossusBody,
      glaze_toad: bakeGlazeToadBody(),
      gale_manta: bakeGaleMantaBody(),
      mirror_crane: bakeMirrorCraneBody(),
      celestial_kiln_lord: bakeCelestialKilnLordBody(),
    },
    bossSubParts: {
      bronze_colossus: bakeBronzeColossusShield(),
      glaze_toad: bakeGlazeToadThroatSac(),
      gale_manta: bakeGaleMantaBallastCores(),
      mirror_crane: bakeMirrorCraneShieldLocks(),
      celestial_kiln_lord: bakeCelestialBalanceBeam(),
    },
    props: {
      jar: bakeGlazedCeramicJars(),
      pillar: bakeTravertinePillar(),
      parapet: bakeCarvedParapet(),
      brazier: bakeExplosiveBrazier(),
      vault_seal: bakeVaultSealMonolith(),
    },
    antiquePedestal: bakeAntiquePedestal(),
    antiqueTrophies: bakeAntiqueTrophyGeometries(),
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

/** High-Detail Moon Chakram Launcher ("回月轮刃") — ornate bronze crescent cradle holding a glowing cyan-jade lunar disc */
function bakeMoonChakramLauncher(): BufferGeometry {
  const b = new VoxelGridBuilder(15, 8, 19);
  // Sculpted ivory & forged-bronze gauntlet grip
  b.box(6, 0, 0, 8, 3, 3, 0xf0e9dc);
  b.box(5, 3, 1, 9, 5, 6, 0x263047);
  b.box(5, 5, 2, 9, 6, 5, 0xd98a36);
  // Wide crescent-ring bronze launcher yoke cradling the disc on left & right
  b.box(2, 3, 5, 12, 5, 7, 0xd48832);
  b.box(1, 3, 6, 3, 5, 13, 0xc98232);
  b.box(11, 3, 6, 13, 5, 13, 0xc98232);
  b.box(2, 5, 6, 3, 6, 11, 0xf5c676);
  b.box(11, 5, 6, 12, 6, 11, 0xf5c676);
  // Glowing cyan-jade Lunar Chakram disc with ivory bevels & white-hot razor rim!
  b.ellipsoid(7, 4, 12, 5.2, 0.9, 5.2, 0x4df0e6, 0.92);
  b.ellipsoid(7, 4, 12, 3.8, 1.1, 3.8, 0xf2ece0, 0.25);
  b.ellipsoid(7, 4, 12, 2.2, 1.2, 2.2, 0x1e283d, 0); // Hollow ring hub
  b.box(6, 4, 11, 8, 5, 13, 0xbffffa, 1.0); // Levitating star-axis core
  b.box(4, 4, 17, 10, 4, 18, 0xd8fffc, 1.0); // Front crescent razor edge
  return b.bake(0.06, true, false, 0);
}

/** High-Detail Glaze Mortar Bombard ("封釉迫击炮") — chunky brass & dark-iron siege bombard with flared bell muzzle & molten kiln vents */
function bakeGlazeMortarCannon(): BufferGeometry {
  const b = new VoxelGridBuilder(13, 11, 18);
  // Heavy walnut & brass recoil brace
  b.box(4, 0, 0, 8, 3, 3, 0x663f26);
  b.box(4, 0, 0, 8, 1, 1, 0xc98232);
  // Bulbous dark-iron & glazed-obsidian siege breech chamber (angled slightly upward!)
  b.box(3, 2, 3, 9, 8, 10, 0x222a3e);
  b.box(2, 3, 4, 10, 7, 9, 0x2d3752);
  // Glowing molten amber-orange kiln vents along both flanks & top sight!
  b.box(1, 4, 5, 11, 6, 8, 0xff8c2b, 0.95);
  b.box(5, 8, 5, 7, 9, 8, 0xffe066, 0.9);
  // Forged-brass reinforcing barrel hoops & chunky elevated tube
  b.box(3, 3, 9, 9, 9, 14, 0xd48832);
  b.box(4, 4, 10, 8, 8, 15, 0x252e44);
  b.box(2, 3, 11, 10, 9, 12, 0xf5c676);
  // Wide flared bell muzzle + molten glaze furnace bore!
  b.box(2, 2, 14, 10, 10, 16, 0xe09a3e);
  b.box(3, 3, 16, 9, 9, 17, 0xf5c676);
  b.box(4, 4, 16, 8, 8, 17, 0xffaa38, 0.95);
  b.box(5, 5, 17, 7, 7, 17, 0xfff0a6, 1.0);
  return b.bake(0.062, true, false, 0);
}

/** High-Detail Star Tether Caster ("牵星索炮") — forged-bronze & gunmetal harpoon gun with twin electric plasma coils & barbed star-anchor */
function bakeStarTetherCaster(): BufferGeometry {
  const b = new VoxelGridBuilder(13, 9, 21);
  // Gunmetal stock & ivory insulated grip
  b.box(5, 0, 0, 7, 3, 4, 0xf0e9dc);
  b.box(4, 3, 2, 8, 6, 11, 0x252f47);
  b.box(5, 6, 3, 7, 7, 10, 0xd98a36); // Bronze top rail
  // Twin side-mounted electric violet & cyan plasma spool coils!
  b.box(0, 3, 5, 3, 6, 9, 0xc98232);
  b.box(9, 3, 5, 12, 6, 9, 0xc98232);
  b.box(0, 4, 6, 2, 5, 8, 0xc278ff, 0.96);
  b.box(10, 4, 6, 12, 5, 8, 0x4df0e6, 0.96);
  // Crossbow-like forged-bronze magnetic limbs forward of the coils
  b.box(1, 4, 11, 11, 5, 13, 0xe09a3e);
  b.box(0, 4, 12, 1, 5, 15, 0xf5c676);
  b.box(11, 4, 12, 12, 5, 15, 0xf5c676);
  b.box(5, 3, 11, 7, 6, 16, 0x2d3956); // Harpoon launch track
  // Front barbed star-anchor harpoon head!
  b.box(6, 4, 14, 6, 5, 20, 0xbffffa, 1.0);
  b.box(3, 4, 16, 9, 5, 17, 0xf5c676);
  b.box(4, 4, 18, 8, 5, 18, 0x4df0e6, 0.95);
  b.box(5, 4, 19, 7, 5, 20, 0xe8ffff, 1.0);
  return b.bake(0.061, true, false, 0);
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
 * Ch 1 Boss Body: bronze_colossus ("赤铜守窑像") —
 * Wide-shouldered verdigris & antique-bronze guardian with blazing DORSAL (-Z) Kiln Furnace Core weakspot!
 */
function bakeBronzeColossusBody(): BufferGeometry {
  const b = new VoxelGridBuilder(28, 28, 22);
  // Heavy square verdigris-bronze pillar greaves
  b.box(5, 0, 7, 11, 7, 14, 0x262130);
  b.box(16, 0, 7, 22, 7, 14, 0x262130);
  b.box(5, 3, 14, 11, 6, 15, 0xc97e32);
  b.box(16, 3, 14, 22, 6, 15, 0xc97e32);

  // Broad forged-copper & patina-jade armored torso
  b.box(4, 7, 6, 23, 20, 15, 0x7c4626);
  b.box(6, 8, 15, 21, 19, 16, 0xd48a38);
  b.box(7, 10, 16, 20, 17, 16, 0x2c786c);
  // Exposed blazing Dorsal Kiln Furnace Reactor on BACK (-Z, z = 2..5) — backstab weakspot!
  b.box(8, 8, 3, 19, 18, 6, 0x1e1628);
  b.box(9, 9, 2, 18, 17, 4, 0xff5a26, 0.95);
  b.box(11, 11, 1, 16, 15, 3, 0xfff08a, 1.0);

  // Wide towering kiln-chimney pauldrons
  b.box(0, 14, 6, 4, 23, 15, 0x9c5a2c);
  b.box(23, 14, 6, 27, 23, 15, 0x9c5a2c);
  b.box(1, 23, 8, 3, 26, 13, 0x2c786c);
  b.box(24, 23, 8, 26, 26, 13, 0x2c786c);
  b.box(1, 26, 9, 3, 27, 12, 0xffae38, 0.9);
  b.box(24, 26, 9, 26, 27, 12, 0xffae38, 0.9);

  // Heavy bronze gauntlets
  b.box(0, 6, 9, 4, 13, 16, 0x3b2c35);
  b.box(23, 6, 9, 27, 13, 16, 0x3b2c35);

  // Square Kiln-Sentinel Visor Helm & Jade-Gold Crown
  b.box(9, 20, 7, 18, 25, 14, 0x282136);
  b.box(10, 22, 14, 17, 23, 15, 0xffe066, 1.0);
  b.box(8, 24, 9, 19, 26, 12, 0xd98f38);
  b.box(12, 26, 9, 15, 27, 12, 0x3ef5c8, 0.92);
  return b.bake(0.14);
}

/** Ch 1 Boss Sub-Part: Detachable Front Square Bulwark Shield (shatters on golden orb parry!) */
function bakeBronzeColossusShield(): BufferGeometry {
  const b = new VoxelGridBuilder(22, 20, 6);
  b.box(0, 0, 1, 21, 19, 3, 0x262d42);
  b.box(0, 0, 3, 21, 2, 4, 0xd98f38);
  b.box(0, 17, 3, 21, 19, 4, 0xd98f38);
  b.box(0, 2, 3, 2, 17, 4, 0xd98f38);
  b.box(19, 2, 3, 21, 17, 4, 0xd98f38);
  b.box(3, 3, 3, 18, 16, 4, 0x2c786c);
  // Central sun-kiln emblem
  b.box(8, 7, 4, 13, 12, 5, 0xf5c676);
  b.box(9, 8, 5, 12, 11, 5, 0xffe885, 0.95);
  return b.bake(0.135);
}

/**
 * Ch 2 Boss Body: glaze_toad ("双腹陶蟾") —
 * Low, ultra-wide twin-bellied celadon & obsidian glazed ceramic toad with glowing magma belly & dorsal kiln vents!
 */
function bakeGlazeToadBody(): BufferGeometry {
  const b = new VoxelGridBuilder(30, 20, 28);
  // Splayed muscular ceramic hind & fore legs
  b.box(1, 0, 5, 6, 7, 13, 0x231b28);
  b.box(23, 0, 5, 28, 7, 13, 0x231b28);
  b.box(2, 0, 16, 7, 6, 23, 0x2d6864);
  b.box(22, 0, 16, 27, 6, 23, 0x2d6864);

  // Twin bulbous glazed ceramic bellies (left & right lobes) + glowing molten kiln underbelly!
  b.ellipsoid(10.0, 8.2, 13.0, 7.2, 6.2, 8.5, 0x2b6e68);
  b.ellipsoid(19.0, 8.2, 13.0, 7.2, 6.2, 8.5, 0x2b6e68);
  b.ellipsoid(14.5, 5.0, 14.0, 9.0, 4.0, 8.2, 0xff6b24, 0.95);
  b.ellipsoid(14.5, 3.2, 14.5, 6.8, 2.2, 6.5, 0xfff08a, 1.0);

  // Obsidian-gold glaze spots & twin dorsal smoking kiln chimneys
  b.cylinderY(10, 8, 2.8, 12, 18, 0x241a26);
  b.cylinderY(19, 8, 2.8, 12, 18, 0x241a26);
  b.cylinderY(10, 8, 1.8, 17, 19, 0xff9432, 0.95);
  b.cylinderY(19, 8, 1.8, 17, 19, 0xff9432, 0.95);

  // Broad Amphibian Head, golden brow ridges & blazing furnace eyes
  b.box(6, 8, 16, 23, 15, 25, 0x327c74);
  b.box(6, 14, 19, 10, 17, 24, 0xd98f38);
  b.box(19, 14, 19, 23, 17, 24, 0xd98f38);
  b.box(7, 15, 24, 9, 16, 25, 0xffe066, 1.0);
  b.box(20, 15, 24, 22, 16, 25, 0xffe066, 1.0);
  // Wide cavernous kiln maw (+Z)
  b.box(8, 6, 22, 21, 11, 26, 0x1a0e16);
  b.box(9, 7, 23, 20, 10, 25, 0xff5420, 0.92);
  return b.bake(0.145);
}

/** Ch 2 Boss Sub-Part: Inflating Molten Throat Sac & Furnace Jaw (swells dramatically during inhale!) */
function bakeGlazeToadThroatSac(): BufferGeometry {
  const b = new VoxelGridBuilder(18, 10, 12);
  b.ellipsoid(8.5, 4.8, 6.0, 7.6, 4.2, 5.2, 0xff7b29, 0.92);
  b.ellipsoid(8.5, 4.5, 7.2, 5.4, 3.0, 3.8, 0xfff29c, 1.0);
  b.box(3, 7, 8, 14, 8, 11, 0xd98f38);
  return b.bake(0.135);
}

/**
 * Ch 3 Boss Body: gale_manta ("悬帆星鳐") —
 * Wide-wingspan sleek aerodynamic white-jade & emerald hovering star-manta with dorsal sail & tail stinger!
 */
function bakeGaleMantaBody(): BufferGeometry {
  const b = new VoxelGridBuilder(36, 14, 28);
  // Sleek central fuselage (wind-carved white jade + dark slate spine)
  b.ellipsoid(17.5, 6.5, 14.5, 5.2, 3.4, 8.2, 0xe4f2ef);
  b.box(15, 8, 8, 20, 10, 20, 0x264b5c);

  // Swept wide aerodynamic delta wings (~5.0m wingspan!)
  for (let w = 0; w < 12; w++) {
    const zStart = Math.max(4, 17 - w);
    const zEnd = Math.max(8, 21 - Math.floor(w * 0.6));
    const yMid = 6 + Math.floor(w * 0.16);
    b.box(12 - w, yMid - 1, zStart, 13 - w, yMid + 1, zEnd, w > 8 ? 0x3ef7d8 : 0xcbe8e4, w > 8 ? 0.85 : 0);
    b.box(22 + w, yMid - 1, zStart, 23 + w, yMid + 1, zEnd, w > 8 ? 0x3ef7d8 : 0xcbe8e4, w > 8 ? 0.85 : 0);
  }

  // Tall glowing emerald-gold dorsal wind-sail fin
  b.box(17, 9, 9, 18, 13, 17, 0xd99b38);
  b.box(17, 10, 10, 18, 12, 15, 0x4df7e2, 0.92);

  // Twin forward cephalic wind-horns & glowing golden eyes (+Z)
  b.box(12, 5, 21, 14, 7, 27, 0xd99b38);
  b.box(21, 5, 21, 23, 7, 27, 0xd99b38);
  b.box(13, 7, 23, 15, 8, 24, 0xffe066, 1.0);
  b.box(20, 7, 23, 22, 8, 24, 0xffe066, 1.0);

  // Long articulated tail stinger (-Z)
  b.box(16, 6, 0, 19, 7, 7, 0x264b5c);
  b.box(17, 6, 0, 18, 8, 3, 0x5ef7e8, 0.95);
  return b.bake(0.14);
}

/** Ch 3 Boss Sub-Part: Twin Wingtip Ballast Star-Crystal Cores (shatter/dim to ground the Manta!) */
function bakeGaleMantaBallastCores(): BufferGeometry {
  const b = new VoxelGridBuilder(34, 10, 10);
  // Left & Right suspended emerald-gold ballast crystal pods
  for (const cx of [3.5, 29.5]) {
    const x0 = Math.floor(cx - 2);
    b.box(x0, 6, 3, x0 + 4, 8, 6, 0xd99b38);
    b.box(x0, 2, 3, x0 + 4, 6, 6, 0x3ef7d8, 0.95);
    b.box(x0 + 1, 0, 4, x0 + 3, 7, 5, 0xd8fffa, 1.0);
  }
  return b.bake(0.14);
}

/**
 * Ch 4 Boss Body: mirror_crane ("折镜圣鹤") —
 * Tall, graceful origami-prism mechanical crane on gilded stilts with swept crystalline wings & spear beak!
 */
function bakeMirrorCraneBody(): BufferGeometry {
  const b = new VoxelGridBuilder(28, 32, 24);
  // Tall slender gilded crane stilts
  b.box(10, 0, 10, 11, 11, 12, 0xd99b38);
  b.box(16, 0, 10, 17, 11, 12, 0xd99b38);
  b.box(9, 0, 11, 12, 1, 15, 0x3b3560);
  b.box(15, 0, 11, 18, 1, 15, 0x3b3560);

  // Faceted silver-violet porcelain origami body & exposed prism heart
  b.ellipsoid(13.5, 14.0, 11.5, 5.2, 4.2, 6.8, 0xdfe2ff);
  b.box(11, 12, 15, 16, 16, 18, 0xc580ff, 0.92);
  b.box(12, 13, 17, 15, 15, 18, 0xf2fbff, 1.0);

  // Swept high origami prism wings (left & right ascending facets)
  for (let s = 0; s < 9; s++) {
    b.box(8 - s, 14 + s, 7, 10 - s, 17 + s, 15 - Math.floor(s * 0.5), s > 5 ? 0x8ae8ff : 0xc6caff, s > 5 ? 0.88 : 0.2);
    b.box(17 + s, 14 + s, 7, 19 + s, 17 + s, 15 - Math.floor(s * 0.5), s > 5 ? 0x8ae8ff : 0xc6caff, s > 5 ? 0.88 : 0.2);
  }

  // Aristocratic S-curved neck, prism crest & sharp golden spear-beak (+Z)
  b.box(12, 17, 14, 15, 26, 17, 0xe8ecff);
  b.box(11, 26, 14, 16, 29, 19, 0x483878);
  b.box(12, 29, 12, 15, 31, 16, 0xc985ff, 0.9);
  b.box(13, 27, 19, 14, 28, 23, 0xffd257, 0.85);
  // Fanning prism tail plumes (-Z)
  b.box(9, 15, 2, 18, 20, 6, 0x9b7cff, 0.65);
  return b.bake(0.135);
}

/** Ch 4 Boss Sub-Part: 3 Orbiting Mirror-Wing Prism Shield Locks (shattered by parried/mirror-reflected shots!) */
function bakeMirrorCraneShieldLocks(): BufferGeometry {
  const b = new VoxelGridBuilder(28, 14, 28);
  const angles = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i]!;
    const cx = Math.round(13.5 + Math.sin(a) * 10.5);
    const cz = Math.round(13.5 + Math.cos(a) * 10.5);
    b.box(cx - 2, 2, cz - 1, cx + 2, 11, cz + 1, 0xd9a6ff, 0.55);
    b.box(cx - 1, 4, cz - 2, cx + 1, 9, cz + 2, 0x8ef5ff, 0.95);
    b.box(cx, 5, cz - 2, cx, 8, cz + 2, 0xffffff, 1.0);
  }
  return b.bake(0.14);
}

/**
 * Ch 5 Boss Body: celestial_kiln_lord ("天衡窑主") —
 * Towering imperial obsidian-and-gold deity construct with 5-spired astrolabe crown & sacred furnace chest!
 */
function bakeCelestialKilnLordBody(): BufferGeometry {
  const b = new VoxelGridBuilder(26, 32, 22);
  // Ceremonial obsidian-gold pillar robes & greaves
  b.box(5, 0, 6, 20, 9, 15, 0x1c172b);
  b.box(8, 1, 15, 17, 10, 16, 0xe6ad3e);
  b.box(4, 9, 6, 21, 22, 15, 0x2c2340);
  b.box(6, 10, 15, 19, 21, 16, 0xf5c65c);

  // Central Sacred Kiln Heart Cavity
  b.box(9, 12, 14, 16, 19, 17, 0x140e20);
  b.box(10, 13, 16, 15, 18, 18, 0xff6838, 0.95);
  b.box(11, 14, 17, 14, 17, 19, 0xfff29c, 1.0);

  // Imperial Sovereign Head & 5-Spired Celestial Astrolabe Crown
  b.box(8, 22, 7, 17, 27, 14, 0x1f1830);
  b.box(9, 24, 14, 16, 25, 15, 0xffe27a, 1.0);
  b.box(6, 27, 8, 19, 28, 13, 0xf5c65c);
  for (const sx of [6, 9, 12, 15, 18]) {
    const topY = sx === 12 ? 31 : sx === 9 || sx === 15 ? 30 : 29;
    b.box(sx, 28, 10, sx + 1, topY, 11, sx === 12 ? 0xfff08a : 0xf5be42, sx === 12 ? 0.95 : 0.35);
  }
  return b.bake(0.145);
}

/** Ch 5 Boss Sub-Part: Giant Shoulder Celestial Balance Scale Beam & Twin Hanging Counterweight Braziers! */
function bakeCelestialBalanceBeam(): BufferGeometry {
  const b = new VoxelGridBuilder(36, 18, 10);
  // Massive gilded balance beam crossbar across shoulders
  b.box(1, 13, 3, 34, 15, 6, 0xf5c65c);
  b.box(15, 12, 2, 20, 17, 7, 0xffe885, 0.85);
  // Left & Right hanging chains + glowing star-kiln counterweight pans!
  for (const px of [3, 31]) {
    b.box(px, 6, 4, px + 1, 13, 5, 0xd99238);
    b.box(px - 2, 2, 2, px + 3, 5, 7, 0x2b2340);
    b.box(px - 2, 5, 2, px + 3, 5, 7, 0xf5c65c);
    b.box(px - 1, 3, 3, px + 2, 6, 6, 0xff9436, 0.95);
    b.box(px, 6, 4, px + 1, 7, 5, 0xfff5a8, 1.0);
  }
  return b.bake(0.145);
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

/** Prop 5: Outer-Flank Side-Vault Royal Violet-Gold Seal Monolith (`vault_seal`) */
function bakeVaultSealMonolith(): BufferGeometry {
  const b = new VoxelGridBuilder(12, 22, 12);
  // Stepped obsidian-violet plinth + forged gold lock base
  b.box(1, 0, 1, 10, 2, 10, 0x221b38);
  b.box(2, 3, 2, 9, 4, 9, 0xd99b38);
  b.box(3, 5, 3, 8, 6, 8, 0x322652);
  // Faceted glowing royal-violet crystal obelisk core
  b.box(4, 6, 4, 7, 17, 7, 0xa855f7, 0.86);
  b.box(3, 8, 5, 8, 14, 6, 0xd896ff, 0.92);
  b.box(5, 8, 3, 6, 14, 8, 0xd896ff, 0.92);
  // Forged golden seal shackle bands + luminous star-gold keyhole heart
  b.box(2, 10, 2, 9, 11, 9, 0xf5c676, 0.35);
  b.box(5, 11, 2, 6, 13, 9, 0xfff0a6, 1.0);
  b.box(2, 11, 5, 9, 13, 6, 0xfff0a6, 1.0);
  // Crown apex crystal
  b.box(4, 18, 4, 7, 19, 7, 0xe8b8ff, 0.95);
  b.box(5, 20, 5, 6, 21, 6, 0xfff4b8, 1.0);
  return b.bake(0.106);
}

/**
 * Camp Star-Reliquary Pedestal Plinth (`bakeAntiquePedestal`) —
 * Carved travertine & forged-bronze exhibition plinth with star-socket crown (15 instances = 1 Draw Call in Camp!)
 */
export function bakeAntiquePedestal(): BufferGeometry {
  const b = new VoxelGridBuilder(11, 13, 11);
  // Stepped dark-slate & warm travertine foundation
  b.box(0, 0, 0, 10, 1, 10, 0x2c3650);
  b.box(1, 2, 1, 9, 2, 9, 0xd8d0c0);
  b.box(2, 3, 2, 8, 3, 8, 0xc98836); // Lower forged-bronze collar
  // Fluted travertine pillar shaft
  b.box(2, 4, 3, 8, 9, 7, 0xe6dfd0);
  b.box(3, 4, 2, 7, 9, 8, 0xe6dfd0);
  b.box(4, 5, 2, 6, 8, 8, 0xf2ece0); // Front/back vertical relief panel
  // Upper gilded exhibition table & glowing star-socket inlay
  b.box(2, 10, 2, 8, 10, 8, 0xd99238);
  b.box(1, 11, 1, 9, 11, 9, 0xebe4d4);
  b.box(2, 12, 2, 8, 12, 8, 0x242e45);
  b.box(4, 12, 4, 6, 12, 6, 0x4df0e6, 0.72);
  b.set(5, 12, 5, 0xffe066, 0.92);
  return b.bake(0.088);
}

/**
 * 15 Distinct Miniature 3D Micro-Voxel Antique Sculptures (`bakeAntiqueTrophyGeometries`) —
 * Merged dynamically into 1 single Camp Trophy Mesh (`campTrophyMesh`) when unlocked!
 */
export function bakeAntiqueTrophyGeometries(): Record<ValuableKind, BufferGeometry> {
  // 1. Ch1 Vault: shard (曜石窑片 — jagged obsidian slab with glowing cyan star-glaze vein)
  const shard = new VoxelGridBuilder(9, 12, 9);
  shard.box(3, 0, 3, 5, 1, 5, 0xc98836);
  shard.box(2, 2, 3, 6, 8, 5, 0x1e263b);
  shard.box(3, 4, 4, 7, 10, 5, 0x27324d);
  shard.box(4, 9, 4, 6, 11, 4, 0x1e263b);
  shard.box(3, 3, 5, 4, 8, 5, 0x4df0e6, 0.96);
  shard.box(4, 6, 5, 5, 10, 5, 0xbffffa, 1.0);

  // 2. Ch1 Boss: bronze_mask (赤铜守窑面 — horned verdigris-copper guardian mask with golden eyes)
  const bronzeMask = new VoxelGridBuilder(11, 12, 9);
  bronzeMask.box(4, 0, 3, 6, 1, 5, 0x263047);
  bronzeMask.box(2, 2, 3, 8, 9, 5, 0xc97e32);
  bronzeMask.box(3, 3, 5, 7, 8, 6, 0x2d7a6e);
  bronzeMask.box(0, 7, 3, 2, 11, 4, 0xf5c676); // Left horn
  bronzeMask.box(8, 7, 3, 10, 11, 4, 0xf5c676); // Right horn
  bronzeMask.box(3, 6, 6, 4, 7, 6, 0xffe066, 1.0); // Left eye
  bronzeMask.box(6, 6, 6, 7, 7, 6, 0xffe066, 1.0); // Right eye
  bronzeMask.box(4, 3, 6, 6, 4, 6, 0xff7b36, 0.9); // Furnace mouth

  // 3. Ch1 Depth: astrolabe (青瓷星盘 — celadon & gold armillary ring with levitating star core)
  const astrolabe = new VoxelGridBuilder(11, 12, 11);
  astrolabe.box(4, 0, 4, 6, 2, 6, 0xd99238);
  astrolabe.box(2, 3, 5, 8, 10, 5, 0x6cd4c2);
  astrolabe.box(3, 4, 5, 7, 9, 5, 0x0f1628); // Hollow celadon ring
  astrolabe.clear(4, 5, 5);
  astrolabe.clear(5, 5, 5);
  astrolabe.clear(6, 5, 5);
  astrolabe.clear(4, 7, 5);
  astrolabe.clear(6, 7, 5);
  astrolabe.box(2, 6, 3, 8, 6, 7, 0xf5c676); // Equatorial gold band
  astrolabe.box(4, 6, 4, 6, 7, 6, 0x8efaff, 1.0); // Star axis core

  // 4. Ch2 Vault: glaze_gourd (流釉双耳瓶 — turquoise & molten-amber double-gourd amphora)
  const glazeGourd = new VoxelGridBuilder(11, 13, 11);
  glazeGourd.cylinderY(5, 5, 3.0, 0, 5, 0x267a74);
  glazeGourd.cylinderY(5, 5, 2.2, 6, 9, 0x359c94);
  glazeGourd.box(4, 10, 4, 6, 12, 6, 0xf5c676);
  glazeGourd.box(1, 5, 5, 2, 9, 5, 0xd98a36); // Left ear handle
  glazeGourd.box(8, 5, 5, 9, 9, 5, 0xd98a36); // Right ear handle
  glazeGourd.box(4, 4, 7, 6, 8, 7, 0xff9838, 0.92); // Flowing molten glaze

  // 5. Ch2 Boss: toad_censer (金蟾吞火炉 — three-legged golden toad burner with magma maw)
  const toadCenser = new VoxelGridBuilder(11, 11, 11);
  toadCenser.box(2, 0, 6, 3, 2, 8, 0xc98232);
  toadCenser.box(7, 0, 6, 8, 2, 8, 0xc98232);
  toadCenser.box(4, 0, 2, 6, 2, 4, 0xc98232);
  toadCenser.ellipsoid(5, 5, 5, 3.8, 3.0, 3.8, 0xe6a83e);
  toadCenser.box(3, 7, 6, 4, 8, 7, 0xffe885, 1.0);
  toadCenser.box(6, 7, 6, 7, 8, 7, 0xffe885, 1.0);
  toadCenser.box(3, 4, 8, 7, 6, 9, 0xff5a24, 0.98);
  toadCenser.box(4, 8, 4, 6, 10, 6, 0xffae38, 0.88);

  // 6. Ch2 Depth: kiln_heart (极光窑心 — blazing crimson-aurora crystal heart in bronze claws)
  const kilnHeart = new VoxelGridBuilder(11, 13, 11);
  kilnHeart.box(3, 0, 3, 7, 1, 7, 0x2a2136);
  kilnHeart.box(2, 1, 5, 3, 5, 5, 0xd98a36);
  kilnHeart.box(7, 1, 5, 8, 5, 5, 0xd98a36);
  kilnHeart.ellipsoid(5, 6.5, 5, 2.9, 3.8, 2.9, 0xff4769, 0.94);
  kilnHeart.box(4, 5, 4, 6, 9, 6, 0xfff099, 1.0);
  kilnHeart.box(5, 10, 5, 5, 12, 5, 0x64fff6, 1.0);

  // 7. Ch3 Vault: wind_chime (裂风青铜铃 — verdigris bronze ritual wind-bell with jade tassel)
  const windChime = new VoxelGridBuilder(11, 13, 11);
  windChime.box(4, 10, 4, 6, 12, 6, 0xf5c676);
  windChime.cylinderY(5, 5, 2.6, 6, 9, 0x2e8578);
  windChime.cylinderY(5, 5, 3.4, 3, 5, 0x389c8c);
  windChime.cylinderY(5, 5, 3.5, 3, 3, 0xe6a844);
  windChime.box(4, 0, 4, 6, 3, 6, 0x4df7e2, 0.98);

  // 8. Ch3 Boss: manta_sail (星鳐琥珀翼 — swept golden-amber manta wing fin on white-jade plinth)
  const mantaSail = new VoxelGridBuilder(12, 13, 9);
  mantaSail.box(3, 0, 3, 7, 1, 5, 0xe4f2ef);
  for (let s = 0; s < 8; s++) {
    mantaSail.box(2 + s, 2 + s, 4, 5 + Math.floor(s * 0.4), 4 + s, 5, s > 4 ? 0xffe484 : 0xf59e2d, 0.86);
  }
  mantaSail.box(2, 2, 3, 4, 9, 4, 0x4df7e2, 0.92);

  // 9. Ch3 Depth: storm_compass (定风司南盘 — square bronze earth-plate with glowing emerald ladle)
  const stormCompass = new VoxelGridBuilder(11, 10, 11);
  stormCompass.box(1, 0, 1, 9, 2, 9, 0x26324a);
  stormCompass.box(1, 2, 1, 9, 2, 9, 0xd99638);
  stormCompass.cylinderY(5, 5, 3.0, 2, 3, 0x182236);
  stormCompass.ellipsoid(5, 4.5, 4.5, 2.0, 1.5, 2.0, 0x3df5b0, 0.95);
  stormCompass.box(4, 5, 6, 6, 7, 9, 0xb8fff0, 1.0); // South-pointing ladle handle

  // 10. Ch4 Vault: mirror_lotus (折镜琉璃莲 — violet & cyan crystal lotus blossom)
  const mirrorLotus = new VoxelGridBuilder(11, 11, 11);
  mirrorLotus.box(3, 0, 3, 7, 1, 7, 0xd99b38);
  mirrorLotus.box(1, 2, 4, 9, 5, 6, 0xa864ff, 0.86);
  mirrorLotus.box(4, 2, 1, 6, 5, 9, 0xa864ff, 0.86);
  mirrorLotus.box(2, 3, 2, 8, 7, 8, 0x7ceeff, 0.9);
  mirrorLotus.box(4, 5, 4, 6, 9, 6, 0xfff6c4, 1.0);

  // 11. Ch4 Boss: crane_plume (圣鹤白玉翎 — tall white-jade & gold crane crest feather)
  const cranePlume = new VoxelGridBuilder(9, 14, 9);
  cranePlume.box(3, 0, 3, 5, 1, 5, 0xd99b38);
  cranePlume.box(4, 2, 4, 5, 12, 4, 0xf5c65c);
  cranePlume.box(2, 4, 4, 4, 11, 5, 0xf0f4ff, 0.35);
  cranePlume.box(3, 9, 4, 6, 13, 5, 0xe2e8ff, 0.45);
  cranePlume.box(4, 8, 5, 5, 10, 5, 0xc985ff, 0.98);

  // 12. Ch4 Depth: moon_mirror (潮汐揽月鉴 — octagonal silver-bronze lunar mirror on carved stand)
  const moonMirror = new VoxelGridBuilder(11, 13, 9);
  moonMirror.box(2, 0, 3, 8, 2, 5, 0x352c54);
  moonMirror.box(2, 2, 4, 8, 3, 4, 0xd99b38);
  moonMirror.box(1, 3, 4, 9, 11, 4, 0xc98a36);
  moonMirror.box(2, 4, 4, 8, 10, 5, 0x92efff, 0.92);
  moonMirror.box(3, 5, 5, 6, 9, 5, 0xffffff, 1.0);

  // 13. Ch5 Vault: balance_weight (天衡星轨砣 — octagonal obsidian-gold scale weight with ring shackle)
  const balanceWeight = new VoxelGridBuilder(11, 13, 11);
  balanceWeight.cylinderY(5, 5, 3.6, 0, 2, 0xf5c24c);
  balanceWeight.cylinderY(5, 5, 3.2, 2, 7, 0x221a38);
  balanceWeight.cylinderY(5, 5, 2.4, 7, 8, 0xf5c24c);
  balanceWeight.box(3, 9, 5, 7, 12, 5, 0xffe066, 0.85);
  balanceWeight.clear(4, 10, 5);
  balanceWeight.clear(5, 10, 5);
  balanceWeight.clear(6, 10, 5);
  balanceWeight.box(4, 4, 8, 6, 6, 8, 0xffe885, 0.98);

  // 14. Ch5 Boss: sundial_crown (神枢浑天冠 — five-spired imperial golden sundial crown)
  const sundialCrown = new VoxelGridBuilder(13, 12, 11);
  sundialCrown.box(2, 0, 2, 10, 3, 8, 0xe6a838);
  sundialCrown.box(2, 3, 2, 10, 4, 8, 0xf5ca5c);
  for (const sx of [2, 4, 6, 8, 10]) {
    const h = sx === 6 ? 11 : sx === 4 || sx === 8 ? 9 : 7;
    sundialCrown.box(sx, 4, 5, sx, h, 6, sx === 6 ? 0xfff29c : 0xf5be42, sx === 6 ? 1.0 : 0.45);
  }
  sundialCrown.box(5, 2, 8, 7, 5, 9, 0xff6838, 0.98);

  // 15. Ch5 Depth: celestial_seal (传世天穹玺 — imperial white-jade & gold dragon seal)
  const celestialSeal = new VoxelGridBuilder(11, 12, 11);
  celestialSeal.box(1, 0, 1, 9, 1, 9, 0x4df0e6, 0.95); // Glowing star-jade stamp base
  celestialSeal.box(1, 2, 1, 9, 6, 9, 0xf4efe4);
  celestialSeal.box(1, 2, 1, 9, 2, 9, 0xf5c65c);
  celestialSeal.box(3, 6, 4, 7, 10, 6, 0xf5be42);
  celestialSeal.clear(4, 7, 4);
  celestialSeal.clear(5, 7, 4);
  celestialSeal.clear(6, 7, 4);
  celestialSeal.clear(4, 7, 5);
  celestialSeal.clear(5, 7, 5);
  celestialSeal.clear(6, 7, 5);
  celestialSeal.clear(4, 7, 6);
  celestialSeal.clear(5, 7, 6);
  celestialSeal.clear(6, 7, 6);
  celestialSeal.box(4, 10, 4, 6, 11, 6, 0xfff29c, 1.0);

  const s = 0.064;
  return {
    shard: shard.bake(s),
    bronze_mask: bronzeMask.bake(s),
    astrolabe: astrolabe.bake(s),
    glaze_gourd: glazeGourd.bake(s),
    toad_censer: toadCenser.bake(s),
    kiln_heart: kilnHeart.bake(s),
    wind_chime: windChime.bake(s),
    manta_sail: mantaSail.bake(s),
    storm_compass: stormCompass.bake(s),
    mirror_lotus: mirrorLotus.bake(s),
    crane_plume: cranePlume.bake(s),
    moon_mirror: moonMirror.bake(s),
    balance_weight: balanceWeight.bake(s),
    sundial_crown: sundialCrown.bake(s),
    celestial_seal: celestialSeal.bake(s),
  };
}

export interface PlacedVoxelSlice {
  geo: BufferGeometry;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale?: number;
}

/**
 * Merges multiple baked voxel geometries into a single static/semi-static BufferGeometry
 * preserving `position`, `normal`, `color`, `uv`, `aAo`, and `aEmissive` attributes (1 Draw Call!).
 */
export function mergePlacedVoxelGeometries(slices: readonly PlacedVoxelSlice[]): BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  for (let i = 0; i < slices.length; i++) {
    const g = slices[i]!.geo;
    totalVerts += g.getAttribute('position').count;
    totalIndices += g.getIndex()!.count;
  }

  const posOut = new Float32Array(totalVerts * 3);
  const normOut = new Float32Array(totalVerts * 3);
  const colOut = new Float32Array(totalVerts * 3);
  const uvOut = new Float32Array(totalVerts * 2);
  const aoOut = new Float32Array(totalVerts);
  const emOut = new Float32Array(totalVerts);
  const idxOut = totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;
  for (let i = 0; i < slices.length; i++) {
    const sl = slices[i]!;
    const g = sl.geo;
    const posAttr = g.getAttribute('position') as BufferAttribute;
    const normAttr = g.getAttribute('normal') as BufferAttribute;
    const colAttr = g.getAttribute('color') as BufferAttribute;
    const uvAttr = g.getAttribute('uv') as BufferAttribute;
    const aoAttr = g.getAttribute('aAo') as BufferAttribute;
    const emAttr = g.getAttribute('aEmissive') as BufferAttribute;
    const idxAttr = g.getIndex()!;

    const vCount = posAttr.count;
    const sc = sl.scale ?? 1.0;
    const cosY = Math.cos(sl.rotY);
    const sinY = Math.sin(sl.rotY);

    const pArr = posAttr.array as Float32Array;
    const nArr = normAttr.array as Float32Array;
    for (let v = 0; v < vCount; v++) {
      const i3 = v * 3;
      const o3 = (vOffset + v) * 3;
      const lx = pArr[i3]! * sc;
      const ly = pArr[i3 + 1]! * sc;
      const lz = pArr[i3 + 2]! * sc;
      posOut[o3] = lx * cosY + lz * sinY + sl.x;
      posOut[o3 + 1] = ly + sl.y;
      posOut[o3 + 2] = -lx * sinY + lz * cosY + sl.z;

      const nx = nArr[i3]!;
      const ny = nArr[i3 + 1]!;
      const nz = nArr[i3 + 2]!;
      normOut[o3] = nx * cosY + nz * sinY;
      normOut[o3 + 1] = ny;
      normOut[o3 + 2] = -nx * sinY + nz * cosY;
    }

    colOut.set(colAttr.array as Float32Array, vOffset * 3);
    uvOut.set(uvAttr.array as Float32Array, vOffset * 2);
    aoOut.set(aoAttr.array as Float32Array, vOffset);
    emOut.set(emAttr.array as Float32Array, vOffset);

    const iArr = idxAttr.array;
    for (let k = 0; k < idxAttr.count; k++) {
      idxOut[iOffset + k] = iArr[k]! + vOffset;
    }

    vOffset += vCount;
    iOffset += idxAttr.count;
  }

  const merged = new BufferGeometry();
  merged.setAttribute('position', new BufferAttribute(posOut, 3));
  merged.setAttribute('normal', new BufferAttribute(normOut, 3));
  merged.setAttribute('color', new BufferAttribute(colOut, 3));
  merged.setAttribute('uv', new BufferAttribute(uvOut, 2));
  merged.setAttribute('aAo', new BufferAttribute(aoOut, 1));
  merged.setAttribute('aEmissive', new BufferAttribute(emOut, 1));
  merged.setIndex(new BufferAttribute(idxOut, 1));
  return merged;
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

  // 3D High-Contrast Foot Compass Pointer orbiting hero toward the Unlocked Bridge (merged into 1 Mesh -> saves 2 DCs!)
  const bridgeCompass = new Group();
  bridgeCompass.position.y = 0.08;
  const cOutGeo = new CircleGeometry(0.56, 3).rotateX(-Math.PI / 2);
  cOutGeo.rotateY(Math.PI / 2);
  cOutGeo.translate(0, 0, 2.05);
  const cArrGeo = new CircleGeometry(0.4, 3).rotateX(-Math.PI / 2);
  cArrGeo.rotateY(Math.PI / 2);
  cArrGeo.translate(0, 0.02, 2.05);
  const cTailGeo = new PlaneGeometry(0.18, 0.52).rotateX(-Math.PI / 2);
  cTailGeo.translate(0, 0.015, 1.54);
  const compParts: Array<{ geo: BufferGeometry; r: number; g: number; b: number }> = [
    { geo: cOutGeo, r: 0.05, g: 0.08, b: 0.16 },
    { geo: cArrGeo, r: 0.3, g: 0.94, b: 0.9 },
    { geo: cTailGeo, r: 0.96, g: 0.78, b: 0.46 },
  ];
  let compV = 0;
  let compI = 0;
  for (const cp of compParts) {
    compV += cp.geo.getAttribute('position').count;
    compI += cp.geo.getIndex()!.count;
  }
  const compPos = new Float32Array(compV * 3);
  const compCol = new Float32Array(compV * 3);
  const compIdx = new Uint16Array(compI);
  let cvCur = 0;
  let ciCur = 0;
  for (const cp of compParts) {
    const pa = cp.geo.getAttribute('position') as BufferAttribute;
    const ia = cp.geo.getIndex()!;
    compPos.set(pa.array as Float32Array, cvCur * 3);
    for (let k = 0; k < pa.count; k++) {
      compCol[(cvCur + k) * 3] = cp.r;
      compCol[(cvCur + k) * 3 + 1] = cp.g;
      compCol[(cvCur + k) * 3 + 2] = cp.b;
    }
    for (let k = 0; k < ia.count; k++) {
      compIdx[ciCur + k] = (ia.array as Uint16Array)[k]! + cvCur;
    }
    cvCur += pa.count;
    ciCur += ia.count;
    cp.geo.dispose();
  }
  const mergedCompGeo = new BufferGeometry();
  mergedCompGeo.setAttribute('position', new BufferAttribute(compPos, 3));
  mergedCompGeo.setAttribute('color', new BufferAttribute(compCol, 3));
  mergedCompGeo.setIndex(new BufferAttribute(compIdx, 1));
  const mergedCompMesh = new Mesh(
    mergedCompGeo,
    new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, transparent: true, opacity: 0.94, depthWrite: false }),
  );
  bridgeCompass.add(mergedCompMesh);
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

  // 6 Distinct Sculpted Micro-Voxel Weapons (selective emissive keeps metal dark/rich and plasma glowing!)
  const gunPivot = new Group();
  gunPivot.position.set(-0.56, 0.68, 0.24);
  const gunMat = createStylizedVoxelMaterial();
  const pistolMesh = new Mesh(lib.playerGuns.pistol, gunMat);
  const shotgunMesh = new Mesh(lib.playerGuns.shotgun, gunMat);
  const railgunMesh = new Mesh(lib.playerGuns.railgun, gunMat);
  const chakramMesh = new Mesh(lib.playerGuns.chakram, gunMat);
  const mortarMesh = new Mesh(lib.playerGuns.mortar, gunMat);
  const tetherMesh = new Mesh(lib.playerGuns.tether, gunMat);
  shotgunMesh.visible = false;
  railgunMesh.visible = false;
  chakramMesh.visible = false;
  mortarMesh.visible = false;
  tetherMesh.visible = false;

  // Floating Octahedral-style Rarity Star Gem above the equipped gun
  const gunTierGemMat = new MeshBasicMaterial({ color: 0xffe066 });
  const gunTierGem = new Mesh(new BoxGeometry(0.14, 0.14, 0.14), gunTierGemMat);
  gunTierGem.position.set(0, 0.36, 0.42);
  gunTierGem.visible = false;

  gunPivot.add(
    pistolMesh,
    shotgunMesh,
    railgunMesh,
    chakramMesh,
    mortarMesh,
    tetherMesh,
    gunTierGem,
  );
  body.add(gunPivot);

  return {
    root,
    body,
    shadow: sh,
    bodyMesh,
    bodyMat,
    swordPivot,
    gunPivot,
    gunMeshes: {
      pistol: pistolMesh,
      shotgun: shotgunMesh,
      railgun: railgunMesh,
      chakram: chakramMesh,
      mortar: mortarMesh,
      tether: tetherMesh,
    },
    gunTierGem,
    gunTierGemMat,
    aimRing,
    aimLine,
    bridgeCompass,
    chargeOuter,
    chargeFill,
  };
}
