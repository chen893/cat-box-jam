import { LEVEL_CHAPTERS, MAIN_LEVELS } from '@cat-box-jam/core';
import { roundRectPath } from '@cat-box-jam/render';
import { GAME_COPY, type GameSessionController } from '@cat-box-jam/session';
import type { WxHostMetrics } from './wx-adapter.ts';
import {
  drawGameModalFrame,
  drawIconLockGold,
  drawTactilePill,
  WX_INK,
  WX_INK_DEEP,
  wxFont,
  type HitRect,
} from './wx-ui-types.ts';

export interface WxLevelSelectParams {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  session: GameSessionController;
  selectedChapterId: number;
  armedTargetKey?: string | null;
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
    armedTargetKey,
    onSelectChapter,
    onLaunchLevel,
    onLaunchDaily,
    onClose,
  } = params;

  const cardW = Math.min(346, metrics.windowWidth - 20);
  const cardH = Math.min(
    356,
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
    GAME_COPY.modalLevelsTitle,
    buttons,
    onClose
  );

  const padX = 16;
  const dailyY = cardY + 34;
  const dailyH = 44;
  const dailyStatus = session.getDailyHubStatus();
  drawTactilePill(
    ctx,
    cardX + padX,
    dailyY,
    cardW - padX * 2,
    dailyH,
    14,
    dailyStatus.unlocked ? 'sunny' : 'muted',
    false
  );

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = dailyStatus.unlocked ? WX_INK_DEEP : '#7C5C43';
  ctx.font = wxFont(900, 13);
  const dailyTitleText = !dailyStatus.unlocked
    ? `${GAME_COPY.dailyModeName} · 通第 5 关解锁`
    : dailyStatus.completedToday
      ? `${GAME_COPY.dailyModeName}（已通）`
      : dailyStatus.inProgressToday
        ? `${GAME_COPY.dailyModeName}（进行中）`
        : GAME_COPY.dailyModeName;
  ctx.fillText(dailyTitleText, cardX + padX + 14, dailyY + dailyH * 0.5 + 0.5);

  const dailyArmed = armedTargetKey === 'daily';
  const dailyBtn = {
    x: cardX + cardW - padX - (dailyArmed ? 92 : 84),
    y: dailyY + 7,
    w: dailyArmed ? 82 : 74,
    h: 30,
  };
  if (dailyStatus.unlocked) {
    buttons.push({ ...dailyBtn, action: onLaunchDaily });
  }
  drawTactilePill(
    ctx,
    dailyBtn.x,
    dailyBtn.y,
    dailyBtn.w,
    dailyBtn.h,
    12,
    dailyArmed ? 'danger' : dailyStatus.unlocked ? 'primary' : 'cream',
    false
  );
  ctx.fillStyle = dailyArmed ? '#B71C1C' : dailyStatus.unlocked ? '#FFFFFF' : '#7C5C43';
  ctx.font = wxFont(900, 11.5);
  ctx.textAlign = 'center';
  const dailyBtnLabel = !dailyStatus.unlocked
    ? 'Lv.5 解锁'
    : dailyArmed
      ? `断${session.getWinStreak()}连胜`
      : dailyStatus.completedToday
        ? GAME_COPY.levelDailyReplay
        : dailyStatus.inProgressToday
          ? '继续'
          : GAME_COPY.levelDailyPlay;
  ctx.fillText(
    dailyBtnLabel,
    dailyBtn.x + dailyBtn.w * 0.5,
    dailyBtn.y + dailyBtn.h * 0.5 + 0.5
  );

  // 6 章节 3×2 标签
  const tabY = dailyY + dailyH + 12;
  const tabGap = 6;
  const tabW = (cardW - padX * 2 - tabGap * 2) / 3;
  const tabH = 38;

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

    drawTactilePill(ctx, tx, ty, tabW, tabH, 11, active ? 'primary' : 'cream', false);

    ctx.textAlign = 'center';
    ctx.fillStyle = active ? '#FFFFFF' : WX_INK_DEEP;
    ctx.font = wxFont(900, 11.5);
    ctx.fillText(ch.name, tx + tabW * 0.5, ty + 14);
    ctx.font = wxFont(700, 9.5);
    ctx.fillStyle = active ? 'rgba(255,255,255,0.9)' : '#8E7358';
    ctx.fillText(`${ch.startLevel}-${ch.endLevel}`, tx + tabW * 0.5, ty + 28);
  });

  // 10 关 5×2 网格（红漆急章 + 金色小锁图标，彻底去除「待解锁」文字墙）
  const activeChapter =
    LEVEL_CHAPTERS.find((c) => c.id === selectedChapterId) ?? LEVEL_CHAPTERS[0]!;
  const chapterLevels = MAIN_LEVELS.filter(
    (lv) =>
      lv.levelNumber >= activeChapter.startLevel &&
      lv.levelNumber <= activeChapter.endLevel
  );
  const completedIds = session.getSave().completedLevelIds;
  const currentLevel = session.getLevel();
  const mainLevelNum = session.getHomeMainLevelNumber();

  const gridY = tabY + (tabH + tabGap) * 2 + 12;
  const cellGap = 7;
  const cellW = (cardW - padX * 2 - cellGap * 4) / 5;
  const cellH = Math.min(68, Math.floor((cardY + cardH - 18 - gridY - cellGap) / 2));

  chapterLevels.forEach((lv, idx) => {
    const col = idx % 5;
    const row = Math.floor(idx / 5);
    const gx = cardX + padX + col * (cellW + cellGap);
    const gy = gridY + row * (cellH + cellGap);
    const isUnlocked = session.isMainLevelUnlocked(lv.levelNumber);
    const isDone = completedIds.includes(lv.id);
    const isCurrent =
      !session.isDaily() && !session.getActiveChallenge()
        ? currentLevel.levelNumber === lv.levelNumber
        : mainLevelNum === lv.levelNumber;
    const isCrux = lv.tier === 'crux';
    const isCellArmed = armedTargetKey === `main:${lv.levelNumber}`;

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
      ? '#CBB89D'
      : isCellArmed
        ? '#A31D1D'
        : isCurrent
          ? '#B35A08'
          : isDone
            ? '#38874B'
            : isCrux
              ? '#BF4D2C'
              : '#B5946D';
    roundRectPath(ctx, gx, gy + 2.5, cellW, cellH, 12);
    ctx.fill();

    ctx.fillStyle = !isUnlocked
      ? '#EFE5D5'
      : isCellArmed
        ? '#FFE4E4'
        : isCurrent
          ? '#FFD37A'
          : isDone
            ? '#E3F7E8'
            : isCrux
              ? '#FDEAE0'
              : '#FFFDF8';
    ctx.strokeStyle = !isUnlocked
      ? '#CBB89D'
      : isCellArmed
        ? '#C62828'
        : isCurrent
          ? WX_INK
          : isDone
            ? '#46A35C'
            : isCrux
              ? '#D95D39'
              : '#BFA17C';
    ctx.lineWidth = isCurrent || isCellArmed ? 2.2 : 1.7;
    roundRectPath(ctx, gx, gy, cellW, cellH, 12);
    ctx.fill();
    ctx.stroke();

    if (isCrux && isUnlocked && !isCellArmed) {
      ctx.fillStyle = '#D93B3B';
      ctx.strokeStyle = '#FFFAF0';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(gx + cellW - 5, gy + 5, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = wxFont(900, 8.5);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(GAME_COPY.levelCruxBadge, gx + cellW - 5, gy + 5.5);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isCellArmed ? '#B71C1C' : isUnlocked ? WX_INK_DEEP : '#9B8A78';
    ctx.font = wxFont(900, isCellArmed ? 13 : 16);
    ctx.fillText(
      isCellArmed ? '断连' : String(lv.levelNumber),
      gx + cellW * 0.5,
      gy + cellH * (isCellArmed ? 0.5 : 0.4)
    );

    if (!isCellArmed && isDone) {
      ctx.fillStyle = '#24783C';
      ctx.font = wxFont(900, 9.5);
      ctx.fillText(GAME_COPY.levelCleared, gx + cellW * 0.5, gy + cellH * 0.77);
    } else if (!isUnlocked) {
      drawIconLockGold(ctx, gx + cellW * 0.5, gy + cellH * 0.76, 13, '#8B7762');
    }
  });
}
