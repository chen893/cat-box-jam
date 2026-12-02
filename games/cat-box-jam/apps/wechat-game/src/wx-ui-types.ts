import { roundRectPath } from '@cat-box-jam/render';

export const WX_FONT_FAMILY =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

export const WX_INK = '#4A2E1B';
export const WX_INK_DEEP = '#362012';

export function wxFont(weight: number, sizePx: number): string {
  return `${weight} ${sizePx}px ${WX_FONT_FAMILY}`;
}

export interface HitRect {
  x: number;
  y: number;
  w: number;
  h: number;
  action: () => void;
}

/**
 * 统一暖阳绘本纸面背景（柔暖中心光晕，告别死板平色）
 */
export function drawWarmStudioBg(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): void {
  const grad = ctx.createRadialGradient(
    w * 0.5,
    h * 0.24,
    Math.min(w, h) * 0.06,
    w * 0.5,
    h * 0.44,
    Math.max(w, h) * 0.85
  );
  grad.addColorStop(0, '#FFF8EA');
  grad.addColorStop(0.58, '#F2E4CA');
  grad.addColorStop(1, '#E3CEAA');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

export type TactilePillVariant =
  | 'cream'
  | 'primary'
  | 'danger'
  | 'muted'
  | 'soft'
  | 'sky'
  | 'peach'
  | 'sunny'
  | 'mint'
  | 'pink';

/**
 * 「瓦楞纸箱 × 软糖」立体厚边游戏按钮（2px 深可可描边 + 实体 3.5px 厚度底座 + 顶缘高光弧）
 */
export function drawTactilePill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  variant: TactilePillVariant = 'cream',
  disabled = false
): void {
  ctx.save();
  if (disabled) {
    ctx.globalAlpha = 0.52;
  }

  let topColor = '#FFFEFA';
  let botColor = '#F5E5CB';
  let borderColor = WX_INK;
  let ledgeColor = '#B38D5F';
  let ledgePx = 3;

  switch (variant) {
    case 'primary':
      topColor = '#FF9C42';
      botColor = '#E66E1A';
      borderColor = WX_INK;
      ledgeColor = '#943904';
      ledgePx = 4;
      break;
    case 'danger':
      topColor = '#FFF0F0';
      botColor = '#FFD4D4';
      borderColor = '#A61C1C';
      ledgeColor = '#A61C1C';
      ledgePx = 3;
      break;
    case 'muted':
      topColor = '#F6ECDC';
      botColor = '#E9D9BF';
      borderColor = '#9B7D5E';
      ledgeColor = '#B89B78';
      ledgePx = 2.5;
      break;
    case 'soft':
      topColor = 'rgba(255, 252, 245, 0.9)';
      botColor = 'rgba(246, 234, 214, 0.9)';
      borderColor = '#8E6D4C';
      ledgeColor = 'rgba(138, 104, 68, 0.35)';
      ledgePx = 2;
      break;
    case 'sky':
      topColor = '#EFF8FF';
      botColor = '#D4ECFF';
      borderColor = WX_INK;
      ledgeColor = '#6FA2C8';
      ledgePx = 3;
      break;
    case 'peach':
      topColor = '#FFF4EA';
      botColor = '#FFDFC0';
      borderColor = WX_INK;
      ledgeColor = '#C48853';
      ledgePx = 3;
      break;
    case 'sunny':
      topColor = '#FFFBE6';
      botColor = '#FFE699';
      borderColor = WX_INK;
      ledgeColor = '#C2952D';
      ledgePx = 3;
      break;
    case 'mint':
      topColor = '#EEF9F1';
      botColor = '#CDEED6';
      borderColor = WX_INK;
      ledgeColor = '#5BA370';
      ledgePx = 3;
      break;
    case 'pink':
      topColor = '#FFF0F3';
      botColor = '#FFD2DC';
      borderColor = WX_INK;
      ledgeColor = '#C77A8D';
      ledgePx = 3;
      break;
  }

  // 底部立体底座
  if (!disabled) {
    ctx.fillStyle = ledgeColor;
    roundRectPath(ctx, x, y + ledgePx, w, h, radius);
    ctx.fill();
  }

  // 主体渐变填充
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, topColor);
  grad.addColorStop(1, botColor);
  ctx.fillStyle = grad;
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.fill();

  // 顶部奶油月牙高光
  ctx.strokeStyle =
    variant === 'primary' ? 'rgba(255, 250, 224, 0.56)' : 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  const hiInset = Math.min(w * 0.25, Math.max(8, radius * 0.72));
  ctx.moveTo(x + hiInset, y + 2.2);
  ctx.lineTo(x + w - hiInset, y + 2.2);
  ctx.stroke();

  // 厚重深可可描边
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = variant === 'primary' ? 2.2 : 1.9;
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.stroke();

  ctx.restore();
}

export function drawCircleSurface(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  tint: 'cream' | 'gold' | 'red' = 'cream'
): void {
  ctx.save();
  const ledgeColor =
    tint === 'gold' ? '#A85408' : tint === 'red' ? '#8C2017' : '#B08A5D';
  ctx.fillStyle = ledgeColor;
  ctx.beginPath();
  ctx.arc(cx, cy + 3, r, 0, Math.PI * 2);
  ctx.fill();

  const grad = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  if (tint === 'gold') {
    grad.addColorStop(0, '#FFE382');
    grad.addColorStop(1, '#FFAD33');
  } else if (tint === 'red') {
    grad.addColorStop(0, '#FF7B6B');
    grad.addColorStop(1, '#E04638');
  } else {
    grad.addColorStop(0, '#FFFEFB');
    grad.addColorStop(1, '#F6E7CC');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // 顶缘反光弧
  ctx.strokeStyle =
    tint === 'red' ? 'rgba(255, 240, 236, 0.45)' : 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 2.2, -Math.PI * 0.78, -Math.PI * 0.22);
  ctx.stroke();

  ctx.strokeStyle = WX_INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * 居中焦糖丝带标头 + 破框大红关闭圆钮的游戏化厚卡弹窗外框
 */
export function drawGameModalFrame(
  ctx: CanvasRenderingContext2D,
  windowWidth: number,
  windowHeight: number,
  x: number,
  y: number,
  w: number,
  h: number,
  ribbonTitle: string,
  buttons: HitRect[],
  onClose?: () => void
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(36, 22, 12, 0.6)';
  ctx.fillRect(0, 0, windowWidth, windowHeight);

  // 厚重外投影 + 纸板底厚
  ctx.fillStyle = 'rgba(34, 18, 6, 0.28)';
  roundRectPath(ctx, x, y + 9, w, h, 26);
  ctx.fill();

  ctx.fillStyle = '#7B532F';
  roundRectPath(ctx, x, y + 5, w, h, 26);
  ctx.fill();

  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, '#FFFDF8');
  grad.addColorStop(1, '#F8EBD4');
  ctx.fillStyle = grad;
  ctx.strokeStyle = WX_INK;
  ctx.lineWidth = 2.8;
  roundRectPath(ctx, x, y, w, h, 26);
  ctx.fill();
  ctx.stroke();

  // 顶缘高光
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(x + 24, y + 3);
  ctx.lineTo(x + w - 24, y + 3);
  ctx.stroke();

  // 居中破框焦糖丝带标头
  if (ribbonTitle) {
    ctx.font = wxFont(900, 17);
    const titleW = ctx.measureText(ribbonTitle).width;
    const ribW = Math.min(w - 64, Math.max(152, titleW + 46));
    const ribH = 38;
    const ribX = Math.round(x + (w - ribW) * 0.5);
    const ribY = y - 18;
    drawTactilePill(ctx, ribX, ribY, ribW, ribH, 19, 'primary', false);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(102, 36, 4, 0.65)';
    ctx.fillText(ribbonTitle, x + w * 0.5, ribY + ribH * 0.5 + 1.8);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(ribbonTitle, x + w * 0.5, ribY + ribH * 0.5 + 0.2);
  }

  // 右上破框红色立体关闭圆钮
  if (onClose) {
    const cr = 18;
    const cx = x + w - 8;
    const cy = y + 2;
    buttons.push({ x: cx - cr - 4, y: cy - cr - 4, w: (cr + 4) * 2, h: (cr + 4) * 2, action: onClose });
    drawCircleSurface(ctx, cx, cy, cr, 'red');
    drawIconCloseX(ctx, cx, cy, 15, '#FFFFFF');
  }
  ctx.restore();
}

export function drawModalCardFrame(
  ctx: CanvasRenderingContext2D,
  windowWidth: number,
  windowHeight: number,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  drawGameModalFrame(ctx, windowWidth, windowHeight, x, y, w, h, '', []);
}

export function drawModalCloseBtn(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  buttons: HitRect[],
  onClose: () => void
): void {
  const r = size * 0.5;
  buttons.push({ x: x - 4, y: y - 4, w: size + 8, h: size + 8, action: onClose });
  drawCircleSurface(ctx, x + r, y + r, r, 'red');
  drawIconCloseX(ctx, x + r, y + r, Math.round(size * 0.44), '#FFFFFF');
}

/**
 * 斜角「已领」印章（替代生硬文字标签）
 */
export function drawTiltedStamp(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text = '已领'
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.24);
  const sw = 44;
  const sh = 22;
  ctx.fillStyle = 'rgba(242, 252, 244, 0.94)';
  ctx.strokeStyle = '#2B8A44';
  ctx.lineWidth = 2;
  roundRectPath(ctx, -sw * 0.5, -sh * 0.5, sw, sh, 7);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#227538';
  ctx.font = wxFont(900, 11.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0.5);
  ctx.restore();
}

/* =========================================================================
   彩绘矢量图标集（24×24 坐标系居中缩放，暖深可可粗描边 + 饱满彩绘填色）
   ========================================================================= */

function withIcon24(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
  draw: () => void
): void {
  const s = size / 24;
  ctx.save();
  ctx.translate(cx - 12 * s, cy - 12 * s);
  ctx.scale(s, s);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.15;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  draw();
  ctx.restore();
}

export function drawIconHome(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 20,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.fillStyle = '#FFE0A6';
    ctx.beginPath();
    ctx.moveTo(4.5, 11.2);
    ctx.lineTo(12, 4.8);
    ctx.lineTo(19.5, 11.2);
    ctx.lineTo(19.5, 19.3);
    ctx.quadraticCurveTo(19.5, 20.8, 18, 20.8);
    ctx.lineTo(6, 20.8);
    ctx.quadraticCurveTo(4.5, 20.8, 4.5, 19.3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#E88438';
    ctx.beginPath();
    ctx.moveTo(9.5, 20.8);
    ctx.lineTo(9.5, 15.2);
    ctx.arc(12, 15.2, 2.5, Math.PI, 0, false);
    ctx.lineTo(14.5, 20.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(7.6, 8.3);
    ctx.lineTo(8.8, 5.1);
    ctx.lineTo(11.1, 7.0);
    ctx.moveTo(16.4, 8.3);
    ctx.lineTo(15.2, 5.1);
    ctx.lineTo(12.9, 7.0);
    ctx.stroke();
  });
}

export function drawIconRestart(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 19,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(12, 12, 7.2, -Math.PI * 0.85, Math.PI * 0.72, false);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4.4, 6.2);
    ctx.lineTo(4.6, 11.2);
    ctx.lineTo(9.6, 11.0);
    ctx.stroke();
  });
}

export function drawSpeakerIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  muted: boolean,
  size = 20
): void {
  withIcon24(ctx, cx, cy, size, WX_INK, () => {
    ctx.fillStyle = muted ? '#DFD4C4' : '#FFCB74';
    ctx.beginPath();
    ctx.moveTo(11, 5.2);
    ctx.lineTo(6.6, 9.2);
    ctx.lineTo(3.8, 9.2);
    ctx.quadraticCurveTo(2.6, 9.2, 2.6, 10.4);
    ctx.lineTo(2.6, 13.6);
    ctx.quadraticCurveTo(2.6, 14.8, 3.8, 14.8);
    ctx.lineTo(6.6, 14.8);
    ctx.lineTo(11, 18.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (muted) {
      ctx.strokeStyle = '#D93B3B';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(15.6, 9.2);
      ctx.lineTo(20.8, 14.4);
      ctx.moveTo(20.8, 9.2);
      ctx.lineTo(15.6, 14.4);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#E06D1B';
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.arc(12.2, 12, 4.4, -Math.PI * 0.34, Math.PI * 0.34);
      ctx.stroke();
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(12.2, 12, 7.6, -Math.PI * 0.36, Math.PI * 0.36);
      ctx.stroke();
    }
  });
}

export function drawIconBackChevron(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 17,
  color = WX_INK,
  flipRight = false
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    if (flipRight) {
      ctx.moveTo(9.2, 5.2);
      ctx.lineTo(15.8, 12);
      ctx.lineTo(9.2, 18.8);
    } else {
      ctx.moveTo(14.8, 5.2);
      ctx.lineTo(8.2, 12);
      ctx.lineTo(14.8, 18.8);
    }
    ctx.stroke();
  });
}

export function drawIconCloseX(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 15,
  color = '#FFFFFF'
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.moveTo(6, 6);
    ctx.lineTo(18, 18);
    ctx.moveTo(18, 6);
    ctx.lineTo(6, 18);
    ctx.stroke();
  });
}

export function drawIconUndo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 19,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.fillStyle = '#BEE4FF';
    ctx.beginPath();
    ctx.arc(12, 12, 9.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#1E6091';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(9.5, 7.4);
    ctx.lineTo(6.2, 10.6);
    ctx.lineTo(9.5, 13.8);
    ctx.moveTo(6.8, 10.6);
    ctx.lineTo(13.8, 10.6);
    ctx.arc(13.8, 14.4, 3.8, -Math.PI * 0.5, Math.PI * 0.5, false);
    ctx.lineTo(10.6, 18.2);
    ctx.stroke();
  });
}

export function drawIconEvacuate(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 19,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.fillStyle = '#FFD6A5';
    roundRectPath(ctx, 3, 14.2, 18, 6.4, 2.8);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#D9531E';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(8.5, 11.8);
    ctx.lineTo(8.5, 4.8);
    ctx.moveTo(6.0, 7.4);
    ctx.lineTo(8.5, 4.6);
    ctx.lineTo(11.0, 7.4);
    ctx.moveTo(15.5, 11.8);
    ctx.lineTo(15.5, 4.8);
    ctx.moveTo(13.0, 7.4);
    ctx.lineTo(15.5, 4.6);
    ctx.lineTo(18.0, 7.4);
    ctx.stroke();
  });
}

export function drawIconHint(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 19,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.fillStyle = '#FFE066';
    ctx.beginPath();
    ctx.arc(12, 9.4, 6.2, Math.PI * 0.78, Math.PI * 0.22, false);
    ctx.lineTo(15.2, 16.4);
    ctx.lineTo(8.8, 16.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#D4C2A8';
    roundRectPath(ctx, 9.2, 16.6, 5.6, 4.2, 1.8);
    ctx.fill();
    ctx.stroke();
  });
}

export function drawIconCalendarCheck(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 20,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.fillStyle = '#FFF4DC';
    roundRectPath(ctx, 3.2, 5, 17.6, 15.6, 3.2);
    ctx.fill();
    ctx.fillStyle = '#F26B5B';
    roundRectPath(ctx, 3.2, 5, 17.6, 5.2, 2.6);
    ctx.fill();
    roundRectPath(ctx, 3.2, 5, 17.6, 15.6, 3.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(8, 3.2);
    ctx.lineTo(8, 6.4);
    ctx.moveTo(16, 3.2);
    ctx.lineTo(16, 6.4);
    ctx.moveTo(3.2, 10.2);
    ctx.lineTo(20.8, 10.2);
    ctx.stroke();
    ctx.strokeStyle = '#2D8B55';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(8.4, 15);
    ctx.lineTo(10.9, 17.4);
    ctx.lineTo(15.8, 12.6);
    ctx.stroke();
  });
}

export function drawIconGiftBox(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 20,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.fillStyle = '#FFDF9E';
    roundRectPath(ctx, 4, 10, 16, 10.6, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F26B5B';
    roundRectPath(ctx, 2.8, 7, 18.4, 3.6, 1.4);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#D94534';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(12, 7.2);
    ctx.lineTo(12, 20.4);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.fillStyle = '#FF9278';
    ctx.beginPath();
    ctx.ellipse(9.2, 5.8, 2.6, 1.5, -0.35, 0, Math.PI * 2);
    ctx.ellipse(14.8, 5.8, 2.6, 1.5, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
}

export function drawIconLevelsGrid(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 22,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    const tiles: ReadonlyArray<[number, number, string]> = [
      [3.5, 3.5, '#FFE082'],
      [13.5, 3.5, '#FFB37C'],
      [3.5, 13.5, '#A5E0B5'],
      [13.5, 13.5, '#9ED8FA'],
    ];
    for (const [rx, ry, fill] of tiles) {
      ctx.fillStyle = fill;
      roundRectPath(ctx, rx, ry, 7, 7, 2);
      ctx.fill();
      ctx.stroke();
    }
  });
}

export function drawIconDailyStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 22,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.fillStyle = '#FFF2D6';
    roundRectPath(ctx, 3.5, 5, 17, 15.5, 3.2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(8, 3.2);
    ctx.lineTo(8, 6.2);
    ctx.moveTo(16, 3.2);
    ctx.lineTo(16, 6.2);
    ctx.moveTo(3.5, 9.8);
    ctx.lineTo(20.5, 9.8);
    ctx.stroke();
    ctx.fillStyle = '#FF922B';
    ctx.beginPath();
    ctx.arc(12, 15.2, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
}

export function drawIconBoxSkin(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 22,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.fillStyle = '#F0BE7C';
    ctx.beginPath();
    ctx.moveTo(3.8, 9.2);
    ctx.lineTo(12, 4.6);
    ctx.lineTo(20.2, 9.2);
    ctx.lineTo(20.2, 17.4);
    ctx.lineTo(12, 22);
    ctx.lineTo(3.8, 17.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(3.8, 9.2);
    ctx.lineTo(12, 13.8);
    ctx.lineTo(20.2, 9.2);
    ctx.moveTo(12, 13.8);
    ctx.lineTo(12, 22);
    ctx.stroke();
  });
}

export function drawIconPaw(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 22,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.fillStyle = '#FFB97A';
    ctx.beginPath();
    ctx.ellipse(12, 15.4, 5.2, 4.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FF8FA3';
    for (const [px, py] of [
      [6.5, 10.4],
      [10.1, 7.5],
      [14.1, 7.5],
      [17.5, 10.4],
    ] as const) {
      ctx.beginPath();
      ctx.arc(px, py, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  });
}

export function drawIconMedal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 19,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.fillStyle = '#EA6A47';
    ctx.beginPath();
    ctx.moveTo(8, 14.5);
    ctx.lineTo(6.5, 21.5);
    ctx.lineTo(12, 18.8);
    ctx.lineTo(17.5, 21.5);
    ctx.lineTo(16, 14.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFD166';
    ctx.beginPath();
    ctx.arc(12, 9.6, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFF4C8';
    ctx.beginPath();
    ctx.arc(12, 9.6, 3.1, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function drawIconFishTreat(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 24,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.fillStyle = '#FFBE47';
    ctx.beginPath();
    ctx.ellipse(10.2, 12, 6.8, 4.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(16.4, 12);
    ctx.lineTo(21.2, 7.6);
    ctx.lineTo(21.2, 16.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#FFF4D1';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(7.4, 9.6);
    ctx.quadraticCurveTo(10.5, 8.6, 13.5, 9.8);
    ctx.stroke();
    ctx.fillStyle = WX_INK;
    ctx.beginPath();
    ctx.arc(7.8, 11.4, 1.35, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function drawIconCamera(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 20,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.fillStyle = '#FFF2D6';
    roundRectPath(ctx, 3, 6.4, 18, 13.4, 3.4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F7C272';
    ctx.beginPath();
    ctx.moveTo(8.2, 6.4);
    ctx.lineTo(9.6, 4.0);
    ctx.lineTo(14.4, 4.0);
    ctx.lineTo(15.8, 6.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7CC9F2';
    ctx.beginPath();
    ctx.arc(12, 13.2, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#E85A4F';
    ctx.beginPath();
    ctx.arc(17.4, 9.4, 1.1, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function drawIconLockGold(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 16,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.beginPath();
    ctx.arc(12, 9.8, 4.4, Math.PI, 0, false);
    ctx.stroke();
    ctx.fillStyle = '#FFD166';
    roundRectPath(ctx, 5, 10.2, 14, 10.4, 2.8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = WX_INK;
    ctx.beginPath();
    ctx.arc(12, 15.2, 1.5, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function drawIconStampSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 18,
  maxed = false
): void {
  withIcon24(ctx, cx, cy, size, maxed ? WX_INK : '#7C5F47', () => {
    ctx.fillStyle = maxed ? '#FFF3DC' : 'rgba(255,250,242,0.85)';
    ctx.beginPath();
    ctx.arc(12, 12, 9.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = maxed ? '#D14038' : '#A9927C';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([2.4, 1.8]);
    ctx.beginPath();
    ctx.arc(12, 12, 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = maxed ? '#D14038' : '#A9927C';
    ctx.beginPath();
    ctx.ellipse(12, 13.6, 2.6, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const [px, py] of [
      [9.2, 10.4],
      [11, 9],
      [13, 9],
      [14.8, 10.4],
    ] as const) {
      ctx.beginPath();
      ctx.arc(px, py, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

export function drawIconPeekingCatOops(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale = 1
): void {
  ctx.save();
  ctx.translate(cx - 44 * scale, cy - 29 * scale);
  ctx.scale(scale, scale);
  ctx.strokeStyle = WX_INK;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 猫耳与猫头
  ctx.fillStyle = '#F6B25E';
  ctx.beginPath();
  ctx.moveTo(22, 32);
  ctx.lineTo(18, 15);
  ctx.lineTo(33, 24);
  ctx.moveTo(66, 32);
  ctx.lineTo(70, 15);
  ctx.lineTo(55, 24);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(44, 48, 25, Math.PI, 0, false);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 粉耳窝
  ctx.fillStyle = '#FFB3BA';
  ctx.beginPath();
  ctx.moveTo(23, 28);
  ctx.lineTo(21, 19);
  ctx.lineTo(29, 24);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(65, 28);
  ctx.lineTo(67, 19);
  ctx.lineTo(59, 24);
  ctx.closePath();
  ctx.fill();

  // 惊讶大圆眼 + 汗滴
  for (const ex of [34, 54]) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex, 38, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = WX_INK;
    ctx.beginPath();
    ctx.arc(ex, 38, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#FF8FA3';
  ctx.beginPath();
  ctx.ellipse(44, 44, 3.2, 2.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#7FD3F7';
  ctx.beginPath();
  ctx.arc(76, 22, 3, 0, Math.PI * 2);
  ctx.fill();

  // 纸箱边沿
  ctx.fillStyle = '#D9A96E';
  roundRectPath(ctx, 10, 46, 68, 8, 4);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawIconPlayTriangle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 12,
  color = '#FFFFFF'
): void {
  const r = size * 0.48;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.65, cy - r * 0.85);
  ctx.lineTo(cx + r * 0.95, cy);
  ctx.lineTo(cx - r * 0.65, cy + r * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawFlameIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale = 1
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#FF7E26';
  ctx.strokeStyle = WX_INK;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0.4, -6);
  ctx.quadraticCurveTo(5.2, -1.2, 4.6, 2.4);
  ctx.arc(0, 2.4, 4.6, 0, Math.PI, false);
  ctx.quadraticCurveTo(-5, -1.2, 0.4, -6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FFF0A8';
  ctx.beginPath();
  ctx.arc(0, 3.1, 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawHeartIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  filled: boolean
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(0, radius * 0.88);
  ctx.bezierCurveTo(
    -radius * 1.18,
    radius * 0.16,
    -radius * 1.18,
    -radius * 0.82,
    -radius * 0.48,
    -radius * 0.82
  );
  ctx.bezierCurveTo(-radius * 0.12, -radius * 0.82, 0, -radius * 0.46, 0, -radius * 0.32);
  ctx.bezierCurveTo(0, -radius * 0.46, radius * 0.12, -radius * 0.82, radius * 0.48, -radius * 0.82);
  ctx.bezierCurveTo(
    radius * 1.18,
    -radius * 0.82,
    radius * 1.18,
    radius * 0.16,
    0,
    radius * 0.88
  );
  ctx.closePath();
  ctx.fillStyle = filled ? '#FF5C72' : 'rgba(255, 250, 242, 0.84)';
  ctx.fill();
  ctx.strokeStyle = filled ? '#5A1C26' : '#6B4C35';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  if (filled) {
    ctx.fillStyle = '#FFD1D8';
    ctx.beginPath();
    ctx.arc(-radius * 0.42, -radius * 0.25, radius * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawIconReceiptShare(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size = 18,
  color = WX_INK
): void {
  withIcon24(ctx, cx, cy, size, color, () => {
    ctx.fillStyle = '#FFF9EE';
    ctx.beginPath();
    ctx.moveTo(5.2, 3.6);
    ctx.lineTo(18.8, 3.6);
    ctx.lineTo(18.8, 20.6);
    ctx.lineTo(16.2, 18.8);
    ctx.lineTo(14.0, 20.6);
    ctx.lineTo(12.0, 18.8);
    ctx.lineTo(10.0, 20.6);
    ctx.lineTo(7.8, 18.8);
    ctx.lineTo(5.2, 20.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#9C7B5C';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(8.2, 8.3);
    ctx.lineTo(15.6, 8.3);
    ctx.moveTo(8.2, 11.7);
    ctx.lineTo(13.2, 11.7);
    ctx.stroke();

    ctx.fillStyle = '#FF9933';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(15.2, 14.8, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
}
