import {
  generateArchipelago,
  getArchipelagoInwardNormal,
  getArchipelagoSDF,
  getZoneIndexAt,
  isInsidePool,
} from './archipelago.ts';
import {
  DIFFICULTY_INFO,
  formatRaidDropUid,
  RARITY_META,
  rebalanceSafeBox,
  rollLootItem,
} from './loot.ts';
import { SeededRng } from './prng.ts';
import type {
  ArchipelagoMap,
  AutoTargetInfo,
  BlackHoleEntity,
  BossTelegraphKind,
  CraterMark,
  DifficultyId,
  EnemyKind,
  EnemyState,
  GearItem,
  HudViewModel,
  InputState,
  IslandZone,
  LootRarity,
  MetaBonus,
  OwnedUpgradeView,
  PickupEntity,
  PickupKind,
  PlayerLoadout,
  PlayerState,
  ProjectileState,
  PropEntity,
  RaidSettlement,
  RunPhase,
  SimEvent,
  UpgradeArchetype,
  UpgradeChoiceView,
  UpgradeId,
  WeaponId,
} from './types.ts';
import { getUpgradeDef, UPGRADE_CATALOG } from './upgrades.ts';

const TOTAL_STAGES = 4;
const EXTRACTION_DURATION = 3.0;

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
  readonly pickups: PickupEntity[] = [];
  readonly player: PlayerState;

  readonly runId: number;
  depthTier = 1;
  difficulty: DifficultyId;
  stageIndex = 1;
  unlockedStage = 1;
  waveInStage = 1;
  totalWavesInStage = 2;
  phase: RunPhase = 'combat';
  upgradeChoices: UpgradeChoiceView[] = [];
  upgradeOfferSeq = 0;
  private pendingChestUpgrade = false;

  simTime = 0;
  hitstopTimer = 0;
  waveDelayTimer = 0;
  extractionTimer = 0;
  extractingPortalStage = 0;
  bannerText = '启明前哨 · 搜刮撤离';
  bannerTimer = 2.4;

  private readonly seed: number;
  private rng: SeededRng;
  private nextEntityId = 1000;
  private dropSeq = 0;
  private trackedWeaponId: WeaponId | null = null;
  private pendingEvents: SimEvent[] = [];
  private maxCraters = 24;
  private lightningArcsThisStep = 0;

  private instantDashBuffer = 0;
  private tacticalBuffer = 0;
  private slashHitEnemies = new Set<number>();
  private slashHitProps = new Set<number>();
  private bridgeAmbushTriggered = new Set<number>();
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
  ) {
    this.seed = seed;
    this.runId = Math.max(1, Math.floor(runId));
    this.difficulty = difficulty;
    this.hasExplicitLoadout = Boolean(loadout);
    this.trackedWeaponId = loadout?.trackedWeaponId ?? null;
    this.rng = new SeededRng(seed);
    const { map, props } = generateArchipelago(seed, 1);
    this.map = map;
    this.props = props;
    this.player = this.createInitialPlayer(loadout?.meta ?? meta, initialWeapon, loadout);
    this.activateZone(1);
  }

  private nextDropUid(): string {
    this.dropSeq += 1;
    return formatRaidDropUid(this.runId, this.dropSeq);
  }

  private createInitialPlayer(meta: MetaBonus, fallbackWeapon: WeaponId, loadout?: PlayerLoadout): PlayerState {
    const primaryWeapon: WeaponId = loadout?.primary.weaponId ?? fallbackWeapon;
    const unlockedWeapons: WeaponId[] = [primaryWeapon];
    const weaponOverclockTiers: Record<WeaponId, 1 | 2 | 3> = { pistol: 1, shotgun: 1, railgun: 1 };
    const weaponPermanentRarities: Record<WeaponId, LootRarity> = {
      pistol: 'common',
      shotgun: 'common',
      railgun: 'common',
    };
    const weaponPowerMults: Record<WeaponId, number> = { pistol: 1, shotgun: 1, railgun: 1 };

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
    };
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
    return this.map.zones[this.stageIndex - 1] ?? this.map.zones[0]!;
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

  private diffMult(): { hp: number; dmg: number; cd: number } {
    const base = DIFFICULTY_MULT[this.difficulty];
    const depthScale = 1 + (this.depthTier - 1) * 0.42;
    return {
      hp: base.hp * depthScale,
      dmg: base.dmg * (1 + (this.depthTier - 1) * 0.22),
      cd: Math.max(0.55, base.cd * Math.pow(0.92, this.depthTier - 1)),
    };
  }

  private stardustRewardMult(): number {
    const depthMult = 1 + (this.depthTier - 1) * 0.45;
    return DIFFICULTY_INFO[this.difficulty].rewardMult * this.metaFortuneMult * depthMult;
  }

  /** Smart auto-target finder for touch auto-aim */
  getAutoTarget(maxRange = 17.5): AutoTargetInfo | null {
    const p = this.player;
    let best: AutoTargetInfo | null = null;
    let bestScore = Infinity;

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
      if (!prop.alive || prop.kind !== 'brazier') continue;
      const d = Math.hypot(prop.x - p.x, prop.z - p.z);
      if (d > maxRange - 2) continue;
      let enemyNear = false;
      for (let j = 0; j < this.enemies.length; j++) {
        const e = this.enemies[j]!;
        if (!e.alive || e.falling) continue;
        if (Math.hypot(e.x - prop.x, e.z - prop.z) < 3.6) {
          enemyNear = true;
          break;
        }
      }
      if (!enemyNear) continue;
      const score = d - 2.0;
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

  /** Pick 1 of 3 combat upgrades, OR pass -1 to choose Shrine Heal (+38 HP instead of an upgrade!) */
  pickUpgrade(index: number): boolean {
    if (this.phase !== 'choosing_upgrade') return false;

    const fromChest = this.pendingChestUpgrade;
    this.pendingChestUpgrade = false;

    if (index === -1) {
      // Risk/Reward choice: sacrifice offensive card to restore precious HP!
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 38);
      this.upgradeChoices = [];
      if (fromChest) {
        this.phase = 'combat';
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
      // Progressive In-Run Weapon Unlock OR Overclock Evolution (T1 -> T2 -> T3), strictly preserving permanent rarity!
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

    // Small breather heal on clearing an island so picking fun build cards feels great!
    if (!fromChest) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 15);
    }

    this.upgradeChoices = [];
    if (fromChest) {
      this.phase = 'combat';
      this.bannerText = choice.def.weaponId
        ? `${choice.def.name} T${appliedLevel}`
        : `${choice.def.name} Lv.${appliedLevel}`;
      this.bannerTimer = 2.0;
    } else {
      this.unlockNextBridge();
    }
    this.pendingEvents.push({ type: 'upgrade_picked', upgradeId: id, level: appliedLevel });
    return true;
  }

  private unlockNextBridge(): void {
    const nextStage = Math.min(TOTAL_STAGES, this.stageIndex + 1);
    this.unlockedStage = Math.max(this.unlockedStage, nextStage);
    this.phase = 'bridge_open';

    const bridge = this.map.bridges.find((b) => b.fromStage === this.stageIndex);
    if (bridge) {
      this.pendingEvents.push({
        type: 'bridge_unlocked',
        bridgeId: bridge.id,
        x: bridge.gateX,
        z: bridge.gateZ,
        toStage: bridge.toStage,
      });
    }

    const targetZone = this.map.zones[nextStage - 1]!;
    this.bannerText = `绿光撤离门已亮 · 或过桥闯 ${targetZone.title}`;
    this.bannerTimer = 4.2;
  }

  /** Pin/unpin an item to lock it inside Safe Box */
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

  /** Drop an item from raid bag to make room */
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

  /** Field-equip a weapon looted during the raid to try it out immediately (never mutates permanent rarity/power)! */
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

  /** One-time Emergency Airdrop Revive (IAA Rewarded Ad Hook) to rescue your full raid backpack! */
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
    this.phase = this.getActiveZone().cleared ? 'bridge_open' : 'combat';
    this.bannerText = '应急空投复活 · 速保背包撤离!';
    this.bannerTimer = 2.8;
    this.pendingEvents.push({ type: 'emergency_revive_used', x: p.x, z: p.z });
    return true;
  }

  /** Compute exact permanent haul returned to Vault on Extraction vs Defeat */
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
    return { extracted, keptItems, lostItems, keptStardust, extractionBonusStardust, keptValue, lostValue };
  }

  private collectLootItem(item: GearItem, x: number, z: number): void {
    const p = this.player;
    const prevSafeUids = new Set(p.safeBox.map((it) => it.uid));
    const maxTotal = p.safeBoxSlots + p.backpackMaxSlots;
    const current = [...p.safeBox, ...p.backpack];

    if (current.length < maxTotal) {
      current.push(item);
    } else {
      // Bag full: swap out cheapest non-pinned item if new loot is worth more, else salvage for 50% stardust!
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

    // Auto-unlock 2nd weapon slot for in-run trial if player brought only 1 weapon (never mutates permanent rarity!)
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

  /** Rewarded-Ad Altar Reroll after free rerolls are exhausted (idempotency enforced by AuroraSession) */
  adRerollUpgrades(): boolean {
    if (this.phase !== 'choosing_upgrade') return false;
    const prevIds = new Set(this.upgradeChoices.map((c) => c.def.id));
    this.upgradeChoices = this.rollThreeUpgrades(prevIds);
    this.pendingEvents.push({ type: 'upgrade_rerolled' });
    return true;
  }

  /** Endless Depth Escalation: after beating Island 4 Boss, descend to Depth Tier +1 keeping upgrades! */
  descendToNextDepth(): void {
    this.depthTier++;
    const { map, props } = generateArchipelago(this.seed, this.depthTier);
    this.map = map;
    this.props = props;
    this.enemies.length = 0;
    this.projectiles.length = 0;
    this.craters.length = 0;
    this.blackHoles.length = 0;
    this.pickups.length = 0;
    this.pendingChestUpgrade = false;
    this.bridgeAmbushTriggered.clear();
    this.stageIndex = 1;
    this.unlockedStage = 1;
    this.player.x = 0;
    this.player.z = 3.8;
    this.player.vx = 0;
    this.player.vz = 0;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 30);
    this.player.dashCharges = this.player.maxDashCharges;
    this.player.rerollsRemaining++;
    this.activateZone(1);
    this.bannerText = `深层 · 第 ${this.depthTier} 层`;
    this.bannerTimer = 3.2;
    this.pendingEvents.push({ type: 'depth_descended', depthTier: this.depthTier });
  }

  private activateZone(stageIndex: number): void {
    const zone = this.map.zones[stageIndex - 1]!;
    zone.activated = true;
    this.stageIndex = stageIndex;
    this.waveInStage = 1;
    this.totalWavesInStage = stageIndex === TOTAL_STAGES ? 1 : 2;
    this.phase = 'combat';
    this.waveDelayTimer = 0;

    this.spawnZoneWave(zone, 1);

    // Spawn 2 Raid Supply Crates per island (riskier islands drop higher rarity gear!)
    const crateCount = stageIndex === TOTAL_STAGES ? 2 : 2;
    for (let c = 0; c < crateCount; c++) {
      const pos = this.findSafeSpawnInZone(zone, 4.2);
      this.spawnPickup('chest', pos.x, pos.z, stageIndex);
    }

    if (stageIndex === 1) {
      this.bannerText = '启明前哨 · 搜箱清敌开撤离门';
    } else if (stageIndex === 2) {
      this.bannerText = '熔釉双桥堡 · 中危蓝紫物资区';
    } else if (stageIndex === 3) {
      this.bannerText = '裂隙星环 · 高危紫金秘匣区';
    } else {
      this.bannerText = '赤铜巨坛 · 击杀巨像爆传世金装';
    }
    this.bannerTimer = 3.2;
    this.pendingEvents.push({ type: 'zone_entered', stageIndex, theme: zone.theme });
  }

  getHudViewModel(): HudViewModel {
    let aliveEnemies = 0;
    let aliveInStage = 0;
    let bossHp = 0;
    let bossMaxHp = 0;
    let bossStunned = false;
    let bossPhase2 = false;
    let bossStaggerHits = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (!e.alive) continue;
      aliveEnemies++;
      if (e.stageIndex === this.stageIndex) aliveInStage++;
      if (e.kind === 'boss') {
        bossHp = Math.ceil(e.hp);
        bossMaxHp = e.maxHp;
        bossStunned = e.stunTimer > 0;
        bossPhase2 = e.bossPhase2Triggered;
        bossStaggerHits = e.bossStaggerHits;
      }
    }

    let nearestParryOrbDist = 999;
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i]!;
      if (!pr.alive || pr.kind !== 'enemy_parryable') continue;
      const d = Math.hypot(pr.x - this.player.x, pr.z - this.player.z);
      if (d < nearestParryOrbDist) nearestParryOrbDist = d;
    }

    let lockedGateWorldPos: { x: number; z: number; remaining: number } | null = null;
    if (this.phase === 'combat' && this.stageIndex < TOTAL_STAGES) {
      const lockedBridge = this.map.bridges.find((b) => b.fromStage === this.stageIndex && this.unlockedStage < b.toStage);
      if (lockedBridge) {
        const distGate = Math.hypot(this.player.x - lockedBridge.gateX, this.player.z - lockedBridge.gateZ);
        if (distGate < 9.5) {
          const remainingWaves = Math.max(0, this.totalWavesInStage - this.waveInStage);
          lockedGateWorldPos = {
            x: lockedBridge.gateX,
            z: lockedBridge.gateZ,
            remaining: Math.max(1, aliveInStage) + remainingWaves * 5,
          };
        }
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

    return {
      phase: this.phase,
      depthTier: this.depthTier,
      difficulty: this.difficulty,
      weapon: this.player.weapon,
      weaponOverclockTier: this.player.weaponOverclockTiers[this.player.weapon],
      unlockedWeapons: [...this.player.unlockedWeapons],
      weaponOverclockTiers: { ...this.player.weaponOverclockTiers },
      weaponPermanentRarity: this.player.weaponPermanentRarities[this.player.weapon],
      weaponPermanentRarities: { ...this.player.weaponPermanentRarities },
      stageIndex: this.stageIndex,
      unlockedStage: this.unlockedStage,
      totalStages: TOTAL_STAGES,
      stageTitle: this.getActiveZone().title,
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
      bossHp,
      bossMaxHp,
      bossName: bossMaxHp > 0 ? `赤铜星轨巨像 · 深层 ${this.depthTier}` : '',
      bossStunned,
      bossPhase2,
      bossStaggerHits,
      upgradeChoices: this.upgradeChoices,
      ownedUpgrades,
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
      extracting: this.extractionTimer > 0.01,
      extractionProgress: Math.min(1, this.extractionTimer / EXTRACTION_DURATION),
      extractionSecondsLeft: Math.max(0, EXTRACTION_DURATION - this.extractionTimer),
      activePortalStage: this.getNearestActivePortalStage(),
      emergencyReviveAvailable: !this.player.emergencyReviveUsed,
    };
  }

  private getNearestActivePortalStage(): number {
    let bestStage = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.map.zones.length; i++) {
      const z = this.map.zones[i]!;
      if (!z.portal.active) continue;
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

    this.updatePlayer(safeDt, input);
    this.updateActiveSlashSweep();
    this.updateBlackHoles(safeDt);
    this.updateProjectiles(safeDt);
    this.updateEnemies(safeDt);
    this.updatePickups(safeDt);
    this.updatePropsAndCraters(safeDt);
    this.updateZoneProgression(safeDt);
    this.updateExtractionPortal(safeDt);
  }

  private updateExtractionPortal(dt: number): void {
    if (this.phase !== 'combat' && this.phase !== 'bridge_open') {
      this.extractionTimer = 0;
      this.extractingPortalStage = 0;
      return;
    }
    const p = this.player;
    let insideStage = 0;
    for (let i = 0; i < this.map.zones.length; i++) {
      const portal = this.map.zones[i]!.portal;
      if (!portal.active) continue;
      if (Math.hypot(p.x - portal.x, p.z - portal.z) <= portal.radius + 0.72) {
        insideStage = portal.stageIndex;
        break;
      }
    }
    if (insideStage > 0) {
      this.extractingPortalStage = insideStage;
      this.extractionTimer += dt;
      if (this.extractionTimer >= EXTRACTION_DURATION) {
        this.extractionTimer = EXTRACTION_DURATION;
        this.phase = 'extracted';
        const settlement = this.getRaidSettlement();
        this.pendingEvents.push({
          type: 'extraction_complete',
          stageIndex: insideStage,
          keptCount: settlement.keptItems.length,
          totalValue: settlement.keptValue,
        });
        this.pendingEvents.push({ type: 'run_ended', victory: true, extracted: true });
      }
    } else if (this.extractionTimer > 0) {
      this.extractionTimer = Math.max(0, this.extractionTimer - dt * 2.4);
      if (this.extractionTimer === 0) this.extractingPortalStage = 0;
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

    // Earned temp parry-shield gently decays instead of free auto-regeneration!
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
        // Manual drag-aiming uses crisp 4-deg assist; quick-tap auto-aim uses 14-deg assist!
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

    // Coherent 0ms Dash-Slash & Parry (respects dragged slash direction if provided!)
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

    // Delayed Bridge Ambush: triggers ONLY when player actively steps onto an unlocked bridge (cleared islands stay 100% safe!)
    for (let bi = 0; bi < this.map.bridges.length; bi++) {
      const br = this.map.bridges[bi]!;
      if (this.unlockedStage < br.toStage || this.bridgeAmbushTriggered.has(br.id)) continue;
      const bdx = br.x2 - br.x1;
      const bdz = br.z2 - br.z1;
      const blen = Math.hypot(bdx, bdz) || 1;
      const ux = bdx / blen;
      const uz = bdz / blen;
      const rx = p.x - br.x1;
      const rz = p.z - br.z1;
      const along = rx * ux + rz * uz;
      const across = Math.abs(rx * -uz + rz * ux);
      if (along > 2.2 && along < blen - 1.5 && across <= br.halfWidth + 0.8) {
        this.bridgeAmbushTriggered.add(br.id);
        const mx = br.x1 + bdx * 0.66;
        const mz = br.z1 + bdz * 0.66;
        const fx = br.x1 + bdx * 0.86;
        const fz = br.z1 + bdz * 0.86;
        this.spawnOneEnemy(br.toStage === 2 ? 'roller' : 'bomber', mx, mz, br.toStage, false, 0.55, 0);
        this.spawnOneEnemy(br.toStage === 4 ? 'sentinel' : 'sniper', fx, fz, br.toStage, false, 0.55, 1);
        this.bannerText = '桥面伏兵来袭！';
        this.bannerTimer = 1.8;
      }
    }

    // Check seamlessly walking across a bridge onto the next unlocked island!
    const zoneNow = getZoneIndexAt(this.map, p.x, p.z);
    if (zoneNow > 0 && zoneNow <= this.unlockedStage) {
      const z = this.map.zones[zoneNow - 1]!;
      if (!z.activated) {
        this.activateZone(zoneNow);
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

    const bx = rawX * 0.45 + bestX * 0.55;
    const bz = rawZ * 0.45 + bestZ * 0.55;
    const bLen = Math.hypot(bx, bz) || 1;
    return { x: bx / bLen, z: bz / bLen };
  }

  private resolvePlayerPosition(nx: number, nz: number): { x: number; z: number } {
    let x = nx;
    let z = nz;
    const playerRadius = 0.56;

    // Collide with alive props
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

    // Collide with decorative bonsais across all unlocked zones
    for (let zi = 0; zi < this.map.zones.length; zi++) {
      const zone = this.map.zones[zi]!;
      if (zone.stageIndex > this.unlockedStage) continue;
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

    // Universal Archipelago SDF Anti-Slip Edge Clamp (works seamlessly on islands, bridges & inner holes!)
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

  /** 3 Distinct Weapons with Real T1 -> T2 -> T3 Mechanical Evolutions! */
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
      const tierExtra = tier >= 2 ? 2 : 0; // T2 Dragon-Breath 7 pellets!
      const extra = tierExtra + (multiLvl >= 2 ? 4 : multiLvl === 1 ? 2 : 0);
      const count = 5 + extra;
      const spreadSpan = 0.48 + extra * 0.05;
      const dmg = Math.max(
        6,
        Math.round(((multiLvl >= 2 ? 7 : multiLvl === 1 ? 9 : 11) + (tier >= 3 ? 2 : tier === 2 ? 1 : 0)) * gearDmgMult),
      );
      const knock = tier >= 2 ? 20.5 : 17.0;
      const procCoeff = 0.25;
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
        });
      }
      // T3 Awakened Shotgun: close-range Star-Blast cone shockwave launches entire packs off cliffs!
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
          maxLife: 0.34,
          alive: true,
          bouncesLeft: ricochetBounces,
          piercesLeft: 4 + (tier >= 2 ? 2 : 0),
          procCoeff: 0.9,
          lastHitId: -1,
        });
        const beamLen = this.traceBeamLength(sx, sz, dirX, dirZ, 18.5);
        const ex = sx + dirX * beamLen;
        const ez = sz + dirZ * beamLen;
        this.pendingEvents.push({
          type: 'rail_beam',
          x1: sx,
          y1: 0.84,
          z1: sz,
          x2: ex,
          y2: 0.84,
          z2: ez,
        });
        // T3 Awakened Railgun: mini implosion blast at beam endpoint!
        if (tier >= 3 && i === 0) {
          this.detonateShockwave(ex, ez, 3.0, 22, 16, false);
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
    } else {
      // Spark Pistol: T1 Precision -> T2 Twin Parallel Bolts -> T3 Overcharge Homing Star-Split!
      p.fireCooldown = (tier >= 2 ? 0.14 : 0.148) * odMult;
      const overcharge = p.shotCounter % 4 === 0;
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
          });
        }
      }
      // T3 Awakened Pistol: every 4th overcharge splits 2 Homing Star Missiles!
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

  private startDashSlash(dirX: number, dirZ: number): void {
    const p = this.player;
    const galeLvl = this.getUpgradeLevel('gale_slash');

    p.dashCharges = Math.max(0, p.dashCharges - 1);
    if (p.dashCooldown <= 0) {
      p.dashCooldown = p.dashMaxCooldown;
    }

    p.facingX = dirX;
    p.facingZ = dirZ;
    p.aimX = dirX;
    p.aimZ = dirZ;

    p.dashTimer = 0.14;
    // Tighter skill-based i-frames (0.17s) & golden parry timing (0.19s)!
    p.invulnTimer = 0.17;
    p.parryWindowTimer = 0.19;
    p.slashAnimTimer = galeLvl > 0 ? 0.24 : 0.2;
    p.slashDuration = 0.09;
    p.slashActiveTimer = p.slashDuration;
    p.slashHeavy = galeLvl > 0;
    p.slashRange = 3.45 * (galeLvl >= 2 ? 1.6 : galeLvl === 1 ? 1.38 : 1.0);
    p.slashAngle = Math.atan2(dirZ, dirX);

    this.slashHitEnemies.clear();
    this.slashHitProps.clear();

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

    this.checkParryWindow();
  }

  private updateActiveSlashSweep(): void {
    const p = this.player;
    if (p.slashActiveTimer <= 0) return;

    const progress = 1 - p.slashActiveTimer / Math.max(0.001, p.slashDuration);
    const galeLvl = this.getUpgradeLevel('gale_slash');
    const halfArc = ((galeLvl >= 2 ? 88 : galeLvl === 1 ? 80 : 74) * Math.PI) / 180;
    const sweepFront = -halfArc + progress * (halfArc * 2.15);
    const range = p.slashRange;
    const knockMult = galeLvl >= 2 ? 1.95 : galeLvl === 1 ? 1.6 : 1.0;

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
        const nx = dist > 0.01 ? dx / dist : Math.cos(p.slashAngle);
        const nz = dist > 0.01 ? dz / dist : Math.sin(p.slashAngle);
        this.damageProp(prop, galeLvl > 0 ? 72 : 44, nx, nz, 1.35);
        if (!prop.alive) landedHit = true;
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
        const nx = dist > 0.01 ? dx / dist : Math.cos(p.slashAngle);
        const nz = dist > 0.01 ? dz / dist : Math.sin(p.slashAngle);
        const dmg = galeLvl >= 2 ? 42 : galeLvl === 1 ? 36 : 30;
        // Bombers get launched extra far like living bowling bombs!
        const bomberBoost = e.kind === 'bomber' ? 1.45 : 1.0;
        const knock = 23.0 * knockMult * bomberBoost;
        this.hitEnemy(e, dmg, nx, nz, knock, true, galeLvl > 0);
        if (this.hasUpgrade('chain_lightning')) {
          this.triggerChainLightning(e, this.getUpgradeLevel('chain_lightning') >= 2 ? 18 : 13, 1.0);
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
   * SMART HARDCORE PARRY RULE:
   * - ONLY bright cyan-gold heavy orbs (`enemy_parryable`) can be parried & reflected!
   * - Red bullets & sniper lances CANNOT be cut or parried -> MUST dodge or use pillar cover!
   * - Reflected golden orbs SMART-SNAP straight at the Boss / nearest live enemy so sideways dodge-parries ALWAYS hit!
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

      // Smart reflect vector: lock onto Boss first, else nearest Sentinel/Sniper/enemy within 24m!
      let refX = p.aimX;
      let refZ = p.aimZ;
      let bestScore = Infinity;
      for (let j = 0; j < this.enemies.length; j++) {
        const e = this.enemies[j]!;
        if (!e.alive || e.falling || e.spawnTimer > 0) continue;
        const ed = Math.hypot(e.x - p.x, e.z - p.z);
        if (ed > 24) continue;
        const score = e.kind === 'boss' ? ed - 14 : e.kind === 'sentinel' ? ed - 5 : ed;
        if (score < bestScore) {
          bestScore = score;
          const inv = 1 / Math.max(0.01, ed);
          refX = (e.x - p.x) * inv;
          refZ = (e.z - p.z) * inv;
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
      proj.maxLife = 1.45;
      proj.bouncesLeft = 0;
      proj.piercesLeft = 0;
      proj.procCoeff = 1.0;
      proj.lastHitId = -1;

      // Earned temp parry shield + clutch HP recovery + dash charge refund + Overdrive burst!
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
      if (novaLvl > 0) {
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

  private throwShockGrenade(manualTargetX?: number, manualTargetZ?: number): void {
    const p = this.player;
    p.tacticalCooldown = p.tacticalMaxCooldown;
    const flightTime = 0.54;
    let tx = p.x + p.aimX * 6.8;
    let tz = p.z + p.aimZ * 6.8;
    if (manualTargetX !== undefined && manualTargetZ !== undefined) {
      // Exact dragged aiming landing point (clamped within throw reach!)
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
    // Exact upward vy so grenade starts at y=1.08 and lands at y=0.25 after flightTime under g=19.5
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
        this.damagePlayer(Math.round(26 * this.diffMult().dmg));
      }
    }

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
        // Eject captured enemies OUTWARD toward the nearest cliff / chasm / bridge edge using exact SDF gradient!
        const { nx, nz } = getArchipelagoInwardNormal(this.map, bh.x, bh.z, this.unlockedStage);
        const outX = -nx;
        const outZ = -nz;
        const collapseDmg = bhLvl >= 2 ? 64 : 42;
        const collapseKnock = bhLvl >= 2 ? 34 : 27;

        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j]!;
          if (!e.alive || e.falling) continue;
          const dist = Math.hypot(e.x - bh.x, e.z - bh.z);
          if (dist < bh.radius * 0.92) {
            this.hitEnemy(e, collapseDmg, outX, outZ, collapseKnock, true, true);
          }
        }
        this.detonateShockwave(bh.x, bh.z, bhLvl >= 2 ? 5.2 : 4.2, 24, 16);
        this.blackHoles.splice(i, 1);
      }
    }
  }

  private damageProp(prop: PropEntity, amount: number, dirX: number, dirZ: number, power: number): void {
    if (!prop.alive) return;
    prop.hp -= amount;
    prop.hitFlash = 0.11;
    prop.hitDirX = dirX;
    prop.hitDirZ = dirZ;

    const ratio = prop.hp / prop.maxHp;
    prop.damageStage = ratio <= 0.34 ? 2 : ratio <= 0.67 ? 1 : 0;

    if (prop.hp <= 0) {
      prop.alive = false;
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

      if (prop.kind === 'pillar' || prop.kind === 'parapet') {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.022);
      }
      if (prop.kind === 'brazier') {
        const chainBonus = this.getUpgradeLevel('explosive_chain') >= 2 ? 1.35 : 1.0;
        this.detonateShockwave(prop.x, prop.z, 4.7 * chainBonus, 74, 28);
      }
      if (prop.kind === 'jar') {
        // Smashing porcelain urns actually pays off! Drops emerald Heal Orbs when hurt + Stardust!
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
    const vulnMult = e.kind === 'boss' && e.stunTimer > 0 ? 1.5 : 1.0;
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
      crit: crit || vulnMult > 1,
    });

    // Boss Phase 2 at <= 55% HP!
    if (e.kind === 'boss' && !e.bossPhase2Triggered && e.hp > 0 && e.hp <= e.maxHp * 0.55) {
      e.bossPhase2Triggered = true;
      this.pendingEvents.push({ type: 'boss_phase2', x: e.x, z: e.z });
      this.bannerText = 'Boss 狂暴!';
      this.bannerTimer = 2.6;
      const z4 = this.map.zones[3]!;
      this.spawnOneEnemy('bomber', z4.cx - 8.5, z4.cz + 4.0, 4, false);
      this.spawnOneEnemy('bomber', z4.cx + 8.5, z4.cz + 4.0, 4, false);
      this.spawnOneEnemy('sniper', z4.cx - 12.0, z4.cz - 8.0, 4, false);
      this.spawnOneEnemy('sniper', z4.cx + 12.0, z4.cz - 8.0, 4, false);
    }

    if (e.hp <= 0) {
      // Cinematic cliff-launch grace!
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
      // Pop physical magnetic loot orbs & permanent gear drops on the floor!
      if (e.kind === 'boss') {
        // Boss Jackpot Fountain: 3 guaranteed Rare/Epic/Legendary permanent items + Stardust shower!
        for (let b = 0; b < 3; b++) {
          const loot = rollLootItem(this.rng, 4, 'boss', this.difficulty, {
            uid: this.nextDropUid(),
            trackedWeaponId: this.trackedWeaponId,
          });
          this.spawnLootPickup(loot, e.x, e.z);
          this.spawnPickup('stardust', e.x, e.z, Math.round(22 * rewardMult));
        }
      } else {
        this.spawnPickup('stardust', e.x, e.z, Math.max(4, Math.round(stardustGain * 0.42)));
        const lootChance = e.isElite || e.kind === 'sentinel' ? 0.58 : 0.2;
        if (this.rng.next() < lootChance) {
          const loot = rollLootItem(this.rng, e.stageIndex, 'enemy', this.difficulty, {
            uid: this.nextDropUid(),
            trackedWeaponId: this.trackedWeaponId,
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

      // Killing a bomber blows up its neighboring allies (tactical bowling bomb!)
      if (e.kind === 'bomber') {
        this.detonateShockwave(e.x, e.z, 4.4, 70, 26, false);
      }

      const expLvl = this.getUpgradeLevel('explosive_chain');
      if (expLvl > 0 && e.kind !== 'boss') {
        this.detonateShockwave(e.x, e.z, expLvl >= 2 ? 4.2 : 3.2, expLvl >= 2 ? 34 : 24, 18);
      }
    }
  }

  private updateProjectiles(dt: number): void {
    const p = this.player;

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
            this.pendingEvents.push({ type: 'black_hole_open', x: proj.x, z: proj.z, radius: bhRadius });
          } else {
            this.detonateShockwave(proj.x, proj.z, 4.5, proj.damage, proj.knockback);
          }
        }
        continue;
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

      proj.x += proj.vx * dt;
      proj.z += proj.vz * dt;
      if (proj.life >= proj.maxLife) {
        proj.alive = false;
        continue;
      }

      const speed = Math.hypot(proj.vx, proj.vz) || 1;
      const dirX = proj.vx / speed;
      const dirZ = proj.vz / speed;

      // Collide with destructible props
      if (proj.kind !== 'player_missile') {
        let hitProp = false;
        for (let j = 0; j < this.props.length; j++) {
          const prop = this.props[j]!;
          if (!prop.alive) continue;
          const dx = proj.x - prop.x;
          const dz = proj.z - prop.z;
          const r = proj.radius + prop.radius;
          if (dx * dx + dz * dz <= r * r) {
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
            if (proj.kind === 'player_overcharge' && this.hasUpgrade('explosive_chain')) {
              const expLvl = this.getUpgradeLevel('explosive_chain');
              this.detonateShockwave(proj.x, proj.z, expLvl >= 2 ? 3.8 : 3.0, 22, 16);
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
        proj.kind === 'player_missile' ||
        proj.kind === 'reflected_siege';

      if (isPlayerProj) {
        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j]!;
          if (!e.alive || e.falling || e.spawnTimer > 0 || e.id === proj.lastHitId) continue;
          const dx = proj.x - e.x;
          const dz = proj.z - e.z;
          const r = proj.radius + e.radius;
          if (dx * dx + dz * dz <= r * r) {
            const isSiege = proj.kind === 'reflected_siege';
            const isOver = proj.kind === 'player_overcharge' || proj.kind === 'player_rail';

            if (isSiege && e.kind === 'boss') {
              e.bossStaggerHits++;
              if (e.bossStaggerHits >= 2) {
                e.bossStaggerHits = 0;
                e.stunTimer = 3.5;
                e.telegraphTimer = 0;
                e.bossTelegraphKind = 'none';
                this.bannerText = 'Boss 破防!';
                this.bannerTimer = 2.6;
                this.pendingEvents.push({ type: 'boss_stunned', x: e.x, y: 2.2, z: e.z });
              } else {
                this.bannerText = '核心破防 1/2';
                this.bannerTimer = 2.0;
              }
            }

            this.hitEnemy(e, proj.damage, dirX, dirZ, proj.knockback, isSiege || proj.kind === 'player_rail', isSiege || isOver);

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
            if (isSiege) {
              this.detonateShockwave(proj.x, proj.z, 3.6, 32, 22);
            }

            // Railgun / Overcharge piercing through lines of enemies on bridges!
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
        // Enemy projectiles hurt player unless inside timed dash i-frames!
        // Note: parryWindowTimer ONLY protects against enemy_parryable (already reflected in checkParryWindow)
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

  private damagePlayer(amount: number): void {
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
    });
    this.pendingEvents.push({ type: 'loot_dropped', item, x: px, z: pz });
  }

  private spawnPickup(kind: PickupKind, x: number, z: number, value: number): void {
    const safe = this.clampToWalkableGround(x, z, 0.9);
    const px = safe.x;
    const pz = safe.z;
    const ang = this.rng.range(0, Math.PI * 2);
    const spd = kind === 'chest' ? 0 : this.rng.range(1.8, 3.6);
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
    });
  }

  private updatePickups(dt: number): void {
    const p = this.player;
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

      const collectDist = item.kind === 'chest' ? 1.65 : 1.2;
      if (dist <= collectDist && (item.kind !== 'chest' || item.age > 0.35) && (item.kind !== 'loot' || item.age > 0.25)) {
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
        } else if (item.kind === 'chest') {
          // Raid Supply Crate bursts open into physical permanent Gear Loot + Stardust (zero modal interruption!)
          this.pendingEvents.push({ type: 'chest_opened', x: item.x, z: item.z });
          const crateStage = Math.max(1, Math.min(4, item.value || this.stageIndex));
          const dropCount = crateStage >= 3 ? 2 : 1;
          for (let d = 0; d < dropCount; d++) {
            const gear = rollLootItem(this.rng, crateStage, 'crate', this.difficulty, {
              uid: this.nextDropUid(),
              trackedWeaponId: this.trackedWeaponId,
            });
            this.spawnLootPickup(gear, item.x, item.z);
          }
          this.spawnPickup('stardust', item.x, item.z, Math.round((12 + crateStage * 7) * this.stardustRewardMult()));
        }
        this.pickups.splice(i, 1);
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
      e.stunTimer = Math.max(0, e.stunTimer - dt);
      e.microStunTimer = Math.max(0, e.microStunTimer - dt);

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
          // Cliff executions reward a clutch Heal Orb + chance for Loot near the player!
          if (this.player.hp < this.player.maxHp * 0.88) {
            this.spawnPickup('heal', this.player.x + (e.x - this.player.x) * 0.25, this.player.z + (e.z - this.player.z) * 0.25, 14);
          }
          if (this.rng.next() < (e.isElite || e.kind === 'sentinel' ? 0.58 : 0.22)) {
            const loot = rollLootItem(this.rng, e.stageIndex, 'enemy', this.difficulty, {
              uid: this.nextDropUid(),
              trackedWeaponId: this.trackedWeaponId,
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

      if (e.y > 0 || e.vy > 0) {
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
      if (speed > 0.25 && e.y <= 0.1) e.walkCycle += dt * speed * 1.4;

      if (e.kind === 'boss') continue;

      // Domino bowling impact (knocking a Bomber into other enemies detonates it!)
      if (speed > 9.0) {
        for (let j = 0; j < this.enemies.length; j++) {
          if (i === j) continue;
          const other = this.enemies[j]!;
          if (!other.alive || other.falling || other.kind === 'boss') continue;
          const dx = other.x - e.x;
          const dz = other.z - e.z;
          const minD = e.radius + other.radius;
          if (dx * dx + dz * dz < minD * minD) {
            if (e.kind === 'bomber' && e.stunTimer > 0) {
              // Living bowling bomb!
              e.alive = false;
              this.player.kills++;
              this.player.stardust += 18;
              this.detonateShockwave(e.x, e.z, 4.8, 76, 28, false);
              break;
            }
            const d = Math.hypot(dx, dz) || 0.01;
            const nx = dx / d;
            const nz = dz / d;
            other.vx += nx * speed * 0.92;
            other.vz += nz * speed * 0.92;
            other.vy = Math.max(other.vy, 4.8);
            other.stunTimer = Math.max(other.stunTimer, 0.42);
            other.hitFlash = 0.12;
            e.vx *= 0.55;
            e.vz *= 0.55;
          }
        }
      }
      if (!e.alive) continue;

      // Prop collisions & high-impact Wall Slam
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
          if (speed > 12.0 && prop.kind !== 'pillar') {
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

      // Universal Archipelago Abyss Drop (outer rim, bridge sides, AND central holes on Island 2 & 3!)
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
    const desiredSpeed = 5.0;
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

  /** NEW Enemy — Volatile Kiln Bomber: rushes player -> arms 0.55s fuse -> explodes! Or slash into allies! */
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
    const desiredSpeed = 5.6;
    const blend = Math.min(1, 6.2 * dt);
    e.vx += ((avoid.x / sLen) * desiredSpeed - e.vx) * blend;
    e.vz += ((avoid.z / sLen) * desiredSpeed - e.vz) * blend;

    if (distP < 2.8) {
      e.bomberFuse = 0.56;
      e.telegraphDuration = 0.56;
      e.telegraphTimer = 0.56;
    }
  }

  /** NEW Enemy — Void Rail Sniper: projects crimson tracking laser (0.85s) -> locks (0.22s) -> piercing bolt! */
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
      // Track player until final 0.24s lock phase (fair sideways dodge telegraph!)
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

    // Keep long sniper distance (11–14m)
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
    e.vx += ((avoid.x / len) * 3.1 - e.vx) * Math.min(1, 5 * dt);
    e.vz += ((avoid.z / len) * 3.1 - e.vz) * Math.min(1, 5 * dt);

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
    const desiredSpeed = e.kind === 'sentinel' ? 2.9 : 3.4;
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

  /** Grand Citadel Boss: 4 terrifying patterns + Phase 2 summons & dual-ring storm */
  private updateBossBehavior(e: EnemyState, dt: number, distP: number, dirPx: number, dirPz: number): void {
    if (e.stunTimer > 0) {
      e.vx *= Math.pow(0.05, dt);
      e.vz *= Math.pow(0.05, dt);
      e.bossTelegraphKind = 'none';
      return;
    }

    const dm = this.diffMult();
    e.facingX = dirPx;
    e.facingZ = dirPz;
    const phase2 = e.bossPhase2Triggered;
    const speed = phase2 ? 3.5 : 2.5;
    const tvx = distP > 5.5 && e.telegraphTimer <= 0 ? dirPx * speed : 0;
    const tvz = distP > 5.5 && e.telegraphTimer <= 0 ? dirPz * speed : 0;
    e.vx += (tvx - e.vx) * Math.min(1, 3.8 * dt);
    e.vz += (tvz - e.vz) * Math.min(1, 3.8 * dt);

    e.attackCooldown -= dt;
    if (e.telegraphTimer > 0) {
      e.telegraphTimer -= dt;
      if (e.telegraphTimer <= 0) {
        const kind = e.bossTelegraphKind;
        e.bossTelegraphKind = 'none';
        const baseA = Math.atan2(dirPz, dirPx);

        if (kind === 'fan') {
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
          // Phase 2 dual-ring expanding storm (fast inner ring + slower offset outer ring!)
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
      const cycle: BossTelegraphKind[] = phase2
        ? ['fan', 'golden', 'slam', 'ring_storm']
        : ['fan', 'golden', 'slam'];
      const pat = cycle[e.bossPatternIndex % cycle.length]!;
      e.bossPatternIndex++;
      const nextKind: BossTelegraphKind = distP < 4.8 && pat !== 'golden' ? 'slam' : pat;
      e.bossTelegraphKind = nextKind;
      e.telegraphDuration = nextKind === 'slam' ? 0.78 : nextKind === 'golden' ? 0.62 : 0.52;
      e.telegraphTimer = e.telegraphDuration;
      e.attackCooldown = (phase2 ? 1.55 : 2.05) * dm.cd;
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

    let aliveInStage = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (e.alive && e.stageIndex === this.stageIndex) aliveInStage++;
    }
    if (aliveInStage > 0) return;

    const zone = this.getActiveZone();
    this.waveDelayTimer += dt;
    if (this.waveInStage < this.totalWavesInStage) {
      if (this.waveDelayTimer === dt) {
        this.bannerText = '增援来袭';
        this.bannerTimer = 1.4;
        // Island 2 & Island 3 drop a glowing Star Reliquary Chest after Wave 1 (5 total upgrades per run!)
        if (zone.stageIndex === 2 || zone.stageIndex === 3) {
          const chestPos = this.findSafeSpawnInZone(zone, 3.0);
          this.spawnPickup('chest', chestPos.x, chestPos.z, 1);
          this.bannerText = '星穹宝箱降临!';
          this.bannerTimer = 2.0;
        }
      }
      if (this.waveDelayTimer >= 1.5) {
        this.waveDelayTimer = 0;
        this.waveInStage++;
        this.spawnZoneWave(zone, this.waveInStage);
      }
    } else {
      zone.cleared = true;
      // Clear lingering enemy bullets immediately so cleared island feels 100% safe!
      for (let pi = this.projectiles.length - 1; pi >= 0; pi--) {
        const pr = this.projectiles[pi]!;
        if (pr.kind === 'enemy_orb' || pr.kind === 'enemy_parryable' || pr.kind === 'enemy_sniper') {
          this.projectiles.splice(pi, 1);
        }
      }
      // Activate this Island's Emerald Extraction Portal so player can choose: Extract Safely OR Push Deeper!
      if (!zone.portal.active) {
        zone.portal.active = true;
        this.pendingEvents.push({
          type: 'portal_activated',
          stageIndex: zone.stageIndex,
          x: zone.portal.x,
          z: zone.portal.z,
        });
      }
      if (this.stageIndex >= TOTAL_STAGES) {
        if (this.waveDelayTimer >= 0.45) {
          this.waveDelayTimer = 0;
          this.phase = 'bridge_open';
          this.bannerText = '巨像陨落！拾取传世金装 → 踩撤离门带回';
          this.bannerTimer = 5.0;
        }
      } else if (this.waveDelayTimer >= 0.65) {
        this.waveDelayTimer = 0;
        this.offerUpgrades();
      }
    }
  }

  private offerUpgrades(): void {
    this.upgradeOfferSeq += 1;
    this.upgradeChoices = this.rollThreeUpgrades(new Set());
    this.phase = 'choosing_upgrade';
    this.projectiles.length = 0;
  }

  private rollThreeUpgrades(excludeIds: Set<UpgradeId>): UpgradeChoiceView[] {
    const ownedArchetypes = new Set<UpgradeArchetype>();
    for (let i = 0; i < this.player.upgrades.length; i++) {
      ownedArchetypes.add(getUpgradeDef(this.player.upgrades[i]!).archetype);
    }

    const picked: UpgradeChoiceView[] = [];

    // Slot 1: In-run Weapon Overclock (T1->T2->T3). When player brings a permanent vault loadout,
    // ONLY offer evolutions for carried loadout weapons (no jarring unequipped T1 "new gun" popups!).
    const weaponCandidates = UPGRADE_CATALOG.filter((def) => {
      if (!def.weaponId || excludeIds.has(def.id)) return false;
      const unlocked = this.player.unlockedWeapons.includes(def.weaponId);
      if (!unlocked) return !this.hasExplicitLoadout;
      return this.player.weaponOverclockTiers[def.weaponId] < 3;
    });

    if (weaponCandidates.length > 0) {
      // Favor unlocking a new weapon early OR evolving currently equipped weapon!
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

    // Slots 2 & 3: Build Archetype Cards (with resonance bias!)
    const pickedIds = new Set<UpgradeId>(picked.map((p) => p.def.id));
    const buildCandidates = UPGRADE_CATALOG.filter(
      (def) => !def.weaponId && this.getUpgradeLevel(def.id) < 2 && !excludeIds.has(def.id) && !pickedIds.has(def.id),
    );
    const pool =
      buildCandidates.length >= 2
        ? buildCandidates
        : UPGRADE_CATALOG.filter((def) => !def.weaponId && this.getUpgradeLevel(def.id) < 2 && !pickedIds.has(def.id));

    const remaining = [...pool];
    while (picked.length < 3 && remaining.length > 0) {
      let totalWeight = 0;
      const weights: number[] = [];
      for (let i = 0; i < remaining.length; i++) {
        const def = remaining[i]!;
        const w = ownedArchetypes.has(def.archetype) ? 2.2 : 1.0;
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
      picked.push({
        def,
        nextLevel,
        desc: nextLevel === 2 ? def.descLv2 : def.descLv1,
        isSynergy: ownedArchetypes.has(def.archetype),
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
      if (!hitProp) return { x: sx, z: sz };
    }
    return { x: zone.cx, z: zone.cz - (zone.shape === 'ring' ? 12.5 : 5.5) };
  }

  private spawnZoneWave(zone: IslandZone, waveInStage: number): void {
    const dm = this.diffMult();
    if (zone.stageIndex === TOTAL_STAGES) {
      // Grand Boss Citadel Encounter!
      const bossMaxHp = Math.round(1100 * dm.hp);
      this.enemies.push({
        id: this.nextEntityId++,
        stageIndex: 4,
        kind: 'boss',
        isElite: true,
        x: zone.cx,
        y: 0,
        z: zone.cz - 4.0,
        vx: 0,
        vy: 0,
        vz: 0,
        radius: 1.95,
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
      this.spawnOneEnemy('roller', zone.cx - 7.5, zone.cz + 2.5, 4, false, 0.72, 0);
      this.spawnOneEnemy('roller', zone.cx + 7.5, zone.cz + 2.5, 4, false, 0.72, 1);
      this.spawnOneEnemy('sniper', zone.cx - 11.5, zone.cz - 9.0, 4, false, 0.82, 2);
      if (this.difficulty === 'abyss') {
        this.spawnOneEnemy('sentinel', zone.cx + 11.0, zone.cz - 7.0, 4, true, 0.9, 3);
      }
      return;
    }

    // Island 1 Wave 1: Fair, readable 4-enemy opener on Standard (breathing room to orient!), snappy on Hardcore/Abyss!
    if (zone.stageIndex === 1 && waveInStage === 1) {
      const isStd = this.difficulty === 'standard';
      const delay = isStd ? 0.95 : 0.3;
      const extraStagger = isStd ? 2 : 0;
      this.spawnOneEnemy('roller', isStd ? 11.8 : 10.5, isStd ? 2.4 : 3.2, 1, false, delay, 0 + extraStagger);
      this.spawnOneEnemy('roller', isStd ? 9.2 : 7.8, isStd ? -6.2 : -4.6, 1, false, delay, 1 + extraStagger);
      this.spawnOneEnemy('prism', isStd ? -7.2 : -5.4, isStd ? -8.6 : -7.2, 1, false, delay, 2 + extraStagger);
      this.spawnOneEnemy('sentinel', 2.2, isStd ? -11.4 : -9.8, 1, this.difficulty === 'abyss', delay, 3 + extraStagger);
      if (this.difficulty === 'abyss') {
        this.spawnOneEnemy('bomber', -9.8, -2.0, 1, false, delay, 4);
      }
      return;
    }

    const baseCount = zone.stageIndex === 1 ? 4 : zone.stageIndex === 2 ? 6 : 7;
    const count = baseCount + (waveInStage > 1 ? 1 : 0) + (this.difficulty === 'abyss' ? 2 : this.difficulty === 'hardcore' ? 1 : 0);

    for (let i = 0; i < count; i++) {
      let kind: EnemyKind = 'roller';
      let isElite = false;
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
      const pos = this.findSafeSpawnInZone(zone, 6.2);
      this.spawnOneEnemy(kind, pos.x, pos.z, zone.stageIndex, isElite, 0.72, i);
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
      kind,
      isElite,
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

function wrapAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}
