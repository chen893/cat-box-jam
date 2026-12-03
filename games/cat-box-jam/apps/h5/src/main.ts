import {
  BREED_META,
  buildChallengeShareCopy,
  CONTAINER_SKINS,
  formatLocalDateSeed,
  getLevelChapter,
  getLoungeCatSpec,
  isContainerUnlocked,
  isLoungeCatUnlocked,
  LEVEL_CHAPTERS,
  LOUNGE_CATS,
  MAIN_LEVELS,
  normalizeLoungeCatId,
  parseChallengeToken,
  type ContainerSkinId,
  type LoungeCatId,
  type PropAccessBadge,
} from '@cat-box-jam/core';
import {
  BoardRenderer,
  CAT_CARD_HEIGHT,
  CAT_CARD_WIDTH,
  CatLoungeRenderer,
  drawCatPolaroidCard,
  drawLoungeCatAvatar,
  PetCatRenderer,
  renderCatExpressReceiptDataUrl,
  resolveStampBadge,
  type BoardCanvasHost,
} from '@cat-box-jam/render';
import {
  GAME_COPY,
  GameSessionController,
  type SessionReceiptModel,
  type SessionTransitionOutput,
  type VictorySnapshot,
} from '@cat-box-jam/session';
import { MediaAudioPlayer } from './audio/media-audio.ts';
import { SoundEngine } from './audio/sound-engine.ts';
import { PetArtLoader } from './assets/pet-art-loader.ts';
import wxMiniProgramCodeUrl from 'virtual:wx-mp-code';
import type { H5PlatformHost } from './platform/host.ts';
import { createWebPlatformHost } from './platform/web-host.ts';
import { createXhsPlatformHost } from './platform/xhs-host.ts';
import { getContainerSkinSvg, SVG_ICONS } from './ui/icons.ts';

declare const __APP_TARGET__: 'web' | 'xhs';
declare const __ENABLE_E2E_BRIDGE__: boolean;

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
  private guestPreviewCatId: LoungeCatId | null = null;
  private selectedChapterId = 1;
  private homeHubOpen = false;
  private petRoomOpen = false;
  private packDuckTimerId: number | null = null;
  private lastReceiptModel: SessionReceiptModel | null = null;
  private miniProgramCodeImg: HTMLImageElement | null = null;
  private readonly catAvatarCache = new Map<LoungeCatId, string>();

  private static readonly VICTORY_MODAL_DELAY_MS = 1300;

  private deadEndPopupTimerId: number | null = null;
  private victoryPopupTimerId: number | null = null;
  private petToastTimerId: number | null = null;
  private hubToastTimerId: number | null = null;
  private armedAction: { kind: 'restart'; timerId: number } | null = null;
  private armedSwitchTarget: { key: string; untilMs: number } | null = null;
  private deadEndRetryArmed = false;
  private currentReceiptDataUrl = '';
  private currentReceiptFilename = 'cat-express-receipt.png';
  private currentCatPosterDataUrl = '';
  private currentCatPosterFilename = 'cat-polaroid.png';

  private readonly hudBar = document.querySelector('.hud-bar') as HTMLElement;
  private readonly puzzleStageWrap = document.getElementById('puzzle-stage-wrap')!;
  private readonly propDock = document.getElementById('prop-dock')!;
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
  private readonly hubCheckInDot = document.getElementById('hub-checkin-dot')!;
  private readonly hudLoungeDot = document.getElementById('hud-lounge-dot')!;
  private readonly hubCatsDot = document.getElementById('hub-cats-dot')!;
  private readonly soundIcon = document.getElementById('sound-icon')!;
  private readonly hubSoundIcon = document.getElementById('hub-sound-icon')!;
  private readonly petSoundIcon = document.getElementById('pet-sound-icon')!;
  private readonly hudConfirmToast = document.getElementById('hud-confirm-toast')!;
  private readonly btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;
  private readonly btnPropUndo = document.getElementById('btn-prop-undo') as HTMLButtonElement;
  private readonly btnPropRewindBox = document.getElementById(
    'btn-prop-rewind-box'
  ) as HTMLButtonElement;
  private readonly btnPropHint = document.getElementById(
    'btn-replay-guide'
  ) as HTMLButtonElement;
  private readonly btnHubPlay = document.getElementById(
    'btn-hub-play'
  ) as HTMLButtonElement;
  private readonly btnPetTreat = document.getElementById(
    'btn-pet-treat'
  ) as HTMLButtonElement;
  private readonly btnPetShareCard = document.getElementById(
    'btn-pet-share-card'
  ) as HTMLButtonElement;
  private readonly btnPetAdoptPlay = document.getElementById(
    'btn-pet-adopt-play'
  ) as HTMLButtonElement;

  private readonly deadendDialog = document.getElementById(
    'deadend-dialog'
  ) as HTMLDialogElement;
  private readonly victoryDialog = document.getElementById(
    'victory-dialog'
  ) as HTMLDialogElement;
  private readonly receiptPreviewDialog = document.getElementById(
    'receipt-preview-dialog'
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
  private readonly catPosterDialog = document.getElementById(
    'cat-poster-dialog'
  ) as HTMLDialogElement;
  private readonly checkinDialog = document.getElementById(
    'checkin-dialog'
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
        onNuzzleMeow: (cat) => {
          if (!this.mediaAudio.playPetTrill(cat.id)) {
            this.mediaAudio.playHappyMeow(cat.id);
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
          this.mediaAudio.playHappyMeow(cat.id);
          this.safeVibrate(14);
          if (this.petRoomOpen && this.guestPreviewCatId === null) {
            const strokeRes = this.session.recordCatStrokeClimax(cat.id);
            this.syncPetRoomUi();
            if (strokeRes.triggeredMilestone) {
              this.showPetRoomToast(
                `${cat.name} 满心！里程碑赠鱼干 ×${strokeRes.triggeredMilestone.fishTreats}`,
                2600
              );
            } else if (strokeRes.justMaxedHeart) {
              this.showPetRoomToast(`「${cat.name}」顺毛满心！已获专属印章`, 2400);
            } else if (strokeRes.heartGranted) {
              this.showPetRoomToast(`「${cat.name}」顺毛超舒服！亲密爱心 +1`, 2400);
            } else if (strokeRes.recorded) {
              this.showPetRoomToast(
                `顺毛好感 ${strokeRes.heartStatus.strokeCount}/${strokeRes.heartStatus.strokesRequired} · 再撸升 1 颗心`,
                1900
              );
            }
          }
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

  private preloadMiniProgramCode(): void {
    if (
      this.host.policy.platform === 'xhs' ||
      !wxMiniProgramCodeUrl ||
      typeof Image === 'undefined'
    ) {
      return;
    }
    try {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          this.miniProgramCodeImg = img;
          if (this.lastReceiptModel) {
            this.refreshVictoryReceiptImage(this.lastReceiptModel);
          }
          if (this.catPosterDialog.open) {
            this.renderCatPosterImage();
          }
        }
      };
      img.src = wxMiniProgramCodeUrl;
    } catch {
      // 静默回退预留章
    }
  }

  private async bootstrap(): Promise<void> {
    this.preloadMiniProgramCode();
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
    const hubCheckInIcon = document.getElementById('hub-checkin-icon');
    if (hubCheckInIcon) {
      hubCheckInIcon.innerHTML = SVG_ICONS.calendarCheck;
    }
    const propUndoIcon = document.getElementById('prop-undo-icon');
    if (propUndoIcon) {
      propUndoIcon.innerHTML = SVG_ICONS.undoStep;
    }
    const propRewindIcon = document.getElementById('prop-rewind-icon');
    if (propRewindIcon) {
      propRewindIcon.innerHTML = SVG_ICONS.rewindBox;
    }
    const propHintIcon = document.getElementById('prop-hint-icon');
    if (propHintIcon) {
      propHintIcon.innerHTML = SVG_ICONS.hintBulb;
    }
    const hudStreakIcon = document.getElementById('hud-streak-icon');
    if (hudStreakIcon) {
      hudStreakIcon.innerHTML = SVG_ICONS.flameStreak;
    }
    const hudFishIcon = document.getElementById('hud-fish-icon');
    if (hudFishIcon) {
      hudFishIcon.innerHTML = SVG_ICONS.fishTreat;
    }
    const deadendStreakIcon = document.getElementById('deadend-streak-icon');
    if (deadendStreakIcon) {
      deadendStreakIcon.innerHTML = SVG_ICONS.flameStreak;
    }
    const archiveStampIcon = document.getElementById('archive-stamp-icon');
    if (archiveStampIcon) {
      archiveStampIcon.innerHTML = SVG_ICONS.stampSeal;
    }
    const petTreatIcon = document.getElementById('pet-treat-icon');
    if (petTreatIcon) {
      petTreatIcon.innerHTML = SVG_ICONS.fishTreatBig;
    }
    const petShareIcon = document.getElementById('pet-share-icon');
    if (petShareIcon) {
      petShareIcon.innerHTML = SVG_ICONS.polaroidCamera;
    }
    const deadendCatArt = document.getElementById('deadend-cat-art');
    if (deadendCatArt) {
      deadendCatArt.innerHTML = SVG_ICONS.peekingCatOops;
    }
    const victoryFishIcon = document.getElementById('victory-fish-icon');
    if (victoryFishIcon) {
      victoryFishIcon.innerHTML = SVG_ICONS.fishTreat;
    }
    const victoryReceiptIcon = document.getElementById('victory-receipt-icon');
    if (victoryReceiptIcon) {
      victoryReceiptIcon.innerHTML = SVG_ICONS.receiptShare;
    }
    const victoryChallengeBtn = document.getElementById('btn-victory-challenge');
    if (victoryChallengeBtn && this.host.policy.platform === 'xhs') {
      victoryChallengeBtn.hidden = true;
    }
    const copyCatLinkBtn = document.getElementById('btn-copy-cat-preview-link');
    if (copyCatLinkBtn && this.host.policy.platform === 'xhs') {
      copyCatLinkBtn.hidden = true;
    }
    if (this.host.policy.platform === 'xhs') {
      const deadendHelpBtn = document.getElementById('btn-deadend-help');
      const deadendSep = document.getElementById('deadend-quiet-sep');
      if (deadendHelpBtn) deadendHelpBtn.hidden = true;
      if (deadendSep) deadendSep.hidden = true;
    }

    this.bindEvents();
    this.updateSoundUi();
    this.updateContainerBadgeUi();
    this.syncStageAfterSessionReset();
    this.renderer.startLoop();

    // URL 深度直达：自动解析好友分享的 ?challenge=... 挑战卡或 ?cat=... 猫咪预览
    const inboundHandled = this.handleInboundShareQuery();

    // 隐形双态路由：新客（0 通关）零门槛直入 Lv.1；老客复访落无框极简绘本主页
    if (!inboundHandled) {
      if (this.session.getPendingTerminalModal()) {
        this.showPendingTerminalModalIfReady();
      } else if (this.session.shouldStartAtHomeHub()) {
        this.openHomeHub();
      }
    }

    if (
      __APP_TARGET__ === 'web' &&
      typeof __ENABLE_E2E_BRIDGE__ !== 'undefined' &&
      __ENABLE_E2E_BRIDGE__
    ) {
      (window as unknown as Record<string, unknown>).__CAT_BOX_APP__ = {
        getState: () => this.session.getStateClone(),
        getLevel: () => this.session.getLevelClone(),
        getContainerSkin: () => this.session.getSelectedContainer(),
        getCompletedLevelIds: () => [...this.session.getSave().completedLevelIds],
        getTutorialTarget: () => this.renderer.getTutorialTarget(),
        getLayout: () => this.renderer.getLayout(),
        getWinningMoves: () => this.session.getWinningMoves(),
        loadMainLevel: (levelNumber: number) => this.loadMainLevel(levelNumber),
        openHomeHub: (catId?: LoungeCatId) => this.openHomeHub(catId),
        closeHomeHub: () => this.closeHomeHub(),
        isHomeHubOpen: () => this.homeHubOpen,
        openPetRoom: () => this.openPetRoom(),
        closePetRoom: () => this.closePetRoom(),
        isPetRoomOpen: () => this.petRoomOpen,
        openCheckInDialog: () => this.openCheckInDialog(),
        getCheckInStatus: () => this.session.getCheckInStatus(),
        getWinStreak: () => this.session.getWinStreak(),
        getFishTreats: () => this.session.getFishTreats(),
        getCatHeartStatus: (catId: LoungeCatId) => this.session.getCatHeartStatus(catId),
        getSelectedStampCatId: () => this.session.getSelectedStampCatId(),
        openCandidateBoxForTest: (candidateIndex: number) => {
          const out = this.session.openCandidateBox(candidateIndex, performance.now());
          this.presentTransitionOutput(out);
        },
        undoToBeforeLastBoxForTest: () => {
          const out = this.session.undoToBeforeLastBox(performance.now());
          this.presentTransitionOutput(out);
        },
        getCandidateClientCenter: (candidateIndex: number): { x: number; y: number } | null => {
          const boxRect = this.renderer.getCandidateSlotRect(candidateIndex);
          if (!boxRect) return null;
          const rect = this.canvas.getBoundingClientRect();
          return {
            x: rect.left + boxRect.x + boxRect.w * 0.5,
            y: rect.top + boxRect.y + boxRect.h * 0.5,
          };
        },
        startChallenge: (token: string) => {
          const parsed = this.session.startChallengeFromToken(token);
          if (parsed.ok) {
            this.closeHomeHub();
            this.syncStageAfterSessionReset();
          }
          return parsed;
        },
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

  private handleInboundShareQuery(): boolean {
    if (typeof window === 'undefined' || !window.location?.search) return false;
    try {
      const params = new URLSearchParams(window.location.search);
      const hasChallenge = params.has('challenge');
      const hasCat = params.has('cat');
      if (!hasChallenge && !hasCat) return false;

      const challengeParam = (params.get('challenge') ?? '').trim();
      const catParam = (params.get('cat') ?? '').trim();

      if (window.history && typeof window.history.replaceState === 'function') {
        const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
        window.history.replaceState({}, '', cleanUrl);
      }

      if (hasCat) {
        const validCat = normalizeLoungeCatId(catParam);
        if (validCat) {
          this.openPetRoomForCatPreview(validCat);
          return true;
        }
        this.renderer.triggerTransientPill('链接已失效，已回到当前关卡', 2400);
        return false;
      }

      if (hasChallenge) {
        if (!challengeParam) {
          this.renderer.triggerTransientPill('挑战链接无效，已回到当前关卡', 2400);
          return false;
        }
        const res = this.session.startChallengeFromToken(challengeParam);
        if (res.ok && res.payload) {
          this.closeHomeHub();
          this.syncStageAfterSessionReset();
          return true;
        }
        this.renderer.triggerTransientPill('挑战链接已失效，已回到当前关卡', 2600);
        return false;
      }
    } catch {
      // ignore malformed URL query
    }
    return false;
  }

  private async copyTextToClipboard(text: string): Promise<boolean> {
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
      ) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }

  private buildShareUrl(queryKey: 'challenge', value: string): string {
    if (
      typeof window !== 'undefined' &&
      window.location &&
      (window.location.protocol === 'http:' || window.location.protocol === 'https:')
    ) {
      return `${window.location.origin}${window.location.pathname}?${queryKey}=${encodeURIComponent(value)}`;
    }
    return '';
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
    this.hudConfirmToast.classList.remove('streak-warn');
    this.hudConfirmToast.hidden = true;
  }

  private armOrExecute(kind: 'restart', execute: () => void): void {
    const st = this.session.getState();
    const willBreakStreak = this.session.shouldWarnWinStreakBreak();
    if (!willBreakStreak && (st.status !== 'playing' || st.moveCount === 0)) {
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
    if (willBreakStreak) {
      this.hudConfirmToast.textContent = GAME_COPY.toastRestartStreakWarn(
        this.session.getWinStreak()
      );
      this.hudConfirmToast.classList.add('streak-warn');
    } else {
      this.hudConfirmToast.textContent = GAME_COPY.toastRestartConfirm;
      this.hudConfirmToast.classList.remove('streak-warn');
    }
    this.hudConfirmToast.hidden = false;

    const timerId = window.setTimeout(() => {
      this.clearArmedAction();
    }, 2600);
    this.armedAction = { kind, timerId };
  }

  private formatActiveChallengeBanner(): string | null {
    const ch = this.session.getActiveChallenge();
    if (!ch) return null;
    return GAME_COPY.challengeBannerTitle;
  }

  private syncStageAfterSessionReset(): void {
    this.clearArmedAction();
    this.armedSwitchTarget = null;
    this.closeAllDialogs();
    this.renderer.setChallengeBanner(this.formatActiveChallengeBanner());
    this.renderer.setMechanicHintBanner(this.session.getActiveMechanicHint());
    this.renderer.setState(this.session.getState(), { resetFx: true });
    this.renderer.setTutorialTarget(this.session.computeTutorialGuide());
    this.syncHud();
  }

  private confirmSwitchLevelWithStreak(
    key: string,
    toastElId?: string
  ): boolean {
    const now = Date.now();
    if (
      this.session.shouldWarnWinStreakBreak() &&
      !(this.armedSwitchTarget && this.armedSwitchTarget.key === key && this.armedSwitchTarget.untilMs > now)
    ) {
      this.armedSwitchTarget = { key, untilMs: now + 2800 };
      const msg = GAME_COPY.toastSwitchLevelStreakWarn(this.session.getWinStreak());
      if (toastElId) {
        this.showDialogInlineToast(toastElId, msg, 2800);
      } else {
        this.renderer.triggerTransientPill(msg, 2800);
      }
      return false;
    }
    this.armedSwitchTarget = null;
    return true;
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
    const isDaily = this.session.isDaily();
    this.hudModeBadge.textContent = '残局';
    this.hudModeBadge.hidden = !isDaily;
    this.hudLevelTitle.textContent =
      level.levelNumber > 0
        ? `Lv.${level.levelNumber}`
        : formatLocalDateSeed().slice(5);

    const fishTreats = this.session.getFishTreats();
    const fishPill = document.getElementById('hud-fish-pill');
    const fishCount = document.getElementById('hud-fish-count');
    if (fishPill && fishCount) {
      fishCount.textContent = `×${fishTreats}`;
      fishPill.classList.toggle('empty', fishTreats <= 0);
      fishPill.setAttribute('aria-label', `小鱼干 ×${fishTreats}`);
    }

    const streak = this.session.getWinStreak();
    const streakPill = document.getElementById('hud-streak-pill');
    const streakCount = document.getElementById('hud-streak-count');
    if (streakPill && streakCount) {
      streakPill.hidden = streak < 2;
      streakCount.textContent = String(streak);
    }

    const cruxBadge = document.getElementById('hud-crux-badge');
    if (cruxBadge) {
      cruxBadge.hidden = isDaily || level.tier !== 'crux';
    }
    const cruxGoal = document.getElementById('hud-crux-goal');
    if (cruxGoal) {
      const bonusAvailable =
        !isDaily &&
        !this.session.getActiveChallenge() &&
        level.tier === 'crux' &&
        !this.session.getSave().claimedCruxBonusLevels.includes(level.id);
      cruxGoal.hidden = !bonusAvailable;
    }

    this.syncPropDock();
  }

  private syncPropDock(): void {
    const st = this.session.getState();
    const isPlaying = st.status === 'playing';

    this.propDock.classList.toggle('warning-pulse', st.status === 'lost');

    const applyPropBadge = (
      badgeEl: HTMLElement | null,
      spec: PropAccessBadge,
      enabled: boolean
    ): void => {
      if (!badgeEl) return;
      if (!enabled) {
        badgeEl.className = 'prop-pill-badge empty';
        badgeEl.textContent = spec.text;
        return;
      }
      if (spec.kind === 'video') {
        badgeEl.className = 'prop-pill-badge ad';
        badgeEl.innerHTML = SVG_ICONS.videoMini;
        return;
      }
      if (spec.kind === 'fish') {
        badgeEl.className = 'prop-pill-badge fish';
        badgeEl.textContent = spec.text;
        return;
      }
      if (spec.kind === 'insufficient_fish') {
        badgeEl.className = 'prop-pill-badge empty';
        badgeEl.textContent = spec.text;
        return;
      }
      badgeEl.className = 'prop-pill-badge free';
      badgeEl.textContent = spec.text;
    };

    const canUndo = this.session.canUndoLastMove();
    this.btnPropUndo.disabled = !canUndo;
    applyPropBadge(
      document.getElementById('prop-undo-badge'),
      this.session.getPropAccessBadge('undo'),
      canUndo
    );

    const canRewindBox = this.session.canUndoToBeforeLastBox();
    this.btnPropRewindBox.disabled = !canRewindBox;
    applyPropBadge(
      document.getElementById('prop-rewind-badge'),
      this.session.getPropAccessBadge('swap'),
      canRewindBox
    );

    this.btnPropHint.disabled = !isPlaying;
    applyPropBadge(
      document.getElementById('hud-hint-badge'),
      this.session.getPropAccessBadge('hint'),
      isPlaying
    );
  }

  private updateSoundUi(): void {
    const muted = this.sound.isMuted();
    const iconHtml = muted ? SVG_ICONS.soundOff : SVG_ICONS.soundOn;
    this.soundIcon.innerHTML = iconHtml;
    this.hubSoundIcon.innerHTML = iconHtml;
    this.petSoundIcon.innerHTML = iconHtml;
    for (const id of ['btn-toggle-sound', 'btn-hub-sound', 'btn-pet-sound']) {
      const btn = document.getElementById(id);
      if (btn) {
        btn.setAttribute('aria-pressed', String(muted));
      }
    }
  }

  private updateContainerBadgeUi(): void {
    const unseenSkins = this.session.hasUnseenUnlockedSkins();
    const unseenCats = this.session.hasUnseenUnlockedCats();
    const canCheckIn = this.session.getCheckInStatus().canClaimToday;
    const isLv1Fresh = this.session.getCompletedMainCount() === 0;
    this.hudSkinDot.hidden = !unseenSkins;
    this.hubCatsDot.hidden = !unseenCats;
    this.hubCheckInDot.hidden = !canCheckIn;
    // 首关新手期间隐藏主页红点，避免打扰首步上手
    this.hudLoungeDot.hidden = isLv1Fresh || !(unseenSkins || unseenCats || canCheckIn);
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

  private showHubInlineToast(text: string, durationMs = 2400): void {
    const el = document.getElementById('hub-inline-toast');
    if (!el) return;
    if (this.hubToastTimerId !== null) {
      window.clearTimeout(this.hubToastTimerId);
      this.hubToastTimerId = null;
    }
    el.textContent = text;
    el.hidden = false;
    this.hubToastTimerId = window.setTimeout(() => {
      this.hubToastTimerId = null;
      if (el.textContent === text) {
        el.hidden = true;
      }
    }, durationMs);
  }

  private hideHubInlineToast(): void {
    if (this.hubToastTimerId !== null) {
      window.clearTimeout(this.hubToastTimerId);
      this.hubToastTimerId = null;
    }
    const el = document.getElementById('hub-inline-toast');
    if (el) {
      el.hidden = true;
    }
  }

  private enterMainCampaignFromHub(): void {
    const targetLv = this.session.getHomeMainLevelNumber();
    if (
      this.session.isDaily() ||
      this.session.getActiveChallenge() !== null ||
      this.session.getState().status === 'won' ||
      this.session.getLevel().levelNumber !== targetLv
    ) {
      this.session.resumeOrStartMainCampaign();
      this.closeHomeHub();
      this.syncStageAfterSessionReset();
      return;
    }
    this.closeHomeHub();
  }

  private triggerHomePackAndPlay(): void {
    if (this.packDuckTimerId !== null) {
      this.clearPackDuckTimer();
      this.enterMainCampaignFromHub();
      return;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      this.enterMainCampaignFromHub();
      return;
    }

    this.playContainerSealAudio(this.session.getSelectedContainer());
    this.loungeRenderer.triggerPackDuck();
    this.packDuckTimerId = window.setTimeout(() => {
      this.packDuckTimerId = null;
      this.loungeRenderer.resetPackDuck();
      this.enterMainCampaignFromHub();
    }, 230);
  }

  private openHomeHub(focusCatId?: LoungeCatId): void {
    this.clearArmedAction();
    this.clearPackDuckTimer();
    this.hideHubInlineToast();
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
    this.propDock.hidden = true;
    this.homeHubView.hidden = false;

    const completedCount = this.session.getCompletedMainCount();
    const dailyCount = this.session.getCompletedDailyCount();
    const bonusCats = this.session.getBonusUnlockedCats();
    if (focusCatId && isLoungeCatUnlocked(focusCatId, completedCount, dailyCount, bonusCats)) {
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
    this.hideHubInlineToast();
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
    this.propDock.hidden = false;
    this.renderer.resize();
    this.syncHud();
  }

  private openPetRoom(previewCatId: LoungeCatId | null = null): void {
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
    this.propDock.hidden = true;
    this.petRoomOpen = true;
    this.petRoomView.hidden = false;
    this.mediaAudio.setPetRoomAmbience(true);

    this.selectedLoungeCatId = this.session.getFeaturedCatId();
    this.guestPreviewCatId = previewCatId;
    const targetCatId = this.guestPreviewCatId ?? this.selectedLoungeCatId;
    this.petRenderer.setCat(targetCatId);
    this.petArtLoader.ensureLoading((assets) => {
      this.petRenderer.setAssets(assets);
    });
    this.syncPetRoomUi();

    this.petRenderer.resize();
    this.petRenderer.start();
  }

  private openPetRoomForCatPreview(catId: LoungeCatId): void {
    if (this.session.isLoungeCatUnlockedNow(catId)) {
      this.guestPreviewCatId = null;
      this.selectLoungeCat(catId);
      this.openPetRoom(null);
      return;
    }
    this.openPetRoom(catId);
  }

  private closePetRoom(): void {
    if (!this.petRoomOpen) return;
    this.guestPreviewCatId = null;
    this.petRoomOpen = false;
    this.mediaAudio.setPetRoomAmbience(false);
    this.petRenderer.stop();
    this.petRoomView.hidden = true;
    this.petRenderer.setCat(this.selectedLoungeCatId);
    this.openHomeHub(this.selectedLoungeCatId);
  }

  private selectLoungeCat(catId: LoungeCatId): void {
    if (
      !isLoungeCatUnlocked(
        catId,
        this.session.getCompletedMainCount(),
        this.session.getCompletedDailyCount(),
        this.session.getBonusUnlockedCats()
      )
    ) {
      return;
    }
    this.guestPreviewCatId = null;
    this.selectedLoungeCatId = catId;
    this.session.setFeaturedCat(catId);
    this.loungeRenderer.setCat(catId);
    this.petRenderer.setCat(catId);
    this.syncHomeHubUi();
    if (this.petRoomOpen) {
      this.syncPetRoomUi();
    }
  }

  private showPetRoomToast(text: string, durationMs = 2600): void {
    const el = document.getElementById('pet-room-toast');
    if (!el) return;
    if (this.petToastTimerId !== null) {
      window.clearTimeout(this.petToastTimerId);
      this.petToastTimerId = null;
    }
    el.textContent = text;
    el.hidden = false;
    this.petToastTimerId = window.setTimeout(() => {
      this.petToastTimerId = null;
      if (el.textContent === text) {
        el.hidden = true;
      }
    }, durationMs);
  }

  private syncPetRoomUi(): void {
    const isGuestPreview = this.guestPreviewCatId !== null;
    const displayCatId = this.guestPreviewCatId ?? this.selectedLoungeCatId;
    const activeCat = getLoungeCatSpec(displayCatId);
    const nameEl = document.getElementById('pet-room-name');
    if (nameEl) nameEl.textContent = activeCat.name;

    const heartRowEl = document.getElementById('pet-heart-row');
    if (heartRowEl) {
      if (isGuestPreview) {
        heartRowEl.hidden = true;
      } else {
        const heart = this.session.getCatHeartStatus(displayCatId);
        heartRowEl.hidden = false;
        let iconsHtml = '';
        for (let i = 0; i < heart.required; i++) {
          iconsHtml += i < heart.current ? SVG_ICONS.heartFilled : SVG_ICONS.heartEmpty;
        }
        const stampHtml = heart.maxed ? SVG_ICONS.stampSeal : SVG_ICONS.stampSealLocked;
        heartRowEl.innerHTML = `<span class="pet-heart-icons">${iconsHtml}</span><span class="pet-heart-stamp${heart.maxed ? ' maxed' : ''}" title="${heart.maxed ? '已获印章' : '满心解锁印章'}">${stampHtml}</span>`;
      }
    }

    const treats = this.session.getFishTreats();
    const heart = isGuestPreview ? null : this.session.getCatHeartStatus(displayCatId);
    const captionEl = document.getElementById('pet-affection-caption');
    if (captionEl) {
      if (isGuestPreview) {
        captionEl.textContent = '闯关领养后可顺毛攒心与喂小鱼干';
      } else if (heart?.maxed) {
        captionEl.textContent = '已满心 · 可盖专属印章与保存拍立得';
      } else if (heart && !heart.strokeBondEarned) {
        captionEl.textContent = `顺毛攒心 ${heart.strokeCount}/${heart.strokesRequired} · 喂小鱼干升满心解锁印章`;
      } else {
        captionEl.textContent = '顺毛逗猫解压 · 喂小鱼干升满心解锁印章';
      }
    }
    this.btnPetTreat.hidden = isGuestPreview;
    this.btnPetAdoptPlay.hidden = !isGuestPreview;
    this.btnPetTreat.classList.toggle('empty', Boolean(heart?.maxed) || treats <= 0);
    const treatLabel = document.getElementById('pet-treat-label');
    if (treatLabel) {
      treatLabel.textContent = heart?.maxed ? '满心' : `×${treats}`;
    }

    const completedCount = this.session.getCompletedMainCount();
    const dailyCount = this.session.getCompletedDailyCount();
    const bonusCats = this.session.getBonusUnlockedCats();
    const railEl = document.getElementById('pet-cat-rail');
    if (!railEl) return;

    railEl.innerHTML = '';
    for (const cat of LOUNGE_CATS) {
      const unlocked = isLoungeCatUnlocked(cat.id, completedCount, dailyCount, bonusCats);
      const isActive = cat.id === displayCatId;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pet-rail-item${isActive ? ' active' : ''}${unlocked ? '' : ' locked'}`;
      btn.dataset.loungeCatId = cat.id;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(isActive));

      btn.innerHTML = `
        <span class="pet-rail-avatar-wrap">
          <img class="pet-rail-avatar" src="${this.getCatAvatarDataUrl(cat.id)}" alt="${cat.name}" width="50" height="50" />
          ${unlocked ? '' : `<span class="pet-rail-lock-icon">${SVG_ICONS.lockGoldBig}</span>`}
        </span>
        <span class="pet-rail-label">${unlocked ? cat.name : '未解锁'}</span>
      `;

      btn.addEventListener('click', () => {
        this.unlockAllAudio();
        this.sound.playUiTick();
        if (unlocked) {
          this.selectLoungeCat(cat.id);
          if (!this.mediaAudio.playPetTrill(cat.id)) {
            this.mediaAudio.playHappyMeow(cat.id);
          }
        } else {
          const hint =
            cat.exclusiveSource === 'checkin_day7'
              ? `${cat.name}：${GAME_COPY.petUnlockCheckIn}`
              : cat.unlockDailyClears !== undefined
                ? `${cat.name}：${GAME_COPY.petUnlockMain(cat.unlockCompletedLevels)}或${GAME_COPY.petUnlockDaily(cat.unlockDailyClears)}`
                : `${cat.name}：${GAME_COPY.petUnlockMain(cat.unlockCompletedLevels)}`;
          this.showPetRoomToast(hint, 2200);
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

    const playLabel = document.getElementById('hub-play-label');
    if (playLabel) {
      playLabel.textContent = this.session.getHomePrimaryCtaLabel();
    }

    const dailyStatus = this.session.getDailyHubStatus();
    const dailyBadge = document.getElementById('hub-daily-done-badge');
    if (dailyBadge) {
      dailyBadge.hidden = !(dailyStatus.unlocked && dailyStatus.completedToday);
    }
    const dailyLockBadge = document.getElementById('hub-daily-lock-badge');
    if (dailyLockBadge) {
      dailyLockBadge.hidden = dailyStatus.unlocked;
    }
    const btnHubDaily = document.getElementById('btn-hub-daily');
    if (btnHubDaily) {
      btnHubDaily.classList.toggle('locked-entry', !dailyStatus.unlocked);
    }
    const dailyLabel = document.getElementById('hub-daily-label');
    if (dailyLabel) {
      dailyLabel.textContent =
        dailyStatus.unlocked && dailyStatus.inProgressToday
          ? '残局·续'
          : GAME_COPY.navDaily;
    }
  }

  private hasAnyOpenDialog(): boolean {
    return (
      this.deadendDialog.open ||
      this.victoryDialog.open ||
      this.receiptPreviewDialog.open ||
      this.containersDialog.open ||
      this.levelsDialog.open ||
      this.telemetryDialog.open ||
      this.catPosterDialog.open ||
      this.checkinDialog.open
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
      this.victoryDialog,
      this.receiptPreviewDialog,
      this.containersDialog,
      this.levelsDialog,
      this.telemetryDialog,
      this.catPosterDialog,
      this.checkinDialog,
    ];
    for (const dlg of allDialogs) {
      dlg.addEventListener('close', () => {
        dlg.returnValue = '';
      });
    }

    for (const auxDlg of [
      this.receiptPreviewDialog,
      this.containersDialog,
      this.levelsDialog,
      this.telemetryDialog,
      this.catPosterDialog,
      this.checkinDialog,
    ]) {
      auxDlg.addEventListener('close', () => {
        window.setTimeout(() => {
          this.showPendingTerminalModalIfReady();
        }, 0);
      });
    }

    for (const closeBtn of document.querySelectorAll<HTMLButtonElement>('.icon-close-btn')) {
      closeBtn.addEventListener('click', () => {
        this.unlockAllAudio();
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

    for (const dialog of [this.deadendDialog, this.victoryDialog]) {
      dialog.addEventListener('cancel', (e) => e.preventDefault());
    }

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

      if (this.renderer.hitTestReserveQueue(e.clientX, e.clientY)) {
        this.sound.playUiTick();
        this.renderer.setReserveOpen(!this.renderer.isReserveOpen());
        return;
      }
      if (this.renderer.isReserveOpen()) {
        this.renderer.setReserveOpen(false);
        return;
      }

      const dockIdx = this.renderer.hitTestDock(e.clientX, e.clientY);
      if (dockIdx !== null) {
        this.sound.playUiTick();
        const nextInspect = this.renderer.getInspectedDock() === dockIdx ? null : dockIdx;
        this.renderer.setInspectedDock(nextInspect);
        return;
      }

      if (st.status !== 'playing') return;

      const candIdx = this.renderer.hitTestCandidateBox(e.clientX, e.clientY);
      if (candIdx !== null) {
        this.renderer.setInspectedDock(null);
        const out = this.session.openCandidateBox(candIdx, performance.now());
        this.presentTransitionOutput(out);
        return;
      }

      const cell = this.renderer.hitTestGridCell(e.clientX, e.clientY);
      if (!cell) {
        this.renderer.setInspectedDock(null);
        return;
      }

      this.renderer.setInspectedDock(null);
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

    document.getElementById('btn-hub-checkin')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.openCheckInDialog();
    });

    document.getElementById('btn-claim-checkin')!.addEventListener('click', async () => {
      this.unlockAllAudio();
      const res = await this.session.claimDailyCheckIn();
      if (res.ok) {
        if (!this.mediaAudio.playVictoryChime()) {
          this.sound.playVictoryFanfare();
        }
        this.safeVibrate(14);
        this.updateContainerBadgeUi();
        this.syncHomeHubUi();
        this.syncHud();
      } else {
        this.sound.playUiTick();
      }
      this.renderCheckInDialogBody();
      if (res.ok && res.reward) {
        const shortMsg = res.unlockedCat
          ? `已领「${res.unlockedCat.name}」`
          : res.unlockedSkin
            ? `已领「${res.unlockedSkin.name}」`
            : `小鱼干 +${res.reward.fishTreats}！`;
        this.showDialogInlineToast('checkin-toast', shortMsg, 2200);
      } else {
        this.showDialogInlineToast('checkin-toast', res.message, 2200);
      }
    });

    this.btnPetShareCard.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.openCatPosterDialog();
    });

    this.btnPetAdoptPlay.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.guestPreviewCatId = null;
      this.petRoomOpen = false;
      this.mediaAudio.setPetRoomAmbience(false);
      this.petRenderer.stop();
      this.petRoomView.hidden = true;
      this.petRenderer.setCat(this.selectedLoungeCatId);
      this.homeHubOpen = false;
      this.loungeRenderer.stop();
      this.homeHubView.hidden = true;
      this.hudBar.hidden = false;
      this.puzzleStageWrap.hidden = false;
      this.propDock.hidden = false;
      this.renderer.resize();
      this.syncHud();
    });

    document.getElementById('btn-download-cat-poster')!.addEventListener('click', (e) => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      if (this.host.policy.platform === 'xhs') {
        e.preventDefault();
        if (!this.currentCatPosterDataUrl) return;
        void this.host
          .saveReceiptImage(this.currentCatPosterDataUrl, this.currentCatPosterFilename)
          .then((res) => {
            this.showDialogInlineToast('cat-poster-toast', res.message);
          });
      }
    });

    document.getElementById('btn-copy-cat-preview-link')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      const catId = this.guestPreviewCatId ?? this.selectedLoungeCatId;
      const spec = getLoungeCatSpec(catId);
      const base =
        typeof window !== 'undefined' && window.location
          ? `${window.location.origin}${window.location.pathname}`
          : '';
      const previewUrl = base
        ? `${base}?cat=${encodeURIComponent(catId)}`
        : `?cat=${encodeURIComponent(catId)}`;
      const shareText = `来看看《猫猫钻纸箱》里的「${spec.name}」：${previewUrl}`;
      void this.copyTextToClipboard(shareText).then((copied) => {
        this.showDialogInlineToast(
          'cat-poster-toast',
          copied
            ? `已复制「${spec.name}」链接，发给好友看看吧`
            : `请手动复制：${previewUrl}`
        );
      });
    });

    this.btnPetTreat.addEventListener('click', async () => {
      this.unlockAllAudio();
      const catId = this.selectedLoungeCatId;
      const feedRes = await this.session.feedCatWithFishTreat(catId);
      if (!this.petRoomOpen) return;
      if (catId !== this.selectedLoungeCatId) {
        this.syncPetRoomUi();
        return;
      }
      if (!feedRes.consumed) {
        this.sound.playUiTick();
        this.showPetRoomToast(
          feedRes.reason === 'already_maxed'
            ? GAME_COPY.petFeedMaxed
            : feedRes.reason === 'storage_unavailable'
              ? '暂时无法保存，稍后再试'
              : GAME_COPY.petFeedEmpty,
          2200
        );
        this.syncPetRoomUi();
        return;
      }
      this.petRenderer.feedFishTreat();
      if (!this.mediaAudio.playPetTrill(this.selectedLoungeCatId)) {
        this.mediaAudio.playHappyMeow(this.selectedLoungeCatId);
      }
      this.safeVibrate(14);
      const spec = getLoungeCatSpec(this.selectedLoungeCatId);
      if (feedRes.triggeredMilestone) {
        this.showPetRoomToast(
          `${spec.name} 满心！里程碑赠鱼干 ×${feedRes.triggeredMilestone.fishTreats}`,
          2600
        );
      } else if (feedRes.justMaxedHeart) {
        this.showPetRoomToast(`「${spec.name}」满心！已获专属印章`, 2400);
      }
      this.syncPetRoomUi();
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
      if (!this.session.isDailyUnlocked()) {
        this.showHubInlineToast(GAME_COPY.toastDailyLocked);
        return;
      }
      if (!this.session.isDaily() && !this.confirmSwitchLevelWithStreak('daily')) {
        this.showHubInlineToast(
          GAME_COPY.toastSwitchLevelStreakWarn(this.session.getWinStreak()),
          2800
        );
        return;
      }
      this.closeHomeHub();
      this.loadDailyEndgame();
    });

    this.btnPropUndo.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.clearArmedAction();
      this.handleUndoButtonClick();
    });

    this.btnPropRewindBox.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.clearArmedAction();
      this.handleRewindBoxButtonClick();
    });

    this.btnPropHint.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.clearArmedAction();
      this.handleHintButtonClick();
    });

    this.btnRestart.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.armOrExecute('restart', () => {
        this.restartLevel();
      });
    });

    document.getElementById('btn-toggle-sound')!.addEventListener('click', toggleMasterSound);

    document.getElementById('btn-launch-daily')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      if (!this.session.isDailyUnlocked()) {
        this.showDialogInlineToast('levels-inline-toast', GAME_COPY.toastDailyLocked);
        return;
      }
      if (!this.session.isDaily() && !this.confirmSwitchLevelWithStreak('daily', 'levels-inline-toast')) {
        return;
      }
      this.levelsDialog.close();
      this.loadDailyEndgame();
    });

    document.getElementById('btn-deadend-retry')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      const retryBtn = document.getElementById('btn-deadend-retry') as HTMLButtonElement;
      if (this.session.shouldWarnWinStreakBreak() && !this.deadEndRetryArmed) {
        const streak = this.session.getWinStreak();
        this.deadEndRetryArmed = true;
        retryBtn.textContent = GAME_COPY.deadEndRetryStreak(streak);
        retryBtn.classList.add('streak-armed');
        this.showDialogInlineToast(
          'deadend-share-toast',
          GAME_COPY.toastRestartStreakWarn(streak),
          3000
        );
        return;
      }
      this.deadEndRetryArmed = false;
      this.deadendDialog.close();
      this.restartLevel();
    });

    document.getElementById('btn-deadend-help')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      const token = this.session.buildCurrentChallengeToken('help');
      const payload = parseChallengeToken(token);
      const url = this.buildShareUrl('challenge', token);
      const copy = payload
        ? buildChallengeShareCopy(payload, url)
        : `挑战口令：${token}`;
      void this.copyTextToClipboard(copy).then((copied) => {
        this.showDialogInlineToast(
          'deadend-share-toast',
          copied ? GAME_COPY.victoryHelpCopiedOk : `挑战口令：${token}`
        );
      });
    });

    document.getElementById('btn-victory-challenge')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      const token = this.session.buildCurrentChallengeToken('versus');
      const payload = parseChallengeToken(token);
      const url = this.buildShareUrl('challenge', token);
      const copy = payload
        ? buildChallengeShareCopy(payload, url)
        : `挑战口令：${token}`;
      void this.copyTextToClipboard(copy).then((copied) => {
        this.showDialogInlineToast(
          'victory-share-toast',
          copied ? GAME_COPY.victoryCopyChallengeOk : `挑战口令：${token}`
        );
      });
    });

    document.getElementById('btn-download-receipt')!.addEventListener('click', (e) => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      if (this.host.policy.platform === 'xhs') {
        e.preventDefault();
        if (!this.currentReceiptDataUrl) return;
        void this.host
          .saveReceiptImage(this.currentReceiptDataUrl, this.currentReceiptFilename)
          .then((res) => {
            this.showDialogInlineToast('victory-share-toast', res.message);
          });
      }
    });

    document.getElementById('btn-open-receipt-preview')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      if (this.victoryDialog.open) {
        this.victoryDialog.close();
      }
      const imgEl = document.getElementById('receipt-poster-img') as HTMLImageElement;
      const toastEl = document.getElementById('victory-share-toast');
      if (toastEl) toastEl.hidden = true;
      this.receiptPreviewDialog.showModal();
      imgEl.classList.remove('receipt-printing');
      void imgEl.offsetWidth;
      imgEl.classList.add('receipt-printing');
      if (!this.mediaAudio.playReceiptPrint()) {
        this.sound.playReceiptPrint();
      }
    });

    document.getElementById('btn-next-level')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.victoryDialog.close();
      this.session.advanceAfterVictory();
      this.syncStageAfterSessionReset();
    });
  }

  private showDialogInlineToast(elementId: string, text: string, durationMs = 2600): void {
    const el = document.getElementById(elementId);
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
    window.setTimeout(() => {
      if (el.textContent === text) {
        el.hidden = true;
      }
    }, durationMs);
  }

  private handleUndoButtonClick(): void {
    if (!this.session.canUndoLastMove()) {
      this.renderer.triggerTransientPill(GAME_COPY.toastUndoEmpty);
      return;
    }
    void this.session.usePropWithAllowanceOrCost('undo', performance.now()).then((res) => {
      if (res.applied && res.transition) {
        this.presentTransitionOutput(res.transition);
        if (res.costKind === 'fish') {
          this.renderer.triggerTransientPill(GAME_COPY.toastFishSpentUndo);
        }
        return;
      }
      this.renderer.triggerTransientPill(
        res.reason === 'no_treats'
          ? GAME_COPY.toastFishInsufficient
          : GAME_COPY.toastActionUnavailable
      );
      this.syncHud();
    });
  }

  private handleRewindBoxButtonClick(): void {
    if (!this.session.canUndoToBeforeLastBox()) {
      this.renderer.triggerTransientPill(GAME_COPY.toastUndoEmpty);
      return;
    }
    void this.session.usePropWithAllowanceOrCost('swap', performance.now()).then((res) => {
      if (res.applied && res.transition) {
        this.presentTransitionOutput(res.transition);
        if (res.costKind === 'fish') {
          this.renderer.triggerTransientPill(GAME_COPY.toastFishSpentSwap);
        }
        return;
      }
      this.renderer.triggerTransientPill(
        res.reason === 'no_treats'
          ? GAME_COPY.toastFishInsufficient
          : GAME_COPY.toastActionUnavailable
      );
      this.syncHud();
    });
  }

  private handleHintButtonClick(): void {
    void this.session.usePropWithAllowanceOrCost('hint', performance.now()).then((res) => {
      if (res.applied && res.guide) {
        this.renderer.setTutorialTarget(res.guide);
        this.syncHud();
        if (res.costKind === 'fish') {
          this.renderer.triggerTransientPill(GAME_COPY.toastFishSpentHint);
        }
        return;
      }
      if (res.reason === 'budget_exceeded') {
        this.renderer.triggerTransientPill(GAME_COPY.toastHintBudget);
      } else if (res.reason === 'no_move') {
        this.renderer.triggerTransientPill(GAME_COPY.toastHintNone);
      } else if (res.reason === 'no_treats') {
        this.renderer.triggerTransientPill(GAME_COPY.toastFishInsufficient);
      } else {
        this.renderer.triggerTransientPill(GAME_COPY.toastActionUnavailable);
      }
      this.syncHud();
    });
  }

  private presentTransitionOutput(out: SessionTransitionOutput): void {
    if (out.ignored) return;

    if (out.mechanicHintCleared) {
      this.renderer.setMechanicHintBanner(this.session.getActiveMechanicHint());
    }

    this.renderer.setState(out.nextState, { resetFx: false });
    this.renderer.ingestEvents(out.events, out.prevState);
    this.renderer.setTutorialTarget(this.session.computeTutorialGuide());

    if (out.vibratePattern) {
      this.safeVibrate(out.vibratePattern);
    }

    let playedBump = false;
    let playedPerkUp = false;
    let playedHop = false;
    let playedSeal = false;
    let playedLost = false;
    let playedVictory = false;

    for (const ev of out.events) {
      switch (ev.type) {
        case 'box_opened':
          this.sound.playUiTick();
          break;
        case 'docks_full_rejected':
          if (!playedBump) {
            playedBump = true;
            if (!this.mediaAudio.playBlockedBump()) {
              this.sound.playBlockedHiss();
            }
          }
          this.renderer.triggerTransientPill(GAME_COPY.toastDocksFull);
          break;
        case 'cat_need_box':
          if (!playedBump) {
            playedBump = true;
            if (!this.mediaAudio.playBlockedBump()) {
              this.sound.playBlockedHiss();
            }
          }
          this.renderer.triggerTransientPill(
            GAME_COPY.toastNeedBox(BREED_META[ev.color].name)
          );
          break;
        case 'cat_blocked_bump':
          if (!playedBump) {
            playedBump = true;
            if (!this.mediaAudio.playBlockedBump()) {
              this.sound.playBlockedHiss();
            }
          }
          break;
        case 'move_undone':
        case 'cat_startled_flip':
          if (!playedPerkUp) {
            playedPerkUp = true;
            if (!this.mediaAudio.playCatPerkUp()) {
              this.sound.playCatPerkUp();
            }
          }
          break;
        case 'cat_slid_out':
          if (!playedHop) {
            playedHop = true;
            if (!this.mediaAudio.playCatHop(ev.color)) {
              this.sound.playCatLaunch(ev.color);
            }
          }
          break;
        case 'box_sealed':
          if (!playedSeal) {
            playedSeal = true;
            this.playContainerSealAudio(this.session.getSelectedContainer());
          }
          break;
        case 'game_lost':
          if (!playedLost) {
            playedLost = true;
            this.sound.playDeadEndSigh();
          }
          break;
        case 'game_won':
          if (!playedVictory) {
            playedVictory = true;
            if (!this.mediaAudio.playVictoryChime()) {
              this.sound.playVictoryFanfare();
            }
          }
          break;
      }
    }

    if (out.enteredPlops.length > 0) {
      this.sound.playBoxPlopBatch(out.enteredPlops);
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
      this.renderer.triggerVictoryCelebration(out.victorySnapshot.fishTreatsEarned);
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
      }, CatBoxJamH5App.VICTORY_MODAL_DELAY_MS);
    }

    this.syncHud();
    this.updateContainerBadgeUi();
  }

  private openDeadEndDialog(): void {
    const st = this.session.getState();
    if (this.deadendDialog.open || st.status !== 'lost') return;

    this.deadEndRetryArmed = false;
    const retryBtn = document.getElementById('btn-deadend-retry') as HTMLButtonElement | null;
    if (retryBtn) {
      retryBtn.textContent = GAME_COPY.deadEndRetry;
      retryBtn.classList.remove('streak-armed');
    }

    const streakWarnEl = document.getElementById('deadend-streak-warning');
    const streakTextEl = document.getElementById('deadend-streak-text');
    if (streakWarnEl && streakTextEl) {
      if (this.session.shouldWarnWinStreakBreak()) {
        const streak = this.session.getWinStreak();
        streakTextEl.textContent = GAME_COPY.deadEndStreakHint(streak);
        streakWarnEl.hidden = false;
      } else {
        streakWarnEl.hidden = true;
      }
    }

    const progressPct = Math.round(
      (st.packedCatsCount / Math.max(1, st.totalCatsCount)) * 100
    );
    const progressTag = document.getElementById('deadend-progress-tag')!;
    progressTag.textContent = `已装箱 ${progressPct}%`;
    progressTag.hidden = progressPct < 50;
    const revivesLeft = Math.max(0, st.maxRevives - st.revivesUsed);

    const listEl = document.getElementById('revive-options-list')!;
    listEl.innerHTML = '';

    if (this.session.canUndoToBeforeLastBox()) {
      const swapBadge = this.session.getPropAccessBadge('swap');
      const isFreeSwap = swapBadge.kind === 'free_level' || swapBadge.kind === 'daily_quota' || swapBadge.kind === 'owned';
      const badgeLabel = swapBadge.kind === 'free_level' && swapBadge.count > 0 ? '免费' : swapBadge.text;
      const badgeClass = isFreeSwap
        ? 'revive-badge free'
        : swapBadge.kind === 'fish'
          ? 'revive-badge'
          : 'revive-badge empty';
      const rewindBtn = document.createElement('button');
      rewindBtn.type = 'button';
      rewindBtn.className = 'revive-option-btn primary-choice';
      rewindBtn.innerHTML = `
        <span class="revive-rec-tag">推荐</span>
        <span class="revive-option-left">
          <span class="revive-icon-wrap">${SVG_ICONS.rewindBox}</span>
          <span>${GAME_COPY.deadEndRewindBox}</span>
        </span>
        <span class="${badgeClass}">${badgeLabel}</span>
      `;
      rewindBtn.addEventListener('click', () => {
        this.unlockAllAudio();
        this.sound.playUiTick();
        rewindBtn.disabled = true;
        void this.session
          .usePropWithAllowanceOrCost('swap', performance.now())
          .then((res) => {
            rewindBtn.disabled = false;
            if (res.applied && res.transition) {
              this.deadendDialog.close();
              this.presentTransitionOutput(res.transition);
              if (res.costKind === 'fish') {
                this.renderer.triggerTransientPill(GAME_COPY.toastFishSpentSwap);
              }
              return;
            }
            if (this.deadendDialog.open) {
              this.showDialogInlineToast(
                'deadend-share-toast',
                res.reason === 'no_treats'
                  ? GAME_COPY.toastFishInsufficient
                  : GAME_COPY.deadEndReviveFailed
              );
            }
          });
      });
      listEl.appendChild(rewindBtn);
    }

    const choices = this.session.getExecutableReviveOptions();
    if (choices.length === 0 && !this.session.canUndoToBeforeLastBox()) {
      const note = document.createElement('p');
      note.className = 'deadend-empty-note';
      note.textContent =
        revivesLeft <= 0
          ? GAME_COPY.deadEndNoReviveLimit
          : this.host.policy.reviveGateMode === 'daily_quota' &&
              this.session.getDailyReviveQuotaRemaining() <= 0
            ? GAME_COPY.deadEndNoQuota
            : GAME_COPY.deadEndUnsolvable;
      listEl.appendChild(note);
    }

    choices.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isPrimary = idx === 0 && !this.session.canUndoToBeforeLastBox();
      btn.className = `revive-option-btn${isPrimary ? ' primary-choice' : ''}`;
      btn.dataset.reviveType = opt.type;

      const badgeClass =
        opt.directFree && !opt.usesFish ? 'revive-badge free' : 'revive-badge';
      const badgeInner = opt.directFree
        ? opt.directBadgeText
        : `${SVG_ICONS.playSmall}<span>${opt.directBadgeText}</span>`;

      btn.innerHTML = `
        ${isPrimary ? '<span class="revive-rec-tag">推荐</span>' : ''}
        <span class="revive-option-left">
          <span class="revive-icon-wrap">${SVG_ICONS.reviveExpandDock}</span>
          <span>${opt.label}</span>
        </span>
        <span class="${badgeClass}">${badgeInner}</span>
      `;

      btn.addEventListener('click', () => {
        this.unlockAllAudio();
        this.sound.playUiTick();
        void this.handleSelectReviveOption(btn);
      });
      listEl.appendChild(btn);
    });

    const deadendToast = document.getElementById('deadend-share-toast');
    if (deadendToast) deadendToast.hidden = true;

    this.deadendDialog.showModal();
  }

  private async handleSelectReviveOption(button: HTMLButtonElement): Promise<void> {
    button.disabled = true;
    const res = await this.session.usePropWithAllowanceOrCost('revive', performance.now());
    button.disabled = false;
    if (res.applied && res.transition) {
      this.deadendDialog.close();
      this.presentTransitionOutput(res.transition);
      if (res.costKind === 'fish') {
        this.renderer.triggerTransientPill(GAME_COPY.toastFishSpentRevive);
      }
    } else if (this.deadendDialog.open) {
      this.showDialogInlineToast(
        'deadend-share-toast',
        res.reason === 'no_treats'
          ? GAME_COPY.toastFishInsufficient
          : GAME_COPY.deadEndReviveFailed
      );
    }
  }

  private refreshVictoryReceiptImage(receipt: SessionReceiptModel): void {
    this.lastReceiptModel = receipt;
    let posterDataUrl = '';
    try {
      posterDataUrl = renderCatExpressReceiptDataUrl({
        ...receipt,
        platform: this.host.policy.platform,
        miniProgramCodeImage: this.miniProgramCodeImg,
      });
    } catch {
      posterDataUrl = '';
    }
    this.currentReceiptDataUrl = posterDataUrl;
    this.currentReceiptFilename = `猫快递面单-${receipt.level.id}.png`;

    const imgEl = document.getElementById('receipt-poster-img') as HTMLImageElement;
    if (posterDataUrl) {
      imgEl.src = posterDataUrl;
    }

    const dlBtn = document.getElementById('btn-download-receipt') as HTMLAnchorElement;
    dlBtn.href = posterDataUrl || '#';
    dlBtn.download = this.currentReceiptFilename;
  }

  private prepareVictoryDialog(snapshot: VictorySnapshot): void {
    this.lastReceiptModel = snapshot.receipt;

    // 1. 庆贺主角区：猫猫圆章 + 评价红章 + 极简步数 + 大号小鱼干收获
    const stampCatId =
      snapshot.receipt.stampCatId ?? snapshot.receipt.featuredCatId ?? 'orange_tabby';
    const catAvatarEl = document.getElementById(
      'victory-cat-avatar'
    ) as HTMLImageElement | null;
    if (catAvatarEl) {
      catAvatarEl.src = this.getCatAvatarDataUrl(stampCatId);
    }
    const stampBadge = resolveStampBadge(snapshot.receipt);
    const stampTitleEl = document.getElementById('victory-stamp-title');
    if (stampTitleEl) {
      stampTitleEl.textContent = stampBadge.title;
    }
    const levelSubEl = document.getElementById('victory-level-sub');
    if (levelSubEl) {
      const lvLabel = snapshot.receipt.isDaily
        ? GAME_COPY.dailyModeName
        : `第 ${snapshot.receipt.level.levelNumber} 关`;
      const cruxNote =
        snapshot.cruxBonusEarned && snapshot.cruxBonusEarned > 0
          ? ` · 加急赏金 +${snapshot.cruxBonusEarned}`
          : '';
      levelSubEl.textContent = `${lvLabel} · 装满 ${snapshot.receipt.level.boxes.length} 箱${cruxNote}`;
    }

    const rewardRowEl = document.getElementById('victory-reward-row');
    const rewardPillEl = document.getElementById('victory-reward-pill');
    const fishCountEl = document.getElementById('victory-fish-count');
    const hasFishReward =
      snapshot.fishTreatsEarned !== null && snapshot.fishTreatsEarned > 0;
    if (rewardPillEl && fishCountEl) {
      rewardPillEl.hidden = !hasFishReward;
      if (hasFishReward) {
        fishCountEl.textContent = `+${snapshot.fishTreatsEarned}`;
      }
    }
    if (rewardRowEl) {
      rewardRowEl.hidden = !hasFishReward;
    }

    // 2. 职级条：未晋升时彻底隐藏，仅真正晋升那一关弹出庆贺！
    const rankStrip = document.getElementById('victory-rank-strip');
    const rankTitle = document.getElementById('victory-rank-title');
    if (rankStrip && rankTitle) {
      rankStrip.hidden = !snapshot.rankPromoted;
      if (snapshot.rankPromoted) {
        rankTitle.textContent = `晋升！${snapshot.rankInfo.title}`;
      }
    }

    const challengeBannerEl = document.getElementById('victory-challenge-banner');
    if (challengeBannerEl) {
      if (snapshot.challengeVictorySummary) {
        challengeBannerEl.textContent = snapshot.challengeVictorySummary;
        challengeBannerEl.hidden = false;
      } else {
        challengeBannerEl.hidden = true;
      }
    }
    const victoryToast = document.getElementById('victory-share-toast');
    if (victoryToast) victoryToast.hidden = true;

    const unlockToast = document.getElementById('victory-unlock-toast') as HTMLButtonElement;
    if (snapshot.newlyUnlockedSkin) {
      const skin = snapshot.newlyUnlockedSkin;
      unlockToast.hidden = false;
      unlockToast.disabled = false;
      unlockToast.innerHTML = `${SVG_ICONS.sparkleBox}<span>解锁新箱：${skin.name}</span><span class="unlock-action-pill">换用</span>`;
      unlockToast.onclick = () => {
        this.unlockAllAudio();
        this.playContainerSealAudio(skin.id);
        if (this.session.selectContainerSkin(skin.id)) {
          this.renderer.setContainerSkin(skin.id);
          this.loungeRenderer.setContainerSkin(skin.id);
          this.updateContainerBadgeUi();
          if (this.lastReceiptModel) {
            this.refreshVictoryReceiptImage({
              ...this.lastReceiptModel,
              containerSkin: skin.id,
            });
          }
          unlockToast.disabled = true;
          unlockToast.innerHTML = `${SVG_ICONS.checkSmall}<span>已装备：${skin.name}</span>`;
        }
      };
    } else if (snapshot.newlyUnlockedCat) {
      const cat = snapshot.newlyUnlockedCat;
      unlockToast.hidden = false;
      unlockToast.disabled = false;
      unlockToast.innerHTML = `${SVG_ICONS.pawSmall}<span>解锁新猫：${cat.name}</span><span class="unlock-action-pill">设为印章</span>`;
      unlockToast.onclick = () => {
        this.unlockAllAudio();
        this.sound.playUiTick();
        const stampOk = this.session.setSelectedStampCatId(cat.id);
        this.session.setFeaturedCat(cat.id);
        if (stampOk) {
          this.selectedLoungeCatId = cat.id;
          this.loungeRenderer.setCat(cat.id);
          this.session.markUnlockedCatsSeen();
          this.updateContainerBadgeUi();
          if (catAvatarEl) {
            catAvatarEl.src = this.getCatAvatarDataUrl(cat.id);
          }
          if (this.lastReceiptModel) {
            const heart = this.session.getCatHeartStatus(cat.id);
            this.refreshVictoryReceiptImage({
              ...this.lastReceiptModel,
              featuredCatId: cat.id,
              stampCatId: cat.id,
              stampMaxedHeart: heart.maxed,
            });
          }
          unlockToast.disabled = true;
          unlockToast.innerHTML = `${SVG_ICONS.checkSmall}<span>已设为印章：${cat.name}</span>`;
        }
      };
    } else if (snapshot.challengeReward) {
      unlockToast.hidden = false;
      unlockToast.disabled = true;
      unlockToast.onclick = null;
      unlockToast.innerHTML = `${SVG_ICONS.giftBox}<span>挑战赏金：鱼干 ×${snapshot.challengeReward.fishTreats}</span>`;
    } else if (snapshot.claimedMilestoneChest) {
      const chest = snapshot.claimedMilestoneChest;
      const hintBonusText = chest.bonusHints ? ` · 提示 +${chest.bonusHints}` : '';
      unlockToast.hidden = false;
      unlockToast.disabled = true;
      unlockToast.onclick = null;
      unlockToast.innerHTML = `${SVG_ICONS.giftBox}<span>开 Lv.${chest.levelMilestone} 礼盒：鱼干 +${chest.fishTreats}${hintBonusText}</span>`;
    } else if (snapshot.cruxBonusEarned && snapshot.cruxBonusEarned > 0) {
      unlockToast.hidden = false;
      unlockToast.disabled = true;
      unlockToast.onclick = null;
      unlockToast.innerHTML = `${SVG_ICONS.fishTreat}<span>加急零救场赏金：小鱼干 +${snapshot.cruxBonusEarned}</span>`;
    } else {
      unlockToast.hidden = true;
      unlockToast.onclick = null;
    }

    // 3. 唯一进度条：每 5 关驿站礼盒
    const chestBar = document.getElementById('victory-chest-bar');
    const chestLabel = document.getElementById('victory-chest-label');
    const chestReward = document.getElementById('victory-chest-reward');
    const chestPips = document.getElementById('victory-chest-pips');
    if (chestBar && chestLabel && chestReward && chestPips) {
      const status = snapshot.progressChestStatus;
      const justClaimed = snapshot.claimedMilestoneChest;
      chestBar.classList.toggle('claimed', Boolean(justClaimed));
      if (justClaimed) {
        const hintSuffix = justClaimed.bonusHints ? ` · 提示 +${justClaimed.bonusHints}` : '';
        chestLabel.textContent = `Lv.${justClaimed.levelMilestone} 礼盒已拆开`;
        chestReward.textContent = `小鱼干 +${justClaimed.fishTreats}${hintSuffix}`;
      } else if (status.nextChest) {
        const left = Math.max(
          1,
          status.nextChest.levelMilestone - status.completedMainCount
        );
        const hintSuffix = status.nextChest.bonusHints ? ` · 提示 +${status.nextChest.bonusHints}` : '';
        chestLabel.textContent = `再通 ${left} 关开 Lv.${status.nextChest.levelMilestone} 礼盒`;
        chestReward.textContent = `小鱼干 ×${status.nextChest.fishTreats}${hintSuffix}`;
      } else {
        chestLabel.textContent = '全 60 关礼盒已集齐';
        chestReward.textContent = '总仓大满贯';
      }
      const filledCount = justClaimed
        ? status.cycleLength
        : status.nextChest
          ? status.stepInCycle
          : status.cycleLength;
      chestPips.innerHTML = '';
      for (let i = 0; i < status.cycleLength; i++) {
        const pip = document.createElement('span');
        pip.className = `chest-pip${i < filledCount ? ' filled' : ''}`;
        chestPips.appendChild(pip);
      }
    }

    // 4. 后台预渲染 3:4 高清面单并在高光局点亮「晒面单」角标
    const isHighlightRun = Boolean(
      snapshot.receipt.confession ||
        snapshot.receipt.clutchEscape ||
        snapshot.receipt.isDaily ||
        snapshot.receipt.level.tier === 'crux' ||
        snapshot.receipt.allMainCleared
    );
    const receiptBtn = document.getElementById('btn-open-receipt-preview');
    const sparkleEl = document.getElementById('victory-receipt-sparkle');
    if (receiptBtn) {
      receiptBtn.classList.toggle('highlight', isHighlightRun);
    }
    if (sparkleEl) {
      sparkleEl.hidden = !isHighlightRun;
    }

    this.refreshVictoryReceiptImage(snapshot.receipt);

    const nextBtn = document.getElementById('btn-next-level') as HTMLButtonElement;
    nextBtn.textContent = snapshot.nextButtonLabel;
  }

  private presentVictoryDialog(): void {
    if (
      this.victoryDialog.open ||
      this.receiptPreviewDialog.open ||
      this.session.getState().status !== 'won'
    ) {
      return;
    }
    const snapshot = this.session.getLastVictorySnapshot();
    if (snapshot) this.prepareVictoryDialog(snapshot);
    this.victoryDialog.showModal();
  }

  private openContainersDialog(): void {
    this.session.markUnlockedSkinsSeen();
    this.updateContainerBadgeUi();

    const completedCount = this.session.getCompletedMainCount();
    const bonusSkins = this.session.getBonusUnlockedSkins();
    const selected = this.session.getSelectedContainer();

    const listEl = document.getElementById('containers-list')!;
    listEl.innerHTML = '';

    for (const skin of CONTAINER_SKINS) {
      const unlocked = isContainerUnlocked(skin.id, completedCount, bonusSkins);
      const isActive = selected === skin.id;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `skin-card-btn${isActive ? ' active' : ''}`;
      btn.disabled = !unlocked;
      btn.dataset.skinId = skin.id;

      const lockLabel =
        skin.exclusiveSource === 'checkin_day3'
          ? GAME_COPY.skinLockCheckIn
          : GAME_COPY.skinLockLevel(skin.unlockCompletedLevels);
      const cornerHtml = isActive
        ? `<span class="skin-corner-badge equipped">${SVG_ICONS.checkSmall}</span>`
        : !unlocked
          ? `<span class="skin-corner-badge locked">${SVG_ICONS.lockSmall}<span>${lockLabel}</span></span>`
          : '';

      btn.innerHTML = `
        ${cornerHtml}
        <span class="skin-thumb">${getContainerSkinSvg(skin.id, 46)}</span>
        <span class="skin-item-title">${skin.name}</span>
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
    const mainLevelNum = this.session.getHomeMainLevelNumber();
    this.selectedChapterId = getLevelChapter(mainLevelNum).id;

    const levelsToast = document.getElementById('levels-inline-toast');
    if (levelsToast) levelsToast.hidden = true;
    this.armedSwitchTarget = null;

    const dailyStatus = this.session.getDailyHubStatus(todaySeed);
    const dailyTitleEl = document.getElementById('daily-card-title')!;
    const dailyLaunchBtn = document.getElementById('btn-launch-daily');
    if (!dailyStatus.unlocked) {
      dailyTitleEl.textContent = `${GAME_COPY.dailyModeName} · 通第 5 关解锁`;
      if (dailyLaunchBtn) {
        dailyLaunchBtn.textContent = 'Lv.5 解锁';
      }
    } else {
      dailyTitleEl.textContent = dailyStatus.completedToday
        ? `${GAME_COPY.dailyModeName} · ${todaySeed.slice(5)}（已通）`
        : dailyStatus.inProgressToday
          ? `${GAME_COPY.dailyModeName} · ${todaySeed.slice(5)}（进行中）`
          : `${GAME_COPY.dailyModeName} · ${todaySeed.slice(5)}`;
      if (dailyLaunchBtn) {
        dailyLaunchBtn.textContent = dailyStatus.completedToday
          ? GAME_COPY.levelDailyReplay
          : dailyStatus.inProgressToday
            ? '继续'
            : GAME_COPY.levelDailyPlay;
      }
    }
    const currentLabelEl = document.getElementById('levels-current-label');
    if (currentLabelEl) {
      currentLabelEl.textContent = `当前主线：Lv.${mainLevelNum}`;
    }

    this.renderLevelsDialogChapter();
    this.levelsDialog.showModal();
  }

  private renderLevelsDialogChapter(): void {
    const currentLevel = this.session.getLevel();
    const mainLevelNum = this.session.getHomeMainLevelNumber();
    const completedIds = this.session.getSave().completedLevelIds;

    const tabsEl = document.getElementById('levels-chapter-tabs');
    if (tabsEl) {
      tabsEl.innerHTML = '';
      for (const ch of LEVEL_CHAPTERS) {
        const isActive = ch.id === this.selectedChapterId;
        const tabBtn = document.createElement('button');
        tabBtn.type = 'button';
        tabBtn.className = `chapter-tab-btn${isActive ? ' active' : ''}`;
        tabBtn.dataset.chapterId = String(ch.id);
        tabBtn.setAttribute('role', 'tab');
        tabBtn.setAttribute('aria-selected', String(isActive));
        tabBtn.innerHTML = `<span>${ch.name}</span><small>${ch.startLevel}-${ch.endLevel}</small>`;
        tabBtn.addEventListener('click', () => {
          this.unlockAllAudio();
          this.sound.playUiTick();
          this.selectedChapterId = ch.id;
          this.renderLevelsDialogChapter();
        });
        tabsEl.appendChild(tabBtn);
      }
    }

    const activeChapter =
      LEVEL_CHAPTERS.find((c) => c.id === this.selectedChapterId) ?? LEVEL_CHAPTERS[0]!;
    const gridEl = document.getElementById('levels-grid')!;
    gridEl.innerHTML = '';

    const chapterLevels = MAIN_LEVELS.filter(
      (lv) =>
        lv.levelNumber >= activeChapter.startLevel &&
        lv.levelNumber <= activeChapter.endLevel
    );

    for (const lv of chapterLevels) {
      const isCurrent =
        !this.session.isDaily() && !this.session.getActiveChallenge()
          ? currentLevel.levelNumber === lv.levelNumber
          : mainLevelNum === lv.levelNumber;
      const isDone = completedIds.includes(lv.id);
      const isUnlocked = this.session.isMainLevelUnlocked(lv.levelNumber);
      const isCrux = lv.tier === 'crux';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `level-cell-btn${isCurrent ? ' current' : ''}${
        isDone ? ' completed' : ''
      }${isCrux ? ' tier-crux' : ''}${isUnlocked ? '' : ' locked'}`;
      btn.dataset.levelNum = String(lv.levelNumber);
      btn.disabled = !isUnlocked;
      btn.title = isUnlocked
        ? lv.title
        : `通关第 ${lv.levelNumber - 1} 关后解锁`;
      btn.innerHTML = `
        ${isCrux && isUnlocked ? `<span class="level-tier-tag">${GAME_COPY.levelCruxBadge}</span>` : ''}
        <span>${lv.levelNumber}</span>
        ${
          isDone
            ? `<span class="level-done-mark">${SVG_ICONS.checkSmall}</span>`
            : !isUnlocked
              ? `<span class="level-lock-mark">${SVG_ICONS.lockSmall}</span>`
              : ''
        }
      `;
      if (isUnlocked) {
        btn.addEventListener('click', () => {
          this.unlockAllAudio();
          this.sound.playUiTick();
          if (
            !isCurrent &&
            !this.confirmSwitchLevelWithStreak(`main:${lv.levelNumber}`, 'levels-inline-toast')
          ) {
            return;
          }
          this.levelsDialog.close();
          this.loadMainLevel(lv.levelNumber);
        });
      }
      gridEl.appendChild(btn);
    }
  }

  private renderCheckInDialogBody(): void {
    const status = this.session.getCheckInStatus();
    const gridEl = document.getElementById('checkin-days-grid');
    if (gridEl) {
      gridEl.innerHTML = '';
      for (const item of status.rewards) {
        const claimed = status.claimedDays.includes(item.day);
        const isToday = status.canClaimToday && status.nextDay === item.day;
        const card = document.createElement('div');
        card.className = `checkin-day-card${item.day === 7 ? ' day-7' : ''}${
          claimed ? ' claimed' : isToday ? ' today' : ''
        }`;

        if (item.day === 7) {
          const bonusHtml =
            item.fishTreats > 0
              ? `<span class="checkin-day7-bonus">${SVG_ICONS.fishTreat}<span>×${item.fishTreats}</span></span>`
              : '<span class="checkin-day7-bonus"><span>入住猫房</span></span>';
          card.innerHTML = `
            <div class="checkin-day7-left">
              <img class="checkin-day7-avatar" src="${this.getCatAvatarDataUrl('peach_mochi')}" alt="蜜桃奶酥" width="52" height="52" />
              <div class="checkin-day7-copy">
                <span class="checkin-day-num">第 7 天 · 限定猫咪</span>
                <span class="checkin-day7-name">蜜桃奶酥</span>
                ${bonusHtml}
              </div>
            </div>
            ${claimed ? '<span class="checkin-stamp">已领</span>' : isToday ? '<span class="checkin-today-pill">今日</span>' : ''}
          `;
        } else {
          const artHtml = item.unlockContainerId
            ? getContainerSkinSvg(item.unlockContainerId, 42)
            : item.fishTreats >= 2
              ? SVG_ICONS.fishTreatStack
              : SVG_ICONS.fishTreatBig;
          const qtyText = item.unlockContainerId ? '毛毡猫窝' : `×${item.fishTreats}`;
          card.innerHTML = `
            <span class="checkin-day-num">第 ${item.day} 天</span>
            <div class="checkin-day-art">${artHtml}</div>
            <span class="checkin-day-qty">${qtyText}</span>
            ${claimed ? '<span class="checkin-stamp">已领</span>' : ''}
          `;
        }
        gridEl.appendChild(card);
      }
    }

    const claimBtn = document.getElementById(
      'btn-claim-checkin'
    ) as HTMLButtonElement | null;
    if (claimBtn) {
      if (status.nextDay === null) {
        claimBtn.disabled = true;
        claimBtn.textContent = GAME_COPY.checkInAllDone;
      } else if (!status.canClaimToday) {
        claimBtn.disabled = true;
        claimBtn.textContent = GAME_COPY.checkInTomorrowButton;
      } else {
        claimBtn.disabled = false;
        claimBtn.textContent = GAME_COPY.checkInClaimButton(status.nextDay);
      }
    }
  }

  private openCheckInDialog(): void {
    const toast = document.getElementById('checkin-toast');
    if (toast) toast.hidden = true;
    this.renderCheckInDialogBody();
    if (!this.checkinDialog.open) {
      this.checkinDialog.showModal();
    }
  }

  private renderArchiveStampGrid(): void {
    const gridEl = document.getElementById('archive-stamp-grid');
    if (!gridEl) return;
    const unlockedCats = this.session.getUnlockedLoungeCats();
    const activeStampId = this.session.getSelectedStampCatId();
    gridEl.innerHTML = '';
    for (const cat of unlockedCats) {
      const heart = this.session.getCatHeartStatus(cat.id);
      const isActive = cat.id === activeStampId;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `archive-stamp-btn${isActive ? ' active' : ''}${
        heart.maxed ? ' maxed' : ''
      }`;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(isActive));
      btn.dataset.stampCatId = cat.id;
      btn.innerHTML = `
        <img src="${this.getCatAvatarDataUrl(cat.id)}" alt="${cat.name}" width="36" height="36" />
        <span>${cat.name}</span>
      `;
      btn.addEventListener('click', () => {
        this.unlockAllAudio();
        this.sound.playUiTick();
        if (this.session.setSelectedStampCatId(cat.id)) {
          this.renderArchiveStampGrid();
        }
      });
      gridEl.appendChild(btn);
    }
  }

  private openTelemetryDialog(): void {
    const summary = this.session.getStationArchiveSummary();

    document.getElementById('station-rank-icon')!.innerHTML = SVG_ICONS.rankMedal;
    document.getElementById('station-rank-title')!.textContent = summary.rank.title;
    document.getElementById('station-rank-next')!.textContent = summary.rank.nextHint;

    document.getElementById('stat-cleared-count')!.textContent =
      `${summary.completedMainCount}/${MAIN_LEVELS.length}`;
    const bestStreakEl = document.getElementById('stat-best-streak');
    if (bestStreakEl) {
      bestStreakEl.textContent = String(this.session.getBestWinStreak());
    }
    const treatsEl = document.getElementById('stat-fish-treats');
    if (treatsEl) {
      treatsEl.textContent = String(this.session.getFishTreats());
    }
    this.renderArchiveStampGrid();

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

  private renderCatPosterImage(): void {
    const activeCatId = this.guestPreviewCatId ?? this.selectedLoungeCatId;
    const summary = this.session.getStationArchiveSummary();
    const art = this.petRenderer.getPosterArtForCat(activeCatId);

    const off = document.createElement('canvas');
    off.width = CAT_CARD_WIDTH;
    off.height = CAT_CARD_HEIGHT;
    const ctx = off.getContext('2d');
    if (!ctx) return;

    drawCatPolaroidCard(ctx, {
      catId: activeCatId,
      catImage: art.catImage,
      bgImage: art.bgImage,
      miniProgramCodeImage: this.miniProgramCodeImg,
      stationRankTitle: summary.rank.title,
      completedMainCount: summary.completedMainCount,
      dateText: formatLocalDateSeed(),
      platform: this.host.policy.platform,
    });

    const dataUrl = off.toDataURL('image/png');
    const filename = `cat-polaroid-${activeCatId}.png`;
    this.currentCatPosterDataUrl = dataUrl;
    this.currentCatPosterFilename = filename;

    const imgEl = document.getElementById('cat-poster-img') as HTMLImageElement | null;
    if (imgEl) {
      imgEl.src = dataUrl;
    }
    const dlLink = document.getElementById(
      'btn-download-cat-poster'
    ) as HTMLAnchorElement | null;
    if (dlLink) {
      dlLink.href = dataUrl;
      dlLink.download = filename;
    }
  }

  private openCatPosterDialog(): void {
    this.renderCatPosterImage();
    const toastEl = document.getElementById('cat-poster-toast');
    if (toastEl) {
      toastEl.hidden = true;
    }

    this.sound.playUiTick();
    if (!this.catPosterDialog.open) {
      this.catPosterDialog.showModal();
    }
  }

  private closeAllDialogs(): void {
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
      this.victoryDialog,
      this.receiptPreviewDialog,
      this.containersDialog,
      this.levelsDialog,
      this.telemetryDialog,
      this.catPosterDialog,
      this.checkinDialog,
    ]) {
      if (dlg.open) dlg.close();
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new CatBoxJamH5App();
});
