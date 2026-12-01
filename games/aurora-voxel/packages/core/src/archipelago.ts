import { clampChapterId, getChapterInfo } from './chapters.ts';
import { SeededRng } from './prng.ts';
import type {
  ArchipelagoMap,
  BalancePlateSpec,
  BridgeRouteKind,
  BridgeSpan,
  ChapterId,
  GlazeFuseLink,
  IslandNodeId,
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
 * Generates a planar zero-crossing Diamond Branch-and-Merge 3D Floating Archipelago
 * plus outer-flank Side-Vault leaf platforms, tailored deterministically to `chapter` (1..5) and `depthTier`:
 *  - Node 1 (0,0) -> Left Armory `2W` (-30,-58) / Right Treasure `2T` (+30,-58)
 *  - Outer Flank Side Vaults: `SV_L` (-63,-58) off `2W`, `SV_R` (+63,-58) off `2T` (25s seal pillar -> rising bridge)
 *  - Tier 2 -> Tier 3: `3W` (-48,-120), `3M` (0,-120), `3T` (+48,-120)
 *  - Tier 3 -> Tier 4 Grand Boss Citadel `4B` (0,-184) with separated Green & Red portals (12.4m apart >= 7m)
 *
 * Note: `zones[0..3]` preserve `[Stage 1, Stage 2, Stage 3, Stage 4]` representative order while `zoneId` indexes `zones`.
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

  // Zone 0: Ordinal 1 Outpost (0, 0)
  const z1: IslandZone = {
    zoneId: 0,
    nodeId: '1',
    stageIndex: 1,
    routeKind: 'start',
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
    pool: chapter === 2 ? null : { x: -8.4, z: 0.8, halfW: 2.9, halfD: 3.4, rotation: 0 },
    lights: [
      { x: -6.2, z: -7.6, color: lCols[0], radius: 7.5, intensity: 0.72 },
      { x: 6.2, z: -7.6, color: lCols[0], radius: 7.5, intensity: 0.72 },
      { x: 6.6, z: 7.2, color: lCols[0], radius: 7.0, intensity: 0.65 },
      { x: -5.6, z: 7.4, color: lCols[0], radius: 7.0, intensity: 0.65 },
    ],
    bonsais: [
      { x: -14.2, z: -6.2, kind: chapter >= 3 ? 'aurora_crystal' : 'golden_cypress', scale: 1.2, rotationY: 0.4 },
      { x: 14.2, z: -6.2, kind: 'aurora_crystal', scale: 1.15, rotationY: 1.1 },
      { x: -13.0, z: 8.2, kind: 'aurora_crystal', scale: 1.1, rotationY: 2.5 },
      { x: 9.5, z: 12.2, kind: chapter === 4 ? 'aurora_crystal' : 'golden_cypress', scale: 1.1, rotationY: 0.3 },
    ],
    portal: { stageIndex: 1, zoneId: 0, x: -10.8, z: 4.8, radius: 2.35, active: false, enabled: false },
    descentPortal: null,
    alarmWaveSpawned: false,
    cleared: false,
    activated: true,
  };

  // Zone 1: Ordinal 2 Left Armory Fortress (-28, -51)
  const z2W: IslandZone = {
    zoneId: 1,
    nodeId: '2W',
    stageIndex: 2,
    routeKind: 'weapon',
    resolvedRouteKind: 'weapon',
    sideBridgeId: 10,
    sideVaultState: 'idle',
    sideVaultTimer: 25.0,
    theme: 'kiln_bombs',
    shape: 'twin_fortress',
    title: `${chInfo.zoneTitles[1]}·军械垒`,
    cx: -28,
    cz: -51,
    radius: 21.0,
    halfW: 19.0,
    halfD: 15.5,
    holeRadius: 0,
    holeHalfW: 5.2,
    holeHalfD: 4.8,
    pool: null,
    lights: [
      { x: -28 - 12.2, z: -51 - 9.0, color: 0x4df0e6, radius: 8.0, intensity: 0.76 },
      { x: -28 + 12.2, z: -51 - 9.0, color: lCols[1], radius: 8.0, intensity: 0.76 },
      { x: -28 + 12.2, z: -51 + 9.0, color: lCols[1], radius: 8.0, intensity: 0.76 },
      { x: -28 - 12.2, z: -51 + 9.0, color: 0x4df0e6, radius: 8.0, intensity: 0.76 },
    ],
    bonsais: [
      { x: -28 + 15.6, z: -51 - 11.8, kind: 'aurora_crystal', scale: 1.22, rotationY: 0.7 },
      { x: -28 + 15.6, z: -51 + 11.8, kind: 'aurora_crystal', scale: 1.18, rotationY: 1.8 },
      { x: -28 - 15.6, z: -51 + 11.8, kind: 'golden_cypress', scale: 1.15, rotationY: 2.6 },
    ],
    portal: { stageIndex: 2, zoneId: 1, x: -28 + 12.8, z: -51 + 9.2, radius: 2.35, active: false, enabled: true },
    descentPortal: null,
    alarmWaveSpawned: false,
    cleared: false,
    activated: false,
  };

  // Zone 2: Ordinal 3 Center Convergence Ring (0, -114)
  const z3M: IslandZone = {
    zoneId: 2,
    nodeId: '3M',
    stageIndex: 3,
    routeKind: 'mixed',
    theme: 'cliff_gauntlet',
    shape: 'ring',
    title: chInfo.zoneTitles[2],
    cx: 0,
    cz: -114,
    radius: 21.5,
    halfW: 21.5,
    halfD: 21.5,
    holeRadius: 7.8,
    holeHalfW: 0,
    holeHalfD: 0,
    pool: null,
    lights: [
      { x: -14.5, z: -114, color: lCols[2], radius: 8.2, intensity: 0.75 },
      { x: 14.5, z: -114, color: lCols[2], radius: 8.2, intensity: 0.75 },
      { x: 0, z: -114 - 14.5, color: lCols[2], radius: 8.2, intensity: 0.75 },
      { x: 0, z: -114 + 14.5, color: lCols[2], radius: 8.2, intensity: 0.75 },
    ],
    bonsais: [
      { x: -16.8, z: -114 - 8.5, kind: 'aurora_crystal', scale: 1.25, rotationY: 0.5 },
      { x: 16.8, z: -114 - 8.5, kind: 'aurora_crystal', scale: 1.25, rotationY: 2.1 },
      { x: 16.8, z: -114 + 8.5, kind: 'golden_cypress', scale: 1.15, rotationY: 1.2 },
    ],
    portal: { stageIndex: 3, zoneId: 2, x: -14.5, z: -114 + 1.0, radius: 2.35, active: false, enabled: true },
    descentPortal: null,
    alarmWaveSpawned: false,
    cleared: false,
    activated: false,
  };

  // Zone 3: Ordinal 4 Grand Boss Citadel (0, -178)
  const z4: IslandZone = {
    zoneId: 3,
    nodeId: '4B',
    stageIndex: 4,
    routeKind: 'boss',
    theme: 'boss_sanctum',
    shape: 'citadel',
    title: chInfo.zoneTitles[3],
    cx: 0,
    cz: -178,
    radius: 29.0,
    halfW: 29.0,
    halfD: 29.0,
    holeRadius: 0,
    holeHalfW: 0,
    holeHalfD: 0,
    pool: chapter === 2 ? null : { x: -17.5, z: -178 - 6.0, halfW: 3.2, halfD: 3.8, rotation: 0 },
    lights: [
      { x: -15.5, z: -178 - 14.5, color: lCols[3], radius: 9.2, intensity: 0.85 },
      { x: 15.5, z: -178 - 14.5, color: lCols[3], radius: 9.2, intensity: 0.85 },
      { x: 15.5, z: -178 + 14.5, color: lCols[3], radius: 9.2, intensity: 0.85 },
      { x: -15.5, z: -178 + 14.5, color: lCols[3], radius: 9.2, intensity: 0.85 },
    ],
    bonsais: [
      { x: -22.5, z: -178 - 12.8, kind: 'aurora_crystal', scale: 1.4, rotationY: 0.4 },
      { x: 22.5, z: -178 - 12.8, kind: 'aurora_crystal', scale: 1.4, rotationY: 2.3 },
      { x: -22.5, z: -178 + 12.8, kind: 'golden_cypress', scale: 1.3, rotationY: 1.5 },
      { x: 22.5, z: -178 + 12.8, kind: 'golden_cypress', scale: 1.3, rotationY: 2.8 },
    ],
    portal: { stageIndex: 4, zoneId: 3, x: -6.2, z: -178 - 10.5, radius: 2.45, active: false, enabled: true },
    descentPortal: { stageIndex: 4, zoneId: 3, x: 6.2, z: -178 - 10.5, radius: 2.45, active: false, enabled: true },
    alarmWaveSpawned: false,
    cleared: false,
    activated: false,
  };

  // Zone 4: Ordinal 2 Right Treasure Kiln Courtyard (+28, -51)
  const z2T: IslandZone = {
    zoneId: 4,
    nodeId: '2T',
    stageIndex: 2,
    routeKind: 'treasure',
    resolvedRouteKind: 'treasure',
    sideBridgeId: 11,
    sideVaultState: 'idle',
    sideVaultTimer: 25.0,
    theme: 'kiln_bombs',
    shape: 'twin_fortress',
    title: `${chInfo.zoneTitles[1]}·秘窖庭`,
    cx: 28,
    cz: -51,
    radius: 21.0,
    halfW: 19.0,
    halfD: 15.5,
    holeRadius: 0,
    holeHalfW: 5.2,
    holeHalfD: 4.8,
    pool: null,
    lights: [
      { x: 28 - 12.2, z: -51 - 9.0, color: 0xffb84d, radius: 8.2, intensity: 0.82 },
      { x: 28 + 12.2, z: -51 - 9.0, color: 0xffb84d, radius: 8.2, intensity: 0.82 },
      { x: 28 + 12.2, z: -51 + 9.0, color: lCols[1], radius: 8.0, intensity: 0.78 },
      { x: 28 - 12.2, z: -51 + 9.0, color: lCols[1], radius: 8.0, intensity: 0.78 },
    ],
    bonsais: [
      { x: 28 - 15.6, z: -51 - 11.8, kind: 'golden_cypress', scale: 1.25, rotationY: 0.9 },
      { x: 28 - 15.6, z: -51 + 11.8, kind: 'golden_cypress', scale: 1.2, rotationY: 2.1 },
      { x: 28 + 15.6, z: -51 + 11.8, kind: 'aurora_crystal', scale: 1.18, rotationY: 1.5 },
    ],
    portal: { stageIndex: 2, zoneId: 4, x: 28 - 12.8, z: -51 + 9.2, radius: 2.35, active: false, enabled: true },
    descentPortal: null,
    alarmWaveSpawned: false,
    cleared: false,
    activated: false,
  };

  // Zone 5: Ordinal 3 Left Armory Bastion Ring (-48, -114)
  const z3W: IslandZone = {
    zoneId: 5,
    nodeId: '3W',
    stageIndex: 3,
    routeKind: 'weapon',
    resolvedRouteKind: 'weapon',
    theme: 'cliff_gauntlet',
    shape: 'ring',
    title: `${chInfo.zoneTitles[2]}·军械环`,
    cx: -48,
    cz: -114,
    radius: 20.5,
    halfW: 20.5,
    halfD: 20.5,
    holeRadius: 7.5,
    holeHalfW: 0,
    holeHalfD: 0,
    pool: null,
    lights: [
      { x: -48 - 13.8, z: -114, color: 0x4df0e6, radius: 8.0, intensity: 0.75 },
      { x: -48 + 13.8, z: -114, color: lCols[2], radius: 8.0, intensity: 0.75 },
      { x: -48, z: -114 - 13.8, color: 0x4df0e6, radius: 8.0, intensity: 0.75 },
      { x: -48, z: -114 + 13.8, color: lCols[2], radius: 8.0, intensity: 0.75 },
    ],
    bonsais: [
      { x: -48 - 15.8, z: -114 - 8.2, kind: 'aurora_crystal', scale: 1.22, rotationY: 0.6 },
      { x: -48 + 15.8, z: -114 - 8.2, kind: 'aurora_crystal', scale: 1.22, rotationY: 2.2 },
    ],
    portal: { stageIndex: 3, zoneId: 5, x: -48 - 13.8, z: -114 + 1.0, radius: 2.35, active: false, enabled: true },
    descentPortal: null,
    alarmWaveSpawned: false,
    cleared: false,
    activated: false,
  };

  // Zone 6: Ordinal 3 Right Treasure Sanctum Ring (+48, -114)
  const z3T: IslandZone = {
    zoneId: 6,
    nodeId: '3T',
    stageIndex: 3,
    routeKind: 'treasure',
    resolvedRouteKind: 'treasure',
    theme: 'cliff_gauntlet',
    shape: 'ring',
    title: `${chInfo.zoneTitles[2]}·秘窖环`,
    cx: 48,
    cz: -114,
    radius: 20.5,
    halfW: 20.5,
    halfD: 20.5,
    holeRadius: 7.5,
    holeHalfW: 0,
    holeHalfD: 0,
    pool: null,
    lights: [
      { x: 48 - 13.8, z: -114, color: 0xffb84d, radius: 8.0, intensity: 0.78 },
      { x: 48 + 13.8, z: -114, color: 0xffb84d, radius: 8.0, intensity: 0.78 },
      { x: 48, z: -114 - 13.8, color: lCols[2], radius: 8.0, intensity: 0.75 },
      { x: 48, z: -114 + 13.8, color: lCols[2], radius: 8.0, intensity: 0.75 },
    ],
    bonsais: [
      { x: 48 - 15.8, z: -114 - 8.2, kind: 'golden_cypress', scale: 1.24, rotationY: 0.8 },
      { x: 48 + 15.8, z: -114 - 8.2, kind: 'golden_cypress', scale: 1.24, rotationY: 2.4 },
    ],
    portal: { stageIndex: 3, zoneId: 6, x: 48 + 13.8, z: -114 + 1.0, radius: 2.35, active: false, enabled: true },
    descentPortal: null,
    alarmWaveSpawned: false,
    cleared: false,
    activated: false,
  };

  // Zone 7: Left Outer Leaf Platform ("星穹秘宝台" off 2W)
  const zSvL: IslandZone = {
    zoneId: 7,
    nodeId: 'SV_L',
    stageIndex: 2,
    routeKind: 'side_vault',
    isSideVault: true,
    parentZoneId: 1,
    sideBridgeId: 10,
    sideVaultState: 'idle',
    theme: 'outpost',
    shape: 'octagon',
    title: '星穹秘宝台',
    cx: -61.0,
    cz: -51.0,
    radius: 8.2,
    halfW: 8.2,
    halfD: 8.2,
    holeRadius: 0,
    holeHalfW: 0,
    holeHalfD: 0,
    pool: null,
    lights: [
      { x: -61.0 - 4.2, z: -51.0 - 4.2, color: 0xd896ff, radius: 7.0, intensity: 0.88 },
      { x: -61.0 - 4.2, z: -51.0 + 4.2, color: 0xffd866, radius: 7.0, intensity: 0.88 },
    ],
    bonsais: [
      { x: -61.0 - 5.4, z: -51.0, kind: 'aurora_crystal', scale: 1.12, rotationY: 0.8 },
    ],
    portal: { stageIndex: 2, zoneId: 7, x: -61.0, z: -51.0, radius: 1.8, active: false, enabled: false },
    descentPortal: null,
    alarmWaveSpawned: false,
    cleared: true,
    activated: false,
  };

  // Zone 8: Right Outer Leaf Platform ("星穹秘宝台" off 2T)
  const zSvR: IslandZone = {
    zoneId: 8,
    nodeId: 'SV_R',
    stageIndex: 2,
    routeKind: 'side_vault',
    isSideVault: true,
    parentZoneId: 4,
    sideBridgeId: 11,
    sideVaultState: 'idle',
    theme: 'outpost',
    shape: 'octagon',
    title: '星穹秘宝台',
    cx: 61.0,
    cz: -51.0,
    radius: 8.2,
    halfW: 8.2,
    halfD: 8.2,
    holeRadius: 0,
    holeHalfW: 0,
    holeHalfD: 0,
    pool: null,
    lights: [
      { x: 61.0 + 4.2, z: -51.0 - 4.2, color: 0xd896ff, radius: 7.0, intensity: 0.88 },
      { x: 61.0 + 4.2, z: -51.0 + 4.2, color: 0xffd866, radius: 7.0, intensity: 0.88 },
    ],
    bonsais: [
      { x: 61.0 + 5.4, z: -51.0, kind: 'aurora_crystal', scale: 1.12, rotationY: 2.3 },
    ],
    portal: { stageIndex: 2, zoneId: 8, x: 61.0, z: -51.0, radius: 1.8, active: false, enabled: false },
    descentPortal: null,
    alarmWaveSpawned: false,
    cleared: true,
    activated: false,
  };

  const zones: IslandZone[] = [z1, z2W, z3M, z4, z2T, z3W, z3T, zSvL, zSvR];

  const makeBridge = (
    id: number,
    fromZoneId: number,
    toZoneId: number,
    routeKind: BridgeRouteKind,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    halfWidth: number,
  ): BridgeSpan => {
    const fz = zones[fromZoneId]!;
    const tz = zones[toZoneId]!;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const angle = Math.atan2(dz, dx);
    const label =
      routeKind === 'weapon'
        ? '⚔ 军械桥 · 重装守卫 · 必出武器箱'
        : routeKind === 'treasure'
          ? '🏺 秘窖桥 · 火盆虫潮 · 必出古董/圣物'
          : routeKind === 'side_vault'
            ? '🔓 秘宝短桥 · 通往秘宝小浮台'
            : '👑 首领圣桥 · 通往关底大圣殿';
    return {
      id,
      fromZoneId,
      toZoneId,
      fromNodeId: fz.nodeId as IslandNodeId,
      toNodeId: tz.nodeId as IslandNodeId,
      fromStage: fz.stageIndex,
      toStage: tz.stageIndex,
      routeKind,
      label,
      unlocked: false,
      sealedByChoice: false,
      committed: false,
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

  // Planar zero-crossing diamond edges + 2 outer side-vault short bridges
  const bridges: BridgeSpan[] = [
    // Ordinal 1 -> Ordinal 2 (19.0m shore separation >= 9m!)
    makeBridge(1, 0, 1, 'weapon', -9.5, -13.8, -20.8, -37.2, 2.95),
    makeBridge(2, 0, 4, 'treasure', 9.5, -13.8, 20.8, -37.2, 2.95),
    // Ordinal 2 Left (2W) -> Ordinal 3 (20.0m shore separation >= 9m!)
    makeBridge(3, 1, 5, 'weapon', -38.0, -64.5, -45.0, -95.5, 3.0),
    makeBridge(4, 1, 2, 'treasure', -18.0, -64.5, -9.8, -97.0, 3.0),
    // Ordinal 2 Right (2T) -> Ordinal 3 (20.0m shore separation >= 9m!)
    makeBridge(5, 4, 2, 'weapon', 18.0, -64.5, 9.8, -97.0, 3.0),
    makeBridge(6, 4, 6, 'treasure', 38.0, -64.5, 45.0, -95.5, 3.0),
    // Ordinal 3 (3W / 3M / 3T) -> Ordinal 4 Boss Citadel (17.5m shore separation >= 9m!)
    makeBridge(7, 5, 3, 'boss', -38.5, -130.0, -16.5, -157.0, 3.25),
    makeBridge(8, 2, 3, 'boss', 0.0, -133.5, 0.0, -152.0, 3.4),
    makeBridge(9, 6, 3, 'boss', 38.5, -130.0, 16.5, -157.0, 3.25),
    // Outer Flank Sunken Short Bridges -> Side Vault Leaf Platforms
    makeBridge(10, 1, 7, 'side_vault', -45.2, -51.0, -54.4, -51.0, 2.55),
    makeBridge(11, 4, 8, 'side_vault', 45.2, -51.0, 54.4, -51.0, 2.55),
  ];

  // Chapter-specific static arena mechanisms across ALL main islands
  const glazeFuses: GlazeFuseLink[] = [];
  const windLanes: WindLaneSpec[] = [];
  const mirrorPanels: MirrorPanelSpec[] = [];
  const balancePlates: BalancePlateSpec[] = [];

  if (chapter === 3) {
    windLanes.push(
      { id: 1, stageIndex: 1, zoneId: 0, cx: 0, cz: -2.2, dirX: 1, dirZ: 0, halfLength: 15.5, halfWidth: 4.2, phaseOffset: 0.0 },
      { id: 2, stageIndex: 2, zoneId: 1, cx: z2W.cx, cz: z2W.cz - 9.8, dirX: 1, dirZ: 0, halfLength: 16.5, halfWidth: 3.6, phaseOffset: 0.8 },
      { id: 3, stageIndex: 2, zoneId: 1, cx: z2W.cx, cz: z2W.cz + 9.8, dirX: -1, dirZ: 0, halfLength: 16.5, halfWidth: 3.6, phaseOffset: 3.8 },
      { id: 4, stageIndex: 2, zoneId: 4, cx: z2T.cx, cz: z2T.cz - 9.8, dirX: -1, dirZ: 0, halfLength: 16.5, halfWidth: 3.6, phaseOffset: 1.1 },
      { id: 5, stageIndex: 2, zoneId: 4, cx: z2T.cx, cz: z2T.cz + 9.8, dirX: 1, dirZ: 0, halfLength: 16.5, halfWidth: 3.6, phaseOffset: 4.1 },
      { id: 6, stageIndex: 3, zoneId: 2, cx: z3M.cx, cz: z3M.cz - 13.5, dirX: -1, dirZ: 0, halfLength: 15.0, halfWidth: 3.8, phaseOffset: 1.2 },
      { id: 7, stageIndex: 3, zoneId: 2, cx: z3M.cx, cz: z3M.cz + 13.5, dirX: 1, dirZ: 0, halfLength: 15.0, halfWidth: 3.8, phaseOffset: 4.6 },
      { id: 8, stageIndex: 3, zoneId: 5, cx: z3W.cx, cz: z3W.cz - 13.0, dirX: 1, dirZ: 0, halfLength: 14.5, halfWidth: 3.7, phaseOffset: 1.6 },
      { id: 9, stageIndex: 3, zoneId: 6, cx: z3T.cx, cz: z3T.cz - 13.0, dirX: -1, dirZ: 0, halfLength: 14.5, halfWidth: 3.7, phaseOffset: 2.0 },
      { id: 10, stageIndex: 4, zoneId: 3, cx: z4.cx, cz: z4.cz - 4.8, dirX: 1, dirZ: 0, halfLength: 23.0, halfWidth: 4.4, phaseOffset: 0.5 },
      { id: 11, stageIndex: 4, zoneId: 3, cx: z4.cx, cz: z4.cz + 6.4, dirX: -1, dirZ: 0, halfLength: 23.0, halfWidth: 4.4, phaseOffset: 4.2 },
    );
  } else if (chapter === 4) {
    const d45 = Math.SQRT1_2;
    mirrorPanels.push(
      { id: 1, stageIndex: 1, zoneId: 0, x: -5.2, z: -6.2, normalX: d45, normalZ: d45, halfWidth: 1.8, thickness: 0.36 },
      { id: 2, stageIndex: 1, zoneId: 0, x: 6.8, z: -5.8, normalX: -d45, normalZ: d45, halfWidth: 1.8, thickness: 0.36 },
      { id: 3, stageIndex: 2, zoneId: 1, x: z2W.cx - 10.2, z: z2W.cz - 8.4, normalX: d45, normalZ: d45, halfWidth: 1.85, thickness: 0.36 },
      { id: 4, stageIndex: 2, zoneId: 1, x: z2W.cx + 10.2, z: z2W.cz - 8.4, normalX: -d45, normalZ: d45, halfWidth: 1.85, thickness: 0.36 },
      { id: 5, stageIndex: 2, zoneId: 4, x: z2T.cx - 10.2, z: z2T.cz - 8.4, normalX: d45, normalZ: d45, halfWidth: 1.85, thickness: 0.36 },
      { id: 6, stageIndex: 2, zoneId: 4, x: z2T.cx + 10.2, z: z2T.cz - 8.4, normalX: -d45, normalZ: d45, halfWidth: 1.85, thickness: 0.36 },
      { id: 7, stageIndex: 3, zoneId: 2, x: z3M.cx - 12.2, z: z3M.cz - 7.4, normalX: d45, normalZ: d45, halfWidth: 1.85, thickness: 0.36 },
      { id: 8, stageIndex: 3, zoneId: 2, x: z3M.cx + 12.2, z: z3M.cz - 7.4, normalX: -d45, normalZ: d45, halfWidth: 1.85, thickness: 0.36 },
      { id: 9, stageIndex: 3, zoneId: 5, x: z3W.cx - 11.8, z: z3W.cz - 7.0, normalX: d45, normalZ: d45, halfWidth: 1.8, thickness: 0.36 },
      { id: 10, stageIndex: 3, zoneId: 5, x: z3W.cx + 11.8, z: z3W.cz - 7.0, normalX: -d45, normalZ: d45, halfWidth: 1.8, thickness: 0.36 },
      { id: 11, stageIndex: 3, zoneId: 6, x: z3T.cx - 11.8, z: z3T.cz - 7.0, normalX: d45, normalZ: d45, halfWidth: 1.8, thickness: 0.36 },
      { id: 12, stageIndex: 3, zoneId: 6, x: z3T.cx + 11.8, z: z3T.cz - 7.0, normalX: -d45, normalZ: d45, halfWidth: 1.8, thickness: 0.36 },
      { id: 13, stageIndex: 4, zoneId: 3, x: z4.cx - 10.6, z: z4.cz - 6.8, normalX: d45, normalZ: d45, halfWidth: 2.1, thickness: 0.38 },
      { id: 14, stageIndex: 4, zoneId: 3, x: z4.cx + 10.6, z: z4.cz - 6.8, normalX: -d45, normalZ: d45, halfWidth: 2.1, thickness: 0.38 },
      { id: 15, stageIndex: 4, zoneId: 3, x: z4.cx - 10.6, z: z4.cz + 6.8, normalX: d45, normalZ: -d45, halfWidth: 2.1, thickness: 0.38 },
      { id: 16, stageIndex: 4, zoneId: 3, x: z4.cx + 10.6, z: z4.cz + 6.8, normalX: -d45, normalZ: -d45, halfWidth: 2.1, thickness: 0.38 },
    );
  } else if (chapter === 5) {
    balancePlates.push(
      { id: 1, pairId: 1, stageIndex: 1, zoneId: 0, side: 'left', x: -7.6, z: -1.8, radius: 2.45, charge: 0, cooldown: 0 },
      { id: 2, pairId: 1, stageIndex: 1, zoneId: 0, side: 'right', x: 7.6, z: -1.8, radius: 2.45, charge: 0, cooldown: 0 },
      { id: 3, pairId: 2, stageIndex: 2, zoneId: 1, side: 'left', x: z2W.cx - 11.5, z: z2W.cz, radius: 2.45, charge: 0, cooldown: 0 },
      { id: 4, pairId: 2, stageIndex: 2, zoneId: 1, side: 'right', x: z2W.cx + 11.5, z: z2W.cz, radius: 2.45, charge: 0, cooldown: 0 },
      { id: 5, pairId: 3, stageIndex: 2, zoneId: 4, side: 'left', x: z2T.cx - 11.5, z: z2T.cz, radius: 2.45, charge: 0, cooldown: 0 },
      { id: 6, pairId: 3, stageIndex: 2, zoneId: 4, side: 'right', x: z2T.cx + 11.5, z: z2T.cz, radius: 2.45, charge: 0, cooldown: 0 },
      { id: 7, pairId: 4, stageIndex: 3, zoneId: 2, side: 'left', x: z3M.cx - 13.5, z: z3M.cz, radius: 2.45, charge: 0, cooldown: 0 },
      { id: 8, pairId: 4, stageIndex: 3, zoneId: 2, side: 'right', x: z3M.cx + 13.5, z: z3M.cz, radius: 2.45, charge: 0, cooldown: 0 },
      { id: 9, pairId: 5, stageIndex: 3, zoneId: 5, side: 'left', x: z3W.cx - 13.0, z: z3W.cz, radius: 2.4, charge: 0, cooldown: 0 },
      { id: 10, pairId: 5, stageIndex: 3, zoneId: 5, side: 'right', x: z3W.cx + 13.0, z: z3W.cz, radius: 2.4, charge: 0, cooldown: 0 },
      { id: 11, pairId: 6, stageIndex: 3, zoneId: 6, side: 'left', x: z3T.cx - 13.0, z: z3T.cz, radius: 2.4, charge: 0, cooldown: 0 },
      { id: 12, pairId: 6, stageIndex: 3, zoneId: 6, side: 'right', x: z3T.cx + 13.0, z: z3T.cz, radius: 2.4, charge: 0, cooldown: 0 },
      { id: 13, pairId: 7, stageIndex: 4, zoneId: 3, side: 'left', x: z4.cx - 10.8, z: z4.cz + 1.5, radius: 2.85, charge: 0, cooldown: 0 },
      { id: 14, pairId: 7, stageIndex: 4, zoneId: 3, side: 'right', x: z4.cx + 10.8, z: z4.cz + 1.5, radius: 2.85, charge: 0, cooldown: 0 },
    );
  }

  const map: ArchipelagoMap = {
    seed,
    depthTier,
    chapter,
    zones,
    bridges,
    glazeFuses,
    windLanes,
    mirrorPanels,
    balancePlates,
  };

  const props: PropEntity[] = [];
  let nextId = 1001;
  const placed: Array<{ x: number; z: number; r: number }> = [];

  // Place Vault Seal Pillars at the outer-flank side-bridge entrances of 2W and 2T!
  const placeVaultSeal = (parentZone: IslandZone, x: number, z: number): PropEntity => {
    const radius = 0.88;
    placed.push({ x, z, r: radius + 0.6 });
    const ent: PropEntity = {
      id: nextId++,
      stageIndex: parentZone.stageIndex,
      zoneId: parentZone.zoneId,
      kind: 'vault_seal',
      x,
      z,
      radius,
      height: 2.35,
      rotationY: 0,
      hp: 84,
      maxHp: 84,
      alive: true,
      hitFlash: 0,
      hitDirX: 0,
      hitDirZ: 1,
      damageStage: 0,
    };
    props.push(ent);
    parentZone.sideVaultSealPropId = ent.id;
    return ent;
  };
  placeVaultSeal(z2W, z2W.cx - 15.6, z2W.cz);
  placeVaultSeal(z2T, z2T.cx + 15.6, z2T.cz);

  const tryPlaceProp = (
    zone: IslandZone,
    kind: PropEntity['kind'],
    x: number,
    z: number,
    rotY?: number,
    allowOnBridge = false,
  ): PropEntity | null => {
    const isPillar = kind === 'pillar';
    const isBrazier = kind === 'brazier';
    const isParapet = kind === 'parapet';
    const radius = isParapet ? 0.84 : isPillar ? 0.86 : isBrazier ? 0.62 : 0.68;

    const sdf = allowOnBridge ? getArchipelagoSDF(map, x, z, 4) : getZoneSDF(zone, x, z);
    if (!isParapet && sdf < 1.55) return null;
    if (isParapet && (sdf < 0.25 || sdf > 2.35)) return null;

    if (zone.pool && isInsidePool(x, z, zone.pool, 1.0)) return null;
    if (zone.portal.enabled && Math.hypot(x - zone.portal.x, z - zone.portal.z) < zone.portal.radius + 1.8) {
      return null;
    }
    if (
      zone.descentPortal &&
      Math.hypot(x - zone.descentPortal.x, z - zone.descentPortal.z) < zone.descentPortal.radius + 1.8
    ) {
      return null;
    }
    if (zone.zoneId === 0 && Math.hypot(x - 0, z - 4.0) < 3.2) return null;
    for (let bi = 0; bi < bridges.length; bi++) {
      const b = bridges[bi]!;
      if (Math.hypot(x - b.x1, z - b.z1) < 4.2 || Math.hypot(x - b.x2, z - b.z2) < 4.2) {
        return null;
      }
    }
    if (isNearAny(x, z, zone.bonsais, 2.4)) return null;
    for (let i = 0; i < mirrorPanels.length; i++) {
      const mp = mirrorPanels[i]!;
      if (mp.zoneId === zone.zoneId && Math.hypot(x - mp.x, z - mp.z) < mp.halfWidth + radius + 1.1) {
        return null;
      }
    }
    for (let i = 0; i < balancePlates.length; i++) {
      const bp = balancePlates[i]!;
      if (bp.zoneId === zone.zoneId && Math.hypot(x - bp.x, z - bp.z) < bp.radius + radius + 0.65) {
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
      stageIndex: zone.stageIndex,
      zoneId: zone.zoneId,
      kind,
      x,
      z,
      radius,
      height: isPillar ? 2.0 : isParapet ? 1.1 : 1.05,
      rotationY: rotY !== undefined ? rotY : rng.range(-0.5, 0.5),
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
    // Keep wide-open openings at Left North Bridge (-2.18rad), Right North Bridge (-0.96rad), and South cliff!
    if (angleDiff(a, -2.18) < 0.44 || angleDiff(a, -0.96) < 0.44 || angleDiff(a, 1.57) < 0.34) continue;
    const r = octagonRadiusAt(z1.radius, a) - 0.9;
    tryPlaceProp(z1, 'parapet', z1.cx + Math.cos(a) * r, z1.cz + Math.sin(a) * r, -a + Math.PI * 0.5);
  }
  tryPlaceProp(z1, 'brazier', 10.5, 3.0);
  tryPlaceProp(z1, 'jar', 9.0, 4.4);
  tryPlaceProp(z1, 'pillar', -4.8, -4.6);
  tryPlaceProp(z1, 'pillar', 5.8, -4.2);
  tryPlaceProp(z1, 'pillar', 2.4, 7.6);
  tryPlaceProp(z1, 'pillar', -5.5, 6.2);
  tryPlaceProp(z1, 'brazier', -3.2, 6.0);
  tryPlaceProp(z1, 'brazier', 0.0, -8.8);
  if (chapter === 2) {
    tryPlaceProp(z1, 'brazier', -6.8, -1.2);
    tryPlaceProp(z1, 'brazier', 6.8, -1.2);
    tryPlaceProp(z1, 'brazier', 2.2, 1.5);
  }
  for (let i = 0; i < 6; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(5.5, 13.5);
    tryPlaceProp(z1, 'jar', z1.cx + Math.cos(a) * r, z1.cz + Math.sin(a) * r);
  }

  // --- Ordinal 2 Twin-Fortress Islands: Differentiated Armory (2W) vs Treasure Kiln (2T) ---
  const populateTier2Fortress = (z2: IslandZone, isTreasureRoute: boolean): void => {
    const pillars: Array<[number, number]> = [
      [z2.cx - 9.8, z2.cz - 4.0],
      [z2.cx - 9.8, z2.cz + 4.0],
      [z2.cx + 9.8, z2.cz - 4.0],
      [z2.cx + 9.8, z2.cz + 4.0],
    ];
    for (let i = 0; i < pillars.length; i++) {
      tryPlaceProp(z2, 'pillar', pillars[i]![0], pillars[i]![1]);
    }
    if (!isTreasureRoute) {
      // Armory Route: extra tactical sniper/shield cover pillars + fewer braziers
      tryPlaceProp(z2, 'pillar', z2.cx, z2.cz - 9.8);
      tryPlaceProp(z2, 'pillar', z2.cx, z2.cz + 9.8);
      tryPlaceProp(z2, 'brazier', z2.cx - 8.2, z2.cz);
      tryPlaceProp(z2, 'brazier', z2.cx + 8.2, z2.cz);
      if (chapter === 2) {
        tryPlaceProp(z2, 'brazier', z2.cx - 8.2, z2.cz - 8.8);
        tryPlaceProp(z2, 'brazier', z2.cx + 8.2, z2.cz + 8.8);
      }
    } else {
      // Treasure Kiln Route: dense volatile kiln braziers for chain explosions against roller/bomber swarms!
      const kilnBraziers: Array<[number, number]> = [
        [z2.cx - 8.2, z2.cz],
        [z2.cx + 8.2, z2.cz],
        [z2.cx, z2.cz - 9.6],
        [z2.cx, z2.cz + 9.6],
        [z2.cx - 13.2, z2.cz - 6.6],
        [z2.cx + 13.2, z2.cz + 6.6],
        [z2.cx + 13.2, z2.cz - 6.6],
        [z2.cx - 13.2, z2.cz + 6.6],
      ];
      for (let i = 0; i < kilnBraziers.length; i++) {
        tryPlaceProp(z2, 'brazier', kilnBraziers[i]![0], kilnBraziers[i]![1]);
      }
    }
    for (let i = 0; i < 8; i++) {
      tryPlaceProp(z2, 'jar', z2.cx + rng.range(-15.5, 15.5), z2.cz + rng.range(-11.5, 11.5));
    }
  };
  populateTier2Fortress(z2W, false);
  populateTier2Fortress(z2T, true);

  // --- Ordinal 3 Hollow Donut Rings: 3W (Armory), 3M (Mixed), 3T (Treasure) ---
  const populateTier3Ring = (z3: IslandZone, mode: 'weapon' | 'mixed' | 'treasure'): void => {
    const ringR = z3.radius * 0.68;
    const count = 8;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.24;
      const kind: PropEntity['kind'] =
        mode === 'treasure'
          ? i % 3 === 0
            ? 'pillar'
            : 'brazier'
          : mode === 'weapon'
            ? i % 3 === 0
              ? 'brazier'
              : 'pillar'
            : i % 2 === 0
              ? 'pillar'
              : 'brazier';
      tryPlaceProp(z3, kind, z3.cx + Math.cos(a) * ringR, z3.cz + Math.sin(a) * ringR);
    }
    if (chapter === 2 || mode === 'treasure') {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.62;
        const r = z3.holeRadius + 4.2;
        tryPlaceProp(z3, 'brazier', z3.cx + Math.cos(a) * r, z3.cz + Math.sin(a) * r);
      }
    }
    for (let i = 0; i < 6; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(z3.holeRadius + 3.2, z3.radius - 3.2);
      tryPlaceProp(z3, i < 2 ? 'brazier' : 'jar', z3.cx + Math.cos(a) * r, z3.cz + Math.sin(a) * r);
    }
  };
  populateTier3Ring(z3W, 'weapon');
  populateTier3Ring(z3M, 'mixed');
  populateTier3Ring(z3T, 'treasure');

  // --- Ordinal 4 Grand Boss Citadel (R=29m) ---
  if (chapter === 1) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      if (angleDiff(a, Math.PI * 0.5) < 0.72 || angleDiff(a, -Math.PI * 0.5) < 0.45) continue;
      const r = octagonRadiusAt(z4.radius, a) - 0.95;
      tryPlaceProp(z4, 'parapet', z4.cx + Math.cos(a) * r, z4.cz + Math.sin(a) * r, -a + Math.PI * 0.5);
    }
  }
  if (chapter === 2) {
    const toadBraziers: Array<[number, number]> = [
      [z4.cx - 8.5, z4.cz - 4.0],
      [z4.cx - 9.2, z4.cz + 4.2],
      [z4.cx - 4.5, z4.cz + 9.8],
      [z4.cx + 4.5, z4.cz + 9.8],
      [z4.cx + 9.2, z4.cz + 4.2],
      [z4.cx + 8.5, z4.cz - 4.0],
    ];
    for (let i = 0; i < toadBraziers.length; i++) {
      tryPlaceProp(z4, 'brazier', toadBraziers[i]![0], toadBraziers[i]![1]);
    }
  }
  if (chapter === 5) {
    tryPlaceProp(z4, 'brazier', z4.cx - 10.8, z4.cz - 3.2);
    tryPlaceProp(z4, 'brazier', z4.cx + 10.8, z4.cz - 3.2);
    tryPlaceProp(z4, 'brazier', z4.cx - 10.8, z4.cz + 6.2);
    tryPlaceProp(z4, 'brazier', z4.cx + 10.8, z4.cz + 6.2);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const pr = 15.2;
    tryPlaceProp(z4, 'pillar', z4.cx + Math.cos(a) * pr, z4.cz + Math.sin(a) * pr);
    const br = 20.2;
    tryPlaceProp(z4, 'brazier', z4.cx + Math.cos(a + 0.26) * br, z4.cz + Math.sin(a + 0.26) * br);
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    if (angleDiff(a, Math.PI * 0.5) < 0.65 || angleDiff(a, -Math.PI * 0.5) < 0.42) continue;
    const r = 22.8;
    tryPlaceProp(z4, 'jar', z4.cx + Math.cos(a) * r, z4.cz + Math.sin(a) * r);
  }

  // Side Vault decorative jars (never block chest in center)
  for (const sv of [zSvL, zSvR]) {
    tryPlaceProp(sv, 'jar', sv.cx, sv.cz - 5.2);
    tryPlaceProp(sv, 'jar', sv.cx, sv.cz + 5.2);
  }

  // Explosive braziers along main bridge midpoints
  for (let bi = 0; bi < bridges.length; bi++) {
    const b = bridges[bi]!;
    if (b.routeKind === 'side_vault') continue;
    const fromZone = zones[b.fromZoneId]!;
    const mx = (b.x1 + b.x2) * 0.5;
    const mz = (b.z1 + b.z2) * 0.5;
    const dx = b.x2 - b.x1;
    const dz = b.z2 - b.z1;
    const len = Math.hypot(dx, dz) || 1;
    const px = -dz / len;
    const pz = dx / len;
    tryPlaceProp(
      fromZone,
      'brazier',
      mx + px * (b.halfWidth - 0.95),
      mz + pz * (b.halfWidth - 0.95),
      undefined,
      true,
    );
  }

  // Chapter 2 ("熔釉双炉"): build Glaze Fuse channels linking neighboring braziers per main island!
  if (chapter === 2) {
    let nextFuseId = 1;
    for (let zi = 0; zi < zones.length; zi++) {
      const zone = zones[zi]!;
      if (zone.isSideVault) continue;
      const zoneBraziers = props.filter(
        (pr) => pr.zoneId === zone.zoneId && pr.kind === 'brazier' && getZoneSDF(zone, pr.x, pr.z) > 1.0,
      );
      const degree = new Map<number, number>();
      const candidates: Array<{ a: PropEntity; b: PropEntity; dist: number }> = [];
      for (let i = 0; i < zoneBraziers.length; i++) {
        for (let j = i + 1; j < zoneBraziers.length; j++) {
          const a = zoneBraziers[i]!;
          const b = zoneBraziers[j]!;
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
          stageIndex: zone.stageIndex,
          zoneId: zone.zoneId,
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

export function isZoneWalkable(zone: IslandZone, unlockedStage: number): boolean {
  if (zone.lockedByChoice) return false;
  if (zone.isSideVault) {
    return zone.sideVaultState === 'unlocked';
  }
  return zone.stageIndex <= unlockedStage;
}

export function isBridgePassable(
  map: ArchipelagoMap,
  bridge: BridgeSpan,
  unlockedStage: number,
): boolean {
  if (bridge.sealedByChoice) return false;
  if (bridge.routeKind === 'side_vault') {
    return bridge.unlocked;
  }
  const fromZ = map.zones[bridge.fromZoneId];
  const toZ = map.zones[bridge.toZoneId];
  if (fromZ?.lockedByChoice || toZ?.lockedByChoice) return false;
  if (bridge.unlocked) return true;
  return unlockedStage >= bridge.toStage && Boolean(fromZ && (fromZ.cleared || !fromZ.activated));
}

export function getBridgeSDF(
  bridge: BridgeSpan,
  x: number,
  z: number,
  unlockedStage: number,
  passableOverride?: boolean,
): number {
  // Sunken side-vault short bridge is completely submerged in the abyss until unlocked!
  if (bridge.routeKind === 'side_vault' && !bridge.unlocked) {
    return -9999;
  }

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

  const passable =
    passableOverride !== undefined
      ? passableOverride
      : !bridge.sealedByChoice && (bridge.unlocked || unlockedStage >= bridge.toStage);

  const maxAlong = passable ? len + 3.4 : bridge.sealedByChoice ? len * 0.16 : len * 0.21;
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
    if (!isZoneWalkable(zone, unlockedStage)) continue;
    const d = getZoneSDF(zone, x, z);
    if (d > best) best = d;
  }
  for (let i = 0; i < map.bridges.length; i++) {
    const bridge = map.bridges[i]!;
    if (bridge.fromStage > unlockedStage) continue;
    const fromZ = map.zones[bridge.fromZoneId];
    if (fromZ?.lockedByChoice) continue;
    const passable = isBridgePassable(map, bridge, unlockedStage);
    const d = getBridgeSDF(bridge, x, z, unlockedStage, passable);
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

export function getZoneAt(map: ArchipelagoMap, x: number, z: number): IslandZone | null {
  for (let i = 0; i < map.zones.length; i++) {
    const zone = map.zones[i]!;
    if (getZoneSDF(zone, x, z) > 0.2) return zone;
  }
  return null;
}

export function getZoneIndexAt(map: ArchipelagoMap, x: number, z: number): number {
  const zone = getZoneAt(map, x, z);
  return zone ? zone.stageIndex : 0;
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
