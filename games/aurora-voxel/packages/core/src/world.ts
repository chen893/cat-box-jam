import {
  generateArchipelago,
  getArchipelagoInwardNormal,
  getArchipelagoSDF,
  getZoneAt,
  isInsidePool,
  isZoneWalkable,
} from './archipelago.ts';
import { clampChapterId, getChapterInfo } from './chapters.ts';
import {
  DIFFICULTY_INFO,
  formatRaidDropUid,
  getChapterValuableKind,
  makeValuableGear,
  RARITY_META,
  rebalanceSafeBox,
  rollLootItem,
} from './loot.ts';
import { SeededRng } from './prng.ts';
import {
  type ArchipelagoMap,
  type AutoTargetInfo,
  type BlackHoleEntity,
  type BossId,
  type BossTelegraphKind,
  type BridgeSpan,
  type ChapterId,
  type ChestVariant,
  type CraterMark,
  type DifficultyId,
  type EnemyKind,
  type EnemyState,
  type GearItem,
  type GlazeFusePulse,
  type GlazePoolZone,
  type HudLockpickStatus,
  type HudRouteCallout,
  type HudVaultSealStatus,
  type HudViewModel,
  type InputState,
  type IslandZone,
  type LootRarity,
  type MetaBonus,
  type MirrorPanelSpec,
  type OwnedUpgradeView,
  type PickupEntity,
  type PickupKind,
  type PlayerLoadout,
  type PlayerState,
  type ProjectileState,
  type PropEntity,
  type RaidSettlement,
  type RailArcZone,
  type RouteBiasKind,
  type RunPhase,
  type SimEvent,
  type SynergyId,
  type TetherLink,
  type UpgradeArchetype,
  type UpgradeChoiceView,
  type UpgradeId,
  type WeaponId,
  type WindLanePhase,
  type WindLaneSpec,
  type WindLaneState,
} from './types.ts';
import { getSynergyDef, getUpgradeDef, SYNERGY_DEFS, SYNERGY_IDS, UPGRADE_CATALOG } from './upgrades.ts';

const TOTAL_STAGES = 4;
export const HOLDOUT_EXTRACTION_DURATION = 12.0;
export const HOLDOUT_DECAY_RATE = 0.35;
export const BOSS_EXTRACT_DURATION = 2.2;
export const ABYSS_DESCENT_DURATION = 2.5;
export const CHEST_LOCKPICK_DURATION = 1.2;
export const SIDE_VAULT_CHEST_DURATION = 1.4;
export const CHEST_LOCKPICK_START_RADIUS = 2.3;
export const CHEST_LOCKPICK_BREAK_RADIUS = 2.5;
export const SIDE_VAULT_SEAL_DURATION = 25.0;
export const BRIDGE_COMMIT_FRACTION = 0.35;

const WIND_CYCLE_CALM = 3.8;
const WIND_CYCLE_WARN = 1.4;
const WIND_CYCLE_ACTIVE = 2.4;
const WIND_CYCLE_TOTAL = WIND_CYCLE_CALM + WIND_CYCLE_WARN + WIND_CYCLE_ACTIVE;

const DIFFICULTY_MULT: Record<DifficultyId, { hp: number; dmg: number; cd: number }> = {
  standard: { hp: 1.0, dmg: 1.0, cd: 1.0 },
  hardcore: { hp: 1.32, dmg: 1.35, cd: 0.84 },
  abyss: { hp: 1.65, dmg: 1.65, cd: 0.72 },
};

export class AuroraWorld {
  map: ArchipelagoMap;
  props: PropEntity[];
  readonly enemies: EnemyState[] = [];
  readonly projectiles: ProjectileState[] = [];
  readonly craters: CraterMark[] = [];
  readonly blackHoles: BlackHoleEntity[] = [];
  readonly tetherLinks: TetherLink[] = [];
  readonly railArcZones: RailArcZone[] = [];
  readonly glazePools: GlazePoolZone[] = [];
  readonly pickups: PickupEntity[] = [];
  readonly glazePulses: GlazeFusePulse[] = [];
  readonly player: PlayerState;

  readonly runId: number;
  readonly chapter: ChapterId;
  chapterClearedThisRun = false;
  sideVaultOpenedThisRun = false;
  depthTier = 1;
  difficulty: DifficultyId;
  stageIndex = 1;
  activeZoneId = 0;
  mainZoneId = 0;
  unlockedStage = 1;
  waveInStage = 1;
  totalWavesInStage = 2;
  phase: RunPhase = 'combat';
  upgradeChoices: UpgradeChoiceView[] = [];
  upgradeOfferSeq = 0;
  doubleChestAppraisalUsed = false;
  private pendingChestUpgrade = false;
  private pendingMidStageWave = false;
  private midWaveChestSpawned = false;

  simTime = 0;
  hitstopTimer = 0;
  waveDelayTimer = 0;
  extractionTimer = 0;
  extractingPortalStage = 0;
  extractingPortalZoneId = -1;
  extractionInCircle = false;
  descentTimer = 0;
  bannerText = '';
  bannerTimer = 2.4;

  private readonly seed: number;
  private rng: SeededRng;
  private nextEntityId = 1000;
  private dropSeq = 0;
  readonly trackedWeaponId: WeaponId | null = null;
  private pendingEvents: SimEvent[] = [];
  private maxCraters = 24;
  private lightningArcsThisStep = 0;
  private activeLockpickChestId: number | null = null;
  private chestInterruptCooldown = 0;
  private lastAppraisedChestContext: {
    chestId: number;
    crateStage: number;
    routeBias: RouteBiasKind | null;
    chestVariant: ChestVariant;
    x: number;
    z: number;
  } | null = null;

  private instantDashBuffer = 0;
  private tacticalBuffer = 0;
  private slashHitEnemies = new Set<number>();
  private slashHitProps = new Set<number>();
  private cliffPlowTriggeredThisSlash = false;
  private shotgunVolleyHits = new Map<number, Map<number, number>>();
  private shotgunVolleyShockwaves = new Set<number>();
  private tripwireTickTimer = 0;
  private prismFanRecentHits: Array<{ enemyId: number; x: number; z: number; time: number }> = [];
  private prismFanPairCooldowns = new Map<string, number>();
  private bridgeAmbushTriggered = new Set<number>();
  private pulseScorchedEnemies = new Map<number, Set<number>>();
  private windWarnedCycles = new Map<number, number>();
  private hasExplicitLoadout = false;
  private metaFortuneMult = 1.0;
  private metaReviveLevel = 0;

  constructor(
    seed = 20261129,
    meta: MetaBonus = { dashLevel: 0, reviveLevel: 0, hpLevel: 0 },
    difficulty: DifficultyId = 'standard',
    initialWeapon: WeaponId = 'pistol',
    loadout?: PlayerLoadout,
    runId = 1,
    chapter: number = 1,
  ) {
    this.seed = seed;
    this.runId = Math.max(1, Math.floor(runId));
    this.chapter = clampChapterId(chapter);
    this.difficulty = difficulty;
    this.hasExplicitLoadout = Boolean(loadout);
    this.trackedWeaponId = loadout?.trackedWeaponId ?? null;
    this.rng = new SeededRng((seed ^ Math.imul(this.chapter, 2654435761)) >>> 0 || 20261129);
    const { map, props } = generateArchipelago(seed, 1, this.chapter);
    this.map = map;
    this.props = props;
    this.player = this.createInitialPlayer(loadout?.meta ?? meta, initialWeapon, loadout);
    this.spawnSideVaultChests();
    this.activateZoneById(0);
  }

  private nextDropUid(): string {
    this.dropSeq += 1;
    return formatRaidDropUid(this.runId, this.dropSeq);
  }

  private createInitialPlayer(meta: MetaBonus, fallbackWeapon: WeaponId, loadout?: PlayerLoadout): PlayerState {
    const primaryWeapon: WeaponId = loadout?.primary.weaponId ?? fallbackWeapon;
    const unlockedWeapons: WeaponId[] = [primaryWeapon];
    const weaponOverclockTiers: Record<WeaponId, 1 | 2 | 3> = {
      pistol: 1,
      shotgun: 1,
      railgun: 1,
      chakram: 1,
      mortar: 1,
      tether: 1,
    };
    const weaponPermanentRarities: Record<WeaponId, LootRarity> = {
      pistol: 'common',
      shotgun: 'common',
      railgun: 'common',
      chakram: 'common',
      mortar: 'common',
      tether: 'common',
    };
    const weaponPowerMults: Record<WeaponId, number> = {
      pistol: 1,
      shotgun: 1,
      railgun: 1,
      chakram: 1,
      mortar: 1,
      tether: 1,
    };

    if (loadout) {
      const pm = RARITY_META[loadout.primary.rarity];
      weaponPermanentRarities[primaryWeapon] = loadout.primary.rarity;
      weaponPowerMults[primaryWeapon] = pm.powerMult;
      if (loadout.secondary?.weaponId) {
        const sw = loadout.secondary.weaponId;
        const sm = RARITY_META[loadout.secondary.rarity];
        if (!unlockedWeapons.includes(sw)) unlockedWeapons.push(sw);
        if (sm.powerMult >= weaponPowerMults[sw]) {
          weaponPermanentRarities[sw] = loadout.secondary.rarity;
          weaponPowerMults[sw] = sm.powerMult;
        }
      }
    }

    const coreKind = loadout?.core?.coreKind ?? null;
    const coreRarity = loadout?.core?.rarity ?? null;
    const coreMult = coreRarity ? RARITY_META[coreRarity].powerMult : 0;

    const aegisHpBonus = coreKind === 'aegis' ? Math.round(24 * coreMult) : 0;
    const aegisStartShield = coreKind === 'aegis' ? Math.round(14 * coreMult) : 0;
    const maxHp = 100 + meta.hpLevel * 20 + aegisHpBonus;
    const maxDashCharges = meta.dashLevel >= 1 ? 2 : 1;
    const dashCdMetaMult = meta.dashLevel >= 2 ? 0.85 : 1.0;
    const dashMaxCooldown =
      (coreKind === 'thruster' ? Math.max(0.76, 1.02 - 0.1 * coreMult) : 1.02) * dashCdMetaMult;
    const tacticalMaxCooldown = coreKind === 'prism' ? Math.max(2.5, 3.8 - 0.45 * coreMult) : 3.8;
    const moveSpeedMult = coreKind === 'thruster' ? 1 + 0.07 * coreMult : 1.0;
    const attackMetaMult = 1 + (meta.attackLevel ?? 0) * 0.06;
    const damageMult = (coreKind === 'prism' ? 1 + 0.11 * coreMult : 1.0) * attackMetaMult;
    const revivesLeft = meta.reviveLevel >= 1 ? 1 : 0;
    this.metaReviveLevel = meta.reviveLevel;
    this.metaFortuneMult = 1 + (meta.fortuneLevel ?? 0) * 0.1;
    const rerollsRemaining = 1 + (meta.hpLevel >= 2 ? 1 : 0);

    return {
      x: 0,
      y: 0,
      z: 3.8,
      vx: 0,
      vy: 0,
      vz: 0,
      facingX: 0,
      facingZ: -1,
      aimX: 0,
      aimZ: -1,
      weapon: primaryWeapon,
      unlockedWeapons,
      weaponOverclockTiers,
      weaponPermanentRarities,
      weaponPowerMults,
      coreKind,
      coreRarity,
      moveSpeedMult,
      damageMult,
      safeBoxSlots: loadout ? loadout.safeBoxSlots : 1,
      backpackMaxSlots: 6,
      safeBox: [],
      backpack: [],
      pinnedSafeUids: [],
      emergencyReviveUsed: false,
      hp: maxHp,
      maxHp,
      shield: aegisStartShield,
      maxShield: Math.max(30, aegisStartShield),
      shotCounter: 0,
      fireCooldown: 0,
      dashCharges: maxDashCharges,
      maxDashCharges,
      dashCooldown: 0,
      dashMaxCooldown,
      dashTimer: 0,
      invulnTimer: 0,
      parryWindowTimer: 0,
      revivesLeft,
      rerollsRemaining,
      tacticalCooldown: 0,
      tacticalMaxCooldown,
      hitFlash: 0,
      slashActiveTimer: 0,
      slashDuration: 0.09,
      slashAnimTimer: 0,
      slashAngle: 0,
      slashHeavy: false,
      slashRange: 3.45,
      stardust: 0,
      kills: 0,
      abyssKills: 0,
      parries: 0,
      propsBroken: 0,
      abyssCombo: 0,
      abyssComboTimer: 0,
      combo: 0,
      comboTimer: 0,
      overdriveCharge: 0,
      overdriveTimer: 0,
      nearCliff: false,
      walkCycle: 0,
      upgrades: [],
      upgradeLevels: {},
      activeSynergies: [],
    };
  }

  /**
   * Permanent Weapon Rarity Trait Gate:
   * Strictly checks `weaponPermanentRarities[weapon]` from Camp Vault loadout.
   * Temporary in-run `weaponOverclockTiers` NEVER unlocks Epic (Purple) or Legendary (Gold) traits!
   */
  hasPermanentWeaponTrait(weapon: WeaponId, minRarity: 'epic' | 'legendary'): boolean {
    const rarity = this.player.weaponPermanentRarities[weapon];
    if (minRarity === 'legendary') return rarity === 'legendary';
    return rarity === 'epic' || rarity === 'legendary';
  }

  hasSynergy(id: SynergyId): boolean {
    return this.player.activeSynergies.indexOf(id) >= 0;
  }

  /** Auto-awaken any Dual-Lv.2 Synergy Super-Weapon whose recipe halves have both reached Lv.2! */
  syncSynergies(): SynergyId[] {
    const newlyAwakened: SynergyId[] = [];
    for (let i = 0; i < SYNERGY_IDS.length; i++) {
      const synId = SYNERGY_IDS[i]!;
      if (this.player.activeSynergies.indexOf(synId) >= 0) continue;
      const def = SYNERGY_DEFS[synId];
      if (this.getUpgradeLevel(def.recipe[0]) >= 2 && this.getUpgradeLevel(def.recipe[1]) >= 2) {
        this.player.activeSynergies.push(synId);
        newlyAwakened.push(synId);
        this.bannerText = `★ 合体超武觉醒 · ${def.name}！`;
        this.bannerTimer = 3.6;
        this.pendingEvents.push({
          type: 'synergy_awakened',
          synergyId: synId,
          x: this.player.x,
          z: this.player.z,
        });
      }
    }
    return newlyAwakened;
  }

  setWeapon(weapon: WeaponId): void {
    if (!this.player.unlockedWeapons.includes(weapon)) {
      this.player.unlockedWeapons.push(weapon);
    }
    if (this.player.weapon === weapon) return;
    this.player.weapon = weapon;
    this.pendingEvents.push({ type: 'weapon_switched', weapon });
  }

  cycleUnlockedWeapon(): void {
    const list = this.player.unlockedWeapons;
    if (list.length <= 1) return;
    const idx = list.indexOf(this.player.weapon);
    const next = list[(idx + 1) % list.length]!;
    this.setWeapon(next);
  }

  getActiveZone(): IslandZone {
    return this.map.zones[this.activeZoneId] ?? this.map.zones[this.mainZoneId] ?? this.map.zones[0]!;
  }

  getMainActiveZone(): IslandZone {
    return this.map.zones[this.mainZoneId] ?? this.map.zones[0]!;
  }

  getUpgradeLevel(id: UpgradeId): number {
    return this.player.upgradeLevels[id] ?? 0;
  }

  hasUpgrade(id: UpgradeId): boolean {
    return this.getUpgradeLevel(id) > 0;
  }

  isHitstopped(): boolean {
    return this.hitstopTimer > 0;
  }

  consumeEvents(): SimEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const out = this.pendingEvents;
    this.pendingEvents = [];
    return out;
  }

  /** Evaluate deterministic phase ('calm' | 'warning' | 'active') for a Chapter 3 Wind Lane */
  getWindLaneState(spec: WindLaneSpec): WindLaneState {
    const t = (this.simTime + spec.phaseOffset) % WIND_CYCLE_TOTAL;
    if (t < WIND_CYCLE_CALM) {
      return { spec, phase: 'calm', phaseProgress: t / WIND_CYCLE_CALM };
    }
    if (t < WIND_CYCLE_CALM + WIND_CYCLE_WARN) {
      return { spec, phase: 'warning', phaseProgress: (t - WIND_CYCLE_CALM) / WIND_CYCLE_WARN };
    }
    return {
      spec,
      phase: 'active',
      phaseProgress: (t - WIND_CYCLE_CALM - WIND_CYCLE_WARN) / WIND_CYCLE_ACTIVE,
    };
  }

  getActiveWindLanes(): WindLaneState[] {
    const out: WindLaneState[] = [];
    for (let i = 0; i < this.map.windLanes.length; i++) {
      const wl = this.map.windLanes[i]!;
      if (wl.stageIndex > this.unlockedStage) continue;
      if (wl.zoneId !== undefined && this.map.zones[wl.zoneId]?.lockedByChoice) continue;
      out.push(this.getWindLaneState(wl));
    }
    return out;
  }

  /** True if an intact stone pillar shields `(x, z)` from wind blowing along `(windDirX, windDirZ)` */
  isShelteredFromWind(x: number, z: number, windDirX: number, windDirZ: number): boolean {
    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i]!;
      if (!prop.alive || prop.kind !== 'pillar') continue;
      const dx = x - prop.x;
      const dz = z - prop.z;
      const downstream = dx * windDirX + dz * windDirZ;
      if (downstream <= 0.1 || downstream > 4.6) continue;
      const lateral = Math.abs(dx * -windDirZ + dz * windDirX);
      if (lateral <= prop.radius + 0.72) return true;
    }
    return false;
  }

  private diffMult(): { hp: number; dmg: number; cd: number } {
    const base = DIFFICULTY_MULT[this.difficulty];
    const chapterHp = 1 + (this.chapter - 1) * 0.2;
    const chapterDmg = 1 + (this.chapter - 1) * 0.13;
    const depthHp = 1 + (this.depthTier - 1) * 0.35;
    const depthDmg = 1 + (this.depthTier - 1) * 0.2;
    return {
      hp: base.hp * chapterHp * depthHp,
      dmg: base.dmg * chapterDmg * depthDmg,
      cd: Math.max(0.55, base.cd * Math.pow(0.93, this.depthTier - 1) * Math.pow(0.97, this.chapter - 1)),
    };
  }

  private stardustRewardMult(): number {
    const chMult = getChapterInfo(this.chapter).rewardMult;
    const depthMult = 1 + (this.depthTier - 1) * 0.45;
    return chMult * DIFFICULTY_INFO[this.difficulty].rewardMult * this.metaFortuneMult * depthMult;
  }

  /** Smart auto-target finder for touch auto-aim */
  getAutoTarget(maxRange = 17.5): AutoTargetInfo | null {
    const p = this.player;
    let best: AutoTargetInfo | null = null;
    let bestScore = Infinity;

    const inhalingBoss = this.enemies.find(
      (e) => e.alive && e.kind === 'boss' && e.bossId === 'glaze_toad' && e.bossTelegraphKind === 'inhale' && e.telegraphTimer > 0,
    );

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (!e.alive || e.falling || e.spawnTimer > 0) continue;
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d > maxRange) continue;
      const blocked = this.isLineBlockedByPillar(p.x, p.z, e.x, e.z);
      const prio =
        e.kind === 'bomber' ? -3.0 : e.kind === 'sniper' ? -2.2 : e.chargeState === 'windup' ? -1.8 : 0;
      const score = d + (blocked ? 7.0 : 0) + prio;
      if (score < bestScore) {
        bestScore = score;
        best = { kind: 'enemy', id: e.id, x: e.x, z: e.z };
      }
    }

    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i]!;
      if (!prop.alive) continue;
      if (prop.kind === 'vault_seal' && !prop.sealExpired && prop.zoneId === this.mainZoneId) {
        const dSeal = Math.hypot(prop.x - p.x, prop.z - p.z);
        if (dSeal <= Math.min(maxRange, 12.5)) {
          const sealScore = dSeal - (dSeal < 6.5 ? 4.0 : 0);
          if (sealScore < bestScore) {
            bestScore = sealScore;
            best = { kind: 'brazier', id: prop.id, x: prop.x, z: prop.z };
          }
        }
        continue;
      }
      if (prop.kind !== 'brazier') continue;
      const d = Math.hypot(prop.x - p.x, prop.z - p.z);
      if (d > maxRange - 1.5) continue;

      let worthShooting = false;
      let bonusPrio = -2.0;
      if (inhalingBoss && this.isPointInToadInhaleZone(inhalingBoss, prop.x, prop.z)) {
        worthShooting = true;
        bonusPrio = -9.5;
      } else {
        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j]!;
          if (!e.alive || e.falling) continue;
          if (Math.hypot(e.x - prop.x, e.z - prop.z) < 4.2) {
            worthShooting = true;
            break;
          }
        }
      }
      if (!worthShooting) continue;
      const score = d + bonusPrio;
      if (score < bestScore) {
        bestScore = score;
        best = { kind: 'brazier', id: prop.id, x: prop.x, z: prop.z };
      }
    }

    return best;
  }

  private isLineBlockedByPillar(x1: number, z1: number, x2: number, z2: number): boolean {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 0.01) return false;
    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i]!;
      if (!prop.alive || prop.kind !== 'pillar') continue;
      const t = Math.max(0, Math.min(1, ((prop.x - x1) * dx + (prop.z - z1) * dz) / lenSq));
      const px = x1 + dx * t;
      const pz = z1 + dz * t;
      const distSq = (prop.x - px) * (prop.x - px) + (prop.z - pz) * (prop.z - pz);
      if (distSq < prop.radius * prop.radius) return true;
    }
    return false;
  }

  /** Alias for `pickUpgrade` */
  chooseUpgrade(index: number): boolean {
    return this.pickUpgrade(index);
  }

  /** Pick 1 of 3 combat upgrades, OR pass -1 to choose Shrine Heal (+38 HP instead of an upgrade!) */
  pickUpgrade(index: number): boolean {
    if (this.phase !== 'choosing_upgrade') return false;

    const fromChest = this.pendingChestUpgrade;
    const fromMidStage = this.pendingMidStageWave;
    this.pendingChestUpgrade = false;
    this.pendingMidStageWave = false;

    if (index === -1) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 38);
      this.upgradeChoices = [];
      if (fromChest) {
        this.phase = 'combat';
      } else if (fromMidStage) {
        this.resumeMidStageWave2();
      } else {
        this.unlockNextBridge();
      }
      this.pendingEvents.push({ type: 'upgrade_picked', upgradeId: 'shrine_heal', level: 1 });
      return true;
    }

    const choice = this.upgradeChoices[index];
    if (!choice) return false;

    const id = choice.def.id;
    let appliedLevel: number = choice.nextLevel;

    if (choice.def.weaponId) {
      const wId = choice.def.weaponId;
      const isUnlock = !this.player.unlockedWeapons.includes(wId);
      if (isUnlock) {
        this.player.unlockedWeapons.push(wId);
        this.player.weaponOverclockTiers[wId] = 1;
        appliedLevel = 1;
      } else {
        const nextTier = Math.min(3, this.player.weaponOverclockTiers[wId] + 1) as 1 | 2 | 3;
        this.player.weaponOverclockTiers[wId] = nextTier;
        appliedLevel = nextTier;
      }
      this.player.weapon = wId;
      this.pendingEvents.push({
        type: 'weapon_evolved',
        weapon: wId,
        tier: this.player.weaponOverclockTiers[wId],
        isUnlock,
      });
    } else {
      const nextLvl = Math.min(2, this.getUpgradeLevel(id) + 1);
      this.player.upgradeLevels[id] = nextLvl;
      appliedLevel = nextLvl;
      if (!this.player.upgrades.includes(id)) {
        this.player.upgrades.push(id);
      }
    }

    if (!fromChest) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 15);
    }

    const awakened = this.syncSynergies();

    this.upgradeChoices = [];
    if (fromChest) {
      this.phase = 'combat';
      if (awakened.length === 0) {
        this.bannerText = choice.def.weaponId
          ? `${choice.def.name} T${appliedLevel}`
          : `${choice.def.name} Lv.${appliedLevel}`;
        this.bannerTimer = 2.0;
      }
    } else if (fromMidStage) {
      this.resumeMidStageWave2(awakened.length > 0);
    } else {
      const savedBanner = awakened.length > 0 ? this.bannerText : '';
      this.unlockNextBridge();
      if (savedBanner) {
        const synDef = getSynergyDef(awakened[0]!);
        this.bannerText = `★ 合体超武「${synDef.name}」达成 · ${this.bannerText}`;
      }
    }
    this.pendingEvents.push({ type: 'upgrade_picked', upgradeId: id, level: appliedLevel });
    return true;
  }

  private resumeMidStageWave2(preserveSynergyBanner = false): void {
    const zone = this.getMainActiveZone();
    this.phase = 'combat';
    this.waveDelayTimer = 0;
    this.midWaveChestSpawned = false;
    this.waveInStage = Math.min(this.totalWavesInStage, this.waveInStage + 1);
    this.spawnZoneWave(zone, this.waveInStage);
    if (!preserveSynergyBanner) {
      this.bannerText = `${zone.title} · 中段赐福已铸 · 第 ${this.waveInStage} 波敌潮来袭！`;
      this.bannerTimer = 2.6;
    }
  }

  private unlockNextBridge(): void {
    const nextStage = Math.min(TOTAL_STAGES, this.stageIndex + 1);
    this.unlockedStage = Math.max(this.unlockedStage, nextStage);
    this.phase = 'bridge_open';

    const outgoing = this.map.bridges.filter(
      (b) => b.fromZoneId === this.mainZoneId && b.routeKind !== 'side_vault' && !b.sealedByChoice,
    );
    for (let i = 0; i < outgoing.length; i++) {
      const bridge = outgoing[i]!;
      bridge.unlocked = true;
      this.pendingEvents.push({
        type: 'bridge_unlocked',
        bridgeId: bridge.id,
        x: bridge.gateX,
        z: bridge.gateZ,
        toStage: bridge.toStage,
        routeKind: bridge.routeKind,
      });
    }

    if (outgoing.length >= 2) {
      if (this.stageIndex === 1) {
        this.bannerText = '前哨已肃清 · 左军械桥 vs 右秘窖桥 二选一进发';
      } else {
        this.bannerText = '撤离信标已启 · 12秒守撤或择 左军械桥 / 右秘窖桥 深闯';
      }
    } else {
      const nextZone = outgoing[0] ? this.map.zones[outgoing[0].toZoneId]! : this.map.zones[nextStage - 1]!;
      if (this.stageIndex === 1) {
        this.bannerText = `前哨已肃清 · 搜刮宝箱后过石桥闯 ${nextZone.title}`;
      } else {
        this.bannerText = `撤离信标已启 · 12秒警报守撤或过桥闯 ${nextZone.title}`;
      }
    }
    this.bannerTimer = 4.2;
  }

  private propagateRoutePruning(): void {
    let changed = true;
    while (changed) {
      changed = false;
      for (let zi = 1; zi < this.map.zones.length; zi++) {
        const z = this.map.zones[zi]!;
        if (z.lockedByChoice) continue;
        if (z.isSideVault) {
          const parent = z.parentZoneId !== undefined ? this.map.zones[z.parentZoneId] : undefined;
          if (parent?.lockedByChoice) {
            z.lockedByChoice = true;
            changed = true;
          }
          continue;
        }
        const incoming = this.map.bridges.filter((b) => b.toZoneId === z.zoneId && b.routeKind !== 'side_vault');
        if (incoming.length > 0) {
          const anyOpen = incoming.some((b) => !b.sealedByChoice && !this.map.zones[b.fromZoneId]?.lockedByChoice);
          if (!anyOpen) {
            z.lockedByChoice = true;
            changed = true;
          }
        }
      }
      for (let bi = 0; bi < this.map.bridges.length; bi++) {
        const b = this.map.bridges[bi]!;
        if (b.sealedByChoice) continue;
        if (this.map.zones[b.fromZoneId]?.lockedByChoice || this.map.zones[b.toZoneId]?.lockedByChoice) {
          b.sealedByChoice = true;
          b.unlocked = false;
          changed = true;
        }
      }
    }
  }

  private commitBridgeChoice(chosenBridge: BridgeSpan): void {
    if (chosenBridge.committed || chosenBridge.routeKind === 'side_vault' || chosenBridge.sealedByChoice) {
      return;
    }
    chosenBridge.committed = true;
    chosenBridge.unlocked = true;

    const toZone = this.map.zones[chosenBridge.toZoneId];
    if (toZone && (chosenBridge.routeKind === 'weapon' || chosenBridge.routeKind === 'treasure')) {
      toZone.resolvedRouteKind = chosenBridge.routeKind;
    }

    const sealedBridgeIds: number[] = [];
    for (let i = 0; i < this.map.bridges.length; i++) {
      const other = this.map.bridges[i]!;
      if (
        other.fromZoneId === chosenBridge.fromZoneId &&
        other.id !== chosenBridge.id &&
        other.routeKind !== 'side_vault' &&
        !other.sealedByChoice
      ) {
        other.sealedByChoice = true;
        other.unlocked = false;
        sealedBridgeIds.push(other.id);
      }
    }

    this.propagateRoutePruning();

    if (sealedBridgeIds.length > 0) {
      this.pendingEvents.push({
        type: 'route_committed',
        bridgeId: chosenBridge.id,
        routeKind: chosenBridge.routeKind,
        sealedBridgeIds,
        x: chosenBridge.gateX,
        z: chosenBridge.gateZ,
      });
    }
  }

  private commitZoneEntryChoice(targetZone: IslandZone): void {
    if (targetZone.isSideVault || targetZone.zoneId === 0) return;
    const directBridge = this.map.bridges.find(
      (b) =>
        b.fromZoneId === this.mainZoneId &&
        b.toZoneId === targetZone.zoneId &&
        b.routeKind !== 'side_vault' &&
        !b.sealedByChoice,
    );
    if (directBridge) {
      this.commitBridgeChoice(directBridge);
    }
  }

  private resolveZoneRouteBias(zone: IslandZone): RouteBiasKind | null {
    if (zone.isSideVault) return 'side_vault';
    if (zone.resolvedRouteKind === 'weapon' || zone.routeKind === 'weapon') return 'weapon';
    if (zone.resolvedRouteKind === 'treasure' || zone.routeKind === 'treasure') return 'treasure';
    return null;
  }

  private spawnSideVaultChests(): void {
    for (let i = 0; i < this.map.zones.length; i++) {
      const z = this.map.zones[i]!;
      if (!z.isSideVault) continue;
      this.pickups.push({
        id: this.nextEntityId++,
        kind: 'chest',
        x: z.cx,
        y: 0.35,
        z: z.cz,
        vx: 0,
        vy: 0,
        vz: 0,
        value: 3,
        age: 1.0,
        alive: true,
        chestVariant: 'side_vault',
        routeBias: 'side_vault',
        lockpickProgress: 0,
        lockpickDuration: SIDE_VAULT_CHEST_DURATION,
        zoneId: z.zoneId,
      });
    }
  }

  private spawnZoneChest(zone: IslandZone, x: number, z: number): void {
    const safe = this.clampToWalkableGround(x, z, 0.9);
    this.pickups.push({
      id: this.nextEntityId++,
      kind: 'chest',
      x: safe.x,
      y: 0.45,
      z: safe.z,
      vx: 0,
      vy: 5.2,
      vz: 0,
      value: zone.stageIndex,
      age: 0,
      alive: true,
      chestVariant: 'standard',
      routeBias: this.resolveZoneRouteBias(zone),
      lockpickProgress: 0,
      lockpickDuration: CHEST_LOCKPICK_DURATION,
      zoneId: zone.zoneId,
    });
  }

  claimDoubleChestAppraisal(expectedChestId?: number): GearItem | null {
    if (this.doubleChestAppraisalUsed || !this.lastAppraisedChestContext) {
      return null;
    }
    if (expectedChestId !== undefined && this.lastAppraisedChestContext.chestId !== expectedChestId) {
      return null;
    }
    const ctx = this.lastAppraisedChestContext;
    this.doubleChestAppraisalUsed = true;
    const bonusItem = rollLootItem(this.rng, ctx.crateStage, 'crate', this.difficulty, {
      uid: this.nextDropUid(),
      trackedWeaponId: this.trackedWeaponId,
      chapter: this.chapter,
      depthTier: this.depthTier,
      isElite: ctx.chestVariant === 'side_vault',
      routeBias: ctx.routeBias,
    });
    this.collectLootItem(bonusItem, ctx.x, ctx.z);
    this.pendingEvents.push({
      type: 'chest_double_appraised',
      chestId: ctx.chestId,
      item: bonusItem,
      x: ctx.x,
      z: ctx.z,
    });
    return bonusItem;
  }

  togglePinSafeItem(uid: string): boolean {
    const p = this.player;
    const exists =
      p.safeBox.some((i) => i.uid === uid) || p.backpack.some((i) => i.uid === uid);
    if (!exists) return false;
    const idx = p.pinnedSafeUids.indexOf(uid);
    if (idx >= 0) {
      p.pinnedSafeUids.splice(idx, 1);
    } else {
      if (p.pinnedSafeUids.length >= p.safeBoxSlots) {
        p.pinnedSafeUids.shift();
      }
      p.pinnedSafeUids.push(uid);
    }
    const res = rebalanceSafeBox(p.safeBox, p.backpack, p.safeBoxSlots, new Set(p.pinnedSafeUids));
    p.safeBox = res.safeBox;
    p.backpack = res.backpack;
    return true;
  }

  dropRaidItem(uid: string): boolean {
    const p = this.player;
    const prevLen = p.safeBox.length + p.backpack.length;
    p.safeBox = p.safeBox.filter((i) => i.uid !== uid);
    p.backpack = p.backpack.filter((i) => i.uid !== uid);
    p.pinnedSafeUids = p.pinnedSafeUids.filter((id) => id !== uid);
    if (p.safeBox.length + p.backpack.length === prevLen) return false;
    const res = rebalanceSafeBox(p.safeBox, p.backpack, p.safeBoxSlots, new Set(p.pinnedSafeUids));
    p.safeBox = res.safeBox;
    p.backpack = res.backpack;
    return true;
  }

  fieldEquipLootedWeapon(uid: string): boolean {
    const p = this.player;
    const item =
      p.safeBox.find((i) => i.uid === uid) ?? p.backpack.find((i) => i.uid === uid);
    if (!item || item.category !== 'weapon' || !item.weaponId) return false;
    const wId = item.weaponId;
    if (!p.unlockedWeapons.includes(wId)) {
      p.unlockedWeapons.push(wId);
    }
    p.weapon = wId;
    this.pendingEvents.push({
      type: 'weapon_evolved',
      weapon: wId,
      tier: p.weaponOverclockTiers[wId],
      isUnlock: true,
    });
    return true;
  }

  useEmergencyRevive(): boolean {
    if (this.phase !== 'defeat' || this.player.emergencyReviveUsed) return false;
    const p = this.player;
    p.emergencyReviveUsed = true;
    p.hp = p.maxHp;
    p.shield = Math.max(p.shield, p.maxShield);
    p.invulnTimer = 2.6;
    p.dashCharges = p.maxDashCharges;
    this.projectiles.length = 0;
    this.detonateShockwave(p.x, p.z, 6.8, 42, 34, false);
    this.phase = this.getMainActiveZone().cleared ? 'bridge_open' : 'combat';
    this.bannerText = '应急空投复活 · 速保背包撤离!';
    this.bannerTimer = 2.8;
    this.pendingEvents.push({ type: 'emergency_revive_used', x: p.x, z: p.z });
    return true;
  }

  /** Compute exact permanent haul returned to Vault on Extraction vs Defeat (preserving chapter seal even on D2+ defeat!) */
  getRaidSettlement(): RaidSettlement {
    const extracted = this.phase === 'extracted' || this.phase === 'victory';
    const keptItems = extracted
      ? [...this.player.safeBox, ...this.player.backpack]
      : [...this.player.safeBox];
    const lostItems = extracted ? [] : [...this.player.backpack];
    const extractionBonusStardust = extracted
      ? Math.round(40 * this.stageIndex * this.stardustRewardMult())
      : 0;
    const hasProgress = this.player.kills > 0 || this.player.stardust > 0;
    const keptStardust = extracted
      ? this.player.stardust + extractionBonusStardust
      : hasProgress
        ? Math.max(8, Math.round(this.player.stardust * 0.35))
        : 0;
    const keptValue = keptItems.reduce((sum, it) => sum + it.value, 0);
    const lostValue = lostItems.reduce((sum, it) => sum + it.value, 0);
    return {
      extracted,
      keptItems,
      lostItems,
      keptStardust,
      extractionBonusStardust,
      keptValue,
      lostValue,
      clearedChapter: this.chapterClearedThisRun ? this.chapter : null,
      kills: this.player.kills,
      abyssKills: this.player.abyssKills,
      parries: this.player.parries,
      sideVaultOpened: this.sideVaultOpenedThisRun,
      synergiesAwakened: this.player.activeSynergies.length,
      maxDepthTier: this.depthTier,
      difficulty: this.difficulty,
    };
  }

  private collectLootItem(item: GearItem, x: number, z: number): void {
    const p = this.player;
    const prevSafeUids = new Set(p.safeBox.map((it) => it.uid));
    const maxTotal = p.safeBoxSlots + p.backpackMaxSlots;
    const current = [...p.safeBox, ...p.backpack];

    if (current.length < maxTotal) {
      current.push(item);
    } else {
      const pinned = new Set(p.pinnedSafeUids);
      let worstIdx = -1;
      let worstVal = item.value;
      for (let i = 0; i < current.length; i++) {
        const c = current[i]!;
        if (pinned.has(c.uid)) continue;
        if (c.value < worstVal) {
          worstVal = c.value;
          worstIdx = i;
        }
      }
      if (worstIdx >= 0) {
        const replaced = current[worstIdx]!;
        p.stardust += Math.max(8, Math.round(replaced.value * 0.4));
        current[worstIdx] = item;
      } else {
        const salvage = Math.max(10, Math.round(item.value * 0.5));
        p.stardust += salvage;
        this.pendingEvents.push({ type: 'pickup_collected', kind: 'stardust', x, z, value: salvage });
        return;
      }
    }

    const res = rebalanceSafeBox(current, [], p.safeBoxSlots, new Set(p.pinnedSafeUids));
    p.safeBox = res.safeBox;
    p.backpack = res.backpack;
    const inSafeBox = p.safeBox.some((it) => it.uid === item.uid);
    const bouncedFromSafe = inSafeBox
      ? p.backpack.find((it) => prevSafeUids.has(it.uid))
      : undefined;

    if (item.category === 'weapon' && item.weaponId) {
      if (p.unlockedWeapons.length < 2 && !p.unlockedWeapons.includes(item.weaponId)) {
        p.unlockedWeapons.push(item.weaponId);
      }
    }

    this.pendingEvents.push({ type: 'loot_collected', item, inSafeBox, bouncedFromSafe, x, z });
  }

  rerollUpgrades(): boolean {
    if (this.phase !== 'choosing_upgrade' || this.player.rerollsRemaining <= 0) return false;
    this.player.rerollsRemaining--;
    const prevIds = new Set(this.upgradeChoices.map((c) => c.def.id));
    this.upgradeChoices = this.rollThreeUpgrades(prevIds);
    this.pendingEvents.push({ type: 'upgrade_rerolled' });
    return true;
  }

  adRerollUpgrades(): boolean {
    if (this.phase !== 'choosing_upgrade') return false;
    const prevIds = new Set(this.upgradeChoices.map((c) => c.def.id));
    this.upgradeChoices = this.rollThreeUpgrades(prevIds);
    this.pendingEvents.push({ type: 'upgrade_rerolled' });
    return true;
  }

  /**
   * Red Abyss Portal Descent:
   * Preserves all blessings, weapon overclocks, Safe-Box & Backpack loot, Stardust, and earned Chapter Seal;
   * restores 35% Max HP + 35% Max Shield and generates next Depth Tier (D2, D3...) in the same Chapter!
   */
  descendToNextDepth(): boolean {
    this.depthTier++;
    const { map, props } = generateArchipelago(this.seed, this.depthTier, this.chapter);
    this.map = map;
    this.props = props;
    this.enemies.length = 0;
    this.projectiles.length = 0;
    this.craters.length = 0;
    this.blackHoles.length = 0;
    this.tetherLinks.length = 0;
    this.railArcZones.length = 0;
    this.glazePools.length = 0;
    this.pickups.length = 0;
    this.glazePulses.length = 0;
    this.pulseScorchedEnemies.clear();
    this.windWarnedCycles.clear();
    this.shotgunVolleyHits.clear();
    this.shotgunVolleyShockwaves.clear();
    this.prismFanRecentHits.length = 0;
    this.prismFanPairCooldowns.clear();
    this.pendingChestUpgrade = false;
    this.pendingMidStageWave = false;
    this.midWaveChestSpawned = false;
    this.bridgeAmbushTriggered.clear();
    this.activeLockpickChestId = null;
    this.chestInterruptCooldown = 0;
    this.lastAppraisedChestContext = null;
    this.extractionTimer = 0;
    this.extractingPortalStage = 0;
    this.extractingPortalZoneId = -1;
    this.extractionInCircle = false;
    this.descentTimer = 0;
    this.stageIndex = 1;
    this.activeZoneId = 0;
    this.mainZoneId = 0;
    this.unlockedStage = 1;
    this.player.x = 0;
    this.player.y = 0;
    this.player.z = 3.8;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.vz = 0;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.35));
    this.player.shield = Math.min(
      this.player.maxShield,
      this.player.shield + Math.round(this.player.maxShield * 0.35),
    );
    this.player.dashCharges = this.player.maxDashCharges;
    this.player.rerollsRemaining++;
    this.spawnSideVaultChests();
    this.activateZoneById(0);
    const chInfo = getChapterInfo(this.chapter);
    this.bannerText = `${chInfo.name} · D${this.depthTier} · 深潜再战`;
    this.bannerTimer = 3.4;
    this.pendingEvents.push({ type: 'depth_descended', depthTier: this.depthTier });
    return true;
  }

  private activateZoneById(zoneId: number): void {
    const zone = this.map.zones[zoneId]!;
    zone.activated = true;
    this.activeZoneId = zoneId;
    this.mainZoneId = zoneId;
    this.stageIndex = zone.stageIndex;
    this.waveInStage = 1;
    this.totalWavesInStage = zone.stageIndex === TOTAL_STAGES ? 1 : 2;
    this.phase = 'combat';
    this.waveDelayTimer = 0;
    this.pendingMidStageWave = false;
    this.midWaveChestSpawned = false;
    this.extractionTimer = 0;
    this.extractingPortalStage = 0;
    this.extractingPortalZoneId = -1;
    this.extractionInCircle = false;
    this.descentTimer = 0;

    // Start 25s Side-Vault Seal countdown when entering a Stage 2 main island!
    if (zone.sideBridgeId !== undefined && (!zone.sideVaultState || zone.sideVaultState === 'idle')) {
      zone.sideVaultState = 'countdown';
      zone.sideVaultTimer = SIDE_VAULT_SEAL_DURATION;
      const sideZone = this.map.zones.find((z) => z.parentZoneId === zone.zoneId);
      if (sideZone) {
        sideZone.sideVaultState = 'countdown';
      }
    }

    this.spawnZoneWave(zone, 1);

    const crateCount = 2;
    for (let c = 0; c < crateCount; c++) {
      const pos = this.findSafeSpawnInZone(zone, 4.2);
      this.spawnZoneChest(zone, pos.x, pos.z);
    }

    const chInfo = getChapterInfo(this.chapter);
    const depthTag = this.depthTier > 1 ? ` · D${this.depthTier}` : '';
    const routeBias = this.resolveZoneRouteBias(zone);
    const routeHint =
      routeBias === 'weapon'
        ? ' · 重装守军 · 必出武器秘匣'
        : routeBias === 'treasure'
          ? ' · 火盆虫潮 · 必出古董圣物'
          : '';
    if (zone.stageIndex === 1) {
      this.bannerText = `${zone.title}${depthTag} · 肃清前哨解封双岔石桥`;
    } else if (zone.stageIndex === 2) {
      this.bannerText = `${zone.title}${depthTag}${routeHint} · 25s破侧翼锁柱升秘宝台`;
    } else if (zone.stageIndex === 3) {
      this.bannerText = `${zone.title}${depthTag}${routeHint || ' · 高危蓝紫秘匣区'}`;
    } else {
      this.bannerText = `${zone.title}${depthTag} · 迎战「${chInfo.bossName}」`;
    }
    this.bannerTimer = 3.4;
    this.pendingEvents.push({
      type: 'zone_entered',
      stageIndex: zone.stageIndex,
      zoneId: zone.zoneId,
      theme: zone.theme,
    });
  }

  private describeBossHudStatus(boss: EnemyState | null): string {
    if (!boss) return '';
    if (boss.stunTimer > 0) {
      return `破防重创 · 易伤时机 (${boss.stunTimer.toFixed(1)}s)`;
    }
    const id = boss.bossId ?? 'bronze_colossus';
    if (id === 'bronze_colossus') {
      return boss.bossShieldIntact
        ? '方盾护体 · 弹反黄球碎盾或绕背打炉心'
        : '前盾已碎 · 弹反硬直 / 集火炉心';
    }
    if (id === 'glaze_toad') {
      if (boss.bossTelegraphKind === 'inhale' && boss.telegraphTimer > 0) {
        return '张口吸气中！速引爆前方火盆吞火炸膛';
      }
      return '吸气时引爆火盆吞火破防';
    }
    if (id === 'gale_manta') {
      const maxB = Math.max(1, boss.bossBallastMaxHp ?? 100);
      const curB = Math.max(0, Math.ceil(((boss.bossBallastHp ?? maxB) / maxB) * 100));
      return `压舱晶核 ${curB}% · 碎核或弹反落锚`;
    }
    if (id === 'mirror_crane') {
      const locks = boss.bossMirrorLocks ?? 0;
      return locks > 0 ? `镜翼锁 ×${locks} · 弹反或借折镜破锁` : '护盾已破 · 集火核心';
    }
    // celestial_kiln_lord
    if ((boss.bossBeamTiltedTimer ?? 0) > 0) {
      return `横梁已倾 · 神枢炉心暴露 (${(boss.bossBeamTiltedTimer ?? 0).toFixed(1)}s)`;
    }
    return boss.bossPhase2Triggered
      ? '狂暴审判 · 弹反黄球硬锁横梁'
      : '炉心高悬 · 踩两侧配重板倾梁压炉';
  }

  getHudViewModel(): HudViewModel {
    let aliveEnemies = 0;
    let aliveInMainZone = 0;
    let bossRef: EnemyState | null = null;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (!e.alive) continue;
      aliveEnemies++;
      const belongsToMain = e.zoneId !== undefined ? e.zoneId === this.mainZoneId : e.stageIndex === this.stageIndex;
      if (belongsToMain && !e.isAlarmRaider) aliveInMainZone++;
      if (e.kind === 'boss') {
        bossRef = e;
      }
    }

    const chInfo = getChapterInfo(this.chapter);
    const bossHp = bossRef ? Math.ceil(bossRef.hp) : 0;
    const bossMaxHp = bossRef ? bossRef.maxHp : 0;
    const bossStunned = bossRef ? bossRef.stunTimer > 0 : false;
    const bossPhase2 = bossRef ? bossRef.bossPhase2Triggered : false;
    const bossStaggerHits = bossRef ? bossRef.bossStaggerHits : 0;

    let nearestParryOrbDist = 999;
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i]!;
      if (!pr.alive || pr.kind !== 'enemy_parryable') continue;
      const d = Math.hypot(pr.x - this.player.x, pr.z - this.player.z);
      if (d < nearestParryOrbDist) nearestParryOrbDist = d;
    }

    let lockedGateWorldPos: { x: number; z: number; remaining: number } | null = null;
    if (this.phase === 'combat' && this.stageIndex < TOTAL_STAGES) {
      let nearestLocked: BridgeSpan | null = null;
      let nearestDist = 9.5;
      for (let i = 0; i < this.map.bridges.length; i++) {
        const b = this.map.bridges[i]!;
        if (b.fromZoneId !== this.mainZoneId || b.routeKind === 'side_vault' || b.unlocked) continue;
        const d = Math.hypot(this.player.x - b.gateX, this.player.z - b.gateZ);
        if (d < nearestDist) {
          nearestDist = d;
          nearestLocked = b;
        }
      }
      if (nearestLocked) {
        const remainingWaves = Math.max(0, this.totalWavesInStage - this.waveInStage);
        lockedGateWorldPos = {
          x: nearestLocked.gateX,
          z: nearestLocked.gateZ,
          remaining: Math.max(1, aliveInMainZone) + remainingWaves * 5,
        };
      }
    }

    const routeCallouts: HudRouteCallout[] = [];
    if (this.stageIndex <= 2 && !this.getActiveZone().isSideVault) {
      for (let i = 0; i < this.map.bridges.length; i++) {
        const b = this.map.bridges[i]!;
        if (b.fromZoneId !== this.mainZoneId || (b.routeKind !== 'weapon' && b.routeKind !== 'treasure')) continue;
        const distBridge = Math.hypot(this.player.x - b.gateX, this.player.z - b.gateZ);
        if (this.phase === 'bridge_open' || b.unlocked || b.sealedByChoice || distBridge < 14.5) {
          routeCallouts.push({
            bridgeId: b.id,
            routeKind: b.routeKind,
            label: b.sealedByChoice
              ? `🔒 已封闸 · 另一路线已锁定`
              : b.label,
            x: b.gateX,
            z: b.gateZ,
            unlocked: b.unlocked && !b.sealedByChoice,
            sealedByChoice: b.sealedByChoice,
          });
        }
      }
    }

    let vaultSealStatus: HudVaultSealStatus | null = null;
    const mainZone = this.getMainActiveZone();
    if (mainZone.sideBridgeId !== undefined && mainZone.sideVaultState && mainZone.sideVaultState !== 'idle') {
      const sealProp = this.props.find((pr) => pr.id === mainZone.sideVaultSealPropId);
      const sideBridge = this.map.bridges.find((b) => b.id === mainZone.sideBridgeId);
      const sx = sealProp ? sealProp.x : sideBridge ? sideBridge.x1 : mainZone.cx;
      const sz = sealProp ? sealProp.z : sideBridge ? sideBridge.z1 : mainZone.cz;
      vaultSealStatus = {
        zoneId: mainZone.zoneId,
        state: mainZone.sideVaultState,
        secondsLeft: Math.max(0, mainZone.sideVaultTimer ?? 0),
        x: sx,
        z: sz,
      };
    }

    let lockpickingChest: HudLockpickStatus | null = null;
    if (this.activeLockpickChestId !== null) {
      const chest = this.pickups.find((pk) => pk.alive && pk.id === this.activeLockpickChestId && pk.kind === 'chest');
      if (chest && (chest.lockpickProgress ?? 0) > 0) {
        const dur = chest.lockpickDuration ?? CHEST_LOCKPICK_DURATION;
        const prog = chest.lockpickProgress ?? 0;
        lockpickingChest = {
          chestId: chest.id,
          chestVariant: chest.chestVariant ?? 'standard',
          progress: Math.min(1, prog / dur),
          remainingSeconds: Math.max(0, dur - prog),
          x: chest.x,
          z: chest.z,
        };
      }
    }

    const ownedUpgrades: OwnedUpgradeView[] = this.player.upgrades.map((id) => ({
      def: getUpgradeDef(id),
      level: this.getUpgradeLevel(id),
    }));

    const dashReadyRatio =
      this.player.dashCharges >= this.player.maxDashCharges
        ? 1
        : 1 - Math.min(1, this.player.dashCooldown / this.player.dashMaxCooldown);

    const safeBoxValue = this.player.safeBox.reduce((s, it) => s + it.value, 0);
    const atRiskBagValue = this.player.backpack.reduce((s, it) => s + it.value, 0);
    const extractionBonusStardust = Math.round(40 * this.stageIndex * this.stardustRewardMult());

    const isHoldoutStage = this.extractingPortalStage === 2 || this.extractingPortalStage === 3;
    const extTargetDuration = isHoldoutStage ? HOLDOUT_EXTRACTION_DURATION : BOSS_EXTRACT_DURATION;
    const z4 = this.map.zones[3]!;
    const activeZone = this.getActiveZone();

    return {
      phase: this.phase,
      chapter: this.chapter,
      chapterName: chInfo.name,
      depthTier: this.depthTier,
      difficulty: this.difficulty,
      weapon: this.player.weapon,
      weaponOverclockTier: this.player.weaponOverclockTiers[this.player.weapon],
      unlockedWeapons: [...this.player.unlockedWeapons],
      weaponOverclockTiers: { ...this.player.weaponOverclockTiers },
      weaponPermanentRarity: this.player.weaponPermanentRarities[this.player.weapon],
      weaponPermanentRarities: { ...this.player.weaponPermanentRarities },
      stageIndex: this.stageIndex,
      activeZoneId: this.activeZoneId,
      isOnSideVault: Boolean(activeZone.isSideVault),
      unlockedStage: this.unlockedStage,
      totalStages: TOTAL_STAGES,
      stageTitle: activeZone.title,
      waveInStage: this.waveInStage,
      totalWavesInStage: this.totalWavesInStage,
      hp: Math.max(0, Math.ceil(this.player.hp)),
      maxHp: this.player.maxHp,
      shield: Math.ceil(this.player.shield),
      maxShield: this.player.maxShield,
      stardust: this.player.stardust,
      kills: this.player.kills,
      abyssKills: this.player.abyssKills,
      parries: this.player.parries,
      propsBroken: this.player.propsBroken,
      enemiesRemaining: aliveEnemies,
      dashCharges: this.player.dashCharges,
      maxDashCharges: this.player.maxDashCharges,
      dashReadyRatio,
      tacticalReadyRatio:
        1 - Math.min(1, this.player.tacticalCooldown / this.player.tacticalMaxCooldown),
      revivesLeft: this.player.revivesLeft,
      rerollsRemaining: this.player.rerollsRemaining,
      parryActive: this.player.parryWindowTimer > 0,
      bridgeOpen: this.phase === 'bridge_open',
      combo: this.player.combo,
      overdriveRatio:
        this.player.overdriveTimer > 0
          ? Math.min(1, this.player.overdriveTimer / 4.5)
          : Math.min(1, this.player.overdriveCharge / 100),
      overdriveActive: this.player.overdriveTimer > 0,
      bossId: bossRef?.bossId ?? null,
      bossHp,
      bossMaxHp,
      bossName: bossMaxHp > 0 ? chInfo.bossName : '',
      bossHint: bossMaxHp > 0 ? chInfo.bossCounterHint : '',
      bossStatusText: this.describeBossHudStatus(bossRef),
      bossStunned,
      bossPhase2,
      bossStaggerHits,
      upgradeChoices: this.upgradeChoices,
      ownedUpgrades,
      activeSynergies: [...this.player.activeSynergies],
      midStageAltar: this.pendingMidStageWave,
      bannerText: this.bannerTimer > 0 ? this.bannerText : '',
      safeBoxSlots: this.player.safeBoxSlots,
      backpackMaxSlots: this.player.backpackMaxSlots,
      safeBox: [...this.player.safeBox],
      backpack: [...this.player.backpack],
      totalBagValue: safeBoxValue + atRiskBagValue,
      safeBoxValue,
      atRiskBagValue,
      extractionBonusStardust,
      nearestParryOrbDist,
      lockedGateWorldPos,
      routeCallouts,
      vaultSealStatus,
      lockpickingChest,
      doubleChestAppraisalAvailable: !this.doubleChestAppraisalUsed,
      extracting: this.extractionTimer > 0.01,
      extractionProgress: Math.min(1, this.extractionTimer / extTargetDuration),
      extractionSecondsLeft: Math.max(0, extTargetDuration - this.extractionTimer),
      extractionHoldoutMode: isHoldoutStage,
      extractionInCircle: this.extractionInCircle,
      descending: this.descentTimer > 0.01,
      descentProgress: Math.min(1, this.descentTimer / ABYSS_DESCENT_DURATION),
      descentSecondsLeft: Math.max(0, ABYSS_DESCENT_DURATION - this.descentTimer),
      descentPortalActive: Boolean(z4.descentPortal?.active),
      activePortalStage: this.getNearestActivePortalStage(),
      emergencyReviveAvailable: !this.player.emergencyReviveUsed,
    };
  }

  private getNearestActivePortalStage(): number {
    let bestStage = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.map.zones.length; i++) {
      const z = this.map.zones[i]!;
      if (!z.portal.enabled || !z.portal.active) continue;
      const d = Math.hypot(this.player.x - z.portal.x, this.player.z - z.portal.z);
      if (d < bestDist) {
        bestDist = d;
        bestStage = z.stageIndex;
      }
    }
    return bestStage;
  }

  step(dt: number, input: InputState): void {
    const safeDt = Math.min(dt, 0.05);
    this.simTime += safeDt;
    this.lightningArcsThisStep = 0;

    if (
      this.phase === 'choosing_upgrade' ||
      this.phase === 'extracted' ||
      this.phase === 'victory' ||
      this.phase === 'defeat'
    ) {
      return;
    }

    if (input.instantDashPressed || input.chargeJustReleased) {
      this.instantDashBuffer = 0.12;
    }
    if (input.tacticalPressed) {
      this.tacticalBuffer = 0.14;
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - safeDt);
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - safeDt);
      return;
    }

    this.instantDashBuffer = Math.max(0, this.instantDashBuffer - safeDt);
    this.tacticalBuffer = Math.max(0, this.tacticalBuffer - safeDt);

    this.syncSynergies();
    this.updateSideVaultSeals(safeDt);
    this.updateChapterHazards(safeDt);
    this.updatePlayer(safeDt, input);
    this.updateActiveSlashSweep();
    this.updateBlackHoles(safeDt);
    this.updateWeaponZonesAndTethers(safeDt);
    this.updateProjectiles(safeDt);
    this.updateEnemies(safeDt);
    this.updatePickups(safeDt);
    this.updatePropsAndCraters(safeDt);
    this.updateZoneProgression(safeDt);
    this.updateExtractionPortal(safeDt);
  }

  private updateSideVaultSeals(dt: number): void {
    for (let i = 0; i < this.map.zones.length; i++) {
      const zone = this.map.zones[i]!;
      if (zone.isSideVault || zone.sideVaultState !== 'countdown') continue;
      zone.sideVaultTimer = Math.max(0, (zone.sideVaultTimer ?? SIDE_VAULT_SEAL_DURATION) - dt);
      if (zone.sideVaultTimer <= 0) {
        zone.sideVaultState = 'expired';
        const child = this.map.zones.find((z) => z.parentZoneId === zone.zoneId);
        if (child) {
          child.sideVaultState = 'expired';
        }
        const sealProp = this.props.find((pr) => pr.id === zone.sideVaultSealPropId);
        if (sealProp && sealProp.alive) {
          sealProp.sealExpired = true;
          sealProp.hitFlash = 0;
        }
        if (this.mainZoneId === zone.zoneId) {
          this.bannerText = '秘宝锁灵柱超时封死 · 主线推进不受影响';
          this.bannerTimer = 2.5;
        }
        this.pendingEvents.push({
          type: 'side_vault_expired',
          zoneId: zone.zoneId,
          x: sealProp ? sealProp.x : zone.cx,
          z: sealProp ? sealProp.z : zone.cz,
        });
      }
    }
  }

  private updateChapterHazards(dt: number): void {
    // 1. Chapter 2: Glaze Fuse 0.5s delayed chain-reaction flame pulses
    for (let i = this.glazePulses.length - 1; i >= 0; i--) {
      const pulse = this.glazePulses[i]!;
      pulse.timer += dt;
      const frac = Math.min(1, pulse.timer / Math.max(0.01, pulse.duration));
      const fx = pulse.fromX + (pulse.toX - pulse.fromX) * frac;
      const fz = pulse.fromZ + (pulse.toZ - pulse.fromZ) * frac;
      let scorched = this.pulseScorchedEnemies.get(pulse.id);
      if (!scorched) {
        scorched = new Set<number>();
        this.pulseScorchedEnemies.set(pulse.id, scorched);
      }
      for (let j = 0; j < this.enemies.length; j++) {
        const e = this.enemies[j]!;
        if (!e.alive || e.falling || e.spawnTimer > 0 || scorched.has(e.id)) continue;
        if (Math.hypot(e.x - fx, e.z - fz) <= e.radius + 1.05) {
          scorched.add(e.id);
          const dx = pulse.toX - pulse.fromX;
          const dz = pulse.toZ - pulse.fromZ;
          const d = Math.hypot(dx, dz) || 1;
          this.hitEnemy(e, 28, dx / d, dz / d, 8, false, true);
        }
      }

      if (pulse.timer >= pulse.duration) {
        this.pulseScorchedEnemies.delete(pulse.id);
        this.glazePulses.splice(i, 1);
        const target = this.props.find((pr) => pr.id === pulse.targetPropId);
        if (target && target.alive) {
          const dx = pulse.toX - pulse.fromX;
          const dz = pulse.toZ - pulse.fromZ;
          const d = Math.hypot(dx, dz) || 1;
          this.damageProp(target, 999, dx / d, dz / d, 1.85);
        }
      }
    }

    // Chapter 2 Boss Arena: ensure spent braziers regrow after 11s so Glaze Toad fight never softlocks
    if (this.chapter === 2 && this.stageIndex === 4) {
      const bossAlive = this.enemies.some((e) => e.alive && e.kind === 'boss');
      if (bossAlive) {
        for (let i = 0; i < this.props.length; i++) {
          const pr = this.props[i]!;
          if (pr.stageIndex !== 4 || pr.kind !== 'brazier' || pr.alive) continue;
          pr.respawnTimer = (pr.respawnTimer ?? 11.0) - dt;
          if (pr.respawnTimer <= 0) {
            pr.alive = true;
            pr.hp = pr.maxHp;
            pr.damageStage = 0;
            pr.hitFlash = 0.14;
            pr.respawnTimer = undefined;
          }
        }
      }
    }

    // 2. Chapter 3: Lateral Wind Lanes (1.4s directional warning -> 2.4s lateral push, blocked by intact pillars!)
    if (this.chapter === 3) {
      for (let i = 0; i < this.map.windLanes.length; i++) {
        const spec = this.map.windLanes[i]!;
        const activeMatch = spec.zoneId !== undefined ? spec.zoneId === this.mainZoneId : spec.stageIndex === this.stageIndex;
        if (!activeMatch) continue;
        const cycleIdx = Math.floor((this.simTime + spec.phaseOffset) / WIND_CYCLE_TOTAL);
        const st = this.getWindLaneState(spec);
        if (st.phase === 'warning' && this.windWarnedCycles.get(spec.id) !== cycleIdx) {
          this.windWarnedCycles.set(spec.id, cycleIdx);
          this.pendingEvents.push({
            type: 'wind_gust_warn',
            laneId: spec.id,
            x: spec.cx,
            z: spec.cz,
            dirX: spec.dirX,
            dirZ: spec.dirZ,
          });
        }
        if (st.phase === 'active') {
          this.applyWindLaneForces(spec, dt);
        }
      }
    }

    // 3. Chapter 5: Symmetric Celestial Balance Plates
    if (this.chapter === 5) {
      for (let i = 0; i < this.map.balancePlates.length; i++) {
        const plate = this.map.balancePlates[i]!;
        const activeMatch = plate.zoneId !== undefined ? plate.zoneId === this.mainZoneId : plate.stageIndex === this.stageIndex;
        if (!activeMatch) continue;
        if (plate.cooldown > 0) {
          plate.cooldown = Math.max(0, plate.cooldown - dt);
          plate.charge = 0;
          continue;
        }

        let weightRate = 0;
        if (Math.hypot(this.player.x - plate.x, this.player.z - plate.z) <= plate.radius + 0.35) {
          weightRate += 0.92;
        }
        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j]!;
          if (!e.alive || e.falling || e.kind === 'boss') continue;
          if (Math.hypot(e.x - plate.x, e.z - plate.z) <= plate.radius + e.radius * 0.5) {
            weightRate += e.stunTimer > 0 ? 1.25 : 0.62;
          }
        }

        if (weightRate > 0) {
          plate.charge = Math.min(1, plate.charge + weightRate * dt);
          if (plate.charge >= 1) {
            this.triggerBalancePlate(plate);
          }
        } else if (plate.charge > 0) {
          plate.charge = Math.max(0, plate.charge - 0.28 * dt);
        }
      }
    }
  }

  private isInsideWindLane(spec: WindLaneSpec, x: number, z: number): boolean {
    const rx = x - spec.cx;
    const rz = z - spec.cz;
    const along = Math.abs(rx * spec.dirX + rz * spec.dirZ);
    const across = Math.abs(rx * -spec.dirZ + rz * spec.dirX);
    return along <= spec.halfLength && across <= spec.halfWidth;
  }

  private applyWindLaneForces(spec: WindLaneSpec, dt: number): void {
    const p = this.player;
    if (
      p.dashTimer <= 0 &&
      this.isInsideWindLane(spec, p.x, p.z) &&
      !this.isShelteredFromWind(p.x, p.z, spec.dirX, spec.dirZ)
    ) {
      const pushed = this.resolvePlayerPosition(p.x + spec.dirX * 4.1 * dt, p.z + spec.dirZ * 4.1 * dt);
      p.x = pushed.x;
      p.z = pushed.z;
    }

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (!e.alive || e.falling || e.spawnTimer > 0 || e.kind === 'boss') continue;
      if (!this.isInsideWindLane(spec, e.x, e.z)) continue;
      if (this.isShelteredFromWind(e.x, e.z, spec.dirX, spec.dirZ)) continue;
      const mass = e.isElite ? 0.65 : 1.0;
      e.vx += spec.dirX * 22.0 * mass * dt;
      e.vz += spec.dirZ * 22.0 * mass * dt;
    }
  }

  private triggerBalancePlate(plate: ArchBalancePlate): void {
    plate.charge = 0;
    plate.cooldown = 5.5;
    const partner = this.map.balancePlates.find((bp) => bp.pairId === plate.pairId && bp.id !== plate.id) ?? plate;
    partner.cooldown = Math.max(partner.cooldown, 1.6);
    partner.charge = 0;

    this.pendingEvents.push({
      type: 'balance_plate_triggered',
      x: plate.x,
      z: plate.z,
      targetX: partner.x,
      targetZ: partner.z,
    });
    this.detonateShockwave(partner.x, partner.z, 5.4, 82, 28, false);

    // Erupt nearby braziers around the counter-side plate!
    for (let i = 0; i < this.props.length; i++) {
      const pr = this.props[i]!;
      if (!pr.alive || pr.kind !== 'brazier') continue;
      const sameZone = plate.zoneId !== undefined ? pr.zoneId === plate.zoneId : pr.stageIndex === plate.stageIndex;
      if (!sameZone) continue;
      if (Math.hypot(pr.x - partner.x, pr.z - partner.z) <= 6.8) {
        this.damageProp(pr, 999, 0, 1, 1.8);
      }
    }

    // Against Chapter 5 Boss ("天衡窑主"), tilting the counterweight scale drops its suspended furnace core!
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (!e.alive || e.kind !== 'boss' || e.bossId !== 'celestial_kiln_lord') continue;
      e.bossBeamTiltedTimer = 7.5;
      e.stunTimer = Math.max(e.stunTimer, 3.4);
      e.telegraphTimer = 0;
      e.bossTelegraphKind = 'none';
      this.bannerText = '天衡横梁失衡倾斜 · 神枢炉心坠地破防!';
      this.bannerTimer = 3.0;
      this.pendingEvents.push({ type: 'boss_stunned', x: e.x, y: 2.0, z: e.z, reason: 'balance_tilt' });
    }
  }

  private spawnHoldoutAlarmWave(zone: IslandZone): void {
    const portal = zone.portal;
    const kinds: EnemyKind[] =
      this.difficulty === 'abyss'
        ? ['roller', 'bomber', 'sentinel', 'sniper', 'roller']
        : ['roller', 'bomber', 'sentinel', 'prism'];
    for (let i = 0; i < kinds.length; i++) {
      let sx = zone.cx;
      let sz = zone.cz;
      for (let tries = 0; tries < 25; tries++) {
        const cand = this.findSafeSpawnInZone(zone, 6.5);
        const dp = Math.hypot(cand.x - portal.x, cand.z - portal.z);
        if (dp >= 6.8 && dp <= 18.0) {
          sx = cand.x;
          sz = cand.z;
          break;
        }
        sx = cand.x;
        sz = cand.z;
      }
      this.spawnOneEnemy(
        kinds[i]!,
        sx,
        sz,
        zone.stageIndex,
        i === 2 && this.difficulty !== 'standard',
        0.55,
        i,
        true,
        zone.zoneId,
      );
    }
  }

  private updateExtractionPortal(dt: number): void {
    if (this.phase !== 'combat' && this.phase !== 'bridge_open') {
      this.extractionTimer = 0;
      this.extractingPortalStage = 0;
      this.extractingPortalZoneId = -1;
      this.extractionInCircle = false;
      this.descentTimer = 0;
      return;
    }

    const p = this.player;

    // 1. Check Stage 4 Red Abyss Descent Portal (2.5s channel; leaving immediately cancels to 0!)
    const z4 = this.map.zones[3]!;
    if (z4.descentPortal && z4.descentPortal.enabled && z4.descentPortal.active) {
      const dRed = Math.hypot(p.x - z4.descentPortal.x, p.z - z4.descentPortal.z);
      if (dRed <= z4.descentPortal.radius + 0.72) {
        this.extractionTimer = 0;
        this.extractingPortalStage = 0;
        this.extractingPortalZoneId = -1;
        this.extractionInCircle = false;
        this.descentTimer += dt;
        if (this.descentTimer >= ABYSS_DESCENT_DURATION) {
          this.descentTimer = 0;
          this.descendToNextDepth();
        }
        return;
      }
      this.descentTimer = 0;
    } else {
      this.descentTimer = 0;
    }

    // 2. Check Green Extraction Portals (Stage 1 disabled; Stage 2/3 12.0s holdout; Stage 4 2.2s safe extract)
    let matchedZone: IslandZone | null = null;
    for (let i = 0; i < this.map.zones.length; i++) {
      const z = this.map.zones[i]!;
      const portal = z.portal;
      if (!portal.enabled || !portal.active) continue;
      if (Math.hypot(p.x - portal.x, p.z - portal.z) <= portal.radius + 0.72) {
        matchedZone = z;
        break;
      }
    }

    if (matchedZone) {
      const insideStage = matchedZone.stageIndex;
      const isHoldout = insideStage === 2 || insideStage === 3;
      const targetDur = isHoldout ? HOLDOUT_EXTRACTION_DURATION : BOSS_EXTRACT_DURATION;

      if (this.extractingPortalZoneId !== matchedZone.zoneId) {
        this.extractionTimer = 0;
      }
      this.extractingPortalStage = insideStage;
      this.extractingPortalZoneId = matchedZone.zoneId;
      this.extractionInCircle = true;

      if (isHoldout && !matchedZone.alarmWaveSpawned) {
        matchedZone.alarmWaveSpawned = true;
        this.spawnHoldoutAlarmWave(matchedZone);
        this.bannerText = '撤离警报拉响！坚守信标 12.0s 迎击追兵';
        this.bannerTimer = 3.2;
        this.pendingEvents.push({
          type: 'extraction_alarm_started',
          stageIndex: insideStage,
          x: matchedZone.portal.x,
          z: matchedZone.portal.z,
        });
      }

      this.extractionTimer += dt;
      if (this.extractionTimer >= targetDur) {
        this.extractionTimer = targetDur;
        this.phase = insideStage === TOTAL_STAGES ? 'victory' : 'extracted';
        const settlement = this.getRaidSettlement();
        this.pendingEvents.push({
          type: 'extraction_complete',
          stageIndex: insideStage,
          keptCount: settlement.keptItems.length,
          totalValue: settlement.keptValue,
        });
        this.pendingEvents.push({ type: 'run_ended', victory: true, extracted: true });
      }
    } else {
      this.extractionInCircle = false;
      if (this.extractionTimer > 0) {
        const isHoldout = this.extractingPortalStage === 2 || this.extractingPortalStage === 3;
        const zoneNow = getZoneAt(this.map, p.x, p.z);
        if (zoneNow && !zoneNow.isSideVault && zoneNow.zoneId !== this.extractingPortalZoneId) {
          this.extractionTimer = 0;
          this.extractingPortalStage = 0;
          this.extractingPortalZoneId = -1;
        } else {
          const decayRate = isHoldout ? HOLDOUT_DECAY_RATE : 2.4;
          this.extractionTimer = Math.max(0, this.extractionTimer - dt * decayRate);
          if (this.extractionTimer === 0) {
            this.extractingPortalStage = 0;
            this.extractingPortalZoneId = -1;
          }
        }
      }
    }
  }

  private updatePlayer(dt: number, input: InputState): void {
    const p = this.player;
    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    p.dashTimer = Math.max(0, p.dashTimer - dt);
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.parryWindowTimer = Math.max(0, p.parryWindowTimer - dt);
    p.tacticalCooldown = Math.max(0, p.tacticalCooldown - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    p.slashAnimTimer = Math.max(0, p.slashAnimTimer - dt);
    p.slashActiveTimer = Math.max(0, p.slashActiveTimer - dt);

    if (p.dashCharges < p.maxDashCharges) {
      p.dashCooldown -= dt;
      if (p.dashCooldown <= 0) {
        p.dashCharges++;
        p.dashCooldown = p.dashCharges < p.maxDashCharges ? p.dashMaxCooldown : 0;
      }
    } else {
      p.dashCooldown = 0;
    }

    if (p.abyssComboTimer > 0) {
      p.abyssComboTimer = Math.max(0, p.abyssComboTimer - dt);
      if (p.abyssComboTimer === 0) p.abyssCombo = 0;
    }

    if (p.comboTimer > 0) {
      p.comboTimer = Math.max(0, p.comboTimer - dt);
      if (p.comboTimer === 0) p.combo = 0;
    }

    if (p.overdriveTimer > 0) {
      p.overdriveTimer = Math.max(0, p.overdriveTimer - dt);
    }

    if (p.shield > 0) {
      p.shield = Math.max(0, p.shield - dt * 1.15);
    }

    let mx = input.moveX;
    let mz = input.moveY;
    const mLen = Math.hypot(mx, mz);
    if (mLen > 1) {
      mx /= mLen;
      mz /= mLen;
    }

    if (input.hasAim) {
      const aLen = Math.hypot(input.aimX, input.aimY);
      if (aLen > 0.05) {
        const rawX = input.aimX / aLen;
        const rawZ = input.aimY / aLen;
        const cone = input.manualAimActive ? 4 : input.isTouchMode ? 14 : 6;
        const assisted = this.applySoftMagnetAim(p.x, p.z, rawX, rawZ, cone);
        p.aimX = assisted.x;
        p.aimZ = assisted.z;
        p.facingX = p.aimX;
        p.facingZ = p.aimZ;
      }
    } else if (mLen > 0.1) {
      p.facingX = mx / mLen;
      p.facingZ = mz / mLen;
      p.aimX = p.facingX;
      p.aimZ = p.facingZ;
    }

    if (this.instantDashBuffer > 0 && p.dashCharges > 0 && p.dashTimer <= 0.02) {
      this.instantDashBuffer = 0;
      let dX = p.aimX;
      let dZ = p.aimZ;
      if (input.dashDirX !== undefined && input.dashDirZ !== undefined) {
        dX = input.dashDirX;
        dZ = input.dashDirZ;
      } else if (input.isTouchMode && mLen > 0.15) {
        dX = mx / mLen;
        dZ = mz / mLen;
      }
      const dLen = Math.hypot(dX, dZ) || 1;
      this.startDashSlash(dX / dLen, dZ / dLen);
    }

    const pistolMobility = p.weapon === 'pistol' ? 1.08 : 1.0;
    const moveSpeed = (p.overdriveTimer > 0 ? 10.9 : 9.4) * p.moveSpeedMult * pistolMobility;
    if (p.dashTimer > 0) {
      p.vx *= Math.pow(0.05, dt);
      p.vz *= Math.pow(0.05, dt);
    } else {
      const targetVx = mx * moveSpeed;
      const targetVz = mz * moveSpeed;
      const accel = mLen > 0.05 ? 30 : 24;
      const blend = Math.min(1, accel * dt);
      p.vx += (targetVx - p.vx) * blend;
      p.vz += (targetVz - p.vz) * blend;
    }

    const safePos = this.resolvePlayerPosition(p.x + p.vx * dt, p.z + p.vz * dt);
    p.x = safePos.x;
    p.z = safePos.z;

    const speed = Math.hypot(p.vx, p.vz);
    if (speed > 0.35) p.walkCycle += dt * speed * 1.45;

    p.nearCliff = getArchipelagoSDF(this.map, p.x, p.z, this.unlockedStage) < 1.65;

    if (input.firing && p.fireCooldown <= 0) {
      this.fireCurrentWeapon();
    }

    if (this.tacticalBuffer > 0 && p.tacticalCooldown <= 0) {
      this.tacticalBuffer = 0;
      this.throwShockGrenade(input.grenadeTargetX, input.grenadeTargetZ);
    }

    if (p.parryWindowTimer > 0) {
      this.checkParryWindow();
    }

    // Delayed Bridge Ambush + 35% Commitment Line Route Lock
    for (let bi = 0; bi < this.map.bridges.length; bi++) {
      const br = this.map.bridges[bi]!;
      if (br.routeKind === 'side_vault' || br.sealedByChoice) continue;
      if (!br.unlocked && this.unlockedStage < br.toStage) continue;
      if (this.map.zones[br.fromZoneId]?.lockedByChoice) continue;
      const bdx = br.x2 - br.x1;
      const bdz = br.z2 - br.z1;
      const blen = Math.hypot(bdx, bdz) || 1;
      const ux = bdx / blen;
      const uz = bdz / blen;
      const rx = p.x - br.x1;
      const rz = p.z - br.z1;
      const along = rx * ux + rz * uz;
      const across = Math.abs(rx * -uz + rz * ux);
      if (across <= br.halfWidth + 0.85) {
        if (!br.committed && along >= blen * BRIDGE_COMMIT_FRACTION && along <= blen + 2.0) {
          this.commitBridgeChoice(br);
        }
        if (!this.bridgeAmbushTriggered.has(br.id) && along > 2.2 && along < blen - 1.5) {
          this.bridgeAmbushTriggered.add(br.id);
          const mxPos = br.x1 + bdx * 0.66;
          const mzPos = br.z1 + bdz * 0.66;
          const fx = br.x1 + bdx * 0.86;
          const fz = br.z1 + bdz * 0.86;
          this.spawnOneEnemy(
            br.routeKind === 'weapon' ? 'sentinel' : br.toStage === 2 ? 'roller' : 'bomber',
            mxPos,
            mzPos,
            br.toStage,
            false,
            0.55,
            0,
            false,
            br.toZoneId,
          );
          this.spawnOneEnemy(
            br.toStage === 4 ? 'sentinel' : br.routeKind === 'treasure' ? 'bomber' : 'sniper',
            fx,
            fz,
            br.toStage,
            false,
            0.55,
            1,
            false,
            br.toZoneId,
          );
          this.bannerText = '桥面伏兵来袭！';
          this.bannerTimer = 1.8;
        }
      }
    }

    const zoneAtPlayer = getZoneAt(this.map, p.x, p.z);
    if (zoneAtPlayer && isZoneWalkable(zoneAtPlayer, this.unlockedStage)) {
      if (zoneAtPlayer.isSideVault) {
        if (this.activeZoneId !== zoneAtPlayer.zoneId) {
          this.activeZoneId = zoneAtPlayer.zoneId;
          zoneAtPlayer.activated = true;
          this.bannerText = '已登临星穹秘宝台 · 驻留开启中央传世秘宝金箱！';
          this.bannerTimer = 2.8;
          this.pendingEvents.push({
            type: 'zone_entered',
            stageIndex: zoneAtPlayer.stageIndex,
            zoneId: zoneAtPlayer.zoneId,
            theme: zoneAtPlayer.theme,
            isSideVault: true,
          });
        }
      } else if (!zoneAtPlayer.activated) {
        this.commitZoneEntryChoice(zoneAtPlayer);
        this.activateZoneById(zoneAtPlayer.zoneId);
      } else {
        this.activeZoneId = zoneAtPlayer.zoneId;
        this.mainZoneId = zoneAtPlayer.zoneId;
        this.stageIndex = zoneAtPlayer.stageIndex;
      }
    }
  }

  private applySoftMagnetAim(
    px: number,
    pz: number,
    rawX: number,
    rawZ: number,
    coneDeg: number,
  ): { x: number; z: number } {
    const maxCos = Math.cos((coneDeg * Math.PI) / 180);
    let bestScore = -1;
    let bestX = rawX;
    let bestZ = rawZ;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (!e.alive || e.falling || e.spawnTimer > 0) continue;
      const dx = e.x - px;
      const dz = e.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.2 || dist > 20) continue;
      const nx = dx / dist;
      const nz = dz / dist;
      const dot = nx * rawX + nz * rawZ;
      if (dot >= maxCos) {
        const score = dot * 2 - dist * 0.03;
        if (score > bestScore) {
          bestScore = score;
          bestX = nx;
          bestZ = nz;
        }
      }
    }

    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i]!;
      if (!prop.alive || prop.kind !== 'vault_seal' || prop.sealExpired) continue;
      const dx = prop.x - px;
      const dz = prop.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.2 || dist > 18) continue;
      const nx = dx / dist;
      const nz = dz / dist;
      const dot = nx * rawX + nz * rawZ;
      if (dot >= maxCos) {
        const score = dot * 1.95 - dist * 0.03;
        if (score > bestScore) {
          bestScore = score;
          bestX = nx;
          bestZ = nz;
        }
      }
    }

    const bx = rawX * 0.45 + bestX * 0.55;
    const bz = rawZ * 0.45 + bestZ * 0.55;
    const bLen = Math.hypot(bx, bz) || 1;
    return { x: bx / bLen, z: bz / bLen };
  }

  private resolveMirrorPanelCollision(x: number, z: number, radius: number): { x: number; z: number } {
    let cx = x;
    let cz = z;
    for (let i = 0; i < this.map.mirrorPanels.length; i++) {
      const mp = this.map.mirrorPanels[i]!;
      if (mp.stageIndex > this.unlockedStage) continue;
      if (mp.zoneId !== undefined && this.map.zones[mp.zoneId]?.lockedByChoice) continue;
      const tx = -mp.normalZ;
      const tz = mp.normalX;
      const rx = cx - mp.x;
      const rz = cz - mp.z;
      const along = Math.max(-mp.halfWidth, Math.min(mp.halfWidth, rx * tx + rz * tz));
      const nearX = mp.x + tx * along;
      const nearZ = mp.z + tz * along;
      const dx = cx - nearX;
      const dz = cz - nearZ;
      const minD = radius + mp.thickness;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD) {
        const d = Math.sqrt(dSq) || 0.001;
        cx = nearX + (dx / d) * minD;
        cz = nearZ + (dz / d) * minD;
      }
    }
    return { x: cx, z: cz };
  }

  private resolvePlayerPosition(nx: number, nz: number): { x: number; z: number } {
    let x = nx;
    let z = nz;
    const playerRadius = 0.56;

    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i]!;
      if (!prop.alive) continue;
      const dx = x - prop.x;
      const dz = z - prop.z;
      const minD = playerRadius + prop.radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD) {
        const d = Math.sqrt(dSq) || 0.001;
        x = prop.x + (dx / d) * minD;
        z = prop.z + (dz / d) * minD;
      }
    }

    if (this.map.mirrorPanels.length > 0) {
      const mpRes = this.resolveMirrorPanelCollision(x, z, playerRadius);
      x = mpRes.x;
      z = mpRes.z;
    }

    for (let zi = 0; zi < this.map.zones.length; zi++) {
      const zone = this.map.zones[zi]!;
      if (!isZoneWalkable(zone, this.unlockedStage)) continue;
      for (let i = 0; i < zone.bonsais.length; i++) {
        const b = zone.bonsais[i]!;
        const dx = x - b.x;
        const dz = z - b.z;
        const minD = playerRadius + 0.7;
        const dSq = dx * dx + dz * dz;
        if (dSq < minD * minD) {
          const d = Math.sqrt(dSq) || 0.001;
          x = b.x + (dx / d) * minD;
          z = b.z + (dz / d) * minD;
        }
      }
    }

    const minMargin = 0.58;
    for (let iter = 0; iter < 3; iter++) {
      const sdf = getArchipelagoSDF(this.map, x, z, this.unlockedStage);
      if (sdf >= minMargin) break;
      const { nx: gnx, nz: gnz } = getArchipelagoInwardNormal(this.map, x, z, this.unlockedStage);
      const push = minMargin - sdf + 0.02;
      x += gnx * push;
      z += gnz * push;
    }

    return { x, z };
  }

  private fireCurrentWeapon(): void {
    const p = this.player;
    p.shotCounter++;
    const baseAngle = Math.atan2(p.aimZ, p.aimX);
    const multiLvl = this.getUpgradeLevel('multishot');
    const ricochetBounces = this.getUpgradeLevel('ricochet_prism');
    const odMult = p.overdriveTimer > 0 ? 0.72 : 1.0;
    const tier = p.weaponOverclockTiers[p.weapon];
    const gearDmgMult = (p.weaponPowerMults[p.weapon] ?? 1.0) * p.damageMult;

    if (p.weapon === 'shotgun') {
      p.fireCooldown = (tier >= 2 ? 0.44 : 0.47) * odMult;
      const tierExtra = tier >= 2 ? 2 : 0;
      const extra = tierExtra + (multiLvl >= 2 ? 4 : multiLvl === 1 ? 2 : 0);
      const count = 5 + extra;
      const spreadSpan = 0.48 + extra * 0.05;
      const dmg = Math.max(
        6,
        Math.round(((multiLvl >= 2 ? 7 : multiLvl === 1 ? 9 : 11) + (tier >= 3 ? 2 : tier === 2 ? 1 : 0)) * gearDmgMult),
      );
      const knock = tier >= 2 ? 20.5 : 17.0;
      const procCoeff = 0.25;
      const volleyId = this.nextEntityId++;
      if (this.shotgunVolleyHits.size > 24) {
        this.shotgunVolleyHits.clear();
        this.shotgunVolleyShockwaves.clear();
      }
      this.shotgunVolleyHits.set(volleyId, new Map<number, number>());
      for (let i = 0; i < count; i++) {
        const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
        const a = baseAngle + frac * spreadSpan + this.rng.range(-0.022, 0.022);
        const dirX = Math.cos(a);
        const dirZ = Math.sin(a);
        this.projectiles.push({
          id: this.nextEntityId++,
          kind: 'player_overcharge',
          x: p.x + dirX * 0.78,
          y: 0.8,
          z: p.z + dirZ * 0.78,
          vx: dirX * 30,
          vy: 0,
          vz: dirZ * 30,
          radius: 0.27,
          damage: dmg,
          knockback: knock,
          life: 0,
          maxLife: tier >= 2 ? 0.37 : 0.34,
          alive: true,
          bouncesLeft: ricochetBounces,
          piercesLeft: tier >= 2 ? 1 : 0,
          procCoeff,
          lastHitId: -1,
          mirrorBouncesLeft: ricochetBounces > 0 ? 1 : 0,
          shotgunVolleyId: volleyId,
          spawnOriginX: p.x,
          spawnOriginZ: p.z,
        });
      }
      if (tier >= 3) {
        const bx = p.x + p.aimX * 2.2;
        const bz = p.z + p.aimZ * 2.2;
        this.detonateShockwave(bx, bz, 3.2, 18, 22, false);
      }
      this.pendingEvents.push({
        type: 'shot',
        x: p.x + p.aimX * 0.78,
        y: 0.8,
        z: p.z + p.aimZ * 0.78,
        dirX: p.aimX,
        dirZ: p.aimZ,
        overcharge: true,
        weapon: 'shotgun',
      });
    } else if (p.weapon === 'railgun') {
      p.fireCooldown = (tier >= 3 ? 0.52 : tier === 2 ? 0.55 : 0.58) * odMult;
      const rays = multiLvl >= 2 ? [-0.14, 0, 0.14] : multiLvl === 1 ? [-0.08, 0.08] : [0];
      const baseDmg = tier >= 3 ? 62 : tier === 2 ? 54 : 46;
      const dmg = Math.round(baseDmg * (multiLvl >= 2 ? 0.6 : multiLvl === 1 ? 0.74 : 1.0) * gearDmgMult);
      const railEpic = this.hasPermanentWeaponTrait('railgun', 'epic');
      for (let i = 0; i < rays.length; i++) {
        const a = baseAngle + rays[i]!;
        const dirX = Math.cos(a);
        const dirZ = Math.sin(a);
        const sx = p.x + dirX * 0.85;
        const sz = p.z + dirZ * 0.85;
        this.projectiles.push({
          id: this.nextEntityId++,
          kind: 'player_rail',
          x: sx,
          y: 0.82,
          z: sz,
          vx: dirX * 56,
          vy: 0,
          vz: dirZ * 56,
          radius: tier >= 2 ? 0.38 : 0.34,
          damage: dmg,
          knockback: tier >= 2 ? 15.5 : 13.0,
          life: 0,
          maxLife: 0.36,
          alive: true,
          bouncesLeft: ricochetBounces,
          piercesLeft: 4 + (tier >= 2 ? 2 : 0),
          procCoeff: 0.9,
          lastHitId: -1,
          mirrorBouncesLeft: 2,
        });
        const mirrorHit = this.traceMirrorRayHit(sx, sz, dirX, dirZ, 18.5);
        const segLen = mirrorHit ? mirrorHit.dist : this.traceBeamLength(sx, sz, dirX, dirZ, 18.5);
        if (railEpic) {
          this.igniteBraziersAndPierceLowPropsOnRay(sx, sz, dirX, dirZ, segLen, dmg);
        }
        if (mirrorHit) {
          this.pendingEvents.push({
            type: 'rail_beam',
            x1: sx,
            y1: 0.84,
            z1: sz,
            x2: mirrorHit.hx,
            y2: 0.84,
            z2: mirrorHit.hz,
          });
        } else {
          const ex = sx + dirX * segLen;
          const ez = sz + dirZ * segLen;
          this.pendingEvents.push({
            type: 'rail_beam',
            x1: sx,
            y1: 0.84,
            z1: sz,
            x2: ex,
            y2: 0.84,
            z2: ez,
          });
          if (tier >= 3 && i === 0) {
            this.detonateShockwave(ex, ez, 3.0, 22, 16, false);
          }
        }
      }
      this.pendingEvents.push({
        type: 'shot',
        x: p.x + p.aimX * 0.85,
        y: 0.82,
        z: p.z + p.aimZ * 0.85,
        dirX: p.aimX,
        dirZ: p.aimZ,
        overcharge: true,
        weapon: 'railgun',
      });
    } else if (p.weapon === 'chakram') {
      p.fireCooldown = (tier >= 2 ? 0.38 : 0.42) * odMult;
      const baseDmg = tier >= 3 ? 25 : tier === 2 ? 30 : 24;
      const dmgScale = multiLvl >= 2 ? 0.62 : multiLvl === 1 ? 0.76 : 1.0;
      const dmg = Math.max(8, Math.round(baseDmg * dmgScale * gearDmgMult));
      const bladeRadius = tier >= 3 ? 0.7 : tier === 2 ? 0.66 : 0.52;
      const outTime = tier >= 2 ? 0.47 : 0.44;
      const angles =
        multiLvl >= 2
          ? [-0.28, -0.14, 0, 0.14, 0.28]
          : multiLvl === 1
            ? tier >= 3
              ? [-0.24, -0.08, 0.08, 0.24]
              : [-0.16, 0, 0.16]
            : tier >= 3
              ? [-0.16, 0.16]
              : [0];
      for (let i = 0; i < angles.length; i++) {
        const a = baseAngle + angles[i]!;
        const dirX = Math.cos(a);
        const dirZ = Math.sin(a);
        this.projectiles.push({
          id: this.nextEntityId++,
          kind: 'player_chakram',
          x: p.x + dirX * 0.82,
          y: 0.85,
          z: p.z + dirZ * 0.82,
          vx: dirX * 26,
          vy: 0,
          vz: dirZ * 26,
          radius: bladeRadius,
          damage: dmg,
          knockback: tier >= 2 ? 13.5 : 11.5,
          life: 0,
          maxLife: 2.5,
          alive: true,
          bouncesLeft: ricochetBounces,
          piercesLeft: 99,
          procCoeff: 0.7,
          lastHitId: -1,
          chakramReturning: false,
          chakramSlapshot: false,
          chakramOutTime: outTime,
          chakramCurveSign: i % 2 === 0 ? 1 : -1,
          hitEnemyIds: [],
        });
      }
      this.pendingEvents.push({
        type: 'shot',
        x: p.x + p.aimX * 0.82,
        y: 0.85,
        z: p.z + p.aimZ * 0.82,
        dirX: p.aimX,
        dirZ: p.aimZ,
        overcharge: tier >= 2,
        weapon: 'chakram',
      });
    } else if (p.weapon === 'mortar') {
      p.fireCooldown = (tier >= 2 ? 0.66 : 0.74) * odMult;
      const targetPt = this.resolveMortarTargetPoint(baseAngle);
      const flightTime = tier >= 2 ? 0.54 : 0.62;
      const blastRadius = tier >= 2 ? 3.6 : 3.1;
      const baseDmg = tier >= 3 ? 64 : tier === 2 ? 58 : 52;
      const dmg = Math.max(
        16,
        Math.round(baseDmg * (multiLvl >= 2 ? 0.62 : multiLvl === 1 ? 0.76 : 1.0) * gearDmgMult),
      );
      const sx = p.x + p.aimX * 0.76;
      const sz = p.z + p.aimZ * 0.76;
      this.launchPlayerMortarShell(sx, sz, targetPt.x, targetPt.z, flightTime, dmg, blastRadius, 25.0, false);

      if (tier >= 3) {
        const perpX = -p.aimZ;
        const perpZ = p.aimX;
        const side = p.shotCounter % 2 === 0 ? 1 : -1;
        const bPos = this.clampToWalkableGround(
          targetPt.x + perpX * side * 1.65 + p.aimX * 0.9,
          targetPt.z + perpZ * side * 1.65 + p.aimZ * 0.9,
          0.45,
        );
        this.launchPlayerMortarShell(
          sx,
          sz,
          bPos.x,
          bPos.z,
          flightTime + 0.07,
          Math.max(12, Math.round(dmg * 0.58)),
          blastRadius * 0.84,
          20.0,
          true,
        );
      }
      if (multiLvl > 0) {
        const extraOffsets = multiLvl >= 2 ? [-2.2, 2.2] : [-1.8];
        const perpX = -p.aimZ;
        const perpZ = p.aimX;
        for (let k = 0; k < extraOffsets.length; k++) {
          const mPos = this.clampToWalkableGround(
            targetPt.x + perpX * extraOffsets[k]!,
            targetPt.z + perpZ * extraOffsets[k]!,
            0.45,
          );
          this.launchPlayerMortarShell(
            sx,
            sz,
            mPos.x,
            mPos.z,
            flightTime + 0.05,
            dmg,
            blastRadius * 0.88,
            21.0,
            true,
          );
        }
      }
      this.pendingEvents.push({
        type: 'shot',
        x: sx,
        y: 0.95,
        z: sz,
        dirX: p.aimX,
        dirZ: p.aimZ,
        overcharge: true,
        weapon: 'mortar',
      });
    } else if (p.weapon === 'tether') {
      p.fireCooldown = (tier >= 2 ? 0.42 : 0.48) * odMult;
      const baseDmg = tier >= 3 ? 28 : tier === 2 ? 22 : 18;
      const dmg = Math.max(8, Math.round(baseDmg * (multiLvl >= 2 ? 0.68 : multiLvl === 1 ? 0.82 : 1.0) * gearDmgMult));
      const angles =
        multiLvl >= 2
          ? [-0.2, 0, 0.2]
          : multiLvl === 1 || tier >= 3
            ? [-0.12, 0.12]
            : [0];
      for (let i = 0; i < angles.length; i++) {
        const a = baseAngle + angles[i]!;
        const dirX = Math.cos(a);
        const dirZ = Math.sin(a);
        this.projectiles.push({
          id: this.nextEntityId++,
          kind: 'player_tether',
          x: p.x + dirX * 0.82,
          y: 0.84,
          z: p.z + dirZ * 0.82,
          vx: dirX * 42,
          vy: 0,
          vz: dirZ * 42,
          radius: 0.34,
          damage: dmg,
          knockback: 6.5,
          life: 0,
          maxLife: 0.34,
          alive: true,
          bouncesLeft: ricochetBounces,
          piercesLeft: 0,
          procCoeff: 0.8,
          lastHitId: -1,
        });
      }
      this.pendingEvents.push({
        type: 'shot',
        x: p.x + p.aimX * 0.82,
        y: 0.84,
        z: p.z + p.aimZ * 0.82,
        dirX: p.aimX,
        dirZ: p.aimZ,
        overcharge: tier >= 2,
        weapon: 'tether',
      });
    } else {
      p.fireCooldown = (tier >= 2 ? 0.14 : 0.148) * odMult;
      const overcharge = p.shotCounter % 4 === 0;
      const appliesSparkMark = overcharge && this.hasPermanentWeaponTrait('pistol', 'epic');
      const pellets =
        multiLvl >= 2
          ? [-0.28, -0.14, 0, 0.14, 0.28]
          : multiLvl === 1
            ? [-0.16, 0, 0.16]
            : [0];
      const dmgMult = multiLvl >= 2 ? 0.52 : multiLvl === 1 ? 0.62 : 1.0;
      const procCoeff = multiLvl >= 2 ? 0.35 : multiLvl === 1 ? 0.45 : 1.0;
      const twinOffsets = tier >= 2 ? [-0.22, 0.22] : [0];
      const twinScale = tier >= 2 ? 0.72 : 1.0;
      const perpX = -p.aimZ;
      const perpZ = p.aimX;

      for (let i = 0; i < pellets.length; i++) {
        const a = baseAngle + pellets[i]! + this.rng.range(-0.015, 0.015);
        const dirX = Math.cos(a);
        const dirZ = Math.sin(a);
        for (let tIdx = 0; tIdx < twinOffsets.length; tIdx++) {
          const lat = twinOffsets[tIdx]!;
          this.projectiles.push({
            id: this.nextEntityId++,
            kind: overcharge ? 'player_overcharge' : 'player_spark',
            x: p.x + dirX * 0.78 + perpX * lat,
            y: 0.8,
            z: p.z + dirZ * 0.78 + perpZ * lat,
            vx: dirX * (overcharge ? 40 : 36),
            vy: 0,
            vz: dirZ * (overcharge ? 40 : 36),
            radius: overcharge ? 0.32 : 0.24,
            damage: Math.max(6, Math.round((overcharge ? 28 : 13) * dmgMult * twinScale * gearDmgMult)),
            knockback: overcharge ? 9.5 : 4.8,
            life: 0,
            maxLife: 0.68,
            alive: true,
            bouncesLeft: ricochetBounces,
            piercesLeft: overcharge ? (tier >= 2 ? 2 : 1) : 0,
            procCoeff,
            lastHitId: -1,
            mirrorBouncesLeft: overcharge || ricochetBounces > 0 ? 1 : 0,
            appliesSparkMark,
          });
        }
      }
      if (tier >= 3 && overcharge) {
        this.spawnHomingMissiles(2);
      }
      this.pendingEvents.push({
        type: 'shot',
        x: p.x + p.aimX * 0.78,
        y: 0.8,
        z: p.z + p.aimZ * 0.78,
        dirX: p.aimX,
        dirZ: p.aimZ,
        overcharge,
        weapon: 'pistol',
      });
    }

    const missileLvl = this.getUpgradeLevel('homing_missiles');
    if (missileLvl > 0) {
      const every = missileLvl >= 2 ? 2 : 3;
      if (p.shotCounter % every === 0) {
        this.spawnHomingMissiles(missileLvl >= 2 ? 3 : 2);
      }
    }
  }

  private resolveMortarTargetPoint(aimAngle: number): { x: number; z: number } {
    const p = this.player;
    const ax = Math.cos(aimAngle);
    const az = Math.sin(aimAngle);
    let bestDist = 8.8;
    let bestScore = Infinity;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (!e.alive || e.falling || e.spawnTimer > 0) continue;
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.5 || d > 15.8) continue;
      const dot = (dx / d) * ax + (dz / d) * az;
      if (dot >= 0.72) {
        const score = (1 - dot) * 8 + Math.abs(d - 8.5) * 0.25;
        if (score < bestScore) {
          bestScore = score;
          bestDist = d;
        }
      }
    }

    for (let i = 0; i < this.props.length; i++) {
      const pr = this.props[i]!;
      if (!pr.alive || (pr.kind !== 'brazier' && pr.kind !== 'vault_seal')) continue;
      const dx = pr.x - p.x;
      const dz = pr.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 3.0 || d > 15.5) continue;
      const dot = (dx / d) * ax + (dz / d) * az;
      if (dot >= 0.78) {
        const score = (1 - dot) * 7 + Math.abs(d - 8.5) * 0.2;
        if (score < bestScore) {
          bestScore = score;
          bestDist = d;
        }
      }
    }

    const clampedDist = Math.max(4.5, Math.min(14.5, bestDist));
    const rawX = p.x + ax * clampedDist;
    const rawZ = p.z + az * clampedDist;
    return this.clampToWalkableGround(rawX, rawZ, 0.45);
  }

  private launchPlayerMortarShell(
    sx: number,
    sz: number,
    tx: number,
    tz: number,
    flightTime: number,
    damage: number,
    blastRadius: number,
    knockback: number,
    isClusterMini: boolean,
  ): void {
    const startY = isClusterMini ? 0.55 : 1.08;
    const gravity = 38.0;
    const vx = (tx - sx) / flightTime;
    const vz = (tz - sz) / flightTime;
    const vy = (0.2 - startY + 0.5 * gravity * flightTime * flightTime) / flightTime;
    this.projectiles.push({
      id: this.nextEntityId++,
      kind: 'player_mortar',
      x: sx,
      y: startY,
      z: sz,
      vx,
      vy,
      vz,
      radius: isClusterMini ? 0.26 : 0.38,
      damage,
      knockback,
      life: 0,
      maxLife: flightTime + 0.04,
      alive: true,
      bouncesLeft: 0,
      piercesLeft: 0,
      procCoeff: isClusterMini ? 0.4 : 1.0,
      lastHitId: -1,
      targetX: tx,
      targetZ: tz,
      blastRadius,
      isClusterMini,
    });
  }

  private igniteBraziersAndPierceLowPropsOnRay(
    sx: number,
    sz: number,
    dirX: number,
    dirZ: number,
    maxLen: number,
    damage: number,
  ): void {
    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i]!;
      if (!prop.alive) continue;
      if (prop.kind !== 'brazier' && prop.kind !== 'jar' && prop.kind !== 'parapet') continue;
      const toX = prop.x - sx;
      const toZ = prop.z - sz;
      const proj = toX * dirX + toZ * dirZ;
      if (proj < -0.2 || proj > maxLen + 0.4) continue;
      const perpSq = toX * toX + toZ * toZ - proj * proj;
      const hitR = prop.radius + 0.52;
      if (perpSq <= hitR * hitR) {
        this.damageProp(prop, prop.kind === 'brazier' ? 999 : damage * 1.9, dirX, dirZ, 1.65);
      }
    }
  }

  private traceMirrorRayHit(
    sx: number,
    sz: number,
    dirX: number,
    dirZ: number,
    maxLen: number,
  ): { panel: MirrorPanelSpec; dist: number; hx: number; hz: number } | null {
    let best: { panel: MirrorPanelSpec; dist: number; hx: number; hz: number } | null = null;
    let bestDist = maxLen;
    for (let i = 0; i < this.map.mirrorPanels.length; i++) {
      const mp = this.map.mirrorPanels[i]!;
      if (mp.stageIndex > this.unlockedStage) continue;
      if (mp.zoneId !== undefined && this.map.zones[mp.zoneId]?.lockedByChoice) continue;
      const denom = dirX * mp.normalX + dirZ * mp.normalZ;
      if (Math.abs(denom) < 0.08) continue;
      const t = ((mp.x - sx) * mp.normalX + (mp.z - sz) * mp.normalZ) / denom;
      if (t <= 0.2 || t >= bestDist) continue;
      const hx = sx + dirX * t;
      const hz = sz + dirZ * t;
      const tx = -mp.normalZ;
      const tz = mp.normalX;
      const along = Math.abs((hx - mp.x) * tx + (hz - mp.z) * tz);
      if (along <= mp.halfWidth + 0.35) {
        bestDist = t;
        best = { panel: mp, dist: t, hx, hz };
      }
    }
    return best;
  }

  private traceBeamLength(sx: number, sz: number, dirX: number, dirZ: number, maxLen: number): number {
    let best = maxLen;
    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i]!;
      if (!prop.alive || prop.kind !== 'pillar') continue;
      const toX = prop.x - sx;
      const toZ = prop.z - sz;
      const proj = toX * dirX + toZ * dirZ;
      if (proj <= 0 || proj >= best) continue;
      const perpSq = toX * toX + toZ * toZ - proj * proj;
      if (perpSq <= (prop.radius + 0.25) * (prop.radius + 0.25)) {
        best = Math.max(0.8, proj - prop.radius);
      }
    }
    return best;
  }

  private spawnHomingMissiles(count: number): void {
    const p = this.player;
    const base = Math.atan2(p.aimZ, p.aimX);
    for (let i = 0; i < count; i++) {
      const a = base + (i - (count - 1) * 0.5) * 0.65 + (i % 2 === 0 ? 0.55 : -0.55);
      this.projectiles.push({
        id: this.nextEntityId++,
        kind: 'player_missile',
        x: p.x + Math.cos(a) * 0.6,
        y: 1.05,
        z: p.z + Math.sin(a) * 0.6,
        vx: Math.cos(a) * 18,
        vy: 0,
        vz: Math.sin(a) * 18,
        radius: 0.3,
        damage: 18,
        knockback: 9.0,
        life: 0,
        maxLife: 2.1,
        alive: true,
        bouncesLeft: 0,
        piercesLeft: 0,
        procCoeff: 0.5,
        lastHitId: -1,
      });
    }
  }

  /** Trigger a directional dash-slash directly (used by input handler & weapon/synergy counterplays) */
  performSlash(dirX?: number, dirZ?: number): boolean {
    const p = this.player;
    const rawX = dirX !== undefined ? dirX : p.aimX;
    const rawZ = dirZ !== undefined ? dirZ : p.aimZ;
    const len = Math.hypot(rawX, rawZ) || 1;
    this.startDashSlash(rawX / len, rawZ / len);
    return true;
  }

  private startDashSlash(dirX: number, dirZ: number): void {
    const p = this.player;
    const galeLvl = this.getUpgradeLevel('gale_slash');
    const hasCliffPlow = this.hasSynergy('syn_cliff_plow');

    p.dashCharges = Math.max(0, p.dashCharges - 1);
    if (p.dashCooldown <= 0) {
      p.dashCooldown = p.dashMaxCooldown;
    }

    p.facingX = dirX;
    p.facingZ = dirZ;
    p.aimX = dirX;
    p.aimZ = dirZ;

    p.dashTimer = 0.14;
    p.invulnTimer = 0.17;
    p.parryWindowTimer = 0.19;
    p.slashAnimTimer = galeLvl > 0 || hasCliffPlow ? 0.26 : 0.2;
    p.slashDuration = 0.09;
    p.slashActiveTimer = p.slashDuration;
    p.slashHeavy = galeLvl > 0 || hasCliffPlow;
    const plowMult = hasCliffPlow ? 1.45 : 1.0;
    p.slashRange = 3.45 * (galeLvl >= 2 ? 1.6 : galeLvl === 1 ? 1.38 : 1.0) * plowMult;
    p.slashAngle = Math.atan2(dirZ, dirX);

    this.slashHitEnemies.clear();
    this.slashHitProps.clear();
    this.cliffPlowTriggeredThisSlash = false;

    const dashSpeed = 22.0;
    p.vx = dirX * dashSpeed;
    p.vz = dirZ * dashSpeed;

    this.pendingEvents.push({ type: 'dash_start', x: p.x, z: p.z, dirX, dirZ });
    this.pendingEvents.push({
      type: 'slash',
      x: p.x,
      z: p.z,
      angle: p.slashAngle,
      heavy: p.slashHeavy,
      range: p.slashRange,
    });

    // Chakram Legendary: Full-Moon Slapshot rebound when slashing a returning chakram within 3.6m!
    this.tryReboundReturningChakrams(dirX, dirZ);

    // Tether Legendary: Tangent Overload snap when slashing while any TetherLink is active!
    if (this.hasPermanentWeaponTrait('tether', 'legendary') && this.tetherLinks.length > 0) {
      this.snapActiveTethersOverload(dirX, dirZ);
    }

    this.checkParryWindow();
  }

  private tryReboundReturningChakrams(dirX: number, dirZ: number): void {
    if (!this.hasPermanentWeaponTrait('chakram', 'legendary')) return;
    const p = this.player;
    for (let i = 0; i < this.projectiles.length; i++) {
      const proj = this.projectiles[i]!;
      if (!proj.alive || proj.kind !== 'player_chakram' || !proj.chakramReturning || proj.chakramSlapshot) {
        continue;
      }
      const d = Math.hypot(proj.x - p.x, proj.z - p.z);
      if (d <= 3.6) {
        const curSpd = Math.max(26, Math.hypot(proj.vx, proj.vz));
        const slapSpd = curSpd * 1.8;
        proj.chakramReturning = false;
        proj.chakramSlapshot = true;
        proj.vx = dirX * slapSpd;
        proj.vz = dirZ * slapSpd;
        proj.damage = Math.max(12, Math.round(proj.damage * 1.75));
        proj.radius = Math.max(0.88, proj.radius * 1.38);
        proj.knockback = Math.max(28, proj.knockback * 2.1);
        proj.life = 0;
        proj.maxLife = 0.72;
        proj.hitEnemyIds = [];
        proj.lastHitId = -1;
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
        this.pendingEvents.push({
          type: 'chakram_slapshot',
          x: proj.x,
          z: proj.z,
          dirX,
          dirZ,
        });
      }
    }
  }

  private snapActiveTethersOverload(slashDirX: number, slashDirZ: number): void {
    const p = this.player;
    const count = this.tetherLinks.length;
    if (count === 0) return;
    const burstDmg = Math.max(28, Math.round(54 * p.damageMult * p.weaponPowerMults.tether));

    for (let i = 0; i < this.tetherLinks.length; i++) {
      const link = this.tetherLinks[i]!;
      let ax = link.anchorX;
      let az = link.anchorZ;
      if (link.anchorKind === 'enemy') {
        const ae = this.enemies.find((e) => e.alive && !e.falling && e.id === link.anchorId);
        if (ae) {
          ax = ae.x;
          az = ae.z;
        }
      } else {
        const ap = this.props.find((pr) => pr.alive && pr.id === link.anchorId);
        if (ap) {
          ax = ap.x;
          az = ap.z;
        }
      }

      const { nx, nz } = getArchipelagoInwardNormal(this.map, ax, az, this.unlockedStage);
      const outX = -nx;
      const outZ = -nz;
      // Tangent / nearest-cliff hurl direction
      let hurlX = outX * 0.68 + slashDirX * 0.55;
      let hurlZ = outZ * 0.68 + slashDirZ * 0.55;
      const hLen = Math.hypot(hurlX, hurlZ) || 1;
      hurlX /= hLen;
      hurlZ /= hLen;

      this.pendingEvents.push({
        type: 'lightning_arc',
        x1: p.x,
        y1: 0.9,
        z1: p.z,
        x2: ax,
        y2: 0.9,
        z2: az,
      });
      this.pendingEvents.push({ type: 'tether_snapped', x: ax, z: az, count });
      this.pendingEvents.push({ type: 'grenade_explode', x: ax, z: az, radius: 3.4 });

      for (let j = 0; j < this.enemies.length; j++) {
        const e = this.enemies[j]!;
        if (!e.alive || e.falling || e.spawnTimer > 0) continue;
        const d = Math.hypot(e.x - ax, e.z - az);
        const isDirectAnchor = link.anchorKind === 'enemy' && e.id === link.anchorId;
        if (isDirectAnchor || d <= 3.8 + e.radius) {
          const kb = isDirectAnchor ? 35.0 : 28.0;
          this.hitEnemy(e, burstDmg, hurlX, hurlZ, kb, true, true);
        }
      }
    }

    this.tetherLinks.length = 0;
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
  }

  private triggerCliffPlowShock(cx: number, cz: number, slashDirX: number, slashDirZ: number): void {
    this.cliffPlowTriggeredThisSlash = true;
    const latX = -slashDirZ;
    const latZ = slashDirX;
    const halfSpan = 5.4;
    const dmg = Math.max(32, Math.round(52 * this.player.damageMult));

    this.pendingEvents.push({
      type: 'rail_beam',
      x1: cx - latX * halfSpan,
      y1: 0.65,
      z1: cz - latZ * halfSpan,
      x2: cx + latX * halfSpan,
      y2: 0.65,
      z2: cz + latZ * halfSpan,
      colorHex: 0x62f5ff,
    });
    this.pendingEvents.push({
      type: 'lightning_arc',
      x1: cx,
      y1: 4.8,
      z1: cz,
      x2: cx,
      y2: 0.35,
      z2: cz,
    });
    this.pendingEvents.push({ type: 'grenade_explode', x: cx, z: cz, radius: 4.6 });

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (!e.alive || e.falling || e.spawnTimer > 0) continue;
      const toX = e.x - cx;
      const toZ = e.z - cz;
      const radialDist = Math.hypot(toX, toZ);
      const alongLat = Math.abs(toX * latX + toZ * latZ);
      const acrossLat = Math.abs(toX * slashDirX + toZ * slashDirZ);
      if (radialDist <= 4.8 + e.radius || (alongLat <= halfSpan + e.radius && acrossLat <= 1.85 + e.radius)) {
        const { nx, nz } = getArchipelagoInwardNormal(this.map, e.x, e.z, this.unlockedStage);
        const pushX = radialDist > 0.1 ? (toX / radialDist) * 0.55 - nx * 0.45 : -nx;
        const pushZ = radialDist > 0.1 ? (toZ / radialDist) * 0.55 - nz * 0.45 : -nz;
        const pLen = Math.hypot(pushX, pushZ) || 1;
        this.hitEnemy(e, dmg, pushX / pLen, pushZ / pLen, 23.0, true, true);
        if (e.alive) {
          e.stunTimer = Math.max(e.stunTimer, 1.1);
        }
        this.pendingEvents.push({
          type: 'lightning_arc',
          x1: cx,
          y1: 2.2,
          z1: cz,
          x2: e.x,
          y2: e.y + 0.9,
          z2: e.z,
        });
      }
    }
  }

  private updateActiveSlashSweep(): void {
    const p = this.player;
    if (p.slashActiveTimer <= 0) return;

    const slashDirX = Math.cos(p.slashAngle);
    const slashDirZ = Math.sin(p.slashAngle);
    this.tryReboundReturningChakrams(slashDirX, slashDirZ);

    const progress = 1 - p.slashActiveTimer / Math.max(0.001, p.slashDuration);
    const galeLvl = this.getUpgradeLevel('gale_slash');
    const hasCliffPlow = this.hasSynergy('syn_cliff_plow');
    const halfArc = ((galeLvl >= 2 ? 88 : galeLvl === 1 ? 80 : 74) * Math.PI) / 180;
    const sweepFront = -halfArc + progress * (halfArc * 2.15);
    const range = p.slashRange;
    const knockMult = galeLvl >= 2 ? 1.95 : galeLvl === 1 ? 1.6 : 1.0;
    const pistolLegendary = this.hasPermanentWeaponTrait('pistol', 'legendary');

    let landedHit = false;

    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i]!;
      if (!prop.alive || this.slashHitProps.has(prop.id)) continue;
      const dx = prop.x - p.x;
      const dz = prop.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > range + prop.radius) continue;
      const relAngle = wrapAngle(Math.atan2(dz, dx) - p.slashAngle);
      if (dist < 1.35 || (relAngle >= -halfArc - 0.15 && relAngle <= sweepFront)) {
        this.slashHitProps.add(prop.id);
        const nx = dist > 0.01 ? dx / dist : slashDirX;
        const nz = dist > 0.01 ? dz / dist : slashDirZ;
        this.damageProp(prop, galeLvl > 0 || hasCliffPlow ? 78 : 44, nx, nz, 1.35);
        if (hasCliffPlow && !this.cliffPlowTriggeredThisSlash && (prop.kind === 'pillar' || prop.kind === 'parapet')) {
          this.triggerCliffPlowShock(prop.x, prop.z, slashDirX, slashDirZ);
        }
        if (!prop.alive) landedHit = true;
      }
    }

    if (hasCliffPlow && !this.cliffPlowTriggeredThisSlash) {
      const tipX = p.x + slashDirX * (range * 0.88);
      const tipZ = p.z + slashDirZ * (range * 0.88);
      if (getArchipelagoSDF(this.map, tipX, tipZ, this.unlockedStage) < 0.75) {
        const clamped = this.clampToWalkableGround(tipX, tipZ, 0.25);
        this.triggerCliffPlowShock(clamped.x, clamped.z, slashDirX, slashDirZ);
        landedHit = true;
      }
    }

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (!e.alive || e.falling || e.spawnTimer > 0 || this.slashHitEnemies.has(e.id)) continue;
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > range + e.radius) continue;
      const relAngle = wrapAngle(Math.atan2(dz, dx) - p.slashAngle);
      if (dist < 1.45 || (relAngle >= -halfArc - 0.18 && relAngle <= sweepFront)) {
        this.slashHitEnemies.add(e.id);
        const hadSparkMark = (e.sparkMarkTimer ?? 0) > 0;
        const nx = dist > 0.01 ? dx / dist : slashDirX;
        const nz = dist > 0.01 ? dz / dist : slashDirZ;
        const dmg = hasCliffPlow ? 52 : galeLvl >= 2 ? 42 : galeLvl === 1 ? 36 : 30;
        const bomberBoost = e.kind === 'bomber' ? 1.45 : 1.0;
        const knock = 23.0 * knockMult * bomberBoost;
        this.hitEnemy(e, dmg, nx, nz, knock, true, galeLvl > 0 || hasCliffPlow);
        if (this.hasUpgrade('chain_lightning')) {
          this.triggerChainLightning(e, this.getUpgradeLevel('chain_lightning') >= 2 ? 18 : 13, 1.0);
        }

        // Pistol Legendary: Dash-slashing through a spark-marked enemy detonates a 3.4m directional cliff-kick blast!
        if (pistolLegendary && hadSparkMark) {
          e.sparkMarkTimer = 0;
          const bx = e.x;
          const bz = e.z;
          const burstDmg = Math.max(26, Math.round(48 * p.damageMult * p.weaponPowerMults.pistol));
          this.pendingEvents.push({ type: 'grenade_explode', x: bx, z: bz, radius: 3.4 });
          for (let k = 0; k < this.enemies.length; k++) {
            const other = this.enemies[k]!;
            if (!other.alive || other.falling || other.spawnTimer > 0) continue;
            if (Math.hypot(other.x - bx, other.z - bz) <= 3.4 + other.radius) {
              this.hitEnemy(other, burstDmg, slashDirX, slashDirZ, 30.0, true, true);
            }
          }
        }
        landedHit = true;
      }
    }

    if (landedHit) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.044);
    }
  }

  private triggerChainLightning(source: EnemyState, arcDamage: number, procCoeff: number): void {
    const lvl = Math.max(this.getUpgradeLevel('chain_lightning'), this.player.weaponOverclockTiers.railgun >= 2 ? 1 : 0);
    if (lvl <= 0 || this.lightningArcsThisStep >= 6) return;
    if (procCoeff < 1.0 && this.rng.next() > 0.5 * procCoeff) return;

    const maxJumps = lvl >= 2 ? 5 : 3;
    const hitIds = new Set<number>([source.id]);
    let currX = source.x;
    let currZ = source.z;
    let jumps = 0;

    for (let step = 0; step < maxJumps && this.lightningArcsThisStep < 6; step++) {
      let best: EnemyState | null = null;
      let bestDist = 8.2;
      for (let i = 0; i < this.enemies.length; i++) {
        const cand = this.enemies[i]!;
        if (!cand.alive || cand.falling || hitIds.has(cand.id)) continue;
        const d = Math.hypot(cand.x - currX, cand.z - currZ);
        if (d < bestDist) {
          bestDist = d;
          best = cand;
        }
      }
      if (!best) break;
      hitIds.add(best.id);
      this.lightningArcsThisStep++;
      this.pendingEvents.push({
        type: 'lightning_arc',
        x1: currX,
        y1: 0.95,
        z1: currZ,
        x2: best.x,
        y2: best.y + 0.95,
        z2: best.z,
      });
      const dx = best.x - currX;
      const dz = best.z - currZ;
      const d = Math.hypot(dx, dz) || 1;
      this.hitEnemy(best, arcDamage, dx / d, dz / d, 5.2, false, true);
      currX = best.x;
      currZ = best.z;
      jumps++;
    }
    if (jumps > 0) this.hitstopTimer = Math.max(this.hitstopTimer, 0.015);
  }

  /**
   * SMART PARRY TARGETING:
   * - ONLY golden orbs (`enemy_parryable`) can be parried.
   * - Priority: Boss with active Mirror-Wing Shield Locks / Shield / Ballast > Boss > Sentinel > nearest live enemy;
   *   if direct line to Boss is blocked by a pillar in Chapter 4, smart-aims at an angled Mirror Panel bank-shot!
   */
  private checkParryWindow(): void {
    const p = this.player;
    const parryRadius = 3.45;

    for (let i = 0; i < this.projectiles.length; i++) {
      const proj = this.projectiles[i]!;
      if (!proj.alive || proj.kind !== 'enemy_parryable') continue;
      const dx = proj.x - p.x;
      const dz = proj.z - p.z;
      if (dx * dx + dz * dz > parryRadius * parryRadius) continue;

      let refX = p.aimX;
      let refZ = p.aimZ;
      let bestScore = Infinity;
      let targetEnemy: EnemyState | null = null;
      for (let j = 0; j < this.enemies.length; j++) {
        const e = this.enemies[j]!;
        if (!e.alive || e.falling || e.spawnTimer > 0) continue;
        const ed = Math.hypot(e.x - p.x, e.z - p.z);
        if (ed > 28) continue;
        const hasMirrorLock = e.kind === 'boss' && (e.bossMirrorLocks ?? 0) > 0;
        const prioOffset = hasMirrorLock
          ? -45
          : e.kind === 'boss'
            ? -22
            : e.kind === 'sentinel'
              ? -5
              : 0;
        const score = ed + prioOffset;
        if (score < bestScore) {
          bestScore = score;
          targetEnemy = e;
          const inv = 1 / Math.max(0.01, ed);
          refX = (e.x - p.x) * inv;
          refZ = (e.z - p.z) * inv;
        }
      }

      // Chapter 4 Smart Mirror Bank-Shot Assist: if direct line to target is blocked by a pillar, aim via valid Mirror Panel!
      if (targetEnemy && this.map.mirrorPanels.length > 0 && this.isLineBlockedByPillar(p.x, p.z, targetEnemy.x, targetEnemy.z)) {
        for (let m = 0; m < this.map.mirrorPanels.length; m++) {
          const mp = this.map.mirrorPanels[m]!;
          const sameZone = mp.zoneId !== undefined ? mp.zoneId === this.mainZoneId : mp.stageIndex === this.stageIndex;
          if (!sameZone) continue;
          if (this.isLineBlockedByPillar(p.x, p.z, mp.x, mp.z)) continue;
          const mdx = mp.x - p.x;
          const mdz = mp.z - p.z;
          const md = Math.hypot(mdx, mdz) || 1;
          const inX = mdx / md;
          const inZ = mdz / md;
          const dotN = inX * mp.normalX + inZ * mp.normalZ;
          const outX = inX - 2 * dotN * mp.normalX;
          const outZ = inZ - 2 * dotN * mp.normalZ;
          const toEx = targetEnemy.x - mp.x;
          const toEz = targetEnemy.z - mp.z;
          const toEd = Math.hypot(toEx, toEz) || 1;
          if ((outX * toEx + outZ * toEz) / toEd > 0.65) {
            refX = inX;
            refZ = inZ;
            break;
          }
        }
      }

      proj.kind = 'reflected_siege';
      proj.x = p.x + refX * 0.95;
      proj.z = p.z + refZ * 0.95;
      proj.vx = refX * 42;
      proj.vz = refZ * 42;
      proj.radius = 0.72;
      proj.damage = 135;
      proj.knockback = 30;
      proj.life = 0;
      proj.maxLife = 1.55;
      proj.bouncesLeft = 0;
      proj.piercesLeft = 0;
      proj.procCoeff = 1.0;
      proj.lastHitId = -1;
      proj.mirrorBouncesLeft = 2;
      proj.lastMirrorId = -1;
      proj.mirrorBoosted = false;

      p.shield = Math.min(p.maxShield, p.shield + 18);
      if (p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + 8);
      }
      if (p.dashCharges < p.maxDashCharges) {
        p.dashCharges++;
        p.dashCooldown = p.dashCharges < p.maxDashCharges ? p.dashMaxCooldown : 0;
      }
      p.parries++;
      this.registerComboAction(24);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.068);

      const novaLvl = this.getUpgradeLevel('parry_nova');
      if (this.hasSynergy('syn_astral_spear')) {
        p.shield = p.maxShield;
        p.tacticalCooldown = 0;
        this.spawnAstralSpears(refX, refZ);
      } else if (novaLvl > 0) {
        p.shield = p.maxShield;
        if (novaLvl >= 2) p.tacticalCooldown = 0;
        this.spawnHomingMissiles(novaLvl >= 2 ? 8 : 5);
      } else if (this.hasUpgrade('homing_missiles')) {
        this.spawnHomingMissiles(2);
      }

      this.pendingEvents.push({
        type: 'parry_success',
        x: proj.x,
        y: proj.y,
        z: proj.z,
        dirX: refX,
        dirZ: refZ,
      });
    }
  }

  private spawnAstralSpears(refX: number, refZ: number): void {
    const p = this.player;
    const baseA = Math.atan2(refZ, refX);
    const offsets = [-0.14, 0, 0.14];
    const dmg = Math.max(48, Math.round(92 * p.damageMult));
    for (let i = 0; i < offsets.length; i++) {
      const a = baseA + offsets[i]!;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const sx = p.x + dx * 0.9;
      const sz = p.z + dz * 0.9;
      this.projectiles.push({
        id: this.nextEntityId++,
        kind: 'player_astral_spear',
        x: sx,
        y: 0.92,
        z: sz,
        vx: dx * 68,
        vy: 0,
        vz: dz * 68,
        radius: 0.56,
        damage: dmg,
        knockback: 11,
        life: 0,
        maxLife: 0.45,
        alive: true,
        bouncesLeft: 0,
        piercesLeft: 12,
        procCoeff: 1.0,
        lastHitId: -1,
        mirrorBouncesLeft: 1,
        hitEnemyIds: [],
      });
      this.pendingEvents.push({
        type: 'rail_beam',
        x1: sx,
        y1: 0.92,
        z1: sz,
        x2: sx + dx * 18.0,
        y2: 0.92,
        z2: sz + dz * 18.0,
        colorHex: 0xffe066,
      });
    }
  }

  private throwShockGrenade(manualTargetX?: number, manualTargetZ?: number): void {
    const p = this.player;
    p.tacticalCooldown = p.tacticalMaxCooldown;
    const flightTime = 0.54;
    let tx = p.x + p.aimX * 6.8;
    let tz = p.z + p.aimZ * 6.8;
    if (manualTargetX !== undefined && manualTargetZ !== undefined) {
      const dx = manualTargetX - p.x;
      const dz = manualTargetZ - p.z;
      const dist = Math.hypot(dx, dz);
      const clamped = Math.max(2.6, Math.min(12.2, dist));
      const inv = 1 / Math.max(0.01, dist);
      tx = p.x + dx * inv * clamped;
      tz = p.z + dz * inv * clamped;
    } else {
      const target = this.getAutoTarget(13.5);
      if (target) {
        const dx = target.x - p.x;
        const dz = target.z - p.z;
        const dist = Math.hypot(dx, dz);
        const clamped = Math.max(3.2, Math.min(11.5, dist));
        const inv = 1 / Math.max(0.01, dist);
        tx = p.x + dx * inv * clamped;
        tz = p.z + dz * inv * clamped;
      }
    }
    const sx = p.x + p.aimX * 0.65;
    const sz = p.z + p.aimZ * 0.65;
    const vx = (tx - sx) / flightTime;
    const vz = (tz - sz) / flightTime;
    const vy = (0.25 - 1.08 + 0.5 * 19.5 * flightTime * flightTime) / flightTime;
    this.projectiles.push({
      id: this.nextEntityId++,
      kind: 'grenade',
      x: sx,
      y: 1.08,
      z: sz,
      vx,
      vy,
      vz,
      radius: 0.34,
      damage: 58,
      knockback: 27,
      life: 0,
      maxLife: flightTime + 0.05,
      alive: true,
      bouncesLeft: 0,
      piercesLeft: 0,
      procCoeff: 1.0,
      lastHitId: -1,
      targetX: tx,
      targetZ: tz,
    });
  }

  private isPointInToadInhaleZone(toad: EnemyState, x: number, z: number): boolean {
    const dx = x - toad.x;
    const dz = z - toad.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 14.2) return false;
    if (dist < 4.6) return true;
    const dot = (dx / dist) * toad.facingX + (dz / dist) * toad.facingZ;
    return dot >= 0.32;
  }

  private checkGlazeToadSwallowBlast(blastX: number, blastZ: number, isFriendlyBlast: boolean): void {
    if (!isFriendlyBlast) return;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (
        !e.alive ||
        e.kind !== 'boss' ||
        e.bossId !== 'glaze_toad' ||
        e.bossTelegraphKind !== 'inhale' ||
        e.telegraphTimer <= 0
      ) {
        continue;
      }
      if (this.isPointInToadInhaleZone(e, blastX, blastZ)) {
        e.bossTelegraphKind = 'none';
        e.telegraphTimer = 0;
        e.stunTimer = 4.5;
        e.bossStaggerHits = 0;
        const backfireDmg = Math.max(95, Math.round(e.maxHp * 0.14));
        this.bannerText = '双腹陶蟾吞火炸膛 · 翻肚大破防!';
        this.bannerTimer = 3.2;
        this.pendingEvents.push({ type: 'boss_stunned', x: e.x, y: 1.9, z: e.z, reason: 'swallow_fire' });
        this.hitEnemy(e, backfireDmg, -e.facingX, -e.facingZ, 12, true, true);
      }
    }
  }

  private detonateShockwave(
    cx: number,
    cz: number,
    radius: number,
    damage: number,
    knockback: number,
    canHurtPlayer = false,
  ): void {
    this.pendingEvents.push({ type: 'grenade_explode', x: cx, z: cz, radius });

    if (getArchipelagoSDF(this.map, cx, cz, this.unlockedStage) > 0.6) {
      this.craters.push({
        id: this.nextEntityId++,
        x: cx,
        z: cz,
        radius: radius * 0.44,
        age: 0,
      });
      if (this.craters.length > this.maxCraters) this.craters.shift();
    }

    if (canHurtPlayer && this.player.invulnTimer <= 0) {
      const pd = Math.hypot(this.player.x - cx, this.player.z - cz);
      if (pd <= radius) {
        this.damagePlayer(Math.round(24 * this.diffMult().dmg));
      }
    }

    // Check Glaze Toad swallow-blast counterplay on friendly explosions / braziers!
    this.checkGlazeToadSwallowBlast(cx, cz, !canHurtPlayer);

    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i]!;
      if (!prop.alive) continue;
      const dx = prop.x - cx;
      const dz = prop.z - cz;
      const dist = Math.hypot(dx, dz);
      if (dist <= radius + prop.radius) {
        const nx = dist > 0.01 ? dx / dist : 1;
        const nz = dist > 0.01 ? dz / dist : 0;
        this.damageProp(prop, damage * 1.9, nx, nz, 1.7);
      }
    }

    if (!canHurtPlayer) {
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i]!;
        if (!e.alive || e.falling || e.spawnTimer > 0) continue;
        const dx = e.x - cx;
        const dz = e.z - cz;
        const dist = Math.hypot(dx, dz);
        if (dist <= radius + e.radius) {
          const nx = dist > 0.01 ? dx / dist : 1;
          const nz = dist > 0.01 ? dz / dist : 0;
          const falloff = 1 - Math.min(0.4, dist / (radius * 1.4));
          this.hitEnemy(e, damage * falloff, nx, nz, knockback * falloff, true, true);
        }
      }
    }

    this.hitstopTimer = Math.max(this.hitstopTimer, 0.044);
  }

  private updateBlackHoles(dt: number): void {
    const bhLvl = this.getUpgradeLevel('black_hole_grenade');
    for (let i = this.blackHoles.length - 1; i >= 0; i--) {
      const bh = this.blackHoles[i]!;
      bh.life += dt;

      for (let j = 0; j < this.enemies.length; j++) {
        const e = this.enemies[j]!;
        if (!e.alive || e.falling) continue;
        const dx = bh.x - e.x;
        const dz = bh.z - e.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.25 && dist < bh.radius) {
          const pull = (1 - dist / bh.radius) * (e.kind === 'boss' ? 9 : 34);
          e.vx += ((dx / dist) * pull - (dz / dist) * pull * 0.42) * dt;
          e.vz += ((dz / dist) * pull + (dx / dist) * pull * 0.42) * dt;
          if (e.kind !== 'boss') e.microStunTimer = Math.max(e.microStunTimer, 0.14);
        }
      }

      if (bh.life >= bh.maxLife) {
        const { nx, nz } = getArchipelagoInwardNormal(this.map, bh.x, bh.z, this.unlockedStage);
        const outX = -nx;
        const outZ = -nz;
        const hasKilnNova = this.hasSynergy('syn_kiln_nova');
        const collapseDmg = hasKilnNova ? 88 : bhLvl >= 2 ? 64 : 42;
        const collapseKnock = hasKilnNova ? 36 : bhLvl >= 2 ? 34 : 27;
        const pulledSpots: Array<{ x: number; z: number }> = [];

        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j]!;
          if (!e.alive || e.falling) continue;
          const dist = Math.hypot(e.x - bh.x, e.z - bh.z);
          if (dist < (hasKilnNova ? 6.2 : bh.radius * 0.92)) {
            if (hasKilnNova && pulledSpots.length < 6) {
              pulledSpots.push({ x: e.x, z: e.z });
            }
            this.hitEnemy(e, collapseDmg, outX, outZ, collapseKnock, true, true);
          }
        }
        this.detonateShockwave(bh.x, bh.z, hasKilnNova ? 6.2 : bhLvl >= 2 ? 5.2 : 4.2, hasKilnNova ? 56 : 24, hasKilnNova ? 28 : 16);

        if (hasKilnNova) {
          for (let s = 0; s < pulledSpots.length; s++) {
            const sp = pulledSpots[s]!;
            this.detonateShockwave(sp.x, sp.z, 3.6, 36, 22);
          }
          for (let pIdx = 0; pIdx < this.props.length; pIdx++) {
            const prop = this.props[pIdx]!;
            if (!prop.alive || prop.kind !== 'brazier') continue;
            const pd = Math.hypot(prop.x - bh.x, prop.z - bh.z);
            if (pd <= 8.5 + prop.radius) {
              const inv = pd > 0.01 ? 1 / pd : 1;
              this.damageProp(prop, 999, (prop.x - bh.x) * inv, (prop.z - bh.z) * inv, 2.0);
            }
          }
        }
        this.blackHoles.splice(i, 1);
      }
    }
  }

  private updateWeaponZonesAndTethers(dt: number): void {
    const p = this.player;
    const tTier = p.weaponOverclockTiers.tether;
    const pullStrength = tTier >= 3 ? 28 : tTier === 2 ? 23 : 18.5;

    // 1. Update active magnetic TetherLinks (3.2s duration, 0.45s shock pulse + anchor/tangential pull)
    const propAnchors: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < this.tetherLinks.length; i++) {
      const link = this.tetherLinks[i]!;
      if (link.anchorKind === 'prop') {
        const ap = this.props.find((pr) => pr.alive && pr.id === link.anchorId);
        if (ap) propAnchors.push({ x: ap.x, z: ap.z });
      }
    }

    for (let i = this.tetherLinks.length - 1; i >= 0; i--) {
      const link = this.tetherLinks[i]!;
      link.life += dt;
      if (link.life >= link.maxLife) {
        this.tetherLinks.splice(i, 1);
        continue;
      }

      let anchorEnemy: EnemyState | null = null;
      if (link.anchorKind === 'enemy') {
        anchorEnemy = this.enemies.find((e) => e.alive && !e.falling && e.id === link.anchorId) ?? null;
        if (!anchorEnemy) {
          this.tetherLinks.splice(i, 1);
          continue;
        }
        link.anchorX = anchorEnemy.x;
        link.anchorZ = anchorEnemy.z;
      } else {
        const ap = this.props.find((pr) => pr.alive && pr.id === link.anchorId);
        if (!ap) {
          this.tetherLinks.splice(i, 1);
          continue;
        }
        link.anchorX = ap.x;
        link.anchorZ = ap.z;
      }

      if (link.anchorKind === 'prop') {
        // Pull nearby enemies toward the anchored pillar / brazier / vault_seal!
        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j]!;
          if (!e.alive || e.falling || e.spawnTimer > 0) continue;
          const dx = link.anchorX - e.x;
          const dz = link.anchorZ - e.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.35 && d <= 7.2) {
            const f = pullStrength * (e.kind === 'boss' ? 0.2 : 1.0) * (1 - d / 8.5);
            e.vx += (dx / d) * f * dt;
            e.vz += (dz / d) * f * dt;
          }
        }
      } else if (anchorEnemy) {
        const mass = anchorEnemy.kind === 'boss' ? 0.16 : anchorEnemy.isElite ? 0.72 : 1.0;
        const pSpd = Math.hypot(p.vx, p.vz);
        if (pSpd > 0.35) {
          anchorEnemy.vx += p.vx * 1.18 * mass * dt * 6.5;
          anchorEnemy.vz += p.vz * 1.18 * mass * dt * 6.5;
        }
        const toPx = p.x - anchorEnemy.x;
        const toPz = p.z - anchorEnemy.z;
        const distP = Math.hypot(toPx, toPz) || 1;
        if (distP > 9.5) {
          anchorEnemy.vx += (toPx / distP) * pullStrength * mass * dt;
          anchorEnemy.vz += (toPz / distP) * pullStrength * mass * dt;
        }
        // Lateral cliff-swing assist + pull toward any co-active prop anchor!
        if (propAnchors.length > 0) {
          const pa = propAnchors[0]!;
          const pdx = pa.x - anchorEnemy.x;
          const pdz = pa.z - anchorEnemy.z;
          const pd = Math.hypot(pdx, pdz) || 1;
          if (pd > 0.4 && pd < 11.5) {
            anchorEnemy.vx += (pdx / pd) * pullStrength * 0.95 * mass * dt;
            anchorEnemy.vz += (pdz / pd) * pullStrength * 0.95 * mass * dt;
          }
        } else {
          const { nx, nz } = getArchipelagoInwardNormal(this.map, anchorEnemy.x, anchorEnemy.z, this.unlockedStage);
          anchorEnemy.vx += -nx * pullStrength * 0.38 * mass * dt;
          anchorEnemy.vz += -nz * pullStrength * 0.38 * mass * dt;
        }
      }

      link.tickTimer -= dt;
      if (link.tickTimer <= 0) {
        link.tickTimer += 0.45;
        this.pendingEvents.push({
          type: 'lightning_arc',
          x1: p.x,
          y1: 0.88,
          z1: p.z,
          x2: link.anchorX,
          y2: 0.88,
          z2: link.anchorZ,
        });
        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j]!;
          if (!e.alive || e.falling || e.spawnTimer > 0) continue;
          const isAnchor = link.anchorKind === 'enemy' && e.id === link.anchorId;
          const d = Math.hypot(e.x - link.anchorX, e.z - link.anchorZ);
          if (isAnchor || d <= (link.anchorKind === 'prop' ? 3.2 : 2.3) + e.radius) {
            const { nx, nz } = getArchipelagoInwardNormal(this.map, e.x, e.z, this.unlockedStage);
            this.hitEnemy(e, link.shockDamage, -nx, -nz, 3.8, false, isAnchor);
          }
        }
      }
    }

    // 2. Tether Epic: Dual-anchor electrified tripwire arc within 10m!
    if (this.hasPermanentWeaponTrait('tether', 'epic') && this.tetherLinks.length >= 2) {
      this.tripwireTickTimer -= dt;
      const doShock = this.tripwireTickTimer <= 0;
      if (doShock) {
        this.tripwireTickTimer = 0.35;
      }
      const tripwireDmg = Math.max(10, Math.round(18 * p.damageMult * p.weaponPowerMults.tether));

      for (let a = 0; a < this.tetherLinks.length; a++) {
        for (let b = a + 1; b < this.tetherLinks.length; b++) {
          const la = this.tetherLinks[a]!;
          const lb = this.tetherLinks[b]!;
          const segDx = lb.anchorX - la.anchorX;
          const segDz = lb.anchorZ - la.anchorZ;
          const segLen = Math.hypot(segDx, segDz);
          if (segLen < 0.25 || segLen > 10.0) continue;
          if (doShock) {
            this.pendingEvents.push({
              type: 'lightning_arc',
              x1: la.anchorX,
              y1: 0.78,
              z1: la.anchorZ,
              x2: lb.anchorX,
              y2: 0.78,
              z2: lb.anchorZ,
            });
          }
          const lenSq = segLen * segLen;
          for (let j = 0; j < this.enemies.length; j++) {
            const e = this.enemies[j]!;
            if (!e.alive || e.falling || e.spawnTimer > 0) continue;
            const t = Math.max(0, Math.min(1, ((e.x - la.anchorX) * segDx + (e.z - la.anchorZ) * segDz) / lenSq));
            const cx = la.anchorX + segDx * t;
            const cz = la.anchorZ + segDz * t;
            const dist = Math.hypot(e.x - cx, e.z - cz);
            if (dist <= 0.9 + e.radius) {
              e.vx *= Math.pow(0.14, dt);
              e.vz *= Math.pow(0.14, dt);
              if (e.kind !== 'boss') {
                e.microStunTimer = Math.max(e.microStunTimer, 0.24);
              }
              if (doShock) {
                const { nx, nz } = getArchipelagoInwardNormal(this.map, e.x, e.z, this.unlockedStage);
                this.hitEnemy(e, tripwireDmg, -nx, -nz, 4.2, false, true);
              }
            }
          }
        }
      }
    } else {
      this.tripwireTickTimer = 0;
    }

    // 3. Railgun Legendary: 2.2s Electrified RailArcZone ground segments
    for (let i = this.railArcZones.length - 1; i >= 0; i--) {
      const rz = this.railArcZones[i]!;
      rz.life += dt;
      if (rz.life >= rz.maxLife) {
        this.railArcZones.splice(i, 1);
        continue;
      }
      rz.tickTimer -= dt;
      if (rz.tickTimer <= 0) {
        rz.tickTimer += 0.35;
        const sdx = rz.x2 - rz.x1;
        const sdz = rz.z2 - rz.z1;
        const lenSq = sdx * sdx + sdz * sdz;
        if (lenSq > 0.01) {
          for (let j = 0; j < this.enemies.length; j++) {
            const e = this.enemies[j]!;
            if (!e.alive || e.falling || e.spawnTimer > 0) continue;
            const t = Math.max(0, Math.min(1, ((e.x - rz.x1) * sdx + (e.z - rz.z1) * sdz) / lenSq));
            const px = rz.x1 + sdx * t;
            const pz = rz.z1 + sdz * t;
            if (Math.hypot(e.x - px, e.z - pz) <= 0.95 + e.radius) {
              if (e.kind !== 'boss') e.microStunTimer = Math.max(e.microStunTimer, 0.18);
              this.hitEnemy(e, rz.damage, 0, 1, 3.0, false, true);
              this.pendingEvents.push({
                type: 'lightning_arc',
                x1: px,
                y1: 0.25,
                z1: pz,
                x2: e.x,
                y2: e.y + 0.85,
                z2: e.z,
              });
            }
          }
        }
      }
    }

    // 4. Mortar Epic: 2.5s GlazePoolZone (40% slow in enemy movement, 0.4s burn ticks, ignites braziers <= 3.6m)
    for (let i = this.glazePools.length - 1; i >= 0; i--) {
      const gp = this.glazePools[i]!;
      gp.life += dt;
      if (gp.life >= gp.maxLife) {
        this.glazePools.splice(i, 1);
        continue;
      }
      for (let pIdx = 0; pIdx < this.props.length; pIdx++) {
        const prop = this.props[pIdx]!;
        if (!prop.alive || prop.kind !== 'brazier') continue;
        const pd = Math.hypot(prop.x - gp.x, prop.z - gp.z);
        if (pd <= 3.6 + prop.radius) {
          const inv = pd > 0.01 ? 1 / pd : 1;
          this.damageProp(prop, 999, (prop.x - gp.x) * inv, (prop.z - gp.z) * inv, 1.6);
        }
      }
      gp.tickTimer -= dt;
      if (gp.tickTimer <= 0) {
        gp.tickTimer += 0.4;
        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j]!;
          if (!e.alive || e.falling || e.spawnTimer > 0) continue;
          if (Math.hypot(e.x - gp.x, e.z - gp.z) <= gp.radius + e.radius) {
            const { nx, nz } = getArchipelagoInwardNormal(this.map, e.x, e.z, this.unlockedStage);
            this.hitEnemy(e, gp.tickDamage, -nx, -nz, 2.2, false, false);
          }
        }
      }
    }
  }

  private enqueueGlazeFusesFromBrazier(prop: PropEntity): void {
    if (this.map.glazeFuses.length === 0) return;
    for (let i = 0; i < this.map.glazeFuses.length; i++) {
      const link = this.map.glazeFuses[i]!;
      if (link.propIdA !== prop.id && link.propIdB !== prop.id) continue;
      const targetId = link.propIdA === prop.id ? link.propIdB : link.propIdA;
      const target = this.props.find((pr) => pr.id === targetId);
      if (!target || !target.alive) continue;
      const alreadyQueued = this.glazePulses.some((pl) => pl.targetPropId === targetId);
      if (alreadyQueued) continue;

      const fromX = link.propIdA === prop.id ? link.x1 : link.x2;
      const fromZ = link.propIdA === prop.id ? link.z1 : link.z2;
      const toX = link.propIdA === prop.id ? link.x2 : link.x1;
      const toZ = link.propIdA === prop.id ? link.z2 : link.z1;
      this.glazePulses.push({
        id: this.nextEntityId++,
        linkId: link.id,
        stageIndex: link.stageIndex,
        fromX,
        fromZ,
        toX,
        toZ,
        targetPropId: targetId,
        timer: 0,
        duration: 0.5,
      });
      this.pendingEvents.push({ type: 'fuse_ignited', x1: fromX, z1: fromZ, x2: toX, z2: toZ });
    }
  }

  private damageProp(prop: PropEntity, amount: number, dirX: number, dirZ: number, power: number): void {
    if (!prop.alive) return;
    if (prop.kind === 'vault_seal' && prop.sealExpired) return;
    prop.hp -= amount;
    prop.hitFlash = 0.11;
    prop.hitDirX = dirX;
    prop.hitDirZ = dirZ;

    const ratio = prop.hp / prop.maxHp;
    prop.damageStage = ratio <= 0.34 ? 2 : ratio <= 0.67 ? 1 : 0;

    if (prop.hp <= 0) {
      prop.alive = false;
      prop.respawnTimer = prop.kind === 'vault_seal' ? undefined : 11.0;
      this.player.propsBroken++;
      this.pendingEvents.push({
        type: 'prop_shattered',
        propId: prop.id,
        kind: prop.kind,
        x: prop.x,
        z: prop.z,
        dirX,
        dirZ,
        power,
      });

      if (prop.kind === 'vault_seal') {
        const parentZone = prop.zoneId !== undefined ? this.map.zones[prop.zoneId] : undefined;
        if (parentZone && parentZone.sideVaultState === 'countdown' && parentZone.sideBridgeId !== undefined) {
          parentZone.sideVaultState = 'unlocked';
          const sideBridge = this.map.bridges.find((b) => b.id === parentZone.sideBridgeId);
          const sideZone = this.map.zones.find((z) => z.parentZoneId === parentZone.zoneId);
          if (sideBridge) {
            sideBridge.unlocked = true;
          }
          if (sideZone) {
            sideZone.sideVaultState = 'unlocked';
          }
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
          this.bannerText = '秘宝锁柱击破！侧翼短石桥升起 · 登台开启传世秘宝金箱';
          this.bannerTimer = 3.6;
          this.pendingEvents.push({
            type: 'side_vault_unlocked',
            bridgeId: sideBridge ? sideBridge.id : parentZone.sideBridgeId,
            zoneId: sideZone ? sideZone.zoneId : parentZone.zoneId,
            x: sideBridge ? sideBridge.x1 : prop.x,
            z: sideBridge ? sideBridge.z1 : prop.z,
          });
        }
      }

      if (prop.kind === 'pillar' || prop.kind === 'parapet') {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.022);
      }
      if (prop.kind === 'brazier') {
        this.enqueueGlazeFusesFromBrazier(prop);
        const chainBonus = this.getUpgradeLevel('explosive_chain') >= 2 ? 1.35 : 1.0;
        this.detonateShockwave(prop.x, prop.z, 4.7 * chainBonus, 74, 28);
      }
      if (prop.kind === 'jar') {
        const hpRatio = this.player.hp / Math.max(1, this.player.maxHp);
        const healChance = hpRatio < 0.65 ? 0.55 : hpRatio < 0.9 ? 0.34 : 0.14;
        if (this.rng.next() < healChance) {
          this.spawnPickup('heal', prop.x, prop.z, 14);
        } else {
          this.spawnPickup('stardust', prop.x, prop.z, 8);
        }
      }

      const quakeLvl = this.getUpgradeLevel('wall_quake');
      if (quakeLvl > 0) {
        this.triggerWallQuake(prop.x, prop.z, quakeLvl);
      }
    } else {
      this.pendingEvents.push({
        type: 'prop_hit',
        propId: prop.id,
        kind: prop.kind,
        x: prop.x,
        z: prop.z,
        dirX,
        dirZ,
        stage: prop.damageStage,
      });
    }
  }

  private triggerWallQuake(cx: number, cz: number, level: number): void {
    const r = level >= 2 ? 4.2 : 3.4;
    this.pendingEvents.push({ type: 'grenade_explode', x: cx, z: cz, radius: r * 0.72 });
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (!e.alive || e.falling || e.spawnTimer > 0) continue;
      const dx = e.x - cx;
      const dz = e.z - cz;
      const d = Math.hypot(dx, dz);
      if (d <= r + e.radius) {
        const nx = d > 0.01 ? dx / d : 1;
        const nz = d > 0.01 ? dz / d : 0;
        this.hitEnemy(e, level >= 2 ? 28 : 18, nx, nz, 15, true, true);
        if (level >= 2 && this.hasUpgrade('chain_lightning')) {
          this.triggerChainLightning(e, 14, 1.0);
        }
      }
    }
  }

  private computeBossDamageMult(
    e: EnemyState,
    dirX: number,
    dirZ: number,
    heavy: boolean,
  ): { mult: number; weakspotCrit: boolean } {
    const bId = e.bossId ?? 'bronze_colossus';
    if (e.stunTimer > 0) {
      const stunMult = bId === 'glaze_toad' || bId === 'celestial_kiln_lord' ? 1.85 : 1.7;
      return { mult: stunMult, weakspotCrit: true };
    }
    if (bId === 'bronze_colossus') {
      const dot = dirX * e.facingX + dirZ * e.facingZ;
      if (dot > 0.15) {
        // Backstab straight into dorsal crimson-gold kiln core!
        return { mult: 1.65, weakspotCrit: true };
      }
      if (e.bossShieldIntact && dot < -0.2) {
        return { mult: 0.58, weakspotCrit: false };
      }
      return { mult: 1.0, weakspotCrit: false };
    }
    if (bId === 'gale_manta') {
      // Shred wingtip ballast stability on every hit (2.2x faster when hit inside an active crosswind!)
      let inCrosswind = false;
      for (let i = 0; i < this.map.windLanes.length; i++) {
        const wl = this.map.windLanes[i]!;
        if (wl.stageIndex === 4 && this.getWindLaneState(wl).phase === 'active' && this.isInsideWindLane(wl, e.x, e.z)) {
          inCrosswind = true;
          break;
        }
      }
      const shred = (heavy ? 36 : 14) * (inCrosswind ? 2.2 : 1.0);
      e.bossBallastHp = Math.max(0, (e.bossBallastHp ?? 100) - shred);
      if (e.bossBallastHp <= 0 && e.bossAirborne) {
        e.bossAirborne = false;
        e.y = 0;
        e.stunTimer = 4.2;
        e.telegraphTimer = 0;
        e.bossTelegraphKind = 'none';
        this.bannerText = '压舱晶核击破 · 悬帆星鳐坠地露腹!';
        this.bannerTimer = 3.0;
        this.pendingEvents.push({ type: 'boss_stunned', x: e.x, y: 1.4, z: e.z, reason: 'ballast_broken' });
        return { mult: 1.75, weakspotCrit: true };
      }
      return { mult: 0.88, weakspotCrit: inCrosswind };
    }
    if (bId === 'mirror_crane') {
      if ((e.bossMirrorLocks ?? 0) > 0) {
        if (heavy) {
          e.bossStaggerHits++;
          if (e.bossStaggerHits >= 3) {
            e.bossStaggerHits = 0;
            this.shatterMirrorCraneLocks(e, 1);
          }
        }
        return { mult: 0.52, weakspotCrit: false };
      }
      return { mult: 1.35, weakspotCrit: true };
    }
    if (bId === 'celestial_kiln_lord') {
      if ((e.bossBeamTiltedTimer ?? 0) > 0) {
        return { mult: 1.75, weakspotCrit: true };
      }
      return { mult: e.bossPhase2Triggered ? 0.85 : 0.58, weakspotCrit: false };
    }
    return { mult: 1.0, weakspotCrit: false };
  }

  private shatterMirrorCraneLocks(e: EnemyState, count: number): void {
    const prev = e.bossMirrorLocks ?? 0;
    if (prev <= 0) return;
    e.bossMirrorLocks = Math.max(0, prev - count);
    if (e.bossMirrorLocks === 0) {
      e.stunTimer = 4.2;
      e.telegraphTimer = 0;
      e.bossTelegraphKind = 'none';
      this.bannerText = '镜翼护盾锁尽碎 · 折镜圣鹤落地破防!';
      this.bannerTimer = 3.0;
      this.pendingEvents.push({ type: 'boss_stunned', x: e.x, y: 2.1, z: e.z, reason: 'mirror_unlocked' });
    } else {
      this.bannerText = `镜翼锁击碎！剩余 ×${e.bossMirrorLocks}`;
      this.bannerTimer = 2.0;
    }
  }

  private applyBossSiegeCounter(e: EnemyState, isSiege: boolean, mirrorBoosted: boolean): void {
    const bId = e.bossId ?? 'bronze_colossus';
    if (bId === 'mirror_crane' && (isSiege || mirrorBoosted)) {
      this.shatterMirrorCraneLocks(e, isSiege && mirrorBoosted ? 2 : 1);
      return;
    }
    if (!isSiege) return;

    if (bId === 'bronze_colossus') {
      if (e.bossShieldIntact) {
        e.bossShieldIntact = false;
        e.stunTimer = 3.8;
        e.chargeState = 'idle';
        e.telegraphTimer = 0;
        e.bossTelegraphKind = 'none';
        this.bannerText = '黄金球震碎前盾 · 赤铜守窑像破防!';
        this.bannerTimer = 3.0;
        this.pendingEvents.push({ type: 'boss_stunned', x: e.x, y: 2.2, z: e.z, reason: 'shield_broken' });
        return;
      }
    } else if (bId === 'gale_manta') {
      e.bossBallastHp = 0;
      e.bossAirborne = false;
      e.y = 0;
      e.stunTimer = 4.2;
      e.telegraphTimer = 0;
      e.bossTelegraphKind = 'none';
      this.bannerText = '弹反落锚 · 悬帆星鳐坠地露腹!';
      this.bannerTimer = 3.0;
      this.pendingEvents.push({ type: 'boss_stunned', x: e.x, y: 1.5, z: e.z, reason: 'parry_anchor' });
      return;
    } else if (bId === 'celestial_kiln_lord') {
      e.bossBeamTiltedTimer = 8.0;
      e.stunTimer = 4.0;
      e.telegraphTimer = 0;
      e.bossTelegraphKind = 'none';
      this.bannerText = '黄金反制硬锁天衡横梁 · 神枢破防!';
      this.bannerTimer = 3.0;
      this.pendingEvents.push({ type: 'boss_stunned', x: e.x, y: 2.3, z: e.z, reason: 'beam_locked' });
      return;
    }

    e.bossStaggerHits++;
    if (e.bossStaggerHits >= 2) {
      e.bossStaggerHits = 0;
      e.stunTimer = 3.6;
      e.telegraphTimer = 0;
      e.bossTelegraphKind = 'none';
      this.bannerText = `${getChapterInfo(this.chapter).bossName} 破防!`;
      this.bannerTimer = 2.8;
      this.pendingEvents.push({ type: 'boss_stunned', x: e.x, y: 2.2, z: e.z });
    } else {
      this.bannerText = '核心震荡 1/2 · 再弹反 1 次破防';
      this.bannerTimer = 2.0;
    }
  }

  private hitEnemy(
    e: EnemyState,
    damage: number,
    dirX: number,
    dirZ: number,
    knockback: number,
    heavy: boolean,
    crit: boolean,
  ): void {
    if (!e.alive || e.falling) return;

    let vulnMult = (e.sparkMarkTimer ?? 0) > 0 ? 1.25 : 1.0;
    let weakCrit = (e.sparkMarkTimer ?? 0) > 0;
    if (e.kind === 'boss') {
      const bm = this.computeBossDamageMult(e, dirX, dirZ, heavy);
      vulnMult *= bm.mult;
      weakCrit = weakCrit || bm.weakspotCrit;
    }
    const finalDmg = Math.max(1, Math.round(damage * vulnMult));
    e.hp -= finalDmg;
    e.hitFlash = heavy ? 0.14 : 0.09;
    e.hitDirX = dirX;
    e.hitDirZ = dirZ;

    const massFactor = e.kind === 'boss' ? 0.08 : e.isElite ? 0.62 : e.kind === 'sentinel' ? 0.76 : 1.0;
    e.vx += dirX * knockback * massFactor;
    e.vz += dirZ * knockback * massFactor;

    if (heavy) {
      if (e.kind !== 'boss') {
        e.vy = Math.max(e.vy, (knockback >= 19 ? 8.0 : 5.0) * massFactor);
        e.stunTimer = Math.max(e.stunTimer, 0.45);
        e.chargeState = 'idle';
        e.sniperLocked = false;
      }
    } else {
      e.microStunTimer = Math.max(e.microStunTimer, 0.06);
      if (knockback >= 8.0 && e.kind !== 'boss') e.vy = Math.max(e.vy, 2.5);
    }

    this.pendingEvents.push({
      type: 'enemy_hit',
      enemyId: e.id,
      x: e.x,
      y: e.y + (e.kind === 'boss' ? 2.2 : 0.9),
      z: e.z,
      dirX,
      dirZ,
      damage: finalDmg,
      heavy,
      crit: crit || weakCrit,
    });

    // Boss Phase 2 at <= 55% HP!
    if (e.kind === 'boss' && !e.bossPhase2Triggered && e.hp > 0 && e.hp <= e.maxHp * 0.55) {
      e.bossPhase2Triggered = true;
      if (e.bossId === 'mirror_crane') {
        e.bossMirrorLocks = Math.max(e.bossMirrorLocks ?? 0, 2);
      }
      this.pendingEvents.push({ type: 'boss_phase2', x: e.x, z: e.z });
      this.bannerText = `${getChapterInfo(this.chapter).bossName} · 二阶段狂暴!`;
      this.bannerTimer = 2.6;
      const z4 = this.map.zones[3]!;
      this.spawnOneEnemy('bomber', z4.cx - 8.5, z4.cz + 4.0, 4, false);
      this.spawnOneEnemy('bomber', z4.cx + 8.5, z4.cz + 4.0, 4, false);
      this.spawnOneEnemy('sniper', z4.cx - 12.0, z4.cz - 8.0, 4, false);
      this.spawnOneEnemy('sniper', z4.cx + 12.0, z4.cz - 8.0, 4, false);
    }

    if (e.hp <= 0) {
      if (e.kind !== 'boss') {
        const projSdf = getArchipelagoSDF(
          this.map,
          e.x + dirX * (knockback * 0.25),
          e.z + dirZ * (knockback * 0.25),
          this.unlockedStage,
        );
        if (projSdf < 0.7 && knockback >= 11.0) {
          e.hp = 1;
          e.vx += dirX * 8.5;
          e.vz += dirZ * 8.5;
          e.vy = Math.max(e.vy, 6.4);
          return;
        }
      }
      e.alive = false;
      this.player.kills++;
      this.registerComboAction(e.isElite ? 22 : e.kind === 'sentinel' ? 16 : 11);
      const rewardMult = this.stardustRewardMult();
      const baseGain = e.kind === 'boss' ? 120 : e.isElite ? 30 : e.kind === 'sentinel' ? 16 : 8;
      const stardustGain = Math.round(baseGain * rewardMult);
      this.player.stardust += stardustGain;

      if (e.kind === 'boss') {
        // Immediately grant Chapter Seal upon Stage 4 Boss kill (preserved even if player enters Red Portal D2 and dies!)
        if (!this.chapterClearedThisRun) {
          this.chapterClearedThisRun = true;
          this.pendingEvents.push({
            type: 'chapter_boss_cleared',
            chapter: this.chapter,
            depthTier: this.depthTier,
          });
        }

        const dropCount = this.depthTier >= 2 ? 4 : 3;
        let droppedSignatureRelic = false;
        for (let b = 0; b < dropCount; b++) {
          let loot: GearItem;
          if (b === dropCount - 1 && !droppedSignatureRelic && this.rng.next() < 0.42) {
            const sigKind = getChapterValuableKind(
              this.chapter,
              this.depthTier >= 2 ? 'depth' : 'boss',
            );
            loot = makeValuableGear(sigKind, 'epic', this.nextDropUid());
          } else {
            loot = rollLootItem(this.rng, 4, 'boss', this.difficulty, {
              uid: this.nextDropUid(),
              trackedWeaponId: this.trackedWeaponId,
              chapter: this.chapter,
              depthTier: this.depthTier,
              isElite: true,
            });
          }
          if (loot.category === 'valuable') {
            droppedSignatureRelic = true;
          }
          this.spawnLootPickup(loot, e.x, e.z);
          this.spawnPickup('stardust', e.x, e.z, Math.round(22 * rewardMult));
        }
      } else {
        this.spawnPickup('stardust', e.x, e.z, Math.max(4, Math.round(stardustGain * 0.42)));
        const baseChance = e.isElite || e.kind === 'sentinel' ? 0.58 : 0.2;
        const lootChance = this.depthTier >= 2 && e.isElite ? Math.min(0.85, baseChance + 0.2) : baseChance;
        if (this.rng.next() < lootChance) {
          const enemyZone = e.zoneId !== undefined ? this.map.zones[e.zoneId] : undefined;
          const loot = rollLootItem(this.rng, e.stageIndex, 'enemy', this.difficulty, {
            uid: this.nextDropUid(),
            trackedWeaponId: this.trackedWeaponId,
            chapter: this.chapter,
            depthTier: this.depthTier,
            isElite: e.isElite,
            routeBias: enemyZone ? this.resolveZoneRouteBias(enemyZone) : null,
          });
          this.spawnLootPickup(loot, e.x, e.z);
        }
        const hpRatio = this.player.hp / Math.max(1, this.player.maxHp);
        if ((e.isElite || e.kind === 'sentinel') && hpRatio < 0.88) {
          this.spawnPickup('heal', e.x, e.z, 16);
        } else if (hpRatio < 0.55 && this.rng.next() < 0.32) {
          this.spawnPickup('heal', e.x, e.z, 12);
        }
      }
      this.pendingEvents.push({
        type: 'enemy_killed',
        enemyId: e.id,
        kind: e.kind,
        x: e.x,
        y: e.y + 0.8,
        z: e.z,
        dirX,
        dirZ,
        stardustGain,
      });

      if (e.kind === 'bomber') {
        this.detonateShockwave(e.x, e.z, 4.4, 70, 26, false);
      }

      const expLvl = this.getUpgradeLevel('explosive_chain');
      if (expLvl > 0 && e.kind !== 'boss') {
        this.detonateShockwave(e.x, e.z, expLvl >= 2 ? 4.2 : 3.2, expLvl >= 2 ? 34 : 24, 18);
      }
    }
  }

  private tryReflectProjectileOffMirrorPanels(proj: ProjectileState, prevX: number, prevZ: number): boolean {
    if (this.map.mirrorPanels.length === 0) return false;
    const dx = proj.x - prevX;
    const dz = proj.z - prevZ;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.001) return false;
    const ux = dx / segLen;
    const uz = dz / segLen;

    for (let i = 0; i < this.map.mirrorPanels.length; i++) {
      const mp = this.map.mirrorPanels[i]!;
      if (mp.stageIndex > this.unlockedStage || mp.id === proj.lastMirrorId) continue;
      if (mp.zoneId !== undefined && this.map.zones[mp.zoneId]?.lockedByChoice) continue;

      const tx = -mp.normalZ;
      const tz = mp.normalX;
      const rx = proj.x - mp.x;
      const rz = proj.z - mp.z;
      const along = rx * tx + rz * tz;
      const across = rx * mp.normalX + rz * mp.normalZ;
      if (Math.abs(along) > mp.halfWidth + proj.radius || Math.abs(across) > mp.thickness + proj.radius) {
        continue;
      }

      const isReflectable =
        proj.kind === 'reflected_siege' ||
        proj.kind === 'player_rail' ||
        proj.bouncesLeft > 0 ||
        (proj.mirrorBouncesLeft ?? 0) > 0;
      const isEnemyShot =
        proj.kind === 'enemy_orb' || proj.kind === 'enemy_sniper';

      if (isEnemyShot) {
        // Mirror panels cleanly block direct ordinary enemy gunfire!
        proj.alive = false;
        return true;
      }
      if (!isReflectable) {
        proj.alive = false;
        return true;
      }

      const dotN = ux * mp.normalX + uz * mp.normalZ;
      let refX = ux - 2 * dotN * mp.normalX;
      let refZ = uz - 2 * dotN * mp.normalZ;
      const isLegendaryRail =
        proj.kind === 'player_rail' && this.hasPermanentWeaponTrait('railgun', 'legendary');

      // Smart Refracted Aim Assist toward Boss (especially Mirror Crane locks) or enemies in reflection hemisphere!
      let bestCos = isLegendaryRail ? 0.05 : 0.72;
      for (let j = 0; j < this.enemies.length; j++) {
        const e = this.enemies[j]!;
        if (!e.alive || e.falling || e.spawnTimer > 0) continue;
        const ex = e.x - mp.x;
        const ez = e.z - mp.z;
        const ed = Math.hypot(ex, ez) || 1;
        if (ed > 28) continue;
        const nx = ex / ed;
        const nz = ez / ed;
        const cos = nx * refX + nz * refZ + (e.kind === 'boss' ? 0.14 : 0);
        if (cos > bestCos) {
          bestCos = cos;
          refX = nx;
          refZ = nz;
        }
      }

      const spd = Math.hypot(proj.vx, proj.vz) || 38;
      proj.x = mp.x + refX * (mp.thickness + proj.radius + 0.2);
      proj.z = mp.z + refZ * (mp.thickness + proj.radius + 0.2);
      proj.vx = refX * spd;
      proj.vz = refZ * spd;
      proj.life = 0;
      proj.damage = Math.round(proj.damage * (isLegendaryRail ? 1.35 : 1.28));
      proj.lastMirrorId = mp.id;
      proj.mirrorBoosted = true;
      proj.mirrorBouncesLeft = isLegendaryRail ? 0 : Math.max(0, (proj.mirrorBouncesLeft ?? 1) - 1);

      const ricLen = this.traceBeamLength(mp.x, mp.z, refX, refZ, 15.0);
      if (proj.kind === 'player_rail' && this.hasPermanentWeaponTrait('railgun', 'epic')) {
        this.igniteBraziersAndPierceLowPropsOnRay(mp.x, mp.z, refX, refZ, ricLen, proj.damage);
      }
      if (isLegendaryRail) {
        this.spawnRailArcZone(mp.x, mp.z, mp.x + refX * ricLen, mp.z + refZ * ricLen, proj.damage);
      }

      this.pendingEvents.push({
        type: 'mirror_reflected',
        x: mp.x,
        z: mp.z,
        dirX: refX,
        dirZ: refZ,
      });
      this.pendingEvents.push({
        type: 'rail_beam',
        x1: mp.x,
        y1: 0.9,
        z1: mp.z,
        x2: mp.x + refX * ricLen,
        y2: 0.9,
        z2: mp.z + refZ * ricLen,
        colorHex: 0xc278ff,
      });
      return true;
    }
    return false;
  }

  private spawnRailArcZone(x1: number, z1: number, x2: number, z2: number, railDamage: number): void {
    this.railArcZones.push({
      id: this.nextEntityId++,
      x1,
      z1,
      x2,
      z2,
      life: 0,
      maxLife: 2.2,
      tickTimer: 0.15,
      damage: Math.max(10, Math.round(railDamage * 0.34)),
    });
    if (this.railArcZones.length > 8) {
      this.railArcZones.shift();
    }
  }

  private createTetherLink(
    anchorKind: 'enemy' | 'prop',
    anchorId: number,
    ax: number,
    az: number,
  ): void {
    const p = this.player;
    const tTier = p.weaponOverclockTiers.tether;
    const maxLinks = tTier >= 2 ? 3 : 2;
    const shockDamage = Math.max(
      8,
      Math.round((tTier >= 3 ? 22 : tTier === 2 ? 17 : 13) * p.damageMult * p.weaponPowerMults.tether),
    );

    const existing = this.tetherLinks.find(
      (lk) => lk.anchorKind === anchorKind && lk.anchorId === anchorId,
    );
    if (existing) {
      existing.life = 0;
      existing.anchorX = ax;
      existing.anchorZ = az;
      existing.shockDamage = shockDamage;
      return;
    }
    while (this.tetherLinks.length >= maxLinks) {
      this.tetherLinks.shift();
    }
    this.tetherLinks.push({
      id: this.nextEntityId++,
      anchorKind,
      anchorId,
      anchorX: ax,
      anchorZ: az,
      life: 0,
      maxLife: 3.2,
      tickTimer: 0.45,
      shockDamage,
    });
  }

  private triggerShotgunCliffBreakerWave(
    volleyId: number,
    originX: number,
    originZ: number,
    dirX: number,
    dirZ: number,
  ): void {
    if (this.shotgunVolleyShockwaves.has(volleyId)) return;
    this.shotgunVolleyShockwaves.add(volleyId);
    if (this.shotgunVolleyShockwaves.size > 16) {
      const first = this.shotgunVolleyShockwaves.values().next().value;
      if (first !== undefined) this.shotgunVolleyShockwaves.delete(first);
    }

    const p = this.player;
    const waveRange = 6.5;
    const waveDmg = Math.max(22, Math.round(42 * p.damageMult * p.weaponPowerMults.shotgun));
    this.pendingEvents.push({
      type: 'grenade_explode',
      x: originX + dirX * 2.6,
      z: originZ + dirZ * 2.6,
      radius: 4.2,
    });

    for (let i = 0; i < this.props.length; i++) {
      const pr = this.props[i]!;
      if (!pr.alive || pr.kind === 'pillar' || pr.kind === 'vault_seal') continue;
      const dx = pr.x - originX;
      const dz = pr.z - originZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.05 && dist <= waveRange + pr.radius) {
        const dot = (dx / dist) * dirX + (dz / dist) * dirZ;
        if (dot >= 0.25) {
          this.damageProp(pr, pr.kind === 'brazier' ? 999 : waveDmg * 1.8, dirX, dirZ, 1.8);
        }
      }
    }

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (!e.alive || e.falling || e.spawnTimer > 0) continue;
      const dx = e.x - originX;
      const dz = e.z - originZ;
      const dist = Math.hypot(dx, dz);
      if (dist <= waveRange + e.radius) {
        const dot = dist > 0.1 ? (dx / dist) * dirX + (dz / dist) * dirZ : 1;
        if (dist < 1.6 || dot >= 0.22) {
          this.hitEnemy(e, waveDmg, dirX, dirZ, 28.0, true, true);
        }
      }
    }
  }

  private registerPrismFanHit(hitEnemy: EnemyState): void {
    if (!this.hasSynergy('syn_prism_fan')) return;

    // Prune stale hits (> 0.28s)
    for (let i = this.prismFanRecentHits.length - 1; i >= 0; i--) {
      if (this.simTime - this.prismFanRecentHits[i]!.time > 0.28) {
        this.prismFanRecentHits.splice(i, 1);
      }
    }

    const sliceDmg = Math.max(12, Math.round(22 * this.player.damageMult));
    let wovenLinks = 0;

    for (let i = 0; i < this.prismFanRecentHits.length && wovenLinks < 3; i++) {
      const prev = this.prismFanRecentHits[i]!;
      if (prev.enemyId === hitEnemy.id) continue;
      const a = Math.min(prev.enemyId, hitEnemy.id);
      const b = Math.max(prev.enemyId, hitEnemy.id);
      const pairKey = `${a}_${b}`;
      const cdUntil = this.prismFanPairCooldowns.get(pairKey) ?? 0;
      if (cdUntil > this.simTime) continue;

      const sdx = hitEnemy.x - prev.x;
      const sdz = hitEnemy.z - prev.z;
      const segLen = Math.hypot(sdx, sdz);
      if (segLen < 0.25 || segLen > 16.5) continue;

      this.prismFanPairCooldowns.set(pairKey, this.simTime + 0.26);
      wovenLinks++;

      this.pendingEvents.push({
        type: 'rail_beam',
        x1: prev.x,
        y1: 0.88,
        z1: prev.z,
        x2: hitEnemy.x,
        y2: 0.88,
        z2: hitEnemy.z,
        colorHex: 0x7efbff,
      });

      const lenSq = segLen * segLen;
      const ux = sdx / segLen;
      const uz = sdz / segLen;
      for (let j = 0; j < this.enemies.length; j++) {
        const cand = this.enemies[j]!;
        if (!cand.alive || cand.falling || cand.spawnTimer > 0) continue;
        const t = Math.max(0, Math.min(1, ((cand.x - prev.x) * sdx + (cand.z - prev.z) * sdz) / lenSq));
        const px = prev.x + sdx * t;
        const pz = prev.z + sdz * t;
        if (Math.hypot(cand.x - px, cand.z - pz) <= 0.85 + cand.radius) {
          this.hitEnemy(cand, sliceDmg, ux, uz, 6.0, false, true);
        }
      }
    }

    const existing = this.prismFanRecentHits.find((entry) => entry.enemyId === hitEnemy.id);
    if (existing) {
      existing.x = hitEnemy.x;
      existing.z = hitEnemy.z;
      existing.time = this.simTime;
    } else {
      this.prismFanRecentHits.push({
        enemyId: hitEnemy.id,
        x: hitEnemy.x,
        z: hitEnemy.z,
        time: this.simTime,
      });
    }
  }

  private updateProjectiles(dt: number): void {
    const p = this.player;
    const railEpic = this.hasPermanentWeaponTrait('railgun', 'epic');
    const railLegendary = this.hasPermanentWeaponTrait('railgun', 'legendary');
    const shotgunEpic = this.hasPermanentWeaponTrait('shotgun', 'epic');
    const shotgunLegendary = this.hasPermanentWeaponTrait('shotgun', 'legendary');

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i]!;
      if (!proj.alive) {
        this.projectiles.splice(i, 1);
        continue;
      }

      proj.life += dt;
      if (proj.kind === 'grenade') {
        proj.vy -= 19.5 * dt;
        proj.x += proj.vx * dt;
        proj.y += proj.vy * dt;
        proj.z += proj.vz * dt;
        if (proj.y <= 0.25 || proj.life >= proj.maxLife) {
          proj.alive = false;
          if (proj.isEnemyMortar) {
            this.detonateShockwave(proj.x, proj.z, 3.8, proj.damage, proj.knockback, true);
          } else {
            const bhLvl = this.getUpgradeLevel('black_hole_grenade');
            if (bhLvl > 0) {
              const bhRadius = bhLvl >= 2 ? 7.6 : 6.2;
              this.blackHoles.push({
                id: this.nextEntityId++,
                x: proj.x,
                z: proj.z,
                radius: bhRadius,
                life: 0,
                maxLife: 1.25,
              });
              this.checkGlazeToadSwallowBlast(proj.x, proj.z, true);
              this.pendingEvents.push({ type: 'black_hole_open', x: proj.x, z: proj.z, radius: bhRadius });
            } else {
              this.detonateShockwave(proj.x, proj.z, 4.5, proj.damage, proj.knockback, false);
            }
          }
        }
        continue;
      }

      // High-parabola siege shell (player_mortar & Legendary cluster mini-shells): flies cleanly over props!
      if (proj.kind === 'player_mortar') {
        proj.vy -= 38.0 * dt;
        proj.x += proj.vx * dt;
        proj.y += proj.vy * dt;
        proj.z += proj.vz * dt;
        if (proj.y <= 0.22 || proj.life >= proj.maxLife) {
          proj.alive = false;
          const bRadius = proj.blastRadius ?? 3.1;
          this.detonateShockwave(proj.x, proj.z, bRadius, proj.damage, proj.knockback, false);

          // Explicitly ignite any brazier inside blast radius
          for (let k = 0; k < this.props.length; k++) {
            const prop = this.props[k]!;
            if (!prop.alive || prop.kind !== 'brazier') continue;
            const pd = Math.hypot(prop.x - proj.x, prop.z - proj.z);
            if (pd <= bRadius + prop.radius) {
              const inv = pd > 0.01 ? 1 / pd : 1;
              this.damageProp(prop, 999, (prop.x - proj.x) * inv, (prop.z - proj.z) * inv, 1.8);
            }
          }

          if (!proj.isClusterMini) {
            // Mortar Epic: Spawn 2.5s GlazePoolZone (40% slow + 0.4s burn ticks + 3.6m brazier ignition)
            if (this.hasPermanentWeaponTrait('mortar', 'epic')) {
              this.glazePools.push({
                id: this.nextEntityId++,
                x: proj.x,
                z: proj.z,
                radius: 3.0,
                life: 0,
                maxLife: 2.5,
                tickTimer: 0.4,
                tickDamage: Math.max(8, Math.round(proj.damage * 0.28)),
              });
              if (this.glazePools.length > 8) this.glazePools.shift();
              for (let k = 0; k < this.props.length; k++) {
                const prop = this.props[k]!;
                if (!prop.alive || prop.kind !== 'brazier') continue;
                const pd = Math.hypot(prop.x - proj.x, prop.z - proj.z);
                if (pd <= 3.6 + prop.radius) {
                  const inv = pd > 0.01 ? 1 / pd : 1;
                  this.damageProp(prop, 999, (prop.x - proj.x) * inv, (prop.z - proj.z) * inv, 1.8);
                }
              }
            }

            // Mortar Legendary: Split into 3 secondary cluster mini-shells (120° spread, ~2.8m hop)
            if (this.hasPermanentWeaponTrait('mortar', 'legendary')) {
              const baseA = Math.atan2(proj.vz, proj.vx);
              for (let c = 0; c < 3; c++) {
                const ca = baseA + (c * Math.PI * 2) / 3;
                const hopDist = 2.8;
                const rawCx = proj.x + Math.cos(ca) * hopDist;
                const rawCz = proj.z + Math.sin(ca) * hopDist;
                const cTarget = this.clampToWalkableGround(rawCx, rawCz, 0.25);
                this.launchPlayerMortarShell(
                  proj.x,
                  proj.z,
                  cTarget.x,
                  cTarget.z,
                  0.38,
                  Math.max(14, Math.round(proj.damage * 0.52)),
                  2.35,
                  21.0,
                  true,
                );
              }
            }
          }
        }
        continue;
      }

      // Moon Chakram (player_chakram): outbound pierce (~11.5m) -> live homing return curve + catch CD refund!
      if (proj.kind === 'player_chakram') {
        const outLimit = proj.chakramOutTime ?? 0.44;
        if (!proj.chakramReturning && !proj.chakramSlapshot && proj.life >= outLimit) {
          proj.chakramReturning = true;
          proj.hitEnemyIds = [];
          proj.lastHitId = -1;
        }
        if (proj.chakramReturning) {
          const toPx = p.x - proj.x;
          const toPz = p.z - proj.z;
          const distP = Math.hypot(toPx, toPz) || 0.001;
          if (distP <= 1.08 && proj.life >= outLimit + 0.05) {
            proj.alive = false;
            p.fireCooldown = Math.max(0, p.fireCooldown - 0.12);
            continue;
          }
          const nx = toPx / distP;
          const nz = toPz / distP;
          const perpSign = proj.chakramCurveSign ?? 1;
          const arcFactor = Math.min(0.32, distP * 0.028);
          const steerX = nx + -nz * perpSign * arcFactor;
          const steerZ = nz + nx * perpSign * arcFactor;
          const sLen = Math.hypot(steerX, steerZ) || 1;
          const retSpeed = 29.0;
          proj.vx += ((steerX / sLen) * retSpeed - proj.vx) * Math.min(1, dt * 14.0);
          proj.vz += ((steerZ / sLen) * retSpeed - proj.vz) * Math.min(1, dt * 14.0);

          // Chakram Epic: Returning chakrams generate a 3.2m vortex field pulling regular enemies inward!
          if (this.hasPermanentWeaponTrait('chakram', 'epic')) {
            for (let j = 0; j < this.enemies.length; j++) {
              const e = this.enemies[j]!;
              if (!e.alive || e.falling || e.spawnTimer > 0 || e.kind === 'boss') continue;
              const vdx = proj.x - e.x;
              const vdz = proj.z - e.z;
              const vd = Math.hypot(vdx, vdz);
              if (vd > 0.25 && vd <= 3.2) {
                const pull = (1 - vd / 3.2) * 54.0;
                e.vx += (vdx / vd) * pull * dt;
                e.vz += (vdz / vd) * pull * dt;
              }
            }
          }
        }
      }

      if (proj.kind === 'player_missile') {
        let best: EnemyState | null = null;
        let bestDist = 28;
        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j]!;
          if (!e.alive || e.falling) continue;
          const d = Math.hypot(e.x - proj.x, e.z - proj.z);
          if (d < bestDist) {
            bestDist = d;
            best = e;
          }
        }
        if (best) {
          const tx = (best.x - proj.x) / Math.max(0.01, bestDist);
          const tz = (best.z - proj.z) / Math.max(0.01, bestDist);
          proj.vx += (tx * 25 - proj.vx) * Math.min(1, dt * 9.0);
          proj.vz += (tz * 25 - proj.vz) * Math.min(1, dt * 9.0);
        }
      }

      const prevX = proj.x;
      const prevZ = proj.z;
      proj.x += proj.vx * dt;
      proj.z += proj.vz * dt;
      if (proj.life >= proj.maxLife) {
        proj.alive = false;
        continue;
      }

      // Chapter 4 Mirror Panel collision & specular bank-shot reflection!
      if (
        proj.kind !== 'player_missile' &&
        proj.kind !== 'player_chakram' &&
        this.tryReflectProjectileOffMirrorPanels(proj, prevX, prevZ)
      ) {
        if (!proj.alive) continue;
      }

      const speed = Math.hypot(proj.vx, proj.vz) || 1;
      const dirX = proj.vx / speed;
      const dirZ = proj.vz / speed;

      if (proj.kind !== 'player_missile') {
        let hitProp = false;
        for (let j = 0; j < this.props.length; j++) {
          const prop = this.props[j]!;
          if (!prop.alive) continue;
          const dx = proj.x - prop.x;
          const dz = proj.z - prop.z;
          const r = proj.radius + prop.radius;
          if (dx * dx + dz * dz <= r * r) {
            // Tether harpoon anchors cleanly onto stone pillar / brazier / vault_seal!
            if (
              proj.kind === 'player_tether' &&
              (prop.kind === 'pillar' || prop.kind === 'brazier' || prop.kind === 'vault_seal')
            ) {
              const tapDmg =
                prop.kind === 'brazier' ? Math.max(0, Math.min(6, prop.hp - 4)) : proj.damage * 0.8;
              if (tapDmg > 0) {
                this.damageProp(prop, tapDmg, dirX, dirZ, 0.7);
              }
              if (prop.alive) {
                this.createTetherLink('prop', prop.id, prop.x, prop.z);
              }
              proj.alive = false;
              hitProp = true;
              break;
            }

            // Chakram slices through jars/parapets/braziers; hitting a pillar flips outbound -> returning!
            if (proj.kind === 'player_chakram') {
              if (prop.kind === 'pillar') {
                if (!proj.chakramReturning && !proj.chakramSlapshot) {
                  proj.chakramReturning = true;
                  proj.hitEnemyIds = [];
                  proj.lastHitId = -1;
                } else if (proj.chakramSlapshot) {
                  const pDist = Math.hypot(dx, dz) || 1;
                  const pnx = dx / pDist;
                  const pnz = dz / pDist;
                  const dotP = dirX * pnx + dirZ * pnz;
                  proj.vx = (dirX - 2 * dotP * pnx) * speed;
                  proj.vz = (dirZ - 2 * dotP * pnz) * speed;
                }
              } else {
                this.damageProp(prop, proj.damage * 1.15, dirX, dirZ, 1.0);
              }
              continue;
            }

            // Astral Spear pierces low obstacles cleanly
            if (proj.kind === 'player_astral_spear' && prop.kind !== 'pillar') {
              this.damageProp(prop, proj.damage * 1.8, dirX, dirZ, 1.5);
              continue;
            }

            // Railgun Epic: Beam pierces through low obstacles (jar, parapet) AND auto-ignites braziers!
            if (
              proj.kind === 'player_rail' &&
              railEpic &&
              (prop.kind === 'jar' || prop.kind === 'parapet' || prop.kind === 'brazier')
            ) {
              this.damageProp(
                prop,
                prop.kind === 'brazier' ? 999 : proj.damage * 2.0,
                dirX,
                dirZ,
                1.6,
              );
              continue;
            }

            const wasPropAlive = prop.alive;
            const siegeMult =
              proj.kind === 'reflected_siege'
                ? 3.5
                : proj.kind === 'player_rail' || proj.kind === 'player_overcharge'
                  ? 1.7
                  : 1.0;
            this.damageProp(
              prop,
              proj.damage * siegeMult,
              dirX,
              dirZ,
              proj.kind === 'reflected_siege' ? 1.8 : 0.9,
            );

            // Shotgun Legendary: Shattering jar / parapet / brazier unleashes a 6.5m forward cliff-breaker shockwave!
            if (
              shotgunLegendary &&
              proj.shotgunVolleyId !== undefined &&
              wasPropAlive &&
              !prop.alive &&
              (prop.kind === 'jar' || prop.kind === 'parapet' || prop.kind === 'brazier')
            ) {
              this.triggerShotgunCliffBreakerWave(proj.shotgunVolleyId, prop.x, prop.z, dirX, dirZ);
            }

            if (proj.kind === 'player_overcharge' && this.hasUpgrade('explosive_chain')) {
              const expLvl = this.getUpgradeLevel('explosive_chain');
              this.detonateShockwave(proj.x, proj.z, expLvl >= 2 ? 3.8 : 3.0, 22, 16);
            }

            // Railgun Legendary: Hitting a stone pillar triggers 1 high-damage 1.35x ricochet beam + 2.2s RailArcZone!
            if (
              proj.kind === 'player_rail' &&
              railLegendary &&
              prop.kind === 'pillar' &&
              (proj.mirrorBouncesLeft ?? 0) > 0 &&
              prop.id !== proj.lastMirrorId
            ) {
              const pDist = Math.hypot(dx, dz) || 1;
              let pnx = dx / pDist;
              let pnz = dz / pDist;
              if (dirX * pnx + dirZ * pnz > 0) {
                pnx = -pnx;
                pnz = -pnz;
              }
              const dotP = dirX * pnx + dirZ * pnz;
              let refX = dirX - 2 * dotP * pnx;
              let refZ = dirZ - 2 * dotP * pnz;
              let bestCos = 0.0;
              for (let m = 0; m < this.enemies.length; m++) {
                const cand = this.enemies[m]!;
                if (!cand.alive || cand.falling || cand.spawnTimer > 0) continue;
                const ex = cand.x - prop.x;
                const ez = cand.z - prop.z;
                const ed = Math.hypot(ex, ez) || 1;
                if (ed > 22) continue;
                const cnx = ex / ed;
                const cnz = ez / ed;
                const cos = cnx * refX + cnz * refZ + (cand.kind === 'boss' ? 0.12 : 0);
                if (cos > bestCos) {
                  bestCos = cos;
                  refX = cnx;
                  refZ = cnz;
                }
              }
              proj.x = prop.x + refX * (prop.radius + proj.radius + 0.18);
              proj.z = prop.z + refZ * (prop.radius + proj.radius + 0.18);
              proj.vx = refX * speed;
              proj.vz = refZ * speed;
              proj.life = 0;
              proj.damage = Math.round(proj.damage * 1.35);
              proj.lastMirrorId = prop.id;
              proj.mirrorBoosted = true;
              proj.mirrorBouncesLeft = 0;

              const ricLen = this.traceBeamLength(proj.x, proj.z, refX, refZ, 15.0);
              if (railEpic) {
                this.igniteBraziersAndPierceLowPropsOnRay(proj.x, proj.z, refX, refZ, ricLen, proj.damage);
              }
              this.spawnRailArcZone(proj.x, proj.z, proj.x + refX * ricLen, proj.z + refZ * ricLen, proj.damage);
              this.pendingEvents.push({
                type: 'rail_beam',
                x1: proj.x,
                y1: 0.86,
                z1: proj.z,
                x2: proj.x + refX * ricLen,
                y2: 0.86,
                z2: proj.z + refZ * ricLen,
                colorHex: 0xc278ff,
              });
              hitProp = true;
              break;
            }

            if (
              (proj.kind === 'player_spark' || proj.kind === 'player_overcharge' || proj.kind === 'player_rail') &&
              prop.kind === 'pillar' &&
              proj.bouncesLeft > 0 &&
              this.tryRicochetToEnemy(proj, -1)
            ) {
              hitProp = true;
              break;
            }
            if (proj.kind !== 'reflected_siege' || prop.alive) {
              proj.alive = false;
              hitProp = true;
              break;
            }
          }
        }
        if (hitProp) continue;
      }

      const isPlayerProj =
        proj.kind === 'player_spark' ||
        proj.kind === 'player_overcharge' ||
        proj.kind === 'player_rail' ||
        proj.kind === 'player_chakram' ||
        proj.kind === 'player_tether' ||
        proj.kind === 'player_astral_spear' ||
        proj.kind === 'player_missile' ||
        proj.kind === 'reflected_siege';

      if (isPlayerProj) {
        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j]!;
          if (!e.alive || e.falling || e.spawnTimer > 0 || e.id === proj.lastHitId) continue;
          if (proj.hitEnemyIds && proj.hitEnemyIds.indexOf(e.id) >= 0) continue;

          const dx = proj.x - e.x;
          const dz = proj.z - e.z;
          const r = proj.radius + e.radius;
          if (dx * dx + dz * dz <= r * r) {
            const isSiege = proj.kind === 'reflected_siege' || proj.kind === 'player_astral_spear';
            const isOver =
              proj.kind === 'player_overcharge' ||
              proj.kind === 'player_rail' ||
              Boolean(proj.chakramSlapshot);

            if (e.kind === 'boss' && (isSiege || proj.mirrorBoosted)) {
              this.applyBossSiegeCounter(e, isSiege, Boolean(proj.mirrorBoosted));
            }

            this.hitEnemy(
              e,
              proj.damage,
              dirX,
              dirZ,
              proj.knockback,
              isSiege || proj.kind === 'player_rail' || Boolean(proj.chakramSlapshot),
              isSiege || isOver || Boolean(proj.mirrorBoosted),
            );

            // Pistol Epic: Every 4th overcharge shot applies 3.5s sparkMarkTimer (+25% dmg taken & -35% move speed)!
            if (proj.appliesSparkMark && e.alive) {
              e.sparkMarkTimer = 3.5;
            }

            // Shotgun Epic & Legendary pellet counter
            if (proj.shotgunVolleyId !== undefined) {
              const vMap = this.shotgunVolleyHits.get(proj.shotgunVolleyId);
              if (vMap) {
                const countOnEnemy = (vMap.get(e.id) ?? 0) + 1;
                vMap.set(e.id, countOnEnemy);
                // Shotgun Epic: >= 3 pellets on an enemy turns it into a heavy bowling ram!
                if (shotgunEpic && countOnEnemy === 3 && e.alive && e.kind !== 'boss') {
                  e.ramTimer = 0.45;
                  e.ramHitIds = [];
                  e.vx += dirX * 14.5;
                  e.vz += dirZ * 14.5;
                }
                // Shotgun Legendary: Close-range (<= 5.2m) >= 4-pellet hit unleashes 6.5m forward cliff-breaker shockwave!
                if (shotgunLegendary && countOnEnemy >= 4) {
                  const ox = proj.spawnOriginX ?? p.x;
                  const oz = proj.spawnOriginZ ?? p.z;
                  if (Math.hypot(e.x - ox, e.z - oz) <= 5.2 + e.radius) {
                    this.triggerShotgunCliffBreakerWave(proj.shotgunVolleyId, ox, oz, dirX, dirZ);
                  }
                }
              }
            }

            // Tether: Anchors onto hit enemy creating an active TetherLink!
            if (proj.kind === 'player_tether' && e.alive && !e.falling) {
              this.createTetherLink('enemy', e.id, e.x, e.z);
            }

            // Synergy: syn_prism_fan weaves intersecting refracted prism laser beams between multi-struck targets!
            this.registerPrismFanHit(e);

            const isEvolvedRail = proj.kind === 'player_rail' && this.player.weaponOverclockTiers.railgun >= 2;
            if ((this.hasUpgrade('chain_lightning') && proj.kind !== 'player_missile') || isEvolvedRail) {
              const cardDmg = this.hasUpgrade('chain_lightning')
                ? this.getUpgradeLevel('chain_lightning') >= 2
                  ? 18
                  : 13
                : 0;
              const arcDmg = isEvolvedRail ? Math.max(14, cardDmg + 6) : cardDmg;
              this.triggerChainLightning(e, arcDmg, isEvolvedRail ? 1.0 : proj.procCoeff);
            }
            if (isOver) {
              this.hitstopTimer = Math.max(this.hitstopTimer, 0.015);
              if (this.hasUpgrade('explosive_chain')) {
                const expLvl = this.getUpgradeLevel('explosive_chain');
                this.detonateShockwave(proj.x, proj.z, expLvl >= 2 ? 4.0 : 3.2, 24, 17);
              }
            }
            if (proj.kind === 'reflected_siege') {
              this.detonateShockwave(proj.x, proj.z, 3.6, 32, 22);
            }

            if (proj.kind === 'player_chakram') {
              if (!proj.hitEnemyIds) proj.hitEnemyIds = [];
              proj.hitEnemyIds.push(e.id);
              continue;
            }
            if (proj.kind === 'player_astral_spear') {
              if (!proj.hitEnemyIds) proj.hitEnemyIds = [];
              proj.hitEnemyIds.push(e.id);
              if (proj.piercesLeft > 0) {
                proj.piercesLeft--;
                continue;
              }
              proj.alive = false;
              break;
            }

            if (proj.piercesLeft > 0) {
              proj.piercesLeft--;
              proj.lastHitId = e.id;
              proj.damage = Math.max(6, Math.round(proj.damage * 0.85));
              continue;
            }
            if (proj.bouncesLeft > 0 && this.tryRicochetToEnemy(proj, e.id)) {
              break;
            }
            proj.alive = false;
            break;
          }
        }
      } else {
        if (p.invulnTimer <= 0) {
          const dx = proj.x - p.x;
          const dz = proj.z - p.z;
          const r = proj.radius + 0.52;
          if (dx * dx + dz * dz <= r * r) {
            proj.alive = false;
            this.damagePlayer(proj.damage);
          }
        }
      }
    }
  }

  private tryRicochetToEnemy(proj: ProjectileState, excludeEnemyId: number): boolean {
    let best: EnemyState | null = null;
    let bestDist = 10.5;
    for (let i = 0; i < this.enemies.length; i++) {
      const cand = this.enemies[i]!;
      if (!cand.alive || cand.falling || cand.id === excludeEnemyId) continue;
      const d = Math.hypot(cand.x - proj.x, cand.z - proj.z);
      if (d < bestDist) {
        bestDist = d;
        best = cand;
      }
    }
    if (!best) return false;
    const speed = Math.hypot(proj.vx, proj.vz) || 32;
    const dx = (best.x - proj.x) / Math.max(0.01, bestDist);
    const dz = (best.z - proj.z) / Math.max(0.01, bestDist);
    proj.vx = dx * speed;
    proj.vz = dz * speed;
    proj.bouncesLeft--;
    proj.damage = Math.max(4, Math.round(proj.damage * 0.75));
    proj.procCoeff *= 0.65;
    proj.lastHitId = excludeEnemyId;
    proj.life = Math.max(0, proj.life - 0.25);
    return true;
  }

  private interruptActiveChestLockpick(reason: 'damaged' | 'left_circle'): void {
    let interrupted = false;
    for (let i = 0; i < this.pickups.length; i++) {
      const pk = this.pickups[i]!;
      if (!pk.alive || pk.kind !== 'chest') continue;
      if ((pk.lockpickProgress ?? 0) > 0) {
        pk.lockpickProgress = 0;
        interrupted = true;
        this.pendingEvents.push({
          type: 'chest_lockpick_interrupted',
          chestId: pk.id,
          reason,
          x: pk.x,
          z: pk.z,
        });
      }
    }
    this.activeLockpickChestId = null;
    if (interrupted && reason === 'damaged') {
      this.chestInterruptCooldown = 0.35;
    }
  }

  private damagePlayer(amount: number, causedKnockback = false): void {
    if (this.phase !== 'combat' && this.phase !== 'bridge_open') return;
    const p = this.player;
    p.hitFlash = 0.22;
    p.invulnTimer = this.difficulty === 'standard' ? 0.54 : this.difficulty === 'hardcore' ? 0.42 : 0.36;
    let remaining = amount;
    let shielded = false;
    if (p.shield > 0) {
      const absorbed = Math.min(p.shield, remaining);
      p.shield -= absorbed;
      remaining -= absorbed;
      shielded = true;
    }
    if (remaining > 0) {
      p.hp = Math.max(0, p.hp - remaining);
      p.combo = Math.max(0, Math.floor(p.combo * 0.5));
    }
    if (remaining > 0 || causedKnockback) {
      this.interruptActiveChestLockpick('damaged');
    }
    this.pendingEvents.push({ type: 'player_damaged', amount, shielded });

    if (p.hp <= 0) {
      if (p.revivesLeft > 0) {
        p.revivesLeft--;
        p.hp = Math.round(p.maxHp * (this.metaReviveLevel >= 2 ? 0.62 : 0.42));
        if (this.metaReviveLevel >= 2) {
          p.shield = p.maxShield;
        }
        p.invulnTimer = 1.6;
        this.bannerText = '免死星盾触发!';
        this.bannerTimer = 2.2;
        this.pendingEvents.push({ type: 'revive_triggered', x: p.x, z: p.z });
        this.detonateShockwave(p.x, p.z, 5.2, 24, 28);
        return;
      }
      this.phase = 'defeat';
      this.pendingEvents.push({ type: 'run_ended', victory: false });
    }
  }

  private registerComboAction(chargeDelta: number): void {
    const p = this.player;
    p.combo = Math.min(99, p.combo + 1);
    p.comboTimer = 5.5;
    if (p.overdriveTimer <= 0) {
      p.overdriveCharge = Math.min(100, p.overdriveCharge + chargeDelta);
      if (p.overdriveCharge >= 100) {
        p.overdriveCharge = 0;
        p.overdriveTimer = 4.5;
        p.dashCharges = p.maxDashCharges;
        p.dashCooldown = 0;
        this.bannerText = '星穹过载!';
        this.bannerTimer = 1.8;
        this.pendingEvents.push({ type: 'overdrive_triggered', x: p.x, z: p.z });
        this.detonateShockwave(p.x, p.z, 4.4, 22, 22, false);
      }
    }
  }

  private clampToWalkableGround(x: number, z: number, minMargin = 0.85): { x: number; z: number } {
    let px = x;
    let pz = z;
    for (let iter = 0; iter < 5; iter++) {
      const sdf = getArchipelagoSDF(this.map, px, pz, this.unlockedStage);
      if (sdf >= minMargin) return { x: px, z: pz };
      const { nx, nz } = getArchipelagoInwardNormal(this.map, px, pz, this.unlockedStage);
      const push = Math.min(4.5, minMargin - sdf + 0.12);
      px += nx * push;
      pz += nz * push;
    }
    if (getArchipelagoSDF(this.map, px, pz, this.unlockedStage) < 0.3) {
      return { x: this.player.x, z: this.player.z };
    }
    return { x: px, z: pz };
  }

  private spawnLootPickup(item: GearItem, x: number, z: number): void {
    const safe = this.clampToWalkableGround(x, z, 1.0);
    const px = safe.x;
    const pz = safe.z;
    const ang = this.rng.range(0, Math.PI * 2);
    const spd = this.rng.range(2.2, 4.0);
    this.pickups.push({
      id: this.nextEntityId++,
      kind: 'loot',
      x: px,
      y: 0.72,
      z: pz,
      vx: Math.cos(ang) * spd,
      vy: this.rng.range(5.8, 7.6),
      vz: Math.sin(ang) * spd,
      value: item.value,
      age: 0,
      alive: true,
      gearItem: item,
      rarity: item.rarity,
      zoneId: this.activeZoneId,
    });
    this.pendingEvents.push({ type: 'loot_dropped', item, x: px, z: pz });
  }

  private spawnPickup(kind: PickupKind, x: number, z: number, value: number): void {
    const safe = this.clampToWalkableGround(x, z, 0.9);
    const px = safe.x;
    const pz = safe.z;
    const ang = this.rng.range(0, Math.PI * 2);
    const spd = kind === 'chest' ? 0 : this.rng.range(1.8, 3.6);
    const mainZ = this.getMainActiveZone();
    this.pickups.push({
      id: this.nextEntityId++,
      kind,
      x: px,
      y: kind === 'chest' ? 0.45 : 0.65,
      z: pz,
      vx: Math.cos(ang) * spd,
      vy: kind === 'chest' ? 5.2 : this.rng.range(4.8, 6.8),
      vz: Math.sin(ang) * spd,
      value,
      age: 0,
      alive: true,
      chestVariant: kind === 'chest' ? 'standard' : undefined,
      routeBias: kind === 'chest' ? this.resolveZoneRouteBias(mainZ) : undefined,
      lockpickProgress: kind === 'chest' ? 0 : undefined,
      lockpickDuration: kind === 'chest' ? CHEST_LOCKPICK_DURATION : undefined,
      zoneId: this.activeZoneId,
    });
  }

  private updatePickups(dt: number): void {
    const p = this.player;
    if (this.chestInterruptCooldown > 0) {
      this.chestInterruptCooldown = Math.max(0, this.chestInterruptCooldown - dt);
    }

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const item = this.pickups[i]!;
      if (!item.alive) {
        this.pickups.splice(i, 1);
        continue;
      }
      item.age += dt;
      if (item.kind !== 'chest' && item.kind !== 'loot' && item.age > 24) {
        item.alive = false;
        this.pickups.splice(i, 1);
        continue;
      }

      if (item.y > 0.35 || item.vy > 0) {
        item.vy -= 21 * dt;
        item.y += item.vy * dt;
        if (item.y <= 0.35) {
          item.y = 0.35;
          item.vy = item.vy < -2.4 ? -item.vy * 0.36 : 0;
        }
      }

      const dx = p.x - item.x;
      const dz = p.z - item.z;
      const dist = Math.hypot(dx, dz) || 0.001;

      const isMagnetic =
        (item.kind === 'stardust' || item.kind === 'heal') && item.age > 0.22 && dist < 6.6;
      const isLootMagnet = item.kind === 'loot' && item.age > 0.38 && dist < 4.2;
      if (isMagnetic || isLootMagnet) {
        const pull = (isLootMagnet ? 13 : 12) + (1 - dist / 6.6) * 20;
        item.vx += ((dx / dist) * pull - item.vx) * Math.min(1, dt * 11);
        item.vz += ((dz / dist) * pull - item.vz) * Math.min(1, dt * 11);
      } else {
        item.vx *= Math.pow(0.08, dt);
        item.vz *= Math.pow(0.08, dt);
      }

      item.x += item.vx * dt;
      item.z += item.vz * dt;
      if (!isMagnetic && !isLootMagnet && item.kind !== 'chest') {
        const grounded = this.clampToWalkableGround(item.x, item.z, 0.75);
        item.x = grounded.x;
        item.z = grounded.z;
      }

      if (item.kind === 'chest') {
        if ((item.lockpickProgress ?? 0) > 0 && dist > CHEST_LOCKPICK_BREAK_RADIUS) {
          item.lockpickProgress = 0;
          if (this.activeLockpickChestId === item.id) {
            this.activeLockpickChestId = null;
          }
          this.pendingEvents.push({
            type: 'chest_lockpick_interrupted',
            chestId: item.id,
            reason: 'left_circle',
            x: item.x,
            z: item.z,
          });
        }
        continue;
      }

      if (dist <= 1.2 && (item.kind !== 'loot' || item.age > 0.25)) {
        item.alive = false;
        if (item.kind === 'heal') {
          p.hp = Math.min(p.maxHp, p.hp + item.value);
          this.pendingEvents.push({ type: 'pickup_collected', kind: 'heal', x: item.x, z: item.z, value: item.value });
        } else if (item.kind === 'stardust') {
          const mult = p.combo >= 8 ? 1.5 : p.combo >= 4 ? 1.25 : 1.0;
          const gain = Math.round(item.value * mult);
          p.stardust += gain;
          this.pendingEvents.push({ type: 'pickup_collected', kind: 'stardust', x: item.x, z: item.z, value: gain });
        } else if (item.kind === 'loot' && item.gearItem) {
          this.collectLootItem(item.gearItem, item.x, item.z);
        }
        this.pickups.splice(i, 1);
      }
    }

    // 1.2s / 1.4s Chest Lockpick Channeling (world does NOT pause while channeling!)
    if (this.chestInterruptCooldown <= 0) {
      let targetChest: PickupEntity | null = null;
      if (this.activeLockpickChestId !== null) {
        const current = this.pickups.find(
          (pk) => pk.alive && pk.kind === 'chest' && pk.id === this.activeLockpickChestId,
        );
        if (current && Math.hypot(p.x - current.x, p.z - current.z) <= CHEST_LOCKPICK_BREAK_RADIUS) {
          targetChest = current;
        } else {
          this.activeLockpickChestId = null;
        }
      }

      if (!targetChest) {
        let bestDist = CHEST_LOCKPICK_START_RADIUS;
        for (let i = 0; i < this.pickups.length; i++) {
          const pk = this.pickups[i]!;
          if (!pk.alive || pk.kind !== 'chest' || pk.age <= 0.2) continue;
          const d = Math.hypot(p.x - pk.x, p.z - pk.z);
          if (d <= bestDist) {
            bestDist = d;
            targetChest = pk;
          }
        }
      }

      for (let i = 0; i < this.pickups.length; i++) {
        const pk = this.pickups[i]!;
        if (pk.alive && pk.kind === 'chest' && pk !== targetChest && (pk.lockpickProgress ?? 0) > 0) {
          pk.lockpickProgress = 0;
        }
      }

      if (targetChest) {
        this.activeLockpickChestId = targetChest.id;
        const dur = targetChest.lockpickDuration ?? CHEST_LOCKPICK_DURATION;
        targetChest.lockpickProgress = (targetChest.lockpickProgress ?? 0) + dt;
        if (targetChest.lockpickProgress >= dur) {
          targetChest.alive = false;
          this.activeLockpickChestId = null;
          const idx = this.pickups.indexOf(targetChest);
          if (idx >= 0) this.pickups.splice(idx, 1);

          const variant: ChestVariant = targetChest.chestVariant ?? 'standard';
          const crateStage =
            variant === 'side_vault'
              ? Math.max(3, this.stageIndex)
              : Math.max(1, Math.min(4, targetChest.value || this.stageIndex));
          const dropCount = 1;
          if (variant === 'side_vault') {
            p.stardust += Math.round(45 * this.stardustRewardMult());
          }
          const routeBias: RouteBiasKind | null =
            targetChest.routeBias !== undefined
              ? targetChest.routeBias
              : variant === 'side_vault'
                ? 'side_vault'
                : this.resolveZoneRouteBias(this.getActiveZone());

          if (variant === 'side_vault') {
            this.sideVaultOpenedThisRun = true;
          }
          const appraisedItems: GearItem[] = [];
          for (let d = 0; d < dropCount; d++) {
            const gear = rollLootItem(this.rng, crateStage, 'crate', this.difficulty, {
              uid: this.nextDropUid(),
              trackedWeaponId: this.trackedWeaponId,
              chapter: this.chapter,
              depthTier: this.depthTier,
              isElite: variant === 'side_vault',
              routeBias,
            });
            appraisedItems.push(gear);
            this.collectLootItem(gear, targetChest.x, targetChest.z);
          }

          const dustBonus = Math.round(
            (variant === 'side_vault' ? 38 : 14 + crateStage * 7) * this.stardustRewardMult(),
          );
          p.stardust += dustBonus;

          this.lastAppraisedChestContext = {
            chestId: targetChest.id,
            crateStage,
            routeBias,
            chestVariant: variant,
            x: targetChest.x,
            z: targetChest.z,
          };

          const chestZone = getZoneAt(this.map, targetChest.x, targetChest.z) ?? this.getActiveZone();
          const liveEnemiesOnZone = this.enemies.some(
            (e) =>
              e.alive &&
              !e.falling &&
              (e.zoneId !== undefined ? e.zoneId === chestZone.zoneId : Math.hypot(e.x - p.x, e.z - p.z) < 22),
          );
          const safeForModal = Boolean(
            variant === 'side_vault' ||
              chestZone.isSideVault ||
              this.phase === 'bridge_open' ||
              !liveEnemiesOnZone,
          );

          this.pendingEvents.push({
            type: 'chest_opened',
            chestId: targetChest.id,
            x: targetChest.x,
            z: targetChest.z,
            chestVariant: variant,
            appraisedItems,
            safeForModal,
          });
        }
      }
    }
  }

  private updateEnemies(dt: number): void {
    const p = this.player;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]!;
      if (!e.alive) {
        this.enemies.splice(i, 1);
        continue;
      }

      e.hitFlash = Math.max(0, e.hitFlash - dt);
      const prevStun = e.stunTimer;
      e.stunTimer = Math.max(0, e.stunTimer - dt);
      e.microStunTimer = Math.max(0, e.microStunTimer - dt);
      if (e.sparkMarkTimer !== undefined && e.sparkMarkTimer > 0) {
        e.sparkMarkTimer = Math.max(0, e.sparkMarkTimer - dt);
      }
      if (e.ramTimer !== undefined && e.ramTimer > 0) {
        e.ramTimer = Math.max(0, e.ramTimer - dt);
      }
      if (e.bossBeamTiltedTimer !== undefined && e.bossBeamTiltedTimer > 0) {
        e.bossBeamTiltedTimer = Math.max(0, e.bossBeamTiltedTimer - dt);
      }

      // Restore airborne / shield-lock states cleanly when Boss recovers from stun
      if (e.kind === 'boss' && prevStun > 0 && e.stunTimer === 0) {
        if (e.bossId === 'gale_manta') {
          e.bossAirborne = true;
          e.bossBallastHp = e.bossBallastMaxHp ?? 200;
        } else if (e.bossId === 'mirror_crane' && (e.bossMirrorLocks ?? 0) === 0) {
          e.bossMirrorLocks = e.bossPhase2Triggered ? 2 : 1;
        }
      }

      if (e.spawnTimer > 0) {
        e.spawnTimer = Math.max(0, e.spawnTimer - dt);
        continue;
      }

      if (e.falling) {
        e.fallTimer += dt;
        e.vy -= 26 * dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.z += e.vz * dt;
        e.vx *= Math.pow(0.65, dt);
        e.vz *= Math.pow(0.65, dt);

        if (e.y < -10.5 || e.fallTimer > 0.9) {
          e.alive = false;
          this.player.kills++;
          this.player.abyssKills++;
          this.player.abyssCombo++;
          this.player.abyssComboTimer = 3.6;
          this.registerComboAction(20);
          const rewardMult = this.stardustRewardMult();
          const baseBonus = e.isElite ? 48 : e.kind === 'sentinel' ? 28 : 15;
          const bonus = Math.round((baseBonus + (this.player.abyssCombo > 1 ? 8 : 0)) * rewardMult);
          this.player.stardust += bonus;
          if (this.player.hp < this.player.maxHp * 0.88) {
            this.spawnPickup('heal', this.player.x + (e.x - this.player.x) * 0.25, this.player.z + (e.z - this.player.z) * 0.25, 14);
          }
          if (this.rng.next() < (e.isElite || e.kind === 'sentinel' ? 0.58 : 0.22)) {
            const loot = rollLootItem(this.rng, e.stageIndex, 'enemy', this.difficulty, {
              uid: this.nextDropUid(),
              trackedWeaponId: this.trackedWeaponId,
              chapter: this.chapter,
              depthTier: this.depthTier,
              isElite: e.isElite,
            });
            this.spawnLootPickup(loot, this.player.x + (e.x - this.player.x) * 0.22, this.player.z + (e.z - this.player.z) * 0.22);
          }
          this.pendingEvents.push({
            type: 'abyss_kill',
            enemyId: e.id,
            x: e.x,
            y: e.y,
            z: e.z,
            stardustGain: bonus,
            combo: this.player.abyssCombo,
          });
        }
        continue;
      }

      if (e.kind === 'boss' && e.bossId === 'gale_manta' && e.bossAirborne && e.stunTimer <= 0) {
        e.y += (1.15 - e.y) * Math.min(1, 7.0 * dt);
        e.vy = 0;
      } else if (e.y > 0 || e.vy > 0) {
        e.vy -= 26 * dt;
        e.y += e.vy * dt;
        if (e.y <= 0) {
          e.y = 0;
          e.vy = e.vy < -3.8 ? -e.vy * 0.34 : 0;
        }
      }

      const toPx = p.x - e.x;
      const toPz = p.z - e.z;
      const distP = Math.hypot(toPx, toPz) || 0.001;
      const dirPx = toPx / distP;
      const dirPz = toPz / distP;

      if (e.kind === 'boss') {
        this.updateBossBehavior(e, dt, distP, dirPx, dirPz);
      } else if (e.stunTimer <= 0 && e.y <= 0.12) {
        if (e.kind === 'roller') {
          this.updateRollerBehavior(e, dt, distP, dirPx, dirPz);
        } else if (e.kind === 'bomber') {
          this.updateBomberBehavior(e, dt, distP, dirPx, dirPz);
        } else if (e.kind === 'sniper') {
          this.updateSniperBehavior(e, i, dt, distP, dirPx, dirPz);
        } else {
          this.updateRangedBehavior(e, i, dt, distP, dirPx, dirPz);
        }
      } else {
        const drag = e.y > 0.1 ? 0.35 : 0.06;
        e.vx *= Math.pow(drag, dt);
        e.vz *= Math.pow(drag, dt);
      }

      e.x += e.vx * dt;
      e.z += e.vz * dt;

      if (e.kind === 'boss') {
        const z4 = this.map.zones[3]!;
        const dx = e.x - z4.cx;
        const dz = e.z - z4.cz;
        const r = Math.hypot(dx, dz);
        const maxBossR = z4.radius - 4.2;
        if (r > maxBossR && r > 0.01) {
          e.x = z4.cx + (dx / r) * maxBossR;
          e.z = z4.cz + (dz / r) * maxBossR;
        }
      }

      const speed = Math.hypot(e.vx, e.vz);
      if (speed > 0.25 && e.y <= 0.15) e.walkCycle += dt * speed * 1.4;

      if (e.kind === 'boss') continue;

      if (this.map.mirrorPanels.length > 0) {
        const mpRes = this.resolveMirrorPanelCollision(e.x, e.z, e.radius);
        e.x = mpRes.x;
        e.z = mpRes.z;
      }

      const isBowlingRam = (e.ramTimer ?? 0) > 0;
      if (speed > 9.0 || (isBowlingRam && speed > 3.5)) {
        for (let j = 0; j < this.enemies.length; j++) {
          if (i === j) continue;
          const other = this.enemies[j]!;
          if (!other.alive || other.falling || other.kind === 'boss') continue;
          const dx = other.x - e.x;
          const dz = other.z - e.z;
          const minD = e.radius + other.radius + (isBowlingRam ? 0.25 : 0);
          if (dx * dx + dz * dz < minD * minD) {
            if (e.kind === 'bomber' && e.stunTimer > 0) {
              e.alive = false;
              this.player.kills++;
              this.player.stardust += 18;
              this.detonateShockwave(e.x, e.z, 4.8, 76, 28, false);
              break;
            }
            const d = Math.hypot(dx, dz) || 0.01;
            const nx = dx / d;
            const nz = dz / d;
            if (isBowlingRam) {
              if (!e.ramHitIds) e.ramHitIds = [];
              if (e.ramHitIds.indexOf(other.id) < 0) {
                e.ramHitIds.push(other.id);
                const rSpd = Math.max(0.01, speed);
                const rDirX = e.vx / rSpd;
                const rDirZ = e.vz / rSpd;
                const ramDmg = Math.max(
                  16,
                  Math.round(30 * this.player.damageMult * this.player.weaponPowerMults.shotgun),
                );
                this.hitEnemy(other, ramDmg, rDirX, rDirZ, 22.0, true, true);
              }
            } else {
              other.vx += nx * speed * 0.92;
              other.vz += nz * speed * 0.92;
              other.vy = Math.max(other.vy, 4.8);
              other.stunTimer = Math.max(other.stunTimer, 0.42);
              other.hitFlash = 0.12;
            }
            e.vx *= 0.65;
            e.vz *= 0.65;
          }
        }
      }
      if (!e.alive) continue;

      for (let j = 0; j < this.props.length; j++) {
        const prop = this.props[j]!;
        if (!prop.alive) continue;
        const dx = e.x - prop.x;
        const dz = e.z - prop.z;
        const minD = e.radius + prop.radius;
        const dSq = dx * dx + dz * dz;
        if (dSq < minD * minD) {
          const d = Math.sqrt(dSq) || 0.001;
          const nx = dx / d;
          const nz = dz / d;
          if (speed > 12.0 && prop.kind !== 'pillar' && prop.kind !== 'vault_seal') {
            this.damageProp(prop, 32, -nx, -nz, 1.4);
            if (!prop.alive) {
              e.vx *= 0.72;
              e.vz *= 0.72;
              this.hitstopTimer = Math.max(this.hitstopTimer, 0.02);
              continue;
            }
          }
          e.x = prop.x + nx * minD;
          e.z = prop.z + nz * minD;
          const vn = e.vx * nx + e.vz * nz;
          if (vn < 0) {
            e.vx -= 1.45 * vn * nx;
            e.vz -= 1.45 * vn * nz;
            if ((speed > 10.0 && e.stunTimer > 0) || e.chargeState === 'dashing') {
              const wasCharging = e.chargeState === 'dashing';
              e.chargeState = 'idle';
              const quakeBonus = this.getUpgradeLevel('wall_quake') > 0 ? 16 : 0;
              const slamDmg = (wasCharging ? 26 : 32) + quakeBonus;
              e.hp -= slamDmg;
              e.stunTimer = Math.max(e.stunTimer, wasCharging ? 0.95 : 0.75);
              e.hitFlash = 0.16;
              this.hitstopTimer = Math.max(this.hitstopTimer, 0.028);
              this.pendingEvents.push({
                type: 'wall_slam',
                enemyId: e.id,
                x: prop.x + nx * prop.radius,
                y: 0.9,
                z: prop.z + nz * prop.radius,
                nx,
                nz,
                damage: slamDmg,
              });
              const quakeLvl = this.getUpgradeLevel('wall_quake');
              if (quakeLvl > 0) this.triggerWallQuake(prop.x, prop.z, quakeLvl);
              if (e.hp <= 0) {
                e.alive = false;
                this.player.kills++;
                this.player.stardust += 18;
                this.pendingEvents.push({
                  type: 'enemy_killed',
                  enemyId: e.id,
                  kind: e.kind,
                  x: e.x,
                  y: e.y + 0.7,
                  z: e.z,
                  dirX: nx,
                  dirZ: nz,
                  stardustGain: 18,
                });
                break;
              }
            }
          }
        }
      }

      if (!e.alive) continue;

      const cliffSdf = getArchipelagoSDF(this.map, e.x, e.z, this.unlockedStage);
      if (cliffSdf < -0.28) {
        e.falling = true;
        e.fallTimer = 0;
        e.chargeState = 'idle';
        e.sniperLocked = false;
        e.vy = Math.max(e.vy, 3.2);
        e.fallSpinX = this.rng.range(-10, 10);
        e.fallSpinZ = this.rng.range(-10, 10);
        this.pendingEvents.push({ type: 'enemy_knocked_off', enemyId: e.id, x: e.x, z: e.z });
      }
    }
  }

  private getEnemyMoveSpeedMult(e: EnemyState): number {
    let mult = 1.0;
    if ((e.sparkMarkTimer ?? 0) > 0) {
      mult *= 0.65;
    }
    for (let i = 0; i < this.glazePools.length; i++) {
      const gp = this.glazePools[i]!;
      if (Math.hypot(e.x - gp.x, e.z - gp.z) <= gp.radius + e.radius) {
        mult *= 0.6;
        break;
      }
    }
    return mult;
  }

  private applyCliffAvoidance(e: EnemyState, steerX: number, steerZ: number): { x: number; z: number } {
    const sdf = getArchipelagoSDF(this.map, e.x, e.z, this.unlockedStage);
    if (sdf < 1.9) {
      const { nx, nz } = getArchipelagoInwardNormal(this.map, e.x, e.z, this.unlockedStage);
      return { x: steerX + nx * 1.5, z: steerZ + nz * 1.5 };
    }
    return { x: steerX, z: steerZ };
  }

  private updateRollerBehavior(e: EnemyState, dt: number, distP: number, dirPx: number, dirPz: number): void {
    const p = this.player;
    const dm = this.diffMult();
    e.attackCooldown -= dt;

    if (e.chargeState === 'windup') {
      e.vx *= Math.pow(0.01, dt);
      e.vz *= Math.pow(0.01, dt);
      e.facingX = dirPx;
      e.facingZ = dirPz;
      e.chargeDirX = dirPx;
      e.chargeDirZ = dirPz;
      e.telegraphTimer = Math.max(0, e.telegraphTimer - dt);
      e.chargeTimer -= dt;
      if (e.chargeTimer <= 0) {
        e.chargeState = 'dashing';
        e.chargeTimer = 0.48;
        e.vx = e.chargeDirX * 16.6;
        e.vz = e.chargeDirZ * 16.6;
      }
      return;
    }

    if (e.chargeState === 'dashing') {
      e.chargeTimer -= dt;
      if (distP < e.radius + 0.72 && p.invulnTimer <= 0) {
        e.chargeState = 'idle';
        e.attackCooldown = 1.35 * dm.cd;
        this.damagePlayer(Math.round(15 * dm.dmg));
        e.vx *= -0.3;
        e.vz *= -0.3;
        return;
      }
      if (e.chargeTimer <= 0) {
        e.chargeState = 'idle';
        e.attackCooldown = 1.35 * dm.cd;
      }
      return;
    }

    e.facingX = dirPx;
    e.facingZ = dirPz;
    const avoid = this.applyCliffAvoidance(e, dirPx, dirPz);
    const sLen = Math.hypot(avoid.x, avoid.z) || 1;
    const desiredSpeed = 5.0 * this.getEnemyMoveSpeedMult(e);
    const blend = Math.min(1, (e.microStunTimer > 0 ? 1.5 : 6.0) * dt);
    e.vx += ((avoid.x / sLen) * desiredSpeed - e.vx) * blend;
    e.vz += ((avoid.z / sLen) * desiredSpeed - e.vz) * blend;

    if (distP < 8.5 && e.attackCooldown <= 0) {
      e.chargeState = 'windup';
      e.chargeTimer = 0.48;
      e.telegraphTimer = 0.48;
      e.telegraphDuration = 0.48;
      e.chargeDirX = dirPx;
      e.chargeDirZ = dirPz;
    } else if (distP < e.radius + 0.68 && e.attackCooldown <= 0 && p.invulnTimer <= 0) {
      e.attackCooldown = 1.05 * dm.cd;
      this.damagePlayer(Math.round(12 * dm.dmg));
    }
  }

  private updateBomberBehavior(e: EnemyState, dt: number, distP: number, dirPx: number, dirPz: number): void {
    e.facingX = dirPx;
    e.facingZ = dirPz;

    if (e.bomberFuse > 0) {
      e.bomberFuse -= dt;
      e.telegraphTimer = e.bomberFuse;
      e.vx *= Math.pow(0.05, dt);
      e.vz *= Math.pow(0.05, dt);
      if (e.bomberFuse <= 0) {
        e.alive = false;
        this.detonateShockwave(e.x, e.z, 4.4, 65, 25, true);
      }
      return;
    }

    const avoid = this.applyCliffAvoidance(e, dirPx, dirPz);
    const sLen = Math.hypot(avoid.x, avoid.z) || 1;
    const desiredSpeed = 5.6 * this.getEnemyMoveSpeedMult(e);
    const blend = Math.min(1, 6.2 * dt);
    e.vx += ((avoid.x / sLen) * desiredSpeed - e.vx) * blend;
    e.vz += ((avoid.z / sLen) * desiredSpeed - e.vz) * blend;

    if (distP < 2.8) {
      e.bomberFuse = 0.56;
      e.telegraphDuration = 0.56;
      e.telegraphTimer = 0.56;
    }
  }

  private updateSniperBehavior(
    e: EnemyState,
    index: number,
    dt: number,
    distP: number,
    dirPx: number,
    dirPz: number,
  ): void {
    const dm = this.diffMult();
    e.attackCooldown -= dt;

    if (e.telegraphTimer > 0) {
      e.vx *= Math.pow(0.02, dt);
      e.vz *= Math.pow(0.02, dt);
      e.telegraphTimer -= dt;
      if (e.telegraphTimer > 0.24) {
        e.sniperAimX = dirPx;
        e.sniperAimZ = dirPz;
        e.facingX = dirPx;
        e.facingZ = dirPz;
        e.sniperLocked = false;
      } else {
        e.sniperLocked = true;
      }

      if (e.telegraphTimer <= 0) {
        e.sniperLocked = false;
        const dx = e.sniperAimX;
        const dz = e.sniperAimZ;
        this.projectiles.push({
          id: this.nextEntityId++,
          kind: 'enemy_sniper',
          x: e.x + dx * (e.radius + 0.4),
          y: 0.95,
          z: e.z + dz * (e.radius + 0.4),
          vx: dx * 34,
          vy: 0,
          vz: dz * 34,
          radius: 0.3,
          damage: Math.round(22 * dm.dmg),
          knockback: 8,
          life: 0,
          maxLife: 1.4,
          alive: true,
          bouncesLeft: 0,
          piercesLeft: 0,
          procCoeff: 0,
          lastHitId: -1,
        });
      }
      return;
    }

    e.facingX = dirPx;
    e.facingZ = dirPz;
    let sx = 0;
    let sz = 0;
    if (distP > 14.5) {
      sx = dirPx;
      sz = dirPz;
    } else if (distP < 9.5) {
      sx = -dirPx * 0.85;
      sz = -dirPz * 0.85;
    } else {
      const side = index % 2 === 0 ? 1 : -1;
      sx = -dirPz * side * 0.6;
      sz = dirPx * side * 0.6;
    }
    const avoid = this.applyCliffAvoidance(e, sx, sz);
    const len = Math.hypot(avoid.x, avoid.z) || 1;
    const sniperSpd = 3.1 * this.getEnemyMoveSpeedMult(e);
    e.vx += ((avoid.x / len) * sniperSpd - e.vx) * Math.min(1, 5 * dt);
    e.vz += ((avoid.z / len) * sniperSpd - e.vz) * Math.min(1, 5 * dt);

    if (e.attackCooldown <= 0 && distP < 24 && !this.isLineBlockedByPillar(e.x, e.z, this.player.x, this.player.z)) {
      e.telegraphDuration = 1.05;
      e.telegraphTimer = 1.05;
      e.sniperAimX = dirPx;
      e.sniperAimZ = dirPz;
      e.sniperLocked = false;
      e.attackCooldown = 3.1 * dm.cd;
    }
  }

  private updateRangedBehavior(
    e: EnemyState,
    index: number,
    dt: number,
    distP: number,
    dirPx: number,
    dirPz: number,
  ): void {
    const dm = this.diffMult();
    e.facingX = dirPx;
    e.facingZ = dirPz;
    const desiredSpeed = (e.kind === 'sentinel' ? 2.9 : 3.4) * this.getEnemyMoveSpeedMult(e);
    const idealRange = e.kind === 'sentinel' ? 8.2 : 7.0;
    let steerX = 0;
    let steerZ = 0;

    if (distP > idealRange + 1.2) {
      steerX = dirPx;
      steerZ = dirPz;
    } else if (distP < idealRange - 1.5) {
      steerX = -dirPx * 0.7;
      steerZ = -dirPz * 0.7;
    } else {
      const side = e.id % 2 === 0 ? 1 : -1;
      steerX = -dirPz * side * 0.75;
      steerZ = dirPx * side * 0.75;
    }

    const avoid = this.applyCliffAvoidance(e, steerX, steerZ);
    steerX = avoid.x;
    steerZ = avoid.z;

    for (let j = 0; j < this.enemies.length; j++) {
      if (index === j) continue;
      const other = this.enemies[j]!;
      if (!other.alive || other.falling) continue;
      const sx = e.x - other.x;
      const sz = e.z - other.z;
      const sd = Math.hypot(sx, sz);
      if (sd > 0.001 && sd < 2.2) {
        steerX += (sx / sd) * (2.2 - sd) * 1.1;
        steerZ += (sz / sd) * (2.2 - sd) * 1.1;
      }
    }

    const sLen = Math.hypot(steerX, steerZ);
    const tvx = sLen > 0.05 ? (steerX / sLen) * desiredSpeed : 0;
    const tvz = sLen > 0.05 ? (steerZ / sLen) * desiredSpeed : 0;
    const blend = Math.min(1, (e.microStunTimer > 0 ? 1.4 : 5.5) * dt);
    e.vx += (tvx - e.vx) * blend;
    e.vz += (tvz - e.vz) * blend;

    e.attackCooldown -= dt;
    if (e.telegraphTimer > 0) {
      e.telegraphTimer -= dt;
      if (e.telegraphTimer <= 0) {
        this.fireEnemyProjectile(e, dirPx, dirPz);
      }
    } else if (e.attackCooldown <= 0 && distP < 18.5) {
      if (e.kind === 'sentinel') {
        e.telegraphTimer = 0.52;
        e.telegraphDuration = 0.52;
        e.attackCooldown = (e.isElite ? 1.9 : 2.35) * dm.cd;
      } else {
        e.telegraphTimer = 0.28;
        e.telegraphDuration = 0.28;
        e.attackCooldown = 1.9 * dm.cd;
      }
    }
  }

  private getBossPatternCycle(bossId: BossId, phase2: boolean): BossTelegraphKind[] {
    if (bossId === 'bronze_colossus') {
      return phase2
        ? ['shield_charge', 'golden', 'slam', 'fan']
        : ['shield_charge', 'golden', 'slam'];
    }
    if (bossId === 'glaze_toad') {
      return phase2
        ? ['mortar_lob', 'inhale', 'golden', 'slam']
        : ['mortar_lob', 'inhale', 'golden'];
    }
    if (bossId === 'gale_manta') {
      return phase2
        ? ['glide_sweep', 'golden', 'fan', 'ring_storm']
        : ['fan', 'golden', 'glide_sweep'];
    }
    if (bossId === 'mirror_crane') {
      return phase2
        ? ['golden', 'fan', 'golden', 'ring_storm']
        : ['golden', 'fan', 'slam'];
    }
    // celestial_kiln_lord
    return phase2
      ? ['judgment_sweep', 'golden', 'ring_storm', 'golden']
      : ['fan', 'golden', 'slam'];
  }

  /** 5 Distinct Chapter Bosses with Signature Attacks & Counterplay Windows! */
  private updateBossBehavior(e: EnemyState, dt: number, distP: number, dirPx: number, dirPz: number): void {
    if (e.stunTimer > 0) {
      e.vx *= Math.pow(0.05, dt);
      e.vz *= Math.pow(0.05, dt);
      e.chargeState = 'idle';
      e.bossTelegraphKind = 'none';
      return;
    }

    const dm = this.diffMult();
    const bId = e.bossId ?? 'bronze_colossus';
    const phase2 = e.bossPhase2Triggered;

    // Active Shield Charge / Glide Sweep dash state
    if (e.chargeState === 'dashing') {
      e.chargeTimer -= dt;
      // Smash destructible parapets / jars / braziers along Boss's charge lane!
      for (let j = 0; j < this.props.length; j++) {
        const pr = this.props[j]!;
        if (!pr.alive || pr.stageIndex !== 4) continue;
        const d = Math.hypot(pr.x - e.x, pr.z - e.z);
        if (d <= e.radius + pr.radius + 0.55) {
          if (pr.kind === 'pillar' && bId === 'bronze_colossus') {
            this.damageProp(pr, 40, e.chargeDirX, e.chargeDirZ, 1.5);
            e.chargeState = 'idle';
            e.vx *= -0.25;
            e.vz *= -0.25;
            e.attackCooldown = 1.45 * dm.cd;
            return;
          }
          this.damageProp(pr, 999, e.chargeDirX, e.chargeDirZ, 1.8);
        }
      }
      if (distP < e.radius + 0.85 && this.player.invulnTimer <= 0) {
        this.damagePlayer(Math.round(24 * dm.dmg));
        this.player.vx += e.chargeDirX * 16;
        this.player.vz += e.chargeDirZ * 16;
        e.chargeState = 'idle';
        e.attackCooldown = 1.4 * dm.cd;
        return;
      }
      if (e.chargeTimer <= 0) {
        e.chargeState = 'idle';
        e.attackCooldown = 1.45 * dm.cd;
      }
      return;
    }

    // Glaze Toad active Inhale Suction pull on player!
    if (bId === 'glaze_toad' && e.bossTelegraphKind === 'inhale' && e.telegraphTimer > 0) {
      e.vx *= Math.pow(0.02, dt);
      e.vz *= Math.pow(0.02, dt);
      // Gently pull player toward Toad's maw if in front cone (dash escapes immediately)
      if (this.player.dashTimer <= 0 && this.isPointInToadInhaleZone(e, this.player.x, this.player.z)) {
        const pullPos = this.resolvePlayerPosition(
          this.player.x - dirPx * 3.1 * dt,
          this.player.z - dirPz * 3.1 * dt,
        );
        this.player.x = pullPos.x;
        this.player.z = pullPos.z;
      }
    } else if (e.bossTelegraphKind !== 'shield_charge' && e.bossTelegraphKind !== 'glide_sweep') {
      e.facingX = dirPx;
      e.facingZ = dirPz;
      const baseSpd = bId === 'gale_manta' ? 4.4 : bId === 'glaze_toad' ? 2.1 : 2.6;
      const speed = phase2 ? baseSpd * 1.28 : baseSpd;
      const stopDist = bId === 'mirror_crane' ? 8.5 : 5.5;
      const tvx = distP > stopDist && e.telegraphTimer <= 0 ? dirPx * speed : 0;
      const tvz = distP > stopDist && e.telegraphTimer <= 0 ? dirPz * speed : 0;
      e.vx += (tvx - e.vx) * Math.min(1, 3.8 * dt);
      e.vz += (tvz - e.vz) * Math.min(1, 3.8 * dt);
    }

    e.attackCooldown -= dt;
    if (e.telegraphTimer > 0) {
      if (e.bossTelegraphKind === 'judgment_sweep') {
        // Slowly sweep facing toward player during judgment laser windup
        e.facingX += (dirPx - e.facingX) * Math.min(1, 2.5 * dt);
        e.facingZ += (dirPz - e.facingZ) * Math.min(1, 2.5 * dt);
        const fl = Math.hypot(e.facingX, e.facingZ) || 1;
        e.facingX /= fl;
        e.facingZ /= fl;
      }
      e.telegraphTimer -= dt;
      if (e.telegraphTimer <= 0) {
        const kind = e.bossTelegraphKind;
        e.bossTelegraphKind = 'none';
        const baseA = Math.atan2(e.facingZ, e.facingX);

        if (kind === 'shield_charge' || kind === 'glide_sweep') {
          e.chargeState = 'dashing';
          e.chargeTimer = kind === 'glide_sweep' ? 0.62 : 0.56;
          const spd = kind === 'glide_sweep' ? 21.0 : 18.5;
          e.vx = e.chargeDirX * spd;
          e.vz = e.chargeDirZ * spd;
          return;
        }

        if (kind === 'mortar_lob') {
          const lobCount = phase2 ? 3 : 2;
          for (let k = 0; k < lobCount; k++) {
            const offA = (k / lobCount) * Math.PI * 2 + this.simTime;
            const spread = k === 0 ? 0 : 3.2;
            const tx = this.player.x + Math.cos(offA) * spread;
            const tz = this.player.z + Math.sin(offA) * spread;
            const flight = 0.78;
            const vy = (0.25 - 1.4 + 0.5 * 19.5 * flight * flight) / flight;
            this.projectiles.push({
              id: this.nextEntityId++,
              kind: 'grenade',
              x: e.x,
              y: 1.4,
              z: e.z,
              vx: (tx - e.x) / flight,
              vy,
              vz: (tz - e.z) / flight,
              radius: 0.38,
              damage: 22,
              knockback: 14,
              life: 0,
              maxLife: flight + 0.05,
              alive: true,
              bouncesLeft: 0,
              piercesLeft: 0,
              procCoeff: 0,
              lastHitId: -1,
              isEnemyMortar: true,
              targetX: tx,
              targetZ: tz,
            });
          }
        } else if (kind === 'inhale') {
          // End of inhale without swallowing fire: spit molten fan + golden parry orb!
          for (let k = -2; k <= 2; k++) {
            const a = baseA + k * 0.2;
            const isGold = k === 0;
            this.projectiles.push({
              id: this.nextEntityId++,
              kind: isGold ? 'enemy_parryable' : 'enemy_orb',
              x: e.x + Math.cos(a) * 2.2,
              y: 1.1,
              z: e.z + Math.sin(a) * 2.2,
              vx: Math.cos(a) * (isGold ? 11.5 : 13.0),
              vy: 0,
              vz: Math.sin(a) * (isGold ? 11.5 : 13.0),
              radius: isGold ? 0.54 : 0.34,
              damage: Math.round((isGold ? 24 : 17) * dm.dmg),
              knockback: 8,
              life: 0,
              maxLife: 2.9,
              alive: true,
              bouncesLeft: 0,
              piercesLeft: 0,
              procCoeff: 0,
              lastHitId: -1,
            });
          }
        } else if (kind === 'judgment_sweep') {
          for (const side of [-0.36, 0, 0.36]) {
            const a = baseA + side;
            const isGold = side === 0;
            this.projectiles.push({
              id: this.nextEntityId++,
              kind: isGold ? 'enemy_parryable' : 'enemy_sniper',
              x: e.x + Math.cos(a) * 2.0,
              y: 1.15,
              z: e.z + Math.sin(a) * 2.0,
              vx: Math.cos(a) * (isGold ? 12.0 : 30.0),
              vy: 0,
              vz: Math.sin(a) * (isGold ? 12.0 : 30.0),
              radius: isGold ? 0.54 : 0.32,
              damage: Math.round(22 * dm.dmg),
              knockback: 9,
              life: 0,
              maxLife: isGold ? 3.0 : 1.5,
              alive: true,
              bouncesLeft: 0,
              piercesLeft: 0,
              procCoeff: 0,
              lastHitId: -1,
            });
          }
        } else if (kind === 'fan') {
          const half = phase2 ? 5 : 4;
          for (let k = -half; k <= half; k++) {
            const a = baseA + k * 0.16;
            this.projectiles.push({
              id: this.nextEntityId++,
              kind: 'enemy_orb',
              x: e.x + Math.cos(a) * 2.1,
              y: 1.1,
              z: e.z + Math.sin(a) * 2.1,
              vx: Math.cos(a) * 13.0,
              vy: 0,
              vz: Math.sin(a) * 13.0,
              radius: 0.34,
              damage: Math.round(16 * dm.dmg),
              knockback: 4,
              life: 0,
              maxLife: 2.8,
              alive: true,
              bouncesLeft: 0,
              piercesLeft: 0,
              procCoeff: 0,
              lastHitId: -1,
            });
          }
        } else if (kind === 'golden') {
          for (let k = -1; k <= 1; k++) {
            const a = baseA + k * 0.25;
            this.projectiles.push({
              id: this.nextEntityId++,
              kind: 'enemy_parryable',
              x: e.x + Math.cos(a) * 2.2,
              y: 1.15,
              z: e.z + Math.sin(a) * 2.2,
              vx: Math.cos(a) * 11.2,
              vy: 0,
              vz: Math.sin(a) * 11.2,
              radius: 0.54,
              damage: Math.round(24 * dm.dmg),
              knockback: 10,
              life: 0,
              maxLife: 3.0,
              alive: true,
              bouncesLeft: 0,
              piercesLeft: 0,
              procCoeff: 0,
              lastHitId: -1,
            });
          }
        } else if (kind === 'slam') {
          const slamR = 6.2;
          this.pendingEvents.push({ type: 'boss_slam', x: e.x, z: e.z, radius: slamR });
          if (distP < slamR && this.player.invulnTimer <= 0) {
            this.damagePlayer(Math.round(26 * dm.dmg));
          }
          for (let j = 0; j < this.props.length; j++) {
            const prop = this.props[j]!;
            if (!prop.alive) continue;
            const d = Math.hypot(prop.x - e.x, prop.z - e.z);
            if (d <= slamR + 1.4) {
              const nx = d > 0.01 ? (prop.x - e.x) / d : 1;
              const nz = d > 0.01 ? (prop.z - e.z) / d : 0;
              this.damageProp(prop, 95, nx, nz, 1.8);
            }
          }
          const ringCount = phase2 ? 14 : 10;
          for (let k = 0; k < ringCount; k++) {
            const a = (k / ringCount) * Math.PI * 2 + baseA;
            const isGold = k % 7 === 0;
            this.projectiles.push({
              id: this.nextEntityId++,
              kind: isGold ? 'enemy_parryable' : 'enemy_orb',
              x: e.x + Math.cos(a) * 1.9,
              y: 0.95,
              z: e.z + Math.sin(a) * 1.9,
              vx: Math.cos(a) * 11.2,
              vy: 0,
              vz: Math.sin(a) * 11.2,
              radius: isGold ? 0.48 : 0.32,
              damage: Math.round(16 * dm.dmg),
              knockback: 5,
              life: 0,
              maxLife: 2.7,
              alive: true,
              bouncesLeft: 0,
              piercesLeft: 0,
              procCoeff: 0,
              lastHitId: -1,
            });
          }
        } else if (kind === 'ring_storm') {
          for (let layer = 0; layer < 2; layer++) {
            const count = 12;
            const spd = layer === 0 ? 13.5 : 9.2;
            for (let k = 0; k < count; k++) {
              const a = (k / count) * Math.PI * 2 + layer * 0.26 + baseA;
              this.projectiles.push({
                id: this.nextEntityId++,
                kind: 'enemy_orb',
                x: e.x + Math.cos(a) * 2.0,
                y: 1.0,
                z: e.z + Math.sin(a) * 2.0,
                vx: Math.cos(a) * spd,
                vy: 0,
                vz: Math.sin(a) * spd,
                radius: 0.3,
                damage: Math.round(15 * dm.dmg),
                knockback: 4,
                life: 0,
                maxLife: 3.0,
                alive: true,
                bouncesLeft: 0,
                piercesLeft: 0,
                procCoeff: 0,
                lastHitId: -1,
              });
            }
          }
        }
      }
    } else if (e.attackCooldown <= 0) {
      const cycle = this.getBossPatternCycle(bId, phase2);
      const pat = cycle[e.bossPatternIndex % cycle.length]!;
      e.bossPatternIndex++;
      const nextKind: BossTelegraphKind =
        distP < 4.6 && pat !== 'golden' && pat !== 'inhale' && pat !== 'shield_charge' ? 'slam' : pat;
      e.bossTelegraphKind = nextKind;
      e.facingX = dirPx;
      e.facingZ = dirPz;
      if (nextKind === 'shield_charge' || nextKind === 'glide_sweep') {
        e.chargeDirX = dirPx;
        e.chargeDirZ = dirPz;
        e.vx *= 0.1;
        e.vz *= 0.1;
      }
      e.telegraphDuration =
        nextKind === 'inhale'
          ? 1.75
          : nextKind === 'judgment_sweep'
            ? 0.92
            : nextKind === 'slam'
              ? 0.78
              : nextKind === 'shield_charge' || nextKind === 'glide_sweep'
                ? 0.68
                : nextKind === 'golden'
                  ? 0.62
                  : 0.54;
      e.telegraphTimer = e.telegraphDuration;
      e.attackCooldown = (phase2 ? 1.55 : 2.0) * dm.cd;
      this.pendingEvents.push({ type: 'boss_telegraph', kind: nextKind, x: e.x, z: e.z });
    }
  }

  private fireEnemyProjectile(e: EnemyState, dirX: number, dirZ: number): void {
    const dm = this.diffMult();
    const baseA = Math.atan2(dirZ, dirX);
    if (e.kind === 'sentinel') {
      const shots = e.isElite ? [-0.18, 0.18] : [0];
      for (let i = 0; i < shots.length; i++) {
        const a = baseA + shots[i]!;
        this.projectiles.push({
          id: this.nextEntityId++,
          kind: 'enemy_parryable',
          x: e.x + Math.cos(a) * (e.radius + 0.35),
          y: 0.92,
          z: e.z + Math.sin(a) * (e.radius + 0.35),
          vx: Math.cos(a) * 11.2,
          vy: 0,
          vz: Math.sin(a) * 11.2,
          radius: 0.48,
          damage: Math.round(20 * dm.dmg),
          knockback: 6,
          life: 0,
          maxLife: 2.8,
          alive: true,
          bouncesLeft: 0,
          piercesLeft: 0,
          procCoeff: 0,
          lastHitId: -1,
        });
      }
    } else {
      const spread = this.difficulty === 'abyss' || this.depthTier >= 2 ? [-0.32, -0.16, 0, 0.16, 0.32] : [-0.22, 0, 0.22];
      for (let i = 0; i < spread.length; i++) {
        const a = baseA + spread[i]!;
        this.projectiles.push({
          id: this.nextEntityId++,
          kind: 'enemy_orb',
          x: e.x + Math.cos(a) * (e.radius + 0.3),
          y: 0.88,
          z: e.z + Math.sin(a) * (e.radius + 0.3),
          vx: Math.cos(a) * 12.2,
          vy: 0,
          vz: Math.sin(a) * 12.2,
          radius: 0.29,
          damage: Math.round(11 * dm.dmg),
          knockback: 2,
          life: 0,
          maxLife: 2.5,
          alive: true,
          bouncesLeft: 0,
          piercesLeft: 0,
          procCoeff: 0,
          lastHitId: -1,
        });
      }
    }
  }

  private updatePropsAndCraters(dt: number): void {
    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i]!;
      if (prop.hitFlash > 0) prop.hitFlash = Math.max(0, prop.hitFlash - dt);
    }
    for (let i = 0; i < this.craters.length; i++) {
      this.craters[i]!.age += dt;
    }
  }

  private updateZoneProgression(dt: number): void {
    if (this.phase !== 'combat') return;

    let aliveInMainZone = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (!e.alive || e.isAlarmRaider) continue;
      const belongs = e.zoneId !== undefined ? e.zoneId === this.mainZoneId : e.stageIndex === this.stageIndex;
      if (belongs) aliveInMainZone++;
    }
    if (aliveInMainZone > 0) return;

    const zone = this.getMainActiveZone();
    this.waveDelayTimer += dt;
    if (this.waveInStage < this.totalWavesInStage) {
      if (zone.stageIndex === 2 || zone.stageIndex === 3) {
        if (!this.midWaveChestSpawned) {
          this.midWaveChestSpawned = true;
          const chestPos = this.findSafeSpawnInZone(zone, 3.0);
          this.spawnZoneChest(zone, chestPos.x, chestPos.z);
          this.bannerText = '中段星坛显现 · 赐福择一迎战下波!';
          this.bannerTimer = 2.0;
        }
        if (this.waveDelayTimer >= 0.65) {
          this.waveDelayTimer = 0;
          this.pendingMidStageWave = true;
          this.offerUpgrades();
        }
      } else {
        if (this.waveDelayTimer === dt) {
          this.bannerText = '增援来袭';
          this.bannerTimer = 1.4;
        }
        if (this.waveDelayTimer >= 1.5) {
          this.waveDelayTimer = 0;
          this.waveInStage++;
          this.spawnZoneWave(zone, this.waveInStage);
        }
      }
    } else {
      zone.cleared = true;
      for (let pi = this.projectiles.length - 1; pi >= 0; pi--) {
        const pr = this.projectiles[pi]!;
        if (pr.kind === 'enemy_orb' || pr.kind === 'enemy_parryable' || pr.kind === 'enemy_sniper' || pr.isEnemyMortar) {
          this.projectiles.splice(pi, 1);
        }
      }

      // Stage 1 NEVER activates an extraction portal; Stages 2 & 3 activate 12s Holdout Beacon; Stage 4 activates Dual Portals!
      if (zone.portal.enabled && !zone.portal.active) {
        zone.portal.active = true;
        if (zone.descentPortal && zone.descentPortal.enabled) {
          zone.descentPortal.active = true;
        }
        this.pendingEvents.push({
          type: 'portal_activated',
          stageIndex: zone.stageIndex,
          x: zone.portal.x,
          z: zone.portal.z,
          hasDescentPortal: Boolean(zone.descentPortal?.active),
        });
      }

      if (this.stageIndex >= TOTAL_STAGES) {
        if (!this.chapterClearedThisRun) {
          this.chapterClearedThisRun = true;
          this.pendingEvents.push({
            type: 'chapter_boss_cleared',
            chapter: this.chapter,
            depthTier: this.depthTier,
          });
        }
        if (this.waveDelayTimer >= 0.45) {
          this.waveDelayTimer = 0;
          this.phase = 'bridge_open';
          this.bannerText = `${getChapterInfo(this.chapter).bossName}陨落！左绿门稳妥归仓 · 右红门深潜 D${this.depthTier + 1}`;
          this.bannerTimer = 5.5;
        }
      } else if (this.waveDelayTimer >= 0.65) {
        this.waveDelayTimer = 0;
        this.offerUpgrades();
      }
    }
  }

  private offerUpgrades(): void {
    this.upgradeOfferSeq += 1;
    this.upgradeChoices = this.rollUpgradeChoices(new Set());
    this.phase = 'choosing_upgrade';
    this.projectiles.length = 0;
  }

  private rollThreeUpgrades(excludeIds: Set<UpgradeId>): UpgradeChoiceView[] {
    return this.rollUpgradeChoices(excludeIds);
  }

  private evaluateCandidateSynergy(
    id: UpgradeId,
    nextLevel: 1 | 2,
  ): {
    isRecipeBoosted: boolean;
    completesSynergy?: SynergyId;
    recipeSynergyId?: SynergyId;
    recipeBadgeLabel?: string;
    recipeHint?: string;
  } {
    let isRecipeBoosted = false;
    let completesSynergy: SynergyId | undefined;
    let recipeSynergyId: SynergyId | undefined;
    let recipeBadgeLabel: string | undefined;
    let recipeHint: string | undefined;
    for (let i = 0; i < SYNERGY_IDS.length; i++) {
      const synId = SYNERGY_IDS[i]!;
      if (this.player.activeSynergies.indexOf(synId) >= 0) continue;
      const def = SYNERGY_DEFS[synId];
      if (def.recipe[0] !== id && def.recipe[1] !== id) continue;
      const partnerId = def.recipe[0] === id ? def.recipe[1] : def.recipe[0];
      const partnerDef = getUpgradeDef(partnerId);
      const ownLvl = this.getUpgradeLevel(id);
      const partnerLvl = this.getUpgradeLevel(partnerId);
      recipeSynergyId = synId;
      if (ownLvl >= 1 || partnerLvl >= 1) {
        isRecipeBoosted = true;
      }
      if (nextLevel >= 2 && partnerLvl >= 2) {
        completesSynergy = synId;
        recipeBadgeLabel = '合体超武达成';
        recipeHint = `觉醒「${def.name}」`;
      } else if (partnerLvl >= 1 || ownLvl >= 1) {
        const afterSum = nextLevel + partnerLvl;
        recipeBadgeLabel = `超武配对 ${afterSum}/4`;
        recipeHint =
          partnerLvl >= 2
            ? `配${partnerDef.name}(Lv.2)→再升1阶觉醒「${def.name}」`
            : partnerLvl === 1
              ? `配${partnerDef.name}(Lv.1)→${def.name}`
              : `缺${partnerDef.name}Lv.2→${def.name}`;
      } else {
        recipeHint = `配方：+${partnerDef.name}Lv.2→${def.name}`;
      }
      break;
    }
    return { isRecipeBoosted, completesSynergy, recipeSynergyId, recipeBadgeLabel, recipeHint };
  }

  /** Roll 3 upgrade choices with 3.5x Super-Weapon recipe pair-weighting and completion badge metadata */
  rollUpgradeChoices(excludeIds: Set<UpgradeId> = new Set()): UpgradeChoiceView[] {
    const ownedArchetypes = new Set<UpgradeArchetype>();
    for (let i = 0; i < this.player.upgrades.length; i++) {
      ownedArchetypes.add(getUpgradeDef(this.player.upgrades[i]!).archetype);
    }

    let hasActiveRecipeInProgress = false;
    for (let i = 0; i < SYNERGY_IDS.length; i++) {
      const synId = SYNERGY_IDS[i]!;
      if (this.player.activeSynergies.indexOf(synId) >= 0) continue;
      const def = SYNERGY_DEFS[synId];
      if (this.getUpgradeLevel(def.recipe[0]) >= 1 || this.getUpgradeLevel(def.recipe[1]) >= 1) {
        hasActiveRecipeInProgress = true;
        break;
      }
    }

    const picked: UpgradeChoiceView[] = [];

    const weaponCandidates = UPGRADE_CATALOG.filter((def) => {
      if (!def.weaponId || excludeIds.has(def.id)) return false;
      const unlocked = this.player.unlockedWeapons.includes(def.weaponId);
      if (!unlocked) return !this.hasExplicitLoadout;
      return this.player.weaponOverclockTiers[def.weaponId] < 3;
    });

    const offerWeaponSlot =
      weaponCandidates.length > 0 &&
      (this.upgradeOfferSeq <= 1 || !hasActiveRecipeInProgress || this.rng.next() < 0.42);

    if (offerWeaponSlot) {
      const weights = weaponCandidates.map((def) => {
        const wId = def.weaponId!;
        const unlocked = this.player.unlockedWeapons.includes(wId);
        if (!unlocked && this.player.unlockedWeapons.length < 2) return 2.8;
        if (wId === this.player.weapon) return 2.4;
        return 1.2;
      });
      const totalW = weights.reduce((a, b) => a + b, 0);
      let roll = this.rng.next() * totalW;
      let idx = 0;
      for (let i = 0; i < weights.length; i++) {
        roll -= weights[i]!;
        if (roll <= 0) {
          idx = i;
          break;
        }
      }
      const wDef = weaponCandidates[idx]!;
      const wId = wDef.weaponId!;
      const unlocked = this.player.unlockedWeapons.includes(wId);
      const nextTier = (unlocked ? Math.min(3, this.player.weaponOverclockTiers[wId] + 1) : 1) as 1 | 2 | 3;
      const desc = nextTier === 3 ? (wDef.descLv3 ?? wDef.descLv2) : nextTier === 2 ? wDef.descLv2 : wDef.descLv1;
      picked.push({
        def: wDef,
        nextLevel: nextTier,
        desc,
        isNewWeapon: !unlocked,
        isSynergy: unlocked && wId === this.player.weapon,
      });
    }

    const pickedIds = new Set<UpgradeId>(picked.map((p) => p.def.id));
    const buildCandidates = UPGRADE_CATALOG.filter(
      (def) => !def.weaponId && this.getUpgradeLevel(def.id) < 2 && !excludeIds.has(def.id) && !pickedIds.has(def.id),
    );
    const neededBuildCount = 3 - picked.length;
    const pool =
      buildCandidates.length >= neededBuildCount
        ? buildCandidates
        : UPGRADE_CATALOG.filter((def) => !def.weaponId && this.getUpgradeLevel(def.id) < 2 && !pickedIds.has(def.id));

    const remaining = [...pool];
    while (picked.length < 3 && remaining.length > 0) {
      let totalWeight = 0;
      const weights: number[] = [];
      for (let i = 0; i < remaining.length; i++) {
        const def = remaining[i]!;
        const nextLevel = (this.getUpgradeLevel(def.id) + 1) as 1 | 2;
        const synEval = this.evaluateCandidateSynergy(def.id, nextLevel);
        const archetypeW = ownedArchetypes.has(def.archetype) ? 1.8 : 1.0;
        const w = synEval.isRecipeBoosted
          ? Math.max(archetypeW, 1.8) * 3.5
          : archetypeW;
        weights.push(w);
        totalWeight += w;
      }
      let roll = this.rng.next() * totalWeight;
      let chosenIdx = 0;
      for (let i = 0; i < weights.length; i++) {
        roll -= weights[i]!;
        if (roll <= 0) {
          chosenIdx = i;
          break;
        }
      }
      const def = remaining.splice(chosenIdx, 1)[0]!;
      const nextLevel = (this.getUpgradeLevel(def.id) + 1) as 1 | 2;
      const synEval = this.evaluateCandidateSynergy(def.id, nextLevel);
      picked.push({
        def,
        nextLevel,
        desc: nextLevel === 2 ? def.descLv2 : def.descLv1,
        isSynergy: Boolean(synEval.completesSynergy || synEval.isRecipeBoosted),
        completesSynergy: synEval.completesSynergy,
        recipeSynergyId: synEval.recipeSynergyId,
        recipeBadgeLabel: synEval.recipeBadgeLabel,
        recipeHint: synEval.recipeHint,
      });
    }
    return picked;
  }

  private findSafeSpawnInZone(zone: IslandZone, minDistFromPlayer: number): { x: number; z: number } {
    for (let attempt = 0; attempt < 40; attempt++) {
      let sx = zone.cx;
      let sz = zone.cz;
      if (zone.shape === 'twin_fortress') {
        sx = zone.cx + this.rng.range(-zone.halfW + 2.2, zone.halfW - 2.2);
        sz = zone.cz + this.rng.range(-zone.halfD + 2.2, zone.halfD - 2.2);
      } else if (zone.shape === 'ring') {
        const a = this.rng.range(0, Math.PI * 2);
        const r = this.rng.range(zone.holeRadius + 2.4, zone.radius - 2.4);
        sx = zone.cx + Math.cos(a) * r;
        sz = zone.cz + Math.sin(a) * r;
      } else {
        const a = this.rng.range(0, Math.PI * 2);
        const r = this.rng.range(4.2, zone.radius - 2.8);
        sx = zone.cx + Math.cos(a) * r;
        sz = zone.cz + Math.sin(a) * r;
      }

      if (getArchipelagoSDF(this.map, sx, sz, 4) < 1.8) continue;
      if (Math.hypot(sx - this.player.x, sz - this.player.z) < minDistFromPlayer) continue;
      if (zone.pool && isInsidePool(sx, sz, zone.pool, 1.0)) continue;
      let hitProp = false;
      for (let j = 0; j < this.props.length; j++) {
        const prop = this.props[j]!;
        if (!prop.alive) continue;
        if (Math.hypot(sx - prop.x, sz - prop.z) < prop.radius + 1.2) {
          hitProp = true;
          break;
        }
      }
      if (!hitProp) {
        for (let k = 0; k < this.pickups.length; k++) {
          const pk = this.pickups[k]!;
          if (!pk.alive || pk.kind !== 'chest') continue;
          if (Math.hypot(sx - pk.x, sz - pk.z) < 3.6) {
            hitProp = true;
            break;
          }
        }
      }
      if (!hitProp) return { x: sx, z: sz };
    }
    return { x: zone.cx, z: zone.cz - (zone.shape === 'ring' ? 12.5 : 5.5) };
  }

  private spawnZoneWave(zone: IslandZone, waveInStage: number): void {
    const dm = this.diffMult();
    if (zone.stageIndex === TOTAL_STAGES) {
      const chInfo = getChapterInfo(this.chapter);
      const bossId = chInfo.bossId;
      const bossMaxHp = Math.round(1080 * dm.hp);
      const ballastMax = Math.round(bossMaxHp * 0.22);
      this.enemies.push({
        id: this.nextEntityId++,
        stageIndex: 4,
        zoneId: zone.zoneId,
        kind: 'boss',
        bossId,
        isElite: true,
        x: zone.cx,
        y: bossId === 'gale_manta' ? 1.15 : 0,
        z: zone.cz - 3.2,
        vx: 0,
        vy: 0,
        vz: 0,
        radius: bossId === 'glaze_toad' ? 2.15 : 1.95,
        hp: bossMaxHp,
        maxHp: bossMaxHp,
        facingX: 0,
        facingZ: 1,
        attackCooldown: 1.1,
        telegraphTimer: 0,
        telegraphDuration: 0.6,
        chargeState: 'idle',
        chargeDirX: 0,
        chargeDirZ: 1,
        chargeTimer: 0,
        sniperAimX: 0,
        sniperAimZ: 1,
        sniperLocked: false,
        bomberFuse: 0,
        bossPatternIndex: 0,
        bossTelegraphKind: 'none',
        bossStaggerHits: 0,
        bossPhase2Triggered: false,
        bossShieldIntact: bossId === 'bronze_colossus',
        bossAirborne: bossId === 'gale_manta',
        bossBallastHp: bossId === 'gale_manta' ? ballastMax : undefined,
        bossBallastMaxHp: bossId === 'gale_manta' ? ballastMax : undefined,
        bossMirrorLocks: bossId === 'mirror_crane' ? 2 : undefined,
        bossMaxMirrorLocks: bossId === 'mirror_crane' ? 2 : undefined,
        bossBeamTiltedTimer: bossId === 'celestial_kiln_lord' ? 0 : undefined,
        hitFlash: 0,
        hitDirX: 0,
        hitDirZ: 1,
        microStunTimer: 0,
        stunTimer: 0,
        falling: false,
        fallTimer: 0,
        fallSpinX: 0,
        fallSpinZ: 0,
        spawnTimer: 0.65,
        spawnDuration: 0.65,
        alive: true,
        walkCycle: 0,
      });
      this.spawnOneEnemy('roller', zone.cx - 7.5, zone.cz + 3.5, 4, false, 0.72, 0, false, zone.zoneId);
      this.spawnOneEnemy('roller', zone.cx + 7.5, zone.cz + 3.5, 4, false, 0.72, 1, false, zone.zoneId);
      this.spawnOneEnemy('sentinel', zone.cx - 11.5, zone.cz - 7.5, 4, false, 0.82, 2, false, zone.zoneId);
      if (this.difficulty === 'abyss' || this.depthTier >= 2) {
        this.spawnOneEnemy('sentinel', zone.cx + 11.5, zone.cz - 7.5, 4, true, 0.9, 3, false, zone.zoneId);
      }
      return;
    }

    if (zone.stageIndex === 1 && waveInStage === 1) {
      const isStd = this.difficulty === 'standard';
      const delay = isStd ? 0.95 : 0.3;
      const extraStagger = isStd ? 2 : 0;
      this.spawnOneEnemy('roller', isStd ? 11.8 : 10.5, isStd ? 2.4 : 3.2, 1, false, delay, 0 + extraStagger, false, zone.zoneId);
      this.spawnOneEnemy('roller', isStd ? 9.2 : 7.8, isStd ? -6.2 : -4.6, 1, false, delay, 1 + extraStagger, false, zone.zoneId);
      this.spawnOneEnemy('prism', isStd ? -7.2 : -5.4, isStd ? -8.6 : -7.2, 1, false, delay, 2 + extraStagger, false, zone.zoneId);
      this.spawnOneEnemy('sentinel', 2.2, isStd ? -11.4 : -9.8, 1, this.difficulty === 'abyss', delay, 3 + extraStagger, false, zone.zoneId);
      if (this.difficulty === 'abyss') {
        this.spawnOneEnemy('bomber', -9.8, -2.0, 1, false, delay, 4, false, zone.zoneId);
      }
      return;
    }

    const routeBias = this.resolveZoneRouteBias(zone);
    const baseCount =
      zone.stageIndex === 1
        ? 4
        : routeBias === 'treasure'
          ? zone.stageIndex === 2
            ? 7
            : 8
          : zone.stageIndex === 2
            ? 6
            : 7;
    const count =
      baseCount +
      (waveInStage > 1 ? 1 : 0) +
      (this.difficulty === 'abyss' ? 2 : this.difficulty === 'hardcore' ? 1 : 0);

    for (let i = 0; i < count; i++) {
      let kind: EnemyKind = 'roller';
      let isElite = false;
      if (routeBias === 'weapon') {
        // Left Armory Route: heavy Sentinels + long-range Snipers + tactical Prism support!
        if ((zone.stageIndex === 3 && waveInStage === 2 && i === 0) || (this.difficulty !== 'standard' && i === 0)) {
          kind = 'sentinel';
          isElite = true;
        } else if (i === 0 || i === 3) {
          kind = 'sentinel';
        } else if (i === 1 || i === 4) {
          kind = 'sniper';
        } else if (i % 2 === 0) {
          kind = 'prism';
        } else {
          kind = 'roller';
        }
      } else if (routeBias === 'treasure') {
        // Right Treasure Kiln Route: swarming Rollers & volatile Bombers weaving between braziers!
        if (i === 0) {
          kind = 'sentinel';
          isElite = (zone.stageIndex === 3 && waveInStage === 2) || this.difficulty !== 'standard';
        } else if (i % 2 === 1) {
          kind = 'bomber';
        } else {
          kind = 'roller';
        }
      } else {
        if ((zone.stageIndex === 3 && waveInStage === 2 && i === 0) || (this.difficulty !== 'standard' && zone.stageIndex >= 2 && i === 0)) {
          kind = 'sentinel';
          isElite = true;
        } else if (i === 0) {
          kind = 'sentinel';
        } else if (i === 1 || (zone.stageIndex >= 2 && i === 4)) {
          kind = 'sniper';
        } else if (zone.stageIndex >= 2 && (i === 2 || i === 5)) {
          kind = 'bomber';
        } else if (i % 2 === 1) {
          kind = 'prism';
        }
      }
      const pos = this.findSafeSpawnInZone(zone, 6.2);
      this.spawnOneEnemy(kind, pos.x, pos.z, zone.stageIndex, isElite, 0.72, i, false, zone.zoneId);
    }
  }

  private spawnOneEnemy(
    kind: EnemyKind,
    x: number,
    z: number,
    stageIndex: number,
    isElite: boolean,
    spawnDelay = 0.72,
    staggerIdx = 0,
    isAlarmRaider = false,
    zoneId?: number,
  ): void {
    const dm = this.diffMult();
    const stageScale = 1 + (stageIndex - 1) * 0.24;
    const baseHp =
      kind === 'sentinel'
        ? isElite
          ? 210
          : 128
        : kind === 'sniper'
          ? 62
          : kind === 'bomber'
            ? 48
            : kind === 'prism'
              ? 68
              : 64;
    const maxHp = Math.round(baseHp * stageScale * dm.hp);

    this.enemies.push({
      id: this.nextEntityId++,
      stageIndex,
      zoneId: zoneId !== undefined ? zoneId : this.mainZoneId,
      kind,
      isElite,
      isAlarmRaider,
      x,
      y: 0,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      radius: isElite ? 0.94 : kind === 'sentinel' ? 0.72 : 0.56,
      hp: maxHp,
      maxHp,
      facingX: 0,
      facingZ: 1,
      attackCooldown: (0.75 + staggerIdx * 0.28 + this.rng.range(0, 0.35)) * dm.cd,
      telegraphTimer: 0,
      telegraphDuration: 0.5,
      chargeState: 'idle',
      chargeDirX: 0,
      chargeDirZ: 1,
      chargeTimer: 0,
      sniperAimX: 0,
      sniperAimZ: 1,
      sniperLocked: false,
      bomberFuse: 0,
      bossPatternIndex: 0,
      bossTelegraphKind: 'none',
      bossStaggerHits: 0,
      bossPhase2Triggered: false,
      hitFlash: 0,
      hitDirX: 0,
      hitDirZ: 1,
      microStunTimer: 0,
      stunTimer: 0,
      falling: false,
      fallTimer: 0,
      fallSpinX: 0,
      fallSpinZ: 0,
      spawnTimer: spawnDelay,
      spawnDuration: Math.max(0.1, spawnDelay),
      alive: true,
      walkCycle: this.rng.range(0, 6),
    });
  }
}

type ArchBalancePlate = ArchipelagoMap['balancePlates'][number];

function wrapAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

void (null as unknown as WindLanePhase);
