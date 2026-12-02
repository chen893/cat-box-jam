import {
  applyPreUnlockSixthSlot,
  applyVerifiedRevive,
  canEvacuateTrayCats,
  CHECKIN_DAY_REWARDS,
  cloneGameState,
  cloneLevelDefinition,
  CONTAINER_SKINS,
  createClutchConfession,
  createGameState,
  DEFAULT_AD_DURATION_MS,
  encodeChallengeToken,
  evacuateTrayCats,
  extractMoveConfession,
  formatLocalDateSeed,
  generateStationCode,
  getAvailableReviveOptions,
  getCatHeartsRequired,
  getCheckInRewardForDay,
  getDailyLevel,
  getMainLevel,
  getNextMilestoneChest,
  getRewardForFriendCount,
  getUnlockedLoungeCats,
  HEART_MILESTONE_REWARDS,
  isContainerUnlocked,
  isLoungeCatUnlocked,
  isWarningState,
  LOUNGE_CATS,
  MAIN_LEVELS,
  parseChallengeToken,
  pickBetterConfession,
  PROGRESS_MILESTONE_CHESTS,
  resolveFirstClearFishTreats,
  resolveWinStreakBonus,
  RewardedAdGate,
  SHARE_GIFT_MILESTONES,
  solveStateAStar,
  tapBufferCat,
  tapCat,
  tapGridCell,
  TelemetryRecorder,
  validateFriendGiftRedemption,
  type AdPlacement,
  type CatBreedId,
  type ChallengePayload,
  type CheckInDayReward,
  type ContainerSkinId,
  type ContainerSkinSpec,
  type GameEvent,
  type GameState,
  type HeartMilestoneReward,
  type LevelDefinition,
  type LoungeCatId,
  type LoungeCatSpec,
  type LoungeChonkLevel,
  type MatchConfession,
  type ProgressMilestoneChest,
  type ReviveOption,
  type ReviveOptionType,
  type ShareGiftMilestone,
  type TransitionResult,
  type WinStreakBonusInfo,
} from '@cat-box-jam/core';
import { WEB_PLATFORM_POLICY, type PlatformPolicy } from './policy.ts';
import {
  createDefaultSave,
  createLedgerOpId,
  DEFAULT_STORAGE_KEY,
  getCatHeartProgressFromSave,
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

export const COMBO_WINDOW_MS = 2800;
export const MAX_UNDO_STACK_DEPTH = 3;
export const MAX_UNDO_PER_LEVEL = 2;

const storageWriteQueues = new WeakMap<StorageAdapter, Promise<void>>();

interface UndoSnapshot {
  state: GameState;
  manualGuideRemainingSteps: number;
  levelBlockedCount: number;
  reachedWarningInLevel: boolean;
  revivesAtWarningInLevel: number;
  clutchEscapedInLevel: boolean;
  bestConfessionInLevel: MatchConfession | null;
}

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
  /** 是否可通过本地免费额度直接兑现（含 Lv.4 首死限免或小红书/无广告位端每日免费额度） */
  directFree: boolean;
  /** 实际退回场边的猫数量（如保底退 3 猫时如实展示为 3） */
  returnedCount?: number;
  /** 按钮角标文案（首次免费 / 免费 N / 看视频） */
  directBadgeText: string;
}

export interface FriendGiftRedeemResult {
  ok: boolean;
  message: string;
  code?: string;
  rewardTitle?: string;
  fishTreatsAdded?: number;
  unlockedSkin?: ContainerSkinSpec | null;
  unlockedCat?: LoungeCatSpec | null;
}

export interface ShareGiftStatus {
  stationCode: string;
  claimedCount: number;
  claimedCodes: readonly string[];
  fishTreats: number;
  bonusUnlockedSkins: readonly ContainerSkinId[];
  bonusUnlockedCats: readonly LoungeCatId[];
  milestones: readonly ShareGiftMilestone[];
}

export interface CheckInStatus {
  claimedDays: readonly number[];
  nextDay: number | null;
  canClaimToday: boolean;
  lastCheckInDate: string | null;
  rewards: readonly CheckInDayReward[];
}

export interface CheckInClaimResult {
  ok: boolean;
  reason?: 'already_claimed_today' | 'clock_rollback' | 'all_claimed';
  message: string;
  reward?: CheckInDayReward;
  unlockedSkin?: ContainerSkinSpec | null;
  unlockedCat?: LoungeCatSpec | null;
}

export interface CatHeartStatus {
  catId: LoungeCatId;
  current: number;
  required: number;
  maxed: boolean;
  stampUnlocked: boolean;
}

export interface FeedCatResult {
  consumed: boolean;
  remainingTreats: number;
  heartStatus: CatHeartStatus;
  justMaxedHeart: boolean;
  triggeredMilestone: HeartMilestoneReward | null;
}

export interface ProgressChestStatus {
  completedMainCount: number;
  nextChest: ProgressMilestoneChest | null;
  stepInCycle: number;
  cycleLength: number;
}

export interface ChallengeVictoryReward {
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
  stampCatId?: LoungeCatId;
  stampMaxedHeart?: boolean;
  blameNoteCleared?: boolean;
  allMainCleared?: boolean;
  winStreak?: number;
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
  fishTreatsEarned: number;
  streakBonusTreats: number;
  winStreak: number;
  winStreakBonus: WinStreakBonusInfo;
  claimedMilestoneChest: ProgressMilestoneChest | null;
  progressChestStatus: ProgressChestStatus;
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
  bufferIndex?: number;
  badgeText: string;
}

export interface DispatchBannerInfo {
  title: string;
  badgeLabel: string;
  accentHex: string;
}

export interface MechanicHintInfo {
  kind: 'sleep' | 'tunnel' | 'paper_bag' | 'taped' | 'blind_conveyor' | 'crux';
  text: string;
}

export interface StationArchiveSummary {
  completedMainCount: number;
  totalMoves: number;
  totalRevives: number;
  winStreak: number;
  bestWinStreak: number;
  maxedHeartCatsCount: number;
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
 * 纯血无 DOM 的游戏会话业务控制器（v3.0 纯 IAA 单货币架构）：
 * 统一管理跨端存档、局次版本、纯内存撤回栈、移出2猫、连胜火焰、每5关礼盒、
 * 7日迎客签、撸猫3-5爱心、救场预验与兑现、终局待办与面单快照。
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

  /** 纯内存撤回快照栈（最多保留 3 步，严禁写入 GameState 或持久化存储） */
  private undoStack: UndoSnapshot[] = [];
  private undoUsedInRun = 0;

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
    this.undoStack = [];
    this.resetLevelMetrics();
    this.isDailyMode = savedRun.isDaily;
    this.currentLevel = restoredLevel;
    this.state = cloneGameState(savedRun.state);
    this.manualHintsUsedInRun = savedRun.manualHintsUsed;
    this.undoUsedInRun = savedRun.undoUsed ?? 0;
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
   * 异步启动：先读取存档，再装载玩家当前主线关卡。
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

  getMaxUnlockedMainLevel(): number {
    let contiguousCleared = 0;
    for (let i = 0; i < MAIN_LEVELS.length; i++) {
      if (this.save.completedLevelIds.indexOf(MAIN_LEVELS[i]!.id) !== -1) {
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

  getLevelBestMoves(levelNumber: number): number | null {
    const id = `lv-${String(Math.floor(levelNumber)).padStart(2, '0')}`;
    const v = this.save.levelBestMoves[id];
    return typeof v === 'number' && v > 0 ? v : null;
  }

  // =========================================================================
  // 连胜火焰状态机（4 条硬规则）
  // =========================================================================

  getWinStreak(): number {
    return this.save.winStreak;
  }

  getBestWinStreak(): number {
    return this.save.bestWinStreak;
  }

  getWinStreakBonus(): WinStreakBonusInfo {
    return resolveWinStreakBonus(this.save.winStreak);
  }

  /** 是否正在挑战当前最高未通关主线前沿关 */
  isPlayingMainFrontier(): boolean {
    if (this.isDailyMode || this.activeChallenge !== null) return false;
    if (!this.currentLevel) return false;
    const id = this.currentLevel.id;
    return (
      this.save.completedLevelIds.indexOf(id) === -1 &&
      this.currentLevel.levelNumber === this.getMaxUnlockedMainLevel()
    );
  }

  /**
   * 规则 3：死局放弃或局内走出有效步后主动重开/换关，若 winStreak >= 2 须先弹二次确认警告
   */
  wouldActionBreakWinStreak(): boolean {
    if (this.save.winStreak <= 0 || !this.isPlayingMainFrontier() || !this.state) {
      return false;
    }
    if (this.state.status === 'won') return false;
    return this.state.status === 'lost' || this.state.moveCount > 0;
  }

  shouldWarnWinStreakBreak(): boolean {
    return this.save.winStreak >= 2 && this.wouldActionBreakWinStreak();
  }

  private breakWinStreakIfAbandoningFrontier(): void {
    if (this.wouldActionBreakWinStreak()) {
      this.save.winStreak = 0;
    }
  }

  // =========================================================================
  // 主动道具查询（单步提示 / 撤回 1 步 / 移出 2 猫）
  // =========================================================================

  getFreeHintsQuotaPerRun(): number {
    return 1 + resolveWinStreakBonus(this.save.winStreak).extraFreeHints;
  }

  getRemainingFreeHints(): number {
    return Math.max(0, this.getFreeHintsQuotaPerRun() - this.manualHintsUsedInRun);
  }

  canUseFreeHint(): boolean {
    return this.state.status === 'playing' && this.getRemainingFreeHints() > 0;
  }

  getRemainingUndos(): number {
    return Math.max(0, MAX_UNDO_PER_LEVEL - this.undoUsedInRun);
  }

  getUndoStackDepth(): number {
    return this.undoStack.length;
  }

  canUndoLastMove(): boolean {
    return (
      Boolean(this.state) &&
      this.state.status === 'playing' &&
      this.undoStack.length > 0 &&
      this.undoUsedInRun < MAX_UNDO_PER_LEVEL
    );
  }

  canEvacuateTray(): boolean {
    return Boolean(this.state) && canEvacuateTrayCats(this.state);
  }

  canExecutePlacement(placement: AdPlacement): boolean {
    if (!this.state) return false;
    switch (placement) {
      case 'hint_step':
        return this.canRequestManualGuide();
      case 'undo_move':
        return this.canUndoLastMove();
      case 'evacuate_two':
        return this.canEvacuateTray();
      case 'preunlock_sixth_slot':
        return (
          this.state.status === 'playing' &&
          this.state.maxSlots === 5 &&
          this.state.slots.length >= 4
        );
      case 'revive_return_two':
        return this.getExecutableReviveOptions().some((o) => o.type === 'return_two');
      case 'revive_magnet':
        return this.getExecutableReviveOptions().some((o) => o.type === 'magnet');
    }
  }

  // =========================================================================
  // 存档同步与持久化
  // =========================================================================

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
      undoUsed: this.undoUsedInRun,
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
    return this.save.completedLevelIds.filter((id) => id.indexOf('lv-') === 0).length;
  }

  getCompletedDailyCount(): number {
    return this.save.completedLevelIds.filter((id) => id.indexOf('daily-') === 0).length;
  }

  getProgressChestStatus(): ProgressChestStatus {
    const completedMainCount = this.getCompletedMainCount();
    const nextChest = getNextMilestoneChest(completedMainCount);
    const cycleLength = 5;
    const stepInCycle = nextChest
      ? completedMainCount - (nextChest.levelMilestone - cycleLength)
      : cycleLength;
    return {
      completedMainCount,
      nextChest,
      stepInCycle: Math.max(0, Math.min(cycleLength, stepInCycle)),
      cycleLength,
    };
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
    if (level.tier === 'crux') {
      return { kind: 'crux', text: '加急大箱 · 留足空垫' };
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
    this.undoStack = [];
    this.undoUsedInRun = 0;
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
      preserveStreak?: boolean;
    }
  ): LevelDefinition {
    const targetNum = Math.max(
      1,
      Math.min(MAIN_LEVELS.length, Math.floor(levelNumber))
    );
    const switchingAwayFromFrontier =
      !options?.preserveStreak &&
      !options?.keepChallenge &&
      this.currentLevel &&
      (this.currentLevel.levelNumber !== targetNum || this.state?.status === 'lost');
    if (switchingAwayFromFrontier) {
      this.breakWinStreakIfAbandoningFrontier();
    }

    const wasInChallengeOrDaily =
      Boolean(options?.fromChallengeOrDaily) ||
      this.isDailyMode ||
      this.activeChallenge !== null;
    this.isDailyMode = false;
    if (!options?.keepChallenge) {
      this.activeChallenge = null;
    }

    if (!options?.keepChallenge || this.isMainLevelUnlocked(targetNum)) {
      this.save.currentLevelNumber = targetNum;
    } else {
      this.save.currentLevelNumber = Math.min(
        this.save.currentLevelNumber,
        this.getMaxUnlockedMainLevel()
      );
    }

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
    this.breakWinStreakIfAbandoningFrontier();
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
        preserveStreak: true,
      });
    }
    if (wasChallenge) {
      const savedMain = this.save.mainActiveRun;
      if (savedMain && savedMain.state.status === 'playing') {
        return this.loadMainLevel(savedMain.levelNumber, {
          fromChallengeOrDaily: true,
          preserveStreak: true,
        });
      }
      return this.loadMainLevel(
        Math.min(this.save.currentLevelNumber, this.getMaxUnlockedMainLevel()),
        { fromChallengeOrDaily: true, preserveStreak: true }
      );
    }
    const nextNum =
      this.currentLevel.levelNumber < MAIN_LEVELS.length
        ? this.currentLevel.levelNumber + 1
        : 1;
    return this.loadMainLevel(nextNum, { preserveStreak: true });
  }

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
    const firstMove = solved.winningMoves[0];
    if (!firstMove) {
      return null;
    }

    if (firstMove.indexOf('buffer:') === 0) {
      const bufCatId = firstMove.slice('buffer:'.length);
      const bufIdx = (this.state.bufferSlots ?? []).findIndex((c) => c.id === bufCatId);
      if (bufIdx !== -1) {
        return {
          catId: bufCatId,
          destination: 'box',
          bufferIndex: bufIdx,
          badgeText: '点缓冲进箱',
        };
      }
      return null;
    }

    const targetCat = this.state.cats.find((c) => c.id === firstMove);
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

  requestFreeManualGuide(): {
    granted: boolean;
    guide: TutorialGuidePlan | null;
    reason?: 'no_free_left' | 'no_move';
  } {
    if (this.state.status !== 'playing') {
      return { granted: false, guide: null, reason: 'no_move' };
    }
    if (this.getRemainingFreeHints() <= 0) {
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

  private captureUndoSnapshot(): UndoSnapshot {
    return {
      state: cloneGameState(this.state),
      manualGuideRemainingSteps: this.manualGuideRemainingSteps,
      levelBlockedCount: this.levelBlockedCount,
      reachedWarningInLevel: this.reachedWarningInLevel,
      revivesAtWarningInLevel: this.revivesAtWarningInLevel,
      clutchEscapedInLevel: this.clutchEscapedInLevel,
      bestConfessionInLevel: this.bestConfessionInLevel
        ? { ...this.bestConfessionInLevel }
        : null,
    };
  }

  private recordOrPurgeUndoAfterMove(
    preSnapshot: UndoSnapshot,
    events: readonly GameEvent[]
  ): void {
    const revealedPaperBag = events.some((e) => e.type === 'paper_bag_revealed');
    const advancedBlindConveyor =
      Boolean(this.state.blindConveyor) && events.some((e) => e.type === 'box_sealed');

    if (revealedPaperBag || advancedBlindConveyor) {
      // 防透视作弊铁律：翻盲袋或推进盲盒带立即清空撤回栈
      this.undoStack = [];
      return;
    }
    this.undoStack.push(preSnapshot);
    if (this.undoStack.length > MAX_UNDO_STACK_DEPTH) {
      this.undoStack.shift();
    }
  }

  private makeIgnoredTransition(prevState: GameState): SessionTransitionOutput {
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

  tapGridCell(x: number, y: number, nowMs: number): SessionTransitionOutput {
    const prevState = this.state;
    const preSnap = this.captureUndoSnapshot();
    const res = tapGridCell(this.state, x, y);
    if (!res.changed && res.events.length === 0) {
      return this.makeIgnoredTransition(prevState);
    }
    if (res.changed) {
      this.recordOrPurgeUndoAfterMove(preSnap, res.events);
      if (this.manualGuideRemainingSteps > 0) {
        this.manualGuideRemainingSteps -= 1;
      }
    }
    return this.applyTransition(prevState, res.state, res.events, nowMs);
  }

  tapCatDirect(catId: string, nowMs: number): SessionTransitionOutput {
    const prevState = this.state;
    const preSnap = this.captureUndoSnapshot();
    const res = tapCat(this.state, catId);
    if (!res.changed && res.events.length === 0) {
      return this.makeIgnoredTransition(prevState);
    }
    if (res.changed) {
      this.recordOrPurgeUndoAfterMove(preSnap, res.events);
      if (this.manualGuideRemainingSteps > 0) {
        this.manualGuideRemainingSteps -= 1;
      }
    }
    return this.applyTransition(prevState, res.state, res.events, nowMs);
  }

  tapBufferCat(bufferIndex: number, nowMs: number): SessionTransitionOutput {
    const prevState = this.state;
    const preSnap = this.captureUndoSnapshot();
    const res = tapBufferCat(this.state, bufferIndex);
    if (!res.changed && res.events.length === 0) {
      return this.makeIgnoredTransition(prevState);
    }
    if (res.changed) {
      this.recordOrPurgeUndoAfterMove(preSnap, res.events);
      if (this.manualGuideRemainingSteps > 0) {
        this.manualGuideRemainingSteps -= 1;
      }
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
    if (this.activeMechanicHint?.kind === 'crux' && nextState.moveCount > 0) {
      this.activeMechanicHint = null;
      mechanicHintCleared = true;
    }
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
        case 'buffer_cat_rejected': {
          if (!vibratePattern) vibratePattern = [14];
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
      const b = this.currentLevel.boxes[i]!;
      counts[b.color] = (counts[b.color] ?? 0) + b.capacity;
    }
    let best: CatBreedId = 'orange';
    let bestCount = -1;
    const breeds: CatBreedId[] = ['orange', 'calico', 'siamese', 'cow', 'void'];
    for (let i = 0; i < breeds.length; i++) {
      const c = counts[breeds[i]!] ?? 0;
      if (c > bestCount) {
        best = breeds[i]!;
        bestCount = c;
      }
    }
    return best;
  }

  private buildVictorySnapshot(): VictorySnapshot {
    const prevCompletedCount = this.getCompletedMainCount();
    const prevRank = resolveStationRank(prevCompletedCount);
    const wasFrontierMain = this.isPlayingMainFrontier();

    let fishTreatsEarned = 0;
    let streakBonusTreats = 0;
    let claimedMilestoneChest: ProgressMilestoneChest | null = null;
    let challengeReward: ChallengeVictoryReward | null = null;
    let challengeVictorySummary: string | null = null;

    // 严格隔离 activeChallenge：好友挑战严禁写入 completedLevelIds、严禁推进主线与连胜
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

      if (this.save.claimedChallengeIds.indexOf(challengeKey) === -1) {
        this.save.claimedChallengeIds.push(challengeKey);
        fishTreatsEarned += 2;
        challengeReward = {
          fishTreats: 2,
          beatTargetMoves: beatTarget,
        };
      }
    } else {
      const levelId = this.currentLevel.id;
      const isFirstCompletion = this.save.completedLevelIds.indexOf(levelId) === -1;
      if (isFirstCompletion) {
        this.save.completedLevelIds.push(levelId);
      }

      // 记录主线每关最佳步数
      if (!this.isDailyMode) {
        const prevBest = this.save.levelBestMoves[levelId];
        if (!prevBest || this.state.moveCount < prevBest) {
          this.save.levelBestMoves[levelId] = this.state.moveCount;
        }
      }

      // 首通小鱼干 G-Set
      if (this.save.firstClearRewardedLevels.indexOf(levelId) === -1) {
        this.save.firstClearRewardedLevels.push(levelId);
        fishTreatsEarned += resolveFirstClearFishTreats(
          this.currentLevel.levelNumber,
          this.currentLevel.tier,
          this.isDailyMode
        );
      }

      // 连胜火焰规则 1 & 2：仅推进最高未通关主线前沿关计连胜（复活通关保连胜！）
      if (wasFrontierMain) {
        this.save.winStreak += 1;
        if (this.save.winStreak > this.save.bestWinStreak) {
          this.save.bestWinStreak = this.save.winStreak;
        }
        const streakBonus = resolveWinStreakBonus(this.save.winStreak);
        if (streakBonus.bonusFishTreats > 0) {
          streakBonusTreats = streakBonus.bonusFishTreats;
          this.save.streakBonusTreatsOps.push(
            `${levelId}-s${this.save.winStreak}:${streakBonusTreats}`
          );
          fishTreatsEarned += streakBonusTreats;
        }
      }

      // 每 5 关进度礼盒（按主线通关总数触发，G-Set 幂等）
      const newMainAfterClear = this.getCompletedMainCount();
      for (let i = 0; i < PROGRESS_MILESTONE_CHESTS.length; i++) {
        const chest = PROGRESS_MILESTONE_CHESTS[i]!;
        if (
          newMainAfterClear >= chest.levelMilestone &&
          this.save.claimedMilestoneChests.indexOf(chest.levelMilestone) === -1
        ) {
          this.save.claimedMilestoneChests.push(chest.levelMilestone);
          fishTreatsEarned += chest.fishTreats;
          claimedMilestoneChest = chest;
        }
      }
    }

    recomputeCurrencyBalances(this.save);

    const newCompletedCount = this.getCompletedMainCount();
    const rankInfo = resolveStationRank(newCompletedCount);
    const rankPromoted = rankInfo.title !== prevRank.title;
    this.telemetry.finishAttempt('won', this.state.moveCount);

    const newlyUnlockedSkin =
      CONTAINER_SKINS.find(
        (s) =>
          s.unlockCompletedLevels > 0 &&
          isContainerUnlocked(s.id, newCompletedCount, this.save.bonusUnlockedSkins) &&
          this.save.notifiedUnlockedSkins.indexOf(s.id) === -1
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
          notifiedCats.indexOf(c.id) === -1
      ) ?? null;

    if (newlyUnlockedCat) {
      notifiedCats.push(newlyUnlockedCat.id);
      this.save.notifiedUnlockedCats = notifiedCats;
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

    const stampCatId = this.getSelectedStampCatId();
    const stampMaxedHeart = this.save.claimedCatHeartRewards.indexOf(stampCatId) !== -1;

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
      stampCatId,
      stampMaxedHeart,
      blameNoteCleared,
      allMainCleared: newCompletedCount >= MAIN_LEVELS.length,
      winStreak: this.save.winStreak,
    };

    const nextButtonLabel = this.isDailyMode
      ? '返回主线'
      : this.activeChallenge
        ? '返回我的关卡'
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
      fishTreatsEarned,
      streakBonusTreats,
      winStreak: this.save.winStreak,
      winStreakBonus: resolveWinStreakBonus(this.save.winStreak),
      claimedMilestoneChest,
      progressChestStatus: this.getProgressChestStatus(),
    };
  }

  // =========================================================================
  // 复活与激励视频 / 每日额度兑现（极简纯 IAA，零免广券）
  // =========================================================================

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
      } else if (this.policy.reviveGateMode === 'daily_quota') {
        if (dailyQuotaLeft > 0) {
          result.push({
            ...enrichedOpt,
            directFree: true,
            directBadgeText: `免费 ${dailyQuotaLeft}`,
          });
        }
      } else {
        result.push({
          ...enrichedOpt,
          directFree: false,
          directBadgeText: '看视频',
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
   * 供微信真实激励视频（onClose isEnded === true）或小红书/无广告位端本地每日免费额度直接兑现
   */
  commitDirectPlacement(
    placement: AdPlacement,
    nowMs: number,
    useDailyQuota: boolean
  ): { applied: boolean; transition: SessionTransitionOutput | null; restoreDeadEnd: boolean } {
    const token: RewardClaimToken = {
      sessionId: this.sessionId,
      stateVersion: this.stateVersion,
      placement,
    };
    return this.commitPlacementReward(token, nowMs, useDailyQuota);
  }

  private commitPlacementReward(
    token: RewardClaimToken,
    nowMs: number,
    useDailyQuota: boolean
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
      if (useDailyQuota && !this.consumeDailyQuota()) {
        return { applied: false, transition: null, restoreDeadEnd: false };
      }
      this.manualGuideRemainingSteps = 1;
      this.manualHintsUsedInRun += 1;
      this.persist();
      return { applied: true, transition: null, restoreDeadEnd: false };
    }

    if (token.placement === 'undo_move') {
      if (!this.canUndoLastMove()) {
        return { applied: false, transition: null, restoreDeadEnd: false };
      }
      if (useDailyQuota && !this.consumeDailyQuota()) {
        return { applied: false, transition: null, restoreDeadEnd: false };
      }
      const prev = this.state;
      const snap = this.undoStack.pop()!;
      this.undoUsedInRun += 1;
      this.manualGuideRemainingSteps = snap.manualGuideRemainingSteps;
      this.levelBlockedCount = snap.levelBlockedCount;
      this.reachedWarningInLevel = snap.reachedWarningInLevel;
      this.revivesAtWarningInLevel = snap.revivesAtWarningInLevel;
      this.clutchEscapedInLevel = snap.clutchEscapedInLevel;
      this.bestConfessionInLevel = snap.bestConfessionInLevel;
      const transition = this.applyTransition(
        prev,
        cloneGameState(snap.state),
        [{ type: 'move_undone' }],
        nowMs
      );
      return { applied: true, transition, restoreDeadEnd: false };
    }

    if (token.placement === 'evacuate_two') {
      const prev = this.state;
      const res = evacuateTrayCats(this.state, 2);
      if (!res.changed) {
        return { applied: false, transition: null, restoreDeadEnd: false };
      }
      if (useDailyQuota && !this.consumeDailyQuota()) {
        return { applied: false, transition: null, restoreDeadEnd: false };
      }
      // 使用移出 2 猫后清空撤回栈
      this.undoStack = [];
      const transition = this.applyTransition(prev, res.state, res.events, nowMs);
      return { applied: true, transition, restoreDeadEnd: false };
    }

    if (token.placement === 'preunlock_sixth_slot') {
      const prev = this.state;
      const res = applyPreUnlockSixthSlot(this.state);
      if (!res.changed) {
        return { applied: false, transition: null, restoreDeadEnd: false };
      }
      if (useDailyQuota && !this.consumeDailyQuota()) {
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

    if (useDailyQuota && !this.consumeDailyQuota()) {
      return {
        applied: false,
        transition: null,
        restoreDeadEnd: this.state.status === 'lost',
      };
    }

    this.pendingTerminalModal = null;
    this.verifiedReviveCache.clear();
    // 死局复活后清空撤回栈
    this.undoStack = [];
    this.telemetry.recordRevive(option);
    const transition = this.applyTransition(prev, revived.state, revived.events, nowMs);
    return { applied: true, transition, restoreDeadEnd: false };
  }

  // =========================================================================
  // 皮肤 / 猫窝 / 独立印章 / 极轻 3–5 颗爱心撸猫
  // =========================================================================

  markUnlockedSkinsSeen(): void {
    const completedCount = this.getCompletedMainCount();
    let changed = false;
    for (const skin of CONTAINER_SKINS) {
      if (
        (skin.unlockCompletedLevels > 0 || Boolean(skin.exclusiveSource)) &&
        isContainerUnlocked(skin.id, completedCount, this.save.bonusUnlockedSkins) &&
        this.save.seenUnlockedSkins.indexOf(skin.id) === -1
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
    if (this.save.seenUnlockedSkins.indexOf(skinId) === -1) {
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
        (cat.unlockCompletedLevels > 0 || Boolean(cat.exclusiveSource)) &&
        isLoungeCatUnlocked(
          cat.id,
          completedCount,
          dailyCount,
          this.save.bonusUnlockedCats
        ) &&
        seen.indexOf(cat.id) === -1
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
    if (seen.indexOf(catId) === -1) {
      seen.push(catId);
      this.save.seenUnlockedCats = seen;
    }
    this.persist();
    return true;
  }

  /** 独立猫猫印章管理（换用后实时同步当前结算面单） */
  getSelectedStampCatId(): LoungeCatId {
    const id = this.save.selectedStampCatId ?? this.getFeaturedCatId();
    if (this.isLoungeCatUnlockedNow(id)) {
      return id;
    }
    return this.getFeaturedCatId();
  }

  setSelectedStampCatId(catId: LoungeCatId): boolean {
    if (!this.isLoungeCatUnlockedNow(catId)) {
      return false;
    }
    this.save.selectedStampCatId = catId;
    if (this.lastVictorySnapshot) {
      this.lastVictorySnapshot.receipt.stampCatId = catId;
      this.lastVictorySnapshot.receipt.stampMaxedHeart =
        this.save.claimedCatHeartRewards.indexOf(catId) !== -1;
    }
    this.persist();
    return true;
  }

  getCatHeartStatus(catId: LoungeCatId): CatHeartStatus {
    const prog = getCatHeartProgressFromSave(this.save, catId);
    return {
      catId,
      current: prog.current,
      required: prog.required,
      maxed: prog.maxed,
      stampUnlocked: this.save.claimedCatHeartRewards.indexOf(catId) !== -1,
    };
  }

  getMaxedHeartCatsCount(): number {
    return this.save.claimedCatHeartRewards.length;
  }

  getNextHeartMilestone(): HeartMilestoneReward | null {
    const maxed = this.getMaxedHeartCatsCount();
    for (let i = 0; i < HEART_MILESTONE_REWARDS.length; i++) {
      if (HEART_MILESTONE_REWARDS[i]!.requiredMaxedCats > maxed) {
        return HEART_MILESTONE_REWARDS[i]!;
      }
    }
    return null;
  }

  /**
   * 撸猫房喂鱼干：1 小鱼干 = 1 颗爱心（抚摸不涨心）；
   * 每只猫终身首次填满解锁该猫专属满心印章，并检查 1 / 3 / 6 / 10 / 14 满心猫数里程碑。
   */
  feedCatWithFishTreat(catId: LoungeCatId): FeedCatResult {
    this.syncExternalSaveFromStorage();
    if (this.save.fishTreats <= 0 || !this.isLoungeCatUnlockedNow(catId)) {
      return {
        consumed: false,
        remainingTreats: this.save.fishTreats,
        heartStatus: this.getCatHeartStatus(catId),
        justMaxedHeart: false,
        triggeredMilestone: null,
      };
    }

    const opId = createLedgerOpId('tr');
    this.save.spentTreatOps.push(opId);

    const required = getCatHeartsRequired(catId);
    const ops = this.save.catHeartFeedOps[catId] ?? [];
    const wasMaxed = ops.length >= required;
    if (!wasMaxed) {
      ops.push(opId);
      this.save.catHeartFeedOps[catId] = ops;
    }

    let justMaxedHeart = false;
    let triggeredMilestone: HeartMilestoneReward | null = null;

    if (
      ops.length >= required &&
      this.save.claimedCatHeartRewards.indexOf(catId) === -1
    ) {
      this.save.claimedCatHeartRewards.push(catId);
      justMaxedHeart = true;

      const maxedCount = this.save.claimedCatHeartRewards.length;
      for (let i = 0; i < HEART_MILESTONE_REWARDS.length; i++) {
        const ms = HEART_MILESTONE_REWARDS[i]!;
        if (
          maxedCount >= ms.requiredMaxedCats &&
          this.save.claimedHeartMilestones.indexOf(ms.requiredMaxedCats) === -1
        ) {
          this.save.claimedHeartMilestones.push(ms.requiredMaxedCats);
          triggeredMilestone = ms;
        }
      }
    }

    recomputeCurrencyBalances(this.save);
    this.persist();

    return {
      consumed: true,
      remainingTreats: this.save.fishTreats,
      heartStatus: this.getCatHeartStatus(catId),
      justMaxedHeart,
      triggeredMilestone,
    };
  }

  consumeFishTreat(catId?: LoungeCatId): { consumed: boolean; remaining: number } {
    const res = this.feedCatWithFishTreat(catId ?? this.getFeaturedCatId());
    return { consumed: res.consumed, remaining: res.remainingTreats };
  }

  // =========================================================================
  // 7 日驿站迎客签（纯本地日期防回拨：today > lastCheckInDate）
  // =========================================================================

  getCheckInStatus(): CheckInStatus {
    const today = formatLocalDateSeed(this.nowDate());
    const claimedDays = [...this.save.claimedCheckInDays].sort((a, b) => a - b);
    const nextDay =
      claimedDays.length < CHECKIN_DAY_REWARDS.length ? claimedDays.length + 1 : null;
    const last = this.save.lastCheckInDate;
    const canClaimToday =
      nextDay !== null && (!last || today > last);

    return {
      claimedDays,
      nextDay,
      canClaimToday,
      lastCheckInDate: last,
      rewards: CHECKIN_DAY_REWARDS,
    };
  }

  claimDailyCheckIn(): CheckInClaimResult {
    this.syncExternalSaveFromStorage();
    const today = formatLocalDateSeed(this.nowDate());
    const claimed = this.save.claimedCheckInDays;

    if (claimed.length >= CHECKIN_DAY_REWARDS.length) {
      return {
        ok: false,
        reason: 'all_claimed',
        message: '7 日迎客签已全部领完啦！',
      };
    }

    const last = this.save.lastCheckInDate;
    if (last) {
      if (today === last) {
        return {
          ok: false,
          reason: 'already_claimed_today',
          message: '今日已签到，明天再来领下一份迎客礼吧',
        };
      }
      if (today < last) {
        return {
          ok: false,
          reason: 'clock_rollback',
          message: '检测到系统日期早于上次签到记录，请校准时间后再试',
        };
      }
    }

    const nextDay = claimed.length + 1;
    const reward = getCheckInRewardForDay(nextDay);
    if (!reward) {
      return {
        ok: false,
        reason: 'all_claimed',
        message: '7 日迎客签已全部领完啦！',
      };
    }

    this.save.claimedCheckInDays.push(nextDay);
    this.save.lastCheckInDate = today;

    let unlockedSkin: ContainerSkinSpec | null = null;
    if (reward.unlockContainerId) {
      if (this.save.bonusUnlockedSkins.indexOf(reward.unlockContainerId) === -1) {
        this.save.bonusUnlockedSkins.push(reward.unlockContainerId);
      }
      if (this.save.notifiedUnlockedSkins.indexOf(reward.unlockContainerId) === -1) {
        this.save.notifiedUnlockedSkins.push(reward.unlockContainerId);
      }
      unlockedSkin = CONTAINER_SKINS.find((s) => s.id === reward.unlockContainerId) ?? null;
    }

    let unlockedCat: LoungeCatSpec | null = null;
    if (reward.unlockCatId) {
      if (this.save.bonusUnlockedCats.indexOf(reward.unlockCatId) === -1) {
        this.save.bonusUnlockedCats.push(reward.unlockCatId);
      }
      if (this.save.notifiedUnlockedCats.indexOf(reward.unlockCatId) === -1) {
        this.save.notifiedUnlockedCats.push(reward.unlockCatId);
      }
      unlockedCat = LOUNGE_CATS.find((c) => c.id === reward.unlockCatId) ?? null;
    }

    recomputeCurrencyBalances(this.save);
    this.persist();

    const parts: string[] = [`小鱼干 +${reward.fishTreats}`];
    if (unlockedSkin) parts.push(`限定容器【${unlockedSkin.name}】`);
    if (unlockedCat) parts.push(`限定主子【${unlockedCat.name}】`);

    return {
      ok: true,
      message: `签到第 ${nextDay} 天成功：获得 ${parts.join('、')}！`,
      reward,
      unlockedSkin,
      unlockedCat,
    };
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
      winStreak: this.save.winStreak,
      bestWinStreak: this.save.bestWinStreak,
      maxedHeartCatsCount: this.getMaxedHeartCatsCount(),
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

  getFishTreats(): number {
    return this.save.fishTreats;
  }

  getShareGiftStatus(): ShareGiftStatus {
    return {
      stationCode: this.save.stationCode,
      claimedCount: this.save.claimedFriendCodes.length,
      claimedCodes: [...this.save.claimedFriendCodes],
      fishTreats: this.save.fishTreats,
      bonusUnlockedSkins: [...this.save.bonusUnlockedSkins],
      bonusUnlockedCats: [...this.save.bonusUnlockedCats],
      milestones: SHARE_GIFT_MILESTONES,
    };
  }

  /**
   * 一键直接分享领礼盒（单机友好：点击分享即解锁下一档 1/3 -> 2/3 -> 3/3，无需好友核验或手输单号）
   */
  claimDirectShareGift(): FriendGiftRedeemResult & {
    alreadyMaxed?: boolean;
    claimedTier?: number;
  } {
    this.syncExternalSaveFromStorage();
    const currentCount = this.save.claimedFriendCodes.length;
    if (currentCount >= SHARE_GIFT_MILESTONES.length) {
      return {
        ok: false,
        alreadyMaxed: true,
        claimedTier: currentCount,
        message: '3 份礼盒已全部领完啦！',
      };
    }

    const nextTier = currentCount + 1;
    let salt = 0;
    let candidate = generateStationCode(`direct-share-tier-${nextTier}`);
    while (
      candidate === this.save.stationCode ||
      this.save.claimedFriendCodes.indexOf(candidate) !== -1
    ) {
      salt += 1;
      candidate = generateStationCode(`direct-share-tier-${nextTier}-s${salt}`);
    }

    const res = this.redeemFriendGiftCode(candidate);
    return {
      ...res,
      alreadyMaxed: false,
      claimedTier: this.save.claimedFriendCodes.length,
    };
  }

  redeemFriendGiftCode(rawInput: string): FriendGiftRedeemResult {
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
    if (reward.unlockContainerId) {
      if (this.save.bonusUnlockedSkins.indexOf(reward.unlockContainerId) === -1) {
        this.save.bonusUnlockedSkins.push(reward.unlockContainerId);
      }
      if (this.save.notifiedUnlockedSkins.indexOf(reward.unlockContainerId) === -1) {
        this.save.notifiedUnlockedSkins.push(reward.unlockContainerId);
      }
      unlockedSkin =
        CONTAINER_SKINS.find((s) => s.id === reward.unlockContainerId) ?? null;
    }

    let unlockedCat: LoungeCatSpec | null = null;
    if (reward.unlockCatId) {
      if (this.save.bonusUnlockedCats.indexOf(reward.unlockCatId) === -1) {
        this.save.bonusUnlockedCats.push(reward.unlockCatId);
      }
      if (this.save.notifiedUnlockedCats.indexOf(reward.unlockCatId) === -1) {
        this.save.notifiedUnlockedCats.push(reward.unlockCatId);
      }
      unlockedCat = LOUNGE_CATS.find((c) => c.id === reward.unlockCatId) ?? null;
    }

    recomputeCurrencyBalances(this.save);
    this.persist();

    const parts: string[] = [`小鱼干 +${reward.fishTreats}`];
    if (unlockedSkin) parts.push(`限定容器【${unlockedSkin.name}】`);
    if (unlockedCat) parts.push(`限定主子【${unlockedCat.name}】`);

    return {
      ok: true,
      code: check.code,
      rewardTitle: reward.title,
      fishTreatsAdded: reward.fishTreats,
      unlockedSkin,
      unlockedCat,
      message: `已拆开「${reward.title}」：${parts.join('、')}！`,
    };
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
      this.loadMainLevel(payload.levelNumber ?? 1, {
        keepChallenge: true,
        preserveStreak: true,
      });
    }
    return { ok: true, payload };
  }
}
