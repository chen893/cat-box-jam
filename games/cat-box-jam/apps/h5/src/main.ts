import {
  CONTAINER_SKINS,
  DEFAULT_AD_DURATION_MS,
  formatLocalDateSeed,
  getLoungeCatSpec,
  isContainerUnlocked,
  isLoungeCatUnlocked,
  LOUNGE_CATS,
  MAIN_LEVELS,
  type AdPlacement,
  type ContainerSkinId,
  type LoungeCatId,
  type ReviveOptionType,
} from '@cat-box-jam/core';
import {
  BoardRenderer,
  CatLoungeRenderer,
  drawLoungeCatAvatar,
  PetCatRenderer,
  renderCatExpressReceiptDataUrl,
  type BoardCanvasHost,
} from '@cat-box-jam/render';
import {
  GameSessionController,
  type SessionReceiptModel,
  type SessionTransitionOutput,
  type VictorySnapshot,
} from '@cat-box-jam/session';
import { MediaAudioPlayer } from './audio/media-audio.ts';
import { SoundEngine } from './audio/sound-engine.ts';
import { PetArtLoader } from './assets/pet-art-loader.ts';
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
  private readonly mediaAudio = new MediaAudioPlayer();
  private readonly petArtLoader = new PetArtLoader();
  private readonly renderer: BoardRenderer;
  private readonly loungeRenderer: CatLoungeRenderer;
  private readonly petRenderer: PetCatRenderer;
  private selectedLoungeCatId: LoungeCatId = 'orange_tabby';
  private homeHubOpen = false;
  private petRoomOpen = false;
  private packDuckTimerId: number | null = null;
  private lastReceiptModel: SessionReceiptModel | null = null;
  private readonly catAvatarCache = new Map<LoungeCatId, string>();

  private adTimerId: number | null = null;
  private deadEndPopupTimerId: number | null = null;
  private victoryPopupTimerId: number | null = null;
  private armedAction: { kind: 'restart'; timerId: number } | null = null;
  private currentReceiptDataUrl = '';
  private currentReceiptFilename = 'cat-express-receipt.png';

  private readonly hudBar = document.querySelector('.hud-bar') as HTMLElement;
  private readonly puzzleStageWrap = document.getElementById('puzzle-stage-wrap')!;
  private readonly homeHubView = document.getElementById('home-hub-view')!;
  private readonly petRoomView = document.getElementById('pet-room-view')!;
  private readonly canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  private readonly loungeCanvas = document.getElementById(
    'lounge-canvas'
  ) as HTMLCanvasElement;
  private readonly petCanvas = document.getElementById('pet-canvas') as HTMLCanvasElement;
  private readonly hudModeBadge = document.getElementById('hud-mode-badge')!;
  private readonly hudLevelTitle = document.getElementById('hud-level-title')!;
  private readonly hudSkinDot = document.getElementById('hud-skin-dot')!;
  private readonly hudLoungeDot = document.getElementById('hud-lounge-dot')!;
  private readonly hubCatsDot = document.getElementById('hub-cats-dot')!;
  private readonly soundIcon = document.getElementById('sound-icon')!;
  private readonly hubSoundIcon = document.getElementById('hub-sound-icon')!;
  private readonly petSoundIcon = document.getElementById('pet-sound-icon')!;
  private readonly hudConfirmToast = document.getElementById('hud-confirm-toast')!;
  private readonly btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;
  private readonly btnHubPlay = document.getElementById(
    'btn-hub-play'
  ) as HTMLButtonElement;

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
    this.loungeRenderer = new CatLoungeRenderer(
      this.loungeCanvas,
      this.createCanvasHostFor(this.loungeCanvas),
      {
        onNuzzleMeow: (cat, chonk) => {
          if (!this.mediaAudio.playPetTrill(cat.id)) {
            this.mediaAudio.playHappyMeow(chonk, cat.id);
          }
        },
      }
    );
    this.petRenderer = new PetCatRenderer(
      this.petCanvas,
      this.createCanvasHostFor(this.petCanvas),
      {
        onFurBrush: (speed01, zone) => {
          if (!this.mediaAudio.playPetFurBrush(speed01, zone)) {
            this.sound.playFurBrush(speed01);
          }
        },
        onPurrIntensity: (intensity01, catId) => {
          this.mediaAudio.setPetPurrIntensity(intensity01, catId);
        },
        onBlissStep: (stepIdx, catId) => {
          if (stepIdx === 2) {
            if (!this.mediaAudio.playPetTrill(catId)) {
              this.sound.playBlissStep(stepIdx);
            }
          } else {
            this.sound.playBlissStep(stepIdx);
          }
        },
        onClimaxMeow: (cat) => {
          this.session.recordCatPetCompletion(cat.id);
          this.mediaAudio.playHappyMeow('normal', cat.id);
          this.safeVibrate(14);
        },
        onNuzzle: (cat) => {
          this.mediaAudio.playPetNuzzle(cat.id);
        },
      }
    );
    void this.bootstrap();
  }

  private createCanvasHostFor(targetCanvas: HTMLCanvasElement): BoardCanvasHost {
    return {
      getLogicalSize: () => {
        const rect = targetCanvas.getBoundingClientRect();
        return {
          width: rect.width > 10 ? rect.width : 340,
          height: rect.height > 10 ? rect.height : 320,
        };
      },
      getDevicePixelRatio: () =>
        typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1,
      clientToCanvasLogical: (clientX, clientY) => {
        const rect = targetCanvas.getBoundingClientRect();
        return {
          x: clientX - rect.left,
          y: clientY - rect.top,
        };
      },
      createOffscreenCanvas: (w, h) => {
        if (typeof document === 'undefined') return null;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        return c;
      },
      now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
      requestAnimationFrame: (cb) => window.requestAnimationFrame(cb),
      cancelAnimationFrame: (id) => window.cancelAnimationFrame(id),
      isHidden: () => typeof document !== 'undefined' && document.hidden,
      onVisibilityChange: (cb) => {
        document.addEventListener('visibilitychange', cb);
        return () => document.removeEventListener('visibilitychange', cb);
      },
    };
  }

  private unlockAllAudio(): void {
    this.sound.unlock();
    this.mediaAudio.unlock();
  }

  private async bootstrap(): Promise<void> {
    await this.host.applySafeAreaInsets();
    await this.session.init();

    this.sound.setMuted(this.session.isMuted());
    this.mediaAudio.setMasterMuted(this.session.isMuted());
    this.mediaAudio.setBgmMuted(this.session.isBgmMuted());
    this.renderer.setContainerSkin(this.session.getSelectedContainer());

    this.selectedLoungeCatId = this.session.getFeaturedCatId();
    this.loungeRenderer.setCat(this.selectedLoungeCatId);
    this.loungeRenderer.setContainerSkin(this.session.getSelectedContainer());
    this.petRenderer.setCat(this.selectedLoungeCatId);

    const petBackIcon = document.getElementById('pet-back-icon');
    if (petBackIcon) {
      petBackIcon.innerHTML = SVG_ICONS.backArrow;
    }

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

    // 隐形双态路由：新客（0 通关）零门槛直入 Lv.1；老客复访落无框极简绘本主页
    if (this.session.shouldStartAtHomeHub()) {
      this.openHomeHub();
    }

    if (__APP_TARGET__ === 'web' && this.host.policy.exposeDiagnosticBridge) {
      (window as unknown as Record<string, unknown>).__CAT_BOX_APP__ = {
        getState: () => this.session.getStateClone(),
        getLevel: () => this.session.getLevelClone(),
        getContainerSkin: () => this.session.getSelectedContainer(),
        getCompletedLevelIds: () => [...this.session.getSave().completedLevelIds],
        getTutorialTarget: () => this.renderer.getTutorialTarget(),
        getLayout: () => this.renderer.getLayout(),
        getWinningMoveCatIds: () => this.session.getWinningMoveCatIds(),
        openHomeHub: (catId?: LoungeCatId) => this.openHomeHub(catId),
        closeHomeHub: () => this.closeHomeHub(),
        isHomeHubOpen: () => this.homeHubOpen,
        openPetRoom: () => this.openPetRoom(),
        closePetRoom: () => this.closePetRoom(),
        isPetRoomOpen: () => this.petRoomOpen,
        getLoungeSnapshot: () => this.loungeRenderer.getStateSnapshot(),
        getPetSnapshot: () => this.petRenderer.getStateSnapshot(),
        getPetStrokeZoneClient: () => {
          const rect = this.petCanvas.getBoundingClientRect();
          const zone = this.petRenderer.getStrokeZoneLogical();
          return {
            headX: rect.left + zone.headX,
            spineY: rect.top + zone.spineY,
            rumpX: rect.left + zone.rumpX,
            centerY: rect.top + zone.centerY,
          };
        },
        triggerQuickPetBurst: () => {
          this.loungeRenderer.triggerQuickPetBurst();
          this.loungeRenderer.renderFrame(0.05);
        },
        selectLoungeCat: (catId: LoungeCatId) => this.selectLoungeCat(catId),
        getLastReceiptModel: () => this.lastReceiptModel,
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

  private armOrExecute(kind: 'restart', execute: () => void): void {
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
    this.btnRestart.classList.add('armed');
    this.hudConfirmToast.textContent = '再点一次重开本关';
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
    this.closeHomeHub();
    this.session.loadMainLevel(levelNumber);
    this.syncStageAfterSessionReset();
  }

  private loadDailyEndgame(dateSeed = formatLocalDateSeed()): void {
    this.closeHomeHub();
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
    const iconHtml = this.sound.isMuted() ? SVG_ICONS.soundOff : SVG_ICONS.soundOn;
    this.soundIcon.innerHTML = iconHtml;
    this.hubSoundIcon.innerHTML = iconHtml;
    this.petSoundIcon.innerHTML = iconHtml;
  }

  private updateContainerBadgeUi(): void {
    const unseenSkins = this.session.hasUnseenUnlockedSkins();
    const unseenCats = this.session.hasUnseenUnlockedCats();
    this.hudSkinDot.hidden = !unseenSkins;
    this.hubCatsDot.hidden = !unseenCats;
    this.hudLoungeDot.hidden = !(unseenSkins || unseenCats);
  }

  private clearPackDuckTimer(): void {
    if (this.packDuckTimerId !== null) {
      window.clearTimeout(this.packDuckTimerId);
      this.packDuckTimerId = null;
    }
    this.loungeRenderer.resetPackDuck();
  }

  private playContainerSealAudio(skin: ContainerSkinId = this.session.getSelectedContainer()): void {
    if (!this.mediaAudio.playBoxSeal(skin)) {
      this.sound.playBoxSealAsmr(skin);
    }
  }

  private triggerHomePackAndPlay(): void {
    // 演出期间再次点击立刻跳过直入棋盘
    if (this.packDuckTimerId !== null) {
      this.clearPackDuckTimer();
      this.closeHomeHub();
      return;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      this.closeHomeHub();
      return;
    }

    this.playContainerSealAudio(this.session.getSelectedContainer());
    this.loungeRenderer.triggerPackDuck();
    this.packDuckTimerId = window.setTimeout(() => {
      this.packDuckTimerId = null;
      this.loungeRenderer.resetPackDuck();
      this.closeHomeHub();
    }, 230);
  }

  private openHomeHub(focusCatId?: LoungeCatId): void {
    this.clearArmedAction();
    this.clearPackDuckTimer();
    this.closeAllDialogs();

    if (this.petRoomOpen) {
      this.petRoomOpen = false;
      this.petRenderer.stop();
      this.petRoomView.hidden = true;
    }
    this.mediaAudio.setPetRoomAmbience(false);

    this.homeHubOpen = true;
    this.hudBar.hidden = true;
    this.puzzleStageWrap.hidden = true;
    this.homeHubView.hidden = false;

    const completedCount = this.session.getCompletedMainCount();
    const dailyCount = this.session.getCompletedDailyCount();
    if (focusCatId && isLoungeCatUnlocked(focusCatId, completedCount, dailyCount)) {
      this.selectedLoungeCatId = focusCatId;
    } else {
      this.selectedLoungeCatId = this.session.getFeaturedCatId();
    }

    this.updateContainerBadgeUi();
    this.loungeRenderer.setCat(this.selectedLoungeCatId);
    this.loungeRenderer.setContainerSkin(this.session.getSelectedContainer());
    this.syncHomeHubUi();

    this.loungeRenderer.resize();
    this.loungeRenderer.start();
    // 进入主页时静默预热撸猫室厚涂 WebP 素材，点击「撸猫」即刻零闪烁入画
    this.petArtLoader.ensureLoading((assets) => {
      this.petRenderer.setAssets(assets);
    });
  }

  private closeHomeHub(): void {
    this.clearPackDuckTimer();
    if (this.petRoomOpen) {
      this.petRoomOpen = false;
      this.petRenderer.stop();
      this.petRoomView.hidden = true;
    }
    if (!this.homeHubOpen) return;
    this.homeHubOpen = false;
    this.loungeRenderer.stop();
    this.homeHubView.hidden = true;
    this.hudBar.hidden = false;
    this.puzzleStageWrap.hidden = false;
    this.renderer.resize();
  }

  private openPetRoom(): void {
    this.clearPackDuckTimer();
    this.closeAllDialogs();
    this.session.markUnlockedCatsSeen();
    this.updateContainerBadgeUi();

    if (this.homeHubOpen) {
      this.loungeRenderer.stop();
      this.homeHubView.hidden = true;
    }
    this.hudBar.hidden = true;
    this.puzzleStageWrap.hidden = true;
    this.petRoomOpen = true;
    this.petRoomView.hidden = false;
    this.mediaAudio.setPetRoomAmbience(true);

    this.selectedLoungeCatId = this.session.getFeaturedCatId();
    this.petRenderer.setCat(this.selectedLoungeCatId);
    this.petArtLoader.ensureLoading((assets) => {
      this.petRenderer.setAssets(assets);
    });
    this.syncPetRoomUi();

    this.petRenderer.resize();
    this.petRenderer.start();
  }

  private closePetRoom(): void {
    if (!this.petRoomOpen) return;
    this.petRoomOpen = false;
    this.mediaAudio.setPetRoomAmbience(false);
    this.petRenderer.stop();
    this.petRoomView.hidden = true;
    this.openHomeHub(this.selectedLoungeCatId);
  }

  private selectLoungeCat(catId: LoungeCatId): void {
    if (
      !isLoungeCatUnlocked(
        catId,
        this.session.getCompletedMainCount(),
        this.session.getCompletedDailyCount()
      )
    ) {
      return;
    }
    this.selectedLoungeCatId = catId;
    this.session.setFeaturedCat(catId);
    this.loungeRenderer.setCat(catId);
    this.petRenderer.setCat(catId);
    this.syncHomeHubUi();
    if (this.petRoomOpen) {
      this.syncPetRoomUi();
    }
  }

  private syncPetRoomUi(): void {
    const activeCat = getLoungeCatSpec(this.selectedLoungeCatId);
    const nameEl = document.getElementById('pet-room-name');
    const tagEl = document.getElementById('pet-room-tagline');
    if (nameEl) nameEl.textContent = activeCat.name;
    if (tagEl) tagEl.textContent = activeCat.tagline;

    const completedCount = this.session.getCompletedMainCount();
    const dailyCount = this.session.getCompletedDailyCount();
    const railEl = document.getElementById('pet-cat-rail');
    if (!railEl) return;

    railEl.innerHTML = '';
    for (const cat of LOUNGE_CATS) {
      const unlocked = isLoungeCatUnlocked(cat.id, completedCount, dailyCount);
      const isActive = cat.id === this.selectedLoungeCatId;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pet-rail-item${isActive ? ' active' : ''}${unlocked ? '' : ' locked'}`;
      btn.dataset.loungeCatId = cat.id;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(isActive));

      const subLabel = unlocked
        ? cat.name
        : cat.unlockWithDaily
          ? `通${cat.unlockCompletedLevels}关/残局`
          : `通${cat.unlockCompletedLevels}关`;

      btn.innerHTML = `
        <img class="pet-rail-avatar" src="${this.getCatAvatarDataUrl(cat.id)}" alt="${cat.name}" width="52" height="52" />
        <span class="pet-rail-label">${subLabel}</span>
      `;

      btn.addEventListener('click', () => {
        this.unlockAllAudio();
        this.sound.playUiTick();
        if (unlocked) {
          this.selectLoungeCat(cat.id);
          if (!this.mediaAudio.playPetTrill(cat.id)) {
            this.mediaAudio.playHappyMeow('normal', cat.id);
          }
        } else if (tagEl) {
          tagEl.textContent = cat.unlockWithDaily
            ? `通关 Lv.${cat.unlockCompletedLevels} 或完成每日残局即可解锁「${cat.name}」`
            : `再通 ${Math.max(1, cat.unlockCompletedLevels - completedCount)} 关即可解锁「${cat.name}」`;
        }
      });

      railEl.appendChild(btn);
    }
  }

  private syncHomeHubUi(): void {
    const summary = this.session.getStationArchiveSummary();
    const completedCount = summary.completedMainCount;

    const rankPill = document.getElementById('hub-rank-pill');
    if (rankPill) {
      rankPill.textContent = summary.rank.title;
    }
    const progressEl = document.getElementById('hub-archive-progress');
    if (progressEl) {
      progressEl.textContent = `${completedCount}/${MAIN_LEVELS.length}`;
    }

    const lv = this.session.getLevel();
    const playLabel = document.getElementById('hub-play-label');
    if (playLabel) {
      playLabel.textContent = this.session.isDaily()
        ? '继续今日残局'
        : `继续打包 Lv.${lv.levelNumber}`;
    }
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

    for (const auxDlg of [
      this.containersDialog,
      this.levelsDialog,
      this.telemetryDialog,
    ]) {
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
      if (this.homeHubOpen && !this.petRoomOpen) {
        this.loungeRenderer.resize();
      }
      if (this.petRoomOpen) {
        this.petRenderer.resize();
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.unlockAllAudio();
      this.clearArmedAction();
      const st = this.session.getState();
      if (st.status !== 'playing') return;

      if (this.renderer.hitTestSixthSlotUnlock(e.clientX, e.clientY)) {
        this.sound.playUiTick();
        this.handlePreUnlockSixthSlotAction();
        return;
      }
      if (this.renderer.hitTestSixthSlotBounds(e.clientX, e.clientY)) {
        if (!this.mediaAudio.playSleepingRub()) {
          this.sound.playSleepingPurr();
        }
        this.renderer.triggerSixthSlotLockedHint();
        return;
      }

      const cell = this.renderer.hitTestGridCell(e.clientX, e.clientY);
      if (!cell) return;

      const hitTunnel = st.tunnels.find(
        (t) => t.pos.x === cell.x && t.pos.y === cell.y
      );
      if (hitTunnel) {
        if (!this.mediaAudio.playSleepingRub()) {
          this.sound.playSleepingPurr();
        }
        this.renderer.triggerTunnelTapFx(hitTunnel.id, hitTunnel.queue.length);
        return;
      }

      const out = this.session.tapGridCell(cell.x, cell.y, performance.now());
      this.presentTransitionOutput(out);
    });

    document.getElementById('btn-open-lounge')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.openHomeHub();
    });

    // 主页探头小猫轻点互动与独立「撸猫」页触控绑定
    this.loungeCanvas.addEventListener('pointerdown', (e) => {
      this.unlockAllAudio();
      this.loungeRenderer.handlePointerDown(e.clientX, e.clientY);
    });

    this.petCanvas.addEventListener('pointerdown', (e) => {
      this.unlockAllAudio();
      try {
        this.petCanvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic pointer events
      }
      this.petRenderer.handlePointerDown(e.clientX, e.clientY);
    });
    this.petCanvas.addEventListener('pointermove', (e) => {
      this.petRenderer.handlePointerMove(e.clientX, e.clientY);
    });
    this.petCanvas.addEventListener('pointerup', () => {
      this.petRenderer.handlePointerUp();
    });
    this.petCanvas.addEventListener('pointercancel', () => {
      this.petRenderer.handlePointerCancel();
    });

    const toggleMasterSound = (): void => {
      this.unlockAllAudio();
      this.clearArmedAction();
      const muted = this.sound.toggleMuted();
      this.mediaAudio.setMasterMuted(muted);
      this.session.setMuted(muted);
      if (!muted) {
        this.sound.playUiTick();
      }
      this.updateSoundUi();
    };

    document.getElementById('btn-hub-archive')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.openTelemetryDialog();
    });

    document.getElementById('btn-hub-sound')!.addEventListener('click', toggleMasterSound);
    document.getElementById('btn-pet-sound')!.addEventListener('click', toggleMasterSound);

    document.getElementById('btn-hub-containers')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.openContainersDialog();
    });

    document.getElementById('btn-hub-cats')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.openPetRoom();
    });

    document.getElementById('btn-pet-back')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.closePetRoom();
    });

    this.btnHubPlay.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.triggerHomePackAndPlay();
    });

    document.getElementById('btn-hub-levels')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.openLevelsDialog();
    });

    document.getElementById('btn-hub-daily')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.closeHomeHub();
      this.loadDailyEndgame();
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

    document.getElementById('btn-toggle-sound')!.addEventListener('click', toggleMasterSound);

    document.getElementById('btn-launch-daily')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUiTick();
      this.levelsDialog.close();
      this.loadDailyEndgame();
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
          if (!this.mediaAudio.playBlockedBump()) {
            this.sound.playBlockedHiss();
          }
          break;
        case 'cat_sleeping_tapped':
          if (!this.mediaAudio.playSleepingRub()) {
            this.sound.playSleepingPurr();
          }
          break;
        case 'cat_woke_up':
        case 'paper_bag_revealed':
          if (!this.mediaAudio.playCatPerkUp()) {
            this.sound.playCatPerkUp();
          }
          break;
        case 'cat_slid_out':
          if (!this.mediaAudio.playCatHop(ev.color)) {
            this.sound.playCatLaunch(ev.color);
          }
          break;
        case 'box_sealed':
          this.playContainerSealAudio(this.session.getSelectedContainer());
          break;
        case 'warning_triggered':
          this.sound.playWarningPulse();
          break;
        case 'game_lost':
          this.sound.playDeadEndSigh();
          break;
        case 'game_won':
          this.renderer.triggerVictoryConfetti();
          if (!this.mediaAudio.playVictoryChime()) {
            this.sound.playVictoryFanfare();
          }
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

    const blamePawEl = document.getElementById('deadend-blame-paw');
    if (blamePawEl) {
      blamePawEl.innerHTML = SVG_ICONS.pawSmall;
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
    this.lastReceiptModel = snapshot.receipt;

    // 显性驿站职级进度条
    const rankStrip = document.getElementById('victory-rank-strip');
    const rankTitle = document.getElementById('victory-rank-title');
    const rankNext = document.getElementById('victory-rank-next');
    if (rankTitle) {
      rankTitle.textContent = snapshot.rankPromoted
        ? `晋升！${snapshot.rankInfo.title}`
        : snapshot.rankInfo.title;
    }
    if (rankNext) {
      rankNext.textContent = snapshot.rankInfo.nextHint;
    }
    if (rankStrip) {
      rankStrip.classList.toggle('promoted', snapshot.rankPromoted);
    }

    const unlockToast = document.getElementById('victory-unlock-toast') as HTMLButtonElement;
    if (snapshot.newlyUnlockedSkin) {
      const skin = snapshot.newlyUnlockedSkin;
      unlockToast.hidden = false;
      unlockToast.disabled = false;
      unlockToast.innerHTML = `${SVG_ICONS.sparkleBox}<span>解锁新箱：${skin.name}</span><span class="unlock-action-pill">立即换用</span>`;
      unlockToast.onclick = () => {
        this.unlockAllAudio();
        this.playContainerSealAudio(skin.id);
        if (this.session.selectContainerSkin(skin.id)) {
          this.renderer.setContainerSkin(skin.id);
          this.loungeRenderer.setContainerSkin(skin.id);
          this.updateContainerBadgeUi();
          unlockToast.disabled = true;
          unlockToast.innerHTML = `${SVG_ICONS.checkSmall}<span>已装备：${skin.name}</span>`;
        }
      };
    } else if (snapshot.newlyUnlockedCat) {
      const cat = snapshot.newlyUnlockedCat;
      unlockToast.hidden = false;
      unlockToast.disabled = false;
      unlockToast.innerHTML = `${SVG_ICONS.pawSmall}<span>新猫猫印章：${cat.name}</span><span class="unlock-action-pill">换上</span>`;
      unlockToast.onclick = () => {
        this.unlockAllAudio();
        this.sound.playUiTick();
        if (this.session.setFeaturedCat(cat.id)) {
          this.selectedLoungeCatId = cat.id;
          this.loungeRenderer.setCat(cat.id);
          this.session.markUnlockedCatsSeen();
          this.updateContainerBadgeUi();
          unlockToast.disabled = true;
          unlockToast.innerHTML = `${SVG_ICONS.checkSmall}<span>已设为印章：${cat.name}</span>`;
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
    if (!this.mediaAudio.playReceiptPrint()) {
      this.sound.playReceiptPrint();
    }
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
          this.unlockAllAudio();
          this.playContainerSealAudio(skin.id);
          this.session.selectContainerSkin(skin.id);
          this.renderer.setContainerSkin(skin.id);
          this.loungeRenderer.setContainerSkin(skin.id);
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

  private getCatAvatarDataUrl(catId: LoungeCatId): string {
    const cached = this.catAvatarCache.get(catId);
    if (cached) return cached;
    const off = document.createElement('canvas');
    off.width = 128;
    off.height = 128;
    const ctx = off.getContext('2d');
    if (!ctx) return '';
    drawLoungeCatAvatar(ctx, catId, 64, 64, 58);
    const url = off.toDataURL('image/png');
    this.catAvatarCache.set(catId, url);
    return url;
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
