import { MAIN_LEVELS } from '@cat-box-jam/core';
import { roundRectPath } from '@cat-box-jam/render';
import { GAME_COPY, type GameSessionController } from '@cat-box-jam/session';
import type { WxHostMetrics } from './wx-adapter.ts';
import type { WxCanvas } from './wx-types.ts';
import {
  drawCircleSurface,
  drawFlameIcon,
  drawIconBoxSkin,
  drawIconCalendarCheck,
  drawIconDailyStar,
  drawIconLevelsGrid,
  drawIconMedal,
  drawIconPaw,
  drawIconPlayTriangle,
  drawSpeakerIcon,
  drawTactilePill,
  drawWarmStudioBg,
  WX_INK,
  wxFont,
  type HitRect,
  type TactilePillVariant,
} from './wx-ui-types.ts';

const HEALTH_ADVICE_1 = '抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。';
const HEALTH_ADVICE_2 = '适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。';
export const WX_AGE_NOTICE_TITLE = '适龄提示（8+）';
export const WX_AGE_NOTICE_CONTENT =
  '1. 本游戏为轻度休闲益智单机解谜游戏，适用于年满 8 周岁及以上的用户，建议未成年人在家长监护下使用游戏产品。\n2. 游戏画面温馨明快，仅含卡通猫咪装箱与互动收集，无暴力恐怖内容、无陌生人社交聊天、无充值内购系统。';
export const WX_WRITE_LOCK_BADGE_TEXT = '存档只读保护中 · 重启可恢复';

export interface WxHomeHubLayout {
  loungeBoxX: number;
  loungeBoxY: number;
  loungeBoxW: number;
  loungeBoxH: number;
  topRowY: number;
  headerY: number;
  playY: number;
  navY: number;
  footerY: number;
}

export function computeWxHomeHubLayout(metrics: WxHostMetrics): WxHomeHubLayout {
  const w = metrics.windowWidth;
  const h = metrics.windowHeight;
  const topRowY = metrics.topSafePx + 8;
  const bottomSafe = Math.max(10, metrics.bottomSafePx + 6);
  const footerH = 26;
  const footerY = h - bottomSafe - footerH * 0.5;

  const navBlockH = 70;
  const navY = footerY - footerH * 0.5 - 10 - navBlockH;
  const playH = 54;
  const playGap = h < 640 ? 14 : 20;
  const playY = navY - playGap - playH;

  const headerY = topRowY + 50;
  const headerBottomY = headerY + (h < 640 ? 50 : 62);
  const availMascotH = Math.max(160, playY - headerBottomY - 10);
  const loungeBoxH = Math.min(286, availMascotH);
  const loungeBoxW = Math.min(316, w - 24);
  const loungeBoxX = Math.round((w - loungeBoxW) * 0.5);
  const loungeBoxY = Math.round(headerBottomY + (availMascotH - loungeBoxH) * 0.5);

  return {
    loungeBoxX,
    loungeBoxY,
    loungeBoxW,
    loungeBoxH,
    topRowY,
    headerY,
    playY,
    navY,
    footerY,
  };
}

export interface WxHomeHubRenderParams {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  layout: WxHomeHubLayout;
  gameTitle: string;
  session: GameSessionController;
  loungeCanvas: WxCanvas;
  onOpenArchive: () => void;
  onOpenCheckIn: () => void;
  onToggleMute: () => void;
  onStartPlay: () => void;
  onOpenLevels: () => void;
  onStartDaily: () => void;
  onOpenContainers: () => void;
  onOpenPetRoom: () => void;
  onOpenAgeNotice?: () => void;
  onTapWriteLockNotice?: () => void;
}

/**
 * 商业休闲手游质感大厅主页（零独立 8+ 开屏页、立体艺术大标题 + 4 彩色圆角图标坞）
 */
export function renderWxHomeHub(
  params: WxHomeHubRenderParams,
  buttons: HitRect[]
): void {
  const {
    ctx,
    metrics,
    layout,
    gameTitle,
    session,
    loungeCanvas,
    onOpenArchive,
    onOpenCheckIn,
    onToggleMute,
    onStartPlay,
    onOpenLevels,
    onStartDaily,
    onOpenContainers,
    onOpenPetRoom,
    onOpenAgeNotice,
    onTapWriteLockNotice,
  } = params;

  const w = metrics.windowWidth;
  const h = metrics.windowHeight;
  drawWarmStudioBg(ctx, w, h);

  // 舞台后方柔和暖阳光晕
  const sunGlow = ctx.createRadialGradient(
    w * 0.5,
    layout.loungeBoxY + layout.loungeBoxH * 0.45,
    18,
    w * 0.5,
    layout.loungeBoxY + layout.loungeBoxH * 0.45,
    Math.min(w, h) * 0.46
  );
  sunGlow.addColorStop(0, 'rgba(255, 246, 212, 0.85)');
  sunGlow.addColorStop(1, 'rgba(255, 232, 180, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, layout.headerY, w, layout.playY - layout.headerY + 40);

  const summary = session.getStationArchiveSummary();
  const streak = session.getWinStreak();
  const canCheckIn = session.getCheckInStatus().canClaimToday;
  const padX = 14;

  // 1. 顶栏（微信胶囊下方）：左紧凑立体徽章进度钮 + 右 2 枚立体圆钮（签到 / 音效）
  const topCenterY = layout.topRowY + 20;
  const progText = `${summary.completedMainCount}/${MAIN_LEVELS.length}`;
  ctx.font = wxFont(900, 13);
  const pillW = Math.max(76, ctx.measureText(progText).width + 40);
  const pillH = 38;
  buttons.push({
    x: padX,
    y: layout.topRowY + 1,
    w: pillW,
    h: pillH,
    action: onOpenArchive,
  });
  drawTactilePill(ctx, padX, layout.topRowY + 1, pillW, pillH, 19, 'cream', false);
  drawIconMedal(ctx, padX + 18, topCenterY, 20, WX_INK);
  ctx.fillStyle = '#8C4B14';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(progText, padX + 32, topCenterY + 0.5);

  const circleR = 19;
  const circleGap = 9;
  const soundCx = w - padX - circleR;
  const checkinCx = soundCx - circleR * 2 - circleGap;

  const drawTopCircle = (
    cx: number,
    dot: boolean,
    drawIcon: () => void,
    action: () => void
  ): void => {
    buttons.push({
      x: cx - circleR,
      y: topCenterY - circleR,
      w: circleR * 2,
      h: circleR * 2,
      action,
    });
    drawCircleSurface(ctx, cx, topCenterY, circleR, 'cream');
    drawIcon();
    if (dot) {
      ctx.fillStyle = '#FF4D4F';
      ctx.strokeStyle = '#FFFAF0';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx + circleR - 4, topCenterY - circleR + 4, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  };

  drawTopCircle(
    checkinCx,
    canCheckIn,
    () => drawIconCalendarCheck(ctx, checkinCx, topCenterY, 20, WX_INK),
    onOpenCheckIn
  );
  drawTopCircle(
    soundCx,
    false,
    () => drawSpeakerIcon(ctx, soundCx, topCenterY, session.isMuted(), 20),
    onToggleMute
  );

  // 2. 焦糖厚描边立体游戏主标题（无多余眉标与副标题废话）
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const titleSize = w < 360 ? 34 : 38;
  ctx.font = wxFont(900, titleSize);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 7;
  ctx.strokeStyle = WX_INK;
  ctx.fillStyle = WX_INK;
  ctx.strokeText(gameTitle, w * 0.5, layout.headerY + 28);
  ctx.fillText(gameTitle, w * 0.5, layout.headerY + 28);

  const titleGrad = ctx.createLinearGradient(0, layout.headerY + 4, 0, layout.headerY + 46);
  titleGrad.addColorStop(0, '#FFD27A');
  titleGrad.addColorStop(0.55, '#FF9E3B');
  titleGrad.addColorStop(1, '#EA701A');
  ctx.strokeText(gameTitle, w * 0.5, layout.headerY + 24);
  ctx.fillStyle = titleGrad;
  ctx.fillText(gameTitle, w * 0.5, layout.headerY + 24);

  if (session.isStorageWriteLocked()) {
    ctx.font = wxFont(800, 11);
    const sw = Math.min(w - 32, ctx.measureText(WX_WRITE_LOCK_BADGE_TEXT).width + 24);
    const sx = (w - sw) * 0.5;
    const sy = layout.headerY + 52;
    if (onTapWriteLockNotice) {
      buttons.push({
        x: sx,
        y: sy - 2,
        w: sw,
        h: 26,
        action: onTapWriteLockNotice,
      });
    }
    ctx.fillStyle = 'rgba(255, 243, 224, 0.92)';
    ctx.strokeStyle = 'rgba(184, 92, 20, 0.48)';
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, sx, sy, sw, 22, 11);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#9E3500';
    ctx.textAlign = 'center';
    ctx.fillText(WX_WRITE_LOCK_BADGE_TEXT, w * 0.5, sy + 11.5);
  } else if (streak >= 2) {
    const subText = `${streak} 连胜`;
    ctx.font = wxFont(900, 12);
    const sw = ctx.measureText(subText).width + 32;
    const sx = (w - sw) * 0.5;
    const sy = layout.headerY + 52;
    drawTactilePill(ctx, sx, sy, sw, 22, 11, 'sunny', false);
    drawFlameIcon(ctx, sx + 14, sy + 11, 0.9);
    ctx.fillStyle = '#9E3500';
    ctx.textAlign = 'left';
    ctx.fillText(subText, sx + 23, sy + 11.5);
  }
  ctx.restore();

  // 3. 中央正面探头纸箱萌猫
  ctx.drawImage(
    loungeCanvas as unknown as CanvasImageSource,
    layout.loungeBoxX,
    layout.loungeBoxY,
    layout.loungeBoxW,
    layout.loungeBoxH
  );

  const playLabel = session.getHomePrimaryCtaLabel();
  const playW = Math.min(268, Math.round(w * 0.74));
  const playH = 54;
  const playX = Math.round((w - playW) * 0.5);
  buttons.push({ x: playX, y: layout.playY, w: playW, h: playH, action: onStartPlay });
  drawTactilePill(ctx, playX, layout.playY, playW, playH, 27, 'primary', false);

  ctx.font = wxFont(900, 17.5);
  const labelW = ctx.measureText(playLabel).width;
  const triSize = 13;
  const ctaStartX = w * 0.5 - (labelW + triSize + 9) * 0.5;
  drawIconPlayTriangle(
    ctx,
    ctaStartX + triSize * 0.5,
    layout.playY + playH * 0.5,
    triSize,
    '#FFFFFF'
  );
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(100, 36, 4, 0.52)';
  ctx.fillText(playLabel, ctaStartX + triSize + 9, layout.playY + playH * 0.5 + 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(playLabel, ctaStartX + triSize + 9, layout.playY + playH * 0.5 + 0.5);

  const dailyStatus = session.getDailyHubStatus();
  const navItems: Array<{
    label: string;
    variant: TactilePillVariant;
    dot: boolean;
    cornerBadge?: 'daily_locked' | 'daily_done';
    drawIcon: (cx: number, cy: number) => void;
    action: () => void;
  }> = [
    {
      label: GAME_COPY.navLevels,
      variant: 'sunny',
      dot: false,
      drawIcon: (cx, cy) => drawIconLevelsGrid(ctx, cx, cy, 22, WX_INK),
      action: onOpenLevels,
    },
    {
      label:
        dailyStatus.unlocked && dailyStatus.inProgressToday
          ? '残局·续'
          : GAME_COPY.navDaily,
      variant: dailyStatus.unlocked ? 'peach' : 'muted',
      dot: false,
      cornerBadge: !dailyStatus.unlocked
        ? 'daily_locked'
        : dailyStatus.completedToday
          ? 'daily_done'
          : undefined,
      drawIcon: (cx, cy) => drawIconDailyStar(ctx, cx, cy, 22, WX_INK),
      action: onStartDaily,
    },
    {
      label: GAME_COPY.navContainers,
      variant: 'mint',
      dot: session.hasUnseenUnlockedSkins(),
      drawIcon: (cx, cy) => drawIconBoxSkin(ctx, cx, cy, 22, WX_INK),
      action: onOpenContainers,
    },
    {
      label: GAME_COPY.navPetRoom,
      variant: 'pink',
      dot: session.hasUnseenUnlockedCats(),
      drawIcon: (cx, cy) => drawIconPaw(ctx, cx, cy, 22, WX_INK),
      action: onOpenPetRoom,
    },
  ];

  const boxSize = 48;
  const navSpan = Math.min(316, w - 28);
  const slotW = navSpan / navItems.length;
  const navLeft = (w - navSpan) * 0.5;
  const navBoxY = layout.navY;

  navItems.forEach((item, idx) => {
    const cx = navLeft + slotW * (idx + 0.5);
    const bx = Math.round(cx - boxSize * 0.5);
    buttons.push({
      x: cx - slotW * 0.48,
      y: navBoxY,
      w: slotW * 0.96,
      h: 68,
      action: item.action,
    });
    drawTactilePill(ctx, bx, navBoxY, boxSize, boxSize, 16, item.variant, false);
    item.drawIcon(cx, navBoxY + boxSize * 0.5);
    if (item.cornerBadge === 'daily_locked') {
      const tagW = 30;
      const tagH = 16;
      const tagX = bx + boxSize - tagW + 6;
      const tagY = navBoxY - 5;
      ctx.fillStyle = '#EFE3CF';
      ctx.strokeStyle = WX_INK;
      ctx.lineWidth = 1.4;
      roundRectPath(ctx, tagX, tagY, tagW, tagH, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#6E5036';
      ctx.font = wxFont(900, 9.5);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Lv.5', tagX + tagW * 0.5, tagY + tagH * 0.5 + 0.5);
    } else if (item.cornerBadge === 'daily_done') {
      const doneCx = bx + boxSize - 3;
      const doneCy = navBoxY + 3;
      ctx.fillStyle = '#2F9E53';
      ctx.strokeStyle = '#FFFAF0';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(doneCx, doneCy, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(doneCx - 3.2, doneCy + 0.2);
      ctx.lineTo(doneCx - 0.8, doneCy + 2.6);
      ctx.lineTo(doneCx + 3.4, doneCy - 2.2);
      ctx.stroke();
    } else if (item.dot) {
      ctx.fillStyle = '#FF4D4F';
      ctx.strokeStyle = '#FFFAF0';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(bx + boxSize - 3, navBoxY + 3, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = item.cornerBadge === 'daily_locked' ? '#7E6751' : WX_INK;
    ctx.font = wxFont(900, 12);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.label, cx, navBoxY + boxSize + 15);
  });

  // 6. 极轻克制合规页脚（8+ 小徽章 + 柔和双行健康忠告）
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(116, 92, 68, 0.72)';
  ctx.font = wxFont(500, 9.5);
  ctx.fillText(HEALTH_ADVICE_1, w * 0.5 + 10, layout.footerY - 6);
  ctx.fillText(HEALTH_ADVICE_2, w * 0.5 + 10, layout.footerY + 7);

  const bX = Math.max(10, w * 0.5 - 154);
  const bY = layout.footerY - 9;
  if (onOpenAgeNotice) {
    buttons.push({
      x: Math.max(4, bX - 8),
      y: layout.footerY - 18,
      w: 36,
      h: 32,
      action: onOpenAgeNotice,
    });
  }
  ctx.fillStyle = '#2E9E5B';
  roundRectPath(ctx, bX, bY, 20, 18, 4.5);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = wxFont(900, 9.5);
  ctx.fillText('8+', bX + 10, bY + 9.5);
  ctx.restore();
}
