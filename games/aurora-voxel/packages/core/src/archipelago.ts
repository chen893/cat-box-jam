import { clampChapterId, getChapterInfo } from './chapters.ts';
import { SeededRng } from './prng.ts';
import type {
  ArchipelagoMap,
  BalancePlateSpec,
  BridgeSpan,
  ChapterId,
  GlazeFuseLink,
  IslandZone,
  MirrorPanelSpec,
  MirrorPoolSpec,
  PropEntity,
  WindLaneSpec,
} from './types.ts';

function getChapterLanternColors(chapter: ChapterId): [number, number, number, number] {
  if (chapter === 2) return [0xff6a26, 0xff4f1f, 0xff9b38, 0xff3b2f];
  if (chapter === 3) return [0x4df0e6, 0x3df5b0, 0x64f5ff, 0x38bdf8];
  if (chapter === 4) return [0xc278ff, 0x9b5cff, 0x8be9fd, 0xd896ff];
  if (chapter === 5) return [0xffd866, 0xffae34, 0xffe694, 0xff5a6e];
  return [0xf5b952, 0xff7b42, 0x4df0e6, 0xff5a6e];
}

/**
 * Generates ONE spacious, continuous 4-Island + 3-Walkable-Bridge 3D Floating Archipelago
 * tailored deterministically to `chapter` (1..5) and `depthTier` (1, 2, 3...):
 *  - Stage 1: No extraction portal (guides player across Bridge 1 after clearing)
 *  - Stage 2 & 3: 12.0s Holdout Extraction Beacon
 *  - Stage 4: Boss Sanctum with separated Green Safe-Extract Portal (left) & Red Abyss-Descent Portal (right, 12.4m apart >= 7m)
 */
export function generateArchipelago(
  seed: number,
  depthTier = 1,
  rawChapter: number = 1,
): { map: ArchipelagoMap; props: PropEntity[] } {
  const chapter = clampChapterId(rawChapter);
  const chInfo = getChapterInfo(chapter);
  const lCols = getChapterLanternColors(chapter);
  const rng = new SeededRng((seed + depthTier * 104729 + chapter * 7919) >>> 0);

  const z1: IslandZone = {
    stageIndex: 1,
    theme: 'outpost',
    shape: 'octagon',
    title: chInfo.zoneTitles[0],
    cx: 0,
    cz: 0,
    radius: 19.0,
    halfW: 19.0,
    halfD: 19.0,
    holeRadius: 0,
    holeHalfW: 0,
    holeHalfD: 0,
    pool: chapter === 2 ? null : { x: -8.2, z: -2.2, halfW: 3.1, halfD: 3.8, rotation: 0 },
    lights: [
      { x: -5.4, z: -7.5, color: lCols[0], radius: 7.5, intensity: 0.72 },
      { x: 6.6, z: -6.2, color: lCols[0], radius: 7.5, intensity: 0.72 },
      { x: 6.6, z: 7.2, color: lCols[0], radius: 7.0, intensity: 0.65 },
      { x: -5.6, z: 7.4, color: lCols[0], radius: 7.0, intensity: 0.65 },
    ],
    bonsais: [
      { x: -13.6, z: -8.6, kind: chapter >= 3 ? 'aurora_crystal' : 'golden_cypress', scale: 1.2, rotationY: 0.4 },
      { x: -3.2, z: -14.2, kind: 'aurora_crystal', scale: 1.15, rotationY: 1.1 },
      { x: -13.0, z: 8.2, kind: 'aurora_crystal', scale: 1.1, rotationY: 2.5 },
      { x: 9.5, z: 12.2, kind: chapter === 4 ? 'aurora_crystal' : 'golden_cypress', scale: 1.1, rotationY: 0.3 },
    ],
    portal: { stageIndex: 1, x: -10.8, z: 4.8, radius: 2.35, active: false, enabled: false },
    descentPortal: null,
    alarmWaveSpawned: false,
    cleared: false,
    activated: true,
  };

  const z2: IslandZone = {
    stageIndex: 2,
    theme: 'kiln_bombs',
    shape: 'twin_fortress',
    title: chInfo.zoneTitles[1],
    cx: 48,
    cz: -32,
    radius: 24.0,
    halfW: 23.0,
    halfD: 16.0,
    holeRadius: 0,
    holeHalfW: 6.4,
    holeHalfD: 6.0,
    pool: null,
    lights: [
      { x: 48 - 14.5, z: -32 - 9.5, color: lCols[1], radius: 8.0, intensity: 0.78 },
      { x: 48 + 14.5, z: -32 - 9.5, color: lCols[1], radius: 8.0, intensity: 0.78 },
      { x: 48 + 14.5, z: -32 + 9.5, color: lCols[1], radius: 8.0, intensity: 0.78 },
      { x: 48 - 14.5, z: -32 + 9.5, color: lCols[1], radius: 8.0, intensity: 0.78 },
    ],
    bonsais: [
      { x: 48 + 19.0, z: -32 - 12.2, kind: 'golden_cypress', scale: 1.25, rotationY: 0.7 },
      { x: 48 + 19.0, z: -32 + 12.2, kind: 'aurora_crystal', scale: 1.2, rotationY: 1.8 },
      { x: 48 - 19.0, z: -32 - 12.2, kind: 'golden_cypress', scale: 1.15, rotationY: 2.6 },
    ],
    portal: { stageIndex: 2, x: 48 + 16.5, z: -32 + 1.0, radius: 2.35, active: false, enabled: true },
    descentPortal: null,
    alarmWaveSpawned: false,
    cleared: false,
    activated: false,
  };

  const z3: IslandZone = {
    stageIndex: 3,
    theme: 'cliff_gauntlet',
    shape: 'ring',
    title: chInfo.zoneTitles[2],
    cx: 14,
    cz: -84,
    radius: 26.0,
    halfW: 26.0,
    halfD: 26.0,
    holeRadius: 10.2,
    holeHalfW: 0,
    holeHalfD: 0,
    pool: null,
    lights: [
      { x: 14 - 17.5, z: -84, color: lCols[2], radius: 8.5, intensity: 0.75 },
      { x: 14 + 17.5, z: -84, color: lCols[2], radius: 8.5, intensity: 0.75 },
      { x: 14, z: -84 - 17.5, color: lCols[2], radius: 8.5, intensity: 0.75 },
      { x: 14, z: -84 + 17.5, color: lCols[2], radius: 8.5, intensity: 0.75 },
    ],
    bonsais: [
      { x: 14 - 20.5, z: -84 - 10.5, kind: 'aurora_crystal', scale: 1.3, rotationY: 0.5 },
      { x: 14 + 20.5, z: -84 - 10.5, kind: 'aurora_crystal', scale: 1.3, rotationY: 2.1 },
      { x: 14 - 20.5, z: -84 + 10.5, kind: 'golden_cypress', scale: 1.15, rotationY: 1.2 },
    ],
    portal: { stageIndex: 3, x: 14 - 17.8, z: -84 + 1.0, radius: 2.35, active: false, enabled: true },
    descentPortal: null,
    alarmWaveSpawned: false,
    cleared: false,
    activated: false,
  };

  // Stage 4 Grand Boss Citadel:
  // Left Green Safe-Extract Portal at x=7.8, Right Red Abyss-Descent Portal at x=20.2 (12.4m separation >= 7m!)
  const z4: IslandZone = {
    stageIndex: 4,
    theme: 'boss_sanctum',
    shape: 'citadel',
    title: chInfo.zoneTitles[3],
    cx: 14,
    cz: -156,
    radius: 29.0,
    halfW: 29.0,
    halfD: 29.0,
    holeRadius: 0,
    holeHalfW: 0,
    holeHalfD: 0,
    pool: chapter === 2 ? null : { x: 14 - 17.5, z: -156 - 6.0, halfW: 3.2, halfD: 3.8, rotation: 0 },
    lights: [
      { x: 14 - 15.5, z: -156 - 14.5, color: lCols[3], radius: 9.2, intensity: 0.85 },
      { x: 14 + 15.5, z: -156 - 14.5, color: lCols[3], radius: 9.2, intensity: 0.85 },
      { x: 14 + 15.5, z: -156 + 14.5, color: lCols[3], radius: 9.2, intensity: 0.85 },
      { x: 14 - 15.5, z: -156 + 14.5, color: lCols[3], radius: 9.2, intensity: 0.85 },
    ],
    bonsais: [
      { x: 14 - 22.5, z: -156 - 12.8, kind: 'aurora_crystal', scale: 1.4, rotationY: 0.4 },
      { x: 14 + 22.5, z: -156 - 12.8, kind: 'aurora_crystal', scale: 1.4, rotationY: 2.3 },
      { x: 14 - 22.5, z: -156 + 12.8, kind: 'golden_cypress', scale: 1.3, rotationY: 1.5 },
      { x: 14 + 22.5, z: -156 + 12.8, kind: 'golden_cypress', scale: 1.3, rotationY: 2.8 },
    ],
    portal: { stageIndex: 4, x: 14 - 6.2, z: -156 - 10.5, radius: 2.45, active: false, enabled: true },
    descentPortal: { stageIndex: 4, x: 14 + 6.2, z: -156 - 10.5, radius: 2.45, active: false, enabled: true },
    alarmWaveSpawned: false,
    cleared: false,
    activated: false,
  };

  const makeBridge = (
    id: number,
    fromStage: number,
    toStage: number,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    halfWidth: number,
  ): BridgeSpan => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const angle = Math.atan2(dz, dx);
    return {
      id,
      fromStage,
      toStage,
      x1,
      z1,
      x2,
      z2,
      halfWidth,
      gateX: x1 + dx * 0.24,
      gateZ: z1 + dz * 0.24,
      gateAngle: angle,
    };
  };

  const bridges: BridgeSpan[] = [
    makeBridge(1, 1, 2, 12.0, -11.5, 29.0, -23.5, 2.95),
    makeBridge(2, 2, 3, 38.5, -45.5, 24.5, -62.5, 3.05),
    makeBridge(3, 3, 4, 14.0, -108.0, 14.0, -130.0, 3.4),
  ];

  // Chapter-specific static arena mechanisms
  const glazeFuses: GlazeFuseLink[] = [];
  const windLanes: WindLaneSpec[] = [];
  const mirrorPanels: MirrorPanelSpec[] = [];
  const balancePlates: BalancePlateSpec[] = [];

  if (chapter === 3) {
    windLanes.push(
      { id: 1, stageIndex: 1, cx: 0, cz: -2.2, dirX: 1, dirZ: 0, halfLength: 15.5, halfWidth: 4.2, phaseOffset: 0.0 },
      { id: 2, stageIndex: 2, cx: z2.cx, cz: z2.cz - 10.2, dirX: 1, dirZ: 0, halfLength: 19.5, halfWidth: 3.8, phaseOffset: 0.8 },
      { id: 3, stageIndex: 2, cx: z2.cx, cz: z2.cz + 10.2, dirX: -1, dirZ: 0, halfLength: 19.5, halfWidth: 3.8, phaseOffset: 3.8 },
      { id: 4, stageIndex: 3, cx: z3.cx, cz: z3.cz - 16.5, dirX: -1, dirZ: 0, halfLength: 18.0, halfWidth: 4.0, phaseOffset: 1.2 },
      { id: 5, stageIndex: 3, cx: z3.cx, cz: z3.cz + 16.5, dirX: 1, dirZ: 0, halfLength: 18.0, halfWidth: 4.0, phaseOffset: 4.6 },
      { id: 6, stageIndex: 4, cx: z4.cx, cz: z4.cz - 4.8, dirX: 1, dirZ: 0, halfLength: 23.0, halfWidth: 4.4, phaseOffset: 0.5 },
      { id: 7, stageIndex: 4, cx: z4.cx, cz: z4.cz + 6.4, dirX: -1, dirZ: 0, halfLength: 23.0, halfWidth: 4.4, phaseOffset: 4.2 },
    );
  } else if (chapter === 4) {
    const d45 = Math.SQRT1_2;
    mirrorPanels.push(
      { id: 1, stageIndex: 1, x: -5.2, z: -6.8, normalX: d45, normalZ: d45, halfWidth: 1.8, thickness: 0.36 },
      { id: 2, stageIndex: 1, x: 7.4, z: -5.8, normalX: -d45, normalZ: d45, halfWidth: 1.8, thickness: 0.36 },
      { id: 3, stageIndex: 2, x: z2.cx - 11.5, z: z2.cz - 8.8, normalX: d45, normalZ: d45, halfWidth: 1.9, thickness: 0.36 },
      { id: 4, stageIndex: 2, x: z2.cx + 11.5, z: z2.cz - 8.8, normalX: -d45, normalZ: d45, halfWidth: 1.9, thickness: 0.36 },
      { id: 5, stageIndex: 3, x: z3.cx - 14.8, z: z3.cz - 8.5, normalX: d45, normalZ: d45, halfWidth: 1.9, thickness: 0.36 },
      { id: 6, stageIndex: 3, x: z3.cx + 14.8, z: z3.cz - 8.5, normalX: -d45, normalZ: d45, halfWidth: 1.9, thickness: 0.36 },
      { id: 7, stageIndex: 4, x: z4.cx - 10.6, z: z4.cz - 6.8, normalX: d45, normalZ: d45, halfWidth: 2.1, thickness: 0.38 },
      { id: 8, stageIndex: 4, x: z4.cx + 10.6, z: z4.cz - 6.8, normalX: -d45, normalZ: d45, halfWidth: 2.1, thickness: 0.38 },
      { id: 9, stageIndex: 4, x: z4.cx - 10.6, z: z4.cz + 6.8, normalX: d45, normalZ: -d45, halfWidth: 2.1, thickness: 0.38 },
      { id: 10, stageIndex: 4, x: z4.cx + 10.6, z: z4.cz + 6.8, normalX: -d45, normalZ: -d45, halfWidth: 2.1, thickness: 0.38 },
    );
  } else if (chapter === 5) {
    balancePlates.push(
      { id: 1, pairId: 1, stageIndex: 1, side: 'left', x: -7.6, z: -1.8, radius: 2.45, charge: 0, cooldown: 0 },
      { id: 2, pairId: 1, stageIndex: 1, side: 'right', x: 7.6, z: -1.8, radius: 2.45, charge: 0, cooldown: 0 },
      { id: 3, pairId: 2, stageIndex: 2, side: 'left', x: z2.cx - 13.8, z: z2.cz, radius: 2.55, charge: 0, cooldown: 0 },
      { id: 4, pairId: 2, stageIndex: 2, side: 'right', x: z2.cx + 13.8, z: z2.cz, radius: 2.55, charge: 0, cooldown: 0 },
      { id: 5, pairId: 3, stageIndex: 3, side: 'left', x: z3.cx - 16.2, z: z3.cz, radius: 2.55, charge: 0, cooldown: 0 },
      { id: 6, pairId: 3, stageIndex: 3, side: 'right', x: z3.cx + 16.2, z: z3.cz, radius: 2.55, charge: 0, cooldown: 0 },
      { id: 7, pairId: 4, stageIndex: 4, side: 'left', x: z4.cx - 10.8, z: z4.cz + 1.5, radius: 2.85, charge: 0, cooldown: 0 },
      { id: 8, pairId: 4, stageIndex: 4, side: 'right', x: z4.cx + 10.8, z: z4.cz + 1.5, radius: 2.85, charge: 0, cooldown: 0 },
    );
  }

  const map: ArchipelagoMap = {
    seed,
    depthTier,
    chapter,
    zones: [z1, z2, z3, z4],
    bridges,
    glazeFuses,
    windLanes,
    mirrorPanels,
    balancePlates,
  };

  const props: PropEntity[] = [];
  let nextId = 1001;
  const placed: Array<{ x: number; z: number; r: number }> = [];

  const tryPlaceProp = (
    stageIndex: number,
    kind: PropEntity['kind'],
    x: number,
    z: number,
    rotY?: number,
  ): PropEntity | null => {
    const isPillar = kind === 'pillar';
    const isBrazier = kind === 'brazier';
    const isParapet = kind === 'parapet';
    const radius = isParapet ? 0.84 : isPillar ? 0.86 : isBrazier ? 0.62 : 0.68;

    const sdf = getArchipelagoSDF(map, x, z, 4);
    if (!isParapet && sdf < 1.55) return null;
    if (isParapet && (sdf < 0.25 || sdf > 2.35)) return null;

    const zone = map.zones[stageIndex - 1]!;
    if (zone.pool && isInsidePool(x, z, zone.pool, 1.0)) return null;
    if (zone.portal.enabled && Math.hypot(x - zone.portal.x, z - zone.portal.z) < zone.portal.radius + 1.8) {
      return null;
    }
    if (zone.descentPortal && Math.hypot(x - zone.descentPortal.x, z - zone.descentPortal.z) < zone.descentPortal.radius + 1.8) {
      return null;
    }
    if (stageIndex === 1 && Math.hypot(x - 0, z - 4.5) < 3.2) return null;
    for (const b of bridges) {
      if (Math.hypot(x - b.x1, z - b.z1) < 4.2 || Math.hypot(x - b.x2, z - b.z2) < 4.2) {
        return null;
      }
    }
    if (isNearAny(x, z, zone.bonsais, 2.5)) return null;
    for (let i = 0; i < mirrorPanels.length; i++) {
      const mp = mirrorPanels[i]!;
      if (mp.stageIndex === stageIndex && Math.hypot(x - mp.x, z - mp.z) < mp.halfWidth + radius + 1.1) {
        return null;
      }
    }
    for (let i = 0; i < balancePlates.length; i++) {
      const bp = balancePlates[i]!;
      if (bp.stageIndex === stageIndex && Math.hypot(x - bp.x, z - bp.z) < bp.radius + radius + 0.65) {
        return null;
      }
    }
    for (let i = 0; i < placed.length; i++) {
      const o = placed[i]!;
      if (Math.hypot(x - o.x, z - o.z) < radius + o.r + 0.7) return null;
    }

    placed.push({ x, z, r: radius });
    const ent: PropEntity = {
      id: nextId++,
      stageIndex,
      kind,
      x,
      z,
      radius,
      height: isPillar ? 2.0 : isParapet ? 1.1 : 1.05,
      rotationY: rotY ?? rng.range(-0.5, 0.5),
      hp: isPillar ? 72 : isParapet ? 32 : isBrazier ? 18 : 22,
      maxHp: isPillar ? 72 : isParapet ? 32 : isBrazier ? 18 : 22,
      alive: true,
      hitFlash: 0,
      hitDirX: 0,
      hitDirZ: 1,
      damageStage: 0,
    };
    props.push(ent);
    return ent;
  };

  // --- Island 1 (Outpost Octagon, R=19m) ---
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    if (angleDiff(a, 0.32) < 0.45 || angleDiff(a, -0.78) < 0.44 || angleDiff(a, 2.4) < 0.35) continue;
    const r = octagonRadiusAt(z1.radius, a) - 0.9;
    tryPlaceProp(1, 'parapet', z1.cx + Math.cos(a) * r, z1.cz + Math.sin(a) * r, -a + Math.PI * 0.5);
  }
  tryPlaceProp(1, 'brazier', 10.5, 3.0);
  tryPlaceProp(1, 'jar', 9.0, 4.4);
  tryPlaceProp(1, 'pillar', -4.5, -4.8);
  tryPlaceProp(1, 'pillar', 6.2, -3.5);
  tryPlaceProp(1, 'pillar', 2.4, 7.6);
  tryPlaceProp(1, 'pillar', -5.5, 6.2);
  tryPlaceProp(1, 'brazier', -3.2, 6.0);
  tryPlaceProp(1, 'brazier', 1.2, -9.0);
  if (chapter === 2) {
    // Extra paired braziers on Island 1 so Glaze Fuses sparkle right from the first courtyard!
    tryPlaceProp(1, 'brazier', -6.8, -1.2);
    tryPlaceProp(1, 'brazier', 6.8, -1.2);
    tryPlaceProp(1, 'brazier', 2.2, 1.5);
  }
  for (let i = 0; i < 7; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(5.5, 13.5);
    tryPlaceProp(1, 'jar', z1.cx + Math.cos(a) * r, z1.cz + Math.sin(a) * r);
  }

  // --- Island 2 (Twin-Courtyard Kiln Fortress, 46m × 32m) ---
  const kilnFixed: Array<[PropEntity['kind'], number, number]> = [
    ['pillar', z2.cx - 12.0, z2.cz - 4.2],
    ['pillar', z2.cx - 12.0, z2.cz + 4.2],
    ['pillar', z2.cx + 12.0, z2.cz - 4.2],
    ['pillar', z2.cx + 12.0, z2.cz + 4.2],
    ['brazier', z2.cx - 9.5, z2.cz],
    ['brazier', z2.cx + 9.5, z2.cz],
    ['brazier', z2.cx, z2.cz - 10.8],
    ['brazier', z2.cx, z2.cz + 10.8],
    ['brazier', z2.cx - 15.8, z2.cz - 7.0],
    ['brazier', z2.cx + 15.8, z2.cz + 7.0],
    ['brazier', z2.cx + 15.8, z2.cz - 7.0],
  ];
  for (const [k, x, z] of kilnFixed) tryPlaceProp(2, k, x, z);
  if (chapter === 2) {
    tryPlaceProp(2, 'brazier', z2.cx - 15.8, z2.cz + 7.0);
    tryPlaceProp(2, 'brazier', z2.cx - 7.5, z2.cz - 10.8);
    tryPlaceProp(2, 'brazier', z2.cx + 7.5, z2.cz + 10.8);
  }
  for (let i = 0; i < 10; i++) {
    tryPlaceProp(2, 'jar', z2.cx + rng.range(-18.5, 18.5), z2.cz + rng.range(-12.0, 12.0));
  }

  // --- Island 3 (Hollow Donut Ring, R=26m, hole=10.2m) ---
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.22;
    const r = 18.0;
    tryPlaceProp(3, i % 2 === 0 ? 'pillar' : 'brazier', z3.cx + Math.cos(a) * r, z3.cz + Math.sin(a) * r);
  }
  if (chapter === 2) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.54;
      tryPlaceProp(3, 'brazier', z3.cx + Math.cos(a) * 14.5, z3.cz + Math.sin(a) * 14.5);
    }
  }
  for (let i = 0; i < 8; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(13.5, 22.0);
    tryPlaceProp(3, i < 3 ? 'brazier' : 'jar', z3.cx + Math.cos(a) * r, z3.cz + Math.sin(a) * r);
  }

  // --- Island 4 (Grand Boss Citadel, R=29m) ---
  if (chapter === 1) {
    // Chapter 1 Bronze Colossus Arena: tactical breakable parapets around rim & inner shield-charge lanes!
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      if (angleDiff(a, Math.PI * 0.5) < 0.35 || angleDiff(a, -Math.PI * 0.5) < 0.45) continue;
      const r = octagonRadiusAt(z4.radius, a) - 0.95;
      tryPlaceProp(4, 'parapet', z4.cx + Math.cos(a) * r, z4.cz + Math.sin(a) * r, -a + Math.PI * 0.5);
    }
  }

  if (chapter === 2) {
    // Chapter 2 Glaze Toad Arena: twin furnace chains of braziers flanking the Toad's inhale cone!
    const toadBraziers: Array<[number, number]> = [
      [z4.cx - 8.5, z4.cz - 4.0],
      [z4.cx - 9.2, z4.cz + 4.2],
      [z4.cx - 4.5, z4.cz + 9.8],
      [z4.cx + 4.5, z4.cz + 9.8],
      [z4.cx + 9.2, z4.cz + 4.2],
      [z4.cx + 8.5, z4.cz - 4.0],
    ];
    for (let i = 0; i < toadBraziers.length; i++) {
      tryPlaceProp(4, 'brazier', toadBraziers[i]![0], toadBraziers[i]![1]);
    }
  }

  if (chapter === 5) {
    // Flanking kiln braziers beside each Balance Plate so tipping the scale triggers fiery eruptions!
    tryPlaceProp(4, 'brazier', z4.cx - 10.8, z4.cz - 3.2);
    tryPlaceProp(4, 'brazier', z4.cx + 10.8, z4.cz - 3.2);
    tryPlaceProp(4, 'brazier', z4.cx - 10.8, z4.cz + 6.2);
    tryPlaceProp(4, 'brazier', z4.cx + 10.8, z4.cz + 6.2);
  }

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const pr = 15.2;
    tryPlaceProp(4, 'pillar', z4.cx + Math.cos(a) * pr, z4.cz + Math.sin(a) * pr);
    const br = 20.2;
    tryPlaceProp(4, 'brazier', z4.cx + Math.cos(a + 0.26) * br, z4.cz + Math.sin(a + 0.26) * br);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    if (angleDiff(a, Math.PI * 0.5) < 0.35 || angleDiff(a, -Math.PI * 0.5) < 0.42) continue;
    const r = 22.8;
    tryPlaceProp(4, 'jar', z4.cx + Math.cos(a) * r, z4.cz + Math.sin(a) * r);
  }

  // Explosive braziers along bridge midpoints
  for (const b of bridges) {
    const mx = (b.x1 + b.x2) * 0.5;
    const mz = (b.z1 + b.z2) * 0.5;
    const dx = b.x2 - b.x1;
    const dz = b.z2 - b.z1;
    const len = Math.hypot(dx, dz) || 1;
    const px = -dz / len;
    const pz = dx / len;
    tryPlaceProp(b.fromStage, 'brazier', mx + px * (b.halfWidth - 1.0), mz + pz * (b.halfWidth - 1.0));
  }

  // Chapter 2 ("熔釉双炉"): build glowing Glaze Fuse channels linking neighboring braziers on each island!
  if (chapter === 2) {
    let nextFuseId = 1;
    for (let st = 1; st <= 4; st++) {
      const zone = map.zones[st - 1]!;
      const stageBraziers = props.filter(
        (pr) => pr.stageIndex === st && pr.kind === 'brazier' && getZoneSDF(zone, pr.x, pr.z) > 1.0,
      );
      const degree = new Map<number, number>();
      const candidates: Array<{ a: PropEntity; b: PropEntity; dist: number }> = [];
      for (let i = 0; i < stageBraziers.length; i++) {
        for (let j = i + 1; j < stageBraziers.length; j++) {
          const a = stageBraziers[i]!;
          const b = stageBraziers[j]!;
          const dist = Math.hypot(b.x - a.x, b.z - a.z);
          if (dist < 4.0 || dist > 16.5) continue;
          const mx = (a.x + b.x) * 0.5;
          const mz = (a.z + b.z) * 0.5;
          if (getZoneSDF(zone, mx, mz) < 1.1) continue;
          candidates.push({ a, b, dist });
        }
      }
      candidates.sort((u, v) => u.dist - v.dist);
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i]!;
        const da = degree.get(c.a.id) ?? 0;
        const db = degree.get(c.b.id) ?? 0;
        if (da >= 2 || db >= 2) continue;
        degree.set(c.a.id, da + 1);
        degree.set(c.b.id, db + 1);
        glazeFuses.push({
          id: nextFuseId++,
          stageIndex: st,
          propIdA: c.a.id,
          propIdB: c.b.id,
          x1: c.a.x,
          z1: c.a.z,
          x2: c.b.x,
          z2: c.b.z,
        });
      }
    }
  }

  return { map, props };
}

export function octagonRadiusAt(baseR: number, angle: number): number {
  const oct =
    Math.cos(Math.PI / 8) /
    Math.cos((((angle + Math.PI / 8) % (Math.PI / 4)) + Math.PI / 4) % (Math.PI / 4) - Math.PI / 8);
  return baseR * (0.93 + (oct - 1) * 0.68);
}

export function getZoneSDF(zone: IslandZone, x: number, z: number): number {
  const dx = x - zone.cx;
  const dz = z - zone.cz;

  if (zone.shape === 'twin_fortress') {
    const ox = zone.halfW - Math.abs(dx);
    const oz = zone.halfD - Math.abs(dz);
    const outerSdf = Math.min(ox, oz);
    if (zone.holeHalfW > 0 && zone.holeHalfD > 0) {
      const hx = Math.abs(dx) - zone.holeHalfW;
      const hz = Math.abs(dz) - zone.holeHalfD;
      const holeSdf = Math.max(hx, hz);
      return Math.min(outerSdf, holeSdf);
    }
    return outerSdf;
  }

  const dist = Math.hypot(dx, dz);
  const angle = Math.atan2(dz, dx);

  if (zone.shape === 'ring') {
    const outerSdf = zone.radius - dist;
    const innerSdf = dist - zone.holeRadius;
    return Math.min(outerSdf, innerSdf);
  }

  const edgeR = octagonRadiusAt(zone.radius, angle);
  return edgeR - dist;
}

export function getBridgeSDF(bridge: BridgeSpan, x: number, z: number, unlockedStage: number): number {
  const dx = bridge.x2 - bridge.x1;
  const dz = bridge.z2 - bridge.z1;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  const px = -uz;
  const pz = ux;

  const rx = x - bridge.x1;
  const rz = z - bridge.z1;
  const along = rx * ux + rz * uz;
  const across = rx * px + rz * pz;

  const maxAlong = unlockedStage >= bridge.toStage ? len + 3.4 : len * 0.22;
  const dAlong = Math.min(along + 3.4, maxAlong - along);
  const endProximity = Math.max(0, 1 - Math.min(Math.max(0, along), Math.max(0, len - along)) / 3.2);
  const effectiveHalfW = bridge.halfWidth + endProximity * 0.75;
  const dAcross = effectiveHalfW - Math.abs(across);
  return Math.min(dAlong, dAcross);
}

export function getArchipelagoSDF(
  map: ArchipelagoMap,
  x: number,
  z: number,
  unlockedStage: number,
): number {
  let best = -9999;
  for (let i = 0; i < map.zones.length; i++) {
    const zone = map.zones[i]!;
    if (zone.stageIndex > unlockedStage) continue;
    const d = getZoneSDF(zone, x, z);
    if (d > best) best = d;
  }
  for (let i = 0; i < map.bridges.length; i++) {
    const bridge = map.bridges[i]!;
    if (bridge.fromStage > unlockedStage) continue;
    const d = getBridgeSDF(bridge, x, z, unlockedStage);
    if (d > best) best = d;
  }
  return best;
}

export function getArchipelagoInwardNormal(
  map: ArchipelagoMap,
  x: number,
  z: number,
  unlockedStage: number,
): { nx: number; nz: number } {
  const eps = 0.14;
  const gx =
    getArchipelagoSDF(map, x + eps, z, unlockedStage) -
    getArchipelagoSDF(map, x - eps, z, unlockedStage);
  const gz =
    getArchipelagoSDF(map, x, z + eps, unlockedStage) -
    getArchipelagoSDF(map, x, z - eps, unlockedStage);
  const len = Math.hypot(gx, gz);
  if (len < 0.0001) return { nx: 0, nz: 1 };
  return { nx: gx / len, nz: gz / len };
}

export function getZoneIndexAt(map: ArchipelagoMap, x: number, z: number): number {
  for (let i = 0; i < map.zones.length; i++) {
    const zone = map.zones[i]!;
    if (getZoneSDF(zone, x, z) > 0.2) return zone.stageIndex;
  }
  return 0;
}

export function isInsidePool(x: number, z: number, pool: MirrorPoolSpec, margin = 0): boolean {
  const dx = x - pool.x;
  const dz = z - pool.z;
  const c = Math.cos(-pool.rotation);
  const s = Math.sin(-pool.rotation);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.abs(lx) <= pool.halfW + margin && Math.abs(lz) <= pool.halfD + margin;
}

function isNearAny(
  x: number,
  z: number,
  list: ReadonlyArray<{ x: number; z: number }>,
  minDist: number,
): boolean {
  const sq = minDist * minDist;
  for (let i = 0; i < list.length; i++) {
    const dx = x - list[i]!.x;
    const dz = z - list[i]!.z;
    if (dx * dx + dz * dz < sq) return true;
  }
  return false;
}

function angleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}
