import {
  CONTAINER_SKINS,
  isContainerUnlocked,
  isLoungeCatUnlocked,
  isLoungeChonkLevel,
  LOUNGE_CATS,
  normalizeLoungeCatId,
} from '@cat-box-jam/core';
import type {
  ContainerSkinId,
  LoungeCatId,
  LoungeChonkLevel,
  TelemetryStoreData,
} from '@cat-box-jam/core';

export const DEFAULT_STORAGE_KEY = 'cat-box-jam-web-mvp-v1';

export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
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
  /** V3 驿站猫窝扩展字段（全量可选，老存档无缝迁移） */
  featuredCatId?: LoungeCatId;
  notifiedUnlockedCats?: LoungeCatId[];
  seenUnlockedCats?: LoungeCatId[];
  loungeChonk?: LoungeChonkLevel;
  loungeNightMode?: boolean;
  bgmMuted?: boolean;
  /** 失败签锅便签：记录上次五垫爆满的关卡 ID，同一关通关时翻面销条 */
  pendingBlameLevelId?: string | null;
  catPetCompletions?: Partial<Record<LoungeCatId, number>>;
}

export interface StationRankInfo {
  title: string;
  nextHint: string;
}

export function resolveStationRank(completedMainCount: number): StationRankInfo {
  if (completedMainCount >= 20) {
    return { title: '喵急送金牌大站长', nextHint: '已达最高职级' };
  }
  if (completedMainCount >= 13) {
    return {
      title: '首席液态猫总监',
      nextHint: `距满级差 ${20 - completedMainCount} 关`,
    };
  }
  if (completedMainCount >= 7) {
    return {
      title: '高级猫语调度',
      nextHint: `距晋升差 ${13 - completedMainCount} 关`,
    };
  }
  if (completedMainCount >= 3) {
    return {
      title: '熟练封箱师',
      nextHint: `距晋升差 ${7 - completedMainCount} 关`,
    };
  }
  return {
    title: '实习打包员',
    nextHint: `距晋升差 ${3 - completedMainCount} 关`,
  };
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
  };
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
    const alreadyUnlocked = CONTAINER_SKINS.filter(
      (s) => s.unlockCompletedLevels > 0 && s.unlockCompletedLevels <= mainCount
    ).map((s) => s.id);
    const alreadyUnlockedCats = LOUNGE_CATS.filter(
      (c) => c.unlockCompletedLevels > 0 && isLoungeCatUnlocked(c.id, mainCount, dailyCount)
    ).map((c) => c.id);

    const validContainerSkin: ContainerSkinId = CONTAINER_SKINS.some(
      (s) => s.id === parsed.selectedContainer
    )
      ? (parsed.selectedContainer as ContainerSkinId)
      : 'standard_carton';

    const normalizedFeatured = normalizeLoungeCatId(parsed.featuredCatId);
    const validFeaturedCat: LoungeCatId =
      normalizedFeatured && isLoungeCatUnlocked(normalizedFeatured, mainCount, dailyCount)
        ? normalizedFeatured
        : 'orange_tabby';

    const validChonk: LoungeChonkLevel = isLoungeChonkLevel(parsed.loungeChonk)
      ? parsed.loungeChonk
      : 'normal';

    const validPetCompletions: Partial<Record<LoungeCatId, number>> = {};
    if (parsed.catPetCompletions && typeof parsed.catPetCompletions === 'object') {
      const entries = Object.keys(parsed.catPetCompletions);
      for (let i = 0; i < entries.length; i++) {
        const rawKey = entries[i];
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

    return {
      completedLevelIds: completed,
      currentLevelNumber:
        typeof parsed.currentLevelNumber === 'number' &&
        parsed.currentLevelNumber >= 1 &&
        parsed.currentLevelNumber <= 20
          ? Math.floor(parsed.currentLevelNumber)
          : 1,
      selectedContainer: validContainerSkin,
      muted: Boolean(parsed.muted),
      tutorialCompleted: Boolean(parsed.tutorialCompleted),
      notifiedUnlockedSkins: Array.isArray(parsed.notifiedUnlockedSkins)
        ? parsed.notifiedUnlockedSkins.filter((id): id is ContainerSkinId =>
            CONTAINER_SKINS.some((s) => s.id === id)
          )
        : alreadyUnlocked,
      seenUnlockedSkins: Array.isArray(parsed.seenUnlockedSkins)
        ? parsed.seenUnlockedSkins.filter((id): id is ContainerSkinId =>
            CONTAINER_SKINS.some((s) => s.id === id)
          )
        : alreadyUnlocked,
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
        typeof parsed.pendingBlameLevelId === 'string' && parsed.pendingBlameLevelId.length > 0
          ? parsed.pendingBlameLevelId
          : null,
      catPetCompletions: validPetCompletions,
    };
  } catch {
    return createDefaultSave();
  }
}

export function getUnseenUnlockedSkins(
  save: PersistedSave,
  completedMainCount: number
): ContainerSkinId[] {
  return CONTAINER_SKINS.filter(
    (s) =>
      s.unlockCompletedLevels > 0 &&
      isContainerUnlocked(s.id, completedMainCount) &&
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
      isLoungeCatUnlocked(c.id, completedMainCount, completedDailyCount) &&
      !seen.includes(c.id)
  ).map((c) => c.id);
}

/** 内存存储实现（供单元测试与存储不可用兜底） */
export class MemoryStorageAdapter implements StorageAdapter {
  private readonly map = new Map<string, string>();

  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }

  async setItem(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }
}
