import { LEVEL_CHAPTERS, MAIN_LEVELS } from '@cat-box-jam/core';
import { roundRectPath } from '@cat-box-jam/render';
import type { GameSessionController } from '@cat-box-jam/session';
import type { WxHostMetrics } from './wx-adapter.ts';
import { drawModalCardFrame, type HitRect } from './wx-ui-types.ts';

export interface WxLevelSelectParams {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  session: GameSessionController;
  selectedChapterId: number;
  onSelectChapter: (chapterId: number) => void;
  onLaunchLevel: (levelNumber: number) => void;
  onLaunchDaily: () => void;
  onClose: () => void;
}

export function renderWxLevelSelectModal(
  params: WxLevelSelectParams,
  buttons: HitRect[]
): void {
  const {
    ctx,
    metrics,
    session,
    selectedChapterId,
    onSelectChapter,
    onLaunchLevel,
    onLaunchDaily,
    onClose,
  } = params;

  const cardW = Math.min(344, metrics.windowWidth - 20);
  const cardH = Math.min(448, metrics.windowHeight - metrics.topSafePx - 28);
  const cardX = (metrics.windowWidth - cardW) * 0.5;
  const cardY = Math.max(metrics.topSafePx + 6, (metrics.windowHeight - cardH) * 0.5);

  drawModalCardFrame(ctx, metrics.windowWidth, metrics.windowHeight, cardX, cardY, cardW, cardH);

  ctx.fillStyle = '#2B211B';
  ctx.font = '900 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('选择关卡（60 关）', cardX + cardW * 0.5, cardY + 26);

  const closeRect = { x: cardX + cardW - 38, y: cardY + 12, w: 26, h: 26 };
  buttons.push({ ...closeRect, action: onClose });
  ctx.fillStyle = '#EFE4D1';
  roundRectPath(ctx, closeRect.x, closeRect.y, closeRect.w, closeRect.h, 8);
  ctx.fill();
  ctx.fillStyle = '#4A3624';
  ctx.font = '800 13px sans-serif';
  ctx.fillText('×', closeRect.x + 13, closeRect.y + 13.5);

  // 每日残局快捷条
  const padX = 14;
  const dailyY = cardY + 48;
  const dailyH = 38;
  ctx.fillStyle = '#FFF2D6';
  ctx.strokeStyle = '#E6A856';
  ctx.lineWidth = 1.2;
  roundRectPath(ctx, cardX + padX, dailyY, cardW - padX * 2, dailyH, 11);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#5C3A1C';
  ctx.font = '800 12.5px sans-serif';
  ctx.fillText('今日每日残局（全机关混搭）', cardX + padX + 12, dailyY + dailyH * 0.5);

  const dailyBtn = {
    x: cardX + cardW - padX - 70,
    y: dailyY + 6,
    w: 62,
    h: 26,
  };
  buttons.push({ ...dailyBtn, action: onLaunchDaily });
  ctx.fillStyle = '#E06D1B';
  roundRectPath(ctx, dailyBtn.x, dailyBtn.y, dailyBtn.w, dailyBtn.h, 8);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 11.5px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('去挑战', dailyBtn.x + dailyBtn.w * 0.5, dailyBtn.y + dailyBtn.h * 0.5);

  // 6 章节 3x2 切换标签
  const tabY = dailyY + dailyH + 10;
  const tabGap = 6;
  const tabW = (cardW - padX * 2 - tabGap * 2) / 3;
  const tabH = 34;

  LEVEL_CHAPTERS.forEach((ch, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const tx = cardX + padX + col * (tabW + tabGap);
    const ty = tabY + row * (tabH + tabGap);
    const active = ch.id === selectedChapterId;

    buttons.push({
      x: tx,
      y: ty,
      w: tabW,
      h: tabH,
      action: () => onSelectChapter(ch.id),
    });

    ctx.fillStyle = active ? '#E06D1B' : '#F6ECDC';
    ctx.strokeStyle = active ? '#B84D05' : '#D9C5A6';
    ctx.lineWidth = 1.1;
    roundRectPath(ctx, tx, ty, tabW, tabH, 9);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = active ? '#FFFFFF' : '#5C4430';
    ctx.font = '800 11px sans-serif';
    ctx.fillText(ch.name, tx + tabW * 0.5, ty + 12);
    ctx.font = '600 9.5px sans-serif';
    ctx.fillStyle = active ? 'rgba(255,255,255,0.88)' : '#8E7358';
    ctx.fillText(`${ch.startLevel}-${ch.endLevel}`, tx + tabW * 0.5, ty + 25);
  });

  // 10 关 5x2 网格（显示加急标识与最佳步数）
  const activeChapter =
    LEVEL_CHAPTERS.find((c) => c.id === selectedChapterId) ?? LEVEL_CHAPTERS[0]!;
  const chapterLevels = MAIN_LEVELS.filter(
    (lv) =>
      lv.levelNumber >= activeChapter.startLevel &&
      lv.levelNumber <= activeChapter.endLevel
  );
  const completedIds = session.getSave().completedLevelIds;
  const currentLevel = session.getLevel();

  const gridY = tabY + (tabH + tabGap) * 2 + 10;
  const cellGap = 7;
  const cellW = (cardW - padX * 2 - cellGap * 4) / 5;
  const cellH = Math.min(62, Math.floor((cardY + cardH - 54 - gridY - cellGap) / 2));

  chapterLevels.forEach((lv, idx) => {
    const col = idx % 5;
    const row = Math.floor(idx / 5);
    const gx = cardX + padX + col * (cellW + cellGap);
    const gy = gridY + row * (cellH + cellGap);
    const isUnlocked = session.isMainLevelUnlocked(lv.levelNumber);
    const isDone = completedIds.includes(lv.id);
    const isCurrent = !session.isDaily() && currentLevel.levelNumber === lv.levelNumber;
    const isCrux = lv.tier === 'crux';
    const bestMoves = isDone ? session.getLevelBestMoves(lv.levelNumber) : null;

    if (isUnlocked) {
      buttons.push({
        x: gx,
        y: gy,
        w: cellW,
        h: cellH,
        action: () => onLaunchLevel(lv.levelNumber),
      });
    }

    ctx.fillStyle = !isUnlocked
      ? '#EFE6D6'
      : isCurrent
        ? '#FFE8C5'
        : isDone
          ? '#EAF7EC'
          : isCrux
            ? '#FDEEE6'
            : '#FFFDF8';
    ctx.strokeStyle = !isUnlocked
      ? '#D6C5AB'
      : isCurrent
        ? '#E06D1B'
        : isDone
          ? '#66BB6A'
          : isCrux
            ? '#D97A54'
            : '#CBB799';
    ctx.lineWidth = isCurrent ? 2 : 1.2;
    roundRectPath(ctx, gx, gy, cellW, cellH, 10);
    ctx.fill();
    ctx.stroke();

    if (isCrux && isUnlocked) {
      ctx.fillStyle = '#FFF0D6';
      ctx.strokeStyle = '#D9822B';
      ctx.lineWidth = 0.8;
      roundRectPath(ctx, gx + cellW - 18, gy + 3, 15, 13, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#B54C09';
      ctx.font = '900 8.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('急', gx + cellW - 10.5, gy + 9.5);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = isUnlocked ? '#2B211B' : '#9B8A78';
    ctx.font = '900 15px sans-serif';
    ctx.fillText(String(lv.levelNumber), gx + cellW * 0.5, gy + cellH * 0.42);

    ctx.font = '800 9.5px sans-serif';
    if (isDone) {
      ctx.fillStyle = '#2E7D32';
      ctx.fillText(bestMoves !== null ? `${bestMoves}步` : '已通', gx + cellW * 0.5, gy + cellH * 0.76);
    } else if (!isUnlocked) {
      ctx.fillStyle = '#9E8D7B';
      ctx.fillText('未锁', gx + cellW * 0.5, gy + cellH * 0.76);
    } else {
      ctx.fillStyle = isCurrent ? '#C65300' : '#8C7560';
      ctx.fillText(isCurrent ? '当前' : '可玩', gx + cellW * 0.5, gy + cellH * 0.76);
    }
  });

  // 底部关闭按钮
  const closeBtn = {
    x: cardX + 24,
    y: cardY + cardH - 46,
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
  ctx.fillText('返回', closeBtn.x + closeBtn.w * 0.5, closeBtn.y + closeBtn.h * 0.5);
}
