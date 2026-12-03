import {
  getLoungeCatSpec,
  LOUNGE_CATS,
  type LoungeCatId,
  type LoungeCatSpec,
} from '@cat-box-jam/core';
import { drawLoungeCatAvatar, roundRectPath } from '@cat-box-jam/render';
import { GAME_COPY, type GameSessionController } from '@cat-box-jam/session';
import type { WxHostMetrics } from './wx-adapter.ts';
import type { WxCanvas } from './wx-types.ts';
import {
  drawCircleSurface,
  drawHeartIcon,
  drawIconBackChevron,
  drawIconCamera,
  drawIconFishTreat,
  drawIconLockGold,
  drawIconStampSeal,
  drawSpeakerIcon,
  drawTactilePill,
  WX_INK,
  wxFont,
  type HitRect,
} from './wx-ui-types.ts';

export interface WxPetRoomRenderParams {
  ctx: CanvasRenderingContext2D;
  metrics: WxHostMetrics;
  session: GameSessionController;
  petCanvas: WxCanvas;
  selectedLoungeCatId: LoungeCatId;
  guestPreviewCatId: LoungeCatId | null;
  petRailPage: number;
  onBack: () => void;
  onToggleMute: () => void;
  onSharePolaroid: (catId: LoungeCatId) => void;
  onAdoptAndPlay: () => void;
  onFeedTreat: (catId: LoungeCatId) => void;
  onSelectCat: (catId: LoungeCatId) => void;
  onTapLockedCat: (cat: LoungeCatSpec) => void;
  onChangePage: (page: number) => void;
}

export function renderWxPetRoom(
  params: WxPetRoomRenderParams,
  buttons: HitRect[]
): void {
  const {
    ctx,
    metrics,
    session,
    petCanvas,
    selectedLoungeCatId,
    guestPreviewCatId,
    petRailPage,
    onBack,
    onToggleMute,
    onSharePolaroid,
    onAdoptAndPlay,
    onFeedTreat,
    onSelectCat,
    onTapLockedCat,
    onChangePage,
  } = params;

  const w = metrics.windowWidth;
  const h = metrics.windowHeight;
  ctx.fillStyle = '#EFE6D5';
  ctx.fillRect(0, 0, w, h);

  ctx.drawImage(petCanvas as unknown as CanvasImageSource, 0, 0, w, h);

  const topY = metrics.topSafePx + 8;
  const isGuestPreview = guestPreviewCatId !== null;
  const currentCatId = guestPreviewCatId ?? selectedLoungeCatId;

  // 1. 顶栏：左 3D 圆形返回钮 + 右 3D 圆形音量钮
  const btnR = 19;
  const backCx = 14 + btnR;
  const topCy = topY + btnR;
  buttons.push({
    x: backCx - btnR,
    y: topCy - btnR,
    w: btnR * 2,
    h: btnR * 2,
    action: onBack,
  });
  drawCircleSurface(ctx, backCx, topCy, btnR, 'cream');
  drawIconBackChevron(ctx, backCx - 1, topCy, 17, WX_INK, false);

  const soundCx = w - 14 - btnR;
  buttons.push({
    x: soundCx - btnR,
    y: topCy - btnR,
    w: btnR * 2,
    h: btnR * 2,
    action: onToggleMute,
  });
  drawCircleSurface(ctx, soundCx, topCy, btnR, 'cream');
  drawSpeakerIcon(ctx, soundCx, topCy, session.isMuted(), 19);

  // 2. 无框深可可描边大猫名（雪球白猫也 100% 清晰）+ 柔雾纯爱心排 + 末尾迷你印章
  const activeCat = getLoungeCatSpec(currentCatId);
  const heartStatus = session.getCatHeartStatus(currentCatId);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = wxFont(900, 24);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5.2;
  ctx.strokeStyle = WX_INK;
  ctx.fillStyle = WX_INK;
  ctx.strokeText(activeCat.name, w * 0.5, topCy + 3);
  ctx.fillText(activeCat.name, w * 0.5, topCy + 3);
  ctx.strokeText(activeCat.name, w * 0.5, topCy);
  ctx.fillStyle = '#FFFDF7';
  ctx.fillText(activeCat.name, w * 0.5, topCy);

  if (!isGuestPreview) {
    const heartY = topCy + 34;
    const heartGap = 22;
    const heartsW = (heartStatus.required - 1) * heartGap + 18;
    const pillW = heartsW + 44;
    const pillH = 28;
    const pillX = (w - pillW) * 0.5;
    const pillY = heartY - pillH * 0.5;

    ctx.fillStyle = 'rgba(255, 250, 240, 0.72)';
    ctx.strokeStyle = 'rgba(74, 46, 27, 0.28)';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, pillX, pillY, pillW, pillH, 14);
    ctx.fill();
    ctx.stroke();

    const firstHeartX = pillX + 18;
    for (let i = 0; i < heartStatus.required; i++) {
      drawHeartIcon(ctx, firstHeartX + i * heartGap, heartY, 8, i < heartStatus.current);
    }

    const sepX = firstHeartX + (heartStatus.required - 1) * heartGap + 14;
    ctx.strokeStyle = 'rgba(74, 46, 27, 0.24)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(sepX, pillY + 5);
    ctx.lineTo(sepX, pillY + pillH - 5);
    ctx.stroke();
    ctx.setLineDash([]);

    drawIconStampSeal(ctx, sepX + 15, heartY, 19, heartStatus.maxed);
  }

  const affectionCaption = isGuestPreview
    ? '闯关领养后可顺毛攒心与喂小鱼干'
    : heartStatus.maxed
      ? '已满心 · 可盖专属印章与保存拍立得'
      : !heartStatus.strokeBondEarned
        ? `顺毛攒心 ${heartStatus.strokeCount}/${heartStatus.strokesRequired} · 喂小鱼干升满心解锁印章`
        : '顺毛逗猫解压 · 喂小鱼干升满心解锁印章';
  const captionY = isGuestPreview ? topCy + 30 : topCy + 62;
  ctx.font = wxFont(800, 10.5);
  const capW = Math.min(
    w - 28,
    Math.ceil(ctx.measureText(affectionCaption).width) + 20
  );
  const capH = 20;
  const capX = (w - capW) * 0.5;
  ctx.fillStyle = 'rgba(255, 250, 240, 0.78)';
  ctx.strokeStyle = 'rgba(74, 46, 27, 0.2)';
  ctx.lineWidth = 1.2;
  roundRectPath(ctx, capX, captionY - capH * 0.5, capW, capH, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#5A3921';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(affectionCaption, w * 0.5, captionY + 0.5);
  ctx.restore();

  // 3. 底部纤细磨砂猫栏 + 栏上方浮动拍立得与大金小鱼干圆钮
  const bottomSafe = Math.max(10, metrics.bottomSafePx + 6);
  const railH = 82;
  const railX = 12;
  const railW = w - 24;
  const railY = h - bottomSafe - railH;

  // 左浮动：拍立得大圆钮
  const camR = 26;
  const camCx = railX + camR + 2;
  const camCy = railY - camR - 10;
  buttons.push({
    x: camCx - camR,
    y: camCy - camR,
    w: camR * 2,
    h: camR * 2,
    action: () => onSharePolaroid(currentCatId),
  });
  drawCircleSurface(ctx, camCx, camCy, camR, 'cream');
  drawIconCamera(ctx, camCx, camCy - 5, 20, WX_INK);
  ctx.fillStyle = WX_INK;
  ctx.font = wxFont(900, 9.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(GAME_COPY.petPolaroidBtn, camCx, camCy + 12);

  // 右浮动：大金小鱼干投喂圆钮（或访客去领养主钮）
  if (isGuestPreview) {
    const adoptW = 124;
    const adoptH = 40;
    const adoptX = railX + railW - adoptW;
    const adoptY = railY - adoptH - 12;
    buttons.push({ x: adoptX, y: adoptY, w: adoptW, h: adoptH, action: onAdoptAndPlay });
    drawTactilePill(ctx, adoptX, adoptY, adoptW, adoptH, 20, 'primary', false);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = wxFont(900, 13);
    ctx.textAlign = 'center';
    ctx.fillText(GAME_COPY.petGoPlayUnlock, adoptX + adoptW * 0.5, adoptY + adoptH * 0.5 + 0.5);
  } else {
    const fishTreats = session.getFishTreats();
    const treatR = 30;
    const treatCx = railX + railW - treatR - 2;
    const treatCy = railY - treatR - 10;
    buttons.push({
      x: treatCx - treatR,
      y: treatCy - treatR,
      w: treatR * 2,
      h: treatR * 2,
      action: () => onFeedTreat(selectedLoungeCatId),
    });
    drawCircleSurface(
      ctx,
      treatCx,
      treatCy,
      treatR,
      !heartStatus.maxed && fishTreats > 0 ? 'gold' : 'cream'
    );
    ctx.save();
    if (heartStatus.maxed) ctx.globalAlpha = 0.55;
    drawIconFishTreat(ctx, treatCx, treatCy - 2, 28, WX_INK);
    ctx.restore();

    // 右下高对比胶囊（满心显示「满心」，未满心显示 ×N）
    const cntText = heartStatus.maxed ? '满心' : `×${fishTreats}`;
    ctx.font = wxFont(900, 11);
    const cntW = Math.max(28, ctx.measureText(cntText).width + 12);
    const cntH = 19;
    const cntX = treatCx + treatR - cntW + 4;
    const cntY = treatCy + treatR - cntH + 4;
    ctx.fillStyle = heartStatus.maxed ? '#2F9E53' : WX_INK;
    ctx.strokeStyle = '#FFFAF0';
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, cntX, cntY, cntW, cntH, 9.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = heartStatus.maxed ? '#FFFFFF' : '#FFE79E';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cntText, cntX + cntW * 0.5, cntY + cntH * 0.5 + 0.5);
  }

  // 底部纤细磨砂猫猫头像条（展示全部 15 只猫咪，未解锁带金锁，玩家可预览收集目标）
  ctx.save();
  ctx.fillStyle = 'rgba(255, 250, 240, 0.84)';
  ctx.strokeStyle = 'rgba(74, 46, 27, 0.24)';
  ctx.lineWidth = 1.8;
  roundRectPath(ctx, railX, railY, railW, railH, 22);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  const allCats = LOUNGE_CATS;
  const pageSize = 4;
  const pageCount = Math.max(1, Math.ceil(allCats.length / pageSize));
  const safePage = Math.max(0, Math.min(pageCount - 1, petRailPage));
  const pageSlice = allCats.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const avatarR = 22;
  const gap = 12;
  const rowY = railY + 33;
  const totalW =
    pageSlice.length * (avatarR * 2) + Math.max(0, pageSlice.length - 1) * gap;
  const startX = (w - totalW) * 0.5 + avatarR;

  if (pageCount > 1) {
    const prevCx = railX + 22;
    const nextCx = railX + railW - 22;
    buttons.push({
      x: prevCx - 16,
      y: rowY - 16,
      w: 32,
      h: 32,
      action: () => onChangePage((safePage - 1 + pageCount) % pageCount),
    });
    buttons.push({
      x: nextCx - 16,
      y: rowY - 16,
      w: 32,
      h: 32,
      action: () => onChangePage((safePage + 1) % pageCount),
    });
    drawCircleSurface(ctx, prevCx, rowY, 15, 'cream');
    drawIconBackChevron(ctx, prevCx - 1, rowY, 13, WX_INK, false);
    drawCircleSurface(ctx, nextCx, rowY, 15, 'cream');
    drawIconBackChevron(ctx, nextCx + 1, rowY, 13, WX_INK, true);
  }

  for (let i = 0; i < pageSlice.length; i++) {
    const cat = pageSlice[i]!;
    const cx = startX + i * (avatarR * 2 + gap);
    const unlocked = session.isLoungeCatUnlockedNow(cat.id);
    const isAct = cat.id === currentCatId;
    buttons.push({
      x: cx - avatarR - 4,
      y: rowY - avatarR - 4,
      w: avatarR * 2 + 8,
      h: avatarR * 2 + 24,
      action: () => {
        if (unlocked) {
          onSelectCat(cat.id);
        } else {
          onTapLockedCat(cat);
        }
      },
    });

    if (isAct) {
      ctx.strokeStyle = '#EA731D';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, rowY, avatarR + 4, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeStyle = unlocked ? '#8A6443' : '#BFA88E';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, rowY, avatarR + 1, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.save();
    if (!unlocked) ctx.globalAlpha = 0.45;
    drawLoungeCatAvatar(ctx, cat.id, cx, rowY, avatarR);
    ctx.restore();

    if (!unlocked) {
      drawIconLockGold(ctx, cx + avatarR - 5, rowY - avatarR + 5, 14, WX_INK);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = !unlocked ? '#9B8773' : isAct ? '#C65100' : WX_INK;
    ctx.font = wxFont(900, 10.5);
    ctx.fillText(cat.name, cx, rowY + avatarR + 14);
  }
}
