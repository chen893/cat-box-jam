import {
  getLoungeCatSpec,
  type ContainerSkinId,
  type LoungeCatId,
  type LoungeCatSpec,
} from '@cat-box-jam/core';
import { roundRectPath } from './cat-art.ts';
import type { BoardCanvasHost, CanvasLike } from './host-types.ts';

export interface CatLoungeCallbacks {
  onFurBrush?: (speed01: number) => void;
  onBlissStep?: (stepIndex: number) => void;
  onNuzzleMeow?: (cat: LoungeCatSpec) => void;
  onBoxKnock?: (skin: ContainerSkinId, cat: LoungeCatSpec) => void;
}

export interface CatLoungeSnapshot {
  catId: LoungeCatId;
  containerSkin: ContainerSkinId;
  bliss01: number;
  gagActive: boolean;
  petCompletionsInSession: number;
}

interface HeartParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
}

interface Point {
  x: number;
  y: number;
}

const INK = '#3A281E';
const TAU = Math.PI * 2;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function parseHex(hex: string): [number, number, number] {
  const raw = hex.charAt(0) === '#' ? hex.slice(1) : hex;
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((c) => c + c)
          .join('')
      : raw;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 十六进制色 + 透明度 → rgba() */
function rgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** 两个十六进制色按比例混合 → rgb() */
function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = parseHex(a);
  const [r2, g2, b2] = parseHex(b);
  const m = (x: number, y: number): number => Math.round(x + (y - x) * t);
  return `rgb(${m(r1, r2)}, ${m(g1, g2)}, ${m(b1, b2)})`;
}

function strokeWidthFor(r: number): number {
  return clamp(r * 0.056, 1.3, 3.1);
}

/** 沿三次贝塞尔采样 */
function sampleCubic(p0: Point, p1: Point, p2: Point, p3: Point, steps: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    });
  }
  return out;
}

/** 变粗细的圆润条带（尾巴用）：根部粗、尾尖细并带圆头 */
function traceTaperedStroke(
  ctx: CanvasRenderingContext2D,
  pts: Point[],
  halfW0: number,
  halfW1: number
): void {
  const n = pts.length;
  const left: Point[] = [];
  const right: Point[] = [];
  const tangents: Point[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(n - 1, i + 1)]!;
    let tx = b.x - a.x;
    let ty = b.y - a.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    tangents.push({ x: tx, y: ty });
    const hw = halfW0 + (halfW1 - halfW0) * (i / (n - 1));
    left.push({ x: pts[i]!.x - ty * hw, y: pts[i]!.y + tx * hw });
    right.push({ x: pts[i]!.x + ty * hw, y: pts[i]!.y - tx * hw });
  }

  ctx.beginPath();
  ctx.moveTo(left[0]!.x, left[0]!.y);
  for (let i = 1; i < n; i++) ctx.lineTo(left[i]!.x, left[i]!.y);

  // 尾尖圆头：从左法线绕过切线方向扫到右法线
  const tip = pts[n - 1]!;
  const tipT = tangents[n - 1]!;
  const baseAngle = Math.atan2(-tipT.x, tipT.y);
  let sweep = Math.atan2(tipT.y, tipT.x) - baseAngle;
  while (sweep > Math.PI) sweep -= TAU;
  while (sweep < -Math.PI) sweep += TAU;
  const dir = sweep >= 0 ? 1 : -1;
  for (let k = 1; k < 8; k++) {
    const ang = baseAngle + dir * (Math.PI * k) / 8;
    ctx.lineTo(tip.x + Math.cos(ang) * halfW1, tip.y + Math.sin(ang) * halfW1);
  }

  for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i]!.x, right[i]!.y);
  ctx.closePath();
}

function resolveEarFill(spec: LoungeCatSpec, side: -1 | 1): string {
  if (spec.pattern === 'siamese' || spec.pattern === 'ragdoll' || spec.pattern === 'cow') {
    return spec.furAccentHex;
  }
  if (spec.pattern === 'calico' || spec.pattern === 'lucky_koi') {
    return side === 1 ? spec.furSecondaryHex ?? spec.furAccentHex : spec.furAccentHex;
  }
  return spec.furBaseHex;
}

/** 额头锥形虎斑（中间长、两侧短，尖端收细） */
function fillTaperedStripe(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  bottomY: number,
  halfW: number,
  lean: number
): void {
  const midY = (topY + bottomY) * 0.5;
  ctx.beginPath();
  ctx.moveTo(cx - halfW, topY);
  ctx.quadraticCurveTo(cx - halfW * 0.95 + lean * 0.5, midY, cx + lean, bottomY);
  ctx.quadraticCurveTo(cx + halfW * 0.95 + lean * 0.5, midY, cx + halfW, topY);
  ctx.closePath();
  ctx.fill();
}

function drawFaceCoatMarkings(
  ctx: CanvasRenderingContext2D,
  spec: LoungeCatSpec,
  r: number
): void {
  switch (spec.pattern) {
    case 'orange_tabby':
    case 'orange_white':
    case 'lihua': {
      ctx.fillStyle = rgba(spec.furAccentHex, 0.9);
      fillTaperedStripe(ctx, 0, -r * 0.82, -r * 0.24, r * 0.062, 0);
      fillTaperedStripe(ctx, -r * 0.25, -r * 0.76, -r * 0.34, r * 0.055, r * 0.03);
      fillTaperedStripe(ctx, r * 0.25, -r * 0.76, -r * 0.34, r * 0.055, -r * 0.03);
      // 脸颊两侧各两道短虎斑
      ctx.fillStyle = rgba(spec.furAccentHex, 0.38);
      for (const sx of [-1, 1] as const) {
        fillTaperedStripe(ctx, sx * r * 0.92, -r * 0.02, r * 0.16, r * 0.03, sx * r * 0.02);
        fillTaperedStripe(ctx, sx * r * 0.96, r * 0.2, r * 0.36, r * 0.028, sx * r * 0.02);
      }
      if (spec.pattern === 'orange_white') {
        ctx.fillStyle = '#FFF9F0';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.62, r * 0.7, r * 0.5, 0, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case 'cow': {
      ctx.fillStyle = spec.furAccentHex;
      ctx.beginPath();
      ctx.ellipse(-r * 0.56, -r * 0.4, r * 0.56, r * 0.46, -0.32, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(r * 0.58, -r * 0.44, r * 0.5, r * 0.42, 0.32, 0, TAU);
      ctx.fill();
      break;
    }
    case 'calico':
    case 'lucky_koi': {
      ctx.fillStyle = spec.furAccentHex;
      ctx.beginPath();
      ctx.arc(-r * 0.58, -r * 0.3, r * 0.54, 0, TAU);
      ctx.fill();
      ctx.fillStyle = spec.furSecondaryHex ?? '#3A3431';
      ctx.beginPath();
      ctx.arc(r * 0.58, -r * 0.26, r * 0.48, 0, TAU);
      ctx.fill();
      if (spec.id === 'lucky_koi' || spec.pattern === 'lucky_koi') {
        // 招财锦鲤眉心一枚赤金吉兆圆斑
        ctx.fillStyle = '#F5B82E';
        ctx.beginPath();
        ctx.arc(0, -r * 0.38, r * 0.22, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#E8562A';
        ctx.beginPath();
        ctx.arc(0, -r * 0.38, r * 0.115, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case 'siamese':
    case 'ragdoll': {
      ctx.fillStyle = spec.furAccentHex;
      ctx.globalAlpha = spec.pattern === 'siamese' ? 0.88 : 0.62;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.24, r * 0.56, r * 0.46, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      break;
    }
    case 'tortie': {
      ctx.fillStyle = spec.furAccentHex;
      ctx.beginPath();
      ctx.arc(-r * 0.5, -r * 0.22, r * 0.48, 0, TAU);
      ctx.fill();
      ctx.fillStyle = spec.furSecondaryHex ?? '#F5C469';
      ctx.beginPath();
      ctx.arc(r * 0.46, r * 0.24, r * 0.36, 0, TAU);
      ctx.fill();
      break;
    }
    case 'silver_shaded': {
      ctx.fillStyle = spec.furAccentHex;
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.54, r * 0.92, r * 0.44, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      break;
    }
    case 'peach_mochi': {
      ctx.fillStyle = spec.furAccentHex;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.arc(-r * 0.52, -r * 0.32, r * 0.44, 0, TAU);
      ctx.fill();
      ctx.fillStyle = spec.furSecondaryHex ?? '#F7C99E';
      ctx.beginPath();
      ctx.arc(r * 0.5, -r * 0.26, r * 0.38, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      break;
    }
    default:
      break;
  }
}

/** 圆嘟嘟梨形脸 + 两侧绒毛小尖（打破光滑轮廓，蓬松感来源） */
function traceHeadPath(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.8);
  ctx.bezierCurveTo(r * 0.62, -r * 0.8, r * 1.04, -r * 0.46, r * 1.08, r * 0.06);
  // 右脸颊一小撮柔和绒毛
  ctx.quadraticCurveTo(r * 1.12, r * 0.3, r * 1.2, r * 0.42);
  ctx.quadraticCurveTo(r * 1.06, r * 0.52, r * 0.98, r * 0.66);
  ctx.bezierCurveTo(r * 0.72, r * 0.93, r * 0.36, r * 0.98, 0, r * 0.98);
  ctx.bezierCurveTo(-r * 0.36, r * 0.98, -r * 0.72, r * 0.93, -r * 0.98, r * 0.66);
  ctx.quadraticCurveTo(-r * 1.06, r * 0.52, -r * 1.2, r * 0.42);
  ctx.quadraticCurveTo(-r * 1.12, r * 0.3, -r * 1.08, r * 0.06);
  ctx.bezierCurveTo(-r * 1.04, -r * 0.46, -r * 0.62, -r * 0.8, 0, -r * 0.8);
  ctx.closePath();
}

function drawCatEars(
  ctx: CanvasRenderingContext2D,
  spec: LoungeCatSpec,
  r: number,
  twitch: number
): void {
  const lw = strokeWidthFor(r);
  for (const sx of [-1, 1] as const) {
    ctx.save();
    ctx.translate(sx * r * 0.58, -r * 0.54);
    ctx.rotate(sx * (0.28 + twitch));
    ctx.lineJoin = 'round';
    ctx.lineWidth = lw;
    ctx.strokeStyle = INK;

    // 外耳：尖端微圆的三角
    ctx.fillStyle = resolveEarFill(spec, sx);
    ctx.beginPath();
    ctx.moveTo(-r * 0.46, r * 0.38);
    ctx.quadraticCurveTo(-r * 0.36, -r * 0.4, -r * 0.06, -r * 0.62);
    ctx.quadraticCurveTo(r * 0.08, -r * 0.7, r * 0.18, -r * 0.56);
    ctx.quadraticCurveTo(r * 0.44, -r * 0.08, r * 0.46, r * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 内耳：上深下浅的粉调渐变
    const inner = ctx.createLinearGradient(0, -r * 0.42, 0, r * 0.3);
    inner.addColorStop(0, mixHex(spec.earInnerHex, '#D9546E', 0.28));
    inner.addColorStop(1, mixHex(spec.earInnerHex, '#FFFFFF', 0.3));
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.moveTo(-r * 0.22, r * 0.28);
    ctx.quadraticCurveTo(-r * 0.17, -r * 0.24, r * 0.02, -r * 0.4);
    ctx.quadraticCurveTo(r * 0.22, -r * 0.1, r * 0.26, r * 0.28);
    ctx.closePath();
    ctx.fill();

    // 耳口绒毛
    ctx.strokeStyle = rgba(spec.furBaseHex, 0.9);
    ctx.lineWidth = Math.max(1, r * 0.035);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.16, r * 0.24);
    ctx.quadraticCurveTo(-r * 0.1, r * 0.08, -r * 0.02, r * 0.02);
    ctx.moveTo(r * 0.02, r * 0.26);
    ctx.quadraticCurveTo(r * 0.06, r * 0.12, r * 0.14, r * 0.06);
    ctx.stroke();

    ctx.restore();
  }
}

interface CatFaceState {
  /** 1 = 完全睁开；接近 0 = 眨眼闭合 */
  blinkScaleY: number;
  /** 弯眼微笑 */
  happy: boolean;
  /** 耳朵抖动角（弧度） */
  earTwitch: number;
}

function drawCatHeadBase(
  ctx: CanvasRenderingContext2D,
  spec: LoungeCatSpec,
  r: number
): void {
  ctx.fillStyle = spec.furBaseHex;
  traceHeadPath(ctx, r);
  ctx.fill();

  ctx.save();
  traceHeadPath(ctx, r);
  ctx.clip();
  drawFaceCoatMarkings(ctx, spec, r);

  // 左上主光：柔和体积高光
  const highlight = ctx.createRadialGradient(-r * 0.38, -r * 0.5, r * 0.05, -r * 0.32, -r * 0.44, r * 1.05);
  highlight.addColorStop(0, 'rgba(255, 255, 255, 0.3)');
  highlight.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = highlight;
  ctx.fillRect(-r * 1.4, -r * 1.1, r * 2.8, r * 2.3);

  // 下半脸：环境遮蔽渐暗
  const shade = ctx.createLinearGradient(0, r * 0.12, 0, r * 1.02);
  shade.addColorStop(0, rgba(spec.furShadowHex, 0));
  shade.addColorStop(1, rgba(spec.furShadowHex, 0.55));
  ctx.fillStyle = shade;
  ctx.fillRect(-r * 1.4, -r * 1.1, r * 2.8, r * 2.3);
  ctx.restore();

  ctx.strokeStyle = INK;
  ctx.lineWidth = strokeWidthFor(r);
  ctx.lineJoin = 'round';
  traceHeadPath(ctx, r);
  ctx.stroke();

  // 头顶一小撮呆毛
  ctx.lineWidth = strokeWidthFor(r) * 0.82;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.06, -r * 0.79);
  ctx.quadraticCurveTo(-r * 0.04, -r * 0.93, r * 0.07, -r * 0.96);
  ctx.moveTo(r * 0.03, -r * 0.79);
  ctx.quadraticCurveTo(r * 0.1, -r * 0.88, r * 0.2, -r * 0.87);
  ctx.stroke();
}

function drawCatFace(
  ctx: CanvasRenderingContext2D,
  spec: LoungeCatSpec,
  r: number,
  state: CatFaceState
): void {
  const eyeX = r * 0.46;
  const eyeY = r * 0.13;
  const eyeR = r * 0.235;

  for (const sx of [-1, 1] as const) {
    const ex = sx * eyeX;
    const eyeHex = sx === -1 ? spec.eyeLeftHex : spec.eyeRightHex;

    if (state.happy) {
      // 弯眼微笑 ^ ^
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(1.6, r * 0.082);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ex, eyeY + r * 0.08, r * 0.2, Math.PI * 1.14, Math.PI * 1.86);
      ctx.stroke();
    } else {
      ctx.save();
      ctx.translate(ex, eyeY);
      ctx.scale(1, state.blinkScaleY);

      // 眼眶底（深可可）
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.ellipse(0, 0, eyeR * 1.06, eyeR * 1.1, 0, 0, TAU);
      ctx.fill();

      // 虹膜：上暗下亮，像被上眼睑遮住一点
      const iris = ctx.createLinearGradient(0, -eyeR, 0, eyeR);
      iris.addColorStop(0, mixHex(eyeHex, '#1E1510', 0.42));
      iris.addColorStop(0.5, eyeHex);
      iris.addColorStop(1, mixHex(eyeHex, '#FFFFFF', 0.5));
      ctx.fillStyle = iris;
      ctx.beginPath();
      ctx.ellipse(0, eyeR * 0.03, eyeR * 0.9, eyeR * 0.94, 0, 0, TAU);
      ctx.fill();

      // 大瞳孔
      ctx.fillStyle = '#1E1510';
      ctx.beginPath();
      ctx.ellipse(0, eyeR * 0.04, eyeR * 0.6, eyeR * 0.68, 0, 0, TAU);
      ctx.fill();

      // 双高光
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-eyeR * 0.34, -eyeR * 0.36, eyeR * 0.3, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(eyeR * 0.34, eyeR * 0.38, eyeR * 0.13, 0, TAU);
      ctx.fill();

      // 上眼睑睫毛线（随眨眼一起压扁，避免眨眼时多出一条弧）
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(1.4, r * 0.07);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, eyeR * 1.1, Math.PI * 1.06, Math.PI * 1.94);
      ctx.stroke();

      ctx.restore();
    }

    // 柔和粉腮红
    const blush = ctx.createRadialGradient(
      sx * r * 0.7,
      r * 0.38,
      0,
      sx * r * 0.7,
      r * 0.38,
      r * 0.32
    );
    blush.addColorStop(0, 'rgba(255, 132, 158, 0.5)');
    blush.addColorStop(1, 'rgba(255, 132, 158, 0)');
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.ellipse(sx * r * 0.7, r * 0.38, r * 0.34, r * 0.22, 0, 0, TAU);
    ctx.fill();

    // 细腻短胡须（收在脸内，不压箱盖）
    ctx.strokeStyle = rgba(INK, 0.42);
    ctx.lineWidth = Math.max(1, r * 0.026);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx * r * 0.76, r * 0.3);
    ctx.quadraticCurveTo(sx * r * 0.92, r * 0.25, sx * r * 1.06, r * 0.22);
    ctx.moveTo(sx * r * 0.78, r * 0.44);
    ctx.quadraticCurveTo(sx * r * 0.93, r * 0.46, sx * r * 1.06, r * 0.5);
    ctx.stroke();
  }

  // 小粉鼻（带一点高光）
  const noseY = r * 0.37;
  ctx.fillStyle = mixHex(spec.earInnerHex, '#D9536F', 0.4);
  ctx.beginPath();
  ctx.moveTo(-r * 0.105, noseY - r * 0.05);
  ctx.quadraticCurveTo(0, noseY - r * 0.088, r * 0.105, noseY - r * 0.05);
  ctx.quadraticCurveTo(r * 0.07, noseY + r * 0.05, 0, noseY + r * 0.078);
  ctx.quadraticCurveTo(-r * 0.07, noseY + r * 0.05, -r * 0.105, noseY - r * 0.05);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.03, noseY - r * 0.036, r * 0.034, r * 0.017, -0.3, 0, TAU);
  ctx.fill();

  // 温柔 ω 嘴
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.4, r * 0.05);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, noseY + r * 0.078);
  ctx.quadraticCurveTo(-r * 0.05, noseY + r * 0.21, -r * 0.21, noseY + r * 0.15);
  ctx.moveTo(0, noseY + r * 0.078);
  ctx.quadraticCurveTo(r * 0.05, noseY + r * 0.21, r * 0.21, noseY + r * 0.15);
  ctx.stroke();

  // 开心时露出一点小舌头
  if (state.happy) {
    ctx.fillStyle = '#F58BA2';
    ctx.beginPath();
    ctx.ellipse(0, noseY + r * 0.2, r * 0.075, r * 0.062, 0, 0, TAU);
    ctx.fill();
  }
}

/** 主页猫 / 头像 / 面单印章共用的同一张脸 */
function drawLoungeCatHead(
  ctx: CanvasRenderingContext2D,
  spec: LoungeCatSpec,
  r: number,
  state: CatFaceState
): void {
  drawCatEars(ctx, spec, r, state.earTwitch);
  drawCatHeadBase(ctx, spec, r);
  drawCatFace(ctx, spec, r, state);
}

/**
 * 绘制与盘面、主页、面单 100% 统一画风的圆形手绘猫咪头像（供《猫快递面单》与「猫猫印章」图鉴复用）
 */
export function drawLoungeCatAvatar(
  ctx: CanvasRenderingContext2D,
  catId: LoungeCatId,
  cx: number,
  cy: number,
  radius: number
): void {
  const spec = getLoungeCatSpec(catId);
  ctx.save();
  ctx.translate(cx, cy);

  // 暖纸底圆
  ctx.fillStyle = '#FFF6E5';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius - 1.5, 0, TAU);
  ctx.clip();

  const r = radius * 0.6;
  ctx.translate(0, r * 0.06);
  drawLoungeCatHead(ctx, spec, r, { blinkScaleY: 1, happy: false, earTwitch: 0 });
  ctx.restore();

  // 外圈描边
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(2, radius * 0.06);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.stroke();

  ctx.restore();
}

/**
 * 方案 A · 主页透明底「正面探头纸箱萌猫」手绘矢量渲染器（H5 / 小红书 / 微信三端共享）：
 * - 100% 透明底直落暖米纸面，零边框、零玻璃反光
 * - 2.5D 绘本造型：左上来光的柔和体积高光与环境遮蔽、蓬松绒毛脸颊、亮晶晶大眼（自然眨眼）、
 *   两只小爪搭在箱沿外侧、根粗尖细的环纹尾巴
 * - 支持全部 15 种花色与 7 种装猫容器，轻点触发弹性回弹 + 弯眼微笑 + 飘心 + 软萌短喵
 */
export class CatLoungeRenderer {
  private readonly canvas: CanvasLike;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly host: BoardCanvasHost;
  private readonly callbacks: CatLoungeCallbacks;

  private logicalW = 320;
  private logicalH = 260;
  private dpr = 1;
  private rafId: number | null = null;
  private lastTimeMs = 0;
  private timeSec = 0;
  private active = false;
  private unsubVisibility: (() => void) | null = null;

  private catId: LoungeCatId = 'orange_tabby';
  private containerSkin: ContainerSkinId = 'standard_carton';

  // 轻点弹跳与自然眨眼状态
  private bounceY = 0;
  private bounceVy = 0;
  private squash = 0;
  private squashV = 0;
  private earTwitch = 0;
  private happyTimer = 0;
  private nextBlinkSec = 3.2;
  private blinkProgress = 0;
  private petCompletionsInSession = 0;
  private packDuckProgress = 0;
  private packDuckActive = false;
  private lastScale = 1;
  private lastBaseY = 130;
  private hearts: HeartParticle[] = [];

  constructor(
    canvas: CanvasLike,
    host: BoardCanvasHost,
    callbacks: CatLoungeCallbacks = {}
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('CatLoungeRenderer failed to acquire 2d context');
    }
    this.ctx = ctx;
    this.host = host;
    this.callbacks = callbacks;

    this.resize();
    this.unsubVisibility = this.host.onVisibilityChange(() => {
      if (!this.host.isHidden()) {
        this.lastTimeMs = this.host.now();
      }
    });
  }

  setCat(catId: LoungeCatId): void {
    if (this.catId === catId) return;
    this.catId = catId;
    this.bounceY = -12;
    this.bounceVy = 0;
    this.squash = 0.14;
    this.squashV = 0;
    this.happyTimer = 0.65;
    this.hearts = [];
  }

  setContainerSkin(skin: ContainerSkinId): void {
    this.containerSkin = skin;
  }

  getStateSnapshot(): CatLoungeSnapshot {
    return {
      catId: this.catId,
      containerSkin: this.containerSkin,
      bliss01: this.happyTimer > 0 ? 1 : 0,
      gagActive: this.happyTimer > 0,
      petCompletionsInSession: this.petCompletionsInSession,
    };
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.resize();
    this.lastTimeMs = this.host.now();
    const tick = (nowMs: number): void => {
      if (!this.active) return;
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
      this.lastTimeMs = nowMs;
      if (!this.host.isHidden()) {
        this.update(dt);
        this.render();
      }
      this.rafId = this.host.requestAnimationFrame(tick);
    };
    this.rafId = this.host.requestAnimationFrame(tick);
  }

  stop(): void {
    this.active = false;
    if (this.rafId !== null) {
      this.host.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  destroy(): void {
    this.stop();
    if (this.unsubVisibility) {
      this.unsubVisibility();
      this.unsubVisibility = null;
    }
  }

  resize(): void {
    const size = this.host.getLogicalSize();
    const w = Math.max(200, Math.round(size.width));
    const h = Math.max(180, Math.round(size.height));
    const dpr = Math.min(2, Math.max(1, this.host.getDevicePixelRatio()));
    this.logicalW = w;
    this.logicalH = h;
    this.dpr = dpr;

    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
  }

  renderFrame(dtSec = 1 / 60): void {
    this.update(Math.min(0.05, Math.max(0.001, dtSec)));
    this.render();
  }

  handlePointerDown(clientX: number, clientY: number): void {
    const pt = this.host.clientToCanvasLogical(clientX, clientY);
    const cx = this.logicalW * 0.5;
    const cy = this.logicalH * 0.5;
    const dist = Math.hypot(pt.x - cx, pt.y - cy);
    if (dist <= Math.min(this.logicalW, this.logicalH) * 0.46) {
      this.triggerJoyReaction(pt.x, pt.y);
    }
  }

  handlePointerMove(_clientX: number, _clientY: number): void {
    // 极简主页不绑架拖动手势
  }

  handlePointerUp(): void {}

  handlePointerCancel(): void {}

  triggerQuickPetBurst(): void {
    // 飘心起点放在猫头上方，避免盖住脸
    this.triggerJoyReaction(this.logicalW * 0.5, this.lastBaseY - 96 * this.lastScale);
  }

  /** 快切进关彩蛋：小猫迅速缩进纸箱（≤240ms，随开局立刻重置） */
  triggerPackDuck(): void {
    this.packDuckActive = true;
    this.packDuckProgress = 0;
  }

  resetPackDuck(): void {
    this.packDuckActive = false;
    this.packDuckProgress = 0;
  }

  private triggerJoyReaction(originX: number, originY: number): void {
    const spec = getLoungeCatSpec(this.catId);
    this.bounceVy = -145;
    this.squashV = 2.4;
    this.earTwitch = 1;
    this.happyTimer = 1.05;
    this.petCompletionsInSession += 1;

    for (let i = 0; i < 4; i++) {
      this.hearts.push({
        x: originX + (Math.random() - 0.5) * 44,
        y: originY - 12 + (Math.random() - 0.5) * 18,
        vx: (Math.random() - 0.5) * 26,
        vy: -42 - Math.random() * 26,
        age: 0,
        life: 0.78 + Math.random() * 0.25,
        size: 5.5 + Math.random() * 3.5,
      });
    }

    this.callbacks.onNuzzleMeow?.(spec);
  }

  private update(dt: number): void {
    this.timeSec += dt;

    // 弹性垂直回弹与果冻压扁弹簧
    this.bounceVy += (-this.bounceY * 180 - this.bounceVy * 14) * dt;
    this.bounceY = clamp(this.bounceY + this.bounceVy * dt, -20, 12);

    this.squashV += (-this.squash * 150 - this.squashV * 13) * dt;
    this.squash = clamp(this.squash + this.squashV * dt, -0.14, 0.16);

    this.earTwitch = Math.max(0, this.earTwitch - dt * 2.8);
    if (this.happyTimer > 0) {
      this.happyTimer = Math.max(0, this.happyTimer - dt);
    }

    if (this.packDuckActive) {
      this.packDuckProgress = Math.min(1, this.packDuckProgress + dt / 0.22);
    }

    // 自然眨眼节律
    if (this.blinkProgress > 0) {
      this.blinkProgress += dt * 7.2;
      if (this.blinkProgress >= 1) {
        this.blinkProgress = 0;
        this.nextBlinkSec = this.timeSec + 3.2 + Math.random() * 2.2;
      }
    } else if (this.timeSec >= this.nextBlinkSec && this.happyTimer <= 0) {
      this.blinkProgress = 0.01;
    }

    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const p = this.hearts[i]!;
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy *= 0.97;
      if (p.age >= p.life) {
        this.hearts.splice(i, 1);
      }
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const w = this.logicalW;
    const h = this.logicalH;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // 100% 透明底，无缝融入暖米纸面
    ctx.clearRect(0, 0, w, h);

    const spec = getLoungeCatSpec(this.catId);
    const scale = clamp(Math.min(w / 262, h / 250), 0.82, 1.4);
    const cx = w * 0.5;
    // 画面内容纵向约 -112（耳尖）~ +80（地面投影），几何中心在 -16
    const baseY = h * 0.5 + 9 * scale;
    this.lastScale = scale;
    this.lastBaseY = baseY;

    ctx.save();
    ctx.translate(cx, baseY);
    ctx.scale(scale, scale);

    const breath = Math.sin(this.timeSec * 2.1) * 1.8;

    // 1. 柔和地面投影：外圈弥散 + 内圈实心接触阴影
    const shadowGrad = ctx.createRadialGradient(0, 70, 10, 0, 70, 118);
    shadowGrad.addColorStop(0, 'rgba(104, 72, 40, 0.26)');
    shadowGrad.addColorStop(0.55, 'rgba(104, 72, 40, 0.11)');
    shadowGrad.addColorStop(1, 'rgba(104, 72, 40, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.beginPath();
    ctx.ellipse(0, 70, 118, 22, 0, 0, TAU);
    ctx.fill();
    const coreShadow = ctx.createRadialGradient(0, 71, 4, 0, 71, 74);
    coreShadow.addColorStop(0, 'rgba(84, 56, 30, 0.3)');
    coreShadow.addColorStop(1, 'rgba(84, 56, 30, 0)');
    ctx.fillStyle = coreShadow;
    ctx.beginPath();
    ctx.ellipse(0, 71, 74, 10, 0, 0, TAU);
    ctx.fill();

    // 2. 右后方慢摇蓬松尾巴
    this.drawWaggingTail(ctx, spec);

    // 3. 容器后翻盖与箱内腔
    this.drawContainerBack(ctx);

    // 4. 正面探头萌猫（快切入关时顺滑缩入箱内）
    const duckDropY = this.packDuckActive ? this.packDuckProgress * this.packDuckProgress * 62 : 0;
    ctx.save();
    ctx.translate(0, -44 + breath + this.bounceY + duckDropY);
    const sx = 1 + this.squash * 0.65;
    const sy = 1 - this.squash * 0.55;
    ctx.scale(sx, sy);
    this.drawPeekingCatHead(ctx, spec);
    ctx.restore();

    // 5. 容器前箱壁
    this.drawContainerFront(ctx);

    // 6. 两只小爪搭在箱沿外侧（缩箱入关后半程顺势收进箱内）
    if (!this.packDuckActive || this.packDuckProgress < 0.72) {
      this.drawRestingPaws(
        ctx,
        spec,
        breath * 0.45 + this.bounceY * 0.35 + duckDropY * 0.4
      );
    }

    ctx.restore();

    // 7. 轻点时飘出的柔和淡粉小心心
    this.drawHearts(ctx);

    ctx.restore();
  }

  private drawWaggingTail(ctx: CanvasRenderingContext2D, spec: LoungeCatSpec): void {
    const sway =
      Math.sin(this.timeSec * 1.9) * 9 + (this.happyTimer > 0 ? Math.sin(this.timeSec * 12) * 5 : 0);
    const pts = sampleCubic(
      { x: 56, y: 34 },
      { x: 100, y: 30 },
      { x: 114 + sway * 0.45, y: -10 },
      { x: 92 + sway, y: -52 },
      22
    );

    const tailFill =
      spec.pattern === 'cow' || spec.pattern === 'siamese' ? spec.furAccentHex : spec.furBaseHex;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    traceTaperedStroke(ctx, pts, 9.5, 5.6);
    ctx.fillStyle = tailFill;
    ctx.fill();
    ctx.stroke();

    // 环纹（虎斑 / 狸花）
    if (spec.pattern === 'orange_tabby' || spec.pattern === 'lihua') {
      ctx.strokeStyle = rgba(spec.furAccentHex, 0.9);
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      for (const t of [0.46, 0.62, 0.78]) {
        const i = Math.round(t * (pts.length - 1));
        const a = pts[i - 1]!;
        const b = pts[i + 1]!;
        let tx = b.x - a.x;
        let ty = b.y - a.y;
        const len = Math.hypot(tx, ty) || 1;
        tx /= len;
        ty /= len;
        const hw = (9.5 + (5.6 - 9.5) * t) * 0.72;
        ctx.beginPath();
        ctx.moveTo(pts[i]!.x - ty * hw, pts[i]!.y + tx * hw);
        ctx.lineTo(pts[i]!.x + ty * hw, pts[i]!.y - tx * hw);
        ctx.stroke();
      }
    }

    // 尾尖白点
    if (spec.pattern === 'orange_white' || spec.pattern === 'cow') {
      const tip = pts[pts.length - 1]!;
      ctx.fillStyle = '#FFF9F0';
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, 5.2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawContainerBack(ctx: CanvasRenderingContext2D): void {
    const boxW = 152;
    const halfW = boxW * 0.5;
    const rimY = -2;

    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'round';

    if (this.containerSkin === 'supermarket_bag') {
      // 超市背心袋双提手
      ctx.fillStyle = '#FFF8EE';
      ctx.beginPath();
      ctx.moveTo(-halfW + 10, rimY + 6);
      ctx.quadraticCurveTo(-halfW + 8, rimY - 38, -halfW + 26, rimY - 36);
      ctx.quadraticCurveTo(-halfW + 40, rimY - 34, -halfW + 38, rimY + 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(halfW - 10, rimY + 6);
      ctx.quadraticCurveTo(halfW - 8, rimY - 38, halfW - 26, rimY - 36);
      ctx.quadraticCurveTo(halfW - 40, rimY - 34, halfW - 38, rimY + 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (this.containerSkin === 'open_laptop') {
      // 未合盖笔记本后屏
      ctx.fillStyle = '#4B5563';
      roundRectPath(ctx, -halfW + 4, rimY - 58, boxW - 8, 64, 10);
      ctx.fill();
      ctx.stroke();
      const screen = ctx.createLinearGradient(0, rimY - 50, 0, rimY - 2);
      screen.addColorStop(0, '#CDEEFA');
      screen.addColorStop(1, '#A9DDF4');
      ctx.fillStyle = screen;
      roundRectPath(ctx, -halfW + 12, rimY - 50, boxW - 24, 48, 6);
      ctx.fill();
    } else if (this.containerSkin === 'air_fryer') {
      // 空气炸锅后沿
      ctx.fillStyle = '#3C434F';
      roundRectPath(ctx, -halfW - 4, rimY - 12, boxW + 8, 28, 12);
      ctx.fill();
      ctx.stroke();
    } else if (this.containerSkin === 'felt_nest') {
      // 毛毡猫窝双猫耳靠背
      for (const sx of [-1, 1] as const) {
        const nestGrad = ctx.createLinearGradient(0, rimY - 36, 0, rimY + 4);
        nestGrad.addColorStop(0, '#F7EBD6');
        nestGrad.addColorStop(1, '#E9D6B8');
        ctx.fillStyle = nestGrad;
        ctx.beginPath();
        ctx.moveTo(sx * (halfW - 44), rimY + 4);
        ctx.quadraticCurveTo(sx * (halfW - 18), rimY - 36, sx * (halfW - 2), rimY + 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (this.containerSkin === 'lucky_pouch') {
      // 招财快递袋金色抽绳双耳
      ctx.strokeStyle = '#F2BD3E';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(-halfW + 30, rimY - 4, 18, Math.PI, 0);
      ctx.arc(halfW - 30, rimY - 4, 18, Math.PI, 0);
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
    } else {
      // 瓦楞纸箱 / 运动鞋盒向外摊开的两侧后翻盖（带纸板厚度与内侧暗面）
      const isShoebox = this.containerSkin === 'torn_shoebox';
      const flapTop = isShoebox ? '#EE8C79' : '#F8EEDC';
      const flapBottom = isShoebox ? '#DE6F5C' : '#E9D7BA';
      for (const sx of [-1, 1] as const) {
        // 翻盖：沿箱体左/右上沿外翻的平行四边形（前角 → 后角 → 外翻后角 → 外翻前角）
        const flapGrad = ctx.createLinearGradient(sx * halfW, rimY - 46, sx * (halfW + 22), rimY);
        flapGrad.addColorStop(0, flapTop);
        flapGrad.addColorStop(1, flapBottom);
        ctx.fillStyle = flapGrad;
        ctx.beginPath();
        ctx.moveTo(sx * halfW, rimY);
        ctx.lineTo(sx * (halfW - 12), rimY - 18);
        ctx.lineTo(sx * (halfW - 32), rimY - 48);
        ctx.lineTo(sx * (halfW + 20), rimY - 30);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 纸板断面厚度（外沿朝下的一小条）
        ctx.fillStyle = isShoebox ? '#C95845' : '#D9C29C';
        ctx.beginPath();
        ctx.moveTo(sx * (halfW - 32), rimY - 48);
        ctx.lineTo(sx * (halfW + 20), rimY - 30);
        ctx.lineTo(sx * (halfW + 18), rimY - 24);
        ctx.lineTo(sx * (halfW - 32), rimY - 42);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // 箱内腔：上浅下深的两段暖棕，宽度收窄到猫头两侧
    const cavity = ctx.createLinearGradient(0, rimY - 10, 0, rimY + 10);
    cavity.addColorStop(0, '#8E6647');
    cavity.addColorStop(1, '#5C3F2B');
    ctx.fillStyle = cavity;
    roundRectPath(ctx, -halfW + 18, rimY - 9, boxW - 36, 22, 8);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawPeekingCatHead(ctx: CanvasRenderingContext2D, spec: LoungeCatSpec): void {
    const r = 50;

    // 微微探出箱口的毛茸茸小肩膀
    ctx.save();
    const chestFill =
      spec.pattern === 'orange_white' || spec.pattern === 'cow' || spec.pattern === 'ragdoll'
        ? '#FFF9F0'
        : spec.furBaseHex;
    const chestGrad = ctx.createLinearGradient(0, 0, 0, 30);
    chestGrad.addColorStop(0, chestFill);
    chestGrad.addColorStop(1, mixHex(chestFill, spec.furShadowHex, 0.45));
    ctx.fillStyle = chestGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(0, 30, 52, 30, 0, Math.PI, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    const blinkScaleY =
      this.blinkProgress > 0
        ? Math.max(0.08, Math.abs(Math.cos(this.blinkProgress * Math.PI)))
        : 1;
    const twitchOffset = Math.sin(this.timeSec * 24) * 0.14 * this.earTwitch;

    drawLoungeCatHead(ctx, spec, r, {
      blinkScaleY,
      happy: this.happyTimer > 0,
      earTwitch: twitchOffset,
    });
  }

  private drawContainerFront(ctx: CanvasRenderingContext2D): void {
    const boxW = 152;
    const boxH = 74;
    const x = -boxW * 0.5;
    const y = -2;

    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'round';

    if (this.containerSkin === 'torn_shoebox') {
      // 破角运动鞋盒
      const body = ctx.createLinearGradient(0, y, 0, y + boxH);
      body.addColorStop(0, '#DC6C58');
      body.addColorStop(1, '#C45441');
      ctx.fillStyle = body;
      roundRectPath(ctx, x, y, boxW, boxH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#EE8673';
      roundRectPath(ctx, x - 4, y - 2, boxW + 8, 18, 6);
      ctx.fill();
      ctx.stroke();

      // 透气孔 + 白鞋码小标
      ctx.fillStyle = '#FFF6E8';
      ctx.beginPath();
      ctx.arc(x + 24, y + 42, 6.5, 0, TAU);
      ctx.fill();
      ctx.stroke();

      roundRectPath(ctx, x + boxW - 44, y + 34, 30, 22, 4);
      ctx.fill();
      ctx.fillStyle = '#9C4131';
      ctx.fillRect(x + boxW - 39, y + 40, 20, 3);
      ctx.fillRect(x + boxW - 39, y + 46, 14, 3);
    } else if (this.containerSkin === 'open_laptop') {
      // 未合盖键盘底座
      const base = ctx.createLinearGradient(0, y, 0, y + boxH);
      base.addColorStop(0, '#E1E8EF');
      base.addColorStop(1, '#C6D0DA');
      ctx.fillStyle = base;
      roundRectPath(ctx, x - 6, y, boxW + 12, boxH - 4, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#606D7E';
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 7; col++) {
          roundRectPath(ctx, x + 10 + col * 19, y + 18 + row * 14, 14, 9, 2.5);
          ctx.fill();
        }
      }
    } else if (this.containerSkin === 'air_fryer') {
      // 空气炸锅内胆
      const pot = ctx.createLinearGradient(0, y, 0, y + boxH);
      pot.addColorStop(0, '#525C6B');
      pot.addColorStop(1, '#3D4551');
      ctx.fillStyle = pot;
      roundRectPath(ctx, x, y, boxW, boxH, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#2F3640';
      roundRectPath(ctx, x + 16, y + 14, boxW - 32, 12, 6);
      ctx.fill();

      ctx.fillStyle = '#D9E1E8';
      roundRectPath(ctx, -18, y + 34, 36, 26, 8);
      ctx.fill();
      ctx.stroke();
    } else if (this.containerSkin === 'supermarket_bag') {
      // 超市背心塑料袋
      const bag = ctx.createLinearGradient(0, y, 0, y + boxH);
      bag.addColorStop(0, '#FFFBF3');
      bag.addColorStop(1, '#F1E6D4');
      ctx.fillStyle = bag;
      roundRectPath(ctx, x + 2, y, boxW - 4, boxH, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#E05A47';
      ctx.fillRect(x + 4, y + 28, boxW - 8, 14);
      ctx.fillStyle = '#FFF7EA';
      ctx.fillRect(x + 26, y + 33, boxW - 52, 4);
    } else if (this.containerSkin === 'felt_nest') {
      // 毛毡猫窝主体
      const nest = ctx.createLinearGradient(0, y, 0, y + boxH);
      nest.addColorStop(0, '#F3E4CB');
      nest.addColorStop(1, '#E2CDAE');
      ctx.fillStyle = nest;
      roundRectPath(ctx, x - 2, y + 2, boxW + 4, boxH - 2, 22);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.strokeStyle = '#9C7B56';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([6, 5]);
      roundRectPath(ctx, x + 8, y + 14, boxW - 16, boxH - 24, 14);
      ctx.stroke();
      ctx.restore();
    } else if (this.containerSkin === 'lucky_pouch') {
      // 招财快递袋主体
      const pouch = ctx.createLinearGradient(0, y, 0, y + boxH);
      pouch.addColorStop(0, '#D54134');
      pouch.addColorStop(1, '#B52E23');
      ctx.fillStyle = pouch;
      roundRectPath(ctx, x + 2, y, boxW - 4, boxH, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F5C451';
      ctx.fillRect(x + 4, y + 18, boxW - 8, 6);
      ctx.beginPath();
      ctx.arc(0, y + 46, 15, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#9A2319';
      ctx.font = '900 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('旺', 0, y + 47);
    } else {
      // 经典浅牛皮瓦楞纸箱：与橘猫拉开色相，主体更通透
      const bodyGrad = ctx.createLinearGradient(0, y, 0, y + boxH);
      bodyGrad.addColorStop(0, '#F8EEDC');
      bodyGrad.addColorStop(1, '#E6D2B3');
      ctx.fillStyle = bodyGrad;
      roundRectPath(ctx, x, y, boxW, boxH, 11);
      ctx.fill();

      // 侧面体积：左亮右暗
      const side = ctx.createLinearGradient(x, 0, x + boxW, 0);
      side.addColorStop(0, 'rgba(255, 255, 255, 0.26)');
      side.addColorStop(0.42, 'rgba(255, 255, 255, 0)');
      side.addColorStop(1, 'rgba(126, 88, 48, 0.16)');
      ctx.fillStyle = side;
      roundRectPath(ctx, x, y, boxW, boxH, 11);
      ctx.fill();
      ctx.stroke();

      // 纸箱上沿：纸板厚度亮边
      ctx.fillStyle = 'rgba(255, 252, 244, 0.7)';
      roundRectPath(ctx, x + 2, y + 2, boxW - 4, 4.5, 2.2);
      ctx.fill();

      // 中央封箱胶带（收窄 + 柔光）
      const tapeGrad = ctx.createLinearGradient(0, y + 26, 0, y + 40);
      tapeGrad.addColorStop(0, '#F0975A');
      tapeGrad.addColorStop(1, '#E27E3E');
      ctx.fillStyle = tapeGrad;
      ctx.fillRect(x + 1.5, y + 26, boxW - 3, 14);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fillRect(x + 1.5, y + 26, boxW - 3, 3.5);
      ctx.strokeStyle = rgba(INK, 0.4);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(x + 1.5, y + 26);
      ctx.lineTo(x + boxW - 1.5, y + 26);
      ctx.moveTo(x + 1.5, y + 40);
      ctx.lineTo(x + boxW - 1.5, y + 40);
      ctx.stroke();

      // 右下角极简热敏面单小标贴
      ctx.fillStyle = '#FFFDF7';
      ctx.strokeStyle = rgba(INK, 0.5);
      ctx.lineWidth = 1.3;
      roundRectPath(ctx, x + boxW - 44, y + 48, 32, 18, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = rgba(INK, 0.5);
      ctx.fillRect(x + boxW - 39, y + 53, 18, 2.2);
      ctx.fillRect(x + boxW - 39, y + 58, 12, 2.2);
    }

    ctx.restore();
  }

  private drawRestingPaws(
    ctx: CanvasRenderingContext2D,
    spec: LoungeCatSpec,
    offsetY: number
  ): void {
    const pawFill =
      spec.pattern === 'orange_white' ||
      spec.pattern === 'cow' ||
      spec.pattern === 'calico' ||
      spec.pattern === 'ragdoll'
        ? '#FFF9F0'
        : spec.furBaseHex;

    ctx.save();
    ctx.lineJoin = 'round';

    for (const sx of [-1, 1] as const) {
      const px = sx * 35;
      const py = 1 + offsetY;

      // 爪子在箱壁上的接触投影
      ctx.fillStyle = 'rgba(84, 56, 30, 0.24)';
      ctx.beginPath();
      ctx.ellipse(px, py + 9.5, 14, 4.8, 0, 0, TAU);
      ctx.fill();

      // 圆润小爪：搭在箱沿上，上亮下暗
      const pawGrad = ctx.createLinearGradient(0, py - 10, 0, py + 10);
      pawGrad.addColorStop(0, mixHex(pawFill, '#FFFFFF', 0.3));
      pawGrad.addColorStop(1, mixHex(pawFill, spec.furShadowHex, 0.42));
      ctx.fillStyle = pawGrad;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(px, py, 13, 10, sx * 0.1, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // 两条微弯趾缝
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px - 4.2, py + 2);
      ctx.quadraticCurveTo(px - 4.9, py + 5.6, px - 4.2, py + 8.4);
      ctx.moveTo(px + 4.2, py + 2);
      ctx.quadraticCurveTo(px + 4.9, py + 5.6, px + 4.2, py + 8.4);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawHearts(ctx: CanvasRenderingContext2D): void {
    for (const p of this.hearts) {
      const alpha = Math.max(0, 1 - p.age / p.life);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.globalAlpha = alpha * 0.9;
      ctx.fillStyle = '#F27D95';
      const s = p.size;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.45);
      ctx.bezierCurveTo(-s, -s * 0.2, -s * 0.75, -s, 0, -s * 0.42);
      ctx.bezierCurveTo(s * 0.75, -s, s, -s * 0.2, 0, s * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}
