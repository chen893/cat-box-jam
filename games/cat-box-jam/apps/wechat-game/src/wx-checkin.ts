import {
  drawCatContainerBox,
  drawLoungeCatAvatar,
  roundRectPath,
} from '@cat-box-jam/render';
import { GAME_COPY, type GameSessionController } from '@cat-box-jam/session';
import type { WxHostMetrics } from './wx-adapter.ts';
import {
  drawGameModalFrame,
  drawIconFishTreat,
  drawTactilePill,
  drawTiltedStamp,
  WX_INK,
  WX_INK_DEEP,
  wxFont,
  type HitRect,
} from './wx-ui-types.ts';

export interface WxCheckInModalParams {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  session: GameSessionController;
  onClaim: () => void;
  onClose: () => void;
}

/**
 * 7 日签到弹窗（丝带标头 + 破框关闭 + 零长文案 + 零「待解锁」+ 大图标奖励卡 + 斜角已领印章 + 第 7 天蜜桃奶酥金卡）
 */
export function renderWxCheckInModal(
  params: WxCheckInModalParams,
  buttons: HitRect[]
): void {
  const { ctx, metrics, session, onClaim, onClose } = params;
  const status = session.getCheckInStatus();
  const cardW = Math.min(340, metrics.windowWidth - 24);
  const cardH = Math.min(
    414,
    metrics.windowHeight - metrics.topSafePx - Math.max(16, metrics.bottomSafePx + 8) - 24
  );
  const cardX = Math.round((metrics.windowWidth - cardW) * 0.5);
  const cardY = Math.max(
    metrics.topSafePx + 22,
    Math.round((metrics.windowHeight - cardH) * 0.5)
  );

  drawGameModalFrame(
    ctx,
    metrics.windowWidth,
    metrics.windowHeight,
    cardX,
    cardY,
    cardW,
    cardH,
    GAME_COPY.modalCheckInTitle,
    buttons,
    onClose
  );

  // 第 1~6 天 3×2 大图标立体卡
  const padX = 16;
  const gap = 8;
  const cols = 3;
  const cellW = (cardW - padX * 2 - gap * (cols - 1)) / cols;
  const cellH = 86;
  const gridY = cardY + 34;

  for (let i = 0; i < 6; i++) {
    const item = status.rewards[i]!;
    const col = i % cols;
    const row = Math.floor(i / cols);
    const rx = cardX + padX + col * (cellW + gap);
    const ry = gridY + row * (cellH + gap);
    const claimed = status.claimedDays.includes(item.day);
    const isToday = status.canClaimToday && status.nextDay === item.day;

    // 立体卡片
    ctx.fillStyle = claimed ? '#4D9A5D' : isToday ? '#B84F08' : '#BDA077';
    roundRectPath(ctx, rx, ry + 3, cellW, cellH, 15);
    ctx.fill();

    ctx.fillStyle = claimed ? '#EAF8EC' : isToday ? '#FFF2D6' : '#FFFDF8';
    ctx.strokeStyle = claimed ? '#58AE68' : isToday ? '#EA731D' : '#C9AC82';
    ctx.lineWidth = isToday ? 2.2 : 1.8;
    roundRectPath(ctx, rx, ry, cellW, cellH, 15);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isToday ? '#C64B00' : '#8A6443';
    ctx.font = wxFont(900, 10.5);
    ctx.fillText(`第 ${item.day} 天`, rx + cellW * 0.5, ry + 14);

    if (item.unlockContainerId) {
      drawCatContainerBox(ctx, {
        x: rx + cellW * 0.5 - 20,
        y: ry + 26,
        w: 40,
        h: 31,
        color: 'orange',
        capacity: 3,
        filled: 1,
        isActive: false,
        sealProgress01: 0,
        skin: item.unlockContainerId,
        timeSec: 0,
      });
    } else if (item.fishTreats >= 2) {
      drawIconFishTreat(ctx, rx + cellW * 0.5 - 5, ry + 40, 26, WX_INK);
      drawIconFishTreat(ctx, rx + cellW * 0.5 + 7, ry + 46, 26, WX_INK);
    } else {
      drawIconFishTreat(ctx, rx + cellW * 0.5, ry + 42, 30, WX_INK);
    }

    const qtyText = item.unlockContainerId ? '毛毡猫窝' : `×${item.fishTreats}`;
    ctx.fillStyle = WX_INK_DEEP;
    ctx.font = wxFont(900, 12.5);
    ctx.fillText(qtyText, rx + cellW * 0.5, ry + cellH - 13);

    if (claimed) {
      drawTiltedStamp(ctx, rx + cellW * 0.5, ry + cellH * 0.52, '已领');
    }
  }

  // 第 7 天通栏暖金大卡（真实「蜜桃奶酥」猫头 + 小鱼干 ×6）
  const day7 = status.rewards[6]!;
  const d7Y = gridY + (cellH + gap) * 2 + 4;
  const d7H = 74;
  const d7X = cardX + padX;
  const d7W = cardW - padX * 2;
  const d7Claimed = status.claimedDays.includes(7);
  const d7Today = status.canClaimToday && status.nextDay === 7;

  ctx.fillStyle = d7Claimed ? '#4D9A5D' : '#A85408';
  roundRectPath(ctx, d7X, d7Y + 3.5, d7W, d7H, 16);
  ctx.fill();

  const d7Grad = ctx.createLinearGradient(d7X, d7Y, d7X + d7W, d7Y + d7H);
  if (d7Claimed) {
    d7Grad.addColorStop(0, '#F3FCF5');
    d7Grad.addColorStop(1, '#DFF5E4');
  } else {
    d7Grad.addColorStop(0, '#FFF6DF');
    d7Grad.addColorStop(1, '#FFD796');
  }
  ctx.fillStyle = d7Grad;
  ctx.strokeStyle = d7Claimed ? '#58AE68' : '#D97A16';
  ctx.lineWidth = 2.2;
  roundRectPath(ctx, d7X, d7Y, d7W, d7H, 16);
  ctx.fill();
  ctx.stroke();

  const avCx = d7X + 36;
  const avCy = d7Y + d7H * 0.5;
  ctx.strokeStyle = WX_INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(avCx, avCy, 25, 0, Math.PI * 2);
  ctx.stroke();
  drawLoungeCatAvatar(ctx, 'peach_mochi', avCx, avCy, 24);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#A84E14';
  ctx.font = wxFont(900, 10.5);
  ctx.fillText('第 7 天 · 限定猫咪', d7X + 70, d7Y + 19);
  ctx.fillStyle = WX_INK_DEEP;
  ctx.font = wxFont(900, 15.5);
  ctx.fillText('蜜桃奶酥', d7X + 70, d7Y + 40);

  if (day7.fishTreats > 0) {
    drawIconFishTreat(ctx, d7X + 79, d7Y + 58, 17, WX_INK);
    ctx.fillStyle = '#A84700';
    ctx.font = wxFont(900, 12.5);
    ctx.fillText(`×${day7.fishTreats}`, d7X + 91, d7Y + 58.5);
  } else {
    ctx.fillStyle = '#A84700';
    ctx.font = wxFont(900, 11.5);
    ctx.fillText('入住猫房', d7X + 70, d7Y + 58.5);
  }

  if (d7Claimed) {
    drawTiltedStamp(ctx, d7X + d7W - 34, d7Y + d7H * 0.5, '已领');
  } else if (d7Today) {
    ctx.fillStyle = '#EA731D';
    roundRectPath(ctx, d7X + d7W - 58, d7Y + d7H * 0.5 - 12, 46, 24, 12);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = wxFont(900, 11.5);
    ctx.textAlign = 'center';
    ctx.fillText('今日', d7X + d7W - 35, d7Y + d7H * 0.5 + 0.5);
  }

  // 底部 3D 主按钮
  const btnRect = {
    x: cardX + 20,
    y: cardY + cardH - 58,
    w: cardW - 40,
    h: 44,
  };
  const canClaim = status.canClaimToday && status.nextDay !== null;
  if (canClaim) {
    buttons.push({ ...btnRect, action: onClaim });
  }
  drawTactilePill(
    ctx,
    btnRect.x,
    btnRect.y,
    btnRect.w,
    btnRect.h,
    22,
    canClaim ? 'primary' : 'muted',
    !canClaim
  );
  ctx.fillStyle = canClaim ? '#FFFFFF' : '#7A6856';
  ctx.font = wxFont(900, 15.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const btnText =
    status.nextDay === null
      ? GAME_COPY.checkInAllDone
      : canClaim
        ? GAME_COPY.checkInClaimButton(status.nextDay)
        : GAME_COPY.checkInTomorrowButton;
  ctx.fillText(btnText, btnRect.x + btnRect.w * 0.5, btnRect.y + btnRect.h * 0.5 + 0.5);
}
