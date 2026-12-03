import {
  BREED_META,
  type CatBreedId,
  type ContainerSkinId,
  type Direction,
} from '@cat-box-jam/core';

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function directionToAngle(direction: Direction): number {
  switch (direction) {
    case 'right':
      return 0;
    case 'down':
      return Math.PI * 0.5;
    case 'left':
      return Math.PI;
    case 'up':
      return -Math.PI * 0.5;
  }
}

/**
 * 绘制针织小肚兜上的纯白几何图标（色相 + 图形双编码，兼顾色弱辨识与高对比）
 */
export function drawVestIcon(
  ctx: CanvasRenderingContext2D,
  icon: 'fish' | 'paw' | 'yarn' | 'clover' | 'moon',
  cx: number,
  cy: number,
  r: number,
  colorHex = '#FFFFFF'
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = colorHex;
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = Math.max(1.4, r * 0.22);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (icon) {
    case 'fish': {
      ctx.beginPath();
      ctx.ellipse(-r * 0.15, 0, r * 0.62, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(r * 0.35, 0);
      ctx.lineTo(r * 0.82, -r * 0.42);
      ctx.lineTo(r * 0.82, r * 0.42);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'paw': {
      ctx.beginPath();
      ctx.ellipse(0, r * 0.22, r * 0.44, r * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      for (const [ox, oy] of [
        [-r * 0.42, -r * 0.28],
        [0, -r * 0.44],
        [r * 0.42, -r * 0.28],
      ] as const) {
        ctx.beginPath();
        ctx.arc(ox, oy, r * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'yarn': {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.45, -r * 0.25);
      ctx.quadraticCurveTo(0, r * 0.15, r * 0.45, -r * 0.25);
      ctx.moveTo(-r * 0.4, r * 0.3);
      ctx.quadraticCurveTo(0, -r * 0.1, r * 0.4, r * 0.3);
      ctx.stroke();
      break;
    }
    case 'clover': {
      const cr = r * 0.28;
      for (const [ox, oy] of [
        [-cr, -cr],
        [cr, -cr],
        [-cr, cr],
        [cr, cr],
      ] as const) {
        ctx.beginPath();
        ctx.arc(ox, oy, cr * 0.92, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'moon': {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0.35 * Math.PI, 1.65 * Math.PI, false);
      ctx.quadraticCurveTo(-r * 0.08, 0, r * 0.28, r * 0.55);
      ctx.closePath();
      ctx.fill();
      break;
    }
  }

  ctx.restore();
}

const CAT_STROKE_COCOA = '#3A281E';

const BREED_FUR_GRADIENT: Record<
  CatBreedId,
  { top: string; mid: string; bottom: string }
> = {
  orange: { top: '#FCC67B', mid: '#F6B25E', bottom: '#E59B46' },
  calico: { top: '#FFFDF9', mid: '#FFF7ED', bottom: '#EFE1CF' },
  siamese: { top: '#FAF1E3', mid: '#F3E6D3', bottom: '#E0CEB5' },
  cow: { top: '#FFFFFF', mid: '#F7F9FB', bottom: '#E6EBF0' },
  void: { top: '#3B374A', mid: '#2B2836', bottom: '#1F1C28' },
};

export interface TrueCatDrawOptions {
  breed: CatBreedId;
  bodyLengthPx: number;
  bodyWidthPx: number;
  timeSec: number;
  phaseSeed: number;
  timid?: boolean;
  airplaneEarsAmount: number;
  stretchScaleX: number;
  buttWiggleOffsetPx: number;
  pawTucked: boolean;
  puffedUp: boolean;
  rotationAngleRad?: number;
  /** 当前盘面畅通且可直飞入台箱的猫咪：柔和暖白轮廓提亮 */
  isClearPlayable?: boolean;
}

/**
 * 在局部坐标系（中心为原点，+X 为猫头朝向，-X 为猫臀与摆尾）绘制真猫三层视觉编码
 */
export function drawOrientedTrueCat(
  ctx: CanvasRenderingContext2D,
  opts: TrueCatDrawOptions
): void {
  const {
    breed,
    bodyLengthPx,
    bodyWidthPx,
    timeSec,
    phaseSeed,
    timid = false,
    airplaneEarsAmount,
    stretchScaleX,
    buttWiggleOffsetPx,
    pawTucked,
    puffedUp,
    rotationAngleRad = 0,
    isClearPlayable = false,
  } = opts;

  ctx.save();

  const breathe = 1 + Math.sin(timeSec * 2.9 + phaseSeed) * 0.024;
  const scaleX = stretchScaleX;
  const scaleY = (stretchScaleX > 1.05 ? 1 / Math.sqrt(stretchScaleX) : 1) * breathe;
  ctx.scale(scaleX, scaleY);

  const halfL = bodyLengthPx * 0.44;
  const halfW = bodyWidthPx * (puffedUp ? 0.48 : 0.43);

  // 世界坐标统一接地投影：将屏幕正下方偏移 (0, 3.6) 旋转回局部坐标
  const cosA = Math.cos(rotationAngleRad);
  const sinA = Math.sin(rotationAngleRad);
  const shadowDx = sinA * 3.6;
  const shadowDy = cosA * 3.6;

  const meta = BREED_META[breed];
  const furGradStops = BREED_FUR_GRADIENT[breed];

  // 头端固定比例锚定：拉长猫身只拉长躯干与肚兜，头部五官与猫耳保持饱满圆润比例
  const headFrontX = halfL * 0.96;
  const noseX = Math.max(halfL * 0.72, headFrontX - halfW * 0.22);
  const eyeX = Math.max(halfL * 0.48, headFrontX - halfW * 0.58);
  const earBaseX = Math.max(halfL * 0.22, headFrontX - halfW * 0.96);
  const headCenterX = (eyeX + earBaseX) * 0.5;
  const shoulderCtrlX = Math.max(halfL * 0.32, earBaseX - halfW * 0.35);

  // 1. 世界坐标统一暖棕接地投影
  ctx.fillStyle = 'rgba(58, 38, 22, 0.16)';
  ctx.beginPath();
  ctx.ellipse(shadowDx, shadowDy, halfL * 0.98, halfW * 0.95, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. 贴近臀侧的自然卷曲弧尾
  const tailSwing =
    Math.sin(timeSec * 4.5 + phaseSeed) * (halfW * 0.28) +
    buttWiggleOffsetPx * 0.55;
  const tailColor =
    breed === 'siamese' || breed === 'cow' || breed === 'void'
      ? meta.furAccentHex
      : meta.furBaseHex;

  const tailOuterW = Math.max(5.2, halfW * 0.34);
  const tailInnerW = Math.max(3.2, halfW * 0.22);
  const maxTailExtentX = Math.min(
    halfL * 1.03,
    bodyLengthPx * 0.5 - tailOuterW * 0.5 - 0.5
  );
  const tailP0x = -halfL * 0.78;
  const tailP0y = buttWiggleOffsetPx * 0.5;
  const tailP1x = -maxTailExtentX;
  const tailP1y = halfW * 0.32 + tailSwing * 0.55;
  const tailP2x = -Math.min(halfL * 0.91, maxTailExtentX * 0.93);
  const tailP2y = halfW * 0.68 + tailSwing * 0.75;

  ctx.strokeStyle = CAT_STROKE_COCOA;
  ctx.lineWidth = tailOuterW;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tailP0x, tailP0y);
  ctx.quadraticCurveTo(tailP1x, tailP1y, tailP2x, tailP2y);
  ctx.stroke();

  ctx.strokeStyle = tailColor;
  ctx.lineWidth = tailInnerW;
  ctx.stroke();

  if (breed === 'orange') {
    // 沿尾巴中段绘制 2 条柔和深橘虎斑短横环纹
    ctx.strokeStyle = meta.furAccentHex;
    ctx.lineWidth = Math.max(1.5, tailInnerW * 0.34);
    ctx.lineCap = 'round';
    const stripeHalfLen = tailInnerW * 0.48;
    for (const t of [0.46, 0.74] as const) {
      const omt = 1 - t;
      const px = omt * omt * tailP0x + 2 * omt * t * tailP1x + t * t * tailP2x;
      const py = omt * omt * tailP0y + 2 * omt * t * tailP1y + t * t * tailP2y;
      const tx = 2 * omt * (tailP1x - tailP0x) + 2 * t * (tailP2x - tailP1x);
      const ty = 2 * omt * (tailP1y - tailP0y) + 2 * t * (tailP2y - tailP1y);
      const tLen = Math.hypot(tx, ty) || 1;
      const nx = -ty / tLen;
      const ny = tx / tLen;
      ctx.beginPath();
      ctx.moveTo(px - nx * stripeHalfLen, py - ny * stripeHalfLen);
      ctx.lineTo(px + nx * stripeHalfLen, py + ny * stripeHalfLen);
      ctx.stroke();
    }
  }

  // 3. 前爪姿态：农民揣 vs 探爪
  if (!pawTucked) {
    const pawX = Math.max(halfL * 0.74, headFrontX - halfW * 0.18);
    ctx.fillStyle = breed === 'siamese' ? meta.furAccentHex : meta.furBaseHex;
    ctx.strokeStyle = CAT_STROKE_COCOA;
    ctx.lineWidth = 1.6;
    for (const sy of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(
        pawX,
        sy * halfW * 0.44,
        halfW * 0.24,
        halfW * 0.17,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.stroke();
    }
  }

  // 4. 梨形吐司猫身（绘本风柔光纵轴微渐变，顶光微亮、底缘微暖暗）
  const rumpY = buttWiggleOffsetPx;
  const traceBodyPath = (): void => {
    ctx.beginPath();
    ctx.moveTo(headFrontX, 0);
    ctx.bezierCurveTo(
      headFrontX,
      halfW * 0.8,
      shoulderCtrlX,
      halfW * 0.82,
      -halfL * 0.32,
      halfW * 0.98 + rumpY
    );
    ctx.bezierCurveTo(
      -halfL * 0.98,
      halfW * 1.02 + rumpY,
      -halfL * 1.02,
      -halfW * 1.02 + rumpY,
      -halfL * 0.32,
      -halfW * 0.98 + rumpY
    );
    ctx.bezierCurveTo(
      shoulderCtrlX,
      -halfW * 0.82,
      headFrontX,
      -halfW * 0.8,
      headFrontX,
      0
    );
    ctx.closePath();
  };

  const gradDx = sinA * halfL * 0.72;
  const gradDy = cosA * halfW;
  const bodyGrad = ctx.createLinearGradient(-gradDx, -gradDy, gradDx, gradDy);
  bodyGrad.addColorStop(0, furGradStops.top);
  bodyGrad.addColorStop(0.5, furGradStops.mid);
  bodyGrad.addColorStop(1, furGradStops.bottom);

  // 当前畅通可直飞入台箱的猫咪：先在底层铺设柔光与纯奶油白外描边，确保在米黄格底上清晰跳出
  if (isClearPlayable && !puffedUp) {
    const glowPulse = 0.78 + 0.18 * Math.sin(timeSec * 4.4 + phaseSeed);
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = meta.vestHex;
    ctx.globalAlpha = 0.24 * glowPulse;
    ctx.lineWidth = 9.2;
    traceBodyPath();
    ctx.stroke();

    ctx.globalAlpha = 0.94;
    ctx.strokeStyle = '#FFFDF7';
    ctx.lineWidth = 5.8;
    traceBodyPath();
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = puffedUp ? '#D32F2F' : CAT_STROKE_COCOA;
  ctx.lineWidth = puffedUp ? 2.4 : 2.0;
  traceBodyPath();
  ctx.fill();

  // 5. 真猫品种头臀斑纹 + 背脊奶油高光弧 + 针织小肚兜
  ctx.save();
  ctx.clip();

  if (breed === 'calico') {
    ctx.fillStyle = '#E67A32';
    ctx.beginPath();
    ctx.arc(headCenterX + halfW * 0.1, -halfW * 0.54, halfW * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#332C29';
    ctx.beginPath();
    ctx.arc(-halfL * 0.62, halfW * 0.48 + rumpY, halfW * 0.58, 0, Math.PI * 2);
    ctx.fill();
  } else if (breed === 'cow') {
    // 奶牛猫经典额头八字刘海 + 臀背黑白奶牛斑（紧贴纯白躯干零配色错位）
    ctx.fillStyle = meta.furAccentHex;
    ctx.beginPath();
    ctx.ellipse(earBaseX - halfW * 0.04, -halfW * 0.44, halfW * 0.46, halfW * 0.36, -0.25, 0, Math.PI * 2);
    ctx.ellipse(earBaseX - halfW * 0.02, halfW * 0.46, halfW * 0.42, halfW * 0.34, 0.25, 0, Math.PI * 2);
    ctx.ellipse(-halfL * 0.68, halfW * 0.14 + rumpY, halfW * 0.56, halfW * 0.48, 0.12, 0, Math.PI * 2);
    ctx.fill();
  } else if (breed === 'siamese') {
    ctx.fillStyle = meta.furAccentHex;
    ctx.beginPath();
    ctx.ellipse(eyeX + halfW * 0.14, 0, halfW * 0.45, halfW * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (breed === 'orange') {
    // 大橘额头经典三道 M 字虎斑 + 臀侧柔和对称虎斑短纹（横竖向严格贴合猫脊不歪斜）
    const browStartX = earBaseX + halfW * 0.02;
    const browEndX = Math.max(browStartX + 2.2, eyeX - halfW * 0.14);
    ctx.strokeStyle = meta.furAccentHex;
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    for (const sy of [-0.24, 0, 0.24]) {
      ctx.beginPath();
      ctx.moveTo(browStartX, sy * halfW);
      ctx.lineTo(browEndX, sy * halfW);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(196, 102, 20, 0.52)';
    ctx.lineWidth = Math.max(1.8, halfW * 0.11);
    for (const bx of [-halfL * 0.64, -halfL * 0.8]) {
      ctx.beginPath();
      ctx.moveTo(bx, -halfW * 0.72 + rumpY * 0.6);
      ctx.lineTo(bx + halfW * 0.06, -halfW * 0.34 + rumpY * 0.4);
      ctx.moveTo(bx, halfW * 0.72 + rumpY * 0.6);
      ctx.lineTo(bx + halfW * 0.06, halfW * 0.34 + rumpY * 0.4);
      ctx.stroke();
    }
  }

  // 背脊淡淡奶油高光弧（置于肚兜之下，既增肉感又保持肚兜纯色编码零干扰）
  const localLightY = 0.35 * sinA - 0.94 * cosA;
  const highlightSide = localLightY >= 0 ? 1 : -1;
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.22)';
  ctx.lineWidth = Math.max(2.6, halfW * 0.22);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-halfL * 0.72, highlightSide * halfW * 0.54 + rumpY * 0.6);
  ctx.quadraticCurveTo(
    0,
    highlightSide * halfW * 0.6 + rumpY * 0.2,
    Math.min(halfL * 0.64, earBaseX),
    highlightSide * halfW * 0.46
  );
  ctx.stroke();

  // 针织小肚兜：适配新头颈位置，3 格长猫自然拉长躯干与肚兜，绝不盖住猫耳
  const vestX = -halfL * 0.54;
  const vestRight = Math.max(
    vestX + halfL * 0.56,
    Math.min(earBaseX - halfW * 0.32, halfL * 0.72)
  );
  const vestW = Math.max(halfL * 0.56, vestRight - vestX);
  ctx.fillStyle = meta.vestHex;
  roundRectPath(ctx, vestX, -halfW * 1.05, vestW, halfW * 2.1, 6);
  ctx.fill();

  // 左右外收口线
  ctx.strokeStyle = meta.vestDarkHex;
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(vestX, -halfW * 1.05);
  ctx.lineTo(vestX, halfW * 1.05);
  ctx.moveTo(vestX + vestW, -halfW * 1.05);
  ctx.lineTo(vestX + vestW, halfW * 1.05);
  ctx.stroke();

  // 左右柔和内边线
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(vestX + 2.4, -halfW * 0.98);
  ctx.lineTo(vestX + 2.4, halfW * 0.98);
  ctx.moveTo(vestX + vestW - 2.4, -halfW * 0.98);
  ctx.lineTo(vestX + vestW - 2.4, halfW * 0.98);
  ctx.stroke();

  // 上下边缘内侧极淡 1px 虚线锁边（暗示针织手工感，远离中央图标区）
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1;
  ctx.setLineDash([2.4, 2.4]);
  const stitchY = halfW * 0.74;
  ctx.beginPath();
  ctx.moveTo(vestX + 4.5, -stitchY + rumpY * 0.22);
  ctx.lineTo(vestX + vestW - 4.5, -stitchY + rumpY * 0.22);
  ctx.moveTo(vestX + 4.5, stitchY + rumpY * 0.22);
  ctx.lineTo(vestX + vestW - 4.5, stitchY + rumpY * 0.22);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  drawVestIcon(
    ctx,
    meta.vestIcon,
    vestX + vestW * 0.5,
    rumpY * 0.35,
    Math.min(vestW * 0.34, halfW * 0.46)
  );

  ctx.restore();

  ctx.strokeStyle = puffedUp ? '#C62828' : CAT_STROKE_COCOA;
  ctx.lineWidth = puffedUp ? 2.4 : 1.9;
  traceBodyPath();
  ctx.stroke();

  // 6. 猫耳（圆润贴头 + 折飞机耳 + 极克制偶发单耳轻抖：每 6~9 秒仅抖动 0.25 秒小幅度）
  let earTwitchNeg = 0;
  let earTwitchPos = 0;
  if (airplaneEarsAmount < 0.05 && timeSec > 0) {
    const twitchPeriod = 6.2 + Math.abs(Math.cos(phaseSeed * 1.91 + 0.7)) * 2.8;
    const twitchPhase =
      timeSec + Math.abs(Math.cos(phaseSeed * 3.17)) * twitchPeriod;
    const twitchCycle = Math.floor(twitchPhase / twitchPeriod);
    const twitchLocal = twitchPhase - twitchCycle * twitchPeriod;
    const twitchTriggerAt =
      twitchPeriod *
      (0.28 + 0.5 * (0.5 + 0.5 * Math.cos(twitchCycle * 4.13 + phaseSeed * 2.7)));
    const twitchDuration = 0.25;
    const twitchDelta = twitchLocal - twitchTriggerAt;
    if (twitchDelta >= 0 && twitchDelta <= twitchDuration) {
      const u = twitchDelta / twitchDuration;
      const twitchRad =
        Math.sin(u * Math.PI) * Math.sin(u * Math.PI * 3) * 0.16;
      if (Math.sin(twitchCycle * 2.9 + phaseSeed * 1.3) >= 0) {
        earTwitchPos = twitchRad;
      } else {
        earTwitchNeg = twitchRad;
      }
    }
  }

  const earSpreadY = halfW * 0.54;
  const earScale = Math.min(1.04, Math.max(0.68, halfW / 20));
  const earColor =
    breed === 'siamese' || breed === 'cow' || breed === 'void'
      ? meta.furAccentHex
      : meta.furBaseHex;

  for (const sy of [-1, 1] as const) {
    ctx.save();
    ctx.translate(earBaseX, sy * earSpreadY);
    const earTwitch = sy === -1 ? earTwitchNeg : earTwitchPos;
    const flattenAngle = sy * (0.28 + airplaneEarsAmount * 1.05) + earTwitch;
    ctx.rotate(flattenAngle);

    ctx.fillStyle = earColor;
    ctx.strokeStyle = CAT_STROKE_COCOA;
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-4.8 * earScale, 0);
    ctx.quadraticCurveTo(
      -1.2 * earScale,
      sy * 7.8 * earScale,
      2.2 * earScale,
      sy * 7.6 * earScale
    );
    ctx.quadraticCurveTo(
      5.2 * earScale,
      sy * 7.2 * earScale,
      5.4 * earScale,
      0
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FF9EBB';
    ctx.beginPath();
    ctx.moveTo(-2.1 * earScale, sy * 1.1 * earScale);
    ctx.quadraticCurveTo(
      0.4 * earScale,
      sy * 5.4 * earScale,
      2.0 * earScale,
      sy * 5.2 * earScale
    );
    ctx.quadraticCurveTo(
      3.6 * earScale,
      sy * 4.8 * earScale,
      3.6 * earScale,
      sy * 1.1 * earScale
    );
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 7. 猫眼（轻盈短平瞬眨 + 纯白高光点 Catchlight）、粉鼻与胡须
  const eyeOffsetY = halfW * 0.3;

  let blinkClose01 = 0;
  if (timeSec > 0) {
    const blinkPeriod = 4.2 + Math.abs(Math.sin(phaseSeed * 1.37 + 0.5)) * 1.8;
    const blinkPhase =
      timeSec + Math.abs(Math.sin(phaseSeed * 2.13)) * blinkPeriod;
    const blinkCycle = Math.floor(blinkPhase / blinkPeriod);
    const blinkLocal = blinkPhase - blinkCycle * blinkPeriod;
    const blinkTriggerAt =
      blinkPeriod *
      (0.32 + 0.45 * (0.5 + 0.5 * Math.sin(blinkCycle * 3.71 + phaseSeed * 1.9)));
    const blinkDuration = 0.24;
    const blinkDelta = blinkLocal - blinkTriggerAt;
    if (blinkDelta >= 0 && blinkDelta <= blinkDuration) {
      blinkClose01 = Math.sin((blinkDelta / blinkDuration) * Math.PI);
    }
  }

  // 将世界坐标瞳孔左上 (-0.85, -0.85) 旋转至局部坐标
  const catchDx = -0.85 * cosA - 0.85 * sinA;
  const catchDy = 0.85 * sinA - 0.85 * cosA;

  for (const sy of [-1, 1] as const) {
    const ey = sy * eyeOffsetY;
    if (airplaneEarsAmount > 0.25) {
      ctx.strokeStyle = breed === 'void' ? '#FFE259' : CAT_STROKE_COCOA;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(eyeX - 2.5, ey - sy * 3);
      ctx.lineTo(eyeX + 2.5, ey);
      ctx.lineTo(eyeX - 2.5, ey + sy * 3);
      ctx.stroke();
    } else if (blinkClose01 > 0.68) {
      // 偶发眨眼：极轻盈短平微弧
      ctx.strokeStyle =
        breed === 'void' || breed === 'siamese' ? '#FFF8E7' : CAT_STROKE_COCOA;
      ctx.lineWidth = 1.35;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(eyeX, ey - 2.5);
      ctx.quadraticCurveTo(eyeX + 0.45, ey, eyeX, ey + 2.5);
      ctx.stroke();
    } else {
      const openScale = 1 - blinkClose01 * 0.72;
      ctx.fillStyle = meta.eyeHex;
      ctx.beginPath();
      ctx.ellipse(eyeX, ey, 3.6 * openScale, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();

      const pupilX = eyeX + 0.55 * openScale;
      ctx.fillStyle = '#1B1410';
      ctx.beginPath();
      ctx.ellipse(pupilX, ey, 1.9 * openScale, 1.3, 0, 0, Math.PI * 2);
      ctx.fill();

      // 纯白 1.15px 灵气高光点（玄猫/暹罗同样清晰明亮）
      if (openScale > 0.55) {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(pupilX + catchDx * openScale, ey + catchDy, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.fillStyle = '#FF7B9C';
  ctx.beginPath();
  ctx.arc(noseX, 0, Math.max(1.8, Math.min(2.3, halfW * 0.115)), 0, Math.PI * 2);
  ctx.fill();

  if (airplaneEarsAmount > 0.25) {
    ctx.fillStyle = '#EF5350';
    ctx.beginPath();
    ctx.ellipse(noseX - halfW * 0.16, 0, 3.2, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(58, 40, 30, 0.54)';
  ctx.lineWidth = 1.1;
  for (const sy of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(noseX - halfW * 0.18, sy * halfW * 0.48);
    ctx.lineTo(noseX - halfW * 0.02, sy * halfW * 0.88);
    ctx.moveTo(eyeX + halfW * 0.02, sy * halfW * 0.54);
    ctx.lineTo(eyeX + halfW * 0.08, sy * halfW * 0.92);
    ctx.stroke();
  }

  // 2.0 专题机关：胆小闪电猫轻微八字紧张眉 + 高对比白环明黄闪电扣（在大橘肚兜上也 100% 锐利）
  if (timid) {
    if (airplaneEarsAmount <= 0.25) {
      ctx.save();
      ctx.strokeStyle = breed === 'void' ? '#FFE259' : CAT_STROKE_COCOA;
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      for (const sy of [-1, 1] as const) {
        const ey = sy * eyeOffsetY;
        ctx.beginPath();
        ctx.moveTo(eyeX - 3.6, ey - sy * 2.2);
        ctx.lineTo(eyeX - 1.6, ey + sy * 1.4);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(-halfL * 0.44, -halfW * 0.22);
    ctx.rotate(-(rotationAngleRad ?? 0));
    const badgeR = Math.max(7.6, Math.min(9.8, halfW * 0.5));
    // 纯奶油白外圈隔离底色
    ctx.fillStyle = '#FFFDF6';
    ctx.beginPath();
    ctx.arc(0, 0, badgeR + 1.8, 0, Math.PI * 2);
    ctx.fill();
    // 柠檬明黄渐变扣面 + 深可可细边
    const bGrad = ctx.createLinearGradient(0, -badgeR, 0, badgeR);
    bGrad.addColorStop(0, '#FFF085');
    bGrad.addColorStop(1, '#F5AE12');
    ctx.fillStyle = bGrad;
    ctx.strokeStyle = '#4A2E1B';
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.arc(0, 0, badgeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 深可可锐利闪电本体
    ctx.fillStyle = '#4A2E1B';
    ctx.beginPath();
    ctx.moveTo(badgeR * 0.16, -badgeR * 0.58);
    ctx.lineTo(-badgeR * 0.42, badgeR * 0.06);
    ctx.lineTo(badgeR * 0.03, badgeR * 0.06);
    ctx.lineTo(-badgeR * 0.16, badgeR * 0.58);
    ctx.lineTo(badgeR * 0.42, -badgeR * 0.06);
    ctx.lineTo(-badgeR * 0.03, -badgeR * 0.06);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 畅通可飞猫头前方轻探奶油白方向微标（0.2 秒识别可点与朝向）
  if (isClearPlayable && !puffedUp) {
    const nudge = Math.sin(timeSec * 5.2 + phaseSeed) * 1.6;
    const tipX = halfL + 4.8 + nudge;
    ctx.save();
    ctx.fillStyle = '#FFFDF7';
    ctx.strokeStyle = CAT_STROKE_COCOA;
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(tipX + 3.4, 0);
    ctx.lineTo(tipX - 2.2, -3.5);
    ctx.lineTo(tipX - 2.2, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * 微交互 3：钻箱肥臀 + 双后爪粉肉垫蹬腿动画
 */
export function drawDivingCatButtWithPinkPaws(
  ctx: CanvasRenderingContext2D,
  breed: CatBreedId,
  x: number,
  y: number,
  radius: number,
  progress01: number
): void {
  const meta = BREED_META[breed];
  const furGradStops = BREED_FUR_GRADIENT[breed];
  const kick = Math.sin(progress01 * Math.PI * 5) * 5;
  const scale = 1 - progress01 * 0.55;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  const buttGrad = ctx.createLinearGradient(0, -radius, 0, radius);
  buttGrad.addColorStop(0, furGradStops.top);
  buttGrad.addColorStop(0.55, furGradStops.mid);
  buttGrad.addColorStop(1, furGradStops.bottom);

  ctx.fillStyle = buttGrad;
  ctx.strokeStyle = CAT_STROKE_COCOA;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 肥臀上缘淡淡奶油高光弧
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.22)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.68, -Math.PI * 0.78, -Math.PI * 0.22);
  ctx.stroke();

  ctx.strokeStyle =
    breed === 'siamese' || breed === 'cow' || breed === 'void'
      ? meta.furAccentHex
      : meta.furBaseHex;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -radius * 0.4);
  ctx.quadraticCurveTo(kick * 1.2, -radius * 1.4, -kick, -radius * 1.75);
  ctx.stroke();

  for (const sx of [-1, 1] as const) {
    const px = sx * radius * 0.68;
    const py = radius * 0.55 + sx * kick;

    ctx.fillStyle = meta.furBaseHex;
    ctx.strokeStyle = CAT_STROKE_COCOA;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(px, py, 7.5, 9.5, sx * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FF7FA0';
    ctx.beginPath();
    ctx.arc(px, py + 2, 3.2, 0, Math.PI * 2);
    ctx.fill();
    for (const bx of [-3, 0, 3]) {
      ctx.beginPath();
      ctx.arc(px + bx, py - 3.2, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

export interface ContainerBoxDrawOptions {
  x: number;
  y: number;
  w: number;
  h: number;
  color: CatBreedId;
  capacity: number;
  filled: number;
  isActive: boolean;
  sealProgress01: number;
  skin: ContainerSkinId;
  timeSec: number;
  phaseOffset?: number;
  squashX?: number;
  squashY?: number;
  /** 容器绘制变体：shelf=货架待选闭合箱 | dock=打包台已开箱 | preview=皮肤预览默认完整箱 */
  variant?: 'shelf' | 'dock' | 'preview';
}

const BOX_EYE_COLOR_PHASE: Record<CatBreedId, number> = {
  orange: 0.43,
  calico: 2.17,
  siamese: 3.91,
  cow: 5.29,
  void: 1.37,
};

const CONTAINER_SKIN_PALETTE: Record<
  ContainerSkinId,
  {
    bodyTop: string;
    bodyMid: string;
    bodyBottom: string;
    innerTop: string;
    innerBottom: string;
    rimStroke: string;
    topHighlight: string;
    closedLidFill: string;
    flapFill: string;
  }
> = {
  standard_carton: {
    bodyTop: '#E2B77E',
    bodyMid: '#D5A56A',
    bodyBottom: '#C28F52',
    innerTop: '#331F10',
    innerBottom: '#593C23',
    rimStroke: '#78502B',
    topHighlight: 'rgba(255, 250, 238, 0.36)',
    closedLidFill: '#DFB278',
    flapFill: '#E6BC86',
  },
  torn_shoebox: {
    bodyTop: '#D66B58',
    bodyMid: '#C85A48',
    bodyBottom: '#B24938',
    innerTop: '#29120E',
    innerBottom: '#4A241E',
    rimStroke: '#6E2A1E',
    topHighlight: 'rgba(255, 238, 228, 0.32)',
    closedLidFill: '#D96B59',
    flapFill: '#DF7462',
  },
  open_laptop: {
    bodyTop: '#DEE4EC',
    bodyMid: '#CFD6DE',
    bodyBottom: '#B8C1CC',
    innerTop: '#161A20',
    innerBottom: '#2F3640',
    rimStroke: '#596573',
    topHighlight: 'rgba(255, 255, 255, 0.5)',
    closedLidFill: '#C2CAD4',
    flapFill: '#CFD6DE',
  },
  air_fryer: {
    bodyTop: '#474F5C',
    bodyMid: '#373D47',
    bodyBottom: '#262B33',
    innerTop: '#0F1115',
    innerBottom: '#23272F',
    rimStroke: '#121519',
    topHighlight: 'rgba(255, 255, 255, 0.22)',
    closedLidFill: '#434A56',
    flapFill: '#474F5C',
  },
  supermarket_bag: {
    bodyTop: '#FFFDF7',
    bodyMid: '#FFF6E8',
    bodyBottom: '#F1E2CC',
    innerTop: '#3A2F26',
    innerBottom: '#625245',
    rimStroke: '#D96B52',
    topHighlight: 'rgba(255, 255, 255, 0.65)',
    closedLidFill: '#F7ECDA',
    flapFill: '#FFF6E8',
  },
  felt_nest: {
    bodyTop: '#F3E5D0',
    bodyMid: '#E8D5B9',
    bodyBottom: '#D7BF9D',
    innerTop: '#4A3626',
    innerBottom: '#6E523B',
    rimStroke: '#8E6D4B',
    topHighlight: 'rgba(255, 252, 244, 0.58)',
    closedLidFill: '#ECDCC4',
    flapFill: '#F1E3CC',
  },
  lucky_pouch: {
    bodyTop: '#DC4B3E',
    bodyMid: '#C7382C',
    bodyBottom: '#A6281E',
    innerTop: '#33100C',
    innerBottom: '#591F18',
    rimStroke: '#7A1B14',
    topHighlight: 'rgba(255, 224, 150, 0.45)',
    closedLidFill: '#D44134',
    flapFill: '#E05245',
  },
};

/**
 * 第三层编码：原色瓦楞纸箱配同色封箱胶带（未满时箱内探出发光猫眼）+ 4 种奇葩容器
 */
export function drawCatContainerBox(
  ctx: CanvasRenderingContext2D,
  opts: ContainerBoxDrawOptions
): void {
  const {
    x,
    y,
    w,
    h,
    color,
    capacity,
    filled,
    isActive,
    sealProgress01,
    skin,
    timeSec,
    phaseOffset = 0,
    squashX = 1,
    squashY = 1,
    variant = 'preview',
  } = opts;
  const isShelfVariant = variant === 'shelf';
  const isDockVariant = variant === 'dock';
  const hideDefaultBand = isShelfVariant || isDockVariant;
  const meta = BREED_META[color];
  const palette = CONTAINER_SKIN_PALETTE[skin];
  const radius = skin === 'air_fryer' ? 14 : 9;

  ctx.save();

  // 以箱底中点 (x + w * 0.5, y + h) 为锚点应用 Q 弹果冻形变
  if (squashX !== 1 || squashY !== 1) {
    const anchorX = x + w * 0.5;
    const anchorY = y + h;
    ctx.translate(anchorX, anchorY);
    ctx.scale(squashX, squashY);
    ctx.translate(-anchorX, -anchorY);
  }

  // 底部接地微阴影（零 shadowBlur）
  ctx.fillStyle = isActive
    ? 'rgba(58, 38, 22, 0.16)'
    : 'rgba(58, 38, 22, 0.11)';
  ctx.beginPath();
  ctx.ellipse(
    x + w * 0.5,
    y + h + 1.2,
    w * 0.47,
    isActive ? 3.8 : 2.8,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  if (!isShelfVariant && isActive && sealProgress01 <= 0.05) {
    if (skin === 'open_laptop') {
      ctx.fillStyle = '#434C59';
      roundRectPath(ctx, x + 4, y - 10, w - 8, 14, 4);
      ctx.fill();
      ctx.fillStyle = '#8CE8FF';
      roundRectPath(ctx, x + 10, y - 7, w - 20, 8, 2);
      ctx.fill();
      // 屏幕柔和斜向微反光
      ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.beginPath();
      ctx.moveTo(x + 14, y - 7);
      ctx.lineTo(x + 26, y - 7);
      ctx.lineTo(x + 20, y + 1);
      ctx.lineTo(x + 10, y + 1);
      ctx.closePath();
      ctx.fill();
    } else if (skin === 'supermarket_bag') {
      ctx.strokeStyle = '#E57373';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x + w * 0.22, y + 2, 9, Math.PI, 0);
      ctx.arc(x + w * 0.78, y + 2, 9, Math.PI, 0);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 250, 245, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(x + w * 0.22, y + 1.2, 8.2, Math.PI * 1.12, Math.PI * 1.88);
      ctx.arc(x + w * 0.78, y + 1.2, 8.2, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    } else if (skin === 'felt_nest') {
      // 毛毡猫窝：顶部左右两只圆润毛毡猫耳形窝沿剪影
      ctx.fillStyle = palette.flapFill;
      ctx.strokeStyle = palette.rimStroke;
      ctx.lineWidth = 1.6;
      for (const ex of [x + w * 0.22, x + w * 0.78]) {
        ctx.beginPath();
        ctx.moveTo(ex - 9, y + 4);
        ctx.quadraticCurveTo(ex, y - 10, ex + 9, y + 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#F3B6AE';
        ctx.beginPath();
        ctx.moveTo(ex - 4.5, y + 3);
        ctx.quadraticCurveTo(ex, y - 4, ex + 4.5, y + 3);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = palette.flapFill;
      }
    } else if (skin === 'lucky_pouch') {
      // 招财快递袋：顶部左右金色束口抽绳双耳
      ctx.strokeStyle = '#F5C451';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(x + w * 0.26, y + 1, 7.5, Math.PI, 0);
      ctx.arc(x + w * 0.74, y + 1, 7.5, Math.PI, 0);
      ctx.stroke();
      ctx.fillStyle = '#FFE28A';
      ctx.beginPath();
      ctx.arc(x + w * 0.5, y + 1, 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (skin !== 'air_fryer') {
      const flapOut = isDockVariant ? 3 : 7;
      ctx.fillStyle = palette.flapFill;
      ctx.strokeStyle = palette.rimStroke;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y + 9);
      ctx.lineTo(x - flapOut, y - 2);
      ctx.lineTo(x + w * 0.25, y - 2);
      ctx.lineTo(x + w * 0.27, y + 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x + w, y + 9);
      ctx.lineTo(x + w + flapOut, y - 2);
      ctx.lineTo(x + w * 0.75, y - 2);
      ctx.lineTo(x + w * 0.73, y + 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 纸箱/鞋盒顶部翻盖内折微高光
      ctx.strokeStyle = palette.topHighlight;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x - flapOut + 1.5, y - 0.5);
      ctx.lineTo(x + w * 0.23, y - 0.5);
      ctx.moveTo(x + w * 0.77, y - 0.5);
      ctx.lineTo(x + w + flapOut - 1.5, y - 0.5);
      ctx.stroke();
    }
  }

  // 箱体柔和纵轴微渐变
  const bodyGrad = ctx.createLinearGradient(x, y, x, y + h);
  bodyGrad.addColorStop(0, palette.bodyTop);
  bodyGrad.addColorStop(0.52, palette.bodyMid);
  bodyGrad.addColorStop(1, palette.bodyBottom);

  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = palette.rimStroke;
  ctx.lineWidth = isActive ? 2.4 : 1.8;
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.fill();

  // 箱体顶部内折微高光 + 底部微暖暗压边
  ctx.save();
  roundRectPath(ctx, x + 1, y + 1, w - 2, h - 2, Math.max(2, radius - 1));
  ctx.clip();

  ctx.strokeStyle = palette.topHighlight;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x + 4, y + 1.8);
  ctx.lineTo(x + w - 4, y + 1.8);
  ctx.stroke();

  ctx.fillStyle = 'rgba(42, 26, 14, 0.1)';
  ctx.fillRect(x, y + h - 4, w, 4);

  if (skin === 'torn_shoebox') {
    // 破角运动鞋盒专属微细节（严格避让 shelf/dock 座位安全区，杜绝圆点与饰件撞车）
    ctx.fillStyle = 'rgba(72, 22, 14, 0.16)';
    ctx.fillRect(x, y, w, 6);

    if (!isShelfVariant && !isDockVariant) {
      // 左上破角折痕仅在 preview 大图展示
      ctx.fillStyle = '#F5DFC9';
      ctx.beginPath();
      ctx.moveTo(x + 1, y + 1);
      ctx.lineTo(x + (isActive ? 12 : 9), y + 1);
      ctx.lineTo(x + 1, y + (isActive ? 10 : 8));
      ctx.closePath();
      ctx.fill();
    }

    // 底部极左下安全角经典透气孔金属环
    const grommetR = isShelfVariant ? 2.2 : isDockVariant ? 2.6 : isActive ? 4.0 : 3.0;
    const grommetX = x + (isShelfVariant ? 6.5 : 10);
    const grommetY = y + h - (isShelfVariant ? 5.5 : 7);
    ctx.fillStyle = '#FFF7EE';
    ctx.strokeStyle = '#6E2A1E';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(grommetX, grommetY, grommetR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#4A241E';
    ctx.beginPath();
    ctx.arc(grommetX, grommetY, grommetR * 0.45, 0, Math.PI * 2);
    ctx.fill();

    if (!isShelfVariant && !isDockVariant && isActive) {
      const tagW = 22;
      const tagH = 9;
      const tagX = x + w - tagW - 7;
      const tagY = y + h - 12.5;
      ctx.fillStyle = '#FFF9F0';
      roundRectPath(ctx, tagX, tagY, tagW, tagH, 2.5);
      ctx.fill();
      ctx.fillStyle = '#A84836';
      ctx.fillRect(tagX + 3, tagY + 2.2, 10, 1.6);
      ctx.fillRect(tagX + 3, tagY + 5.2, 15, 1.4);
    }
  } else if (skin === 'supermarket_bag') {
    // 塑料袋底部轻柔鼓胀折弧 + 两侧超市红白提袋经典条纹反光
    ctx.fillStyle = 'rgba(217, 107, 82, 0.14)';
    ctx.fillRect(x + 4, y + h - 13, w - 8, 2.4);
    ctx.fillRect(x + 4, y + h - 8.5, w - 8, 1.6);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.14, y + h - 4);
    ctx.quadraticCurveTo(x + w * 0.5, y + h - 9.5, x + w * 0.86, y + h - 4);
    ctx.stroke();
  } else if (skin === 'air_fryer') {
    // 空气炸锅顶部金属拉丝高光 + 暖琥珀加热状态指示灯
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(x + 6, y + 1.5, w - 12, 3.2);
    ctx.fillStyle = '#FFB74D';
    ctx.beginPath();
    ctx.arc(x + w - (isActive ? 13 : 9), y + h - (isActive ? 9.5 : 8), isActive ? 2.6 : 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (skin === 'felt_nest') {
    // 毛毡猫窝底部温柔虚线针脚与圆润绒球边
    ctx.strokeStyle = 'rgba(138, 102, 66, 0.36)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3.5, 3]);
    ctx.beginPath();
    ctx.moveTo(x + 6, y + h - 8);
    ctx.lineTo(x + w - 6, y + h - 8);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (skin === 'lucky_pouch') {
    // 招财快递袋底部双金线锦边 + 金色吉币印记
    ctx.fillStyle = 'rgba(245, 196, 81, 0.45)';
    ctx.fillRect(x + 4, y + h - 10, w - 8, 2);
    ctx.fillStyle = '#FFD966';
    ctx.beginPath();
    ctx.arc(x + w - (isActive ? 14 : 10), y + h - 6, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 重绘清晰箱体外描边
  ctx.strokeStyle = palette.rimStroke;
  ctx.lineWidth = isActive ? 2.4 : 1.8;
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.stroke();

  if (skin === 'air_fryer') {
    ctx.fillStyle = '#B0BEC5';
    roundRectPath(ctx, x + w * 0.42, y + h - 14, w * 0.16, 10, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.44, y + h - 12.6);
    ctx.lineTo(x + w * 0.56, y + h - 12.6);
    ctx.stroke();
  } else if (skin === 'open_laptop') {
    ctx.fillStyle = 'rgba(35, 41, 49, 0.22)';
    for (let kx = x + 10; kx < x + w - 14; kx += 11) {
      ctx.fillRect(kx, y + h - 12, 8, 5);
    }
  }

  // 封口内壁渐变暗影（shelf 闭合货架包裹不绘黑洞口，彻底杜绝顶条下露黑边；dock 打包台绘 52% 深暖盒腔承托探头猫）
  if (!isShelfVariant && sealProgress01 < 0.5) {
    const mouthX = x + 5;
    const mouthY = y + 3.5;
    const mouthW = w - 10;
    const mouthH = isDockVariant ? Math.max(24, h * 0.52) : Math.max(16, h * 0.36);

    const innerGrad = ctx.createLinearGradient(0, mouthY, 0, mouthY + mouthH);
    innerGrad.addColorStop(0, palette.innerTop);
    innerGrad.addColorStop(1, palette.innerBottom);
    ctx.fillStyle = innerGrad;
    roundRectPath(ctx, mouthX, mouthY, mouthW, mouthH, 5);
    ctx.fill();

    // 内壁顶部压暗与底沿极淡受光唇线，增强箱口凹陷立体感
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.26)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(mouthX + 4, mouthY + 1);
    ctx.lineTo(mouthX + mouthW - 4, mouthY + 1);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 248, 236, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mouthX + 4, mouthY + mouthH + 0.6);
    ctx.lineTo(mouthX + mouthW - 4, mouthY + mouthH + 0.6);
    ctx.stroke();

    if (!hideDefaultBand && filled > 0) {
      const colorPhase = BOX_EYE_COLOR_PHASE[color];
      for (let i = 0; i < filled; i++) {
        const slotX =
          x + 16 + ((w - 32) * (i + 0.5)) / Math.max(1, capacity);
        const ey = mouthY + mouthH * 0.54;
        const blinkSeed = phaseOffset * 2.17 + colorPhase + i * 1.43;
        const blinkPeriod = 3.9 + Math.abs(Math.sin(blinkSeed * 1.31)) * 1.8;
        const initialPhase =
          Math.abs(Math.cos(blinkSeed * 2.07)) * (blinkPeriod - 0.45);
        const blinkLocal = (timeSec + initialPhase) % blinkPeriod;
        const blink = timeSec > 0 && blinkLocal > blinkPeriod - 0.16 ? 0.22 : 1;

        ctx.fillStyle = meta.eyeHex;
        ctx.beginPath();
        ctx.ellipse(slotX - 4, ey, 2.6, 2.4 * blink, 0, 0, Math.PI * 2);
        ctx.ellipse(slotX + 4, ey, 2.6, 2.4 * blink, 0, 0, Math.PI * 2);
        ctx.fill();

        if (blink > 0.5) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.beginPath();
          ctx.arc(slotX - 4.7, ey - 0.8, 0.85, 0, Math.PI * 2);
          ctx.arc(slotX + 3.3, ey - 0.8, 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // 同色封箱胶带（保持高对比纯色底 + 克制半透明斜向微光泽，绝不干扰图标/容量点/数字）
  if (!hideDefaultBand) {
    const compact = w < 108;
    const bandY = y + h * 0.46;
    const bandH = Math.max(18, h * 0.32);
    ctx.fillStyle = meta.vestHex;
    ctx.fillRect(x + 2, bandY, w - 4, bandH);

    // 胶带表面半透明斜向微光泽带（置于白图标与容量点之下）
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 2, bandY, w - 4, bandH);
    ctx.clip();

    const sheenX = x + w * 0.32;
    const slant = bandH * 0.42;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.beginPath();
    ctx.moveTo(sheenX, bandY);
    ctx.lineTo(sheenX + (compact ? 11 : 18), bandY);
    ctx.lineTo(sheenX + (compact ? 11 : 18) - slant, bandY + bandH);
    ctx.lineTo(sheenX - slant, bandY + bandH);
    ctx.closePath();
    ctx.fill();

    const sheen2X = sheenX + (compact ? 15 : 24);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(sheen2X, bandY);
    ctx.lineTo(sheen2X + (compact ? 4.5 : 7), bandY);
    ctx.lineTo(sheen2X + (compact ? 4.5 : 7) - slant, bandY + bandH);
    ctx.lineTo(sheen2X - slant, bandY + bandH);
    ctx.closePath();
    ctx.fill();

    // 胶带上下边缘极细高光与压边线
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(x + 2, bandY, w - 4, 1);
    ctx.fillStyle = meta.vestDarkHex;
    ctx.fillRect(x + 2, bandY + bandH - 1.2, w - 4, 1.2);
    ctx.restore();

    drawVestIcon(
      ctx,
      meta.vestIcon,
      x + (compact ? 13 : 18),
      bandY + bandH * 0.5,
      compact ? 5.8 : 7.5
    );

    const isDenseCompact = compact && capacity >= 4;
    const dotRadius = isDenseCompact ? 2.5 : compact ? 3.3 : 5.0;
    const dotAreaStart = x + (isDenseCompact ? 22 : compact ? 25 : 34);
    const reservedRight = isDenseCompact ? 23 : compact ? 24 : 34;
    const availableDotW = Math.max(0, w - (dotAreaStart - x) - reservedRight);
    const dotSpacing = Math.min(
      isDenseCompact ? 7.6 : compact ? 9.2 : 17,
      availableDotW / Math.max(1, capacity)
    );
    const totalDotsW =
      capacity > 0 ? (capacity - 1) * dotSpacing + dotRadius * 2 : 0;
    const dotCenterOffset = Math.max(0, (availableDotW - totalDotsW) * 0.5);
    for (let k = 0; k < capacity; k++) {
      const dx = dotAreaStart + dotCenterOffset + k * dotSpacing + dotRadius;
      const dy = bandY + bandH * 0.5;
      ctx.fillStyle = k < filled ? '#FFFFFF' : 'rgba(0, 0, 0, 0.28)';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = isDenseCompact ? 1.05 : compact ? 1.2 : 1.5;
      ctx.beginPath();
      ctx.arc(dx, dy, dotRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.font = compact
      ? '800 10px "PingFang SC", system-ui, sans-serif'
      : '800 11px "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      isActive ? `${filled}/${capacity}` : `×${capacity}`,
      x + w - (compact ? 5 : 7),
      bandY + bandH * 0.5
    );
  }

  // 微交互 4：封箱撕胶带 ASMR + 纯矢量快递对勾印章（零字符替代）
  if (sealProgress01 > 0.05) {
    const lidH = h * 0.44;
    ctx.fillStyle = palette.closedLidFill;
    roundRectPath(ctx, x + 3, y + 3, w - 6, lidH, 6);
    ctx.fill();

    // 封盖顶部内折微高光与中缝折线
    ctx.strokeStyle = palette.topHighlight;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x + 7, y + 4.4);
    ctx.lineTo(x + w - 7, y + 4.4);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(58, 38, 22, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 5, y + 3 + lidH * 0.5);
    ctx.lineTo(x + w - 5, y + 3 + lidH * 0.5);
    ctx.stroke();

    const tapeW = (w - 6) * Math.min(1, sealProgress01 * 1.25);
    const tapeY = y + h * 0.18;
    const tapeH = 10;
    ctx.fillStyle = meta.vestHex;
    ctx.fillRect(x + 3, tapeY, tapeW, tapeH);

    // 封箱胶带表面斜向微光泽
    if (tapeW > 14) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 3, tapeY, tapeW, tapeH);
      ctx.clip();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      const sealSheenX = x + 3 + tapeW * 0.42;
      ctx.beginPath();
      ctx.moveTo(sealSheenX, tapeY);
      ctx.lineTo(sealSheenX + 12, tapeY);
      ctx.lineTo(sealSheenX + 7, tapeY + tapeH);
      ctx.lineTo(sealSheenX - 5, tapeY + tapeH);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    if (sealProgress01 > 0.55) {
      ctx.save();
      ctx.translate(x + w * 0.72, y + h * 0.28);
      ctx.rotate(-0.2);
      ctx.strokeStyle = '#C62828';
      ctx.fillStyle = 'rgba(198, 40, 40, 0.14)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-5, 0.5);
      ctx.lineTo(-1.2, 4.2);
      ctx.lineTo(5.5, -3.5);
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
}

/**
 * 纯矢量无字漫画特效（替代粗糙文字浮标与 Emoji）
 */
export function drawComicVectorFx(
  ctx: CanvasRenderingContext2D,
  kind: 'anger_vein',
  x: number,
  y: number,
  progress01: number
): void {
  ctx.save();
  ctx.translate(x, y - progress01 * 14);
  const alpha = 1 - Math.pow(progress01, 1.7);
  ctx.globalAlpha = Math.max(0, alpha);

  if (kind === 'anger_vein') {
    // 撞臀哈气：纯矢量四弧漫画青筋符号 + 白色哈气气团
    const scale = 0.85 + Math.sin(progress01 * Math.PI) * 0.35;
    ctx.scale(scale, scale);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.arc(-10, 4, 6, 0, Math.PI * 2);
    ctx.arc(-4, 7, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    const drawCrossVein = (): void => {
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 2 + 0.25);
        ctx.beginPath();
        ctx.moveTo(3, 9);
        ctx.quadraticCurveTo(3, 3, 9, 3);
        ctx.stroke();
        ctx.restore();
      }
    };
    drawCrossVein();
    ctx.strokeStyle = '#D32F2F';
    ctx.lineWidth = 2.4;
    drawCrossVein();
  }

  ctx.restore();
}
