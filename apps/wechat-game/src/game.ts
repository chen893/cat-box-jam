import { BoardRenderer, roundRectPath } from '@cat-box-jam/render';
import {
  GameSessionController,
  WECHAT_GAME_PLATFORM_POLICY,
  type SessionTransitionOutput,
} from '@cat-box-jam/session';
import {
  createWxBoardHost,
  exportAndSaveWxReceipt,
  readWxHostMetrics,
  showWxRewardedVideo,
  WxMinimalSoundBridge,
  WxStorageAdapter,
} from './wx-adapter.ts';
import type { WxGameGlobal } from './wx-types.ts';

/**
 * 微信流量主激励视频位 ID：
 * 提审打包时通过环境变量 VITE_WX_REWARDED_AD_UNIT_ID=adunit-xxx 注入；
 * 未配置时自动隐藏非限免看视频按钮并给出清晰提示，杜绝点击无反应。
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

/**
 * 微信小游戏交付壳（零 DOM、主画布由壳首次 wx.createCanvas() 创建并传入共享渲染层）
 */
async function bootstrapWechatGame(api: WxGameGlobal): Promise<void> {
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
  const boardCanvas = api.createCanvas();
  const boardHost = createWxBoardHost(api, metrics, boardOffsetY);
  const renderer = new BoardRenderer(boardCanvas, boardHost);

  const session = new GameSessionController({
    storage: new WxStorageAdapter(api),
    policy: WECHAT_GAME_PLATFORM_POLICY,
  });
  const sound = new WxMinimalSoundBridge(api);

  await session.init();
  sound.setMuted(session.isMuted());
  renderer.setContainerSkin(session.getSelectedContainer());
  renderer.setMechanicHintBanner(session.getActiveMechanicHint());
  renderer.setState(session.getState(), { resetFx: true });
  renderer.setTutorialTarget(session.computeTutorialGuide());

  let activeButtons: HitRect[] = [];

  const resetStageView = (): void => {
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

  const handleTransition = (out: SessionTransitionOutput): void => {
    if (out.ignored) return;
    if (out.mechanicHintCleared) renderer.setMechanicHintBanner(null);
    if (out.clutchJustTriggered) renderer.triggerClutchBadge();
    renderer.setState(out.nextState, { resetFx: false });
    renderer.ingestEvents(out.events, out.prevState);
    renderer.setTutorialTarget(session.computeTutorialGuide());

    if (out.vibratePattern) {
      api.vibrateShort?.({ type: 'light' });
    }
    for (const ev of out.events) {
      if (ev.type === 'cat_slid_out') sound.playTone(460, 680, 0.16);
      else if (ev.type === 'cat_blocked_bump') sound.playTone(170, 62, 0.12, 0.18);
      else if (ev.type === 'box_sealed') sound.playTone(320, 880, 0.18, 0.16);
      else if (ev.type === 'game_won') renderer.triggerVictoryConfetti();
    }
    if (out.maxComboInBatch >= 2) {
      renderer.triggerComboPopup(out.maxComboInBatch);
    }
  };

  const renderCompositeFrame = (): void => {
    const now = Date.now();
    renderer.renderFrame(now);

    screenCtx.save();
    screenCtx.setTransform(metrics.pixelRatio, 0, 0, metrics.pixelRatio, 0, 0);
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

    // 纯 Canvas 极简顶栏 HUD（自动避让微信右上角胶囊）
    activeButtons = [];
    const level = session.getLevel();
    const hudY = metrics.topSafePx;
    screenCtx.fillStyle = '#FBF6EC';
    screenCtx.strokeStyle = '#CBB799';
    screenCtx.lineWidth = 1.5;
    roundRectPath(screenCtx, 10, hudY, metrics.windowWidth - 20, hudBarH, 14);
    screenCtx.fill();
    screenCtx.stroke();

    screenCtx.fillStyle = '#2B211B';
    screenCtx.font = '800 15px sans-serif';
    screenCtx.textAlign = 'left';
    screenCtx.textBaseline = 'middle';
    screenCtx.fillText(
      `${session.isDaily() ? '每日残局' : `Lv.${level.levelNumber}`} · ${level.title}`,
      24,
      hudY + hudBarH * 0.5
    );

    const restartBtn: HitRect = {
      x: metrics.windowWidth - 78,
      y: hudY + 7,
      w: 58,
      h: 30,
      action: () => {
        session.restartCurrentLevel();
        resetStageView();
      },
    };
    activeButtons.push(restartBtn);
    screenCtx.fillStyle = '#F2E6D0';
    roundRectPath(screenCtx, restartBtn.x, restartBtn.y, restartBtn.w, restartBtn.h, 9);
    screenCtx.fill();
    screenCtx.stroke();
    screenCtx.fillStyle = '#2B211B';
    screenCtx.font = '700 12px sans-serif';
    screenCtx.textAlign = 'center';
    screenCtx.fillText('重玩', restartBtn.x + restartBtn.w * 0.5, restartBtn.y + 15);

    // 终局浮层（通关 / 死局均在纯 Canvas 上给出可达出口）
    const st = session.getState();
    if (st.status === 'won' || st.status === 'lost') {
      screenCtx.fillStyle = 'rgba(34, 23, 14, 0.56)';
      screenCtx.fillRect(0, 0, metrics.windowWidth, metrics.windowHeight);

      const cardW = Math.min(320, metrics.windowWidth - 36);
      const cardH = 210;
      const cardX = (metrics.windowWidth - cardW) * 0.5;
      const cardY = (metrics.windowHeight - cardH) * 0.5;

      screenCtx.fillStyle = '#FDF9F0';
      screenCtx.strokeStyle = '#8A6642';
      screenCtx.lineWidth = 2;
      roundRectPath(screenCtx, cardX, cardY, cardW, cardH, 20);
      screenCtx.fill();
      screenCtx.stroke();

      screenCtx.fillStyle = '#2B211B';
      screenCtx.font = '900 20px sans-serif';
      screenCtx.textAlign = 'center';
      screenCtx.fillText(
        st.status === 'won' ? '封箱发车' : '猫垫已满',
        cardX + cardW * 0.5,
        cardY + 42
      );

      if (st.status === 'won') {
        const snapshot = session.getLastVictorySnapshot();
        const saveBtn: HitRect = {
          x: cardX + 20,
          y: cardY + 132,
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
          y: cardY + 132,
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
      } else {
        const choices = session.getExecutableReviveOptions();
        const firstChoice = choices.find(
          (c) => c.isFreeOnce || Boolean(REWARDED_AD_UNIT_ID)
        );
        const retryBtn: HitRect = {
          x: cardX + 20,
          y: cardY + 144,
          w: cardW - 40,
          h: 42,
          action: () => {
            session.restartCurrentLevel();
            resetStageView();
          },
        };
        activeButtons = [retryBtn];

        if (firstChoice) {
          const reviveBtn: HitRect = {
            x: cardX + 20,
            y: cardY + 88,
            w: cardW - 40,
            h: 44,
            action: () => {
              const placement =
                firstChoice.type === 'magnet' ? 'revive_magnet' : 'revive_return_two';
              if (firstChoice.isFreeOnce) {
                const r = session.commitDirectPlacement(placement, Date.now(), false);
                if (r.applied && r.transition) handleTransition(r.transition);
                return;
              }
              const sid = session.getSessionId();
              void showWxRewardedVideo(api, REWARDED_AD_UNIT_ID).then((adRes) => {
                if (session.getSessionId() !== sid) return;
                if (!adRes.ended) {
                  api.showToast?.({
                    title: adRes.error ? '视频加载失败，请重试或重玩' : '看完视频才可领奖',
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
            },
          };
          activeButtons.push(reviveBtn);

          screenCtx.fillStyle = '#E06D1B';
          roundRectPath(screenCtx, reviveBtn.x, reviveBtn.y, reviveBtn.w, reviveBtn.h, 12);
          screenCtx.fill();
          screenCtx.fillStyle = '#FFFFFF';
          screenCtx.font = '800 14px sans-serif';
          screenCtx.fillText(
            firstChoice.isFreeOnce ? '限免救场续玩' : '看视频救场续玩',
            reviveBtn.x + reviveBtn.w * 0.5,
            reviveBtn.y + 22
          );
        } else {
          screenCtx.fillStyle = '#6E5C4D';
          screenCtx.font = '700 13px sans-serif';
          screenCtx.fillText(
            REWARDED_AD_UNIT_ID ? '本关救场已用完，重开再试吧' : '暂未配置广告位，请重开本关',
            cardX + cardW * 0.5,
            cardY + 108
          );
        }

        screenCtx.fillStyle = '#EFE4D1';
        roundRectPath(screenCtx, retryBtn.x, retryBtn.y, retryBtn.w, retryBtn.h, 12);
        screenCtx.fill();
        screenCtx.fillStyle = '#2B211B';
        screenCtx.font = '800 14px sans-serif';
        screenCtx.fillText('重玩本关', retryBtn.x + retryBtn.w * 0.5, retryBtn.y + 21);
      }
    }

    screenCtx.restore();
    requestAnimationFrame(renderCompositeFrame);
  };

  api.onTouchStart((e) => {
    const touch = e.touches?.[0];
    if (!touch) return;
    sound.unlock();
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

    if (session.getState().status !== 'playing') return;

    if (renderer.hitTestSixthSlotUnlock(clientX, clientY)) {
      if (!REWARDED_AD_UNIT_ID) {
        renderer.triggerTransientPill('暂未配置激励视频广告位');
        api.showToast?.({ title: '暂未配置激励视频广告位', icon: 'none' });
        return;
      }
      const sid = session.getSessionId();
      void showWxRewardedVideo(api, REWARDED_AD_UNIT_ID).then((adRes) => {
        if (session.getSessionId() !== sid) return;
        if (!adRes.ended) {
          api.showToast?.({
            title: adRes.error ? '视频加载失败，请稍后重试' : '看完视频才可解锁第 6 垫',
            icon: 'none',
          });
          return;
        }
        const r = session.commitDirectPlacement('preunlock_sixth_slot', Date.now(), false);
        if (r.applied && r.transition) handleTransition(r.transition);
      });
      return;
    }

    const cell = renderer.hitTestGridCell(clientX, clientY);
    if (!cell) return;
    const out = session.tapGridCell(cell.x, cell.y, Date.now());
    handleTransition(out);
  });

  requestAnimationFrame(renderCompositeFrame);
}

if (typeof wx !== 'undefined') {
  void bootstrapWechatGame(wx);
}
