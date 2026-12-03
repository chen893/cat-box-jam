import {
  CONTAINER_SKINS,
  isContainerUnlocked,
  type AdPlacement,
  type ContainerSkinId,
  type LoungeCatId,
} from '@cat-box-jam/core';
import {
  drawCatContainerBox,
  drawLoungeCatAvatar,
  resolveStampBadge,
  roundRectPath,
} from '@cat-box-jam/render';
import {
  GAME_COPY,
  type ExecutableReviveChoice,
  type GameSessionController,
  type VictorySnapshot,
} from '@cat-box-jam/session';
import {
  computeDeadEndModalLayout,
  filterWechatReviveChoices,
  formatWechatReviveChoice,
} from './wechat-runtime.ts';
import type { WxHostMetrics } from './wx-adapter.ts';
import {
  drawFlameIcon,
  drawGameModalFrame,
  drawIconFishTreat,
  drawIconLockGold,
  drawIconPeekingCatOops,
  drawIconReceiptShare,
  drawTactilePill,
  WX_INK,
  WX_INK_DEEP,
  wxFont,
  type HitRect,
} from './wx-ui-types.ts';

export interface WxContainerModalParams {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  session: GameSessionController;
  onSelectSkin: (skinId: ContainerSkinId, skinName: string) => void;
  onClose: () => void;
}

/**
 * 选箱子 2 列双栏陈列柜（大图占主角，零多余文案条）
 */
export function renderWxContainerModal(
  params: WxContainerModalParams,
  buttons: HitRect[]
): void {
  const { ctx, metrics, session, onSelectSkin, onClose } = params;
  const w = metrics.windowWidth;
  const h = metrics.windowHeight;
  const cardW = Math.min(344, w - 24);
  const rows = Math.ceil(CONTAINER_SKINS.length / 2);
  const availH = h - metrics.topSafePx - Math.max(16, metrics.bottomSafePx + 8) - 24;
  const gridGap = 8;
  const tileH = Math.min(
    88,
    Math.max(66, Math.floor((availH - 56 - (rows - 1) * gridGap) / rows))
  );
  const cardH = 52 + rows * tileH + (rows - 1) * gridGap;
  const cardX = Math.round((w - cardW) * 0.5);
  const cardY = Math.max(metrics.topSafePx + 22, Math.round((h - cardH) * 0.5));

  drawGameModalFrame(
    ctx,
    w,
    h,
    cardX,
    cardY,
    cardW,
    cardH,
    GAME_COPY.modalContainersTitle,
    buttons,
    onClose
  );

  const completedCount = session.getCompletedMainCount();
  const bonusSkins = session.getBonusUnlockedSkins();
  const selectedId = session.getSelectedContainer();

  const padX = 16;
  const colW = (cardW - padX * 2 - gridGap) * 0.5;
  const gridStartY = cardY + 34;

  CONTAINER_SKINS.forEach((skin, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const unlocked = isContainerUnlocked(skin.id, completedCount, bonusSkins);
    const isSelected = skin.id === selectedId;
    const rx = cardX + padX + col * (colW + gridGap);
    const ry = gridStartY + row * (tileH + gridGap);

    if (unlocked && !isSelected) {
      buttons.push({
        x: rx,
        y: ry,
        w: colW,
        h: tileH,
        action: () => onSelectSkin(skin.id, skin.name),
      });
    }

    ctx.fillStyle = isSelected ? '#B84F08' : unlocked ? '#B59268' : '#CBB89D';
    roundRectPath(ctx, rx, ry + 3, colW, tileH, 16);
    ctx.fill();

    ctx.fillStyle = isSelected ? '#FFEFD4' : unlocked ? '#FFFDF8' : '#EFE5D5';
    ctx.strokeStyle = isSelected ? '#EA731D' : unlocked ? '#B59268' : '#CBB89D';
    ctx.lineWidth = isSelected ? 2.2 : 1.8;
    roundRectPath(ctx, rx, ry, colW, tileH, 16);
    ctx.fill();
    ctx.stroke();

    // 大容器插画居中
    const boxW = Math.min(54, tileH * 0.68);
    const boxH = boxW * 0.74;
    ctx.save();
    if (!unlocked) ctx.globalAlpha = 0.45;
    drawCatContainerBox(ctx, {
      x: rx + (colW - boxW) * 0.5,
      y: ry + 11,
      w: boxW,
      h: boxH,
      color: 'orange',
      capacity: 3,
      filled: 1,
      isActive: false,
      sealProgress01: 0,
      skin: skin.id,
      timeSec: 0,
    });
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = unlocked ? WX_INK_DEEP : '#8B7762';
    ctx.font = wxFont(900, 12.5);
    ctx.fillText(skin.name, rx + colW * 0.5, ry + tileH - 14);

    // 右上角标（已装备绿勾 / 未解锁小锁）
    if (isSelected) {
      ctx.fillStyle = '#2F9E53';
      ctx.strokeStyle = WX_INK;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(rx + colW - 14, ry + 14, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(rx + colW - 18, ry + 14);
      ctx.lineTo(rx + colW - 15, ry + 17);
      ctx.lineTo(rx + colW - 10, ry + 11);
      ctx.stroke();
    } else if (!unlocked) {
      const lockText =
        skin.exclusiveSource === 'checkin_day3'
          ? GAME_COPY.skinLockCheckIn
          : GAME_COPY.skinLockLevel(skin.unlockCompletedLevels);
      const bw = 54;
      ctx.fillStyle = '#EFE3CF';
      ctx.strokeStyle = '#BBA283';
      ctx.lineWidth = 1.2;
      roundRectPath(ctx, rx + colW - bw - 6, ry + 6, bw, 18, 9);
      ctx.fill();
      ctx.stroke();
      drawIconLockGold(ctx, rx + colW - bw + 2, ry + 15, 11, WX_INK);
      ctx.fillStyle = '#7C5C43';
      ctx.font = wxFont(900, 9.5);
      ctx.textAlign = 'left';
      ctx.fillText(lockText, rx + colW - bw + 9, ry + 15.5);
    }
  });
}

export interface WxVictoryModalParams {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  snapshot: VictorySnapshot | null;
  activeStampCatId: LoungeCatId;
  onEquipSkin: (skinId: ContainerSkinId) => void;
  onEquipStampCat: (catId: LoungeCatId) => void;
  onShareReceipt: () => void;
  onNextLevel: () => void;
}

/**
 * 极简三段式通关结算弹窗：
 * 1. 庆祝主舞台（猫猫印章头像 + 斜角红章 + 步数 + 大号小鱼干奖励）
 * 2. 5 关礼盒单一进度钩子（外加仅触发时才现身的条件高亮条）
 * 3. 主视觉宽大「下一关」3D 按钮 + 唯一克制次按钮「晒面单」（高光局带角标）
 */
export function renderWxVictoryModal(
  params: WxVictoryModalParams,
  buttons: HitRect[]
): void {
  const {
    ctx,
    metrics,
    snapshot,
    activeStampCatId,
    onEquipSkin,
    onEquipStampCat,
    onShareReceipt,
    onNextLevel,
  } = params;

  const w = metrics.windowWidth;
  const h = metrics.windowHeight;
  const cardW = Math.min(336, w - 28);
  const hasBanner = Boolean(
    snapshot?.newlyUnlockedSkin ||
      snapshot?.newlyUnlockedCat ||
      snapshot?.claimedMilestoneChest ||
      snapshot?.challengeReward ||
      (snapshot?.cruxBonusEarned && snapshot.cruxBonusEarned > 0)
  );
  const fishTreatsEarned = snapshot?.fishTreatsEarned ?? null;
  const hasFishReward = fishTreatsEarned !== null && fishTreatsEarned > 0;
  const heroH = hasFishReward ? 148 : 112;
  const bannerBlockH = hasBanner ? 38 : 0;
  const chestBlockH = snapshot ? 50 : 0;
  const footerH = 104;
  const cardH = 34 + heroH + bannerBlockH + chestBlockH + footerH + 14;
  const cardX = Math.round((w - cardW) * 0.5);
  const cardY = Math.max(metrics.topSafePx + 22, Math.round((h - cardH) * 0.5));

  const ribbonTitle = snapshot?.rankPromoted
    ? `晋升·${snapshot.rankInfo.title}`
    : GAME_COPY.modalVictoryTitle;
  drawGameModalFrame(ctx, w, h, cardX, cardY, cardW, cardH, ribbonTitle, buttons);

  let cursorY = cardY + 34;

  // 1. 庆祝主舞台：暖光晕 + 猫猫头像 + 斜角红章 + 步数 + 小鱼干大胶囊
  const avatarCx = w * 0.5;
  const avatarCy = cursorY + 42;
  const stampCatId: LoungeCatId =
    snapshot?.receipt.stampCatId ?? activeStampCatId ?? 'orange_tabby';

  ctx.save();
  const glow = ctx.createRadialGradient(avatarCx, avatarCy, 10, avatarCx, avatarCy, 56);
  glow.addColorStop(0, 'rgba(255, 224, 128, 0.72)');
  glow.addColorStop(0.55, 'rgba(255, 200, 102, 0.25)');
  glow.addColorStop(1, 'rgba(255, 200, 102, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(avatarCx, avatarCy, 56, 0, Math.PI * 2);
  ctx.fill();

  // 头像底托圆环
  ctx.fillStyle = '#FFE4A3';
  ctx.strokeStyle = WX_INK;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(avatarCx, avatarCy, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FFFDF7';
  ctx.beginPath();
  ctx.arc(avatarCx, avatarCy, 29.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawLoungeCatAvatar(ctx, stampCatId, avatarCx, avatarCy + 1, 29);

  if (snapshot) {
    const stampTitle = snapshot.receipt.isDaily
      ? resolveStampBadge(snapshot.receipt).title
      : (snapshot.ratingTitle ?? resolveStampBadge(snapshot.receipt).title);
    ctx.save();
    ctx.translate(avatarCx + 56, avatarCy - 18);
    ctx.rotate(-0.14);
    ctx.font = wxFont(900, 11);
    const bw = Math.max(66, Math.ceil(ctx.measureText(stampTitle).width + 16));
    const bh = 22;
    ctx.fillStyle = '#FFF3EC';
    ctx.strokeStyle = '#D94338';
    ctx.lineWidth = 1.9;
    roundRectPath(ctx, -bw * 0.5, -bh * 0.5, bw, bh, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#B92D22';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stampTitle, 0, 0.6);
    ctx.restore();
  }

  const metaY = cursorY + 92;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#6E4B2F';
  ctx.font = wxFont(800, 13);
  if (snapshot) {
    const levelLabel = snapshot.receipt.isDaily
      ? GAME_COPY.dailyModeName
      : `第 ${snapshot.receipt.level.levelNumber} 关`;
    const cruxNote =
      snapshot.cruxBonusEarned && snapshot.cruxBonusEarned > 0
        ? ` · 加急赏金 +${snapshot.cruxBonusEarned}`
        : '';
    ctx.fillText(
      `${levelLabel} · 装满 ${snapshot.receipt.level.boxes.length} 箱${cruxNote}`,
      w * 0.5,
      metaY
    );
  } else {
    ctx.fillText('猫猫全部顺利装箱！', w * 0.5, metaY);
  }

  // 大号小鱼干奖励胶囊（仅实得 > 0 时展示，杜绝 +0 空奖）
  const rewardY = cursorY + 112;
  if (hasFishReward) {
    const fishText = `+${fishTreatsEarned}`;
    ctx.font = wxFont(900, 16.5);
    const fishPillW = Math.max(88, Math.ceil(ctx.measureText(fishText).width + 52));
    const drawX = Math.round(w * 0.5 - fishPillW * 0.5);
    drawTactilePill(ctx, drawX, rewardY, fishPillW, 34, 17, 'sunny', false);
    drawIconFishTreat(ctx, drawX + 24, rewardY + 17, 22, WX_INK);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = WX_INK_DEEP;
    ctx.fillText(fishText, drawX + 41, rewardY + 17.5);
  }

  cursorY += heroH;

  // 2. 条件高亮条（仅当解锁新箱/新猫/开礼盒/领赏金时才出现）
  if (snapshot && hasBanner) {
    const pillW = cardW - 32;
    const pillX = cardX + 16;
    const pillY = cursorY + 4;
    ctx.fillStyle = '#E6F7EA';
    ctx.strokeStyle = '#2F8F46';
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, pillX, pillY, pillW, 28, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1B5E20';
    ctx.font = wxFont(900, 11.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (snapshot.newlyUnlockedSkin) {
      const skin = snapshot.newlyUnlockedSkin;
      ctx.fillText(`解锁新箱：${skin.name} · 点此换用`, w * 0.5, pillY + 14.5);
      buttons.push({
        x: pillX,
        y: pillY,
        w: pillW,
        h: 28,
        action: () => onEquipSkin(skin.id),
      });
    } else if (snapshot.newlyUnlockedCat) {
      const cat = snapshot.newlyUnlockedCat;
      ctx.fillText(`解锁新猫：${cat.name} · 点此换上`, w * 0.5, pillY + 14.5);
      buttons.push({
        x: pillX,
        y: pillY,
        w: pillW,
        h: 28,
        action: () => onEquipStampCat(cat.id),
      });
    } else if (snapshot.challengeReward) {
      ctx.fillText(`破关赏金：小鱼干 +${snapshot.challengeReward.fishTreats}`, w * 0.5, pillY + 14.5);
    } else if (snapshot.claimedMilestoneChest) {
      const chest = snapshot.claimedMilestoneChest;
      const hintBonusText = chest.bonusHints ? ` · 提示 +${chest.bonusHints}` : '';
      ctx.fillText(
        `开 Lv.${chest.levelMilestone} 礼盒：鱼干 +${chest.fishTreats}${hintBonusText}`,
        w * 0.5,
        pillY + 14.5
      );
    } else if (snapshot.cruxBonusEarned && snapshot.cruxBonusEarned > 0) {
      ctx.fillText(
        `加急零救场赏金：小鱼干 +${snapshot.cruxBonusEarned}`,
        w * 0.5,
        pillY + 14.5
      );
    }
    cursorY += bannerBlockH;
  }

  // 3. 单一进度钩子：每 5 关驿站礼盒进度条
  if (snapshot) {
    const barX = cardX + 16;
    const barW = cardW - 32;
    const barY = cursorY + 8;
    const barH = 38;
    const chestStatus = snapshot.progressChestStatus;
    const justClaimed = snapshot.claimedMilestoneChest;
    ctx.fillStyle = justClaimed ? '#EAF7EC' : '#FFF7E6';
    ctx.strokeStyle = justClaimed ? '#5BB06A' : '#D4B07E';
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, barX, barY, barW, barH, 13);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = WX_INK;
    ctx.font = wxFont(900, 11);
    const leftText = justClaimed
      ? `Lv.${justClaimed.levelMilestone} 礼盒已拆开`
      : chestStatus.nextChest
        ? `再通 ${Math.max(1, chestStatus.nextChest.levelMilestone - chestStatus.completedMainCount)} 关开 Lv.${chestStatus.nextChest.levelMilestone} 礼盒`
        : '全 60 关礼盒已集齐';
    ctx.fillText(leftText, barX + 11, barY + 13.5);

    ctx.textAlign = 'right';
    ctx.fillStyle = justClaimed ? '#1B5E20' : '#C65300';
    ctx.font = wxFont(900, 11);
    const rightText = justClaimed
      ? `鱼干 +${justClaimed.fishTreats}${justClaimed.bonusHints ? ` · 提示 +${justClaimed.bonusHints}` : ''}`
      : chestStatus.nextChest
        ? `鱼干 ×${chestStatus.nextChest.fishTreats}${chestStatus.nextChest.bonusHints ? ` · 提示 +${chestStatus.nextChest.bonusHints}` : ''}`
        : '大满贯';
    ctx.fillText(rightText, barX + barW - 11, barY + 13.5);

    const pipGap = 5;
    const pipW = (barW - 22 - pipGap * 4) / 5;
    const filled = justClaimed
      ? 5
      : chestStatus.nextChest
        ? chestStatus.stepInCycle
        : 5;
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle =
        i < filled ? (justClaimed ? '#34A853' : '#FF9933') : '#E3D2B6';
      roundRectPath(ctx, barX + 11 + i * (pipW + pipGap), barY + 25.5, pipW, 6.5, 3.2);
      ctx.fill();
    }
    cursorY += chestBlockH;
  }

  // 4. 底部操作区：通栏 3D「下一关」主钮 + 居中克制「晒面单」次钮
  const nextY = cursorY + 12;
  const nextBtn: HitRect = {
    x: cardX + 16,
    y: nextY,
    w: cardW - 32,
    h: 48,
    action: onNextLevel,
  };
  buttons.push(nextBtn);
  drawTactilePill(ctx, nextBtn.x, nextBtn.y, nextBtn.w, nextBtn.h, 17, 'primary', false);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = wxFont(900, 16.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    snapshot?.nextButtonLabel ?? GAME_COPY.victoryNextMain,
    nextBtn.x + nextBtn.w * 0.5,
    nextBtn.y + nextBtn.h * 0.5 + 0.6
  );

  // 高光局判定：告白彩蛋 / 极限卡点 / 今日残局 / 难点关 / 全主线大满贯
  const isHighlightRun = Boolean(
    snapshot &&
      (snapshot.receipt.confession ||
        snapshot.receipt.clutchEscape ||
        snapshot.receipt.isDaily ||
        snapshot.receipt.level.tier === 'crux' ||
        snapshot.receipt.allMainCleared)
  );
  const shareW = isHighlightRun ? 156 : 124;
  const shareH = 34;
  const shareBtn: HitRect = {
    x: Math.round(w * 0.5 - shareW * 0.5),
    y: nextY + 58,
    w: shareW,
    h: shareH,
    action: onShareReceipt,
  };
  buttons.push(shareBtn);
  drawTactilePill(ctx, shareBtn.x, shareBtn.y, shareBtn.w, shareBtn.h, 17, 'cream', false);

  const iconX = shareBtn.x + (isHighlightRun ? 24 : 28);
  const cy = shareBtn.y + shareH * 0.5;
  drawIconReceiptShare(ctx, iconX, cy, 17, WX_INK);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = WX_INK_DEEP;
  ctx.font = wxFont(900, 13);
  ctx.fillText(GAME_COPY.victoryShareReceipt, iconX + 15, cy + 0.5);

  if (isHighlightRun) {
    const tagX = shareBtn.x + shareW - 44;
    const tagY = cy - 9.5;
    ctx.fillStyle = '#FF7E26';
    roundRectPath(ctx, tagX, tagY, 34, 19, 9.5);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = wxFont(900, 10.5);
    ctx.textAlign = 'center';
    ctx.fillText(GAME_COPY.victoryHighlightTag, tagX + 17, cy + 0.5);
  }
}

export interface WxReceiptModalParams {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  receiptImage: CanvasImageSource | null;
  busy: boolean;
  onShare: () => void;
  onClose: () => void;
}

export function renderWxReceiptModal(
  params: WxReceiptModalParams,
  buttons: HitRect[]
): void {
  const { ctx, metrics, receiptImage, busy, onShare, onClose } = params;
  const w = metrics.windowWidth;
  const h = metrics.windowHeight;
  const topBound = metrics.topSafePx + 22;
  const bottomBound = Math.max(16, metrics.bottomSafePx + 10);
  const availH = h - topBound - bottomBound;
  const cardW = Math.min(348, w - 24);

  const headerPad = 30;
  const sidePad = 14;
  const footerGap = 12;
  const btnH = 46;
  const bottomPad = 14;
  const chromeH = headerPad + footerGap + btnH + bottomPad;

  const maxPosterW = cardW - sidePad * 2;
  const maxPosterH = Math.max(220, availH - chromeH);
  const posterW = Math.floor(Math.min(maxPosterW, maxPosterH * 0.75));
  const posterH = Math.floor(posterW * (4 / 3));

  const cardH = chromeH + posterH;
  const cardX = Math.round((w - cardW) * 0.5);
  const cardY = Math.max(topBound, Math.round((h - cardH) * 0.5));

  drawGameModalFrame(
    ctx,
    w,
    h,
    cardX,
    cardY,
    cardW,
    cardH,
    GAME_COPY.modalReceiptTitle,
    buttons,
    onClose
  );

  // 居中 3:4 面单预览画框
  const posterX = Math.round(cardX + (cardW - posterW) * 0.5);
  const posterY = cardY + headerPad;

  ctx.save();
  ctx.fillStyle = '#E5D5BC';
  ctx.strokeStyle = '#C5AA84';
  ctx.lineWidth = 1.6;
  roundRectPath(ctx, posterX, posterY, posterW, posterH, 12);
  ctx.fill();
  ctx.stroke();

  if (receiptImage) {
    ctx.save();
    roundRectPath(ctx, posterX + 1, posterY + 1, posterW - 2, posterH - 2, 11);
    ctx.clip();
    ctx.drawImage(receiptImage, posterX + 1, posterY + 1, posterW - 2, posterH - 2);
    ctx.restore();
  }
  ctx.restore();

  const btnY = posterY + posterH + footerGap;
  const shareBtn: HitRect = {
    x: cardX + sidePad,
    y: btnY,
    w: cardW - sidePad * 2,
    h: btnH,
    action: onShare,
  };
  if (!busy) {
    buttons.push(shareBtn);
  }

  drawTactilePill(ctx, shareBtn.x, shareBtn.y, shareBtn.w, shareBtn.h, 15, 'primary', busy);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = wxFont(900, 15);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    '分享 / 保存面单',
    shareBtn.x + shareBtn.w * 0.5,
    shareBtn.y + shareBtn.h * 0.5 + 0.5
  );
}

export interface WxDeadEndModalParams {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  session: GameSessionController;
  allChoices: readonly ExecutableReviveChoice[];
  hasRewardedAdUnit: boolean;
  adBusy: boolean;
  retryArmed: boolean;
  onRewindBox: () => void;
  onSelectRevive: (
    placement: AdPlacement,
    isFreeOnce: boolean,
    usesDailyQuotaFallback: boolean
  ) => void;
  onShareHelp: () => void;
  onRetryTap: () => void;
}

export function renderWxDeadEndModal(
  params: WxDeadEndModalParams,
  buttons: HitRect[]
): void {
  const {
    ctx,
    metrics,
    session,
    allChoices,
    hasRewardedAdUnit,
    adBusy,
    retryArmed,
    onRewindBox,
    onSelectRevive,
    onShareHelp,
    onRetryTap,
  } = params;

  const st = session.getState();
  const dailyQuotaRemaining = session.getDailyReviveQuotaRemaining();
  const fishTreats = session.getFishTreats();
  const visibleChoices = filterWechatReviveChoices(
    allChoices,
    hasRewardedAdUnit,
    dailyQuotaRemaining,
    fishTreats
  );
  const canRewindBox = session.canUndoToBeforeLastBox();
  const hasStreakWarn = session.shouldWarnWinStreakBreak();
  const streak = session.getWinStreak();

  interface ActionSlot {
    title: string;
    subtitle: string;
    badgeText: string;
    badgeTone: 'free' | 'paid' | 'empty';
    isLockedByAd: boolean;
    onTap: () => void;
  }

  const actionSlots: ActionSlot[] = [];
  if (canRewindBox) {
    const swapBadge = session.getPropAccessBadge('swap');
    const isFreeSwap =
      swapBadge.kind === 'free_level' ||
      swapBadge.kind === 'daily_quota' ||
      swapBadge.kind === 'owned';
    const badgeLabel =
      swapBadge.kind === 'free_level' && swapBadge.count > 0 ? '免费' : swapBadge.text;
    const subtitle =
      swapBadge.kind === 'free_level' || swapBadge.kind === 'daily_quota'
        ? '免费回到上一次开箱前重选'
        : swapBadge.kind === 'fish'
          ? '消耗 1 小鱼干回到选箱前'
          : '回到上一次开箱前重选';
    actionSlots.push({
      title: GAME_COPY.deadEndRewindBox,
      subtitle,
      badgeText: badgeLabel,
      badgeTone: isFreeSwap
        ? 'free'
        : swapBadge.kind === 'insufficient_fish'
          ? 'empty'
          : 'paid',
      isLockedByAd: adBusy && swapBadge.kind === 'video',
      onTap: onRewindBox,
    });
  }
  for (const choice of visibleChoices) {
    if (actionSlots.length >= 2) break;
    const vm = formatWechatReviveChoice(
      choice,
      hasRewardedAdUnit,
      dailyQuotaRemaining,
      fishTreats
    );
    const placement: AdPlacement = 'revive_expand_dock';
    actionSlots.push({
      title: vm.title,
      subtitle: vm.subtitle,
      badgeText: vm.badgeText,
      badgeTone: vm.isFree ? 'free' : 'paid',
      isLockedByAd: adBusy && !vm.isFree && hasRewardedAdUnit,
      onTap: () =>
        onSelectRevive(placement, Boolean(choice.isFreeOnce), vm.usesDailyQuotaFallback),
    });
  }

  const modal = computeDeadEndModalLayout(
    metrics.windowWidth,
    metrics.windowHeight,
    metrics.topSafePx,
    actionSlots.length,
    hasStreakWarn
  );

  drawGameModalFrame(
    ctx,
    metrics.windowWidth,
    metrics.windowHeight,
    modal.card.x,
    modal.card.y,
    modal.card.w,
    modal.card.h,
    '',
    buttons
  );

  // 顶部探头小猫插画（破框冒头）
  drawIconPeekingCatOops(ctx, modal.card.x + modal.card.w * 0.5, modal.card.y - 12, 0.85);

  const progressPct = Math.round(
    (st.packedCatsCount / Math.max(1, st.totalCatsCount)) * 100
  );
  const subtitle = progressPct >= 50 ? `已装箱 ${progressPct}%` : '';

  ctx.fillStyle = WX_INK_DEEP;
  ctx.font = wxFont(900, 19.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    GAME_COPY.modalDeadEndTitle,
    modal.card.x + modal.card.w * 0.5,
    modal.titleY + 4
  );

  ctx.fillStyle = '#8A6443';
  ctx.font = wxFont(800, 12);
  ctx.fillText(subtitle, modal.card.x + modal.card.w * 0.5, modal.subtitleY + 2);

  if (modal.streakWarningRect) {
    const sr = modal.streakWarningRect;
    ctx.fillStyle = '#FFF0EA';
    ctx.strokeStyle = '#DF563C';
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, sr.x, sr.y, sr.w, sr.h, 12);
    ctx.fill();
    ctx.stroke();
    drawFlameIcon(ctx, sr.x + 16, sr.y + sr.h * 0.5, 0.9);
    ctx.fillStyle = '#A62012';
    ctx.font = wxFont(900, 11.5);
    ctx.textAlign = 'center';
    ctx.fillText(
      GAME_COPY.deadEndStreakHint(streak),
      sr.x + sr.w * 0.5 + 6,
      sr.y + sr.h * 0.5 + 0.5
    );
  }

  if (actionSlots.length > 0) {
    actionSlots.forEach((slot, idx) => {
      const rect = modal.choiceRects[idx];
      if (!rect) return;
      const isPrimary = idx === 0;

      buttons.push({
        x: rect.x,
        y: rect.y,
        w: rect.w,
        h: rect.h,
        action: slot.onTap,
      });

      drawTactilePill(
        ctx,
        rect.x,
        rect.y,
        rect.w,
        rect.h,
        16,
        isPrimary ? 'primary' : 'cream',
        slot.isLockedByAd
      );

      if (isPrimary) {
        ctx.fillStyle = '#FFD166';
        ctx.strokeStyle = WX_INK;
        ctx.lineWidth = 1.4;
        roundRectPath(ctx, rect.x + 12, rect.y - 8, 36, 16, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = WX_INK_DEEP;
        ctx.font = wxFont(900, 9.5);
        ctx.textAlign = 'center';
        ctx.fillText('推荐', rect.x + 30, rect.y + 0.5);
      }

      const badgeText = slot.isLockedByAd ? '加载中' : slot.badgeText;
      const badgeW = Math.max(48, badgeText.length * 10 + 14);
      const badgeH = 24;
      const badgeX = rect.x + rect.w - badgeW - 10;
      const badgeY = rect.y + (rect.h - badgeH) * 0.5;

      ctx.fillStyle =
        slot.badgeTone === 'free'
          ? '#2F9E53'
          : slot.badgeTone === 'empty'
            ? '#9E8D7A'
            : WX_INK;
      roundRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 12);
      ctx.fill();

      ctx.fillStyle =
        slot.badgeTone === 'free' || slot.badgeTone === 'empty' ? '#FFFFFF' : '#FFE8A3';
      ctx.font = wxFont(900, 11);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, badgeX + badgeW * 0.5, badgeY + badgeH * 0.5 + 0.5);

      const textClipW = Math.max(80, badgeX - (rect.x + 12) - 6);
      ctx.save();
      ctx.beginPath();
      ctx.rect(rect.x + 10, rect.y, textClipW + 2, rect.h);
      ctx.clip();
      ctx.textAlign = 'left';
      ctx.fillStyle = isPrimary ? '#FFFFFF' : WX_INK_DEEP;
      ctx.font = wxFont(900, 14);
      ctx.fillText(slot.title, rect.x + 14, rect.y + 20);
      ctx.fillStyle = isPrimary ? 'rgba(255, 248, 238, 0.92)' : '#7C5C43';
      ctx.font = wxFont(700, 10.5);
      ctx.fillText(slot.subtitle, rect.x + 14, rect.y + 38);
      ctx.restore();
    });
  } else if (modal.emptyHintY !== null) {
    ctx.fillStyle = '#7C5C43';
    ctx.font = wxFont(800, 12.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fallbackNote =
      st.revivesUsed >= st.maxRevives
        ? GAME_COPY.deadEndNoReviveLimit
        : !hasRewardedAdUnit && dailyQuotaRemaining <= 0 && fishTreats <= 0
          ? GAME_COPY.deadEndNoQuota
          : GAME_COPY.deadEndUnsolvable;
    ctx.fillText(fallbackNote, modal.card.x + modal.card.w * 0.5, modal.emptyHintY);
  }

  // 底部安静文字型次要出口（不抢主救场按钮权重）
  buttons.push({ ...modal.helpBtn, action: onShareHelp });
  buttons.push({ ...modal.retryBtn, action: onRetryTap });

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#7C5F47';
  ctx.font = wxFont(800, 12.5);
  ctx.fillText(
    GAME_COPY.deadEndShareHelp,
    modal.helpBtn.x + modal.helpBtn.w * 0.5,
    modal.helpBtn.y + modal.helpBtn.h * 0.5 + 0.5
  );

  if (retryArmed) {
    drawTactilePill(
      ctx,
      modal.retryBtn.x,
      modal.retryBtn.y,
      modal.retryBtn.w,
      modal.retryBtn.h,
      12,
      'danger',
      false
    );
  }
  ctx.fillStyle = retryArmed ? '#B71C1C' : '#7C5F47';
  ctx.font = wxFont(retryArmed ? 900 : 800, 12.5);
  ctx.fillText(
    retryArmed ? GAME_COPY.deadEndRetryStreak(streak) : GAME_COPY.deadEndRetry,
    modal.retryBtn.x + modal.retryBtn.w * 0.5,
    modal.retryBtn.y + modal.retryBtn.h * 0.5 + 0.5
  );
}
