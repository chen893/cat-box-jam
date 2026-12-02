import { isWarningState } from '@cat-box-jam/core';
import { roundRectPath } from '@cat-box-jam/render';
import type { GameSessionController } from '@cat-box-jam/session';
import {
  computeWechatHudLayout,
  computeWechatPropDockLayout,
} from './wechat-runtime.ts';
import type { WxHostMetrics } from './wx-adapter.ts';
import { drawFlameIcon, drawSpeakerIcon, type HitRect } from './wx-ui-types.ts';

export interface WxHudRenderContext {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  hudBarH: number;
  session: GameSessionController;
  loungeOpen: boolean;
  restartArmed: boolean;
  hasRewardedAdUnit: boolean;
  nowMs: number;
  onToggleMute: () => void;
  onOpenHome: () => void;
  onOpenLevelsOrMode: () => void;
  onRestartTap: () => void;
  onUndoTap: () => void;
  onEvacuateTap: () => void;
  onHintTap: () => void;
}

export function renderWxTopHud(
  params: WxHudRenderContext,
  buttons: HitRect[]
): void {
  const {
    ctx,
    metrics,
    hudBarH,
    session,
    loungeOpen,
    restartArmed,
    onToggleMute,
    onOpenHome,
    onOpenLevelsOrMode,
    onRestartTap,
  } = params;

  const level = session.getLevel();
  const hud = computeWechatHudLayout(metrics.windowWidth, metrics.topSafePx, hudBarH);

  ctx.fillStyle = '#FBF6EC';
  ctx.strokeStyle = '#CBB799';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, hud.bar.x, hud.bar.y, hud.bar.w, hud.bar.h, 14);
  ctx.fill();
  ctx.stroke();

  // 左侧关卡标题 + 连胜火焰 + 加急徽章（裁剪防撞按钮）
  const streak = session.getWinStreak();
  const isCrux = !session.isDaily() && level.tier === 'crux';
  const titleLabel = session.isDaily()
    ? '每日残局'
    : `Lv.${level.levelNumber}`;

  ctx.save();
  ctx.beginPath();
  ctx.rect(hud.titleClip.x, hud.titleClip.y, hud.titleClip.w, hud.titleClip.h);
  ctx.clip();
  ctx.fillStyle = '#2B211B';
  ctx.font = `900 ${hud.titleFontPx}px sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const cy = hud.bar.y + hud.bar.h * 0.5;
  ctx.fillText(titleLabel, hud.titleTextX, cy);

  let cursorX = hud.titleTextX + ctx.measureText(titleLabel).width + 6;
  if (streak >= 2) {
    const pillW = streak >= 10 ? 40 : 34;
    const pillH = 20;
    ctx.fillStyle = '#FFE8C2';
    ctx.strokeStyle = '#E08222';
    ctx.lineWidth = 1;
    roundRectPath(ctx, cursorX, cy - pillH * 0.5, pillW, pillH, 10);
    ctx.fill();
    ctx.stroke();
    drawFlameIcon(ctx, cursorX + 10, cy, 0.88);
    ctx.fillStyle = '#A93C00';
    ctx.font = '900 11px sans-serif';
    ctx.fillText(String(streak), cursorX + 18, cy + 0.5);
    cursorX += pillW + 5;
  }

  if (isCrux) {
    const badgeW = 30;
    const badgeH = 19;
    ctx.fillStyle = '#FDE7DC';
    ctx.strokeStyle = '#E07A50';
    ctx.lineWidth = 1;
    roundRectPath(ctx, cursorX, cy - badgeH * 0.5, badgeW, badgeH, 9.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#B83D14';
    ctx.font = '800 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('加急', cursorX + badgeW * 0.5, cy + 0.5);
  }
  ctx.restore();

  // 静音按钮
  const muted = session.isMuted();
  buttons.push({
    x: hud.muteBtn.x,
    y: hud.muteBtn.y,
    w: hud.muteBtn.w,
    h: hud.muteBtn.h,
    action: onToggleMute,
  });
  ctx.fillStyle = muted ? '#EFE5D7' : '#F2E6D0';
  ctx.strokeStyle = muted ? '#C97B4B' : '#CBB799';
  ctx.lineWidth = 1.2;
  roundRectPath(ctx, hud.muteBtn.x, hud.muteBtn.y, hud.muteBtn.w, hud.muteBtn.h, 8);
  ctx.fill();
  ctx.stroke();
  drawSpeakerIcon(
    ctx,
    hud.muteBtn.x + hud.muteBtn.w * 0.5,
    hud.muteBtn.y + hud.muteBtn.h * 0.5,
    muted
  );

  const drawHudPill = (
    rect: { x: number; y: number; w: number; h: number },
    label: string,
    highlight: boolean,
    dot: boolean,
    danger: boolean,
    action: () => void
  ): void => {
    buttons.push({ x: rect.x, y: rect.y, w: rect.w, h: rect.h, action });
    ctx.fillStyle = danger ? '#FFEBEE' : highlight ? '#FDE4C8' : '#F2E6D0';
    ctx.strokeStyle = danger ? '#D32F2F' : highlight ? '#E06D1B' : '#CBB799';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = danger ? '#C62828' : highlight ? '#B84D05' : '#2B211B';
    ctx.font = `700 ${hud.btnFontPx}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, rect.x + rect.w * 0.5, rect.y + rect.h * 0.5);
    if (dot) {
      ctx.fillStyle = '#E06D1B';
      ctx.beginPath();
      ctx.arc(rect.x + rect.w - 4, rect.y + 4, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const hasHomeDot =
    session.hasUnseenLoungeBadges() || session.getCheckInStatus().canClaimToday;
  drawHudPill(hud.skinBtn, '主页', loungeOpen, hasHomeDot, false, onOpenHome);
  drawHudPill(
    hud.modeBtn,
    session.isDaily() ? '主线' : '选关',
    session.isDaily(),
    false,
    false,
    onOpenLevelsOrMode
  );
  drawHudPill(
    hud.restartBtn,
    restartArmed ? '确认' : '重玩',
    false,
    false,
    restartArmed,
    onRestartTap
  );
}

/**
 * 底部克制低对比 3 键主动道具胶囊（撤回 / 移出2猫 / 提示）：
 * 平时安静不抢盘面焦点，4/5 预警态轻柔暖金呼吸提示。
 */
export function renderWxBottomPropDock(
  params: WxHudRenderContext,
  buttons: HitRect[]
): void {
  const {
    ctx,
    metrics,
    session,
    hasRewardedAdUnit,
    nowMs,
    onUndoTap,
    onEvacuateTap,
    onHintTap,
  } = params;
  const st = session.getState();
  const isPlaying = st.status === 'playing';
  const warn = isPlaying && isWarningState(st);
  const pulse = warn ? 0.5 + 0.5 * Math.sin(nowMs * 0.0055) : 0;
  const dock = computeWechatPropDockLayout(
    metrics.windowWidth,
    metrics.windowHeight,
    metrics.bottomSafePx
  );
  const quotaLeft = session.getDailyReviveQuotaRemaining();

  const resolveBadge = (
    freeCount: number,
    exhausted: boolean
  ): { text: string; bg: string; fg: string } => {
    if (exhausted) {
      return { text: '已用', bg: '#ABA092', fg: '#FFFDF8' };
    }
    if (freeCount > 0) {
      return { text: String(freeCount), bg: '#2E7D32', fg: '#FFFFFF' };
    }
    if (hasRewardedAdUnit) {
      return { text: '视频', bg: '#D86E1C', fg: '#FFFFFF' };
    }
    return quotaLeft > 0
      ? { text: `免${quotaLeft}`, bg: '#2E7D32', fg: '#FFFFFF' }
      : { text: '已满', bg: '#ABA092', fg: '#FFFDF8' };
  };

  const drawPropPill = (
    rect: { x: number; y: number; w: number; h: number },
    label: string,
    enabled: boolean,
    badge: { text: string; bg: string; fg: string },
    action: () => void
  ): void => {
    buttons.push({ x: rect.x, y: rect.y, w: rect.w, h: rect.h, action });
    ctx.save();
    ctx.globalAlpha = enabled ? (warn ? 0.96 : 0.84) : 0.48;
    ctx.fillStyle =
      warn && enabled
        ? `rgba(255, 248, 232, ${0.9 + pulse * 0.08})`
        : 'rgba(255, 251, 244, 0.82)';
    ctx.strokeStyle =
      warn && enabled
        ? `rgba(224, 109, 27, ${0.55 + pulse * 0.35})`
        : 'rgba(176, 146, 108, 0.56)';
    ctx.lineWidth = warn && enabled ? 1.5 : 1.1;
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, rect.h * 0.5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = enabled ? '#4A3624' : '#8A7662';
    ctx.font = '800 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, rect.x + rect.w * 0.5 - 6, rect.y + rect.h * 0.5 + 0.5);

    // 右上轻角标
    const bw = Math.max(22, badge.text.length * 8 + 10);
    const bh = 16;
    const bx = rect.x + rect.w - bw + 2;
    const by = rect.y - 5;
    ctx.fillStyle = badge.bg;
    roundRectPath(ctx, bx, by, bw, bh, 8);
    ctx.fill();
    ctx.fillStyle = badge.fg;
    ctx.font = '800 9.5px sans-serif';
    ctx.fillText(badge.text, bx + bw * 0.5, by + bh * 0.5 + 0.5);
    ctx.restore();
  };

  drawPropPill(
    dock.undoBtn,
    '撤回',
    isPlaying && session.canUndoLastMove(),
    resolveBadge(0, session.getRemainingUndos() <= 0),
    onUndoTap
  );

  drawPropPill(
    dock.evacuateBtn,
    '移出2猫',
    isPlaying && session.canEvacuateTray(),
    resolveBadge(0, st.evacuateUsed >= st.maxEvacuate),
    onEvacuateTap
  );

  drawPropPill(
    dock.hintBtn,
    '提示',
    isPlaying,
    resolveBadge(session.getRemainingFreeHints(), false),
    onHintTap
  );
}
