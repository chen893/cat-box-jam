import {
  cloneGameState,
  CONTAINER_SKINS,
  generateStationCode,
  getRewardForFriendCount,
  isContainerUnlocked,
  isLoungeCatUnlocked,
  LOUNGE_CATS,
  MAIN_LEVELS,
  normalizeLoungeCatId,
  normalizeStationCode,
  type ChallengePayload,
  type ContainerSkinId,
  type GameState,
  type LoungeCatId,
  type LoungeChonkLevel,
  type TelemetryStoreData,
} from '@cat-box-jam/core';

export const DEFAULT_STORAGE_KEY = 'cat-box-jam-v2';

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

export interface PersistedSave {
  completedLevelIds: string[];
  currentLevelNumber: number;
  selectedContainer: ContainerSkinId;
  muted: boolean;
  tutorialCompleted: boolean;
  notifiedUnlockedSkins: ContainerSkinId[];
  seenUnlockedSkins: ContainerSkinId[];
  dailyReviveQuota?: DailyReviveQuotaState;
  telemetry?: TelemetryStoreData;
  featuredCatId: LoungeCatId;
  notifiedUnlockedCats: LoungeCatId[];
  seenUnlockedCats: LoungeCatId[];
  loungeChonk: LoungeChonkLevel;
  loungeNightMode: boolean;
  bgmMuted: boolean;
  pendingBlameLevelId: string | null;
  catPetCompletions: Partial<Record<LoungeCatId, number>>;
  /** 零后端合规分享礼盒与幂等账本字段 */
  stationCode: string;
  claimedFriendCodes: string[];
  claimedChallengeIds: string[];
  spentTicketOps: string[];
  spentTreatOps: string[];
  extraBonusTreatsOps: string[];
  giftSkinOps: string[];
  reviveTickets: number;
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

export function computeEarnedCurrencies(save: {
  claimedFriendCodes: readonly string[];
  claimedChallengeIds: readonly string[];
  extraBonusTreatsOps: readonly string[];
}): { earnedTickets: number; earnedTreats: number } {
  let earnedTickets = save.claimedChallengeIds.length;
  let earnedTreats = 1 + save.claimedChallengeIds.length * 2;
  for (let i = 1; i <= save.claimedFriendCodes.length; i++) {
    const reward = getRewardForFriendCount(i);
    earnedTickets += reward.reviveTickets;
    earnedTreats += reward.fishTreats;
  }
  earnedTreats += save.extraBonusTreatsOps.length * 5;
  return { earnedTickets, earnedTreats };
}

export function recomputeCurrencyBalances(save: PersistedSave): void {
  const { earnedTickets, earnedTreats } = computeEarnedCurrencies(save);
  save.reviveTickets = Math.max(0, earnedTickets - save.spentTicketOps.length);
  save.fishTreats = Math.max(0, earnedTreats - save.spentTreatOps.length);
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
    currentLevelNumber: 1,
    selectedContainer: 'standard_carton',
    muted: false,
    tutorialCompleted: false,
    notifiedUnlockedSkins: [],
    seenUnlockedSkins: [],
    featuredCatId: 'orange_tabby',
    notifiedUnlockedCats: [],
    seenUnlockedCats: [],
    loungeChonk: 'normal',
    loungeNightMode: false,
    bgmMuted: false,
    pendingBlameLevelId: null,
    catPetCompletions: {},
    stationCode: createFreshStationCode(),
    claimedFriendCodes: [],
    claimedChallengeIds: [],
    spentTicketOps: [],
    spentTreatOps: [],
    extraBonusTreatsOps: [],
    giftSkinOps: [],
    reviveTickets: 0,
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
    if (typeof v === 'string' && v.length > 0 && !out.includes(v)) {
      out.push(v);
    }
  }
  return out;
}

export function parsePersistedSave(raw: string | null): PersistedSave {
  if (!raw) {
    return createDefaultSave();
  }
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedSave>;
    const completed = Array.isArray(parsed.completedLevelIds)
      ? parsed.completedLevelIds.filter((id): id is string => typeof id === 'string')
      : [];
    const mainCount = completed.filter((id) => id.startsWith('lv-')).length;
    const dailyCount = completed.filter((id) => id.startsWith('daily-')).length;

    const bonusUnlockedSkins: ContainerSkinId[] = Array.isArray(parsed.bonusUnlockedSkins)
      ? parsed.bonusUnlockedSkins.filter((id): id is ContainerSkinId =>
          CONTAINER_SKINS.some((s) => s.id === id)
        )
      : [];

    const bonusUnlockedCats: LoungeCatId[] = [];
    if (Array.isArray(parsed.bonusUnlockedCats)) {
      for (let i = 0; i < parsed.bonusUnlockedCats.length; i++) {
        const cid = normalizeLoungeCatId(parsed.bonusUnlockedCats[i]);
        if (cid && !bonusUnlockedCats.includes(cid)) bonusUnlockedCats.push(cid);
      }
    }

    const normalizedFeatured = normalizeLoungeCatId(parsed.featuredCatId);

    const alreadyUnlockedSkins = CONTAINER_SKINS.filter(
      (s) =>
        s.unlockCompletedLevels > 0 &&
        isContainerUnlocked(s.id, mainCount, bonusUnlockedSkins)
    ).map((s) => s.id);
    const alreadyUnlockedCats = LOUNGE_CATS.filter(
      (c) =>
        c.unlockCompletedLevels > 0 &&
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

    const normalizeCatList = (list: unknown, fallback: LoungeCatId[]): LoungeCatId[] => {
      if (!Array.isArray(list)) return fallback;
      const out: LoungeCatId[] = [];
      for (let i = 0; i < list.length; i++) {
        const cid = normalizeLoungeCatId(list[i]);
        if (cid && !out.includes(cid)) out.push(cid);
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

    const validStationCode =
      (typeof parsed.stationCode === 'string' && normalizeStationCode(parsed.stationCode)) ||
      createFreshStationCode();

    const claimedFriendCodes: string[] = [];
    if (Array.isArray(parsed.claimedFriendCodes)) {
      for (let i = 0; i < parsed.claimedFriendCodes.length; i++) {
        const norm = normalizeStationCode(String(parsed.claimedFriendCodes[i] ?? ''));
        if (norm && norm !== validStationCode && !claimedFriendCodes.includes(norm)) {
          claimedFriendCodes.push(norm);
        }
      }
    }

    const claimedChallengeIds = parseUniqueStringList(parsed.claimedChallengeIds);
    const spentTicketOps = parseUniqueStringList(parsed.spentTicketOps);
    const spentTreatOps = parseUniqueStringList(parsed.spentTreatOps);
    const extraBonusTreatsOps = parseUniqueStringList(parsed.extraBonusTreatsOps);
    const giftSkinOps = parseUniqueStringList(parsed.giftSkinOps);

    const maxLevel = MAIN_LEVELS.length;
    const activeRun = parseActiveRunSnapshot(parsed.activeRun);
    const parsedMainRun = parseActiveRunSnapshot(parsed.mainActiveRun);
    const mainActiveRun =
      parsedMainRun ??
      (activeRun && !activeRun.isDaily && !activeRun.challenge ? activeRun : null);

    const save: PersistedSave = {
      completedLevelIds: completed,
      currentLevelNumber:
        typeof parsed.currentLevelNumber === 'number' &&
        parsed.currentLevelNumber >= 1 &&
        parsed.currentLevelNumber <= maxLevel
          ? Math.floor(parsed.currentLevelNumber)
          : 1,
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
      stationCode: validStationCode,
      claimedFriendCodes,
      claimedChallengeIds,
      spentTicketOps,
      spentTreatOps,
      extraBonusTreatsOps,
      giftSkinOps,
      reviveTickets: 0,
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
    if (!target.includes(item)) {
      target.push(item);
    }
  }
}

/**
 * 幂等合并来自其他同源标签页的新增礼盒领取、消费扣款、通关与解锁记录：
 * 领取与扣款均采用去重操作集（G-Set）求并后再统一计算余额，既不丢单也不复活已花余额。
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

  mergeUniqueStrings(local.claimedChallengeIds, external.claimedChallengeIds);
  mergeUniqueStrings(local.spentTicketOps, external.spentTicketOps);
  mergeUniqueStrings(local.spentTreatOps, external.spentTreatOps);
  mergeUniqueStrings(local.extraBonusTreatsOps, external.extraBonusTreatsOps);
  mergeUniqueStrings(local.giftSkinOps, external.giftSkinOps);

  for (let i = 0; i < external.bonusUnlockedSkins.length; i++) {
    const sid = external.bonusUnlockedSkins[i]!;
    if (!local.bonusUnlockedSkins.includes(sid)) {
      local.bonusUnlockedSkins.push(sid);
    }
    if (!local.notifiedUnlockedSkins.includes(sid)) {
      local.notifiedUnlockedSkins.push(sid);
    }
  }
  for (let i = 0; i < external.bonusUnlockedCats.length; i++) {
    const cid = external.bonusUnlockedCats[i]!;
    if (!local.bonusUnlockedCats.includes(cid)) {
      local.bonusUnlockedCats.push(cid);
    }
    if (!local.notifiedUnlockedCats.includes(cid)) {
      local.notifiedUnlockedCats.push(cid);
    }
  }

  for (let i = 0; i < external.claimedFriendCodes.length; i++) {
    const fcode = external.claimedFriendCodes[i]!;
    if (fcode === local.stationCode) continue;
    if (!local.claimedFriendCodes.includes(fcode)) {
      local.claimedFriendCodes.push(fcode);
    }
  }
  // 防御单号收敛后自身单号误留列表
  for (let i = local.claimedFriendCodes.length - 1; i >= 0; i--) {
    if (local.claimedFriendCodes[i] === local.stationCode) {
      local.claimedFriendCodes.splice(i, 1);
    }
  }

  const completedMainCount = local.completedLevelIds.filter(
    (id) => id.indexOf('lv-') === 0
  ).length;

  // 若双标签分别拆第 1 单后并集首次跨过第 2 档，补发第 2 档容器或折算小鱼干（仅计 1 次）
  if (
    local.claimedFriendCodes.length >= 2 &&
    local.giftSkinOps.length === 0 &&
    local.extraBonusTreatsOps.length === 0
  ) {
    const secondCode = local.claimedFriendCodes[1]!;
    const locked = CONTAINER_SKINS.find(
      (s) => !isContainerUnlocked(s.id, completedMainCount, local.bonusUnlockedSkins)
    );
    if (locked) {
      local.giftSkinOps.push(secondCode);
      local.bonusUnlockedSkins.push(locked.id);
      if (!local.notifiedUnlockedSkins.includes(locked.id)) {
        local.notifiedUnlockedSkins.push(locked.id);
      }
    } else {
      local.extraBonusTreatsOps.push(secondCode);
    }
  }

  // 若双标签并集首次跨过第 3 档，确保限定招财锦鲤已解锁
  if (
    local.claimedFriendCodes.length >= 3 &&
    !local.bonusUnlockedCats.includes('lucky_koi')
  ) {
    local.bonusUnlockedCats.push('lucky_koi');
    if (!local.notifiedUnlockedCats.includes('lucky_koi')) {
      local.notifiedUnlockedCats.push('lucky_koi');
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
      s.unlockCompletedLevels > 0 &&
      isContainerUnlocked(s.id, completedMainCount, save.bonusUnlockedSkins) &&
      !save.seenUnlockedSkins.includes(s.id)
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
      c.unlockCompletedLevels > 0 &&
      isLoungeCatUnlocked(
        c.id,
        completedMainCount,
        completedDailyCount,
        save.bonusUnlockedCats
      ) &&
      !seen.includes(c.id)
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
