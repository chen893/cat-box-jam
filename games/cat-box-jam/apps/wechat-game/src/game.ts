import {
  encodeChallengeToken,
  getLevelChapter,
  getLoungeCatSpec,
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
  parseWechatInboundQuery,
  TerminalOverlayDelayController,
} from './wechat-runtime.ts';
import {
  createWxBoardHost,
  exportAndSaveWxReceipt,
  readWxHostMetrics,
  setupWxShareMenu,
  shareOrSaveWxCatPolaroid,
  WxMediaAudioBridge,
  WxMinimalSoundBridge,
  WxRewardedVideoManager,
  WxStorageAdapter,
} from './wx-adapter.ts';
import { renderWxCheckInModal } from './wx-checkin.ts';
import { renderWxArchiveModal, renderWxGiftsModal } from './wx-gifts.ts';
import { computeWxHomeHubLayout, renderWxHomeHub } from './wx-home-hub.ts';
import { renderWxBottomPropDock, renderWxTopHud } from './wx-hud.ts';
import { renderWxLevelSelectModal } from './wx-level-select.ts';
import {
  renderWxContainerModal,
  renderWxDeadEndModal,
  renderWxVictoryModal,
} from './wx-modals.ts';
import { renderWxPetRoom } from './wx-pet-room.ts';
import type { WxCanvas, WxGameGlobal } from './wx-types.ts';
import { drawWarmStudioBg, type HitRect } from './wx-ui-types.ts';

/**
 * 游戏主标题：需与微信公众平台最终注册的小程序名称保持 100% 一致
 */
const GAME_TITLE = '猫猫钻纸箱';

declare const __WX_REWARDED_AD_UNIT_ID__: string;
const REWARDED_AD_UNIT_ID =
  typeof __WX_REWARDED_AD_UNIT_ID__ === 'string' ? __WX_REWARDED_AD_UNIT_ID__.trim() : '';

type ActiveModalKind =
  | 'none'
  | 'containers'
  | 'levels'
  | 'checkin'
  | 'gifts'
  | 'archive';

function buildReceiptPreviewCanvas(
  api: WxGameGlobal,
  receipt: SessionReceiptModel,
  miniProgramCodeImage: CanvasImageSource | null
): WxCanvas | null {
  try {
    const off = api.createCanvas();
    off.width = RECEIPT_WIDTH;
    off.height = RECEIPT_HEIGHT;
    const ctx = off.getContext('2d');
    if (!ctx) return null;
    drawCatExpressReceipt(ctx, {
      ...receipt,
      platform: 'wechat-game',
      miniProgramCodeImage,
    });
    return off;
  } catch {
    return null;
  }
}

export interface WechatGameBootstrapHandle {
  stop: () => void;
}

/**
 * 微信小游戏交付壳（零 DOM、直入无框暖绘本主页、全模块化纯 Canvas UI）
 */
export async function bootstrapWechatGame(
  api: WxGameGlobal
): Promise<WechatGameBootstrapHandle> {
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
    policy: REWARDED_AD_UNIT_ID
      ? WECHAT_GAME_PLATFORM_POLICY
      : {
          ...WECHAT_GAME_PLATFORM_POLICY,
          reviveGateMode: 'daily_quota',
          dailyFreeReviveQuota: 3,
        },
  });
  const sound = new WxMinimalSoundBridge(api);
  const mediaAudio = new WxMediaAudioBridge(api);
  boardHost.onVisibilityChange(() => {
    mediaAudio.setHidden(boardHost.isHidden());
  });
  const rewardedVideo = new WxRewardedVideoManager(api);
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
    onNuzzleMeow: (_cat, chonk) => {
      mediaAudio.playHappyMeow(chonk);
      api.vibrateShort?.({ type: 'light' });
    },
  });
  let selectedLoungeCatId: LoungeCatId = session.getFeaturedCatId();
  let wxGuestPreviewCatId: LoungeCatId | null = null;
  loungeRenderer.setCat(selectedLoungeCatId);
  loungeRenderer.setContainerSkin(session.getSelectedContainer());

  // 独立全屏撸猫室画布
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
      if (step === 2 && mediaAudio.playPetTrill()) return;
      sound.playTone(460 + step * 65, 520 + step * 75, 0.08, 0.08);
    },
    onClimaxMeow: (cat) => {
      session.recordCatPetCompletion(cat.id);
      mediaAudio.playHappyMeow('normal');
      api.vibrateShort?.({ type: 'light' });
    },
    onNuzzle: () => {
      mediaAudio.playPetNuzzle();
    },
  });
  petRenderer.setCat(selectedLoungeCatId);

  let activeButtons: HitRect[] = [];
  // 打开小游戏直接落点在无框绘本主页（零冗余 8+ 开屏页），点主钮进入关卡
  let loungeOpen = true;
  let petRoomOpen = false;
  let petRailPage = 0;
  let activeModal: ActiveModalKind = 'none';
  let selectedChapterId = 1;
  let archiveStampPage = 0;
  let restartArmedUntilMs = 0;
  let deadEndRetryArmed = false;
  let lastCompositeMs = Date.now();
  let cachedReceiptSessionId = -1;
  let cachedReceiptModel: SessionReceiptModel | null = null;
  let cachedReceiptCanvas: WxCanvas | null = null;

  // 启动即预热小程序太阳码 + 按需加载厚涂撸猫位图
  const wxPetAssets: PetArtAssets = { bg: null, hand: null, cats: {} };
  let wxMiniProgramCodeImg: CanvasImageSource | null = null;
  let wxPetArtStarted = false;

  const preloadWxMiniProgramCode = (): void => {
    if (typeof api.createImage !== 'function') return;
    const tryLoadCode = (src: string, fallbackSrc?: string): void => {
      try {
        const img = api.createImage?.();
        if (!img) return;
        img.onload = () => {
          wxMiniProgramCodeImg = img as unknown as CanvasImageSource;
          if (cachedReceiptModel) {
            cachedReceiptCanvas = buildReceiptPreviewCanvas(
              api,
              cachedReceiptModel,
              wxMiniProgramCodeImg
            );
          }
        };
        img.onerror = () => {
          if (fallbackSrc) tryLoadCode(fallbackSrc);
        };
        img.src = src;
      } catch {
        // 静默回退预留章
      }
    };
    tryLoadCode('media/wx_miniprogram_code.jpg', 'media/wx_miniprogram_code.png');
  };
  preloadWxMiniProgramCode();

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
  // 主页静默预热撸猫素材，切进撸猫室瞬间零闪烁
  ensureWxPetArtLoaded();

  const refreshCachedReceipt = (receipt: SessionReceiptModel): void => {
    cachedReceiptModel = receipt;
    cachedReceiptCanvas = buildReceiptPreviewCanvas(api, receipt, wxMiniProgramCodeImg);
  };

  const resetStageView = (): void => {
    activeModal = 'none';
    restartArmedUntilMs = 0;
    deadEndRetryArmed = false;
    cachedReceiptSessionId = -1;
    cachedReceiptModel = null;
    cachedReceiptCanvas = null;
    reviveCache.clear();
    terminalOverlay.reset();
    renderer.setContainerSkin(session.getSelectedContainer());
    const ch = session.getActiveChallenge();
    renderer.setChallengeBanner(
      ch
        ? ch.mode === 'help'
          ? '好友求助破局 · 过关双倍送小鱼干'
          : ch.targetMoves
            ? `好友战书：目标 ≤ ${ch.targetMoves} 步过关`
            : '好友同盘面挑战 · 过关领小鱼干赏金'
        : null
    );
    renderer.setMechanicHintBanner(session.getActiveMechanicHint());
    renderer.setState(session.getState(), { resetFx: true });
    const dispatch = session.getDispatchBannerInfo();
    renderer.triggerDispatchBanner(
      dispatch.title,
      dispatch.badgeLabel,
      dispatch.accentHex
    );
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

  const triggerWxShareCard = (opts: { mode: 'gift' | 'versus' | 'help' }): void => {
    if (typeof api.shareAppMessage !== 'function') {
      api.showToast?.({ title: '请点击右上角“···”转发给好友', icon: 'none' });
      return;
    }
    const payload =
      opts.mode === 'gift'
        ? buildWechatSharePayload({
            gameTitle: GAME_TITLE,
            isDaily: false,
            levelNumber: session.getLevel().levelNumber,
            completedMainCount: session.getCompletedMainCount(),
            stationCode: session.getShareGiftStatus().stationCode,
          })
        : buildWechatSharePayload({
            gameTitle: GAME_TITLE,
            isDaily: session.isDaily(),
            levelNumber: session.getLevel().levelNumber,
            completedMainCount: session.getCompletedMainCount(),
            stationCode: session.getShareGiftStatus().stationCode,
            challengeToken: session.buildCurrentChallengeToken(opts.mode),
          });
    try {
      api.shareAppMessage(payload);
    } catch {
      api.showToast?.({ title: '请点击右上角“···”转发给好友', icon: 'none' });
    }
  };

  const applyWxInboundQuery = (rawQuery?: Record<string, string> | null): void => {
    const parsed = parseWechatInboundQuery(rawQuery);
    if (!parsed.challenge && !parsed.gift && !parsed.catId) return;

    if (parsed.gift) {
      const giftRes = session.redeemFriendGiftCode(parsed.gift);
      if (giftRes.ok && !parsed.catId) {
        api.showToast?.({ title: giftRes.message, icon: 'success' });
      }
    }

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
          ? `特邀云吸猫：试撸好友的「${spec.name}」`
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
          title:
            res.payload.mode === 'help'
              ? '收到好友求助 · 破局送小鱼干'
              : '收到好友战书 · 过关送小鱼干',
          icon: 'none',
        });
      }
    }
  };

  try {
    applyWxInboundQuery(api.getLaunchOptionsSync?.()?.query);
  } catch {
    // 静默忽略非标准启动参数
  }
  onForegroundQueryHandler = (query) => {
    if (query) {
      try {
        applyWxInboundQuery(query);
      } catch {
        // ignore
      }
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
      stationCode: session.getShareGiftStatus().stationCode,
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
    if (out.mechanicHintCleared) renderer.setMechanicHintBanner(null);
    if (out.clutchJustTriggered) renderer.triggerClutchBadge();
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
      if (REWARDED_AD_UNIT_ID) {
        rewardedVideo.preload(REWARDED_AD_UNIT_ID);
      }
    }
    if (out.victorySnapshot) {
      reviveCache.clear();
      renderer.triggerVictoryCelebration(out.victorySnapshot.fishTreatsEarned);
      cachedReceiptSessionId = session.getSessionId();
      refreshCachedReceipt(out.victorySnapshot.receipt);
      terminalOverlay.schedule('won', session.getSessionId(), nowMs, finishingAnimEndMs);
    }

    if (out.vibratePattern) {
      api.vibrateShort?.({ type: 'light' });
    }
    for (const ev of out.events) {
      if (ev.type === 'cat_slid_out' || ev.type === 'buffer_cat_entered_box') {
        if (!mediaAudio.playCatHop()) sound.playTone(460, 680, 0.16);
      } else if (
        ev.type === 'cat_blocked_bump' ||
        ev.type === 'slots_full_need_match' ||
        ev.type === 'buffer_cat_rejected'
      ) {
        if (!mediaAudio.playBlockedBump()) sound.playTone(170, 62, 0.12, 0.18);
      } else if (ev.type === 'cat_sleeping_tapped' || ev.type === 'cat_taped_tapped') {
        if (!mediaAudio.playPetNuzzle()) sound.playTone(240, 195, 0.1, 0.09);
      } else if (ev.type === 'cat_tape_peeled') {
        if (!mediaAudio.playBoxSeal('standard_carton')) sound.playTone(460, 740, 0.12, 0.12);
      } else if (
        ev.type === 'cat_woke_up' ||
        ev.type === 'paper_bag_revealed' ||
        ev.type === 'tray_evacuated' ||
        ev.type === 'move_undone'
      ) {
        if (!mediaAudio.playPetTrill()) sound.playTone(420, 760, 0.12, 0.1);
      } else if (ev.type === 'box_sealed') {
        if (!mediaAudio.playBoxSeal(session.getSelectedContainer())) {
          sound.playTone(320, 880, 0.18, 0.16);
        }
      } else if (ev.type === 'warning_triggered' && REWARDED_AD_UNIT_ID) {
        rewardedVideo.preload(REWARDED_AD_UNIT_ID);
      } else if (ev.type === 'game_won') {
        renderer.triggerVictoryConfetti();
        mediaAudio.playVictoryChime();
      }
    }
    if (out.maxComboInBatch >= 2) {
      renderer.triggerComboPopup(out.maxComboInBatch);
    }
  };

  const executeWxPureIaaPlacement = (
    placement: AdPlacement,
    notEndedToast: string,
    errorToast: string,
    exhaustedQuotaToast: string
  ): void => {
    if (!session.canExecutePlacement(placement)) {
      renderer.triggerTransientPill('当前盘面暂不可执行此操作');
      return;
    }

    if (!REWARDED_AD_UNIT_ID) {
      const rem = session.getDailyReviveQuotaRemaining();
      if (rem <= 0) {
        renderer.triggerTransientPill(exhaustedQuotaToast);
        api.showToast?.({ title: exhaustedQuotaToast, icon: 'none' });
        return;
      }
      const r = session.commitDirectPlacement(placement, Date.now(), true);
      if (r.applied && r.transition) {
        handleTransition(r.transition);
      } else if (r.applied) {
        renderer.setTutorialTarget(session.computeTutorialGuide());
      }
      return;
    }

    if (rewardedVideo.isInFlight()) return;
    const sid = session.getSessionId();
    const sv = session.getStateVersion();
    void rewardedVideo.show(REWARDED_AD_UNIT_ID).then((adRes) => {
      if (adRes.busy) return;
      if (session.getSessionId() !== sid || session.getStateVersion() !== sv) return;
      if (!adRes.ended) {
        api.showToast?.({
          title: adRes.error ? errorToast : notEndedToast,
          icon: 'none',
        });
        return;
      }
      const r = session.commitDirectPlacement(placement, Date.now(), false);
      if (r.applied && r.transition) {
        handleTransition(r.transition);
      } else if (r.applied) {
        renderer.setTutorialTarget(session.computeTutorialGuide());
      } else {
        api.showToast?.({ title: '当前方案暂不可用，请重玩', icon: 'none' });
      }
    });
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
              api.showToast?.({ title: `已换用：${skinName}`, icon: 'none' });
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
            loungeOpen = false;
            activeModal = 'none';
            session.loadMainLevel(lvNum);
            resetStageView();
          },
          onLaunchDaily: () => {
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
          onClaim: () => {
            const res = session.claimDailyCheckIn();
            if (res.ok) {
              mediaAudio.playVictoryChime();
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
    } else if (activeModal === 'gifts') {
      renderWxGiftsModal(
        {
          ctx: screenCtx,
          metrics,
          session,
          onShareGiftCard: () => {
            triggerWxShareCard({ mode: 'gift' });
            const claimRes = session.claimDirectShareGift();
            if (claimRes.ok) {
              mediaAudio.playVictoryChime();
              api.vibrateShort?.({ type: 'light' });
              const shortTitle = claimRes.unlockedCat
                ? `分享成功！获得「${claimRes.unlockedCat.name}」`
                : claimRes.unlockedSkin
                  ? `分享成功！获得「${claimRes.unlockedSkin.name}」`
                  : `分享成功！小鱼干 +${claimRes.fishTreatsAdded ?? 0}`;
              api.showToast?.({ title: shortTitle, icon: 'success' });
            }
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
              api.showToast?.({ title: `面单印章已换为：${spec.name}`, icon: 'none' });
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
            const giftStatus = session.getShareGiftStatus();
            const art = petRenderer.getPosterArtForCat(catId);
            const d = new Date();
            const dateText = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const query = `cat=${encodeURIComponent(catId)}&gift=${encodeURIComponent(giftStatus.stationCode)}`;
            void shareOrSaveWxCatPolaroid(
              api,
              {
                catId,
                catImage: art.catImage,
                bgImage: art.bgImage,
                miniProgramCodeImage: wxMiniProgramCodeImg,
                stationRankTitle: summary.rank.title,
                completedMainCount: summary.completedMainCount,
                stationCode: giftStatus.stationCode,
                dateText,
                platform: 'wechat-game',
              },
              query
            ).then((outcome) => {
              if (outcome === 'failed') {
                api.showToast?.({ title: '生成分享卡失败，请稍后重试', icon: 'none' });
              }
            });
          },
          onAdoptAndPlay: () => {
            wxGuestPreviewCatId = null;
            petRoomOpen = false;
            loungeOpen = false;
            mediaAudio.setPetRoomAmbience(false);
            petRenderer.setCat(selectedLoungeCatId);
          },
          onFeedTreat: (catId) => {
            const res = session.feedCatWithFishTreat(catId);
            const spec = getLoungeCatSpec(catId);
            if (res.consumed) {
              petRenderer.feedFishTreat();
              mediaAudio.playHappyMeow('normal');
              api.vibrateShort?.({ type: 'light' });
              if (res.triggeredMilestone) {
                api.showToast?.({
                  title: `满心里程碑！额外赠小鱼干 ×${res.triggeredMilestone.fishTreats}`,
                  icon: 'success',
                });
              } else if (res.justMaxedHeart) {
                api.showToast?.({
                  title: `「${spec.name}」满心解锁金边印章！`,
                  icon: 'success',
                });
              }
            } else {
              api.showToast?.({
                title: '小鱼干吃光啦，闯关或签到即可领取',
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
            mediaAudio.playHappyMeow('normal');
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
          onOpenGifts: () => {
            activeModal = 'gifts';
          },
          onToggleMute: toggleMasterMute,
          onStartPlay: () => {
            loungeOpen = false;
            activeModal = 'none';
            if (REWARDED_AD_UNIT_ID) {
              rewardedVideo.preload(REWARDED_AD_UNIT_ID);
            }
            const dispatch = session.getDispatchBannerInfo();
            renderer.triggerDispatchBanner(
              dispatch.title,
              dispatch.badgeLabel,
              dispatch.accentHex
            );
          },
          onOpenLevels: () => {
            const curLv = session.getLevel();
            if (!session.isDaily() && curLv.levelNumber > 0) {
              selectedChapterId = getLevelChapter(curLv.levelNumber).id;
            }
            activeModal = 'levels';
          },
          onStartDaily: () => {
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
            const unlockedList = session.getUnlockedLoungeCats();
            const activeIdx = unlockedList.findIndex((c) => c.id === selectedLoungeCatId);
            petRailPage = activeIdx >= 0 && unlockedList.length > 5 ? Math.floor(activeIdx / 4) : 0;
            petRoomOpen = true;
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

    screenCtx.drawImage(
      boardCanvas as unknown as CanvasImageSource,
      0,
      boardOffsetY,
      metrics.windowWidth,
      Math.max(320, metrics.windowHeight - boardOffsetY - propDockLayout.reservedBottomPx)
    );

    const hudParams = {
      ctx: screenCtx,
      metrics,
      hudBarH,
      session,
      loungeOpen,
      restartArmed: restartArmedUntilMs > now,
      restartWarnStreak: session.shouldWarnWinStreakBreak(),
      hasRewardedAdUnit: Boolean(REWARDED_AD_UNIT_ID),
      nowMs: now,
      onToggleMute: toggleMasterMute,
      onOpenHome: () => {
        if (session.getState().status !== 'playing') return;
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
        if (!session.canUndoLastMove()) {
          renderer.triggerTransientPill(
            session.getRemainingUndos() <= 0
              ? '本关撤回次数已用完（最多 2 次）'
              : '当前无可撤回的步数'
          );
          return;
        }
        executeWxPureIaaPlacement(
          'undo_move',
          '看完视频才可撤回上一步',
          '视频加载失败，请稍后重试',
          '今日限免道具额度已用完，明日刷新'
        );
      },
      onEvacuateTap: () => {
        const st = session.getState();
        if (!session.canEvacuateTray()) {
          renderer.triggerTransientPill(
            st.evacuateUsed >= st.maxEvacuate
              ? '本关移出次数已用完'
              : '猫垫为空时无需移出猫咪'
          );
          return;
        }
        executeWxPureIaaPlacement(
          'evacuate_two',
          '看完视频才可移出 2 猫',
          '视频加载失败，请稍后重试',
          '今日限免道具额度已用完，明日刷新'
        );
      },
      onHintTap: () => {
        const freeRes = session.requestFreeManualGuide();
        if (freeRes.granted && freeRes.guide) {
          renderer.setTutorialTarget(freeRes.guide);
          return;
        }
        if (freeRes.reason === 'no_move') {
          renderer.triggerTransientPill('当前盘面暂无推荐步');
          return;
        }
        if (!session.canRequestManualGuide()) {
          renderer.triggerTransientPill('当前盘面暂无可行指引，建议重开本关');
          return;
        }
        executeWxPureIaaPlacement(
          'hint_step',
          '看完视频才可获取指引',
          '视频加载失败，请稍后重试',
          '本局免费提示已用完，今日限免额度已满'
        );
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
          refreshCachedReceipt(snapshot.receipt);
        }
        renderWxVictoryModal(
          {
            ctx: screenCtx,
            metrics,
            snapshot,
            receiptCanvas: cachedReceiptCanvas,
            onEquipSkin: (skinId: ContainerSkinId) => {
              if (session.selectContainerSkin(skinId)) {
                renderer.setContainerSkin(skinId);
                loungeRenderer.setContainerSkin(skinId);
                if (cachedReceiptModel) {
                  refreshCachedReceipt({ ...cachedReceiptModel, containerSkin: skinId });
                }
                api.showToast?.({ title: '已换上新容器并更新面单', icon: 'success' });
              }
            },
            onEquipStampCat: (catId: LoungeCatId) => {
              if (session.setSelectedStampCatId(catId)) {
                session.setFeaturedCat(catId);
                selectedLoungeCatId = catId;
                loungeRenderer.setCat(catId);
                if (cachedReceiptModel) {
                  const heart = session.getCatHeartStatus(catId);
                  refreshCachedReceipt({
                    ...cachedReceiptModel,
                    featuredCatId: catId,
                    stampCatId: catId,
                    stampMaxedHeart: heart.maxed,
                  });
                }
                api.showToast?.({ title: '已换上新猫猫印章', icon: 'success' });
              }
            },
            onSaveReceipt: () => {
              const receiptToSave = cachedReceiptModel ?? snapshot?.receipt;
              if (receiptToSave) {
                void exportAndSaveWxReceipt(api, {
                  ...receiptToSave,
                  platform: 'wechat-game',
                  miniProgramCodeImage: wxMiniProgramCodeImg,
                });
              }
            },
            onChallengeFriend: () => {
              triggerWxShareCard({ mode: 'versus' });
            },
            onNextLevel: () => {
              session.advanceAfterVictory();
              resetStageView();
            },
          },
          activeButtons
        );
        renderer.drawConfettiOverlay(screenCtx, 0, boardOffsetY);
      } else {
        const allChoices = reviveCache.getChoices(
          session.getSessionId(),
          session.getStateVersion(),
          st.status,
          () => session.getExecutableReviveOptions()
        );
        renderWxDeadEndModal(
          {
            ctx: screenCtx,
            metrics,
            session,
            allChoices,
            hasRewardedAdUnit: Boolean(REWARDED_AD_UNIT_ID),
            adBusy: rewardedVideo.isInFlight(),
            retryArmed: deadEndRetryArmed,
            onSelectRevive: (placement, isFreeOnce, usesDailyQuotaFallback) => {
              if (isFreeOnce || usesDailyQuotaFallback) {
                const r = session.commitDirectPlacement(
                  placement,
                  Date.now(),
                  usesDailyQuotaFallback
                );
                if (r.applied && r.transition) {
                  handleTransition(r.transition);
                } else {
                  api.showToast?.({ title: '当前方案暂不可用，请重玩', icon: 'none' });
                }
                return;
              }
              executeWxPureIaaPlacement(
                placement,
                '看完视频才可领奖续玩',
                '视频加载失败，请重试或重玩',
                '今日限免救场额度已用完，请重玩本关'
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
    const touch = e.touches?.[0];
    if (!touch) return;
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

    if (renderer.hitTestSixthSlotUnlock(clientX, clientY)) {
      sound.playTone(540, 620, 0.06, 0.09);
      executeWxPureIaaPlacement(
        'preunlock_sixth_slot',
        '看完视频才可解锁第 6 垫',
        '视频加载失败，请稍后重试',
        '今日限免额度已用完，善用 5 格猫垫腾挪即可过关'
      );
      return;
    }

    if (renderer.hitTestSixthSlotBounds(clientX, clientY)) {
      sound.playTone(260, 210, 0.09, 0.09);
      renderer.triggerSixthSlotLockedHint();
      return;
    }

    const bufIdx = renderer.hitTestBufferSlot(clientX, clientY);
    if (bufIdx !== null) {
      const out = session.tapBufferCat(bufIdx, Date.now());
      handleTransition(out);
      return;
    }

    const cell = renderer.hitTestGridCell(clientX, clientY);
    if (!cell) return;

    const hitTunnel = st.tunnels.find(
      (t) => t.pos.x === cell.x && t.pos.y === cell.y
    );
    if (hitTunnel) {
      sound.playTone(280, 220, 0.09, 0.09);
      renderer.triggerTunnelTapFx(hitTunnel.id, hitTunnel.queue.length);
      return;
    }

    const out = session.tapGridCell(cell.x, cell.y, Date.now());
    handleTransition(out);
  });

  api.onTouchMove?.((e) => {
    const touch = e.touches?.[0];
    if (!touch) return;
    if (petRoomOpen) {
      petRenderer.handlePointerMove(touch.clientX, touch.clientY);
      return;
    }
    if (!loungeOpen || activeModal !== 'none') return;
    loungeRenderer.handlePointerMove(touch.clientX, touch.clientY);
  });

  api.onTouchEnd?.(() => {
    if (petRoomOpen) {
      petRenderer.handlePointerUp();
      return;
    }
    if (!loungeOpen) return;
    loungeRenderer.handlePointerUp();
  });

  api.onTouchCancel?.(() => {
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
    },
  };
}

if (typeof wx !== 'undefined') {
  void bootstrapWechatGame(wx);
}
