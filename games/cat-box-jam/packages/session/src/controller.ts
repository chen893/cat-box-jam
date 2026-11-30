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
  getUnlockedLoungeCats,
  isContainerUnlocked,
  isLoungeCatUnlocked,
  isWarningState,
  LOUNGE_CATS,
  pickBetterConfession,
  RewardedAdGate,
  solveStateAStar,
  tapCat,
  tapGridCell,
  TelemetryRecorder,
  type AdPlacement,
  type CatBreedId,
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
  type TransitionResult,
} from '@cat-box-jam/core';
import { WEB_PLATFORM_POLICY, type PlatformPolicy } from './policy.ts';
import {
  createDefaultSave,
  DEFAULT_STORAGE_KEY,
  getUnseenUnlockedCats,
  getUnseenUnlockedSkins,
  MemoryStorageAdapter,
  parsePersistedSave,
  resolveStationRank,
  type PersistedSave,
  type StationRankInfo,
  type StorageAdapter,
} from './storage.ts';

const COMBO_WINDOW_MS = 2000;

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
  /** 是否可通过本地免费额度直接兑现（含 Lv.4 首死限免或小红书每日救场券） */
  directFree: boolean;
  /** 本地救场券文案标签 */
  directBadgeText: string;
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
}

export interface VictorySnapshot {
  newlyUnlockedSkin: ContainerSkinSpec | null;
  newlyUnlockedCat: LoungeCatSpec | null;
  rankInfo: StationRankInfo;
  rankPromoted: boolean;
  completedMainCount: number;
  receipt: SessionReceiptModel;
  nextButtonLabel: string;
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
  kind: 'sleep' | 'tunnel' | 'paper_bag';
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
  private activeMechanicHint: MechanicHintInfo | null = null;
  private lastVictorySnapshot: VictorySnapshot | null = null;
  private bestConfessionInLevel: MatchConfession | null = null;
  private lastPlayMood: PlayMoodKind = 'idle';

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
    this.loadMainLevel(this.save.currentLevelNumber, { skipPersist: true });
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
    this.save.telemetry = this.telemetry.getData();
    if (this.storageWriteLocked) return;
    if (this.persistQueued) return;
    this.persistQueued = true;

    this.persistInFlight = this.persistInFlight
      .then(async () => {
        this.persistQueued = false;
        if (this.storageWriteLocked) return;
        const payload = JSON.stringify(this.save);
        await this.storage.setItem(this.storageKey, payload);
      })
      .catch(() => {
        this.persistQueued = false;
      });
  }

  async flushPersist(): Promise<void> {
    await this.persistInFlight;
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
    if (level.levelNumber === 7) {
      return { kind: 'sleep', text: '睡猫：撞臀或移走邻猫唤醒' };
    }
    if (level.levelNumber === 11) {
      return { kind: 'tunnel', text: '猫洞：清空前方自动钻猫' };
    }
    if (level.levelNumber === 16) {
      return { kind: 'paper_bag', text: '纸袋猫：清空前方自动露色' };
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
    options?: { skipPersist?: boolean }
  ): LevelDefinition {
    this.isDailyMode = false;
    this.save.currentLevelNumber = Math.max(1, Math.min(20, Math.floor(levelNumber)));
    const level = getMainLevel(this.save.currentLevelNumber);
    this.startLevelSession(level, options);
    return level;
  }

  loadDailyEndgame(dateSeed = formatLocalDateSeed(this.nowDate())): LevelDefinition {
    this.isDailyMode = true;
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
    if (this.isDailyMode) {
      return this.loadMainLevel(this.save.currentLevelNumber);
    }
    const nextNum =
      this.currentLevel.levelNumber < 20 ? this.currentLevel.levelNumber + 1 : 1;
    return this.loadMainLevel(nextNum);
  }

  requestManualGuide(steps = 3): TutorialGuidePlan | null {
    this.manualGuideRemainingSteps = Math.max(1, steps);
    return this.computeTutorialGuide();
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

    const solved = solveStateAStar(this.state, {
      maxExpandedStates: 8000,
      maxAllowedPeakSlots: this.state.maxSlots - 1,
    });
    const nextCatId = solved.winningMoves[0];
    const targetCat = nextCatId
      ? this.state.cats.find((c) => c.id === nextCatId)
      : undefined;

    if (!targetCat) {
      return null;
    }

    const activeBox = this.state.boxes[this.state.activeBoxIndex];
    const matchesActiveBox = Boolean(activeBox && targetCat.color === activeBox.color);

    let badgeText = '顺头入箱';
    if (!matchesActiveBox) {
      badgeText = '挪至猫垫';
    } else if (activeBox && activeBox.capacity - activeBox.filled === 1) {
      badgeText = '封箱连消';
    }

    return {
      catId: targetCat.id,
      destination: matchesActiveBox ? 'box' : 'slot',
      slotIndex: matchesActiveBox ? undefined : this.state.slots.length,
      badgeText,
    };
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
          this.activeMechanicHint?.kind === 'paper_bag')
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
        case 'cat_sleeping_tapped': {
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
          s.unlockCompletedLevels <= newCompletedCount &&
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
          isLoungeCatUnlocked(c.id, newCompletedCount, completedDailyCount) &&
          !notifiedCats.includes(c.id)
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
    };

    const nextButtonLabel = this.isDailyMode
      ? '返回主线'
      : this.currentLevel.levelNumber < 20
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
            directBadgeText: `救场券 ${dailyQuotaLeft}`,
          });
        }
      } else {
        result.push({
          ...opt,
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
      token.placement !== result.placement
    ) {
      return { applied: false, transition: null, restoreDeadEnd: false };
    }
    return this.commitPlacementReward(token, nowMs, false);
  }

  /**
   * 供微信真实激励视频（onClose isEnded === true）或小红书本地免费额度直接兑现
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
    if (token.sessionId !== this.sessionId) {
      return { applied: false, transition: null, restoreDeadEnd: false };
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
        isContainerUnlocked(skin.id, completedCount) &&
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
    if (!isContainerUnlocked(skinId, this.getCompletedMainCount())) {
      return false;
    }
    this.save.selectedContainer = skinId;
    if (!this.save.seenUnlockedSkins.includes(skinId)) {
      this.save.seenUnlockedSkins.push(skinId);
    }
    this.persist();
    return true;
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
      this.getCompletedDailyCount()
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
      const cat = LOUNGE_CATS[i];
      if (
        cat.unlockCompletedLevels > 0 &&
        isLoungeCatUnlocked(cat.id, completedCount, dailyCount) &&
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
    if (
      isLoungeCatUnlocked(
        id,
        this.getCompletedMainCount(),
        this.getCompletedDailyCount()
      )
    ) {
      return id;
    }
    return 'orange_tabby';
  }

  setFeaturedCat(catId: LoungeCatId): boolean {
    if (
      !isLoungeCatUnlocked(
        catId,
        this.getCompletedMainCount(),
        this.getCompletedDailyCount()
      )
    ) {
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
      maxExpandedStates: 25000,
      maxAllowedPeakSlots: this.state.maxSlots - 1,
    });
    return res.winningMoves;
  }
}
