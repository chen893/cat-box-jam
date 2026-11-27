import { SoundEngine } from './audio/sound-engine.ts';
import {
  DEFAULT_AD_DURATION_MS,
  RewardedAdGate,
  type AdPlacement,
} from './core/ad-gate.ts';
import { CONTAINER_SKINS, isContainerUnlocked } from './core/containers.ts';
import {
  applyPreUnlockSixthSlot,
  createGameState,
  getAvailableReviveOptions,
  tapCat,
  tapGridCell,
} from './core/engine.ts';
import { formatLocalDateSeed, getDailyLevel, getMainLevel, MAIN_LEVELS } from './core/levels.ts';
import { applyVerifiedRevive, solveStateAStar } from './core/solver.ts';
import { TelemetryRecorder, type TelemetryStoreData } from './core/telemetry.ts';
import type {
  ContainerSkinId,
  GameEvent,
  GameState,
  LevelDefinition,
  ReviveOptionType,
} from './core/types.ts';
import { BoardRenderer, type MechanicHintBanner } from './render/board-renderer.ts';
import { renderCatExpressReceiptDataUrl } from './render/receipt-poster.ts';
import { getContainerSkinSvg, SVG_ICONS } from './ui/icons.ts';

const STORAGE_KEY = 'cat-box-jam-web-mvp-v1';

interface PersistedSave {
  completedLevelIds: string[];
  currentLevelNumber: number;
  selectedContainer: ContainerSkinId;
  muted: boolean;
  tutorialCompleted: boolean;
  notifiedUnlockedSkins: ContainerSkinId[];
  seenUnlockedSkins: ContainerSkinId[];
  telemetry?: TelemetryStoreData;
}

function loadSave(): PersistedSave {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedSave>;
      const completed = Array.isArray(parsed.completedLevelIds)
        ? parsed.completedLevelIds
        : [];
      const mainCount = completed.filter((id) => id.startsWith('lv-')).length;
      const alreadyUnlocked = CONTAINER_SKINS.filter(
        (s) => s.unlockCompletedLevels > 0 && s.unlockCompletedLevels <= mainCount
      ).map((s) => s.id);

      return {
        completedLevelIds: completed,
        currentLevelNumber:
          typeof parsed.currentLevelNumber === 'number' &&
          parsed.currentLevelNumber >= 1 &&
          parsed.currentLevelNumber <= 20
            ? parsed.currentLevelNumber
            : 1,
        selectedContainer: parsed.selectedContainer ?? 'standard_carton',
        muted: Boolean(parsed.muted),
        tutorialCompleted: Boolean(parsed.tutorialCompleted),
        notifiedUnlockedSkins: Array.isArray(parsed.notifiedUnlockedSkins)
          ? parsed.notifiedUnlockedSkins
          : alreadyUnlocked,
        seenUnlockedSkins: Array.isArray(parsed.seenUnlockedSkins)
          ? parsed.seenUnlockedSkins
          : alreadyUnlocked,
        telemetry: parsed.telemetry,
      };
    }
  } catch {
    // ignore storage errors
  }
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

class CatBoxJamApp {
  private save: PersistedSave;
  private readonly sound = new SoundEngine();
  private readonly adGate = new RewardedAdGate();
  private readonly telemetry: TelemetryRecorder;
  private readonly renderer: BoardRenderer;

  private currentLevel!: LevelDefinition;
  private state!: GameState;
  private isDailyMode = false;
  private adTimerId: number | null = null;
  private manualGuideRemainingSteps = 0;

  private armedAction: { kind: 'restart' | 'daily'; timerId: number } | null = null;
  private activeMechanicHint: MechanicHintBanner | null = null;

  private readonly canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  private readonly hudModeBadge = document.getElementById('hud-mode-badge')!;
  private readonly hudLevelTitle = document.getElementById('hud-level-title')!;
  private readonly hudSkinDot = document.getElementById('hud-skin-dot')!;
  private readonly soundIcon = document.getElementById('sound-icon')!;
  private readonly hudConfirmToast = document.getElementById('hud-confirm-toast')!;
  private readonly btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;
  private readonly btnDailyMode = document.getElementById('btn-daily-mode') as HTMLButtonElement;

  private readonly deadendDialog = document.getElementById(
    'deadend-dialog'
  ) as HTMLDialogElement;
  private readonly adDialog = document.getElementById('ad-dialog') as HTMLDialogElement;
  private readonly victoryDialog = document.getElementById(
    'victory-dialog'
  ) as HTMLDialogElement;
  private readonly containersDialog = document.getElementById(
    'containers-dialog'
  ) as HTMLDialogElement;
  private readonly levelsDialog = document.getElementById(
    'levels-dialog'
  ) as HTMLDialogElement;
  private readonly telemetryDialog = document.getElementById(
    'telemetry-dialog'
  ) as HTMLDialogElement;

  constructor() {
    this.save = loadSave();
    this.sound.setMuted(this.save.muted);
    this.telemetry = new TelemetryRecorder(this.save.telemetry);
    this.renderer = new BoardRenderer(this.canvas);
    this.renderer.setContainerSkin(this.save.selectedContainer);

    this.bindEvents();
    this.updateSoundUi();
    this.updateContainerBadgeUi();

    this.loadMainLevel(this.save.currentLevelNumber);
    this.renderer.startLoop();
    this.exposeDiagnosticBridge();
  }

  private persist(): void {
    this.save.telemetry = this.telemetry.getData();
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.save));
    } catch {
      // ignore storage errors
    }
  }

  private getCompletedMainCount(): number {
    return this.save.completedLevelIds.filter((id) => id.startsWith('lv-')).length;
  }

  private clearArmedAction(): void {
    if (this.armedAction) {
      window.clearTimeout(this.armedAction.timerId);
      this.armedAction = null;
    }
    this.btnRestart.classList.remove('armed');
    this.btnDailyMode.classList.remove('armed');
    this.hudConfirmToast.hidden = true;
  }

  private armOrExecute(kind: 'restart' | 'daily', execute: () => void): void {
    // 若当前尚未操作过任何一步，或本局已结束，直接执行无需二次点按
    if (this.state.status !== 'playing' || this.state.moveCount === 0) {
      this.clearArmedAction();
      execute();
      return;
    }

    if (this.armedAction && this.armedAction.kind === kind) {
      this.clearArmedAction();
      execute();
      return;
    }

    this.clearArmedAction();
    const targetBtn = kind === 'restart' ? this.btnRestart : this.btnDailyMode;
    targetBtn.classList.add('armed');
    this.hudConfirmToast.textContent =
      kind === 'restart' ? '再点一次重开本关' : '再点一次切每日残局';
    this.hudConfirmToast.hidden = false;

    const timerId = window.setTimeout(() => {
      this.clearArmedAction();
    }, 2400);
    this.armedAction = { kind, timerId };
  }

  loadMainLevel(levelNumber: number): void {
    this.isDailyMode = false;
    this.save.currentLevelNumber = Math.max(1, Math.min(20, levelNumber));
    this.currentLevel = getMainLevel(this.save.currentLevelNumber);
    this.startLevelSession(this.currentLevel);
  }

  loadDailyEndgame(dateSeed = formatLocalDateSeed()): void {
    this.isDailyMode = true;
    this.currentLevel = getDailyLevel(dateSeed);
    this.startLevelSession(this.currentLevel);
  }

  private resolveInitialMechanicHint(level: LevelDefinition): MechanicHintBanner | null {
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

  private startLevelSession(level: LevelDefinition): void {
    this.clearArmedAction();
    this.closeAllDialogs();
    this.manualGuideRemainingSteps = 0;
    this.state = createGameState(level);
    this.telemetry.startAttempt(level.id);

    this.activeMechanicHint = this.resolveInitialMechanicHint(level);
    this.renderer.setMechanicHintBanner(this.activeMechanicHint);
    this.renderer.setState(this.state);
    this.syncTutorialGuide();
    this.syncHud();
    this.persist();
  }

  private syncTutorialGuide(): void {
    if (this.state.status !== 'playing') {
      this.renderer.setTutorialTarget(null);
      return;
    }

    const isFirstTimeLv1 =
      !this.isDailyMode &&
      this.currentLevel.levelNumber === 1 &&
      !this.save.tutorialCompleted;

    if (isFirstTimeLv1 && this.state.activeBoxIndex >= 1) {
      this.save.tutorialCompleted = true;
      this.persist();
      this.renderer.setTutorialTarget(null);
      return;
    }

    const shouldShowGuide = isFirstTimeLv1 || this.manualGuideRemainingSteps > 0;
    if (!shouldShowGuide) {
      this.renderer.setTutorialTarget(null);
      return;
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
      this.renderer.setTutorialTarget(null);
      return;
    }

    const activeBox = this.state.boxes[this.state.activeBoxIndex];
    const matchesActiveBox = Boolean(activeBox && targetCat.color === activeBox.color);

    let badgeText = '顺头入箱';
    if (!matchesActiveBox) {
      badgeText = '挪至猫垫';
    } else if (activeBox && activeBox.capacity - activeBox.filled === 1) {
      badgeText = '封箱连消';
    }

    this.renderer.setTutorialTarget({
      catId: targetCat.id,
      destination: matchesActiveBox ? 'box' : 'slot',
      slotIndex: matchesActiveBox ? undefined : this.state.slots.length,
      badgeText,
    });
  }

  private syncHud(): void {
    this.hudModeBadge.textContent = this.isDailyMode ? '残局' : '主线';
    this.hudLevelTitle.textContent =
      this.currentLevel.levelNumber > 0
        ? `Lv.${this.currentLevel.levelNumber}`
        : formatLocalDateSeed().slice(5);
  }

  private updateSoundUi(): void {
    this.soundIcon.innerHTML = this.sound.isMuted()
      ? SVG_ICONS.soundOff
      : SVG_ICONS.soundOn;
  }

  /**
   * 红点仅在存在“已解锁且尚未在图鉴查看过”的新奇葩容器时亮起
   */
  private updateContainerBadgeUi(): void {
    const completedCount = this.getCompletedMainCount();
    const hasUnseenUnlock = CONTAINER_SKINS.some(
      (s) =>
        s.unlockCompletedLevels > 0 &&
        isContainerUnlocked(s.id, completedCount) &&
        !this.save.seenUnlockedSkins.includes(s.id)
    );
    this.hudSkinDot.hidden = !hasUnseenUnlock;
  }

  private bindEvents(): void {
    const allDialogs = [
      this.deadendDialog,
      this.adDialog,
      this.victoryDialog,
      this.containersDialog,
      this.levelsDialog,
      this.telemetryDialog,
    ];
    for (const dlg of allDialogs) {
      dlg.addEventListener('close', () => {
        dlg.returnValue = '';
      });
    }

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent, dialog: HTMLDialogElement): boolean => {
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        );
      };
      for (const dialog of document.querySelectorAll<HTMLDialogElement>(
        'dialog[closedby="any"]'
      )) {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (e) => {
          pressedOutside = outside(e, dialog);
        });
        dialog.addEventListener('pointerup', (e) => {
          if (pressedOutside && outside(e, dialog)) dialog.close();
        });
      }
    }

    this.adDialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.handleAdAbort();
    });

    this.deadendDialog.addEventListener('cancel', (e) => {
      e.preventDefault();
    });

    window.addEventListener('resize', () => {
      this.renderer.resize();
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.sound.unlock();
      this.clearArmedAction();
      if (this.state.status !== 'playing') return;

      // 第 6 垫点击：4/5 预警态拉起看广预解锁；常规态给予轻晃+微提示，杜绝死按钮感
      if (this.renderer.hitTestSixthSlotUnlock(e.clientX, e.clientY)) {
        this.openRewardedAd('preunlock_sixth_slot');
        return;
      }
      if (this.renderer.hitTestSixthSlotBounds(e.clientX, e.clientY)) {
        this.sound.playSleepingPurr();
        this.renderer.triggerSixthSlotLockedHint();
        return;
      }

      const cell = this.renderer.hitTestGridCell(e.clientX, e.clientY);
      if (!cell) return;

      // 若玩家直接点击猫隧道格，给予洞口轻抖与方向微反馈
      const hitTunnel = this.state.tunnels.find(
        (t) => t.pos.x === cell.x && t.pos.y === cell.y
      );
      if (hitTunnel) {
        this.sound.playSleepingPurr();
        this.renderer.triggerTunnelTapFx(hitTunnel.id, hitTunnel.queue.length);
        return;
      }

      const prevState = this.state;
      const res = tapGridCell(this.state, cell.x, cell.y);
      if (res.changed && this.manualGuideRemainingSteps > 0) {
        this.manualGuideRemainingSteps -= 1;
      }
      this.applyTransition(prevState, res.state, res.events);
    });

    document.getElementById('btn-replay-guide')!.addEventListener('click', () => {
      this.sound.unlock();
      this.clearArmedAction();
      this.manualGuideRemainingSteps = 3;
      this.syncTutorialGuide();
    });

    this.btnRestart.addEventListener('click', () => {
      this.sound.unlock();
      this.armOrExecute('restart', () => {
        this.startLevelSession(this.currentLevel);
      });
    });

    document.getElementById('btn-toggle-sound')!.addEventListener('click', () => {
      this.sound.unlock();
      this.clearArmedAction();
      const muted = this.sound.toggleMuted();
      this.save.muted = muted;
      this.updateSoundUi();
      this.persist();
    });

    this.btnDailyMode.addEventListener('click', () => {
      this.sound.unlock();
      this.armOrExecute('daily', () => {
        this.loadDailyEndgame();
      });
    });

    document.getElementById('btn-open-containers')!.addEventListener('click', () => {
      this.sound.unlock();
      this.clearArmedAction();
      this.openContainersDialog();
    });

    document.getElementById('btn-open-levels')!.addEventListener('click', () => {
      this.sound.unlock();
      this.clearArmedAction();
      this.openLevelsDialog();
    });

    document.getElementById('btn-launch-daily')!.addEventListener('click', () => {
      this.levelsDialog.close();
      this.loadDailyEndgame();
    });

    document.getElementById('btn-open-telemetry')!.addEventListener('click', () => {
      this.clearArmedAction();
      this.openTelemetryDialog();
    });

    document.getElementById('btn-export-telemetry')!.addEventListener('click', () => {
      const json = this.telemetry.exportJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cat-box-jam-telemetry-${formatLocalDateSeed()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    document.getElementById('btn-deadend-retry')!.addEventListener('click', () => {
      this.deadendDialog.close();
      this.startLevelSession(this.currentLevel);
    });

    document.getElementById('btn-ad-abort')!.addEventListener('click', () => {
      this.handleAdAbort();
    });

    document.getElementById('btn-ad-claim')!.addEventListener('click', () => {
      this.handleAdCompleteClaim();
    });

    document.getElementById('btn-next-level')!.addEventListener('click', () => {
      this.victoryDialog.close();
      if (this.isDailyMode) {
        this.loadMainLevel(this.save.currentLevelNumber);
      } else {
        const nextNum =
          this.currentLevel.levelNumber < 20 ? this.currentLevel.levelNumber + 1 : 1;
        this.loadMainLevel(nextNum);
      }
    });
  }

  private applyTransition(
    prevState: GameState,
    nextState: GameState,
    events: readonly GameEvent[]
  ): void {
    this.state = nextState;

    // 首次成功触发新机关后自动收起中段轻提示胶囊
    for (const ev of events) {
      if (
        (ev.type === 'cat_woke_up' && this.activeMechanicHint?.kind === 'sleep') ||
        (ev.type === 'tunnel_spawned' && this.activeMechanicHint?.kind === 'tunnel') ||
        (ev.type === 'paper_bag_revealed' &&
          this.activeMechanicHint?.kind === 'paper_bag')
      ) {
        this.activeMechanicHint = null;
        this.renderer.setMechanicHintBanner(null);
      }
    }

    this.renderer.setState(this.state);
    this.renderer.ingestEvents(events, prevState);
    this.syncTutorialGuide();
    this.telemetry.recordMoveCount(this.state.moveCount);

    for (const ev of events) {
      switch (ev.type) {
        case 'cat_blocked_bump': {
          this.sound.playBlockedHiss();
          this.telemetry.recordBlockedTap(ev.hitCell);
          break;
        }
        case 'cat_sleeping_tapped': {
          this.sound.playSleepingPurr();
          this.telemetry.recordBlockedTap(ev.cell);
          break;
        }
        case 'cat_woke_up':
        case 'paper_bag_revealed': {
          this.sound.playCatPerkUp();
          break;
        }
        case 'cat_slid_out': {
          this.sound.playCatLaunch(ev.color);
          break;
        }
        case 'cat_entered_box': {
          this.sound.playBoxPlop(ev.filled, ev.capacity);
          break;
        }
        case 'box_sealed': {
          this.sound.playBoxSealAsmr(this.save.selectedContainer);
          break;
        }
        case 'warning_triggered': {
          this.sound.playWarningPulse();
          break;
        }
        case 'game_lost': {
          this.sound.playDeadEndSigh();
          this.telemetry.recordDeadEnd(this.state.moveHistory);
          this.persist();
          window.setTimeout(() => {
            if (this.state.status === 'lost') {
              this.openDeadEndDialog();
            }
          }, 260);
          break;
        }
        case 'game_won': {
          this.sound.playVictoryFanfare();
          this.handleLevelVictory();
          break;
        }
      }
    }

    this.syncHud();
    this.persist();
  }

  private openDeadEndDialog(): void {
    if (this.deadendDialog.open) return;

    // 真实已装箱进度（不把堆在猫垫上的未装箱猫虚算进进度）
    const progressPct = Math.round(
      (this.state.packedCatsCount / Math.max(1, this.state.totalCatsCount)) * 100
    );

    document.getElementById('deadend-progress-tag')!.textContent = `已装箱 ${progressPct}%`;
    const revivesLeft = Math.max(0, this.state.maxRevives - this.state.revivesUsed);
    document.getElementById('deadend-chance-pill')!.textContent =
      `救场 ${revivesLeft}/${this.state.maxRevives}`;

    const listEl = document.getElementById('revive-options-list')!;
    listEl.innerHTML = '';

    const options = getAvailableReviveOptions(this.state);
    for (const opt of options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'revive-option-btn';
      btn.dataset.reviveType = opt.type;

      const iconSvg =
        opt.type === 'magnet' ? SVG_ICONS.reviveMagnet : SVG_ICONS.reviveReturnTwo;
      const shortTitle =
        opt.type === 'magnet' ? '吸走 1 猫封箱' : '退 2 猫 + 开第 6 垫';
      const badgeClass = opt.isFreeOnce ? 'revive-badge free' : 'revive-badge';
      const badgeInner = opt.isFreeOnce
        ? '限免'
        : `${SVG_ICONS.playSmall}<span>3s</span>`;

      btn.innerHTML = `
        <span class="revive-option-left">
          <span class="revive-icon-wrap">${iconSvg}</span>
          <span>${shortTitle}</span>
        </span>
        <span class="${badgeClass}">${badgeInner}</span>
      `;

      btn.addEventListener('click', () => {
        this.handleSelectReviveOption(opt.type, opt.isFreeOnce);
      });
      listEl.appendChild(btn);
    }

    this.deadendDialog.showModal();
  }

  private handleSelectReviveOption(
    option: ReviveOptionType,
    isFreeOnce: boolean
  ): void {
    this.deadendDialog.close();
    if (isFreeOnce) {
      this.executeVerifiedRevive(option);
      return;
    }
    const placement: AdPlacement =
      option === 'magnet' ? 'revive_magnet' : 'revive_return_two';
    this.openRewardedAd(placement);
  }

  private openRewardedAd(placement: AdPlacement): void {
    if (this.adTimerId !== null) {
      window.clearInterval(this.adTimerId);
      this.adTimerId = null;
    }

    this.adGate.start(placement, DEFAULT_AD_DURATION_MS);
    const fillEl = document.getElementById('ad-progress-fill')!;
    const timerEl = document.getElementById('ad-countdown-pill')!;
    const claimBtn = document.getElementById('btn-ad-claim') as HTMLButtonElement;

    fillEl.style.inlineSize = '0%';
    timerEl.textContent = '3.0s';
    claimBtn.disabled = true;
    claimBtn.textContent = '3s 后领奖';

    let lastTick = performance.now();
    this.adTimerId = window.setInterval(() => {
      const now = performance.now();
      const snap = this.adGate.tick(now - lastTick);
      lastTick = now;

      const pct = Math.min(100, (snap.elapsedMs / snap.durationMs) * 100);
      fillEl.style.inlineSize = `${pct.toFixed(1)}%`;
      const remSec = Math.max(0, (snap.durationMs - snap.elapsedMs) / 1000);
      timerEl.textContent = remSec > 0 ? `${remSec.toFixed(1)}s` : '0.0s';

      if (this.adGate.canComplete()) {
        if (this.adTimerId !== null) {
          window.clearInterval(this.adTimerId);
          this.adTimerId = null;
        }
        claimBtn.disabled = false;
        claimBtn.textContent = '领奖续玩';
        claimBtn.focus();
      }
    }, 60);

    if (!this.adDialog.open) {
      this.adDialog.showModal();
    }
  }

  private handleAdAbort(): void {
    if (this.adTimerId !== null) {
      window.clearInterval(this.adTimerId);
      this.adTimerId = null;
    }
    const aborted = this.adGate.abort();
    this.telemetry.recordAdAbort();
    this.persist();

    if (this.adDialog.open) {
      this.adDialog.close();
    }

    if (!aborted.rewarded && this.state.status === 'lost') {
      this.openDeadEndDialog();
    }
  }

  private handleAdCompleteClaim(): void {
    if (this.adTimerId !== null) {
      window.clearInterval(this.adTimerId);
      this.adTimerId = null;
    }
    const result = this.adGate.complete();
    if (!result.rewarded || !result.placement) {
      return;
    }

    if (this.adDialog.open) {
      this.adDialog.close();
    }

    if (result.placement === 'preunlock_sixth_slot') {
      const prev = this.state;
      const res = applyPreUnlockSixthSlot(this.state);
      this.applyTransition(prev, res.state, res.events);
    } else if (result.placement === 'revive_magnet') {
      this.executeVerifiedRevive('magnet');
    } else if (result.placement === 'revive_return_two') {
      this.executeVerifiedRevive('return_two');
    }
  }

  private executeVerifiedRevive(option: ReviveOptionType): void {
    const prev = this.state;
    const revived = applyVerifiedRevive(this.state, option);
    if (revived.changed) {
      this.telemetry.recordRevive(option);
      this.applyTransition(prev, revived.state, revived.events);
    }
  }

  private handleLevelVictory(): void {
    if (!this.save.completedLevelIds.includes(this.currentLevel.id)) {
      this.save.completedLevelIds.push(this.currentLevel.id);
    }
    const newCompletedCount = this.getCompletedMainCount();
    this.telemetry.finishAttempt('won', this.state.moveCount);

    // 严格按 notifiedUnlockedSkins 去重，彻底根治重复提示解锁同一皮肤
    const newlyUnlocked = CONTAINER_SKINS.find(
      (s) =>
        s.unlockCompletedLevels > 0 &&
        s.unlockCompletedLevels <= newCompletedCount &&
        !this.save.notifiedUnlockedSkins.includes(s.id)
    );

    const unlockToast = document.getElementById('victory-unlock-toast') as HTMLButtonElement;
    if (newlyUnlocked) {
      this.save.notifiedUnlockedSkins.push(newlyUnlocked.id);
      unlockToast.hidden = false;
      unlockToast.disabled = false;
      unlockToast.innerHTML = `${SVG_ICONS.sparkleBox}<span>解锁新箱：${newlyUnlocked.name}</span><span class="unlock-action-pill">立即换用</span>`;
      unlockToast.onclick = () => {
        this.save.selectedContainer = newlyUnlocked.id;
        if (!this.save.seenUnlockedSkins.includes(newlyUnlocked.id)) {
          this.save.seenUnlockedSkins.push(newlyUnlocked.id);
        }
        this.renderer.setContainerSkin(newlyUnlocked.id);
        this.updateContainerBadgeUi();
        this.persist();
        unlockToast.disabled = true;
        unlockToast.innerHTML = `${SVG_ICONS.checkSmall}<span>已装备：${newlyUnlocked.name}</span>`;
      };
    } else {
      unlockToast.hidden = true;
      unlockToast.onclick = null;
    }

    this.updateContainerBadgeUi();
    this.persist();

    const posterDataUrl = renderCatExpressReceiptDataUrl({
      level: this.currentLevel,
      moveCount: this.state.moveCount,
      attemptCount: this.telemetry.getAttemptCount(this.currentLevel.id),
      revivesUsed: this.state.revivesUsed,
      containerSkin: this.save.selectedContainer,
      completedDateText: formatLocalDateSeed(),
    });

    const imgEl = document.getElementById('receipt-poster-img') as HTMLImageElement;
    imgEl.src = posterDataUrl;

    const dlBtn = document.getElementById('btn-download-receipt') as HTMLAnchorElement;
    dlBtn.href = posterDataUrl;
    dlBtn.download = `猫快递面单-${this.currentLevel.id}.png`;

    const nextBtn = document.getElementById('btn-next-level') as HTMLButtonElement;
    nextBtn.textContent = this.isDailyMode
      ? '返回主线'
      : this.currentLevel.levelNumber < 20
        ? '下一关'
        : '再玩首关';

    window.setTimeout(() => {
      if (this.state.status === 'won' && !this.victoryDialog.open) {
        this.victoryDialog.showModal();
      }
    }, 360);
  }

  private openContainersDialog(): void {
    const completedCount = this.getCompletedMainCount();

    // 打开图鉴即标记所有已解锁皮肤为“已读”，立刻消除顶栏红点
    for (const skin of CONTAINER_SKINS) {
      if (
        skin.unlockCompletedLevels > 0 &&
        isContainerUnlocked(skin.id, completedCount) &&
        !this.save.seenUnlockedSkins.includes(skin.id)
      ) {
        this.save.seenUnlockedSkins.push(skin.id);
      }
    }
    this.updateContainerBadgeUi();
    this.persist();

    const listEl = document.getElementById('containers-list')!;
    listEl.innerHTML = '';

    for (const skin of CONTAINER_SKINS) {
      const unlocked = isContainerUnlocked(skin.id, completedCount);
      const isActive = this.save.selectedContainer === skin.id;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `skin-item-btn${isActive ? ' active' : ''}`;
      btn.disabled = !unlocked;
      btn.dataset.skinId = skin.id;

      const badgeHtml = isActive
        ? `<span class="revive-badge free">${SVG_ICONS.checkSmall}<span>装备中</span></span>`
        : unlocked
          ? `<span class="revive-badge">换用</span>`
          : `<span class="chance-pill">${SVG_ICONS.lockSmall}<span>通 ${skin.unlockCompletedLevels} 关</span></span>`;

      btn.innerHTML = `
        <span class="skin-item-left">
          <span class="skin-thumb">${getContainerSkinSvg(skin.id)}</span>
          <span class="skin-item-title">${skin.name}</span>
        </span>
        ${badgeHtml}
      `;

      if (unlocked) {
        btn.addEventListener('click', () => {
          this.save.selectedContainer = skin.id;
          this.renderer.setContainerSkin(skin.id);
          this.updateContainerBadgeUi();
          this.persist();
          this.containersDialog.close();
        });
      }

      listEl.appendChild(btn);
    }

    this.containersDialog.showModal();
  }

  private openLevelsDialog(): void {
    const todaySeed = formatLocalDateSeed();
    document.getElementById('daily-card-title')!.textContent = `今日残局 · ${todaySeed.slice(5)}`;

    const gridEl = document.getElementById('levels-grid')!;
    gridEl.innerHTML = '';

    for (const lv of MAIN_LEVELS) {
      const isCurrent =
        !this.isDailyMode && this.currentLevel.levelNumber === lv.levelNumber;
      const isDone = this.save.completedLevelIds.includes(lv.id);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `level-cell-btn${isCurrent ? ' current' : ''}${
        isDone ? ' completed' : ''
      }`;
      btn.dataset.levelNum = String(lv.levelNumber);
      btn.innerHTML = `
        <span>${lv.levelNumber}</span>
        ${isDone ? `<span class="level-done-mark">${SVG_ICONS.checkSmall}</span>` : ''}
      `;
      btn.addEventListener('click', () => {
        this.levelsDialog.close();
        this.loadMainLevel(lv.levelNumber);
      });
      gridEl.appendChild(btn);
    }

    this.levelsDialog.showModal();
  }

  private openTelemetryDialog(): void {
    const data = this.telemetry.getData();
    const totalMoves = data.records.reduce((acc, r) => acc + r.moveCount, 0);
    const totalRevives = data.records.reduce(
      (acc, r) => acc + r.revivesTriggered.length,
      0
    );

    document.getElementById('stat-cleared-count')!.textContent =
      `${this.getCompletedMainCount()}/20`;
    document.getElementById('stat-total-moves')!.textContent = String(totalMoves);
    document.getElementById('stat-total-revives')!.textContent = String(totalRevives);

    const pre = document.getElementById('telemetry-json-preview')!;
    pre.textContent = this.telemetry.exportJson();
    const details = document.getElementById('telemetry-details') as HTMLDetailsElement;
    details.open = false;
    this.telemetryDialog.showModal();
  }

  private closeAllDialogs(): void {
    if (this.adTimerId !== null) {
      window.clearInterval(this.adTimerId);
      this.adTimerId = null;
    }
    for (const dlg of [
      this.deadendDialog,
      this.adDialog,
      this.victoryDialog,
      this.containersDialog,
      this.levelsDialog,
      this.telemetryDialog,
    ]) {
      if (dlg.open) dlg.close();
    }
  }

  private exposeDiagnosticBridge(): void {
    (window as unknown as Record<string, unknown>).__CAT_BOX_APP__ = {
      getState: () => structuredClone(this.state),
      getLevel: () => structuredClone(this.currentLevel),
      getContainerSkin: () => this.save.selectedContainer,
      getCompletedLevelIds: () => [...this.save.completedLevelIds],
      getTutorialTarget: () => this.renderer.getTutorialTarget(),
      getLayout: () => this.renderer.getLayout(),
      getWinningMoveCatIds: () => {
        const res = solveStateAStar(this.state, {
          maxExpandedStates: 25000,
          maxAllowedPeakSlots: this.state.maxSlots - 1,
        });
        return res.winningMoves;
      },
      getCatClientCenter: (catId: string): { x: number; y: number } | null => {
        const cat = this.state.cats.find((c) => c.id === catId);
        const layout = this.renderer.getLayout();
        if (!cat || !layout) return null;
        const rect = this.canvas.getBoundingClientRect();
        return {
          x: rect.left + layout.gridOriginX + (cat.head.x + 0.5) * layout.cellSize,
          y: rect.top + layout.gridOriginY + (cat.head.y + 0.5) * layout.cellSize,
        };
      },
      tapCatDirectForTest: (catId: string) => {
        const prev = this.state;
        const res = tapCat(this.state, catId);
        this.applyTransition(prev, res.state, res.events);
      },
    };
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new CatBoxJamApp();
});
