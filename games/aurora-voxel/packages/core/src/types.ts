export type WeaponId = 'pistol' | 'shotgun' | 'railgun' | 'chakram' | 'mortar' | 'tether';
export const WEAPON_IDS: readonly WeaponId[] = [
  'pistol',
  'shotgun',
  'railgun',
  'chakram',
  'mortar',
  'tether',
];
export type SynergyId =
  | 'syn_cliff_plow'
  | 'syn_kiln_nova'
  | 'syn_astral_spear'
  | 'syn_prism_fan';
export type DifficultyId = 'standard' | 'hardcore' | 'abyss';
export type ChapterId = 1 | 2 | 3 | 4 | 5;
export type BossId =
  | 'bronze_colossus'
  | 'glaze_toad'
  | 'gale_manta'
  | 'mirror_crane'
  | 'celestial_kiln_lord';
export type ChapterHazardKind =
  | 'breakable_parapet'
  | 'glaze_fuse'
  | 'wind_lane'
  | 'mirror_panel'
  | 'balance_plate';
export type LootRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export type GearCategory = 'weapon' | 'core' | 'valuable';
export type CoreRelicKind = 'aegis' | 'thruster' | 'prism';
export type ValuableSourceKind = 'side_vault' | 'boss' | 'depth';
export type ValuableKind =
  | 'shard'
  | 'bronze_mask'
  | 'astrolabe'
  | 'glaze_gourd'
  | 'toad_censer'
  | 'kiln_heart'
  | 'wind_chime'
  | 'manta_sail'
  | 'storm_compass'
  | 'mirror_lotus'
  | 'crane_plume'
  | 'moon_mirror'
  | 'balance_weight'
  | 'sundial_crown'
  | 'celestial_seal';

export const VALUABLE_IDS: readonly ValuableKind[] = [
  'shard',
  'bronze_mask',
  'astrolabe',
  'glaze_gourd',
  'toad_censer',
  'kiln_heart',
  'wind_chime',
  'manta_sail',
  'storm_compass',
  'mirror_lotus',
  'crane_plume',
  'moon_mirror',
  'balance_weight',
  'sundial_crown',
  'celestial_seal',
];

export interface BountyStats {
  totalKills: number;
  totalAbyssKills: number;
  totalParries: number;
  sideVaultsOpened: number;
  mergesCompleted: number;
  synergiesAwakened: number;
  depth2Extractions: number;
  hardcoreExtractions: number;
}

export interface ChapterInfo {
  id: ChapterId;
  shortTab: string;
  name: string;
  subtitle: string;
  hazardKind: ChapterHazardKind;
  hazardLabel: string;
  bossId: BossId;
  bossName: string;
  bossCounterHint: string;
  recommendedPower: number;
  rewardMult: number;
  multLabel: string;
  zoneTitles: [string, string, string, string];
}

export interface GearItem {
  uid: string;
  category: GearCategory;
  rarity: LootRarity;
  name: string;
  value: number;
  power: number;
  weaponId?: WeaponId;
  coreKind?: CoreRelicKind;
  valuableKind?: ValuableKind;
}

export interface VaultState {
  version: 2;
  nextItemSeq: number;
  nextRunSeq: number;
  stardustBank: number;
  safeBoxSlots: number;
  items: GearItem[];
  equippedPrimaryUid: string | null;
  equippedSecondaryUid: string | null;
  equippedCoreUid: string | null;
  trackedWeaponId: WeaponId | null;
  unlockedChapter: number;
  selectedChapter: number;
  clearedChapters: number[];
  committedRunIds: number[];
  consumedAdKeys: string[];
  meta: MetaBonus;
  runs: number;
  extractions: number;
  totalLootValue: number;
  discoveredValuables: ValuableKind[];
  bountyStep: number;
  bountyStats: BountyStats;
}

export interface PlayerLoadout {
  primary: GearItem;
  secondary: GearItem | null;
  core: GearItem | null;
  safeBoxSlots: number;
  trackedWeaponId: WeaponId | null;
  meta: MetaBonus;
}

export interface RaidSettlement {
  extracted: boolean;
  keptItems: GearItem[];
  lostItems: GearItem[];
  keptStardust: number;
  extractionBonusStardust: number;
  keptValue: number;
  lostValue: number;
  clearedChapter?: ChapterId | null;
  kills?: number;
  abyssKills?: number;
  parries?: number;
  sideVaultOpened?: boolean;
  synergiesAwakened?: number;
  maxDepthTier?: number;
  difficulty?: DifficultyId;
}

export interface ExtractionPortalSpec {
  stageIndex: number;
  zoneId?: number;
  x: number;
  z: number;
  radius: number;
  active: boolean;
  enabled: boolean;
}

export interface GlazeFuseLink {
  id: number;
  stageIndex: number;
  zoneId?: number;
  propIdA: number;
  propIdB: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface GlazeFusePulse {
  id: number;
  linkId: number;
  stageIndex: number;
  zoneId?: number;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  targetPropId: number;
  timer: number;
  duration: number;
}

export interface WindLaneSpec {
  id: number;
  stageIndex: number;
  zoneId?: number;
  cx: number;
  cz: number;
  dirX: number;
  dirZ: number;
  halfLength: number;
  halfWidth: number;
  phaseOffset: number;
}

export type WindLanePhase = 'calm' | 'warning' | 'active';

export interface WindLaneState {
  spec: WindLaneSpec;
  phase: WindLanePhase;
  phaseProgress: number;
}

export interface MirrorPanelSpec {
  id: number;
  stageIndex: number;
  zoneId?: number;
  x: number;
  z: number;
  normalX: number;
  normalZ: number;
  halfWidth: number;
  thickness: number;
}

export interface BalancePlateSpec {
  id: number;
  pairId: number;
  stageIndex: number;
  zoneId?: number;
  side: 'left' | 'right';
  x: number;
  z: number;
  radius: number;
  charge: number;
  cooldown: number;
}

export interface InputState {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  hasAim: boolean;
  firing: boolean;
  instantDashPressed: boolean;
  tacticalPressed: boolean;
  isTouchMode?: boolean;
  manualAimActive?: boolean;
  dashDirX?: number;
  dashDirZ?: number;
  grenadeTargetX?: number;
  grenadeTargetZ?: number;
  chargeHeld?: boolean;
  chargeJustPressed?: boolean;
  chargeJustReleased?: boolean;
}

export type PropKind = 'jar' | 'pillar' | 'parapet' | 'brazier' | 'vault_seal';

export interface PropEntity {
  id: number;
  stageIndex: number;
  zoneId?: number;
  kind: PropKind;
  x: number;
  z: number;
  radius: number;
  height: number;
  rotationY: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  hitFlash: number;
  hitDirX: number;
  hitDirZ: number;
  damageStage: 0 | 1 | 2;
  respawnTimer?: number;
  sealExpired?: boolean;
}

export interface BonsaiSpot {
  x: number;
  z: number;
  kind: 'golden_cypress' | 'aurora_crystal';
  scale: number;
  rotationY: number;
}

export interface BrazierLightSpot {
  x: number;
  z: number;
  color: number;
  radius: number;
  intensity: number;
}

export interface MirrorPoolSpec {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  rotation: number;
}

export interface CraterMark {
  id: number;
  x: number;
  z: number;
  radius: number;
  age: number;
}

export interface BlackHoleEntity {
  id: number;
  x: number;
  z: number;
  radius: number;
  life: number;
  maxLife: number;
}

export interface TetherLink {
  id: number;
  anchorKind: 'enemy' | 'prop';
  anchorId: number;
  anchorX: number;
  anchorZ: number;
  life: number;
  maxLife: number;
  tickTimer: number;
  shockDamage: number;
}

export interface RailArcZone {
  id: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  life: number;
  maxLife: number;
  tickTimer: number;
  damage: number;
}

export interface GlazePoolZone {
  id: number;
  x: number;
  z: number;
  radius: number;
  life: number;
  maxLife: number;
  tickTimer: number;
  tickDamage: number;
}

export type IslandTheme = 'outpost' | 'kiln_bombs' | 'cliff_gauntlet' | 'boss_sanctum';
export type IslandShape = 'octagon' | 'twin_fortress' | 'ring' | 'citadel';
export type IslandNodeId = '1' | '2W' | '2T' | '3W' | '3M' | '3T' | '4B' | 'SV_L' | 'SV_R';
export type BridgeRouteKind = 'weapon' | 'treasure' | 'boss' | 'side_vault';
export type RouteBiasKind = 'weapon' | 'treasure' | 'side_vault';
export type SideVaultState = 'idle' | 'countdown' | 'unlocked' | 'expired';
export type ChestVariant = 'standard' | 'side_vault';

export interface IslandZone {
  zoneId: number;
  nodeId: IslandNodeId;
  stageIndex: number; // islandOrdinal 1..4
  routeKind: 'start' | 'weapon' | 'treasure' | 'mixed' | 'boss' | 'side_vault';
  resolvedRouteKind?: 'weapon' | 'treasure';
  isSideVault?: boolean;
  parentZoneId?: number;
  sideBridgeId?: number;
  sideVaultState?: SideVaultState;
  sideVaultTimer?: number;
  sideVaultSealPropId?: number;
  lockedByChoice?: boolean;
  theme: IslandTheme;
  shape: IslandShape;
  title: string;
  cx: number;
  cz: number;
  /** Used for octagon / ring / citadel */
  radius: number;
  /** Used for twin_fortress rect */
  halfW: number;
  halfD: number;
  /** Optional central abyss pit (circle radius for ring, rect half-size for twin_fortress) */
  holeRadius: number;
  holeHalfW: number;
  holeHalfD: number;
  /** Optional mirror pool */
  pool: MirrorPoolSpec | null;
  lights: BrazierLightSpot[];
  bonsais: BonsaiSpot[];
  /** Island green extraction beacon (disabled on Stage 1; 12s holdout on Stage 2/3; 2.2s safe extract on Stage 4) */
  portal: ExtractionPortalSpec;
  /** Stage 4 Red Abyss Descent portal (2.5s channel to descend into Depth +1) */
  descentPortal: ExtractionPortalSpec | null;
  /** Anti-farming lock: guarantees Stage 2/3 holdout alarm spawns at most ONE raider wave per island */
  alarmWaveSpawned: boolean;
  cleared: boolean;
  activated: boolean;
}

export interface BridgeSpan {
  id: number;
  fromZoneId: number;
  toZoneId: number;
  fromNodeId: IslandNodeId;
  toNodeId: IslandNodeId;
  fromStage: number;
  toStage: number;
  routeKind: BridgeRouteKind;
  label: string;
  unlocked: boolean;
  sealedByChoice: boolean;
  committed: boolean;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  halfWidth: number;
  /** Barrier center position blocking entry until fromZone is cleared */
  gateX: number;
  gateZ: number;
  gateAngle: number;
}

export interface ArchipelagoMap {
  seed: number;
  depthTier: number;
  chapter: ChapterId;
  zones: IslandZone[];
  bridges: BridgeSpan[];
  glazeFuses: GlazeFuseLink[];
  windLanes: WindLaneSpec[];
  mirrorPanels: MirrorPanelSpec[];
  balancePlates: BalancePlateSpec[];
}

export type UpgradeArchetype = 'barrage' | 'storm' | 'blade' | 'weapon';

export type UpgradeId =
  | 'multishot'
  | 'ricochet_prism'
  | 'homing_missiles'
  | 'chain_lightning'
  | 'black_hole_grenade'
  | 'explosive_chain'
  | 'gale_slash'
  | 'parry_nova'
  | 'wall_quake'
  | 'weapon_pistol'
  | 'weapon_shotgun'
  | 'weapon_railgun'
  | 'weapon_chakram'
  | 'weapon_mortar'
  | 'weapon_tether';

export interface SynergyDef {
  id: SynergyId;
  name: string;
  recipe: [UpgradeId, UpgradeId];
  recipeLabel: string;
  desc: string;
  accent: 'jade' | 'gold' | 'crimson' | 'violet';
}

export interface UpgradeDef {
  id: UpgradeId;
  archetype: UpgradeArchetype;
  archetypeLabel: string;
  name: string;
  tag: string;
  descLv1: string;
  descLv2: string;
  descLv3?: string;
  weaponId?: WeaponId;
  accent: 'jade' | 'gold' | 'crimson' | 'violet';
}

export interface UpgradeChoiceView {
  def: UpgradeDef;
  nextLevel: 1 | 2 | 3;
  desc: string;
  isSynergy?: boolean;
  isNewWeapon?: boolean;
  completesSynergy?: SynergyId;
  recipeSynergyId?: SynergyId;
  recipeBadgeLabel?: string;
  recipeHint?: string;
}

export interface OwnedUpgradeView {
  def: UpgradeDef;
  level: number;
}

export interface MetaBonus {
  dashLevel: number;
  reviveLevel: number;
  hpLevel: number;
  attackLevel?: number;
  fortuneLevel?: number;
}

export interface AutoTargetInfo {
  kind: 'enemy' | 'brazier';
  id: number;
  x: number;
  z: number;
}

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facingX: number;
  facingZ: number;
  aimX: number;
  aimZ: number;
  weapon: WeaponId;
  unlockedWeapons: WeaponId[];
  /** In-run temporary overclock evolution tier (1..3), strictly decoupled from permanent rarity */
  weaponOverclockTiers: Record<WeaponId, 1 | 2 | 3>;
  /** Permanent rarity of each carried weapon from Vault loadout (never mutated in-run) */
  weaponPermanentRarities: Record<WeaponId, LootRarity>;
  /** Damage multipliers derived from permanent equipped rarity (1.0 .. 2.42) */
  weaponPowerMults: Record<WeaponId, number>;
  /** Core relic bonuses derived from permanent vault loadout */
  coreKind: CoreRelicKind | null;
  coreRarity: LootRarity | null;
  moveSpeedMult: number;
  damageMult: number;
  /** Safe Box (always kept on death!) & Raid Backpack (kept on extraction, lost on death!) */
  safeBoxSlots: number;
  backpackMaxSlots: number;
  safeBox: GearItem[];
  backpack: GearItem[];
  pinnedSafeUids: string[];
  /** One-time Emergency Ad/Airdrop Revive available per raid to save full bag! */
  emergencyReviveUsed: boolean;
  hp: number;
  maxHp: number;
  /** Precious earned temp parry-shield (NO infinite auto-regen!) */
  shield: number;
  maxShield: number;
  shotCounter: number;
  fireCooldown: number;
  dashCharges: number;
  maxDashCharges: number;
  dashCooldown: number;
  dashMaxCooldown: number;
  dashTimer: number;
  invulnTimer: number;
  parryWindowTimer: number;
  revivesLeft: number;
  rerollsRemaining: number;
  tacticalCooldown: number;
  tacticalMaxCooldown: number;
  hitFlash: number;
  slashActiveTimer: number;
  slashDuration: number;
  slashAnimTimer: number;
  slashAngle: number;
  slashHeavy: boolean;
  slashRange: number;
  stardust: number;
  kills: number;
  abyssKills: number;
  parries: number;
  propsBroken: number;
  abyssCombo: number;
  abyssComboTimer: number;
  combo: number;
  comboTimer: number;
  overdriveCharge: number;
  overdriveTimer: number;
  nearCliff: boolean;
  walkCycle: number;
  upgrades: UpgradeId[];
  upgradeLevels: Partial<Record<UpgradeId, number>>;
  activeSynergies: SynergyId[];
}

export type PickupKind = 'heal' | 'stardust' | 'chest' | 'loot';

export interface PickupEntity {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  value: number;
  age: number;
  alive: boolean;
  /** Attached permanent GearItem for 'loot' drops & loot crates */
  gearItem?: GearItem;
  rarity?: LootRarity;
  chestVariant?: ChestVariant;
  routeBias?: RouteBiasKind | null;
  lockpickProgress?: number;
  lockpickDuration?: number;
  zoneId?: number;
}

export type EnemyKind = 'roller' | 'prism' | 'sentinel' | 'sniper' | 'bomber' | 'boss';

export type BossTelegraphKind =
  | 'none'
  | 'fan'
  | 'golden'
  | 'slam'
  | 'ring_storm'
  | 'shield_charge'
  | 'inhale'
  | 'mortar_lob'
  | 'glide_sweep'
  | 'judgment_sweep';

export interface EnemyState {
  id: number;
  stageIndex: number;
  zoneId?: number;
  kind: EnemyKind;
  bossId?: BossId;
  isElite: boolean;
  isAlarmRaider?: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  hp: number;
  maxHp: number;
  facingX: number;
  facingZ: number;
  attackCooldown: number;
  telegraphTimer: number;
  telegraphDuration: number;
  chargeState: 'idle' | 'windup' | 'dashing';
  chargeDirX: number;
  chargeDirZ: number;
  chargeTimer: number;
  /** Sniper laser tracking vector & lock state */
  sniperAimX: number;
  sniperAimZ: number;
  sniperLocked: boolean;
  /** Bomber armed countdown before self-detonation */
  bomberFuse: number;
  bossPatternIndex: number;
  bossTelegraphKind: BossTelegraphKind;
  bossStaggerHits: number;
  bossPhase2Triggered: boolean;
  /** Boss 1 (Bronze Colossus): front tower shield active until shattered by parry */
  bossShieldIntact?: boolean;
  /** Boss 3 (Gale Manta): airborne hover state & twin wing ballast crystal stability */
  bossAirborne?: boolean;
  bossBallastHp?: number;
  bossBallastMaxHp?: number;
  /** Boss 4 (Mirror Crane): orbiting mirror-wing shield locks */
  bossMirrorLocks?: number;
  bossMaxMirrorLocks?: number;
  /** Boss 5 (Celestial Kiln Lord): tilted balance beam timer exposing low furnace core */
  bossBeamTiltedTimer?: number;
  /** Pistol Epic mark: +25% damage taken & -35% move speed (detonated by Pistol Legendary slash) */
  sparkMarkTimer?: number;
  /** Shotgun Epic bowling-ram timer: collides with enemies behind it along knockback vector */
  ramTimer?: number;
  ramHitIds?: number[];
  hitFlash: number;
  hitDirX: number;
  hitDirZ: number;
  microStunTimer: number;
  stunTimer: number;
  falling: boolean;
  fallTimer: number;
  fallSpinX: number;
  fallSpinZ: number;
  spawnTimer: number;
  spawnDuration: number;
  alive: boolean;
  walkCycle: number;
}

export type ProjectileKind =
  | 'player_spark'
  | 'player_overcharge'
  | 'player_rail'
  | 'player_chakram'
  | 'player_mortar'
  | 'player_tether'
  | 'player_astral_spear'
  | 'player_missile'
  | 'enemy_orb'
  | 'enemy_parryable'
  | 'enemy_sniper'
  | 'reflected_siege'
  | 'grenade';

export interface ProjectileState {
  id: number;
  kind: ProjectileKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  damage: number;
  knockback: number;
  life: number;
  maxLife: number;
  alive: boolean;
  bouncesLeft: number;
  piercesLeft: number;
  procCoeff: number;
  lastHitId: number;
  mirrorBouncesLeft?: number;
  lastMirrorId?: number;
  mirrorBoosted?: boolean;
  isEnemyMortar?: boolean;
  targetX?: number;
  targetZ?: number;
  /** Chakram outbound/return/slapshot state */
  chakramReturning?: boolean;
  chakramSlapshot?: boolean;
  chakramOutTime?: number;
  chakramCurveSign?: number;
  hitEnemyIds?: number[];
  /** Mortar & cluster blast state */
  isClusterMini?: boolean;
  blastRadius?: number;
  /** Permanent weapon trait tracking */
  appliesSparkMark?: boolean;
  shotgunVolleyId?: number;
  spawnOriginX?: number;
  spawnOriginZ?: number;
  railLegendaryBounced?: boolean;
}

export type RunPhase = 'combat' | 'choosing_upgrade' | 'bridge_open' | 'extracted' | 'victory' | 'defeat';

export type SimEvent =
  | { type: 'shot'; x: number; y: number; z: number; dirX: number; dirZ: number; overcharge: boolean; weapon: WeaponId }
  | { type: 'rail_beam'; x1: number; y1: number; z1: number; x2: number; y2: number; z2: number; colorHex?: number }
  | { type: 'dash_start'; x: number; z: number; dirX: number; dirZ: number }
  | { type: 'slash'; x: number; z: number; angle: number; heavy: boolean; range: number }
  | { type: 'lightning_arc'; x1: number; y1: number; z1: number; x2: number; y2: number; z2: number }
  | { type: 'fuse_ignited'; x1: number; z1: number; x2: number; z2: number }
  | { type: 'mirror_reflected'; x: number; z: number; dirX: number; dirZ: number }
  | { type: 'balance_plate_triggered'; x: number; z: number; targetX: number; targetZ: number }
  | { type: 'wind_gust_warn'; laneId: number; x: number; z: number; dirX: number; dirZ: number }
  | { type: 'prop_hit'; propId: number; kind: PropKind; x: number; z: number; dirX: number; dirZ: number; stage: 0 | 1 | 2 }
  | {
      type: 'prop_shattered';
      propId: number;
      kind: PropKind;
      x: number;
      z: number;
      dirX: number;
      dirZ: number;
      power: number;
    }
  | {
      type: 'enemy_hit';
      enemyId: number;
      x: number;
      y: number;
      z: number;
      dirX: number;
      dirZ: number;
      damage: number;
      heavy: boolean;
      crit: boolean;
    }
  | { type: 'wall_slam'; enemyId: number; x: number; y: number; z: number; nx: number; nz: number; damage: number }
  | { type: 'parry_success'; x: number; y: number; z: number; dirX: number; dirZ: number }
  | { type: 'enemy_knocked_off'; enemyId: number; x: number; z: number }
  | { type: 'abyss_kill'; enemyId: number; x: number; y: number; z: number; stardustGain: number; combo: number }
  | {
      type: 'enemy_killed';
      enemyId: number;
      kind: EnemyKind;
      x: number;
      y: number;
      z: number;
      dirX: number;
      dirZ: number;
      stardustGain: number;
    }
  | { type: 'grenade_explode'; x: number; z: number; radius: number }
  | { type: 'black_hole_open'; x: number; z: number; radius: number }
  | { type: 'boss_telegraph'; kind: BossTelegraphKind; x: number; z: number }
  | { type: 'boss_slam'; x: number; z: number; radius: number }
  | { type: 'boss_phase2'; x: number; z: number }
  | { type: 'boss_stunned'; x: number; y: number; z: number; reason?: string }
  | { type: 'chapter_boss_cleared'; chapter: ChapterId; depthTier: number }
  | { type: 'bridge_unlocked'; bridgeId: number; x: number; z: number; toStage: number; routeKind?: BridgeRouteKind }
  | {
      type: 'route_committed';
      bridgeId: number;
      routeKind: BridgeRouteKind;
      sealedBridgeIds: number[];
      x: number;
      z: number;
    }
  | { type: 'side_vault_unlocked'; bridgeId: number; zoneId: number; x: number; z: number }
  | { type: 'side_vault_expired'; zoneId: number; x: number; z: number }
  | { type: 'zone_entered'; stageIndex: number; zoneId: number; theme: IslandTheme; isSideVault?: boolean }
  | { type: 'player_damaged'; amount: number; shielded: boolean }
  | { type: 'pickup_collected'; kind: PickupKind; x: number; z: number; value: number }
  | { type: 'overdrive_triggered'; x: number; z: number }
  | {
      type: 'chest_lockpick_interrupted';
      chestId: number;
      reason: 'damaged' | 'left_circle';
      x: number;
      z: number;
    }
  | {
      type: 'chest_opened';
      chestId: number;
      x: number;
      z: number;
      chestVariant: ChestVariant;
      appraisedItems: GearItem[];
      safeForModal: boolean;
    }
  | { type: 'chest_double_appraised'; chestId: number; item: GearItem; x: number; z: number }
  | { type: 'revive_triggered'; x: number; z: number }
  | { type: 'upgrade_picked'; upgradeId: UpgradeId | 'shrine_heal'; level: number }
  | { type: 'upgrade_rerolled' }
  | { type: 'synergy_awakened'; synergyId: SynergyId; x?: number; z?: number }
  | { type: 'weapon_switched'; weapon: WeaponId }
  | { type: 'weapon_evolved'; weapon: WeaponId; tier: 1 | 2 | 3; isUnlock: boolean }
  | { type: 'chakram_slapshot'; x: number; z: number; dirX: number; dirZ: number }
  | { type: 'tether_snapped'; x: number; z: number; count: number }
  | { type: 'loot_dropped'; item: GearItem; x: number; z: number }
  | { type: 'loot_collected'; item: GearItem; inSafeBox: boolean; bouncedFromSafe?: GearItem; x: number; z: number }
  | { type: 'portal_activated'; stageIndex: number; x: number; z: number; hasDescentPortal?: boolean }
  | { type: 'extraction_alarm_started'; stageIndex: number; x: number; z: number }
  | { type: 'extraction_complete'; stageIndex: number; keptCount: number; totalValue: number }
  | { type: 'emergency_revive_used'; x: number; z: number }
  | { type: 'depth_descended'; depthTier: number }
  | { type: 'run_ended'; victory: boolean; extracted?: boolean };

export interface HudRouteCallout {
  bridgeId: number;
  routeKind: 'weapon' | 'treasure';
  label: string;
  x: number;
  z: number;
  unlocked: boolean;
  sealedByChoice: boolean;
}

export interface HudVaultSealStatus {
  zoneId: number;
  state: SideVaultState;
  secondsLeft: number;
  x: number;
  z: number;
}

export interface HudLockpickStatus {
  chestId: number;
  chestVariant: ChestVariant;
  progress: number;
  remainingSeconds: number;
  x: number;
  z: number;
}

export interface HudViewModel {
  phase: RunPhase;
  chapter: ChapterId;
  chapterName: string;
  depthTier: number;
  difficulty: DifficultyId;
  weapon: WeaponId;
  weaponOverclockTier: 1 | 2 | 3;
  unlockedWeapons: WeaponId[];
  weaponOverclockTiers: Record<WeaponId, 1 | 2 | 3>;
  weaponPermanentRarity: LootRarity;
  weaponPermanentRarities: Record<WeaponId, LootRarity>;
  stageIndex: number;
  activeZoneId: number;
  isOnSideVault: boolean;
  unlockedStage: number;
  totalStages: number;
  stageTitle: string;
  waveInStage: number;
  totalWavesInStage: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  stardust: number;
  kills: number;
  abyssKills: number;
  parries: number;
  propsBroken: number;
  enemiesRemaining: number;
  dashCharges: number;
  maxDashCharges: number;
  dashReadyRatio: number;
  tacticalReadyRatio: number;
  revivesLeft: number;
  rerollsRemaining: number;
  parryActive: boolean;
  bridgeOpen: boolean;
  combo: number;
  overdriveRatio: number;
  overdriveActive: boolean;
  bossId: BossId | null;
  bossHp: number;
  bossMaxHp: number;
  bossName: string;
  bossHint: string;
  bossStatusText: string;
  bossStunned: boolean;
  bossPhase2: boolean;
  bossStaggerHits: number;
  upgradeChoices: UpgradeChoiceView[];
  ownedUpgrades: OwnedUpgradeView[];
  activeSynergies: SynergyId[];
  midStageAltar: boolean;
  bannerText: string;
  /** Extraction & Raid Bag HUD View */
  safeBoxSlots: number;
  backpackMaxSlots: number;
  safeBox: GearItem[];
  backpack: GearItem[];
  totalBagValue: number;
  safeBoxValue: number;
  atRiskBagValue: number;
  extractionBonusStardust: number;
  nearestParryOrbDist: number;
  lockedGateWorldPos: { x: number; z: number; remaining: number } | null;
  routeCallouts: HudRouteCallout[];
  vaultSealStatus: HudVaultSealStatus | null;
  lockpickingChest: HudLockpickStatus | null;
  doubleChestAppraisalAvailable: boolean;
  extracting: boolean;
  extractionProgress: number;
  extractionSecondsLeft: number;
  extractionHoldoutMode: boolean;
  extractionInCircle: boolean;
  descending: boolean;
  descentProgress: number;
  descentSecondsLeft: number;
  descentPortalActive: boolean;
  activePortalStage: number;
  emergencyReviveAvailable: boolean;
}
