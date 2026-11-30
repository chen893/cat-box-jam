import {
  CONTAINER_SKINS,
  encodeChallengeToken,
  getLoungeCatSpec,
  isContainerUnlocked,
  MAIN_LEVELS,
  parseChallengeToken,
  type AdPlacement,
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
  type SessionTransitionOutput,
  type VictorySnapshot,
} from '@cat-box-jam/session';
import {
  buildWechatSharePayload,
  CompositeFrameLoop,
  computeDeadEndModalLayout,
  computeWechatHudLayout,
  DeadEndReviveCache,
  filterWechatReviveChoices,
  formatWechatReviveChoice,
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
import type { WxCanvas, WxGameGlobal } from './wx-types.ts';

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
 * 首版未配置时自动隐藏非限免视频入口并给出自然玩家提示，杜绝测试态文案与无响应按钮。
 */
declare const __WX_REWARDED_AD_UNIT_ID__: string;
const REWARDED_AD_UNIT_ID =
  typeof __WX_REWARDED_AD_UNIT_ID__ === 'string' ? __WX_REWARDED_AD_UNIT_ID__.trim() : '';

interface HitRect {
  x: number;
  y: number;
  w: number;
  h: number;
  action: () => void;
}

function buildReceiptPreviewCanvas(
  api: WxGameGlobal,
  snapshot: VictorySnapshot
): WxCanvas | null {
  try {
    const off = api.createCanvas();
    off.width = RECEIPT_WIDTH;
    off.height = RECEIPT_HEIGHT;
    const ctx = off.getContext('2d');
    if (!ctx) return null;
    drawCatExpressReceipt(ctx, snapshot.receipt);
    return off;
  } catch {
    return null;
  }
}

/**
 * 纯 Canvas 绘制扬声器静音/开声矢量图标（零外部图片、零 Emoji）
 */
function drawSpeakerIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  muted: boolean
): void {
  ctx.save();
  ctx.strokeStyle = muted ? '#9A5B2C' : '#2B211B';
  ctx.fillStyle = muted ? '#9A5B2C' : '#2B211B';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 左侧音箱主体与喇叭口
  ctx.beginPath();
  ctx.moveTo(cx - 7.5, cy - 2.6);
  ctx.lineTo(cx - 4.2, cy - 2.6);
  ctx.lineTo(cx - 0.5, cy - 5.6);
  ctx.lineTo(cx - 0.5, cy + 5.6);
  ctx.lineTo(cx - 4.2, cy + 2.6);
  ctx.lineTo(cx - 7.5, cy + 2.6);
  ctx.closePath();
  ctx.fill();

  if (muted) {
    // 静音斜叉
    ctx.strokeStyle = '#C94A1E';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + 2.2, cy - 3.2);
    ctx.lineTo(cx + 7.4, cy + 3.2);
    ctx.moveTo(cx + 7.4, cy - 3.2);
    ctx.lineTo(cx + 2.2, cy + 3.2);
    ctx.stroke();
  } else {
    // 两道声波弧线
    ctx.beginPath();
    ctx.arc(cx - 0.2, cy, 3.6, -Math.PI * 0.34, Math.PI * 0.34);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - 0.2, cy, 6.4, -Math.PI * 0.38, Math.PI * 0.38);
    ctx.stroke();
  }

  ctx.restore();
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

  screenCanvas.width = Math.round(metrics.windowWidth * metrics.pixelRatio);
  screenCanvas.height = Math.round(metrics.windowHeight * metrics.pixelRatio);
  const screenCtx = screenCanvas.getContext('2d');
  if (!screenCtx) {
    throw new Error('WeChat Game 2D context unavailable');
  }

  // 共享棋盘渲染在子离屏画布中完成（若创建失败自动回退）再合成到主屏
  let onForegroundQueryHandler: ((query?: Record<string, string>) => void) | null = null;
  const boardCanvas = api.createCanvas();
  const boardHost = createWxBoardHost(api, metrics, boardOffsetY, (q) => {
    onForegroundQueryHandler?.(q);
  });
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
  const loungeBoxH = Math.min(240, Math.max(190, metrics.windowHeight - metrics.topSafePx - 320));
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

  // 独立无纸箱「厚涂毛绒横撸」全屏离屏画布（在主屏画布之后创建，100% 复用 PetCatRenderer）
  const petBoxW = metrics.windowWidth;
  const petBoxH = metrics.windowHeight;
  const petBoxX = 0;
  const petBoxY = 0;
  const petCanvas = api.createCanvas();
  const petHost: BoardCanvasHost = {
    getLogicalSize: () => ({ width: petBoxW, height: petBoxH }),
    getDevicePixelRatio: () => metrics.pixelRatio,
    clientToCanvasLogical: (clientX, clientY) => ({
      x: clientX - petBoxX,
      y: clientY - petBoxY,
    }),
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

  // 按需静默加载微信包 media/ 下的厚涂毛绒 WebP 素材与可选太阳码贴图（加载失败自动降级矢量，零报错）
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
    loadWxImg('media/pet_bg_linen.webp', (img) => {
      wxPetAssets.bg = img;
    });
    loadWxImg('media/pet_hand_knit.webp', (img) => {
      wxPetAssets.hand = img;
    });
    // 预留静态小程序太阳码贴图位：上线后将官方太阳码存为 media/wx_miniprogram_code.png 即自动生效
    loadWxImg('media/wx_miniprogram_code.png', (img) => {
      wxMiniProgramCodeImg = img;
    });
    const wxCatFiles: Array<[LoungeCatId, string]> = [
      ['orange_tabby', 'media/pet_cat_orange.webp'],
      ['cow_cat', 'media/pet_cat_cow.webp'],
      ['void_cat', 'media/pet_cat_void.webp'],
      ['calico_cat', 'media/pet_cat_calico.webp'],
      ['siamese_cat', 'media/pet_cat_siamese.webp'],
      ['ragdoll_cat', 'media/pet_cat_ragdoll.webp'],
      ['lucky_koi', 'media/pet_cat_lucky_koi.webp'],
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
  let containerModalOpen = false;
  let lastCompositeMs = Date.now();
  let cachedReceiptSessionId = -1;
  let cachedReceiptCanvas: WxCanvas | null = null;

  const resetStageView = (): void => {
    containerModalOpen = false;
    cachedReceiptSessionId = -1;
    cachedReceiptCanvas = null;
    reviveCache.clear();
    terminalOverlay.reset();
    renderer.setContainerSkin(session.getSelectedContainer());
    const ch = session.getActiveChallenge();
    renderer.setChallengeBanner(
      ch
        ? ch.mode === 'help'
          ? '好友求助破局 · 过关双倍送小鱼干与救场券'
          : ch.targetMoves
            ? `好友战书：目标 ≤ ${ch.targetMoves} 步过关`
            : '好友同盘面挑战 · 过关领赏金'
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
      containerModalOpen = false;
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
      // 同一场挑战已在进行中（如微信切后台再回前台重复带上原启动 query），保持当前步数不重置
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
              : '收到好友战书 · 过关送礼',
          icon: 'none',
        });
      }
    }
  };

  // 解析冷启动与热切入携带的 query（?cat=... 特邀云吸猫预览，?challenge=... 同盘面挑战，?gift=... 拆盲盒）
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

  // 安全启用微信右上角“…”转发好友入口与默认分享回调（撸猫室带 ?cat=，胜负终局自动带同盘面挑战码）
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
    if (out.mechanicHintCleared) renderer.setMechanicHintBanner(null);
    if (out.clutchJustTriggered) renderer.triggerClutchBadge();
    renderer.setState(out.nextState, { resetFx: false });
    renderer.ingestEvents(out.events, out.prevState);
    renderer.setTutorialTarget(session.computeTutorialGuide());

    if (out.nextState.status === 'playing') {
      reviveCache.clear();
      terminalOverlay.reset();
    } else {
      containerModalOpen = false;
    }

    const nowMs = Date.now();
    const finishingAnimEndMs = renderer.getFinishingAnimEndTimeMs(nowMs);
    if (out.deadEndTriggered) {
      reviveCache.clear();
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
      cachedReceiptSessionId = session.getSessionId();
      cachedReceiptCanvas = buildReceiptPreviewCanvas(api, out.victorySnapshot);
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
      if (ev.type === 'cat_slid_out') {
        if (!mediaAudio.playCatHop()) sound.playTone(460, 680, 0.16);
      } else if (ev.type === 'cat_blocked_bump' || ev.type === 'slots_full_need_match') {
        if (!mediaAudio.playBlockedBump()) sound.playTone(170, 62, 0.12, 0.18);
      } else if (ev.type === 'cat_sleeping_tapped' || ev.type === 'cat_taped_tapped') {
        if (!mediaAudio.playPetNuzzle()) sound.playTone(240, 195, 0.1, 0.09);
      } else if (ev.type === 'cat_tape_peeled') {
        if (!mediaAudio.playBoxSeal('standard_carton')) sound.playTone(460, 740, 0.12, 0.12);
      } else if (ev.type === 'cat_woke_up' || ev.type === 'paper_bag_revealed') {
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

  const triggerRewardedPlacement = (
    placement: AdPlacement,
    notEndedToast: string,
    errorToast: string
  ): void => {
    if (!REWARDED_AD_UNIT_ID || rewardedVideo.isInFlight()) {
      return;
    }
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

    // 居中暖绘本启动卡
    const cardW = Math.min(332, w - 32);
    const cardH = Math.min(420, Math.max(350, h - metrics.topSafePx - 110));
    const cardX = (w - cardW) * 0.5;
    const cardY = Math.max(metrics.topSafePx + 14, (h - cardH - 56) * 0.5);

    screenCtx.fillStyle = '#FBF6EC';
    screenCtx.strokeStyle = '#CBB799';
    screenCtx.lineWidth = 2;
    roundRectPath(screenCtx, cardX, cardY, cardW, cardH, 24);
    screenCtx.fill();
    screenCtx.stroke();

    // 8+ 适龄提示徽章（左上角清晰展示，避让微信右上角胶囊）
    const badgeX = cardX + 16;
    const badgeY = cardY + 16;
    const badgeW = 46;
    const badgeH = 52;
    screenCtx.fillStyle = '#2E9E5B';
    roundRectPath(screenCtx, badgeX, badgeY, badgeW, badgeH, 8);
    screenCtx.fill();
    screenCtx.fillStyle = '#FFFFFF';
    screenCtx.textAlign = 'center';
    screenCtx.textBaseline = 'middle';
    screenCtx.font = '800 10px sans-serif';
    screenCtx.fillText('适龄提示', badgeX + badgeW * 0.5, badgeY + 13);
    screenCtx.font = '900 20px sans-serif';
    screenCtx.fillText('8+', badgeX + badgeW * 0.5, badgeY + 35);

    // 品牌标识：共享渲染层绘制大橘瓦楞纸箱（零外部图片）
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

    // 标题与卖点副标
    screenCtx.fillStyle = '#2B211B';
    screenCtx.font = '900 28px sans-serif';
    screenCtx.textAlign = 'center';
    screenCtx.textBaseline = 'middle';
    screenCtx.fillText(GAME_TITLE, cardX + cardW * 0.5, boxY + boxH + 40);

    screenCtx.fillStyle = '#735B46';
    screenCtx.font = '600 13px sans-serif';
    screenCtx.fillText(
      '单手轻点解谜 · 真猫按序钻箱发车',
      cardX + cardW * 0.5,
      boxY + boxH + 72
    );

    // 当前存档进度提示
    const completed = session.getCompletedMainCount();
    const progressText =
      completed > 0
        ? `已通关 ${completed}/${MAIN_LEVELS.length} 关 · 点击继续旅程`
        : `${MAIN_LEVELS.length} 关趣味道具机关 + 每日残局挑战`;
    screenCtx.fillStyle = '#9C7E63';
    screenCtx.font = '600 12px sans-serif';
    screenCtx.fillText(progressText, cardX + cardW * 0.5, boxY + boxH + 98);

    // 开始游戏主按钮
    const btnW = Math.min(220, cardW - 56);
    const btnH = 48;
    const btnX = cardX + (cardW - btnW) * 0.5;
    const btnY = cardY + cardH - 72;
    const startBtn: HitRect = {
      x: btnX,
      y: btnY,
      w: btnW,
      h: btnH,
      action: () => {
        splashVisible = false;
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
    };
    activeButtons = [startBtn];

    screenCtx.fillStyle = '#E06D1B';
    roundRectPath(screenCtx, btnX, btnY, btnW, btnH, 14);
    screenCtx.fill();
    screenCtx.fillStyle = '#FFFFFF';
    screenCtx.font = '900 17px sans-serif';
    screenCtx.fillText('开始游戏', btnX + btnW * 0.5, btnY + btnH * 0.5);

    // 底部标准《健康游戏忠告》
    const adviceBaseY = Math.min(h - 26, cardY + cardH + 30);
    screenCtx.fillStyle = '#7A6756';
    screenCtx.font = '500 11px sans-serif';
    screenCtx.textAlign = 'center';
    screenCtx.fillText(HEALTH_ADVICE_LINE_1, w * 0.5, adviceBaseY - 8);
    screenCtx.fillText(HEALTH_ADVICE_LINE_2, w * 0.5, adviceBaseY + 10);
  };

  const renderContainerModal = (): void => {
    const w = metrics.windowWidth;
    const h = metrics.windowHeight;
    screenCtx.fillStyle = 'rgba(34, 23, 14, 0.56)';
    screenCtx.fillRect(0, 0, w, h);

    const cardW = Math.min(336, w - 28);
    const rowH = 54;
    const cardH = 112 + CONTAINER_SKINS.length * (rowH + 8);
    const cardX = (w - cardW) * 0.5;
    const cardY = Math.max(metrics.topSafePx + 8, (h - cardH) * 0.5);

    screenCtx.fillStyle = '#FDF9F0';
    screenCtx.strokeStyle = '#8A6642';
    screenCtx.lineWidth = 2;
    roundRectPath(screenCtx, cardX, cardY, cardW, cardH, 20);
    screenCtx.fill();
    screenCtx.stroke();

    screenCtx.fillStyle = '#2B211B';
    screenCtx.font = '900 18px sans-serif';
    screenCtx.textAlign = 'center';
    screenCtx.textBaseline = 'middle';
    screenCtx.fillText('奇葩容器图鉴', cardX + cardW * 0.5, cardY + 30);

    const completedCount = session.getCompletedMainCount();
    const bonusSkins = session.getShareGiftStatus().bonusUnlockedSkins;
    const selectedId = session.getSelectedContainer();
    const modalButtons: HitRect[] = [];

    CONTAINER_SKINS.forEach((skin, idx) => {
      const unlocked = isContainerUnlocked(skin.id, completedCount, bonusSkins);
      const isSelected = skin.id === selectedId;
      const rx = cardX + 16;
      const ry = cardY + 54 + idx * (rowH + 8);
      const rw = cardW - 32;

      screenCtx.fillStyle = isSelected ? '#FDECD6' : unlocked ? '#F5ECDC' : '#EFE9DE';
      screenCtx.strokeStyle = isSelected ? '#E06D1B' : '#D4C2A8';
      screenCtx.lineWidth = isSelected ? 2 : 1;
      roundRectPath(screenCtx, rx, ry, rw, rowH, 12);
      screenCtx.fill();
      screenCtx.stroke();

      screenCtx.textAlign = 'left';
      screenCtx.fillStyle = unlocked ? '#2B211B' : '#968778';
      screenCtx.font = '800 14px sans-serif';
      screenCtx.fillText(skin.name, rx + 14, ry + 20);

      screenCtx.fillStyle = unlocked ? '#7A6552' : '#A69889';
      screenCtx.font = '500 11px sans-serif';
      screenCtx.fillText(
        skin.tagline.length > 16 ? `${skin.tagline.slice(0, 16)}…` : skin.tagline,
        rx + 14,
        ry + 39
      );

      // 右侧状态标签
      screenCtx.textAlign = 'right';
      if (isSelected) {
        screenCtx.fillStyle = '#E06D1B';
        screenCtx.font = '800 12px sans-serif';
        screenCtx.fillText('使用中', rx + rw - 14, ry + rowH * 0.5);
      } else if (unlocked) {
        screenCtx.fillStyle = '#2E7D32';
        screenCtx.font = '800 12px sans-serif';
        screenCtx.fillText('点击换用', rx + rw - 14, ry + rowH * 0.5);
        modalButtons.push({
          x: rx,
          y: ry,
          w: rw,
          h: rowH,
          action: () => {
            if (session.selectContainerSkin(skin.id)) {
              renderer.setContainerSkin(skin.id);
              api.showToast?.({ title: `已换用：${skin.name}`, icon: 'none' });
              containerModalOpen = false;
            }
          },
        });
      } else {
        screenCtx.fillStyle = '#9C8D7E';
        screenCtx.font = '700 11px sans-serif';
        screenCtx.fillText(
          `通关${skin.unlockCompletedLevels}关解锁`,
          rx + rw - 14,
          ry + rowH * 0.5
        );
      }
    });

    const closeBtn: HitRect = {
      x: cardX + 24,
      y: cardY + cardH - 50,
      w: cardW - 48,
      h: 38,
      action: () => {
        containerModalOpen = false;
      },
    };
    modalButtons.push(closeBtn);
    activeButtons = modalButtons;

    screenCtx.fillStyle = '#EFE4D1';
    roundRectPath(screenCtx, closeBtn.x, closeBtn.y, closeBtn.w, closeBtn.h, 10);
    screenCtx.fill();
    screenCtx.fillStyle = '#2B211B';
    screenCtx.font = '800 14px sans-serif';
    screenCtx.textAlign = 'center';
    screenCtx.fillText('关闭', closeBtn.x + closeBtn.w * 0.5, closeBtn.y + closeBtn.h * 0.5);
  };

  const renderLoungeScreen = (dtSec: number): void => {
    const w = metrics.windowWidth;
    const h = metrics.windowHeight;
    screenCtx.fillStyle = '#EFE6D5';
    screenCtx.fillRect(0, 0, w, h);

    const topY = metrics.topSafePx + 14;
    const summary = session.getStationArchiveSummary();

    // 顶部轻字进度（无厚边框，避让右上角胶囊）
    screenCtx.fillStyle = '#7C5A3B';
    screenCtx.font = '800 12px sans-serif';
    screenCtx.textAlign = 'left';
    screenCtx.textBaseline = 'middle';
    screenCtx.fillText(
      `${summary.rank.title} · ${summary.completedMainCount}/${MAIN_LEVELS.length}`,
      20,
      topY + 12
    );

    // 居中无框手绘大字标题
    screenCtx.fillStyle = '#9B7D5C';
    screenCtx.font = '700 11px sans-serif';
    screenCtx.textAlign = 'center';
    screenCtx.fillText('喵急送驿站', w * 0.5, topY + 46);

    screenCtx.fillStyle = '#3A281E';
    screenCtx.font = '900 30px sans-serif';
    screenCtx.fillText(GAME_TITLE, w * 0.5, topY + 78);

    screenCtx.fillStyle = '#8B6F54';
    screenCtx.font = '600 12px sans-serif';
    screenCtx.fillText('单手轻点解谜 · 按序封箱发车', w * 0.5, topY + 106);

    // 中央透明底正面探头纸箱萌猫（直落暖纸桌面）
    loungeRenderer.setContainerSkin(session.getSelectedContainer());
    loungeRenderer.renderFrame(dtSec);
    screenCtx.drawImage(
      loungeCanvas as unknown as CanvasImageSource,
      loungeBoxX,
      loungeBoxY,
      loungeBoxW,
      loungeBoxH
    );

    // 居中 68% 宽胶囊主钮
    const lv = session.getLevel();
    const playW = Math.min(256, Math.round(w * 0.68));
    const playX = (w - playW) * 0.5;
    const playY = Math.min(h - 122, loungeBoxY + loungeBoxH + 22);
    activeButtons.push({
      x: playX,
      y: playY,
      w: playW,
      h: 50,
      action: () => {
        loungeOpen = false;
        containerModalOpen = false;
      },
    });
    screenCtx.fillStyle = '#E06D1B';
    roundRectPath(screenCtx, playX, playY, playW, 50, 25);
    screenCtx.fill();
    screenCtx.fillStyle = '#FFFFFF';
    screenCtx.font = '900 16px sans-serif';
    screenCtx.textAlign = 'center';
    screenCtx.textBaseline = 'middle';
    screenCtx.fillText(
      session.isDaily() ? '继续今日残局' : `继续打包 Lv.${lv.levelNumber}`,
      w * 0.5,
      playY + 25
    );

    // 底部 3 个极简无重框圆角轻入口
    const drawSoftNav = (
      x: number,
      y: number,
      bw: number,
      bh: number,
      label: string,
      action: () => void
    ): void => {
      activeButtons.push({ x, y, w: bw, h: bh, action });
      screenCtx.fillStyle = 'rgba(255, 252, 246, 0.78)';
      screenCtx.strokeStyle = 'rgba(178, 150, 114, 0.48)';
      screenCtx.lineWidth = 1;
      roundRectPath(screenCtx, x, y, bw, bh, 18);
      screenCtx.fill();
      screenCtx.stroke();
      screenCtx.fillStyle = '#5C4633';
      screenCtx.font = '800 12px sans-serif';
      screenCtx.textAlign = 'center';
      screenCtx.textBaseline = 'middle';
      screenCtx.fillText(label, x + bw * 0.5, y + bh * 0.5);
    };

    const navY = playY + 66;
    const navW = 86;
    const navGap = 12;
    const navStartX = (w - (navW * 3 + navGap * 2)) * 0.5;

    drawSoftNav(navStartX, navY, navW, 36, '每日残局', () => {
      loungeOpen = false;
      session.loadDailyEndgame();
      resetStageView();
    });
    drawSoftNav(navStartX + navW + navGap, navY, navW, 36, '装猫容器', () => {
      session.markUnlockedSkinsSeen();
      containerModalOpen = true;
    });
    drawSoftNav(
      navStartX + (navW + navGap) * 2,
      navY,
      navW,
      36,
      '撸猫',
      () => {
        session.markUnlockedCatsSeen();
        ensureWxPetArtLoaded();
        mediaAudio.setPetRoomAmbience(true);
        petRenderer.setCat(selectedLoungeCatId);
        const unlockedList = session.getUnlockedLoungeCats();
        const activeIdx = unlockedList.findIndex((c) => c.id === selectedLoungeCatId);
        petRailPage = activeIdx >= 0 && unlockedList.length > 6 ? Math.floor(activeIdx / 5) : 0;
        petRoomOpen = true;
      }
    );

    if (containerModalOpen) {
      renderContainerModal();
    }
  };

  const renderPetRoomScreen = (dtSec: number): void => {
    const w = metrics.windowWidth;
    const h = metrics.windowHeight;
    ensureWxPetArtLoaded();

    screenCtx.fillStyle = '#EFE6D5';
    screenCtx.fillRect(0, 0, w, h);

    // 满幅厚涂暖阳亚麻垫 + 28 条带形变毛绒猫咪铺底
    petRenderer.renderFrame(dtSec);
    screenCtx.drawImage(
      petCanvas as unknown as CanvasImageSource,
      petBoxX,
      petBoxY,
      petBoxW,
      petBoxH
    );

    const topY = metrics.topSafePx + 10;
    const isGuestPreview = wxGuestPreviewCatId !== null;
    const currentCatId = wxGuestPreviewCatId ?? selectedLoungeCatId;
    const backBtn: HitRect = {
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
    };
    activeButtons.push(backBtn);
    screenCtx.fillStyle = 'rgba(255, 251, 244, 0.78)';
    roundRectPath(screenCtx, 14, topY, 72, 34, 17);
    screenCtx.fill();
    screenCtx.fillStyle = '#3A281E';
    screenCtx.font = '800 14px sans-serif';
    screenCtx.textAlign = 'center';
    screenCtx.textBaseline = 'middle';
    screenCtx.fillText('< 返回', 50, topY + 17);

    const activeCat = getLoungeCatSpec(currentCatId);
    screenCtx.fillStyle = '#3A2619';
    screenCtx.font = '900 20px sans-serif';
    screenCtx.textAlign = 'center';
    screenCtx.fillText(activeCat.name, w * 0.5, topY + 54);

    screenCtx.fillStyle = isGuestPreview ? '#B35314' : '#6B523D';
    screenCtx.font = isGuestPreview ? '700 12px sans-serif' : '600 12px sans-serif';
    screenCtx.fillText(
      isGuestPreview
        ? `好友特邀云吸猫试撸 · ${
            activeCat.unlockWithShareFriends
              ? `拆满 ${activeCat.unlockWithShareFriends} 好友礼盒领养`
              : `通第 ${activeCat.unlockCompletedLevels} 关领养`
          }`
        : activeCat.tagline,
      w * 0.5,
      topY + 78
    );

    // 底部操作条：左侧「拍立得晒猫」（拉起 wx.showShareImageMenu 带 ?cat= 直达入口），右侧「喂小鱼干」或特邀态「去闯关领养」
    const actionBtnY = h - 118;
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
    screenCtx.textAlign = 'center';
    screenCtx.textBaseline = 'middle';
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
      const fishTreats = session.getShareGiftStatus().fishTreats;
      const treatBtnW = 122;
      const treatBtnH = 34;
      const treatBtnX = w - treatBtnW - 16;
      activeButtons.push({
        x: treatBtnX,
        y: actionBtnY,
        w: treatBtnW,
        h: treatBtnH,
        action: () => {
          const res = session.consumeFishTreat();
          if (res.consumed) {
            petRenderer.feedFishTreat();
          } else {
            api.showToast?.({
              title: '小鱼干吃光啦，帮好友破局或互寄礼盒可领',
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
      screenCtx.textAlign = 'center';
      screenCtx.textBaseline = 'middle';
      screenCtx.fillText(
        fishTreats > 0 ? `喂小鱼干 x${fishTreats}` : '小鱼干 x0',
        treatBtnX + treatBtnW * 0.5,
        actionBtnY + treatBtnH * 0.5
      );
    }

    // 底部已解锁小猫圆头像栏（超过 6 只自动开启分页切换，完整覆盖全部 14 只猫含「招财锦鲤」）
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
    const rowY = h - 54;

    if (usePaging) {
      const prevX = Math.max(14, startX - avatarR - 36);
      const nextX = Math.min(w - 42, startX + totalW - avatarR + 8);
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
      screenCtx.textAlign = 'center';
      screenCtx.textBaseline = 'middle';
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

  const renderCompositeFrame = (now: number): void => {
    const dtSec = Math.min(0.05, Math.max(0.001, (now - lastCompositeMs) / 1000));
    lastCompositeMs = now;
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
      screenCtx.restore();
      return;
    }

    renderer.renderFrame(now);

    screenCtx.fillStyle = '#EFE6D5';
    screenCtx.fillRect(0, 0, metrics.windowWidth, metrics.windowHeight);

    // 合成棋盘画布至安全区下方
    screenCtx.drawImage(
      boardCanvas as unknown as CanvasImageSource,
      0,
      boardOffsetY,
      metrics.windowWidth,
      Math.max(320, metrics.windowHeight - boardOffsetY)
    );

    // 纯 Canvas 极简顶栏 HUD（自动避让微信右上角胶囊，兼容 320px~430px 竖屏）
    const level = session.getLevel();
    const hud = computeWechatHudLayout(metrics.windowWidth, metrics.topSafePx, hudBarH);

    screenCtx.fillStyle = '#FBF6EC';
    screenCtx.strokeStyle = '#CBB799';
    screenCtx.lineWidth = 1.5;
    roundRectPath(screenCtx, hud.bar.x, hud.bar.y, hud.bar.w, hud.bar.h, 14);
    screenCtx.fill();
    screenCtx.stroke();

    // 左侧关卡标题（严格按 titleClip 裁剪，避免与静音及功能按钮重叠）
    const titleLabel = session.isDaily()
      ? '每日残局'
      : `Lv.${level.levelNumber} · ${level.title}`;
    screenCtx.save();
    screenCtx.beginPath();
    screenCtx.rect(hud.titleClip.x, hud.titleClip.y, hud.titleClip.w, hud.titleClip.h);
    screenCtx.clip();
    screenCtx.fillStyle = '#2B211B';
    screenCtx.font = `800 ${hud.titleFontPx}px sans-serif`;
    screenCtx.textAlign = 'left';
    screenCtx.textBaseline = 'middle';
    screenCtx.fillText(titleLabel, hud.titleTextX, hud.bar.y + hud.bar.h * 0.5);
    screenCtx.restore();

    // 静音开关按钮（持久化至 session）
    const muted = session.isMuted();
    activeButtons.push({
      x: hud.muteBtn.x,
      y: hud.muteBtn.y,
      w: hud.muteBtn.w,
      h: hud.muteBtn.h,
      action: () => {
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
    });
    screenCtx.fillStyle = muted ? '#EFE5D7' : '#F2E6D0';
    screenCtx.strokeStyle = muted ? '#C97B4B' : '#CBB799';
    screenCtx.lineWidth = 1.2;
    roundRectPath(
      screenCtx,
      hud.muteBtn.x,
      hud.muteBtn.y,
      hud.muteBtn.w,
      hud.muteBtn.h,
      8
    );
    screenCtx.fill();
    screenCtx.stroke();
    drawSpeakerIcon(
      screenCtx,
      hud.muteBtn.x + hud.muteBtn.w * 0.5,
      hud.muteBtn.y + hud.muteBtn.h * 0.5,
      muted
    );

    const drawHudPill = (
      rect: { x: number; y: number; w: number; h: number },
      label: string,
      highlight: boolean,
      dot: boolean,
      action: () => void
    ): void => {
      activeButtons.push({ x: rect.x, y: rect.y, w: rect.w, h: rect.h, action });
      screenCtx.fillStyle = highlight ? '#FDE4C8' : '#F2E6D0';
      screenCtx.strokeStyle = highlight ? '#E06D1B' : '#CBB799';
      screenCtx.lineWidth = 1.2;
      roundRectPath(screenCtx, rect.x, rect.y, rect.w, rect.h, 8);
      screenCtx.fill();
      screenCtx.stroke();
      screenCtx.fillStyle = highlight ? '#B84D05' : '#2B211B';
      screenCtx.font = `700 ${hud.btnFontPx}px sans-serif`;
      screenCtx.textAlign = 'center';
      screenCtx.textBaseline = 'middle';
      screenCtx.fillText(label, rect.x + rect.w * 0.5, rect.y + rect.h * 0.5);
      if (dot) {
        screenCtx.fillStyle = '#E06D1B';
        screenCtx.beginPath();
        screenCtx.arc(rect.x + rect.w - 4, rect.y + 4, 3.5, 0, Math.PI * 2);
        screenCtx.fill();
      }
    };

    drawHudPill(
      hud.skinBtn,
      '主页',
      loungeOpen,
      session.hasUnseenLoungeBadges(),
      () => {
        if (session.getState().status !== 'playing') return;
        selectedLoungeCatId = session.getFeaturedCatId();
        loungeRenderer.setCat(selectedLoungeCatId);
        loungeOpen = true;
      }
    );
    drawHudPill(
      hud.modeBtn,
      session.isDaily() ? '主线' : '每日',
      session.isDaily(),
      false,
      () => {
        if (session.isDaily()) {
          session.loadMainLevel(session.getSave().currentLevelNumber);
        } else {
          session.loadDailyEndgame();
        }
        resetStageView();
      }
    );
    drawHudPill(hud.restartBtn, '重玩', false, false, () => {
      session.restartCurrentLevel();
      resetStageView();
    });

    // 终局浮层按延迟节奏展示（死局 ~260ms、胜利 ~420ms），且与容器弹窗互斥
    const st = session.getState();
    const terminalVisible = terminalOverlay.isOverlayVisible(
      session.getSessionId(),
      st.status,
      now
    );

    if ((st.status === 'won' || st.status === 'lost') && terminalVisible) {
      containerModalOpen = false;
      screenCtx.fillStyle = 'rgba(34, 23, 14, 0.56)';
      screenCtx.fillRect(0, 0, metrics.windowWidth, metrics.windowHeight);

      if (st.status === 'won') {
        const snapshot = session.getLastVictorySnapshot();
        if (snapshot && cachedReceiptSessionId !== session.getSessionId()) {
          cachedReceiptSessionId = session.getSessionId();
          cachedReceiptCanvas = buildReceiptPreviewCanvas(api, snapshot);
        }

        const hasReceiptPreview = Boolean(cachedReceiptCanvas);
        const cardW = Math.min(330, metrics.windowWidth - 32);
        const previewMaxH = Math.min(280, Math.max(180, metrics.windowHeight - 250));
        const previewW = Math.min(
          cardW - 48,
          Math.round((previewMaxH * RECEIPT_WIDTH) / RECEIPT_HEIGHT)
        );
        const previewH = Math.round((previewW * RECEIPT_HEIGHT) / RECEIPT_WIDTH);
        const unlockBannerH = snapshot?.newlyUnlockedSkin ? 30 : 0;
        const cardH = hasReceiptPreview
          ? 126 + unlockBannerH + previewH
          : 210 + unlockBannerH;
        const cardX = (metrics.windowWidth - cardW) * 0.5;
        const cardY = Math.max(metrics.topSafePx + 6, (metrics.windowHeight - cardH) * 0.5);

        screenCtx.fillStyle = '#FDF9F0';
        screenCtx.strokeStyle = '#8A6642';
        screenCtx.lineWidth = 2;
        roundRectPath(screenCtx, cardX, cardY, cardW, cardH, 20);
        screenCtx.fill();
        screenCtx.stroke();

        let cursorY = cardY + 26;
        if (snapshot?.newlyUnlockedSkin) {
          const pillW = Math.min(cardW - 36, 240);
          const pillX = cardX + (cardW - pillW) * 0.5;
          screenCtx.fillStyle = '#E6F5EA';
          screenCtx.strokeStyle = '#2E9E5B';
          screenCtx.lineWidth = 1.2;
          roundRectPath(screenCtx, pillX, cursorY - 12, pillW, 24, 12);
          screenCtx.fill();
          screenCtx.stroke();
          screenCtx.fillStyle = '#1D6B3B';
          screenCtx.font = '800 12px sans-serif';
          screenCtx.textAlign = 'center';
          screenCtx.textBaseline = 'middle';
          screenCtx.fillText(
            `解锁新容器：${snapshot.newlyUnlockedSkin.name}`,
            cardX + cardW * 0.5,
            cursorY
          );
          cursorY += 30;
        }

        screenCtx.fillStyle = '#2B211B';
        screenCtx.font = '900 20px sans-serif';
        screenCtx.textAlign = 'center';
        screenCtx.textBaseline = 'middle';
        screenCtx.fillText('封箱发车', cardX + cardW * 0.5, cursorY + 4);

        if (cachedReceiptCanvas) {
          const px = cardX + (cardW - previewW) * 0.5;
          const py = cursorY + 24;
          screenCtx.drawImage(
            cachedReceiptCanvas as unknown as CanvasImageSource,
            px,
            py,
            previewW,
            previewH
          );
        } else if (snapshot) {
          screenCtx.fillStyle = '#6E5C4D';
          screenCtx.font = '700 13px sans-serif';
          screenCtx.fillText(
            `共 ${snapshot.receipt.moveCount} 步通关 · 可保存专属猫快递面单`,
            cardX + cardW * 0.5,
            cursorY + 56
          );
        }

        const btnRowY = cardY + cardH - 58;
        const saveBtn: HitRect = {
          x: cardX + 20,
          y: btnRowY,
          w: cardW * 0.5 - 26,
          h: 44,
          action: () => {
            if (snapshot) {
              void exportAndSaveWxReceipt(api, snapshot.receipt);
            }
          },
        };
        const nextBtn: HitRect = {
          x: cardX + cardW * 0.5 + 6,
          y: btnRowY,
          w: cardW * 0.5 - 26,
          h: 44,
          action: () => {
            session.advanceAfterVictory();
            resetStageView();
          },
        };
        activeButtons = [saveBtn, nextBtn];

        screenCtx.fillStyle = '#EFE4D1';
        roundRectPath(screenCtx, saveBtn.x, saveBtn.y, saveBtn.w, saveBtn.h, 12);
        screenCtx.fill();
        screenCtx.fillStyle = '#2B211B';
        screenCtx.font = '800 14px sans-serif';
        screenCtx.fillText('保存面单', saveBtn.x + saveBtn.w * 0.5, saveBtn.y + 22);

        screenCtx.fillStyle = '#E06D1B';
        roundRectPath(screenCtx, nextBtn.x, nextBtn.y, nextBtn.w, nextBtn.h, 12);
        screenCtx.fill();
        screenCtx.fillStyle = '#FFFFFF';
        screenCtx.fillText(
          snapshot?.nextButtonLabel ?? '下一关',
          nextBtn.x + nextBtn.w * 0.5,
          nextBtn.y + 22
        );

        // 在胜利弹窗上方继续叠加彩带粒子，避免庆祝特效被遮罩或卡片盖住
        renderer.drawConfettiOverlay(screenCtx, 0, boardOffsetY);
      } else {
        // 按 sessionId + stateVersion 缓存死局可执行复活选项，杜绝 60fps 每帧跑 A*
        const allChoices = reviveCache.getChoices(
          session.getSessionId(),
          session.getStateVersion(),
          st.status,
          () => session.getExecutableReviveOptions()
        );
        const visibleChoices = filterWechatReviveChoices(
          allChoices,
          Boolean(REWARDED_AD_UNIT_ID)
        );
        const modal = computeDeadEndModalLayout(
          metrics.windowWidth,
          metrics.windowHeight,
          metrics.topSafePx,
          visibleChoices.length
        );

        screenCtx.fillStyle = '#FDF9F0';
        screenCtx.strokeStyle = '#8A6642';
        screenCtx.lineWidth = 2;
        roundRectPath(
          screenCtx,
          modal.card.x,
          modal.card.y,
          modal.card.w,
          modal.card.h,
          20
        );
        screenCtx.fill();
        screenCtx.stroke();

        const progressPct = Math.round(
          (st.packedCatsCount / Math.max(1, st.totalCatsCount)) * 100
        );
        const revivesLeft = Math.max(0, st.maxRevives - st.revivesUsed);
        const subtitle =
          REWARDED_AD_UNIT_ID || visibleChoices.some((c) => c.isFreeOnce)
            ? `已装箱 ${progressPct}% · 救场 ${revivesLeft}/${st.maxRevives}`
            : `已装箱 ${progressPct}%`;

        screenCtx.fillStyle = '#2B211B';
        screenCtx.font = '900 20px sans-serif';
        screenCtx.textAlign = 'center';
        screenCtx.textBaseline = 'middle';
        screenCtx.fillText('猫垫已满', modal.card.x + modal.card.w * 0.5, modal.titleY);

        screenCtx.fillStyle = '#7A6552';
        screenCtx.font = '600 12px sans-serif';
        screenCtx.fillText(subtitle, modal.card.x + modal.card.w * 0.5, modal.subtitleY);

        const retryBtn: HitRect = {
          x: modal.retryBtn.x,
          y: modal.retryBtn.y,
          w: modal.retryBtn.w,
          h: modal.retryBtn.h,
          action: () => {
            session.restartCurrentLevel();
            resetStageView();
          },
        };
        const modalButtons: HitRect[] = [retryBtn];
        const adBusy = rewardedVideo.isInFlight();

        if (visibleChoices.length > 0) {
          visibleChoices.forEach((choice, idx) => {
            const rect = modal.choiceRects[idx];
            if (!rect) return;
            const vm = formatWechatReviveChoice(choice);
            const placement: AdPlacement =
              choice.type === 'magnet' ? 'revive_magnet' : 'revive_return_two';
            const isPrimary = idx === 0;
            const isLockedByAd = adBusy && !vm.isFree;

            modalButtons.push({
              x: rect.x,
              y: rect.y,
              w: rect.w,
              h: rect.h,
              action: () => {
                if (vm.isFree) {
                  const r = session.commitDirectPlacement(
                    placement,
                    Date.now(),
                    false,
                    Boolean(choice.usesReviveTicket)
                  );
                  if (r.applied && r.transition) {
                    handleTransition(r.transition);
                  } else {
                    api.showToast?.({ title: '当前方案暂不可用，请重玩', icon: 'none' });
                  }
                  return;
                }
                triggerRewardedPlacement(
                  placement,
                  '看完视频才可领奖',
                  '视频加载失败，请重试或重玩'
                );
              },
            });

            // 按钮卡片背景：主推方案暖橙高对比，第二方案暖米高亮描边
            if (isPrimary) {
              screenCtx.fillStyle = isLockedByAd ? '#C98A5B' : '#E06D1B';
              roundRectPath(screenCtx, rect.x, rect.y, rect.w, rect.h, 13);
              screenCtx.fill();
            } else {
              screenCtx.fillStyle = isLockedByAd ? '#F0E7D8' : '#FBF0DC';
              screenCtx.strokeStyle = isLockedByAd ? '#C8B59B' : '#E06D1B';
              screenCtx.lineWidth = 1.6;
              roundRectPath(screenCtx, rect.x, rect.y, rect.w, rect.h, 13);
              screenCtx.fill();
              screenCtx.stroke();
            }

            // 右侧「限免 / 看视频」角标
            const badgeText = isLockedByAd ? '加载中' : vm.badgeText;
            const badgeW = vm.isFree ? 42 : 52;
            const badgeH = 22;
            const badgeX = rect.x + rect.w - badgeW - 10;
            const badgeY = rect.y + (rect.h - badgeH) * 0.5;

            if (vm.isFree) {
              screenCtx.fillStyle = isPrimary ? '#FFF2C6' : '#E6F5EA';
            } else {
              screenCtx.fillStyle = isPrimary
                ? 'rgba(255, 255, 255, 0.22)'
                : '#FDE4C8';
            }
            roundRectPath(screenCtx, badgeX, badgeY, badgeW, badgeH, 11);
            screenCtx.fill();

            screenCtx.fillStyle = vm.isFree
              ? isPrimary
                ? '#8A4800'
                : '#1D6B3B'
              : isPrimary
                ? '#FFFFFF'
                : '#B84D05';
            screenCtx.font = '800 11px sans-serif';
            screenCtx.textAlign = 'center';
            screenCtx.textBaseline = 'middle';
            screenCtx.fillText(badgeText, badgeX + badgeW * 0.5, badgeY + badgeH * 0.5);

            // 左侧标题与效果副文（裁剪防撞角标）
            const textClipW = Math.max(80, badgeX - (rect.x + 12) - 6);
            screenCtx.save();
            screenCtx.beginPath();
            screenCtx.rect(rect.x + 10, rect.y, textClipW + 2, rect.h);
            screenCtx.clip();
            screenCtx.textAlign = 'left';
            screenCtx.textBaseline = 'middle';
            screenCtx.fillStyle = isPrimary ? '#FFFFFF' : '#2B211B';
            screenCtx.font = '800 13px sans-serif';
            screenCtx.fillText(vm.title, rect.x + 12, rect.y + 19);

            screenCtx.fillStyle = isPrimary
              ? 'rgba(255, 248, 238, 0.9)'
              : '#7A6552';
            screenCtx.font = '500 10.5px sans-serif';
            screenCtx.fillText(vm.subtitle, rect.x + 12, rect.y + 38);
            screenCtx.restore();
          });
        } else if (modal.emptyHintY !== null) {
          screenCtx.fillStyle = '#6E5C4D';
          screenCtx.font = '700 13px sans-serif';
          screenCtx.textAlign = 'center';
          screenCtx.textBaseline = 'middle';
          const fallbackNote = !REWARDED_AD_UNIT_ID
            ? '换个出猫顺序，重开本关再试吧'
            : st.revivesUsed >= st.maxRevives
              ? '本关救场次数已用完，换个顺序再试吧'
              : '当前盘面暂无可兑现救场方案，请重开本关';
          screenCtx.fillText(
            fallbackNote,
            modal.card.x + modal.card.w * 0.5,
            modal.emptyHintY
          );
        }

        activeButtons = modalButtons;

        screenCtx.fillStyle = '#EFE4D1';
        roundRectPath(
          screenCtx,
          retryBtn.x,
          retryBtn.y,
          retryBtn.w,
          retryBtn.h,
          12
        );
        screenCtx.fill();
        screenCtx.fillStyle = '#2B211B';
        screenCtx.font = '800 14px sans-serif';
        screenCtx.textAlign = 'center';
        screenCtx.textBaseline = 'middle';
        screenCtx.fillText(
          '重玩本关',
          retryBtn.x + retryBtn.w * 0.5,
          retryBtn.y + retryBtn.h * 0.5
        );
      }
    } else if (containerModalOpen) {
      renderContainerModal();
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

    if (loungeOpen && !containerModalOpen) {
      loungeRenderer.handlePointerDown(clientX, clientY);
      return;
    }

    if (splashVisible || containerModalOpen) return;
    const st = session.getState();
    // 终局延迟演出与终局弹窗期间均禁止棋盘继续点按
    if (st.status !== 'playing') return;

    if (renderer.hitTestSixthSlotUnlock(clientX, clientY)) {
      sound.playTone(540, 620, 0.06, 0.09);
      if (session.getReviveTickets() > 0) {
        const ticketRes = session.commitDirectPlacement(
          'preunlock_sixth_slot',
          Date.now(),
          false,
          true
        );
        if (ticketRes.applied && ticketRes.transition) {
          renderer.triggerTransientPill('已用 1 张礼盒券 · 解锁第 6 猫垫');
          handleTransition(ticketRes.transition);
          return;
        }
      }
      if (!REWARDED_AD_UNIT_ID) {
        renderer.triggerTransientPill('善用 5 格猫垫腾挪即可过关');
        api.showToast?.({ title: '善用 5 格猫垫腾挪即可过关', icon: 'none' });
        return;
      }
      triggerRewardedPlacement(
        'preunlock_sixth_slot',
        '看完视频才可解锁第 6 垫',
        '视频加载失败，请稍后重试'
      );
      return;
    }

    // 未达 4/5 预警态点击第 6 垫时给出明确轻震/提示反馈
    if (renderer.hitTestSixthSlotBounds(clientX, clientY)) {
      sound.playTone(260, 210, 0.09, 0.09);
      renderer.triggerSixthSlotLockedHint();
      return;
    }

    const cell = renderer.hitTestGridCell(clientX, clientY);
    if (!cell) return;

    // 点击猫隧道洞口时给出明确弹性与提示反馈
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
    if (!loungeOpen || containerModalOpen) return;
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

  // 统一前后台可见性控制的主合成循环：wx.onHide 停 RAF，wx.onShow 同步重置外层与棋盘渲染器时钟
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
