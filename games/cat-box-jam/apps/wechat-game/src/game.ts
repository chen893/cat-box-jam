import {
  encodeChallengeToken,
  getLevelChapter,
  getLoungeCatSpec,
  MAIN_LEVELS,
  parseChallengeToken,
  type AdPlacement,
  type ContainerSkinId,
  type LoungeCatId,
} from '@cat-box-jam/core';
import {
  BoardRenderer,
  CatLoungeRenderer,
  drawCatContainerBox,
  drawCatExpressReceipt,
  drawLoungeCatAvatar,
  PetCatRenderer,
  RECEIPT_HEIGHT,
  RECEIPT_WIDTH,
  roundRectPath,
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
import { renderWxBottomPropDock, renderWxTopHud } from './wx-hud.ts';
import { renderWxLevelSelectModal } from './wx-level-select.ts';
import {
  renderWxContainerModal,
  renderWxDeadEndModal,
  renderWxVictoryModal,
} from './wx-modals.ts';
import type { WxCanvas, WxGameGlobal } from './wx-types.ts';
import { drawFlameIcon, drawHeartIcon, type HitRect } from './wx-ui-types.ts';

/**
 * 游戏主标题：需与微信公众平台最终注册的小程序名称保持 100% 一致
 * （若启用备选名，需同步修改 packages/session/src/policy.ts 的 receiptFooterBrandText）
 */
const GAME_TITLE = '猫猫钻纸箱';

const HEALTH_ADVICE_LINE_1 = '抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。';
const HEALTH_ADVICE_LINE_2 = '适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。';

/**
 * 微信流量主激励视频位 ID：
 * 提审打包时通过环境变量 VITE_WX_REWARDED_AD_UNIT_ID=adunit-xxx 注入；
 * 首版未配置时优雅回退每日限免额度（3 次/日）并展示明确余量与耗尽提示，杜绝静默无响应按钮。
 */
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
 * 微信小游戏交付壳（零 DOM、主画布由壳首次 wx.createCanvas() 创建并传入共享渲染层）
 */
export async function bootstrapWechatGame(
  api: WxGameGlobal
): Promise<WechatGameBootstrapHandle> {
  // 铁律：首次 wx.createCanvas() 返回唯一上屏主画布，必须在任何离屏画布创建前执行
  const screenCanvas = api.createCanvas();
  const metrics = readWxHostMetrics(api);
  const hudBarH = 44;
  const boardOffsetY = metrics.topSafePx + hudBarH + 6;
  const propDockLayout = computeWechatPropDockLayout(
    metrics.windowWidth,
    metrics.windowHeight,
    metrics.bottomSafePx
  );

  screenCanvas.width = Math.round(metrics.windowWidth * metrics.pixelRatio);
  screenCanvas.height = Math.round(metrics.windowHeight * metrics.pixelRatio);
  const screenCtx = screenCanvas.getContext('2d');
  if (!screenCtx) {
    throw new Error('WeChat Game 2D context unavailable');
  }

  // 共享棋盘渲染在子离屏画布中完成（若创建失败自动回退）再合成到主屏，底部精准预留静默道具栏与安全区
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
    policy: WECHAT_GAME_PLATFORM_POLICY,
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

  // 共享主页透明底「正面探头纸箱萌猫」离屏画布
  const loungeBoxW = Math.min(300, metrics.windowWidth - 32);
  const loungeBoxH = Math.min(
    236,
    Math.max(176, metrics.windowHeight - metrics.topSafePx - metrics.bottomSafePx - 326)
  );
  const loungeBoxX = (metrics.windowWidth - loungeBoxW) * 0.5;
  const loungeBoxY = metrics.topSafePx + 132;
  const loungeCanvas = api.createCanvas();
  const loungeHost: BoardCanvasHost = {
    getLogicalSize: () => ({ width: loungeBoxW, height: loungeBoxH }),
    getDevicePixelRatio: () => metrics.pixelRatio,
    clientToCanvasLogical: (clientX, clientY) => ({
      x: clientX - loungeBoxX,
      y: clientY - loungeBoxY,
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

  // 独立无纸箱「厚涂毛绒横撸」全屏离屏画布
  const petBoxW = metrics.windowWidth;
  const petBoxH = metrics.windowHeight;
  const petCanvas = api.createCanvas();
  const petHost: BoardCanvasHost = {
    getLogicalSize: () => ({ width: petBoxW, height: petBoxH }),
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

  // 按需加载微信包内的厚涂猫咪贴图与可选小程序太阳码
  const wxPetAssets: PetArtAssets = { bg: null, hand: null, cats: {} };
  let wxMiniProgramCodeImg: CanvasImageSource | null = null;
  let wxPetArtStarted = false;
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
    loadWxImg('media/wx_miniprogram_code.png', (img) => {
      wxMiniProgramCodeImg = img;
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

  let activeButtons: HitRect[] = [];
  let splashVisible = true;
  let loungeOpen = false;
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

  // 合规分享卡片：奖励仅在接收方通过 onShow/getLaunchOptionsSync 打开卡片时发放，绝不在分享者回调发奖
  const triggerWxShareCard = (opts: {
    mode: 'gift' | 'versus' | 'help';
  }): void => {
    if (typeof api.shareAppMessage !== 'function') {
      api.showToast?.({
        title: '请点击右上角“···”转发给好友',
        icon: 'none',
      });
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
      splashVisible = false;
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
        splashVisible = false;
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
        splashVisible = false;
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
      terminalOverlay.schedule(
        'lost',
        session.getSessionId(),
        nowMs,
        finishingAnimEndMs
      );
      if (REWARDED_AD_UNIT_ID) {
        rewardedVideo.preload(REWARDED_AD_UNIT_ID);
      }
    }
    if (out.victorySnapshot) {
      reviveCache.clear();
      renderer.triggerVictoryCelebration(out.victorySnapshot.fishTreatsEarned);
      cachedReceiptSessionId = session.getSessionId();
      refreshCachedReceipt(out.victorySnapshot.receipt);
      terminalOverlay.schedule(
        'won',
        session.getSessionId(),
        nowMs,
        finishingAnimEndMs
      );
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

  /**
   * 微信端纯 IAA 激励位执行器：
   * - 已配置流量主广告位时：拉起真实 wx.createRewardedVideoAd（严格仅 isEnded === true 结算）
   * - 未配置流量主广告位时（如预览期/提审前）：优雅走每日限免额度（3 次/日），耗尽给出清晰提示，绝不无响应
   */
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

  const renderSplashScreen = (nowMs: number): void => {
    const w = metrics.windowWidth;
    const h = metrics.windowHeight;
    screenCtx.fillStyle = '#EFE6D5';
    screenCtx.fillRect(0, 0, w, h);

    const cardW = Math.min(332, w - 32);
    const cardH = Math.min(420, Math.max(350, h - metrics.topSafePx - metrics.bottomSafePx - 104));
    const cardX = (w - cardW) * 0.5;
    const cardY = Math.max(metrics.topSafePx + 14, (h - cardH - 56) * 0.5);

    screenCtx.fillStyle = '#FBF6EC';
    screenCtx.strokeStyle = '#CBB799';
    screenCtx.lineWidth = 2;
    roundRectPath(screenCtx, cardX, cardY, cardW, cardH, 24);
    screenCtx.fill();
    screenCtx.stroke();

    // 8+ 适龄提示徽章
    const badgeX = cardX + 16;
    const badgeY = cardY + 16;
    screenCtx.fillStyle = '#2E9E5B';
    roundRectPath(screenCtx, badgeX, badgeY, 46, 52, 8);
    screenCtx.fill();
    screenCtx.fillStyle = '#FFFFFF';
    screenCtx.textAlign = 'center';
    screenCtx.textBaseline = 'middle';
    screenCtx.font = '800 10px sans-serif';
    screenCtx.fillText('适龄提示', badgeX + 23, badgeY + 13);
    screenCtx.font = '900 20px sans-serif';
    screenCtx.fillText('8+', badgeX + 23, badgeY + 35);

    const boxW = 136;
    const boxH = 84;
    const boxX = cardX + (cardW - boxW) * 0.5;
    const boxY = cardY + 72;
    drawCatContainerBox(screenCtx, {
      x: boxX,
      y: boxY,
      w: boxW,
      h: boxH,
      color: 'orange',
      capacity: 3,
      filled: 1,
      isActive: true,
      sealProgress01: 0,
      skin: session.getSelectedContainer(),
      timeSec: nowMs * 0.001,
    });

    screenCtx.fillStyle = '#2B211B';
    screenCtx.font = '900 28px sans-serif';
    screenCtx.fillText(GAME_TITLE, cardX + cardW * 0.5, boxY + boxH + 40);

    screenCtx.fillStyle = '#735B46';
    screenCtx.font = '600 13px sans-serif';
    screenCtx.fillText(
      '单手轻点解谜 · 真猫按序钻箱发车',
      cardX + cardW * 0.5,
      boxY + boxH + 72
    );

    const completed = session.getCompletedMainCount();
    const progressText =
      completed > 0
        ? `已通关 ${completed}/${MAIN_LEVELS.length} 关 · 点击继续旅程`
        : `${MAIN_LEVELS.length} 关趣味道具机关 + 每日残局挑战`;
    screenCtx.fillStyle = '#9C7E63';
    screenCtx.font = '600 12px sans-serif';
    screenCtx.fillText(progressText, cardX + cardW * 0.5, boxY + boxH + 98);

    const btnW = Math.min(220, cardW - 56);
    const btnH = 48;
    const btnX = cardX + (cardW - btnW) * 0.5;
    const btnY = cardY + cardH - 72;
    activeButtons = [
      {
        x: btnX,
        y: btnY,
        w: btnW,
        h: btnH,
        action: () => {
          splashVisible = false;
          if (REWARDED_AD_UNIT_ID) {
            rewardedVideo.preload(REWARDED_AD_UNIT_ID);
          }
          if (session.shouldStartAtHomeHub()) {
            selectedLoungeCatId = session.getFeaturedCatId();
            loungeRenderer.setCat(selectedLoungeCatId);
            loungeOpen = true;
          } else {
            const dispatch = session.getDispatchBannerInfo();
            renderer.triggerDispatchBanner(
              dispatch.title,
              dispatch.badgeLabel,
              dispatch.accentHex
            );
          }
        },
      },
    ];

    screenCtx.fillStyle = '#E06D1B';
    roundRectPath(screenCtx, btnX, btnY, btnW, btnH, 14);
    screenCtx.fill();
    screenCtx.fillStyle = '#FFFFFF';
    screenCtx.font = '900 17px sans-serif';
    screenCtx.fillText('开始游戏', btnX + btnW * 0.5, btnY + btnH * 0.5);

    const adviceBaseY = Math.min(h - Math.max(22, metrics.bottomSafePx + 14), cardY + cardH + 30);
    screenCtx.fillStyle = '#7A6756';
    screenCtx.font = '500 11px sans-serif';
    screenCtx.fillText(HEALTH_ADVICE_LINE_1, w * 0.5, adviceBaseY - 8);
    screenCtx.fillText(HEALTH_ADVICE_LINE_2, w * 0.5, adviceBaseY + 10);
  };

  const renderLoungeScreen = (dtSec: number): void => {
    const w = metrics.windowWidth;
    const h = metrics.windowHeight;
    screenCtx.fillStyle = '#EFE6D5';
    screenCtx.fillRect(0, 0, w, h);

    const topY = metrics.topSafePx + 10;
    const summary = session.getStationArchiveSummary();
    const streak = session.getWinStreak();
    const canCheckIn = session.getCheckInStatus().canClaimToday;
    const giftsPending = session.getShareGiftStatus().claimedCount < 3;

    // 左上轻字档案入口（点击打开驿站档案与印章）
    const archivePill = { x: 14, y: topY, w: 148, h: 30 };
    activeButtons.push({
      ...archivePill,
      action: () => {
        archiveStampPage = 0;
        activeModal = 'archive';
      },
    });
    screenCtx.fillStyle = 'rgba(255, 252, 246, 0.72)';
    screenCtx.strokeStyle = 'rgba(178, 150, 114, 0.44)';
    screenCtx.lineWidth = 1;
    roundRectPath(screenCtx, archivePill.x, archivePill.y, archivePill.w, archivePill.h, 15);
    screenCtx.fill();
    screenCtx.stroke();
    screenCtx.fillStyle = '#6B492A';
    screenCtx.font = '800 11.5px sans-serif';
    screenCtx.textAlign = 'left';
    screenCtx.textBaseline = 'middle';
    screenCtx.fillText(
      `${summary.rank.title} · ${summary.completedMainCount}/${MAIN_LEVELS.length}`,
      archivePill.x + 10,
      archivePill.y + 15
    );

    // 紧邻档案右侧的签到与礼盒轻胶囊（避开微信右上胶囊安全区，都在 topSafePx 下方）
    const topBtnH = 30;
    const drawTopMiniPill = (
      x: number,
      bw: number,
      label: string,
      dot: boolean,
      action: () => void
    ): void => {
      activeButtons.push({ x, y: topY, w: bw, h: topBtnH, action });
      screenCtx.fillStyle = 'rgba(255, 252, 246, 0.8)';
      screenCtx.strokeStyle = 'rgba(178, 150, 114, 0.48)';
      screenCtx.lineWidth = 1;
      roundRectPath(screenCtx, x, topY, bw, topBtnH, 15);
      screenCtx.fill();
      screenCtx.stroke();
      screenCtx.fillStyle = '#5C4430';
      screenCtx.font = '800 11.5px sans-serif';
      screenCtx.textAlign = 'center';
      screenCtx.fillText(label, x + bw * 0.5, topY + 15);
      if (dot) {
        screenCtx.fillStyle = '#E06D1B';
        screenCtx.beginPath();
        screenCtx.arc(x + bw - 6, topY + 6, 3.5, 0, Math.PI * 2);
        screenCtx.fill();
      }
    };
    drawTopMiniPill(w - 116, 48, '签到', canCheckIn, () => {
      activeModal = 'checkin';
    });
    drawTopMiniPill(w - 62, 48, '礼盒', giftsPending, () => {
      activeModal = 'gifts';
    });

    // 居中无框手绘大字标题
    screenCtx.fillStyle = '#9B7D5C';
    screenCtx.font = '700 11px sans-serif';
    screenCtx.textAlign = 'center';
    screenCtx.fillText('喵急送驿站', w * 0.5, topY + 50);

    screenCtx.fillStyle = '#3A281E';
    screenCtx.font = '900 30px sans-serif';
    screenCtx.fillText(GAME_TITLE, w * 0.5, topY + 80);

    if (streak >= 2) {
      drawFlameIcon(screenCtx, w * 0.5 - 48, topY + 106, 0.9);
      screenCtx.fillStyle = '#B84D05';
      screenCtx.font = '800 12px sans-serif';
      screenCtx.fillText(`当前 ${streak} 连胜中 · 保持手感`, w * 0.5 + 8, topY + 106);
    } else {
      screenCtx.fillStyle = '#8B6F54';
      screenCtx.font = '600 12px sans-serif';
      screenCtx.fillText('单手轻点解谜 · 按序封箱发车', w * 0.5, topY + 106);
    }

    // 中央透明底正面探头纸箱萌猫
    loungeRenderer.setContainerSkin(session.getSelectedContainer());
    loungeRenderer.renderFrame(dtSec);
    screenCtx.drawImage(
      loungeCanvas as unknown as CanvasImageSource,
      loungeBoxX,
      loungeBoxY,
      loungeBoxW,
      loungeBoxH
    );

    const lv = session.getLevel();
    const playW = Math.min(256, Math.round(w * 0.68));
    const playX = (w - playW) * 0.5;
    const playY = Math.min(
      h - Math.max(108, metrics.bottomSafePx + 100),
      loungeBoxY + loungeBoxH + 18
    );
    activeButtons.push({
      x: playX,
      y: playY,
      w: playW,
      h: 48,
      action: () => {
        loungeOpen = false;
        activeModal = 'none';
      },
    });
    screenCtx.fillStyle = '#E06D1B';
    roundRectPath(screenCtx, playX, playY, playW, 48, 24);
    screenCtx.fill();
    screenCtx.fillStyle = '#FFFFFF';
    screenCtx.font = '900 16px sans-serif';
    screenCtx.textAlign = 'center';
    screenCtx.textBaseline = 'middle';
    screenCtx.fillText(
      session.isDaily() ? '继续今日残局' : `继续打包 Lv.${lv.levelNumber}`,
      w * 0.5,
      playY + 24
    );

    // 底部 4 个轻盈圆角入口（选关 / 每日 / 容器 / 撸猫）
    const navY = playY + 60;
    const navGap = 8;
    const navW = Math.min(76, Math.floor((w - 28 - navGap * 3) / 4));
    const navStartX = (w - (navW * 4 + navGap * 3)) * 0.5;
    const drawSoftNav = (
      idx: number,
      label: string,
      dot: boolean,
      action: () => void
    ): void => {
      const x = navStartX + idx * (navW + navGap);
      activeButtons.push({ x, y: navY, w: navW, h: 36, action });
      screenCtx.fillStyle = 'rgba(255, 252, 246, 0.8)';
      screenCtx.strokeStyle = 'rgba(178, 150, 114, 0.48)';
      screenCtx.lineWidth = 1;
      roundRectPath(screenCtx, x, navY, navW, 36, 18);
      screenCtx.fill();
      screenCtx.stroke();
      screenCtx.fillStyle = '#5C4633';
      screenCtx.font = '800 12px sans-serif';
      screenCtx.textAlign = 'center';
      screenCtx.fillText(label, x + navW * 0.5, navY + 18);
      if (dot) {
        screenCtx.fillStyle = '#E06D1B';
        screenCtx.beginPath();
        screenCtx.arc(x + navW - 6, navY + 6, 3.5, 0, Math.PI * 2);
        screenCtx.fill();
      }
    };

    drawSoftNav(0, '选关', false, () => {
      const curLv = session.getLevel();
      if (!session.isDaily() && curLv.levelNumber > 0) {
        selectedChapterId = getLevelChapter(curLv.levelNumber).id;
      }
      activeModal = 'levels';
    });
    drawSoftNav(1, '每日', false, () => {
      loungeOpen = false;
      activeModal = 'none';
      session.loadDailyEndgame();
      resetStageView();
    });
    drawSoftNav(2, '容器', session.hasUnseenUnlockedSkins(), () => {
      session.markUnlockedSkinsSeen();
      activeModal = 'containers';
    });
    drawSoftNav(3, '撸猫', session.hasUnseenUnlockedCats(), () => {
      session.markUnlockedCatsSeen();
      ensureWxPetArtLoaded();
      mediaAudio.setPetRoomAmbience(true);
      petRenderer.setCat(selectedLoungeCatId);
      const unlockedList = session.getUnlockedLoungeCats();
      const activeIdx = unlockedList.findIndex((c) => c.id === selectedLoungeCatId);
      petRailPage = activeIdx >= 0 && unlockedList.length > 6 ? Math.floor(activeIdx / 5) : 0;
      petRoomOpen = true;
    });
  };

  const renderPetRoomScreen = (dtSec: number): void => {
    const w = metrics.windowWidth;
    const h = metrics.windowHeight;
    ensureWxPetArtLoaded();

    screenCtx.fillStyle = '#EFE6D5';
    screenCtx.fillRect(0, 0, w, h);

    petRenderer.renderFrame(dtSec);
    screenCtx.drawImage(
      petCanvas as unknown as CanvasImageSource,
      0,
      0,
      petBoxW,
      petBoxH
    );

    const topY = metrics.topSafePx + 8;
    const isGuestPreview = wxGuestPreviewCatId !== null;
    const currentCatId = wxGuestPreviewCatId ?? selectedLoungeCatId;

    activeButtons.push({
      x: 14,
      y: topY,
      w: 72,
      h: 34,
      action: () => {
        wxGuestPreviewCatId = null;
        petRoomOpen = false;
        mediaAudio.setPetRoomAmbience(false);
        petRenderer.setCat(selectedLoungeCatId);
        loungeRenderer.setCat(selectedLoungeCatId);
      },
    });
    screenCtx.fillStyle = 'rgba(255, 251, 244, 0.82)';
    roundRectPath(screenCtx, 14, topY, 72, 34, 17);
    screenCtx.fill();
    screenCtx.fillStyle = '#3A281E';
    screenCtx.font = '800 14px sans-serif';
    screenCtx.textAlign = 'center';
    screenCtx.textBaseline = 'middle';
    screenCtx.fillText('< 返回', 50, topY + 17);

    // 暖棕半透明顶栏底衬（彻底解决雪球白猫反白不可读）+ 3-5 爱心亲密进度
    const activeCat = getLoungeCatSpec(currentCatId);
    const heartStatus = session.getCatHeartStatus(currentCatId);
    const panelW = Math.min(310, w - 28);
    const panelH = isGuestPreview ? 54 : 74;
    const panelX = (w - panelW) * 0.5;
    const panelY = topY + 40;
    screenCtx.fillStyle = 'rgba(52, 34, 22, 0.58)';
    screenCtx.strokeStyle = 'rgba(255, 244, 226, 0.28)';
    screenCtx.lineWidth = 1;
    roundRectPath(screenCtx, panelX, panelY, panelW, panelH, 16);
    screenCtx.fill();
    screenCtx.stroke();

    screenCtx.fillStyle = '#FFFAF0';
    screenCtx.font = '900 19px sans-serif';
    screenCtx.fillText(activeCat.name, w * 0.5, panelY + 19);

    screenCtx.fillStyle = 'rgba(255, 242, 222, 0.92)';
    screenCtx.font = '600 11.5px sans-serif';
    const previewSub =
      activeCat.exclusiveSource === 'checkin_day7'
        ? '好友特邀云吸猫试撸 · 7 日签到第 7 天永久领养'
        : activeCat.unlockWithShareFriends
          ? `好友特邀云吸猫试撸 · 拆满 ${activeCat.unlockWithShareFriends} 好友礼盒领养`
          : `好友特邀云吸猫试撸 · 通第 ${activeCat.unlockCompletedLevels} 关领养`;
    screenCtx.fillText(
      isGuestPreview ? previewSub : activeCat.tagline,
      w * 0.5,
      panelY + 39
    );

    if (!isGuestPreview) {
      const heartY = panelY + 59;
      const heartGap = 18;
      const heartsW = (heartStatus.required - 1) * heartGap;
      const firstHeartX = w * 0.5 - heartsW * 0.5 - 38;
      for (let i = 0; i < heartStatus.required; i++) {
        drawHeartIcon(
          screenCtx,
          firstHeartX + i * heartGap,
          heartY,
          6.2,
          i < heartStatus.current
        );
      }
      screenCtx.textAlign = 'left';
      screenCtx.fillStyle = heartStatus.maxed ? '#FFE89A' : '#FFE8C8';
      screenCtx.font = '800 10.5px sans-serif';
      screenCtx.fillText(
        heartStatus.maxed ? '满心 · 已解锁印章' : `亲密 ${heartStatus.current}/${heartStatus.required}`,
        firstHeartX + heartsW + 14,
        heartY + 0.5
      );
      screenCtx.textAlign = 'center';
    }

    // 底部操作条（紧贴 bottomSafePx 上方）
    const bottomPad = Math.max(10, metrics.bottomSafePx + 6);
    const rowY = h - bottomPad - 26;
    const actionBtnY = rowY - 62;
    const shareBtnX = 16;
    const shareBtnW = 112;
    const shareBtnH = 34;

    activeButtons.push({
      x: shareBtnX,
      y: actionBtnY,
      w: shareBtnW,
      h: shareBtnH,
      action: () => {
        const summary = session.getStationArchiveSummary();
        const giftStatus = session.getShareGiftStatus();
        const art = petRenderer.getPosterArtForCat(currentCatId);
        const now = new Date();
        const dateText = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const query = `cat=${encodeURIComponent(currentCatId)}&gift=${encodeURIComponent(giftStatus.stationCode)}`;
        void shareOrSaveWxCatPolaroid(
          api,
          {
            catId: currentCatId,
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
            api.showToast?.({
              title: '生成分享卡失败，请稍后重试',
              icon: 'none',
            });
          }
        });
      },
    });
    screenCtx.fillStyle = 'rgba(255, 251, 244, 0.94)';
    screenCtx.strokeStyle = '#C9A882';
    screenCtx.lineWidth = 1.5;
    roundRectPath(screenCtx, shareBtnX, actionBtnY, shareBtnW, shareBtnH, 17);
    screenCtx.fill();
    screenCtx.stroke();
    screenCtx.fillStyle = '#4A311D';
    screenCtx.font = '800 12px sans-serif';
    screenCtx.fillText('拍立得晒猫', shareBtnX + shareBtnW * 0.5, actionBtnY + shareBtnH * 0.5);

    if (isGuestPreview) {
      const adoptW = 132;
      const adoptX = w - adoptW - 16;
      activeButtons.push({
        x: adoptX,
        y: actionBtnY,
        w: adoptW,
        h: shareBtnH,
        action: () => {
          wxGuestPreviewCatId = null;
          petRoomOpen = false;
          loungeOpen = false;
          mediaAudio.setPetRoomAmbience(false);
          petRenderer.setCat(selectedLoungeCatId);
        },
      });
      screenCtx.fillStyle = '#E06D1B';
      roundRectPath(screenCtx, adoptX, actionBtnY, adoptW, shareBtnH, 17);
      screenCtx.fill();
      screenCtx.fillStyle = '#FFFFFF';
      screenCtx.font = '800 12px sans-serif';
      screenCtx.fillText('去闯关领养同款', adoptX + adoptW * 0.5, actionBtnY + shareBtnH * 0.5);
    } else {
      const fishTreats = session.getFishTreats();
      const treatBtnW = 126;
      const treatBtnH = 34;
      const treatBtnX = w - treatBtnW - 16;
      activeButtons.push({
        x: treatBtnX,
        y: actionBtnY,
        w: treatBtnW,
        h: treatBtnH,
        action: () => {
          const res = session.feedCatWithFishTreat(selectedLoungeCatId);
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
                title: `「${activeCat.name}」满心解锁金边印章！`,
                icon: 'success',
              });
            }
          } else {
            api.showToast?.({
              title: '小鱼干吃光啦，闯关/签到/礼盒均可领',
              icon: 'none',
            });
          }
        },
      });
      screenCtx.fillStyle = fishTreats > 0 ? 'rgba(255, 250, 239, 0.94)' : 'rgba(245, 237, 224, 0.88)';
      screenCtx.strokeStyle = fishTreats > 0 ? '#D4A564' : '#CBB699';
      screenCtx.lineWidth = 1.5;
      roundRectPath(screenCtx, treatBtnX, actionBtnY, treatBtnW, treatBtnH, 17);
      screenCtx.fill();
      screenCtx.stroke();
      screenCtx.fillStyle = fishTreats > 0 ? '#5C3A21' : '#7C6650';
      screenCtx.font = '800 12px sans-serif';
      screenCtx.fillText(
        fishTreats > 0 ? `喂小鱼干 ×${fishTreats}` : '小鱼干 ×0',
        treatBtnX + treatBtnW * 0.5,
        actionBtnY + treatBtnH * 0.5
      );
    }

    // 底部已解锁小猫圆头像栏（超过 6 只分页，完整覆盖全 15 只猫含招财锦鲤与蜜桃奶酥）
    const unlockedCats = session.getUnlockedLoungeCats();
    const usePaging = unlockedCats.length > 6;
    const pageSize = usePaging ? 5 : 6;
    const pageCount = Math.max(1, Math.ceil(unlockedCats.length / pageSize));
    if (petRailPage >= pageCount) petRailPage = pageCount - 1;
    if (petRailPage < 0) petRailPage = 0;
    const pageSlice = usePaging
      ? unlockedCats.slice(petRailPage * pageSize, (petRailPage + 1) * pageSize)
      : unlockedCats;

    const avatarR = 21;
    const gap = usePaging ? 10 : 14;
    const totalW = pageSlice.length * (avatarR * 2) + Math.max(0, pageSlice.length - 1) * gap;
    const startX = (w - totalW) * 0.5 + avatarR;

    if (usePaging) {
      const prevX = Math.max(12, startX - avatarR - 34);
      const nextX = Math.min(w - 40, startX + totalW - avatarR + 6);
      activeButtons.push({
        x: prevX,
        y: rowY - 14,
        w: 28,
        h: 28,
        action: () => {
          petRailPage = (petRailPage - 1 + pageCount) % pageCount;
        },
      });
      activeButtons.push({
        x: nextX,
        y: rowY - 14,
        w: 28,
        h: 28,
        action: () => {
          petRailPage = (petRailPage + 1) % pageCount;
        },
      });
      screenCtx.fillStyle = 'rgba(255, 251, 244, 0.88)';
      screenCtx.strokeStyle = '#CBB699';
      screenCtx.lineWidth = 1.2;
      roundRectPath(screenCtx, prevX, rowY - 14, 28, 28, 14);
      screenCtx.fill();
      screenCtx.stroke();
      roundRectPath(screenCtx, nextX, rowY - 14, 28, 28, 14);
      screenCtx.fill();
      screenCtx.stroke();
      screenCtx.fillStyle = '#5C4633';
      screenCtx.font = '900 13px sans-serif';
      screenCtx.fillText('<', prevX + 14, rowY);
      screenCtx.fillText('>', nextX + 14, rowY);
    }

    for (let i = 0; i < pageSlice.length; i++) {
      const cat = pageSlice[i]!;
      const cx = startX + i * (avatarR * 2 + gap);
      const isAct = cat.id === currentCatId;
      activeButtons.push({
        x: cx - avatarR - 3,
        y: rowY - avatarR - 3,
        w: avatarR * 2 + 6,
        h: avatarR * 2 + 6,
        action: () => {
          wxGuestPreviewCatId = null;
          selectedLoungeCatId = cat.id;
          session.setFeaturedCat(cat.id);
          petRenderer.setCat(cat.id);
          loungeRenderer.setCat(cat.id);
          mediaAudio.playHappyMeow('normal');
        },
      });
      if (isAct) {
        screenCtx.strokeStyle = '#E06D1B';
        screenCtx.lineWidth = 3;
        screenCtx.beginPath();
        screenCtx.arc(cx, rowY, avatarR + 4, 0, Math.PI * 2);
        screenCtx.stroke();
      }
      drawLoungeCatAvatar(screenCtx, cat.id, cx, rowY, avatarR);
    }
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

    if (splashVisible) {
      renderSplashScreen(now);
      screenCtx.restore();
      return;
    }

    if (petRoomOpen) {
      renderPetRoomScreen(dtSec);
      screenCtx.restore();
      return;
    }

    if (loungeOpen) {
      renderLoungeScreen(dtSec);
      if (activeModal !== 'none') {
        renderActiveAuxModal();
      }
      screenCtx.restore();
      return;
    }

    renderer.renderFrame(now);

    screenCtx.fillStyle = '#EFE6D5';
    screenCtx.fillRect(0, 0, metrics.windowWidth, metrics.windowHeight);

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
      hasRewardedAdUnit: Boolean(REWARDED_AD_UNIT_ID),
      nowMs: now,
      onToggleMute: () => {
        const nextMuted = !session.isMuted();
        session.setMuted(nextMuted);
        sound.setMuted(nextMuted);
        mediaAudio.setMasterMuted(nextMuted);
        if (!nextMuted) {
          sound.unlock();
          mediaAudio.unlock();
          sound.playTone(540, 680, 0.07, 0.1);
        }
      },
      onOpenHome: () => {
        if (session.getState().status !== 'playing') return;
        selectedLoungeCatId = session.getFeaturedCatId();
        loungeRenderer.setCat(selectedLoungeCatId);
        activeModal = 'none';
        loungeOpen = true;
      },
      onOpenLevelsOrMode: () => {
        if (session.isDaily()) {
          session.loadMainLevel(session.getSave().currentLevelNumber);
          resetStageView();
        } else {
          const curLv = session.getLevel();
          if (curLv.levelNumber > 0) {
            selectedChapterId = getLevelChapter(curLv.levelNumber).id;
          }
          activeModal = 'levels';
        }
      },
      onRestartTap: () => {
        const st = session.getState();
        const warnStreak = session.shouldWarnWinStreakBreak();
        if (
          (warnStreak || (st.status === 'playing' && st.moveCount > 0)) &&
          restartArmedUntilMs <= Date.now()
        ) {
          restartArmedUntilMs = Date.now() + 2600;
          renderer.triggerTransientPill(
            warnStreak
              ? `再点「确认」重开（将断掉 ${session.getWinStreak()} 连胜！）`
              : '再点一次「确认」重开本关',
            2400
          );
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

    // 终局浮层按延迟节奏展示（死局 ~260ms、胜利 1300ms 庆祝收尾后），且与辅助弹窗互斥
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

    if (splashVisible || activeModal !== 'none') return;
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
