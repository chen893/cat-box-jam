import { SeededRng } from './prng.ts';
import type {
  ArchipelagoMap,
  BridgeSpan,
  IslandZone,
  MirrorPoolSpec,
  PropEntity,
} from './types.ts';

/**
 * Generates ONE spacious, continuous 4-Island + 3-Walkable-Bridge 3D Floating Archipelago
 * sized generously (~1.45x larger) for close-up mobile action camera framing!
 *  1. Outpost Octagon (R=19m at 0, 0)
 *     --[Narrow Stone Bridge 1, 20m]-->
 *  2. Twin-Courtyard Kiln Fortress (46m × 32m rect at 48, -32 with central abyss chasm!)
 *     --[Winding Causeway Bridge 2, 24m]-->
 *  3. Hollow Ring Island (R=26m at 14, -84 with giant R=10.2m central abyss pit!)
 *     --[Grand Boss Ascent Bridge 3, 24m]-->
 *  4. Grand Boss Citadel (R=29m at 14, -156)
 */
export function generateArchipelago(
  seed: number,
  depthTier = 1,
): { map: ArchipelagoMap; props: PropEntity[] } {
  const rng = new SeededRng(seed + depthTier * 104729);

  const z1: IslandZone = {
    stageIndex: 1,
    theme: 'outpost',
    shape: 'octagon',
    title: '启明前哨',
    cx: 0,
    cz: 0,
    radius: 19.0,
    halfW: 19.0,
    halfD: 19.0,
    holeRadius: 0,
    holeHalfW: 0,
    holeHalfD: 0,
    pool: { x: -8.2, z: -2.2, halfW: 3.1, halfD: 3.8, rotation: 0 },
    lights: [
      { x: -5.4, z: -7.5, color: 0xf5b952, radius: 7.5, intensity: 0.72 },
      { x: 6.6, z: -6.2, color: 0xf5b952, radius: 7.5, intensity: 0.72 },
      { x: 6.6, z: 7.2, color: 0xf5b952, radius: 7.0, intensity: 0.65 },
      { x: -5.6, z: 7.4, color: 0xf5b952, radius: 7.0, intensity: 0.65 },
    ],
    bonsais: [
      { x: -13.6, z: -8.6, kind: 'golden_cypress', scale: 1.2, rotationY: 0.4 },
      { x: -3.2, z: -14.2, kind: 'aurora_crystal', scale: 1.15, rotationY: 1.1 },
      { x: -13.0, z: 8.2, kind: 'aurora_crystal', scale: 1.1, rotationY: 2.5 },
      { x: 9.5, z: 12.2, kind: 'golden_cypress', scale: 1.1, rotationY: 0.3 },
    ],
    portal: { stageIndex: 1, x: -10.8, z: 4.8, radius: 2.35, active: false },
    cleared: false,
    activated: true,
  };

  const z2: IslandZone = {
    stageIndex: 2,
    theme: 'kiln_bombs',
    shape: 'twin_fortress',
    title: '熔釉双桥堡',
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
      { x: 48 - 14.5, z: -32 - 9.5, color: 0xff7b42, radius: 8.0, intensity: 0.78 },
      { x: 48 + 14.5, z: -32 - 9.5, color: 0xff7b42, radius: 8.0, intensity: 0.78 },
      { x: 48 + 14.5, z: -32 + 9.5, color: 0xff7b42, radius: 8.0, intensity: 0.78 },
      { x: 48 - 14.5, z: -32 + 9.5, color: 0xff7b42, radius: 8.0, intensity: 0.78 },
    ],
    bonsais: [
      { x: 48 + 19.0, z: -32 - 12.2, kind: 'golden_cypress', scale: 1.25, rotationY: 0.7 },
      { x: 48 + 19.0, z: -32 + 12.2, kind: 'aurora_crystal', scale: 1.2, rotationY: 1.8 },
      { x: 48 - 19.0, z: -32 - 12.2, kind: 'golden_cypress', scale: 1.15, rotationY: 2.6 },
    ],
    portal: { stageIndex: 2, x: 48 + 16.5, z: -32 + 1.0, radius: 2.35, active: false },
    cleared: false,
    activated: false,
  };

  const z3: IslandZone = {
    stageIndex: 3,
    theme: 'cliff_gauntlet',
    shape: 'ring',
    title: '裂隙星环',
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
      { x: 14 - 17.5, z: -84, color: 0x4df0e6, radius: 8.5, intensity: 0.75 },
      { x: 14 + 17.5, z: -84, color: 0x4df0e6, radius: 8.5, intensity: 0.75 },
      { x: 14, z: -84 - 17.5, color: 0x4df0e6, radius: 8.5, intensity: 0.75 },
      { x: 14, z: -84 + 17.5, color: 0x4df0e6, radius: 8.5, intensity: 0.75 },
    ],
    bonsais: [
      { x: 14 - 20.5, z: -84 - 10.5, kind: 'aurora_crystal', scale: 1.3, rotationY: 0.5 },
      { x: 14 + 20.5, z: -84 - 10.5, kind: 'aurora_crystal', scale: 1.3, rotationY: 2.1 },
      { x: 14 - 20.5, z: -84 + 10.5, kind: 'golden_cypress', scale: 1.15, rotationY: 1.2 },
    ],
    portal: { stageIndex: 3, x: 14 - 17.8, z: -84 + 1.0, radius: 2.35, active: false },
    cleared: false,
    activated: false,
  };

  const z4: IslandZone = {
    stageIndex: 4,
    theme: 'boss_sanctum',
    shape: 'citadel',
    title: '赤铜巨坛',
    cx: 14,
    cz: -156,
    radius: 29.0,
    halfW: 29.0,
    halfD: 29.0,
    holeRadius: 0,
    holeHalfW: 0,
    holeHalfD: 0,
    pool: { x: 14 - 16.8, z: -156 - 7.5, halfW: 3.4, halfD: 4.0, rotation: 0 },
    lights: [
      { x: 14 - 15.5, z: -156 - 14.5, color: 0xff5a6e, radius: 9.2, intensity: 0.85 },
      { x: 14 + 15.5, z: -156 - 14.5, color: 0xff5a6e, radius: 9.2, intensity: 0.85 },
      { x: 14 + 15.5, z: -156 + 14.5, color: 0xff5a6e, radius: 9.2, intensity: 0.85 },
      { x: 14 - 15.5, z: -156 + 14.5, color: 0xff5a6e, radius: 9.2, intensity: 0.85 },
    ],
    bonsais: [
      { x: 14 - 22.5, z: -156 - 12.8, kind: 'aurora_crystal', scale: 1.4, rotationY: 0.4 },
      { x: 14 + 22.5, z: -156 - 12.8, kind: 'aurora_crystal', scale: 1.4, rotationY: 2.3 },
      { x: 14 - 22.5, z: -156 + 12.8, kind: 'golden_cypress', scale: 1.3, rotationY: 1.5 },
      { x: 14 + 22.5, z: -156 + 12.8, kind: 'golden_cypress', scale: 1.3, rotationY: 2.8 },
    ],
    portal: { stageIndex: 4, x: 14, z: -156 - 19.5, radius: 2.65, active: false },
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
    // Bridge 1: Island 1 NE rim -> Island 2 SW corner (generous width for crisp movement)
    makeBridge(1, 1, 2, 12.0, -11.5, 29.0, -23.5, 2.95),
    // Bridge 2: Island 2 NW edge -> Island 3 SE rim
    makeBridge(2, 2, 3, 38.5, -45.5, 24.5, -62.5, 3.05),
    // Bridge 3: Island 3 North rim -> Island 4 South grand entrance
    makeBridge(3, 3, 4, 14.0, -108.0, 14.0, -130.0, 3.4),
  ];

  const map: ArchipelagoMap = {
    seed,
    depthTier,
    zones: [z1, z2, z3, z4],
    bridges,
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
    isEdgeGuard = false,
  ): boolean => {
    const isPillar = kind === 'pillar';
    const isBrazier = kind === 'brazier';
    const isParapet = kind === 'parapet';
    const radius = isParapet ? 0.84 : isPillar ? 0.86 : isBrazier ? 0.62 : 0.68;

    const sdf = getArchipelagoSDF(map, x, z, 4);
    if (!isParapet && sdf < 1.55) return false;
    if (isParapet && (sdf < 0.25 || sdf > 2.1)) return false;

    const zone = map.zones[stageIndex - 1]!;
    if (zone.pool && isInsidePool(x, z, zone.pool, 1.0)) return false;
    if (Math.hypot(x - zone.portal.x, z - zone.portal.z) < zone.portal.radius + 1.8) return false;
    if (stageIndex === 1 && Math.hypot(x - 0, z - 4.5) < 3.2) return false;
    for (const b of bridges) {
      if (Math.hypot(x - b.x1, z - b.z1) < 4.2 || Math.hypot(x - b.x2, z - b.z2) < 4.2) {
        return false;
      }
    }
    if (isNearAny(x, z, zone.bonsais, 2.5)) return false;
    for (let i = 0; i < placed.length; i++) {
      const o = placed[i]!;
      if (Math.hypot(x - o.x, z - o.z) < radius + o.r + 0.7) return false;
    }

    placed.push({ x, z, r: radius });
    props.push({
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
      isEdgeGuard,
    });
    return true;
  };

  // --- Island 1 (Outpost Octagon, R=19m) ---
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    if (angleDiff(a, 0.32) < 0.45 || angleDiff(a, -0.78) < 0.44 || angleDiff(a, 2.4) < 0.35) continue;
    const r = octagonRadiusAt(z1.radius, a) - 0.9;
    tryPlaceProp(1, 'parapet', z1.cx + Math.cos(a) * r, z1.cz + Math.sin(a) * r, -a + Math.PI * 0.5, true);
  }
  tryPlaceProp(1, 'brazier', 10.5, 3.0);
  tryPlaceProp(1, 'jar', 9.0, 4.4);
  tryPlaceProp(1, 'pillar', -4.5, -4.8);
  tryPlaceProp(1, 'pillar', 6.2, -3.5);
  tryPlaceProp(1, 'pillar', 2.4, 7.6);
  tryPlaceProp(1, 'pillar', -5.5, 6.2);
  tryPlaceProp(1, 'brazier', -3.2, 6.0);
  tryPlaceProp(1, 'brazier', 1.2, -9.0);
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
  for (let i = 0; i < 10; i++) {
    tryPlaceProp(2, 'jar', z2.cx + rng.range(-18.5, 18.5), z2.cz + rng.range(-12.0, 12.0));
  }

  // --- Island 3 (Hollow Donut Ring, R=26m, hole=10.2m) ---
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.22;
    const r = 18.0;
    tryPlaceProp(3, i % 2 === 0 ? 'pillar' : 'brazier', z3.cx + Math.cos(a) * r, z3.cz + Math.sin(a) * r);
  }
  for (let i = 0; i < 8; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(13.5, 22.0);
    tryPlaceProp(3, i < 3 ? 'brazier' : 'jar', z3.cx + Math.cos(a) * r, z3.cz + Math.sin(a) * r);
  }

  // --- Island 4 (Grand Boss Citadel, R=29m) ---
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const pr = 14.5;
    tryPlaceProp(4, 'pillar', z4.cx + Math.cos(a) * pr, z4.cz + Math.sin(a) * pr);
    const br = 19.5;
    tryPlaceProp(4, 'brazier', z4.cx + Math.cos(a + 0.26) * br, z4.cz + Math.sin(a + 0.26) * br);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    if (angleDiff(a, Math.PI * 0.5) < 0.35) continue;
    const r = 22.5;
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
  // Subtle funnel flare at bridge mouths so diagonal walking onto/off bridges never snags!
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
