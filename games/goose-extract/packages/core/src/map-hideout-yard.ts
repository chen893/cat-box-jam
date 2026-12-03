import type {
  GroundSurface,
  HideoutStationDef,
  MapDef,
  ObstacleBox,
} from './types.ts';

const HIDEOUT_WIDTH = 15;
const HIDEOUT_DEPTH = 11;
const HIDEOUT_TILE_SIZE = 1.5;

function createHideoutObstacles(): ObstacleBox[] {
  return [
    // --- Perimeter Red-Brick Yard Walls (15m x 11m, height 1.9m) ---
    // North wall split around central 2.8m deploy-gate opening (x in [-1.4, 1.4])
    {
      id: 'hideout_wall_n_left',
      kind: 'brick_wall',
      material: 'brick',
      x: -4.45,
      z: -5.15,
      halfW: 3.05,
      halfD: 0.35,
      height: 1.9,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'hideout_wall_n_right',
      kind: 'brick_wall',
      material: 'brick',
      x: 4.45,
      z: -5.15,
      halfW: 3.05,
      halfD: 0.35,
      height: 1.9,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'hideout_wall_s',
      kind: 'brick_wall',
      material: 'brick',
      x: 0,
      z: 5.15,
      halfW: 7.5,
      halfD: 0.35,
      height: 1.9,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'hideout_wall_w',
      kind: 'brick_wall',
      material: 'brick',
      x: -7.15,
      z: 0,
      halfW: 0.35,
      halfD: 4.8,
      height: 1.9,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'hideout_wall_e',
      kind: 'brick_wall',
      material: 'brick',
      x: 7.15,
      z: 0,
      halfW: 0.35,
      halfD: 4.8,
      height: 1.9,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },

    {
      id: 'hideout_stash_box',
      kind: 'cargo_stack',
      material: 'wood',
      x: -6.05,
      z: -0.95,
      halfW: 0.62,
      halfD: 0.85,
      height: 0.95,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
    {
      id: 'hideout_stash_locker',
      kind: 'cargo_stack',
      material: 'wood',
      x: -4.4,
      z: -1.1,
      halfW: 0.98,
      halfD: 0.55,
      height: 0.9,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
    {
      id: 'hideout_workbench_desk',
      kind: 'cargo_stack',
      material: 'wood',
      x: 3.6,
      z: -2.4,
      halfW: 1.03,
      halfD: 0.52,
      height: 0.9,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
    {
      id: 'hideout_merchant_stall',
      kind: 'cargo_stack',
      material: 'wood',
      x: -5.15,
      z: 3.78,
      halfW: 1.12,
      halfD: 0.74,
      height: 0.9,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
    {
      id: 'hideout_mirror_stand',
      kind: 'cargo_stack',
      material: 'wood',
      x: 5.36,
      z: 2.38,
      halfW: 0.48,
      halfD: 0.5,
      height: 0.88,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
    {
      id: 'hideout_deploy_gate',
      kind: 'cargo_stack',
      material: 'metal',
      x: 0.0,
      z: -5.15,
      halfW: 1.4,
      halfD: 0.35,
      height: 0.9,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
    {
      id: 'hideout_nw_drums',
      kind: 'cargo_stack',
      material: 'metal',
      x: -5.95,
      z: -4.24,
      halfW: 0.58,
      halfD: 0.36,
      height: 0.86,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
    {
      id: 'hideout_se_props',
      kind: 'cargo_stack',
      material: 'earth',
      x: 6.12,
      z: 3.95,
      halfW: 0.48,
      halfD: 0.5,
      height: 0.55,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
  ];
}

function createHideoutStations(): HideoutStationDef[] {
  return [
    {
      id: 'station_stash',
      kind: 'stash',
      label: '仓库箱',
      actionLabel: '仓库',
      x: -3.2,
      z: 0.3,
      radius: 2.8,
    },
    {
      id: 'station_workbench',
      kind: 'workbench',
      label: '工作台',
      actionLabel: '整备',
      x: 3.6,
      z: -2.4,
      radius: 2.5,
    },
    {
      id: 'station_deploy',
      kind: 'deploy_gate',
      label: '出发门',
      actionLabel: '出发',
      x: 0.0,
      z: -4.1,
      radius: 2.4,
    },
    {
      id: 'station_mirror',
      kind: 'mirror',
      label: '小镜子',
      actionLabel: '换装',
      x: 4.3,
      z: 2.2,
      radius: 2.2,
    },
    {
      id: 'station_merchant',
      kind: 'merchant',
      label: '黑市商鹅',
      actionLabel: '黑市',
      x: -4.2,
      z: 2.8,
      radius: 2.5,
    },
  ];
}

export function getHideoutYardSurfaceAt(x: number, z: number): GroundSurface {
  // NE workbench wooden shed floor
  if (x >= 2.0 && x <= 6.8 && z >= -4.8 && z <= -1.0) {
    return 'indoor';
  }
  // West stash yard dirt apron
  if (x >= -6.8 && x <= -2.6 && z >= -3.6 && z <= 2.6) {
    return 'dirt';
  }
  // Central courtyard & north deploy lane asphalt
  if (x >= -2.6 && x <= 3.6 && z >= -4.8 && z <= 3.6) {
    return 'asphalt';
  }
  // Perimeter garden & outer lawn grass
  return 'grass';
}

export function createHideoutYardMap(): MapDef {
  return {
    id: 'hideout_yard',
    mode: 'hideout',
    width: HIDEOUT_WIDTH,
    depth: HIDEOUT_DEPTH,
    tileSize: HIDEOUT_TILE_SIZE,
    playerSpawn: { x: 0, z: 1.0 },
    obstacles: createHideoutObstacles(),
    doors: [],
    roofZones: [],
    containers: [],
    extractionZones: [],
    stations: createHideoutStations(),
    initialEnemies: [],
    getSurfaceAt: getHideoutYardSurfaceAt,
  };
}
