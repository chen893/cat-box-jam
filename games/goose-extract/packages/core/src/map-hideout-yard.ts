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

    // --- Left-wall Stash Crate Stack (half-height wood prop, decoupled from SE clear station at (-3.2, 0.3)) ---
    {
      id: 'hideout_stash_box',
      kind: 'cargo_stack',
      material: 'wood',
      x: -5.65,
      z: -0.6,
      halfW: 0.85,
      halfD: 1.25,
      height: 1.15,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },

    // --- NE Workbench Prop (half-height wood table under shed, leaves (3.6, -2.4) clear) ---
    {
      id: 'hideout_workbench_desk',
      kind: 'cargo_stack',
      material: 'wood',
      x: 5.05,
      z: -3.65,
      halfW: 1.15,
      halfD: 0.75,
      height: 1.05,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },

    // --- SW Black-Market Merchant Stall (compact collision under counter, keeps (-4.2, 2.8) clear) ---
    {
      id: 'hideout_merchant_stall',
      kind: 'cargo_stack',
      material: 'wood',
      x: -5.05,
      z: 3.62,
      halfW: 0.86,
      halfD: 0.38,
      height: 0.45,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },

    // --- SE Rustic Mirror Stand (compact collision at mirror base, keeps (4.3, 2.2) clear) ---
    {
      id: 'hideout_mirror_stand',
      kind: 'cargo_stack',
      material: 'wood',
      x: 5.35,
      z: 2.35,
      halfW: 0.36,
      halfD: 0.30,
      height: 0.28,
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
      radius: 2.3,
    },
    {
      id: 'station_workbench',
      kind: 'workbench',
      label: '工作台',
      actionLabel: '整备',
      x: 3.6,
      z: -2.4,
      radius: 2.3,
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
      radius: 2.2,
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
