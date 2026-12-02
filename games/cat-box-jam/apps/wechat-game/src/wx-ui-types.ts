import { roundRectPath } from '@cat-box-jam/render';

export interface HitRect {
  x: number;
  y: number;
  w: number;
  h: number;
  action: () => void;
}

/**
 * 纯 Canvas 绘制扬声器静音/开声矢量图标（零外部图片、零 Emoji）
 */
export function drawSpeakerIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  muted: boolean
): void {
  ctx.save();
  ctx.strokeStyle = muted ? '#9A5B2C' : '#2B211B';
  ctx.fillStyle = muted ? '#9A5B2C' : '#2B211B';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(cx - 7.5, cy - 2.6);
  ctx.lineTo(cx - 4.2, cy - 2.6);
  ctx.lineTo(cx - 0.5, cy - 5.6);
  ctx.lineTo(cx - 0.5, cy + 5.6);
  ctx.lineTo(cx - 4.2, cy + 2.6);
  ctx.lineTo(cx - 7.5, cy + 2.6);
  ctx.closePath();
  ctx.fill();

  if (muted) {
    ctx.strokeStyle = '#C94A1E';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + 2.2, cy - 3.2);
    ctx.lineTo(cx + 7.4, cy + 3.2);
    ctx.moveTo(cx + 7.4, cy - 3.2);
    ctx.lineTo(cx + 2.2, cy + 3.2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(cx - 0.2, cy, 3.6, -Math.PI * 0.34, Math.PI * 0.34);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - 0.2, cy, 6.4, -Math.PI * 0.38, Math.PI * 0.38);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * 纯 Canvas 绘制连胜火焰小图标
 */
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
  ctx.strokeStyle = '#9B3200';
  ctx.lineWidth = 1.2;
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

/**
 * 纯 Canvas 绘制亲密爱心图标（实心/空心）
 */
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
  ctx.moveTo(0, radius * 0.85);
  ctx.bezierCurveTo(-radius * 1.15, radius * 0.15, -radius * 1.15, -radius * 0.78, -radius * 0.46, -radius * 0.78);
  ctx.bezierCurveTo(-radius * 0.12, -radius * 0.78, 0, -radius * 0.46, 0, -radius * 0.32);
  ctx.bezierCurveTo(0, -radius * 0.46, radius * 0.12, -radius * 0.78, radius * 0.46, -radius * 0.78);
  ctx.bezierCurveTo(radius * 1.15, -radius * 0.78, radius * 1.15, radius * 0.15, 0, radius * 0.85);
  ctx.closePath();
  ctx.fillStyle = filled ? '#E85A6B' : 'rgba(255, 248, 238, 0.38)';
  ctx.fill();
  ctx.strokeStyle = filled ? '#7A2431' : 'rgba(255, 234, 212, 0.75)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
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
  ctx.fillStyle = 'rgba(34, 23, 14, 0.56)';
  ctx.fillRect(0, 0, windowWidth, windowHeight);

  ctx.fillStyle = '#FDF9F0';
  ctx.strokeStyle = '#8A6642';
  ctx.lineWidth = 2;
  roundRectPath(ctx, x, y, w, h, 20);
  ctx.fill();
  ctx.stroke();
}
