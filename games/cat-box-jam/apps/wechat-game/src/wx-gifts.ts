import {
  MAIN_LEVELS,
  SHARE_GIFT_MILESTONES,
  type LoungeCatId,
} from '@cat-box-jam/core';
import {
  drawCatContainerBox,
  drawLoungeCatAvatar,
  roundRectPath,
} from '@cat-box-jam/render';
import type { GameSessionController } from '@cat-box-jam/session';
import type { WxHostMetrics } from './wx-adapter.ts';
import {
  drawGameModalFrame,
  drawIconBackChevron,
  drawIconFishTreat,
  drawIconGiftBox,
  drawIconMedal,
  drawIconStampSeal,
  drawTactilePill,
  drawTiltedStamp,
  WX_INK,
  WX_INK_DEEP,
  wxFont,
  type HitRect,
} from './wx-ui-types.ts';

export interface WxGiftsModalParams {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  session: GameSessionController;
  onShareGiftCard: () => void;
  onClose: () => void;
}

/**
 * 驿站礼盒（1 键分享即领：彻底告别假单号、输入框和文字墙，3 档大彩绘宝箱直给）
 */
export function renderWxGiftsModal(
  params: WxGiftsModalParams,
  buttons: HitRect[]
): void {
  const { ctx, metrics, session, onShareGiftCard, onClose } = params;
  const status = session.getShareGiftStatus();
  const claimed = Math.min(3, status.claimedCount);

  const cardW = Math.min(340, metrics.windowWidth - 24);
  const cardH = 312;
  const cardX = Math.round((metrics.windowWidth - cardW) * 0.5);
  const cardY = Math.max(
    metrics.topSafePx + 24,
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
    '驿站礼盒',
    buttons,
    onClose
  );

  // 顶部双胶囊（小鱼干总数 & 进度 N/3）
  const chipY = cardY + 34;
  const chipW = 92;
  const chipH = 28;
  const chipGap = 12;
  const chipStartX = cardX + (cardW - (chipW * 2 + chipGap)) * 0.5;

  const drawChip = (
    x: number,
    text: string,
    drawIcon: (ix: number, iy: number) => void
  ): void => {
    ctx.fillStyle = '#FFF7E6';
    ctx.strokeStyle = '#C9A678';
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, x, chipY, chipW, chipH, 14);
    ctx.fill();
    ctx.stroke();
    ctx.font = wxFont(900, 12.5);
    const tw = ctx.measureText(text).width;
    const sx = x + (chipW - (18 + 5 + tw)) * 0.5;
    drawIcon(sx + 9, chipY + chipH * 0.5);
    ctx.fillStyle = WX_INK_DEEP;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, sx + 22, chipY + chipH * 0.5 + 0.5);
  };

  drawChip(chipStartX, `×${status.fishTreats}`, (ix, iy) =>
    drawIconFishTreat(ctx, ix, iy, 18, WX_INK)
  );
  drawChip(chipStartX + chipW + chipGap, `${claimed}/3`, (ix, iy) =>
    drawIconGiftBox(ctx, ix, iy, 17, WX_INK)
  );

  // 3 列大彩绘礼盒陈列卡（小鱼干 ×4 / 招财快递袋 / 招财锦鲤大头像）
  const padX = 16;
  const colGap = 8;
  const colW = (cardW - padX * 2 - colGap * 2) / 3;
  const colH = 148;
  const gridY = chipY + chipH + 14;

  SHARE_GIFT_MILESTONES.forEach((m, idx) => {
    const cx = cardX + padX + idx * (colW + colGap);
    const reached = status.claimedCount >= m.requiredFriends;
    const isNext = !reached && status.claimedCount + 1 === m.requiredFriends;

    ctx.fillStyle = reached ? '#3F8A50' : isNext ? '#B55209' : '#B89464';
    roundRectPath(ctx, cx, gridY + 3.5, colW, colH, 17);
    ctx.fill();

    ctx.fillStyle = reached ? '#EAF8EC' : isNext ? '#FFF2D6' : '#FFFDF8';
    ctx.strokeStyle = reached ? '#4EA862' : isNext ? '#EA731D' : '#C2A074';
    ctx.lineWidth = isNext ? 2.2 : 1.8;
    roundRectPath(ctx, cx, gridY, colW, colH, 17);
    ctx.fill();
    ctx.stroke();

    const midX = cx + colW * 0.5;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isNext ? '#C64B00' : '#8A6443';
    ctx.font = wxFont(900, 10.5);
    ctx.fillText(`第 ${m.requiredFriends} 次`, midX, gridY + 16);

    const artY = gridY + 62;
    if (m.unlockContainerId) {
      drawCatContainerBox(ctx, {
        x: midX - 24,
        y: artY - 19,
        w: 48,
        h: 38,
        color: 'orange',
        capacity: 3,
        filled: 1,
        isActive: false,
        sealProgress01: 0,
        skin: m.unlockContainerId,
        timeSec: 0,
      });
    } else if (m.unlockCatId) {
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(midX, artY, 24, 0, Math.PI * 2);
      ctx.stroke();
      drawLoungeCatAvatar(ctx, m.unlockCatId, midX, artY, 23);
    } else {
      drawIconFishTreat(ctx, midX - 6, artY - 4, 28, WX_INK);
      drawIconFishTreat(ctx, midX + 7, artY + 6, 28, WX_INK);
    }

    const titleText = m.unlockContainerId
      ? '招财快递袋'
      : m.unlockCatId
        ? '招财锦鲤'
        : `小鱼干 ×${m.fishTreats}`;
    ctx.fillStyle = WX_INK_DEEP;
    ctx.font = wxFont(900, 12);
    ctx.fillText(titleText, midX, gridY + 114);

    if (m.unlockContainerId || m.unlockCatId) {
      ctx.fillStyle = '#C65300';
      ctx.font = wxFont(900, 10.5);
      ctx.fillText(`鱼干 ×${m.fishTreats}`, midX, gridY + 132);
    }

    if (reached) {
      drawTiltedStamp(ctx, midX, gridY + colH * 0.5, '已领');
    }
  });

  // 底部 1 键分享主钮
  const sendBtn = {
    x: cardX + 20,
    y: cardY + cardH - 58,
    w: cardW - 40,
    h: 44,
  };
  const allDone = claimed >= 3;
  if (!allDone) {
    buttons.push({ ...sendBtn, action: onShareGiftCard });
  }
  drawTactilePill(
    ctx,
    sendBtn.x,
    sendBtn.y,
    sendBtn.w,
    sendBtn.h,
    22,
    allDone ? 'muted' : 'primary',
    allDone
  );
  ctx.fillStyle = allDone ? '#7A6856' : '#FFFFFF';
  ctx.font = wxFont(900, 15.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    allDone ? '已全部领完' : `分享给好友 (${claimed}/3)`,
    sendBtn.x + sendBtn.w * 0.5,
    sendBtn.y + sendBtn.h * 0.5 + 0.5
  );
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
 * 驿站档案（丝带标头 + 3 格核心大数字 + 猫猫印章收藏盒）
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

  const pageSize = 8;
  const pageCount = Math.max(1, Math.ceil(unlockedCats.length / pageSize));
  const safePage = Math.max(0, Math.min(pageCount - 1, stampPage));
  const slice = unlockedCats.slice(safePage * pageSize, (safePage + 1) * pageSize);
  const stampRows = Math.max(1, Math.ceil(slice.length / 4));
  const cellGap = 7;
  const cellH = 66;
  const pagerH = pageCount > 1 ? 36 : 0;

  const cardW = Math.min(342, metrics.windowWidth - 24);
  const idealCardH = 198 + stampRows * cellH + (stampRows - 1) * cellGap + pagerH;
  const cardH = Math.min(
    idealCardH,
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
    '驿站档案',
    buttons,
    onClose
  );

  const padX = 16;
  // 职级徽章条
  const rankY = cardY + 34;
  drawTactilePill(ctx, cardX + padX, rankY, cardW - padX * 2, 46, 15, 'sunny', false);
  drawIconMedal(ctx, cardX + padX + 24, rankY + 23, 24, WX_INK);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = WX_INK_DEEP;
  ctx.font = wxFont(900, 15.5);
  ctx.fillText(summary.rank.title, cardX + padX + 44, rankY + 23.5);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#9E470A';
  ctx.font = wxFont(900, 11);
  ctx.fillText(summary.rank.nextHint, cardX + cardW - padX - 12, rankY + 23.5);

  // 3 格核心大数字（通关 / 最高连胜 / 小鱼干）
  const statY = rankY + 56;
  const statGap = 8;
  const statW = (cardW - padX * 2 - statGap * 2) / 3;
  const statItems = [
    { val: `${summary.completedMainCount}/${MAIN_LEVELS.length}`, label: '主线通关' },
    { val: String(session.getBestWinStreak()), label: '最高连胜' },
    { val: String(session.getFishTreats()), label: '小鱼干' },
  ];
  statItems.forEach((item, idx) => {
    const sx = cardX + padX + idx * (statW + statGap);
    ctx.fillStyle = '#BFA077';
    roundRectPath(ctx, sx, statY + 3, statW, 54, 14);
    ctx.fill();
    ctx.fillStyle = '#FFFDF8';
    ctx.strokeStyle = '#C7AB84';
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, sx, statY, statW, 54, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = WX_INK_DEEP;
    ctx.font = wxFont(900, 16.5);
    ctx.fillText(item.val, sx + statW * 0.5, statY + 22);
    ctx.fillStyle = '#7C5C43';
    ctx.font = wxFont(800, 10.5);
    ctx.fillText(item.label, sx + statW * 0.5, statY + 41);
  });

  // 猫猫印章收藏盒
  const secY = statY + 66;
  drawIconStampSeal(ctx, cardX + padX + 10, secY + 10, 18, true);
  ctx.textAlign = 'left';
  ctx.fillStyle = WX_INK_DEEP;
  ctx.font = wxFont(900, 13.5);
  ctx.fillText('猫猫印章盒', cardX + padX + 24, secY + 10.5);

  const gridY = secY + 26;
  const cellW = (cardW - padX * 2 - cellGap * 3) / 4;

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

    ctx.fillStyle = isActive ? '#FFF3EE' : '#FFFDF8';
    ctx.strokeStyle = isActive ? '#D94338' : '#D6BD9B';
    ctx.lineWidth = isActive ? 2.2 : 1.5;
    roundRectPath(ctx, gx, gy, cellW, cellH, 12);
    ctx.fill();
    ctx.stroke();

    drawLoungeCatAvatar(ctx, cat.id, gx + cellW * 0.5, gy + 24, 17);
    if (heart.maxed) {
      ctx.fillStyle = '#FFC107';
      ctx.strokeStyle = '#6E3B00';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(gx + cellW - 9, gy + 9, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = isActive ? '#B83328' : WX_INK_DEEP;
    ctx.font = wxFont(900, 10.5);
    ctx.fillText(cat.name, gx + cellW * 0.5, gy + 54);
  });

  if (pageCount > 1) {
    const py = cardY + cardH - 38;
    const prevBtn = { x: cardX + cardW * 0.5 - 66, y: py, w: 34, h: 26 };
    const nextBtn = { x: cardX + cardW * 0.5 + 32, y: py, w: 34, h: 26 };
    buttons.push({
      ...prevBtn,
      action: () => onChangeStampPage((safePage - 1 + pageCount) % pageCount),
    });
    buttons.push({
      ...nextBtn,
      action: () => onChangeStampPage((safePage + 1) % pageCount),
    });
    drawTactilePill(ctx, prevBtn.x, prevBtn.y, prevBtn.w, prevBtn.h, 10, 'cream', false);
    drawTactilePill(ctx, nextBtn.x, nextBtn.y, nextBtn.w, nextBtn.h, 10, 'cream', false);
    drawIconBackChevron(ctx, prevBtn.x + 17, prevBtn.y + 13, 13, WX_INK, false);
    drawIconBackChevron(ctx, nextBtn.x + 17, nextBtn.y + 13, 13, WX_INK, true);
    ctx.fillStyle = WX_INK;
    ctx.font = wxFont(900, 12);
    ctx.textAlign = 'center';
    ctx.fillText(`${safePage + 1}/${pageCount}`, cardX + cardW * 0.5, py + 13.5);
  }
}
