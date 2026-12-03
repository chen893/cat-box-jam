import { getItemDef } from './items.ts';
import { createBusAlleyMap } from './map-bus-alley.ts';
import { createDesertDepotMap } from './map-desert-depot.ts';
import { createFreightYardMap } from './map-freight-yard.ts';
import { createHideoutYardMap } from './map-hideout-yard.ts';
import { createSnowOutpostMap } from './map-snow-outpost.ts';
import { SeededRng } from './prng.ts';
import {
  ARMOR_SPECS,
  BASE_BAG_SLOTS,
  BASE_SAFEBOX_SLOTS,
  DEFAULT_COSMETIC,
  DEFAULT_WEAPON_MODS,
  MAX_CARRIED_GRENADES,
  STORM_NIGHT_RAMP_SEC,
  STORM_NIGHT_START_SEC,
  WEAPON_MOD_SPECS,
  WEAPON_SPECS,
} from './progression.ts';
import type {
  ArmorTier,
  BagItem,
  BossKind,
  BossTelegraphType,
  CosmeticLoadout,
  DoorEntity,
  EnemyEntity,
  ExplosiveBarrel,
  ExtractionZone,
  FactionId,
  InteractPrompt,
  ItemKind,
  KeyItemId,
  LoadoutConfig,
  LootContainer,
  LootSlot,
  MapDef,
  MapId,
  MapMode,
  ObstacleBox,
  PlayerInput,
  PlayerState,
  Projectile,
  RaidMapId,
  RoofZone,
  RunPhase,
  RunSettlement,
  SimEvent,
  SoundRipple,
  ThrownGrenade,
  Vec2,
  VisibilityPolygon,
  WeaponId,
  WeaponMods,
  WorldSnapshot,
} from './types.ts';
import {
  angleDelta,
  castAimRay,
  computeVisibilityPolygon,
  hasLineOfSight,
  isPointInVision,
  normalizeAngle,
  raycastBullet,
} from './visibility.ts';

// --- Player & Combat Tunings ---
const PLAYER_RADIUS = 0.42;
const PLAYER_SPEED = 6.4;
const PLAYER_ICE_SPEED_MULT = 1.18;
const PLAYER_ICE_DRAG_RATE = 2.4;
const PLAYER_MAX_HP = 100;
const PLAYER_SIGHT_RANGE = 16.5;
const DMR_SIGHT_BONUS_METERS = 4.0;
const PLAYER_HALF_CONE_RAD = (58 * Math.PI) / 180;
const PLAYER_FOOT_AURA_RADIUS = 2.8;
const HIDEOUT_SIGHT_RANGE = 22.0;
const HIDEOUT_HALF_CONE_RAD = Math.PI;
const HIDEOUT_FOOT_AURA_RADIUS = 22.0;
const PLAYER_STEP_STRIDE = 1.35;
const STOP_IMPULSE_SCALE = 0.28;
const STOP_IMPULSE_MAX = 2.2;

const ROLL_DURATION = 0.34;
const ROLL_INVULN_DURATION = 0.22;
const ROLL_DISTANCE = 3.2;
const ROLL_SPEED = ROLL_DISTANCE / ROLL_DURATION;
const ROLL_COOLDOWN = 1.05;

const SPREAD_RECOVERY_DELAY = 0.09; // 90ms
const SPREAD_RECOVERY_RATE = 9.0; // exp(-9 * dt)
const BACKSTAB_FRONT_HALF_RAD = (65 * Math.PI) / 180;

const CONTAINER_OPEN_RANGE = 3.2;
const CONTAINER_PROMPT_RANGE = 3.4;
const CONTAINER_AUTO_CLOSE_RANGE = 4.2;
const DOOR_INTERACT_RANGE = 2.4;
const EXTRACT_DURATION = 3.0;
const EXTRACT_BEACON_HEAR_RADIUS = 22.0;

// --- Explosives & Grenades ---
const BARREL_BLAST_RADIUS = 4.2;
const BARREL_BLAST_DAMAGE = 85;
const GRENADE_MAX_THROW_DIST = 11.0;
const GRENADE_FUSE_SEC = 1.1;
const GRENADE_BLAST_RADIUS = 4.0;
const GRENADE_BLAST_DAMAGE = 95;
const BOSS_GRENADE_FUSE_SEC = 1.25;
const BOSS_GRENADE_BLAST_RADIUS = 3.4;
const BOSS_GRENADE_DAMAGE = 42;

// --- Weather & Storm Tunings ---
const SANDSTORM_CYCLE_SEC = 45.0;
const SANDSTORM_START_SEC = 33.0;
const SANDSTORM_DURATION_SEC = 12.0;
const SANDSTORM_MAX_SIGHT_PENALTY = 0.25;

// --- AI Tunings ---
const ENEMY_RADIUS = 0.42;
const ENEMY_VISION_RANGE = 13.5;
const BOSS_VISION_RANGE = 16.0;
const ENEMY_VISION_HALF_CONE = (68 * Math.PI) / 180;
const ENEMY_PROXIMITY_SENSE = 3.0;
const ENEMY_PATROL_SPEED = 2.45;
const ENEMY_ALERT_SPEED = 3.25;
const ENEMY_RETREAT_SPEED = 3.45;
const ENEMY_BULLET_SPEED = 26.0;
const ENEMY_BASE_DAMAGE = 14;
const ENEMY_AI_VS_AI_MULT = 0.45;
const ENEMY_RETREAT_HP_RATIO = 0.3;
const ENEMY_STEP_STRIDE = 1.55;
const ENEMY_NEAR_PLAYER_STEP_RANGE = 16.0;
const ENEMY_NEAR_STEP_STRIDE = 1.15;
const ENEMY_ALERT_WINDUP_SEC = 0.38;
const BOSS_CHARGE_SPEED = 10.5;
const BOSS_CHARGE_DURATION = 0.42;
const BOSS_CHARGE_DAMAGE = 26;
const BOSS_SNIPER_TELEGRAPH_SEC = 0.85;
const BOSS_SNIPER_SPEED = 46.0;
const BOSS_SNIPER_DAMAGE = 38;

const GUNSHOT_HEAR_RADIUS = 20.0;
const FOOTSTEP_HEAR_RADIUS = 5.0;

const MAX_STEP_DT = 0.1;

function hypot2(dx: number, dz: number): number {
  return Math.sqrt(dx * dx + dz * dz);
}

function moveAngleToward(current: number, target: number, maxStep: number): number {
  const diff = angleDelta(current, target);
  if (Math.abs(diff) <= maxStep) {
    return normalizeAngle(target);
  }
  return normalizeAngle(current + (diff > 0 ? maxStep : -maxStep));
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function intersectSegmentCircle(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  radius: number,
): number | null {
  const dx = bx - ax;
  const dz = bz - az;
  const fx = ax - cx;
  const fz = az - cz;

  const a = dx * dx + dz * dz;
  if (a < 1e-12) {
    return fx * fx + fz * fz <= radius * radius ? 0 : null;
  }

  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) {
    return null;
  }

  const sqrtDisc = Math.sqrt(disc);
  const t1 = (-b - sqrtDisc) / (2 * a);
  const t2 = (-b + sqrtDisc) / (2 * a);

  if (t1 >= 0 && t1 <= 1) {
    return t1;
  }
  if (t2 >= 0 && t2 <= 1) {
    return 0;
  }
  return null;
}

function resolveCircleAABB(
  x: number,
  z: number,
  radius: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): Vec2 {
  const closestX = Math.max(minX, Math.min(x, maxX));
  const closestZ = Math.max(minZ, Math.min(z, maxZ));
  const dx = x - closestX;
  const dz = z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) {
    return { x, z };
  }

  if (distSq > 1e-10) {
    const dist = Math.sqrt(distSq);
    const overlap = radius - dist;
    return {
      x: x + (dx / dist) * overlap,
      z: z + (dz / dist) * overlap,
    };
  }

  // Center is inside the box; push out via shortest axis
  const penLeft = x - minX;
  const penRight = maxX - x;
  const penTop = z - minZ;
  const penBot = maxZ - z;
  const minPen = Math.min(penLeft, penRight, penTop, penBot);
  if (minPen === penLeft) return { x: minX - radius, z };
  if (minPen === penRight) return { x: maxX + radius, z };
  if (minPen === penTop) return { x, z: minZ - radius };
  return { x, z: maxZ + radius };
}

function resolveCircleCircle(
  x: number,
  z: number,
  radius: number,
  cx: number,
  cz: number,
  cRadius: number,
): Vec2 {
  const dx = x - cx;
  const dz = z - cz;
  const minDist = radius + cRadius;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist) {
    return { x, z };
  }
  if (distSq > 1e-10) {
    const dist = Math.sqrt(distSq);
    const push = minDist - dist;
    return {
      x: x + (dx / dist) * push,
      z: z + (dz / dist) * push,
    };
  }
  return { x: cx + minDist, z: cz };
}

function cloneSlots(slots: readonly LootSlot[]): LootSlot[] {
  return slots.map((s) => ({
    uid: s.uid,
    itemId: s.itemId,
    count: s.count,
    revealProgress: s.revealProgress,
    revealed: s.revealed,
    taken: s.taken,
  }));
}

function cloneContainer(c: LootContainer): LootContainer {
  return {
    id: c.id,
    kind: c.kind,
    label: c.label,
    x: c.x,
    z: c.z,
    yaw: c.yaw,
    openedOnce: c.openedOnce,
    lidOpenAnim: c.lidOpenAnim,
    slots: cloneSlots(c.slots),
  };
}

function cloneDoor(d: DoorEntity): DoorEntity {
  const out: DoorEntity = {
    id: d.id,
    label: d.label,
    x: d.x,
    z: d.z,
    halfW: d.halfW,
    halfD: d.halfD,
    height: d.height,
    open: d.open,
    openAnim: d.openAnim,
    axis: d.axis,
  };
  if (d.lockedKeyId !== undefined) {
    out.lockedKeyId = d.lockedKeyId;
  }
  if (d.unlocked !== undefined) {
    out.unlocked = d.unlocked;
  }
  return out;
}

function cloneBarrel(b: ExplosiveBarrel): ExplosiveBarrel {
  return {
    id: b.id,
    x: b.x,
    z: b.z,
    radius: b.radius,
    hp: b.hp,
    maxHp: b.maxHp,
    exploded: b.exploded,
    explodeAnim: b.explodeAnim,
  };
}

function cloneGrenade(g: ThrownGrenade): ThrownGrenade {
  return {
    id: g.id,
    ownerFaction: g.ownerFaction,
    x: g.x,
    z: g.z,
    startX: g.startX,
    startZ: g.startZ,
    targetX: g.targetX,
    targetZ: g.targetZ,
    fuseTimer: g.fuseTimer,
    maxFuse: g.maxFuse,
    radius: g.radius,
    exploded: g.exploded,
  };
}

function cloneEnemy(e: EnemyEntity): EnemyEntity {
  const out: EnemyEntity = {
    id: e.id,
    faction: e.faction,
    x: e.x,
    z: e.z,
    vx: e.vx,
    vz: e.vz,
    yaw: e.yaw,
    hp: e.hp,
    maxHp: e.maxHp,
    alive: e.alive,
    state: e.state,
    alertTimer: e.alertTimer,
    fireCooldown: e.fireCooldown,
    hitFlashTimer: e.hitFlashTimer,
    honkCooldown: e.honkCooldown,
    waypoints: e.waypoints.map((w) => ({ x: w.x, z: w.z })),
    waypointIndex: e.waypointIndex,
    investigateTarget: e.investigateTarget
      ? { x: e.investigateTarget.x, z: e.investigateTarget.z }
      : null,
    targetEntityId: e.targetEntityId,
    visibleToPlayer: e.visibleToPlayer,
    lootDropId: e.lootDropId,
  };
  if (e.isBoss !== undefined) out.isBoss = e.isBoss;
  if (e.bossKind !== undefined) out.bossKind = e.bossKind;
  if (e.bossName !== undefined) out.bossName = e.bossName;
  if (e.telegraphType !== undefined) out.telegraphType = e.telegraphType;
  if (e.telegraphTimer !== undefined) out.telegraphTimer = e.telegraphTimer;
  if (e.telegraphMaxTimer !== undefined) out.telegraphMaxTimer = e.telegraphMaxTimer;
  if (e.telegraphTargetX !== undefined) out.telegraphTargetX = e.telegraphTargetX;
  if (e.telegraphTargetZ !== undefined) out.telegraphTargetZ = e.telegraphTargetZ;
  if (e.specialCooldown !== undefined) out.specialCooldown = e.specialCooldown;
  return out;
}

function cloneBag(bag: readonly BagItem[]): BagItem[] {
  return bag.map((b) => ({ uid: b.uid, itemId: b.itemId, count: b.count }));
}

interface NormalizedLoadout {
  runId: string | null;
  bagMaxSlots: number;
  safeboxMaxSlots: number;
  weaponId: WeaponId;
  mods: WeaponMods;
  armorTier: ArmorTier;
  armorDurability: number;
  grenades: number;
  carriedKeys: KeyItemId[];
  carriedMedkits: number;
  cosmetic: CosmeticLoadout;
}

interface ProjectileMeta {
  critMult: number;
  originX: number;
  originZ: number;
}

interface BossChargeState {
  timer: number;
  dirX: number;
  dirZ: number;
  hitPlayer: boolean;
}

export class GooseWorld {
  readonly map: MapDef;

  private seed: number;
  private rng: SeededRng;
  private loadout: NormalizedLoadout;
  private customRunId: string | null;
  private runSeq: number;
  private playerCritHonkCooldown: number;
  private timeSec: number;
  private phase: RunPhase;
  private kills: number;
  private nextEntitySeq: number;
  private stormIntensity: number;
  private lastStormMilestone: number;
  private sandstormIntensity: number;
  private bossesDefeated: BossKind[];
  private vaultsUnlocked: RaidMapId[];

  private player: PlayerState;
  private doors: DoorEntity[];
  private containers: LootContainer[];
  private barrels: ExplosiveBarrel[];
  private grenades: ThrownGrenade[];
  private enemies: EnemyEntity[];
  private enemyStepAccums: Record<string, number>;
  private enemyWindupTimers: Record<string, number>;
  private enemyWasEngagingPlayer: Record<string, boolean>;
  private enemyAlertVocalCooldowns: Record<string, number>;
  private bossBurstLeft: Record<string, number>;
  private bossCharges: Record<string, BossChargeState>;
  private projectiles: Projectile[];
  private projectileMeta: Record<string, ProjectileMeta>;
  private ripples: SoundRipple[];
  private extractionZones: ExtractionZone[];
  private visibility: VisibilityPolygon;
  private interactPrompt: InteractPrompt | null;
  private settlement: RunSettlement | null;
  private pendingEvents: SimEvent[];

  private factionClashShots: number;
  private firstClashTimeSec: number | null;
  private firstClashPos: Vec2 | null;

  constructor(seed = 20260417, mapId: MapId = 'bus_alley', loadout?: LoadoutConfig) {
    this.seed = seed;
    this.rng = new SeededRng(seed);
    this.loadout = this.normalizeLoadout(loadout);
    this.customRunId = this.loadout.runId;
    this.runSeq = 1;
    this.playerCritHonkCooldown = 0;
    this.map = this.createMapById(mapId, seed);
    this.timeSec = 0;
    this.phase = 'playing';
    this.kills = 0;
    this.nextEntitySeq = 1;
    this.stormIntensity = 0;
    this.lastStormMilestone = 0;
    this.sandstormIntensity = 0;
    this.bossesDefeated = [];
    this.vaultsUnlocked = [];

    this.doors = [];
    this.containers = [];
    this.barrels = [];
    this.grenades = [];
    this.enemies = [];
    this.enemyStepAccums = {};
    this.enemyWindupTimers = {};
    this.enemyWasEngagingPlayer = {};
    this.enemyAlertVocalCooldowns = {};
    this.bossBurstLeft = {};
    this.bossCharges = {};
    this.projectiles = [];
    this.projectileMeta = {};
    this.ripples = [];
    this.extractionZones = [];
    this.interactPrompt = null;
    this.settlement = null;
    this.pendingEvents = [];

    this.factionClashShots = 0;
    this.firstClashTimeSec = null;
    this.firstClashPos = null;

    this.player = this.createInitialPlayer(this.map);
    this.visibility = {
      originX: this.player.x,
      originZ: this.player.z,
      aimYaw: this.player.aimYaw,
      sightRange: this.getEffectivePlayerSightRange(),
      halfConeRad: this.map.mode === 'hideout' ? HIDEOUT_HALF_CONE_RAD : PLAYER_HALF_CONE_RAD,
      footAuraRadius:
        this.map.mode === 'hideout' ? HIDEOUT_FOOT_AURA_RADIUS : PLAYER_FOOT_AURA_RADIUS,
      vertices: [],
    };

    this.initFromMap(this.map);
  }

  private normalizeLoadout(loadout?: LoadoutConfig): NormalizedLoadout {
    const rawTier: ArmorTier = loadout?.armorTier ?? 0;
    const armorSpec = ARMOR_SPECS[rawTier];
    const resolvedDur =
      rawTier === 0
        ? 0
        : Math.max(0, Math.min(armorSpec.maxDurability, loadout?.armorDurability ?? armorSpec.maxDurability));
    const effectiveTier: ArmorTier = resolvedDur > 0 ? rawTier : 0;

    // Guarantee at least 1 starting grenade (even if caller passes 0), capped at MAX_CARRIED_GRENADES
    const rawGrenades = loadout?.grenades ?? 1;
    const grenades = Math.max(1, Math.min(MAX_CARRIED_GRENADES, Math.floor(rawGrenades)));
    const rawCarriedMedkits = loadout?.carriedMedkits ?? 0;
    const carriedMedkits = Math.max(0, Math.floor(rawCarriedMedkits));
    const runId =
      typeof loadout?.runId === 'string' && loadout.runId.length > 0
        ? loadout.runId
        : null;

    return {
      runId,
      bagMaxSlots: Math.max(1, Math.floor(loadout?.bagMaxSlots ?? BASE_BAG_SLOTS)),
      safeboxMaxSlots: Math.max(1, Math.floor(loadout?.safeboxMaxSlots ?? BASE_SAFEBOX_SLOTS)),
      weaponId: loadout?.weaponId ?? 'short_rifle',
      mods: {
        optic: Boolean(loadout?.mods?.optic ?? DEFAULT_WEAPON_MODS.optic),
        extMag: Boolean(loadout?.mods?.extMag ?? DEFAULT_WEAPON_MODS.extMag),
        silencer: Boolean(loadout?.mods?.silencer ?? DEFAULT_WEAPON_MODS.silencer),
      },
      armorTier: effectiveTier,
      armorDurability: effectiveTier === 0 ? 0 : resolvedDur,
      grenades,
      carriedKeys: loadout?.carriedKeys ? loadout.carriedKeys.slice() : [],
      carriedMedkits,
      cosmetic: loadout?.cosmetic
        ? {
            featherColor: loadout.cosmetic.featherColor,
            helmetStyle: loadout.cosmetic.helmetStyle,
          }
        : {
            featherColor: DEFAULT_COSMETIC.featherColor,
            helmetStyle: DEFAULT_COSMETIC.helmetStyle,
          },
    };
  }

  private createMapById(mapId: MapId, seed: number): MapDef {
    if (mapId === 'hideout_yard') {
      return createHideoutYardMap();
    }
    if (mapId === 'freight_yard') {
      return createFreightYardMap(seed);
    }
    if (mapId === 'desert_depot') {
      return createDesertDepotMap(seed);
    }
    if (mapId === 'snow_outpost') {
      return createSnowOutpostMap(seed);
    }
    return createBusAlleyMap(seed);
  }

  getMapId(): MapId {
    return this.map.id;
  }

  getMapMode(): MapMode {
    return this.map.mode;
  }

  getLoadout(): LoadoutConfig {
    const out: LoadoutConfig = {
      bagMaxSlots: this.loadout.bagMaxSlots,
      safeboxMaxSlots: this.loadout.safeboxMaxSlots,
      weaponId: this.loadout.weaponId,
      mods: {
        optic: this.loadout.mods.optic,
        extMag: this.loadout.mods.extMag,
        silencer: this.loadout.mods.silencer,
      },
      armorTier: this.loadout.armorTier,
      armorDurability: this.loadout.armorDurability,
      grenades: this.loadout.grenades,
      carriedKeys: this.loadout.carriedKeys.slice(),
      carriedMedkits: this.loadout.carriedMedkits,
      cosmetic: {
        featherColor: this.loadout.cosmetic.featherColor,
        helmetStyle: this.loadout.cosmetic.helmetStyle,
      },
    };
    if (this.loadout.runId !== null) {
      out.runId = this.loadout.runId;
    }
    return out;
  }

  /**
   * Public contract to update player loadout in-place (e.g., hideout workbench/merchant/mirror),
   * recalculating all derived weapon, armor, capacity, and visibility metrics cleanly.
   */
  applyLoadout(loadout: Partial<LoadoutConfig>): void {
    const merged: LoadoutConfig = {
      runId:
        loadout.runId !== undefined
          ? loadout.runId
          : this.loadout.runId !== null
            ? this.loadout.runId
            : undefined,
      bagMaxSlots:
        loadout.bagMaxSlots !== undefined ? loadout.bagMaxSlots : this.loadout.bagMaxSlots,
      safeboxMaxSlots:
        loadout.safeboxMaxSlots !== undefined
          ? loadout.safeboxMaxSlots
          : this.loadout.safeboxMaxSlots,
      weaponId: loadout.weaponId !== undefined ? loadout.weaponId : this.loadout.weaponId,
      mods:
        loadout.mods !== undefined
          ? {
              optic:
                loadout.mods.optic !== undefined ? loadout.mods.optic : this.loadout.mods.optic,
              extMag:
                loadout.mods.extMag !== undefined ? loadout.mods.extMag : this.loadout.mods.extMag,
              silencer:
                loadout.mods.silencer !== undefined
                  ? loadout.mods.silencer
                  : this.loadout.mods.silencer,
            }
          : {
              optic: this.loadout.mods.optic,
              extMag: this.loadout.mods.extMag,
              silencer: this.loadout.mods.silencer,
            },
      armorTier: loadout.armorTier !== undefined ? loadout.armorTier : this.loadout.armorTier,
      armorDurability:
        loadout.armorDurability !== undefined
          ? loadout.armorDurability
          : loadout.armorTier !== undefined && loadout.armorTier !== this.loadout.armorTier
            ? undefined
            : this.loadout.armorDurability,
      grenades: loadout.grenades !== undefined ? loadout.grenades : this.loadout.grenades,
      carriedKeys:
        loadout.carriedKeys !== undefined
          ? loadout.carriedKeys.slice()
          : this.loadout.carriedKeys.slice(),
      carriedMedkits:
        loadout.carriedMedkits !== undefined
          ? loadout.carriedMedkits
          : this.loadout.carriedMedkits,
      cosmetic:
        loadout.cosmetic !== undefined
          ? {
              featherColor: loadout.cosmetic.featherColor,
              helmetStyle: loadout.cosmetic.helmetStyle,
            }
          : {
              featherColor: this.loadout.cosmetic.featherColor,
              helmetStyle: this.loadout.cosmetic.helmetStyle,
            },
    };

    this.loadout = this.normalizeLoadout(merged);
    this.customRunId = this.loadout.runId;

    const p = this.player;
    const mods: WeaponMods = {
      optic: this.loadout.mods.optic,
      extMag: this.loadout.mods.extMag,
      silencer: this.loadout.mods.silencer,
    };
    const wm = this.getEffectiveWeaponMetrics(this.loadout.weaponId, mods);
    const armorSpec = ARMOR_SPECS[this.loadout.armorTier];

    p.bagMaxSlots = this.loadout.bagMaxSlots;
    p.safeboxMaxSlots = this.loadout.safeboxMaxSlots;
    p.weaponId = this.loadout.weaponId;
    p.mods = mods;
    p.maxAmmo = wm.maxAmmo;
    p.ammo = wm.maxAmmo;
    p.reloading = false;
    p.reloadTimer = 0;
    p.reloadDuration = wm.reloadDuration;
    p.spreadDeg = wm.baseSpreadDeg;
    p.armorTier = this.loadout.armorTier;
    p.armorDurability = this.loadout.armorDurability;
    p.armorMaxDurability = armorSpec.maxDurability;
    p.grenades =
      loadout.grenades !== undefined
        ? Math.max(0, Math.min(MAX_CARRIED_GRENADES, Math.floor(loadout.grenades)))
        : this.loadout.grenades;
    p.cosmetic = {
      featherColor: this.loadout.cosmetic.featherColor,
      helmetStyle: this.loadout.cosmetic.helmetStyle,
    };

    this.refreshVisionAndPrompts();
  }

  private getEffectiveWeaponMetrics(weaponId: WeaponId, mods: WeaponMods): {
    maxAmmo: number;
    reloadDuration: number;
    fireInterval: number;
    damage: number;
    pellets: number;
    projectileSpeed: number;
    projectileTtl: number;
    baseSpreadDeg: number;
    spreadPerShotDeg: number;
    maxSpreadDeg: number;
    moveSpeedScale: number;
    critMultiplier: number;
    gunshotRadius: number;
  } {
    const spec = WEAPON_SPECS[weaponId];
    const maxAmmo = mods.extMag
      ? Math.ceil(spec.maxAmmo * (1 + WEAPON_MOD_SPECS.ext_mag.magBonusRatio))
      : spec.maxAmmo;
    const spreadScale =
      (mods.optic ? WEAPON_MOD_SPECS.optic.spreadScale : 1) *
      (mods.silencer ? WEAPON_MOD_SPECS.silencer.spreadScale : 1);
    const gunshotRadius =
      spec.gunshotRadius * (mods.silencer ? WEAPON_MOD_SPECS.silencer.noiseScale : 1);

    return {
      maxAmmo,
      reloadDuration: spec.reloadDuration,
      fireInterval: spec.fireInterval,
      damage: spec.damage,
      pellets: spec.pellets,
      projectileSpeed: spec.projectileSpeed,
      projectileTtl: spec.range / spec.projectileSpeed,
      baseSpreadDeg: spec.baseSpreadDeg * spreadScale,
      spreadPerShotDeg: spec.spreadPerShotDeg * spreadScale,
      maxSpreadDeg: spec.maxSpreadDeg * spreadScale,
      moveSpeedScale: spec.moveSpeedScale,
      critMultiplier: spec.critMultiplier,
      gunshotRadius,
    };
  }

  private getEffectivePlayerSightRange(): number {
    if (this.map.mode === 'hideout') {
      return HIDEOUT_SIGHT_RANGE;
    }
    const weaponBonus = this.player?.weaponId === 'dmr' ? DMR_SIGHT_BONUS_METERS : 0;
    const opticBonus = this.player?.mods?.optic ? WEAPON_MOD_SPECS.optic.sightBonusMeters : 0;
    const baseSight = PLAYER_SIGHT_RANGE + weaponBonus + opticBonus;
    const sandstormScale = 1 - SANDSTORM_MAX_SIGHT_PENALTY * this.sandstormIntensity;
    return baseSight * sandstormScale;
  }

  private createInitialPlayer(map: MapDef): PlayerState {
    const sx = map.playerSpawn.x;
    const sz = map.playerSpawn.z;
    const mods: WeaponMods = {
      optic: this.loadout.mods.optic,
      extMag: this.loadout.mods.extMag,
      silencer: this.loadout.mods.silencer,
    };
    const wm = this.getEffectiveWeaponMetrics(this.loadout.weaponId, mods);
    const armorSpec = ARMOR_SPECS[this.loadout.armorTier];
    const initialBag: BagItem[] = [];
    for (let i = 0; i < this.loadout.carriedKeys.length && initialBag.length < this.loadout.bagMaxSlots; i++) {
      initialBag.push({
        uid: `carried_key_${i}`,
        itemId: this.loadout.carriedKeys[i]!,
        count: 1,
      });
    }
    for (let i = 0; i < this.loadout.carriedMedkits && initialBag.length < this.loadout.bagMaxSlots; i++) {
      initialBag.push({
        uid: `carried_medkit_${i}`,
        itemId: 'medkit',
        count: 1,
      });
    }
    const surface = map.getSurfaceAt(sx, sz);

    return {
      x: sx,
      z: sz,
      vx: 0,
      vz: 0,
      aimYaw: 0,
      aimX: sx + 4,
      aimZ: sz,
      hp: PLAYER_MAX_HP,
      maxHp: PLAYER_MAX_HP,
      alive: true,
      weaponId: this.loadout.weaponId,
      mods,
      cosmetic: {
        featherColor: this.loadout.cosmetic.featherColor,
        helmetStyle: this.loadout.cosmetic.helmetStyle,
      },
      armorTier: this.loadout.armorTier,
      armorDurability: this.loadout.armorDurability,
      armorMaxDurability: armorSpec.maxDurability,
      grenades: this.loadout.grenades,
      maxGrenades: MAX_CARRIED_GRENADES,
      ammo: wm.maxAmmo,
      maxAmmo: wm.maxAmmo,
      reloading: false,
      reloadTimer: 0,
      reloadDuration: wm.reloadDuration,
      fireCooldown: 0,
      spreadDeg: wm.baseSpreadDeg,
      timeSinceShot: 1,
      rolling: false,
      rollTimer: 0,
      rollDuration: ROLL_DURATION,
      rollCooldown: 0,
      rollDirX: 1,
      rollDirZ: 0,
      hitFlashTimer: 0,
      openContainerId: null,
      bagMaxSlots: this.loadout.bagMaxSlots,
      bag: initialBag,
      safeboxMaxSlots: this.loadout.safeboxMaxSlots,
      safebox: [],
      cash: 0,
      extractTimer: 0,
      extractDuration: EXTRACT_DURATION,
      extractZoneId: null,
      insideRoofZoneId: this.findRoofZone(sx, sz, map.roofZones),
      surface,
      onIce: surface === 'ice',
      stepAccum: 0,
      stopImpulseX: 0,
      stopImpulseZ: 0,
    };
  }

  private initFromMap(map: MapDef): void {
    this.doors = map.doors.map(cloneDoor);
    this.containers = map.containers.map(cloneContainer);
    this.barrels = (map.barrels ?? []).map(cloneBarrel);
    this.grenades = [];
    this.enemies = map.initialEnemies.map(cloneEnemy);
    this.enemyStepAccums = {};
    this.enemyWindupTimers = {};
    this.enemyWasEngagingPlayer = {};
    this.enemyAlertVocalCooldowns = {};
    this.bossBurstLeft = {};
    this.bossCharges = {};
    for (let i = 0; i < this.enemies.length; i++) {
      const eid = this.enemies[i]!.id;
      this.enemyStepAccums[eid] = 0;
      this.enemyWindupTimers[eid] = 0;
      this.enemyWasEngagingPlayer[eid] = false;
      this.enemyAlertVocalCooldowns[eid] = 0;
      this.bossBurstLeft[eid] = 0;
    }
    this.projectiles = [];
    this.projectileMeta = {};
    this.ripples = [];
    this.extractionZones = map.extractionZones.map((z) => ({
      id: z.id,
      x: z.x,
      z: z.z,
      radius: z.radius,
      active: z.active,
    }));
    this.player = this.createInitialPlayer(map);
    this.playerCritHonkCooldown = 0;
    this.stormIntensity = 0;
    this.lastStormMilestone = 0;
    this.sandstormIntensity = 0;
    this.bossesDefeated = [];
    this.vaultsUnlocked = [];
    this.refreshVisionAndPrompts();
  }

  reset(newSeed?: number, mapId?: MapId, loadout?: LoadoutConfig): void {
    const resolvedSeed = newSeed !== undefined ? newSeed : this.seed;
    const resolvedMapId: MapId = mapId !== undefined ? mapId : this.map.id;
    if (loadout !== undefined) {
      this.loadout = this.normalizeLoadout(loadout);
      this.customRunId = this.loadout.runId;
    } else {
      this.customRunId = null;
    }
    this.seed = resolvedSeed;
    this.rng = new SeededRng(resolvedSeed);
    this.runSeq += 1;
    const freshMap = this.createMapById(resolvedMapId, resolvedSeed);

    const mutableMap = this.map as {
      id: MapDef['id'];
      mode: MapDef['mode'];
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
      stations: MapDef['stations'];
      initialEnemies: EnemyEntity[];
      getSurfaceAt: MapDef['getSurfaceAt'];
    };
    mutableMap.id = freshMap.id;
    mutableMap.mode = freshMap.mode;
    mutableMap.width = freshMap.width;
    mutableMap.depth = freshMap.depth;
    mutableMap.tileSize = freshMap.tileSize;
    mutableMap.playerSpawn = freshMap.playerSpawn;
    mutableMap.obstacles = freshMap.obstacles;
    mutableMap.doors = freshMap.doors;
    mutableMap.roofZones = freshMap.roofZones;
    mutableMap.containers = freshMap.containers;
    mutableMap.barrels = freshMap.barrels;
    mutableMap.extractionZones = freshMap.extractionZones;
    mutableMap.stations = freshMap.stations;
    mutableMap.initialEnemies = freshMap.initialEnemies;
    mutableMap.getSurfaceAt = freshMap.getSurfaceAt;

    this.timeSec = 0;
    this.phase = 'playing';
    this.kills = 0;
    this.nextEntitySeq = 1;
    this.settlement = null;
    this.pendingEvents = [];
    this.factionClashShots = 0;
    this.firstClashTimeSec = null;
    this.firstClashPos = null;

    this.initFromMap(this.map);
  }

  private findRoofZone(x: number, z: number, zones: readonly RoofZone[]): string | null {
    for (let i = 0; i < zones.length; i++) {
      const rz = zones[i]!;
      if (x >= rz.minX && x <= rz.maxX && z >= rz.minZ && z <= rz.maxZ) {
        return rz.id;
      }
    }
    return null;
  }

  private resolveMovementCollision(x: number, z: number, radius: number): Vec2 {
    let px = x;
    let pz = z;
    const halfMapW = this.map.width * 0.5 - radius;
    const halfMapD = this.map.depth * 0.5 - radius;

    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < this.map.obstacles.length; i++) {
        const o = this.map.obstacles[i]!;
        if (!o.blocksMove) continue;
        const resolved = resolveCircleAABB(
          px,
          pz,
          radius,
          o.x - o.halfW,
          o.x + o.halfW,
          o.z - o.halfD,
          o.z + o.halfD,
        );
        px = resolved.x;
        pz = resolved.z;
      }

      for (let i = 0; i < this.doors.length; i++) {
        const d = this.doors[i]!;
        if (d.open) continue;
        const resolved = resolveCircleAABB(
          px,
          pz,
          radius,
          d.x - d.halfW,
          d.x + d.halfW,
          d.z - d.halfD,
          d.z + d.halfD,
        );
        px = resolved.x;
        pz = resolved.z;
      }

      for (let i = 0; i < this.barrels.length; i++) {
        const b = this.barrels[i]!;
        if (b.exploded) continue;
        const resolved = resolveCircleCircle(px, pz, radius, b.x, b.z, b.radius);
        px = resolved.x;
        pz = resolved.z;
      }
    }

    px = Math.max(-halfMapW, Math.min(halfMapW, px));
    pz = Math.max(-halfMapD, Math.min(halfMapD, pz));
    return { x: px, z: pz };
  }

  private isPointInPlayerVision(px: number, pz: number): boolean {
    const sightRange = this.getEffectivePlayerSightRange();
    return isPointInVision(
      this.player.x,
      this.player.z,
      this.player.aimYaw,
      sightRange,
      this.map.mode === 'hideout' ? HIDEOUT_HALF_CONE_RAD : PLAYER_HALF_CONE_RAD,
      this.map.mode === 'hideout' ? HIDEOUT_FOOT_AURA_RADIUS : PLAYER_FOOT_AURA_RADIUS,
      px,
      pz,
      this.map.obstacles,
      this.doors,
    );
  }

  private refreshVisionAndPrompts(): void {
    const isHideout = this.map.mode === 'hideout';
    const sightRange = this.getEffectivePlayerSightRange();
    this.visibility = computeVisibilityPolygon(
      this.player.x,
      this.player.z,
      this.player.aimYaw,
      sightRange,
      isHideout ? HIDEOUT_HALF_CONE_RAD : PLAYER_HALF_CONE_RAD,
      isHideout ? HIDEOUT_FOOT_AURA_RADIUS : PLAYER_FOOT_AURA_RADIUS,
      this.map.obstacles,
      this.doors,
    );

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (!e.alive) {
        e.visibleToPlayer = false;
      } else {
        e.visibleToPlayer = this.isPointInPlayerVision(e.x, e.z);
      }
    }

    this.interactPrompt = this.computeInteractPrompt();
  }

  private computeInteractPrompt(): InteractPrompt | null {
    if (this.phase !== 'playing' || !this.player.alive) {
      return null;
    }

    let bestPrompt: InteractPrompt | null = null;
    let bestDist = Infinity;

    if (this.map.mode === 'hideout') {
      for (let i = 0; i < this.map.stations.length; i++) {
        const s = this.map.stations[i]!;
        const dist = hypot2(s.x - this.player.x, s.z - this.player.z);
        if (dist <= s.radius && dist < bestDist) {
          bestDist = dist;
          bestPrompt = {
            kind: s.kind,
            targetId: s.id,
            actionLabel: s.actionLabel,
            x: s.x,
            z: s.z,
          };
        }
      }
      return bestPrompt;
    }

    for (let i = 0; i < this.containers.length; i++) {
      const c = this.containers[i]!;
      const dist = hypot2(c.x - this.player.x, c.z - this.player.z);
      if (dist <= CONTAINER_PROMPT_RANGE && dist < bestDist) {
        if (hasLineOfSight(this.player.x, this.player.z, c.x, c.z, this.map.obstacles, this.doors)) {
          bestDist = dist;
          bestPrompt = {
            kind: 'container',
            targetId: c.id,
            actionLabel: '翻箱',
            x: c.x,
            z: c.z,
          };
        }
      }
    }

    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i]!;
      const dist = hypot2(d.x - this.player.x, d.z - this.player.z);
      if (dist <= DOOR_INTERACT_RANGE && dist < bestDist) {
        bestDist = dist;
        const isLocked = Boolean(d.lockedKeyId && !d.unlocked);
        const prompt: InteractPrompt = {
          kind: 'door',
          targetId: d.id,
          actionLabel: isLocked ? '开锁' : d.open ? '关门' : '开门',
          x: d.x,
          z: d.z,
        };
        if (isLocked && d.lockedKeyId) {
          prompt.lockedKeyId = d.lockedKeyId;
        }
        bestPrompt = prompt;
      }
    }

    return bestPrompt;
  }

  private addSoundRipple(
    x: number,
    z: number,
    kind: 'footstep' | 'gunshot',
    faction: FactionId,
    customMaxRadius?: number,
  ): void {
    const occluded =
      faction === 'player'
        ? false
        : !hasLineOfSight(this.player.x, this.player.z, x, z, this.map.obstacles, this.doors);

    let outsidePlayerFov = false;
    if (faction !== 'player') {
      if (occluded) {
        outsidePlayerFov = true;
      } else {
        const dx = x - this.player.x;
        const dz = z - this.player.z;
        const distSq = dx * dx + dz * dz;
        const isHideout = this.map.mode === 'hideout';
        const sightRange = this.getEffectivePlayerSightRange();
        const halfCone = isHideout ? HIDEOUT_HALF_CONE_RAD : PLAYER_HALF_CONE_RAD;
        if (distSq > sightRange * sightRange) {
          outsidePlayerFov = true;
        } else if (distSq > 1e-6) {
          const ang = Math.atan2(dz, dx);
          outsidePlayerFov = Math.abs(angleDelta(this.player.aimYaw, ang)) > halfCone;
        }
      }
    }

    const defaultRadius = kind === 'gunshot' ? GUNSHOT_HEAR_RADIUS : FOOTSTEP_HEAR_RADIUS;
    this.ripples.push({
      id: `rip_${this.nextEntitySeq++}`,
      x,
      z,
      kind,
      faction,
      occludedFromPlayer: occluded,
      outsidePlayerFov,
      age: 0,
      maxAge: kind === 'gunshot' ? 0.72 : 0.42,
      maxRadius: customMaxRadius !== undefined ? customMaxRadius : defaultRadius,
    });
  }

  private spawnProjectile(
    ownerId: string,
    faction: FactionId,
    x: number,
    z: number,
    yaw: number,
    speed: number,
    damage: number,
    ttl: number,
    critMult = 1.5,
  ): void {
    const id = `proj_${this.nextEntitySeq++}`;
    this.projectiles.push({
      id,
      ownerId,
      faction,
      x,
      z,
      prevX: x,
      prevZ: z,
      vx: Math.cos(yaw) * speed,
      vz: Math.sin(yaw) * speed,
      damage,
      ttl,
      alive: true,
      critMultiplier: critMult,
    });
    this.projectileMeta[id] = {
      critMult,
      originX: x,
      originZ: z,
    };
  }

  private buildSettlement(extracted: boolean): RunSettlement {
    const runId =
      this.customRunId ??
      `run_${this.seed}_${this.runSeq}_${Math.round(this.timeSec * 1000)}`;
    const rawCashCarried = this.player.cash;
    const safeboxItems = cloneBag(this.player.safebox);

    if (!extracted) {
      return {
        runId,
        extracted: false,
        durationSec: this.timeSec,
        kills: this.kills,
        items: [],
        safeboxItems,
        rawCashCarried,
        cash: 0,
        totalValue: null,
        armorTier: 0,
        armorDurability: 0,
        grenadesLeft: this.player.grenades,
        bossesDefeated: this.bossesDefeated.slice(),
        vaultsUnlocked: this.vaultsUnlocked.slice(),
      };
    }

    let itemsValue = 0;
    for (let i = 0; i < this.player.bag.length; i++) {
      const item = this.player.bag[i]!;
      itemsValue += getItemDef(item.itemId).value * item.count;
    }
    for (let i = 0; i < this.player.safebox.length; i++) {
      const item = this.player.safebox[i]!;
      itemsValue += getItemDef(item.itemId).value * item.count;
    }
    const rawTotal = rawCashCarried + itemsValue;

    return {
      runId,
      extracted: true,
      durationSec: this.timeSec,
      kills: this.kills,
      items: cloneBag(this.player.bag),
      safeboxItems,
      rawCashCarried,
      cash: rawCashCarried,
      totalValue: rawTotal > 0 ? rawTotal : null,
      armorTier: this.player.armorTier,
      armorDurability: this.player.armorDurability,
      grenadesLeft: this.player.grenades,
      bossesDefeated: this.bossesDefeated.slice(),
      vaultsUnlocked: this.vaultsUnlocked.slice(),
    };
  }

  openContainer(id: string): boolean {
    if (this.phase !== 'playing' || !this.player.alive) {
      return false;
    }
    for (let i = 0; i < this.containers.length; i++) {
      const c = this.containers[i]!;
      if (c.id !== id) continue;
      const dist = hypot2(c.x - this.player.x, c.z - this.player.z);
      if (dist > Math.max(CONTAINER_OPEN_RANGE, CONTAINER_PROMPT_RANGE)) {
        return false;
      }
      if (!hasLineOfSight(this.player.x, this.player.z, c.x, c.z, this.map.obstacles, this.doors)) {
        return false;
      }
      const newlyOpening = this.player.openContainerId !== c.id;
      this.player.openContainerId = c.id;
      c.openedOnce = true;

      const dx = c.x - this.player.x;
      const dz = c.z - this.player.z;
      if (dx * dx + dz * dz > 1e-6) {
        this.player.aimYaw = Math.atan2(dz, dx);
        this.player.aimX = c.x;
        this.player.aimZ = c.z;
      }

      if (newlyOpening) {
        this.pendingEvents.push({
          type: 'container_opened',
          containerId: c.id,
          kind: c.kind,
          x: c.x,
          z: c.z,
        });
      }
      this.refreshVisionAndPrompts();
      return true;
    }
    return false;
  }

  closeContainer(): void {
    this.player.openContainerId = null;
  }

  takeLootSlot(containerId: string, slotUid: string): SimEvent[] {
    if (this.phase !== 'playing' || !this.player.alive) {
      return [];
    }
    if (this.player.openContainerId !== containerId) {
      return [];
    }

    let container: LootContainer | null = null;
    for (let i = 0; i < this.containers.length; i++) {
      if (this.containers[i]!.id === containerId) {
        container = this.containers[i]!;
        break;
      }
    }
    if (!container) {
      return [];
    }
    const dist = hypot2(container.x - this.player.x, container.z - this.player.z);
    if (dist > CONTAINER_AUTO_CLOSE_RANGE) {
      return [];
    }

    let slot: LootSlot | null = null;
    for (let i = 0; i < container.slots.length; i++) {
      if (container.slots[i]!.uid === slotUid) {
        slot = container.slots[i]!;
        break;
      }
    }
    if (!slot || slot.taken || !slot.revealed) {
      return [];
    }

    const def = getItemDef(slot.itemId);
    const totalVal = def.value * slot.count;

    if (def.isCurrency) {
      slot.taken = true;
      this.player.cash += totalVal;
      return [
        {
          type: 'loot_taken',
          itemId: slot.itemId,
          rarity: def.rarity,
          isCurrency: true,
          value: totalVal,
        },
      ];
    }

    // Tactical grenade pickup goes directly to grenade stock if room available
    let partialGrenadeAdded = 0;
    if (def.isGrenade && this.player.grenades < this.player.maxGrenades) {
      const space = this.player.maxGrenades - this.player.grenades;
      const added = Math.min(space, slot.count);
      this.player.grenades += added;
      if (added >= slot.count) {
        slot.taken = true;
        return [
          {
            type: 'loot_taken',
            itemId: slot.itemId,
            rarity: def.rarity,
            isCurrency: false,
            value: totalVal,
          },
        ];
      }
      slot.count -= added;
      partialGrenadeAdded = added;
    }

    // Auto-equip armor if strictly higher tier or repairs damaged same-tier armor
    if (def.armorTier !== undefined) {
      const newTier = def.armorTier;
      const newMaxDur = ARMOR_SPECS[newTier].maxDurability;
      const shouldEquip =
        newTier > this.player.armorTier ||
        (newTier === this.player.armorTier && this.player.armorDurability < this.player.armorMaxDurability);
      if (shouldEquip) {
        slot.taken = true;
        this.player.armorTier = newTier;
        this.player.armorMaxDurability = newMaxDur;
        this.player.armorDurability = newMaxDur;
        return [
          {
            type: 'loot_taken',
            itemId: slot.itemId,
            rarity: def.rarity,
            isCurrency: false,
            value: totalVal,
          },
        ];
      }
    }

    if (this.player.bag.length >= this.player.bagMaxSlots) {
      if (partialGrenadeAdded > 0) {
        return [
          {
            type: 'loot_taken',
            itemId: slot.itemId,
            rarity: def.rarity,
            isCurrency: false,
            value: def.value * partialGrenadeAdded,
          },
        ];
      }
      return [];
    }

    slot.taken = true;
    this.player.bag.push({
      uid: slot.uid,
      itemId: slot.itemId,
      count: slot.count,
    });

    return [
      {
        type: 'loot_taken',
        itemId: slot.itemId,
        rarity: def.rarity,
        isCurrency: false,
        value: totalVal,
      },
    ];
  }

  /**
   * Atomically moves an item from player bag to secure safebox.
   * If safebox is full, atomically swaps with safebox[0] (zero loss, zero duplication).
   */
  moveBagToSafebox(uid: string): boolean {
    if (this.phase !== 'playing' || !this.player.alive || this.player.safeboxMaxSlots <= 0) {
      return false;
    }
    let bagIdx = -1;
    for (let i = 0; i < this.player.bag.length; i++) {
      if (this.player.bag[i]!.uid === uid) {
        bagIdx = i;
        break;
      }
    }
    if (bagIdx < 0) {
      return false;
    }

    if (this.player.safebox.length < this.player.safeboxMaxSlots) {
      const removed = this.player.bag.splice(bagIdx, 1)[0]!;
      this.player.safebox.push(removed);
      return true;
    }

    // Safebox full: atomic 1-for-1 swap with safebox[0]
    const fromBag = this.player.bag[bagIdx]!;
    const fromSafe = this.player.safebox[0]!;
    this.player.bag[bagIdx] = fromSafe;
    this.player.safebox[0] = fromBag;
    return true;
  }

  /**
   * Atomically moves an item from secure safebox back into player bag (if bag has space).
   */
  moveSafeboxToBag(uid: string): boolean {
    if (this.phase !== 'playing' || !this.player.alive) {
      return false;
    }
    if (this.player.bag.length >= this.player.bagMaxSlots) {
      return false;
    }
    let safeIdx = -1;
    for (let i = 0; i < this.player.safebox.length; i++) {
      if (this.player.safebox[i]!.uid === uid) {
        safeIdx = i;
        break;
      }
    }
    if (safeIdx < 0) {
      return false;
    }
    const removed = this.player.safebox.splice(safeIdx, 1)[0]!;
    this.player.bag.push(removed);
    return true;
  }

  /**
   * Directly takes a revealed container loot slot into secure safebox.
   * Currency/grenades are credited normally; keys & valuables enter safebox atomically.
   * Strictly requires the container to be the currently open container within interaction range.
   */
  takeLootSlotToSafebox(slotUid: string, containerId?: string): SimEvent[] {
    if (this.phase !== 'playing' || !this.player.alive) {
      return [];
    }

    const openId = this.player.openContainerId;
    if (openId === null) {
      return [];
    }
    if (containerId !== undefined && containerId !== openId) {
      return [];
    }

    let targetContainer: LootContainer | null = null;
    for (let i = 0; i < this.containers.length; i++) {
      const c = this.containers[i]!;
      if (c.id === openId) {
        targetContainer = c;
        break;
      }
    }
    if (!targetContainer) {
      return [];
    }
    const dist = hypot2(targetContainer.x - this.player.x, targetContainer.z - this.player.z);
    if (dist > CONTAINER_AUTO_CLOSE_RANGE) {
      return [];
    }

    let slot: LootSlot | null = null;
    for (let s = 0; s < targetContainer.slots.length; s++) {
      if (targetContainer.slots[s]!.uid === slotUid) {
        slot = targetContainer.slots[s]!;
        break;
      }
    }
    if (!slot || slot.taken || !slot.revealed) {
      return [];
    }

    const def = getItemDef(slot.itemId);
    const totalVal = def.value * slot.count;

    if (def.isCurrency) {
      slot.taken = true;
      this.player.cash += totalVal;
      return [
        {
          type: 'loot_taken',
          itemId: slot.itemId,
          rarity: def.rarity,
          isCurrency: true,
          value: totalVal,
        },
      ];
    }

    let partialGrenadeAdded = 0;
    if (def.isGrenade && this.player.grenades < this.player.maxGrenades) {
      const space = this.player.maxGrenades - this.player.grenades;
      const added = Math.min(space, slot.count);
      this.player.grenades += added;
      if (added >= slot.count) {
        slot.taken = true;
        return [
          {
            type: 'loot_taken',
            itemId: slot.itemId,
            rarity: def.rarity,
            isCurrency: false,
            value: totalVal,
          },
        ];
      }
      slot.count -= added;
      partialGrenadeAdded = added;
    }

    if (this.player.safebox.length < this.player.safeboxMaxSlots) {
      slot.taken = true;
      this.player.safebox.push({
        uid: slot.uid,
        itemId: slot.itemId,
        count: slot.count,
      });
      return [
        {
          type: 'loot_taken',
          itemId: slot.itemId,
          rarity: def.rarity,
          isCurrency: false,
          value: totalVal,
        },
      ];
    }

    // Safebox full: displace safebox[0] into bag if bag has space
    if (this.player.safebox.length > 0 && this.player.bag.length < this.player.bagMaxSlots) {
      slot.taken = true;
      const displaced = this.player.safebox[0]!;
      this.player.bag.push(displaced);
      this.player.safebox[0] = {
        uid: slot.uid,
        itemId: slot.itemId,
        count: slot.count,
      };
      return [
        {
          type: 'loot_taken',
          itemId: slot.itemId,
          rarity: def.rarity,
          isCurrency: false,
          value: totalVal,
        },
      ];
    }

    if (partialGrenadeAdded > 0) {
      return [
        {
          type: 'loot_taken',
          itemId: slot.itemId,
          rarity: def.rarity,
          isCurrency: false,
          value: def.value * partialGrenadeAdded,
        },
      ];
    }

    return [];
  }

  private consumeKeyFromInventory(keyId: KeyItemId): boolean {
    for (let i = 0; i < this.player.bag.length; i++) {
      const item = this.player.bag[i]!;
      if (item.itemId === keyId) {
        if (item.count > 1) {
          item.count -= 1;
        } else {
          this.player.bag.splice(i, 1);
        }
        return true;
      }
    }
    for (let i = 0; i < this.player.safebox.length; i++) {
      const item = this.player.safebox[i]!;
      if (item.itemId === keyId) {
        if (item.count > 1) {
          item.count -= 1;
        } else {
          this.player.safebox.splice(i, 1);
        }
        return true;
      }
    }
    return false;
  }

  toggleDoor(doorId: string): SimEvent[] {
    if (this.phase !== 'playing') {
      return [];
    }

    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i]!;
      if (d.id !== doorId) continue;

      if (d.lockedKeyId && !d.unlocked) {
        const consumed = this.consumeKeyFromInventory(d.lockedKeyId);
        if (!consumed) {
          return [
            {
              type: 'door_locked_deny',
              doorId: d.id,
              requiredKeyId: d.lockedKeyId,
              x: d.x,
              z: d.z,
            },
          ];
        }
        d.unlocked = true;
        d.open = true;
        if (this.map.id !== 'hideout_yard') {
          const raidId = this.map.id as RaidMapId;
          if (this.vaultsUnlocked.indexOf(raidId) < 0) {
            this.vaultsUnlocked.push(raidId);
          }
        }
        this.refreshVisionAndPrompts();
        return [
          {
            type: 'door_unlocked',
            doorId: d.id,
            keyId: d.lockedKeyId,
            mapId: this.map.id,
            x: d.x,
            z: d.z,
          },
          {
            type: 'door_toggled',
            doorId: d.id,
            open: true,
            x: d.x,
            z: d.z,
          },
        ];
      }

      d.open = !d.open;

      // If closing the door, nudge any overlapping player or enemy out of the closed door slab
      if (!d.open) {
        const pPos = this.resolveMovementCollision(this.player.x, this.player.z, PLAYER_RADIUS);
        this.player.x = pPos.x;
        this.player.z = pPos.z;
        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j]!;
          if (!e.alive) continue;
          const ePos = this.resolveMovementCollision(e.x, e.z, ENEMY_RADIUS);
          e.x = ePos.x;
          e.z = ePos.z;
        }
      }

      this.refreshVisionAndPrompts();

      return [
        {
          type: 'door_toggled',
          doorId: d.id,
          open: d.open,
          x: d.x,
          z: d.z,
        },
      ];
    }

    return [];
  }

  /**
   * Interacts with the nearest eligible door or loot container.
   * For locked vault doors, atomically checks bag + safebox and consumes 1 matching key.
   */
  interactNearest(): SimEvent[] {
    if (this.phase !== 'playing' || !this.player.alive) {
      return [];
    }
    const prompt = this.computeInteractPrompt();
    if (!prompt) {
      if (this.player.openContainerId !== null) {
        this.closeContainer();
      }
      return [];
    }
    if (prompt.kind === 'door') {
      return this.toggleDoor(prompt.targetId);
    }
    if (prompt.kind === 'container') {
      if (this.player.openContainerId === prompt.targetId) {
        return [];
      }
      this.openContainer(prompt.targetId);
      const out: SimEvent[] = [];
      while (this.pendingEvents.length > 0) {
        out.push(this.pendingEvents.shift()!);
      }
      return out;
    }
    return [];
  }

  /**
   * Throws a player grenade toward (targetX, targetZ) (defaults to current aim point),
   * clamped to 11m and stopped by solid walls / closed doors via `castAimRay`.
   */
  throwGrenade(targetX?: number, targetZ?: number): SimEvent[] {
    if (
      this.phase !== 'playing' ||
      !this.player.alive ||
      this.map.mode === 'hideout' ||
      this.player.grenades <= 0
    ) {
      return [];
    }

    const p = this.player;
    const rawTx = targetX !== undefined ? targetX : p.aimX;
    const rawTz = targetZ !== undefined ? targetZ : p.aimZ;
    let dx = rawTx - p.x;
    let dz = rawTz - p.z;
    let dist = hypot2(dx, dz);

    if (dist < 1e-4) {
      dx = Math.cos(p.aimYaw);
      dz = Math.sin(p.aimYaw);
      dist = 4.0;
    } else {
      dx /= dist;
      dz /= dist;
      dist = Math.min(dist, GRENADE_MAX_THROW_DIST);
    }

    const ray = castAimRay(this.map, this.doors, p.x, p.z, dx, dz, dist);
    const landDist = ray.blocked ? Math.max(0.35, ray.distance - 0.35) : dist;
    const landX = p.x + dx * landDist;
    const landZ = p.z + dz * landDist;

    p.grenades -= 1;
    this.grenades.push({
      id: `gren_${this.nextEntitySeq++}`,
      ownerFaction: 'player',
      x: p.x,
      z: p.z,
      startX: p.x,
      startZ: p.z,
      targetX: landX,
      targetZ: landZ,
      fuseTimer: GRENADE_FUSE_SEC,
      maxFuse: GRENADE_FUSE_SEC,
      radius: GRENADE_BLAST_RADIUS,
      exploded: false,
    });

    return [
      {
        type: 'grenade_thrown',
        ownerFaction: 'player',
        x: p.x,
        z: p.z,
        targetX: landX,
        targetZ: landZ,
      },
    ];
  }

  useQuickHeal(itemId?: 'bandage' | 'medkit' | 'biscuit'): SimEvent[] {
    if (this.phase !== 'playing' || !this.player.alive || this.player.hp >= this.player.maxHp) {
      return [];
    }

    const missingHp = this.player.maxHp - this.player.hp;
    const priority: readonly ('bandage' | 'medkit' | 'biscuit')[] =
      itemId !== undefined
        ? [itemId]
        : missingHp >= 45
          ? ['medkit', 'bandage', 'biscuit']
          : ['bandage', 'biscuit', 'medkit'];

    let foundIndex = -1;
    for (let p = 0; p < priority.length && foundIndex < 0; p++) {
      const want = priority[p]!;
      for (let i = 0; i < this.player.bag.length; i++) {
        if (this.player.bag[i]!.itemId === want) {
          foundIndex = i;
          break;
        }
      }
    }

    if (foundIndex < 0) {
      return [];
    }

    const bagItem = this.player.bag[foundIndex]!;
    const def = getItemDef(bagItem.itemId);
    const healAmount = def.healAmount ?? 0;
    if (healAmount <= 0) {
      return [];
    }

    if (bagItem.count > 1) {
      bagItem.count -= 1;
    } else {
      this.player.bag.splice(foundIndex, 1);
    }

    const actualHeal = Math.min(missingHp, healAmount);
    this.player.hp += actualHeal;

    return [{ type: 'player_heal', amount: actualHeal }];
  }

  private applyPlayerDamage(
    rawDamage: number,
    hitX: number,
    hitZ: number,
    events: SimEvent[],
    fromX?: number,
    fromZ?: number,
  ): void {
    if (!this.player.alive || this.phase !== 'playing' || rawDamage <= 0) {
      return;
    }

    let actualDamage = rawDamage;
    let armorAbsorbed = 0;

    if (this.player.armorTier > 0 && this.player.armorDurability > 0) {
      const spec = ARMOR_SPECS[this.player.armorTier];
      if (spec.damageReduction > 0) {
        const idealAbsorb = Math.max(1, Math.round(rawDamage * spec.damageReduction));
        armorAbsorbed = Math.min(this.player.armorDurability, idealAbsorb);
        actualDamage = Math.max(0, rawDamage - armorAbsorbed);
        const durabilityLoss = Math.max(4, Math.round(rawDamage * 0.78));
        this.player.armorDurability = Math.max(0, this.player.armorDurability - durabilityLoss);
        if (this.player.armorDurability <= 0) {
          this.player.armorTier = 0;
          this.player.armorDurability = 0;
          this.player.armorMaxDurability = 0;
          events.push({ type: 'armor_broken', x: this.player.x, z: this.player.z });
        }
      }
    }

    this.player.hp = Math.max(0, this.player.hp - actualDamage);
    this.player.hitFlashTimer = 0.18;

    const hitEv: Extract<SimEvent, { type: 'hit_player' }> = {
      type: 'hit_player',
      x: hitX,
      z: hitZ,
      damage: actualDamage,
    };
    if (armorAbsorbed > 0) {
      hitEv.armorAbsorbed = armorAbsorbed;
    }
    if (fromX !== undefined) {
      hitEv.fromX = fromX;
    }
    if (fromZ !== undefined) {
      hitEv.fromZ = fromZ;
    }
    events.push(hitEv);

    events.push({
      type: 'goose_honk',
      kind: 'hit',
      x: this.player.x,
      z: this.player.z,
      isPlayer: true,
      occluded: false,
    });

    if (this.player.hp <= 0 && this.phase === 'playing') {
      this.player.alive = false;
      this.player.openContainerId = null;
      this.phase = 'defeated';
      this.settlement = this.buildSettlement(false);
      events.push({ type: 'run_ended', extracted: false });
    }
  }

  private handleEnemyDeath(enemy: EnemyEntity, killedByPlayer: boolean, events: SimEvent[]): void {
    enemy.alive = false;
    enemy.vx = 0;
    enemy.vz = 0;
    enemy.visibleToPlayer = false;
    enemy.telegraphType = null;
    enemy.telegraphTimer = 0;
    delete this.bossCharges[enemy.id];

    if (killedByPlayer) {
      this.kills += 1;
    }

    if (enemy.isBoss && enemy.bossKind) {
      if (this.bossesDefeated.indexOf(enemy.bossKind) < 0) {
        this.bossesDefeated.push(enemy.bossKind);
      }
      events.push({
        type: 'boss_defeated',
        enemyId: enemy.id,
        bossKind: enemy.bossKind,
        bossName: enemy.bossName ?? '头目',
        x: enemy.x,
        z: enemy.z,
      });
    }

    this.spawnEnemyDrop(enemy);
  }

  private applyExplosionDamage(
    cx: number,
    cz: number,
    radius: number,
    maxDamage: number,
    causedByPlayer: boolean,
    events: SimEvent[],
  ): void {
    const chainQueue: ExplosiveBarrel[] = [];

    // 1. Damage enemies in blast radius (blocked by solid walls & closed doors)
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (!e.alive) continue;
      const dist = hypot2(e.x - cx, e.z - cz);
      if (dist > radius + ENEMY_RADIUS) continue;
      if (!hasLineOfSight(cx, cz, e.x, e.z, this.map.obstacles, this.doors)) continue;
      const falloff = Math.max(0.55, 1 - 0.35 * (dist / Math.max(0.01, radius)));
      const dmg = Math.max(1, Math.round(maxDamage * falloff));
      e.hp = Math.max(0, e.hp - dmg);
      e.hitFlashTimer = 0.16;
      const killed = e.hp <= 0;
      if (killed) {
        this.handleEnemyDeath(e, causedByPlayer, events);
      } else {
        e.alertTimer = Math.max(e.alertTimer, 6.0);
        e.investigateTarget = { x: cx, z: cz };
        if (e.state === 'patrol') e.state = 'alert';
      }
      events.push({
        type: 'hit_enemy',
        enemyId: e.id,
        faction: e.faction,
        x: e.x,
        z: e.z,
        damage: dmg,
        crit: false,
        killed,
        isPlayer: causedByPlayer,
      });
    }

    // 2. Damage player in blast radius (unless in roll invulnerability window or occluded by wall/closed door)
    const playerInvuln = this.player.rolling && this.player.rollTimer < ROLL_INVULN_DURATION;
    if (this.player.alive && !playerInvuln) {
      const pDist = hypot2(this.player.x - cx, this.player.z - cz);
      if (
        pDist <= radius + PLAYER_RADIUS &&
        hasLineOfSight(cx, cz, this.player.x, this.player.z, this.map.obstacles, this.doors)
      ) {
        const falloff = Math.max(0.5, 1 - 0.4 * (pDist / Math.max(0.01, radius)));
        const dmg = Math.max(1, Math.round(maxDamage * falloff));
        this.applyPlayerDamage(dmg, this.player.x, this.player.z, events, cx, cz);
      }
    }

    // 3. Chain-detonate unexploded barrels inside blast radius with unobstructed line of sight
    for (let i = 0; i < this.barrels.length; i++) {
      const b = this.barrels[i]!;
      if (b.exploded) continue;
      const dist = hypot2(b.x - cx, b.z - cz);
      if (
        dist <= radius + b.radius &&
        hasLineOfSight(cx, cz, b.x, b.z, this.map.obstacles, this.doors)
      ) {
        b.hp = Math.max(0, b.hp - maxDamage);
        if (b.hp <= 0) {
          chainQueue.push(b);
        }
      }
    }

    for (let i = 0; i < chainQueue.length; i++) {
      this.explodeBarrel(chainQueue[i]!, causedByPlayer, events);
    }
  }

  private explodeBarrel(barrel: ExplosiveBarrel, causedByPlayer: boolean, events: SimEvent[]): void {
    if (barrel.exploded) return;
    barrel.exploded = true;
    barrel.hp = 0;
    barrel.explodeAnim = 1.0;

    events.push({
      type: 'barrel_exploded',
      barrelId: barrel.id,
      x: barrel.x,
      z: barrel.z,
      radius: BARREL_BLAST_RADIUS,
    });
    this.addSoundRipple(barrel.x, barrel.z, 'gunshot', causedByPlayer ? 'player' : 'guard_goose', 22.0);
    this.applyExplosionDamage(
      barrel.x,
      barrel.z,
      BARREL_BLAST_RADIUS,
      BARREL_BLAST_DAMAGE,
      causedByPlayer,
      events,
    );
  }

  private stepEnvironment(dt: number, events: SimEvent[]): void {
    // 1. Decay exploded barrel blast animations
    for (let i = 0; i < this.barrels.length; i++) {
      const b = this.barrels[i]!;
      if (b.exploded && b.explodeAnim > 0) {
        b.explodeAnim = Math.max(0, b.explodeAnim - dt * 1.6);
      }
    }

    // 2. Desert Depot periodic sandstorm (every 45s, active during 33s..45s with smooth ramp)
    if (this.map.id === 'desert_depot') {
      const cycleT = this.timeSec % SANDSTORM_CYCLE_SEC;
      if (cycleT >= SANDSTORM_START_SEC) {
        const u = (cycleT - SANDSTORM_START_SEC) / SANDSTORM_DURATION_SEC;
        if (u < 0.25) {
          this.sandstormIntensity = smoothstep01(u / 0.25);
        } else if (u > 0.75) {
          this.sandstormIntensity = smoothstep01((1 - u) / 0.25);
        } else {
          this.sandstormIntensity = 1;
        }
      } else {
        this.sandstormIntensity = 0;
      }
    } else {
      this.sandstormIntensity = 0;
    }

    // 3. Raid 95s storm night ramp (95s..115s -> 0..1)
    if (this.map.mode === 'raid' && this.timeSec >= STORM_NIGHT_START_SEC) {
      const nextStorm = Math.min(1, (this.timeSec - STORM_NIGHT_START_SEC) / STORM_NIGHT_RAMP_SEC);
      this.stormIntensity = nextStorm;
      const milestone = nextStorm >= 1 ? 3 : nextStorm >= 0.5 ? 2 : nextStorm > 0 ? 1 : 0;
      if (milestone > this.lastStormMilestone) {
        this.lastStormMilestone = milestone;
        events.push({ type: 'storm_phase', intensity: nextStorm });
      }
    } else {
      this.stormIntensity = 0;
    }
  }

  private stepGrenades(dt: number, events: SimEvent[]): void {
    let writeIdx = 0;
    for (let i = 0; i < this.grenades.length; i++) {
      const g = this.grenades[i]!;
      if (g.exploded) continue;

      g.fuseTimer = Math.max(0, g.fuseTimer - dt);
      const elapsedRatio = 1 - g.fuseTimer / Math.max(0.01, g.maxFuse);
      const flightRatio = Math.min(1, elapsedRatio / 0.65);
      g.x = g.startX + (g.targetX - g.startX) * flightRatio;
      g.z = g.startZ + (g.targetZ - g.startZ) * flightRatio;

      if (g.fuseTimer <= 0) {
        g.exploded = true;
        events.push({
          type: 'grenade_exploded',
          x: g.x,
          z: g.z,
          radius: g.radius,
        });
        this.addSoundRipple(g.x, g.z, 'gunshot', g.ownerFaction, 22.0);
        const dmg = g.ownerFaction === 'player' ? GRENADE_BLAST_DAMAGE : BOSS_GRENADE_DAMAGE;
        this.applyExplosionDamage(g.x, g.z, g.radius, dmg, g.ownerFaction === 'player', events);
      } else {
        this.grenades[writeIdx++] = g;
      }
    }
    this.grenades.length = writeIdx;
  }

  step(dt: number, input: PlayerInput): SimEvent[] {
    if (this.phase !== 'playing') {
      return [];
    }

    const stepDt = Math.max(0, Math.min(dt, MAX_STEP_DT));
    const events: SimEvent[] = this.pendingEvents.length > 0 ? this.pendingEvents.splice(0) : [];

    if (stepDt === 0) {
      this.refreshVisionAndPrompts();
      return events;
    }

    this.timeSec += stepDt;

    // 0. Environment weather, sandstorm, storm night, barrel visuals
    this.stepEnvironment(stepDt, events);

    // 1. Update doors smooth open animation
    for (let i = 0; i < this.doors.length; i++) {
      const d = this.doors[i]!;
      const target = d.open ? 1 : 0;
      const rate = 6.0 * stepDt;
      if (d.openAnim < target) {
        d.openAnim = Math.min(target, d.openAnim + rate);
      } else if (d.openAnim > target) {
        d.openAnim = Math.max(target, d.openAnim - rate);
      }
    }

    // 2. Player actions, movement, weapon, grenades, interactions
    this.stepPlayer(stepDt, input, events);

    if (this.map.mode !== 'hideout') {
      // 3. Open container two-beat reveal progression & auto-close distance check
      this.stepContainers(stepDt, events);

      // 4. Thrown grenades fuse & detonation
      this.stepGrenades(stepDt, events);

      // 5. Dual-faction + Named Boss AI
      this.stepEnemies(stepDt, events);

      // 6. Projectiles (shared obstacle & door raycast + barrel/entity collision)
      this.stepProjectiles(stepDt, events);
    }

    // 7. Sound ripples aging & cleanup
    this.stepRipples(stepDt);

    if (this.map.mode !== 'hideout') {
      // 8. 3-second extraction countdown & idempotent settlement
      this.stepExtraction(stepDt, events);
    }

    // 9. Refresh exact visibility polygon, enemy visibility flags, and interact prompt
    this.refreshVisionAndPrompts();

    return events;
  }

  private stepPlayer(dt: number, input: PlayerInput, events: SimEvent[]): void {
    const p = this.player;
    if (!p.alive) return;

    const wm = this.getEffectiveWeaponMetrics(p.weaponId, p.mods);

    // Timers
    if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
    if (p.rollCooldown > 0) p.rollCooldown = Math.max(0, p.rollCooldown - dt);
    if (p.fireCooldown > 0) p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    if (this.playerCritHonkCooldown > 0) {
      this.playerCritHonkCooldown = Math.max(0, this.playerCritHonkCooldown - dt);
    }
    p.timeSinceShot += dt;

    // Spread exponential recovery after >= 90ms firing pause
    const activelyFiring =
      this.map.mode !== 'hideout' &&
      input.firing &&
      !p.rolling &&
      !p.reloading &&
      p.ammo > 0;
    if (!activelyFiring && p.timeSinceShot >= SPREAD_RECOVERY_DELAY) {
      if (p.spreadDeg > wm.baseSpreadDeg) {
        p.spreadDeg =
          wm.baseSpreadDeg +
          (p.spreadDeg - wm.baseSpreadDeg) * Math.exp(-SPREAD_RECOVERY_RATE * dt);
        if (p.spreadDeg - wm.baseSpreadDeg < 0.01) {
          p.spreadDeg = wm.baseSpreadDeg;
        }
      }
    }

    // Reload timer
    if (p.reloading) {
      p.reloadTimer += dt;
      if (p.reloadTimer >= p.reloadDuration) {
        p.reloading = false;
        p.reloadTimer = 0;
        p.ammo = p.maxAmmo;
        events.push({ type: 'reload_done' });
      }
    }

    // Aim update
    p.aimX = input.aimX;
    p.aimZ = input.aimZ;
    const aimDx = p.aimX - p.x;
    const aimDz = p.aimZ - p.z;
    if (aimDx * aimDx + aimDz * aimDz > 1e-6) {
      p.aimYaw = Math.atan2(aimDz, aimDx);
    }

    // Quick heal button
    if (input.healPressed) {
      const healEvs = this.useQuickHeal();
      for (let i = 0; i < healEvs.length; i++) events.push(healEvs[i]!);
    }

    // Grenade throw button
    if (input.grenadePressed) {
      const grenEvs = this.throwGrenade(p.aimX, p.aimZ);
      for (let i = 0; i < grenEvs.length; i++) events.push(grenEvs[i]!);
    }

    // Interact button (open/close container or unlock/toggle door)
    if (input.interactPressed) {
      const interactEvs = this.interactNearest();
      for (let i = 0; i < interactEvs.length; i++) events.push(interactEvs[i]!);
    }

    // Movement input normalization
    let rawMoveX = input.moveX;
    let rawMoveZ = input.moveZ;
    const rawMoveMag = hypot2(rawMoveX, rawMoveZ);
    if (rawMoveMag > 1) {
      rawMoveX /= rawMoveMag;
      rawMoveZ /= rawMoveMag;
    }

    // Start dodge roll
    if (input.rollPressed && !p.rolling && p.rollCooldown <= 0) {
      p.rolling = true;
      p.rollTimer = 0;
      p.rollCooldown = ROLL_COOLDOWN;
      p.openContainerId = null;
      if (rawMoveMag > 0.1) {
        p.rollDirX = rawMoveX / Math.max(1e-6, hypot2(rawMoveX, rawMoveZ));
        p.rollDirZ = rawMoveZ / Math.max(1e-6, hypot2(rawMoveX, rawMoveZ));
      } else {
        p.rollDirX = Math.cos(p.aimYaw);
        p.rollDirZ = Math.sin(p.aimYaw);
      }
      events.push({
        type: 'player_roll',
        x: p.x,
        z: p.z,
        dirX: p.rollDirX,
        dirZ: p.rollDirZ,
      });
      events.push({
        type: 'goose_honk',
        kind: 'dodge',
        x: p.x,
        z: p.z,
        isPlayer: true,
        occluded: false,
      });
    }

    // Movement velocity, ice sliding inertia & sudden-stop neck/helmet impulse
    const prevVx = p.vx;
    const prevVz = p.vz;
    const prevX = p.x;
    const prevZ = p.z;
    const baseMoveSpeed = PLAYER_SPEED * wm.moveSpeedScale;

    if (p.rolling) {
      p.rollTimer += dt;
      p.vx = p.rollDirX * ROLL_SPEED;
      p.vz = p.rollDirZ * ROLL_SPEED;
      if (p.rollTimer >= p.rollDuration) {
        p.rolling = false;
        p.rollTimer = 0;
      }
    } else if (p.onIce) {
      const targetVx = rawMoveX * baseMoveSpeed * PLAYER_ICE_SPEED_MULT;
      const targetVz = rawMoveZ * baseMoveSpeed * PLAYER_ICE_SPEED_MULT;
      const iceBlend = 1 - Math.exp(-PLAYER_ICE_DRAG_RATE * dt);
      p.vx = p.vx + (targetVx - p.vx) * iceBlend;
      p.vz = p.vz + (targetVz - p.vz) * iceBlend;
    } else {
      p.vx = rawMoveX * baseMoveSpeed;
      p.vz = rawMoveZ * baseMoveSpeed;
    }

    // Single-frame crisp sudden-stop / reversal impulse
    p.stopImpulseX = 0;
    p.stopImpulseZ = 0;

    const prevSpeed = hypot2(prevVx, prevVz);
    const currSpeed = hypot2(p.vx, p.vz);
    const dotVel = prevVx * p.vx + prevVz * p.vz;
    if (prevSpeed > 1.5 && (currSpeed < 0.6 || dotVel < 0)) {
      let ix = (prevVx - p.vx) * STOP_IMPULSE_SCALE;
      let iz = (prevVz - p.vz) * STOP_IMPULSE_SCALE;
      const mag = hypot2(ix, iz);
      if (mag > STOP_IMPULSE_MAX) {
        const scale = STOP_IMPULSE_MAX / mag;
        ix *= scale;
        iz *= scale;
      }
      p.stopImpulseX = ix;
      p.stopImpulseZ = iz;
    }

    // Integrate & collide against obstacles + closed doors + barrels
    const resolved = this.resolveMovementCollision(
      p.x + p.vx * dt,
      p.z + p.vz * dt,
      PLAYER_RADIUS,
    );
    p.x = resolved.x;
    p.z = resolved.z;

    const movedDist = hypot2(p.x - prevX, p.z - prevZ);
    p.surface = this.map.getSurfaceAt(p.x, p.z);
    p.onIce = p.surface === 'ice';
    p.insideRoofZoneId = this.findRoofZone(p.x, p.z, this.map.roofZones);

    if (!p.rolling && movedDist > 0.001) {
      p.stepAccum += movedDist;
      if (p.stepAccum >= PLAYER_STEP_STRIDE) {
        p.stepAccum -= PLAYER_STEP_STRIDE;
        events.push({
          type: 'footstep',
          faction: 'player',
          x: p.x,
          z: p.z,
          surface: p.surface,
          occluded: false,
        });
        this.addSoundRipple(p.x, p.z, 'footstep', 'player');
      }
    }

    // Weapon actions disabled inside safe hideout yard
    if (this.map.mode !== 'hideout') {
      // Manual reload
      if (input.reloadPressed && !p.reloading && p.ammo < p.maxAmmo) {
        p.reloading = true;
        p.reloadTimer = 0;
        events.push({ type: 'reload_start' });
      }

      // Firing active weapon (short_rifle / pump_shotgun / smg / dmr)
      if (input.firing && !p.rolling && !p.reloading) {
        if (p.openContainerId !== null) {
          p.openContainerId = null;
        }
        if (p.ammo <= 0) {
          events.push({ type: 'dry_fire', x: p.x, z: p.z });
          p.reloading = true;
          p.reloadTimer = 0;
          events.push({ type: 'reload_start' });
        } else if (p.fireCooldown <= 0) {
          p.ammo -= 1;
          p.fireCooldown = wm.fireInterval;
          p.timeSinceShot = 0;

          if (wm.pellets > 1) {
            // Multi-pellet fan (pump_shotgun)
            const fanHalfDeg = Math.max(2.0, wm.baseSpreadDeg);
            p.spreadDeg = Math.min(wm.maxSpreadDeg, p.spreadDeg + wm.spreadPerShotDeg);
            for (let k = 0; k < wm.pellets; k++) {
              const frac = (k / (wm.pellets - 1)) * 2 - 1;
              const rawDeg = frac * (fanHalfDeg * 0.92) + this.rng.range(-0.7, 0.7);
              const clampedDeg = Math.max(-fanHalfDeg, Math.min(fanHalfDeg, rawDeg));
              const pelletYaw = normalizeAngle(p.aimYaw + (clampedDeg * Math.PI) / 180);
              this.spawnProjectile(
                'player',
                'player',
                p.x,
                p.z,
                pelletYaw,
                wm.projectileSpeed,
                wm.damage,
                wm.projectileTtl,
                wm.critMultiplier,
              );
            }

            events.push({
              type: 'shot_fired',
              faction: 'player',
              weaponId: p.weaponId,
              silenced: p.mods.silencer,
              x: p.x,
              z: p.z,
              yaw: p.aimYaw,
              occluded: false,
              isPlayer: true,
            });
            this.addSoundRipple(p.x, p.z, 'gunshot', 'player', wm.gunshotRadius);
          } else {
            // Single-shot precision/auto weapon (short_rifle / smg / dmr)
            const halfSpreadRad = ((p.spreadDeg * 0.5) * Math.PI) / 180;
            const spreadOffset = this.rng.range(-halfSpreadRad, halfSpreadRad);
            const shotYaw = normalizeAngle(p.aimYaw + spreadOffset);

            p.spreadDeg = Math.min(wm.maxSpreadDeg, p.spreadDeg + wm.spreadPerShotDeg);

            this.spawnProjectile(
              'player',
              'player',
              p.x,
              p.z,
              shotYaw,
              wm.projectileSpeed,
              wm.damage,
              wm.projectileTtl,
              wm.critMultiplier,
            );

            events.push({
              type: 'shot_fired',
              faction: 'player',
              weaponId: p.weaponId,
              silenced: p.mods.silencer,
              x: p.x,
              z: p.z,
              yaw: shotYaw,
              occluded: false,
              isPlayer: true,
            });
            this.addSoundRipple(p.x, p.z, 'gunshot', 'player', wm.gunshotRadius);
          }
        }
      }
    }
  }

  private stepContainers(dt: number, events: SimEvent[]): void {
    const openId = this.player.openContainerId;

    for (let i = 0; i < this.containers.length; i++) {
      const c = this.containers[i]!;
      const isOpen = openId === c.id;

      if (isOpen) {
        const dist = hypot2(c.x - this.player.x, c.z - this.player.z);
        if (dist > CONTAINER_AUTO_CLOSE_RANGE) {
          this.player.openContainerId = null;
          continue;
        }
        c.lidOpenAnim = Math.min(1, c.lidOpenAnim + dt * 5.5);

        // Two-beat parallel reveal: normal slots pop open rapidly (~0.18-0.22s)
        // while gold/key slots hold a crisp golden suspense beat (~0.56-0.62s),
        // eliminating 1.6s+ sequential stalls on 4-slot Boss crates ('头目箱').
        for (let s = 0; s < c.slots.length; s++) {
          const slot = c.slots[s]!;
          if (slot.taken || slot.revealed) continue;
          const def = getItemDef(slot.itemId);
          slot.revealProgress = Math.min(1, slot.revealProgress + dt / def.revealSec);
          if (slot.revealProgress >= 1 - 1e-6) {
            slot.revealProgress = 1;
            slot.revealed = true;
            events.push({
              type: 'loot_revealed',
              containerId: c.id,
              slotUid: slot.uid,
              rarity: def.rarity,
            });
          }
        }
      } else if (c.lidOpenAnim > 0) {
        c.lidOpenAnim = Math.max(0, c.lidOpenAnim - dt * 4.0);
      }
    }
  }

  private resolveBossTelegraphComplete(e: EnemyEntity, events: SimEvent[]): void {
    const tType = e.telegraphType;
    const tx = e.telegraphTargetX ?? e.x + Math.cos(e.yaw) * 6;
    const tz = e.telegraphTargetZ ?? e.z + Math.sin(e.yaw) * 6;
    e.telegraphType = null;
    e.telegraphTimer = 0;
    e.telegraphMaxTimer = 0;

    if (tType === 'charge') {
      const dx = tx - e.x;
      const dz = tz - e.z;
      const mag = Math.max(1e-5, hypot2(dx, dz));
      this.bossCharges[e.id] = {
        timer: BOSS_CHARGE_DURATION,
        dirX: dx / mag,
        dirZ: dz / mag,
        hitPlayer: false,
      };
      e.yaw = Math.atan2(dz, dx);
    } else if (tType === 'grenade') {
      const dx = tx - e.x;
      const dz = tz - e.z;
      const dist = Math.min(GRENADE_MAX_THROW_DIST, Math.max(1.0, hypot2(dx, dz)));
      const ux = dx / Math.max(1e-5, hypot2(dx, dz));
      const uz = dz / Math.max(1e-5, hypot2(dx, dz));
      const ray = castAimRay(this.map, this.doors, e.x, e.z, ux, uz, dist);
      const landDist = ray.blocked ? Math.max(0.5, ray.distance - 0.35) : dist;
      const landX = e.x + ux * landDist;
      const landZ = e.z + uz * landDist;

      this.grenades.push({
        id: `gren_${this.nextEntitySeq++}`,
        ownerFaction: e.faction,
        x: e.x,
        z: e.z,
        startX: e.x,
        startZ: e.z,
        targetX: landX,
        targetZ: landZ,
        fuseTimer: BOSS_GRENADE_FUSE_SEC,
        maxFuse: BOSS_GRENADE_FUSE_SEC,
        radius: BOSS_GRENADE_BLAST_RADIUS,
        exploded: false,
      });
      events.push({
        type: 'grenade_thrown',
        ownerFaction: e.faction,
        x: e.x,
        z: e.z,
        targetX: landX,
        targetZ: landZ,
      });
    } else if (tType === 'sniper') {
      const shotYaw = Math.atan2(tz - e.z, tx - e.x);
      e.yaw = shotYaw;
      this.spawnProjectile(
        e.id,
        e.faction,
        e.x,
        e.z,
        shotYaw,
        BOSS_SNIPER_SPEED,
        BOSS_SNIPER_DAMAGE,
        0.75,
        1.5,
      );
      const occluded = !hasLineOfSight(
        this.player.x,
        this.player.z,
        e.x,
        e.z,
        this.map.obstacles,
        this.doors,
      );
      events.push({
        type: 'shot_fired',
        faction: e.faction,
        weaponId: 'dmr',
        x: e.x,
        z: e.z,
        yaw: shotYaw,
        occluded,
        isPlayer: false,
      });
      this.addSoundRipple(e.x, e.z, 'gunshot', e.faction, 22.0);
    }
  }

  private stepEnemies(dt: number, events: SimEvent[]): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (!e.alive) continue;

      if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
      if (e.fireCooldown > 0) e.fireCooldown = Math.max(0, e.fireCooldown - dt);
      if (e.honkCooldown > 0) e.honkCooldown = Math.max(0, e.honkCooldown - dt);
      if (e.alertTimer > 0) e.alertTimer = Math.max(0, e.alertTimer - dt);
      if (e.specialCooldown !== undefined && e.specialCooldown > 0) {
        e.specialCooldown = Math.max(0, e.specialCooldown - dt);
      }
      const curWindup = this.enemyWindupTimers[e.id] ?? 0;
      if (curWindup > 0) {
        this.enemyWindupTimers[e.id] = Math.max(0, curWindup - dt);
      }
      const curAlertVocalCd = this.enemyAlertVocalCooldowns[e.id] ?? 0;
      if (curAlertVocalCd > 0) {
        this.enemyAlertVocalCooldowns[e.id] = Math.max(0, curAlertVocalCd - dt);
      }

      const prevX = e.x;
      const prevZ = e.z;

      // Active Boss charge dash execution
      const activeCharge = this.bossCharges[e.id];
      if (activeCharge) {
        activeCharge.timer -= dt;
        e.vx = activeCharge.dirX * BOSS_CHARGE_SPEED;
        e.vz = activeCharge.dirZ * BOSS_CHARGE_SPEED;
        const resolved = this.resolveMovementCollision(
          e.x + e.vx * dt,
          e.z + e.vz * dt,
          ENEMY_RADIUS,
        );
        e.x = resolved.x;
        e.z = resolved.z;

        const playerInvuln = this.player.rolling && this.player.rollTimer < ROLL_INVULN_DURATION;
        if (!activeCharge.hitPlayer && this.player.alive && !playerInvuln) {
          const distP = hypot2(this.player.x - e.x, this.player.z - e.z);
          if (distP <= PLAYER_RADIUS + ENEMY_RADIUS + 0.35) {
            activeCharge.hitPlayer = true;
            this.applyPlayerDamage(
              BOSS_CHARGE_DAMAGE,
              this.player.x,
              this.player.z,
              events,
              e.x,
              e.z,
            );
          }
        }

        if (activeCharge.timer <= 0) {
          delete this.bossCharges[e.id];
        }
        continue;
      }

      // Active Boss telegraph windup execution
      if (e.isBoss && e.telegraphType && e.telegraphTimer !== undefined && e.telegraphTimer > 0) {
        e.vx = 0;
        e.vz = 0;
        e.telegraphTimer = Math.max(0, e.telegraphTimer - dt);
        // Sniper tracks player during first half of 0.85s laser telegraph before locking
        if (
          e.telegraphType === 'sniper' &&
          e.telegraphTimer > 0.25 &&
          e.targetEntityId === 'player' &&
          this.player.alive &&
          hasLineOfSight(e.x, e.z, this.player.x, this.player.z, this.map.obstacles, this.doors)
        ) {
          e.telegraphTargetX = this.player.x;
          e.telegraphTargetZ = this.player.z;
          e.yaw = Math.atan2(this.player.z - e.z, this.player.x - e.x);
        }
        if (e.telegraphTimer <= 0) {
          this.resolveBossTelegraphComplete(e, events);
        }
        continue;
      }

      const visionRange = e.isBoss ? BOSS_VISION_RANGE : ENEMY_VISION_RANGE;

      // 1. Visual perception: find nearest visible hostile entity (player or other AI faction)
      let visibleTargetId: string | null = null;
      let visibleTargetX = 0;
      let visibleTargetZ = 0;
      let visibleTargetFaction: FactionId | null = null;
      let bestTargetDist = Infinity;

      if (this.player.alive) {
        const dPlayer = hypot2(this.player.x - e.x, this.player.z - e.z);
        if (dPlayer <= visionRange) {
          const ang = Math.atan2(this.player.z - e.z, this.player.x - e.x);
          const inConeOrClose =
            dPlayer <= ENEMY_PROXIMITY_SENSE ||
            Math.abs(angleDelta(e.yaw, ang)) <= ENEMY_VISION_HALF_CONE;
          if (
            inConeOrClose &&
            hasLineOfSight(e.x, e.z, this.player.x, this.player.z, this.map.obstacles, this.doors)
          ) {
            bestTargetDist = dPlayer;
            visibleTargetId = 'player';
            visibleTargetX = this.player.x;
            visibleTargetZ = this.player.z;
            visibleTargetFaction = 'player';
          }
        }
      }

      for (let j = 0; j < this.enemies.length; j++) {
        if (i === j) continue;
        const other = this.enemies[j]!;
        if (!other.alive || other.faction === e.faction) continue;
        const dOther = hypot2(other.x - e.x, other.z - e.z);
        if (dOther >= bestTargetDist || dOther > visionRange) continue;
        const ang = Math.atan2(other.z - e.z, other.x - e.x);
        const inConeOrClose =
          dOther <= ENEMY_PROXIMITY_SENSE ||
          Math.abs(angleDelta(e.yaw, ang)) <= ENEMY_VISION_HALF_CONE;
        if (
          inConeOrClose &&
          hasLineOfSight(e.x, e.z, other.x, other.z, this.map.obstacles, this.doors)
        ) {
          bestTargetDist = dOther;
          visibleTargetId = other.id;
          visibleTargetX = other.x;
          visibleTargetZ = other.z;
          visibleTargetFaction = other.faction;
        }
      }

      // 2. Audio perception: hear gunshot or close footstep ripples from other factions
      if (visibleTargetId === null) {
        let heardRipple: SoundRipple | null = null;
        let heardPriority = -1;
        let heardDist = Infinity;
        for (let r = 0; r < this.ripples.length; r++) {
          const rip = this.ripples[r]!;
          if (rip.faction === e.faction) continue;
          const minAge = rip.kind === 'gunshot' ? 0.08 : 0;
          const maxAge = rip.kind === 'gunshot' ? 0.26 : 0.16;
          if (rip.age < minAge || rip.age > maxAge) continue;
          const dRip = hypot2(rip.x - e.x, rip.z - e.z);
          if (dRip > rip.maxRadius) continue;
          const prio = rip.kind === 'gunshot' ? 2 : 1;
          if (prio > heardPriority || (prio === heardPriority && dRip < heardDist)) {
            heardPriority = prio;
            heardDist = dRip;
            heardRipple = rip;
          }
        }

        if (heardRipple !== null) {
          const wasPatrolling = e.state === 'patrol';
          e.state = 'alert';
          e.investigateTarget = { x: heardRipple.x, z: heardRipple.z };
          e.alertTimer = 6.5;
          if (wasPatrolling && (this.enemyAlertVocalCooldowns[e.id] ?? 0) <= 0) {
            this.enemyAlertVocalCooldowns[e.id] = 4.0;
            const alertOccluded = !this.isPointInPlayerVision(e.x, e.z);
            this.addSoundRipple(e.x, e.z, 'footstep', e.faction);
            if (e.faction === 'guard_goose') {
              events.push({
                type: 'goose_honk',
                kind: 'alert',
                x: e.x,
                z: e.z,
                isPlayer: false,
                occluded: alertOccluded,
              });
            } else if (e.faction === 'stray_dog') {
              events.push({
                type: 'dog_yelp',
                x: e.x,
                z: e.z,
                occluded: alertOccluded,
              });
            }
          }
        }
      }

      // 3. Decision & movement
      let desiredVx = 0;
      let desiredVz = 0;

      if (visibleTargetId !== null && visibleTargetFaction !== null) {
        e.targetEntityId = visibleTargetId;
        e.investigateTarget = { x: visibleTargetX, z: visibleTargetZ };
        e.alertTimer = 5.0;

        // Fairness P0: first time spotting/engaging the player triggers a mandatory 0.38s alert windup
        if (visibleTargetFaction === 'player' && !this.enemyWasEngagingPlayer[e.id]) {
          this.enemyWasEngagingPlayer[e.id] = true;
          this.enemyWindupTimers[e.id] = ENEMY_ALERT_WINDUP_SEC;
          e.fireCooldown = Math.max(e.fireCooldown, ENEMY_ALERT_WINDUP_SEC);
          this.addSoundRipple(e.x, e.z, 'footstep', e.faction);
          const alertOccluded = !this.isPointInPlayerVision(e.x, e.z);
          if (e.faction === 'guard_goose') {
            events.push({
              type: 'goose_honk',
              kind: 'alert',
              x: e.x,
              z: e.z,
              isPlayer: false,
              occluded: alertOccluded,
            });
          } else if (e.faction === 'stray_dog') {
            events.push({
              type: 'dog_yelp',
              x: e.x,
              z: e.z,
              occluded: alertOccluded,
            });
          }
        }

        const lowHp = !e.isBoss && e.hp < e.maxHp * ENEMY_RETREAT_HP_RATIO;
        const aimToTarget = Math.atan2(visibleTargetZ - e.z, visibleTargetX - e.x);
        e.yaw = moveAngleToward(e.yaw, aimToTarget, 8.5 * dt);

        if (lowHp) {
          e.state = 'retreat';
          const awayX = e.x - visibleTargetX;
          const awayZ = e.z - visibleTargetZ;
          const awayMag = Math.max(1e-5, hypot2(awayX, awayZ));
          desiredVx = (awayX / awayMag) * ENEMY_RETREAT_SPEED;
          desiredVz = (awayZ / awayMag) * ENEMY_RETREAT_SPEED;
        } else {
          e.state = visibleTargetFaction === 'player' ? 'cover_fire' : 'faction_clash';
          const toX = visibleTargetX - e.x;
          const toZ = visibleTargetZ - e.z;
          const dist = Math.max(1e-5, bestTargetDist);
          const dirX = toX / dist;
          const dirZ = toZ / dist;
          const strafeSign = i % 2 === 0 ? 1 : -1;
          const perpX = -dirZ * strafeSign;
          const perpZ = dirX * strafeSign;

          let radial = 0;
          if (dist > 9.0) radial = 0.65;
          else if (dist < 4.8) radial = -0.55;

          desiredVx = (dirX * radial + perpX * 0.45) * ENEMY_PATROL_SPEED;
          desiredVz = (dirZ * radial + perpZ * 0.45) * ENEMY_PATROL_SPEED;
        }

        const windupRemaining =
          visibleTargetFaction === 'player' ? (this.enemyWindupTimers[e.id] ?? 0) : 0;

        // Named Boss Special Telegraph Attack
        if (
          e.isBoss &&
          e.bossKind &&
          windupRemaining <= 0 &&
          (e.specialCooldown ?? 0) <= 0 &&
          bestTargetDist <= 14.5
        ) {
          let telegraphType: BossTelegraphType = 'charge';
          let telegraphSec = 0.65;
          let nextCooldown = 5.5;

          if (e.bossKind === 'captain_goose') {
            telegraphType = 'charge';
            telegraphSec = 0.65;
            nextCooldown = 5.5;
          } else if (e.bossKind === 'harbor_juggernaut') {
            telegraphType = 'charge';
            telegraphSec = 0.7;
            nextCooldown = 5.8;
          } else if (e.bossKind === 'desert_bandit') {
            telegraphType = 'grenade';
            telegraphSec = 0.55;
            nextCooldown = 5.2;
          } else if (e.bossKind === 'snow_sniper') {
            telegraphType = 'sniper';
            telegraphSec = BOSS_SNIPER_TELEGRAPH_SEC;
            nextCooldown = 4.6;
          }

          e.telegraphType = telegraphType;
          e.telegraphTimer = telegraphSec;
          e.telegraphMaxTimer = telegraphSec;
          e.telegraphTargetX = visibleTargetX;
          e.telegraphTargetZ = visibleTargetZ;
          e.specialCooldown = nextCooldown;
          e.yaw = aimToTarget;

          events.push({
            type: 'boss_telegraph',
            enemyId: e.id,
            bossKind: e.bossKind,
            telegraphType,
            x: e.x,
            z: e.z,
            targetX: visibleTargetX,
            targetZ: visibleTargetZ,
          });
        } else if (
          windupRemaining <= 0 &&
          e.fireCooldown <= 0 &&
          Math.abs(angleDelta(e.yaw, aimToTarget)) <= 0.35
        ) {
          const isClashShot = visibleTargetFaction !== 'player';
          const occludedFromPlayer = !hasLineOfSight(
            this.player.x,
            this.player.z,
            e.x,
            e.z,
            this.map.obstacles,
            this.doors,
          );

          if (e.isBoss && e.bossKind === 'harbor_juggernaut') {
            // 5-pellet heavy shotgun fan
            e.fireCooldown = 1.15;
            for (let k = 0; k < 5; k++) {
              const frac = (k / 4) * 2 - 1;
              const pelletYaw = normalizeAngle(aimToTarget + (frac * 13 * Math.PI) / 180);
              this.spawnProjectile(e.id, e.faction, e.x, e.z, pelletYaw, 23, 9, 0.48);
            }
            events.push({
              type: 'shot_fired',
              faction: e.faction,
              weaponId: 'pump_shotgun',
              x: e.x,
              z: e.z,
              yaw: aimToTarget,
              occluded: occludedFromPlayer,
              isPlayer: false,
            });
            this.addSoundRipple(e.x, e.z, 'gunshot', e.faction);
          } else if (e.isBoss && e.bossKind === 'captain_goose') {
            // 3-round burst fire
            const remaining = (this.bossBurstLeft[e.id] ?? 0) > 0 ? this.bossBurstLeft[e.id]! : 3;
            const nextLeft = remaining - 1;
            this.bossBurstLeft[e.id] = nextLeft;
            e.fireCooldown = nextLeft > 0 ? 0.12 : 1.05;
            const shotYaw = normalizeAngle(aimToTarget + this.rng.range(-0.05, 0.05));
            this.spawnProjectile(e.id, e.faction, e.x, e.z, shotYaw, 29, 13, 0.85);
            events.push({
              type: 'shot_fired',
              faction: e.faction,
              weaponId: 'short_rifle',
              x: e.x,
              z: e.z,
              yaw: shotYaw,
              occluded: occludedFromPlayer,
              isPlayer: false,
            });
            this.addSoundRipple(e.x, e.z, 'gunshot', e.faction);
          } else if (e.isBoss && e.bossKind === 'desert_bandit') {
            // High-rate SMG rapid fire
            e.fireCooldown = 0.26;
            const shotYaw = normalizeAngle(aimToTarget + this.rng.range(-0.09, 0.09));
            this.spawnProjectile(e.id, e.faction, e.x, e.z, shotYaw, 27, 11, 0.78);
            events.push({
              type: 'shot_fired',
              faction: e.faction,
              weaponId: 'smg',
              x: e.x,
              z: e.z,
              yaw: shotYaw,
              occluded: occludedFromPlayer,
              isPlayer: false,
            });
            this.addSoundRipple(e.x, e.z, 'gunshot', e.faction);
          } else if (e.isBoss && e.bossKind === 'snow_sniper') {
            // Precision DMR follow-up fire
            e.fireCooldown = 0.95;
            const shotYaw = normalizeAngle(aimToTarget + this.rng.range(-0.025, 0.025));
            this.spawnProjectile(e.id, e.faction, e.x, e.z, shotYaw, 34, 18, 0.85);
            events.push({
              type: 'shot_fired',
              faction: e.faction,
              weaponId: 'dmr',
              x: e.x,
              z: e.z,
              yaw: shotYaw,
              occluded: occludedFromPlayer,
              isPlayer: false,
            });
            this.addSoundRipple(e.x, e.z, 'gunshot', e.faction);
          } else {
            const baseInterval = e.faction === 'guard_goose' ? 0.56 : 0.48;
            e.fireCooldown = baseInterval + this.rng.range(-0.06, 0.08);
            const inaccuracy = this.rng.range(-0.075, 0.075);
            const shotYaw = normalizeAngle(aimToTarget + inaccuracy);

            this.spawnProjectile(
              e.id,
              e.faction,
              e.x,
              e.z,
              shotYaw,
              ENEMY_BULLET_SPEED,
              ENEMY_BASE_DAMAGE,
              0.85,
            );

            events.push({
              type: 'shot_fired',
              faction: e.faction,
              x: e.x,
              z: e.z,
              yaw: shotYaw,
              occluded: occludedFromPlayer,
              isPlayer: false,
            });
            this.addSoundRipple(e.x, e.z, 'gunshot', e.faction);
          }

          if (isClashShot) {
            this.factionClashShots += 1;
            if (this.firstClashTimeSec === null) {
              this.firstClashTimeSec = this.timeSec;
              this.firstClashPos = { x: e.x, z: e.z };
            }
          }
        }
      } else if (e.investigateTarget !== null && e.alertTimer > 0) {
        e.state = 'alert';
        e.targetEntityId = null;

        const dx = e.investigateTarget.x - e.x;
        const dz = e.investigateTarget.z - e.z;
        const dist = hypot2(dx, dz);
        if (dist <= 1.2) {
          e.investigateTarget = null;
          e.alertTimer = 0;
          e.state = 'patrol';
        } else {
          const goalYaw = Math.atan2(dz, dx);
          e.yaw = moveAngleToward(e.yaw, goalYaw, 4.5 * dt);
          desiredVx = (dx / dist) * ENEMY_ALERT_SPEED;
          desiredVz = (dz / dist) * ENEMY_ALERT_SPEED;
        }
      } else {
        e.state = 'patrol';
        e.targetEntityId = null;
        e.investigateTarget = null;
        this.enemyWasEngagingPlayer[e.id] = false;
        this.enemyWindupTimers[e.id] = 0;

        if (e.waypoints.length > 0) {
          const wp = e.waypoints[e.waypointIndex % e.waypoints.length]!;
          const dx = wp.x - e.x;
          const dz = wp.z - e.z;
          const dist = hypot2(dx, dz);
          if (dist <= 0.55) {
            e.waypointIndex = (e.waypointIndex + 1) % e.waypoints.length;
          } else {
            const wpYaw = Math.atan2(dz, dx);
            e.yaw = moveAngleToward(e.yaw, wpYaw, 5.5 * dt);
            desiredVx = (dx / dist) * ENEMY_PATROL_SPEED;
            desiredVz = (dz / dist) * ENEMY_PATROL_SPEED;
          }
        }
      }

      // Soft separation between living enemies
      for (let j = 0; j < this.enemies.length; j++) {
        if (i === j) continue;
        const other = this.enemies[j]!;
        if (!other.alive) continue;
        const sx = e.x - other.x;
        const sz = e.z - other.z;
        const sDist = hypot2(sx, sz);
        if (sDist > 1e-4 && sDist < ENEMY_RADIUS * 2.4) {
          const push = ((ENEMY_RADIUS * 2.4 - sDist) / (ENEMY_RADIUS * 2.4)) * 2.5;
          desiredVx += (sx / sDist) * push;
          desiredVz += (sz / sDist) * push;
        }
      }

      e.vx = desiredVx;
      e.vz = desiredVz;

      const resolved = this.resolveMovementCollision(
        e.x + e.vx * dt,
        e.z + e.vz * dt,
        ENEMY_RADIUS,
      );
      e.x = resolved.x;
      e.z = resolved.z;

      const movedDist = hypot2(e.x - prevX, e.z - prevZ);
      if (movedDist > 0.001) {
        const distToPlayer = hypot2(e.x - this.player.x, e.z - this.player.z);
        const stepStride =
          distToPlayer <= ENEMY_NEAR_PLAYER_STEP_RANGE ? ENEMY_NEAR_STEP_STRIDE : ENEMY_STEP_STRIDE;
        const nextAccum = (this.enemyStepAccums[e.id] ?? 0) + movedDist;
        if (nextAccum >= stepStride) {
          this.enemyStepAccums[e.id] = nextAccum - stepStride;
          const occluded = !hasLineOfSight(
            this.player.x,
            this.player.z,
            e.x,
            e.z,
            this.map.obstacles,
            this.doors,
          );
          events.push({
            type: 'footstep',
            faction: e.faction,
            x: e.x,
            z: e.z,
            surface: this.map.getSurfaceAt(e.x, e.z),
            occluded,
          });
          this.addSoundRipple(e.x, e.z, 'footstep', e.faction);
        } else {
          this.enemyStepAccums[e.id] = nextAccum;
        }
      }
    }
  }

  private spawnEnemyDrop(enemy: EnemyEntity): void {
    const dropId = `drop_${enemy.id}`;
    enemy.lootDropId = dropId;

    if (enemy.isBoss && enemy.bossKind) {
      let keyId: KeyItemId = 'office_key';
      let goldItem: ItemKind = 'gold_egg';
      let extraItem: ItemKind = 'medkit';
      let cashMin = 180;
      let cashMax = 280;

      if (enemy.bossKind === 'captain_goose') {
        keyId = 'office_key';
        goldItem = 'gold_egg';
        extraItem = 'medkit';
        cashMin = 180;
        cashMax = 280;
      } else if (enemy.bossKind === 'harbor_juggernaut') {
        keyId = 'port_key';
        goldItem = 'gpu_card';
        extraItem = 'armor_2';
        cashMin = 220;
        cashMax = 340;
      } else if (enemy.bossKind === 'desert_bandit') {
        keyId = 'office_key';
        goldItem = 'gold_egg';
        extraItem = 'grenade';
        cashMin = 220;
        cashMax = 340;
      } else if (enemy.bossKind === 'snow_sniper') {
        keyId = 'port_key';
        goldItem = 'gold_egg';
        extraItem = 'medkit';
        cashMin = 240;
        cashMax = 360;
      }

      this.containers.push({
        id: dropId,
        kind: 'military_box',
        label: '头目箱',
        x: enemy.x,
        z: enemy.z,
        yaw: enemy.yaw,
        openedOnce: false,
        lidOpenAnim: 0,
        slots: [
          {
            uid: `${dropId}_0`,
            itemId: keyId,
            count: 1,
            revealProgress: 0,
            revealed: false,
            taken: false,
          },
          {
            uid: `${dropId}_1`,
            itemId: goldItem,
            count: 1,
            revealProgress: 0,
            revealed: false,
            taken: false,
          },
          {
            uid: `${dropId}_2`,
            itemId: 'cash',
            count: this.rng.int(cashMin, cashMax),
            revealProgress: 0,
            revealed: false,
            taken: false,
          },
          {
            uid: `${dropId}_3`,
            itemId: extraItem,
            count: 1,
            revealProgress: 0,
            revealed: false,
            taken: false,
          },
        ],
      });
      return;
    }

    const bonusPool: readonly ItemKind[] = ['bandage', 'battery', 'biscuit', 'ketchup', 'wrench'];
    const bonusItem = this.rng.pick(bonusPool);

    this.containers.push({
      id: dropId,
      kind: 'wood_crate',
      label: '掉落包',
      x: enemy.x,
      z: enemy.z,
      yaw: enemy.yaw,
      openedOnce: false,
      lidOpenAnim: 0,
      slots: [
        {
          uid: `${dropId}_0`,
          itemId: 'cash',
          count: this.rng.int(35, 85),
          revealProgress: 0,
          revealed: false,
          taken: false,
        },
        {
          uid: `${dropId}_1`,
          itemId: bonusItem,
          count: 1,
          revealProgress: 0,
          revealed: false,
          taken: false,
        },
      ],
    });
  }

  private stepProjectiles(dt: number, events: SimEvent[]): void {
    for (let i = 0; i < this.projectiles.length; i++) {
      const proj = this.projectiles[i]!;
      if (!proj.alive) continue;

      proj.ttl -= dt;
      if (proj.ttl <= 0) {
        proj.alive = false;
        continue;
      }

      proj.prevX = proj.x;
      proj.prevZ = proj.z;
      const nextX = proj.x + proj.vx * dt;
      const nextZ = proj.z + proj.vz * dt;

      // 1. Exact obstacle + closed-door raycast (shared truth source with castAimRay)
      const wallHit = raycastBullet(
        proj.prevX,
        proj.prevZ,
        nextX,
        nextZ,
        this.map.obstacles,
        this.doors,
      );
      const maxT = wallHit.hit ? wallHit.t : 1;

      // 2. Check entity & explosive barrel hits strictly BEFORE wallHit.t
      let hitEnemy: EnemyEntity | null = null;
      let hitBarrel: ExplosiveBarrel | null = null;
      let hitPlayer = false;
      let bestEntityT = maxT;

      // Check player hit (if enemy projectile and player not in dodge invulnerability window)
      const playerInvuln = this.player.rolling && this.player.rollTimer < ROLL_INVULN_DURATION;
      if (proj.faction !== 'player' && this.player.alive && !playerInvuln) {
        const tPlayer = intersectSegmentCircle(
          proj.prevX,
          proj.prevZ,
          nextX,
          nextZ,
          this.player.x,
          this.player.z,
          PLAYER_RADIUS,
        );
        if (tPlayer !== null && tPlayer < bestEntityT) {
          bestEntityT = tPlayer;
          hitPlayer = true;
          hitEnemy = null;
          hitBarrel = null;
        }
      }

      // Check living enemies of other factions
      for (let j = 0; j < this.enemies.length; j++) {
        const e = this.enemies[j]!;
        if (!e.alive || e.faction === proj.faction || e.id === proj.ownerId) continue;
        const tEnemy = intersectSegmentCircle(
          proj.prevX,
          proj.prevZ,
          nextX,
          nextZ,
          e.x,
          e.z,
          ENEMY_RADIUS,
        );
        if (tEnemy !== null && tEnemy < bestEntityT) {
          bestEntityT = tEnemy;
          hitEnemy = e;
          hitPlayer = false;
          hitBarrel = null;
        }
      }

      // Check unexploded explosive barrels
      for (let j = 0; j < this.barrels.length; j++) {
        const b = this.barrels[j]!;
        if (b.exploded) continue;
        const tBarrel = intersectSegmentCircle(
          proj.prevX,
          proj.prevZ,
          nextX,
          nextZ,
          b.x,
          b.z,
          b.radius,
        );
        if (tBarrel !== null && tBarrel < bestEntityT) {
          bestEntityT = tBarrel;
          hitBarrel = b;
          hitEnemy = null;
          hitPlayer = false;
        }
      }

      // 3. Resolve earliest hit (mutually exclusive: hitBarrel OR hitEnemy OR hitPlayer OR hitWall)
      if (hitBarrel !== null) {
        const hx = proj.prevX + (nextX - proj.prevX) * bestEntityT;
        const hz = proj.prevZ + (nextZ - proj.prevZ) * bestEntityT;
        const nx = hx - hitBarrel.x;
        const nz = hz - hitBarrel.z;
        const nLen = Math.max(1e-5, hypot2(nx, nz));

        events.push({
          type: 'hit_wall',
          x: hx,
          z: hz,
          nx: nx / nLen,
          nz: nz / nLen,
          material: 'metal',
          isPlayer: proj.faction === 'player',
        });

        hitBarrel.hp = Math.max(0, hitBarrel.hp - proj.damage);
        if (hitBarrel.hp <= 0) {
          this.explodeBarrel(hitBarrel, proj.faction === 'player', events);
        }

        proj.x = hx;
        proj.z = hz;
        proj.alive = false;
      } else if (hitEnemy !== null) {
        const hx = proj.prevX + (nextX - proj.prevX) * bestEntityT;
        const hz = proj.prevZ + (nextZ - proj.prevZ) * bestEntityT;
        const isPlayerShot = proj.faction === 'player';

        let crit = false;
        let finalDamage = proj.damage;
        if (isPlayerShot) {
          const incomingAngle = Math.atan2(-proj.vz, -proj.vx);
          if (Math.abs(angleDelta(hitEnemy.yaw, incomingAngle)) > BACKSTAB_FRONT_HALF_RAD) {
            crit = true;
            const meta = this.projectileMeta[proj.id];
            const critMult = proj.critMultiplier ?? (meta ? meta.critMult : 1.5);
            finalDamage = Math.round(proj.damage * critMult);
          }
        } else {
          finalDamage = Math.max(1, Math.round(proj.damage * ENEMY_AI_VS_AI_MULT));
        }

        const enemyOccluded = !hitEnemy.visibleToPlayer;

        hitEnemy.hp = Math.max(0, hitEnemy.hp - finalDamage);
        hitEnemy.hitFlashTimer = 0.14;
        const killed = hitEnemy.hp <= 0;

        if (killed) {
          this.handleEnemyDeath(hitEnemy, isPlayerShot, events);
        } else {
          const backDirX = -proj.vx;
          const backDirZ = -proj.vz;
          const backMag = Math.max(1e-5, hypot2(backDirX, backDirZ));
          hitEnemy.investigateTarget = {
            x: hitEnemy.x + (backDirX / backMag) * 6.0,
            z: hitEnemy.z + (backDirZ / backMag) * 6.0,
          };
          hitEnemy.alertTimer = Math.max(hitEnemy.alertTimer, 5.5);
          if (hitEnemy.state === 'patrol') {
            hitEnemy.state = 'alert';
          }
        }

        events.push({
          type: 'hit_enemy',
          enemyId: hitEnemy.id,
          faction: hitEnemy.faction,
          x: hx,
          z: hz,
          damage: finalDamage,
          crit,
          killed,
          isPlayer: isPlayerShot,
        });

        if (hitEnemy.honkCooldown <= 0) {
          hitEnemy.honkCooldown = 0.9;
          if (hitEnemy.faction === 'guard_goose') {
            events.push({
              type: 'goose_honk',
              kind: 'hit',
              x: hitEnemy.x,
              z: hitEnemy.z,
              isPlayer: false,
              occluded: enemyOccluded,
            });
          } else if (hitEnemy.faction === 'stray_dog') {
            events.push({
              type: 'dog_yelp',
              x: hitEnemy.x,
              z: hitEnemy.z,
              occluded: enemyOccluded,
            });
          }
        }

        if (isPlayerShot && crit && this.playerCritHonkCooldown <= 0) {
          this.playerCritHonkCooldown = 0.45;
          events.push({
            type: 'goose_honk',
            kind: 'crit',
            x: this.player.x,
            z: this.player.z,
            isPlayer: true,
            occluded: false,
          });
        }

        proj.x = hx;
        proj.z = hz;
        proj.alive = false;
      } else if (hitPlayer) {
        const hx = proj.prevX + (nextX - proj.prevX) * bestEntityT;
        const hz = proj.prevZ + (nextZ - proj.prevZ) * bestEntityT;

        const meta = this.projectileMeta[proj.id];
        let fromX = meta ? meta.originX : proj.prevX;
        let fromZ = meta ? meta.originZ : proj.prevZ;
        for (let j = 0; j < this.enemies.length; j++) {
          const attacker = this.enemies[j]!;
          if (attacker.id === proj.ownerId) {
            fromX = attacker.x;
            fromZ = attacker.z;
            break;
          }
        }

        this.applyPlayerDamage(proj.damage, hx, hz, events, fromX, fromZ);

        proj.x = hx;
        proj.z = hz;
        proj.alive = false;
      } else if (wallHit.hit) {
        events.push({
          type: 'hit_wall',
          x: wallHit.x,
          z: wallHit.z,
          nx: wallHit.nx,
          nz: wallHit.nz,
          material: wallHit.material,
          isPlayer: proj.faction === 'player',
        });
        proj.x = wallHit.x;
        proj.z = wallHit.z;
        proj.alive = false;
      } else {
        proj.x = nextX;
        proj.z = nextZ;
      }
    }

    // Compact dead projectiles
    let writeIdx = 0;
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i]!;
      if (p.alive) {
        this.projectiles[writeIdx++] = p;
      } else {
        delete this.projectileMeta[p.id];
      }
    }
    this.projectiles.length = writeIdx;
  }

  private stepRipples(dt: number): void {
    let writeIdx = 0;
    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[i]!;
      r.age += dt;
      if (r.age < r.maxAge) {
        this.ripples[writeIdx++] = r;
      }
    }
    this.ripples.length = writeIdx;
  }

  private stepExtraction(dt: number, events: SimEvent[]): void {
    if (this.phase !== 'playing' || !this.player.alive) {
      return;
    }

    let activeZone: ExtractionZone | null = null;
    for (let i = 0; i < this.extractionZones.length; i++) {
      const z = this.extractionZones[i]!;
      if (!z.active) continue;
      const dist = hypot2(this.player.x - z.x, this.player.z - z.z);
      if (dist <= z.radius) {
        activeZone = z;
        break;
      }
    }

    if (activeZone !== null) {
      const wasTimerZero = this.player.extractTimer === 0;
      const prevSecLeft = Math.ceil(this.player.extractDuration - this.player.extractTimer);
      this.player.extractZoneId = activeZone.id;
      this.player.extractTimer = Math.min(
        this.player.extractDuration,
        this.player.extractTimer + dt,
      );
      const nextSecLeft = Math.ceil(this.player.extractDuration - this.player.extractTimer);

      if (wasTimerZero && this.player.extractTimer > 0) {
        events.push({
          type: 'extract_tick',
          secondsLeft: Math.ceil(this.player.extractDuration),
        });
        this.addSoundRipple(
          this.player.x,
          this.player.z,
          'gunshot',
          'player',
          EXTRACT_BEACON_HEAR_RADIUS,
        );
      } else if (nextSecLeft !== prevSecLeft && nextSecLeft > 0) {
        events.push({ type: 'extract_tick', secondsLeft: nextSecLeft });
        this.addSoundRipple(
          this.player.x,
          this.player.z,
          'gunshot',
          'player',
          EXTRACT_BEACON_HEAR_RADIUS,
        );
      }

      if (this.player.extractTimer >= this.player.extractDuration && this.phase === 'playing') {
        this.player.openContainerId = null;
        this.phase = 'extracted';
        this.settlement = this.buildSettlement(true);
        events.push({ type: 'run_ended', extracted: true });
      }
    } else {
      this.player.extractTimer = 0;
      this.player.extractZoneId = null;
    }
  }

  getSnapshot(): WorldSnapshot {
    return {
      seed: this.seed,
      timeSec: this.timeSec,
      phase: this.phase,
      player: {
        ...this.player,
        mods: {
          optic: this.player.mods.optic,
          extMag: this.player.mods.extMag,
          silencer: this.player.mods.silencer,
        },
        cosmetic: {
          featherColor: this.player.cosmetic.featherColor,
          helmetStyle: this.player.cosmetic.helmetStyle,
        },
        bag: cloneBag(this.player.bag),
        safebox: cloneBag(this.player.safebox),
      },
      doors: this.doors.map(cloneDoor),
      containers: this.containers.map(cloneContainer),
      barrels: this.barrels.map(cloneBarrel),
      grenades: this.grenades.map(cloneGrenade),
      enemies: this.enemies.map(cloneEnemy),
      projectiles: this.projectiles.map((p) => ({ ...p })),
      ripples: this.ripples.map((r) => ({ ...r })),
      extractionZones: this.extractionZones.map((z) => ({ ...z })),
      visibility: {
        ...this.visibility,
        vertices: this.visibility.vertices.map((v) => ({ x: v.x, z: v.z })),
      },
      interactPrompt: this.interactPrompt ? { ...this.interactPrompt } : null,
      settlement: this.settlement
        ? {
            ...this.settlement,
            items: cloneBag(this.settlement.items),
            safeboxItems: cloneBag(this.settlement.safeboxItems),
            bossesDefeated: this.settlement.bossesDefeated.slice(),
            vaultsUnlocked: this.settlement.vaultsUnlocked.slice(),
          }
        : null,
      stormIntensity: this.stormIntensity,
      sandstormIntensity: this.sandstormIntensity,
      factionClashShots: this.factionClashShots,
      firstClashTimeSec: this.firstClashTimeSec,
      firstClashPos: this.firstClashPos
        ? { x: this.firstClashPos.x, z: this.firstClashPos.z }
        : null,
    };
  }
}
