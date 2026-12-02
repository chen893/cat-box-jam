import {
  CONTAINER_SKINS,
  isContainerUnlocked,
  type AdPlacement,
  type ContainerSkinId,
  type LoungeCatId,
} from '@cat-box-jam/core';
import {
  drawCatContainerBox,
  RECEIPT_HEIGHT,
  RECEIPT_WIDTH,
  roundRectPath,
} from '@cat-box-jam/render';
import type {
  ExecutableReviveChoice,
  GameSessionController,
  VictorySnapshot,
} from '@cat-box-jam/session';
import {
  computeDeadEndModalLayout,
  filterWechatReviveChoices,
  formatWechatReviveChoice,
} from './wechat-runtime.ts';
import type { WxHostMetrics } from './wx-adapter.ts';
import type { WxCanvas } from './wx-types.ts';
import {
  drawFlameIcon,
  drawGameModalFrame,
  drawIconLockGold,
  drawIconPeekingCatOops,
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
 * 「万物长猫」2 列双栏陈列柜（大图占主角 + 顶部 1 行选中吐槽条）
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
    86,
    Math.max(66, Math.floor((availH - 92 - (rows - 1) * gridGap) / rows))
  );
  const cardH = 88 + rows * tileH + (rows - 1) * gridGap;
  const cardX = Math.round((w - cardW) * 0.5);
  const cardY = Math.max(metrics.topSafePx + 22, Math.round((h - cardH) * 0.5));

  drawGameModalFrame(ctx, w, h, cardX, cardY, cardW, cardH, '万物长猫', buttons, onClose);

  const completedCount = session.getCompletedMainCount();
  const bonusSkins = session.getShareGiftStatus().bonusUnlockedSkins;
  const selectedId = session.getSelectedContainer();
  const selectedSpec =
    CONTAINER_SKINS.find((s) => s.id === selectedId) ?? CONTAINER_SKINS[0]!;

  // 顶部 1 行趣味吐槽条
  const padX = 16;
  const gagY = cardY + 32;
  ctx.fillStyle = '#FFF6E0';
  ctx.strokeStyle = '#CFA264';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 3]);
  roundRectPath(ctx, cardX + padX, gagY, cardW - padX * 2, 28, 10);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#6B431C';
  ctx.font = wxFont(800, 11.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${selectedSpec.name} · ${selectedSpec.tagline}`, w * 0.5, gagY + 14.5, cardW - padX * 2 - 14);

  // 2 列陈列方格
  const colW = (cardW - padX * 2 - gridGap) * 0.5;
  const gridStartY = gagY + 38;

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
          ? '签3天'
          : skin.exclusiveSource === 'share_gift_tier2'
            ? '享2次'
            : `通${skin.unlockCompletedLevels}关`;
      const bw = 48;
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
  receiptCanvas: WxCanvas | null;
  onEquipSkin: (skinId: ContainerSkinId) => void;
  onEquipStampCat: (catId: LoungeCatId) => void;
  onSaveReceipt: () => void;
  onChallengeFriend: () => void;
  onNextLevel: () => void;
}

/**
 * 通关结算弹窗（焦糖丝带标头 + 去厚外框悬浮 3:4 热敏面单 + 5 关礼盒条 + 3D 下一关主钮）
 */
export function renderWxVictoryModal(
  params: WxVictoryModalParams,
  buttons: HitRect[]
): void {
  const {
    ctx,
    metrics,
    snapshot,
    receiptCanvas,
    onEquipSkin,
    onEquipStampCat,
    onSaveReceipt,
    onChallengeFriend,
    onNextLevel,
  } = params;

  const w = metrics.windowWidth;
  const h = metrics.windowHeight;
  const cardW = Math.min(342, w - 24);
  const hasBanner = Boolean(
    snapshot?.newlyUnlockedSkin ||
      snapshot?.newlyUnlockedCat ||
      snapshot?.claimedMilestoneChest ||
      snapshot?.challengeReward
  );
  const bannerH = hasBanner ? 30 : 0;
  const chestBarH = 44;
  const topBudget = 34 + bannerH;
  const bottomBudget = chestBarH + 66;
  const maxCardH = h - metrics.topSafePx - Math.max(14, metrics.bottomSafePx + 6) - 24;
  const previewMaxH = Math.min(286, Math.max(160, maxCardH - topBudget - bottomBudget));
  const previewW = Math.min(
    cardW - 36,
    Math.round((previewMaxH * RECEIPT_WIDTH) / RECEIPT_HEIGHT)
  );
  const previewH = Math.round((previewW * RECEIPT_HEIGHT) / RECEIPT_WIDTH);
  const cardH = receiptCanvas ? topBudget + previewH + bottomBudget : 228 + bannerH;
  const cardX = Math.round((w - cardW) * 0.5);
  const cardY = Math.max(metrics.topSafePx + 22, Math.round((h - cardH) * 0.5));

  const ribbonTitle = snapshot?.rankPromoted
    ? `晋升·${snapshot.rankInfo.title}`
    : '封箱发车！';
  drawGameModalFrame(ctx, w, h, cardX, cardY, cardW, cardH, ribbonTitle, buttons);

  let cursorY = cardY + 30;

  if (snapshot && hasBanner) {
    const pillW = Math.min(cardW - 28, 280);
    const pillX = cardX + (cardW - pillW) * 0.5;
    const pillY = cursorY;
    ctx.fillStyle = '#E6F7EA';
    ctx.strokeStyle = '#2F8F46';
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, pillX, pillY, pillW, 26, 13);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1B5E20';
    ctx.font = wxFont(900, 11.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (snapshot.newlyUnlockedSkin) {
      const skin = snapshot.newlyUnlockedSkin;
      ctx.fillText(`解锁新箱：${skin.name} · 点此换用`, w * 0.5, pillY + 13.5);
      buttons.push({
        x: pillX,
        y: pillY,
        w: pillW,
        h: 26,
        action: () => onEquipSkin(skin.id),
      });
    } else if (snapshot.newlyUnlockedCat) {
      const cat = snapshot.newlyUnlockedCat;
      ctx.fillText(`解锁猫猫印章：${cat.name} · 点此换上`, w * 0.5, pillY + 13.5);
      buttons.push({
        x: pillX,
        y: pillY,
        w: pillW,
        h: 26,
        action: () => onEquipStampCat(cat.id),
      });
    } else if (snapshot.challengeReward) {
      ctx.fillText(`破关赏金：小鱼干 +${snapshot.challengeReward.fishTreats}`, w * 0.5, pillY + 13.5);
    } else if (snapshot.claimedMilestoneChest) {
      ctx.fillText(
        `开启 ${snapshot.claimedMilestoneChest.levelMilestone} 关礼盒：鱼干 +${snapshot.claimedMilestoneChest.fishTreats}`,
        w * 0.5,
        pillY + 13.5
      );
    }
    cursorY += 32;
  }

  // 无框直接悬浮 3:4 热敏快递面单（仅保留轻投影）
  if (receiptCanvas) {
    const px = cardX + (cardW - previewW) * 0.5;
    const py = cursorY + 2;
    ctx.save();
    ctx.fillStyle = 'rgba(48, 28, 12, 0.16)';
    roundRectPath(ctx, px + 2, py + 5, previewW, previewH, 10);
    ctx.fill();
    ctx.drawImage(
      receiptCanvas as unknown as CanvasImageSource,
      px,
      py,
      previewW,
      previewH
    );
    ctx.restore();
    cursorY = py + previewH + 10;
  } else if (snapshot) {
    ctx.fillStyle = '#6E5C4D';
    ctx.font = wxFont(800, 13.5);
    ctx.textAlign = 'center';
    ctx.fillText(
      `共 ${snapshot.receipt.moveCount} 步通关 · 小鱼干 +${snapshot.fishTreatsEarned}`,
      w * 0.5,
      cursorY + 34
    );
    cursorY += 68;
  }

  // 每 5 关驿站礼盒进度条
  if (snapshot) {
    const barX = cardX + 16;
    const barW = cardW - 32;
    const barY = cursorY;
    const barH = 36;
    const chestStatus = snapshot.progressChestStatus;
    const justClaimed = snapshot.claimedMilestoneChest;
    ctx.fillStyle = justClaimed ? '#EAF7EC' : '#FFF7E6';
    ctx.strokeStyle = justClaimed ? '#5BB06A' : '#D4B07E';
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, barX, barY, barW, barH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = WX_INK;
    ctx.font = wxFont(900, 11);
    const leftText = justClaimed
      ? `累计 ${justClaimed.levelMilestone} 关礼盒已开`
      : chestStatus.nextChest
        ? `再通 ${Math.max(1, chestStatus.nextChest.levelMilestone - chestStatus.completedMainCount)} 关开 ${chestStatus.nextChest.levelMilestone} 关礼盒`
        : '全 60 关礼盒已集齐';
    ctx.fillText(leftText, barX + 10, barY + 13);

    ctx.textAlign = 'right';
    ctx.fillStyle = justClaimed ? '#1B5E20' : '#C65300';
    ctx.font = wxFont(900, 11);
    const rightText = justClaimed
      ? `小鱼干 +${justClaimed.fishTreats}`
      : chestStatus.nextChest
        ? `鱼干 ×${chestStatus.nextChest.fishTreats}`
        : '大满贯';
    ctx.fillText(rightText, barX + barW - 10, barY + 13);

    const pipGap = 5;
    const pipW = (barW - 20 - pipGap * 4) / 5;
    const filled = justClaimed
      ? 5
      : chestStatus.nextChest
        ? chestStatus.stepInCycle
        : 5;
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle =
        i < filled ? (justClaimed ? '#34A853' : '#FF9933') : '#E3D2B6';
      roundRectPath(ctx, barX + 10 + i * (pipW + pipGap), barY + 24, pipW, 6, 3);
      ctx.fill();
    }
  }

  // 底部 3 钮：存面单 / 晒战绩 / 宽大立体下一关
  const btnRowY = cardY + cardH - 56;
  const btnGap = 7;
  const innerW = cardW - 32;
  const sideW = Math.round((innerW - btnGap * 2) * 0.28);
  const nextW = innerW - btnGap * 2 - sideW * 2;
  const saveBtn: HitRect = { x: cardX + 16, y: btnRowY, w: sideW, h: 42, action: onSaveReceipt };
  const challengeBtn: HitRect = {
    x: saveBtn.x + saveBtn.w + btnGap,
    y: btnRowY,
    w: sideW,
    h: 42,
    action: onChallengeFriend,
  };
  const nextBtn: HitRect = {
    x: challengeBtn.x + challengeBtn.w + btnGap,
    y: btnRowY,
    w: nextW,
    h: 42,
    action: onNextLevel,
  };
  buttons.push(saveBtn, challengeBtn, nextBtn);

  const drawBtn = (r: HitRect, label: string, primary: boolean): void => {
    drawTactilePill(ctx, r.x, r.y, r.w, r.h, 15, primary ? 'primary' : 'cream', false);
    ctx.fillStyle = primary ? '#FFFFFF' : WX_INK_DEEP;
    ctx.font = wxFont(900, primary ? 14.5 : 12.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, r.x + r.w * 0.5, r.y + r.h * 0.5 + 0.5);
  };
  drawBtn(saveBtn, '存面单', false);
  drawBtn(challengeBtn, '晒战绩', false);
  drawBtn(nextBtn, snapshot?.nextButtonLabel ?? '下一关', true);
}

export interface WxDeadEndModalParams {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  session: GameSessionController;
  allChoices: readonly ExecutableReviveChoice[];
  hasRewardedAdUnit: boolean;
  adBusy: boolean;
  retryArmed: boolean;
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
    onSelectRevive,
    onShareHelp,
    onRetryTap,
  } = params;

  const st = session.getState();
  const dailyQuotaRemaining = session.getDailyReviveQuotaRemaining();
  const visibleChoices = filterWechatReviveChoices(
    allChoices,
    hasRewardedAdUnit,
    dailyQuotaRemaining
  );
  const hasStreakWarn = session.shouldWarnWinStreakBreak();
  const streak = session.getWinStreak();

  const modal = computeDeadEndModalLayout(
    metrics.windowWidth,
    metrics.windowHeight,
    metrics.topSafePx,
    visibleChoices.length,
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
  const revivesLeft = Math.max(0, st.maxRevives - st.revivesUsed);
  const subtitle =
    progressPct >= 50
      ? `已装箱 ${progressPct}% · 救场 ${revivesLeft}/${st.maxRevives}`
      : `救场 ${revivesLeft}/${st.maxRevives}`;

  ctx.fillStyle = WX_INK_DEEP;
  ctx.font = wxFont(900, 19.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('猫垫挤爆啦！', modal.card.x + modal.card.w * 0.5, modal.titleY + 4);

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
      `保住 ${streak} 连胜纪录！`,
      sr.x + sr.w * 0.5 + 6,
      sr.y + sr.h * 0.5 + 0.5
    );
  }

  if (visibleChoices.length > 0) {
    visibleChoices.forEach((choice, idx) => {
      const rect = modal.choiceRects[idx];
      if (!rect) return;
      const vm = formatWechatReviveChoice(choice, hasRewardedAdUnit, dailyQuotaRemaining);
      const placement: AdPlacement =
        choice.type === 'magnet' ? 'revive_magnet' : 'revive_return_two';
      const isPrimary = idx === 0;
      const isLockedByAd = adBusy && !vm.isFree;

      buttons.push({
        x: rect.x,
        y: rect.y,
        w: rect.w,
        h: rect.h,
        action: () =>
          onSelectRevive(placement, Boolean(choice.isFreeOnce), vm.usesDailyQuotaFallback),
      });

      drawTactilePill(
        ctx,
        rect.x,
        rect.y,
        rect.w,
        rect.h,
        16,
        isPrimary ? 'primary' : 'cream',
        isLockedByAd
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

      const badgeText = isLockedByAd ? '加载中' : vm.badgeText;
      const badgeW = Math.max(48, badgeText.length * 10 + 14);
      const badgeH = 24;
      const badgeX = rect.x + rect.w - badgeW - 10;
      const badgeY = rect.y + (rect.h - badgeH) * 0.5;

      ctx.fillStyle = vm.isFree ? '#2F9E53' : WX_INK;
      roundRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 12);
      ctx.fill();

      ctx.fillStyle = vm.isFree ? '#FFFFFF' : '#FFE8A3';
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
      ctx.fillText(vm.title, rect.x + 14, rect.y + 20);
      ctx.fillStyle = isPrimary ? 'rgba(255, 248, 238, 0.92)' : '#7C5C43';
      ctx.font = wxFont(700, 10.5);
      ctx.fillText(vm.subtitle, rect.x + 14, rect.y + 38);
      ctx.restore();
    });
  } else if (modal.emptyHintY !== null) {
    ctx.fillStyle = '#7C5C43';
    ctx.font = wxFont(800, 12.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fallbackNote =
      st.revivesUsed >= st.maxRevives
        ? '本关救场次数已用完，换个顺序再试吧'
        : !hasRewardedAdUnit && dailyQuotaRemaining <= 0
          ? '今日限免额度已用完，重开本关再试吧'
          : '当前盘面暂无可兑现救场方案';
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
    '喊好友破局',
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
    retryArmed ? `确认断掉 ${streak} 连胜` : '重玩本关',
    modal.retryBtn.x + modal.retryBtn.w * 0.5,
    modal.retryBtn.y + modal.retryBtn.h * 0.5 + 0.5
  );
}
