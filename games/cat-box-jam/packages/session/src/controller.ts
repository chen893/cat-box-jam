import {
  applyVerifiedExpandDockRevive,
  BREED_META,
  checkForwardRayBlock,
  CHECKIN_DAY_REWARDS,
  cloneGameState,
  cloneLevelDefinition,
  CONTAINER_SKINS,
  createCleanClearConfession,
  createGameState,
  encodeChallengeToken,
  extractMoveConfession,
  findMatchingDockIndex,
  formatLocalDateSeed,
  FREE_SWAPS_PER_LEVEL,
  FREE_UNDOS_PER_LEVEL,
  getAvailableReviveOptions,
  getCheckInRewardForDay,
  getDailyLevel,
  getMainLevel,
  getNextMilestoneChest,
  getUnlockedLoungeCats,
  getWinStreakBonus,
  HEART_MILESTONE_REWARDS,
  isContainerUnlocked,
  isLoungeCatUnlocked,
  LOUNGE_CATS,
  MAIN_LEVELS,
  openCandidateBox,
  parseChallengeToken,
  pickBetterConfession,
  PROGRESS_MILESTONE_CHESTS,
  PROP_FISH_COST,
  resolveFirstClearFishTreats,
  resolvePropAccessBadge,
  solveStateHonest,
  tapCat,
  tapGridCell,
  TelemetryRecorder,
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
  type MatchConfession,
  type ProgressMilestoneChest,
  type PropAccessBadge,
  type PropKind,
  type ReviveOption,
  type ReviveOptionType,
  type SolverMove,
  type SolveVerdict,
  type TransitionResult,
  type WinStreakBonusInfo,
} from '@cat-box-jam/core';
import { GAME_COPY } from './copy.ts';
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
  STROKES_FOR_BOND_HEART,
  type PersistedActiveRun,
  type PersistedSave,
  type StationRankInfo,
  type StorageAdapter,
  type UndoSnapshot,
} from './storage.ts';

export const MAX_UNDO_STACK_DEPTH = 40;
export const DAILY_UNLOCK_MIN_COMPLETED_LEVELS = 5;

export interface DailyHubStatus {
  unlocked: boolean;
  unlockAtLevel: number;
  completedToday: boolean;
  inProgressToday: boolean;
}

const storageWriteQueues = new WeakMap<object, Promise<void>>();

export interface PendingTerminalModal {
  sessionId: number;
  kind: 'won' | 'lost';
}

export interface ExecutableReviveChoice extends ReviveOption {
  /** 是否可通过本地免费额度直接兑现（含首死限免或 Web/小红书每日免费额度） */
  directFree: boolean;
  /** 按钮角标文案（限免 / 免费 N / 看视频 / 1鱼干） */
  directBadgeText: string;
  usesFish?: boolean;
}

export type VictoryRatingTitle = '一气呵成' | '稳扎稳打' | '顺利封箱';

export interface PropActionResult {
  applied: boolean;
  costKind: 'free' | 'owned' | 'daily_quota' | 'fish' | 'none';
  reason?:
    | 'unavailable'
    | 'no_move'
    | 'budget_exceeded'
    | 'no_treats'
    | 'storage_unavailable';
  transition: SessionTransitionOutput | null;
  guide: TutorialGuidePlan | null;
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
  reason?: 'already_claimed_today' | 'clock_rollback' | 'all_claimed' | 'storage_unavailable';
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
  strokeCount: number;
  strokesRequired: number;
  strokeBondEarned: boolean;
}

export interface StrokeCatResult {
  recorded: boolean;
  heartGranted: boolean;
  heartStatus: CatHeartStatus;
  justMaxedHeart: boolean;
  triggeredMilestone: HeartMilestoneReward | null;
}

export interface FeedCatResult {
  consumed: boolean;
  reason?: 'no_treats' | 'locked' | 'already_maxed' | 'storage_unavailable';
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
}

export interface EnteredPlopItem {
  filled: number;
  capacity: number;
  comboCount: number;
}

export interface SessionReceiptModel {
  level: LevelDefinition;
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
  helpsUsed?: number;
  deadlockRewindUsed?: boolean;
}

export interface VictorySnapshot {
  newlyUnlockedSkin: ContainerSkinSpec | null;
  newlyUnlockedCat: LoungeCatSpec | null;
  rankInfo: StationRankInfo;
  rankPromoted: boolean;
  completedMainCount: number;
  receipt: SessionReceiptModel;
  ratingTitle?: VictoryRatingTitle;
  nextButtonLabel: string;
  challengeReward?: ChallengeVictoryReward | null;
  challengeVictorySummary?: string | null;
  /** 本局实际新获得的小鱼干；无新增时为 null，渲染层严禁显示 +0 */
  fishTreatsEarned: number | null;
  cruxBonusEarned?: number;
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
  vibratePattern: number[] | null;
  mechanicHintCleared: boolean;
  victorySnapshot: VictorySnapshot | null;
  deadEndTriggered: boolean;
}

export interface TutorialGuidePlan {
  source: 'lv1_onboarding' | 'manual_hint';
  moveType: 'box' | 'cat';
  candidateIndex?: number;
  boxId?: string;
  catId?: string;
  targetDockIndex?: number;
  targetSeatIndex?: number;
  startledTimidCatIds?: string[];
  spotlightAlpha?: number;
  badgeText: string;
}

interface RecommendedGuidePlan {
  verdict: SolveVerdict;
  guide: TutorialGuidePlan | null;
}

type ManualGuideResult =
  | { granted: true; guide: TutorialGuidePlan }
  | { granted: false; guide: null; reason: 'no_free_left' | 'no_move' | 'budget_exceeded' | 'unavailable' };

export interface MechanicHintInfo {
  kind: 'two_docks' | 'two_docks_last_slot' | 'timid' | 'crux';
  text: string;
}

export interface StationArchiveSummary {
  completedMainCount: number;
  winStreak: number;
  bestWinStreak: number;
  maxedHeartCatsCount: number;
  rank: StationRankInfo;
}

export interface SessionOptions {
  storage?: StorageAdapter;
  storageKey?: string;
  policy?: PlatformPolicy;
  nowDate?: () => Date;
}

/**
 * 纯血无 DOM 的游戏会话业务控制器（2.0 纯 IAA 单货币架构）：
 * 统一管理跨端存档、局次版本、撤回栈（单步撤回 + 一键退回选箱前）、连胜火焰、
 * 每5关礼盒、7日迎客签、撸猫3-5爱心、救场预验与兑现、终局待办与面单快照。
 */
export class GameSessionController {
  readonly policy: PlatformPolicy;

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
  private verifiedReviveCache = new Map<ReviveOptionType, TransitionResult>();
  private verifiedReviveStateVersion = -1;

  /** 局内撤回历史，与当前局面一同保存。 */
  private undoStack: UndoSnapshot[] = [];

  private levelBlockedCount = 0;
  private usedAidInLevel = false;
  private manualGuideRemainingSteps = 0;
  private manualGuideStateVersion = -1;
  private readonly guidePlans = new WeakMap<GameState, RecommendedGuidePlan>();
  private manualHintsUsedInRun = 0;
  private undosUsedInRun = 0;
  private swapsUsedInRun = 0;
  private deadlockRewindUsedInRun = false;
  private activeMechanicHint: MechanicHintInfo | null = null;
  private lastVictorySnapshot: VictorySnapshot | null = null;
  private bestConfessionInLevel: MatchConfession | null = null;
  private activeChallenge: ChallengePayload | null = null;

  private persistInFlight: Promise<void> = Promise.resolve();
  private persistQueued = false;
  private pendingPreferences: Partial<Pick<PersistedSave,
    'muted' | 'bgmMuted' | 'selectedContainer' | 'featuredCatId' | 'selectedStampCatId'
  >> = {};
  private committingReward = false;
  private savedRunRevision = '';
  private savedMainRunSessionId = -1;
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
    this.lastVictorySnapshot = null;
    this.verifiedReviveCache.clear();
    this.verifiedReviveStateVersion = -1;
    this.undoStack = savedRun.undoStack.slice();
    this.resetLevelMetrics();
    this.isDailyMode = savedRun.isDaily;
    this.currentLevel = restoredLevel;
    this.state = cloneGameState(savedRun.state);
    this.manualHintsUsedInRun = savedRun.manualHintsUsed;
    this.undosUsedInRun = savedRun.undosUsed ?? 0;
    this.swapsUsedInRun = savedRun.swapsUsed ?? 0;
    this.deadlockRewindUsedInRun = Boolean(savedRun.deadlockRewindUsed);
    this.manualGuideRemainingSteps = savedRun.manualGuideRemainingSteps ?? 0;
    this.manualGuideStateVersion =
      this.manualGuideRemainingSteps > 0 ? this.stateVersion : -1;
    this.levelBlockedCount = savedRun.blockedCount ?? 0;
    this.usedAidInLevel = Boolean(savedRun.usedAidInLevel);
    this.activeChallenge = savedRun.challenge ? { ...savedRun.challenge } : null;
    this.bestConfessionInLevel = savedRun.bestConfessionInLevel;
    this.activeMechanicHint = savedRun.activeMechanicHint;
    this.lastVictorySnapshot = savedRun.victory;
    if (this.state.status === 'lost' || this.state.status === 'won') {
      this.pendingTerminalModal = { sessionId: this.sessionId, kind: this.state.status };
    }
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
      this.save = parsePersistedSave(raw);
    } catch {
      this.save = createDefaultSave();
      this.storageWriteLocked = true;
    }
    this.telemetry = new TelemetryRecorder(this.save.telemetry);
    this.ensureDailyQuotaFresh();

    const savedRun = this.save.activeRun;
    if (savedRun) {
      this.restoreFromSavedRun(savedRun);
      this.savedRunRevision = this.currentRunRevision();
      return;
    }

    const clampedLevel = Math.min(
      this.save.currentLevelNumber,
      this.getMaxUnlockedMainLevel()
    );
    this.loadMainLevel(clampedLevel, { skipPersist: true });
    if (!raw && !this.storageWriteLocked) {
      this.persist();
    } else {
      this.savedRunRevision = this.currentRunRevision();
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

  // =========================================================================
  // 连胜火焰状态机
  // =========================================================================

  getWinStreak(): number {
    return this.save.winStreak;
  }

  getBestWinStreak(): number {
    return this.save.bestWinStreak;
  }

  getWinStreakBonus(): WinStreakBonusInfo {
    return getWinStreakBonus(this.save.winStreak);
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
  // 主动道具查询（单步提示 / 免费单步撤回 / 免费一键退回选箱前）
  // =========================================================================

  getFreeHintsQuotaPerRun(): number {
    return 1 + (getWinStreakBonus(this.save.winStreak).extraFreeHint ? 1 : 0);
  }

  getRemainingFreeHints(): number {
    return Math.max(0, this.getFreeHintsQuotaPerRun() - this.manualHintsUsedInRun);
  }

  getOwnedHintCount(): number {
    return this.save.bonusHints;
  }

  getRemainingFreeUndos(): number {
    return Math.max(0, FREE_UNDOS_PER_LEVEL - this.undosUsedInRun);
  }

  getRemainingFreeSwaps(): number {
    return Math.max(0, FREE_SWAPS_PER_LEVEL - this.swapsUsedInRun);
  }

  getHelpsUsedInRun(): number {
    return this.manualHintsUsedInRun + this.undosUsedInRun + this.swapsUsedInRun;
  }

  didUseDeadlockRewindInRun(): boolean {
    return this.deadlockRewindUsedInRun;
  }

  getPropAccessBadge(kind: PropKind): PropAccessBadge {
    const freeLevelCount =
      kind === 'hint'
        ? this.getRemainingFreeHints()
        : kind === 'undo'
          ? this.getRemainingFreeUndos()
          : kind === 'swap'
            ? this.getRemainingFreeSwaps()
            : this.state?.freeReviveAvailable && !this.state.freeReviveConsumed
              ? 1
              : 0;
    return resolvePropAccessBadge({
      kind,
      freeLevelCount,
      ownedCount: kind === 'hint' ? this.getOwnedHintCount() : 0,
      gateMode: this.policy.reviveGateMode,
      dailyQuotaRemaining: this.getDailyReviveQuotaRemaining(),
      fishTreats: this.save.fishTreats,
    });
  }

  canUndoLastMove(): boolean {
    return (
      Boolean(this.state) &&
      !this.committingReward &&
      (this.state.status === 'playing' || this.state.status === 'lost') &&
      this.undoStack.length > 0
    );
  }

  canUndoToBeforeLastBox(): boolean {
    if (!this.canUndoLastMove()) return false;
    for (let i = this.undoStack.length - 1; i >= 0; i--) {
      if (this.undoStack[i]!.actionType === 'box') return true;
    }
    return false;
  }

  canExecutePlacement(placement: AdPlacement): boolean {
    if (!this.state) return false;
    switch (placement) {
      case 'hint_step':
        return !this.committingReward && this.findRecommendedGuidePlan().guide !== null;
      case 'revive_expand_dock':
        return this.getExecutableReviveOptions().some((o) => o.type === 'expand_dock');
      case 'undo_step':
        return this.canUndoLastMove();
      case 'rewind_box':
        return this.canUndoToBeforeLastBox();
    }
  }

  // =========================================================================
  // 存档同步与持久化
  // =========================================================================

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
      undosUsed: this.undosUsedInRun,
      swapsUsed: this.swapsUsedInRun,
      deadlockRewindUsed: this.deadlockRewindUsedInRun,
      manualGuideRemainingSteps: this.manualGuideRemainingSteps,
      blockedCount: this.levelBlockedCount,
      usedAidInLevel: this.usedAidInLevel,
      undoStack: this.undoStack.slice(),
      activeMechanicHint: this.activeMechanicHint,
      bestConfessionInLevel: this.bestConfessionInLevel,
      victory: this.lastVictorySnapshot,
      challenge: this.activeChallenge ? { ...this.activeChallenge } : null,
    };
  }

  private currentRunRevision(): string {
    return [
      this.sessionId,
      this.stateVersion,
      this.manualGuideRemainingSteps,
      this.manualHintsUsedInRun,
      this.undosUsedInRun,
      this.swapsUsedInRun,
      this.deadlockRewindUsedInRun ? 1 : 0,
    ].join(':');
  }

  private isNormalMainRun(run: PersistedActiveRun): boolean {
    return !run.isDaily && !run.challenge;
  }

  private isNormalDailyRun(run: PersistedActiveRun): boolean {
    return run.isDaily && !run.challenge;
  }

  private prepareSaveForWrite(latest: PersistedSave): {
    write: PersistedSave;
    recordWrite: () => void;
  } {
    mergeExternalSaveIntoLocal(this.save, latest);
    const preferences = { ...this.pendingPreferences };
    const revision = this.currentRunRevision();
    const sessionId = this.sessionId;
    const runChanged = this.savedRunRevision !== revision;
    const activeRun = runChanged ? this.buildCurrentRunSnapshot() : latest.activeRun;
    const normalMain = activeRun && this.isNormalMainRun(activeRun);
    const normalDaily = activeRun && this.isNormalDailyRun(activeRun);
    const currentMainRun = runChanged
      ? normalMain
        ? activeRun
        : this.save.mainActiveRun ?? latest.mainActiveRun
      : latest.mainActiveRun;
    const currentDailyRun = runChanged
      ? normalDaily
        ? activeRun
        : this.save.dailyActiveRun ?? latest.dailyActiveRun
      : latest.dailyActiveRun;
    const enteredMainThisSession =
      runChanged && normalMain && this.savedMainRunSessionId !== sessionId;
    const currentLevelNumber =
      enteredMainThisSession ? this.save.currentLevelNumber : latest.currentLevelNumber;
    return {
      write: {
        ...this.save,
        muted: latest.muted,
        bgmMuted: latest.bgmMuted,
        selectedContainer: latest.selectedContainer,
        featuredCatId: latest.featuredCatId,
        selectedStampCatId: latest.selectedStampCatId,
        ...preferences,
        activeRun,
        mainActiveRun: currentMainRun,
        dailyActiveRun: currentDailyRun,
        currentLevelNumber,
        telemetry: this.telemetry.getData(),
      },
      recordWrite: () => {
        for (const key of Object.keys(preferences) as (keyof typeof preferences)[]) {
          if (this.pendingPreferences[key] === preferences[key]) {
            delete this.pendingPreferences[key];
          }
        }
        if (!runChanged) return;
        this.savedRunRevision = revision;
        if (enteredMainThisSession) this.savedMainRunSessionId = sessionId;
        if (this.currentRunRevision() === revision) {
          this.save.activeRun = activeRun;
          this.save.mainActiveRun = currentMainRun;
          this.save.dailyActiveRun = currentDailyRun;
        }
      },
    };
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

  isDailyUnlocked(): boolean {
    return this.getCompletedMainCount() >= DAILY_UNLOCK_MIN_COMPLETED_LEVELS;
  }

  getHomeMainLevelNumber(): number {
    const maxUnlocked = this.getMaxUnlockedMainLevel();
    if (!this.isDailyMode && !this.activeChallenge && this.currentLevel.levelNumber > 0) {
      if (this.state.status === 'won') {
        return Math.min(MAIN_LEVELS.length, Math.min(maxUnlocked, this.currentLevel.levelNumber + 1));
      }
      return Math.min(maxUnlocked, this.currentLevel.levelNumber);
    }
    const savedMain = this.save.mainActiveRun;
    if (savedMain && savedMain.levelNumber > 0) {
      if (savedMain.state.status === 'won') {
        return Math.min(MAIN_LEVELS.length, Math.min(maxUnlocked, savedMain.levelNumber + 1));
      }
      return Math.min(maxUnlocked, savedMain.levelNumber);
    }
    return Math.min(maxUnlocked, Math.max(1, this.save.currentLevelNumber));
  }

  hasMainCampaignRunInProgress(): boolean {
    const targetLv = this.getHomeMainLevelNumber();
    if (
      !this.isDailyMode &&
      !this.activeChallenge &&
      this.currentLevel.levelNumber === targetLv
    ) {
      return this.state.status !== 'won' && this.state.moveCount > 0;
    }
    const savedMain = this.save.mainActiveRun;
    if (savedMain && savedMain.levelNumber === targetLv) {
      return savedMain.state.status !== 'won' && savedMain.state.moveCount > 0;
    }
    return false;
  }

  getHomePrimaryCtaLabel(): string {
    const lv = this.getHomeMainLevelNumber();
    return this.hasMainCampaignRunInProgress()
      ? `继续第 ${lv} 关`
      : `开始游戏 Lv.${lv}`;
  }

  resumeOrStartMainCampaign(): LevelDefinition {
    if (this.committingReward) return this.currentLevel;
    const targetLv = this.getHomeMainLevelNumber();
    if (this.isDailyMode || this.activeChallenge !== null) {
      return this.loadMainLevel(targetLv, {
        fromChallengeOrDaily: true,
        preserveStreak: true,
      });
    }
    if (this.state.status === 'won') {
      return this.advanceAfterVictory();
    }
    if (this.currentLevel.levelNumber !== targetLv) {
      return this.loadMainLevel(targetLv, { preserveStreak: true });
    }
    return this.currentLevel;
  }

  getDailyHubStatus(dateSeed = formatLocalDateSeed(this.nowDate())): DailyHubStatus {
    const dailyId = `daily-${dateSeed}`;
    const completedToday = this.save.completedLevelIds.indexOf(dailyId) !== -1;
    let inProgressToday = false;
    if (!completedToday) {
      if (
        this.isDailyMode &&
        !this.activeChallenge &&
        this.currentLevel.id === dailyId
      ) {
        inProgressToday = this.state.status !== 'won' && this.state.moveCount > 0;
      } else if (
        this.save.dailyActiveRun &&
        this.save.dailyActiveRun.dateSeed === dateSeed
      ) {
        inProgressToday =
          this.save.dailyActiveRun.state.status !== 'won' &&
          this.save.dailyActiveRun.state.moveCount > 0;
      }
    }
    return {
      unlocked: this.isDailyUnlocked(),
      unlockAtLevel: DAILY_UNLOCK_MIN_COMPLETED_LEVELS,
      completedToday,
      inProgressToday,
    };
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
    const quota = this.save.dailyReviveQuota;
    return quota?.dateSeed === formatLocalDateSeed(this.nowDate()) ? quota.remaining : 0;
  }

  private ensureDailyQuotaFresh(): void {
    if (this.policy.reviveGateMode !== 'daily_quota') return;
    const today = formatLocalDateSeed(this.nowDate());
    if (!this.save.dailyReviveQuota || this.save.dailyReviveQuota.dateSeed < today) {
      this.save.dailyReviveQuota = {
        dateSeed: today,
        remaining: this.policy.dailyFreeReviveQuota,
      };
    }
  }

  private consumeDailyQuota(): boolean {
    if (this.policy.reviveGateMode !== 'daily_quota') return false;
    this.ensureDailyQuotaFresh();
    if (this.getDailyReviveQuotaRemaining() <= 0 || !this.save.dailyReviveQuota) {
      return false;
    }
    this.save.dailyReviveQuota.remaining -= 1;
    return true;
  }

  private queueStorageWrite<T>(write: () => Promise<T>): Promise<T> {
    const scope = this.storage.writeScope ?? this.storage;
    const previous = storageWriteQueues.get(scope) ?? Promise.resolve();
    const pending = previous.then(() =>
      this.storage.withExclusiveWrite
        ? this.storage.withExclusiveWrite(this.storageKey, write)
        : write()
    );
    const settled = pending.then(() => undefined, () => undefined);
    storageWriteQueues.set(scope, settled);
    this.persistInFlight = settled;
    return pending;
  }

  private async readLatestSave(): Promise<PersistedSave> {
    return parsePersistedSave(await this.storage.getItem(this.storageKey));
  }

  private persist(): void {
    const current = this.buildCurrentRunSnapshot();
    if (this.isNormalMainRun(current)) this.save.mainActiveRun = current;
    if (this.isNormalDailyRun(current)) this.save.dailyActiveRun = current;
    if (this.storageWriteLocked || this.persistQueued) return;
    this.persistQueued = true;

    void this.queueStorageWrite(async () => {
      this.persistQueued = false;
      const { write, recordWrite } = this.prepareSaveForWrite(await this.readLatestSave());
      await this.storage.setItem(this.storageKey, JSON.stringify(write));
      recordWrite();
    }).catch(() => {
      // Keep in-memory changes pending. The next save will read the host again.
      this.persistQueued = false;
    });
  }

  private async commitLedgerMutation<T>(
    mutate: () => T,
    didChange: (result: T) => boolean
  ): Promise<T | null> {
    if (this.storageWriteLocked) return null;
    try {
      return await this.queueStorageWrite(async () => {
        const latest = await this.readLatestSave();
        const local = this.save;
        const { write, recordWrite } = this.prepareSaveForWrite(latest);
        const draft = parsePersistedSave(JSON.stringify(write));
        this.save = draft;
        let result: T;
        try {
          result = mutate();
        } finally {
          this.save = local;
        }
        if (didChange(result)) {
          await this.storage.setItem(this.storageKey, JSON.stringify(draft));
          mergeExternalSaveIntoLocal(local, draft);
          recordWrite();
        }
        return result;
      });
    } catch {
      return null;
    }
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
    this.levelBlockedCount = 0;
    this.usedAidInLevel = false;
    this.bestConfessionInLevel = null;
  }

  private resolveInitialMechanicHint(level: LevelDefinition): MechanicHintInfo | null {
    if (level.levelNumber === 2) {
      return { kind: 'two_docks', text: '只有 2 个台位' };
    }
    if (
      level.cats.some((c) => c.timid) &&
      (level.levelNumber === 7 || level.levelNumber === 21 || level.levelNumber === 0)
    ) {
      return { kind: 'timid', text: '有猫路过会掉头' };
    }
    if (!this.isDailyMode && level.tier === 'crux') {
      return { kind: 'crux', text: '加急单 · 零救场通关额外 +1 鱼干' };
    }
    return null;
  }

  private startLevelSession(
    level: LevelDefinition,
    options?: { skipPersist?: boolean }
  ): void {
    this.sessionId += 1;
    this.stateVersion += 1;
    this.pendingTerminalModal = null;
    this.lastVictorySnapshot = null;
    this.verifiedReviveCache.clear();
    this.verifiedReviveStateVersion = -1;
    this.undoStack = [];
    this.resetLevelMetrics();
    this.manualGuideRemainingSteps = 0;
    this.manualGuideStateVersion = -1;
    this.manualHintsUsedInRun = 0;
    this.undosUsedInRun = 0;
    this.swapsUsedInRun = 0;
    this.deadlockRewindUsedInRun = false;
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
    if (this.committingReward) return this.currentLevel;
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
      this.save.mainActiveRun.levelNumber === targetNum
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
    if (this.committingReward) return this.currentLevel;
    const wasInDailySameSeed =
      this.isDailyMode &&
      !this.activeChallenge &&
      this.currentLevel?.id === `daily-${dateSeed}`;
    this.isDailyMode = true;
    if (!options?.keepChallenge) {
      this.activeChallenge = null;
    }
    if (
      !options?.keepChallenge &&
      wasInDailySameSeed &&
      this.state.status !== 'won' &&
      this.save.completedLevelIds.indexOf(`daily-${dateSeed}`) === -1
    ) {
      return this.currentLevel;
    }
    const savedDaily = this.save.dailyActiveRun;
    if (
      !options?.keepChallenge &&
      !wasInDailySameSeed &&
      savedDaily &&
      savedDaily.dateSeed === dateSeed &&
      savedDaily.state.status !== 'won' &&
      this.save.completedLevelIds.indexOf(`daily-${dateSeed}`) === -1
    ) {
      this.restoreFromSavedRun(savedDaily);
      this.persist();
      return this.currentLevel;
    }
    const level = getDailyLevel(dateSeed);
    this.startLevelSession(level);
    return level;
  }

  restartCurrentLevel(): LevelDefinition {
    if (this.committingReward) return this.currentLevel;
    this.breakWinStreakIfAbandoningFrontier();
    const level = cloneLevelDefinition(this.currentLevel);
    this.startLevelSession(level);
    return level;
  }

  advanceAfterVictory(): LevelDefinition {
    if (this.committingReward) return this.currentLevel;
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
      if (savedMain) {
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
    if (this.currentLevel.levelNumber >= MAIN_LEVELS.length) {
      return this.loadDailyEndgame();
    }
    return this.loadMainLevel(this.currentLevel.levelNumber + 1, { preserveStreak: true });
  }

  private findRecommendedGuidePlan(): RecommendedGuidePlan {
    const cached = this.guidePlans.get(this.state);
    if (cached) return cached;
    const plan = this.computeRecommendedGuidePlan();
    this.guidePlans.set(this.state, plan);
    return plan;
  }

  private computeRecommendedGuidePlan(): RecommendedGuidePlan {
    if (this.state.status !== 'playing') {
      return { verdict: 'unsolvable', guide: null };
    }
    const solved = solveStateHonest(this.state, { maxExpandedStates: 32000 });
    if (solved.verdict !== 'solvable' || !solved.nextMove) {
      return { verdict: solved.verdict, guide: null };
    }
    const move = solved.nextMove;
    if (move.type === 'box') {
      const box = this.state.candidates[move.candidateIndex];
      const name = box ? BREED_META[box.color].name : '';
      return {
        verdict: 'solvable',
        guide: {
          source: 'manual_hint',
          moveType: 'box',
          candidateIndex: move.candidateIndex,
          boxId: move.boxId,
          targetDockIndex: Math.min(this.state.maxDocks - 1, this.state.docks.length),
          badgeText: name ? `开${name}箱` : '点箱放上台',
        },
      };
    }
    const cat = this.state.cats.find((c) => c.id === move.catId);
    if (!cat) return { verdict: 'solvable', guide: null };
    const dockIdx = findMatchingDockIndex(this.state, cat.color);
    const dock = dockIdx >= 0 ? this.state.docks[dockIdx] : undefined;
    const sim = tapCat(this.state, cat.id);
    const startledTimidCatIds: string[] = [];
    for (let i = 0; i < sim.events.length; i++) {
      const ev = sim.events[i]!;
      if (ev.type === 'cat_startled_flip') {
        startledTimidCatIds.push(ev.catId);
      }
    }
    const badgeText =
      startledTimidCatIds.length > 0
        ? '路过吓它掉头'
        : dock && dock.capacity - dock.filled === 1
          ? '装满发货'
          : '点它钻箱';
    return {
      verdict: 'solvable',
      guide: {
        source: 'manual_hint',
        moveType: 'cat',
        catId: cat.id,
        ...(dockIdx >= 0 ? { targetDockIndex: dockIdx } : {}),
        ...(dock ? { targetSeatIndex: dock.filled } : {}),
        ...(startledTimidCatIds.length > 0 ? { startledTimidCatIds } : {}),
        badgeText,
      },
    };
  }

  requestFreeManualGuide(): ManualGuideResult {
    if (this.state.status !== 'playing' || this.committingReward) {
      return { granted: false, guide: null, reason: 'unavailable' };
    }
    const { verdict, guide } = this.findRecommendedGuidePlan();
    if (!guide) {
      return {
        granted: false,
        guide: null,
        reason: verdict === 'budget_exceeded' ? 'budget_exceeded' : 'no_move',
      };
    }
    if (
      this.manualGuideRemainingSteps > 0 &&
      this.manualGuideStateVersion === this.stateVersion
    ) {
      return { granted: true, guide };
    }
    if (this.getRemainingFreeHints() <= 0) {
      if (this.getOwnedHintCount() <= 0) {
        return { granted: false, guide: null, reason: 'no_free_left' };
      }
      this.save.spentBonusHintOps.push(createLedgerOpId('bh'));
      recomputeCurrencyBalances(this.save);
    }
    this.manualGuideRemainingSteps = 1;
    this.manualGuideStateVersion = this.stateVersion;
    this.manualHintsUsedInRun += 1;
    this.usedAidInLevel = true;
    this.persist();
    return { granted: true, guide };
  }

  computeTutorialGuide(): TutorialGuidePlan | null {
    if (this.state.status !== 'playing') {
      return null;
    }

    if (
      this.manualGuideRemainingSteps > 0 &&
      this.manualGuideStateVersion === this.stateVersion
    ) {
      return this.findRecommendedGuidePlan().guide;
    }

    // 第 1 关极简手势新用户引导（Show, Don't Tell：<= 6 字短气泡 + 跳动小肉垫）
    const isFirstTimeLv1 =
      !this.isDailyMode &&
      !this.activeChallenge &&
      this.currentLevel.levelNumber === 1 &&
      !this.save.tutorialCompleted;

    if (isFirstTimeLv1) {
      const remainingBoxes =
        this.state.docks.length +
        this.state.candidates.length +
        this.state.reserve.length;
      const sealedCount = Math.max(0, this.state.totalBoxesCount - remainingBoxes);

      // 第 4 拍（首箱已发货）：撤光放手，让玩家自由收尾第二箱收获完整掌控感
      if (sealedCount >= 1) {
        return null;
      }

      // 第 1 拍：未开任何箱 -> 引导开首箱并连线至 0 号空打包台
      if (this.state.docks.length === 0) {
        const orangeIdx = this.state.candidates.findIndex((b) => b.color === 'orange');
        const pickIdx = orangeIdx !== -1 ? orangeIdx : 0;
        const pickBox = this.state.candidates[pickIdx];
        if (pickBox) {
          return {
            source: 'lv1_onboarding',
            moveType: 'box',
            candidateIndex: pickIdx,
            boxId: pickBox.id,
            targetDockIndex: 0,
            spotlightAlpha: 0.25,
            badgeText: '点箱放上台',
          };
        }
        return null;
      }

      // 第 2~3 拍（防跑偏自适应：无论玩家先开大橘还是三花箱，都能无缝承接！）
      for (let dIdx = 0; dIdx < this.state.docks.length; dIdx++) {
        const dock = this.state.docks[dIdx]!;
        if (dock.filled >= dock.capacity) continue;
        const clearCat = this.state.cats.find(
          (c) => c.color === dock.color && checkForwardRayBlock(this.state, c).clear
        );
        if (!clearCat) continue;
        const isLastForBox = dock.capacity - dock.filled === 1;
        return {
          source: 'lv1_onboarding',
          moveType: 'cat',
          catId: clearCat.id,
          targetDockIndex: dIdx,
          targetSeatIndex: dock.filled,
          spotlightAlpha: isLastForBox ? 0.1 : 0.2,
          badgeText: isLastForBox ? '装满自动发货' : '点同色猫钻箱',
        };
      }
      return null;
    }

    return null;
  }

  private captureUndoSnapshot(actionType: 'box' | 'cat'): UndoSnapshot {
    return {
      actionType,
      state: cloneGameState(this.state),
      manualGuideRemainingSteps: this.manualGuideRemainingSteps,
      levelBlockedCount: this.levelBlockedCount,
      activeMechanicHint: this.activeMechanicHint,
      bestConfessionInLevel: this.bestConfessionInLevel
        ? { ...this.bestConfessionInLevel }
        : null,
    };
  }

  private pushUndoSnapshot(preSnapshot: UndoSnapshot): void {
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
      vibratePattern: null,
      mechanicHintCleared: false,
      victorySnapshot: null,
      deadEndTriggered: false,
    };
  }

  openCandidateBox(candidateIndex: number, nowMs: number): SessionTransitionOutput {
    const prevState = this.state;
    if (this.committingReward) return this.makeIgnoredTransition(prevState);
    const preSnap = this.captureUndoSnapshot('box');
    const res = openCandidateBox(this.state, candidateIndex);
    if (!res.changed && res.events.length === 0) {
      return this.makeIgnoredTransition(prevState);
    }
    if (res.changed) {
      this.pushUndoSnapshot(preSnap);
      if (this.manualGuideRemainingSteps > 0) {
        this.manualGuideRemainingSteps -= 1;
      }
    }
    return this.applyTransition(prevState, res.state, res.events, nowMs);
  }

  tapGridCell(x: number, y: number, nowMs: number): SessionTransitionOutput {
    const prevState = this.state;
    if (this.committingReward) return this.makeIgnoredTransition(prevState);
    const preSnap = this.captureUndoSnapshot('cat');
    const res = tapGridCell(this.state, { x, y });
    if (!res.changed && res.events.length === 0) {
      return this.makeIgnoredTransition(prevState);
    }
    if (res.changed) {
      this.pushUndoSnapshot(preSnap);
      if (this.manualGuideRemainingSteps > 0) {
        this.manualGuideRemainingSteps -= 1;
      }
    }
    return this.applyTransition(prevState, res.state, res.events, nowMs);
  }

  tapCatDirect(catId: string, nowMs: number): SessionTransitionOutput {
    const prevState = this.state;
    if (this.committingReward) return this.makeIgnoredTransition(prevState);
    const preSnap = this.captureUndoSnapshot('cat');
    const res = tapCat(this.state, catId);
    if (!res.changed && res.events.length === 0) {
      return this.makeIgnoredTransition(prevState);
    }
    if (res.changed) {
      this.pushUndoSnapshot(preSnap);
      if (this.manualGuideRemainingSteps > 0) {
        this.manualGuideRemainingSteps -= 1;
      }
    }
    return this.applyTransition(prevState, res.state, res.events, nowMs);
  }

  undoLastStep(nowMs: number): SessionTransitionOutput {
    const prevState = this.state;
    if (!this.canUndoLastMove()) {
      return this.makeIgnoredTransition(prevState);
    }
    if (prevState.status === 'lost') {
      this.deadlockRewindUsedInRun = true;
    }
    this.undosUsedInRun += 1;
    this.usedAidInLevel = true;
    const snap = this.undoStack.pop()!;
    this.pendingTerminalModal = null;
    this.manualGuideRemainingSteps = 0;
    this.manualGuideStateVersion = -1;
    this.levelBlockedCount = snap.levelBlockedCount;
    this.bestConfessionInLevel = snap.bestConfessionInLevel;
    this.activeMechanicHint = snap.activeMechanicHint;
    return this.applyTransition(
      prevState,
      cloneGameState(snap.state),
      [{ type: 'move_undone', mode: 'step' }],
      nowMs
    );
  }

  undoToBeforeLastBox(nowMs: number): SessionTransitionOutput {
    const prevState = this.state;
    if (!this.canUndoLastMove()) {
      return this.makeIgnoredTransition(prevState);
    }
    let targetIdx = -1;
    for (let i = this.undoStack.length - 1; i >= 0; i--) {
      if (this.undoStack[i]!.actionType === 'box') {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx === -1) {
      return this.undoLastStep(nowMs);
    }
    if (prevState.status === 'lost') {
      this.deadlockRewindUsedInRun = true;
    }
    this.swapsUsedInRun += 1;
    this.usedAidInLevel = true;
    const snap = this.undoStack[targetIdx]!;
    this.undoStack = this.undoStack.slice(0, targetIdx);
    this.pendingTerminalModal = null;
    this.manualGuideRemainingSteps = 0;
    this.manualGuideStateVersion = -1;
    this.levelBlockedCount = snap.levelBlockedCount;
    this.bestConfessionInLevel = snap.bestConfessionInLevel;
    this.activeMechanicHint = snap.activeMechanicHint;
    return this.applyTransition(
      prevState,
      cloneGameState(snap.state),
      [{ type: 'move_undone', mode: 'box' }],
      nowMs
    );
  }

  private applyTransition(
    prevState: GameState,
    nextState: GameState,
    events: readonly GameEvent[],
    _nowMs: number
  ): SessionTransitionOutput {
    this.state = nextState;
    this.stateVersion += 1;
    this.verifiedReviveCache.clear();
    this.verifiedReviveStateVersion = -1;

    let mechanicHintCleared = events.some((ev) => ev.type === 'move_undone');
    const hasBoxSealedEarly = events.some((ev) => ev.type === 'box_sealed');
    if (
      this.activeMechanicHint?.kind === 'two_docks' ||
      this.activeMechanicHint?.kind === 'two_docks_last_slot'
    ) {
      if (
        nextState.docks.length >= 2 ||
        hasBoxSealedEarly ||
        nextState.moveCount >= 4
      ) {
        this.activeMechanicHint = null;
        mechanicHintCleared = true;
      } else if (
        this.activeMechanicHint.kind === 'two_docks' &&
        nextState.docks.length === 1
      ) {
        this.activeMechanicHint = {
          kind: 'two_docks_last_slot',
          text: '只剩 1 个空位',
        };
        mechanicHintCleared = true;
      }
    }
    if (
      this.activeMechanicHint?.kind === 'timid' &&
      (events.some((ev) => ev.type === 'cat_startled_flip') || nextState.moveCount >= 6)
    ) {
      this.activeMechanicHint = null;
      mechanicHintCleared = true;
    }
    if (
      this.activeMechanicHint?.kind === 'crux' &&
      (hasBoxSealedEarly || nextState.moveCount >= 3)
    ) {
      this.activeMechanicHint = null;
      mechanicHintCleared = true;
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
    let vibratePattern: number[] | null = null;
    let victorySnapshot: VictorySnapshot | null = null;
    let deadEndTriggered = false;

    for (const ev of events) {
      switch (ev.type) {
        case 'cat_blocked_bump': {
          this.levelBlockedCount += 1;
          this.telemetry.recordBlockedTap(ev.hitCell);
          if (!vibratePattern) vibratePattern = [18];
          break;
        }
        case 'cat_need_box':
        case 'docks_full_rejected': {
          if (!vibratePattern) vibratePattern = [14];
          break;
        }
        case 'cat_entered_box': {
          enteredPlops.push({
            filled: ev.filled,
            capacity: ev.capacity,
            comboCount: ev.filled,
          });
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
        case 'cat_startled_flip': {
          if (!vibratePattern) {
            vibratePattern = [14, 16];
          }
          break;
        }
        case 'game_lost': {
          deadEndTriggered = true;
          this.save.pendingBlameLevelId = this.currentLevel.id;
          this.telemetry.recordDeadEnd(this.state.moveHistory);
          this.pendingTerminalModal = { sessionId: this.sessionId, kind: 'lost' };
          break;
        }
        case 'game_won': {
          if (!this.isDailyMode && !this.activeChallenge && this.currentLevel.levelNumber === 1) {
            this.save.tutorialCompleted = true;
          }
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

    let rawFishTreatsEarned = 0;
    let cruxBonusEarned = 0;
    let claimedMilestoneChest: ProgressMilestoneChest | null = null;
    let challengeReward: ChallengeVictoryReward | null = null;
    let challengeVictorySummary: string | null = null;
    const helpsUsed = this.getHelpsUsedInRun();
    const deadlockRewindUsed = this.deadlockRewindUsedInRun;
    const hadDeadlockRescue = deadlockRewindUsed || this.state.revivesUsed > 0;

    if (this.activeChallenge) {
      const challengeKey = this.currentLevel.id;
      challengeVictorySummary =
        this.activeChallenge.mode === 'help'
          ? '好友牌局已通关！'
          : '好友同盘挑战通关！';

      if (this.save.claimedChallengeIds.indexOf(challengeKey) === -1) {
        this.save.claimedChallengeIds.push(challengeKey);
        rawFishTreatsEarned += 1;
        challengeReward = { fishTreats: 1 };
      }
    } else {
      const levelId = this.currentLevel.id;
      const isFirstCompletion = this.save.completedLevelIds.indexOf(levelId) === -1;
      if (isFirstCompletion) {
        this.save.completedLevelIds.push(levelId);
      }

      if (this.save.firstClearRewardedLevels.indexOf(levelId) === -1) {
        this.save.firstClearRewardedLevels.push(levelId);
        rawFishTreatsEarned += resolveFirstClearFishTreats(
          this.currentLevel.levelNumber,
          this.currentLevel.tier,
          this.isDailyMode
        );
      }

      if (
        !this.isDailyMode &&
        this.currentLevel.tier === 'crux' &&
        !hadDeadlockRescue &&
        this.save.claimedCruxBonusLevels.indexOf(levelId) === -1
      ) {
        this.save.claimedCruxBonusLevels.push(levelId);
        rawFishTreatsEarned += 1;
        cruxBonusEarned = 1;
      }

      if (wasFrontierMain) {
        this.save.winStreak += 1;
        if (this.save.winStreak > this.save.bestWinStreak) {
          this.save.bestWinStreak = this.save.winStreak;
        }
      }

      const newMainAfterClear = this.getCompletedMainCount();
      for (let i = 0; i < PROGRESS_MILESTONE_CHESTS.length; i++) {
        const chest = PROGRESS_MILESTONE_CHESTS[i]!;
        if (
          newMainAfterClear >= chest.levelMilestone &&
          this.save.claimedMilestoneChests.indexOf(chest.levelMilestone) === -1
        ) {
          this.save.claimedMilestoneChests.push(chest.levelMilestone);
          rawFishTreatsEarned += chest.fishTreats;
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
    const isCleanClear =
      !hadDeadlockRescue &&
      !this.usedAidInLevel &&
      helpsUsed === 0;
    if (isCleanClear && !finalConfession) {
      finalConfession = createCleanClearConfession(this.resolveDominantBreedInLevel());
    }

    const ratingTitle: VictoryRatingTitle =
      !hadDeadlockRescue && helpsUsed === 0
        ? '一气呵成'
        : !hadDeadlockRescue && helpsUsed <= 2
          ? '稳扎稳打'
          : '顺利封箱';

    const stampCatId = this.getSelectedStampCatId();
    const stampMaxedHeart = this.save.claimedCatHeartRewards.indexOf(stampCatId) !== -1;

    const receipt: SessionReceiptModel = {
      level: cloneLevelDefinition(this.currentLevel),
      revivesUsed: this.state.revivesUsed,
      containerSkin: this.save.selectedContainer,
      completedDateText: formatLocalDateSeed(this.nowDate()),
      blockedCount: this.levelBlockedCount,
      clutchEscape: isCleanClear && this.levelBlockedCount > 0,
      isDaily: this.isDailyMode,
      footerBrandText: this.policy.receiptFooterBrandText,
      confession: finalConfession,
      featuredCatId: this.getFeaturedCatId(),
      stampCatId,
      stampMaxedHeart,
      blameNoteCleared,
      allMainCleared: newCompletedCount >= MAIN_LEVELS.length,
      winStreak: this.save.winStreak,
      helpsUsed,
      deadlockRewindUsed,
    };

    const nextButtonLabel = this.isDailyMode
      ? GAME_COPY.victoryReturnMain
      : this.activeChallenge
        ? GAME_COPY.victoryReturnMine
        : this.currentLevel.levelNumber < MAIN_LEVELS.length
          ? GAME_COPY.victoryNextMain
          : GAME_COPY.victoryAllClearNext;

    return {
      newlyUnlockedSkin,
      newlyUnlockedCat,
      rankInfo,
      rankPromoted,
      completedMainCount: newCompletedCount,
      receipt,
      ratingTitle,
      nextButtonLabel,
      challengeReward,
      challengeVictorySummary,
      fishTreatsEarned: rawFishTreatsEarned > 0 ? rawFishTreatsEarned : null,
      cruxBonusEarned,
      winStreak: this.save.winStreak,
      winStreakBonus: getWinStreakBonus(this.save.winStreak),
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
      if (opt.type !== 'expand_dock') continue;
      const verified = applyVerifiedExpandDockRevive(this.state);
      if (!verified.changed) continue;
      this.verifiedReviveCache.set(opt.type, verified);

      if (opt.isFreeOnce) {
        result.push({
          ...opt,
          directFree: true,
          directBadgeText: '限免',
        });
      } else if (this.policy.reviveGateMode === 'daily_quota') {
        if (dailyQuotaLeft > 0) {
          result.push({
            ...opt,
            directFree: true,
            directBadgeText: `免费 ${dailyQuotaLeft}`,
          });
        } else if (
          this.policy.platform !== 'wechat-game' &&
          this.save.fishTreats >= PROP_FISH_COST
        ) {
          result.push({
            ...opt,
            directFree: true,
            directBadgeText: `${PROP_FISH_COST}鱼干`,
            usesFish: true,
          });
        }
      } else {
        result.push({
          ...opt,
          directFree: false,
          directBadgeText: '看视频',
        });
      }
    }

    return result;
  }

  /**
   * 供微信真实激励视频（onClose isEnded === true）或小红书/无广告位端本地每日免费额度直接兑现
   */
  async commitDirectPlacement(
    placement: AdPlacement,
    nowMs: number,
    useDailyQuota: boolean
  ): Promise<{ applied: boolean; transition: SessionTransitionOutput | null; restoreDeadEnd: boolean }> {
    const rejected = {
      applied: false,
      transition: null,
      restoreDeadEnd: this.state.status === 'lost',
    };
    if (this.committingReward) return rejected;
    this.committingReward = true;
    try {
      if (placement === 'hint_step') {
        if (!this.findRecommendedGuidePlan().guide) return rejected;
        if (
          this.manualGuideRemainingSteps > 0 &&
          this.manualGuideStateVersion === this.stateVersion
        ) {
          return { applied: true, transition: null, restoreDeadEnd: false };
        }
        if (useDailyQuota && !(await this.commitDailyQuota({
          ...this.buildCurrentRunSnapshot(),
          manualGuideRemainingSteps: 1,
          manualHintsUsed: this.manualHintsUsedInRun + 1,
          usedAidInLevel: true,
        }))) return rejected;
        this.manualGuideRemainingSteps = 1;
        this.manualGuideStateVersion = this.stateVersion;
        this.manualHintsUsedInRun += 1;
        this.usedAidInLevel = true;
        this.persist();
        return { applied: true, transition: null, restoreDeadEnd: false };
      }

      if (placement === 'undo_step') {
        if (!this.canUndoLastMove()) return rejected;
        if (useDailyQuota && !(await this.commitDailyQuota(this.buildCurrentRunSnapshot()))) {
          return rejected;
        }
        const transition = this.undoLastStep(nowMs);
        return { applied: !transition.ignored, transition, restoreDeadEnd: false };
      }

      if (placement === 'rewind_box') {
        if (!this.canUndoToBeforeLastBox()) return rejected;
        if (useDailyQuota && !(await this.commitDailyQuota(this.buildCurrentRunSnapshot()))) {
          return rejected;
        }
        const transition = this.undoToBeforeLastBox(nowMs);
        return { applied: !transition.ignored, transition, restoreDeadEnd: false };
      }

      const option: ReviveOptionType = 'expand_dock';
      const prev = this.state;
      const cached =
        this.verifiedReviveStateVersion === this.stateVersion
          ? this.verifiedReviveCache.get(option)
          : undefined;
      const revived = cached ?? applyVerifiedExpandDockRevive(prev);
      if (!revived.changed) return rejected;
      if (useDailyQuota && !(await this.commitDailyQuota({
        ...this.buildCurrentRunSnapshot(),
        state: revived.state,
        usedAidInLevel: true,
      }))) return rejected;

      this.pendingTerminalModal = null;
      this.verifiedReviveCache.clear();
      this.usedAidInLevel = true;
      this.telemetry.recordRevive(option);
      const transition = this.applyTransition(prev, revived.state, revived.events, nowMs);
      return { applied: true, transition, restoreDeadEnd: false };
    } finally {
      this.committingReward = false;
    }
  }

  private async commitDailyQuota(rewardedRun: PersistedActiveRun): Promise<boolean> {
    return (await this.commitLedgerMutation(
      () => {
        if (!this.consumeDailyQuota()) return false;
        this.save.activeRun = rewardedRun;
        if (this.isNormalMainRun(rewardedRun)) this.save.mainActiveRun = rewardedRun;
        return true;
      },
      (consumed) => consumed
    )) === true;
  }

  private async commitFishPropSpend(
    prefix: string,
    rewardedRun: PersistedActiveRun
  ): Promise<'ok' | 'no_treats' | 'storage_unavailable'> {
    const res = await this.commitLedgerMutation(
      () => {
        if (this.save.fishTreats < PROP_FISH_COST) return 'no_treats' as const;
        this.save.spentTreatOps.push(createLedgerOpId(prefix));
        recomputeCurrencyBalances(this.save);
        this.save.activeRun = rewardedRun;
        if (this.isNormalMainRun(rewardedRun)) this.save.mainActiveRun = rewardedRun;
        return 'ok' as const;
      },
      (status) => status === 'ok'
    );
    return res ?? 'storage_unavailable';
  }

  private async commitOwnedHintSpend(
    rewardedRun: PersistedActiveRun
  ): Promise<'ok' | 'no_owned' | 'storage_unavailable'> {
    const res = await this.commitLedgerMutation(
      () => {
        if (this.save.bonusHints <= 0) return 'no_owned' as const;
        this.save.spentBonusHintOps.push(createLedgerOpId('bh'));
        recomputeCurrencyBalances(this.save);
        this.save.activeRun = rewardedRun;
        if (this.isNormalMainRun(rewardedRun)) this.save.mainActiveRun = rewardedRun;
        return 'ok' as const;
      },
      (status) => status === 'ok'
    );
    return res ?? 'storage_unavailable';
  }

  async usePropWithAllowanceOrCost(
    kind: PropKind,
    nowMs: number
  ): Promise<PropActionResult> {
    if (this.committingReward) {
      return { applied: false, costKind: 'none', reason: 'unavailable', transition: null, guide: null };
    }

    if (kind === 'hint') {
      const freeRes = this.requestFreeManualGuide();
      if (freeRes.granted) {
        return { applied: true, costKind: 'free', transition: null, guide: freeRes.guide };
      }
      if (freeRes.reason !== 'no_free_left') {
        return {
          applied: false,
          costKind: 'none',
          reason: freeRes.reason,
          transition: null,
          guide: null,
        };
      }

      this.committingReward = true;
      try {
        const { guide } = this.findRecommendedGuidePlan();
        if (!guide) {
          return { applied: false, costKind: 'none', reason: 'no_move', transition: null, guide: null };
        }
        const nextHintSnap: PersistedActiveRun = {
          ...this.buildCurrentRunSnapshot(),
          manualGuideRemainingSteps: 1,
          manualHintsUsed: this.manualHintsUsedInRun + 1,
          usedAidInLevel: true,
        };

        if (this.save.bonusHints > 0) {
          const ownedRes = await this.commitOwnedHintSpend(nextHintSnap);
          if (ownedRes === 'ok') {
            this.manualGuideRemainingSteps = 1;
            this.manualGuideStateVersion = this.stateVersion;
            this.manualHintsUsedInRun += 1;
            this.usedAidInLevel = true;
            this.persist();
            return { applied: true, costKind: 'owned', transition: null, guide };
          }
          if (ownedRes === 'storage_unavailable') {
            return {
              applied: false,
              costKind: 'none',
              reason: 'storage_unavailable',
              transition: null,
              guide: null,
            };
          }
        }

        if (this.policy.reviveGateMode === 'daily_quota' && this.getDailyReviveQuotaRemaining() > 0) {
          if (await this.commitDailyQuota(nextHintSnap)) {
            this.manualGuideRemainingSteps = 1;
            this.manualGuideStateVersion = this.stateVersion;
            this.manualHintsUsedInRun += 1;
            this.usedAidInLevel = true;
            this.persist();
            return { applied: true, costKind: 'daily_quota', transition: null, guide };
          }
        }

        const fishRes = await this.commitFishPropSpend('hint', nextHintSnap);
        if (fishRes !== 'ok') {
          return {
            applied: false,
            costKind: 'none',
            reason: fishRes,
            transition: null,
            guide: null,
          };
        }
        this.manualGuideRemainingSteps = 1;
        this.manualGuideStateVersion = this.stateVersion;
        this.manualHintsUsedInRun += 1;
        this.usedAidInLevel = true;
        this.persist();
        return { applied: true, costKind: 'fish', transition: null, guide };
      } finally {
        this.committingReward = false;
      }
    }

    if (kind === 'undo' || kind === 'swap') {
      const canAct = kind === 'undo' ? this.canUndoLastMove() : this.canUndoToBeforeLastBox();
      if (!canAct) {
        return { applied: false, costKind: 'none', reason: 'unavailable', transition: null, guide: null };
      }
      const freeLeft =
        kind === 'undo' ? this.getRemainingFreeUndos() : this.getRemainingFreeSwaps();
      if (freeLeft > 0) {
        const out =
          kind === 'undo' ? this.undoLastStep(nowMs) : this.undoToBeforeLastBox(nowMs);
        return {
          applied: !out.ignored,
          costKind: 'free',
          transition: out,
          guide: null,
        };
      }

      this.committingReward = true;
      let costKind: 'daily_quota' | 'fish' = 'fish';
      try {
        const runSnap = this.buildCurrentRunSnapshot();
        if (this.policy.reviveGateMode === 'daily_quota' && this.getDailyReviveQuotaRemaining() > 0) {
          if (await this.commitDailyQuota(runSnap)) {
            costKind = 'daily_quota';
          } else if (this.storageWriteLocked) {
            return {
              applied: false,
              costKind: 'none',
              reason: 'storage_unavailable',
              transition: null,
              guide: null,
            };
          } else {
            const fishRes = await this.commitFishPropSpend(kind, runSnap);
            if (fishRes !== 'ok') {
              return { applied: false, costKind: 'none', reason: fishRes, transition: null, guide: null };
            }
          }
        } else {
          const fishRes = await this.commitFishPropSpend(kind, runSnap);
          if (fishRes !== 'ok') {
            return { applied: false, costKind: 'none', reason: fishRes, transition: null, guide: null };
          }
        }
      } finally {
        this.committingReward = false;
      }

      const out =
        kind === 'undo' ? this.undoLastStep(nowMs) : this.undoToBeforeLastBox(nowMs);
      return {
        applied: !out.ignored,
        costKind,
        transition: out,
        guide: null,
      };
    }

    const option: ReviveOptionType = 'expand_dock';
    const prev = this.state;
    const revived =
      (this.verifiedReviveStateVersion === this.stateVersion
        ? this.verifiedReviveCache.get(option)
        : undefined) ?? applyVerifiedExpandDockRevive(prev);
    if (!revived.changed) {
      return { applied: false, costKind: 'none', reason: 'unavailable', transition: null, guide: null };
    }

    const isFreeOnce = prev.freeReviveAvailable && !prev.freeReviveConsumed;
    if (isFreeOnce) {
      const freeRes = await this.commitDirectPlacement('revive_expand_dock', nowMs, false);
      return {
        applied: freeRes.applied,
        costKind: freeRes.applied ? 'free' : 'none',
        reason: freeRes.applied ? undefined : 'unavailable',
        transition: freeRes.transition,
        guide: null,
      };
    }

    if (this.policy.reviveGateMode === 'daily_quota' && this.getDailyReviveQuotaRemaining() > 0) {
      const quotaRes = await this.commitDirectPlacement('revive_expand_dock', nowMs, true);
      if (quotaRes.applied) {
        return {
          applied: true,
          costKind: 'daily_quota',
          transition: quotaRes.transition,
          guide: null,
        };
      }
    }

    this.committingReward = true;
    try {
      const fishRes = await this.commitFishPropSpend('rev', {
        ...this.buildCurrentRunSnapshot(),
        state: revived.state,
        usedAidInLevel: true,
      });
      if (fishRes !== 'ok') {
        return { applied: false, costKind: 'none', reason: fishRes, transition: null, guide: null };
      }
      this.pendingTerminalModal = null;
      this.verifiedReviveCache.clear();
      this.usedAidInLevel = true;
      this.telemetry.recordRevive(option);
      const transition = this.applyTransition(prev, revived.state, revived.events, nowMs);
      return { applied: true, costKind: 'fish', transition, guide: null };
    } finally {
      this.committingReward = false;
    }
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
    this.pendingPreferences.selectedContainer = skinId;
    if (this.save.seenUnlockedSkins.indexOf(skinId) === -1) {
      this.save.seenUnlockedSkins.push(skinId);
    }
    this.persist();
    return true;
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
    this.pendingPreferences.muted = muted;
    this.persist();
  }

  shouldStartAtHomeHub(): boolean {
    return this.getCompletedMainCount() > 0;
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
    this.pendingPreferences.featuredCatId = catId;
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
    this.pendingPreferences.selectedStampCatId = catId;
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
      strokeCount: prog.strokeCount,
      strokesRequired: STROKES_FOR_BOND_HEART,
      strokeBondEarned: prog.strokeBondEarned,
    };
  }

  private settleCatHeartMaxIfReached(catId: LoungeCatId): {
    justMaxedHeart: boolean;
    triggeredMilestone: HeartMilestoneReward | null;
  } {
    const prog = getCatHeartProgressFromSave(this.save, catId);
    if (!prog.maxed || this.save.claimedCatHeartRewards.indexOf(catId) !== -1) {
      return { justMaxedHeart: false, triggeredMilestone: null };
    }
    this.save.claimedCatHeartRewards.push(catId);
    let triggeredMilestone: HeartMilestoneReward | null = null;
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
    recomputeCurrencyBalances(this.save);
    return { justMaxedHeart: true, triggeredMilestone };
  }

  recordCatStrokeClimax(catId: LoungeCatId): StrokeCatResult {
    if (!this.isLoungeCatUnlockedNow(catId)) {
      return {
        recorded: false,
        heartGranted: false,
        heartStatus: this.getCatHeartStatus(catId),
        justMaxedHeart: false,
        triggeredMilestone: null,
      };
    }
    const before = getCatHeartProgressFromSave(this.save, catId);
    if (before.strokeBondEarned || before.maxed) {
      return {
        recorded: false,
        heartGranted: false,
        heartStatus: this.getCatHeartStatus(catId),
        justMaxedHeart: false,
        triggeredMilestone: null,
      };
    }

    const nextCount = Math.min(
      STROKES_FOR_BOND_HEART,
      (this.save.petStrokeCounts[catId] ?? 0) + 1
    );
    this.save.petStrokeCounts[catId] = nextCount;

    let heartGranted = false;
    let justMaxedHeart = false;
    let triggeredMilestone: HeartMilestoneReward | null = null;

    if (nextCount >= STROKES_FOR_BOND_HEART) {
      if (this.save.petStrokeBondCats.indexOf(catId) === -1) {
        this.save.petStrokeBondCats.push(catId);
        heartGranted = true;
      }
      const maxRes = this.settleCatHeartMaxIfReached(catId);
      justMaxedHeart = maxRes.justMaxedHeart;
      triggeredMilestone = maxRes.triggeredMilestone;
    }

    this.persist();
    return {
      recorded: true,
      heartGranted,
      heartStatus: this.getCatHeartStatus(catId),
      justMaxedHeart,
      triggeredMilestone,
    };
  }

  getMaxedHeartCatsCount(): number {
    return this.save.claimedCatHeartRewards.length;
  }

  async feedCatWithFishTreat(catId: LoungeCatId): Promise<FeedCatResult> {
    return (await this.commitLedgerMutation(
      () => this.applyFishTreat(catId),
      (result) => result.consumed
    )) ?? {
      consumed: false,
      reason: 'storage_unavailable',
      remainingTreats: this.save.fishTreats,
      heartStatus: this.getCatHeartStatus(catId),
      justMaxedHeart: false,
      triggeredMilestone: null,
    };
  }

  private applyFishTreat(catId: LoungeCatId): FeedCatResult {
    if (!this.isLoungeCatUnlockedNow(catId)) {
      return {
        consumed: false,
        reason: 'locked',
        remainingTreats: this.save.fishTreats,
        heartStatus: this.getCatHeartStatus(catId),
        justMaxedHeart: false,
        triggeredMilestone: null,
      };
    }

    const prog = getCatHeartProgressFromSave(this.save, catId);
    if (prog.maxed) {
      return {
        consumed: false,
        reason: 'already_maxed',
        remainingTreats: this.save.fishTreats,
        heartStatus: this.getCatHeartStatus(catId),
        justMaxedHeart: false,
        triggeredMilestone: null,
      };
    }

    if (this.save.fishTreats <= 0) {
      return {
        consumed: false,
        reason: 'no_treats',
        remainingTreats: this.save.fishTreats,
        heartStatus: this.getCatHeartStatus(catId),
        justMaxedHeart: false,
        triggeredMilestone: null,
      };
    }

    const ops = this.save.catHeartFeedOps[catId] ?? [];
    const opId = createLedgerOpId('tr');
    this.save.spentTreatOps.push(opId);
    ops.push(opId);
    this.save.catHeartFeedOps[catId] = ops;

    recomputeCurrencyBalances(this.save);
    const maxRes = this.settleCatHeartMaxIfReached(catId);

    return {
      consumed: true,
      remainingTreats: this.save.fishTreats,
      heartStatus: this.getCatHeartStatus(catId),
      justMaxedHeart: maxRes.justMaxedHeart,
      triggeredMilestone: maxRes.triggeredMilestone,
    };
  }

  // =========================================================================
  // 7 日签到（纯本地日期防回拨：today > lastCheckInDate）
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

  async claimDailyCheckIn(): Promise<CheckInClaimResult> {
    return (await this.commitLedgerMutation(
      () => this.applyDailyCheckIn(),
      (result) => result.ok
    )) ?? {
      ok: false,
      reason: 'storage_unavailable',
      message: '暂时无法保存，稍后再试',
    };
  }

  private applyDailyCheckIn(): CheckInClaimResult {
    const today = formatLocalDateSeed(this.nowDate());
    const claimed = this.save.claimedCheckInDays;

    if (claimed.length >= CHECKIN_DAY_REWARDS.length) {
      return {
        ok: false,
        reason: 'all_claimed',
        message: GAME_COPY.checkInAllDone,
      };
    }

    const last = this.save.lastCheckInDate;
    if (last) {
      if (today === last) {
        return {
          ok: false,
          reason: 'already_claimed_today',
          message: GAME_COPY.checkInAlreadyToday,
        };
      }
      if (today < last) {
        return {
          ok: false,
          reason: 'clock_rollback',
          message: GAME_COPY.checkInClockAnomaly,
        };
      }
    }

    const nextDay = claimed.length + 1;
    const reward = getCheckInRewardForDay(nextDay);
    if (!reward) {
      return {
        ok: false,
        reason: 'all_claimed',
        message: GAME_COPY.checkInAllDone,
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

    const parts: string[] = [];
    if (reward.fishTreats > 0) parts.push(`小鱼干 +${reward.fishTreats}`);
    if (unlockedSkin) parts.push(`新箱「${unlockedSkin.name}」`);
    if (unlockedCat) parts.push(`新猫「${unlockedCat.name}」`);

    return {
      ok: true,
      message: `已领取：${parts.join(' + ')}`,
      reward,
      unlockedSkin,
      unlockedCat,
    };
  }

  isBgmMuted(): boolean {
    return Boolean(this.save.bgmMuted);
  }

  setBgmMuted(muted: boolean): void {
    this.save.bgmMuted = muted;
    this.pendingPreferences.bgmMuted = muted;
    this.persist();
  }

  getStationArchiveSummary(): StationArchiveSummary {
    const completedMainCount = this.getCompletedMainCount();
    return {
      completedMainCount,
      winStreak: this.save.winStreak,
      bestWinStreak: this.save.bestWinStreak,
      maxedHeartCatsCount: this.getMaxedHeartCatsCount(),
      rank: resolveStationRank(completedMainCount),
    };
  }

  getWinningMoves(): SolverMove[] {
    const res = solveStateHonest(this.state, {
      maxExpandedStates: 35000,
    });
    return res.winningMoves;
  }

  getFishTreats(): number {
    return this.save.fishTreats;
  }

  getBonusUnlockedSkins(): readonly ContainerSkinId[] {
    return [...this.save.bonusUnlockedSkins];
  }

  getBonusUnlockedCats(): readonly LoungeCatId[] {
    return [...this.save.bonusUnlockedCats];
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
      });
    }
    return encodeChallengeToken({
      kind: 'main',
      levelNumber: this.currentLevel.levelNumber,
      mode,
    });
  }

  startChallengeFromToken(token: string): { ok: boolean; payload?: ChallengePayload } {
    if (this.committingReward) return { ok: false };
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
