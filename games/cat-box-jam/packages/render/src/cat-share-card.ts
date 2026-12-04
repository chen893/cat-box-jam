import {
  LOUNGE_CATS,
  getLoungeCatSpec,
  type LoungeCatId,
} from '@cat-box-jam/core';
import { roundRectPath } from './cat-art.ts';
import { drawLoungeCatAvatar } from './cat-lounge-renderer.ts';

export const CAT_CARD_WIDTH = 720;
export const CAT_CARD_HEIGHT = 960;

export interface CatPolaroidCardInput {
  catId: LoungeCatId;
  catImage?: CanvasImageSource | null;
  bgImage?: CanvasImageSource | null;
  /**
   * 预留静态微信小程序太阳码图片位（例如放入 media/wx_miniprogram_code.png 后自动注入）。
   * 未注入时自动绘制精致圆章，绝不出现空白破图框。
   */
  miniProgramCodeImage?: CanvasImageSource | null;
  stationRankTitle: string;
  completedMainCount: number;
  dateText: string;
  platform: 'web' | 'xhs' | 'wechat-game';
}

function getSourceDim(
  img: CanvasImageSource | null | undefined
): { w: number; h: number } | null {
  if (!img || typeof img !== 'object') return null;
  const anyImg = img as {
    naturalWidth?: number;
    naturalHeight?: number;
    width?: number;
    height?: number;
    complete?: boolean;
  };
  if (anyImg.complete === false) return null;
  const w = Number(anyImg.naturalWidth || anyImg.width || 0);
  const h = Number(anyImg.naturalHeight || anyImg.height || 0);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return null;
  }
  return { w, h };
}

function drawSoftHeart(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  fill: string,
  alpha = 0.85
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.42);
  ctx.bezierCurveTo(-size * 0.95, -size * 0.18, -size * 0.6, -size * 0.92, 0, -size * 0.36);
  ctx.bezierCurveTo(size * 0.6, -size * 0.92, size * 0.95, -size * 0.18, 0, size * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawProceduralLinenPhotoBg(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const grad = ctx.createLinearGradient(x, y, x + w * 0.6, y + h);
  grad.addColorStop(0, '#F5E4C6');
  grad.addColorStop(0.5, '#E9D3AF');
  grad.addColorStop(1, '#DEC39B');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // 细密亚麻经纬纹理
  ctx.strokeStyle = 'rgba(138, 102, 66, 0.08)';
  ctx.lineWidth = 1;
  for (let gx = x; gx < x + w; gx += 8) {
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
    ctx.stroke();
  }
  for (let gy = y; gy < y + h; gy += 8) {
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
    ctx.stroke();
  }

  // 午后暖阳斜射光斑
  const sun = ctx.createRadialGradient(x + 90, y + 60, 20, x + 160, y + 140, 340);
  sun.addColorStop(0, 'rgba(255, 250, 232, 0.52)');
  sun.addColorStop(1, 'rgba(255, 250, 232, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(x, y, w, h);
}

function drawSunCodeSlot(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  catId: LoungeCatId,
  platform: 'web' | 'xhs' | 'wechat-game',
  mpCodeImg?: CanvasImageSource | null
): void {
  ctx.save();

  const codeDim = platform !== 'xhs' ? getSourceDim(mpCodeImg) : null;
  if (codeDim && mpCodeImg) {
    // 方形纯白静区托底（同时兼容太阳码与方形二维码，绝不裁切四角定位点）
    const boxSize = 116;
    const pad = 6;
    const bx = Math.round(cx - boxSize * 0.5);
    const by = Math.round(cy - boxSize * 0.5);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#D5BC99';
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, bx, by, boxSize, boxSize, 12);
    ctx.fill();
    ctx.stroke();
    ctx.drawImage(
      mpCodeImg,
      bx + pad,
      by + pad,
      boxSize - pad * 2,
      boxSize - pad * 2
    );
    ctx.restore();
    return;
  }

  // 未配置真实太阳码时画简洁猫头像印记（不画误导扫码的假码）
  const outerR = 50;
  ctx.fillStyle = '#FFFDF9';
  ctx.strokeStyle = '#D5BC99';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  drawLoungeCatAvatar(ctx, catId, cx, cy - 2, 34);

  ctx.restore();
}

export function drawCatPolaroidCard(
  ctx: CanvasRenderingContext2D,
  input: CatPolaroidCardInput
): void {
  const spec = getLoungeCatSpec(input.catId);
  const catIdx = Math.max(
    0,
    LOUNGE_CATS.findIndex((c) => c.id === input.catId)
  );
  const serialNo = `NO.${String(catIdx + 1).padStart(2, '0')}`;
  const rarityLabel =
    input.catId === 'peach_mochi'
      ? '签到限定'
      : input.catId === 'lucky_koi'
        ? '好运锦鲤'
        : input.catId === 'snow_oddeye'
          ? '鸳鸯眼'
          : '常驻猫咪';

  ctx.save();

  // 1. 暖米桌面柔和渐变衬底
  const deskGrad = ctx.createLinearGradient(0, 0, 0, CAT_CARD_HEIGHT);
  deskGrad.addColorStop(0, '#F6EFE2');
  deskGrad.addColorStop(1, '#E7D8C0');
  ctx.fillStyle = deskGrad;
  ctx.fillRect(0, 0, CAT_CARD_WIDTH, CAT_CARD_HEIGHT);

  // 细微纸张颗粒感
  ctx.fillStyle = 'rgba(126, 94, 62, 0.05)';
  for (let i = 0; i < 90; i++) {
    const px = ((i * 173) % (CAT_CARD_WIDTH - 24)) + 12;
    const py = ((i * 251) % (CAT_CARD_HEIGHT - 24)) + 12;
    ctx.fillRect(px, py, 2, 2);
  }

  // 2. 拍立得主体白卡 + 柔和立体投影
  const cardX = 48;
  const cardY = 48;
  const cardW = CAT_CARD_WIDTH - 96; // 624
  const cardH = CAT_CARD_HEIGHT - 88; // 872

  ctx.fillStyle = 'rgba(74, 48, 26, 0.12)';
  roundRectPath(ctx, cardX + 4, cardY + 10, cardW, cardH, 26);
  ctx.fill();

  ctx.fillStyle = '#FFFDF9';
  ctx.strokeStyle = '#CEB89B';
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, cardX, cardY, cardW, cardH, 26);
  ctx.fill();
  ctx.stroke();

  // 顶部和纸胶带装饰条
  ctx.save();
  ctx.translate(CAT_CARD_WIDTH * 0.5, cardY + 2);
  ctx.rotate(-0.018);
  ctx.fillStyle = 'rgba(244, 198, 132, 0.88)';
  ctx.strokeStyle = 'rgba(201, 142, 68, 0.45)';
  ctx.lineWidth = 1.2;
  roundRectPath(ctx, -118, -18, 236, 36, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#5C3A21';
  ctx.font = '900 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('猫猫拍立得', 0, 0);
  ctx.restore();

  // 3. 拍立得方形暖阳取景窗
  const photoX = cardX + 32;
  const photoY = cardY + 34;
  const photoW = cardW - 64;
  const photoH = 524;

  ctx.save();
  roundRectPath(ctx, photoX, photoY, photoW, photoH, 18);
  ctx.clip();

  const bgDim = getSourceDim(input.bgImage);
  if (bgDim && input.bgImage) {
    const scale = Math.max(photoW / bgDim.w, photoH / bgDim.h);
    const dw = bgDim.w * scale;
    const dh = bgDim.h * scale;
    ctx.drawImage(
      input.bgImage,
      photoX + (photoW - dw) * 0.5,
      photoY + (photoH - dh) * 0.5,
      dw,
      dh
    );
  } else {
    drawProceduralLinenPhotoBg(ctx, photoX, photoY, photoW, photoH);
  }

  ctx.fillStyle = 'rgba(72, 46, 22, 0.16)';
  ctx.beginPath();
  ctx.ellipse(photoX + photoW * 0.5, photoY + 332, 158, 60, 0, 0, Math.PI * 2);
  ctx.fill();

  const catDim = getSourceDim(input.catImage);
  if (catDim && input.catImage) {
    const catDrawSize = 384;
    ctx.drawImage(
      input.catImage,
      photoX + (photoW - catDrawSize) * 0.5,
      photoY + 84,
      catDrawSize,
      catDrawSize
    );
  } else {
    drawLoungeCatAvatar(ctx, input.catId, photoX + photoW * 0.5, photoY + 296, 120);
  }

  drawSoftHeart(ctx, photoX + 152, photoY + 186, 13, '#F47C98', 0.78);
  drawSoftHeart(ctx, photoX + 428, photoY + 174, 15, '#F26B8A', 0.82);
  drawSoftHeart(ctx, photoX + 464, photoY + 214, 10, '#F79BB0', 0.72);

  ctx.fillStyle = 'rgba(43, 33, 27, 0.74)';
  roundRectPath(ctx, photoX + 16, photoY + 16, 154, 34, 17);
  ctx.fill();
  ctx.fillStyle = '#FFF8EC';
  ctx.font = '800 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${serialNo} · ${rarityLabel}`, photoX + 93, photoY + 33);

  ctx.restore();

  ctx.strokeStyle = 'rgba(138, 102, 66, 0.28)';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, photoX, photoY, photoW, photoH, 18);
  ctx.stroke();

  const metaTopY = photoY + photoH + 34;
  ctx.fillStyle = '#2B211B';
  ctx.font = '900 36px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(spec.name, photoX + 4, metaTopY + 28);

  const nameWidth = ctx.measureText(spec.name).width;
  const swatches = [
    spec.swatchPrimaryHex,
    spec.swatchSecondaryHex,
    ...(spec.swatchTertiaryHex ? [spec.swatchTertiaryHex] : []),
  ];
  for (let i = 0; i < swatches.length; i++) {
    const sx = photoX + 18 + nameWidth + i * 20;
    const sy = metaTopY + 15;
    ctx.fillStyle = swatches[i]!;
    ctx.strokeStyle = '#5C4430';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(sx, sy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(photoX + photoW - 68, metaTopY + 18);
  ctx.rotate(-0.08);
  ctx.strokeStyle = '#C93B2B';
  ctx.lineWidth = 2.2;
  roundRectPath(ctx, -58, -22, 116, 44, 8);
  ctx.stroke();
  ctx.fillStyle = '#C93B2B';
  ctx.font = '900 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('撸猫留念', 0, -5);
  ctx.font = '700 10px sans-serif';
  ctx.fillText('猫猫钻纸箱', 0, 11);
  ctx.restore();

  const barY = metaTopY + 52;
  const barH = 46;
  ctx.fillStyle = '#F7EFE1';
  ctx.strokeStyle = '#E2D2BA';
  ctx.lineWidth = 1.2;
  roundRectPath(ctx, photoX, barY, photoW, barH, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#5A4330';
  ctx.font = '700 16px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    `${input.stationRankTitle} · 已通 ${input.completedMainCount} 关`,
    photoX + 16,
    barY + barH * 0.5
  );
  ctx.fillStyle = '#8C735B';
  ctx.font = '600 14px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(input.dateText, photoX + photoW - 16, barY + barH * 0.5);

  const dashY = barY + barH + 24;
  ctx.save();
  ctx.strokeStyle = '#D6C3A8';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.moveTo(photoX + 4, dashY);
  ctx.lineTo(photoX + photoW - 4, dashY);
  ctx.stroke();
  ctx.restore();

  const footerCenterY = dashY + 78;
  const hasRealMpCode =
    input.platform !== 'xhs' && getSourceDim(input.miniProgramCodeImage) !== null;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (input.platform === 'xhs') {
    ctx.fillStyle = '#2B211B';
    ctx.font = '900 22px sans-serif';
    ctx.fillText(`小红书搜「猫猫钻纸箱」撸${spec.name}`, photoX + 4, dashY + 62);
    ctx.fillStyle = '#6E5844';
    ctx.font = '600 16px sans-serif';
    ctx.fillText(`单手把小猫装进纸箱 · 共 ${LOUNGE_CATS.length} 只猫咪可收集`, photoX + 4, dashY + 98);
  } else {
    ctx.fillStyle = '#2B211B';
    ctx.font = '900 22px sans-serif';
    ctx.fillText('微信搜「猫猫钻纸箱」开始游戏', photoX + 4, dashY + 62);
    ctx.fillStyle = '#6E5844';
    ctx.font = '600 16px sans-serif';
    ctx.fillText(
      hasRealMpCode
        ? '长按识别右侧小程序码，打开游戏'
        : `单手把小猫装进纸箱 · 共 ${LOUNGE_CATS.length} 只猫咪可收集`,
      photoX + 4,
      dashY + 98
    );
  }

  // 右侧小程序太阳码贴图位（或精致圆章）
  drawSunCodeSlot(
    ctx,
    photoX + photoW - 56,
    footerCenterY,
    input.catId,
    input.platform,
    input.miniProgramCodeImage
  );

  ctx.restore();
}
