import {
  CHECKIN_DAY_REWARDS,
  cloneGameState,
  CONTAINER_SKINS,
  getCatHeartsRequired,
  getCheckInRewardForDay,
  getMilestoneChestForLevel,
  HEART_MILESTONE_REWARDS,
  isContainerUnlocked,
  isLoungeCatUnlocked,
  LOUNGE_CATS,
  MAIN_LEVELS,
  normalizeLoungeCatId,
  resolveFirstClearFishTreats,
  type ChallengePayload,
  type ContainerSkinId,
  type GameState,
  type LoungeCatId,
  type MatchConfession,
  type TelemetryStoreData,
} from '@cat-box-jam/core';

import type { MechanicHintInfo, VictorySnapshot } from './controller.ts';

export const DEFAULT_STORAGE_KEY = 'cat-box-jam-v5';
export const STROKES_FOR_BOND_HEART = 3;

export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  /** 为共享宿主持久层提供跨会话写入临界区。 */
  withExclusiveWrite?<T>(key: string, write: () => Promise<T>): Promise<T>;
  readonly writeScope?: object;
}

export interface UndoSnapshot {
  actionType: 'box' | 'cat';
  state: GameState;
  manualGuideRemainingSteps: number;
  levelBlockedCount: number;
  bestConfessionInLevel: MatchConfession | null;
  activeMechanicHint: MechanicHintInfo | null;
}

export interface PersistedActiveRun {
  isDaily: boolean;
  levelId: string;
  levelNumber: number;
  dateSeed?: string;
  state: GameState;
  manualHintsUsed: number;
  undosUsed?: number;
  swapsUsed?: number;
  deadlockRewindUsed?: boolean;
  manualGuideRemainingSteps?: number;
  blockedCount?: number;
  usedAidInLevel?: boolean;
  challenge: ChallengePayload | null;
  undoStack: UndoSnapshot[];
  activeMechanicHint: MechanicHintInfo | null;
  bestConfessionInLevel: MatchConfession | null;
  victory: VictorySnapshot | null;
}

export interface DailyReviveQuotaState {
  dateSeed: string;
  remaining: number;
}

/**
 * cat-box-jam-v5 存档结构（未上线零用户纯净版）：
 * - 单货币架构：仅保留「小鱼干」(fishTreats)，由只增不减收入事件集减去消费集派生；
 * - 局面、撤回和终局快照一起恢复，已结算的奖励不再次发放。
 */
export interface PersistedSave {
  completedLevelIds: string[];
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
  bgmMuted: boolean;
  pendingBlameLevelId: string | null;
  /** 撸猫房 3–5 颗爱心喂食 G-Set（catId -> opId[]，1 小鱼干 = 1 颗爱心） */
  catHeartFeedOps: Partial<Record<LoungeCatId, string[]>>;
  petStrokeBondCats: LoungeCatId[];
  petStrokeCounts: Partial<Record<LoungeCatId, number>>;
  /** 终身首次满心猫 G-Set（解锁该猫专属印章） */
  claimedCatHeartRewards: LoungeCatId[];
  /** 满心猫数里程碑 G-Set（1 / 3 / 6 / 10 / 15） */
  claimedHeartMilestones: number[];
  /** 首通小鱼干 G-Set（主线与每日残局首通入账） */
  firstClearRewardedLevels: string[];
  claimedCruxBonusLevels: string[];
  /** 每 5 关进度礼盒已领档位 G-Set（5 / 10 / ... / 60） */
  claimedMilestoneChests: number[];
  /** 7 日签到已签天数 G-Set（1..7）与最后签到本地日期 */
  claimedCheckInDays: number[];
  lastCheckInDate: string | null;
  /** 同盘挑战首胜与消费 G-Set */
  claimedChallengeIds: string[];
  spentTreatOps: string[];
  spentBonusHintOps: string[];
  /** 派生余额（不可手动改写，统一由 recomputeCurrencyBalances 派生） */
  fishTreats: number;
  bonusHints: number;
  bonusUnlockedSkins: ContainerSkinId[];
  bonusUnlockedCats: LoungeCatId[];
  /** 当前展示盘面、撤回记录和未关闭的结算。 */
  activeRun?: PersistedActiveRun | null;
  /** 独立保护的主线非挑战残局快照 */
  mainActiveRun?: PersistedActiveRun | null;
  dailyActiveRun?: PersistedActiveRun | null;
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

export function computeEarnedFishTreats(save: {
  firstClearRewardedLevels: readonly string[];
  claimedCruxBonusLevels?: readonly string[];
  claimedMilestoneChests: readonly number[];
  claimedCheckInDays: readonly number[];
  claimedHeartMilestones: readonly number[];
  claimedChallengeIds: readonly string[];
}): number {
  let total = 1;

  for (let i = 0; i < save.firstClearRewardedLevels.length; i++) {
    total += resolveFirstClearTreatsForLevelId(save.firstClearRewardedLevels[i]!);
  }

  total += (save.claimedCruxBonusLevels ?? []).length;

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

  // 好友同盘首胜奖小鱼干 +1
  total += save.claimedChallengeIds.length;

  return total;
}

export function computeEarnedBonusHints(save: {
  claimedMilestoneChests: readonly number[];
}): number {
  let total = 0;
  for (let i = 0; i < save.claimedMilestoneChests.length; i++) {
    const chest = getMilestoneChestForLevel(save.claimedMilestoneChests[i]!) as
      | { bonusHints?: number }
      | null;
    if (chest && typeof chest.bonusHints === 'number') {
      total += chest.bonusHints;
    }
  }
  return total;
}

export function recomputeCurrencyBalances(save: PersistedSave): void {
  const earnedTreats = computeEarnedFishTreats(save);
  save.fishTreats = Math.max(0, earnedTreats - save.spentTreatOps.length);
  const earnedHints = computeEarnedBonusHints(save);
  save.bonusHints = Math.max(0, earnedHints - save.spentBonusHintOps.length);
}

export function getCatHeartProgressFromSave(
  save: Pick<PersistedSave, 'catHeartFeedOps'> & {
    petStrokeBondCats?: readonly LoungeCatId[];
    petStrokeCounts?: Partial<Record<LoungeCatId, number>>;
  },
  catId: LoungeCatId
): {
  current: number;
  required: number;
  maxed: boolean;
  strokeCount: number;
  strokeBondEarned: boolean;
} {
  const required = getCatHeartsRequired(catId);
  const ops = save.catHeartFeedOps[catId] ?? [];
  const strokeBondEarned = (save.petStrokeBondCats ?? []).indexOf(catId) !== -1;
  const strokeCount = strokeBondEarned
    ? STROKES_FOR_BOND_HEART
    : Math.min(
        STROKES_FOR_BOND_HEART - 1,
        Math.max(0, Math.floor(save.petStrokeCounts?.[catId] ?? 0))
      );
  const current = Math.min(required, ops.length + (strokeBondEarned ? 1 : 0));
  return {
    current,
    required,
    maxed: current >= required,
    strokeCount,
    strokeBondEarned,
  };
}

export function resolveStationRank(completedMainCount: number): StationRankInfo {
  const total = MAIN_LEVELS.length;
  if (completedMainCount >= total) {
    return { title: '猫箱大师', nextHint: '全关已通关' };
  }
  if (completedMainCount >= 45) {
    return {
      title: '驿站站长',
      nextHint: `还差 ${total - completedMainCount} 关满级`,
    };
  }
  if (completedMainCount >= 30) {
    return {
      title: '大箱管家',
      nextHint: `还差 ${45 - completedMainCount} 关晋升`,
    };
  }
  if (completedMainCount >= 15) {
    return {
      title: '折箱能手',
      nextHint: `还差 ${30 - completedMainCount} 关晋升`,
    };
  }
  if (completedMainCount >= 5) {
    return {
      title: '熟练封箱',
      nextHint: `还差 ${15 - completedMainCount} 关晋升`,
    };
  }
  return {
    title: '打包新手',
    nextHint: `还差 ${5 - completedMainCount} 关晋升`,
  };
}

export function createDefaultSave(): PersistedSave {
  return {
    completedLevelIds: [],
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
    bgmMuted: false,
    pendingBlameLevelId: null,
    catHeartFeedOps: {},
    petStrokeBondCats: [],
    petStrokeCounts: {},
    claimedCatHeartRewards: [],
    claimedHeartMilestones: [],
    firstClearRewardedLevels: [],
    claimedCruxBonusLevels: [],
    claimedMilestoneChests: [],
    claimedCheckInDays: [],
    lastCheckInDate: null,
    claimedChallengeIds: [],
    spentTreatOps: [],
    spentBonusHintOps: [],
    fishTreats: 1,
    bonusHints: 0,
    bonusUnlockedSkins: [],
    bonusUnlockedCats: [],
    activeRun: null,
    mainActiveRun: null,
    dailyActiveRun: null,
  };
}

function parseActiveRunSnapshot(rawRun: unknown): PersistedActiveRun | null {
  if (!rawRun || typeof rawRun !== 'object') return null;
  const candidate = rawRun as Partial<PersistedActiveRun>;
  if (
    !candidate.state ||
    typeof candidate.state !== 'object' ||
    (candidate.state.status !== 'playing' && candidate.state.status !== 'lost' &&
      (candidate.state.status !== 'won' || !candidate.victory)) ||
    !Array.isArray(candidate.state.cats) ||
    !Array.isArray(candidate.state.docks) ||
    !Array.isArray(candidate.state.candidates) ||
    !Array.isArray(candidate.state.reserve)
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
      undosUsed:
        typeof candidate.undosUsed === 'number' && candidate.undosUsed >= 0
          ? Math.floor(candidate.undosUsed)
          : 0,
      swapsUsed:
        typeof candidate.swapsUsed === 'number' && candidate.swapsUsed >= 0
          ? Math.floor(candidate.swapsUsed)
          : 0,
      deadlockRewindUsed: Boolean(candidate.deadlockRewindUsed),
      manualGuideRemainingSteps:
        typeof candidate.manualGuideRemainingSteps === 'number' &&
        candidate.manualGuideRemainingSteps >= 0
          ? Math.floor(candidate.manualGuideRemainingSteps)
          : 0,
      blockedCount:
        typeof candidate.blockedCount === 'number' && candidate.blockedCount >= 0
          ? Math.floor(candidate.blockedCount)
          : 0,
      usedAidInLevel: Boolean(candidate.usedAidInLevel),
      undoStack: Array.isArray(candidate.undoStack) ? candidate.undoStack.slice(-40) : [],
      activeMechanicHint: candidate.activeMechanicHint ?? null,
      bestConfessionInLevel: candidate.bestConfessionInLevel ?? null,
      victory: candidate.state.status === 'won' ? candidate.victory ?? null : null,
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
  if (raw === null) {
    return createDefaultSave();
  }
  const parsed = JSON.parse(raw) as Partial<PersistedSave>;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
      !Array.isArray(parsed.completedLevelIds)) {
    throw new Error('invalid_game_save');
  }
  const completed = parseUniqueStringList(parsed.completedLevelIds);
  const mainCount = completed.filter((id) => id.indexOf('lv-') === 0).length;
  const dailyCount = completed.filter((id) => id.indexOf('daily-') === 0).length;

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
  if (claimedCheckInDays.indexOf(3) !== -1 && bonusUnlockedSkins.indexOf('felt_nest') === -1) {
    bonusUnlockedSkins.push('felt_nest');
  }
  if (claimedCheckInDays.indexOf(7) !== -1 && bonusUnlockedCats.indexOf('peach_mochi') === -1) {
    bonusUnlockedCats.push('peach_mochi');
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

  const petStrokeCounts: Partial<Record<LoungeCatId, number>> = {};
  if (parsed.petStrokeCounts && typeof parsed.petStrokeCounts === 'object') {
    const keys = Object.keys(parsed.petStrokeCounts);
    for (let i = 0; i < keys.length; i++) {
      const cid = normalizeLoungeCatId(keys[i]);
      if (!cid) continue;
      const rawVal = Number(
        (parsed.petStrokeCounts as Record<string, unknown>)[keys[i]!]
      );
      if (Number.isFinite(rawVal) && rawVal > 0) {
        petStrokeCounts[cid] = Math.min(STROKES_FOR_BOND_HEART, Math.floor(rawVal));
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
  const parsedDailyRun = parseActiveRunSnapshot(parsed.dailyActiveRun);
  const dailyActiveRun =
    parsedDailyRun && parsedDailyRun.isDaily && !parsedDailyRun.challenge
      ? parsedDailyRun
      : activeRun && activeRun.isDaily && !activeRun.challenge
        ? activeRun
        : null;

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
    bgmMuted: Boolean(parsed.bgmMuted),
    pendingBlameLevelId:
      typeof parsed.pendingBlameLevelId === 'string' &&
      parsed.pendingBlameLevelId.length > 0
        ? parsed.pendingBlameLevelId
        : null,
    catHeartFeedOps,
    petStrokeBondCats: normalizeCatList(parsed.petStrokeBondCats, []),
    petStrokeCounts,
    claimedCatHeartRewards: normalizeCatList(parsed.claimedCatHeartRewards, []),
    claimedHeartMilestones: parseUniqueNumberList(parsed.claimedHeartMilestones),
    firstClearRewardedLevels: parseUniqueStringList(parsed.firstClearRewardedLevels),
    claimedCruxBonusLevels: parseUniqueStringList(parsed.claimedCruxBonusLevels),
    claimedMilestoneChests: parseUniqueNumberList(parsed.claimedMilestoneChests),
    claimedCheckInDays,
    lastCheckInDate: isIsoDateString(parsed.lastCheckInDate)
      ? parsed.lastCheckInDate
      : null,
    claimedChallengeIds: parseUniqueStringList(parsed.claimedChallengeIds),
    spentTreatOps: parseUniqueStringList(parsed.spentTreatOps),
    spentBonusHintOps: parseUniqueStringList(parsed.spentBonusHintOps),
    fishTreats: 1,
    bonusHints: 0,
    bonusUnlockedSkins,
    bonusUnlockedCats,
    activeRun,
    mainActiveRun,
    dailyActiveRun,
  };

  recomputeCurrencyBalances(save);
  return save;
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
 * 幂等合并来自其他同源标签页的新增收入、消费扣款、通关与解锁记录
 */
export function mergeExternalSaveIntoLocal(
  local: PersistedSave,
  external: PersistedSave
): void {
  mergeUniqueStrings(local.completedLevelIds, external.completedLevelIds);
  if (external.tutorialCompleted) {
    local.tutorialCompleted = true;
  }

  const localQuota = local.dailyReviveQuota;
  const externalQuota = external.dailyReviveQuota;
  if (externalQuota && (!localQuota || externalQuota.dateSeed > localQuota.dateSeed ||
      (externalQuota.dateSeed === localQuota.dateSeed && externalQuota.remaining < localQuota.remaining))) {
    local.dailyReviveQuota = { ...externalQuota };
  }

  if (external.bestWinStreak > local.bestWinStreak) {
    local.bestWinStreak = external.bestWinStreak;
  }

  mergeUniqueStrings(local.firstClearRewardedLevels, external.firstClearRewardedLevels);
  mergeUniqueStrings(local.claimedCruxBonusLevels, external.claimedCruxBonusLevels);
  mergeUniqueNumbers(local.claimedMilestoneChests, external.claimedMilestoneChests);
  mergeUniqueNumbers(local.claimedCheckInDays, external.claimedCheckInDays);
  if (
    external.lastCheckInDate &&
    (!local.lastCheckInDate || external.lastCheckInDate > local.lastCheckInDate)
  ) {
    local.lastCheckInDate = external.lastCheckInDate;
  }

  const heartCats = Object.keys(external.catHeartFeedOps) as LoungeCatId[];
  for (let i = 0; i < heartCats.length; i++) {
    const cid = heartCats[i]!;
    const extOps = external.catHeartFeedOps[cid];
    if (!extOps || extOps.length === 0) continue;
    const locOps = local.catHeartFeedOps[cid] ?? [];
    mergeUniqueStrings(locOps, extOps);
    local.catHeartFeedOps[cid] = locOps;
  }
  for (let i = 0; i < external.petStrokeBondCats.length; i++) {
    const cid = external.petStrokeBondCats[i]!;
    if (local.petStrokeBondCats.indexOf(cid) === -1) {
      local.petStrokeBondCats.push(cid);
    }
  }
  const strokeCountCats = Object.keys(external.petStrokeCounts) as LoungeCatId[];
  for (let i = 0; i < strokeCountCats.length; i++) {
    const cid = strokeCountCats[i]!;
    const extCount = external.petStrokeCounts[cid] ?? 0;
    const locCount = local.petStrokeCounts[cid] ?? 0;
    if (extCount > locCount) {
      local.petStrokeCounts[cid] = extCount;
    }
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
  mergeUniqueStrings(local.spentBonusHintOps, external.spentBonusHintOps);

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
