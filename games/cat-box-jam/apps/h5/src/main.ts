import {
  buildChallengeShareCopy,
  CONTAINER_SKINS,
  DEFAULT_AD_DURATION_MS,
  formatLocalDateSeed,
  getLevelChapter,
  getLoungeCatSpec,
  isContainerUnlocked,
  isLoungeCatUnlocked,
  isWarningState,
  LEVEL_CHAPTERS,
  LOUNGE_CATS,
  MAIN_LEVELS,
  normalizeLoungeCatId,
  parseChallengeToken,
  SHARE_GIFT_MILESTONES,
  type AdPlacement,
  type ContainerSkinId,
  type LoungeCatId,
  type ReviveOptionType,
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
declare const __ENABLE_DIAGNOSTICS_UI__: boolean;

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
  private debugDiagnosticsEnabled = false;
  private homeHubOpen = false;
  private petRoomOpen = false;
  private packDuckTimerId: number | null = null;
  private lastReceiptModel: SessionReceiptModel | null = null;
  private readonly catAvatarCache = new Map<LoungeCatId, string>();

  private static readonly VICTORY_MODAL_DELAY_MS = 1300;

  private adTimerId: number | null = null;
  private deadEndPopupTimerId: number | null = null;
  private victoryPopupTimerId: number | null = null;
  private petToastTimerId: number | null = null;
  private armedAction: { kind: 'restart'; timerId: number } | null = null;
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
  private readonly hubGiftsDot = document.getElementById('hub-gifts-dot')!;
  private readonly hubCheckInDot = document.getElementById('hub-checkin-dot')!;
  private readonly hudLoungeDot = document.getElementById('hud-lounge-dot')!;
  private readonly hubCatsDot = document.getElementById('hub-cats-dot')!;
  private readonly soundIcon = document.getElementById('sound-icon')!;
  private readonly hubSoundIcon = document.getElementById('hub-sound-icon')!;
  private readonly petSoundIcon = document.getElementById('pet-sound-icon')!;
  private readonly hudConfirmToast = document.getElementById('hud-confirm-toast')!;
  private readonly btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;
  private readonly btnPropUndo = document.getElementById('btn-prop-undo') as HTMLButtonElement;
  private readonly btnPropEvacuate = document.getElementById(
    'btn-prop-evacuate'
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
  private readonly giftsDialog = document.getElementById(
    'gifts-dialog'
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
    const hubGiftsIcon = document.getElementById('hub-gifts-icon');
    if (hubGiftsIcon) {
      hubGiftsIcon.innerHTML = SVG_ICONS.giftBox;
    }
    const hubCheckInIcon = document.getElementById('hub-checkin-icon');
    if (hubCheckInIcon) {
      hubCheckInIcon.innerHTML = SVG_ICONS.calendarCheck;
    }
    const propUndoIcon = document.getElementById('prop-undo-icon');
    if (propUndoIcon) {
      propUndoIcon.innerHTML = SVG_ICONS.undoStep;
    }
    const propEvacuateIcon = document.getElementById('prop-evacuate-icon');
    if (propEvacuateIcon) {
      propEvacuateIcon.innerHTML = SVG_ICONS.evacuateTray;
    }
    const propHintIcon = document.getElementById('prop-hint-icon');
    if (propHintIcon) {
      propHintIcon.innerHTML = SVG_ICONS.hintBulb;
    }
    const hudStreakIcon = document.getElementById('hud-streak-icon');
    if (hudStreakIcon) {
      hudStreakIcon.innerHTML = SVG_ICONS.flameStreak;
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
    const copyCatLinkBtn = document.getElementById('btn-copy-cat-preview-link');
    if (copyCatLinkBtn && this.host.policy.platform === 'xhs') {
      copyCatLinkBtn.hidden = true;
    }

    // 生产产物编译期彻底剔除诊断 JSON 面板，仅本地开发模式允许开启
    this.debugDiagnosticsEnabled =
      typeof __ENABLE_DIAGNOSTICS_UI__ !== 'undefined' && __ENABLE_DIAGNOSTICS_UI__;
    const detailsEl = document.getElementById('telemetry-details');
    if (detailsEl) {
      detailsEl.hidden = !this.debugDiagnosticsEnabled;
    }

    this.bindEvents();
    this.updateSoundUi();
    this.updateContainerBadgeUi();
    this.syncStageAfterSessionReset();
    this.renderer.startLoop();

    // URL 深度直达：自动解析好友分享的 ?challenge=... 挑衅/破局卡 或 ?gift=... 互寄盲盒单号
    const inboundHandled = this.handleInboundShareQuery();

    // 隐形双态路由：新客（0 通关）零门槛直入 Lv.1；老客复访落无框极简绘本主页
    if (!inboundHandled && this.session.shouldStartAtHomeHub()) {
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
        loadMainLevel: (levelNumber: number) => this.loadMainLevel(levelNumber),
        openHomeHub: (catId?: LoungeCatId) => this.openHomeHub(catId),
        closeHomeHub: () => this.closeHomeHub(),
        isHomeHubOpen: () => this.homeHubOpen,
        openPetRoom: () => this.openPetRoom(),
        closePetRoom: () => this.closePetRoom(),
        isPetRoomOpen: () => this.petRoomOpen,
        openGiftsDialog: () => this.openGiftsDialog(),
        openCheckInDialog: () => this.openCheckInDialog(),
        getCheckInStatus: () => this.session.getCheckInStatus(),
        getWinStreak: () => this.session.getWinStreak(),
        getFishTreats: () => this.session.getFishTreats(),
        getCatHeartStatus: (catId: LoungeCatId) => this.session.getCatHeartStatus(catId),
        getSelectedStampCatId: () => this.session.getSelectedStampCatId(),
        getStationCode: () => this.session.getShareGiftStatus().stationCode,
        getShareGiftStatus: () => this.session.getShareGiftStatus(),
        claimDirectShareGift: () => this.session.claimDirectShareGift(),
        redeemFriendGiftCode: (code: string) => this.session.redeemFriendGiftCode(code),
        tapBufferSlotForTest: (bufferIndex: number) => {
          const out = this.session.tapBufferCat(bufferIndex, performance.now());
          this.presentTransitionOutput(out);
        },
        startChallenge: (token: string) => {
          const parsed = this.session.startChallengeFromToken(token);
          if (parsed) {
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
      const hasGift = params.has('gift');
      const hasCat = params.has('cat');
      if (!hasChallenge && !hasGift && !hasCat) return false;

      const challengeParam = (params.get('challenge') ?? '').trim();
      const giftParam = (params.get('gift') ?? '').trim();
      const catParam = (params.get('cat') ?? '').trim();

      if (window.history && typeof window.history.replaceState === 'function') {
        const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
        window.history.replaceState({}, '', cleanUrl);
      }

      if (hasCat) {
        if (giftParam) {
          this.session.redeemFriendGiftCode(giftParam);
          this.updateContainerBadgeUi();
        }
        const validCat = normalizeLoungeCatId(catParam);
        if (validCat) {
          this.openPetRoomForCatPreview(validCat);
          return true;
        }
        this.renderer.triggerTransientPill('猫咪预览链接无效，已进入当前关卡', 2400);
        return false;
      }

      if (hasChallenge) {
        if (!challengeParam) {
          this.renderer.triggerTransientPill('挑战链接参数为空，已回到当前关卡', 2400);
          return false;
        }
        const res = this.session.startChallengeFromToken(challengeParam);
        if (res.ok && res.payload) {
          this.closeHomeHub();
          this.syncStageAfterSessionReset();
          return true;
        }
        this.renderer.triggerTransientPill('挑战链接已失效或格式有误，已为你回到当前关卡', 2600);
        return false;
      }

      if (hasGift) {
        this.openHomeHub();
        if (giftParam) {
          const res = this.session.redeemFriendGiftCode(giftParam);
          this.updateContainerBadgeUi();
          this.openGiftsDialog(res.message, !res.ok);
        } else {
          this.openGiftsDialog('点下方按钮分享给好友即可领礼盒！', false);
        }
        return true;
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

  private buildShareUrl(queryKey: 'gift' | 'challenge', value: string): string {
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
      this.hudConfirmToast.textContent = `再点一次重开（将断掉 ${this.session.getWinStreak()} 连胜！）`;
      this.hudConfirmToast.classList.add('streak-warn');
    } else {
      this.hudConfirmToast.textContent = '再点一次重开本关';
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
    if (ch.mode === 'help') {
      return '好友求助破局 · 过关双倍送小鱼干';
    }
    if (ch.targetMoves && ch.targetMoves > 0) {
      return `好友战书：目标 ≤ ${ch.targetMoves} 步过关`;
    }
    return '好友同盘面挑战 · 过关领小鱼干赏金';
  }

  private syncStageAfterSessionReset(): void {
    this.clearArmedAction();
    this.closeAllDialogs();
    this.renderer.setChallengeBanner(this.formatActiveChallengeBanner());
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
    const isDaily = this.session.isDaily();
    this.hudModeBadge.textContent = '残局';
    this.hudModeBadge.hidden = !isDaily;
    this.hudLevelTitle.textContent =
      level.levelNumber > 0
        ? `Lv.${level.levelNumber}`
        : formatLocalDateSeed().slice(5);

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

    this.syncPropDock();
  }

  private syncPropDock(): void {
    const st = this.session.getState();
    const isPlaying = st.status === 'playing';
    const isDailyQuota = this.host.policy.reviveGateMode === 'daily_quota';
    const quotaRemaining = this.session.getDailyReviveQuotaRemaining();

    this.propDock.classList.toggle('warning-pulse', isPlaying && isWarningState(st));

    const formatAdOrQuotaBadge = (
      badgeEl: HTMLElement | null,
      exhaustedLabel?: string
    ): void => {
      if (!badgeEl) return;
      if (exhaustedLabel) {
        badgeEl.className = 'prop-pill-badge empty';
        badgeEl.textContent = exhaustedLabel;
        return;
      }
      if (isDailyQuota) {
        badgeEl.className = quotaRemaining > 0 ? 'prop-pill-badge free' : 'prop-pill-badge empty';
        badgeEl.textContent = quotaRemaining > 0 ? `免${quotaRemaining}` : '已满';
      } else {
        badgeEl.className = 'prop-pill-badge ad';
        badgeEl.innerHTML = SVG_ICONS.videoMini;
      }
    };

    // 1. 撤回 1 步（单关上限 2 次）
    const canUndo = isPlaying && this.session.canUndoLastMove();
    const remUndos = this.session.getRemainingUndos();
    this.btnPropUndo.disabled = !canUndo;
    formatAdOrQuotaBadge(
      document.getElementById('prop-undo-badge'),
      remUndos <= 0 ? '已用' : undefined
    );

    // 2. 移出 2 猫到暂存位（单关上限 1 次）
    const canEvacuate = isPlaying && this.session.canEvacuateTray();
    this.btnPropEvacuate.disabled = !canEvacuate;
    formatAdOrQuotaBadge(
      document.getElementById('prop-evacuate-badge'),
      st.evacuateUsed >= st.maxEvacuate ? '已用' : undefined
    );

    // 3. 单步提示（每局 1 次免费，5 连胜起 +1 免费）
    this.btnPropHint.disabled = !isPlaying;
    const hintBadge = document.getElementById('hud-hint-badge');
    if (hintBadge) {
      const freeHints = this.session.getRemainingFreeHints();
      if (freeHints > 0) {
        hintBadge.className = 'prop-pill-badge free';
        hintBadge.textContent = String(freeHints);
      } else {
        formatAdOrQuotaBadge(hintBadge);
      }
    }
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
    const giftStatus = this.session.getShareGiftStatus();
    const canCheckIn = this.session.getCheckInStatus().canClaimToday;
    const isLv1Fresh = this.session.getCompletedMainCount() === 0;
    this.hudSkinDot.hidden = !unseenSkins;
    this.hubCatsDot.hidden = !unseenCats;
    this.hubCheckInDot.hidden = !canCheckIn;
    this.hubGiftsDot.hidden = giftStatus.claimedCount >= 3;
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
    this.propDock.hidden = true;
    this.homeHubView.hidden = false;

    const completedCount = this.session.getCompletedMainCount();
    const dailyCount = this.session.getCompletedDailyCount();
    const bonusCats = this.session.getShareGiftStatus().bonusUnlockedCats;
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
        this.session.getShareGiftStatus().bonusUnlockedCats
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
    this.btnPetTreat.hidden = isGuestPreview;
    this.btnPetAdoptPlay.hidden = !isGuestPreview;
    this.btnPetTreat.classList.toggle('empty', treats <= 0);
    const treatLabel = document.getElementById('pet-treat-label');
    if (treatLabel) {
      treatLabel.textContent = `×${treats}`;
    }

    const completedCount = this.session.getCompletedMainCount();
    const dailyCount = this.session.getCompletedDailyCount();
    const bonusCats = this.session.getShareGiftStatus().bonusUnlockedCats;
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
            this.mediaAudio.playHappyMeow('normal', cat.id);
          }
        } else {
          const hint =
            cat.exclusiveSource === 'checkin_day7'
              ? `7 日签到解锁「${cat.name}」`
              : cat.unlockWithShareFriends
                ? `分享 ${cat.unlockWithShareFriends} 次解锁「${cat.name}」`
                : cat.unlockWithDaily
                  ? `通 Lv.${cat.unlockCompletedLevels} 或残局解锁`
                  : `通 Lv.${cat.unlockCompletedLevels} 解锁「${cat.name}」`;
          this.showPetRoomToast(hint, 2000);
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
        ? '继续残局'
        : `开始游戏 Lv.${lv.levelNumber}`;
    }

    const todayDailyId = `daily-${formatLocalDateSeed()}`;
    const dailyDone = this.session.getSave().completedLevelIds.includes(todayDailyId);
    const dailyBadge = document.getElementById('hub-daily-done-badge');
    if (dailyBadge) {
      dailyBadge.hidden = !dailyDone;
    }
  }

  private hasAnyOpenDialog(): boolean {
    return (
      this.deadendDialog.open ||
      this.adDialog.open ||
      this.victoryDialog.open ||
      this.containersDialog.open ||
      this.levelsDialog.open ||
      this.telemetryDialog.open ||
      this.giftsDialog.open ||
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
      this.adDialog,
      this.victoryDialog,
      this.containersDialog,
      this.levelsDialog,
      this.telemetryDialog,
      this.giftsDialog,
      this.catPosterDialog,
      this.checkinDialog,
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
      this.giftsDialog,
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

      const bufferIdx = this.renderer.hitTestBufferSlot(e.clientX, e.clientY);
      if (bufferIdx !== null) {
        const out = this.session.tapBufferCat(bufferIdx, performance.now());
        this.presentTransitionOutput(out);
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

    document.getElementById('btn-hub-gifts')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.openGiftsDialog();
    });

    document.getElementById('btn-hub-checkin')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.openCheckInDialog();
    });

    document.getElementById('btn-claim-checkin')!.addEventListener('click', () => {
      this.unlockAllAudio();
      const res = this.session.claimDailyCheckIn();
      if (res.ok) {
        if (!this.mediaAudio.playVictoryChime()) {
          this.sound.playVictoryFanfare();
        }
        this.safeVibrate(14);
        this.updateContainerBadgeUi();
        this.syncHomeHubUi();
      } else {
        this.sound.playUiTick();
      }
      this.renderCheckInDialogBody();
      if (res.ok && res.reward) {
        const shortMsg = res.unlockedCat
          ? `已领「${res.unlockedCat.name}」+ 鱼干 ×${res.reward.fishTreats}`
          : res.unlockedSkin
            ? `已领「${res.unlockedSkin.name}」+ 鱼干 ×${res.reward.fishTreats}`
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
      const code = this.session.getShareGiftStatus().stationCode;
      const base =
        typeof window !== 'undefined' && window.location
          ? `${window.location.origin}${window.location.pathname}`
          : '';
      const previewUrl = base
        ? `${base}?cat=${encodeURIComponent(catId)}&gift=${encodeURIComponent(code)}`
        : `?cat=${encodeURIComponent(catId)}&gift=${encodeURIComponent(code)}`;
      const shareText = `快来《猫猫钻纸箱》云撸这只软乎乎的「${spec.name}」！点开直接进屋试撸同款主子：${previewUrl}`;
      void this.copyTextToClipboard(shareText).then((copied) => {
        this.showDialogInlineToast(
          'cat-poster-toast',
          copied
            ? `已复制「${spec.name}」直看链接，好友点开即可试撸！`
            : `请手动复制预览地址：${previewUrl}`
        );
      });
    });

    this.btnPetTreat.addEventListener('click', () => {
      this.unlockAllAudio();
      if (this.session.getFishTreats() <= 0) {
        this.sound.playUiTick();
        const checkIn = this.session.getCheckInStatus();
        this.closePetRoom();
        if (checkIn.canClaimToday) {
          this.openCheckInDialog();
        } else {
          this.openGiftsDialog('分享或闯关可领更多小鱼干', false);
        }
        return;
      }
      const feedRes = this.session.feedCatWithFishTreat(this.selectedLoungeCatId);
      if (!feedRes.consumed) {
        this.syncPetRoomUi();
        return;
      }
      this.petRenderer.feedFishTreat();
      if (!this.mediaAudio.playPetTrill(this.selectedLoungeCatId)) {
        this.mediaAudio.playHappyMeow('normal', this.selectedLoungeCatId);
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

    document.getElementById('btn-copy-gift-link')!.addEventListener('click', () => {
      this.unlockAllAudio();
      const claimRes = this.session.claimDirectShareGift();
      const shareUrl =
        typeof window !== 'undefined' && window.location
          ? `${window.location.origin}${window.location.pathname}`
          : '';
      const shareCopy = shareUrl
        ? `快来一起玩《猫猫钻纸箱》，帮软乎乎的小猫钻进纸箱吧！${shareUrl}`
        : '快来一起玩《猫猫钻纸箱》，帮软乎乎的小猫钻进纸箱吧！';
      void this.copyTextToClipboard(shareCopy);

      if (claimRes.ok) {
        if (!this.mediaAudio.playVictoryChime()) {
          this.sound.playVictoryFanfare();
        }
        this.safeVibrate(14);
        this.updateContainerBadgeUi();
        this.syncHomeHubUi();
        const shortMsg = claimRes.unlockedCat
          ? `分享成功！获得「${claimRes.unlockedCat.name}」+ 鱼干 ×${claimRes.fishTreatsAdded ?? 0}`
          : claimRes.unlockedSkin
            ? `分享成功！获得「${claimRes.unlockedSkin.name}」+ 鱼干 ×${claimRes.fishTreatsAdded ?? 0}`
            : `分享成功！获得小鱼干 ×${claimRes.fishTreatsAdded ?? 0}`;
        this.renderGiftsDialogBody(shortMsg, false);
      } else {
        this.sound.playUiTick();
        this.renderGiftsDialogBody('已复制分享文案，3 份礼盒已全部领完！', false);
      }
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

    this.btnPropUndo.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.clearArmedAction();
      this.handleUndoButtonClick();
    });

    this.btnPropEvacuate.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.clearArmedAction();
      this.handleEvacuateButtonClick();
    });

    this.btnPropHint.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      this.clearArmedAction();
      this.handleHintButtonClick();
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
      const retryBtn = document.getElementById('btn-deadend-retry') as HTMLButtonElement;
      if (this.session.shouldWarnWinStreakBreak() && !this.deadEndRetryArmed) {
        const streak = this.session.getWinStreak();
        this.deadEndRetryArmed = true;
        retryBtn.textContent = `确认断掉 ${streak} 连胜`;
        retryBtn.classList.add('streak-armed');
        this.showDialogInlineToast(
          'deadend-share-toast',
          `再次点击将重置 ${streak} 连胜并重开本关，救场可保住连胜！`,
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
      const lv = this.session.getLevel();
      const copy = payload
        ? buildChallengeShareCopy(payload, lv.title, url)
        : `挑战口令：${token}`;
      void this.copyTextToClipboard(copy).then((copied) => {
        this.showDialogInlineToast(
          'deadend-share-toast',
          copied
            ? '已复制破局求助链接，发给好友直接挑战同盘面！'
            : `挑战口令：${token}`
        );
      });
    });

    document.getElementById('btn-victory-challenge')!.addEventListener('click', () => {
      this.unlockAllAudio();
      this.sound.playUiTick();
      const token = this.session.buildCurrentChallengeToken('versus');
      const payload = parseChallengeToken(token);
      const url = this.buildShareUrl('challenge', token);
      const lv = this.session.getLevel();
      const copy = payload
        ? buildChallengeShareCopy(payload, lv.title, url)
        : `战书口令：${token}`;
      void this.copyTextToClipboard(copy).then((copied) => {
        this.showDialogInlineToast(
          'victory-share-toast',
          copied
            ? '已复制挑衅战书，发给好友同盘面比步数！'
            : `战书口令：${token}`
        );
      });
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
            this.showDialogInlineToast('victory-share-toast', res.message);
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

  private executePureIaaPlacement(
    placement: AdPlacement,
    exhaustedQuotaMsg: string
  ): void {
    if (this.host.policy.reviveGateMode === 'daily_quota') {
      const remaining = this.session.getDailyReviveQuotaRemaining();
      if (remaining <= 0) {
        this.renderer.triggerTransientPill(exhaustedQuotaMsg);
        return;
      }
      const quotaRes = this.session.commitDirectPlacement(
        placement,
        performance.now(),
        true
      );
      if (quotaRes.applied && quotaRes.transition) {
        this.presentTransitionOutput(quotaRes.transition);
      } else if (quotaRes.applied) {
        this.renderer.setTutorialTarget(this.session.computeTutorialGuide());
        this.syncHud();
      }
      return;
    }
    this.openRewardedAd(placement);
  }

  private handleUndoButtonClick(): void {
    if (!this.session.canUndoLastMove()) {
      const rem = this.session.getRemainingUndos();
      this.renderer.triggerTransientPill(
        rem <= 0 ? '本关撤回次数已用完（最多 2 次）' : '当前无可撤回的步数'
      );
      return;
    }
    this.executePureIaaPlacement('undo_move', '今日免费道具额度已用完，明日刷新');
  }

  private handleEvacuateButtonClick(): void {
    if (!this.session.canEvacuateTray()) {
      const st = this.session.getState();
      this.renderer.triggerTransientPill(
        st.evacuateUsed >= st.maxEvacuate
          ? '本关移出次数已用完'
          : '猫垫为空时无需移出猫咪'
      );
      return;
    }
    this.executePureIaaPlacement('evacuate_two', '今日免费道具额度已用完，明日刷新');
  }

  private handleHintButtonClick(): void {
    const freeRes = this.session.requestFreeManualGuide();
    if (freeRes.granted && freeRes.guide) {
      this.renderer.setTutorialTarget(freeRes.guide);
      this.syncHud();
      return;
    }
    if (freeRes.reason === 'no_move') {
      this.renderer.triggerTransientPill('当前盘面暂无推荐步');
      return;
    }

    // 本局免费提示已用完：先预验当前盘面确有可走提示步，再走纯 IAA / 每日限免额度
    if (!this.session.canRequestManualGuide()) {
      this.renderer.triggerTransientPill('当前盘面暂无可行指引，建议重开本关');
      return;
    }

    this.executePureIaaPlacement('hint_step', '本局免费提示已用完，今日限免额度已满');
  }

  private handlePreUnlockSixthSlotAction(): void {
    if (!this.session.canExecutePlacement('preunlock_sixth_slot')) {
      this.renderer.triggerTransientPill('第 6 猫垫已开启或暂不可解锁');
      return;
    }
    this.executePureIaaPlacement(
      'preunlock_sixth_slot',
      '今日免费救场额度已用完，明日刷新'
    );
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
        case 'slots_full_need_match':
        case 'buffer_cat_rejected':
          if (!this.mediaAudio.playBlockedBump()) {
            this.sound.playBlockedHiss();
          }
          break;
        case 'tray_evacuated':
        case 'move_undone':
          if (!this.mediaAudio.playCatPerkUp()) {
            this.sound.playCatPerkUp();
          }
          break;
        case 'buffer_cat_entered_box':
          if (!this.mediaAudio.playCatHop(ev.color)) {
            this.sound.playCatLaunch(ev.color);
          }
          break;
        case 'cat_sleeping_tapped':
        case 'cat_taped_tapped':
          if (!this.mediaAudio.playSleepingRub()) {
            this.sound.playSleepingPurr();
          }
          break;
        case 'cat_tape_peeled':
          this.playContainerSealAudio('standard_carton');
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
      this.renderer.triggerVictoryCelebration(out.victorySnapshot.fishTreatsEarned);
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
      retryBtn.textContent = '重玩本关';
      retryBtn.classList.remove('streak-armed');
    }

    const streakWarnEl = document.getElementById('deadend-streak-warning');
    const streakTextEl = document.getElementById('deadend-streak-text');
    if (streakWarnEl && streakTextEl) {
      if (this.session.shouldWarnWinStreakBreak()) {
        const streak = this.session.getWinStreak();
        streakTextEl.textContent = `即将痛失 ${streak} 连胜！立即救场保住纪录`;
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
            ? '今日免费救场额度已用完，重开一局挑战吧'
            : '当前盘面暂无可兑现救场方案，请重开本关';
      listEl.appendChild(note);
    }

    choices.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isPrimary = idx === 0;
      btn.className = `revive-option-btn${isPrimary ? ' primary-choice' : ''}`;
      btn.dataset.reviveType = opt.type;

      const iconSvg =
        opt.type === 'magnet' ? SVG_ICONS.reviveMagnet : SVG_ICONS.reviveReturnTwo;
      const shortTitle =
        opt.type === 'magnet'
          ? '吸走 1 猫封箱'
          : `退 ${opt.returnedCount ?? 2} 猫 + 开第 6 垫`;
      const badgeClass = opt.directFree ? 'revive-badge free' : 'revive-badge';
      const badgeInner = opt.directFree
        ? opt.directBadgeText
        : `${SVG_ICONS.playSmall}<span>${opt.directBadgeText}</span>`;

      btn.innerHTML = `
        ${isPrimary ? '<span class="revive-rec-tag">推荐</span>' : ''}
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
    });

    const deadendToast = document.getElementById('deadend-share-toast');
    if (deadendToast) deadendToast.hidden = true;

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
      const useDailyQuota =
        !isFreeOnce && this.host.policy.reviveGateMode === 'daily_quota';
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

    const adSubCopy: Record<AdPlacement, string> = {
      revive_return_two: '正在紧急调派备用猫垫与专车，马上退猫续玩',
      revive_magnet: '正在呼叫喵急送磁力吸猫臂，马上封箱续玩',
      preunlock_sixth_slot: '正在空投第 6 号应急猫垫，马上到位',
      hint_step: '正在召唤金牌调度员，马上标出最佳步序',
      undo_move: '正在倒带复位上一只调皮主子，马上撤回',
      evacuate_two: '正在调派 2 个临时暂存空位，马上腾出猫垫',
    };
    const subCaption = this.adDialog.querySelector('.ad-sub-caption');
    if (subCaption) {
      subCaption.textContent = adSubCopy[placement] ?? '正在紧急调派特快专车，马上到位';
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
      } else {
        claimBtn.textContent = `${Math.max(1, Math.ceil(remSec))}s 后领奖`;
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
    } else if (res.applied) {
      this.renderer.setTutorialTarget(this.session.computeTutorialGuide());
      this.syncHud();
    } else if (res.restoreDeadEnd) {
      this.renderer.triggerTransientPill('当前方案暂不可用，请重试或重玩');
      this.openDeadEndDialog();
    }
  }

  private refreshVictoryReceiptImage(receipt: SessionReceiptModel): void {
    this.lastReceiptModel = receipt;
    let posterDataUrl = '';
    try {
      posterDataUrl = renderCatExpressReceiptDataUrl({
        ...receipt,
        platform: this.host.policy.platform,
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
      unlockToast.innerHTML = `${SVG_ICONS.sparkleBox}<span>解锁新箱：${skin.name}</span><span class="unlock-action-pill">立即换用</span>`;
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
      unlockToast.innerHTML = `${SVG_ICONS.pawSmall}<span>新猫猫印章：${cat.name}</span><span class="unlock-action-pill">换上</span>`;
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
      unlockToast.innerHTML = `${SVG_ICONS.giftBox}<span>挑战破关赏金：小鱼干 ×${snapshot.challengeReward.fishTreats}</span>`;
    } else if (snapshot.claimedMilestoneChest) {
      unlockToast.hidden = false;
      unlockToast.disabled = true;
      unlockToast.onclick = null;
      unlockToast.innerHTML = `${SVG_ICONS.giftBox}<span>开启 Lv.${snapshot.claimedMilestoneChest.levelMilestone} 驿站礼盒：小鱼干 +${snapshot.claimedMilestoneChest.fishTreats}</span>`;
    } else {
      unlockToast.hidden = true;
      unlockToast.onclick = null;
    }

    // 每 5 关驿站礼盒进度条
    const chestBar = document.getElementById('victory-chest-bar');
    const chestLabel = document.getElementById('victory-chest-label');
    const chestReward = document.getElementById('victory-chest-reward');
    const chestPips = document.getElementById('victory-chest-pips');
    if (chestBar && chestLabel && chestReward && chestPips) {
      const status = snapshot.progressChestStatus;
      const justClaimed = snapshot.claimedMilestoneChest;
      chestBar.classList.toggle('claimed', Boolean(justClaimed));
      if (justClaimed) {
        chestLabel.textContent = `Lv.${justClaimed.levelMilestone} 驿站礼盒已拆开`;
        chestReward.textContent = `小鱼干 +${justClaimed.fishTreats}`;
      } else if (status.nextChest) {
        const left = Math.max(
          1,
          status.nextChest.levelMilestone - status.completedMainCount
        );
        chestLabel.textContent = `再通 ${left} 关开 Lv.${status.nextChest.levelMilestone} 礼盒`;
        chestReward.textContent = `小鱼干 ×${status.nextChest.fishTreats}`;
      } else {
        chestLabel.textContent = '全 60 关驿站礼盒已全部集齐';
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

    const imgEl = document.getElementById('receipt-poster-img') as HTMLImageElement;
    imgEl.classList.remove('receipt-printing');
    this.refreshVictoryReceiptImage(snapshot.receipt);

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
    const bonusSkins = this.session.getShareGiftStatus().bonusUnlockedSkins;
    const selected = this.session.getSelectedContainer();
    const selectedSpec =
      CONTAINER_SKINS.find((s) => s.id === selected) ?? CONTAINER_SKINS[0]!;
    const gagEl = document.getElementById('containers-selected-gag');
    if (gagEl) {
      gagEl.textContent = `${selectedSpec.name} · ${selectedSpec.tagline}`;
    }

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
          ? '签到3天'
          : skin.exclusiveSource === 'share_gift_tier2'
            ? '分享2次'
            : `通${skin.unlockCompletedLevels}关`;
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
    const currentLevel = this.session.getLevel();
    if (!this.session.isDaily() && currentLevel.levelNumber > 0) {
      this.selectedChapterId = getLevelChapter(currentLevel.levelNumber).id;
    }

    const dailyDone = this.session
      .getSave()
      .completedLevelIds.includes(`daily-${todaySeed}`);
    document.getElementById('daily-card-title')!.textContent = dailyDone
      ? `今日残局 · ${todaySeed.slice(5)}（今日已送达）`
      : `今日残局 · ${todaySeed.slice(5)}`;
    const dailyLaunchBtn = document.getElementById('btn-launch-daily');
    if (dailyLaunchBtn) {
      dailyLaunchBtn.textContent = dailyDone ? '再刷步数' : '挑战';
    }
    const currentLabelEl = document.getElementById('levels-current-label');
    if (currentLabelEl) {
      currentLabelEl.textContent = this.session.isDaily()
        ? `当前：${currentLevel.title}`
        : `当前：Lv.${currentLevel.levelNumber} ${currentLevel.title}`;
    }

    this.renderLevelsDialogChapter();
    this.levelsDialog.showModal();
  }

  private renderLevelsDialogChapter(): void {
    const currentLevel = this.session.getLevel();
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
          this.sound.unlock();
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
        !this.session.isDaily() && currentLevel.levelNumber === lv.levelNumber;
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
        ? `${lv.title} · ${lv.subtitle}`
        : `通关第 ${lv.levelNumber - 1} 关后解锁`;
      const bestMoves = isDone ? this.session.getLevelBestMoves(lv.levelNumber) : null;
      btn.innerHTML = `
        ${isCrux && isUnlocked ? '<span class="level-tier-tag">急</span>' : ''}
        <span>${lv.levelNumber}</span>
        ${
          isDone
            ? bestMoves !== null
              ? `<span class="level-best-moves">${bestMoves}步</span>`
              : `<span class="level-done-mark">${SVG_ICONS.checkSmall}</span>`
            : !isUnlocked
              ? `<span class="level-lock-mark">${SVG_ICONS.lockSmall}</span>`
              : ''
        }
      `;
      if (isUnlocked) {
        btn.addEventListener('click', () => {
          this.sound.unlock();
          this.sound.playUiTick();
          this.levelsDialog.close();
          this.loadMainLevel(lv.levelNumber);
        });
      }
      gridEl.appendChild(btn);
    }
  }

  private setGiftsFeedback(message: string, isError: boolean): void {
    const el = document.getElementById('gifts-feedback-msg');
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.textContent = '';
      el.classList.remove('error');
      return;
    }
    el.hidden = false;
    el.textContent = message;
    el.classList.toggle('error', isError);
  }

  private renderGiftsDialogBody(feedbackMessage = '', isError = false): void {
    const status = this.session.getShareGiftStatus();
    const claimed = Math.min(3, status.claimedCount);

    const treatEl = document.getElementById('gifts-treat-balance');
    if (treatEl) {
      treatEl.innerHTML = `${SVG_ICONS.fishTreat}<span>×${status.fishTreats}</span>`;
    }
    const progressEl = document.getElementById('gifts-progress-balance');
    if (progressEl) {
      progressEl.innerHTML = `${SVG_ICONS.giftBox}<span>${claimed}/3</span>`;
    }

    this.setGiftsFeedback(feedbackMessage, isError);

    const listEl = document.getElementById('gifts-milestones-list');
    if (listEl) {
      listEl.innerHTML = '';
      for (const m of SHARE_GIFT_MILESTONES) {
        const reached = status.claimedCount >= m.requiredFriends;
        const isNext = !reached && status.claimedCount + 1 === m.requiredFriends;
        const card = document.createElement('div');
        card.className = `gift-chest-card${reached ? ' reached' : isNext ? ' next-target' : ''}`;

        let artHtml: string = SVG_ICONS.fishTreatStack;
        let titleText = `小鱼干 ×${m.fishTreats}`;
        let subText = '';
        if (m.unlockContainerId) {
          artHtml = getContainerSkinSvg(m.unlockContainerId, 48);
          titleText = '招财快递袋';
          subText = `鱼干 ×${m.fishTreats}`;
        } else if (m.unlockCatId) {
          artHtml = `<img class="gift-chest-avatar" src="${this.getCatAvatarDataUrl(m.unlockCatId)}" alt="招财锦鲤" width="50" height="50" />`;
          titleText = '招财锦鲤';
          subText = `鱼干 ×${m.fishTreats}`;
        }

        card.innerHTML = `
          <span class="gift-step-tag">第 ${m.requiredFriends} 次</span>
          <div class="gift-chest-art">${artHtml}</div>
          <span class="gift-chest-reward">${titleText}</span>
          ${subText ? `<span class="gift-chest-sub">${subText}</span>` : ''}
          ${reached ? '<span class="gift-claimed-stamp">已领</span>' : ''}
        `;
        listEl.appendChild(card);
      }
    }

    const shareBtn = document.getElementById('btn-copy-gift-link') as HTMLButtonElement | null;
    if (shareBtn) {
      shareBtn.textContent =
        claimed >= 3 ? '已全部领完' : `分享给好友 (${claimed}/3)`;
      shareBtn.disabled = claimed >= 3;
    }
  }

  private openGiftsDialog(feedbackMessage = '', isError = false): void {
    this.renderGiftsDialogBody(feedbackMessage, isError);
    if (!this.giftsDialog.open) {
      this.giftsDialog.showModal();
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
          card.innerHTML = `
            <div class="checkin-day7-left">
              <img class="checkin-day7-avatar" src="${this.getCatAvatarDataUrl('peach_mochi')}" alt="蜜桃奶酥" width="52" height="52" />
              <div class="checkin-day7-copy">
                <span class="checkin-day-num">第 7 天 · 限定主子</span>
                <span class="checkin-day7-name">蜜桃奶酥</span>
                <span class="checkin-day7-bonus">${SVG_ICONS.fishTreat}<span>×${item.fishTreats}</span></span>
              </div>
            </div>
            ${claimed ? '<span class="checkin-stamp">已领</span>' : isToday ? '<span class="checkin-today-pill">今日</span>' : ''}
          `;
        } else {
          const artHtml = item.unlockContainerId
            ? getContainerSkinSvg(item.unlockContainerId, 42)
            : item.fishTreats >= 3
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
        claimBtn.textContent = '7 日奖励已全领';
      } else if (!status.canClaimToday) {
        claimBtn.disabled = true;
        claimBtn.textContent = '明日再来';
      } else {
        claimBtn.disabled = false;
        claimBtn.textContent = `领取第 ${status.nextDay} 天`;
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
    document.getElementById('stat-total-moves')!.textContent = String(summary.totalMoves);
    document.getElementById('stat-total-revives')!.textContent = String(
      summary.totalRevives
    );
    this.renderArchiveStampGrid();

    if (
      typeof __ENABLE_DIAGNOSTICS_UI__ !== 'undefined' &&
      __ENABLE_DIAGNOSTICS_UI__ &&
      this.debugDiagnosticsEnabled
    ) {
      const details = document.getElementById(
        'telemetry-details'
      ) as HTMLDetailsElement | null;
      if (details) {
        details.hidden = false;
        const pre = document.getElementById('telemetry-json-preview');
        if (pre) {
          pre.textContent = summary.telemetryJson;
        }
        details.open = false;
      }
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

  private openCatPosterDialog(): void {
    const activeCatId = this.guestPreviewCatId ?? this.selectedLoungeCatId;
    const summary = this.session.getStationArchiveSummary();
    const giftStatus = this.session.getShareGiftStatus();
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
      stationRankTitle: summary.rank.title,
      completedMainCount: summary.completedMainCount,
      stationCode: giftStatus.stationCode,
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
    const toastEl = document.getElementById('cat-poster-toast');
    if (toastEl) {
      toastEl.hidden = true;
    }

    if (!this.mediaAudio.playReceiptPrint()) {
      this.sound.playUiTick();
    }
    if (!this.catPosterDialog.open) {
      this.catPosterDialog.showModal();
    }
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
      this.giftsDialog,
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
