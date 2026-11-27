import {
  CONTAINER_SKINS,
  DEFAULT_AD_DURATION_MS,
  formatLocalDateSeed,
  isContainerUnlocked,
  MAIN_LEVELS,
  type AdPlacement,
  type ReviveOptionType,
} from '@cat-box-jam/core';
import { BoardRenderer, renderCatExpressReceiptDataUrl } from '@cat-box-jam/render';
import {
  GameSessionController,
  type SessionTransitionOutput,
  type VictorySnapshot,
} from '@cat-box-jam/session';
import { SoundEngine } from './audio/sound-engine.ts';
import type { H5PlatformHost } from './platform/host.ts';
import { createWebPlatformHost } from './platform/web-host.ts';
import { createXhsPlatformHost } from './platform/xhs-host.ts';
import { getContainerSkinSvg, SVG_ICONS } from './ui/icons.ts';

declare const __APP_TARGET__: 'web' | 'xhs';

function resolvePlatformHost(): H5PlatformHost {
  const target = typeof __APP_TARGET__ !== 'undefined' ? __APP_TARGET__ : 'web';
  return target === 'xhs' ? createXhsPlatformHost() : createWebPlatformHost();
}

class CatBoxJamH5App {
  private readonly host: H5PlatformHost;
  private readonly session: GameSessionController;
  private readonly sound = new SoundEngine();
  private readonly renderer: BoardRenderer;

  private adTimerId: number | null = null;
  private deadEndPopupTimerId: number | null = null;
  private victoryPopupTimerId: number | null = null;
  private armedAction: { kind: 'restart' | 'daily'; timerId: number } | null = null;
  private currentReceiptDataUrl = '';
  private currentReceiptFilename = 'cat-express-receipt.png';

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
    this.host = resolvePlatformHost();
    this.session = new GameSessionController({
      storage: this.host.storage,
      policy: this.host.policy,
    });
    this.renderer = new BoardRenderer(this.canvas);
    void this.bootstrap();
  }

  private async bootstrap(): Promise<void> {
    await this.host.applySafeAreaInsets();
    await this.session.init();

    this.sound.setMuted(this.session.isMuted());
    this.renderer.setContainerSkin(this.session.getSelectedContainer());

    // 非开发/非 Web 发行态（如小红书正式包）自动隐藏诊断 JSON 折叠区，避免测试元素外露
    const detailsEl = document.getElementById('telemetry-details');
    if (detailsEl && !this.host.policy.showTelemetryDiagnostics) {
      detailsEl.setAttribute('hidden', 'true');
    }

    this.bindEvents();
    this.updateSoundUi();
    this.updateContainerBadgeUi();
    this.syncStageAfterSessionReset();
    this.renderer.startLoop();

    if (__APP_TARGET__ === 'web' && this.host.policy.exposeDiagnosticBridge) {
      (window as unknown as Record<string, unknown>).__CAT_BOX_APP__ = {
        getState: () => this.session.getStateClone(),
        getLevel: () => this.session.getLevelClone(),
        getContainerSkin: () => this.session.getSelectedContainer(),
        getCompletedLevelIds: () => [...this.session.getSave().completedLevelIds],
        getTutorialTarget: () => this.renderer.getTutorialTarget(),
        getLayout: () => this.renderer.getLayout(),
        getWinningMoveCatIds: () => this.session.getWinningMoveCatIds(),
        getCatClientCenter: (catId: string): { x: number; y: number } | null => {
          const cat = this.session.getState().cats.find((c) => c.id === catId);
          const layout = this.renderer.getLayout();
          if (!cat || !layout) return null;
          const rect = this.canvas.getBoundingClientRect();
          return {
            x: rect.left + layout.gridOriginX + (cat.head.x + 0.5) * layout.cellSize,
            y: rect.top + layout.gridOriginY + (cat.head.y + 0.5) * layout.cellSize,
          };
        },
        tapCatDirectForTest: (catId: string) => {
          const out = this.session.tapCatDirect(catId, performance.now());
          this.presentTransitionOutput(out);
        },
      };
    }
  }

  private safeVibrate(pattern: number | number[]): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // ignore unsupported vibration API
    }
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

  private showHudToast(text: string, durationMs = 2200): void {
    this.hudConfirmToast.textContent = text;
    this.hudConfirmToast.hidden = false;
    window.setTimeout(() => {
      if (!this.armedAction && this.hudConfirmToast.textContent === text) {
        this.hudConfirmToast.hidden = true;
      }
    }, durationMs);
  }

  private armOrExecute(kind: 'restart' | 'daily', execute: () => void): void {
    const st = this.session.getState();
    if (st.status !== 'playing' || st.moveCount === 0) {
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

  private syncStageAfterSessionReset(): void {
    this.clearArmedAction();
    this.closeAllDialogs();
    this.renderer.setMechanicHintBanner(this.session.getActiveMechanicHint());
    this.renderer.setState(this.session.getState(), { resetFx: true });
    const dispatch = this.session.getDispatchBannerInfo();
    this.renderer.triggerDispatchBanner(
      dispatch.title,
      dispatch.badgeLabel,
      dispatch.accentHex
    );
    this.renderer.setTutorialTarget(this.session.computeTutorialGuide());
    this.syncHud();
  }

  private loadMainLevel(levelNumber: number): void {
    this.session.loadMainLevel(levelNumber);
    this.syncStageAfterSessionReset();
  }

  private loadDailyEndgame(dateSeed = formatLocalDateSeed()): void {
    this.session.loadDailyEndgame(dateSeed);
    this.syncStageAfterSessionReset();
  }

  private restartLevel(): void {
    this.session.restartCurrentLevel();
    this.syncStageAfterSessionReset();
  }

  private syncHud(): void {
    const level = this.session.getLevel();
    this.hudModeBadge.textContent = this.session.isDaily() ? '残局' : '主线';
    this.hudLevelTitle.textContent =
      level.levelNumber > 0
        ? `Lv.${level.levelNumber}`
        : formatLocalDateSeed().slice(5);
  }

  private updateSoundUi(): void {
    this.soundIcon.innerHTML = this.sound.isMuted()
      ? SVG_ICONS.soundOff
      : SVG_ICONS.soundOn;
  }

  private updateContainerBadgeUi(): void {
    this.hudSkinDot.hidden = !this.session.hasUnseenUnlockedSkins();
  }

  private hasAnyOpenDialog(): boolean {
    return (
      this.deadendDialog.open ||
      this.adDialog.open ||
      this.victoryDialog.open ||
      this.containersDialog.open ||
      this.levelsDialog.open ||
      this.telemetryDialog.open
    );
  }

  private showPendingTerminalModalIfReady(): void {
    const pending = this.session.getPendingTerminalModal();
    if (!pending || this.hasAnyOpenDialog()) return;
    const st = this.session.getState();

    if (pending.kind === 'lost' && st.status === 'lost') {
      this.openDeadEndDialog();
    } else if (pending.kind === 'won' && st.status === 'won') {
      this.presentVictoryDialog();
    }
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

    for (const auxDlg of [this.containersDialog, this.levelsDialog, this.telemetryDialog]) {
      auxDlg.addEventListener('close', () => {
        window.setTimeout(() => {
          this.showPendingTerminalModalIfReady();
        }, 0);
      });
    }

    for (const closeBtn of document.querySelectorAll<HTMLButtonElement>('.icon-close-btn')) {
      closeBtn.addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playUiTick();
      });
    }

    if (
      typeof HTMLDialogElement !== 'undefined' &&
      HTMLDialogElement.prototype &&
      !('closedBy' in HTMLDialogElement.prototype)
    ) {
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
      const st = this.session.getState();
      if (st.status !== 'playing') return;

      if (this.renderer.hitTestSixthSlotUnlock(e.clientX, e.clientY)) {
        this.sound.playUiTick();
        this.handlePreUnlockSixthSlotAction();
        return;
      }
      if (this.renderer.hitTestSixthSlotBounds(e.clientX, e.clientY)) {
        this.sound.playSleepingPurr();
        this.renderer.triggerSixthSlotLockedHint();
        return;
      }

      const cell = this.renderer.hitTestGridCell(e.clientX, e.clientY);
      if (!cell) return;

      const hitTunnel = st.tunnels.find(
        (t) => t.pos.x === cell.x && t.pos.y === cell.y
      );
      if (hitTunnel) {
        this.sound.playSleepingPurr();
        this.renderer.triggerTunnelTapFx(hitTunnel.id, hitTunnel.queue.length);
        return;
      }

      const out = this.session.tapGridCell(cell.x, cell.y, performance.now());
      this.presentTransitionOutput(out);
    });

    document.getElementById('btn-replay-guide')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUiTick();
      this.clearArmedAction();
      this.renderer.setTutorialTarget(this.session.requestManualGuide(3));
    });

    this.btnRestart.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUiTick();
      this.armOrExecute('restart', () => {
        this.restartLevel();
      });
    });

    document.getElementById('btn-toggle-sound')!.addEventListener('click', () => {
      this.sound.unlock();
      this.clearArmedAction();
      const muted = this.sound.toggleMuted();
      this.session.setMuted(muted);
      if (!muted) {
        this.sound.playUiTick();
      }
      this.updateSoundUi();
    });

    this.btnDailyMode.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUiTick();
      this.armOrExecute('daily', () => {
        this.loadDailyEndgame();
      });
    });

    document.getElementById('btn-open-containers')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUiTick();
      this.clearArmedAction();
      this.openContainersDialog();
    });

    document.getElementById('btn-open-levels')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUiTick();
      this.clearArmedAction();
      this.openLevelsDialog();
    });

    document.getElementById('btn-launch-daily')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUiTick();
      this.levelsDialog.close();
      this.loadDailyEndgame();
    });

    document.getElementById('btn-open-telemetry')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUiTick();
      this.clearArmedAction();
      this.openTelemetryDialog();
    });

    const exportBtn = document.getElementById('btn-export-telemetry');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playUiTick();
        const json = this.session.getStationArchiveSummary().telemetryJson;
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `cat-box-jam-telemetry-${formatLocalDateSeed()}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      });
    }

    document.getElementById('btn-deadend-retry')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUiTick();
      this.deadendDialog.close();
      this.restartLevel();
    });

    document.getElementById('btn-ad-abort')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUiTick();
      this.handleAdAbort();
    });

    document.getElementById('btn-ad-claim')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUiTick();
      this.handleAdCompleteClaim();
    });

    document.getElementById('btn-download-receipt')!.addEventListener('click', (e) => {
      this.sound.unlock();
      this.sound.playUiTick();
      if (this.host.policy.platform === 'xhs') {
        e.preventDefault();
        if (!this.currentReceiptDataUrl) return;
        void this.host
          .saveReceiptImage(this.currentReceiptDataUrl, this.currentReceiptFilename)
          .then((res) => {
            this.showHudToast(res.message);
          });
      }
    });

    document.getElementById('btn-next-level')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUiTick();
      this.victoryDialog.close();
      this.session.advanceAfterVictory();
      this.syncStageAfterSessionReset();
    });
  }

  private handlePreUnlockSixthSlotAction(): void {
    if (this.host.policy.reviveGateMode === 'daily_quota') {
      const remaining = this.session.getDailyReviveQuotaRemaining();
      if (remaining <= 0) {
        this.renderer.triggerTransientPill('今日免费救场券已用完，明日刷新');
        return;
      }
      const res = this.session.commitDirectPlacement(
        'preunlock_sixth_slot',
        performance.now(),
        true
      );
      if (res.applied && res.transition) {
        this.presentTransitionOutput(res.transition);
      }
      return;
    }
    this.openRewardedAd('preunlock_sixth_slot');
  }

  private presentTransitionOutput(out: SessionTransitionOutput): void {
    if (out.ignored) return;

    if (out.mechanicHintCleared) {
      this.renderer.setMechanicHintBanner(null);
    }
    if (out.clutchJustTriggered) {
      this.renderer.triggerClutchBadge();
    }

    this.renderer.setState(out.nextState, { resetFx: false });
    this.renderer.ingestEvents(out.events, out.prevState);
    this.renderer.setTutorialTarget(this.session.computeTutorialGuide());

    if (out.vibratePattern) {
      this.safeVibrate(out.vibratePattern);
    }

    for (const ev of out.events) {
      switch (ev.type) {
        case 'cat_blocked_bump':
          this.sound.playBlockedHiss();
          break;
        case 'cat_sleeping_tapped':
          this.sound.playSleepingPurr();
          break;
        case 'cat_woke_up':
        case 'paper_bag_revealed':
          this.sound.playCatPerkUp();
          break;
        case 'cat_slid_out':
          this.sound.playCatLaunch(ev.color);
          break;
        case 'box_sealed':
          this.sound.playBoxSealAsmr(this.session.getSelectedContainer());
          break;
        case 'warning_triggered':
          this.sound.playWarningPulse();
          break;
        case 'game_lost':
          this.sound.playDeadEndSigh();
          break;
        case 'game_won':
          this.renderer.triggerVictoryConfetti();
          this.sound.playVictoryFanfare();
          break;
      }
    }

    if (out.enteredPlops.length > 0) {
      this.sound.playBoxPlopBatch(out.enteredPlops);
      if (out.maxComboInBatch >= 2) {
        this.renderer.triggerComboPopup(out.maxComboInBatch);
      }
    }

    if (out.deadEndTriggered) {
      const lostSessionId = this.session.getSessionId();
      if (this.deadEndPopupTimerId !== null) {
        window.clearTimeout(this.deadEndPopupTimerId);
      }
      this.deadEndPopupTimerId = window.setTimeout(() => {
        this.deadEndPopupTimerId = null;
        if (
          this.session.getSessionId() === lostSessionId &&
          this.session.getState().status === 'lost'
        ) {
          this.showPendingTerminalModalIfReady();
        }
      }, 260);
    }

    if (out.victorySnapshot) {
      this.prepareVictoryDialog(out.victorySnapshot);
      const wonSessionId = this.session.getSessionId();
      if (this.victoryPopupTimerId !== null) {
        window.clearTimeout(this.victoryPopupTimerId);
      }
      this.victoryPopupTimerId = window.setTimeout(() => {
        this.victoryPopupTimerId = null;
        if (
          this.session.getSessionId() === wonSessionId &&
          this.session.getState().status === 'won'
        ) {
          this.showPendingTerminalModalIfReady();
        }
      }, 420);
    }

    this.syncHud();
    this.updateContainerBadgeUi();
  }

  private openDeadEndDialog(): void {
    const st = this.session.getState();
    if (this.deadendDialog.open || st.status !== 'lost') return;

    const progressPct = Math.round(
      (st.packedCatsCount / Math.max(1, st.totalCatsCount)) * 100
    );
    document.getElementById('deadend-progress-tag')!.textContent = `已装箱 ${progressPct}%`;
    const revivesLeft = Math.max(0, st.maxRevives - st.revivesUsed);
    document.getElementById('deadend-chance-pill')!.textContent =
      `救场 ${revivesLeft}/${st.maxRevives}`;

    const listEl = document.getElementById('revive-options-list')!;
    listEl.innerHTML = '';

    const choices = this.session.getExecutableReviveOptions();
    if (choices.length === 0) {
      const note = document.createElement('p');
      note.className = 'deadend-empty-note';
      note.textContent =
        revivesLeft <= 0
          ? '本关救场次数已用完，重开一局再试试吧'
          : this.host.policy.reviveGateMode === 'daily_quota' &&
              this.session.getDailyReviveQuotaRemaining() <= 0
            ? '今日免费救场券已用完，重开一局挑战吧'
            : '当前盘面暂无可兑现救场方案，请重开本关';
      listEl.appendChild(note);
    }

    for (const opt of choices) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'revive-option-btn';
      btn.dataset.reviveType = opt.type;

      const iconSvg =
        opt.type === 'magnet' ? SVG_ICONS.reviveMagnet : SVG_ICONS.reviveReturnTwo;
      const shortTitle =
        opt.type === 'magnet' ? '吸走 1 猫封箱' : '退 2 猫 + 开第 6 垫';
      const badgeClass = opt.directFree ? 'revive-badge free' : 'revive-badge';
      const badgeInner = opt.directFree
        ? opt.directBadgeText
        : `${SVG_ICONS.playSmall}<span>${opt.directBadgeText}</span>`;

      btn.innerHTML = `
        <span class="revive-option-left">
          <span class="revive-icon-wrap">${iconSvg}</span>
          <span>${shortTitle}</span>
        </span>
        <span class="${badgeClass}">${badgeInner}</span>
      `;

      btn.addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playUiTick();
        this.handleSelectReviveOption(opt.type, opt.directFree, opt.isFreeOnce);
      });
      listEl.appendChild(btn);
    }

    this.deadendDialog.showModal();
  }

  private handleSelectReviveOption(
    option: ReviveOptionType,
    directFree: boolean,
    isFreeOnce: boolean
  ): void {
    this.deadendDialog.close();
    const placement: AdPlacement =
      option === 'magnet' ? 'revive_magnet' : 'revive_return_two';
    if (directFree) {
      const useDailyQuota = !isFreeOnce && this.host.policy.reviveGateMode === 'daily_quota';
      const res = this.session.commitDirectPlacement(
        placement,
        performance.now(),
        useDailyQuota
      );
      if (res.applied && res.transition) {
        this.presentTransitionOutput(res.transition);
      } else if (res.restoreDeadEnd) {
        this.renderer.triggerTransientPill('当前方案暂不可用，请重试或重玩');
        this.openDeadEndDialog();
      }
      return;
    }
    this.openRewardedAd(placement);
  }

  private openRewardedAd(placement: AdPlacement): void {
    if (this.adTimerId !== null) {
      window.clearInterval(this.adTimerId);
      this.adTimerId = null;
    }

    const token = this.session.beginSimulatedAd(placement, DEFAULT_AD_DURATION_MS);
    const fillEl = document.getElementById('ad-progress-fill')!;
    const timerEl = document.getElementById('ad-countdown-pill')!;
    const claimBtn = document.getElementById('btn-ad-claim') as HTMLButtonElement;

    fillEl.style.inlineSize = '0%';
    timerEl.textContent = '3.0s';
    claimBtn.disabled = true;
    claimBtn.textContent = '3s 后领奖';

    let lastTick = performance.now();
    this.adTimerId = window.setInterval(() => {
      if (this.session.getSessionId() !== token.sessionId) {
        if (this.adTimerId !== null) {
          window.clearInterval(this.adTimerId);
          this.adTimerId = null;
        }
        return;
      }
      const now = performance.now();
      const snap = this.session.adGate.tick(now - lastTick);
      lastTick = now;

      const pct = Math.min(100, (snap.elapsedMs / snap.durationMs) * 100);
      fillEl.style.inlineSize = `${pct.toFixed(1)}%`;
      const remSec = Math.max(0, (snap.durationMs - snap.elapsedMs) / 1000);
      timerEl.textContent = remSec > 0 ? `${remSec.toFixed(1)}s` : '0.0s';

      if (this.session.adGate.canComplete()) {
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
    const aborted = this.session.abortSimulatedAd();
    if (this.adDialog.open) {
      this.adDialog.close();
    }
    if (aborted.shouldRestoreDeadEnd) {
      this.openDeadEndDialog();
    }
  }

  private handleAdCompleteClaim(): void {
    if (this.adTimerId !== null) {
      window.clearInterval(this.adTimerId);
      this.adTimerId = null;
    }
    if (this.adDialog.open) {
      this.adDialog.close();
    }
    const res = this.session.commitSimulatedAdClaim(performance.now());
    if (res.applied && res.transition) {
      this.presentTransitionOutput(res.transition);
    } else if (res.restoreDeadEnd) {
      this.renderer.triggerTransientPill('当前方案暂不可用，请重试或重玩');
      this.openDeadEndDialog();
    }
  }

  private prepareVictoryDialog(snapshot: VictorySnapshot): void {
    const unlockToast = document.getElementById('victory-unlock-toast') as HTMLButtonElement;
    if (snapshot.newlyUnlockedSkin) {
      const skin = snapshot.newlyUnlockedSkin;
      unlockToast.hidden = false;
      unlockToast.disabled = false;
      unlockToast.innerHTML = `${SVG_ICONS.sparkleBox}<span>解锁新箱：${skin.name}</span><span class="unlock-action-pill">立即换用</span>`;
      unlockToast.onclick = () => {
        this.sound.unlock();
        this.sound.playBoxSealAsmr(skin.id);
        if (this.session.selectContainerSkin(skin.id)) {
          this.renderer.setContainerSkin(skin.id);
          this.updateContainerBadgeUi();
          unlockToast.disabled = true;
          unlockToast.innerHTML = `${SVG_ICONS.checkSmall}<span>已装备：${skin.name}</span>`;
        }
      };
    } else {
      unlockToast.hidden = true;
      unlockToast.onclick = null;
    }

    let posterDataUrl = '';
    try {
      posterDataUrl = renderCatExpressReceiptDataUrl(snapshot.receipt);
    } catch {
      posterDataUrl = '';
    }
    this.currentReceiptDataUrl = posterDataUrl;
    this.currentReceiptFilename = `猫快递面单-${snapshot.receipt.level.id}.png`;

    const imgEl = document.getElementById('receipt-poster-img') as HTMLImageElement;
    imgEl.classList.remove('receipt-printing');
    if (posterDataUrl) {
      imgEl.src = posterDataUrl;
    }

    const dlBtn = document.getElementById('btn-download-receipt') as HTMLAnchorElement;
    dlBtn.href = posterDataUrl || '#';
    dlBtn.download = this.currentReceiptFilename;

    const nextBtn = document.getElementById('btn-next-level') as HTMLButtonElement;
    nextBtn.textContent = snapshot.nextButtonLabel;
  }

  private presentVictoryDialog(): void {
    if (this.victoryDialog.open || this.session.getState().status !== 'won') return;
    const imgEl = document.getElementById('receipt-poster-img') as HTMLImageElement;
    this.victoryDialog.showModal();
    imgEl.classList.remove('receipt-printing');
    void imgEl.offsetWidth;
    imgEl.classList.add('receipt-printing');
    this.sound.playReceiptPrint();
  }

  private openContainersDialog(): void {
    this.session.markUnlockedSkinsSeen();
    this.updateContainerBadgeUi();

    const completedCount = this.session.getCompletedMainCount();
    const selected = this.session.getSelectedContainer();
    const listEl = document.getElementById('containers-list')!;
    listEl.innerHTML = '';

    for (const skin of CONTAINER_SKINS) {
      const unlocked = isContainerUnlocked(skin.id, completedCount);
      const isActive = selected === skin.id;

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
          <span class="skin-item-meta">
            <span class="skin-item-title">${skin.name}</span>
            <span class="skin-item-tagline">${skin.tagline}</span>
          </span>
        </span>
        ${badgeHtml}
      `;

      if (unlocked) {
        btn.addEventListener('click', () => {
          this.sound.unlock();
          this.sound.playBoxSealAsmr(skin.id);
          this.session.selectContainerSkin(skin.id);
          this.renderer.setContainerSkin(skin.id);
          this.updateContainerBadgeUi();
          this.containersDialog.close();
        });
      }

      listEl.appendChild(btn);
    }

    this.containersDialog.showModal();
  }

  private openLevelsDialog(): void {
    const todaySeed = formatLocalDateSeed();
    const currentLevel = this.session.getLevel();
    const completedIds = this.session.getSave().completedLevelIds;

    document.getElementById('daily-card-title')!.textContent = `今日残局 · ${todaySeed.slice(5)}`;
    const currentNameEl = document.getElementById('levels-current-name');
    if (currentNameEl) {
      currentNameEl.textContent = this.session.isDaily()
        ? `当前：${currentLevel.title}`
        : `当前：Lv.${currentLevel.levelNumber} ${currentLevel.title}`;
    }

    const gridEl = document.getElementById('levels-grid')!;
    gridEl.innerHTML = '';

    for (const lv of MAIN_LEVELS) {
      const isCurrent =
        !this.session.isDaily() && currentLevel.levelNumber === lv.levelNumber;
      const isDone = completedIds.includes(lv.id);
      const isCrux = lv.tier === 'crux';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `level-cell-btn${isCurrent ? ' current' : ''}${
        isDone ? ' completed' : ''
      }${isCrux ? ' crux' : ''}`;
      btn.dataset.levelNum = String(lv.levelNumber);
      btn.title = `${lv.title} · ${lv.subtitle}`;
      btn.innerHTML = `
        ${isCrux ? '<span class="level-crux-tag">急</span>' : ''}
        <span>${lv.levelNumber}</span>
        ${isDone ? `<span class="level-done-mark">${SVG_ICONS.checkSmall}</span>` : ''}
      `;
      btn.addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playUiTick();
        this.levelsDialog.close();
        this.loadMainLevel(lv.levelNumber);
      });
      gridEl.appendChild(btn);
    }

    this.levelsDialog.showModal();
  }

  private openTelemetryDialog(): void {
    const summary = this.session.getStationArchiveSummary();

    document.getElementById('station-rank-icon')!.innerHTML = SVG_ICONS.rankMedal;
    document.getElementById('station-rank-title')!.textContent = summary.rank.title;
    document.getElementById('station-rank-next')!.textContent = summary.rank.nextHint;

    document.getElementById('stat-cleared-count')!.textContent =
      `${summary.completedMainCount}/20`;
    document.getElementById('stat-total-moves')!.textContent = String(summary.totalMoves);
    document.getElementById('stat-total-revives')!.textContent = String(
      summary.totalRevives
    );

    const details = document.getElementById('telemetry-details') as HTMLDetailsElement | null;
    if (details && this.host.policy.showTelemetryDiagnostics) {
      const pre = document.getElementById('telemetry-json-preview');
      if (pre) {
        pre.textContent = summary.telemetryJson;
      }
      details.open = false;
    }

    this.telemetryDialog.showModal();
  }

  private closeAllDialogs(): void {
    if (this.adTimerId !== null) {
      window.clearInterval(this.adTimerId);
      this.adTimerId = null;
    }
    if (this.session.adGate.getSnapshot().status === 'playing') {
      this.session.abortSimulatedAd();
    }
    if (this.deadEndPopupTimerId !== null) {
      window.clearTimeout(this.deadEndPopupTimerId);
      this.deadEndPopupTimerId = null;
    }
    if (this.victoryPopupTimerId !== null) {
      window.clearTimeout(this.victoryPopupTimerId);
      this.victoryPopupTimerId = null;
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
}

window.addEventListener('DOMContentLoaded', () => {
  new CatBoxJamH5App();
});
