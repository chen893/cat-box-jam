import {
  BREED_META,
  type CatBreedId,
  type ContainerSkinId,
  type Direction,
} from '../core/types.ts';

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
  ctx.roundRect(x, y, w, h, radius);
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

export interface TrueCatDrawOptions {
  breed: CatBreedId;
  bodyLengthPx: number;
  bodyWidthPx: number;
  timeSec: number;
  phaseSeed: number;
  sleeping: boolean;
  paperBag: boolean;
  airplaneEarsAmount: number;
  stretchScaleX: number;
  buttWiggleOffsetPx: number;
  pawTucked: boolean;
  puffedUp: boolean;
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
    airplaneEarsAmount,
    stretchScaleX,
    buttWiggleOffsetPx,
    pawTucked,
    puffedUp,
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

  // 钻纸袋猫（套牛皮纸袋只露尾）
  if (paperBag) {
    const tailSwing = Math.sin(timeSec * 4.2 + phaseSeed) * (halfW * 0.36);
    ctx.strokeStyle = '#3D312A';
    ctx.lineWidth = Math.max(4.5, halfW * 0.32);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.82, 0);
    ctx.quadraticCurveTo(
      -halfL * 1.12,
      tailSwing * 0.6,
      -halfL * 1.24,
      tailSwing
    );
    ctx.stroke();

    ctx.fillStyle = '#C99B63';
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

    ctx.fillStyle = '#5A3918';
    ctx.font = `900 ${Math.round(halfW * 0.95)}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', -halfL * 0.08, 0);

    ctx.fillStyle = '#FFE082';
    ctx.beginPath();
    ctx.moveTo(halfL * 0.76, 0);
    ctx.lineTo(halfL * 0.48, -halfW * 0.32);
    ctx.lineTo(halfL * 0.48, halfW * 0.32);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
    return;
  }

  const meta = BREED_META[breed];

  // 1. 底部投影
  ctx.fillStyle = 'rgba(48, 32, 16, 0.15)';
  ctx.beginPath();
  ctx.ellipse(0, 3, halfL * 0.98, halfW * 0.95, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. 摆尾
  const tailFreq = sleeping ? 1.3 : 4.5;
  const tailSwing =
    Math.sin(timeSec * tailFreq + phaseSeed) * (halfW * (sleeping ? 0.18 : 0.44)) +
    buttWiggleOffsetPx * 0.8;
  const tailColor =
    breed === 'siamese' || breed === 'cow' || breed === 'void'
      ? meta.furAccentHex
      : meta.furBaseHex;

  ctx.strokeStyle = '#2B1E17';
  ctx.lineWidth = Math.max(6, halfW * 0.4);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-halfL * 0.78, buttWiggleOffsetPx * 0.5);
  ctx.quadraticCurveTo(
    -halfL * 1.12,
    tailSwing * 0.55,
    -halfL * 1.24,
    tailSwing
  );
  ctx.stroke();

  ctx.strokeStyle = tailColor;
  ctx.lineWidth = Math.max(3.6, halfW * 0.25);
  ctx.stroke();

  if (breed === 'orange') {
    ctx.strokeStyle = meta.furAccentHex;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-halfL * 1.06, tailSwing * 0.45, 2.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 3. 前爪姿态：农民揣 vs 探爪
  if (!pawTucked) {
    ctx.fillStyle = breed === 'siamese' ? meta.furAccentHex : meta.furBaseHex;
    ctx.strokeStyle = '#2B1E17';
    ctx.lineWidth = 1.6;
    for (const sy of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(
        halfL * 0.86,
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

  // 4. 梨形吐司猫身
  const rumpY = buttWiggleOffsetPx;
  ctx.fillStyle = meta.furBaseHex;
  ctx.strokeStyle = puffedUp ? '#D32F2F' : '#2B1E17';
  ctx.lineWidth = puffedUp ? 2.4 : 2.0;

  ctx.beginPath();
  ctx.moveTo(halfL * 0.96, 0);
  ctx.bezierCurveTo(
    halfL * 0.96,
    halfW * 0.78,
    halfL * 0.35,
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
    halfL * 0.35,
    -halfW * 0.82,
    halfL * 0.96,
    -halfW * 0.78,
    halfL * 0.96,
    0
  );
  ctx.closePath();
  ctx.fill();

  // 5. 真猫品种头臀斑纹 + 针织小肚兜
  ctx.save();
  ctx.clip();

  if (breed === 'calico') {
    ctx.fillStyle = '#E67A32';
    ctx.beginPath();
    ctx.arc(halfL * 0.62, -halfW * 0.55, halfW * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#332C29';
    ctx.beginPath();
    ctx.arc(-halfL * 0.62, halfW * 0.48 + rumpY, halfW * 0.58, 0, Math.PI * 2);
    ctx.fill();
  } else if (breed === 'cow') {
    ctx.fillStyle = meta.furAccentHex;
    ctx.beginPath();
    ctx.arc(halfL * 0.72, -halfW * 0.42, halfW * 0.46, 0, Math.PI * 2);
    ctx.arc(halfL * 0.72, halfW * 0.42, halfW * 0.46, 0, Math.PI * 2);
    ctx.arc(-halfL * 0.68, rumpY, halfW * 0.54, 0, Math.PI * 2);
    ctx.fill();
  } else if (breed === 'siamese') {
    ctx.fillStyle = meta.furAccentHex;
    ctx.beginPath();
    ctx.ellipse(halfL * 0.74, 0, halfW * 0.46, halfW * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (breed === 'orange') {
    ctx.strokeStyle = meta.furAccentHex;
    ctx.lineWidth = 2.2;
    for (const sy of [-0.26, 0, 0.26]) {
      ctx.beginPath();
      ctx.moveTo(halfL * 0.48, sy * halfW);
      ctx.lineTo(halfL * 0.68, sy * halfW);
      ctx.stroke();
    }
  }

  const vestX = -halfL * 0.52;
  const vestW = halfL * 0.86;
  ctx.fillStyle = meta.vestHex;
  roundRectPath(ctx, vestX, -halfW * 1.05, vestW, halfW * 2.1, 6);
  ctx.fill();

  ctx.strokeStyle = meta.vestDarkHex;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(vestX, -halfW * 1.05);
  ctx.lineTo(vestX, halfW * 1.05);
  ctx.moveTo(vestX + vestW, -halfW * 1.05);
  ctx.lineTo(vestX + vestW, halfW * 1.05);
  ctx.stroke();

  drawVestIcon(
    ctx,
    meta.vestIcon,
    vestX + vestW * 0.5,
    rumpY * 0.35,
    Math.min(vestW * 0.36, halfW * 0.46)
  );

  ctx.restore();

  ctx.strokeStyle = puffedUp ? '#C62828' : '#2B1E17';
  ctx.lineWidth = puffedUp ? 2.4 : 1.9;
  ctx.beginPath();
  ctx.moveTo(halfL * 0.96, 0);
  ctx.bezierCurveTo(
    halfL * 0.96,
    halfW * 0.78,
    halfL * 0.35,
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
    halfL * 0.35,
    -halfW * 0.82,
    halfL * 0.96,
    -halfW * 0.78,
    halfL * 0.96,
    0
  );
  ctx.closePath();
  ctx.stroke();

  // 6. 猫耳（支持折飞机耳）
  const earBaseX = halfL * 0.48;
  const earSpreadY = halfW * 0.58;
  const earColor =
    breed === 'siamese' || breed === 'cow' || breed === 'void'
      ? meta.furAccentHex
      : meta.furBaseHex;

  for (const sy of [-1, 1] as const) {
    ctx.save();
    ctx.translate(earBaseX, sy * earSpreadY);
    const flattenAngle = sy * (0.35 + airplaneEarsAmount * 1.05);
    ctx.rotate(flattenAngle);

    ctx.fillStyle = earColor;
    ctx.strokeStyle = '#2B1E17';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-5, 0);
    ctx.lineTo(4, sy * 9.5);
    ctx.lineTo(6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FF9EBB';
    ctx.beginPath();
    ctx.moveTo(-2, sy * 1.2);
    ctx.lineTo(3, sy * 6.5);
    ctx.lineTo(4, sy * 1.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 7. 猫眼、粉鼻与胡须
  const eyeX = halfL * 0.68;
  const eyeOffsetY = halfW * 0.3;
  const isBlinking =
    !sleeping && Math.sin(timeSec * 1.9 + phaseSeed * 2.3) > 0.975;

  for (const sy of [-1, 1] as const) {
    const ey = sy * eyeOffsetY;
    if (sleeping || isBlinking) {
      ctx.strokeStyle = breed === 'void' || breed === 'siamese' ? '#FFF8E7' : '#2B1E17';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(eyeX, ey, 3.2, -0.35 * Math.PI, 0.35 * Math.PI);
      ctx.stroke();
    } else if (airplaneEarsAmount > 0.25) {
      ctx.strokeStyle = breed === 'void' ? '#FFE259' : '#2B1E17';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(eyeX - 2.5, ey - sy * 3);
      ctx.lineTo(eyeX + 2.5, ey);
      ctx.lineTo(eyeX - 2.5, ey + sy * 3);
      ctx.stroke();
    } else {
      ctx.fillStyle = meta.eyeHex;
      ctx.beginPath();
      ctx.arc(eyeX, ey, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1B1410';
      ctx.beginPath();
      ctx.ellipse(eyeX + 0.6, ey, 1.9, 1.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = '#FF7B9C';
  ctx.beginPath();
  ctx.arc(halfL * 0.86, 0, 2.3, 0, Math.PI * 2);
  ctx.fill();

  if (airplaneEarsAmount > 0.25) {
    ctx.fillStyle = '#EF5350';
    ctx.beginPath();
    ctx.ellipse(halfL * 0.78, 0, 3.2, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(43, 30, 23, 0.55)';
  ctx.lineWidth = 1.1;
  for (const sy of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(halfL * 0.74, sy * halfW * 0.52);
    ctx.lineTo(halfL * 0.82, sy * halfW * 0.92);
    ctx.moveTo(halfL * 0.64, sy * halfW * 0.56);
    ctx.lineTo(halfL * 0.66, sy * halfW * 0.96);
    ctx.stroke();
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
  const kick = Math.sin(progress01 * Math.PI * 5) * 5;
  const scale = 1 - progress01 * 0.55;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.fillStyle = meta.furBaseHex;
  ctx.strokeStyle = '#2B1E17';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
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
    ctx.strokeStyle = '#2B1E17';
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
}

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
  } = opts;
  const meta = BREED_META[color];

  ctx.save();

  let bodyFill = '#D5A56A';
  let innerDark = '#4A311B';
  let rimStroke = '#78502B';

  if (skin === 'torn_shoebox') {
    bodyFill = '#C85A48';
    innerDark = '#3B1D18';
    rimStroke = '#6E2A1E';
  } else if (skin === 'open_laptop') {
    bodyFill = '#CFD6DE';
    innerDark = '#232931';
    rimStroke = '#596573';
  } else if (skin === 'air_fryer') {
    bodyFill = '#373D47';
    innerDark = '#181B20';
    rimStroke = '#121519';
  } else if (skin === 'supermarket_bag') {
    bodyFill = '#FFF6E8';
    innerDark = '#524438';
    rimStroke = '#D96B52';
  }

  if (isActive && sealProgress01 <= 0.05) {
    if (skin === 'open_laptop') {
      ctx.fillStyle = '#434C59';
      roundRectPath(ctx, x + 4, y - 10, w - 8, 14, 4);
      ctx.fill();
      ctx.fillStyle = '#8CE8FF';
      roundRectPath(ctx, x + 10, y - 7, w - 20, 8, 2);
      ctx.fill();
    } else if (skin === 'supermarket_bag') {
      ctx.strokeStyle = '#E57373';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x + w * 0.22, y + 2, 9, Math.PI, 0);
      ctx.arc(x + w * 0.78, y + 2, 9, Math.PI, 0);
      ctx.stroke();
    } else if (skin !== 'air_fryer') {
      ctx.fillStyle = skin === 'torn_shoebox' ? '#DF7462' : '#E3B882';
      ctx.strokeStyle = rimStroke;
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
    }
  }

  ctx.fillStyle = bodyFill;
  ctx.strokeStyle = rimStroke;
  ctx.lineWidth = isActive ? 2.4 : 1.8;
  roundRectPath(ctx, x, y, w, h, skin === 'air_fryer' ? 14 : 9);
  ctx.fill();
  ctx.stroke();

  if (skin === 'air_fryer') {
    ctx.fillStyle = '#B0BEC5';
    roundRectPath(ctx, x + w * 0.42, y + h - 14, w * 0.16, 10, 4);
    ctx.fill();
  } else if (skin === 'open_laptop') {
    ctx.fillStyle = 'rgba(35, 41, 49, 0.22)';
    for (let kx = x + 10; kx < x + w - 14; kx += 11) {
      ctx.fillRect(kx, y + h - 12, 8, 5);
    }
  }

  if (sealProgress01 < 0.5) {
    const mouthH = Math.max(16, h * 0.36);
    ctx.fillStyle = innerDark;
    roundRectPath(ctx, x + 6, y + 5, w - 12, mouthH, 5);
    ctx.fill();

    const eyePairs = Math.max(1, filled);
    const blink = Math.sin(timeSec * 3.1) > 0.95 ? 0.2 : 1;
    for (let i = 0; i < eyePairs; i++) {
      const slotX = x + 16 + ((w - 32) * (i + 0.5)) / Math.max(1, capacity);
      const ey = y + 5 + mouthH * 0.54;
      ctx.fillStyle = i < filled ? meta.eyeHex : 'rgba(255, 240, 153, 0.48)';
      ctx.beginPath();
      ctx.ellipse(slotX - 4, ey, 2.6, 2.4 * blink, 0, 0, Math.PI * 2);
      ctx.ellipse(slotX + 4, ey, 2.6, 2.4 * blink, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const compact = w < 108;
  const bandY = y + h * 0.46;
  const bandH = Math.max(18, h * 0.32);
  ctx.fillStyle = meta.vestHex;
  ctx.fillRect(x + 2, bandY, w - 4, bandH);

  drawVestIcon(
    ctx,
    meta.vestIcon,
    x + (compact ? 13 : 18),
    bandY + bandH * 0.5,
    compact ? 5.8 : 7.5
  );

  const dotRadius = compact ? 3.3 : 5.0;
  const dotAreaStart = x + (compact ? 25 : 34);
  const reservedRight = compact ? 24 : 34;
  const dotSpacing = Math.min(
    compact ? 9.2 : 17,
    (w - (dotAreaStart - x) - reservedRight) / Math.max(1, capacity)
  );
  for (let k = 0; k < capacity; k++) {
    const dx = dotAreaStart + k * dotSpacing + dotRadius;
    const dy = bandY + bandH * 0.5;
    ctx.fillStyle = k < filled ? '#FFFFFF' : 'rgba(0, 0, 0, 0.28)';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = compact ? 1.2 : 1.5;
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
    ctx.fillStyle = skin === 'torn_shoebox' ? '#D96B59' : '#DFB278';
    roundRectPath(ctx, x + 3, y + 3, w - 6, h * 0.44, 6);
    ctx.fill();

    const tapeW = (w - 6) * Math.min(1, sealProgress01 * 1.25);
    ctx.fillStyle = meta.vestHex;
    ctx.fillRect(x + 3, y + h * 0.18, tapeW, 10);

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

  ctx.shadowColor = 'rgba(34, 22, 12, 0.28)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;

  // 精致圆润白手套食指点按轮廓
  ctx.fillStyle = '#FFFDF9';
  ctx.strokeStyle = '#2B211B';
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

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
  ctx.fill();
  ctx.stroke();

  // 手背暖橙袖口装饰带 + 迷你猫肉垫徽章
  ctx.shadowColor = 'transparent';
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
