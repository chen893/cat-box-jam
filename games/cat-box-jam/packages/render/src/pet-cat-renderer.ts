import {
  getLoungeCatSpec,
  type LoungeCatId,
  type LoungeCatSpec,
} from '@cat-box-jam/core';
import { roundRectPath } from './cat-art.ts';
import type { BoardCanvasHost, CanvasLike } from './host-types.ts';

export type PetStrokeZone = 'head' | 'back' | 'rump';

export interface PetCatCallbacks {
  onFurBrush?: (speed01: number, zone: PetStrokeZone) => void;
  onPurrIntensity?: (intensity01: number, catId: LoungeCatId) => void;
  onBlissStep?: (stepIndex: number, catId: LoungeCatId) => void;
  onClimaxMeow?: (cat: LoungeCatSpec) => void;
  onNuzzle?: (cat: LoungeCatSpec) => void;
}

export interface PetArtAssets {
  bg?: CanvasImageSource | null;
  hand?: CanvasImageSource | null;
  cats?: Partial<Record<LoungeCatId, CanvasImageSource | null>>;
}

export interface PetCatSnapshot {
  catId: LoungeCatId;
  bliss01: number;
  melt01: number;
  earPress01: number;
  rumpLiftPx: number;
  tailAlert01: number;
  nuzzleActive: boolean;
  climaxActive: boolean;
  climaxCount: number;
  bodyAspectRatio: number;
  isStroking: boolean;
  usingPainterlyArt: boolean;
}

interface VariantTintSpec {
  baseId: LoungeCatId;
  tintColor: string;
  compositeOp: GlobalCompositeOperation;
  tintAlpha: number;
  secondTintColor?: string;
  secondAlpha?: number;
}

const VARIANT_TINT_MAP: Partial<Record<LoungeCatId, VariantTintSpec>> = {
  orange_white: {
    baseId: 'calico_cat',
    tintColor: '#FFD698',
    compositeOp: 'source-atop',
    tintAlpha: 0.22,
  },
  lihua_tabby: {
    baseId: 'orange_tabby',
    tintColor: '#6C695E',
    compositeOp: 'source-atop',
    tintAlpha: 0.36,
  },
  silver_shaded: {
    baseId: 'ragdoll_cat',
    tintColor: '#B3C0CE',
    compositeOp: 'source-atop',
    tintAlpha: 0.3,
  },
  british_blue: {
    baseId: 'void_cat',
    tintColor: '#768AA6',
    compositeOp: 'source-atop',
    tintAlpha: 0.44,
  },
  tortie_cat: {
    baseId: 'calico_cat',
    tintColor: '#5B361E',
    compositeOp: 'source-atop',
    tintAlpha: 0.34,
  },
  cream_puff: {
    baseId: 'ragdoll_cat',
    tintColor: '#FFE0A6',
    compositeOp: 'source-atop',
    tintAlpha: 0.24,
  },
  snow_oddeye: {
    baseId: 'ragdoll_cat',
    tintColor: '#FFFCF6',
    compositeOp: 'source-atop',
    tintAlpha: 0.34,
  },
  peach_mochi: {
    baseId: 'ragdoll_cat',
    tintColor: '#FFB8A8',
    compositeOp: 'source-atop',
    tintAlpha: 0.24,
  },
};

function getImageDimensions(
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

interface SpineNode {
  baseX: number;
  baseY: number;
  dy: number;
  vy: number;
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

interface WindArc {
  x: number;
  y: number;
  angle: number;
  age: number;
  life: number;
  len: number;
}

const INK = '#3A281E';
const SPINE_XS = [-36, -10, 18, 46, 72] as const;
const SPINE_YS = [-42, -59, -63, -55, -34] as const;
const BASE_BODY_WIDTH = 164;
const BASE_BODY_HEIGHT = 116;

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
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

/**
 * 独立无纸箱「大福侧卧横撸」纯 Canvas 2D 渲染器（H5 / 小红书 / 微信三端共享）：
 * - 100% 透明底直落暖米纸面，彻底无纸箱、无外框、无塑料竖向高光、无假人手
 * - 躯干长宽比严格 ≤ 1.5:1（圆胖大福面包体态）+ 正面可爱圆润包子脸
 * - 5 节点弹簧脊背物理：过头压耳低迎 → 过背拱起贴手 → 过臀翘高且尾巴竖成问号 → 连撸 ~2.5s 全身麻薯摊软弯眼飘心短喵 → 松手补蹭半拍
 */
export class PetCatRenderer {
  private readonly canvas: CanvasLike;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly host: BoardCanvasHost;
  private readonly callbacks: PetCatCallbacks;

  private logicalW = 360;
  private logicalH = 380;
  private dpr = 1;
  private rafId: number | null = null;
  private lastTimeMs = 0;
  private timeSec = 0;
  private active = false;
  private unsubVisibility: (() => void) | null = null;

  private catId: LoungeCatId = 'orange_tabby';

  // 5 节点脊柱弹簧（从颈后到圆润臀部）
  private readonly spine: SpineNode[] = SPINE_XS.map((x, i) => ({
    baseX: x,
    baseY: SPINE_YS[i]!,
    dy: 0,
    vy: 0,
  }));

  // 触控与抚摸状态
  private pointerDown = false;
  private pointerX = 0;
  private pointerY = 0;
  private prevPointerX = 0;
  private prevPointerY = 0;
  private strokeMovedPx = 0;
  private strokeActiveSec = 0;
  private brushDistAccum = 0;
  private windDistAccum = 0;
  private lastStrokeDirX = 1;

  // 渐进情绪与部位物理状态
  private bliss01 = 0;
  private melt01 = 0;
  private lastBlissStep = 0;
  private earPress01 = 0;
  private earPressTarget = 0;
  private headDipY = 0;
  private headDipTarget = 0;
  private headLeanX = 0;
  private headLeanTarget = 0;
  private rumpLiftPx = 0;
  private rumpLiftTarget = 0;
  private tailAlert01 = 0;
  private tailAlertTarget = 0;

  // 松手补蹭与满槽高潮状态
  private nuzzleTimer = 0;
  private nuzzleDirX = 0;
  private nuzzleDirY = 0;
  private climaxTimer = 0;
  private climaxHeartCooldown = 0;
  private climaxCount = 0;
  private climaxTriggeredThisStroke = false;

  // 换猫微弹跳与自然眨眼
  private swapBounceY = 0;
  private swapBounceVy = 0;
  private nextBlinkSec = 3.1;
  private blinkProgress = 0;

  // 厚涂毛绒分层位图资源（加载完成自动切入 28 条带弹簧形变模式，未加载自动优雅降级矢量）
  private artAssets: PetArtAssets = {};
  private readonly tintedCatCache = new Map<LoungeCatId, CanvasImageSource>();

  // 温柔针织手掌跟随与入出平滑态
  private handPresence = 0;
  private handX = 0;
  private handY = 0;
  private handVelX = 0;
  private handVelY = 0;
  private handLiftY = 0;
  private lastPurrEmitted = 0;

  private readonly hearts: HeartParticle[] = [];
  private readonly windArcs: WindArc[] = [];
  private treatFlyProgress = 1;
  private treatBubbleTimer = 0;
  private treatBubbleText = '';
  private treatFeedCount = 0;

  constructor(
    canvas: CanvasLike,
    host: BoardCanvasHost,
    callbacks: PetCatCallbacks = {}
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('PetCatRenderer failed to acquire 2d context');
    }
    this.ctx = ctx;
    this.host = host;
    this.callbacks = callbacks;

    this.resize();
    this.unsubVisibility = this.host.onVisibilityChange(() => {
      if (this.host.isHidden()) {
        this.handlePointerCancel();
      } else {
        this.lastTimeMs = this.host.now();
      }
    });
  }

  setAssets(assets: PetArtAssets): void {
    this.artAssets = {
      bg: assets.bg !== undefined ? assets.bg : this.artAssets.bg,
      hand: assets.hand !== undefined ? assets.hand : this.artAssets.hand,
      cats: assets.cats
        ? { ...(this.artAssets.cats ?? {}), ...assets.cats }
        : this.artAssets.cats,
    };
    this.tintedCatCache.clear();
  }

  hasLoadedBitmaps(): boolean {
    return this.resolveCatBitmap(this.catId) !== null;
  }

  getPosterArtForCat(catId: LoungeCatId = this.catId): {
    catImage: CanvasImageSource | null;
    bgImage: CanvasImageSource | null;
  } {
    const bg = getImageDimensions(this.artAssets.bg) ? this.artAssets.bg! : null;
    return {
      catImage: this.resolveCatBitmap(catId),
      bgImage: bg,
    };
  }

  setCat(catId: LoungeCatId): void {
    if (this.catId === catId) return;
    this.catId = catId;
    this.bliss01 = 0;
    this.melt01 = 0;
    this.lastBlissStep = 0;
    this.climaxTimer = 0;
    this.nuzzleTimer = 0;
    this.climaxTriggeredThisStroke = false;
    this.swapBounceY = -12;
    this.swapBounceVy = 0;
    this.hearts.length = 0;
    this.windArcs.length = 0;
    this.emitPurrIntensity(0, true);
  }

  getCatId(): LoungeCatId {
    return this.catId;
  }

  /** 返回当前画布内猫咪从头顶到臀部的逻辑坐标，供测试或外层定位参考 */
  getStrokeZoneLogical(): {
    headX: number;
    spineY: number;
    rumpX: number;
    centerY: number;
  } {
    const { cx, cy, scale } = this.computeTransform();
    return {
      headX: cx - 72 * scale,
      spineY: cy - 30 * scale,
      rumpX: cx + 78 * scale,
      centerY: cy,
    };
  }

  getStateSnapshot(): PetCatSnapshot {
    const effectiveW = BASE_BODY_WIDTH * (1 + this.melt01 * 0.1);
    const effectiveH = BASE_BODY_HEIGHT * (1 - this.melt01 * 0.08);
    return {
      catId: this.catId,
      bliss01: this.bliss01,
      melt01: this.melt01,
      earPress01: this.earPress01,
      rumpLiftPx: this.rumpLiftPx,
      tailAlert01: this.tailAlert01,
      nuzzleActive: this.nuzzleTimer > 0,
      climaxActive: this.climaxTimer > 0,
      climaxCount: this.climaxCount,
      bodyAspectRatio: Number((effectiveW / effectiveH).toFixed(3)),
      isStroking: this.pointerDown,
      usingPainterlyArt: this.hasLoadedBitmaps(),
    };
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.resize();
    this.lastTimeMs = this.host.now();
    const tick = (nowMs: number): void => {
      if (!this.active) return;
      const dt = clamp((nowMs - this.lastTimeMs) / 1000, 0.001, 0.05);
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
    this.handlePointerCancel();
    this.emitPurrIntensity(0, true);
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
    const w = Math.max(220, Math.round(size.width || 360));
    const h = Math.max(200, Math.round(size.height || 360));
    const dpr = clamp(this.host.getDevicePixelRatio() || 1, 1, 2);
    this.logicalW = w;
    this.logicalH = h;
    this.dpr = dpr;

    const physW = Math.round(w * dpr);
    const physH = Math.round(h * dpr);
    if (this.canvas.width !== physW || this.canvas.height !== physH) {
      this.canvas.width = physW;
      this.canvas.height = physH;
    }
  }

  renderFrame(dtSec = 1 / 60): void {
    const safeDt = clamp(dtSec, 0.001, 0.05);
    this.update(safeDt);
    this.render();
  }

  handlePointerDown(clientX: number, clientY: number): void {
    const pt = this.host.clientToCanvasLogical(clientX, clientY);
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return;
    this.pointerDown = true;
    this.pointerX = pt.x;
    this.pointerY = pt.y;
    this.prevPointerX = pt.x;
    this.prevPointerY = pt.y;
    if (this.handPresence < 0.05) {
      this.handX = pt.x;
      this.handY = pt.y;
    }
    this.handVelX = 0;
    this.handVelY = 0;
    this.strokeMovedPx = 0;
    this.strokeActiveSec = 0;
    this.brushDistAccum = 0;
    this.windDistAccum = 0;
    this.nuzzleTimer = 0;
    this.climaxTriggeredThisStroke = false;

    this.applyTouchAt(pt.x, pt.y, 0, 0);
  }

  handlePointerMove(clientX: number, clientY: number): void {
    if (!this.pointerDown) return;
    const pt = this.host.clientToCanvasLogical(clientX, clientY);
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return;

    const dx = pt.x - this.prevPointerX;
    const dy = pt.y - this.prevPointerY;
    const dist = Math.hypot(dx, dy);
    this.prevPointerX = pt.x;
    this.prevPointerY = pt.y;
    this.pointerX = pt.x;
    this.pointerY = pt.y;
    this.handVelX = clamp(this.handVelX * 0.5 + dx * 0.5, -36, 36);
    this.handVelY = clamp(this.handVelY * 0.5 + dy * 0.5, -28, 28);

    if (dist < 0.5) return;
    if (Math.abs(dx) > 0.4) {
      this.lastStrokeDirX = dx >= 0 ? 1 : -1;
    }

    this.applyTouchAt(pt.x, pt.y, dx, dy);
  }

  handlePointerUp(): void {
    if (!this.pointerDown) return;
    this.pointerDown = false;

    // 有效顺毛后松手：猫头意犹未尽朝指尖方向补蹭半拍
    if (this.strokeMovedPx >= 18) {
      const { cx, cy, scale } = this.computeTransform();
      const headCx = cx - 60 * scale;
      const headCy = cy - 22 * scale;
      const rawDx = this.pointerX - headCx;
      const rawDy = this.pointerY - headCy;
      const len = Math.max(1, Math.hypot(rawDx, rawDy));
      this.nuzzleDirX = clamp(rawDx / len, -1, 1);
      this.nuzzleDirY = clamp(rawDy / len, -0.7, 0.7);
      this.nuzzleTimer = 0.48;
      this.callbacks.onNuzzle?.(getLoungeCatSpec(this.catId));
    }

    this.earPressTarget = 0;
    this.headDipTarget = 0;
    this.headLeanTarget = 0;
    this.rumpLiftTarget = 0;
    this.tailAlertTarget = 0;
  }

  handlePointerCancel(): void {
    this.pointerDown = false;
    this.earPressTarget = 0;
    this.headDipTarget = 0;
    this.headLeanTarget = 0;
    this.rumpLiftTarget = 0;
    this.tailAlertTarget = 0;
  }

  /**
   * 投喂小鱼干：触发欢快弹跳、瞬间满槽幸福麻薯态、6 颗飘心与撒娇短喵
   */
  feedFishTreat(): void {
    const spec = getLoungeCatSpec(this.catId);
    this.swapBounceY = -16;
    this.swapBounceVy = -40;
    this.bliss01 = 1;
    this.melt01 = Math.max(this.melt01, 0.82);
    this.lastBlissStep = 3;
    this.climaxTriggeredThisStroke = true;
    this.climaxTimer = 2.6;
    this.climaxCount += 1;
    this.treatFlyProgress = 0;
    this.treatBubbleTimer = 2.0;
    const phrases = ['咔嚓咔嚓！', '喵呜~', '呼噜呼噜~'];
    this.treatBubbleText = phrases[this.treatFeedCount % phrases.length]!;
    this.treatFeedCount += 1;

    const { cx, cy, scale } = this.computeTransform();
    for (let i = 0; i < 6; i++) {
      this.hearts.push({
        x: cx + (i - 2.5) * 26 * scale + (Math.random() - 0.5) * 14,
        y: cy - (56 + (i % 3) * 12) * scale,
        vx: (Math.random() - 0.5) * 28,
        vy: -42 - Math.random() * 24,
        age: 0,
        life: 1.05 + Math.random() * 0.28,
        size: 7 + Math.random() * 3.5,
      });
    }

    this.callbacks.onClimaxMeow?.(spec);
    this.renderFrame(1 / 60);
  }

  private computeTransform(): { cx: number; cy: number; scale: number } {
    if (this.hasLoadedBitmaps()) {
      const catSize = clamp(
        Math.min(this.logicalW * 0.86, this.logicalH * 0.44),
        236,
        396
      );
      return {
        cx: this.logicalW * 0.5,
        cy: this.logicalH * 0.52,
        scale: catSize / 280,
      };
    }
    const scale = clamp(
      Math.min(this.logicalW / 290, this.logicalH / 250),
      0.84,
      1.32
    );
    return {
      cx: this.logicalW * 0.48,
      cy: this.logicalH * 0.54,
      scale,
    };
  }

  private applyTouchAt(px: number, py: number, dx: number, dy: number): void {
    const { cx, cy, scale } = this.computeTransform();
    const lx = (px - cx) / scale;
    const ly = (py - cy) / scale;

    // 宽松但精准的猫咪轮廓命中包络（覆盖头部、整条拱背、圆臀与蓬松卷尾）
    const inHitArea = lx >= -138 && lx <= 136 && ly >= -112 && ly <= 112;
    if (!inHitArea) {
      this.earPressTarget = 0;
      this.headDipTarget = 0;
      this.rumpLiftTarget = 0;
      this.tailAlertTarget = 0;
      return;
    }

    const dist = Math.hypot(dx, dy);
    const u = clamp((lx + 106) / 206, 0, 1);

    // 1. 头部区间（压耳低迎贴向指尖）
    if (u < 0.36) {
      const headWeight = 1 - u / 0.36;
      this.earPressTarget = Math.max(0.55, 0.96 * headWeight);
      this.headDipTarget = 5 + 4.5 * headWeight;
      this.headLeanTarget = clamp((lx + 62) * 0.16, -7, 7);
    } else {
      this.earPressTarget = 0.28 + this.bliss01 * 0.32;
      this.headDipTarget = 2 + this.bliss01 * 3;
      this.headLeanTarget = clamp(this.lastStrokeDirX * 2.5, -4, 4);
    }

    // 2. 脊背 5 节点弹簧（手掌划过处顺势温柔拱起迎手，形成鲜活波浪）
    for (let i = 0; i < this.spine.length; i++) {
      const node = this.spine[i]!;
      const horizDist = Math.abs(lx - node.baseX);
      const influence = Math.max(0, 1 - horizDist / 56);
      if (influence > 0) {
        // 顺毛划过时脊背向上微拱贴手 + 伴随速度驱动的柔软弹性脉冲
        const archImpulse = -130 * influence * (0.55 + clamp(dist / 22, 0, 0.8));
        node.vy += archImpulse * 0.045;
        node.dy = clamp(node.dy - influence * 1.4, -15, 9);
      }
    }

    // 3. 臀部区间（屁股弹性翘高 + 箱外尾巴瞬间欢快竖成问号）
    if (u > 0.62) {
      const rumpWeight = clamp((u - 0.62) / 0.38, 0, 1);
      this.rumpLiftTarget = 8 + 10 * rumpWeight;
      this.tailAlertTarget = 0.65 + 0.35 * rumpWeight;
    } else {
      this.rumpLiftTarget = this.bliss01 * 3.5;
      this.tailAlertTarget = this.bliss01 * 0.35;
    }

    // 4. 连续有效拖动推进隐藏愉悦值（~2.5s 连续顺毛达满槽高潮）
    if (dist > 0.5) {
      this.strokeMovedPx += dist;
      this.brushDistAccum += dist;
      this.windDistAccum += dist;

      // 优先奖励水平顺毛滑动（约 4 次舒缓来回 / ~2.5s 达满槽麻薯高潮）
      const horizRatio = clamp(Math.abs(dx) / Math.max(1, dist), 0.35, 1);
      const gain = (dist / 780) * horizRatio;
      this.bliss01 = clamp(this.bliss01 + gain, 0, 1);

      const speed01 = clamp(dist / 26, 0.12, 1);
      if (this.brushDistAccum >= 26) {
        this.brushDistAccum = 0;
        const zone: PetStrokeZone = u < 0.36 ? 'head' : u > 0.62 ? 'rump' : 'back';
        this.callbacks.onFurBrush?.(speed01, zone);
      }

      if (this.windDistAccum >= 22) {
        this.windDistAccum = 0;
        this.windArcs.push({
          x: px,
          y: py,
          angle: Math.atan2(dy, dx),
          age: 0,
          life: 0.28,
          len: 16 + speed01 * 12,
        });
      }

      // 3 段式轻盈音阶正反馈
      const step = Math.floor(this.bliss01 * 4);
      if (step > this.lastBlissStep && step <= 3) {
        this.lastBlissStep = step;
        this.callbacks.onBlissStep?.(step, this.catId);
      }

      // 满槽高潮（连撸约 2.5s）：全身麻薯摊软 + 弯眼 + 飘 3 颗淡粉小心心 + 短喵
      if (this.bliss01 >= 0.99 && !this.climaxTriggeredThisStroke) {
        this.triggerClimax();
      }
    }
  }

  private triggerClimax(): void {
    const spec = getLoungeCatSpec(this.catId);
    this.climaxTriggeredThisStroke = true;
    this.climaxTimer = 2.2;
    this.climaxCount += 1;

    const { cx, cy, scale } = this.computeTransform();
    for (let i = 0; i < 3; i++) {
      this.hearts.push({
        x: cx - (42 - i * 32) * scale + (Math.random() - 0.5) * 14,
        y: cy - (62 + i * 6) * scale,
        vx: (Math.random() - 0.5) * 20,
        vy: -36 - Math.random() * 18,
        age: 0,
        life: 0.92 + Math.random() * 0.25,
        size: 6 + Math.random() * 3,
      });
    }

    this.callbacks.onClimaxMeow?.(spec);
  }

  private update(dt: number): void {
    this.timeSec += dt;

    // 换猫轻弹跳弹簧
    this.swapBounceVy += (-this.swapBounceY * 180 - this.swapBounceVy * 14) * dt;
    this.swapBounceY = clamp(this.swapBounceY + this.swapBounceVy * dt, -18, 10);

    // 5 节点脊柱阻尼弹簧（含相邻节点耦合传递波浪）
    for (let i = 0; i < this.spine.length; i++) {
      const node = this.spine[i]!;
      let neighborPull = 0;
      if (i > 0) neighborPull += (this.spine[i - 1]!.dy - node.dy) * 34;
      if (i < this.spine.length - 1) neighborPull += (this.spine[i + 1]!.dy - node.dy) * 34;

      const accel = -node.dy * 135 + neighborPull - node.vy * 13;
      node.vy += accel * dt;
      node.dy = clamp(node.dy + node.vy * dt, -16, 10);
    }

    // 抚摸持续时长也能稳步推进愉悦值（确保慢撸 ~2.5s 稳定达到满槽）
    if (this.pointerDown && this.strokeMovedPx > 8) {
      this.strokeActiveSec += dt;
      if (this.strokeActiveSec <= 4.0) {
        this.bliss01 = clamp(this.bliss01 + dt * 0.11, 0, 1);
        if (this.bliss01 >= 0.99 && !this.climaxTriggeredThisStroke) {
          this.triggerClimax();
        }
      }
      // 持续轻抚期间保持温柔融化状态，并定时续飘淡粉小心心，让满槽喜悦持续可见
      if (this.climaxTriggeredThisStroke) {
        this.climaxTimer = Math.max(this.climaxTimer, 1.4);
        this.climaxHeartCooldown -= dt;
        if (this.climaxHeartCooldown <= 0 && this.hearts.length < 6) {
          this.climaxHeartCooldown = 0.44;
          const { cx, cy, scale } = this.computeTransform();
          this.hearts.push({
            x: cx + (Math.random() - 0.5) * 96 * scale,
            y: cy - (56 + Math.random() * 18) * scale,
            vx: (Math.random() - 0.5) * 18,
            vy: -34 - Math.random() * 16,
            age: 0,
            life: 1.05 + Math.random() * 0.25,
            size: 7 + Math.random() * 3,
          });
        }
      }
    } else if (!this.pointerDown && this.climaxTimer <= 0) {
      // 松手且高潮过后，愉悦值温柔缓慢回落，随时可再次开启下一轮顺毛
      this.bliss01 = Math.max(0, this.bliss01 - dt * 0.18);
      if (this.bliss01 < 0.25) {
        this.lastBlissStep = 0;
      }
    }

    if (this.climaxTimer > 0) {
      this.climaxTimer = Math.max(0, this.climaxTimer - dt);
    }

    // 麻薯液化摊软度平滑追踪（高潮时达 1.0，其余跟随愉悦值柔顺展开）
    const meltTarget =
      this.climaxTimer > 0 ? 1 : clamp((this.bliss01 - 0.35) / 0.65, 0, 0.78);
    this.melt01 += (meltTarget - this.melt01) * Math.min(1, dt * 5.2);

    // 真猫呼噜声呼吸感强度输出（仅在持续顺毛且愉悦度上升后温柔淡入，松手平稳归零）
    const purrTarget =
      this.pointerDown || this.climaxTimer > 0
        ? clamp((this.bliss01 - 0.22) / 0.78, 0, 1) * (this.pointerDown ? 1 : 0.68)
        : 0;
    this.emitPurrIntensity(purrTarget, false);

    // 压耳、低头迎手、翘臀与问号尾平滑插值
    const lerpFast = Math.min(1, dt * 10);
    const lerpMed = Math.min(1, dt * 7);
    this.earPress01 += (this.earPressTarget - this.earPress01) * lerpFast;
    this.headDipY += (this.headDipTarget - this.headDipY) * lerpFast;
    this.headLeanX += (this.headLeanTarget - this.headLeanX) * lerpMed;
    this.rumpLiftPx += (this.rumpLiftTarget - this.rumpLiftPx) * lerpFast;
    this.tailAlert01 += (this.tailAlertTarget - this.tailAlert01) * lerpMed;

    // 松手补蹭半拍衰减
    if (this.nuzzleTimer > 0) {
      this.nuzzleTimer = Math.max(0, this.nuzzleTimer - dt);
    }

    // 温柔针织手掌平滑入场、跟手与轻抬离场
    const handTarget = this.pointerDown ? 1 : 0;
    const handLerp = Math.min(1, dt * (this.pointerDown ? 15 : 8.5));
    this.handPresence += (handTarget - this.handPresence) * handLerp;
    if (this.handPresence < 0.004 && !this.pointerDown) {
      this.handPresence = 0;
    }
    if (this.pointerDown) {
      const followLerp = Math.min(1, dt * 26);
      this.handX += (this.pointerX - this.handX) * followLerp;
      this.handY += (this.pointerY - this.handY) * followLerp;
      this.handLiftY += (0 - this.handLiftY) * Math.min(1, dt * 16);
    } else {
      this.handLiftY += (-14 - this.handLiftY) * Math.min(1, dt * 8);
    }
    this.handVelX *= Math.pow(0.06, dt);
    this.handVelY *= Math.pow(0.06, dt);

    // 自然眨眼
    if (this.blinkProgress > 0) {
      this.blinkProgress += dt * 7.2;
      if (this.blinkProgress >= 1) {
        this.blinkProgress = 0;
        this.nextBlinkSec = this.timeSec + 3.2 + Math.random() * 2.2;
      }
    } else if (this.timeSec >= this.nextBlinkSec && this.bliss01 < 0.35 && this.climaxTimer <= 0) {
      this.blinkProgress = 0.01;
    }

    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const p = this.hearts[i]!;
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy *= 0.97;
      if (p.age >= p.life) this.hearts.splice(i, 1);
    }

    for (let i = this.windArcs.length - 1; i >= 0; i--) {
      const w = this.windArcs[i]!;
      w.age += dt;
      if (w.age >= w.life) this.windArcs.splice(i, 1);
    }

    if (this.treatFlyProgress < 1) {
      this.treatFlyProgress = Math.min(1, this.treatFlyProgress + dt * 2.1);
    }
    if (this.treatBubbleTimer > 0) {
      this.treatBubbleTimer = Math.max(0, this.treatBubbleTimer - dt);
    }
  }

  private resolveCatBitmap(catId: LoungeCatId): CanvasImageSource | null {
    const direct = this.artAssets.cats?.[catId];
    if (getImageDimensions(direct)) {
      return direct!;
    }

    const cached = this.tintedCatCache.get(catId);
    if (cached && getImageDimensions(cached)) {
      return cached;
    }

    const variant = VARIANT_TINT_MAP[catId];
    if (variant) {
      const baseImg = this.artAssets.cats?.[variant.baseId];
      const dim = getImageDimensions(baseImg);
      if (baseImg && dim) {
        const off = this.host.createOffscreenCanvas(dim.w, dim.h);
        const offCtx = off ? off.getContext('2d') : null;
        if (off && offCtx) {
          offCtx.clearRect(0, 0, dim.w, dim.h);
          offCtx.drawImage(baseImg, 0, 0, dim.w, dim.h);
          offCtx.save();
          offCtx.globalCompositeOperation = variant.compositeOp;
          offCtx.globalAlpha = variant.tintAlpha;
          offCtx.fillStyle = variant.tintColor;
          offCtx.fillRect(0, 0, dim.w, dim.h);
          if (variant.secondTintColor && variant.secondAlpha) {
            offCtx.globalAlpha = variant.secondAlpha;
            offCtx.fillStyle = variant.secondTintColor;
            offCtx.fillRect(0, 0, dim.w, dim.h);
          }
          offCtx.restore();
          const source = off as unknown as CanvasImageSource;
          this.tintedCatCache.set(catId, source);
          return source;
        }
        return baseImg;
      }
    }

    if (catId === 'orange_tabby') {
      const fallback = this.artAssets.cats?.orange_tabby;
      if (getImageDimensions(fallback)) {
        return fallback!;
      }
    }
    return null;
  }

  private emitPurrIntensity(intensity01: number, force: boolean): void {
    const clamped = clamp(intensity01, 0, 1);
    if (!force && Math.abs(clamped - this.lastPurrEmitted) < 0.015) {
      return;
    }
    this.lastPurrEmitted = clamped;
    this.callbacks.onPurrIntensity?.(clamped, this.catId);
  }

  private sampleSpineDy(t: number): number {
    const clamped = clamp(t, 0, 1);
    const f = clamped * (this.spine.length - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(this.spine.length - 1, i0 + 1);
    const frac = f - i0;
    const s0 = this.spine[i0]!.dy;
    const s1 = this.spine[i1]!.dy;
    return s0 + (s1 - s0) * frac;
  }

  private render(): void {
    const ctx = this.ctx;
    const w = this.logicalW;
    const h = this.logicalH;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const catImg = this.resolveCatBitmap(this.catId);
    if (catImg) {
      this.renderPainterlyScene(ctx, w, h, catImg);
      ctx.restore();
      return;
    }

    const spec = getLoungeCatSpec(this.catId);
    const { cx, cy, scale } = this.computeTransform();
    const breath = Math.sin(this.timeSec * 2.0) * 1.8;

    // 暖阳亚麻软垫背景（有背景图时柔和铺底，无图时自动绘暖米手账光晕）
    this.drawCoverBackground(ctx, w, h, cx, cy);

    ctx.save();
    ctx.translate(cx, cy + this.swapBounceY);
    ctx.scale(scale, scale);

    // 1. 柔和地面投影（随麻薯摊软略微变宽，稳稳贴合暖米纸面）
    const shadowRx = 112 * (1 + this.melt01 * 0.12);
    const shadowGrad = ctx.createRadialGradient(4, 52, 10, 4, 52, shadowRx);
    shadowGrad.addColorStop(0, 'rgba(116, 82, 48, 0.21)');
    shadowGrad.addColorStop(0.62, 'rgba(116, 82, 48, 0.08)');
    shadowGrad.addColorStop(1, 'rgba(116, 82, 48, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.beginPath();
    ctx.ellipse(4, 52, shadowRx, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. 毛茸尾巴（平时低垂轻摇，撸到臀部立刻欢快竖成问号）
    this.drawTail(ctx, spec);

    // 3. 大福面包侧卧圆润躯干（5 节点弹簧脊背波浪 + 麻薯摊软液化，长宽比 ≤ 1.5:1）
    ctx.save();
    const meltScaleX = 1 + this.melt01 * 0.1;
    const meltScaleY = 1 - this.melt01 * 0.08;
    ctx.translate(0, 48);
    ctx.scale(meltScaleX, meltScaleY);
    ctx.translate(0, -48);
    this.drawDaifukuBody(ctx, spec, breath);
    ctx.restore();

    // 4. 左侧正面可爱圆润包子脸（含压耳、低迎贴手、松手补蹭半拍与三段式眼睛）
    const nuzzleSin =
      this.nuzzleTimer > 0 ? Math.sin((this.nuzzleTimer / 0.48) * Math.PI) : 0;
    const headX = -62 + this.headLeanX + this.nuzzleDirX * nuzzleSin * 11 - this.melt01 * 5;
    const headY =
      -20 +
      breath * 0.8 +
      this.headDipY +
      this.nuzzleDirY * nuzzleSin * 7 +
      this.melt01 * 8;
    const headRot = clamp(
      (this.headLeanX * 0.015 + this.nuzzleDirX * nuzzleSin * 0.11),
      -0.18,
      0.18
    );

    ctx.save();
    ctx.translate(headX, headY);
    ctx.rotate(headRot);
    this.drawFrontCuteHead(ctx, spec);
    ctx.restore();

    // 5. 下巴下方揣着的小圆肉垫（高愉悦度时轻柔微踩）
    this.drawTuckedFrontPaw(ctx, spec, breath);

    ctx.restore();

    // 6. 顺毛时的极淡暖光晕 + 可可色细弧风纹（绝不画写实假人手）
    this.drawStrokeAtmosphere(ctx);

    // 7. 满槽飘出的淡粉小心心 + 投喂小鱼干飞入与俏皮气泡反馈
    this.drawHearts(ctx);
    this.drawTreatFeedback(ctx, cx, cy, scale);

    ctx.restore();
  }

  private drawTail(ctx: CanvasRenderingContext2D, spec: LoungeCatSpec): void {
    const alert = this.tailAlert01;
    const idleSway = Math.sin(this.timeSec * 2.0) * 10;
    const happyWag = Math.sin(this.timeSec * 8.5) * 6 * alert;
    const baseY = 26 - this.rumpLiftPx * 0.65;

    // 平时低垂向右侧展开，alert → 1 时欢快高举卷成「？」问号弧
    const cp1x = 112 + (1 - alert) * 10;
    const cp1y = 26 - alert * 44;
    const cp2x = 128 - alert * 16 + idleSway * 0.35;
    const cp2y = 6 - alert * 86;
    const tipX = 114 - alert * 22 + idleSway * (1 - alert * 0.5) + happyWag;
    const tipY = -12 - alert * 72 + Math.sin(this.timeSec * 2.4) * 4;

    const traceTail = (): void => {
      ctx.beginPath();
      ctx.moveTo(76, baseY);
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, tipX, tipY);
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 18;
    traceTail();
    ctx.stroke();

    ctx.strokeStyle =
      spec.pattern === 'cow' || spec.pattern === 'siamese'
        ? spec.furAccentHex
        : spec.furBaseHex;
    ctx.lineWidth = 12.2;
    traceTail();
    ctx.stroke();

    if (spec.pattern === 'orange_tabby' || spec.pattern === 'lihua') {
      ctx.fillStyle = spec.furAccentHex;
      ctx.beginPath();
      ctx.arc(tipX, tipY, 5.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (spec.pattern === 'orange_white' || spec.pattern === 'cow') {
      ctx.fillStyle = '#FFF9F0';
      ctx.beginPath();
      ctx.arc(tipX, tipY, 5.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawDaifukuBody(
    ctx: CanvasRenderingContext2D,
    spec: LoungeCatSpec,
    breath: number
  ): void {
    const pts = this.spine.map((n, idx) => {
      const rumpBonus = idx >= 3 ? -this.rumpLiftPx * (idx === 4 ? 1 : 0.62) : 0;
      const breathOffset = breath * (idx === 1 || idx === 2 ? 1.15 : 0.7);
      return {
        x: n.baseX,
        y: n.baseY + n.dy + rumpBonus + breathOffset,
      };
    });

    const p0 = pts[0]!;
    const p1 = pts[1]!;
    const p2 = pts[2]!;
    const p3 = pts[3]!;
    const p4 = pts[4]!;

    const traceBody = (): void => {
      const m01x = (p0.x + p1.x) * 0.5;
      const m01y = (p0.y + p1.y) * 0.5;
      const m12x = (p1.x + p2.x) * 0.5;
      const m12y = (p1.y + p2.y) * 0.5;
      const m23x = (p2.x + p3.x) * 0.5;
      const m23y = (p2.y + p3.y) * 0.5;
      const m34x = (p3.x + p4.x) * 0.5;
      const m34y = (p3.y + p4.y) * 0.5;

      ctx.beginPath();
      // 从左前胸底部起笔，经中点二次样条沿 5 节点弹簧脊背划出丝滑无折角的圆润大福背线
      ctx.moveTo(-74, 34);
      ctx.quadraticCurveTo(-74, -28, p0.x, p0.y);
      ctx.quadraticCurveTo(p0.x + 8, p0.y - 6, m01x, m01y);
      ctx.quadraticCurveTo(p1.x, p1.y, m12x, m12y);
      ctx.quadraticCurveTo(p2.x, p2.y, m23x, m23y);
      ctx.quadraticCurveTo(p3.x, p3.y, m34x, m34y);
      ctx.quadraticCurveTo(p4.x + 6, p4.y - 2, 88, 8 - this.rumpLiftPx * 0.55);
      // 右侧圆嘟嘟臀部弧线落回平贴桌面的软肚底
      ctx.bezierCurveTo(
        96,
        36 - this.rumpLiftPx * 0.25,
        78,
        48,
        46,
        48
      );
      ctx.lineTo(-48, 48);
      ctx.quadraticCurveTo(-72, 48, -74, 34);
      ctx.closePath();
    };

    ctx.save();
    ctx.fillStyle = spec.furBaseHex;
    traceBody();
    ctx.fill();

    // 裁切在圆润躯干内绘制 13 花色斑纹与哑光柔阴影（严禁任何塑料竖向高光条）
    ctx.save();
    traceBody();
    ctx.clip();
    this.drawBodyCoatMarkings(ctx, spec);

    // 底部极淡哑光暖地影过渡，增添绘本立体感
    const bellyShade = ctx.createLinearGradient(0, 26, 0, 50);
    bellyShade.addColorStop(0, 'rgba(58, 40, 30, 0)');
    bellyShade.addColorStop(1, 'rgba(58, 40, 30, 0.1)');
    ctx.fillStyle = bellyShade;
    ctx.fillRect(-90, 26, 200, 26);
    ctx.restore();

    // 补画粗可可绘本外轮廓
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.0;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    traceBody();
    ctx.stroke();

    // 右侧收拢的小后腿弯弧折线（让团子一看就是盘腿卧着的可爱小猫）
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(28, 45);
    ctx.quadraticCurveTo(22, 14, 52, 12 - this.rumpLiftPx * 0.35);
    ctx.quadraticCurveTo(72, 12 - this.rumpLiftPx * 0.35, 72, 34 - this.rumpLiftPx * 0.2);
    ctx.stroke();

    ctx.restore();
  }

  private drawBodyCoatMarkings(
    ctx: CanvasRenderingContext2D,
    spec: LoungeCatSpec
  ): void {
    switch (spec.pattern) {
      case 'orange_tabby':
      case 'lihua': {
        ctx.strokeStyle = spec.furAccentHex;
        ctx.lineWidth = 8.5;
        ctx.lineCap = 'round';
        for (const sx of [-18, 6, 30, 54]) {
          ctx.beginPath();
          ctx.moveTo(sx, -68);
          ctx.quadraticCurveTo(sx + 5, -34, sx - 2, -6);
          ctx.stroke();
        }
        break;
      }
      case 'orange_white': {
        // 雪白软肚皮与前胸围兜
        ctx.fillStyle = '#FFF9F0';
        ctx.beginPath();
        ctx.ellipse(-10, 38, 92, 26, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = spec.furAccentHex;
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        for (const sx of [0, 24, 48]) {
          ctx.beginPath();
          ctx.moveTo(sx, -66);
          ctx.quadraticCurveTo(sx + 4, -38, sx, -18);
          ctx.stroke();
        }
        break;
      }
      case 'cow': {
        ctx.fillStyle = spec.furAccentHex;
        ctx.beginPath();
        ctx.ellipse(8, -36, 42, 32, -0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(66, -16, 30, 26, 0.2, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'calico':
      case 'lucky_koi':
      case 'peach_mochi': {
        ctx.fillStyle = spec.furAccentHex;
        ctx.beginPath();
        ctx.ellipse(4, -34, 42, 34, -0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = spec.furSecondaryHex ?? '#3A3431';
        ctx.beginPath();
        ctx.ellipse(58, -18, 34, 30, 0.25, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'siamese':
      case 'ragdoll': {
        ctx.fillStyle = spec.furAccentHex;
        ctx.globalAlpha = spec.pattern === 'siamese' ? 0.22 : 0.16;
        ctx.beginPath();
        ctx.ellipse(22, -38, 66, 34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        break;
      }
      case 'tortie': {
        ctx.fillStyle = spec.furAccentHex;
        ctx.beginPath();
        ctx.arc(-8, -28, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = spec.furSecondaryHex ?? '#F5C469';
        ctx.beginPath();
        ctx.arc(38, -22, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = spec.furAccentHex;
        ctx.beginPath();
        ctx.arc(64, 8, 20, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'silver_shaded': {
        ctx.fillStyle = spec.furAccentHex;
        ctx.globalAlpha = 0.24;
        ctx.beginPath();
        ctx.ellipse(16, -48, 86, 36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        break;
      }
      default:
        break;
    }
  }

  private drawFrontCuteHead(
    ctx: CanvasRenderingContext2D,
    spec: LoungeCatSpec
  ): void {
    const r = 42;
    const earFlat = this.earPress01;

    // 蓬松双耳（抚摸头顶时惬意向外后压平）
    for (const sx of [-1, 1] as const) {
      ctx.save();
      ctx.translate(sx * (r * 0.68 + earFlat * 4), -r * 0.54 + earFlat * 9);
      ctx.rotate(sx * (0.28 + earFlat * 0.56));
      ctx.fillStyle = resolveEarFill(spec, sx);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.34, r * 0.28);
      ctx.quadraticCurveTo(-r * 0.12, -r * 0.5, r * 0.22, -r * 0.24);
      ctx.quadraticCurveTo(r * 0.38, r * 0.08, r * 0.22, r * 0.32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = spec.earInnerHex;
      ctx.beginPath();
      ctx.ellipse(-r * 0.02, -r * 0.02, r * 0.14, r * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 梨形圆嘟嘟大脸颊（随麻薯摊软略微横向变宽更显圆润）
    const rxScale = 1 + this.melt01 * 0.08;
    const ryScale = 1 - this.melt01 * 0.05;
    const traceHead = (): void => {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.78 * ryScale);
      ctx.bezierCurveTo(
        r * 0.78 * rxScale,
        -r * 0.78 * ryScale,
        r * 1.14 * rxScale,
        -r * 0.2 * ryScale,
        r * 1.06 * rxScale,
        r * 0.34 * ryScale
      );
      ctx.bezierCurveTo(
        r * 0.98 * rxScale,
        r * 0.84 * ryScale,
        r * 0.48 * rxScale,
        r * 0.94 * ryScale,
        0,
        r * 0.92 * ryScale
      );
      ctx.bezierCurveTo(
        -r * 0.48 * rxScale,
        r * 0.94 * ryScale,
        -r * 0.98 * rxScale,
        r * 0.84 * ryScale,
        -r * 1.06 * rxScale,
        r * 0.34 * ryScale
      );
      ctx.bezierCurveTo(
        -r * 1.14 * rxScale,
        -r * 0.2 * ryScale,
        -r * 0.78 * rxScale,
        -r * 0.78 * ryScale,
        0,
        -r * 0.78 * ryScale
      );
      ctx.closePath();
    };

    ctx.fillStyle = spec.furBaseHex;
    traceHead();
    ctx.fill();

    ctx.save();
    traceHead();
    ctx.clip();
    this.drawFaceMarkings(ctx, spec, r);
    ctx.restore();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.9;
    ctx.lineJoin = 'round';
    traceHead();
    ctx.stroke();

    // 三段式眼睛：亮眼 → 惬意半眯 → 满槽幸福弯眼 ^ ^
    const happyEyes = this.climaxTimer > 0 || this.bliss01 >= 0.86;
    const halfLidded = !happyEyes && this.bliss01 >= 0.35;
    const blinkScaleY =
      this.blinkProgress > 0
        ? Math.max(0.08, Math.abs(Math.cos(this.blinkProgress * Math.PI)))
        : 1;

    for (const sx of [-1, 1] as const) {
      const ex = sx * r * 0.38;
      const ey = r * 0.08;

      if (happyEyes) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, ey + 4, r * 0.18, Math.PI * 1.14, Math.PI * 1.86);
        ctx.stroke();
      } else if (halfLidded) {
        // 惬意半眯享受眼
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ex - r * 0.17, ey + 1);
        ctx.quadraticCurveTo(ex, ey + 5.5, ex + r * 0.17, ey + 1);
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

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(-r * 0.052, -r * 0.055, r * 0.052, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(r * 0.05, r * 0.045, r * 0.024, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      // 淡粉腮红（越舒服越微微泛红）
      ctx.fillStyle = `rgba(255, 142, 166, ${(0.3 + this.bliss01 * 0.24).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(sx * r * 0.62, r * 0.34, r * 0.19, r * 0.11, 0, 0, Math.PI * 2);
      ctx.fill();

      // 短胡须
      ctx.strokeStyle = 'rgba(58, 40, 30, 0.66)';
      ctx.lineWidth = 1.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx * r * 0.78, r * 0.24);
      ctx.lineTo(sx * r * 1.15, r * 0.18);
      ctx.moveTo(sx * r * 0.8, r * 0.39);
      ctx.lineTo(sx * r * 1.14, r * 0.44);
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

  private drawFaceMarkings(
    ctx: CanvasRenderingContext2D,
    spec: LoungeCatSpec,
    r: number
  ): void {
    switch (spec.pattern) {
      case 'orange_tabby':
      case 'orange_white':
      case 'lihua': {
        ctx.strokeStyle = spec.furAccentHex;
        ctx.lineWidth = 3.8;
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
      case 'lucky_koi':
      case 'peach_mochi': {
        ctx.fillStyle = spec.furAccentHex;
        ctx.beginPath();
        ctx.arc(-r * 0.56, -r * 0.26, r * 0.52, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = spec.furSecondaryHex ?? '#3A3431';
        ctx.beginPath();
        ctx.arc(r * 0.56, -r * 0.22, r * 0.46, 0, Math.PI * 2);
        ctx.fill();
        if (spec.pattern === 'lucky_koi') {
          ctx.fillStyle = spec.furAccentHex;
          ctx.beginPath();
          ctx.arc(0, -r * 0.34, r * 0.16, 0, Math.PI * 2);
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
      default:
        break;
    }
  }

  private drawTuckedFrontPaw(
    ctx: CanvasRenderingContext2D,
    spec: LoungeCatSpec,
    breath: number
  ): void {
    const pawFill =
      spec.pattern === 'orange_white' ||
      spec.pattern === 'cow' ||
      spec.pattern === 'calico' ||
      spec.pattern === 'ragdoll'
        ? '#FFF9F0'
        : spec.pattern === 'siamese'
          ? spec.furAccentHex
          : spec.furBaseHex;

    const knead = this.bliss01 > 0.45 ? Math.sin(this.timeSec * 6) * 2.2 * this.bliss01 : 0;

    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.fillStyle = pawFill;

    const px = -56 - this.melt01 * 5;
    const py = 42 + breath * 0.3 + knead;
    ctx.beginPath();
    ctx.ellipse(px, py, 16, 10.5, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(px - 5, py + 2);
    ctx.lineTo(px - 5, py + 7.5);
    ctx.moveTo(px + 3, py + 2.5);
    ctx.lineTo(px + 3, py + 8);
    ctx.stroke();
    ctx.restore();
  }

  private drawStrokeAtmosphere(ctx: CanvasRenderingContext2D): void {
    // 跟随指尖的极淡暖光晕（替代丑陋假人手）
    if (this.pointerDown) {
      const grad = ctx.createRadialGradient(
        this.pointerX,
        this.pointerY,
        4,
        this.pointerX,
        this.pointerY,
        36
      );
      grad.addColorStop(0, 'rgba(255, 248, 228, 0.56)');
      grad.addColorStop(0.55, 'rgba(245, 206, 148, 0.22)');
      grad.addColorStop(1, 'rgba(245, 206, 148, 0)');
      ctx.save();
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(this.pointerX, this.pointerY, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2 根可可色细弧顺毛风纹
    for (const arc of this.windArcs) {
      const alpha = Math.max(0, 1 - arc.age / arc.life) * 0.42;
      ctx.save();
      ctx.translate(arc.x, arc.y);
      ctx.rotate(arc.angle);
      ctx.strokeStyle = `rgba(90, 62, 42, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 1.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-arc.len, -5);
      ctx.quadraticCurveTo(-arc.len * 0.4, -10, 0, -4);
      ctx.moveTo(-arc.len * 0.85, 5);
      ctx.quadraticCurveTo(-arc.len * 0.35, 1, 2, 5);
      ctx.stroke();
      ctx.restore();
    }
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

  private renderPainterlyScene(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    catImg: CanvasImageSource
  ): void {
    const { cx, cy, scale } = this.computeTransform();

    // 1. 满屏暖阳亚麻织物软垫背景 + 午后微光浮尘
    this.drawCoverBackground(ctx, w, h, cx, cy);

    // 2. 厚涂毛绒猫咪 28 条带弹簧形变 + 柔和接触阴影
    this.drawFluffyCatBitmapMesh(ctx, catImg, cx, cy + this.swapBounceY, scale);

    // 3. 高潮暖金光晕与轻柔顺毛风纹（无手图时补充极淡风纹）
    if (this.bliss01 > 0.25 || this.climaxTimer > 0) {
      const glowAlpha = clamp(
        (this.bliss01 - 0.2) * 0.14 + (this.climaxTimer > 0 ? 0.08 : 0),
        0,
        0.2
      );
      const glowR = 168 * scale;
      const glowGrad = ctx.createRadialGradient(cx, cy - 10 * scale, 18, cx, cy - 10 * scale, glowR);
      glowGrad.addColorStop(0, `rgba(255, 232, 174, ${glowAlpha.toFixed(3)})`);
      glowGrad.addColorStop(0.65, `rgba(255, 214, 152, ${(glowAlpha * 0.4).toFixed(3)})`);
      glowGrad.addColorStop(1, 'rgba(255, 214, 152, 0)');
      ctx.save();
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(cx, cy - 10 * scale, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (!getImageDimensions(this.artAssets.hand)) {
      this.drawStrokeAtmosphere(ctx);
    }

    // 4. 满槽飘出的淡粉小心心 + 投喂小鱼干飞入与俏皮气泡反馈
    this.drawHearts(ctx);
    this.drawTreatFeedback(ctx, cx, cy, scale);

    // 5. 温柔燕麦针织袖口右手（掌心压毛接触影 + 无缝延伸至底边的针织袖臂）
    this.drawPainterlyHandWithSleeve(ctx, scale);
  }

  private drawTreatFeedback(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    scale: number
  ): void {
    // 1) 金黄小鱼干抛物线飞向猫嘴
    if (this.treatFlyProgress < 1) {
      const t = this.treatFlyProgress;
      const startX = this.logicalW * 0.78;
      const startY = this.logicalH * 0.78;
      const endX = cx - 72 * scale;
      const endY = cy - 18 * scale;
      const fx = startX + (endX - startX) * t;
      const fy = startY + (endY - startY) * t - Math.sin(t * Math.PI) * 96;
      const fScale = (1 - t * 0.45) * clamp(scale, 0.85, 1.25);

      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(-0.45 - t * 1.4);
      ctx.scale(fScale, fScale);
      ctx.fillStyle = '#F6B64E';
      ctx.strokeStyle = '#6A3D18';
      ctx.lineWidth = 2;
      // 鱼身
      ctx.beginPath();
      ctx.ellipse(0, 0, 14, 7.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 鱼尾
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(20, -6.5);
      ctx.lineTo(20, 6.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 鱼眼与酥脆纹
      ctx.fillStyle = '#3B2314';
      ctx.beginPath();
      ctx.arc(-7.5, -1.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2) 投喂后暖米手账风俏皮气泡台词
    if (this.treatBubbleTimer > 0 && this.treatBubbleText) {
      const fadeIn = clamp((2.4 - this.treatBubbleTimer) / 0.18, 0, 1);
      const fadeOut = clamp(this.treatBubbleTimer / 0.35, 0, 1);
      const alpha = Math.min(fadeIn, fadeOut);
      const liftY = (1 - fadeIn) * 10;
      const bx = cx;
      const by = cy - 118 * scale - liftY;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 13px "PingFang SC", "Hiragino Sans GB", sans-serif';
      const tw = ctx.measureText(this.treatBubbleText).width + 28;
      const th = 32;
      const rx = bx - tw * 0.5;
      const ry = by - th * 0.5;

      // 暖米磨砂气泡主体（兼容全端 Canvas 2D，不依赖原生 roundRect）
      ctx.fillStyle = 'rgba(255, 250, 240, 0.96)';
      ctx.strokeStyle = '#E08A3C';
      ctx.lineWidth = 1.8;
      roundRectPath(ctx, rx, ry, tw, th, 16);
      ctx.fill();
      ctx.stroke();

      // 底部小尖角
      ctx.beginPath();
      ctx.moveTo(bx - 6, ry + th - 1);
      ctx.lineTo(bx, ry + th + 6);
      ctx.lineTo(bx + 6, ry + th - 1);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#5A3416';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.treatBubbleText, bx, by + 0.5);
      ctx.restore();
    }
  }

  private drawCoverBackground(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    cx: number,
    cy: number
  ): void {
    const bgImg = this.artAssets.bg;
    const bgDim = getImageDimensions(bgImg);
    if (bgImg && bgDim) {
      const coverScale = Math.max(w / bgDim.w, h / bgDim.h);
      const drawW = bgDim.w * coverScale;
      const drawH = bgDim.h * coverScale;
      const dx = (w - drawW) * 0.5;
      const dy = (h - drawH) * 0.52;
      ctx.drawImage(bgImg, dx, dy, drawW, drawH);
    } else {
      const fallbackBg = ctx.createLinearGradient(0, 0, 0, h);
      fallbackBg.addColorStop(0, '#F7EEDF');
      fallbackBg.addColorStop(1, '#EADCC4');
      ctx.fillStyle = fallbackBg;
      ctx.fillRect(0, 0, w, h);
    }

    // 顶部与底部极轻柔的自然光影过渡，确保悬浮无框文字清晰可读且无硬边卡片
    const topVeil = ctx.createLinearGradient(0, 0, 0, Math.min(180, h * 0.24));
    topVeil.addColorStop(0, 'rgba(247, 238, 223, 0.72)');
    topVeil.addColorStop(0.6, 'rgba(247, 238, 223, 0.28)');
    topVeil.addColorStop(1, 'rgba(247, 238, 223, 0)');
    ctx.fillStyle = topVeil;
    ctx.fillRect(0, 0, w, Math.min(180, h * 0.24));

    const bottomH = Math.min(168, h * 0.22);
    const bottomVeil = ctx.createLinearGradient(0, h - bottomH, 0, h);
    bottomVeil.addColorStop(0, 'rgba(247, 238, 223, 0)');
    bottomVeil.addColorStop(0.45, 'rgba(247, 238, 223, 0.46)');
    bottomVeil.addColorStop(1, 'rgba(247, 238, 223, 0.84)');
    ctx.fillStyle = bottomVeil;
    ctx.fillRect(0, h - bottomH, w, bottomH);

    // 午后阳光细微浮尘颗粒（极轻、不抢眼）
    this.drawSunbeamMotes(ctx, cx, cy, w, h);
  }

  private drawSunbeamMotes(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    w: number,
    h: number
  ): void {
    ctx.save();
    for (let i = 0; i < 7; i++) {
      const phase = i * 1.37 + this.timeSec * (0.28 + (i % 3) * 0.08);
      const mx = cx + Math.sin(phase) * (w * 0.34);
      const my = cy - h * 0.12 + Math.cos(phase * 0.75 + i) * (h * 0.18);
      const alpha = (0.18 + 0.16 * Math.sin(phase * 1.4)) * (1 + this.bliss01 * 0.4);
      const r = 1.6 + (i % 3) * 0.8;
      ctx.fillStyle = `rgba(255, 245, 212, ${clamp(alpha, 0, 0.48).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawFluffyCatBitmapMesh(
    ctx: CanvasRenderingContext2D,
    catImg: CanvasImageSource,
    cx: number,
    cy: number,
    scale: number
  ): void {
    const dim = getImageDimensions(catImg);
    if (!dim) return;

    const baseSize = 280 * scale;
    const drawW = baseSize * (1 + this.melt01 * 0.085);
    const drawH = baseSize * (1 - this.melt01 * 0.064);
    const left = cx - drawW * 0.5;
    const top = cy - drawH * 0.5 + this.melt01 * 8 * scale;

    // 1. 贴合亚麻软垫的暖褐柔焦接触影（躯干主影 + 右下卷尾轻影，随麻薯摊软略宽）
    ctx.save();
    const bodyShadowRx = drawW * 0.43;
    const bodyShadowRy = drawH * 0.24;
    const bodyShadowCy = cy + drawH * 0.14;
    const bodyShadowGrad = ctx.createRadialGradient(
      cx - drawW * 0.02,
      bodyShadowCy,
      bodyShadowRx * 0.15,
      cx - drawW * 0.02,
      bodyShadowCy,
      bodyShadowRx
    );
    bodyShadowGrad.addColorStop(0, 'rgba(72, 46, 26, 0.26)');
    bodyShadowGrad.addColorStop(0.58, 'rgba(72, 46, 26, 0.12)');
    bodyShadowGrad.addColorStop(1, 'rgba(72, 46, 26, 0)');
    ctx.fillStyle = bodyShadowGrad;
    ctx.beginPath();
    ctx.ellipse(cx - drawW * 0.02, bodyShadowCy, bodyShadowRx, bodyShadowRy, -0.04, 0, Math.PI * 2);
    ctx.fill();

    const tailShadowX = cx + drawW * 0.22;
    const tailShadowY = cy + drawH * 0.34;
    const tailShadowRx = drawW * 0.21;
    const tailShadowGrad = ctx.createRadialGradient(
      tailShadowX,
      tailShadowY,
      4,
      tailShadowX,
      tailShadowY,
      tailShadowRx
    );
    tailShadowGrad.addColorStop(0, 'rgba(72, 46, 26, 0.2)');
    tailShadowGrad.addColorStop(1, 'rgba(72, 46, 26, 0)');
    ctx.fillStyle = tailShadowGrad;
    ctx.beginPath();
    ctx.ellipse(tailShadowX, tailShadowY, tailShadowRx, drawH * 0.12, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. 28 条带弹簧网格实时形变（呼吸起伏 + 5 节点脊背波浪 + 掌心高斯压陷与顺毛剪切 + 头部压耳补蹭 + 臀尾翘摇）
    const strips = 28;
    const srcStripW = dim.w / strips;
    const dstStripW = drawW / strips;
    const overlapPx = 1.05;

    const nuzzleSin =
      this.nuzzleTimer > 0 ? Math.sin((this.nuzzleTimer / 0.48) * Math.PI) : 0;
    const handU = clamp((this.handX - left) / Math.max(1, drawW), -0.2, 1.2);
    const handVertDist = Math.abs(this.handY - cy) / Math.max(1, drawH * 0.55);
    const handNearBody = clamp(1 - Math.max(0, handVertDist - 0.72) * 2.2, 0, 1);
    const palmEffect = this.handPresence * handNearBody;

    ctx.save();
    for (let i = 0; i < strips; i++) {
      const t = (i + 0.5) / strips;
      const sx = i * srcStripW;
      const baseDx = left + i * dstStripW;

      // 呼吸柔起伏（中段胸背最明显）
      const breathWave =
        Math.sin(this.timeSec * 2.0 - t * 1.35) * 2.5 * Math.sin(t * Math.PI) * scale;

      // 5 节点弹簧脊背传递波浪
      const spineDy = this.sampleSpineDy(t) * 0.72 * scale;

      // 头部区间（左侧 0..0.36）：压耳低迎 + 松手意犹未尽补蹭
      const headW = t < 0.38 ? 1 - t / 0.38 : 0;
      const headOffsetY =
        headW * (this.earPress01 * 5.2 + this.headDipY * 0.45 + this.nuzzleDirY * nuzzleSin * 6.5) * scale;
      const headOffsetX =
        headW * (this.headLeanX * 0.45 + this.nuzzleDirX * nuzzleSin * 10) * scale;
      const headSquash = 1 - headW * this.earPress01 * 0.055;

      // 掌心高斯压毛凹陷 + 顺毛横向柔切波
      const du = t - handU;
      const gauss = Math.exp(-(du * du) / (2 * 0.125 * 0.125)) * palmEffect;
      const palmPressY = gauss * 8.2 * scale;
      const palmSquash = 1 - gauss * 0.062;
      const furShearX = gauss * clamp(this.handVelX, -20, 20) * 0.24;

      // 臀部与卷尾区间（右侧 0.62..1.0）：翘臀迎手 + 尾尖快活微摆
      const rumpW = t > 0.62 ? (t - 0.62) / 0.38 : 0;
      const rumpOffsetY = -rumpW * this.rumpLiftPx * 0.72 * scale;
      const tailWagY =
        rumpW * Math.sin(this.timeSec * (4.8 + this.tailAlert01 * 4.5)) * (1.8 + this.tailAlert01 * 4.2) * scale;

      const stripScaleY = clamp(headSquash * palmSquash, 0.86, 1.06);
      const stripH = drawH * stripScaleY;
      const anchorBottomLift = (drawH - stripH) * 0.62;

      const dx = baseDx + headOffsetX + furShearX;
      const dy =
        top +
        anchorBottomLift +
        breathWave +
        spineDy +
        headOffsetY +
        palmPressY +
        rumpOffsetY +
        tailWagY;

      ctx.drawImage(
        catImg,
        sx,
        0,
        srcStripW,
        dim.h,
        dx,
        dy,
        dstStripW + overlapPx,
        stripH
      );
    }
    ctx.restore();
  }

  private drawPainterlyHandWithSleeve(
    ctx: CanvasRenderingContext2D,
    scale: number
  ): void {
    if (this.handPresence <= 0.005) return;
    const handImg = this.artAssets.hand;
    const dim = getImageDimensions(handImg);
    if (!handImg || !dim) return;

    const p = this.handPresence;
    const handH = clamp(202 * scale, 168, 250);
    const handW = handH * (dim.w / dim.h);
    const hx = this.handX;
    const hy = this.handY + this.handLiftY;
    const tiltRad = clamp(this.handVelX * 0.0042, -0.11, 0.11);
    const pressScale = 1 - p * 0.032;

    // 1. 掌心落毛柔焦接触影（让手真正「贴在猫毛上」而非漂浮贴纸）
    ctx.save();
    ctx.globalAlpha = p * 0.85;
    const palmShadowR = handW * 0.28;
    const palmShadow = ctx.createRadialGradient(
      hx + 4,
      hy + 12,
      4,
      hx + 4,
      hy + 12,
      palmShadowR
    );
    palmShadow.addColorStop(0, 'rgba(66, 40, 20, 0.24)');
    palmShadow.addColorStop(0.6, 'rgba(66, 40, 20, 0.09)');
    palmShadow.addColorStop(1, 'rgba(66, 40, 20, 0)');
    ctx.fillStyle = palmShadow;
    ctx.beginPath();
    ctx.ellipse(hx + 4, hy + 12, palmShadowR, palmShadowR * 0.62, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. 俯拍厚涂右手与羽化渐隐燕麦针织袖口（自然融于空气，零截断缝、不挡底部换猫栏）
    ctx.save();
    ctx.globalAlpha = p;
    ctx.translate(hx, hy);
    ctx.rotate(tiltRad);
    ctx.scale(pressScale, pressScale);

    const imgLeft = -handW * 0.45;
    const imgTop = -handH * 0.41;
    ctx.drawImage(handImg, imgLeft, imgTop, handW, handH);
    ctx.restore();
  }
}
