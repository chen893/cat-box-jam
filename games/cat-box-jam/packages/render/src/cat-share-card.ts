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
  stationCode: string;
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
  const outerR = 54;
  ctx.save();

  // 外层暖金底托圆盘
  ctx.fillStyle = '#FFFDF9';
  ctx.strokeStyle = '#D5BC99';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const codeDim = platform !== 'xhs' ? getSourceDim(mpCodeImg) : null;
  if (codeDim && mpCodeImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, outerR - 5, 0, Math.PI * 2);
    ctx.clip();
    const size = (outerR - 5) * 2;
    ctx.drawImage(mpCodeImg, cx - size * 0.5, cy - size * 0.5, size, size);
    ctx.restore();
    ctx.restore();
    return;
  }

  // 精致太阳码风格放射虚线圈 + 中央主子小头像（未配置静态太阳码或小红书合规态）
  const ringRadii = [44, 36];
  for (let ri = 0; ri < ringRadii.length; ri++) {
    const r = ringRadii[ri]!;
    ctx.save();
    ctx.strokeStyle = ri === 0 ? '#E06D1B' : '#C8A982';
    ctx.lineWidth = ri === 0 ? 2.2 : 1.6;
    ctx.setLineDash(ri === 0 ? [5, 4] : [3, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy - 3, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawLoungeCatAvatar(ctx, catId, cx, cy - 4, 21);

  // 底部小铭牌胶囊
  const pillW = 74;
  const pillH = 20;
  const pillX = cx - pillW * 0.5;
  const pillY = cy + 31;
  ctx.fillStyle = '#E06D1B';
  roundRectPath(ctx, pillX, pillY, pillW, pillH, 10);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(platform === 'xhs' ? '同名可搜' : '云吸同款', cx, pillY + pillH * 0.5);

  ctx.restore();
}

/**
 * 纯 Canvas 2D 绘制 3:4《云吸猫拍立得》分享海报（720×960，零 Emoji、三端共享）：
 * - 上方暖阳亚麻垫展示当前猫咪厚涂毛绒写真（离线自动回退矢量萌猫）+ 俏皮台词气泡；
 * - 中部手账白边展示猫咪图鉴编号、花色名、喵生格言与铲屎官职级进度；
 * - 底部内置微信静态太阳码贴图位（支持放入 wx_miniprogram_code.png 自动点亮）与互寄礼盒单号。
 */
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
    input.catId === 'lucky_koi'
      ? '限定瑞兽'
      : input.catId === 'snow_oddeye'
        ? '鸳鸯掌柜'
        : '驿站主子';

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
  ctx.fillText('喵急送 · 云吸猫拍立得', 0, 0);
  ctx.restore();

  // 3. 拍立得方形暖阳取景窗
  const photoX = cardX + 32; // 80
  const photoY = cardY + 34; // 82
  const photoW = cardW - 64; // 560
  const photoH = 492;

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

  // 猫咪底部温暖接触柔影
  ctx.fillStyle = 'rgba(72, 46, 22, 0.16)';
  ctx.beginPath();
  ctx.ellipse(photoX + photoW * 0.5, photoY + 344, 158, 60, 0, 0, Math.PI * 2);
  ctx.fill();

  // 主角厚涂毛绒猫咪（严格等比置于 492px 取景窗内：96 + 384 = 480 <= 492，底部尾巴零裁切）
  const catDim = getSourceDim(input.catImage);
  if (catDim && input.catImage) {
    const catDrawSize = 384;
    ctx.drawImage(
      input.catImage,
      photoX + (photoW - catDrawSize) * 0.5,
      photoY + 96,
      catDrawSize,
      catDrawSize
    );
  } else {
    drawLoungeCatAvatar(ctx, input.catId, photoX + photoW * 0.5, photoY + 308, 120);
  }

  // 飘浮粉色小爱心点缀
  drawSoftHeart(ctx, photoX + 152, photoY + 198, 13, '#F47C98', 0.78);
  drawSoftHeart(ctx, photoX + 428, photoY + 186, 15, '#F26B8A', 0.82);
  drawSoftHeart(ctx, photoX + 464, photoY + 226, 10, '#F79BB0', 0.72);

  // 左上角图鉴编号磨砂胶囊
  ctx.fillStyle = 'rgba(43, 33, 27, 0.74)';
  roundRectPath(ctx, photoX + 16, photoY + 16, 154, 34, 17);
  ctx.fill();
  ctx.fillStyle = '#FFF8EC';
  ctx.font = '800 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${serialNo} · ${rarityLabel}`, photoX + 93, photoY + 33);

  // 猫背上方暖米台词气泡
  ctx.font = '800 17px sans-serif';
  const bubbleText = spec.gagBubbleText;
  const bubbleW = Math.min(photoW - 48, Math.max(228, ctx.measureText(bubbleText).width + 44));
  const bubbleH = 42;
  const bubbleX = photoX + (photoW - bubbleW) * 0.5;
  const bubbleY = photoY + 58;

  ctx.fillStyle = 'rgba(255, 251, 243, 0.96)';
  ctx.strokeStyle = '#DF8B3E';
  ctx.lineWidth = 2;
  roundRectPath(ctx, bubbleX, bubbleY, bubbleW, bubbleH, 22);
  ctx.fill();
  ctx.stroke();

  // 气泡小尖角
  ctx.beginPath();
  ctx.moveTo(photoX + photoW * 0.5 - 8, bubbleY + bubbleH - 1);
  ctx.lineTo(photoX + photoW * 0.5, bubbleY + bubbleH + 9);
  ctx.lineTo(photoX + photoW * 0.5 + 8, bubbleY + bubbleH - 1);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 251, 243, 0.96)';
  ctx.fill();

  ctx.fillStyle = '#4A2F1D';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(bubbleText, photoX + photoW * 0.5, bubbleY + bubbleH * 0.5);

  ctx.restore();

  // 取景窗细内框
  ctx.strokeStyle = 'rgba(138, 102, 66, 0.28)';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, photoX, photoY, photoW, photoH, 18);
  ctx.stroke();

  // 4. 拍立得白边手账信息区
  const metaTopY = photoY + photoH + 34; // 608
  ctx.fillStyle = '#2B211B';
  ctx.font = '900 36px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(spec.name, photoX + 4, metaTopY + 26);

  // 名字右侧三色毛色圆点标识
  const nameWidth = ctx.measureText(spec.name).width;
  const swatches = [
    spec.swatchPrimaryHex,
    spec.swatchSecondaryHex,
    ...(spec.swatchTertiaryHex ? [spec.swatchTertiaryHex] : []),
  ];
  for (let i = 0; i < swatches.length; i++) {
    const sx = photoX + 18 + nameWidth + i * 20;
    const sy = metaTopY + 13;
    ctx.fillStyle = swatches[i]!;
    ctx.strokeStyle = '#5C4430';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(sx, sy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 右侧朱砂红斜章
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
  ctx.fillText('云吸猫认证', 0, -5);
  ctx.font = '800 9px sans-serif';
  ctx.fillText('CAT LOUNGE PASS', 0, 11);
  ctx.restore();

  // 猫咪性格格言
  ctx.fillStyle = '#6B5542';
  ctx.font = '600 20px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(spec.tagline, photoX + 4, metaTopY + 64);

  // 铲屎官档案条
  const barY = metaTopY + 84; // 692
  const barH = 44;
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
    `铲屎官职级：${input.stationRankTitle} · 已通 ${input.completedMainCount} 关`,
    photoX + 16,
    barY + barH * 0.5
  );
  ctx.fillStyle = '#8C735B';
  ctx.font = '600 14px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(input.dateText, photoX + photoW - 16, barY + barH * 0.5);

  // 5. 虚线分割与底部预览直达引流区
  const dashY = barY + barH + 20; // 756
  ctx.save();
  ctx.strokeStyle = '#D6C3A8';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.moveTo(photoX + 4, dashY);
  ctx.lineTo(photoX + photoW - 4, dashY);
  ctx.stroke();
  ctx.restore();

  const footerCenterY = dashY + 76; // 832
  const hasRealMpCode =
    input.platform !== 'xhs' && getSourceDim(input.miniProgramCodeImage) !== null;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (input.platform === 'xhs') {
    ctx.fillStyle = '#2B211B';
    ctx.font = '900 22px sans-serif';
    ctx.fillText(`小红书搜「猫猫钻纸箱」试撸${spec.name}`, photoX + 4, dashY + 42);
    ctx.fillStyle = '#6E5844';
    ctx.font = '600 16px sans-serif';
    ctx.fillText('单手轻点把小猫装进纸箱 · 解锁 14 只毛绒主子', photoX + 4, dashY + 74);
    ctx.fillStyle = '#C65A11';
    ctx.font = '800 16px sans-serif';
    ctx.fillText(`互寄礼盒单号：${input.stationCode}`, photoX + 4, dashY + 104);
  } else {
    ctx.fillStyle = '#2B211B';
    ctx.font = '900 22px sans-serif';
    ctx.fillText(`微信搜「猫猫钻纸箱」云撸${spec.name}`, photoX + 4, dashY + 42);
    ctx.fillStyle = '#6E5844';
    ctx.font = '600 16px sans-serif';
    ctx.fillText(
      hasRealMpCode
        ? '长按识别右侧小程序码 · 直接进屋试撸同款主子'
        : '微信转发给好友点气泡入口 · 直接进屋试撸这只猫',
      photoX + 4,
      dashY + 74
    );
    ctx.fillStyle = '#C65A11';
    ctx.font = '800 16px sans-serif';
    ctx.fillText(`附赠互寄礼盒单号：${input.stationCode}`, photoX + 4, dashY + 104);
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
