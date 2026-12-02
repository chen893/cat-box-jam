import {
  getLoungeCatSpec,
  type ContainerSkinId,
  type LoungeCatId,
  type LoungeCatSpec,
} from '@cat-box-jam/core';
import { roundRectPath } from './cat-art.ts';
import type { BoardCanvasHost, CanvasLike } from './host-types.ts';

export type LoungeChonkLevel = 'slim' | 'normal' | 'chonk';
export type LoungePlayMood = 'idle' | 'dead_end' | 'clutch_win' | 'won';

export interface CatLoungeCallbacks {
  onFurBrush?: (speed01: number) => void;
  onBlissStep?: (stepIndex: number) => void;
  onNuzzleMeow?: (cat: LoungeCatSpec, chonk: LoungeChonkLevel) => void;
  onGagTriggered?: (cat: LoungeCatSpec, chonk: LoungeChonkLevel) => void;
  onBoxKnock?: (skin: ContainerSkinId, cat: LoungeCatSpec) => void;
}

export interface CatLoungeSnapshot {
  catId: LoungeCatId;
  containerSkin: ContainerSkinId;
  chonk: LoungeChonkLevel;
  nightMode: boolean;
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

const INK = '#3A281E';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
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
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(2, radius * 0.06);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius - 1.5, 0, Math.PI * 2);
  ctx.clip();

  const r = radius * 0.64;
  // 双耳
  for (const sx of [-1, 1] as const) {
    ctx.save();
    ctx.translate(sx * r * 0.62, -r * 0.56);
    ctx.rotate(sx * 0.28);
    ctx.fillStyle = resolveEarFill(spec, sx);
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(2, radius * 0.06);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.34, r * 0.25);
    ctx.quadraticCurveTo(-r * 0.1, -r * 0.45, r * 0.24, -r * 0.24);
    ctx.quadraticCurveTo(r * 0.38, r * 0.08, r * 0.24, r * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = spec.earInnerHex;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.16, r * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 圆嘟嘟包子脸
  ctx.fillStyle = spec.furBaseHex;
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(2, radius * 0.065);
  ctx.beginPath();
  ctx.ellipse(0, r * 0.14, r * 1.02, r * 0.86, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.clip();
  drawFaceCoatMarkings(ctx, spec, r);
  ctx.restore();

  ctx.beginPath();
  ctx.ellipse(0, r * 0.14, r * 1.02, r * 0.86, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 亮晶晶豆豆眼 + 粉腮红 + 粉鼻 + W 嘴
  for (const sx of [-1, 1] as const) {
    const ex = sx * r * 0.38;
    const ey = r * 0.08;
    const eyeHex = sx === -1 ? spec.eyeLeftHex : spec.eyeRightHex;
    ctx.fillStyle = eyeHex;
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.5, radius * 0.045);
    ctx.beginPath();
    ctx.arc(ex, ey, r * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1E1510';
    ctx.beginPath();
    ctx.arc(ex, ey, r * 0.095, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex - r * 0.055, ey - r * 0.055, r * 0.052, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 146, 168, 0.36)';
    ctx.beginPath();
    ctx.ellipse(sx * r * 0.56, r * 0.32, r * 0.18, r * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = spec.earInnerHex;
  ctx.beginPath();
  ctx.moveTo(-r * 0.1, r * 0.28);
  ctx.lineTo(r * 0.1, r * 0.28);
  ctx.lineTo(0, r * 0.39);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.6, radius * 0.048);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, r * 0.39);
  ctx.quadraticCurveTo(-r * 0.11, r * 0.52, -r * 0.22, r * 0.45);
  ctx.moveTo(0, r * 0.39);
  ctx.quadraticCurveTo(r * 0.11, r * 0.52, r * 0.22, r * 0.45);
  ctx.stroke();

  ctx.restore();

  // 外圈描边
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(2, radius * 0.06);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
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

function drawFaceCoatMarkings(
  ctx: CanvasRenderingContext2D,
  spec: LoungeCatSpec,
  r: number
): void {
  switch (spec.pattern) {
    case 'orange_tabby':
    case 'orange_white':
    case 'lihua': {
      ctx.strokeStyle = spec.furAccentHex;
      ctx.lineWidth = Math.max(2, r * 0.095);
      ctx.lineCap = 'round';
      for (const offset of [-0.22, 0, 0.22]) {
        ctx.beginPath();
        ctx.moveTo(offset * r, -r * 0.66);
        ctx.lineTo(offset * r * 0.78, -r * 0.26);
        ctx.stroke();
      }
      if (spec.pattern === 'orange_white') {
        ctx.fillStyle = '#FFF9F0';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.56, r * 0.72, r * 0.46, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'cow': {
      ctx.fillStyle = spec.furAccentHex;
      ctx.beginPath();
      ctx.ellipse(-r * 0.52, -r * 0.34, r * 0.54, r * 0.44, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(r * 0.54, -r * 0.38, r * 0.48, r * 0.4, 0.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'calico':
    case 'lucky_koi': {
      ctx.fillStyle = spec.furAccentHex;
      ctx.beginPath();
      ctx.arc(-r * 0.56, -r * 0.26, r * 0.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spec.furSecondaryHex ?? '#3A3431';
      ctx.beginPath();
      ctx.arc(r * 0.56, -r * 0.22, r * 0.46, 0, Math.PI * 2);
      ctx.fill();
      if (spec.id === 'lucky_koi' || spec.pattern === 'lucky_koi') {
        // 招财锦鲤眉心一枚赤金吉兆圆斑 + 额头金瓣锦鳞纹
        ctx.fillStyle = '#F5B82E';
        ctx.beginPath();
        ctx.arc(0, -r * 0.36, r * 0.23, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#E8562A';
        ctx.beginPath();
        ctx.arc(0, -r * 0.36, r * 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'siamese':
    case 'ragdoll': {
      ctx.fillStyle = spec.furAccentHex;
      ctx.globalAlpha = spec.pattern === 'siamese' ? 0.88 : 0.62;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.18, r * 0.54, r * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      break;
    }
    case 'tortie': {
      ctx.fillStyle = spec.furAccentHex;
      ctx.beginPath();
      ctx.arc(-r * 0.48, -r * 0.18, r * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spec.furSecondaryHex ?? '#F5C469';
      ctx.beginPath();
      ctx.arc(r * 0.45, r * 0.2, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'silver_shaded': {
      ctx.fillStyle = spec.furAccentHex;
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.52, r * 0.9, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      break;
    }
    case 'peach_mochi': {
      ctx.fillStyle = spec.furAccentHex;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.arc(-r * 0.5, -r * 0.3, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spec.furSecondaryHex ?? '#F7C99E';
      ctx.beginPath();
      ctx.arc(r * 0.48, -r * 0.24, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      break;
    }
    default:
      break;
  }
}

/**
 * 方案 A · 主页透明底「正面探头纸箱萌猫」手绘矢量渲染器（H5 / 小红书 / 微信三端共享）：
 * - 100% 透明底直落暖米纸面，零边框、零玻璃反光、零俯视长条香肠畸变
 * - 正面微俯 30° 圆润绘本造型：蓬松双耳、亮晶晶双高光大眼（自然眨眼）、两只小爪搭在纸箱翻盖上、尾巴轻摆
 * - 支持全部 13 种花色与 5 种装猫容器，轻点触发弹性回弹 + 弯眼微笑 + 飘心 + 软萌短喵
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
  private chonk: LoungeChonkLevel = 'normal';
  private nightMode = false;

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

  setChonk(level: LoungeChonkLevel, _animate = true): void {
    this.chonk = level;
  }

  setNightMode(night: boolean): void {
    this.nightMode = night;
  }

  setPlayMood(_mood: LoungePlayMood): void {
    // 保持主页安静呼吸，不弹粗黑边文字气泡
  }

  showBubble(_text: string, _durationSec = 2.0): void {
    // 方案 A 取消浮夸文字气泡，保留纯净画面
  }

  getStateSnapshot(): CatLoungeSnapshot {
    return {
      catId: this.catId,
      containerSkin: this.containerSkin,
      chonk: this.chonk,
      nightMode: this.nightMode,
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
    const cy = this.logicalH * 0.54;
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
    this.triggerJoyReaction(this.logicalW * 0.5, this.logicalH * 0.42);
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

    this.callbacks.onNuzzleMeow?.(spec, this.chonk);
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
    // 100% 透明底，无缝融入暖米纸面，彻底告别相框与隔断感
    ctx.clearRect(0, 0, w, h);

    const spec = getLoungeCatSpec(this.catId);
    const scale = clamp(Math.min(w / 270, h / 242), 0.82, 1.24);
    const cx = w * 0.5;
    const baseY = h * 0.54;

    ctx.save();
    ctx.translate(cx, baseY);
    ctx.scale(scale, scale);

    const breath = Math.sin(this.timeSec * 2.1) * 2.0;

    // 1. 柔和地面投影（把纸箱稳稳落在暖纸桌面上）
    const shadowGrad = ctx.createRadialGradient(0, 66, 8, 0, 66, 108);
    shadowGrad.addColorStop(0, 'rgba(116, 82, 48, 0.2)');
    shadowGrad.addColorStop(0.65, 'rgba(116, 82, 48, 0.08)');
    shadowGrad.addColorStop(1, 'rgba(116, 82, 48, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.beginPath();
    ctx.ellipse(0, 66, 108, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. 右后方慢摇蓬松小尾巴
    this.drawWaggingTail(ctx, spec);

    // 3. 容器后翻盖与暖深箱内腔
    this.drawContainerBack(ctx);

    // 4. 正面微俯 30° 圆润探头萌猫（快切入关时顺滑缩入箱内）
    const duckDropY = this.packDuckActive ? this.packDuckProgress * this.packDuckProgress * 54 : 0;
    ctx.save();
    ctx.translate(0, -28 + breath + this.bounceY + duckDropY);
    const sx = 1 + this.squash * 0.65;
    const sy = 1 - this.squash * 0.55;
    ctx.scale(sx, sy);
    this.drawPeekingCatHead(ctx, spec);
    ctx.restore();

    // 5. 容器前箱壁与封箱胶带细节
    this.drawContainerFront(ctx);

    // 6. 两只圆嘟嘟小爪搭在箱沿上（缩箱入关后半程顺势收进箱内）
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
    const sway = Math.sin(this.timeSec * 1.9) * 9 + (this.happyTimer > 0 ? Math.sin(this.timeSec * 12) * 5 : 0);
    ctx.save();
    ctx.lineCap = 'round';

    const drawTailCurve = (): void => {
      ctx.beginPath();
      ctx.moveTo(64, 34);
      ctx.bezierCurveTo(96, 26, 106 + sway * 0.45, -6, 92 + sway, -28);
    };

    // 粗可可外轮廓
    ctx.strokeStyle = INK;
    ctx.lineWidth = 17.5;
    drawTailCurve();
    ctx.stroke();

    // 尾巴主毛色
    ctx.strokeStyle =
      spec.pattern === 'cow' || spec.pattern === 'siamese'
        ? spec.furAccentHex
        : spec.furBaseHex;
    ctx.lineWidth = 12;
    drawTailCurve();
    ctx.stroke();

    // 尾尖白点/深点小装饰
    if (spec.pattern === 'orange_tabby' || spec.pattern === 'lihua') {
      ctx.fillStyle = spec.furAccentHex;
      ctx.beginPath();
      ctx.arc(92 + sway, -28, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (spec.pattern === 'orange_white' || spec.pattern === 'cow') {
      ctx.fillStyle = '#FFF9F0';
      ctx.beginPath();
      ctx.arc(92 + sway, -28, 5.2, 0, Math.PI * 2);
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
      ctx.fillStyle = '#B7E6F8';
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
      ctx.fillStyle = '#F2E3CA';
      for (const sx of [-1, 1] as const) {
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
      // 瓦楞纸箱 / 运动鞋盒向外摊开的两侧后翻盖
      const flapFill = this.containerSkin === 'torn_shoebox' ? '#DF7460' : '#EAC591';
      ctx.fillStyle = flapFill;
      ctx.beginPath();
      ctx.moveTo(-halfW, rimY);
      ctx.lineTo(-halfW - 22, rimY - 22);
      ctx.lineTo(-halfW + 26, rimY - 26);
      ctx.lineTo(-halfW + 36, rimY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(halfW, rimY);
      ctx.lineTo(halfW + 22, rimY - 22);
      ctx.lineTo(halfW - 26, rimY - 26);
      ctx.lineTo(halfW - 36, rimY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 暖暗箱内腔，衬托猫咪剪影
    ctx.fillStyle = '#5B3E2B';
    roundRectPath(ctx, -halfW + 6, rimY - 10, boxW - 12, 34, 8);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawPeekingCatHead(ctx: CanvasRenderingContext2D, spec: LoungeCatSpec): void {
    const r = 46;

    // 微微探出箱口的毛茸茸小肩膀
    ctx.save();
    ctx.fillStyle =
      spec.pattern === 'orange_white' || spec.pattern === 'cow' || spec.pattern === 'ragdoll'
        ? '#FFF9F0'
        : spec.furBaseHex;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(0, 26, 48, 28, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 蓬松双耳（带自然微抖动）
    const twitchOffset = Math.sin(this.timeSec * 24) * 0.14 * this.earTwitch;
    for (const sx of [-1, 1] as const) {
      ctx.save();
      ctx.translate(sx * r * 0.68, -r * 0.56);
      ctx.rotate(sx * (0.28 + twitchOffset));
      ctx.fillStyle = resolveEarFill(spec, sx);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.34, r * 0.28);
      ctx.quadraticCurveTo(-r * 0.12, -r * 0.52, r * 0.22, -r * 0.26);
      ctx.quadraticCurveTo(r * 0.4, r * 0.08, r * 0.22, r * 0.34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = spec.earInnerHex;
      ctx.beginPath();
      ctx.ellipse(-r * 0.02, -r * 0.02, r * 0.15, r * 0.21, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 圆嘟嘟大脸颊（略带下腮弧度的梨形圆脸，比生硬椭圆可爱得多）
    const traceHeadPath = (): void => {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.78);
      ctx.bezierCurveTo(r * 0.78, -r * 0.78, r * 1.14, -r * 0.22, r * 1.06, r * 0.34);
      ctx.bezierCurveTo(r * 0.98, r * 0.84, r * 0.48, r * 0.94, 0, r * 0.92);
      ctx.bezierCurveTo(-r * 0.48, r * 0.94, -r * 0.98, r * 0.84, -r * 1.06, r * 0.34);
      ctx.bezierCurveTo(-r * 1.14, -r * 0.22, -r * 0.78, -r * 0.78, 0, -r * 0.78);
      ctx.closePath();
    };

    ctx.fillStyle = spec.furBaseHex;
    traceHeadPath();
    ctx.fill();

    // 裁切在脸内绘制 13 种花色特征斑纹
    ctx.save();
    traceHeadPath();
    ctx.clip();
    drawFaceCoatMarkings(ctx, spec, r);
    ctx.restore();

    // 重新补画清晰柔和的可可描边
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.9;
    ctx.lineJoin = 'round';
    traceHeadPath();
    ctx.stroke();

    // 双眼（轻点欢快弯眼 ^ ^ / 定时自然眨眼 / 平时亮晶晶双高光圆眼）
    const blinkScaleY =
      this.blinkProgress > 0
        ? Math.max(0.08, Math.abs(Math.cos(this.blinkProgress * Math.PI)))
        : 1;

    for (const sx of [-1, 1] as const) {
      const ex = sx * r * 0.39;
      const ey = r * 0.08;

      if (this.happyTimer > 0) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, ey + 4, r * 0.18, Math.PI * 1.14, Math.PI * 1.86);
        ctx.stroke();
      } else {
        ctx.save();
        ctx.translate(ex, ey);
        ctx.scale(1, blinkScaleY);

        const eyeHex = sx === -1 ? spec.eyeLeftHex : spec.eyeRightHex;
        ctx.fillStyle = eyeHex;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.175, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#1E1510';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.105, 0, Math.PI * 2);
        ctx.fill();

        // 双高光点睛
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(-r * 0.052, -r * 0.055, r * 0.052, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(r * 0.05, r * 0.045, r * 0.025, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      // 柔和淡粉腮红
      ctx.fillStyle = 'rgba(255, 146, 168, 0.34)';
      ctx.beginPath();
      ctx.ellipse(sx * r * 0.62, r * 0.34, r * 0.19, r * 0.11, 0, 0, Math.PI * 2);
      ctx.fill();

      // 细腻短胡须
      ctx.strokeStyle = 'rgba(58, 40, 30, 0.68)';
      ctx.lineWidth = 1.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx * r * 0.78, r * 0.24);
      ctx.lineTo(sx * r * 1.16, r * 0.18);
      ctx.moveTo(sx * r * 0.8, r * 0.39);
      ctx.lineTo(sx * r * 1.15, r * 0.44);
      ctx.stroke();
    }

    // 小粉鼻 + 温柔 W 嘴
    ctx.fillStyle = spec.earInnerHex;
    ctx.beginPath();
    ctx.moveTo(-r * 0.095, r * 0.26);
    ctx.lineTo(r * 0.095, r * 0.26);
    ctx.lineTo(0, r * 0.37);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, r * 0.37);
    ctx.quadraticCurveTo(-r * 0.11, r * 0.51, -r * 0.22, r * 0.43);
    ctx.moveTo(0, r * 0.37);
    ctx.quadraticCurveTo(r * 0.11, r * 0.51, r * 0.22, r * 0.43);
    ctx.stroke();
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
      ctx.fillStyle = '#CF5E4B';
      roundRectPath(ctx, x, y, boxW, boxH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#E47B69';
      roundRectPath(ctx, x - 4, y - 2, boxW + 8, 18, 6);
      ctx.fill();
      ctx.stroke();

      // 透气孔 + 白鞋码小标
      ctx.fillStyle = '#FFF6E8';
      ctx.beginPath();
      ctx.arc(x + 24, y + 40, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      roundRectPath(ctx, x + boxW - 44, y + 32, 30, 22, 4);
      ctx.fill();
      ctx.fillStyle = '#9C4131';
      ctx.fillRect(x + boxW - 39, y + 38, 20, 3);
      ctx.fillRect(x + boxW - 39, y + 44, 14, 3);
    } else if (this.containerSkin === 'open_laptop') {
      // 未合盖键盘底座
      ctx.fillStyle = '#D2DBE5';
      roundRectPath(ctx, x - 6, y, boxW + 12, boxH - 4, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#606D7E';
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 7; col++) {
          roundRectPath(ctx, x + 10 + col * 19, y + 16 + row * 14, 14, 9, 2.5);
          ctx.fill();
        }
      }
    } else if (this.containerSkin === 'air_fryer') {
      // 空气炸锅内胆
      ctx.fillStyle = '#47505E';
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
      ctx.fillStyle = '#FFF7EA';
      roundRectPath(ctx, x + 2, y, boxW - 4, boxH, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#E05A47';
      ctx.fillRect(x + 4, y + 28, boxW - 8, 14);
      ctx.fillStyle = '#FFF7EA';
      ctx.fillRect(x + 26, y + 33, boxW - 52, 4);
    } else if (this.containerSkin === 'felt_nest') {
      // 毛毡猫窝主体
      ctx.fillStyle = '#EBD9BE';
      roundRectPath(ctx, x - 2, y + 2, boxW + 4, boxH - 2, 22);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.strokeStyle = '#9C7B56';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([6, 5]);
      roundRectPath(ctx, x + 8, y + 12, boxW - 16, boxH - 22, 14);
      ctx.stroke();
      ctx.restore();
    } else if (this.containerSkin === 'lucky_pouch') {
      // 招财快递袋主体
      ctx.fillStyle = '#C9382C';
      roundRectPath(ctx, x + 2, y, boxW - 4, boxH, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F5C451';
      ctx.fillRect(x + 4, y + 18, boxW - 8, 6);
      ctx.beginPath();
      ctx.arc(0, y + 44, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#9A2319';
      ctx.font = '900 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('旺', 0, y + 45);
    } else {
      // 经典暖牛皮瓦楞纸箱 + 标志性橙色封箱胶带
      const bodyGrad = ctx.createLinearGradient(0, y, 0, y + boxH);
      bodyGrad.addColorStop(0, '#E1B379');
      bodyGrad.addColorStop(1, '#CE9B60');
      ctx.fillStyle = bodyGrad;
      roundRectPath(ctx, x, y, boxW, boxH, 11);
      ctx.fill();
      ctx.stroke();

      // 中央封箱橙胶带
      ctx.fillStyle = '#E06D1B';
      ctx.fillRect(x + 1.5, y + 25, boxW - 3, 18);
      ctx.strokeStyle = 'rgba(58, 40, 30, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + 1.5, y + 25);
      ctx.lineTo(x + boxW - 1.5, y + 25);
      ctx.moveTo(x + 1.5, y + 43);
      ctx.lineTo(x + boxW - 1.5, y + 43);
      ctx.stroke();

      // 右下角极简热敏面单小标贴（点题不喧宾夺主）
      ctx.fillStyle = '#FFF8EB';
      ctx.strokeStyle = 'rgba(58, 40, 30, 0.55)';
      ctx.lineWidth = 1.3;
      roundRectPath(ctx, x + boxW - 44, y + 47, 32, 18, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(58, 40, 30, 0.55)';
      ctx.fillRect(x + boxW - 39, y + 52, 18, 2.2);
      ctx.fillRect(x + boxW - 39, y + 57, 12, 2.2);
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
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';

    for (const sx of [-1, 1] as const) {
      const px = sx * 36;
      const py = 2 + offsetY;
      ctx.fillStyle = pawFill;
      ctx.beginPath();
      ctx.ellipse(px, py, 15.5, 11, sx * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 两条精致小爪缝
      ctx.beginPath();
      ctx.moveTo(px - 4.5, py + 2.5);
      ctx.lineTo(px - 4.5, py + 8.5);
      ctx.moveTo(px + 4.5, py + 2.5);
      ctx.lineTo(px + 4.5, py + 8.5);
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
