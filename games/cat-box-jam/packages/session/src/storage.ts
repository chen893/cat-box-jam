import {
  CHECKIN_DAY_REWARDS,
  cloneGameState,
  CONTAINER_SKINS,
  generateStationCode,
  getCatHeartsRequired,
  getCheckInRewardForDay,
  getMilestoneChestForLevel,
  getRewardForFriendCount,
  HEART_MILESTONE_REWARDS,
  isContainerUnlocked,
  isLoungeCatUnlocked,
  LOUNGE_CATS,
  MAIN_LEVELS,
  normalizeLoungeCatId,
  normalizeStationCode,
  resolveFirstClearFishTreats,
  type ChallengePayload,
  type ContainerSkinId,
  type GameState,
  type LoungeCatId,
  type LoungeChonkLevel,
  type TelemetryStoreData,
} from '@cat-box-jam/core';

export const DEFAULT_STORAGE_KEY = 'cat-box-jam-v3';

export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  /** 可选同步读接口（Web localStorage 等支持），用于跨标签页写前原子合并防覆盖 */
  getItemSync?(key: string): string | null;
}

export interface PersistedActiveRun {
  isDaily: boolean;
  levelId: string;
  levelNumber: number;
  dateSeed?: string;
  state: GameState;
  manualHintsUsed: number;
  undoUsed: number;
  manualGuideRemainingSteps?: number;
  blockedCount?: number;
  reachedWarning?: boolean;
  revivesAtWarning?: number;
  clutchEscaped?: boolean;
  challenge: ChallengePayload | null;
}

export interface DailyReviveQuotaState {
  dateSeed: string;
  remaining: number;
}

/**
 * cat-box-jam-v3 存档结构（未上线零用户纯净版，全量 G-Set 只增不减幂等账本）：
 * - 单货币架构：全游戏仅保留「小鱼干」(fishTreats)，由全部只增不减收入事件集减去消费集严格派生；
 * - 严禁将撤回快照栈写入 activeRun / mainActiveRun（撤回栈仅存 session 内存）。
 */
export interface PersistedSave {
  completedLevelIds: string[];
  /** 主线各关最佳步数记录（lv-01 -> 9） */
  levelBestMoves: Record<string, number>;
  currentLevelNumber: number;
  /** 连胜火焰（仅主线前沿关计连胜，复活通关保连胜） */
  winStreak: number;
  bestWinStreak: number;
  selectedContainer: ContainerSkinId;
  muted: boolean;
  tutorialCompleted: boolean;
  notifiedUnlockedSkins: ContainerSkinId[];
  seenUnlockedSkins: ContainerSkinId[];
  dailyReviveQuota?: DailyReviveQuotaState;
  telemetry?: TelemetryStoreData;
  featuredCatId: LoungeCatId;
  /** 结算面单独立猫猫印章选择（默认跟随 featuredCatId） */
  selectedStampCatId: LoungeCatId;
  notifiedUnlockedCats: LoungeCatId[];
  seenUnlockedCats: LoungeCatId[];
  loungeChonk: LoungeChonkLevel;
  loungeNightMode: boolean;
  bgmMuted: boolean;
  pendingBlameLevelId: string | null;
  catPetCompletions: Partial<Record<LoungeCatId, number>>;
  /** 撸猫房极轻 3–5 颗爱心喂食 G-Set（catId -> opId[]，1 小鱼干 = 1 颗爱心） */
  catHeartFeedOps: Partial<Record<LoungeCatId, string[]>>;
  /** 终身首次满心猫 G-Set（解锁该猫专属印章） */
  claimedCatHeartRewards: LoungeCatId[];
  /** 满心猫数里程碑 G-Set（1 / 3 / 6 / 10 / 14） */
  claimedHeartMilestones: number[];
  /** 首通小鱼干 G-Set（仅主线与每日残局首通入账） */
  firstClearRewardedLevels: string[];
  /** 连胜结算额外小鱼干 G-Set（格式 "opId:amount"） */
  streakBonusTreatsOps: string[];
  /** 每 5 关进度礼盒已领档位 G-Set（5 / 10 / ... / 60） */
  claimedMilestoneChests: number[];
  /** 7 日驿站迎客签已签天数 G-Set（1..7）与最后签到本地日期（防回拨） */
  claimedCheckInDays: number[];
  lastCheckInDate: string | null;
  /** 零后端社交与消费 G-Set */
  stationCode: string;
  claimedFriendCodes: string[];
  claimedChallengeIds: string[];
  spentTreatOps: string[];
  /** 派生余额（不可直接手动改写，统一由 recomputeCurrencyBalances 派生） */
  fishTreats: number;
  bonusUnlockedSkins: ContainerSkinId[];
  bonusUnlockedCats: LoungeCatId[];
  /** 当前展示盘面快照（可为主线、每日或好友挑战） */
  activeRun?: PersistedActiveRun | null;
  /** 独立保护的主线非挑战残局快照，打开好友挑战不会冲掉正在玩的主线局 */
  mainActiveRun?: PersistedActiveRun | null;
}

export interface StationRankInfo {
  title: string;
  nextHint: string;
}

let ledgerSeq = 0;

export function createLedgerOpId(prefix: string): string {
  ledgerSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${ledgerSeq.toString(36)}-${Math.floor(
    Math.random() * 1679616
  ).toString(36)}`;
}

function resolveFirstClearTreatsForLevelId(levelId: string): number {
  if (levelId.indexOf('daily-') === 0) {
    return resolveFirstClearFishTreats(0, 'standard', true);
  }
  const lv = MAIN_LEVELS.find((item) => item.id === levelId);
  if (!lv) return 1;
  return resolveFirstClearFishTreats(lv.levelNumber, lv.tier, false);
}

function parseStreakBonusOpAmount(op: string): number {
  const colonIdx = op.lastIndexOf(':');
  if (colonIdx <= 0) return 1;
  const n = Number(op.slice(colonIdx + 1));
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.min(3, Math.floor(n));
}

export function computeEarnedFishTreats(save: {
  firstClearRewardedLevels: readonly string[];
  streakBonusTreatsOps: readonly string[];
  claimedMilestoneChests: readonly number[];
  claimedCheckInDays: readonly number[];
  claimedHeartMilestones: readonly number[];
  claimedFriendCodes: readonly string[];
  claimedChallengeIds: readonly string[];
}): number {
  // 初始赠送 1 条小鱼干供新玩家体验撸猫投喂
  let total = 1;

  for (let i = 0; i < save.firstClearRewardedLevels.length; i++) {
    total += resolveFirstClearTreatsForLevelId(save.firstClearRewardedLevels[i]!);
  }

  for (let i = 0; i < save.streakBonusTreatsOps.length; i++) {
    total += parseStreakBonusOpAmount(save.streakBonusTreatsOps[i]!);
  }

  for (let i = 0; i < save.claimedMilestoneChests.length; i++) {
    const chest = getMilestoneChestForLevel(save.claimedMilestoneChests[i]!);
    if (chest) total += chest.fishTreats;
  }

  for (let i = 0; i < save.claimedCheckInDays.length; i++) {
    const dayReward = getCheckInRewardForDay(save.claimedCheckInDays[i]!);
    if (dayReward) total += dayReward.fishTreats;
  }

  for (let i = 0; i < save.claimedHeartMilestones.length; i++) {
    const req = save.claimedHeartMilestones[i]!;
    const reward = HEART_MILESTONE_REWARDS.find((m) => m.requiredMaxedCats === req);
    if (reward) total += reward.fishTreats;
  }

  for (let i = 1; i <= save.claimedFriendCodes.length; i++) {
    total += getRewardForFriendCount(i).fishTreats;
  }

  // 好友破局每关终身首胜奖小鱼干 +2
  total += save.claimedChallengeIds.length * 2;

  return total;
}

export function recomputeCurrencyBalances(save: PersistedSave): void {
  const earnedTreats = computeEarnedFishTreats(save);
  save.fishTreats = Math.max(0, earnedTreats - save.spentTreatOps.length);
}

export function getCatHeartProgressFromSave(
  save: Pick<PersistedSave, 'catHeartFeedOps'>,
  catId: LoungeCatId
): { current: number; required: number; maxed: boolean } {
  const required = getCatHeartsRequired(catId);
  const ops = save.catHeartFeedOps[catId] ?? [];
  const current = Math.min(required, ops.length);
  return {
    current,
    required,
    maxed: current >= required,
  };
}

export function resolveStationRank(completedMainCount: number): StationRankInfo {
  const total = MAIN_LEVELS.length;
  if (completedMainCount >= total) {
    return { title: '传奇猫快递总舵主', nextHint: '已达最高职级' };
  }
  if (completedMainCount >= 45) {
    return {
      title: '旗舰总仓大掌柜',
      nextHint: `距传奇总舵主差 ${total - completedMainCount} 关`,
    };
  }
  if (completedMainCount >= 30) {
    return {
      title: '午夜盲线首席总监',
      nextHint: `距晋升差 ${45 - completedMainCount} 关`,
    };
  }
  if (completedMainCount >= 20) {
    return {
      title: '胶带封印大师',
      nextHint: `距晋升差 ${30 - completedMainCount} 关`,
    };
  }
  if (completedMainCount >= 10) {
    return {
      title: '高级猫语调度',
      nextHint: `距晋升差 ${20 - completedMainCount} 关`,
    };
  }
  if (completedMainCount >= 3) {
    return {
      title: '熟练封箱师',
      nextHint: `距晋升差 ${10 - completedMainCount} 关`,
    };
  }
  return {
    title: '实习打包员',
    nextHint: `距晋升差 ${3 - completedMainCount} 关`,
  };
}

function createFreshStationCode(): string {
  const entropy = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  return generateStationCode(entropy);
}

export function createDefaultSave(): PersistedSave {
  return {
    completedLevelIds: [],
    levelBestMoves: {},
    currentLevelNumber: 1,
    winStreak: 0,
    bestWinStreak: 0,
    selectedContainer: 'standard_carton',
    muted: false,
    tutorialCompleted: false,
    notifiedUnlockedSkins: [],
    seenUnlockedSkins: [],
    featuredCatId: 'orange_tabby',
    selectedStampCatId: 'orange_tabby',
    notifiedUnlockedCats: [],
    seenUnlockedCats: [],
    loungeChonk: 'normal',
    loungeNightMode: false,
    bgmMuted: false,
    pendingBlameLevelId: null,
    catPetCompletions: {},
    catHeartFeedOps: {},
    claimedCatHeartRewards: [],
    claimedHeartMilestones: [],
    firstClearRewardedLevels: [],
    streakBonusTreatsOps: [],
    claimedMilestoneChests: [],
    claimedCheckInDays: [],
    lastCheckInDate: null,
    stationCode: createFreshStationCode(),
    claimedFriendCodes: [],
    claimedChallengeIds: [],
    spentTreatOps: [],
    fishTreats: 1,
    bonusUnlockedSkins: [],
    bonusUnlockedCats: [],
    activeRun: null,
    mainActiveRun: null,
  };
}

function parseActiveRunSnapshot(rawRun: unknown): PersistedActiveRun | null {
  if (!rawRun || typeof rawRun !== 'object') return null;
  const candidate = rawRun as Partial<PersistedActiveRun>;
  if (
    !candidate.state ||
    typeof candidate.state !== 'object' ||
    candidate.state.status !== 'playing' ||
    !Array.isArray(candidate.state.cats) ||
    !Array.isArray(candidate.state.boxes) ||
    !Array.isArray(candidate.state.slots)
  ) {
    return null;
  }
  try {
    return {
      isDaily: Boolean(candidate.isDaily),
      levelId:
        typeof candidate.levelId === 'string'
          ? candidate.levelId
          : String(candidate.state.levelId ?? 'lv-01'),
      levelNumber:
        typeof candidate.levelNumber === 'number' ? Math.floor(candidate.levelNumber) : 1,
      dateSeed:
        typeof candidate.dateSeed === 'string' ? candidate.dateSeed : undefined,
      state: cloneGameState(candidate.state as GameState),
      manualHintsUsed:
        typeof candidate.manualHintsUsed === 'number' && candidate.manualHintsUsed >= 0
          ? Math.floor(candidate.manualHintsUsed)
          : 0,
      undoUsed:
        typeof candidate.undoUsed === 'number' && candidate.undoUsed >= 0
          ? Math.floor(candidate.undoUsed)
          : 0,
      manualGuideRemainingSteps:
        typeof candidate.manualGuideRemainingSteps === 'number' &&
        candidate.manualGuideRemainingSteps >= 0
          ? Math.floor(candidate.manualGuideRemainingSteps)
          : 0,
      blockedCount:
        typeof candidate.blockedCount === 'number' && candidate.blockedCount >= 0
          ? Math.floor(candidate.blockedCount)
          : 0,
      reachedWarning: Boolean(candidate.reachedWarning),
      revivesAtWarning:
        typeof candidate.revivesAtWarning === 'number' && candidate.revivesAtWarning >= 0
          ? Math.floor(candidate.revivesAtWarning)
          : 0,
      clutchEscaped: Boolean(candidate.clutchEscaped),
      challenge:
        candidate.challenge && typeof candidate.challenge === 'object'
          ? (candidate.challenge as ChallengePayload)
          : null,
    };
  } catch {
    return null;
  }
}

function parseUniqueStringList(rawList: unknown): string[] {
  if (!Array.isArray(rawList)) return [];
  const out: string[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const v = rawList[i];
    if (typeof v === 'string' && v.length > 0 && out.indexOf(v) === -1) {
      out.push(v);
    }
  }
  return out;
}

function parseUniqueNumberList(rawList: unknown): number[] {
  if (!Array.isArray(rawList)) return [];
  const out: number[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const n = Number(rawList[i]);
    if (Number.isFinite(n) && n > 0) {
      const floored = Math.floor(n);
      if (out.indexOf(floored) === -1) {
        out.push(floored);
      }
    }
  }
  return out;
}

function isIsoDateString(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

export function parsePersistedSave(raw: string | null): PersistedSave {
  if (!raw) {
    return createDefaultSave();
  }
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedSave>;
    const completed = parseUniqueStringList(parsed.completedLevelIds);
    const mainCount = completed.filter((id) => id.indexOf('lv-') === 0).length;
    const dailyCount = completed.filter((id) => id.indexOf('daily-') === 0).length;

    const levelBestMoves: Record<string, number> = {};
    if (parsed.levelBestMoves && typeof parsed.levelBestMoves === 'object') {
      const keys = Object.keys(parsed.levelBestMoves);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i]!;
        const v = Number((parsed.levelBestMoves as Record<string, unknown>)[k]);
        if (Number.isFinite(v) && v > 0) {
          levelBestMoves[k] = Math.floor(v);
        }
      }
    }

    const bonusUnlockedSkins: ContainerSkinId[] = Array.isArray(parsed.bonusUnlockedSkins)
      ? parsed.bonusUnlockedSkins.filter((id): id is ContainerSkinId =>
          CONTAINER_SKINS.some((s) => s.id === id)
        )
      : [];

    const bonusUnlockedCats: LoungeCatId[] = [];
    if (Array.isArray(parsed.bonusUnlockedCats)) {
      for (let i = 0; i < parsed.bonusUnlockedCats.length; i++) {
        const cid = normalizeLoungeCatId(parsed.bonusUnlockedCats[i]);
        if (cid && bonusUnlockedCats.indexOf(cid) === -1) bonusUnlockedCats.push(cid);
      }
    }

    const claimedCheckInDays = parseUniqueNumberList(parsed.claimedCheckInDays).filter(
      (d) => d >= 1 && d <= CHECKIN_DAY_REWARDS.length
    );
    // 保证签到派生限定资产一致性
    if (claimedCheckInDays.indexOf(3) !== -1 && bonusUnlockedSkins.indexOf('felt_nest') === -1) {
      bonusUnlockedSkins.push('felt_nest');
    }
    if (claimedCheckInDays.indexOf(7) !== -1 && bonusUnlockedCats.indexOf('peach_mochi') === -1) {
      bonusUnlockedCats.push('peach_mochi');
    }

    const validStationCode =
      (typeof parsed.stationCode === 'string' && normalizeStationCode(parsed.stationCode)) ||
      createFreshStationCode();

    const claimedFriendCodes: string[] = [];
    if (Array.isArray(parsed.claimedFriendCodes)) {
      for (let i = 0; i < parsed.claimedFriendCodes.length; i++) {
        const norm = normalizeStationCode(String(parsed.claimedFriendCodes[i] ?? ''));
        if (norm && norm !== validStationCode && claimedFriendCodes.indexOf(norm) === -1) {
          claimedFriendCodes.push(norm);
        }
      }
    }
    if (claimedFriendCodes.length >= 2 && bonusUnlockedSkins.indexOf('lucky_pouch') === -1) {
      bonusUnlockedSkins.push('lucky_pouch');
    }
    if (claimedFriendCodes.length >= 3 && bonusUnlockedCats.indexOf('lucky_koi') === -1) {
      bonusUnlockedCats.push('lucky_koi');
    }

    const normalizedFeatured = normalizeLoungeCatId(parsed.featuredCatId);
    const normalizedStamp = normalizeLoungeCatId(parsed.selectedStampCatId);

    const alreadyUnlockedSkins = CONTAINER_SKINS.filter(
      (s) =>
        (s.unlockCompletedLevels > 0 || Boolean(s.exclusiveSource)) &&
        isContainerUnlocked(s.id, mainCount, bonusUnlockedSkins)
    ).map((s) => s.id);
    const alreadyUnlockedCats = LOUNGE_CATS.filter(
      (c) =>
        (c.unlockCompletedLevels > 0 || Boolean(c.exclusiveSource)) &&
        isLoungeCatUnlocked(c.id, mainCount, dailyCount, bonusUnlockedCats)
    ).map((c) => c.id);

    const validContainerSkin: ContainerSkinId =
      CONTAINER_SKINS.some((s) => s.id === parsed.selectedContainer) &&
      isContainerUnlocked(
        parsed.selectedContainer as ContainerSkinId,
        mainCount,
        bonusUnlockedSkins
      )
        ? (parsed.selectedContainer as ContainerSkinId)
        : 'standard_carton';

    const validFeaturedCat: LoungeCatId =
      normalizedFeatured &&
      isLoungeCatUnlocked(normalizedFeatured, mainCount, dailyCount, bonusUnlockedCats)
        ? normalizedFeatured
        : 'orange_tabby';

    const validStampCat: LoungeCatId =
      normalizedStamp &&
      isLoungeCatUnlocked(normalizedStamp, mainCount, dailyCount, bonusUnlockedCats)
        ? normalizedStamp
        : validFeaturedCat;

    const validChonk: LoungeChonkLevel =
      parsed.loungeChonk === 'slim' ||
      parsed.loungeChonk === 'normal' ||
      parsed.loungeChonk === 'chonk'
        ? parsed.loungeChonk
        : 'normal';

    const validPetCompletions: Partial<Record<LoungeCatId, number>> = {};
    if (parsed.catPetCompletions && typeof parsed.catPetCompletions === 'object') {
      const entries = Object.keys(parsed.catPetCompletions);
      for (let i = 0; i < entries.length; i++) {
        const rawKey = entries[i]!;
        const cid = normalizeLoungeCatId(rawKey);
        const val = (parsed.catPetCompletions as Record<string, unknown>)[rawKey];
        if (cid && typeof val === 'number' && val > 0) {
          validPetCompletions[cid] = Math.floor(val);
        }
      }
    }

    const catHeartFeedOps: Partial<Record<LoungeCatId, string[]>> = {};
    if (parsed.catHeartFeedOps && typeof parsed.catHeartFeedOps === 'object') {
      const keys = Object.keys(parsed.catHeartFeedOps);
      for (let i = 0; i < keys.length; i++) {
        const cid = normalizeLoungeCatId(keys[i]);
        if (!cid) continue;
        const ops = parseUniqueStringList(
          (parsed.catHeartFeedOps as Record<string, unknown>)[keys[i]!]
        );
        if (ops.length > 0) {
          catHeartFeedOps[cid] = ops;
        }
      }
    }

    const normalizeCatList = (list: unknown, fallback: LoungeCatId[]): LoungeCatId[] => {
      if (!Array.isArray(list)) return fallback;
      const out: LoungeCatId[] = [];
      for (let i = 0; i < list.length; i++) {
        const cid = normalizeLoungeCatId(list[i]);
        if (cid && out.indexOf(cid) === -1) out.push(cid);
      }
      return out;
    };

    const validQuota =
      parsed.dailyReviveQuota &&
      typeof parsed.dailyReviveQuota.dateSeed === 'string' &&
      typeof parsed.dailyReviveQuota.remaining === 'number'
        ? {
            dateSeed: parsed.dailyReviveQuota.dateSeed,
            remaining: Math.max(0, Math.floor(parsed.dailyReviveQuota.remaining)),
          }
        : undefined;

    const maxLevel = MAIN_LEVELS.length;
    const activeRun = parseActiveRunSnapshot(parsed.activeRun);
    const parsedMainRun = parseActiveRunSnapshot(parsed.mainActiveRun);
    const mainActiveRun =
      parsedMainRun ??
      (activeRun && !activeRun.isDaily && !activeRun.challenge ? activeRun : null);

    const winStreak =
      typeof parsed.winStreak === 'number' && parsed.winStreak >= 0
        ? Math.floor(parsed.winStreak)
        : 0;
    const bestWinStreak = Math.max(
      winStreak,
      typeof parsed.bestWinStreak === 'number' && parsed.bestWinStreak >= 0
        ? Math.floor(parsed.bestWinStreak)
        : 0
    );

    const save: PersistedSave = {
      completedLevelIds: completed,
      levelBestMoves,
      currentLevelNumber:
        typeof parsed.currentLevelNumber === 'number' &&
        parsed.currentLevelNumber >= 1 &&
        parsed.currentLevelNumber <= maxLevel
          ? Math.floor(parsed.currentLevelNumber)
          : 1,
      winStreak,
      bestWinStreak,
      selectedContainer: validContainerSkin,
      muted: Boolean(parsed.muted),
      tutorialCompleted: Boolean(parsed.tutorialCompleted),
      notifiedUnlockedSkins: Array.isArray(parsed.notifiedUnlockedSkins)
        ? parsed.notifiedUnlockedSkins.filter((id): id is ContainerSkinId =>
            CONTAINER_SKINS.some((s) => s.id === id)
          )
        : alreadyUnlockedSkins,
      seenUnlockedSkins: Array.isArray(parsed.seenUnlockedSkins)
        ? parsed.seenUnlockedSkins.filter((id): id is ContainerSkinId =>
            CONTAINER_SKINS.some((s) => s.id === id)
          )
        : alreadyUnlockedSkins,
      dailyReviveQuota: validQuota,
      telemetry: parsed.telemetry,
      featuredCatId: validFeaturedCat,
      selectedStampCatId: validStampCat,
      notifiedUnlockedCats: normalizeCatList(
        parsed.notifiedUnlockedCats,
        alreadyUnlockedCats
      ),
      seenUnlockedCats: normalizeCatList(parsed.seenUnlockedCats, alreadyUnlockedCats),
      loungeChonk: validChonk,
      loungeNightMode: Boolean(parsed.loungeNightMode),
      bgmMuted: Boolean(parsed.bgmMuted),
      pendingBlameLevelId:
        typeof parsed.pendingBlameLevelId === 'string' &&
        parsed.pendingBlameLevelId.length > 0
          ? parsed.pendingBlameLevelId
          : null,
      catPetCompletions: validPetCompletions,
      catHeartFeedOps,
      claimedCatHeartRewards: normalizeCatList(parsed.claimedCatHeartRewards, []),
      claimedHeartMilestones: parseUniqueNumberList(parsed.claimedHeartMilestones),
      firstClearRewardedLevels: parseUniqueStringList(parsed.firstClearRewardedLevels),
      streakBonusTreatsOps: parseUniqueStringList(parsed.streakBonusTreatsOps),
      claimedMilestoneChests: parseUniqueNumberList(parsed.claimedMilestoneChests),
      claimedCheckInDays,
      lastCheckInDate: isIsoDateString(parsed.lastCheckInDate)
        ? parsed.lastCheckInDate
        : null,
      stationCode: validStationCode,
      claimedFriendCodes,
      claimedChallengeIds: parseUniqueStringList(parsed.claimedChallengeIds),
      spentTreatOps: parseUniqueStringList(parsed.spentTreatOps),
      fishTreats: 1,
      bonusUnlockedSkins,
      bonusUnlockedCats,
      activeRun,
      mainActiveRun,
    };

    recomputeCurrencyBalances(save);
    return save;
  } catch {
    return createDefaultSave();
  }
}

function mergeUniqueStrings(target: string[], incoming: readonly string[]): void {
  for (let i = 0; i < incoming.length; i++) {
    const item = incoming[i]!;
    if (target.indexOf(item) === -1) {
      target.push(item);
    }
  }
}

function mergeUniqueNumbers(target: number[], incoming: readonly number[]): void {
  for (let i = 0; i < incoming.length; i++) {
    const item = incoming[i]!;
    if (target.indexOf(item) === -1) {
      target.push(item);
    }
  }
}

/**
 * 幂等合并来自其他同源标签页的新增收入、消费扣款、通关与解锁记录：
 * 全部收支严格基于 G-Set 求并后由 recomputeCurrencyBalances 派生余额，既不丢单也不复活已花小鱼干。
 */
export function mergeExternalSaveIntoLocal(
  local: PersistedSave,
  external: PersistedSave
): void {
  if (external.stationCode && external.stationCode !== local.stationCode) {
    local.stationCode = external.stationCode;
  }

  mergeUniqueStrings(local.completedLevelIds, external.completedLevelIds);
  if (external.tutorialCompleted) {
    local.tutorialCompleted = true;
  }

  // 合并每关最佳步数（取较小正值）
  const bestKeys = Object.keys(external.levelBestMoves);
  for (let i = 0; i < bestKeys.length; i++) {
    const k = bestKeys[i]!;
    const extMoves = external.levelBestMoves[k]!;
    const locMoves = local.levelBestMoves[k];
    if (!locMoves || extMoves < locMoves) {
      local.levelBestMoves[k] = extMoves;
    }
  }
  if (external.bestWinStreak > local.bestWinStreak) {
    local.bestWinStreak = external.bestWinStreak;
  }

  mergeUniqueStrings(local.firstClearRewardedLevels, external.firstClearRewardedLevels);
  mergeUniqueStrings(local.streakBonusTreatsOps, external.streakBonusTreatsOps);
  mergeUniqueNumbers(local.claimedMilestoneChests, external.claimedMilestoneChests);
  mergeUniqueNumbers(local.claimedCheckInDays, external.claimedCheckInDays);
  if (
    external.lastCheckInDate &&
    (!local.lastCheckInDate || external.lastCheckInDate > local.lastCheckInDate)
  ) {
    local.lastCheckInDate = external.lastCheckInDate;
  }

  // 合并每只猫喂鱼干爱心 G-Set
  const heartCats = Object.keys(external.catHeartFeedOps) as LoungeCatId[];
  for (let i = 0; i < heartCats.length; i++) {
    const cid = heartCats[i]!;
    const extOps = external.catHeartFeedOps[cid];
    if (!extOps || extOps.length === 0) continue;
    const locOps = local.catHeartFeedOps[cid] ?? [];
    mergeUniqueStrings(locOps, extOps);
    local.catHeartFeedOps[cid] = locOps;
  }
  for (let i = 0; i < external.claimedCatHeartRewards.length; i++) {
    const cid = external.claimedCatHeartRewards[i]!;
    if (local.claimedCatHeartRewards.indexOf(cid) === -1) {
      local.claimedCatHeartRewards.push(cid);
    }
  }
  mergeUniqueNumbers(local.claimedHeartMilestones, external.claimedHeartMilestones);

  mergeUniqueStrings(local.claimedChallengeIds, external.claimedChallengeIds);
  mergeUniqueStrings(local.spentTreatOps, external.spentTreatOps);

  for (let i = 0; i < external.bonusUnlockedSkins.length; i++) {
    const sid = external.bonusUnlockedSkins[i]!;
    if (local.bonusUnlockedSkins.indexOf(sid) === -1) {
      local.bonusUnlockedSkins.push(sid);
    }
    if (local.notifiedUnlockedSkins.indexOf(sid) === -1) {
      local.notifiedUnlockedSkins.push(sid);
    }
  }
  for (let i = 0; i < external.bonusUnlockedCats.length; i++) {
    const cid = external.bonusUnlockedCats[i]!;
    if (local.bonusUnlockedCats.indexOf(cid) === -1) {
      local.bonusUnlockedCats.push(cid);
    }
    if (local.notifiedUnlockedCats.indexOf(cid) === -1) {
      local.notifiedUnlockedCats.push(cid);
    }
  }

  for (let i = 0; i < external.claimedFriendCodes.length; i++) {
    const fcode = external.claimedFriendCodes[i]!;
    if (fcode === local.stationCode) continue;
    if (local.claimedFriendCodes.indexOf(fcode) === -1) {
      local.claimedFriendCodes.push(fcode);
    }
  }
  for (let i = local.claimedFriendCodes.length - 1; i >= 0; i--) {
    if (local.claimedFriendCodes[i] === local.stationCode) {
      local.claimedFriendCodes.splice(i, 1);
    }
  }

  // 合并后确保跨档限定奖励自动对齐
  if (
    local.claimedFriendCodes.length >= 2 &&
    local.bonusUnlockedSkins.indexOf('lucky_pouch') === -1
  ) {
    local.bonusUnlockedSkins.push('lucky_pouch');
    if (local.notifiedUnlockedSkins.indexOf('lucky_pouch') === -1) {
      local.notifiedUnlockedSkins.push('lucky_pouch');
    }
  }
  if (
    local.claimedFriendCodes.length >= 3 &&
    local.bonusUnlockedCats.indexOf('lucky_koi') === -1
  ) {
    local.bonusUnlockedCats.push('lucky_koi');
    if (local.notifiedUnlockedCats.indexOf('lucky_koi') === -1) {
      local.notifiedUnlockedCats.push('lucky_koi');
    }
  }
  if (
    local.claimedCheckInDays.indexOf(3) !== -1 &&
    local.bonusUnlockedSkins.indexOf('felt_nest') === -1
  ) {
    local.bonusUnlockedSkins.push('felt_nest');
    if (local.notifiedUnlockedSkins.indexOf('felt_nest') === -1) {
      local.notifiedUnlockedSkins.push('felt_nest');
    }
  }
  if (
    local.claimedCheckInDays.indexOf(7) !== -1 &&
    local.bonusUnlockedCats.indexOf('peach_mochi') === -1
  ) {
    local.bonusUnlockedCats.push('peach_mochi');
    if (local.notifiedUnlockedCats.indexOf('peach_mochi') === -1) {
      local.notifiedUnlockedCats.push('peach_mochi');
    }
  }

  recomputeCurrencyBalances(local);
}

export function getUnseenUnlockedSkins(
  save: PersistedSave,
  completedMainCount: number
): ContainerSkinId[] {
  return CONTAINER_SKINS.filter(
    (s) =>
      (s.unlockCompletedLevels > 0 || Boolean(s.exclusiveSource)) &&
      isContainerUnlocked(s.id, completedMainCount, save.bonusUnlockedSkins) &&
      save.seenUnlockedSkins.indexOf(s.id) === -1
  ).map((s) => s.id);
}

export function getUnseenUnlockedCats(
  save: PersistedSave,
  completedMainCount: number,
  completedDailyCount = 0
): LoungeCatId[] {
  const seen = save.seenUnlockedCats ?? [];
  return LOUNGE_CATS.filter(
    (c) =>
      (c.unlockCompletedLevels > 0 || Boolean(c.exclusiveSource)) &&
      isLoungeCatUnlocked(
        c.id,
        completedMainCount,
        completedDailyCount,
        save.bonusUnlockedCats
      ) &&
      seen.indexOf(c.id) === -1
  ).map((c) => c.id);
}

/** 内存存储实现（供单元测试与存储不可用兜底） */
export class MemoryStorageAdapter implements StorageAdapter {
  private readonly map = new Map<string, string>();

  getItemSync(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }

  async setItem(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }
}
