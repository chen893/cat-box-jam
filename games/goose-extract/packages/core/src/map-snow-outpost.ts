import { SeededRng } from './prng.ts';
import type {
  ContainerKind,
  DoorEntity,
  EnemyEntity,
  ExplosiveBarrel,
  ExtractionZone,
  GroundSurface,
  ItemKind,
  LootContainer,
  LootSlot,
  MapDef,
  ObstacleBox,
  RoofZone,
} from './types.ts';

/**
 * Snow Ridge Outpost (雪岭哨所) — 84m × 62m winter logging forest & heated outposts.
 * Coordinates: x in [-42, 42], z in [-31, 31], tileSize = 1.5m.
 * Vast winter snowfield (grass -> snow) & mud-snow logging tracks (dirt/asphalt),
 * studded with 26 dense frosted pine trees for organic forest sightline cover!
 * Features: West snow-pine safe spawn, 3 logging lanes (north/center/south), central overturned teal bus wreck,
 * dual red-brick heated outposts (north + east, each with 2.4m iron door, roof & guaranteed gold safe),
 * 15 containers, 3 wall-clear extraction zones, and active dual-faction snowfield patrol clash.
 */
const MAP_WIDTH = 84;
const MAP_DEPTH = 62;
const TILE_SIZE = 1.5;

function makeSlot(uid: string, itemId: ItemKind, count: number): LootSlot {
  return {
    uid,
    itemId,
    count,
    revealProgress: 0,
    revealed: false,
    taken: false,
  };
}

function makeContainer(
  id: string,
  kind: ContainerKind,
  label: string,
  x: number,
  z: number,
  yaw: number,
  slots: LootSlot[],
): LootContainer {
  return {
    id,
    kind,
    label,
    x,
    z,
    yaw,
    openedOnce: false,
    lidOpenAnim: 0,
    slots,
  };
}

function makePine(id: string, x: number, z: number, height = 3.5): ObstacleBox {
  return {
    id,
    kind: 'pine_tree',
    material: 'wood',
    x,
    z,
    halfW: 0.85,
    halfD: 0.85,
    height,
    blocksSight: true,
    blocksBullet: true,
    blocksMove: true,
  };
}

function createObstacles(): ObstacleBox[] {
  return [
    // --- Perimeter Snow-Ridge Retaining Walls (84m x 62m, x: [-42, 42], z: [-31, 31]) ---
    {
      id: 'so_wall_north',
      kind: 'concrete_wall',
      material: 'brick',
      x: 0,
      z: -30.5,
      halfW: 42,
      halfD: 0.5,
      height: 2.8,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_wall_south',
      kind: 'concrete_wall',
      material: 'brick',
      x: 0,
      z: 30.5,
      halfW: 42,
      halfD: 0.5,
      height: 2.8,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_wall_west',
      kind: 'concrete_wall',
      material: 'brick',
      x: -41.5,
      z: 0,
      halfW: 0.5,
      halfD: 30,
      height: 2.8,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_wall_east',
      kind: 'concrete_wall',
      material: 'brick',
      x: 41.5,
      z: 0,
      halfW: 0.5,
      halfD: 30,
      height: 2.8,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },

    // --- West Snow-Pine Safe Spawn Shelter (Frosted Log Walls, Campfires & Pines) ---
    {
      id: 'so_spawn_shield_e',
      kind: 'brick_wall',
      material: 'wood',
      x: -29.5,
      z: 0.0,
      halfW: 0.55,
      halfD: 4.4,
      height: 2.7,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_spawn_cargo_n',
      kind: 'brick_wall',
      material: 'wood',
      x: -33.5,
      z: -5.8,
      halfW: 2.2,
      halfD: 0.55,
      height: 2.5,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_spawn_cargo_s',
      kind: 'brick_wall',
      material: 'wood',
      x: -33.5,
      z: 5.8,
      halfW: 2.2,
      halfD: 0.55,
      height: 2.5,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },

    // --- Dense Frosted Pine Forest (30 natural sightline blockers across snowfields) ---
    // West spawn grove (immediate frosted pine silhouette within <=11m of spawn)
    makePine('so_pine_spawn_nw', -38.8, -3.6, 3.6),
    makePine('so_pine_spawn_sw', -38.8, 3.6, 3.6),
    makePine('so_pine_spawn_ne', -26.8, -6.8, 3.5),
    makePine('so_pine_spawn_se', -26.8, 6.8, 3.5),
    makePine('so_pine_w_1', -38.2, -7.8, 3.6),
    makePine('so_pine_w_2', -38.2, 7.8, 3.6),
    makePine('so_pine_w_3', -35.8, -16.5, 3.5),
    makePine('so_pine_w_4', -35.8, 16.5, 3.5),
    makePine('so_pine_w_5', -37.5, -24.5, 3.7),
    makePine('so_pine_w_6', -37.5, 24.5, 3.7),
    // NW & North snow ridge grove
    makePine('so_pine_nw_1', -25.5, -22.5, 3.6),
    makePine('so_pine_nw_2', -22.5, -8.5, 3.4),
    makePine('so_pine_nw_3', -15.5, -24.0, 3.6),
    makePine('so_pine_nw_4', -14.5, -7.8, 3.5),
    makePine('so_pine_n_1', -9.2, -21.5, 3.6),
    makePine('so_pine_ne_1', 8.5, -24.5, 3.5),
    makePine('so_pine_ne_2', 14.2, -26.5, 3.6),
    makePine('so_pine_ne_3', 23.5, -24.0, 3.7),
    makePine('so_pine_ne_4', 28.0, -17.5, 3.5),
    // Central snow-belt pines flanking the icy road
    makePine('so_pine_mid_n1', -2.5, -8.2, 3.5),
    makePine('so_pine_mid_n2', 8.0, -7.5, 3.4),
    makePine('so_pine_mid_n3', 18.8, -8.2, 3.6),
    makePine('so_pine_mid_s1', -18.5, 8.5, 3.5),
    makePine('so_pine_mid_s2', -6.5, 9.2, 3.6),
    makePine('so_pine_mid_s3', 8.5, 8.8, 3.5),
    makePine('so_pine_mid_s4', 19.2, 9.2, 3.4),
    // South & SE logging forest grove
    makePine('so_pine_sw_1', -24.5, 24.5, 3.7),
    makePine('so_pine_s_1', -5.5, 25.2, 3.6),
    makePine('so_pine_se_1', 10.5, 24.8, 3.5),
    makePine('so_pine_se_2', 24.5, 23.5, 3.7),

    // --- Central Icy Highway Overturned Teal Bus Wreck ---
    {
      id: 'so_bus_wreck',
      kind: 'bus_teal',
      material: 'metal',
      x: -4.5,
      z: 0.5,
      halfW: 5.2,
      halfD: 1.55,
      height: 2.75,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },

    // --- North Heated Red-Brick Outpost (x in [-6.0, 4.0], z in [-25.5, -17.0], 2.4m south doorway) ---
    {
      id: 'so_north_wall_n',
      kind: 'brick_wall',
      material: 'brick',
      x: -1.0,
      z: -25.2,
      halfW: 5.0,
      halfD: 0.3,
      height: 2.8,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_north_wall_w',
      kind: 'brick_wall',
      material: 'brick',
      x: -5.7,
      z: -21.25,
      halfW: 0.3,
      halfD: 4.25,
      height: 2.8,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_north_wall_e',
      kind: 'brick_wall',
      material: 'brick',
      x: 3.7,
      z: -21.25,
      halfW: 0.3,
      halfD: 4.25,
      height: 2.8,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_north_wall_s_left',
      kind: 'brick_wall',
      material: 'brick',
      x: -4.1,
      z: -17.3,
      halfW: 1.9,
      halfD: 0.3,
      height: 2.8,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_north_wall_s_right',
      kind: 'brick_wall',
      material: 'brick',
      x: 2.1,
      z: -17.3,
      halfW: 1.9,
      halfD: 0.3,
      height: 2.8,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },

    // --- East Heated Red-Brick Outpost (x in [24.0, 34.0], z in [-4.5, 4.5], 2.4m west doorway) ---
    {
      id: 'so_east_wall_n',
      kind: 'brick_wall',
      material: 'brick',
      x: 29.0,
      z: -4.2,
      halfW: 5.0,
      halfD: 0.3,
      height: 2.8,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_east_wall_s',
      kind: 'brick_wall',
      material: 'brick',
      x: 29.0,
      z: 4.2,
      halfW: 5.0,
      halfD: 0.3,
      height: 2.8,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_east_wall_e',
      kind: 'brick_wall',
      material: 'brick',
      x: 33.7,
      z: 0.0,
      halfW: 0.3,
      halfD: 4.5,
      height: 2.8,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_east_wall_w_top',
      kind: 'brick_wall',
      material: 'brick',
      x: 24.3,
      z: -2.85,
      halfW: 0.3,
      halfD: 1.65,
      height: 2.8,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_east_wall_w_bot',
      kind: 'brick_wall',
      material: 'brick',
      x: 24.3,
      z: 2.85,
      halfW: 0.3,
      halfD: 1.65,
      height: 2.8,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },

    // --- Logging Lumber Stacks & Supply Containers (North / Center / South Lanes) ---
    {
      id: 'so_lumber_nw',
      kind: 'cargo_stack',
      material: 'wood',
      x: -22.0,
      z: -15.2,
      halfW: 2.4,
      halfD: 1.3,
      height: 2.3,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_lumber_ne',
      kind: 'cargo_stack',
      material: 'wood',
      x: 16.5,
      z: -15.8,
      halfW: 2.4,
      halfD: 1.3,
      height: 2.3,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_cont_n_supply',
      kind: 'container_rust',
      material: 'metal',
      x: 9.5,
      z: -14.8,
      halfW: 1.35,
      halfD: 3.2,
      height: 2.7,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_cont_mid_e',
      kind: 'container_yellow',
      material: 'metal',
      x: 14.5,
      z: 2.2,
      halfW: 3.4,
      halfD: 1.35,
      height: 2.7,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_lumber_mid_w',
      kind: 'cargo_stack',
      material: 'wood',
      x: -18.5,
      z: -1.8,
      halfW: 2.2,
      halfD: 1.4,
      height: 2.3,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_cont_sw_camp',
      kind: 'container_yellow',
      material: 'metal',
      x: -21.5,
      z: 16.8,
      halfW: 3.4,
      halfD: 1.35,
      height: 2.7,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_lumber_s_mid',
      kind: 'cargo_stack',
      material: 'wood',
      x: -6.5,
      z: 18.2,
      halfW: 2.6,
      halfD: 1.4,
      height: 2.3,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_cont_se_camp',
      kind: 'container_rust',
      material: 'metal',
      x: 11.5,
      z: 16.5,
      halfW: 3.4,
      halfD: 1.35,
      height: 2.7,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },
    {
      id: 'so_lumber_se_yard',
      kind: 'cargo_stack',
      material: 'wood',
      x: 27.0,
      z: 11.2,
      halfW: 2.4,
      halfD: 1.4,
      height: 2.3,
      blocksSight: true,
      blocksBullet: true,
      blocksMove: true,
    },

    // --- Half-Height Snow-Dusted Sandbag Checkpoints ---
    {
      id: 'so_sb_bus_e',
      kind: 'sandbag',
      material: 'earth',
      x: 3.2,
      z: -2.2,
      halfW: 0.45,
      halfD: 1.6,
      height: 1.1,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
    {
      id: 'so_sb_bus_s',
      kind: 'sandbag',
      material: 'earth',
      x: -4.5,
      z: 5.2,
      halfW: 1.8,
      halfD: 0.45,
      height: 1.1,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
    {
      id: 'so_sb_north_lane',
      kind: 'sandbag',
      material: 'earth',
      x: -8.5,
      z: -12.8,
      halfW: 1.6,
      halfD: 0.45,
      height: 1.1,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
    {
      id: 'so_sb_east_gate',
      kind: 'sandbag',
      material: 'earth',
      x: 19.5,
      z: -3.2,
      halfW: 0.45,
      halfD: 1.5,
      height: 1.1,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
    {
      id: 'so_sb_south_camp',
      kind: 'sandbag',
      material: 'earth',
      x: 2.5,
      z: 14.0,
      halfW: 1.6,
      halfD: 0.45,
      height: 1.1,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },

    // --- Campfire Warmth Hubs (low point obstacle: blocksMove only) ---
    {
      id: 'so_campfire_west',
      kind: 'campfire',
      material: 'wood',
      x: -32.2,
      z: -2.5,
      halfW: 0.6,
      halfD: 0.6,
      height: 0.7,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
    {
      id: 'so_campfire_west_s',
      kind: 'campfire',
      material: 'wood',
      x: -32.2,
      z: 2.8,
      halfW: 0.6,
      halfD: 0.6,
      height: 0.7,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
    {
      id: 'so_campfire_north',
      kind: 'campfire',
      material: 'wood',
      x: -1.0,
      z: -14.2,
      halfW: 0.6,
      halfD: 0.6,
      height: 0.7,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
    {
      id: 'so_campfire_east',
      kind: 'campfire',
      material: 'wood',
      x: 21.2,
      z: -1.5,
      halfW: 0.6,
      halfD: 0.6,
      height: 0.7,
      blocksSight: false,
      blocksBullet: false,
      blocksMove: true,
    },
  ];
}

function createDoors(): DoorEntity[] {
  return [
    {
      id: 'so_door_north',
      label: '铁门',
      x: -1.0,
      z: -17.3,
      halfW: 1.2,
      halfD: 0.22,
      height: 2.6,
      open: false,
      openAnim: 0,
      axis: 'x',
    },
    {
      id: 'so_door_east',
      label: '铁门',
      x: 24.3,
      z: 0.0,
      halfW: 0.22,
      halfD: 1.2,
      height: 2.6,
      open: false,
      openAnim: 0,
      axis: 'z',
      lockedKeyId: 'port_key',
      unlocked: false,
    },
  ];
}

function createRoofZones(): RoofZone[] {
  return [
    {
      id: 'so_roof_north',
      minX: -6.0,
      maxX: 4.0,
      minZ: -25.5,
      maxZ: -17.0,
      roofY: 2.85,
    },
    {
      id: 'so_roof_east',
      minX: 24.0,
      maxX: 34.0,
      minZ: -4.5,
      maxZ: 4.5,
      roofY: 2.85,
    },
  ];
}

function createContainers(rng: SeededRng): LootContainer[] {
  const normalPool: readonly ItemKind[] = ['wrench', 'nut', 'battery', 'biscuit', 'ketchup', 'bandage'];
  const goldNorth: ItemKind = rng.next() < 0.5 ? 'gold_egg' : 'gpu_card';

  return [
    // 1. West-North logging trail starter crate
    makeContainer('so_crate_west_north', 'wood_crate', '木箱', -28.0, -13.0, 0, [
      makeSlot('so_crate_west_north_0', 'cash', rng.int(55, 110)),
      makeSlot('so_crate_west_north_1', 'bandage', 1),
      makeSlot('so_crate_west_north_2', rng.pick(normalPool), 1),
    ]),

    // 2. West-South logging trail starter crate
    makeContainer('so_crate_west_south', 'wood_crate', '旧木箱', -28.0, 14.5, 0, [
      makeSlot('so_crate_west_south_0', 'cash', rng.int(55, 110)),
      makeSlot('so_crate_west_south_1', 'biscuit', 1),
      makeSlot('so_crate_west_south_2', rng.pick(normalPool), 1),
    ]),

    // 3. Beside central overturned teal bus wreck — deterministic wrench & battery
    makeContainer('so_toolbox_bus', 'toolbox', '工具箱', -4.5, -3.2, -Math.PI * 0.5, [
      makeSlot('so_toolbox_bus_0', 'wrench', 1),
      makeSlot('so_toolbox_bus_1', 'battery', 1),
      makeSlot('so_toolbox_bus_2', 'cash', rng.int(70, 140)),
      makeSlot('so_toolbox_bus_3', 'nut', 1),
    ]),

    // 4. Central highway ambush military box
    makeContainer('so_milbox_bus', 'military_box', '军资箱', 2.8, 3.2, Math.PI, [
      makeSlot('so_milbox_bus_0', 'medkit', 1),
      makeSlot('so_milbox_bus_1', 'grenade', 1),
      makeSlot('so_milbox_bus_2', 'cash', rng.int(120, 215)),
      makeSlot('so_milbox_bus_3', rng.next() < 0.4 ? 'armor_1' : 'battery', 1),
    ]),

    // 5. Deep NW snow pine cache
    makeContainer('so_crate_nw_woods', 'wood_crate', '木箱', -20.5, -24.5, Math.PI * 0.5, [
      makeSlot('so_crate_nw_woods_0', 'cash', rng.int(65, 125)),
      makeSlot('so_crate_nw_woods_1', 'ketchup', 1),
      makeSlot('so_crate_nw_woods_2', rng.pick(normalPool), 1),
    ]),

    // 6. Inside North Heated Outpost — guaranteed gold safe
    makeContainer('so_safe_north', 'safe', '保险柜', -1.0, -23.0, Math.PI * 0.5, [
      makeSlot('so_safe_north_0', 'cash', rng.int(220, 380)),
      makeSlot('so_safe_north_1', goldNorth, 1),
      makeSlot('so_safe_north_2', 'medkit', 1),
      makeSlot('so_safe_north_3', 'radio', 1),
    ]),

    // 7. Inside North Heated Outpost — deterministic wrench & battery toolbox
    makeContainer('so_toolbox_north', 'toolbox', '工具箱', 1.8, -22.5, Math.PI, [
      makeSlot('so_toolbox_north_0', 'wrench', 1),
      makeSlot('so_toolbox_north_1', 'battery', 1),
      makeSlot('so_toolbox_north_2', 'cash', rng.int(75, 145)),
    ]),

    // 8. NE logging ridge supply crate
    makeContainer('so_crate_ne_ridge', 'wood_crate', '货箱', 18.5, -21.5, Math.PI * 0.5, [
      makeSlot('so_crate_ne_ridge_0', 'cash', rng.int(65, 130)),
      makeSlot('so_crate_ne_ridge_1', 'bandage', 1),
      makeSlot('so_crate_ne_ridge_2', rng.pick(normalPool), 1),
    ]),

    // 9. Mid-north timber checkpoint military box
    makeContainer('so_milbox_mid_n', 'military_box', '军资箱', 13.5, -10.8, Math.PI, [
      makeSlot('so_milbox_mid_n_0', 'medkit', 1),
      makeSlot('so_milbox_mid_n_1', 'cash', rng.int(120, 210)),
      makeSlot('so_milbox_mid_n_2', rng.next() < 0.35 ? 'port_key' : 'armor_1', 1),
    ]),

    // 10. Inside East Heated Outpost Vault — guaranteed gold_egg + armor_3
    makeContainer('so_safe_east', 'safe', '保险柜', 31.2, 0.0, Math.PI, [
      makeSlot('so_safe_east_0', 'cash', rng.int(220, 380)),
      makeSlot('so_safe_east_1', 'gold_egg', 1),
      makeSlot('so_safe_east_2', 'armor_3', 1),
      makeSlot('so_safe_east_3', 'radio', 1),
    ]),

    // 11. Inside East Heated Outpost — military box
    makeContainer('so_milbox_east_in', 'military_box', '军资箱', 29.2, -2.5, Math.PI * 0.5, [
      makeSlot('so_milbox_east_in_0', 'medkit', 1),
      makeSlot('so_milbox_east_in_1', 'cash', rng.int(130, 225)),
      makeSlot('so_milbox_east_in_2', rng.next() < 0.45 ? 'gpu_card' : 'battery', 1),
    ]),

    // 12. South lumber camp toolbox — deterministic wrench & battery
    makeContainer('so_toolbox_lumber', 'toolbox', '工具箱', -13.5, 22.0, -Math.PI * 0.5, [
      makeSlot('so_toolbox_lumber_0', 'wrench', 1),
      makeSlot('so_toolbox_lumber_1', 'battery', 1),
      makeSlot('so_toolbox_lumber_2', 'cash', rng.int(70, 135)),
    ]),

    // 13. South track mid wood crate
    makeContainer('so_crate_south_mid', 'wood_crate', '木箱', 2.0, 17.5, -Math.PI * 0.5, [
      makeSlot('so_crate_south_mid_0', 'cash', rng.int(60, 120)),
      makeSlot('so_crate_south_mid_1', 'biscuit', 1),
      makeSlot('so_crate_south_mid_2', rng.pick(normalPool), 1),
    ]),

    // 14. SE lumberyard military box
    makeContainer('so_milbox_se_camp', 'military_box', '军资箱', 17.0, 19.5, Math.PI, [
      makeSlot('so_milbox_se_camp_0', 'medkit', 1),
      makeSlot('so_milbox_se_camp_1', 'grenade', 1),
      makeSlot('so_milbox_se_camp_2', 'cash', rng.int(125, 215)),
      makeSlot('so_milbox_se_camp_3', rng.next() < 0.35 ? 'port_key' : 'radio', 1),
    ]),

    // 15. East snow drift crate
    makeContainer('so_crate_east_snow', 'wood_crate', '旧木箱', 27.5, 15.5, Math.PI, [
      makeSlot('so_crate_east_snow_0', 'cash', rng.int(65, 130)),
      makeSlot('so_crate_east_snow_1', 'nut', 1),
      makeSlot('so_crate_east_snow_2', rng.pick(normalPool), 1),
    ]),
  ];
}

function createBarrels(): ExplosiveBarrel[] {
  const mk = (id: string, x: number, z: number): ExplosiveBarrel => ({
    id,
    x,
    z,
    radius: 0.48,
    hp: 35,
    maxHp: 35,
    exploded: false,
    explodeAnim: 0,
  });
  return [
    mk('so_barrel_bus_1', 1.5, 0.5),
    mk('so_barrel_bus_2', 1.5, 3.0),
    mk('so_barrel_north', 4.2, -14.5),
    mk('so_barrel_east', 21.2, 2.2),
    mk('so_barrel_south', -11.0, 16.5),
  ];
}

function createExtractionZones(): ExtractionZone[] {
  return [
    // 1. NE Ridge Extraction (wall-clear >= 5.5m)
    {
      id: 'so_extract_ne',
      x: 35.5,
      z: -24.5,
      radius: 2.0,
      active: true,
    },
    // 2. East Lumber Gate Extraction (wall-clear >= 3.8m)
    {
      id: 'so_extract_east',
      x: 37.2,
      z: -10.5,
      radius: 2.0,
      active: true,
    },
    // 3. SE Frozen Creek Extraction (wall-clear >= 5.5m)
    {
      id: 'so_extract_se',
      x: 35.5,
      z: 24.5,
      radius: 2.1,
      active: true,
    },
  ];
}

function createInitialEnemies(): EnemyEntity[] {
  return [
    // Guard Goose winter outpost patrol squad
    {
      id: 'so_guard_1',
      faction: 'guard_goose',
      x: 8.5,
      z: -1.8,
      vx: 0,
      vz: 0,
      yaw: Math.PI,
      hp: 90,
      maxHp: 90,
      alive: true,
      state: 'patrol',
      alertTimer: 0,
      fireCooldown: 0.4,
      hitFlashTimer: 0,
      honkCooldown: 0,
      waypoints: [
        { x: 8.5, z: -1.8 },
        { x: 3.5, z: -1.8 },
        { x: 3.5, z: -12.0 },
        { x: 8.5, z: -12.0 },
      ],
      waypointIndex: 1,
      investigateTarget: null,
      targetEntityId: null,
      visibleToPlayer: false,
      lootDropId: null,
    },
    {
      id: 'so_guard_2',
      faction: 'guard_goose',
      x: 19.5,
      z: 4.5,
      vx: 0,
      vz: 0,
      yaw: Math.PI,
      hp: 90,
      maxHp: 90,
      alive: true,
      state: 'patrol',
      alertTimer: 0,
      fireCooldown: 0.45,
      hitFlashTimer: 0,
      honkCooldown: 0,
      waypoints: [
        { x: 19.5, z: 4.5 },
        { x: 19.5, z: -5.5 },
        { x: 13.0, z: -5.5 },
        { x: 13.0, z: 4.5 },
      ],
      waypointIndex: 1,
      investigateTarget: null,
      targetEntityId: null,
      visibleToPlayer: false,
      lootDropId: null,
    },
    {
      id: 'so_guard_3',
      faction: 'guard_goose',
      x: 15.0,
      z: 12.2,
      vx: 0,
      vz: 0,
      yaw: Math.PI,
      hp: 90,
      maxHp: 90,
      alive: true,
      state: 'patrol',
      alertTimer: 0,
      fireCooldown: 0.45,
      hitFlashTimer: 0,
      honkCooldown: 0,
      waypoints: [
        { x: 15.0, z: 12.2 },
        { x: 2.0, z: 12.2 },
        { x: 2.0, z: 6.2 },
        { x: 15.0, z: 6.2 },
      ],
      waypointIndex: 1,
      investigateTarget: null,
      targetEntityId: null,
      visibleToPlayer: false,
      lootDropId: null,
    },
    {
      id: 'so_guard_4',
      faction: 'guard_goose',
      x: 5.8,
      z: -19.5,
      vx: 0,
      vz: 0,
      yaw: 0,
      hp: 90,
      maxHp: 90,
      alive: true,
      state: 'patrol',
      alertTimer: 0,
      fireCooldown: 0.45,
      hitFlashTimer: 0,
      honkCooldown: 0,
      waypoints: [
        { x: 5.8, z: -19.5 },
        { x: 13.8, z: -19.5 },
        { x: 13.8, z: -9.8 },
        { x: 5.8, z: -9.8 },
      ],
      waypointIndex: 1,
      investigateTarget: null,
      targetEntityId: null,
      visibleToPlayer: false,
      lootDropId: null,
    },
    {
      id: 'so_guard_5',
      faction: 'guard_goose',
      x: 22.5,
      z: 16.5,
      vx: 0,
      vz: 0,
      yaw: 0,
      hp: 90,
      maxHp: 90,
      alive: true,
      state: 'patrol',
      alertTimer: 0,
      fireCooldown: 0.45,
      hitFlashTimer: 0,
      honkCooldown: 0,
      waypoints: [
        { x: 22.5, z: 16.5 },
        { x: 32.5, z: 16.5 },
        { x: 32.5, z: 7.5 },
        { x: 22.5, z: 7.5 },
      ],
      waypointIndex: 1,
      investigateTarget: null,
      targetEntityId: null,
      visibleToPlayer: false,
      lootDropId: null,
    },

    // Stray Dog snowfield pack (actively clashing with guards around central bus & logging trails!)
    {
      id: 'so_dog_1',
      faction: 'stray_dog',
      x: -4.5,
      z: -4.2,
      vx: 0,
      vz: 0,
      yaw: 0,
      hp: 85,
      maxHp: 85,
      alive: true,
      state: 'patrol',
      alertTimer: 0,
      fireCooldown: 0.4,
      hitFlashTimer: 0,
      honkCooldown: 0,
      waypoints: [
        { x: -4.5, z: -4.2 },
        { x: 6.5, z: -4.2 },
        { x: 6.5, z: 4.8 },
        { x: -4.5, z: 4.8 },
      ],
      waypointIndex: 1,
      investigateTarget: null,
      targetEntityId: null,
      visibleToPlayer: false,
      lootDropId: null,
    },
    {
      id: 'so_dog_2',
      faction: 'stray_dog',
      x: -11.5,
      z: 12.5,
      vx: 0,
      vz: 0,
      yaw: 0,
      hp: 85,
      maxHp: 85,
      alive: true,
      state: 'patrol',
      alertTimer: 0,
      fireCooldown: 0.45,
      hitFlashTimer: 0,
      honkCooldown: 0,
      waypoints: [
        { x: -11.5, z: 12.5 },
        { x: 4.5, z: 12.5 },
        { x: 4.5, z: 5.5 },
        { x: -11.5, z: 5.5 },
      ],
      waypointIndex: 1,
      investigateTarget: null,
      targetEntityId: null,
      visibleToPlayer: false,
      lootDropId: null,
    },
    {
      id: 'so_dog_3',
      faction: 'stray_dog',
      x: -12.5,
      z: -12.5,
      vx: 0,
      vz: 0,
      yaw: 0,
      hp: 85,
      maxHp: 85,
      alive: true,
      state: 'patrol',
      alertTimer: 0,
      fireCooldown: 0.45,
      hitFlashTimer: 0,
      honkCooldown: 0,
      waypoints: [
        { x: -12.5, z: -12.5 },
        { x: 4.5, z: -12.5 },
        { x: 4.5, z: -5.5 },
        { x: -12.5, z: -5.5 },
      ],
      waypointIndex: 1,
      investigateTarget: null,
      targetEntityId: null,
      visibleToPlayer: false,
      lootDropId: null,
    },
    {
      id: 'so_dog_4',
      faction: 'stray_dog',
      x: -16.5,
      z: 20.5,
      vx: 0,
      vz: 0,
      yaw: 0,
      hp: 85,
      maxHp: 85,
      alive: true,
      state: 'patrol',
      alertTimer: 0,
      fireCooldown: 0.45,
      hitFlashTimer: 0,
      honkCooldown: 0,
      waypoints: [
        { x: -16.5, z: 20.5 },
        { x: -1.5, z: 21.5 },
        { x: 8.5, z: 21.5 },
        { x: -16.5, z: 20.5 },
      ],
      waypointIndex: 1,
      investigateTarget: null,
      targetEntityId: null,
      visibleToPlayer: false,
      lootDropId: null,
    },

    // Named Boss: 雪岭猎手 (Snow Sniper) — overlooks eastern ridge & ice lake, 0.85s red laser sniper telegraph
    {
      id: 'boss_snow_sniper',
      faction: 'guard_goose',
      x: 21.5,
      z: -10.5,
      vx: 0,
      vz: 0,
      yaw: Math.PI,
      hp: 260,
      maxHp: 260,
      alive: true,
      state: 'patrol',
      alertTimer: 0,
      fireCooldown: 0.6,
      hitFlashTimer: 0,
      honkCooldown: 0,
      waypoints: [
        { x: 21.5, z: -10.5 },
        { x: 21.5, z: -5.5 },
        { x: 27.5, z: -5.5 },
        { x: 27.5, z: -10.5 },
      ],
      waypointIndex: 1,
      investigateTarget: null,
      targetEntityId: null,
      visibleToPlayer: false,
      lootDropId: null,
      isBoss: true,
      bossKind: 'snow_sniper',
      bossName: '雪岭猎手',
      telegraphType: null,
      telegraphTimer: 0,
      telegraphMaxTimer: 0,
      specialCooldown: 3.0,
    },
  ];
}

export function getSnowOutpostSurfaceAt(x: number, z: number): GroundSurface {
  // Inside North Heated Brick Outpost
  if (x >= -6.0 && x <= 4.0 && z >= -25.5 && z <= -17.0) {
    return 'indoor';
  }
  // Inside East Heated Brick Outpost
  if (x >= 24.0 && x <= 34.0 && z >= -4.5 && z <= 4.5) {
    return 'indoor';
  }
  // West spawn-viewport crystal frozen ice ponds (visible within <=12m of spawn!)
  const westPondNDx = (x + 32.5) / 4.6;
  const westPondNDz = (z + 10.2) / 3.0;
  if (westPondNDx * westPondNDx + westPondNDz * westPondNDz <= 1.0) {
    return 'ice';
  }
  const westPondEDx = (x + 23.8) / 3.8;
  const westPondEDz = (z + 1.2) / 3.4;
  if (westPondEDx * westPondEDx + westPondEDz * westPondEDz <= 1.0) {
    return 'ice';
  }
  // Central icy logging asphalt highway
  if (x >= -26.5 && x <= 24.0 && z >= -4.5 && z <= 4.5) {
    return 'asphalt';
  }
  // Contiguous central frozen ice lake & northern frozen pond (inertial sliding physics)
  const lakeDx = (x - 4.0) / 10.5;
  const lakeDz = (z - 8.2) / 3.6;
  if (lakeDx * lakeDx + lakeDz * lakeDz <= 1.0) {
    return 'ice';
  }
  const pondDx = (x - 14.0) / 7.0;
  const pondDz = (z + 7.5) / 2.8;
  if (pondDx * pondDx + pondDz * pondDz <= 1.0) {
    return 'ice';
  }
  // North timber ridge mud-snow track
  if (x >= -30.0 && x <= 36.0 && z >= -15.5 && z <= -10.5) {
    return 'dirt';
  }
  // South lumberyard mud-snow track
  if (x >= -30.0 && x <= 36.0 && z >= 12.0 && z <= 17.5) {
    return 'dirt';
  }
  // Connecting logging cross-trails
  if (
    ((x >= -16.5 && x <= -11.5) || (x >= 11.5 && x <= 16.5)) &&
    z >= -15.5 &&
    z <= 17.5
  ) {
    return 'dirt';
  }
  // Vast winter snowfield (grass renders as snow ground)
  return 'grass';
}

export function createSnowOutpostMap(seed: number): MapDef {
  const rng = new SeededRng(seed);
  return {
    id: 'snow_outpost',
    mode: 'raid',
    width: MAP_WIDTH,
    depth: MAP_DEPTH,
    tileSize: TILE_SIZE,
    playerSpawn: { x: -35.5, z: 0.0 },
    obstacles: createObstacles(),
    doors: createDoors(),
    roofZones: createRoofZones(),
    containers: createContainers(rng),
    barrels: createBarrels(),
    extractionZones: createExtractionZones(),
    stations: [],
    initialEnemies: createInitialEnemies(),
    getSurfaceAt: getSnowOutpostSurfaceAt,
  };
}
