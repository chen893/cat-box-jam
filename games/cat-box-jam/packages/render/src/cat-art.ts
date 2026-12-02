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
  r: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#FFFFFF';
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
  sleeping: boolean;
  paperBag: boolean;
  taped?: boolean;
  airplaneEarsAmount: number;
  stretchScaleX: number;
  buttWiggleOffsetPx: number;
  pawTucked: boolean;
  puffedUp: boolean;
  rotationAngleRad?: number;
  /** 当前盘面无阻挡且可直接点按出发的猫咪：柔和轮廓提亮 */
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
    sleeping,
    paperBag,
    taped = false,
    airplaneEarsAmount,
    stretchScaleX,
    buttWiggleOffsetPx,
    pawTucked,
    puffedUp,
    rotationAngleRad = 0,
    isClearPlayable = false,
  } = opts;

  ctx.save();

  const breatheRate = sleeping ? 1.6 : 2.9;
  const breatheAmp = sleeping ? 0.036 : 0.024;
  const breathe = 1 + Math.sin(timeSec * breatheRate + phaseSeed) * breatheAmp;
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

  // 钻纸袋猫（套牛皮纸袋只露尾）
  if (paperBag) {
    // 统一世界下方暖棕接地投影
    ctx.fillStyle = 'rgba(58, 38, 22, 0.16)';
    ctx.beginPath();
    ctx.ellipse(shadowDx, shadowDy, halfL * 0.96, halfW * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();

    // 贴近臀侧的自然卷曲弧尾：严格限制在 -halfL * 1.03 且含描边不越过 -bodyLengthPx * 0.50
    const bagTailW = Math.max(4.5, halfW * 0.3);
    const bagTailMaxX = Math.min(
      halfL * 1.03,
      bodyLengthPx * 0.5 - bagTailW * 0.5 - 0.5
    );
    const tailSwing = Math.sin(timeSec * 4.2 + phaseSeed) * (halfW * 0.24);
    ctx.strokeStyle = CAT_STROKE_COCOA;
    ctx.lineWidth = bagTailW;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.8, 0);
    ctx.quadraticCurveTo(
      -bagTailMaxX,
      halfW * 0.24 + tailSwing * 0.55,
      -Math.min(halfL * 0.94, bagTailMaxX * 0.96),
      halfW * 0.62 + tailSwing * 0.75
    );
    ctx.stroke();

    const bagGradX = sinA * halfL * 0.65;
    const bagGradY = cosA * halfW * 0.9;
    const bagGrad = ctx.createLinearGradient(-bagGradX, -bagGradY, bagGradX, bagGradY);
    bagGrad.addColorStop(0, '#D6AA72');
    bagGrad.addColorStop(0.5, '#C99B63');
    bagGrad.addColorStop(1, '#B8884E');

    ctx.fillStyle = bagGrad;
    ctx.strokeStyle = '#755029';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(halfL * 0.92, -halfW * 0.82);
    ctx.lineTo(halfL * 0.98, 0);
    ctx.lineTo(halfL * 0.92, halfW * 0.82);
    ctx.lineTo(-halfL * 0.86, halfW * 0.88);
    const teeth = 5;
    for (let i = teeth; i >= 0; i--) {
      const ty = -halfW * 0.88 + (i / teeth) * (halfW * 1.76);
      const tx = -halfL * 0.86 + (i % 2 === 0 ? 4 : -2);
      ctx.lineTo(tx, ty);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(92, 58, 24, 0.32)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.6, -halfW * 0.48);
    ctx.lineTo(halfL * 0.72, -halfW * 0.44);
    ctx.moveTo(-halfL * 0.6, halfW * 0.48);
    ctx.lineTo(halfL * 0.72, halfW * 0.44);
    ctx.stroke();

    // 纸袋问号自身锚点回正，确保四向朝向永远端正
    ctx.save();
    ctx.translate(-halfL * 0.08, 0);
    ctx.rotate(-(rotationAngleRad ?? 0));
    ctx.fillStyle = '#5A3918';
    ctx.font = `900 ${Math.round(halfW * 0.96)}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 0.5);
    ctx.restore();

    // 提亮纸袋猫方向箭头：亮奶金底 + 暖棕描边，深浅棋盘均一眼辨认朝向
    ctx.fillStyle = '#FFF3A8';
    ctx.strokeStyle = '#5C3816';
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(halfL * 0.8, 0);
    ctx.lineTo(halfL * 0.44, -halfW * 0.36);
    ctx.lineTo(halfL * 0.44, halfW * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
    return;
  }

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

  // 2. 贴近臀侧的自然卷曲弧尾（控制点与终点不超过 -halfL * 1.03，含描边严格在 -bodyLengthPx * 0.50 内）
  const tailFreq = sleeping ? 1.3 : 4.5;
  const tailSwing =
    Math.sin(timeSec * tailFreq + phaseSeed) * (halfW * (sleeping ? 0.14 : 0.28)) +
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

  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = puffedUp ? '#D32F2F' : CAT_STROKE_COCOA;
  ctx.lineWidth = puffedUp ? 2.4 : 2.0;
  traceBodyPath();
  ctx.fill();

  // 当前无阻挡可出发猫柔和暖金轮廓提亮（极轻克制，一眼扫出可点猫不杂乱）
  if (isClearPlayable && !sleeping && !taped && !puffedUp) {
    const glowPulse = 0.52 + 0.24 * Math.sin(timeSec * 4.2 + phaseSeed);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 245, 200, ${glowPulse.toFixed(2)})`;
    ctx.lineWidth = 4.6;
    ctx.lineJoin = 'round';
    traceBodyPath();
    ctx.stroke();
    ctx.restore();
  }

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
  if (!sleeping && airplaneEarsAmount < 0.05 && timeSec > 0) {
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

  // 7. 猫眼（睡猫弯月眠眼 vs 清醒猫轻盈短平瞬眨 + 纯白高光点 Catchlight）、粉鼻与胡须
  const eyeOffsetY = halfW * 0.3;

  let blinkClose01 = 0;
  if (!sleeping && timeSec > 0) {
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
    if (sleeping) {
      // 睡猫：舒展弯月闭合眠眼
      ctx.strokeStyle =
        breed === 'void' || breed === 'siamese' ? '#FFF8E7' : CAT_STROKE_COCOA;
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(eyeX, ey, 3.2, -0.35 * Math.PI, 0.35 * Math.PI);
      ctx.stroke();
    } else if (airplaneEarsAmount > 0.25) {
      ctx.strokeStyle = breed === 'void' ? '#FFE259' : CAT_STROKE_COCOA;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(eyeX - 2.5, ey - sy * 3);
      ctx.lineTo(eyeX + 2.5, ey);
      ctx.lineTo(eyeX - 2.5, ey + sy * 3);
      ctx.stroke();
    } else if (blinkClose01 > 0.68) {
      // 清醒猫偶发眨眼：极轻盈短平微弧，与睡猫弯月眼清晰区分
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

  // 快递胶带封印（Lv.21+ 机关：橙色交叉封箱胶带贴在猫背上，封满任意 1 箱即全部撕开）
  if (taped) {
    const tapeCx = -halfL * 0.12;
    const tapeCy = buttWiggleOffsetPx * 0.35;
    const tapeLen = Math.min(halfL * 1.12, halfW * 2.05);
    const tapeThickness = Math.max(5.5, halfW * 0.34);

    ctx.save();
    ctx.translate(tapeCx, tapeCy);
    for (const angle of [0.68, -0.68] as const) {
      ctx.save();
      ctx.rotate(angle);
      ctx.fillStyle = 'rgba(245, 138, 36, 0.93)';
      ctx.strokeStyle = '#6A3812';
      ctx.lineWidth = 1.3;
      roundRectPath(
        ctx,
        -tapeLen * 0.5,
        -tapeThickness * 0.5,
        tapeLen,
        tapeThickness,
        2
      );
      ctx.fill();
      ctx.stroke();
      // 胶带中心反光高光丝
      ctx.fillStyle = 'rgba(255, 245, 214, 0.44)';
      ctx.fillRect(
        -tapeLen * 0.42,
        -tapeThickness * 0.2,
        tapeLen * 0.84,
        tapeThickness * 0.24
      );
      ctx.restore();
    }

    // 胶带中心小圆封签
    ctx.fillStyle = '#FFF6DF';
    ctx.strokeStyle = '#6A3812';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(3.2, tapeThickness * 0.42), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * 盲盒传送带（Lv.26+ 机关）：第 3 个及以后的待入场快递箱以牛皮纸封箱盲盒呈现，隐藏颜色直到前进至下一顺位
 */
export function drawMysteryBlindBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  ctx.save();
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, '#D8B484');
  grad.addColorStop(1, '#BC915D');

  ctx.fillStyle = grad;
  ctx.strokeStyle = '#5C3F23';
  ctx.lineWidth = 1.8;
  roundRectPath(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();

  // 顶部翻盖中缝与斜向封箱胶带
  ctx.fillStyle = 'rgba(244, 152, 58, 0.85)';
  ctx.fillRect(x + 2, y + h * 0.26, w - 4, Math.max(5, h * 0.14));

  ctx.strokeStyle = 'rgba(92, 63, 35, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.5, y + 2);
  ctx.lineTo(x + w * 0.5, y + h * 0.26);
  ctx.stroke();

  // 中央简洁 "?" 徽章
  const badgeR = Math.min(w, h) * 0.24;
  const cx = x + w * 0.5;
  const cy = y + h * 0.62;
  ctx.fillStyle = '#FFF7E8';
  ctx.strokeStyle = '#6D4826';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, badgeR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#5C3F23';
  ctx.font = `900 ${Math.max(12, Math.round(badgeR * 1.35))}px "PingFang SC", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', cx, cy + 1);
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
  } = opts;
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

  if (isActive && sealProgress01 <= 0.05) {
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
      ctx.fillStyle = palette.flapFill;
      ctx.strokeStyle = palette.rimStroke;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y + 10);
      ctx.lineTo(x - 8, y - 2);
      ctx.lineTo(x + w * 0.28, y - 2);
      ctx.lineTo(x + w * 0.3, y + 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x + w, y + 10);
      ctx.lineTo(x + w + 8, y - 2);
      ctx.lineTo(x + w * 0.72, y - 2);
      ctx.lineTo(x + w * 0.7, y + 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 纸箱/鞋盒顶部翻盖内折微高光
      ctx.strokeStyle = palette.topHighlight;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x - 5.5, y - 0.5);
      ctx.lineTo(x + w * 0.26, y - 0.5);
      ctx.moveTo(x + w * 0.74, y - 0.5);
      ctx.lineTo(x + w + 5.5, y - 0.5);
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
    // 破角运动鞋盒专属微细节：盒盖压痕线 + 左下圆形透气孔金属环 + 右侧极简尺码标贴 + 左上破角折痕
    ctx.fillStyle = 'rgba(72, 22, 14, 0.16)';
    ctx.fillRect(x, y, w, 7);
    ctx.strokeStyle = 'rgba(255, 240, 228, 0.34)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x + 3, y + 6.8);
    ctx.lineTo(x + w - 3, y + 6.8);
    ctx.stroke();

    // 左上破角折痕（与「破角运动鞋盒」名称呼应）
    ctx.fillStyle = '#F5DFC9';
    ctx.beginPath();
    ctx.moveTo(x + 1, y + 1);
    ctx.lineTo(x + (isActive ? 13 : 9), y + 1);
    ctx.lineTo(x + 1, y + (isActive ? 11 : 8));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(110, 42, 30, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + (isActive ? 13 : 9), y + 1);
    ctx.lineTo(x + 1, y + (isActive ? 11 : 8));
    ctx.stroke();

    // 底部左侧经典白色透气孔金属环 + 右侧极简白色鞋码贴
    const grommetR = isActive ? 4.4 : 3.2;
    const grommetX = x + (isActive ? 16 : 11);
    const grommetY = y + h - (isActive ? 9 : 7.5);
    ctx.fillStyle = '#FFF7EE';
    ctx.strokeStyle = '#6E2A1E';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(grommetX, grommetY, grommetR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#4A241E';
    ctx.beginPath();
    ctx.arc(grommetX, grommetY, grommetR * 0.45, 0, Math.PI * 2);
    ctx.fill();

    if (isActive) {
      const tagW = 24;
      const tagH = 10;
      const tagX = x + w - tagW - 8;
      const tagY = y + h - 13.5;
      ctx.fillStyle = '#FFF9F0';
      roundRectPath(ctx, tagX, tagY, tagW, tagH, 2.5);
      ctx.fill();
      ctx.fillStyle = '#A84836';
      ctx.fillRect(tagX + 3.5, tagY + 2.5, 11, 1.8);
      ctx.fillRect(tagX + 3.5, tagY + 5.8, 16, 1.5);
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

  // 封口内壁渐变暗影 + 未满时探出发光猫眼
  if (sealProgress01 < 0.5) {
    const mouthX = x + 6;
    const mouthY = y + 5;
    const mouthW = w - 12;
    const mouthH = Math.max(16, h * 0.36);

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

    const eyePairs = Math.max(1, filled);
    const colorPhase = BOX_EYE_COLOR_PHASE[color];
    for (let i = 0; i < eyePairs; i++) {
      const slotX =
        filled === 0
          ? x + w * 0.5
          : x + 16 + ((w - 32) * (i + 0.5)) / Math.max(1, capacity);
      const ey = mouthY + mouthH * 0.54;
      const blinkSeed = phaseOffset * 2.17 + colorPhase + i * 1.43;
      const blinkPeriod = 3.9 + Math.abs(Math.sin(blinkSeed * 1.31)) * 1.8;
      const initialPhase =
        Math.abs(Math.cos(blinkSeed * 2.07)) * (blinkPeriod - 0.45);
      const blinkLocal = (timeSec + initialPhase) % blinkPeriod;
      const blink = timeSec > 0 && blinkLocal > blinkPeriod - 0.16 ? 0.22 : 1;

      ctx.fillStyle = i < filled ? meta.eyeHex : 'rgba(255, 240, 153, 0.48)';
      ctx.beginPath();
      ctx.ellipse(slotX - 4, ey, 2.6, 2.4 * blink, 0, 0, Math.PI * 2);
      ctx.ellipse(slotX + 4, ey, 2.6, 2.4 * blink, 0, 0, Math.PI * 2);
      ctx.fill();

      if (blink > 0.5 && i < filled) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        ctx.arc(slotX - 4.7, ey - 0.8, 0.85, 0, Math.PI * 2);
        ctx.arc(slotX + 3.3, ey - 0.8, 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 同色封箱胶带（保持高对比纯色底 + 克制半透明斜向微光泽，绝不干扰图标/容量点/数字）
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
  kind: 'anger_vein' | 'wake_spark' | 'peek_star',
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
  } else if (kind === 'wake_spark') {
    // 睡猫惊醒：纯矢量三道琥珀惊叹光芒线
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    const rays = [
      [-9, -2, -15, -11],
      [0, -4, 0, -15],
      [9, -2, 15, -11],
    ] as const;
    for (const [x1, y1, x2, y2] of rays) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.strokeStyle = '#EF6C00';
    ctx.lineWidth = 2.4;
    for (const [x1, y1, x2, y2] of rays) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  } else {
    // 纸袋猫探头亮色：四角星芒闪烁
    const drawStar = (sx: number, sy: number, r: number, fill: string): void => {
      ctx.fillStyle = fill;
      ctx.strokeStyle = '#2B211B';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? r : r * 0.38;
        const ang = (i * Math.PI) / 4;
        const px = sx + Math.cos(ang) * rad;
        const py = sy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };
    drawStar(0, -4, 9, '#FFD54F');
    drawStar(12, 3, 5.5, '#FFF59D');
  }

  ctx.restore();
}

/**
 * 首玩动态交互指引：精致矢量猫爪白手套点击光标 + 双层水波纹扩散环
 */
export function drawVectorGuideHand(
  ctx: CanvasRenderingContext2D,
  targetX: number,
  targetY: number,
  cycle01: number,
  slideDir: Direction
): void {
  const isPressing = cycle01 >= 0.18 && cycle01 <= 0.58;
  const pressDepth = isPressing
    ? Math.sin(((cycle01 - 0.18) / 0.4) * Math.PI)
    : 0;

  // 触点双层金色扩散涟漪环
  if (cycle01 >= 0.2) {
    const rippleT = Math.min(1, (cycle01 - 0.2) / 0.65);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 193, 7, ${(1 - rippleT) * 0.9})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(targetX, targetY, 8 + rippleT * 24, 0, Math.PI * 2);
    ctx.stroke();

    if (rippleT > 0.2) {
      const r2 = (rippleT - 0.2) / 0.8;
      ctx.strokeStyle = `rgba(224, 109, 27, ${(1 - r2) * 0.75})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(targetX, targetY, 6 + r2 * 16, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 按下后顺着猫咪头部朝向轻微前推暗示“沿头溜出”
  let nudgeX = 0;
  let nudgeY = 0;
  if (cycle01 > 0.35 && cycle01 < 0.78) {
    const glide = Math.sin(((cycle01 - 0.35) / 0.43) * Math.PI) * 10;
    if (slideDir === 'left') nudgeX = -glide;
    else if (slideDir === 'right') nudgeX = glide;
    else if (slideDir === 'up') nudgeY = -glide;
    else nudgeY = glide;
  }

  const lift = (1 - pressDepth) * 9;
  const scale = 1 - pressDepth * 0.1;

  ctx.save();
  ctx.translate(targetX + nudgeX + 6, targetY + nudgeY + 8 + lift * 0.6);
  ctx.rotate(-0.38);
  ctx.scale(scale, scale);

  const traceGloveOutline = (): void => {
    ctx.beginPath();
    // 食指指尖在局部 (0, -10) 附近指向触点
    ctx.moveTo(-4, -12);
    ctx.arc(0, -12, 4.4, Math.PI, 0, false);
    ctx.lineTo(4.4, 2);
    // 其余三指收拢圆弧
    ctx.arc(7.8, 3, 3.4, Math.PI, 0, false);
    ctx.arc(14.2, 5, 3.2, Math.PI, 0, false);
    ctx.lineTo(17.4, 13);
    ctx.quadraticCurveTo(17, 23, 6, 24);
    ctx.lineTo(-3, 24);
    ctx.quadraticCurveTo(-11, 22, -11, 11);
    // 大拇指侧展
    ctx.lineTo(-14, 5);
    ctx.arc(-11.5, 2.5, 3.5, 0.8 * Math.PI, -0.2 * Math.PI, false);
    ctx.lineTo(-4, 2);
    ctx.closePath();
  };

  // 手套下方柔和半透明暖棕轮廓投影（零 shadowBlur 高开销）
  ctx.save();
  ctx.translate(0, 3);
  ctx.fillStyle = 'rgba(58, 38, 22, 0.22)';
  traceGloveOutline();
  ctx.fill();
  ctx.restore();

  // 精致圆润白手套食指点按轮廓
  ctx.fillStyle = '#FFFDF9';
  ctx.strokeStyle = '#2B211B';
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  traceGloveOutline();
  ctx.fill();
  ctx.stroke();

  // 手背暖橙袖口装饰带 + 迷你猫肉垫徽章
  ctx.fillStyle = '#E06D1B';
  roundRectPath(ctx, -7, 19, 18, 6, 3);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FF8FA3';
  ctx.beginPath();
  ctx.arc(3, 12, 3.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
