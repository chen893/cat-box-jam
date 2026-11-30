import {
  AdditiveBlending,
  BoxGeometry,
  CircleGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  type BufferGeometry,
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

/** Scheme A Hero: Celestial Kiln Artificer — tall inverted-triangle teal cloak, diamond prism hood, copper trims */
function bakeAstrolabeArtificerBody(): BufferGeometry {
  const b = new VoxelGridBuilder(12, 16, 12);
  // Dark obsidian boots
  b.box(4, 0, 5, 5, 2, 6, 0x1d2336);
  b.box(6, 0, 5, 7, 2, 6, 0x1d2336);
  // Flowing deep-teal artificer cloak (flared silhouette, distinct from boxy dolls!)
  b.box(3, 2, 4, 8, 7, 7, 0x1e5c6b);
  b.box(4, 2, 3, 7, 6, 8, 0x174857);
  // Ivory tunic chest front + forged copper belt & clasp
  b.box(4, 3, 7, 7, 7, 7, 0xebe6db);
  b.box(3, 4, 4, 8, 4, 7, 0xd98a36);
  b.box(5, 4, 7, 6, 5, 8, 0xf5c676);
  // Broad sculpted copper shoulder mantle (inverted triangle silhouette!)
  b.box(2, 7, 4, 9, 9, 7, 0x236c7d);
  b.box(1, 8, 4, 3, 9, 7, 0xd98a36);
  b.box(8, 8, 4, 10, 9, 7, 0xd98a36);
  // Diamond prism hood & glowing ice-cyan visor eyes
  b.box(3, 10, 4, 8, 13, 8, 0x1b4e5c);
  b.box(4, 14, 5, 7, 14, 7, 0x267487);
  b.box(5, 15, 5, 6, 15, 6, 0xf5c676);
  // Shadowed face cavity + crisp glowing cyan eyes
  b.box(4, 10, 7, 7, 12, 8, 0x111726);
  b.set(4, 11, 8, 0x4df0e6);
  b.set(7, 11, 8, 0x4df0e6);
  // Trailing cloak hem behind + bright ivory-jade dorsal star-crest (pops when facing north!)
  b.box(4, 3, 2, 7, 7, 3, 0x1a5361);
  b.box(5, 1, 1, 6, 4, 2, 0x143f4c);
  b.box(4, 7, 3, 7, 9, 3, 0xf2ede2); // Ivory mantle collar on back
  b.box(5, 5, 2, 6, 8, 2, 0xf5c676); // Gold dorsal spine trim
  b.box(5, 6, 1, 6, 7, 1, 0x4df0e6); // Glowing jade dorsal star-core!
  return b.bake(0.115);
}

function bakeCrystalLongblade(): BufferGeometry {
  const b = new VoxelGridBuilder(4, 4, 14);
  b.box(1, 1, 0, 2, 2, 2, 0xd98a36); // Copper hilt
  b.box(0, 1, 2, 3, 2, 3, 0xf5c676); // Crossguard
  b.box(1, 1, 4, 2, 2, 11, 0x4df0e6); // Aurora jade-cyan blade
  b.box(1, 1, 12, 2, 1, 13, 0xd8fffc); // Tapered bright tip
  return b.bake(0.095, true, false, 0);
}

function bakeCopperSparkPistol(): BufferGeometry {
  const b = new VoxelGridBuilder(4, 5, 8);
  b.box(1, 0, 0, 2, 2, 1, 0x4b3326); // Grip
  b.box(1, 2, 0, 2, 3, 5, 0x2b344a); // Obsidian receiver
  b.box(0, 2, 2, 3, 3, 4, 0xd98a36); // Forged copper coil jacket
  b.box(1, 2, 6, 2, 3, 7, 0x4df0e6); // Cyan plasma muzzle tip
  return b.bake(0.095, true, false, 0);
}

/** Distinct Wide Twin-Barrel Brass Dragon-Breath Shotgun */
function bakeDragonScatterShotgun(): BufferGeometry {
  const b = new VoxelGridBuilder(6, 5, 10);
  b.box(2, 0, 0, 3, 2, 2, 0x5c3a21); // Heavy stock
  b.box(1, 2, 1, 4, 4, 5, 0x252c3f); // Broad breech block
  b.box(0, 2, 3, 1, 3, 8, 0xd98a36); // Left brass barrel
  b.box(4, 2, 3, 5, 3, 8, 0xd98a36); // Right brass barrel
  b.box(1, 3, 4, 4, 4, 7, 0xf5c676); // Gold heat-shield bridge
  b.box(0, 2, 9, 5, 3, 9, 0xff9c42); // Blazing flared dragon muzzle!
  return b.bake(0.095, true, false, 0);
}

/** Distinct Long Hovering Electromagnetic Prism Rail-Lance */
function bakePrismRailLance(): BufferGeometry {
  const b = new VoxelGridBuilder(5, 5, 15);
  b.box(2, 1, 0, 2, 3, 3, 0x252d42); // Rear capacitor grip
  b.box(1, 2, 2, 3, 4, 5, 0xeae5da); // Ivory porcelain chamber
  b.box(0, 2, 5, 0, 3, 13, 0x4df0e6); // Left glowing rail
  b.box(4, 2, 5, 4, 3, 13, 0x4df0e6); // Right glowing rail
  b.box(2, 2, 6, 2, 3, 11, 0xb68aff); // Floating violet plasma core
  b.box(1, 2, 13, 3, 3, 14, 0xd8fffc); // Focused emitter tips
  return b.bake(0.095, true, false, 0);
}

/** Faceted Golden Stardust Crystal Spire (distinct from cubic debris!) */
function bakeStardustCrystal(): BufferGeometry {
  const b = new VoxelGridBuilder(5, 7, 5);
  b.box(2, 0, 2, 2, 6, 2, 0xfff3b0); // Bright central spire
  b.box(1, 2, 2, 3, 4, 2, 0xf5c676); // Faceted X wings
  b.box(2, 2, 1, 2, 4, 3, 0xf5a63d); // Faceted Z wings
  return b.bake(0.095);
}

/** Sculpted Glowing Emerald Healing Crystal Heart-Vial */
function bakeEmeraldHealCrystal(): BufferGeometry {
  const b = new VoxelGridBuilder(6, 7, 6);
  b.box(2, 0, 2, 3, 1, 3, 0x1e8f68); // Tapered emerald base
  b.box(1, 2, 1, 4, 4, 4, 0x3df5b0); // Bright jade core body
  b.box(2, 5, 2, 3, 6, 3, 0xf4f1ea); // Ivory stopper & cross highlight
  b.box(0, 3, 2, 5, 3, 3, 0x9ffff0); // Horizontal luminous cross accent
  b.box(2, 3, 0, 3, 3, 5, 0x9ffff0);
  return b.bake(0.095);
}

/** Ornate Forged-Brass & Obsidian Star Reliquary Chest */
function bakeOrnateStarChest(): BufferGeometry {
  const b = new VoxelGridBuilder(10, 8, 8);
  b.box(1, 0, 1, 8, 4, 6, 0x202940); // Obsidian chest body
  b.box(0, 0, 0, 9, 1, 7, 0xd98a36); // Brass base trim
  b.box(1, 4, 1, 8, 4, 6, 0xffe066); // Glowing golden seam!
  b.box(1, 5, 1, 8, 6, 6, 0x2d3a58); // Vaulted lid
  b.box(2, 7, 2, 7, 7, 5, 0xd98a36); // Gold lid crown
  b.box(4, 3, 7, 5, 5, 7, 0xffe066); // Front golden clasp
  b.box(1, 1, 0, 2, 6, 7, 0xf5c676); // Left brass strap
  b.box(7, 1, 0, 8, 6, 7, 0xf5c676); // Right brass strap
  return b.bake(0.115);
}

/** Enemy 1: Obsidian-Copper Clockwork Roller Golem (fast compact barrel silhouette + crimson core eye) */
function bakeRollerGolem(): BufferGeometry {
  const b = new VoxelGridBuilder(10, 11, 10);
  // Twin copper roller treads
  b.box(1, 0, 3, 2, 3, 7, 0xd98a36);
  b.box(7, 0, 3, 8, 3, 7, 0xd98a36);
  // Obsidian ceramic rounded body
  b.box(2, 2, 2, 7, 8, 7, 0x252b3d);
  b.box(3, 8, 3, 6, 9, 6, 0x353e56);
  // Copper brow trim + crimson glowing mono-eye
  b.box(2, 7, 7, 7, 7, 8, 0xd98a36);
  b.box(3, 4, 7, 6, 6, 8, 0x141824);
  b.box(4, 5, 8, 5, 5, 8, 0xff3e6c);
  // Top clockwork key nub
  b.box(4, 10, 4, 5, 10, 5, 0xf5c676);
  return b.bake(0.115);
}

/** Enemy 2: Floating Inverted-Pyramid Obsidian Prism Turret */
function bakePrismTurret(): BufferGeometry {
  const b = new VoxelGridBuilder(10, 13, 10);
  // Hovering inverted-pyramid ceramic chassis
  b.box(4, 2, 4, 5, 3, 5, 0xd98a36);
  b.box(3, 4, 3, 6, 6, 6, 0x2b3348);
  b.box(2, 7, 2, 7, 10, 7, 0x37425c);
  b.box(3, 11, 3, 6, 11, 6, 0xe2ddd2); // Ivory porcelain crown cap
  // Copper side fins
  b.box(0, 7, 4, 1, 10, 5, 0xd98a36);
  b.box(8, 7, 4, 9, 10, 5, 0xd98a36);
  // Crimson firing eye aperture
  b.box(4, 7, 7, 5, 9, 8, 0xff3e6c);
  return b.bake(0.115);
}

/** Enemy 3: Gilded Heavy Porcelain Sentinel Captain (wide armored trapezoid + golden siege cannon) */
function bakeGildedSentinel(): BufferGeometry {
  const b = new VoxelGridBuilder(14, 16, 12);
  // Heavy obsidian greaves
  b.box(3, 0, 4, 5, 3, 7, 0x1d2334);
  b.box(8, 0, 4, 10, 3, 7, 0x1d2334);
  // Wide porcelain & obsidian armored torso
  b.box(2, 3, 3, 11, 11, 8, 0x262d42);
  b.box(4, 4, 8, 9, 10, 8, 0xdfd8cb); // Ivory breastplate
  // Heavy gilded copper pauldrons + tall halo crest
  b.box(0, 8, 3, 2, 12, 8, 0xd98a36);
  b.box(11, 8, 3, 13, 12, 8, 0xd98a36);
  b.box(4, 12, 4, 9, 13, 7, 0x1e2436);
  b.box(5, 14, 5, 8, 15, 6, 0xffe066);
  // Glowing golden eyes
  b.box(5, 12, 7, 5, 12, 8, 0xffe066);
  b.box(8, 12, 7, 8, 12, 8, 0xffe066);
  // Oversized gilded parryable-orb siege cannon on right arm
  b.box(11, 6, 6, 13, 9, 11, 0xf0b849);
  b.box(12, 7, 11, 12, 8, 11, 0xfff08a);
  return b.bake(0.118);
}

/** Enemy 4: Tall Sleek Void Rail Sniper — narrow obsidian-violet spire with crimson targeting lens */
function bakeVoidSniper(): BufferGeometry {
  const b = new VoxelGridBuilder(8, 17, 10);
  // Tripod basalt stabilizer legs
  b.box(3, 0, 3, 4, 4, 5, 0x1d2336);
  b.box(1, 0, 4, 2, 2, 5, 0x2c344d);
  b.box(5, 0, 4, 6, 2, 5, 0x2c344d);
  // Tall slender obsidian-violet sniper spire
  b.box(2, 5, 3, 5, 13, 6, 0x2b2448);
  b.box(3, 14, 3, 4, 16, 5, 0x453478);
  // Glowing crimson laser aperture & long protruding rail barrel
  b.box(3, 10, 6, 4, 12, 9, 0x1b1e2e);
  b.box(3, 11, 9, 4, 11, 9, 0xff2a5f);
  b.box(2, 9, 4, 5, 9, 6, 0xb68aff);
  return b.bake(0.115);
}

/** Enemy 5: Volatile Kiln Bomber — round glowing orange-crimson ceramic bomb golem with live fuse */
function bakeKilnBomber(): BufferGeometry {
  const b = new VoxelGridBuilder(10, 11, 10);
  // Stubby scurrying feet
  b.box(2, 0, 4, 3, 1, 6, 0x1e2436);
  b.box(6, 0, 4, 7, 1, 6, 0x1e2436);
  // Round glowing magma-glazed ceramic bomb belly
  b.box(2, 2, 2, 7, 7, 7, 0xd63c32);
  b.box(1, 3, 3, 8, 6, 6, 0xe85a2a);
  b.box(3, 3, 1, 6, 6, 8, 0xe85a2a);
  // Glowing fiery core cracks & angry eyes
  b.box(3, 4, 8, 4, 5, 8, 0xffe066);
  b.box(6, 4, 8, 7, 5, 8, 0xffe066);
  // Copper collar & sparkling top fuse!
  b.box(3, 8, 3, 6, 8, 6, 0xf5b952);
  b.box(4, 9, 4, 5, 10, 5, 0xfff599);
  return b.bake(0.115);
}

/** Enemy 6 (BOSS): Crimson-Copper Astrolabe Colossus — towering obsidian-forged sanctum guardian */
function bakeBossColossus(): BufferGeometry {
  const b = new VoxelGridBuilder(20, 22, 16);
  // Twin monumental basalt legs & copper knee-guards
  b.box(4, 0, 5, 7, 5, 10, 0x1b2132);
  b.box(12, 0, 5, 15, 5, 10, 0x1b2132);
  b.box(4, 3, 10, 7, 4, 11, 0xd98a36);
  b.box(12, 3, 10, 15, 4, 11, 0xd98a36);
  // Broad armored obsidian torso with carved ivory ribs
  b.box(3, 5, 4, 16, 15, 11, 0x22293e);
  b.box(5, 6, 11, 14, 14, 12, 0xe4ddd0);
  // Glowing exposed star-kiln reactor core (weakpoint!)
  b.box(7, 8, 11, 12, 12, 13, 0x141928);
  b.box(8, 9, 12, 11, 11, 13, 0xff3e6c);
  b.box(9, 10, 13, 10, 10, 13, 0xffe066);
  // Massive forged-copper astrolabe shoulder pauldrons + slam gauntlets
  b.box(0, 11, 3, 3, 17, 12, 0xd98a36);
  b.box(16, 11, 3, 19, 17, 12, 0xd98a36);
  b.box(0, 16, 5, 2, 18, 10, 0xf5c676);
  b.box(17, 16, 5, 19, 18, 10, 0xf5c676);
  // Heavy fists flanking torso
  b.box(0, 4, 7, 3, 10, 12, 0x2b344c);
  b.box(16, 4, 7, 19, 10, 12, 0x2b344c);
  b.box(0, 4, 11, 3, 6, 13, 0xf5b952);
  b.box(16, 4, 11, 19, 6, 13, 0xf5b952);
  // Crowned astrolabe head & twin golden horns
  b.box(6, 15, 5, 13, 19, 10, 0x1a2030);
  b.box(7, 17, 10, 12, 18, 11, 0x4df0e6); // Bright cyan-gold visor strip
  b.box(5, 18, 6, 6, 21, 8, 0xf5c676);
  b.box(13, 18, 6, 14, 21, 8, 0xf5c676);
  b.box(9, 20, 7, 10, 21, 8, 0xffae34);
  return b.bake(0.17);
}

/** Directed sleek cyan-gold homing star-missile */
function bakeHomingMissile(): BufferGeometry {
  const b = new VoxelGridBuilder(4, 4, 10);
  b.box(1, 1, 0, 2, 2, 2, 0xffe066); // Thruster tail
  b.box(1, 1, 3, 2, 2, 7, 0x4df0e6); // Cyan crystal body
  b.box(0, 1, 3, 3, 2, 4, 0xd98a36); // Copper tail fins
  b.box(1, 1, 8, 2, 2, 9, 0xffffff); // Bright nosecone
  return b.bake(0.095, true, true, 0);
}

/** Sculpted Voxel Relic Capsule (tinted per-instance by White/Green/Blue/Purple/Gold rarity!) */
function bakeLootRelicCapsule(): BufferGeometry {
  const b = new VoxelGridBuilder(8, 10, 8);
  // Crisp white/pearl core geometry so Three.js instanceColor multiplies cleanly into vivid rarity colors!
  b.box(2, 0, 2, 5, 1, 5, 0x3b4459); // Dark obsidian foot
  b.box(1, 2, 1, 6, 7, 6, 0xf2f6ff); // Faceted relic crystal body
  b.box(2, 3, 2, 5, 6, 5, 0xffffff); // Inner bright core
  b.box(1, 4, 1, 6, 4, 6, 0xd8dee9); // Equatorial ring trim
  b.box(2, 8, 2, 5, 9, 5, 0xffffff); // Crown finial
  return b.bake(0.115);
}

/** Prop 1: Glazed Cobalt & Vermilion Porcelain Kiln Jars (hyper-satisfying ceramic shatter!) */
function bakeGlazedCeramicJars(): BufferGeometry {
  const b = new VoxelGridBuilder(10, 10, 10);
  // Primary glazed ivory-and-cobalt amphora jar
  b.box(2, 0, 2, 6, 1, 6, 0x8f4e32); // Terracotta foot
  b.box(1, 2, 1, 7, 6, 7, 0xe8e2d5); // Glazed ivory porcelain belly
  b.box(1, 4, 1, 7, 4, 7, 0x2b6cb0); // Cobalt glaze stripe
  b.box(2, 7, 2, 6, 8, 6, 0xd98a36); // Copper neck collar
  b.box(3, 9, 3, 5, 9, 5, 0x1d2336); // Open dark mouth
  // Smaller companion vermilion ceramic urn tucked beside it
  b.box(6, 0, 6, 9, 4, 9, 0xc9523b);
  b.box(7, 5, 7, 8, 5, 8, 0xf5c676);
  return b.bake(0.12);
}

/** Prop 2: Fluted Ivory Travertine Ruin Pillar with Copper Ring & Golden Moss */
function bakeTravertinePillar(): BufferGeometry {
  const b = new VoxelGridBuilder(10, 16, 10);
  b.box(1, 0, 1, 8, 2, 8, 0xb8ae9c); // Plinth
  b.box(2, 3, 2, 7, 12, 7, 0xdcd5c7); // Shaft
  // Fluted corner indents for crisp micro-AO shadows
  b.box(2, 4, 2, 2, 11, 2, 0xc3b9a8);
  b.box(7, 4, 7, 7, 11, 7, 0xc3b9a8);
  b.box(2, 8, 2, 7, 8, 7, 0xd98a36); // Copper reinforcement band
  b.box(1, 13, 1, 8, 14, 8, 0xc9c0b0); // Capital
  b.box(3, 15, 3, 6, 15, 5, 0x4df0e6); // Tiny glowing crystal shard perched atop
  return b.bake(0.125);
}

/** Prop 3: Carved Cliffside Stone Parapet with Ice-Cyan Fracture Seam (break to open abyssal drop!) */
function bakeCarvedParapet(): BufferGeometry {
  const b = new VoxelGridBuilder(14, 9, 5);
  b.box(0, 0, 0, 13, 1, 4, 0x3b4459); // Dark basalt sill
  b.box(0, 2, 0, 13, 6, 4, 0xd4cdbf); // Carved ivory parapet wall
  // Twin carved battlements + glowing cyan fracture fissure signaling breakability
  b.box(1, 7, 0, 4, 8, 4, 0xe3ddd0);
  b.box(9, 7, 0, 12, 8, 4, 0xe3ddd0);
  b.box(5, 3, 0, 8, 4, 4, 0x4df0e6);
  return b.bake(0.125);
}

/** Prop 4: Explosive Star-Crystal Copper Brazier (chain-reaction knockback bomb!) */
function bakeExplosiveBrazier(): BufferGeometry {
  const b = new VoxelGridBuilder(8, 10, 8);
  b.box(2, 0, 2, 5, 1, 5, 0x252b3d);
  b.box(1, 2, 1, 6, 6, 6, 0xc8433c); // Crimson kiln vessel
  b.box(1, 3, 1, 6, 3, 6, 0xd98a36); // Copper hoops
  b.box(1, 6, 1, 6, 6, 6, 0xf5c676);
  // Glowing golden-orange volatile crystal core peeking out top
  b.box(2, 7, 2, 5, 8, 5, 0xffae34);
  b.box(3, 9, 3, 4, 9, 4, 0xfff08a);
  return b.bake(0.125);
}

export interface PlayerVisual {
  root: Group;
  body: Group;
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
    new PlaneGeometry(1.6, 1.6).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.72 }),
  );
  sh.position.y = 0.02;
  root.add(sh);

  // High-contrast Astrolabe foot ring (dark outline + crisp white-cyan ring so it NEVER blends into Island 2!)
  const aimRing = new Group();
  aimRing.position.y = 0.04;
  const darkRing = new Mesh(
    new RingGeometry(0.68, 0.90, 24).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: 0x0b1020, side: DoubleSide, transparent: true, opacity: 0.68, depthWrite: false }),
  );
  const ringMesh = new Mesh(
    new RingGeometry(0.74, 0.83, 6).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: 0x9ffffc, side: DoubleSide, transparent: true, opacity: 0.92, depthWrite: false }),
  );
  ringMesh.position.y = 0.005;
  const pointer = new Mesh(
    new CircleGeometry(0.22, 3).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: 0x4df0e6, side: DoubleSide }),
  );
  pointer.position.set(0, 0.01, 1.06);
  pointer.rotation.y = Math.PI / 2;
  aimRing.add(darkRing, ringMesh, pointer);

  // Crisp manual drag-aim laser line (shown ONLY while right-thumb dragging Attack Stick!)
  const aimLineGeo = new PlaneGeometry(0.18, 9.5).rotateX(-Math.PI / 2);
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
    new CircleGeometry(0.40, 3).rotateX(-Math.PI / 2),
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

  // Dual-layer Dash-Slash Drag Preview Wedge!
  const chargeOuter = new Mesh(
    new RingGeometry(3.45, 3.68, 22, 1, -Math.PI * 0.42, Math.PI * 0.84).rotateX(-Math.PI / 2),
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
    new RingGeometry(0.85, 3.5, 22, 1, -Math.PI * 0.42, Math.PI * 0.84).rotateX(-Math.PI / 2),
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

  // Floating Aurora Jade Crystal Longblade
  const swordPivot = new Group();
  swordPivot.position.set(0.56, 0.72, 0.08);
  const swordMat = createStylizedVoxelMaterial({ emissiveHex: 0x2ceaa3, emissiveIntensity: 0.45 });
  const swordMesh = new Mesh(lib.playerSword, swordMat);
  swordMesh.castShadow = true;
  swordPivot.add(swordMesh);
  body.add(swordPivot);

  // 3 Distinct Sculpted Voxel Weapons (visibly swapped & upgraded at T2 / T3!)
  const gunPivot = new Group();
  gunPivot.position.set(-0.54, 0.68, 0.22);
  const gunMat = createStylizedVoxelMaterial();
  const pistolMesh = new Mesh(lib.playerGuns.pistol, gunMat);
  const shotgunMesh = new Mesh(lib.playerGuns.shotgun, gunMat);
  const railgunMesh = new Mesh(
    lib.playerGuns.railgun,
    createStylizedVoxelMaterial({ emissiveHex: 0x2a7a8c, emissiveIntensity: 0.35 }),
  );
  pistolMesh.castShadow = true;
  shotgunMesh.castShadow = true;
  railgunMesh.castShadow = true;
  shotgunMesh.visible = false;
  railgunMesh.visible = false;

  // Floating Evolution Gem above the equipped gun (hidden at T1, Golden at T2, Radiant Violet-Gold at T3!)
  const gunTierGemMat = new MeshBasicMaterial({ color: 0xffe066 });
  const gunTierGem = new Mesh(new BoxGeometry(0.16, 0.16, 0.16), gunTierGemMat);
  gunTierGem.position.set(0, 0.34, 0.35);
  gunTierGem.visible = false;

  gunPivot.add(pistolMesh, shotgunMesh, railgunMesh, gunTierGem);
  body.add(gunPivot);

  return {
    root,
    body,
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
