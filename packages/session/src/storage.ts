import { CONTAINER_SKINS, isContainerUnlocked } from '@cat-box-jam/core';
import type { ContainerSkinId, TelemetryStoreData } from '@cat-box-jam/core';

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
    const alreadyUnlocked = CONTAINER_SKINS.filter(
      (s) => s.unlockCompletedLevels > 0 && s.unlockCompletedLevels <= mainCount
    ).map((s) => s.id);

    const validContainerSkin: ContainerSkinId = CONTAINER_SKINS.some(
      (s) => s.id === parsed.selectedContainer
    )
      ? (parsed.selectedContainer as ContainerSkinId)
      : 'standard_carton';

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
