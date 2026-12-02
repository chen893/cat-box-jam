import { roundRectPath } from '@cat-box-jam/render';
import type { GameSessionController } from '@cat-box-jam/session';
import type { WxHostMetrics } from './wx-adapter.ts';
import { drawModalCardFrame, type HitRect } from './wx-ui-types.ts';

export interface WxCheckInModalParams {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  session: GameSessionController;
  onClaim: () => void;
  onClose: () => void;
}

export function renderWxCheckInModal(
  params: WxCheckInModalParams,
  buttons: HitRect[]
): void {
  const { ctx, metrics, session, onClaim, onClose } = params;
  const status = session.getCheckInStatus();
  const cardW = Math.min(338, metrics.windowWidth - 24);
  const cardH = Math.min(420, metrics.windowHeight - metrics.topSafePx - 36);
  const cardX = (metrics.windowWidth - cardW) * 0.5;
  const cardY = Math.max(metrics.topSafePx + 8, (metrics.windowHeight - cardH) * 0.5);

  drawModalCardFrame(ctx, metrics.windowWidth, metrics.windowHeight, cardX, cardY, cardW, cardH);

  ctx.fillStyle = '#2B211B';
  ctx.font = '900 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('7 日驿站签到', cardX + cardW * 0.5, cardY + 26);

  ctx.fillStyle = '#7A614A';
  ctx.font = '600 11px sans-serif';
  ctx.fillText(
    '第 3 天送毛毡猫窝 · 第 7 天抱走限定「蜜桃奶酥」',
    cardX + cardW * 0.5,
    cardY + 48
  );

  // 关闭角钮
  const closeRect = { x: cardX + cardW - 38, y: cardY + 12, w: 26, h: 26 };
  buttons.push({ ...closeRect, action: onClose });
  ctx.fillStyle = '#EFE4D1';
  roundRectPath(ctx, closeRect.x, closeRect.y, closeRect.w, closeRect.h, 8);
  ctx.fill();
  ctx.fillStyle = '#4A3624';
  ctx.font = '800 13px sans-serif';
  ctx.fillText('×', closeRect.x + 13, closeRect.y + 13.5);

  // 第 1~6 天 3x2 网格 + 第 7 天通栏大卡
  const padX = 14;
  const gap = 7;
  const cols = 3;
  const cellW = (cardW - padX * 2 - gap * (cols - 1)) / cols;
  const cellH = 68;
  const gridY = cardY + 66;

  for (let i = 0; i < 6; i++) {
    const item = status.rewards[i]!;
    const col = i % cols;
    const row = Math.floor(i / cols);
    const rx = cardX + padX + col * (cellW + gap);
    const ry = gridY + row * (cellH + gap);
    const claimed = status.claimedDays.includes(item.day);
    const isToday = status.canClaimToday && status.nextDay === item.day;

    ctx.fillStyle = claimed ? '#EAF7EC' : isToday ? '#FFF3DC' : '#FAF3E6';
    ctx.strokeStyle = claimed ? '#79BE7E' : isToday ? '#E06D1B' : '#DAC5A4';
    ctx.lineWidth = isToday ? 1.8 : 1.1;
    roundRectPath(ctx, rx, ry, cellW, cellH, 11);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#8A6948';
    ctx.font = '800 10px sans-serif';
    ctx.fillText(`第 ${item.day} 天`, rx + cellW * 0.5, ry + 15);

    const rewardText = item.unlockContainerId
      ? `毛毡猫窝+${item.fishTreats}鱼`
      : `小鱼干 ×${item.fishTreats}`;
    ctx.fillStyle = '#3A2414';
    ctx.font = '900 11.5px sans-serif';
    ctx.fillText(rewardText, rx + cellW * 0.5, ry + 36);

    ctx.fillStyle = claimed ? '#2E7D32' : isToday ? '#C65300' : '#8C7560';
    ctx.font = '800 10px sans-serif';
    ctx.fillText(claimed ? '已领取' : isToday ? '今日可领' : '待解锁', rx + cellW * 0.5, ry + 55);
  }

  // 第 7 天通栏大卡
  const day7 = status.rewards[6]!;
  const d7Y = gridY + (cellH + gap) * 2 + 2;
  const d7H = 56;
  const d7Claimed = status.claimedDays.includes(7);
  const d7Today = status.canClaimToday && status.nextDay === 7;
  ctx.fillStyle = d7Claimed ? '#EAF7EC' : d7Today ? '#FFEBD4' : '#FFF4E8';
  ctx.strokeStyle = d7Claimed ? '#79BE7E' : '#E08A4E';
  ctx.lineWidth = d7Today ? 2 : 1.3;
  roundRectPath(ctx, cardX + padX, d7Y, cardW - padX * 2, d7H, 12);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#A84E14';
  ctx.font = '800 10.5px sans-serif';
  ctx.fillText('第 7 天 · 限定主子', cardX + padX + 12, d7Y + 19);
  ctx.fillStyle = '#3A2414';
  ctx.font = '900 13.5px sans-serif';
  ctx.fillText(`蜜桃奶酥 + 小鱼干 ×${day7.fishTreats}`, cardX + padX + 12, d7Y + 39);

  ctx.textAlign = 'right';
  ctx.fillStyle = d7Claimed ? '#2E7D32' : d7Today ? '#C65300' : '#8C7560';
  ctx.font = '800 11.5px sans-serif';
  ctx.fillText(
    d7Claimed ? '已领取' : d7Today ? '今日可领' : '全勤大奖',
    cardX + cardW - padX - 12,
    d7Y + d7H * 0.5
  );

  // 底部主签到按钮
  const btnRect = {
    x: cardX + 20,
    y: cardY + cardH - 54,
    w: cardW - 40,
    h: 40,
  };
  const canClaim = status.canClaimToday && status.nextDay !== null;
  if (canClaim) {
    buttons.push({ ...btnRect, action: onClaim });
  }
  ctx.fillStyle = canClaim ? '#E06D1B' : '#CFC3B3';
  roundRectPath(ctx, btnRect.x, btnRect.y, btnRect.w, btnRect.h, 12);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 14px sans-serif';
  ctx.textAlign = 'center';
  const btnText =
    status.nextDay === null
      ? '7 日全勤已全部领完'
      : canClaim
        ? `领取第 ${status.nextDay} 天签到奖励`
        : '今日已签到 · 明天再来';
  ctx.fillText(btnText, btnRect.x + btnRect.w * 0.5, btnRect.y + btnRect.h * 0.5);
}
