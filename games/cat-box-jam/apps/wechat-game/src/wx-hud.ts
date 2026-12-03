import type { PropAccessBadge } from '@cat-box-jam/core';
import { roundRectPath } from '@cat-box-jam/render';
import { GAME_COPY, type GameSessionController } from '@cat-box-jam/session';
import { computeWechatPropDockLayout } from './wechat-runtime.ts';
import type { WxHostMetrics } from './wx-adapter.ts';
import {
  drawCircleSurface,
  drawFlameIcon,
  drawIconFishTreat,
  drawIconHint,
  drawIconHome,
  drawIconPlayTriangle,
  drawIconRestart,
  drawIconRewindBox,
  drawIconUndo,
  drawSpeakerIcon,
  drawTactilePill,
  WX_INK,
  WX_INK_DEEP,
  wxFont,
  type HitRect,
  type TactilePillVariant,
} from './wx-ui-types.ts';

export interface WxHudRenderContext {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  hudBarH: number;
  session: GameSessionController;
  loungeOpen: boolean;
  restartArmed: boolean;
  restartWarnStreak: boolean;
  hasRewardedAdUnit: boolean;
  nowMs: number;
  onToggleMute: () => void;
  onOpenHome: () => void;
  onRestartTap: () => void;
  onUndoTap: () => void;
  onRewindBoxTap: () => void;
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
    restartArmed,
    restartWarnStreak,
    onToggleMute,
    onOpenHome,
    onRestartTap,
  } = params;

  const w = metrics.windowWidth;
  const compact = w < 360;
  const padX = compact ? 10 : 12;
  const btnR = compact ? 17 : 19;
  const cy = metrics.topSafePx + hudBarH * 0.5;

  const homeCx = padX + btnR;
  buttons.push({
    x: homeCx - btnR,
    y: cy - btnR,
    w: btnR * 2,
    h: btnR * 2,
    action: onOpenHome,
  });
  drawCircleSurface(ctx, homeCx, cy, btnR, 'cream');
  drawIconHome(ctx, homeCx, cy, compact ? 18 : 20, WX_INK);

  const isLv1Fresh = session.getCompletedMainCount() === 0;
  const hasHomeDot =
    !isLv1Fresh &&
    (session.hasUnseenLoungeBadges() || session.getCheckInStatus().canClaimToday);
  if (hasHomeDot) {
    ctx.fillStyle = '#FF4D4F';
    ctx.strokeStyle = '#FFFAF0';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(homeCx + btnR - 4, cy - btnR + 4, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  const fishTreats = session.getFishTreats();
  const fishText = `×${fishTreats}`;
  const fishFontPx = compact ? 11 : 12.5;
  const fishIconSize = compact ? 14 : 16;
  const fishPadL = compact ? 6 : 7;
  const fishPadR = compact ? 7 : 8;
  const fishPillH = compact ? 27 : 30;
  ctx.font = wxFont(900, fishFontPx);
  const fishTextW = Math.ceil(ctx.measureText(fishText).width);
  const fishPillW = Math.max(
    compact ? 42 : 47,
    fishPadL + fishIconSize + 3 + fishTextW + fishPadR
  );
  const fishPillX = Math.round(homeCx + btnR + (compact ? 5 : 6));
  const fishPillY = Math.round(cy - fishPillH * 0.5);
  drawTactilePill(
    ctx,
    fishPillX,
    fishPillY,
    fishPillW,
    fishPillH,
    fishPillH * 0.5,
    fishTreats > 0 ? 'sunny' : 'muted',
    false
  );
  drawIconFishTreat(
    ctx,
    fishPillX + fishPadL + fishIconSize * 0.5,
    cy,
    fishIconSize,
    fishTreats > 0 ? WX_INK : '#8A7158'
  );
  ctx.fillStyle = fishTreats > 0 ? WX_INK_DEEP : '#7C5C43';
  ctx.font = wxFont(900, fishFontPx);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(fishText, fishPillX + fishPadL + fishIconSize + 3, cy + 0.5);

  const gap = compact ? 6 : 8;
  const soundCx = w - padX - btnR;
  const restartCx = soundCx - btnR * 2 - gap;

  buttons.push({
    x: restartCx - btnR,
    y: cy - btnR,
    w: btnR * 2,
    h: btnR * 2,
    action: onRestartTap,
  });
  drawCircleSurface(ctx, restartCx, cy, btnR, restartArmed ? 'red' : 'cream');
  drawIconRestart(
    ctx,
    restartCx,
    cy,
    compact ? 17 : 19,
    restartArmed ? '#FFFFFF' : WX_INK
  );

  buttons.push({
    x: soundCx - btnR,
    y: cy - btnR,
    w: btnR * 2,
    h: btnR * 2,
    action: onToggleMute,
  });
  drawCircleSurface(ctx, soundCx, cy, btnR, 'cream');
  drawSpeakerIcon(ctx, soundCx, cy, session.isMuted(), compact ? 17 : 20);

  const level = session.getLevel();
  const streak = session.getWinStreak();
  const isDaily = session.isDaily();
  const isCrux = !isDaily && level.tier === 'crux';
  const cruxBonusAvailable =
    isCrux &&
    !session.getActiveChallenge() &&
    !session.getSave().claimedCruxBonusLevels.includes(level.id);

  const sideClearance = compact ? 6 : 7;
  const leftBound = fishPillX + fishPillW + sideClearance;
  const rightBound = restartCx - btnR - sideClearance;
  const maxPlaqueW = Math.max(74, rightBound - leftBound);

  const cruxGoalText = '+1鱼干';
  ctx.font = wxFont(900, 10.5);
  const rawCruxGoalW = cruxBonusAvailable
    ? Math.ceil(ctx.measureText(cruxGoalText).width) + 12
    : 0;

  const lvLabel = isDaily ? GAME_COPY.dailyModeName : `Lv.${level.levelNumber}`;
  ctx.font = wxFont(900, compact ? 14 : 16);
  const lvW = ctx.measureText(lvLabel).width;
  const streakW = streak >= 2 ? (streak >= 10 ? 42 : 36) : 0;
  const fullContentW =
    lvW +
    (rawCruxGoalW > 0 ? rawCruxGoalW + 5 : 0) +
    (streakW > 0 ? streakW + 6 : 0);
  const cruxGoalW =
    rawCruxGoalW > 0 && fullContentW + 14 > maxPlaqueW && streakW > 0
      ? 0
      : rawCruxGoalW;
  const contentW =
    lvW +
    (cruxGoalW > 0 ? cruxGoalW + 5 : 0) +
    (streakW > 0 ? streakW + 6 : 0);
  const plaqueW = Math.min(
    maxPlaqueW,
    Math.max(compact ? 74 : 82, Math.ceil(contentW) + (compact ? 18 : 22))
  );
  const plaqueH = compact ? 32 : 34;
  const idealPlaqueX = Math.round((w - plaqueW) * 0.5);
  const plaqueX = Math.max(leftBound, Math.min(rightBound - plaqueW, idealPlaqueX));
  const plaqueY = Math.round(cy - plaqueH * 0.5);

  drawTactilePill(ctx, plaqueX, plaqueY, plaqueW, plaqueH, plaqueH * 0.5, 'cream', false);

  let cursorX = plaqueX + (plaqueW - contentW) * 0.5;
  ctx.fillStyle = WX_INK_DEEP;
  ctx.font = wxFont(900, compact ? 14 : 16);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(lvLabel, cursorX, cy + 0.5);
  cursorX += lvW;

  if (cruxGoalW > 0) {
    cursorX += 5;
    const goalH = 19;
    ctx.fillStyle = '#FFF1CC';
    ctx.strokeStyle = '#D97A16';
    ctx.lineWidth = 1.3;
    roundRectPath(ctx, cursorX, cy - goalH * 0.5, cruxGoalW, goalH, 9.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#A84700';
    ctx.font = wxFont(900, 10.5);
    ctx.textAlign = 'center';
    ctx.fillText(cruxGoalText, cursorX + cruxGoalW * 0.5, cy + 0.5);
    ctx.textAlign = 'left';
    cursorX += cruxGoalW;
  }

  if (streak >= 2) {
    cursorX += 6;
    const pillH = 20;
    ctx.fillStyle = '#FFE49E';
    ctx.strokeStyle = WX_INK;
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, cursorX, cy - pillH * 0.5, streakW, pillH, 10);
    ctx.fill();
    ctx.stroke();
    drawFlameIcon(ctx, cursorX + 10, cy, 0.85);
    ctx.fillStyle = '#9E3500';
    ctx.font = wxFont(900, 11);
    ctx.fillText(String(streak), cursorX + 18, cy + 0.5);
  }

  if (isCrux) {
    ctx.save();
    ctx.translate(plaqueX + plaqueW - 2, plaqueY + 2);
    ctx.rotate(0.2);
    ctx.fillStyle = '#D93B3B';
    ctx.strokeStyle = '#FFFAF0';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFAF0';
    ctx.font = wxFont(900, 10.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(GAME_COPY.levelCruxBadge, 0, 0.5);
    ctx.restore();
  }

  if (restartArmed) {
    const toastText = restartWarnStreak
      ? GAME_COPY.toastRestartStreakWarn(streak)
      : GAME_COPY.toastRestartConfirm;
    ctx.save();
    ctx.font = wxFont(900, 12);
    const tw = Math.min(w - 32, ctx.measureText(toastText).width + 28);
    const th = 28;
    const tx = (w - tw) * 0.5;
    const ty = metrics.topSafePx + hudBarH + 5;
    ctx.fillStyle = restartWarnStreak ? '#FFF0ED' : '#FFF9EC';
    ctx.strokeStyle = restartWarnStreak ? '#C62828' : WX_INK;
    ctx.lineWidth = 2;
    roundRectPath(ctx, tx, ty, tw, th, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = restartWarnStreak ? '#A61C1C' : WX_INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(toastText, w * 0.5, ty + th * 0.5 + 0.5);
    ctx.restore();
  }
}

type WxPropBadgeView =
  | { kind: 'text'; text: string; bg: string }
  | { kind: 'video'; bg: string };

function mapPropBadgeToWxView(
  spec: PropAccessBadge,
  enabled: boolean
): WxPropBadgeView {
  if (!enabled) {
    return {
      kind: 'text',
      text: spec.kind === 'video' ? '看视频' : spec.text,
      bg: '#9E8D7A',
    };
  }
  switch (spec.kind) {
    case 'video':
      return { kind: 'video', bg: '#EA731D' };
    case 'fish':
      return { kind: 'text', text: spec.text, bg: '#C66A12' };
    case 'insufficient_fish':
      return { kind: 'text', text: spec.text, bg: '#9E8D7A' };
    case 'owned':
    case 'free_level':
    case 'daily_quota':
      return { kind: 'text', text: spec.text, bg: '#2F9E53' };
  }
}

export function renderWxBottomPropDock(
  params: WxHudRenderContext,
  buttons: HitRect[]
): void {
  const {
    ctx,
    metrics,
    session,
    nowMs,
    onUndoTap,
    onRewindBoxTap,
    onHintTap,
  } = params;
  const st = session.getState();
  const isPlaying = st.status === 'playing';
  const docksFull = isPlaying && st.docks.length >= st.maxDocks;
  const pulseLift = docksFull ? Math.sin(nowMs * 0.0055) * 1.4 : 0;
  const dock = computeWechatPropDockLayout(
    metrics.windowWidth,
    metrics.windowHeight,
    metrics.bottomSafePx
  );

  const drawPropPill = (
    rect: { x: number; y: number; w: number; h: number },
    label: string,
    variant: TactilePillVariant,
    enabled: boolean,
    badge: WxPropBadgeView,
    drawIcon: (ix: number, iy: number) => void,
    action: () => void
  ): void => {
    buttons.push({ x: rect.x, y: rect.y, w: rect.w, h: rect.h, action });
    const ry = rect.y - (docksFull && enabled ? Math.max(0, pulseLift) : 0);

    ctx.save();
    drawTactilePill(ctx, rect.x, ry, rect.w, rect.h, 15, variant, !enabled);

    const inkColor = enabled ? WX_INK_DEEP : '#8A7662';
    ctx.font = wxFont(900, rect.w < 86 ? 12 : 13);
    const textW = ctx.measureText(label).width;
    const iconSize = 19;
    const contentGap = 5;
    const totalW = iconSize + contentGap + textW;
    const startX = rect.x + (rect.w - totalW) * 0.5;
    const midY = ry + rect.h * 0.5;

    if (!enabled) ctx.globalAlpha = 0.55;
    drawIcon(startX + iconSize * 0.5, midY);

    ctx.fillStyle = inkColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, startX + iconSize + contentGap, midY + 0.5);
    ctx.globalAlpha = 1;

    const bh = 18;
    ctx.font = wxFont(900, 10);
    const bw =
      badge.kind === 'video'
        ? 18
        : Math.max(18, Math.ceil(ctx.measureText(badge.text).width) + 10);
    const bx = rect.x + rect.w - bw + 3;
    const by = ry - 6;

    ctx.fillStyle = badge.bg;
    ctx.strokeStyle = WX_INK;
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, bx, by, bw, bh, 9);
    ctx.fill();
    ctx.stroke();

    if (badge.kind === 'video') {
      drawIconPlayTriangle(ctx, bx + bw * 0.5 + 0.5, by + bh * 0.5, 8, '#FFFFFF');
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = wxFont(900, 10);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge.text, bx + bw * 0.5, by + bh * 0.5 + 0.5);
    }

    ctx.restore();
  };

  const canUndo = isPlaying && session.canUndoLastMove();
  drawPropPill(
    dock.undoBtn,
    GAME_COPY.propUndo,
    'sky',
    canUndo,
    mapPropBadgeToWxView(session.getPropAccessBadge('undo'), canUndo),
    (ix, iy) => drawIconUndo(ctx, ix, iy, 19, WX_INK),
    onUndoTap
  );

  const canRewindBox = isPlaying && session.canUndoToBeforeLastBox();
  drawPropPill(
    dock.rewindBoxBtn,
    GAME_COPY.propUndoBox,
    'peach',
    canRewindBox,
    mapPropBadgeToWxView(session.getPropAccessBadge('swap'), canRewindBox),
    (ix, iy) => drawIconRewindBox(ctx, ix, iy, 19, WX_INK),
    onRewindBoxTap
  );

  drawPropPill(
    dock.hintBtn,
    GAME_COPY.propHint,
    'sunny',
    isPlaying,
    mapPropBadgeToWxView(session.getPropAccessBadge('hint'), isPlaying),
    (ix, iy) => drawIconHint(ctx, ix, iy, 19, WX_INK),
    onHintTap
  );
}
