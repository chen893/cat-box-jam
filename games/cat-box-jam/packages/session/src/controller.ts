import {
  applyPreUnlockSixthSlot,
  applyVerifiedRevive,
  cloneGameState,
  cloneLevelDefinition,
  CONTAINER_SKINS,
  createClutchConfession,
  createGameState,
  DEFAULT_AD_DURATION_MS,
  extractMoveConfession,
  formatLocalDateSeed,
  getAvailableReviveOptions,
  getDailyLevel,
  getMainLevel,
  getRewardForFriendCount,
  getUnlockedLoungeCats,
  isContainerUnlocked,
  isLoungeCatUnlocked,
  isWarningState,
  LOUNGE_CATS,
  MAIN_LEVELS,
  encodeChallengeToken,
  parseChallengeToken,
  pickBetterConfession,
  RewardedAdGate,
  SHARE_GIFT_MILESTONES,
  solveStateAStar,
  tapCat,
  tapGridCell,
  TelemetryRecorder,
  validateFriendGiftRedemption,
  type AdPlacement,
  type CatBreedId,
  type ChallengePayload,
  type ContainerSkinId,
  type ContainerSkinSpec,
  type GameEvent,
  type GameState,
  type LevelDefinition,
  type LoungeCatId,
  type LoungeCatSpec,
  type LoungeChonkLevel,
  type MatchConfession,
  type ReviveOption,
  type ReviveOptionType,
  type ShareGiftMilestone,
  type TransitionResult,
} from '@cat-box-jam/core';
import { WEB_PLATFORM_POLICY, type PlatformPolicy } from './policy.ts';
import {
  createDefaultSave,
  createLedgerOpId,
  DEFAULT_STORAGE_KEY,
  getUnseenUnlockedCats,
  getUnseenUnlockedSkins,
  MemoryStorageAdapter,
  mergeExternalSaveIntoLocal,
  parsePersistedSave,
  recomputeCurrencyBalances,
  resolveStationRank,
  type PersistedActiveRun,
  type PersistedSave,
  type StationRankInfo,
  type StorageAdapter,
} from './storage.ts';

const COMBO_WINDOW_MS = 2000;
const storageWriteQueues = new WeakMap<StorageAdapter, Promise<void>>();

export interface PendingTerminalModal {
  sessionId: number;
  kind: 'won' | 'lost';
}

export interface RewardClaimToken {
  sessionId: number;
  stateVersion: number;
  placement: AdPlacement;
}

export interface ExecutableReviveChoice extends ReviveOption {
  /** 是否可通过本地免费额度直接兑现（含 Lv.4 首死限免、好友礼盒救场券或小红书每日救场券） */
  directFree: boolean;
  /** 若为 true 表示优先消耗好友分享礼盒赢得的免广救场券 */
  usesReviveTicket?: boolean;
  /** 实际退回场边的猫数量（如保底退 3 猫时如实展示为 3） */
  returnedCount?: number;
  /** 本地救场券文案标签 */
  directBadgeText: string;
}

export interface FriendGiftRedeemResult {
  ok: boolean;
  message: string;
  code?: string;
  rewardTitle?: string;
  reviveTicketsAdded?: number;
  fishTreatsAdded?: number;
  unlockedSkin?: ContainerSkinSpec | null;
  unlockedCat?: LoungeCatSpec | null;
}

export interface ShareGiftStatus {
  stationCode: string;
  claimedCount: number;
  claimedCodes: readonly string[];
  reviveTickets: number;
  fishTreats: number;
  bonusUnlockedSkins: readonly ContainerSkinId[];
  bonusUnlockedCats: readonly LoungeCatId[];
  milestones: readonly ShareGiftMilestone[];
}

export interface ChallengeVictoryReward {
  reviveTickets: number;
  fishTreats: number;
  beatTargetMoves: boolean;
}

export interface EnteredPlopItem {
  filled: number;
  capacity: number;
  comboCount: number;
}

export type PlayMoodKind = 'idle' | 'dead_end' | 'clutch_win' | 'won';

export interface SessionReceiptModel {
  level: LevelDefinition;
  moveCount: number;
  attemptCount: number;
  revivesUsed: number;
  containerSkin: ContainerSkinId;
  completedDateText: string;
  blockedCount: number;
  clutchEscape: boolean;
  isDaily: boolean;
  footerBrandText: string;
  confession?: MatchConfession | null;
  featuredCatId?: LoungeCatId;
  blameNoteCleared?: boolean;
  allMainCleared?: boolean;
}

export interface VictorySnapshot {
  newlyUnlockedSkin: ContainerSkinSpec | null;
  newlyUnlockedCat: LoungeCatSpec | null;
  rankInfo: StationRankInfo;
  rankPromoted: boolean;
  completedMainCount: number;
  receipt: SessionReceiptModel;
  nextButtonLabel: string;
  challengeReward?: ChallengeVictoryReward | null;
  challengeVictorySummary?: string | null;
}

export interface SessionTransitionOutput {
  ignored: boolean;
  prevState: GameState;
  nextState: GameState;
  events: readonly GameEvent[];
  enteredPlops: EnteredPlopItem[];
  maxComboInBatch: number;
  clutchJustTriggered: boolean;
  vibratePattern: number[] | null;
  mechanicHintCleared: boolean;
  victorySnapshot: VictorySnapshot | null;
  deadEndTriggered: boolean;
}

export interface TutorialGuidePlan {
  catId: string;
  destination: 'box' | 'slot';
  slotIndex?: number;
  badgeText: string;
}

export interface DispatchBannerInfo {
  title: string;
  badgeLabel: string;
  accentHex: string;
}

export interface MechanicHintInfo {
  kind: 'sleep' | 'tunnel' | 'paper_bag' | 'taped' | 'blind_conveyor';
  text: string;
}

export interface StationArchiveSummary {
  completedMainCount: number;
  totalMoves: number;
  totalRevives: number;
  rank: StationRankInfo;
  telemetryJson: string;
}

export interface SessionOptions {
  storage?: StorageAdapter;
  storageKey?: string;
  policy?: PlatformPolicy;
  nowDate?: () => Date;
}

/**
 * 纯血无 DOM 的游戏会话业务控制器：
 * 统一管理跨端存档、局次版本、连击与绝境反杀、救场预验与兑现、终局待办与面单快照。
 */
export class GameSessionController {
  readonly policy: PlatformPolicy;
  readonly adGate = new RewardedAdGate();

  private readonly storage: StorageAdapter;
  private readonly storageKey: string;
  private readonly nowDate: () => Date;

  private save: PersistedSave = createDefaultSave();
  private telemetry: TelemetryRecorder = new TelemetryRecorder();
  private currentLevel!: LevelDefinition;
  private state!: GameState;
  private isDailyMode = false;

  private sessionId = 0;
  private stateVersion = 0;
  private pendingTerminalModal: PendingTerminalModal | null = null;
  private pendingRewardToken: RewardClaimToken | null = null;
  private verifiedReviveCache = new Map<ReviveOptionType, TransitionResult>();
  private verifiedReviveStateVersion = -1;

  private comboCount = 0;
  private lastComboAtMs = 0;
  private levelBlockedCount = 0;
  private reachedWarningInLevel = false;
  private revivesAtWarningInLevel = 0;
  private clutchEscapedInLevel = false;
  private manualGuideRemainingSteps = 0;
  private manualHintsUsedInRun = 0;
  private activeMechanicHint: MechanicHintInfo | null = null;
  private lastVictorySnapshot: VictorySnapshot | null = null;
  private bestConfessionInLevel: MatchConfession | null = null;
  private lastPlayMood: PlayMoodKind = 'idle';
  private activeChallenge: ChallengePayload | null = null;

  private persistInFlight: Promise<void> = Promise.resolve();
  private persistQueued = false;
  /** 当启动读档发生异常时锁定写入，绝不拿默认空档覆盖用户既有进度 */
  private storageWriteLocked = false;

  constructor(options: SessionOptions = {}) {
    this.storage = options.storage ?? new MemoryStorageAdapter();
    this.storageKey = options.storageKey ?? DEFAULT_STORAGE_KEY;
    this.policy = options.policy ?? WEB_PLATFORM_POLICY;
    this.nowDate = options.nowDate ?? (() => new Date());
  }

  isStorageWriteLocked(): boolean {
    return this.storageWriteLocked;
  }

  private restoreFromSavedRun(savedRun: PersistedActiveRun): void {
    const restoredLevel =
      savedRun.isDaily && savedRun.dateSeed
        ? getDailyLevel(savedRun.dateSeed)
        : getMainLevel(savedRun.levelNumber);
    this.sessionId += 1;
    this.stateVersion += 1;
    this.pendingTerminalModal = null;
    this.pendingRewardToken = null;
    this.lastVictorySnapshot = null;
    this.verifiedReviveCache.clear();
    this.verifiedReviveStateVersion = -1;
    this.resetLevelMetrics();
    this.isDailyMode = savedRun.isDaily;
    this.currentLevel = restoredLevel;
    this.state = cloneGameState(savedRun.state);
    this.manualHintsUsedInRun = savedRun.manualHintsUsed;
    this.manualGuideRemainingSteps = savedRun.manualGuideRemainingSteps ?? 0;
    this.levelBlockedCount = savedRun.blockedCount ?? 0;
    this.reachedWarningInLevel =
      Boolean(savedRun.reachedWarning) || isWarningState(this.state);
    this.revivesAtWarningInLevel =
      savedRun.revivesAtWarning ??
      (isWarningState(this.state) ? this.state.revivesUsed : 0);
    this.clutchEscapedInLevel = Boolean(savedRun.clutchEscaped);
    this.activeChallenge = savedRun.challenge ? { ...savedRun.challenge } : null;
    this.activeMechanicHint =
      this.state.moveCount === 0 ? this.resolveInitialMechanicHint(restoredLevel) : null;
    this.telemetry.resumeAttempt(restoredLevel.id);
    this.telemetry.recordMoveCount(this.state.moveCount);
  }

  /**
   * 异步启动：先读取并迁移存储，再装载玩家当前主线关卡。
   * 若底层存储读取失败（非“键不存在”），自动开启写保护，防止将默认 Lv.1 写回覆盖老存档。
   */
  async init(): Promise<void> {
    let raw: string | null = null;
    this.storageWriteLocked = false;
    try {
      raw = await this.storage.getItem(this.storageKey);
    } catch {
      raw = null;
      this.storageWriteLocked = true;
    }
    this.save = parsePersistedSave(raw);
    this.telemetry = new TelemetryRecorder(this.save.telemetry);
    this.ensureDailyQuotaFresh();

    // 优先无损恢复刷新前正在进行的局内盘面（真正兑现「继续打包」承诺）
    const savedRun = this.save.activeRun;
    if (savedRun && savedRun.state && savedRun.state.status === 'playing') {
      this.restoreFromSavedRun(savedRun);
      return;
    }

    const clampedLevel = Math.min(
      this.save.currentLevelNumber,
      this.getMaxUnlockedMainLevel()
    );
    this.loadMainLevel(clampedLevel, { skipPersist: true });
    if (!raw && !this.storageWriteLocked) {
      this.persist();
    }
  }

  /**
   * 线性解锁进度：从 Lv.1 起的连续已通关主线前缀 + 1（初始为 Lv.1，封顶 60 关）。
   * 这样好友越级挑战（如 ?challenge=L25）即使获胜也不会一次性跳开中间未通关卡。
   */
  getMaxUnlockedMainLevel(): number {
    let contiguousCleared = 0;
    for (let i = 0; i < MAIN_LEVELS.length; i++) {
      if (this.save.completedLevelIds.includes(MAIN_LEVELS[i]!.id)) {
        contiguousCleared = i + 1;
      } else {
        break;
      }
    }
    return Math.min(MAIN_LEVELS.length, contiguousCleared + 1);
  }

  isMainLevelUnlocked(levelNumber: number): boolean {
    const n = Math.floor(levelNumber);
    return n >= 1 && n <= this.getMaxUnlockedMainLevel();
  }

  getRemainingFreeHints(): number {
    return Math.max(0, 1 - this.manualHintsUsedInRun);
  }

  canUseFreeHint(): boolean {
    return this.state.status === 'playing' && this.manualHintsUsedInRun < 1;
  }

  private syncExternalSaveFromStorage(): void {
    if (this.storageWriteLocked || typeof this.storage.getItemSync !== 'function') {
      return;
    }
    try {
      const raw = this.storage.getItemSync(this.storageKey);
      if (!raw) return;
      const external = parsePersistedSave(raw);
      mergeExternalSaveIntoLocal(this.save, external);
    } catch {
      // ignore storage read error
    }
  }

  private buildCurrentRunSnapshot(): PersistedActiveRun {
    return {
      isDaily: this.isDailyMode,
      levelId: this.currentLevel.id,
      levelNumber: this.currentLevel.levelNumber,
      dateSeed: this.isDailyMode
        ? this.currentLevel.id.replace(/^daily-/, '')
        : undefined,
      state: cloneGameState(this.state),
      manualHintsUsed: this.manualHintsUsedInRun,
      manualGuideRemainingSteps: this.manualGuideRemainingSteps,
      blockedCount: this.levelBlockedCount,
      reachedWarning: this.reachedWarningInLevel,
      revivesAtWarning: this.revivesAtWarningInLevel,
      clutchEscaped: this.clutchEscapedInLevel,
      challenge: this.activeChallenge ? { ...this.activeChallenge } : null,
    };
  }

  private syncActiveRunSnapshot(): void {
    const isMainNormalRun = !this.isDailyMode && !this.activeChallenge;
    if (this.state && this.state.status === 'playing') {
      const snap = this.buildCurrentRunSnapshot();
      this.save.activeRun = snap;
      if (isMainNormalRun) {
        this.save.mainActiveRun = snap;
      }
    } else {
      this.save.activeRun = null;
      if (isMainNormalRun) {
        this.save.mainActiveRun = null;
      }
    }
  }

  getSessionId(): number {
    return this.sessionId;
  }

  getStateVersion(): number {
    return this.stateVersion;
  }

  getState(): GameState {
    return this.state;
  }

  getStateClone(): GameState {
    return cloneGameState(this.state);
  }

  getLevel(): LevelDefinition {
    return this.currentLevel;
  }

  getLevelClone(): LevelDefinition {
    return cloneLevelDefinition(this.currentLevel);
  }

  isDaily(): boolean {
    return this.isDailyMode;
  }

  getSave(): Readonly<PersistedSave> {
    return this.save;
  }

  getSelectedContainer(): ContainerSkinId {
    return this.save.selectedContainer;
  }

  isMuted(): boolean {
    return this.save.muted;
  }

  getCompletedMainCount(): number {
    return this.save.completedLevelIds.filter((id) => id.startsWith('lv-')).length;
  }

  getCompletedDailyCount(): number {
    return this.save.completedLevelIds.filter((id) => id.startsWith('daily-')).length;
  }

  hasUnseenUnlockedSkins(): boolean {
    return getUnseenUnlockedSkins(this.save, this.getCompletedMainCount()).length > 0;
  }

  getActiveMechanicHint(): MechanicHintInfo | null {
    return this.activeMechanicHint;
  }

  getPendingTerminalModal(): PendingTerminalModal | null {
    if (
      this.pendingTerminalModal &&
      this.pendingTerminalModal.sessionId === this.sessionId
    ) {
      return { ...this.pendingTerminalModal };
    }
    return null;
  }

  getLastVictorySnapshot(): VictorySnapshot | null {
    return this.lastVictorySnapshot;
  }

  getDailyReviveQuotaRemaining(): number {
    if (this.policy.reviveGateMode !== 'daily_quota') return 0;
    this.ensureDailyQuotaFresh();
    return this.save.dailyReviveQuota?.remaining ?? 0;
  }

  private ensureDailyQuotaFresh(): void {
    if (this.policy.reviveGateMode !== 'daily_quota') return;
    const today = formatLocalDateSeed(this.nowDate());
    if (!this.save.dailyReviveQuota || this.save.dailyReviveQuota.dateSeed !== today) {
      this.save.dailyReviveQuota = {
        dateSeed: today,
        remaining: this.policy.dailyFreeReviveQuota,
      };
    }
  }

  private consumeDailyQuota(): boolean {
    if (this.policy.reviveGateMode !== 'daily_quota') return false;
    this.ensureDailyQuotaFresh();
    if (!this.save.dailyReviveQuota || this.save.dailyReviveQuota.remaining <= 0) {
      return false;
    }
    this.save.dailyReviveQuota.remaining -= 1;
    return true;
  }

  private persist(): void {
    this.syncExternalSaveFromStorage();
    this.syncActiveRunSnapshot();
    this.save.telemetry = this.telemetry.getData();
    if (this.storageWriteLocked) return;
    if (this.persistQueued) return;
    this.persistQueued = true;

    const prevAdapterWrite = storageWriteQueues.get(this.storage) ?? Promise.resolve();
    const prevInFlight = this.persistInFlight;
    const nextWrite = prevAdapterWrite
      .then(() => prevInFlight)
      .then(async () => {
        this.persistQueued = false;
        if (this.storageWriteLocked) return;
        try {
          const latestRaw =
            typeof this.storage.getItemSync === 'function'
              ? this.storage.getItemSync(this.storageKey)
              : await this.storage.getItem(this.storageKey);
          if (latestRaw) {
            const external = parsePersistedSave(latestRaw);
            mergeExternalSaveIntoLocal(this.save, external);
          }
        } catch {
          // ignore merge read error
        }
        this.syncActiveRunSnapshot();
        this.save.telemetry = this.telemetry.getData();
        const payload = JSON.stringify(this.save);
        await this.storage.setItem(this.storageKey, payload);
      })
      .catch(() => {
        this.persistQueued = false;
      });

    storageWriteQueues.set(this.storage, nextWrite);
    this.persistInFlight = nextWrite;
  }

  async flushPersist(): Promise<void> {
    let current = this.persistInFlight;
    await current;
    while (this.persistInFlight !== current) {
      current = this.persistInFlight;
      await current;
    }
  }

  private resetLevelMetrics(): void {
    this.comboCount = 0;
    this.lastComboAtMs = 0;
    this.levelBlockedCount = 0;
    this.reachedWarningInLevel = false;
    this.revivesAtWarningInLevel = 0;
    this.clutchEscapedInLevel = false;
    this.bestConfessionInLevel = null;
  }

  private resolveInitialMechanicHint(level: LevelDefinition): MechanicHintInfo | null {
    if (level.levelNumber === 0) {
      return { kind: 'tunnel', text: '每日残局：清空洞前钻猫 · 邻滑醒睡猫' };
    }
    if (level.levelNumber === 7) {
      return { kind: 'sleep', text: '睡猫：撞臀或移走邻猫唤醒' };
    }
    if (level.levelNumber === 11) {
      return { kind: 'tunnel', text: '猫洞：清空前方自动钻猫' };
    }
    if (level.levelNumber === 16) {
      return { kind: 'paper_bag', text: '纸袋猫：清空前方自动露色' };
    }
    if (level.levelNumber === 21) {
      return { kind: 'taped', text: '胶带猫：封满 1 箱自动撕开封印' };
    }
    if (level.levelNumber === 26) {
      return { kind: 'blind_conveyor', text: '盲盒带：仅预告当前与下 1 箱' };
    }
    return null;
  }

  getDispatchBannerInfo(): DispatchBannerInfo {
    let badgeLabel = '标准件';
    let accentHex = '#D97706';

    if (this.isDailyMode) {
      badgeLabel = '今日限定';
      accentHex = '#E06D1B';
    } else if (this.currentLevel.tier === 'breeze') {
      badgeLabel = '顺风件';
      accentHex = '#2E7D32';
    } else if (this.currentLevel.tier === 'crux') {
      badgeLabel = '加急件';
      accentHex = '#C64B00';
    }

    return {
      title: this.currentLevel.title,
      badgeLabel,
      accentHex,
    };
  }

  private startLevelSession(
    level: LevelDefinition,
    options?: { skipPersist?: boolean }
  ): void {
    this.sessionId += 1;
    this.stateVersion += 1;
    this.pendingTerminalModal = null;
    this.pendingRewardToken = null;
    this.lastVictorySnapshot = null;
    this.verifiedReviveCache.clear();
    this.verifiedReviveStateVersion = -1;
    if (this.adGate.getSnapshot().status === 'playing') {
      this.adGate.abort();
    }
    this.resetLevelMetrics();
    this.manualGuideRemainingSteps = 0;
    this.manualHintsUsedInRun = 0;
    this.currentLevel = level;
    this.state = createGameState(level);
    this.telemetry.startAttempt(level.id);
    this.activeMechanicHint = this.resolveInitialMechanicHint(level);
    if (!options?.skipPersist) {
      this.persist();
    }
  }

  loadMainLevel(
    levelNumber: number,
    options?: {
      skipPersist?: boolean;
      keepChallenge?: boolean;
      fromChallengeOrDaily?: boolean;
    }
  ): LevelDefinition {
    const wasInChallengeOrDaily =
      Boolean(options?.fromChallengeOrDaily) ||
      this.isDailyMode ||
      this.activeChallenge !== null;
    this.isDailyMode = false;
    if (!options?.keepChallenge) {
      this.activeChallenge = null;
    }
    const targetNum = Math.max(
      1,
      Math.min(MAIN_LEVELS.length, Math.floor(levelNumber))
    );
    // 好友越级挑战仅临时装载目标盘面，不篡改玩家自身主线当前关进度
    if (!options?.keepChallenge || this.isMainLevelUnlocked(targetNum)) {
      this.save.currentLevelNumber = targetNum;
    } else {
      this.save.currentLevelNumber = Math.min(
        this.save.currentLevelNumber,
        this.getMaxUnlockedMainLevel()
      );
    }

    // 从好友挑战或每日残局切回主线时，若该主线关有未完成残局则无损恢复
    if (
      !options?.keepChallenge &&
      wasInChallengeOrDaily &&
      this.save.mainActiveRun &&
      this.save.mainActiveRun.levelNumber === targetNum &&
      this.save.mainActiveRun.state.status === 'playing'
    ) {
      this.restoreFromSavedRun(this.save.mainActiveRun);
      if (!options?.skipPersist) {
        this.persist();
      }
      return this.currentLevel;
    }

    const level = getMainLevel(targetNum);
    this.startLevelSession(level, options);
    return level;
  }

  loadDailyEndgame(
    dateSeed = formatLocalDateSeed(this.nowDate()),
    options?: { keepChallenge?: boolean }
  ): LevelDefinition {
    this.isDailyMode = true;
    if (!options?.keepChallenge) {
      this.activeChallenge = null;
    }
    const level = getDailyLevel(dateSeed);
    this.startLevelSession(level);
    return level;
  }

  restartCurrentLevel(): LevelDefinition {
    const level = cloneLevelDefinition(this.currentLevel);
    this.startLevelSession(level);
    return level;
  }

  advanceAfterVictory(): LevelDefinition {
    const wasChallenge = this.activeChallenge !== null;
    const wasDaily = this.isDailyMode;
    this.activeChallenge = null;
    if (wasDaily) {
      return this.loadMainLevel(this.save.currentLevelNumber, {
        fromChallengeOrDaily: true,
      });
    }
    if (wasChallenge) {
      const savedMain = this.save.mainActiveRun;
      if (savedMain && savedMain.state.status === 'playing') {
        return this.loadMainLevel(savedMain.levelNumber, {
          fromChallengeOrDaily: true,
        });
      }
      if (this.currentLevel.levelNumber >= MAIN_LEVELS.length) {
        const allCleared = this.getCompletedMainCount() >= MAIN_LEVELS.length;
        return this.loadMainLevel(
          allCleared
            ? 1
            : Math.min(this.save.currentLevelNumber, this.getMaxUnlockedMainLevel()),
          { fromChallengeOrDaily: true }
        );
      }
      const nextChallengeNum = this.currentLevel.levelNumber + 1;
      if (!this.isMainLevelUnlocked(nextChallengeNum)) {
        return this.loadMainLevel(
          Math.min(this.save.currentLevelNumber, this.getMaxUnlockedMainLevel()),
          { fromChallengeOrDaily: true }
        );
      }
      return this.loadMainLevel(nextChallengeNum, { fromChallengeOrDaily: true });
    }
    const nextNum =
      this.currentLevel.levelNumber < MAIN_LEVELS.length
        ? this.currentLevel.levelNumber + 1
        : 1;
    return this.loadMainLevel(nextNum);
  }

  /**
   * 预检当前盘面是否存在可推荐的下一步，避免无解盘面空扣礼盒券、每日额度或播放广告
   */
  canRequestManualGuide(): boolean {
    return this.findRecommendedGuidePlan() !== null;
  }

  private findRecommendedGuidePlan(): TutorialGuidePlan | null {
    if (this.state.status !== 'playing') {
      return null;
    }
    const solved = solveStateAStar(this.state, {
      maxExpandedStates: 25000,
      maxAllowedPeakSlots: this.state.maxSlots,
    });
    const nextCatId = solved.winningMoves[0];
    const targetCat = nextCatId
      ? this.state.cats.find((c) => c.id === nextCatId)
      : undefined;

    if (!targetCat) {
      return null;
    }

    const activeBox = this.state.boxes[this.state.activeBoxIndex];
    const matchesActiveBox = Boolean(
      activeBox && !targetCat.paperBag && targetCat.color === activeBox.color
    );

    let badgeText = '点它进箱';
    if (!matchesActiveBox) {
      badgeText = '暂存腾路';
    } else if (activeBox && activeBox.capacity - activeBox.filled === 1) {
      badgeText = '再点封箱';
    }

    return {
      catId: targetCat.id,
      destination: matchesActiveBox ? 'box' : 'slot',
      slotIndex: matchesActiveBox
        ? undefined
        : Math.min(this.state.slots.length, Math.max(0, this.state.maxSlots - 1)),
      badgeText,
    };
  }

  /**
   * 申请单步提示（默认仅提示 1 步，绝不自动续步代打）：
   * 每局享有 1 次免费单步提示；超出后需通过礼盒券 / 激励视频 / 今日额度（placement: 'hint_step'）兑换。
   */
  requestFreeManualGuide(): {
    granted: boolean;
    guide: TutorialGuidePlan | null;
    reason?: 'no_free_left' | 'no_move';
  } {
    if (this.state.status !== 'playing') {
      return { granted: false, guide: null, reason: 'no_move' };
    }
    if (this.manualHintsUsedInRun >= 1) {
      return { granted: false, guide: null, reason: 'no_free_left' };
    }
    const guide = this.findRecommendedGuidePlan();
    if (!guide) {
      return { granted: false, guide: null, reason: 'no_move' };
    }
    this.manualGuideRemainingSteps = 1;
    this.manualHintsUsedInRun += 1;
    this.persist();
    return { granted: true, guide };
  }

  requestManualGuide(steps = 1): TutorialGuidePlan | null {
    const guide = this.findRecommendedGuidePlan();
    if (!guide) return null;
    this.manualGuideRemainingSteps = Math.max(1, steps);
    return guide;
  }

  computeTutorialGuide(): TutorialGuidePlan | null {
    if (this.state.status !== 'playing') {
      return null;
    }

    const isFirstTimeLv1 =
      !this.isDailyMode &&
      this.currentLevel.levelNumber === 1 &&
      !this.save.tutorialCompleted;

    if (isFirstTimeLv1 && this.state.activeBoxIndex >= 1) {
      this.save.tutorialCompleted = true;
      this.persist();
      return null;
    }

    const shouldShowGuide = isFirstTimeLv1 || this.manualGuideRemainingSteps > 0;
    if (!shouldShowGuide) {
      return null;
    }

    return this.findRecommendedGuidePlan();
  }

  private advanceCombo(nowMs: number): number {
    if (this.lastComboAtMs > 0 && nowMs - this.lastComboAtMs <= COMBO_WINDOW_MS) {
      this.comboCount += 1;
    } else {
      this.comboCount = 1;
    }
    this.lastComboAtMs = nowMs;
    return this.comboCount;
  }

  tapGridCell(x: number, y: number, nowMs: number): SessionTransitionOutput {
    const prevState = this.state;
    const res = tapGridCell(this.state, x, y);
    if (!res.changed && res.events.length === 0) {
      return {
        ignored: true,
        prevState,
        nextState: prevState,
        events: [],
        enteredPlops: [],
        maxComboInBatch: 0,
        clutchJustTriggered: false,
        vibratePattern: null,
        mechanicHintCleared: false,
        victorySnapshot: null,
        deadEndTriggered: false,
      };
    }
    if (res.changed && this.manualGuideRemainingSteps > 0) {
      this.manualGuideRemainingSteps -= 1;
    }
    return this.applyTransition(prevState, res.state, res.events, nowMs);
  }

  tapCatDirect(catId: string, nowMs: number): SessionTransitionOutput {
    const prevState = this.state;
    const res = tapCat(this.state, catId);
    if (!res.changed && res.events.length === 0) {
      return {
        ignored: true,
        prevState,
        nextState: prevState,
        events: [],
        enteredPlops: [],
        maxComboInBatch: 0,
        clutchJustTriggered: false,
        vibratePattern: null,
        mechanicHintCleared: false,
        victorySnapshot: null,
        deadEndTriggered: false,
      };
    }
    if (res.changed && this.manualGuideRemainingSteps > 0) {
      this.manualGuideRemainingSteps -= 1;
    }
    return this.applyTransition(prevState, res.state, res.events, nowMs);
  }

  private applyTransition(
    prevState: GameState,
    nextState: GameState,
    events: readonly GameEvent[],
    nowMs: number
  ): SessionTransitionOutput {
    this.state = nextState;
    this.stateVersion += 1;
    this.verifiedReviveCache.clear();
    this.verifiedReviveStateVersion = -1;

    let mechanicHintCleared = false;
    for (const ev of events) {
      if (
        (ev.type === 'cat_woke_up' && this.activeMechanicHint?.kind === 'sleep') ||
        (ev.type === 'tunnel_spawned' && this.activeMechanicHint?.kind === 'tunnel') ||
        (ev.type === 'paper_bag_revealed' &&
          this.activeMechanicHint?.kind === 'paper_bag') ||
        (ev.type === 'cat_tape_peeled' && this.activeMechanicHint?.kind === 'taped') ||
        (ev.type === 'box_sealed' &&
          this.activeMechanicHint?.kind === 'blind_conveyor')
      ) {
        this.activeMechanicHint = null;
        mechanicHintCleared = true;
      }
    }

    // 先结算绝境反杀与撞臀，保证 game_won 快照取到最新状态
    const hasWarningEvent = events.some((ev) => ev.type === 'warning_triggered');
    if (
      !this.reachedWarningInLevel &&
      !this.clutchEscapedInLevel &&
      nextState.revivesUsed === 0 &&
      nextState.maxSlots === 5 &&
      (hasWarningEvent || isWarningState(nextState))
    ) {
      this.reachedWarningInLevel = true;
      this.revivesAtWarningInLevel = nextState.revivesUsed;
    }

    let clutchJustTriggered = false;
    if (this.reachedWarningInLevel && !this.clutchEscapedInLevel) {
      if (nextState.revivesUsed > this.revivesAtWarningInLevel) {
        this.reachedWarningInLevel = false;
      } else if (
        (nextState.status === 'playing' || nextState.status === 'won') &&
        nextState.slots.length <= 2
      ) {
        this.clutchEscapedInLevel = true;
        clutchJustTriggered = true;
      }
    }

    this.telemetry.recordMoveCount(this.state.moveCount);

    const stepConfession = extractMoveConfession(events);
    if (stepConfession) {
      this.bestConfessionInLevel = pickBetterConfession(
        this.bestConfessionInLevel,
        stepConfession
      );
    }

    const hasBoxSealed = events.some((ev) => ev.type === 'box_sealed');
    const enteredPlops: EnteredPlopItem[] = [];
    let maxComboInBatch = 0;
    let vibratePattern: number[] | null = null;
    let victorySnapshot: VictorySnapshot | null = null;
    let deadEndTriggered = false;

    for (const ev of events) {
      switch (ev.type) {
        case 'cat_blocked_bump': {
          this.comboCount = 0;
          this.lastComboAtMs = 0;
          this.levelBlockedCount += 1;
          if (!vibratePattern) vibratePattern = [18];
          this.telemetry.recordBlockedTap(ev.hitCell);
          break;
        }
        case 'cat_sleeping_tapped':
        case 'cat_taped_tapped': {
          this.telemetry.recordBlockedTap(ev.cell);
          break;
        }
        case 'cat_entered_box': {
          const combo = this.advanceCombo(nowMs);
          enteredPlops.push({
            filled: ev.filled,
            capacity: ev.capacity,
            comboCount: combo,
          });
          if (combo > maxComboInBatch) {
            maxComboInBatch = combo;
          }
          if (!hasBoxSealed && !vibratePattern) {
            vibratePattern = [8];
          }
          break;
        }
        case 'box_sealed': {
          if (!vibratePattern) {
            vibratePattern = [12, 22, 16];
          }
          break;
        }
        case 'game_lost': {
          deadEndTriggered = true;
          this.lastPlayMood = 'dead_end';
          this.save.pendingBlameLevelId = this.currentLevel.id;
          this.telemetry.recordDeadEnd(this.state.moveHistory);
          this.pendingTerminalModal = { sessionId: this.sessionId, kind: 'lost' };
          break;
        }
        case 'game_won': {
          this.lastPlayMood =
            this.clutchEscapedInLevel && this.state.revivesUsed === 0
              ? 'clutch_win'
              : 'won';
          victorySnapshot = this.buildVictorySnapshot();
          this.lastVictorySnapshot = victorySnapshot;
          this.pendingTerminalModal = { sessionId: this.sessionId, kind: 'won' };
          break;
        }
      }
    }

    this.persist();

    return {
      ignored: false,
      prevState,
      nextState,
      events,
      enteredPlops,
      maxComboInBatch,
      clutchJustTriggered,
      vibratePattern,
      mechanicHintCleared,
      victorySnapshot,
      deadEndTriggered,
    };
  }

  private resolveDominantBreedInLevel(): CatBreedId {
    const counts: Partial<Record<CatBreedId, number>> = {};
    for (let i = 0; i < this.currentLevel.boxes.length; i++) {
      const b = this.currentLevel.boxes[i];
      counts[b.color] = (counts[b.color] ?? 0) + b.capacity;
    }
    let best: CatBreedId = 'orange';
    let bestCount = -1;
    const breeds: CatBreedId[] = ['orange', 'calico', 'siamese', 'cow', 'void'];
    for (let i = 0; i < breeds.length; i++) {
      const c = counts[breeds[i]] ?? 0;
      if (c > bestCount) {
        best = breeds[i];
        bestCount = c;
      }
    }
    return best;
  }

  private buildVictorySnapshot(): VictorySnapshot {
    const prevCompletedCount = this.getCompletedMainCount();
    const prevRank = resolveStationRank(prevCompletedCount);

    if (!this.save.completedLevelIds.includes(this.currentLevel.id)) {
      this.save.completedLevelIds.push(this.currentLevel.id);
    }
    const newCompletedCount = this.getCompletedMainCount();
    const rankInfo = resolveStationRank(newCompletedCount);
    const rankPromoted = rankInfo.title !== prevRank.title;
    this.telemetry.finishAttempt('won', this.state.moveCount);

    const newlyUnlockedSkin =
      CONTAINER_SKINS.find(
        (s) =>
          s.unlockCompletedLevels > 0 &&
          isContainerUnlocked(s.id, newCompletedCount, this.save.bonusUnlockedSkins) &&
          !this.save.notifiedUnlockedSkins.includes(s.id)
      ) ?? null;

    if (newlyUnlockedSkin) {
      this.save.notifiedUnlockedSkins.push(newlyUnlockedSkin.id);
    }

    const notifiedCats = this.save.notifiedUnlockedCats ?? [];
    const completedDailyCount = this.getCompletedDailyCount();
    const newlyUnlockedCat =
      LOUNGE_CATS.find(
        (c) =>
          c.unlockCompletedLevels > 0 &&
          isLoungeCatUnlocked(
            c.id,
            newCompletedCount,
            completedDailyCount,
            this.save.bonusUnlockedCats
          ) &&
          !notifiedCats.includes(c.id)
      ) ?? null;

    if (newlyUnlockedCat) {
      notifiedCats.push(newlyUnlockedCat.id);
      this.save.notifiedUnlockedCats = notifiedCats;
    }

    // 好友残局挑衅 / 求助破局首胜礼盒（每关限领 1 次防刷）+ 胜负对比文案
    let challengeReward: ChallengeVictoryReward | null = null;
    let challengeVictorySummary: string | null = null;
    if (this.activeChallenge) {
      const challengeKey = this.currentLevel.id;
      const targetMoves = this.activeChallenge.targetMoves;
      const beatTarget =
        this.activeChallenge.mode === 'versus' && targetMoves
          ? this.state.moveCount <= targetMoves
          : true;

      if (this.activeChallenge.mode === 'help') {
        challengeVictorySummary = `成功帮好友破局（${this.state.moveCount} 步）！`;
      } else if (targetMoves) {
        const diff = targetMoves - this.state.moveCount;
        if (diff > 0) {
          challengeVictorySummary = `反超成功！比好友（${targetMoves} 步）少用 ${diff} 步`;
        } else if (diff === 0) {
          challengeVictorySummary = `棋逢对手！与好友（${targetMoves} 步）打平`;
        } else {
          challengeVictorySummary = `已通关！距好友纪录（${targetMoves} 步）差 ${-diff} 步`;
        }
      }

      if (!this.save.claimedChallengeIds.includes(challengeKey)) {
        this.save.claimedChallengeIds.push(challengeKey);
        recomputeCurrencyBalances(this.save);
        challengeReward = {
          reviveTickets: 1,
          fishTreats: 2,
          beatTargetMoves: beatTarget,
        };
      }
    }

    const blameNoteCleared =
      this.save.pendingBlameLevelId === this.currentLevel.id;
    if (blameNoteCleared) {
      this.save.pendingBlameLevelId = null;
    }

    let finalConfession = this.bestConfessionInLevel;
    if (this.clutchEscapedInLevel && this.state.revivesUsed === 0) {
      finalConfession = pickBetterConfession(
        finalConfession,
        createClutchConfession(this.resolveDominantBreedInLevel())
      );
    }

    const receipt: SessionReceiptModel = {
      level: cloneLevelDefinition(this.currentLevel),
      moveCount: this.state.moveCount,
      attemptCount: this.telemetry.getAttemptCount(this.currentLevel.id),
      revivesUsed: this.state.revivesUsed,
      containerSkin: this.save.selectedContainer,
      completedDateText: formatLocalDateSeed(this.nowDate()),
      blockedCount: this.levelBlockedCount,
      clutchEscape: this.clutchEscapedInLevel,
      isDaily: this.isDailyMode,
      footerBrandText: this.policy.receiptFooterBrandText,
      confession: finalConfession,
      featuredCatId: this.getFeaturedCatId(),
      blameNoteCleared,
      allMainCleared: newCompletedCount >= MAIN_LEVELS.length,
    };

    const nextButtonLabel = this.isDailyMode
      ? '返回主线'
      : this.currentLevel.levelNumber < MAIN_LEVELS.length
        ? '下一关'
        : '再玩首关';

    return {
      newlyUnlockedSkin,
      newlyUnlockedCat,
      rankInfo,
      rankPromoted,
      completedMainCount: newCompletedCount,
      receipt,
      nextButtonLabel,
      challengeReward,
      challengeVictorySummary,
    };
  }

  getExecutableReviveOptions(): ExecutableReviveChoice[] {
    if (this.state.status !== 'lost') {
      return [];
    }

    this.verifiedReviveCache.clear();
    this.verifiedReviveStateVersion = this.stateVersion;

    const rawOptions = getAvailableReviveOptions(this.state);
    const dailyQuotaLeft = this.getDailyReviveQuotaRemaining();
    const result: ExecutableReviveChoice[] = [];

    for (const opt of rawOptions) {
      const verified = applyVerifiedRevive(this.state, opt.type);
      if (!verified.changed) continue;
      this.verifiedReviveCache.set(opt.type, verified);

      let returnedCount: number | undefined;
      let resolvedLabel = opt.label;
      if (opt.type === 'return_two') {
        const retEvt = verified.events.find(
          (e): e is Extract<GameEvent, { type: 'revived' }> =>
            e.type === 'revived'
        );
        returnedCount = retEvt?.returnedCats ? retEvt.returnedCats.length : 2;
        if (returnedCount !== 2) {
          resolvedLabel = `退 ${returnedCount} 猫 + 开第 6 垫`;
        }
      }
      const enrichedOpt = {
        ...opt,
        label: resolvedLabel,
        ...(returnedCount !== undefined ? { returnedCount } : {}),
      };

      if (opt.isFreeOnce) {
        result.push({
          ...enrichedOpt,
          directFree: true,
          directBadgeText: '限免',
        });
      } else if (this.save.reviveTickets > 0) {
        result.push({
          ...enrichedOpt,
          directFree: true,
          usesReviveTicket: true,
          directBadgeText: `礼盒券 ×${this.save.reviveTickets}`,
        });
      } else if (this.policy.reviveGateMode === 'daily_quota') {
        if (dailyQuotaLeft > 0) {
          result.push({
            ...enrichedOpt,
            directFree: true,
            directBadgeText: `救场券 ${dailyQuotaLeft}`,
          });
        }
      } else {
        result.push({
          ...enrichedOpt,
          directFree: false,
          directBadgeText: this.policy.reviveGateMode === 'rewarded_video' ? '看视频' : '3s',
        });
      }
    }

    return result;
  }

  beginSimulatedAd(
    placement: AdPlacement,
    durationMs = DEFAULT_AD_DURATION_MS
  ): RewardClaimToken {
    const token: RewardClaimToken = {
      sessionId: this.sessionId,
      stateVersion: this.stateVersion,
      placement,
    };
    this.pendingRewardToken = token;
    this.adGate.start(placement, durationMs);
    return token;
  }

  abortSimulatedAd(): { rewarded: false; shouldRestoreDeadEnd: boolean } {
    this.pendingRewardToken = null;
    const aborted = this.adGate.abort();
    this.telemetry.recordAdAbort();
    this.persist();
    return {
      rewarded: aborted.rewarded,
      shouldRestoreDeadEnd: !aborted.rewarded && this.state.status === 'lost',
    };
  }

  commitSimulatedAdClaim(
    nowMs: number
  ): { applied: boolean; transition: SessionTransitionOutput | null; restoreDeadEnd: boolean } {
    const token = this.pendingRewardToken;
    this.pendingRewardToken = null;
    const result = this.adGate.complete();
    if (
      !result.rewarded ||
      !result.placement ||
      !token ||
      token.sessionId !== this.sessionId ||
      token.stateVersion !== this.stateVersion ||
      token.placement !== result.placement
    ) {
      return { applied: false, transition: null, restoreDeadEnd: false };
    }
    return this.commitPlacementReward(token, nowMs, false);
  }

  /**
   * 供微信真实激励视频（onClose isEnded === true）、好友礼盒免广救场券或小红书本地免费额度直接兑现
   */
  commitDirectPlacement(
    placement: AdPlacement,
    nowMs: number,
    useDailyQuota: boolean,
    useReviveTicket = false
  ): { applied: boolean; transition: SessionTransitionOutput | null; restoreDeadEnd: boolean } {
    const token: RewardClaimToken = {
      sessionId: this.sessionId,
      stateVersion: this.stateVersion,
      placement,
    };
    return this.commitPlacementReward(token, nowMs, useDailyQuota, useReviveTicket);
  }

  private trySpendReviveTicket(): boolean {
    this.syncExternalSaveFromStorage();
    if (this.save.reviveTickets <= 0) {
      return false;
    }
    this.save.spentTicketOps.push(createLedgerOpId('tk'));
    recomputeCurrencyBalances(this.save);
    return true;
  }

  private commitPlacementReward(
    token: RewardClaimToken,
    nowMs: number,
    useDailyQuota: boolean,
    useReviveTicket = false
  ): { applied: boolean; transition: SessionTransitionOutput | null; restoreDeadEnd: boolean } {
    if (
      token.sessionId !== this.sessionId ||
      token.stateVersion !== this.stateVersion
    ) {
      return { applied: false, transition: null, restoreDeadEnd: false };
    }

    if (token.placement === 'hint_step') {
      if (this.state.status !== 'playing') {
        return { applied: false, transition: null, restoreDeadEnd: false };
      }
      const guide = this.findRecommendedGuidePlan();
      if (!guide) {
        return { applied: false, transition: null, restoreDeadEnd: false };
      }
      if (useReviveTicket) {
        if (!this.trySpendReviveTicket()) {
          return { applied: false, transition: null, restoreDeadEnd: false };
        }
      } else if (useDailyQuota && !this.consumeDailyQuota()) {
        return { applied: false, transition: null, restoreDeadEnd: false };
      }
      this.manualGuideRemainingSteps = 1;
      this.manualHintsUsedInRun += 1;
      this.persist();
      return { applied: true, transition: null, restoreDeadEnd: false };
    }

    if (token.placement === 'preunlock_sixth_slot') {
      const prev = this.state;
      const res = applyPreUnlockSixthSlot(this.state);
      if (!res.changed) {
        return { applied: false, transition: null, restoreDeadEnd: false };
      }
      if (useReviveTicket) {
        if (!this.trySpendReviveTicket()) {
          return { applied: false, transition: null, restoreDeadEnd: false };
        }
      } else if (useDailyQuota && !this.consumeDailyQuota()) {
        return { applied: false, transition: null, restoreDeadEnd: false };
      }
      const transition = this.applyTransition(prev, res.state, res.events, nowMs);
      return { applied: true, transition, restoreDeadEnd: false };
    }

    const option: ReviveOptionType =
      token.placement === 'revive_magnet' ? 'magnet' : 'return_two';
    const prev = this.state;
    const cached =
      this.verifiedReviveStateVersion === this.stateVersion
        ? this.verifiedReviveCache.get(option)
        : undefined;
    const revived = cached ?? applyVerifiedRevive(this.state, option);

    if (!revived.changed) {
      return {
        applied: false,
        transition: null,
        restoreDeadEnd: this.state.status === 'lost',
      };
    }

    if (useReviveTicket) {
      if (!this.trySpendReviveTicket()) {
        return {
          applied: false,
          transition: null,
          restoreDeadEnd: this.state.status === 'lost',
        };
      }
    } else if (useDailyQuota && !this.consumeDailyQuota()) {
      return {
        applied: false,
        transition: null,
        restoreDeadEnd: this.state.status === 'lost',
      };
    }

    this.pendingTerminalModal = null;
    this.verifiedReviveCache.clear();
    this.telemetry.recordRevive(option);
    const transition = this.applyTransition(prev, revived.state, revived.events, nowMs);
    return { applied: true, transition, restoreDeadEnd: false };
  }

  markUnlockedSkinsSeen(): void {
    const completedCount = this.getCompletedMainCount();
    let changed = false;
    for (const skin of CONTAINER_SKINS) {
      if (
        skin.unlockCompletedLevels > 0 &&
        isContainerUnlocked(skin.id, completedCount, this.save.bonusUnlockedSkins) &&
        !this.save.seenUnlockedSkins.includes(skin.id)
      ) {
        this.save.seenUnlockedSkins.push(skin.id);
        changed = true;
      }
    }
    if (changed) {
      this.persist();
    }
  }

  selectContainerSkin(skinId: ContainerSkinId): boolean {
    if (
      !isContainerUnlocked(
        skinId,
        this.getCompletedMainCount(),
        this.save.bonusUnlockedSkins
      )
    ) {
      return false;
    }
    this.save.selectedContainer = skinId;
    if (!this.save.seenUnlockedSkins.includes(skinId)) {
      this.save.seenUnlockedSkins.push(skinId);
    }
    this.persist();
    return true;
  }

  isContainerSkinUnlocked(skinId: ContainerSkinId): boolean {
    return isContainerUnlocked(
      skinId,
      this.getCompletedMainCount(),
      this.save.bonusUnlockedSkins
    );
  }

  isLoungeCatUnlockedNow(catId: LoungeCatId): boolean {
    return isLoungeCatUnlocked(
      catId,
      this.getCompletedMainCount(),
      this.getCompletedDailyCount(),
      this.save.bonusUnlockedCats
    );
  }

  setMuted(muted: boolean): void {
    this.save.muted = muted;
    this.persist();
  }

  /**
   * 隐形双态路由：新玩家（0 通关）直接进 Lv.1 盘面零阻断；老玩家复访落驿站主页直撸主子。
   */
  shouldStartAtHomeHub(): boolean {
    return this.getCompletedMainCount() > 0;
  }

  getLastPlayMood(): PlayMoodKind {
    return this.lastPlayMood;
  }

  hasPendingBlameNoteForCurrentLevel(): boolean {
    return this.save.pendingBlameLevelId === this.currentLevel.id;
  }

  getUnlockedLoungeCats(): LoungeCatSpec[] {
    return getUnlockedLoungeCats(
      this.getCompletedMainCount(),
      this.getCompletedDailyCount(),
      this.save.bonusUnlockedCats
    );
  }

  hasUnseenUnlockedCats(): boolean {
    return (
      getUnseenUnlockedCats(
        this.save,
        this.getCompletedMainCount(),
        this.getCompletedDailyCount()
      ).length > 0
    );
  }

  hasUnseenLoungeBadges(): boolean {
    return this.hasUnseenUnlockedCats() || this.hasUnseenUnlockedSkins();
  }

  markUnlockedCatsSeen(): void {
    const completedCount = this.getCompletedMainCount();
    const dailyCount = this.getCompletedDailyCount();
    const seen = this.save.seenUnlockedCats ?? [];
    let changed = false;
    for (let i = 0; i < LOUNGE_CATS.length; i++) {
      const cat = LOUNGE_CATS[i]!;
      if (
        cat.unlockCompletedLevels > 0 &&
        isLoungeCatUnlocked(
          cat.id,
          completedCount,
          dailyCount,
          this.save.bonusUnlockedCats
        ) &&
        !seen.includes(cat.id)
      ) {
        seen.push(cat.id);
        changed = true;
      }
    }
    if (changed) {
      this.save.seenUnlockedCats = seen;
      this.persist();
    }
  }

  getFeaturedCatId(): LoungeCatId {
    const id = this.save.featuredCatId ?? 'orange_tabby';
    if (this.isLoungeCatUnlockedNow(id)) {
      return id;
    }
    return 'orange_tabby';
  }

  setFeaturedCat(catId: LoungeCatId): boolean {
    if (!this.isLoungeCatUnlockedNow(catId)) {
      return false;
    }
    this.save.featuredCatId = catId;
    const seen = this.save.seenUnlockedCats ?? [];
    if (!seen.includes(catId)) {
      seen.push(catId);
      this.save.seenUnlockedCats = seen;
    }
    this.persist();
    return true;
  }

  getLoungeChonk(): LoungeChonkLevel {
    return this.save.loungeChonk ?? 'normal';
  }

  setLoungeChonk(level: LoungeChonkLevel): void {
    this.save.loungeChonk = level;
    this.persist();
  }

  isLoungeNightMode(): boolean {
    return Boolean(this.save.loungeNightMode);
  }

  setLoungeNightMode(night: boolean): void {
    this.save.loungeNightMode = night;
    this.persist();
  }

  isBgmMuted(): boolean {
    return Boolean(this.save.bgmMuted);
  }

  setBgmMuted(muted: boolean): void {
    this.save.bgmMuted = muted;
    this.persist();
  }

  getCatPetCount(catId: LoungeCatId): number {
    return this.save.catPetCompletions?.[catId] ?? 0;
  }

  recordCatPetCompletion(catId: LoungeCatId): number {
    const map = this.save.catPetCompletions ?? {};
    const next = (map[catId] ?? 0) + 1;
    map[catId] = next;
    this.save.catPetCompletions = map;
    this.persist();
    return next;
  }

  getStationArchiveSummary(): StationArchiveSummary {
    const data = this.telemetry.getData();
    const totalMoves = data.records.reduce((acc, r) => acc + r.moveCount, 0);
    const totalRevives = data.records.reduce(
      (acc, r) => acc + r.revivesTriggered.length,
      0
    );
    const completedMainCount = this.getCompletedMainCount();
    return {
      completedMainCount,
      totalMoves,
      totalRevives,
      rank: resolveStationRank(completedMainCount),
      telemetryJson: this.telemetry.exportJson(),
    };
  }

  getWinningMoveCatIds(): string[] {
    const res = solveStateAStar(this.state, {
      maxExpandedStates: 32000,
      maxAllowedPeakSlots: this.state.maxSlots,
    });
    return res.winningMoves;
  }

  // =========================================================================
  // 零后端三端通用合规「分享礼盒 & 残局挑衅」业务接口
  // =========================================================================

  getStationCode(): string {
    return this.save.stationCode;
  }

  getReviveTickets(): number {
    return this.save.reviveTickets;
  }

  getFishTreats(): number {
    return this.save.fishTreats;
  }

  getShareGiftStatus(): ShareGiftStatus {
    return {
      stationCode: this.save.stationCode,
      claimedCount: this.save.claimedFriendCodes.length,
      claimedCodes: [...this.save.claimedFriendCodes],
      reviveTickets: this.save.reviveTickets,
      fishTreats: this.save.fishTreats,
      bonusUnlockedSkins: [...this.save.bonusUnlockedSkins],
      bonusUnlockedCats: [...this.save.bonusUnlockedCats],
      milestones: SHARE_GIFT_MILESTONES,
    };
  }

  redeemFriendGiftCode(rawInput: string): FriendGiftRedeemResult {
    // 先与同源其他标签页的最新存档合并，防止双标签并发拆礼盒互相覆盖
    this.syncExternalSaveFromStorage();

    const check = validateFriendGiftRedemption(
      rawInput,
      this.save.stationCode,
      this.save.claimedFriendCodes
    );
    if (!check.ok) {
      return { ok: false, message: check.message };
    }

    this.save.claimedFriendCodes.push(check.code);
    const newCount = this.save.claimedFriendCodes.length;
    const reward = getRewardForFriendCount(newCount);

    let unlockedSkin: ContainerSkinSpec | null = null;
    if (reward.unlockBonusContainer) {
      const completed = this.getCompletedMainCount();
      const locked = CONTAINER_SKINS.find(
        (s) => !isContainerUnlocked(s.id, completed, this.save.bonusUnlockedSkins)
      );
      if (locked) {
        this.save.giftSkinOps.push(check.code);
        this.save.bonusUnlockedSkins.push(locked.id);
        if (!this.save.notifiedUnlockedSkins.includes(locked.id)) {
          this.save.notifiedUnlockedSkins.push(locked.id);
        }
        unlockedSkin = locked;
      } else {
        // 容器已全解锁则改赠双倍小鱼干
        this.save.extraBonusTreatsOps.push(check.code);
      }
    }

    let unlockedCat: LoungeCatSpec | null = null;
    if (reward.unlockCatId) {
      if (!this.save.bonusUnlockedCats.includes(reward.unlockCatId)) {
        this.save.bonusUnlockedCats.push(reward.unlockCatId);
      }
      if (!this.save.notifiedUnlockedCats.includes(reward.unlockCatId)) {
        this.save.notifiedUnlockedCats.push(reward.unlockCatId);
      }
      unlockedCat = LOUNGE_CATS.find((c) => c.id === reward.unlockCatId) ?? null;
    }

    recomputeCurrencyBalances(this.save);
    this.persist();

    const parts: string[] = [
      `免广救场券 +${reward.reviveTickets}`,
      `小鱼干 +${reward.fishTreats}`,
    ];
    if (unlockedSkin) parts.push(`提前解锁【${unlockedSkin.name}】`);
    if (unlockedCat) parts.push(`解锁限定主子【${unlockedCat.name}】`);

    return {
      ok: true,
      code: check.code,
      rewardTitle: reward.title,
      reviveTicketsAdded: reward.reviveTickets,
      fishTreatsAdded: reward.fishTreats,
      unlockedSkin,
      unlockedCat,
      message: `已拆开「${reward.title}」：${parts.join('、')}！`,
    };
  }

  consumeFishTreat(): { consumed: boolean; remaining: number } {
    this.syncExternalSaveFromStorage();
    if (this.save.fishTreats <= 0) {
      return { consumed: false, remaining: 0 };
    }
    this.save.spentTreatOps.push(createLedgerOpId('tr'));
    recomputeCurrencyBalances(this.save);
    this.persist();
    return { consumed: true, remaining: this.save.fishTreats };
  }

  getActiveChallenge(): ChallengePayload | null {
    return this.activeChallenge ? { ...this.activeChallenge } : null;
  }

  buildCurrentChallengeToken(mode: 'versus' | 'help'): string {
    if (this.isDailyMode) {
      const dateSeed = this.currentLevel.id.replace(/^daily-/, '');
      return encodeChallengeToken({
        kind: 'daily',
        dateSeed,
        mode,
        targetMoves: mode === 'versus' ? this.state.moveCount : undefined,
      });
    }
    return encodeChallengeToken({
      kind: 'main',
      levelNumber: this.currentLevel.levelNumber,
      mode,
      targetMoves: mode === 'versus' ? this.state.moveCount : undefined,
    });
  }

  startChallengeFromToken(token: string): { ok: boolean; payload?: ChallengePayload } {
    const payload = parseChallengeToken(token);
    if (!payload) return { ok: false };
    this.activeChallenge = payload;
    if (payload.kind === 'daily' && payload.dateSeed) {
      this.loadDailyEndgame(payload.dateSeed, { keepChallenge: true });
    } else {
      this.loadMainLevel(payload.levelNumber ?? 1, { keepChallenge: true });
    }
    return { ok: true, payload };
  }
}
