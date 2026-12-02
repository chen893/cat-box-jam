import {
  MAIN_LEVELS,
  SHARE_GIFT_MILESTONES,
  type LoungeCatId,
} from '@cat-box-jam/core';
import { drawLoungeCatAvatar, roundRectPath } from '@cat-box-jam/render';
import type { GameSessionController } from '@cat-box-jam/session';
import type { WxHostMetrics } from './wx-adapter.ts';
import { drawModalCardFrame, type HitRect } from './wx-ui-types.ts';

export interface WxGiftsModalParams {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  session: GameSessionController;
  onShareGiftCard: () => void;
  onClose: () => void;
}

/**
 * 微信端驿站礼盒弹窗：
 * - 纯 IAA 单货币（小鱼干 + 招财快递袋 + 招财锦鲤，零免广券）
 * - 直接拉起微信好友卡片分享（合规：绝不在分享回调发奖，仅好友点开卡片后双方自然互拆）
 */
export function renderWxGiftsModal(
  params: WxGiftsModalParams,
  buttons: HitRect[]
): void {
  const { ctx, metrics, session, onShareGiftCard, onClose } = params;
  const status = session.getShareGiftStatus();

  const cardW = Math.min(338, metrics.windowWidth - 24);
  const cardH = Math.min(406, metrics.windowHeight - metrics.topSafePx - 32);
  const cardX = (metrics.windowWidth - cardW) * 0.5;
  const cardY = Math.max(metrics.topSafePx + 8, (metrics.windowHeight - cardH) * 0.5);

  drawModalCardFrame(ctx, metrics.windowWidth, metrics.windowHeight, cardX, cardY, cardW, cardH);

  ctx.fillStyle = '#2B211B';
  ctx.font = '900 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('驿站互寄礼盒', cardX + cardW * 0.5, cardY + 26);

  const closeRect = { x: cardX + cardW - 38, y: cardY + 12, w: 26, h: 26 };
  buttons.push({ ...closeRect, action: onClose });
  ctx.fillStyle = '#EFE4D1';
  roundRectPath(ctx, closeRect.x, closeRect.y, closeRect.w, closeRect.h, 8);
  ctx.fill();
  ctx.fillStyle = '#4A3624';
  ctx.font = '800 13px sans-serif';
  ctx.fillText('×', closeRect.x + 13, closeRect.y + 13.5);

  // 顶部双胶囊：小鱼干余量 + 已拆好友进度
  const padX = 16;
  const chipGap = 8;
  const chipW = (cardW - padX * 2 - chipGap) * 0.5;
  const chipY = cardY + 50;
  const drawChip = (x: number, text: string): void => {
    ctx.fillStyle = '#F7EEDC';
    ctx.strokeStyle = '#DCC5A1';
    ctx.lineWidth = 1.1;
    roundRectPath(ctx, x, chipY, chipW, 30, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#5B3E22';
    ctx.font = '800 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, x + chipW * 0.5, chipY + 15);
  };
  drawChip(cardX + padX, `小鱼干 ×${status.fishTreats}`);
  drawChip(cardX + padX + chipW + chipGap, `已拆好友 ${status.claimedCount}/3`);

  // 我的驿站单号 + 发微信好友卡片按钮
  const ownY = chipY + 38;
  const ownH = 74;
  ctx.fillStyle = '#FDF6E8';
  ctx.strokeStyle = '#DFCCA9';
  ctx.lineWidth = 1.1;
  roundRectPath(ctx, cardX + padX, ownY, cardW - padX * 2, ownH, 12);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#7C5C3E';
  ctx.font = '800 10.5px sans-serif';
  ctx.fillText(`我的驿站单号：${status.stationCode}`, cardX + padX + 12, ownY + 18);
  ctx.fillStyle = '#846A52';
  ctx.font = '600 10.5px sans-serif';
  ctx.fillText('好友点开你的卡片自动互拆盲盒，无需手输口令', cardX + padX + 12, ownY + 36);

  const shareBtn = {
    x: cardX + padX + 12,
    y: ownY + 46,
    w: cardW - padX * 2 - 24,
    h: 22,
  };
  // 把整个卡片下部或单独主钮放底部更好点
  void shareBtn;

  // 3 档阶梯奖励
  const listY = ownY + ownH + 10;
  const rowH = 44;
  const rowGap = 7;
  SHARE_GIFT_MILESTONES.forEach((m, idx) => {
    const ry = listY + idx * (rowH + rowGap);
    const reached = status.claimedCount >= m.requiredFriends;
    ctx.fillStyle = reached ? '#EEF8EF' : '#F8F0E2';
    ctx.strokeStyle = reached ? '#93CC9F' : '#E0CEAF';
    ctx.lineWidth = 1.1;
    roundRectPath(ctx, cardX + padX, ry, cardW - padX * 2, rowH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#3A2619';
    ctx.font = '900 12px sans-serif';
    ctx.fillText(`第 ${m.requiredFriends} 位好友 · ${m.title}`, cardX + padX + 10, ry + 15);
    ctx.fillStyle = '#796049';
    ctx.font = '600 10.5px sans-serif';
    ctx.fillText(m.rewardSummary, cardX + padX + 10, ry + 32);

    ctx.textAlign = 'right';
    ctx.fillStyle = reached ? '#2E7D32' : '#7C624A';
    ctx.font = '800 11px sans-serif';
    ctx.fillText(
      reached ? '已领取' : `${status.claimedCount}/${m.requiredFriends}`,
      cardX + cardW - padX - 10,
      ry + rowH * 0.5
    );
  });

  // 底部发给微信好友按钮
  const sendBtn = {
    x: cardX + 20,
    y: cardY + cardH - 52,
    w: cardW - 40,
    h: 40,
  };
  buttons.push({ ...sendBtn, action: onShareGiftCard });
  ctx.fillStyle = '#E06D1B';
  roundRectPath(ctx, sendBtn.x, sendBtn.y, sendBtn.w, sendBtn.h, 12);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('转发给微信好友互寄礼盒', sendBtn.x + sendBtn.w * 0.5, sendBtn.y + sendBtn.h * 0.5);
}

export interface WxArchiveModalParams {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  session: GameSessionController;
  stampPage: number;
  onChangeStampPage: (page: number) => void;
  onSelectStampCat: (catId: LoungeCatId) => void;
  onClose: () => void;
}

/**
 * 微信端驿站档案 + 永久面单猫猫印章换装弹窗
 */
export function renderWxArchiveModal(
  params: WxArchiveModalParams,
  buttons: HitRect[]
): void {
  const {
    ctx,
    metrics,
    session,
    stampPage,
    onChangeStampPage,
    onSelectStampCat,
    onClose,
  } = params;
  const summary = session.getStationArchiveSummary();
  const unlockedCats = session.getUnlockedLoungeCats();
  const activeStampId = session.getSelectedStampCatId();

  const cardW = Math.min(340, metrics.windowWidth - 24);
  const cardH = Math.min(430, metrics.windowHeight - metrics.topSafePx - 30);
  const cardX = (metrics.windowWidth - cardW) * 0.5;
  const cardY = Math.max(metrics.topSafePx + 8, (metrics.windowHeight - cardH) * 0.5);

  drawModalCardFrame(ctx, metrics.windowWidth, metrics.windowHeight, cardX, cardY, cardW, cardH);

  ctx.fillStyle = '#2B211B';
  ctx.font = '900 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('驿站档案与猫猫印章', cardX + cardW * 0.5, cardY + 26);

  const closeRect = { x: cardX + cardW - 38, y: cardY + 12, w: 26, h: 26 };
  buttons.push({ ...closeRect, action: onClose });
  ctx.fillStyle = '#EFE4D1';
  roundRectPath(ctx, closeRect.x, closeRect.y, closeRect.w, closeRect.h, 8);
  ctx.fill();
  ctx.fillStyle = '#4A3624';
  ctx.font = '800 13px sans-serif';
  ctx.fillText('×', closeRect.x + 13, closeRect.y + 13.5);

  const padX = 14;
  // 职级横幅
  const rankY = cardY + 48;
  ctx.fillStyle = '#FFF7E6';
  ctx.strokeStyle = '#D8B67E';
  ctx.lineWidth = 1.2;
  roundRectPath(ctx, cardX + padX, rankY, cardW - padX * 2, 42, 12);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#8B683B';
  ctx.font = '700 10px sans-serif';
  ctx.fillText('当前驿站职级', cardX + padX + 12, rankY + 14);
  ctx.fillStyle = '#2B211B';
  ctx.font = '900 14px sans-serif';
  ctx.fillText(summary.rank.title, cardX + padX + 12, rankY + 30);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8C4D14';
  ctx.font = '800 10.5px sans-serif';
  ctx.fillText(summary.rank.nextHint, cardX + cardW - padX - 12, rankY + 22);

  // 4 格统计（进度 / 最高连胜 / 小鱼干 / 步数）
  const statY = rankY + 50;
  const statGap = 6;
  const statW = (cardW - padX * 2 - statGap * 3) / 4;
  const statItems = [
    { label: '主线', val: `${summary.completedMainCount}/${MAIN_LEVELS.length}` },
    { label: '最高连胜', val: String(session.getBestWinStreak()) },
    { label: '小鱼干', val: String(session.getFishTreats()) },
    { label: '总步数', val: String(summary.totalMoves) },
  ];
  statItems.forEach((item, idx) => {
    const sx = cardX + padX + idx * (statW + statGap);
    ctx.fillStyle = '#F7EFE0';
    ctx.strokeStyle = '#DAC8AD';
    ctx.lineWidth = 1;
    roundRectPath(ctx, sx, statY, statW, 48, 10);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7C654E';
    ctx.font = '700 10px sans-serif';
    ctx.fillText(item.label, sx + statW * 0.5, statY + 15);
    ctx.fillStyle = '#2B211B';
    ctx.font = '900 13px sans-serif';
    ctx.fillText(item.val, sx + statW * 0.5, statY + 34);
  });

  // 永久猫猫印章选择区（每页 8 只，4x2）
  const secY = statY + 58;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#3A2414';
  ctx.font = '900 12.5px sans-serif';
  ctx.fillText('面单猫猫印章（点击切换）', cardX + padX + 2, secY + 10);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8B6A48';
  ctx.font = '700 10px sans-serif';
  ctx.fillText('满心附带金边亲签', cardX + cardW - padX - 2, secY + 10);

  const pageSize = 8;
  const pageCount = Math.max(1, Math.ceil(unlockedCats.length / pageSize));
  const safePage = Math.max(0, Math.min(pageCount - 1, stampPage));
  const slice = unlockedCats.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const gridY = secY + 24;
  const cellGap = 7;
  const cellW = (cardW - padX * 2 - cellGap * 3) / 4;
  const cellH = 66;

  slice.forEach((cat, idx) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const gx = cardX + padX + col * (cellW + cellGap);
    const gy = gridY + row * (cellH + cellGap);
    const isActive = cat.id === activeStampId;
    const heart = session.getCatHeartStatus(cat.id);

    buttons.push({
      x: gx,
      y: gy,
      w: cellW,
      h: cellH,
      action: () => onSelectStampCat(cat.id),
    });

    ctx.fillStyle = isActive ? '#FFF1DC' : '#FFFDF8';
    ctx.strokeStyle = isActive ? '#E06D1B' : heart.maxed ? '#E6B422' : '#D8C4A5';
    ctx.lineWidth = isActive ? 2 : 1.1;
    roundRectPath(ctx, gx, gy, cellW, cellH, 10);
    ctx.fill();
    ctx.stroke();

    drawLoungeCatAvatar(ctx, cat.id, gx + cellW * 0.5, gy + 24, 17);
    if (heart.maxed) {
      ctx.fillStyle = '#F2B705';
      ctx.strokeStyle = '#8A4B00';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(gx + cellW - 9, gy + 9, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = isActive ? '#B84C06' : '#3A2619';
    ctx.font = '800 10px sans-serif';
    ctx.fillText(cat.name, gx + cellW * 0.5, gy + 54);
  });

  // 分页切换条（如超过 8 只）
  if (pageCount > 1) {
    const py = gridY + cellH * 2 + cellGap + 8;
    const prevBtn = { x: cardX + cardW * 0.5 - 66, y: py, w: 36, h: 24 };
    const nextBtn = { x: cardX + cardW * 0.5 + 30, y: py, w: 36, h: 24 };
    buttons.push({ ...prevBtn, action: () => onChangeStampPage((safePage - 1 + pageCount) % pageCount) });
    buttons.push({ ...nextBtn, action: () => onChangeStampPage((safePage + 1) % pageCount) });
    ctx.fillStyle = '#F0E4D0';
    roundRectPath(ctx, prevBtn.x, prevBtn.y, prevBtn.w, prevBtn.h, 8);
    ctx.fill();
    roundRectPath(ctx, nextBtn.x, nextBtn.y, nextBtn.w, nextBtn.h, 8);
    ctx.fill();
    ctx.fillStyle = '#5C4430';
    ctx.font = '800 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('<', prevBtn.x + 18, prevBtn.y + 12);
    ctx.fillText('>', nextBtn.x + 18, nextBtn.y + 12);
    ctx.fillText(`${safePage + 1}/${pageCount}`, cardX + cardW * 0.5, py + 12);
  }

  const closeBtn = {
    x: cardX + 24,
    y: cardY + cardH - 44,
    w: cardW - 48,
    h: 34,
  };
  buttons.push({ ...closeBtn, action: onClose });
  ctx.fillStyle = '#EFE4D1';
  roundRectPath(ctx, closeBtn.x, closeBtn.y, closeBtn.w, closeBtn.h, 10);
  ctx.fill();
  ctx.fillStyle = '#2B211B';
  ctx.font = '800 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('关闭', closeBtn.x + closeBtn.w * 0.5, closeBtn.y + closeBtn.h * 0.5);
}
