import {
  CONTAINER_SKINS,
  isContainerUnlocked,
  type AdPlacement,
  type ContainerSkinId,
  type LoungeCatId,
} from '@cat-box-jam/core';
import {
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
import { drawFlameIcon, drawModalCardFrame, type HitRect } from './wx-ui-types.ts';

export interface WxContainerModalParams {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  session: GameSessionController;
  onSelectSkin: (skinId: ContainerSkinId, skinName: string) => void;
  onClose: () => void;
}

export function renderWxContainerModal(
  params: WxContainerModalParams,
  buttons: HitRect[]
): void {
  const { ctx, metrics, session, onSelectSkin, onClose } = params;
  const w = metrics.windowWidth;
  const h = metrics.windowHeight;
  const cardW = Math.min(338, w - 24);
  const availH = h - metrics.topSafePx - Math.max(16, metrics.bottomSafePx + 8) - 16;
  const rowGap = 6;
  const rowH = Math.min(48, Math.max(38, Math.floor((availH - 102) / CONTAINER_SKINS.length - rowGap)));
  const cardH = 98 + CONTAINER_SKINS.length * (rowH + rowGap);
  const cardX = (w - cardW) * 0.5;
  const cardY = Math.max(metrics.topSafePx + 6, (h - cardH) * 0.5);

  drawModalCardFrame(ctx, w, h, cardX, cardY, cardW, cardH);

  ctx.fillStyle = '#2B211B';
  ctx.font = '900 17px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('万物长猫 · 7 款容器', cardX + cardW * 0.5, cardY + 26);

  const completedCount = session.getCompletedMainCount();
  const bonusSkins = session.getShareGiftStatus().bonusUnlockedSkins;
  const selectedId = session.getSelectedContainer();

  CONTAINER_SKINS.forEach((skin, idx) => {
    const unlocked = isContainerUnlocked(skin.id, completedCount, bonusSkins);
    const isSelected = skin.id === selectedId;
    const rx = cardX + 14;
    const ry = cardY + 46 + idx * (rowH + rowGap);
    const rw = cardW - 28;

    ctx.fillStyle = isSelected ? '#FDECD6' : unlocked ? '#F5ECDC' : '#EFE9DE';
    ctx.strokeStyle = isSelected ? '#E06D1B' : '#D4C2A8';
    ctx.lineWidth = isSelected ? 1.8 : 1;
    roundRectPath(ctx, rx, ry, rw, rowH, 11);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = unlocked ? '#2B211B' : '#968778';
    ctx.font = '800 13px sans-serif';
    ctx.fillText(skin.name, rx + 12, ry + rowH * 0.36);

    ctx.fillStyle = unlocked ? '#7A6552' : '#A69889';
    ctx.font = '500 10.5px sans-serif';
    ctx.fillText(
      skin.tagline.length > 15 ? `${skin.tagline.slice(0, 15)}…` : skin.tagline,
      rx + 12,
      ry + rowH * 0.72
    );

    ctx.textAlign = 'right';
    if (isSelected) {
      ctx.fillStyle = '#E06D1B';
      ctx.font = '800 11.5px sans-serif';
      ctx.fillText('使用中', rx + rw - 12, ry + rowH * 0.5);
    } else if (unlocked) {
      ctx.fillStyle = '#2E7D32';
      ctx.font = '800 11.5px sans-serif';
      ctx.fillText('点击换用', rx + rw - 12, ry + rowH * 0.5);
      buttons.push({
        x: rx,
        y: ry,
        w: rw,
        h: rowH,
        action: () => onSelectSkin(skin.id, skin.name),
      });
    } else {
      ctx.fillStyle = '#9C8D7E';
      ctx.font = '700 10.5px sans-serif';
      const lockText =
        skin.exclusiveSource === 'checkin_day3'
          ? '签到第 3 天'
          : skin.exclusiveSource === 'share_gift_tier2'
            ? '邀 2 友礼盒'
            : `通关 ${skin.unlockCompletedLevels} 关`;
      ctx.fillText(lockText, rx + rw - 12, ry + rowH * 0.5);
    }
  });

  const closeBtn: HitRect = {
    x: cardX + 24,
    y: cardY + cardH - 44,
    w: cardW - 48,
    h: 34,
    action: onClose,
  };
  buttons.push(closeBtn);
  ctx.fillStyle = '#EFE4D1';
  roundRectPath(ctx, closeBtn.x, closeBtn.y, closeBtn.w, closeBtn.h, 10);
  ctx.fill();
  ctx.fillStyle = '#2B211B';
  ctx.font = '800 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('关闭', closeBtn.x + closeBtn.w * 0.5, closeBtn.y + closeBtn.h * 0.5);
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
  const cardW = Math.min(336, w - 24);
  const hasBanner = Boolean(
    snapshot?.newlyUnlockedSkin ||
      snapshot?.newlyUnlockedCat ||
      snapshot?.claimedMilestoneChest ||
      snapshot?.challengeReward
  );
  const bannerH = hasBanner ? 28 : 0;
  const chestBarH = 40;
  const topBudget = 52 + bannerH;
  const bottomBudget = chestBarH + 62;
  const maxCardH = h - metrics.topSafePx - Math.max(14, metrics.bottomSafePx + 6) - 10;
  const previewMaxH = Math.min(266, Math.max(148, maxCardH - topBudget - bottomBudget));
  const previewW = Math.min(
    cardW - 44,
    Math.round((previewMaxH * RECEIPT_WIDTH) / RECEIPT_HEIGHT)
  );
  const previewH = Math.round((previewW * RECEIPT_HEIGHT) / RECEIPT_WIDTH);
  const cardH = receiptCanvas
    ? topBudget + previewH + bottomBudget
    : 224 + bannerH;
  const cardX = (w - cardW) * 0.5;
  const cardY = Math.max(metrics.topSafePx + 6, (h - cardH) * 0.5);

  drawModalCardFrame(ctx, w, h, cardX, cardY, cardW, cardH);

  let cursorY = cardY + 22;
  ctx.fillStyle = '#2B211B';
  ctx.font = '900 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const titleText = snapshot?.rankPromoted
    ? `封箱发车 · 晋升${snapshot.rankInfo.title}`
    : '封箱发车';
  ctx.fillText(titleText, cardX + cardW * 0.5, cursorY);
  cursorY += 20;

  if (snapshot && hasBanner) {
    const pillW = Math.min(cardW - 28, 264);
    const pillX = cardX + (cardW - pillW) * 0.5;
    const pillY = cursorY - 2;
    ctx.fillStyle = '#E6F5EA';
    ctx.strokeStyle = '#2E9E5B';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, pillX, pillY, pillW, 24, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1D6B3B';
    ctx.font = '800 11px sans-serif';
    if (snapshot.newlyUnlockedSkin) {
      const skin = snapshot.newlyUnlockedSkin;
      ctx.fillText(`解锁新箱：${skin.name} · 点此立即换用`, cardX + cardW * 0.5, pillY + 12);
      buttons.push({
        x: pillX,
        y: pillY,
        w: pillW,
        h: 24,
        action: () => onEquipSkin(skin.id),
      });
    } else if (snapshot.newlyUnlockedCat) {
      const cat = snapshot.newlyUnlockedCat;
      ctx.fillText(`解锁猫猫印章：${cat.name} · 点此换上`, cardX + cardW * 0.5, pillY + 12);
      buttons.push({
        x: pillX,
        y: pillY,
        w: pillW,
        h: 24,
        action: () => onEquipStampCat(cat.id),
      });
    } else if (snapshot.challengeReward) {
      ctx.fillText(
        `挑战破关赏金：小鱼干 +${snapshot.challengeReward.fishTreats}`,
        cardX + cardW * 0.5,
        pillY + 12
      );
    } else if (snapshot.claimedMilestoneChest) {
      ctx.fillText(
        `Lv.${snapshot.claimedMilestoneChest.levelMilestone} 礼盒已拆开：小鱼干 +${snapshot.claimedMilestoneChest.fishTreats}`,
        cardX + cardW * 0.5,
        pillY + 12
      );
    }
    cursorY += 28;
  }

  // 3:4 热敏快递面单预览
  if (receiptCanvas) {
    const px = cardX + (cardW - previewW) * 0.5;
    const py = cursorY + 4;
    ctx.drawImage(
      receiptCanvas as unknown as CanvasImageSource,
      px,
      py,
      previewW,
      previewH
    );
    cursorY = py + previewH + 8;
  } else if (snapshot) {
    ctx.fillStyle = '#6E5C4D';
    ctx.font = '700 13px sans-serif';
    ctx.fillText(
      `共 ${snapshot.receipt.moveCount} 步通关 · 小鱼干 +${snapshot.fishTreatsEarned}`,
      cardX + cardW * 0.5,
      cursorY + 34
    );
    cursorY += 68;
  }

  // 每 5 关驿站礼盒进度条
  if (snapshot) {
    const barX = cardX + 16;
    const barW = cardW - 32;
    const barY = cursorY;
    const barH = 32;
    const chestStatus = snapshot.progressChestStatus;
    const justClaimed = snapshot.claimedMilestoneChest;
    ctx.fillStyle = justClaimed ? '#EAF7EC' : '#F8EFE0';
    ctx.strokeStyle = justClaimed ? '#79BE7E' : '#DAC39D';
    ctx.lineWidth = 1.1;
    roundRectPath(ctx, barX, barY, barW, barH, 9);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#5E442C';
    ctx.font = '800 10.5px sans-serif';
    const leftText = justClaimed
      ? `Lv.${justClaimed.levelMilestone} 驿站礼盒已开`
      : chestStatus.nextChest
        ? `再通 ${Math.max(1, chestStatus.nextChest.levelMilestone - chestStatus.completedMainCount)} 关开 Lv.${chestStatus.nextChest.levelMilestone} 礼盒`
        : '全 60 关礼盒已集齐';
    ctx.fillText(leftText, barX + 9, barY + 11);

    ctx.textAlign = 'right';
    ctx.fillStyle = justClaimed ? '#1B5E20' : '#B54C09';
    ctx.font = '900 10.5px sans-serif';
    const rightText = justClaimed
      ? `小鱼干 +${justClaimed.fishTreats}`
      : chestStatus.nextChest
        ? `鱼干×${chestStatus.nextChest.fishTreats}`
        : '大满贯';
    ctx.fillText(rightText, barX + barW - 9, barY + 11);

    // 5 段进度条
    const pipGap = 4;
    const pipW = (barW - 18 - pipGap * 4) / 5;
    const filled = justClaimed
      ? 5
      : chestStatus.nextChest
        ? chestStatus.stepInCycle
        : 5;
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle =
        i < filled ? (justClaimed ? '#43A047' : '#E8842A') : '#DFD0B8';
      roundRectPath(ctx, barX + 9 + i * (pipW + pipGap), barY + 21, pipW, 5, 2.5);
      ctx.fill();
    }
  }

  // 底部 3 钮：保存面单 / 挑衅好友 / 下一关
  const btnRowY = cardY + cardH - 50;
  const btnGap = 6;
  const innerW = cardW - 32;
  const sideW = Math.round((innerW - btnGap * 2) * 0.31);
  const nextW = innerW - btnGap * 2 - sideW * 2;
  const saveBtn: HitRect = {
    x: cardX + 16,
    y: btnRowY,
    w: sideW,
    h: 40,
    action: onSaveReceipt,
  };
  const challengeBtn: HitRect = {
    x: saveBtn.x + saveBtn.w + btnGap,
    y: btnRowY,
    w: sideW,
    h: 40,
    action: onChallengeFriend,
  };
  const nextBtn: HitRect = {
    x: challengeBtn.x + challengeBtn.w + btnGap,
    y: btnRowY,
    w: nextW,
    h: 40,
    action: onNextLevel,
  };
  buttons.push(saveBtn, challengeBtn, nextBtn);

  const drawBtn = (r: HitRect, label: string, primary: boolean): void => {
    ctx.fillStyle = primary ? '#E06D1B' : '#EFE4D1';
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 11);
    ctx.fill();
    ctx.fillStyle = primary ? '#FFFFFF' : '#2B211B';
    ctx.font = '800 12.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, r.x + r.w * 0.5, r.y + r.h * 0.5);
  };
  drawBtn(saveBtn, '保存面单', false);
  drawBtn(challengeBtn, '挑衅好友', false);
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

  drawModalCardFrame(
    ctx,
    metrics.windowWidth,
    metrics.windowHeight,
    modal.card.x,
    modal.card.y,
    modal.card.w,
    modal.card.h
  );

  const progressPct = Math.round(
    (st.packedCatsCount / Math.max(1, st.totalCatsCount)) * 100
  );
  const revivesLeft = Math.max(0, st.maxRevives - st.revivesUsed);
  const subtitle = `已装箱 ${progressPct}% · 救场 ${revivesLeft}/${st.maxRevives}`;

  ctx.fillStyle = '#2B211B';
  ctx.font = '900 19px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('猫垫已满', modal.card.x + modal.card.w * 0.5, modal.titleY);

  ctx.fillStyle = '#7A6552';
  ctx.font = '600 12px sans-serif';
  ctx.fillText(subtitle, modal.card.x + modal.card.w * 0.5, modal.subtitleY);

  if (modal.streakWarningRect) {
    const sr = modal.streakWarningRect;
    ctx.fillStyle = '#FFE8E0';
    ctx.strokeStyle = '#E06346';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, sr.x, sr.y, sr.w, sr.h, 9);
    ctx.fill();
    ctx.stroke();
    drawFlameIcon(ctx, sr.x + 16, sr.y + sr.h * 0.5, 0.9);
    ctx.fillStyle = '#A62614';
    ctx.font = '800 11.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      `即将痛失 ${streak} 连胜！立即救场保住纪录`,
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

      if (isPrimary) {
        ctx.fillStyle = isLockedByAd ? '#C98A5B' : '#E06D1B';
        roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 13);
        ctx.fill();
      } else {
        ctx.fillStyle = isLockedByAd ? '#F0E7D8' : '#FBF0DC';
        ctx.strokeStyle = isLockedByAd ? '#C8B59B' : '#E06D1B';
        ctx.lineWidth = 1.5;
        roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 13);
        ctx.fill();
        ctx.stroke();
      }

      const badgeText = isLockedByAd ? '加载中' : vm.badgeText;
      const badgeW = Math.max(44, badgeText.length * 10 + 12);
      const badgeH = 22;
      const badgeX = rect.x + rect.w - badgeW - 10;
      const badgeY = rect.y + (rect.h - badgeH) * 0.5;

      ctx.fillStyle = vm.isFree
        ? isPrimary
          ? '#FFF2C6'
          : '#E6F5EA'
        : isPrimary
          ? 'rgba(255, 255, 255, 0.22)'
          : '#FDE4C8';
      roundRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 11);
      ctx.fill();

      ctx.fillStyle = vm.isFree
        ? isPrimary
          ? '#8A4800'
          : '#1D6B3B'
        : isPrimary
          ? '#FFFFFF'
          : '#B84D05';
      ctx.font = '800 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, badgeX + badgeW * 0.5, badgeY + badgeH * 0.5);

      const textClipW = Math.max(80, badgeX - (rect.x + 12) - 6);
      ctx.save();
      ctx.beginPath();
      ctx.rect(rect.x + 10, rect.y, textClipW + 2, rect.h);
      ctx.clip();
      ctx.textAlign = 'left';
      ctx.fillStyle = isPrimary ? '#FFFFFF' : '#2B211B';
      ctx.font = '800 13px sans-serif';
      ctx.fillText(vm.title, rect.x + 12, rect.y + 18);
      ctx.fillStyle = isPrimary ? 'rgba(255, 248, 238, 0.9)' : '#7A6552';
      ctx.font = '500 10.5px sans-serif';
      ctx.fillText(vm.subtitle, rect.x + 12, rect.y + 36);
      ctx.restore();
    });
  } else if (modal.emptyHintY !== null) {
    ctx.fillStyle = '#6E5C4D';
    ctx.font = '700 12.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fallbackNote =
      st.revivesUsed >= st.maxRevives
        ? '本关救场次数已用完，换个顺序再试吧'
        : !hasRewardedAdUnit && dailyQuotaRemaining <= 0
          ? '今日限免救场额度已用完，重开本关再试吧'
          : '当前盘面暂无可兑现救场方案，请重开本关';
    ctx.fillText(fallbackNote, modal.card.x + modal.card.w * 0.5, modal.emptyHintY);
  }

  // 底部双按钮：喊好友破局 + 重玩本关（含断连胜二次确认态）
  buttons.push({ ...modal.helpBtn, action: onShareHelp });
  buttons.push({ ...modal.retryBtn, action: onRetryTap });

  ctx.fillStyle = '#F3E8D7';
  ctx.strokeStyle = '#CBB799';
  ctx.lineWidth = 1.2;
  roundRectPath(ctx, modal.helpBtn.x, modal.helpBtn.y, modal.helpBtn.w, modal.helpBtn.h, 11);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#4A3624';
  ctx.font = '800 12.5px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    '喊好友破局',
    modal.helpBtn.x + modal.helpBtn.w * 0.5,
    modal.helpBtn.y + modal.helpBtn.h * 0.5
  );

  ctx.fillStyle = retryArmed ? '#FFEBEE' : '#EFE4D1';
  ctx.strokeStyle = retryArmed ? '#D32F2F' : '#CBB799';
  ctx.lineWidth = retryArmed ? 1.6 : 1.2;
  roundRectPath(ctx, modal.retryBtn.x, modal.retryBtn.y, modal.retryBtn.w, modal.retryBtn.h, 11);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = retryArmed ? '#B71C1C' : '#2B211B';
  ctx.font = '800 12.5px sans-serif';
  ctx.fillText(
    retryArmed ? `确认断掉 ${streak} 连胜` : '重玩本关',
    modal.retryBtn.x + modal.retryBtn.w * 0.5,
    modal.retryBtn.y + modal.retryBtn.h * 0.5
  );
}
