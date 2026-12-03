import {
  BREED_META,
  encodeChallengeToken,
  getLevelChapter,
  getLoungeCatSpec,
  LOUNGE_CATS,
  parseChallengeToken,
  type AdPlacement,
  type ContainerSkinId,
  type LoungeCatId,
} from '@cat-box-jam/core';
import {
  BoardRenderer,
  CatLoungeRenderer,
  drawCatExpressReceipt,
  PetCatRenderer,
  RECEIPT_HEIGHT,
  RECEIPT_WIDTH,
  type BoardCanvasHost,
  type PetArtAssets,
} from '@cat-box-jam/render';
import {
  GAME_COPY,
  GameSessionController,
  WECHAT_GAME_PLATFORM_POLICY,
  type SessionReceiptModel,
  type SessionTransitionOutput,
} from '@cat-box-jam/session';
import {
  buildWechatSharePayload,
  CompositeFrameLoop,
  computeWechatPropDockLayout,
  DeadEndReviveCache,
  InboundQueryTracker,
  type ParsedWechatInboundQuery,
  resolveWechatExecutableReviveChoices,
  TerminalOverlayDelayController,
} from './wechat-runtime.ts';
import {
  createWxBoardHost,
  logWxRuntimeError,
  readWxHostMetrics,
  setupWxRuntimeGuards,
  setupWxShareMenu,
  shareOrSaveWxCatPolaroid,
  shareOrSaveWxReceipt,
  WxMediaAudioBridge,
  WxMinimalSoundBridge,
  WxRewardedVideoManager,
  WxStorageAdapter,
} from './wx-adapter.ts';
import { renderWxCheckInModal } from './wx-checkin.ts';
import { renderWxArchiveModal } from './wx-archive.ts';
import {
  computeWxHomeHubLayout,
  renderWxHomeHub,
  WX_AGE_NOTICE_CONTENT,
  WX_AGE_NOTICE_TITLE,
} from './wx-home-hub.ts';
import { renderWxBottomPropDock, renderWxTopHud } from './wx-hud.ts';
import { renderWxLevelSelectModal } from './wx-level-select.ts';
import {
  renderWxContainerModal,
  renderWxDeadEndModal,
  renderWxReceiptModal,
  renderWxVictoryModal,
} from './wx-modals.ts';
import { renderWxPetRoom } from './wx-pet-room.ts';
import type { WxGameGlobal } from './wx-types.ts';
import { drawWarmStudioBg, type HitRect } from './wx-ui-types.ts';

/**
 * 游戏主标题：需与微信公众平台最终注册的小程序名称保持 100% 一致
 */
const GAME_TITLE = GAME_COPY.gameTitle;

declare const __WX_REWARDED_AD_UNIT_ID__: string;
function resolveRewardedAdUnitId(override?: string): string {
  if (typeof override === 'string') return override.trim();
  return typeof __WX_REWARDED_AD_UNIT_ID__ === 'string'
    ? __WX_REWARDED_AD_UNIT_ID__.trim()
    : '';
}

type ActiveModalKind = 'none' | 'containers' | 'levels' | 'checkin' | 'archive';

export interface WechatGameBootstrapOptions {
  rewardedAdUnitId?: string;
}

export interface WechatGameBootstrapHandle {
  stop: () => void;
}

/**
 * 微信小游戏交付壳（零 DOM、直入无框暖绘本主页、全模块化纯 Canvas UI）
 */
export async function bootstrapWechatGame(
  api: WxGameGlobal,
  options?: WechatGameBootstrapOptions
): Promise<WechatGameBootstrapHandle> {
  const rewardedAdUnitId = resolveRewardedAdUnitId(options?.rewardedAdUnitId);
  // 铁律：首次 wx.createCanvas() 返回唯一上屏主画布，必须在任何离屏画布创建前执行
  const screenCanvas = api.createCanvas();
  const metrics = readWxHostMetrics(api);
  const hudBarH = 44;
  const boardOffsetY = metrics.topSafePx + hudBarH + 4;
  const propDockLayout = computeWechatPropDockLayout(
    metrics.windowWidth,
    metrics.windowHeight,
    metrics.bottomSafePx
  );
  const homeLayout = computeWxHomeHubLayout(metrics);

  screenCanvas.width = Math.round(metrics.windowWidth * metrics.pixelRatio);
  screenCanvas.height = Math.round(metrics.windowHeight * metrics.pixelRatio);
  const screenCtx = screenCanvas.getContext('2d');
  if (!screenCtx) {
    throw new Error('WeChat Game 2D context unavailable');
  }

  let onForegroundQueryHandler: ((query?: Record<string, string>) => void) | null = null;
  const boardCanvas = api.createCanvas();
  const boardHost = createWxBoardHost(
    api,
    metrics,
    boardOffsetY,
    (q) => {
      onForegroundQueryHandler?.(q);
    },
    propDockLayout.reservedBottomPx
  );
  const renderer = new BoardRenderer(boardCanvas, boardHost);

  const session = new GameSessionController({
    storage: new WxStorageAdapter(api),
    policy: rewardedAdUnitId
      ? WECHAT_GAME_PLATFORM_POLICY
      : {
          ...WECHAT_GAME_PLATFORM_POLICY,
          reviveGateMode: 'daily_quota',
          dailyFreeReviveQuota: 3,
        },
  });
  const sound = new WxMinimalSoundBridge(api);
  const mediaAudio = new WxMediaAudioBridge(api);
  let touchInteractionActive = false;
  const rewardedVideo = new WxRewardedVideoManager(api);
  const runtimeGuards = setupWxRuntimeGuards(
    api,
    () => touchInteractionActive || rewardedVideo.isInFlight()
  );
  boardHost.onVisibilityChange(() => {
    const isHidden = boardHost.isHidden();
    if (isHidden) {
      touchInteractionActive = false;
    }
    mediaAudio.setHidden(isHidden);
    sound.setHidden(isHidden);
  });
  const reviveCache = new DeadEndReviveCache();
  const terminalOverlay = new TerminalOverlayDelayController();

  await session.init();

  sound.setMuted(session.isMuted());
  mediaAudio.setMasterMuted(session.isMuted());
  mediaAudio.setBgmMuted(session.isBgmMuted());
  renderer.setContainerSkin(session.getSelectedContainer());
  renderer.setMechanicHintBanner(session.getActiveMechanicHint());
  renderer.setState(session.getState(), { resetFx: true });
  renderer.setTutorialTarget(session.computeTutorialGuide());

  // 主页透明底「正面探头纸箱萌猫」离屏画布
  const loungeCanvas = api.createCanvas();
  const loungeHost: BoardCanvasHost = {
    getLogicalSize: () => ({
      width: homeLayout.loungeBoxW,
      height: homeLayout.loungeBoxH,
    }),
    getDevicePixelRatio: () => metrics.pixelRatio,
    clientToCanvasLogical: (clientX, clientY) => ({
      x: clientX - homeLayout.loungeBoxX,
      y: clientY - homeLayout.loungeBoxY,
    }),
    createOffscreenCanvas: () => null,
    now: () => Date.now(),
    requestAnimationFrame: (cb) => requestAnimationFrame(cb),
    cancelAnimationFrame: (id) => cancelAnimationFrame(id),
    isHidden: () => boardHost.isHidden(),
    onVisibilityChange: (cb) => boardHost.onVisibilityChange(cb),
  };
  const loungeRenderer = new CatLoungeRenderer(loungeCanvas, loungeHost, {
    onNuzzleMeow: () => {
      mediaAudio.playHappyMeow();
      api.vibrateShort?.({ type: 'light' });
    },
  });
  let selectedLoungeCatId: LoungeCatId = session.getFeaturedCatId();
  let wxGuestPreviewCatId: LoungeCatId | null = null;
  let petRoomOpen = false;
  loungeRenderer.setCat(selectedLoungeCatId);
  loungeRenderer.setContainerSkin(session.getSelectedContainer());

  const petCanvas = api.createCanvas();
  const petHost: BoardCanvasHost = {
    getLogicalSize: () => ({
      width: metrics.windowWidth,
      height: metrics.windowHeight,
    }),
    getDevicePixelRatio: () => metrics.pixelRatio,
    clientToCanvasLogical: (clientX, clientY) => ({ x: clientX, y: clientY }),
    createOffscreenCanvas: (w, h) => {
      try {
        const off = api.createCanvas();
        off.width = w;
        off.height = h;
        return off;
      } catch {
        return null;
      }
    },
    now: () => Date.now(),
    requestAnimationFrame: (cb) => requestAnimationFrame(cb),
    cancelAnimationFrame: (id) => cancelAnimationFrame(id),
    isHidden: () => boardHost.isHidden(),
    onVisibilityChange: (cb) => boardHost.onVisibilityChange(cb),
  };
  const petRenderer = new PetCatRenderer(petCanvas, petHost, {
    onFurBrush: (speed01) => {
      mediaAudio.playPetFurBrush(speed01);
    },
    onPurrIntensity: (intensity01) => {
      mediaAudio.setPetPurrIntensity(intensity01);
    },
    onBlissStep: (step) => {
      if (step === 2) {
        mediaAudio.playPetTrill();
      }
    },
    onClimaxMeow: (cat) => {
      mediaAudio.playHappyMeow();
      api.vibrateShort?.({ type: 'light' });
      if (petRoomOpen && wxGuestPreviewCatId === null) {
        const strokeRes = session.recordCatStrokeClimax(cat.id);
        if (strokeRes.triggeredMilestone) {
          api.showToast?.({
            title: `${cat.name} 满心！里程碑赠鱼干 ×${strokeRes.triggeredMilestone.fishTreats}`,
            icon: 'success',
          });
        } else if (strokeRes.justMaxedHeart) {
          api.showToast?.({
            title: `「${cat.name}」顺毛满心！已获专属印章`,
            icon: 'success',
          });
        } else if (strokeRes.heartGranted) {
          api.showToast?.({
            title: `「${cat.name}」顺毛超舒服！亲密爱心 +1`,
            icon: 'success',
          });
        } else if (strokeRes.recorded) {
          api.showToast?.({
            title: `顺毛好感 ${strokeRes.heartStatus.strokeCount}/${strokeRes.heartStatus.strokesRequired} · 再撸升 1 颗心`,
            icon: 'none',
          });
        }
      }
    },
    onNuzzle: () => {
      mediaAudio.playPetNuzzle();
    },
  });
  petRenderer.setCat(selectedLoungeCatId);

  let activeButtons: HitRect[] = [];
  let loungeOpen = session.getPendingTerminalModal() === null;
  let petRailPage = 0;
  let activeModal: ActiveModalKind = 'none';
  let selectedChapterId = 1;
  let archiveStampPage = 0;
  let restartArmedUntilMs = 0;
  let switchLevelArmedKey = '';
  let switchLevelArmedUntilMs = 0;
  let deadEndRetryArmed = false;
  let lastCompositeMs = Date.now();
  let cachedReceiptSessionId = -1;
  let cachedReceiptModel: SessionReceiptModel | null = null;
  let receiptPreviewOpen = false;
  let receiptShareBusy = false;
  let receiptPreviewCanvas: ReturnType<WxGameGlobal['createCanvas']> | null = null;
  let receiptPreviewCacheKey = '';

  const wxPetAssets: PetArtAssets = { bg: null, hand: null, cats: {} };
  let wxMiniProgramCodeImg: CanvasImageSource | null = null;
  let wxPetArtStarted = false;

  const preloadWxMiniProgramCode = (): void => {
    if (typeof api.createImage !== 'function') return;
    try {
      const image = api.createImage();
      image.onload = () => {
        wxMiniProgramCodeImg = image as unknown as CanvasImageSource;
        receiptPreviewCacheKey = '';
      };
      image.src = 'media/wx_miniprogram_code.jpg';
    } catch {
      // The share card also works without a mini program code.
    }
  };
  preloadWxMiniProgramCode();

  const ensureReceiptPreviewImage = (
    receipt: SessionReceiptModel
  ): CanvasImageSource | null => {
    const key = [
      cachedReceiptSessionId,
      receipt.level.id,
      receipt.containerSkin,
      receipt.stampCatId ?? receipt.featuredCatId ?? '',
      receipt.stampMaxedHeart ? '1' : '0',
      wxMiniProgramCodeImg ? 'qr' : 'noqr',
    ].join('|');
    if (receiptPreviewCanvas && receiptPreviewCacheKey === key) {
      return receiptPreviewCanvas as unknown as CanvasImageSource;
    }
    try {
      if (!receiptPreviewCanvas) {
        receiptPreviewCanvas = api.createCanvas();
        receiptPreviewCanvas.width = RECEIPT_WIDTH;
        receiptPreviewCanvas.height = RECEIPT_HEIGHT;
      }
      const pCtx = receiptPreviewCanvas.getContext('2d');
      if (!pCtx) return null;
      drawCatExpressReceipt(pCtx, {
        ...receipt,
        platform: 'wechat-game',
        miniProgramCodeImage: wxMiniProgramCodeImg,
      });
      receiptPreviewCacheKey = key;
      return receiptPreviewCanvas as unknown as CanvasImageSource;
    } catch {
      return null;
    }
  };

  const ensureWxPetArtLoaded = (): void => {
    if (wxPetArtStarted || typeof api.createImage !== 'function') return;
    wxPetArtStarted = true;
    const loadWxImg = (
      src: string,
      onReady: (img: CanvasImageSource) => void
    ): void => {
      try {
        const img = api.createImage?.();
        if (!img) return;
        img.onload = () => {
          onReady(img as unknown as CanvasImageSource);
          petRenderer.setAssets(wxPetAssets);
        };
        img.onerror = () => {};
        img.src = src;
      } catch {
        // 静默回退矢量
      }
    };
    loadWxImg('media/pet_bg_linen.jpg', (img) => {
      wxPetAssets.bg = img;
    });
    loadWxImg('media/pet_hand_knit.png', (img) => {
      wxPetAssets.hand = img;
    });
    const wxCatFiles: Array<[LoungeCatId, string]> = [
      ['orange_tabby', 'media/pet_cat_orange.png'],
      ['cow_cat', 'media/pet_cat_cow.png'],
      ['void_cat', 'media/pet_cat_void.png'],
      ['calico_cat', 'media/pet_cat_calico.png'],
      ['siamese_cat', 'media/pet_cat_siamese.png'],
      ['ragdoll_cat', 'media/pet_cat_ragdoll.png'],
      ['lucky_koi', 'media/pet_cat_lucky_koi.png'],
    ];
    for (const [catId, path] of wxCatFiles) {
      loadWxImg(path, (img) => {
        if (!wxPetAssets.cats) wxPetAssets.cats = {};
        wxPetAssets.cats[catId] = img;
      });
    }
  };

  const resetStageView = (): void => {
    activeModal = 'none';
    restartArmedUntilMs = 0;
    switchLevelArmedKey = '';
    switchLevelArmedUntilMs = 0;
    deadEndRetryArmed = false;
    cachedReceiptSessionId = -1;
    cachedReceiptModel = null;
    receiptPreviewOpen = false;
    receiptPreviewCacheKey = '';
    receiptShareBusy = false;
    reviveCache.clear();
    terminalOverlay.reset();
    renderer.setContainerSkin(session.getSelectedContainer());
    const ch = session.getActiveChallenge();
    renderer.setChallengeBanner(
      ch ? '好友同关挑战 · 试试几步通关' : null
    );
    renderer.setMechanicHintBanner(session.getActiveMechanicHint());
    renderer.setState(session.getState(), { resetFx: true });
    renderer.setTutorialTarget(session.computeTutorialGuide());
  };

  const toggleMasterMute = (): void => {
    const nextMuted = !session.isMuted();
    session.setMuted(nextMuted);
    sound.setMuted(nextMuted);
    mediaAudio.setMasterMuted(nextMuted);
    if (!nextMuted) {
      sound.unlock();
      mediaAudio.unlock();
      sound.playTone(540, 680, 0.07, 0.1);
    }
  };

  const triggerWxShareCard = (opts: { mode: 'versus' | 'help' }): void => {
    if (typeof api.shareAppMessage !== 'function') {
      api.showToast?.({ title: GAME_COPY.victoryShareFallback, icon: 'none' });
      return;
    }
    const payload = buildWechatSharePayload({
      gameTitle: GAME_TITLE,
      isDaily: session.isDaily(),
      levelNumber: session.getLevel().levelNumber,
      completedMainCount: session.getCompletedMainCount(),
      challengeToken: session.buildCurrentChallengeToken(opts.mode),
    });
    try {
      api.shareAppMessage(payload);
    } catch {
      api.showToast?.({ title: GAME_COPY.victoryShareFallback, icon: 'none' });
    }
  };

  const applyParsedWxInboundQuery = (parsed: ParsedWechatInboundQuery): void => {
    if (!parsed.challenge && !parsed.catId) return;

    if (parsed.catId) {
      ensureWxPetArtLoaded();
      activeModal = 'none';
      loungeOpen = false;
      if (session.isLoungeCatUnlockedNow(parsed.catId)) {
        wxGuestPreviewCatId = null;
        selectedLoungeCatId = parsed.catId;
        session.setFeaturedCat(parsed.catId);
        loungeRenderer.setCat(parsed.catId);
      } else {
        wxGuestPreviewCatId = parsed.catId;
      }
      petRenderer.setCat(parsed.catId);
      mediaAudio.setPetRoomAmbience(true);
      petRoomOpen = true;
      const spec = getLoungeCatSpec(parsed.catId);
      api.showToast?.({
        title: wxGuestPreviewCatId
          ? `试撸好友的「${spec.name}」`
          : `已切换至「${spec.name}」`,
        icon: 'none',
      });
      return;
    }

    if (parsed.challenge) {
      const incomingPayload = parseChallengeToken(parsed.challenge);
      const currentChallenge = session.getActiveChallenge();
      if (
        incomingPayload &&
        currentChallenge &&
        encodeChallengeToken(incomingPayload) === encodeChallengeToken(currentChallenge) &&
        session.getState().status === 'playing'
      ) {
        if (petRoomOpen) {
          wxGuestPreviewCatId = null;
          petRoomOpen = false;
          mediaAudio.setPetRoomAmbience(false);
          petRenderer.setCat(selectedLoungeCatId);
        }
        loungeOpen = false;
        return;
      }

      const res = session.startChallengeFromToken(parsed.challenge);
      if (res.ok && res.payload) {
        wxGuestPreviewCatId = null;
        petRoomOpen = false;
        loungeOpen = false;
        mediaAudio.setPetRoomAmbience(false);
        petRenderer.setCat(selectedLoungeCatId);
        resetStageView();
        api.showToast?.({
          title: '收到好友同关挑战 · 试试几步通关',
          icon: 'none',
        });
      }
    }
  };

  const inboundQueryTracker = new InboundQueryTracker();
  try {
    const launchParsed = inboundQueryTracker.consume(api.getLaunchOptionsSync?.()?.query);
    if (launchParsed) {
      applyParsedWxInboundQuery(launchParsed);
    }
  } catch {
  }
  onForegroundQueryHandler = (query) => {
    try {
      const nextParsed = inboundQueryTracker.consume(query);
      if (nextParsed) {
        applyParsedWxInboundQuery(nextParsed);
      }
    } catch {
    }
  };

  setupWxShareMenu(api, () => {
    const activeCatId = petRoomOpen
      ? (wxGuestPreviewCatId ?? selectedLoungeCatId)
      : undefined;
    const st = session.getState();
    const challengeToken =
      !petRoomOpen && !loungeOpen && (st.status === 'won' || st.status === 'lost')
        ? session.buildCurrentChallengeToken(st.status === 'won' ? 'versus' : 'help')
        : undefined;
    return buildWechatSharePayload({
      gameTitle: GAME_TITLE,
      isDaily: session.isDaily(),
      levelNumber: session.getLevel().levelNumber,
      completedMainCount: session.getCompletedMainCount(),
      ...(challengeToken ? { challengeToken } : {}),
      ...(activeCatId
        ? {
            previewCatId: activeCatId,
            previewCatName: getLoungeCatSpec(activeCatId).name,
          }
        : {}),
    });
  });

  const handleTransition = (out: SessionTransitionOutput): void => {
    if (out.ignored) return;
    restartArmedUntilMs = 0;
    if (out.mechanicHintCleared) {
      renderer.setMechanicHintBanner(session.getActiveMechanicHint());
    }
    renderer.setState(out.nextState, { resetFx: false });
    renderer.ingestEvents(out.events, out.prevState);
    renderer.setTutorialTarget(session.computeTutorialGuide());

    if (out.nextState.status === 'playing') {
      reviveCache.clear();
      terminalOverlay.reset();
      deadEndRetryArmed = false;
    } else {
      activeModal = 'none';
    }

    const nowMs = Date.now();
    const finishingAnimEndMs = renderer.getFinishingAnimEndTimeMs(nowMs);
    if (out.deadEndTriggered) {
      reviveCache.clear();
      deadEndRetryArmed = false;
      terminalOverlay.schedule('lost', session.getSessionId(), nowMs, finishingAnimEndMs);
      if (rewardedAdUnitId) {
        rewardedVideo.preload(rewardedAdUnitId);
      }
    }
    if (out.victorySnapshot) {
      reviveCache.clear();
      renderer.triggerVictoryCelebration(out.victorySnapshot.fishTreatsEarned);
      cachedReceiptSessionId = session.getSessionId();
      cachedReceiptModel = out.victorySnapshot.receipt;
      terminalOverlay.schedule('won', session.getSessionId(), nowMs, finishingAnimEndMs);
    }

    if (out.vibratePattern) {
      api.vibrateShort?.({ type: 'light' });
    }
    let playedHop = false;
    let playedBump = false;
    let playedNuzzle = false;
    let playedTrill = false;
    let playedSeal = false;
    let playedVictory = false;
    let playedLost = false;
    for (const ev of out.events) {
      if (ev.type === 'box_opened') {
        sound.playTone(420, 560, 0.08, 0.1);
      } else if (ev.type === 'cat_entered_box') {
        if (!playedHop) {
          playedHop = true;
          if (!mediaAudio.playCatHop()) sound.playTone(460, 680, 0.16);
        }
      } else if (ev.type === 'cat_blocked_bump') {
        if (!playedBump) {
          playedBump = true;
          if (!mediaAudio.playBlockedBump()) sound.playTone(170, 62, 0.12, 0.18);
        }
      } else if (ev.type === 'docks_full_rejected') {
        renderer.triggerTransientPill(GAME_COPY.toastDocksFull);
        if (!playedBump) {
          playedBump = true;
          if (!mediaAudio.playBlockedBump()) sound.playTone(170, 62, 0.12, 0.18);
        }
      } else if (ev.type === 'cat_need_box') {
        renderer.triggerTransientPill(GAME_COPY.toastNeedBox(BREED_META[ev.color].name));
        if (!playedBump) {
          playedBump = true;
          if (!mediaAudio.playBlockedBump()) sound.playTone(170, 62, 0.12, 0.18);
        }
      } else if (ev.type === 'cat_startled_flip') {
        if (!playedNuzzle) {
          playedNuzzle = true;
          if (!mediaAudio.playPetNuzzle()) sound.playTone(300, 520, 0.1, 0.11);
        }
      } else if (ev.type === 'move_undone') {
        if (!playedTrill) {
          playedTrill = true;
          if (!mediaAudio.playPetTrill()) sound.playTone(420, 760, 0.12, 0.1);
        }
      } else if (ev.type === 'box_sealed') {
        if (!playedSeal) {
          playedSeal = true;
          if (!mediaAudio.playBoxSeal(session.getSelectedContainer())) {
            sound.playTone(320, 880, 0.18, 0.16);
          }
        }
      } else if (ev.type === 'game_won') {
        if (!playedVictory) {
          playedVictory = true;
          if (!mediaAudio.playVictoryChime()) sound.playVictoryFanfare();
        }
      } else if (ev.type === 'game_lost' && !playedLost) {
        playedLost = true;
        sound.playDeadEndSigh();
      }
    }
    if (out.enteredPlops.length > 0) {
      sound.playBoxPlopBatch(out.enteredPlops);
    }
  };

  const executeWxPureIaaPlacement = async (
    placement: AdPlacement,
    notEndedToast: string,
    errorToast: string,
    exhaustedQuotaToast: string
  ): Promise<void> => {
    if (!session.canExecutePlacement(placement)) {
      renderer.triggerTransientPill(GAME_COPY.toastActionUnavailable);
      return;
    }

    if (!rewardedAdUnitId) {
      const rem = session.getDailyReviveQuotaRemaining();
      if (rem <= 0) {
        renderer.triggerTransientPill(exhaustedQuotaToast);
        api.showToast?.({ title: exhaustedQuotaToast, icon: 'none' });
        return;
      }
      const r = await session.commitDirectPlacement(placement, Date.now(), true);
      if (r.applied && r.transition) {
        handleTransition(r.transition);
      } else if (r.applied) {
        renderer.setTutorialTarget(session.computeTutorialGuide());
      } else {
        renderer.triggerTransientPill(GAME_COPY.toastActionUnavailable);
      }
      return;
    }

    if (rewardedVideo.isInFlight()) return;
    const sid = session.getSessionId();
    const sv = session.getStateVersion();
    mediaAudio.setAdSuspended(true);
    sound.setHidden(true);
    await rewardedVideo.show(rewardedAdUnitId).then(
      async (adRes) => {
        mediaAudio.setAdSuspended(false);
        sound.setHidden(boardHost.isHidden());
        runtimeGuards.notifyIdle();
        if (adRes.busy) return;
        if (session.getSessionId() !== sid || session.getStateVersion() !== sv) {
          if (adRes.ended) {
            api.showToast?.({ title: '局面已变化，本次奖励未发放', icon: 'none' });
          }
          return;
        }
        if (!adRes.ended) {
          api.showToast?.({
            title: adRes.error ? errorToast : notEndedToast,
            icon: 'none',
          });
          return;
        }
        const r = await session.commitDirectPlacement(placement, Date.now(), false);
        if (r.applied && r.transition) {
          handleTransition(r.transition);
        } else if (r.applied) {
          renderer.setTutorialTarget(session.computeTutorialGuide());
        } else {
          api.showToast?.({ title: GAME_COPY.deadEndReviveFailed, icon: 'none' });
        }
      },
      () => {
        mediaAudio.setAdSuspended(false);
        sound.setHidden(boardHost.isHidden());
        runtimeGuards.notifyIdle();
      }
    );
  };

  const enterMainCampaignFromHub = (): void => {
    const targetLv = session.getHomeMainLevelNumber();
    const needMainSwitch =
      session.isDaily() ||
      session.getActiveChallenge() !== null ||
      session.getState().status === 'won' ||
      session.getLevel().levelNumber !== targetLv;
    if (needMainSwitch) {
      session.resumeOrStartMainCampaign();
      resetStageView();
    }
    loungeOpen = false;
    activeModal = 'none';
    if (rewardedAdUnitId) {
      rewardedVideo.preload(rewardedAdUnitId);
    }
  };

  const executeWxPropAction = (kind: 'undo' | 'swap' | 'hint'): void => {
    if (kind === 'undo' && !session.canUndoLastMove()) {
      renderer.triggerTransientPill(GAME_COPY.toastUndoEmpty);
      return;
    }
    if (kind === 'swap' && !session.canUndoToBeforeLastBox()) {
      renderer.triggerTransientPill(GAME_COPY.toastUndoEmpty);
      return;
    }
    if (kind === 'hint' && session.getState().status !== 'playing') {
      renderer.triggerTransientPill(GAME_COPY.toastActionUnavailable);
      return;
    }

    if (rewardedAdUnitId) {
      if (kind === 'hint') {
        const freeRes = session.requestFreeManualGuide();
        if (freeRes.granted) {
          renderer.setTutorialTarget(freeRes.guide);
          return;
        }
        if (freeRes.reason === 'budget_exceeded') {
          renderer.triggerTransientPill(GAME_COPY.toastHintBudget);
          return;
        }
        if (freeRes.reason === 'no_move') {
          renderer.triggerTransientPill(GAME_COPY.toastHintNone);
          return;
        }
        if (freeRes.reason === 'unavailable') {
          renderer.triggerTransientPill(GAME_COPY.toastActionUnavailable);
          return;
        }
        void executeWxPureIaaPlacement(
          'hint_step',
          '看完视频才可获取指引',
          '视频加载失败，请稍后重试',
          GAME_COPY.toastDailyQuotaEmpty
        );
        return;
      }

      const freeCount =
        kind === 'undo'
          ? session.getRemainingFreeUndos()
          : session.getRemainingFreeSwaps();
      renderer.setInspectedDock(null);
      renderer.setReserveOpen(false);
      if (freeCount > 0) {
        void session.usePropWithAllowanceOrCost(kind, Date.now()).then((res) => {
          if (res.applied && res.transition) {
            handleTransition(res.transition);
          }
        });
        return;
      }
      void executeWxPureIaaPlacement(
        kind === 'undo' ? 'undo_step' : 'rewind_box',
        kind === 'undo' ? '看完视频才可撤回' : '看完视频才可退回换箱',
        '视频加载失败，请稍后重试',
        GAME_COPY.toastDailyQuotaEmpty
      );
      return;
    }

    if (kind === 'hint') {
      void session.usePropWithAllowanceOrCost('hint', Date.now()).then((res) => {
        if (res.applied && res.guide) {
          renderer.setTutorialTarget(res.guide);
          if (res.costKind === 'fish') {
            renderer.triggerTransientPill(GAME_COPY.toastFishSpentHint);
          }
          return;
        }
        const msg =
          res.reason === 'budget_exceeded'
            ? GAME_COPY.toastHintBudget
            : res.reason === 'no_move'
              ? GAME_COPY.toastHintNone
              : res.reason === 'no_treats'
                ? GAME_COPY.toastFishInsufficient
                : GAME_COPY.toastActionUnavailable;
        renderer.triggerTransientPill(msg);
      });
      return;
    }

    renderer.setInspectedDock(null);
    renderer.setReserveOpen(false);
    void session.usePropWithAllowanceOrCost(kind, Date.now()).then((res) => {
      if (res.applied && res.transition) {
        handleTransition(res.transition);
        if (res.costKind === 'fish') {
          renderer.triggerTransientPill(
            kind === 'undo' ? GAME_COPY.toastFishSpentUndo : GAME_COPY.toastFishSpentSwap
          );
        }
        return;
      }
      const msg =
        res.reason === 'no_treats'
          ? GAME_COPY.toastFishInsufficient
          : GAME_COPY.toastActionUnavailable;
      renderer.triggerTransientPill(msg);
      if (session.getState().status === 'lost') {
        api.showToast?.({ title: msg, icon: 'none' });
      }
    });
  };

  const confirmSwitchWithStreak = (key: string): boolean => {
    const now = Date.now();
    if (
      session.shouldWarnWinStreakBreak() &&
      !(switchLevelArmedKey === key && switchLevelArmedUntilMs > now)
    ) {
      switchLevelArmedKey = key;
      switchLevelArmedUntilMs = now + 2800;
      api.showToast?.({
        title: GAME_COPY.toastSwitchLevelStreakWarn(session.getWinStreak()),
        icon: 'none',
      });
      return false;
    }
    switchLevelArmedKey = '';
    switchLevelArmedUntilMs = 0;
    return true;
  };

  const renderActiveAuxModal = (): void => {
    if (activeModal === 'none') return;
    activeButtons = [];
    if (activeModal === 'containers') {
      renderWxContainerModal(
        {
          ctx: screenCtx,
          metrics,
          session,
          onSelectSkin: (skinId, skinName) => {
            if (session.selectContainerSkin(skinId)) {
              renderer.setContainerSkin(skinId);
              loungeRenderer.setContainerSkin(skinId);
              mediaAudio.playBoxSeal(skinId);
              api.showToast?.({
                title: GAME_COPY.skinEquippedToast(skinName),
                icon: 'none',
              });
              activeModal = 'none';
            }
          },
          onClose: () => {
            activeModal = 'none';
          },
        },
        activeButtons
      );
    } else if (activeModal === 'levels') {
      renderWxLevelSelectModal(
        {
          ctx: screenCtx,
          metrics,
          session,
          selectedChapterId,
          onSelectChapter: (chId) => {
            selectedChapterId = chId;
          },
          onLaunchLevel: (lvNum) => {
            const isSameCurrent =
              !session.isDaily() && session.getLevel().levelNumber === lvNum;
            if (!isSameCurrent && !confirmSwitchWithStreak(`main:${lvNum}`)) return;
            loungeOpen = false;
            activeModal = 'none';
            session.loadMainLevel(lvNum);
            resetStageView();
          },
          onLaunchDaily: () => {
            if (!session.isDailyUnlocked()) {
              api.showToast?.({ title: GAME_COPY.toastDailyLocked, icon: 'none' });
              return;
            }
            if (!session.isDaily() && !confirmSwitchWithStreak('daily')) return;
            loungeOpen = false;
            activeModal = 'none';
            session.loadDailyEndgame();
            resetStageView();
          },
          onClose: () => {
            activeModal = 'none';
          },
        },
        activeButtons
      );
    } else if (activeModal === 'checkin') {
      renderWxCheckInModal(
        {
          ctx: screenCtx,
          metrics,
          session,
          onClaim: async () => {
            const res = await session.claimDailyCheckIn();
            if (res.ok) {
              if (!mediaAudio.playVictoryChime()) sound.playVictoryFanfare();
              api.vibrateShort?.({ type: 'light' });
            }
            api.showToast?.({ title: res.message, icon: res.ok ? 'success' : 'none' });
          },
          onClose: () => {
            activeModal = 'none';
          },
        },
        activeButtons
      );
    } else if (activeModal === 'archive') {
      renderWxArchiveModal(
        {
          ctx: screenCtx,
          metrics,
          session,
          stampPage: archiveStampPage,
          onChangeStampPage: (p) => {
            archiveStampPage = p;
          },
          onSelectStampCat: (catId) => {
            if (session.setSelectedStampCatId(catId)) {
              const spec = getLoungeCatSpec(catId);
              api.showToast?.({
                title: GAME_COPY.stampEquippedToast(spec.name),
                icon: 'none',
              });
            }
          },
          onClose: () => {
            activeModal = 'none';
          },
        },
        activeButtons
      );
    }
  };

  const renderCompositeFrame = (now: number): void => {
    const dtSec = Math.min(0.05, Math.max(0.001, (now - lastCompositeMs) / 1000));
    lastCompositeMs = now;
    if (restartArmedUntilMs > 0 && now > restartArmedUntilMs) {
      restartArmedUntilMs = 0;
    }

    screenCtx.save();
    screenCtx.setTransform(metrics.pixelRatio, 0, 0, metrics.pixelRatio, 0, 0);
    activeButtons = [];

    if (petRoomOpen) {
      ensureWxPetArtLoaded();
      petRenderer.renderFrame(dtSec);
      renderWxPetRoom(
        {
          ctx: screenCtx,
          metrics,
          session,
          petCanvas,
          selectedLoungeCatId,
          guestPreviewCatId: wxGuestPreviewCatId,
          petRailPage,
          onBack: () => {
            wxGuestPreviewCatId = null;
            petRoomOpen = false;
            loungeOpen = true;
            mediaAudio.setPetRoomAmbience(false);
            petRenderer.setCat(selectedLoungeCatId);
            loungeRenderer.setCat(selectedLoungeCatId);
          },
          onToggleMute: toggleMasterMute,
          onSharePolaroid: (catId) => {
            const summary = session.getStationArchiveSummary();
            const art = petRenderer.getPosterArtForCat(catId);
            const d = new Date();
            const dateText = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const query = `cat=${encodeURIComponent(catId)}`;
            void shareOrSaveWxCatPolaroid(
              api,
              {
                catId,
                catImage: art.catImage,
                bgImage: art.bgImage,
                miniProgramCodeImage: wxMiniProgramCodeImg,
                stationRankTitle: summary.rank.title,
                completedMainCount: summary.completedMainCount,
                dateText,
                platform: 'wechat-game',
              },
              query
            ).then((outcome) => {
              if (outcome === 'failed') {
                api.showToast?.({ title: '生成分享卡失败，请稍后再试', icon: 'none' });
              }
            });
          },
          onAdoptAndPlay: () => {
            wxGuestPreviewCatId = null;
            petRoomOpen = false;
            mediaAudio.setPetRoomAmbience(false);
            petRenderer.setCat(selectedLoungeCatId);
            enterMainCampaignFromHub();
          },
          onFeedTreat: async (catId) => {
            const res = await session.feedCatWithFishTreat(catId);
            if (!petRoomOpen || catId !== selectedLoungeCatId) return;
            const spec = getLoungeCatSpec(catId);
            if (res.consumed) {
              petRenderer.feedFishTreat();
              mediaAudio.playHappyMeow();
              api.vibrateShort?.({ type: 'light' });
              if (res.triggeredMilestone) {
                api.showToast?.({
                  title: `满心里程碑！小鱼干 +${res.triggeredMilestone.fishTreats}`,
                  icon: 'success',
                });
              } else if (res.justMaxedHeart) {
                api.showToast?.({
                  title: `「${spec.name}」满心解锁金边印章！`,
                  icon: 'success',
                });
              }
            } else if (res.reason === 'already_maxed') {
              api.showToast?.({
                title: GAME_COPY.petFeedMaxed,
                icon: 'none',
              });
            } else {
              api.showToast?.({
                title:
                  res.reason === 'storage_unavailable'
                    ? '暂时无法保存，稍后再试'
                    : GAME_COPY.petFeedEmpty,
                icon: 'none',
              });
            }
          },
          onSelectCat: (catId) => {
            wxGuestPreviewCatId = null;
            selectedLoungeCatId = catId;
            session.setFeaturedCat(catId);
            petRenderer.setCat(catId);
            loungeRenderer.setCat(catId);
            mediaAudio.playHappyMeow();
          },
          onTapLockedCat: (cat) => {
            const hint =
              cat.exclusiveSource === 'checkin_day7'
                ? GAME_COPY.petUnlockCheckIn
                : cat.unlockDailyClears !== undefined
                  ? `${GAME_COPY.petUnlockMain(cat.unlockCompletedLevels)}或${GAME_COPY.petUnlockDaily(cat.unlockDailyClears)}`
                  : GAME_COPY.petUnlockMain(cat.unlockCompletedLevels);
            api.showToast?.({ title: `${cat.name}：${hint}`, icon: 'none' });
          },
          onChangePage: (page) => {
            petRailPage = page;
          },
        },
        activeButtons
      );
      screenCtx.restore();
      return;
    }

    if (loungeOpen) {
      loungeRenderer.setContainerSkin(session.getSelectedContainer());
      loungeRenderer.renderFrame(dtSec);
      renderWxHomeHub(
        {
          ctx: screenCtx,
          metrics,
          layout: homeLayout,
          gameTitle: GAME_TITLE,
          session,
          loungeCanvas,
          onOpenArchive: () => {
            archiveStampPage = 0;
            activeModal = 'archive';
          },
          onOpenCheckIn: () => {
            activeModal = 'checkin';
          },
          onToggleMute: toggleMasterMute,
          onStartPlay: () => {
            enterMainCampaignFromHub();
          },
          onOpenLevels: () => {
            selectedChapterId = getLevelChapter(session.getHomeMainLevelNumber()).id;
            activeModal = 'levels';
          },
          onStartDaily: () => {
            if (!session.isDailyUnlocked()) {
              api.showToast?.({ title: GAME_COPY.toastDailyLocked, icon: 'none' });
              return;
            }
            if (!session.isDaily() && !confirmSwitchWithStreak('daily')) return;
            loungeOpen = false;
            activeModal = 'none';
            session.loadDailyEndgame();
            resetStageView();
          },
          onOpenContainers: () => {
            session.markUnlockedSkinsSeen();
            activeModal = 'containers';
          },
          onOpenPetRoom: () => {
            session.markUnlockedCatsSeen();
            ensureWxPetArtLoaded();
            mediaAudio.setPetRoomAmbience(true);
            petRenderer.setCat(selectedLoungeCatId);
            const activeIdx = LOUNGE_CATS.findIndex((c) => c.id === selectedLoungeCatId);
            petRailPage = activeIdx >= 0 ? Math.floor(activeIdx / 4) : 0;
            petRoomOpen = true;
          },
          onOpenAgeNotice: () => {
            if (typeof api.showModal === 'function') {
              api.showModal({
                title: WX_AGE_NOTICE_TITLE,
                content: WX_AGE_NOTICE_CONTENT,
                showCancel: false,
                confirmText: '知道了',
              });
              return;
            }
            api.showToast?.({
              title: `${WX_AGE_NOTICE_TITLE}：适合 8 周岁及以上用户`,
              icon: 'none',
            });
          },
          onTapWriteLockNotice: () => {
            api.showToast?.({
              title: '读取本地存档受限，已开启只读保护防止覆盖原进度',
              icon: 'none',
            });
          },
        },
        activeButtons
      );
      if (activeModal !== 'none') {
        renderActiveAuxModal();
      }
      screenCtx.restore();
      return;
    }

    // 局内棋盘画面：统一暖工作室纸面背景 + 透明感无框顶栏 + 棋盘 + 克制底部 3 键道具胶囊
    renderer.renderFrame(now);
    drawWarmStudioBg(screenCtx, metrics.windowWidth, metrics.windowHeight);

    const boardSize = boardHost.getLogicalSize();
    screenCtx.drawImage(
      boardCanvas as unknown as CanvasImageSource,
      0,
      boardOffsetY,
      boardSize.width,
      boardSize.height
    );

    const hudParams = {
      ctx: screenCtx,
      metrics,
      hudBarH,
      session,
      loungeOpen,
      restartArmed: restartArmedUntilMs > now,
      restartWarnStreak: session.shouldWarnWinStreakBreak(),
      hasRewardedAdUnit: Boolean(rewardedAdUnitId),
      nowMs: now,
      onToggleMute: toggleMasterMute,
      onOpenHome: () => {
        if (session.getState().status !== 'playing') return;
        mediaAudio.stopAllTransient();
        selectedLoungeCatId = session.getFeaturedCatId();
        loungeRenderer.setCat(selectedLoungeCatId);
        activeModal = 'none';
        loungeOpen = true;
      },
      onRestartTap: () => {
        const st = session.getState();
        const warnStreak = session.shouldWarnWinStreakBreak();
        if (
          (warnStreak || (st.status === 'playing' && st.moveCount > 0)) &&
          restartArmedUntilMs <= Date.now()
        ) {
          restartArmedUntilMs = Date.now() + 2600;
          return;
        }
        restartArmedUntilMs = 0;
        session.restartCurrentLevel();
        resetStageView();
      },
      onUndoTap: () => {
        executeWxPropAction('undo');
      },
      onRewindBoxTap: () => {
        executeWxPropAction('swap');
      },
      onHintTap: () => {
        executeWxPropAction('hint');
      },
    };

    renderWxTopHud(hudParams, activeButtons);
    renderWxBottomPropDock(hudParams, activeButtons);

    const st = session.getState();
    const terminalVisible = terminalOverlay.isOverlayVisible(
      session.getSessionId(),
      st.status,
      now
    );

    if ((st.status === 'won' || st.status === 'lost') && terminalVisible) {
      activeModal = 'none';
      activeButtons = [];

      if (st.status === 'won') {
        const snapshot = session.getLastVictorySnapshot();
        if (snapshot && cachedReceiptSessionId !== session.getSessionId()) {
          cachedReceiptSessionId = session.getSessionId();
          cachedReceiptModel = snapshot.receipt;
          receiptPreviewCacheKey = '';
        }
        const activeReceipt = cachedReceiptModel ?? snapshot?.receipt ?? null;

        if (receiptPreviewOpen && activeReceipt) {
          renderWxReceiptModal(
            {
              ctx: screenCtx,
              metrics,
              receiptImage: ensureReceiptPreviewImage(activeReceipt),
              busy: receiptShareBusy,
              onShare: () => {
                if (receiptShareBusy) return;
                receiptShareBusy = true;
                const challengeToken = session.buildCurrentChallengeToken('versus');
                const entranceQuery = challengeToken
                  ? `challenge=${encodeURIComponent(challengeToken)}`
                  : undefined;
                void shareOrSaveWxReceipt(
                  api,
                  {
                    ...activeReceipt,
                    platform: 'wechat-game',
                    miniProgramCodeImage: wxMiniProgramCodeImg,
                  },
                  entranceQuery
                ).then(
                  (outcome) => {
                    receiptShareBusy = false;
                    if (outcome === 'failed') {
                      api.showToast?.({
                        title: '晒单暂不可用，可点右上角转发战绩',
                        icon: 'none',
                      });
                    }
                  },
                  () => {
                    receiptShareBusy = false;
                  }
                );
              },
              onClose: () => {
                receiptPreviewOpen = false;
              },
            },
            activeButtons
          );
        } else {
          renderWxVictoryModal(
            {
              ctx: screenCtx,
              metrics,
              snapshot,
              activeStampCatId: session.getSelectedStampCatId(),
              onEquipSkin: (skinId: ContainerSkinId) => {
                if (session.selectContainerSkin(skinId)) {
                  renderer.setContainerSkin(skinId);
                  loungeRenderer.setContainerSkin(skinId);
                  if (cachedReceiptModel) {
                    cachedReceiptModel = { ...cachedReceiptModel, containerSkin: skinId };
                    receiptPreviewCacheKey = '';
                  }
                  api.showToast?.({ title: '已换上新容器', icon: 'success' });
                }
              },
              onEquipStampCat: (catId: LoungeCatId) => {
                if (session.setSelectedStampCatId(catId)) {
                  session.setFeaturedCat(catId);
                  selectedLoungeCatId = catId;
                  loungeRenderer.setCat(catId);
                  if (cachedReceiptModel) {
                    const heart = session.getCatHeartStatus(catId);
                    cachedReceiptModel = {
                      ...cachedReceiptModel,
                      featuredCatId: catId,
                      stampCatId: catId,
                      stampMaxedHeart: heart.maxed,
                    };
                    receiptPreviewCacheKey = '';
                  }
                  api.showToast?.({ title: '已换上新猫猫印章', icon: 'success' });
                }
              },
              onShareReceipt: () => {
                if (!activeReceipt) return;
                receiptPreviewOpen = true;
              },
              onNextLevel: () => {
                session.advanceAfterVictory();
                resetStageView();
              },
            },
            activeButtons
          );
          screenCtx.save();
          screenCtx.translate(0, boardOffsetY);
          renderer.drawConfettiOverlay(screenCtx, now);
          screenCtx.restore();
        }
      } else {
        const allChoices = reviveCache.getChoices(
          session.getSessionId(),
          session.getStateVersion(),
          st.status,
          () => resolveWechatExecutableReviveChoices(session, Boolean(rewardedAdUnitId))
        );
        renderWxDeadEndModal(
          {
            ctx: screenCtx,
            metrics,
            session,
            allChoices,
            hasRewardedAdUnit: Boolean(rewardedAdUnitId),
            adBusy: rewardedVideo.isInFlight(),
            retryArmed: deadEndRetryArmed,
            onRewindBox: () => {
              executeWxPropAction('swap');
            },
            onSelectRevive: async (placement, isFreeOnce) => {
              if (!rewardedAdUnitId) {
                const res = await session.usePropWithAllowanceOrCost('revive', Date.now());
                if (res.applied && res.transition) {
                  handleTransition(res.transition);
                  if (res.costKind === 'fish') {
                    renderer.triggerTransientPill(GAME_COPY.toastFishSpentRevive);
                  }
                } else {
                  api.showToast?.({
                    title:
                      res.reason === 'no_treats'
                        ? GAME_COPY.toastFishInsufficient
                        : GAME_COPY.deadEndReviveFailed,
                    icon: 'none',
                  });
                }
                return;
              }
              if (isFreeOnce) {
                const r = await session.commitDirectPlacement(placement, Date.now(), false);
                if (r.applied && r.transition) {
                  handleTransition(r.transition);
                } else {
                  api.showToast?.({ title: GAME_COPY.deadEndReviveFailed, icon: 'none' });
                }
                return;
              }
              void executeWxPureIaaPlacement(
                placement,
                '看完视频才可领奖续玩',
                '视频加载失败，请重试或重玩',
                GAME_COPY.toastDailyQuotaEmpty
              );
            },
            onShareHelp: () => {
              triggerWxShareCard({ mode: 'help' });
            },
            onRetryTap: () => {
              if (session.shouldWarnWinStreakBreak() && !deadEndRetryArmed) {
                deadEndRetryArmed = true;
                api.showToast?.({
                  title: `再点一次将断掉 ${session.getWinStreak()} 连胜`,
                  icon: 'none',
                });
                return;
              }
              deadEndRetryArmed = false;
              session.restartCurrentLevel();
              resetStageView();
            },
          },
          activeButtons
        );
      }
    } else if (activeModal !== 'none') {
      renderActiveAuxModal();
    }

    screenCtx.restore();
  };

  api.onTouchStart((e) => {
    const touch = e.changedTouches?.[0] ?? e.touches?.[0];
    if (!touch) return;
    touchInteractionActive = true;
    sound.unlock();
    mediaAudio.unlock();
    const { clientX, clientY } = touch;

    for (const btn of activeButtons) {
      if (
        clientX >= btn.x &&
        clientX <= btn.x + btn.w &&
        clientY >= btn.y &&
        clientY <= btn.y + btn.h
      ) {
        btn.action();
        return;
      }
    }

    if (petRoomOpen) {
      petRenderer.handlePointerDown(clientX, clientY);
      return;
    }

    if (loungeOpen && activeModal === 'none') {
      loungeRenderer.handlePointerDown(clientX, clientY);
      return;
    }

    if (activeModal !== 'none') return;
    const st = session.getState();
    if (st.status !== 'playing') return;

    if (renderer.hitTestReserveQueue(clientX, clientY)) {
      sound.playTone(460, 560, 0.06, 0.08);
      renderer.setInspectedDock(null);
      renderer.setReserveOpen(!renderer.isReserveOpen());
      return;
    }

    if (renderer.isReserveOpen()) {
      renderer.setReserveOpen(false);
      return;
    }

    const dockIdx = renderer.hitTestDock(clientX, clientY);
    if (dockIdx !== null) {
      sound.playTone(480, 540, 0.05, 0.08);
      renderer.setInspectedDock(renderer.getInspectedDock() === dockIdx ? null : dockIdx);
      return;
    }

    const candIdx = renderer.hitTestCandidateBox(clientX, clientY);
    if (candIdx !== null) {
      renderer.setInspectedDock(null);
      const out = session.openCandidateBox(candIdx, Date.now());
      handleTransition(out);
      return;
    }

    const cell = renderer.hitTestGridCell(clientX, clientY);
    if (!cell) {
      renderer.setInspectedDock(null);
      return;
    }

    renderer.setInspectedDock(null);
    const out = session.tapGridCell(cell.x, cell.y, Date.now());
    handleTransition(out);
  });

  api.onTouchMove?.((e) => {
    const touch = e.changedTouches?.[0] ?? e.touches?.[0];
    if (!touch) return;
    if (petRoomOpen) {
      petRenderer.handlePointerMove(touch.clientX, touch.clientY);
      return;
    }
    if (!loungeOpen || activeModal !== 'none') return;
    loungeRenderer.handlePointerMove(touch.clientX, touch.clientY);
  });

  api.onTouchEnd?.((e) => {
    if (!e?.touches || e.touches.length === 0) {
      touchInteractionActive = false;
    }
    runtimeGuards.notifyIdle();
    if (petRoomOpen) {
      petRenderer.handlePointerUp();
      return;
    }
    if (!loungeOpen) return;
    loungeRenderer.handlePointerUp();
  });

  api.onTouchCancel?.(() => {
    touchInteractionActive = false;
    runtimeGuards.notifyIdle();
    if (petRoomOpen) {
      petRenderer.handlePointerCancel();
      return;
    }
    if (!loungeOpen) return;
    loungeRenderer.handlePointerCancel();
  });

  const frameLoop = new CompositeFrameLoop({
    requestAnimationFrame: (cb) => requestAnimationFrame(cb),
    cancelAnimationFrame: (id) => cancelAnimationFrame(id),
    now: () => Date.now(),
    isHidden: () => boardHost.isHidden(),
    onVisibilityChange: (cb) => boardHost.onVisibilityChange(cb),
    onResume: () => {
      renderer.resetFrameClock();
    },
    onFrame: (nowMs) => {
      renderCompositeFrame(nowMs);
    },
  });
  frameLoop.start();

  return {
    stop: () => {
      frameLoop.stop();
      runtimeGuards.dispose();
      mediaAudio.destroy();
      sound.destroy();
    },
  };
}

if (typeof wx !== 'undefined') {
  bootstrapWechatGame(wx).catch((err: unknown) => {
    logWxRuntimeError(wx, 'wx_bootstrap_failed', err);
    wx.showToast?.({ title: '启动遇到问题，请重进小游戏', icon: 'none' });
  });
}
