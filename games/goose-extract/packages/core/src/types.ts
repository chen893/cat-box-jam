/**
 * Pure ES2017 deterministic simulation contracts for 《暴躁大鹅摸金 (Goose Extract)》.
 * ZERO DOM, ZERO Three.js, ZERO Math.random / Date.now.
 */

export type Vec2 = {
  x: number;
  z: number;
};

export type MapId =
  | 'hideout_yard'
  | 'bus_alley'
  | 'freight_yard'
  | 'desert_depot'
  | 'snow_outpost';
export type RaidMapId = Exclude<MapId, 'hideout_yard'>;
export type MapMode = 'hideout' | 'raid';
export type HideoutStationKind = 'stash' | 'workbench' | 'merchant' | 'deploy_gate' | 'mirror';
export type WeaponId = 'short_rifle' | 'pump_shotgun' | 'smg' | 'dmr';
export type WeaponModId = 'optic' | 'ext_mag' | 'silencer';
export type ArmorTier = 0 | 1 | 2 | 3;
export type KeyItemId = 'office_key' | 'port_key';
export type BossKind = 'captain_goose' | 'harbor_juggernaut' | 'desert_bandit' | 'snow_sniper';
export type BossTelegraphType = 'charge' | 'grenade' | 'sniper';
export type FeatherColorId = 'snow' | 'cream' | 'charcoal' | 'gold_plume';
export type HelmetStyleId = 'steel' | 'hardhat' | 'bucket' | 'boss_crown' | 'nvg';

export type TrophyId =
  | 'gold_egg'
  | 'gpu_card'
  | 'office_key'
  | 'port_key'
  | 'captain_goose'
  | 'harbor_juggernaut'
  | 'desert_bandit'
  | 'snow_sniper';

export interface TrophyDef {
  readonly id: TrophyId;
  readonly kind: 'loot' | 'boss';
  /** Strictly <= 4 CJK chars */
  readonly label: string;
  readonly itemId?: ItemKind;
  readonly bossKind?: BossKind;
}

export interface WeaponMods {
  optic: boolean;
  extMag: boolean;
  silencer: boolean;
}

export interface CosmeticLoadout {
  featherColor: FeatherColorId;
  helmetStyle: HelmetStyleId;
}

export interface HideoutStationDef {
  id: string;
  kind: HideoutStationKind;
  /** Strictly <= 4 CJK chars */
  label: string;
  /** Strictly <= 2 CJK chars */
  actionLabel: string;
  x: number;
  z: number;
  radius: number;
}

export interface LoadoutConfig {
  /** Monotonic persisted run identifier minted by the session layer */
  runId?: string;
  bagMaxSlots?: number;
  safeboxMaxSlots?: number;
  weaponId?: WeaponId;
  mods?: Partial<WeaponMods>;
  armorTier?: ArmorTier;
  armorDurability?: number;
  grenades?: number;
  carriedKeys?: KeyItemId[];
  carriedMedkits?: number;
  cosmetic?: CosmeticLoadout;
}

export type UpgradeRecipeId =
  | 'bag_expand_12'
  | 'unlock_shotgun'
  | 'safebox_expand_2'
  | 'stash_expand_24';

export interface UpgradeRecipeDef {
  id: UpgradeRecipeId;
  /** Strictly <= 4 CJK chars */
  label: string;
  /** Material requirement */
  materialItemId: ItemKind;
  materialCount: number;
  /** Universal cash fallback cost */
  cashFallbackCost: number;
  /** Optional target capacity for bag/safebox/stash */
  targetBagSlots?: number;
  targetSafeboxSlots?: number;
  targetStashCapacity?: number;
}

export type GoalId =
  | 'bring_wrench'
  | 'bring_gold'
  | 'kill_captain'
  | 'unlock_freight_vault'
  | 'kill_bandit'
  | 'kill_sniper';

export interface GoalDef {
  id: GoalId;
  /** Strictly <= 12 CJK chars */
  summary: string;
  requiredItemId?: ItemKind;
  requiredRarity?: ItemRarity;
  requiredBossKind?: BossKind;
  requiredVaultMapId?: RaidMapId;
  requiredCount: number;
  rewardCash: number;
}

export type MerchantOfferId =
  | 'buy_armor_1'
  | 'buy_armor_2'
  | 'buy_armor_3'
  | 'buy_grenade_pack'
  | 'buy_medkit'
  | 'buy_office_key'
  | 'buy_port_key'
  | 'buy_smg'
  | 'buy_dmr'
  | 'buy_optic'
  | 'buy_ext_mag'
  | 'buy_silencer';

export type MerchantOfferCategory = 'gear' | 'supply' | 'weapon' | 'mod';

export interface MerchantOfferDef {
  id: MerchantOfferId;
  /** Strictly <= 4 CJK chars */
  label: string;
  category: MerchantOfferCategory;
  /** Strictly > sell value of item(s) to guarantee zero arbitrage */
  price: number;
  itemId?: ItemKind;
  quantity?: number;
  armorTier?: Exclude<ArmorTier, 0>;
  weaponId?: WeaponId;
  modId?: WeaponModId;
}

export type GroundSurface = 'grass' | 'asphalt' | 'dirt' | 'indoor' | 'ice';

export type ObstacleKind =
  | 'concrete_wall'
  | 'brick_wall'
  | 'container_yellow'
  | 'container_rust'
  | 'bus_teal'
  | 'sandbag'
  | 'cargo_stack'
  | 'pine_tree'
  | 'chain_fence'
  | 'gantry_pillar'
  | 'fuel_canopy'
  | 'campfire';

export type SurfaceMaterial = 'metal' | 'brick' | 'wood' | 'earth';

export interface ObstacleBox {
  id: string;
  kind: ObstacleKind;
  material: SurfaceMaterial;
  /** Center X in meters */
  x: number;
  /** Center Z in meters */
  z: number;
  /** Half width along X (meters) */
  halfW: number;
  /** Half depth along Z (meters) */
  halfD: number;
  /** Full physical height in meters: full wall ~2.6-2.8m, half cover ~1.1m */
  height: number;
  /** Blocks visibility cone and enemy line of sight */
  blocksSight: boolean;
  /** Blocks bullets completely (full wall) vs partial cover (half cover) */
  blocksBullet: boolean;
  /** Blocks walking collision */
  blocksMove: boolean;
  /** Optional Y rotation in radians (axis-aligned boxes keep 0 for exact AABB collision) */
  rotationY?: number;
}

export interface ExplosiveBarrel {
  id: string;
  x: number;
  z: number;
  radius: number;
  hp: number;
  maxHp: number;
  exploded: boolean;
  /** 0..1 explosion blast visual timer once exploded */
  explodeAnim: number;
}

export interface ThrownGrenade {
  id: string;
  ownerFaction: FactionId;
  x: number;
  z: number;
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  fuseTimer: number;
  maxFuse: number;
  radius: number;
  exploded: boolean;
}

export interface DoorEntity {
  id: string;
  label: string;
  /** Center X/Z in meters */
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
  open: boolean;
  /** Smooth animation 0 = closed, 1 = open */
  openAnim: number;
  /** Hinge orientation for renderer swing */
  axis: 'x' | 'z';
  /** Optional vault lock requiring a matching key item */
  lockedKeyId?: KeyItemId;
  /** True once unlocked by consuming the matching key */
  unlocked?: boolean;
}

export interface RoofZone {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  roofY: number;
}

export type ItemRarity = 'normal' | 'gold';

export type ItemKind =
  | 'cash'
  | 'bandage'
  | 'medkit'
  | 'wrench'
  | 'nut'
  | 'battery'
  | 'biscuit'
  | 'ketchup'
  | 'radio'
  | 'gold_egg'
  | 'gpu_card'
  | 'office_key'
  | 'port_key'
  | 'grenade'
  | 'armor_1'
  | 'armor_2'
  | 'armor_3';

export interface ItemDef {
  id: ItemKind;
  /** Strictly <= 4 CJK characters */
  name: string;
  rarity: ItemRarity;
  /** Base stash sell value in cash (strictly < merchant buy price) */
  value: number;
  healAmount?: number;
  /** Goes directly to wallet, never occupies a bag slot */
  isCurrency?: boolean;
  /** Key item used to unlock vault doors */
  isKey?: boolean;
  /** Armor tier granted if equipped/looted */
  armorTier?: Exclude<ArmorTier, 0>;
  /** Throwable grenade item */
  isGrenade?: boolean;
  /** Reveal duration in seconds (two-beat: normal 0.28s, gold 0.78s) */
  revealSec: number;
}

export interface LootSlot {
  uid: string;
  itemId: ItemKind;
  count: number;
  /** 0..1 reveal progress; >= 1 means revealed and immediately takeable */
  revealProgress: number;
  revealed: boolean;
  taken: boolean;
}

export type ContainerKind = 'wood_crate' | 'toolbox' | 'military_box' | 'safe';

export interface LootContainer {
  id: string;
  kind: ContainerKind;
  /** Strictly <= 4 CJK characters */
  label: string;
  x: number;
  z: number;
  /** Facing angle for lid opening */
  yaw: number;
  openedOnce: boolean;
  lidOpenAnim: number;
  slots: LootSlot[];
}

export interface BagItem {
  uid: string;
  itemId: ItemKind;
  count: number;
}

export interface ExtractionZone {
  id: string;
  x: number;
  z: number;
  radius: number;
  active: boolean;
}

export type FactionId = 'player' | 'guard_goose' | 'stray_dog';

export type AiState = 'patrol' | 'alert' | 'cover_fire' | 'faction_clash' | 'retreat';

export interface EnemyEntity {
  id: string;
  faction: Exclude<FactionId, 'player'>;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  state: AiState;
  alertTimer: number;
  fireCooldown: number;
  hitFlashTimer: number;
  honkCooldown: number;
  /** Waypoint patrol path */
  waypoints: Vec2[];
  waypointIndex: number;
  investigateTarget: Vec2 | null;
  targetEntityId: string | null;
  /** Computed strictly by core visibility polygon + door occlusion */
  visibleToPlayer: boolean;
  /** Drop container spawned upon death */
  lootDropId: string | null;
  /** Optional named Boss properties (at most 1 Boss per raid map) */
  isBoss?: boolean;
  bossKind?: BossKind;
  /** Strictly <= 4 CJK chars */
  bossName?: string;
  telegraphType?: BossTelegraphType | null;
  telegraphTimer?: number;
  telegraphMaxTimer?: number;
  telegraphTargetX?: number;
  telegraphTargetZ?: number;
  specialCooldown?: number;
}

export interface Projectile {
  id: string;
  ownerId: string;
  faction: FactionId;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  vx: number;
  vz: number;
  damage: number;
  ttl: number;
  alive: boolean;
  /** Optional high-crit multiplier (e.g. DMR or sniper) */
  critMultiplier?: number;
}

export interface SoundRipple {
  id: string;
  x: number;
  z: number;
  kind: 'footstep' | 'gunshot';
  faction: FactionId;
  /** Whether the sound source was occluded by a wall from the player */
  occludedFromPlayer: boolean;
  /** Whether the sound source was outside player's forward FOV cone or behind a wall (must render visual ripple!) */
  outsidePlayerFov?: boolean;
  age: number;
  maxAge: number;
  maxRadius: number;
}

export interface PlayerState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Facing / aim angle in radians (0 = +X, PI/2 = +Z) */
  aimYaw: number;
  /** World aim point on ground plane */
  aimX: number;
  aimZ: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  /** Active weapon, mods & cosmetic loadout */
  weaponId: WeaponId;
  mods: WeaponMods;
  cosmetic: CosmeticLoadout;
  /** Active armor state */
  armorTier: ArmorTier;
  armorDurability: number;
  armorMaxDurability: number;
  /** Throwable grenade stock */
  grenades: number;
  maxGrenades: number;
  /** Active magazine */
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadTimer: number;
  reloadDuration: number;
  fireCooldown: number;
  /** Current spread angle in degrees */
  spreadDeg: number;
  /** Time since last shot (for 90ms pause exponential recovery) */
  timeSinceShot: number;
  /** Dodge roll */
  rolling: boolean;
  rollTimer: number;
  rollDuration: number;
  rollCooldown: number;
  rollDirX: number;
  rollDirZ: number;
  /** Hit flash */
  hitFlashTimer: number;
  /** Active open container id or null */
  openContainerId: string | null;
  /** 3x3 = 9 (or 12 upgraded) bag slots */
  bagMaxSlots: number;
  bag: BagItem[];
  /** Secure safebox (1 or 2 slots) — survives defeat 100% */
  safeboxMaxSlots: number;
  safebox: BagItem[];
  /** Pocket cash */
  cash: number;
  /** Extraction hold timer 0..3.0 */
  extractTimer: number;
  extractDuration: number;
  extractZoneId: string | null;
  /** Inside which roof zone (for Bayer roof fade) */
  insideRoofZoneId: string | null;
  /** Surface currently standing on */
  surface: GroundSurface;
  /** Whether currently sliding on ice */
  onIce: boolean;
  /** Distance accumulated for footstep cadence */
  stepAccum: number;
  /** Sudden-stop impulse scalar for 2nd-order neck/helmet spring */
  stopImpulseX: number;
  stopImpulseZ: number;
}

export interface PlayerInput {
  moveX: number;
  moveZ: number;
  /** Aim world target (PC mouse) or aim direction offset (mobile right stick) */
  aimX: number;
  aimZ: number;
  firing: boolean;
  rollPressed: boolean;
  reloadPressed: boolean;
  interactPressed: boolean;
  healPressed: boolean;
  grenadePressed?: boolean;
}

export interface InteractPrompt {
  kind: 'container' | 'door' | HideoutStationKind;
  targetId: string;
  /** Strictly <= 2 CJK chars for action button (翻箱 / 开门 / 关门 / 开锁 / 仓库 / 整备 / 黑市 / 换装 / 出发) */
  actionLabel: string;
  x: number;
  z: number;
  lockedKeyId?: KeyItemId;
}

export interface AimRayHit {
  hitX: number;
  hitZ: number;
  distance: number;
  blocked: boolean;
}

export type SimEvent =
  | {
      type: 'shot_fired';
      faction: FactionId;
      weaponId?: WeaponId;
      silenced?: boolean;
      x: number;
      z: number;
      yaw: number;
      occluded: boolean;
      isPlayer: boolean;
    }
  | { type: 'dry_fire'; x: number; z: number }
  | { type: 'hit_wall'; x: number; z: number; nx: number; nz: number; material: SurfaceMaterial; isPlayer: boolean }
  | {
      type: 'hit_enemy';
      enemyId: string;
      faction?: Exclude<FactionId, 'player'>;
      x: number;
      z: number;
      damage: number;
      crit: boolean;
      killed: boolean;
      isPlayer: boolean;
    }
  | { type: 'hit_player'; x: number; z: number; damage: number; armorAbsorbed?: number; fromX?: number; fromZ?: number }
  | { type: 'armor_broken'; x: number; z: number }
  | { type: 'footstep'; faction: FactionId; x: number; z: number; surface: GroundSurface; occluded: boolean }
  | { type: 'goose_honk'; kind: 'alert' | 'hit' | 'crit' | 'dodge'; x: number; z: number; isPlayer: boolean; occluded?: boolean }
  | { type: 'dog_yelp'; x: number; z: number; occluded: boolean }
  | { type: 'door_toggled'; doorId: string; open: boolean; x: number; z: number }
  | { type: 'door_unlocked'; doorId: string; keyId: KeyItemId; mapId: MapId; x: number; z: number }
  | { type: 'door_locked_deny'; doorId: string; requiredKeyId: KeyItemId; x: number; z: number }
  | { type: 'container_opened'; containerId: string; kind: ContainerKind; x: number; z: number }
  | { type: 'loot_revealed'; containerId: string; slotUid: string; rarity: ItemRarity }
  | { type: 'loot_taken'; itemId: ItemKind; rarity: ItemRarity; isCurrency: boolean; value: number }
  | { type: 'barrel_exploded'; barrelId: string; x: number; z: number; radius: number }
  | { type: 'grenade_thrown'; ownerFaction: FactionId; x: number; z: number; targetX: number; targetZ: number }
  | { type: 'grenade_exploded'; x: number; z: number; radius: number }
  | {
      type: 'boss_telegraph';
      enemyId: string;
      bossKind: BossKind;
      telegraphType: BossTelegraphType;
      x: number;
      z: number;
      targetX: number;
      targetZ: number;
    }
  | { type: 'boss_defeated'; enemyId: string; bossKind: BossKind; bossName: string; x: number; z: number }
  | { type: 'storm_phase'; intensity: number }
  | { type: 'player_roll'; x: number; z: number; dirX: number; dirZ: number }
  | { type: 'player_heal'; amount: number }
  | { type: 'reload_start' }
  | { type: 'reload_done' }
  | { type: 'extract_tick'; secondsLeft: number }
  | { type: 'upgrade_stamp' }
  | { type: 'cash_sell'; amount: number }
  | { type: 'run_ended'; extracted: boolean };

export interface VisibilityPolygon {
  originX: number;
  originZ: number;
  aimYaw: number;
  sightRange: number;
  halfConeRad: number;
  footAuraRadius: number;
  /** Ordered polygon vertices around origin representing exact 2D obstacle-occluded visibility */
  vertices: Vec2[];
}

export interface RunSettlement {
  runId: string;
  extracted: boolean;
  durationSec: number;
  kills: number;
  /** Regular bag items (non-empty only when extracted === true) */
  items: BagItem[];
  /** Secure safebox items — ALWAYS returned to stash on both extract AND defeat */
  safeboxItems: BagItem[];
  /** Cash carried in pocket before settlement (never zeroed on defeat so session can apply 50% floor) */
  rawCashCarried: number;
  /** Extracted cash (or 0 before session floor calculation) */
  cash: number;
  /** Null when total value is 0 (zero-value hiding rule) */
  totalValue: number | null;
  /** Armor status at run end (survives intact on extract; breaks to 0 on defeat) */
  armorTier: ArmorTier;
  armorDurability: number;
  /** Remaining grenades at run end */
  grenadesLeft: number;
  /** Named bosses defeated during this run */
  bossesDefeated: BossKind[];
  /** Vault maps unlocked during this run */
  vaultsUnlocked: RaidMapId[];
}

export interface MapDef {
  id: MapId;
  mode: MapMode;
  width: number;
  depth: number;
  tileSize: number;
  playerSpawn: Vec2;
  obstacles: ObstacleBox[];
  doors: DoorEntity[];
  roofZones: RoofZone[];
  containers: LootContainer[];
  barrels?: ExplosiveBarrel[];
  extractionZones: ExtractionZone[];
  stations: HideoutStationDef[];
  initialEnemies: EnemyEntity[];
  /** Surface lookup for footstep foley, ice physics & tile painting */
  getSurfaceAt: (x: number, z: number) => GroundSurface;
}

export type RunPhase = 'playing' | 'extracted' | 'defeated';

export interface WorldSnapshot {
  seed: number;
  timeSec: number;
  phase: RunPhase;
  player: PlayerState;
  doors: DoorEntity[];
  containers: LootContainer[];
  barrels: ExplosiveBarrel[];
  grenades: ThrownGrenade[];
  enemies: EnemyEntity[];
  projectiles: Projectile[];
  ripples: SoundRipple[];
  extractionZones: ExtractionZone[];
  visibility: VisibilityPolygon;
  interactPrompt: InteractPrompt | null;
  settlement: RunSettlement | null;
  /** 0..1 dynamic storm night intensity (ramps after 150s) */
  stormIntensity: number;
  /** 0..1 desert sandstorm gust intensity (desert_depot only) */
  sandstormIntensity: number;
  /** Counts of factual faction clashes for causal testing */
  factionClashShots: number;
  firstClashTimeSec: number | null;
  firstClashPos: Vec2 | null;
}
