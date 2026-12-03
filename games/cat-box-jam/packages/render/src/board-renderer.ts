import {
  BREED_META,
  checkForwardRayBlock,
  findMatchingDockIndex,
  getCatCells,
  getDirectionDelta,
  getDockInspectInfo,
  hashSeed,
  type CatBreedId,
  type CatLength,
  type ContainerSkinId,
  type Direction,
  type GameEvent,
  type GameState,
  type GridCell,
} from '@cat-box-jam/core';
import {
  directionToAngle,
  drawCatContainerBox,
  drawComicVectorFx,
  drawDivingCatButtWithPinkPaws,
  drawOrientedTrueCat,
  drawVestIcon,
  roundRectPath,
} from './cat-art.ts';
import type { BoardCanvasHost, CanvasLike } from './host-types.ts';

function createDomBoardHost(canvas: HTMLCanvasElement): BoardCanvasHost {
  return {
    getLogicalSize: () => {
      const rect = canvas.getBoundingClientRect();
      return {
        width: rect.width || 375,
        height: rect.height || 560,
      };
    },
    getDevicePixelRatio: () =>
      typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
    clientToCanvasLogical: (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: clientX - rect.left,
        y: clientY - rect.top,
      };
    },
    createOffscreenCanvas: (width: number, height: number) => {
      const doc = canvas.ownerDocument;
      if (!doc) return null;
      const el = doc.createElement('canvas');
      el.width = width;
      el.height = height;
      return el;
    },
    now: () =>
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now(),
    requestAnimationFrame: (cb) => window.requestAnimationFrame(cb),
    cancelAnimationFrame: (id) => window.cancelAnimationFrame(id),
    isHidden: () => typeof document !== 'undefined' && Boolean(document.hidden),
    onVisibilityChange: (cb) => {
      if (typeof document === 'undefined') return () => {};
      document.addEventListener('visibilitychange', cb);
      return () => document.removeEventListener('visibilitychange', cb);
    },
  };
}

const MAX_PARTICLES = 64;
const CONFETTI_COLORS = [
  '#F59E0B',
  '#F97316',
  '#FFF3D1',
  '#34D399',
  '#38BDF8',
  '#FB7185',
] as const;

type ParticleKind = 'puff' | 'spark' | 'confetti';

interface Particle {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  rot: number;
  vrot: number;
}

export interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rectsIntersect(a: RectBox, b: RectBox, pad = 0): boolean {
  return (
    a.x - pad < b.x + b.w &&
    a.x + a.w + pad > b.x &&
    a.y - pad < b.y + b.h &&
    a.y + a.h + pad > b.y
  );
}

export function computeDockCapacityBadgeRect(dockRect: RectBox): RectBox {
  const cavityBottom = dockRect.y + 3 + Math.max(24, dockRect.h * 0.52);
  return {
    x: dockRect.x + dockRect.w - 48,
    y: cavityBottom,
    w: 44,
    h: Math.max(18, dockRect.y + dockRect.h - cavityBottom),
  };
}

export function sampleQuadraticBezier(
  from: { x: number; y: number },
  ctrl: { x: number; y: number },
  to: { x: number; y: number },
  steps = 28
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    pts.push({
      x: inv * inv * from.x + 2 * inv * t * ctrl.x + t * t * to.x,
      y: inv * inv * from.y + 2 * inv * t * ctrl.y + t * t * to.y,
    });
  }
  return pts;
}

export function computeGuideFlowArc(
  from: { x: number; y: number },
  rawTo: { x: number; y: number },
  dstDockRect: RectBox | null
): { from: { x: number; y: number }; ctrl: { x: number; y: number }; to: { x: number; y: number } } {
  const to = { x: rawTo.x, y: rawTo.y };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  const bend = Math.min(34, dist * 0.24) * (dx >= 0 ? -1 : 1);
  let ctrl = {
    x: (from.x + to.x) * 0.5 + bend * 0.6,
    y: (from.y + to.y) * 0.5 - Math.abs(bend) * 0.45,
  };

  if (dstDockRect) {
    const badge = computeDockCapacityBadgeRect(dstDockRect);
    const hitsBadge = sampleQuadraticBezier(from, ctrl, to, 28).some(
      (pt) =>
        pt.x >= badge.x - 4 &&
        pt.x <= badge.x + badge.w + 4 &&
        pt.y >= badge.y - 4 &&
        pt.y <= badge.y + badge.h + 4
    );
    if (hitsBadge) {
      to.x = Math.min(to.x, badge.x - 4);
      to.y = Math.min(to.y, dstDockRect.y + Math.max(12, dstDockRect.h * 0.24));
      ctrl = {
        x: Math.min(dstDockRect.x + dstDockRect.w * 0.16, badge.x - 54),
        y: dstDockRect.y + dstDockRect.h * 0.72,
      };
    }
  }

  return { from, ctrl, to };
}

export function resolveNonOverlappingBubbleBox(params: {
  layoutWidth: number;
  layoutHeight: number;
  gapCenterY: number;
  anchorX: number;
  anchorY: number;
  placeBelow: boolean;
  bw: number;
  bh: number;
  tailH: number;
  avoidRects?: readonly RectBox[];
}): { bx: number; by: number; placeBelow: boolean; tailX: number } {
  const {
    layoutWidth,
    layoutHeight,
    gapCenterY,
    anchorX,
    anchorY,
    bw,
    bh,
    tailH,
    avoidRects = [],
  } = params;

  const clampX = (x: number): number =>
    Math.max(10, Math.min(layoutWidth - bw - 10, x));
  const clampY = (y: number): number =>
    Math.max(6, Math.min(layoutHeight - bh - 6, y));

  const makeCandidate = (cx: number, cy: number, below: boolean) => {
    const bx = clampX(cx);
    const by = clampY(cy);
    const fullBox: RectBox = {
      x: bx,
      y: below ? by - tailH : by,
      w: bw,
      h: bh + tailH + 2,
    };
    const overlaps = avoidRects.some((r) => rectsIntersect(fullBox, r, 3));
    return { bx, by, placeBelow: below, fullBox, overlaps };
  };

  const baseBx = anchorX - bw * 0.5;
  const baseBy = params.placeBelow ? anchorY + tailH : anchorY - tailH - bh;
  const primary = makeCandidate(baseBx, baseBy, params.placeBelow);
  if (!primary.overlaps || avoidRects.length === 0) {
    return {
      bx: primary.bx,
      by: primary.by,
      placeBelow: primary.placeBelow,
      tailX: Math.max(primary.bx + 14, Math.min(primary.bx + bw - 14, anchorX)),
    };
  }

  const candidates: Array<{ cx: number; cy: number; below: boolean }> = [];
  for (const r of avoidRects) {
    candidates.push(
      { cx: r.x - bw - 8, cy: baseBy, below: params.placeBelow },
      { cx: r.x + r.w + 8, cy: baseBy, below: params.placeBelow }
    );
  }
  const flippedBy = !params.placeBelow ? anchorY + tailH : anchorY - tailH - bh;
  candidates.push(
    { cx: baseBx, cy: flippedBy, below: !params.placeBelow },
    { cx: baseBx, cy: gapCenterY - bh * 0.5, below: true },
    { cx: 10, cy: gapCenterY - bh * 0.5, below: true },
    { cx: layoutWidth - bw - 10, cy: gapCenterY - bh * 0.5, below: true },
    { cx: baseBx, cy: 8, below: false }
  );

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i]!;
    const evalCand = makeCandidate(c.cx, c.cy, c.below);
    if (!evalCand.overlaps) {
      return {
        bx: evalCand.bx,
        by: evalCand.by,
        placeBelow: evalCand.placeBelow,
        tailX: Math.max(evalCand.bx + 14, Math.min(evalCand.bx + bw - 14, anchorX)),
      };
    }
  }

  const fallback = makeCandidate(baseBx, gapCenterY - bh * 0.5, true);
  return {
    bx: fallback.bx,
    by: fallback.by,
    placeBelow: fallback.placeBelow,
    tailX: Math.max(fallback.bx + 14, Math.min(fallback.bx + bw - 14, anchorX)),
  };
}

const BLOCKER_HIGHLIGHT_MS = 1_100;

interface BumpAnim {
  catId: string;
  direction: Direction;
  blockerCatId?: string;
  startTimeMs: number;
  durationMs: number;
}

interface FlyingCatAnim {
  catId: string;
  breed: CatBreedId;
  length: CatLength;
  direction: Direction;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  dockIndex: number;
  startTimeMs: number;
  durationMs: number;
}

interface DivingButtAnim {
  breed: CatBreedId;
  x: number;
  y: number;
  startTimeMs: number;
  durationMs: number;
}

interface SealingBoxAnim {
  breed: CatBreedId;
  capacity: 2 | 4;
  x: number;
  y: number;
  w: number;
  h: number;
  startTimeMs: number;
  durationMs: number;
}

interface StartleRingAnim {
  catId: string;
  x: number;
  y: number;
  startTimeMs: number;
  durationMs: number;
}

interface DockBounceAnim {
  dockIndex: number;
  startTimeMs: number;
  durationMs: number;
}

interface VictoryCelebrationAnim {
  startTimeMs: number;
  durationMs: number;
  fishTreatsEarned: number | null;
}

export interface TutorialGuideTarget {
  source?: 'lv1_onboarding' | 'manual_hint';
  moveType: 'box' | 'cat';
  candidateIndex?: number;
  boxId?: string;
  catId?: string;
  targetDockIndex?: number;
  targetSeatIndex?: number;
  startledTimidCatIds?: string[];
  spotlightAlpha?: number;
  badgeText: string;
}

export interface MechanicHintBanner {
  kind: 'two_docks' | 'two_docks_last_slot' | 'timid' | 'crux';
  text: string;
}

interface ActiveGapPill {
  text: string;
  isTransientAlert: boolean;
  rect: RectBox;
}

export interface StageLayoutMetrics {
  width: number;
  height: number;
  shelfRect: RectBox;
  candidateRects: RectBox[];
  reserveBtnRect: RectBox | null;
  docksRect: RectBox;
  dockRects: RectBox[];
  gapCenterY: number;
  boardRect: RectBox;
  cellSize: number;
  gridOriginX: number;
  gridOriginY: number;
}

/**
 * 《猫猫钻纸箱》2.0 跨端 Canvas 2D 渲染器：
 * 顶部三选箱货架（带圆孔座位数与余箱堆叠）+ 中间双/三打包台（探头猫与封箱贴胶带）+ 满屏手绘真猫盘面。
 */
export class BoardRenderer {
  private readonly canvas: CanvasLike;
  private readonly host: BoardCanvasHost;
  private readonly ctx: CanvasRenderingContext2D;
  private state: GameState | null = null;
  private containerSkin: ContainerSkinId = 'standard_carton';
  private layout: StageLayoutMetrics | null = null;
  private dpr = 1;

  private bgCache: CanvasLike | null = null;
  private bgCacheKey = '';

  private readonly particles: Particle[] = [];
  private readonly bumpAnims: BumpAnim[] = [];
  private readonly flyingAnims: FlyingCatAnim[] = [];
  private readonly divingButtAnims: DivingButtAnim[] = [];
  private readonly sealingAnims: SealingBoxAnim[] = [];
  private readonly startleRings: StartleRingAnim[] = [];
  private readonly dockBounces: DockBounceAnim[] = [];
  private victoryCelebration: VictoryCelebrationAnim | null = null;

  private readyPlayableCatIds = new Set<string>();
  private tutorialTarget: TutorialGuideTarget | null = null;
  private mechanicBanner: MechanicHintBanner | null = null;
  private challengeBannerText: string | null = null;
  private transientPill: { text: string; untilMs: number } | null = null;
  private inspectedDockIndex: number | null = null;
  private reserveDrawerOpen = false;
  private rejectDockShakeUntilMs = 0;
  private shelfSlotBoxIds: Array<string | null> = [];

  private rafId: number | null = null;
  private lastFrameTimeMs = 0;
  private detachVisibilityListener: (() => void) | null = null;

  constructor(canvas: CanvasLike, host?: BoardCanvasHost) {
    this.canvas = canvas;
    this.host = host ?? createDomBoardHost(canvas as HTMLCanvasElement);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to acquire 2D canvas context');
    }
    this.ctx = ctx;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        kind: 'puff',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 4,
        color: '#FFFFFF',
        life: 0,
        maxLife: 1,
        rot: 0,
        vrot: 0,
      });
    }
    this.resize();
  }

  resetFrameClock(): void {
    this.lastFrameTimeMs = 0;
  }

  getFinishingAnimEndTimeMs(nowMs = this.host.now()): number {
    let maxEnd = nowMs;
    for (let i = 0; i < this.flyingAnims.length; i++) {
      const a = this.flyingAnims[i]!;
      const end = a.startTimeMs + a.durationMs;
      if (end > maxEnd) maxEnd = end;
    }
    for (let i = 0; i < this.sealingAnims.length; i++) {
      const a = this.sealingAnims[i]!;
      const end = a.startTimeMs + a.durationMs;
      if (end > maxEnd) maxEnd = end;
    }
    return maxEnd;
  }

  drawConfettiOverlay(ctx: CanvasRenderingContext2D, nowMs: number): void {
    if (this.lastFrameTimeMs <= 0) this.lastFrameTimeMs = nowMs;
    const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameTimeMs) / 1000));
    this.lastFrameTimeMs = nowMs;
    this.updateParticles(dtSec);
    this.renderParticles(ctx, true);
  }

  setState(state: GameState, options?: { resetFx?: boolean }): void {
    const prevLevelId = this.state?.levelId;
    const prevMaxDocks = this.state?.maxDocks;
    const prevTotalBoxes = this.state?.totalBoxesCount;
    const isReset = Boolean(options?.resetFx) || prevLevelId !== state.levelId;
    this.state = state;
    this.refreshReadyPlayableSet();
    this.syncShelfSlots(isReset);

    if (this.inspectedDockIndex !== null && !state.docks[this.inspectedDockIndex]) {
      this.inspectedDockIndex = null;
    }

    if (isReset) {
      this.bumpAnims.length = 0;
      this.flyingAnims.length = 0;
      this.divingButtAnims.length = 0;
      this.sealingAnims.length = 0;
      this.startleRings.length = 0;
      this.dockBounces.length = 0;
      this.victoryCelebration = null;
      this.inspectedDockIndex = null;
      this.reserveDrawerOpen = false;
      this.transientPill = null;
      for (let i = 0; i < this.particles.length; i++) {
        this.particles[i]!.active = false;
      }
      this.computeLayout();
    } else if (
      prevMaxDocks !== state.maxDocks ||
      prevTotalBoxes !== state.totalBoxesCount
    ) {
      this.computeLayout();
    }
  }

  private getShelfSlotCount(state: GameState | null = this.state): number {
    if (!state) return 3;
    return state.totalBoxesCount <= 2 ? 2 : 3;
  }

  private syncShelfSlots(reset: boolean): void {
    const state = this.state;
    if (!state) {
      this.shelfSlotBoxIds = [];
      return;
    }
    const slotCount = this.getShelfSlotCount(state);
    if (reset || this.shelfSlotBoxIds.length !== slotCount) {
      this.shelfSlotBoxIds = Array.from(
        { length: slotCount },
        (_, idx) => state.candidates[idx]?.id ?? null
      );
      return;
    }
    const activeIds = new Set(state.candidates.map((b) => b.id));
    for (let i = 0; i < slotCount; i++) {
      const id = this.shelfSlotBoxIds[i];
      if (id && !activeIds.has(id)) {
        this.shelfSlotBoxIds[i] = null;
      }
    }
    for (let i = 0; i < state.candidates.length; i++) {
      const boxId = state.candidates[i]!.id;
      if (this.shelfSlotBoxIds.indexOf(boxId) !== -1) continue;
      const emptyIdx = this.shelfSlotBoxIds.indexOf(null);
      if (emptyIdx !== -1) {
        this.shelfSlotBoxIds[emptyIdx] = boxId;
      }
    }
  }

  getCandidateSlotRect(candidateIndex: number): RectBox | null {
    if (!this.layout || !this.state) return null;
    const box = this.state.candidates[candidateIndex];
    if (!box) return null;
    const slotIdx = this.shelfSlotBoxIds.indexOf(box.id);
    if (slotIdx === -1) {
      return this.layout.candidateRects[candidateIndex] ?? null;
    }
    return this.layout.candidateRects[slotIdx] ?? null;
  }

  private refreshReadyPlayableSet(): void {
    this.readyPlayableCatIds.clear();
    if (!this.state || this.state.status !== 'playing') return;
    for (let i = 0; i < this.state.cats.length; i++) {
      const cat = this.state.cats[i]!;
      if (findMatchingDockIndex(this.state, cat.color) === -1) continue;
      if (checkForwardRayBlock(this.state, cat).clear) {
        this.readyPlayableCatIds.add(cat.id);
      }
    }
  }

  setContainerSkin(skin: ContainerSkinId): void {
    this.containerSkin = skin;
  }

  setTutorialTarget(target: TutorialGuideTarget | null): void {
    this.tutorialTarget = target;
  }

  getTutorialTarget(): TutorialGuideTarget | null {
    return this.tutorialTarget;
  }

  setMechanicHintBanner(banner: MechanicHintBanner | null): void {
    this.mechanicBanner = banner;
  }

  setChallengeBanner(text: string | null): void {
    this.challengeBannerText = text;
  }

  setInspectedDock(dockIndex: number | null): void {
    if (dockIndex !== null && (!this.state || !this.state.docks[dockIndex])) {
      this.inspectedDockIndex = null;
      return;
    }
    this.inspectedDockIndex = dockIndex;
  }

  getInspectedDock(): number | null {
    return this.inspectedDockIndex;
  }

  setReserveOpen(open: boolean): void {
    this.reserveDrawerOpen = open;
  }

  isReserveOpen(): boolean {
    return this.reserveDrawerOpen;
  }

  triggerTransientPill(text: string, durationMs = 1750): void {
    this.transientPill = {
      text,
      untilMs: this.host.now() + durationMs,
    };
  }

  triggerVictoryConfetti(): void {
    const layout = this.layout;
    if (layout) {
      this.spawnConfettiBurst(layout.width * 0.5, layout.docksRect.y + 20, 28);
      return;
    }
    const { width, height } = this.host.getLogicalSize();
    this.spawnConfettiBurst(width * 0.5, height * 0.25, 28);
  }

  triggerVictoryCelebration(fishTreatsEarned: number | null): void {
    const nowMs = this.host.now();
    this.victoryCelebration = {
      startTimeMs: nowMs,
      durationMs: 920,
      fishTreatsEarned,
    };
    this.triggerVictoryConfetti();
  }

  getLayout(): StageLayoutMetrics | null {
    return this.layout;
  }

  startLoop(): void {
    if (this.rafId !== null) return;
    this.lastFrameTimeMs = this.host.now();
    if (!this.detachVisibilityListener && this.host.onVisibilityChange) {
      this.detachVisibilityListener = this.host.onVisibilityChange(() => {
        if (!this.host.isHidden?.()) {
          this.lastFrameTimeMs = this.host.now();
        }
      });
    }
    const tick = (nowMs: number) => {
      this.renderFrame(nowMs);
      this.rafId = this.host.requestAnimationFrame(tick);
    };
    this.rafId = this.host.requestAnimationFrame(tick);
  }

  stopLoop(): void {
    if (this.rafId !== null) {
      this.host.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.detachVisibilityListener) {
      this.detachVisibilityListener();
      this.detachVisibilityListener = null;
    }
  }

  resize(): void {
    const { width, height } = this.host.getLogicalSize();
    const cssWidth = Math.max(1, Math.round(width));
    const cssHeight = Math.max(1, Math.round(height));
    this.dpr = Math.min(2, Math.max(1, this.host.getDevicePixelRatio()));
    this.canvas.width = Math.round(cssWidth * this.dpr);
    this.canvas.height = Math.round(cssHeight * this.dpr);
    this.computeLayout();
  }

  private computeLayout(): void {
    const { width: logicalW, height: logicalH } = this.host.getLogicalSize();
    const cssWidth = Math.max(1, Math.round(logicalW));
    const cssHeight = Math.max(1, Math.round(logicalH));
    this.dpr = Math.min(2, Math.max(1, this.host.getDevicePixelRatio()));
    const targetW = Math.round(cssWidth * this.dpr);
    const targetH = Math.round(cssHeight * this.dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    const cols = this.state?.cols ?? 6;
    const rows = this.state?.rows ?? 6;
    const maxDocks = this.state?.maxDocks ?? 2;
    const candSlotCount = this.getShelfSlotCount();
    const showReserveSlot = (this.state?.totalBoxesCount ?? 0) > candSlotCount;

    const sidePad = Math.max(14, Math.round(cssWidth * 0.038));
    const innerW = cssWidth - sidePad * 2;
    const isCompactH = cssHeight < 580;

    // 1. 拉大货架与主工作台体量差：顶部轻货架 (44~50px) -> 中间厚实原木打包台 (62~72px) -> 前景大猫窝盘面
    const isShortBoard = cssHeight < 400;
    const shelfH = isShortBoard ? 36 : Math.min(50, Math.max(44, Math.round(cssHeight * 0.078)));
    const dockH = isShortBoard ? 48 : Math.min(72, Math.max(62, Math.round(cssHeight * 0.118)));
    const shelfToDockGap = isShortBoard ? 10 : isCompactH ? 14 : 17;
    const dockPadY = isShortBoard ? 5 : 7;
    const gapH = isCompactH ? 26 : 30;
    const bottomPad = isShortBoard ? 7 : 12;
    const boardFramePad = isShortBoard ? 6 : 8;
    const baseTopPad = isShortBoard ? 6 : 10;

    const baseBoardAreaTop =
      baseTopPad + shelfH + shelfToDockGap + dockH + dockPadY + gapH;
    const availBoardW = Math.max(0, cssWidth - sidePad * 2 - boardFramePad * 2);
    const availBoardH = Math.max(
      0,
      cssHeight - baseBoardAreaTop - bottomPad - boardFramePad * 2
    );
    const cellSize = Math.max(
      1,
      Math.floor(Math.min(availBoardW / cols, availBoardH / rows))
    );
    const gridW = cellSize * cols;
    const gridH = cellSize * rows;
    const slackY = Math.max(0, availBoardH - gridH);
    const topPad = baseTopPad + Math.floor(slackY * 0.26);

    const reserveW = showReserveSlot ? 54 : 0;
    const shelfAvailW = innerW - (showReserveSlot ? reserveW + 10 : 0);
    const candGap = 10;
    const candW = Math.min(
      108,
      Math.floor((shelfAvailW - candGap * (candSlotCount - 1)) / candSlotCount)
    );
    const totalCandW = candW * candSlotCount + candGap * (candSlotCount - 1);
    const candStartX = showReserveSlot
      ? sidePad
      : Math.floor((cssWidth - totalCandW) * 0.5);

    const candidateRects: RectBox[] = [];
    for (let i = 0; i < candSlotCount; i++) {
      candidateRects.push({
        x: candStartX + i * (candW + candGap),
        y: topPad,
        w: candW,
        h: shelfH,
      });
    }

    const reserveBtnRect: RectBox | null = showReserveSlot
      ? {
          x: cssWidth - sidePad - reserveW,
          y: topPad,
          w: reserveW,
          h: shelfH,
        }
      : null;

    const shelfRect: RectBox = {
      x: sidePad,
      y: topPad,
      w: innerW,
      h: shelfH,
    };

    // 2. 中间打包台（默认 2 位，扩台救场后平滑变 3 位）
    const dockTop = topPad + shelfH + shelfToDockGap;
    const dockGap = maxDocks === 3 ? 8 : 12;
    const dockMaxW = maxDocks === 3 ? 116 : 164;
    const dockW = Math.min(
      dockMaxW,
      Math.floor((innerW - 12 - dockGap * (maxDocks - 1)) / maxDocks)
    );
    const totalDocksW = dockW * maxDocks + dockGap * (maxDocks - 1);
    const dockStartX = Math.floor((cssWidth - totalDocksW) * 0.5);
    const dockRects: RectBox[] = [];
    for (let i = 0; i < maxDocks; i++) {
      dockRects.push({
        x: dockStartX + i * (dockW + dockGap),
        y: dockTop,
        w: dockW,
        h: dockH,
      });
    }
    const docksRect: RectBox = {
      x: dockStartX - 8,
      y: dockTop - dockPadY,
      w: totalDocksW + 16,
      h: dockH + dockPadY * 2,
    };

    // 3. 留白呼吸带（恒定 30px，用于浮现极简短气泡，绝不遮挡任何猫）
    const boardAreaTop = docksRect.y + docksRect.h + gapH;
    const gapCenterY = docksRect.y + docksRect.h + gapH * 0.5;

    // 4. 满屏真猫盘面
    const gridOriginX = Math.floor((cssWidth - gridW) * 0.5);
    const gridOriginY = boardAreaTop + boardFramePad;
    const boardRect: RectBox = {
      x: gridOriginX - boardFramePad,
      y: gridOriginY - boardFramePad,
      w: gridW + boardFramePad * 2,
      h: gridH + boardFramePad * 2,
    };

    this.layout = {
      width: cssWidth,
      height: cssHeight,
      shelfRect,
      candidateRects,
      reserveBtnRect,
      docksRect,
      dockRects,
      gapCenterY,
      boardRect,
      cellSize,
      gridOriginX,
      gridOriginY,
    };
    this.bgCacheKey = '';
  }

  private ensureBackgroundCache(): void {
    const layout = this.layout;
    if (!layout || !this.state) return;
    const key = `${layout.width}x${layout.height}@${this.dpr}:${this.state.cols}x${this.state.rows}:${this.state.maxDocks}`;
    if (this.bgCache && this.bgCacheKey === key) return;

    const off = this.host.createOffscreenCanvas(
      Math.round(layout.width * this.dpr),
      Math.round(layout.height * this.dpr)
    );
    if (!off) {
      this.bgCache = null;
      return;
    }
    const bgCtx = off.getContext('2d');
    if (!bgCtx) {
      this.bgCache = null;
      return;
    }

    bgCtx.save();
    bgCtx.scale(this.dpr, this.dpr);
    this.drawStaticBackground(bgCtx, layout, this.state.cols, this.state.rows);
    bgCtx.restore();

    this.bgCache = off;
    this.bgCacheKey = key;
  }

  private drawStaticBackground(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    cols: number,
    rows: number
  ): void {
    // 透明画布底色：H5 透出 body 暖阳径向纸面、微信端透出 drawWarmStudioBg，彻底消除上下/左右矩形接缝
    ctx.clearRect(0, 0, layout.width, layout.height);

    // 1. 顶部暖胡桃木挂墙层板（让 3 选箱稳稳坐在实体货架上）
    const sr = layout.shelfRect;
    const ledgeX = Math.max(8, sr.x - 4);
    const ledgeW = Math.min(layout.width - 16, sr.w + 8);
    const ledgeY = sr.y + sr.h - 2;
    ctx.save();
    roundRectPath(ctx, ledgeX + 2, ledgeY + 7, ledgeW - 4, 5, 3);
    ctx.fillStyle = 'rgba(74, 46, 27, 0.14)';
    ctx.fill();

    // 左右圆角木托
    for (const bx of [ledgeX + 18, ledgeX + ledgeW - 30]) {
      roundRectPath(ctx, bx, ledgeY + 5, 12, 7, 3);
      ctx.fillStyle = '#A87849';
      ctx.fill();
    }

    roundRectPath(ctx, ledgeX, ledgeY + 3, ledgeW, 6, 3);
    ctx.fillStyle = '#BA8A57';
    ctx.fill();
    roundRectPath(ctx, ledgeX, ledgeY, ledgeW, 5.5, 2.8);
    ctx.fillStyle = '#E8C99E';
    ctx.fill();
    ctx.strokeStyle = 'rgba(92, 59, 34, 0.35)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();

    // 2. 中间厚实原木打包工作台（底部 4px 木沿 + 浅橡木台面 + 柔木纹）
    const dr = layout.docksRect;
    ctx.save();
    roundRectPath(ctx, dr.x, dr.y + 6, dr.w, dr.h, 16);
    ctx.fillStyle = 'rgba(72, 46, 22, 0.14)';
    ctx.fill();

    roundRectPath(ctx, dr.x, dr.y + 3.5, dr.w, dr.h, 16);
    ctx.fillStyle = '#C19462';
    ctx.fill();

    const woodGrad = ctx.createLinearGradient(dr.x, dr.y, dr.x, dr.y + dr.h);
    woodGrad.addColorStop(0, '#EFE2CA');
    woodGrad.addColorStop(1, '#DFC7A0');
    roundRectPath(ctx, dr.x, dr.y, dr.w, dr.h, 16);
    ctx.fillStyle = woodGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(116, 74, 34, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 极淡原木水平纹理与顶缘高光
    ctx.strokeStyle = 'rgba(255, 253, 246, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(dr.x + 14, dr.y + 1.8);
    ctx.lineTo(dr.x + dr.w - 14, dr.y + 1.8);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(138, 92, 48, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(dr.x + 12, dr.y + dr.h * 0.36);
    ctx.lineTo(dr.x + dr.w - 12, dr.y + dr.h * 0.36);
    ctx.moveTo(dr.x + 20, dr.y + dr.h * 0.74);
    ctx.lineTo(dr.x + dr.w - 20, dr.y + dr.h * 0.74);
    ctx.stroke();
    ctx.restore();

    // 3. 前景三层原木猫窝托盘（底部立体厚边 + 柔暖边框 + 内凹格子微光）
    const br = layout.boardRect;
    ctx.save();
    roundRectPath(ctx, br.x, br.y + 7, br.w, br.h, 18);
    ctx.fillStyle = 'rgba(72, 46, 22, 0.14)';
    ctx.fill();

    roundRectPath(ctx, br.x, br.y + 4, br.w, br.h, 18);
    ctx.fillStyle = '#BA9366';
    ctx.fill();

    const boardGrad = ctx.createLinearGradient(br.x, br.y, br.x, br.y + br.h);
    boardGrad.addColorStop(0, '#EBD7B7');
    boardGrad.addColorStop(1, '#D9BE94');
    roundRectPath(ctx, br.x, br.y, br.w, br.h, 18);
    ctx.fillStyle = boardGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(116, 74, 34, 0.44)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 252, 245, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(br.x + 18, br.y + 2);
    ctx.lineTo(br.x + br.w - 18, br.y + 2);
    ctx.stroke();

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = layout.gridOriginX + c * layout.cellSize + 2;
        const cy = layout.gridOriginY + r * layout.cellSize + 2;
        const cw = layout.cellSize - 4;
        const ch = layout.cellSize - 4;
        roundRectPath(ctx, cx, cy, cw, ch, 8);
        ctx.fillStyle = (r + c) % 2 === 0 ? '#F7EEE0' : '#F0E3CE';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 253, 246, 0.55)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(cx + 6, cy + 1);
        ctx.lineTo(cx + cw - 6, cy + 1);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private cellCenter(cell: GridCell): { x: number; y: number } {
    const layout = this.layout!;
    return {
      x: layout.gridOriginX + (cell.x + 0.5) * layout.cellSize,
      y: layout.gridOriginY + (cell.y + 0.5) * layout.cellSize,
    };
  }

  private cellsCenter(cells: readonly GridCell[]): { x: number; y: number } {
    const layout = this.layout!;
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < cells.length; i++) {
      sx += cells[i]!.x;
      sy += cells[i]!.y;
    }
    const n = Math.max(1, cells.length);
    return {
      x: layout.gridOriginX + (sx / n + 0.5) * layout.cellSize,
      y: layout.gridOriginY + (sy / n + 0.5) * layout.cellSize,
    };
  }

  ingestEvents(events: readonly GameEvent[], prevState: GameState): void {
    if (!this.layout) this.computeLayout();
    const layout = this.layout;
    if (!layout) return;
    const nowMs = this.host.now();

    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      switch (ev.type) {
        case 'box_opened': {
          this.dockBounces.push({
            dockIndex: ev.dockIndex,
            startTimeMs: nowMs,
            durationMs: 260,
          });
          break;
        }
        case 'docks_full_rejected': {
          this.rejectDockShakeUntilMs = nowMs + 260;
          break;
        }
        case 'cat_need_box': {
          this.bumpAnims.push({
            catId: ev.catId,
            direction: 'right',
            startTimeMs: nowMs,
            durationMs: 220,
          });
          break;
        }
        case 'cat_blocked_bump': {
          this.bumpAnims.push({
            catId: ev.catId,
            direction: ev.direction,
            blockerCatId: ev.blockerCatId,
            startTimeMs: nowMs,
            durationMs: 260,
          });
          const p = this.cellCenter(ev.hitCell);
          this.spawnPuffBurst(p.x, p.y, 4, '#FFE5B4');
          break;
        }
        case 'cat_slid_out': {
          const from = this.cellsCenter(ev.fromCells);
          const dockRect = layout.dockRects[ev.dockIndex] ?? layout.dockRects[0];
          const toX = dockRect ? dockRect.x + dockRect.w * 0.5 : layout.width * 0.5;
          const toY = dockRect ? dockRect.y + dockRect.h * 0.5 : layout.docksRect.y + 30;
          this.flyingAnims.push({
            catId: ev.catId,
            breed: ev.color,
            length: ev.length,
            direction: ev.direction,
            fromX: from.x,
            fromY: from.y,
            toX,
            toY,
            dockIndex: ev.dockIndex,
            startTimeMs: nowMs,
            durationMs: 240,
          });
          this.divingButtAnims.push({
            breed: ev.color,
            x: toX,
            y: toY - 6,
            startTimeMs: nowMs + 165,
            durationMs: 210,
          });
          this.dockBounces.push({
            dockIndex: ev.dockIndex,
            startTimeMs: nowMs + 170,
            durationMs: 220,
          });
          this.spawnPuffBurst(from.x, from.y, 5, '#FFF5E1');
          break;
        }
        case 'box_sealed': {
          const dockRect =
            layout.dockRects[ev.dockIndex] ??
            layout.dockRects[Math.min(ev.dockIndex, Math.max(0, prevState.docks.length - 1))] ??
            layout.dockRects[0];
          if (dockRect) {
            this.sealingAnims.push({
              breed: ev.color,
              capacity: ev.capacity,
              x: dockRect.x,
              y: dockRect.y,
              w: dockRect.w,
              h: dockRect.h,
              startTimeMs: nowMs + 170,
              durationMs: 460,
            });
            this.spawnConfettiBurst(
              dockRect.x + dockRect.w * 0.5,
              dockRect.y + dockRect.h * 0.45,
              14
            );
          }
          break;
        }
        case 'cat_startled_flip': {
          const p = this.cellCenter(ev.newHead);
          this.startleRings.push({
            catId: ev.catId,
            x: p.x,
            y: p.y,
            startTimeMs: nowMs,
            durationMs: 520,
          });
          this.spawnPuffBurst(p.x, p.y, 6, '#FCD34D');
          break;
        }
      }
    }
  }

  private spawnPuffBurst(x: number, y: number, count: number, color: string): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i]!;
      if (p.active) continue;
      const angle = (Math.PI * 2 * spawned) / Math.max(1, count) + (i % 3) * 0.25;
      const speed = 28 + (i % 5) * 14;
      p.active = true;
      p.kind = 'puff';
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 12;
      p.size = 4 + (i % 3) * 1.5;
      p.color = color;
      p.life = 0;
      p.maxLife = 0.36;
      p.rot = 0;
      p.vrot = 0;
      spawned += 1;
    }
  }

  private spawnConfettiBurst(x: number, y: number, count: number): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i]!;
      if (p.active) continue;
      const angle = -Math.PI * 0.85 + (Math.PI * 0.7 * spawned) / Math.max(1, count);
      const speed = 75 + (i % 6) * 24;
      p.active = true;
      p.kind = 'confetti';
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 35;
      p.size = 4.5 + (i % 3) * 1.6;
      p.color = CONFETTI_COLORS[spawned % CONFETTI_COLORS.length]!;
      p.life = 0;
      p.maxLife = 0.85 + (i % 3) * 0.14;
      p.rot = spawned * 0.7;
      p.vrot = (spawned % 2 === 0 ? 1 : -1) * 7.5;
      spawned += 1;
    }
  }

  private updateParticles(dtSec: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]!;
      if (!p.active) continue;
      p.life += dtSec;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      if (p.kind === 'confetti') {
        p.vy += 220 * dtSec;
        p.vx *= 0.985;
        p.rot += p.vrot * dtSec;
      } else {
        p.vx *= 0.92;
        p.vy *= 0.92;
      }
    }
  }

  private renderParticles(ctx: CanvasRenderingContext2D, confettiOnly = false): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]!;
      if (!p.active) continue;
      if (confettiOnly && p.kind !== 'confetti') continue;
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      if (p.kind === 'confetti') {
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.35, p.size, p.size * 0.7);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (0.6 + 0.5 * (p.life / p.maxLife)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // =========================================================================
  // 命中测试（顶部候选箱 / 余箱抽屉按钮 / 打包台 / 网格猫）
  // =========================================================================

  private isInsideRect(x: number, y: number, rect: RectBox | null): boolean {
    if (!rect) return false;
    return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
  }

  hitTestReserveQueue(clientX: number, clientY: number): boolean {
    if (!this.layout || !this.layout.reserveBtnRect) return false;
    if (!this.state || this.state.reserve.length <= 0) return false;
    const pt = this.host.clientToCanvasLogical(clientX, clientY);
    return this.isInsideRect(pt.x, pt.y, this.layout.reserveBtnRect);
  }

  hitTestCandidateBox(clientX: number, clientY: number): number | null {
    if (!this.layout || !this.state) return null;
    const pt = this.host.clientToCanvasLogical(clientX, clientY);
    for (let slotIdx = 0; slotIdx < this.layout.candidateRects.length; slotIdx++) {
      if (!this.isInsideRect(pt.x, pt.y, this.layout.candidateRects[slotIdx]!)) {
        continue;
      }
      const boxId = this.shelfSlotBoxIds[slotIdx];
      if (!boxId) return null;
      const candIdx = this.state.candidates.findIndex((b) => b.id === boxId);
      return candIdx >= 0 ? candIdx : null;
    }
    return null;
  }

  hitTestDock(clientX: number, clientY: number): number | null {
    if (!this.layout || !this.state) return null;
    const pt = this.host.clientToCanvasLogical(clientX, clientY);
    for (let i = 0; i < this.layout.dockRects.length; i++) {
      if (!this.state.docks[i]) continue;
      if (this.isInsideRect(pt.x, pt.y, this.layout.dockRects[i]!)) {
        return i;
      }
    }
    return null;
  }

  hitTestGridCell(clientX: number, clientY: number): GridCell | null {
    if (!this.layout || !this.state) return null;
    const pt = this.host.clientToCanvasLogical(clientX, clientY);
    const gx = Math.floor((pt.x - this.layout.gridOriginX) / this.layout.cellSize);
    const gy = Math.floor((pt.y - this.layout.gridOriginY) / this.layout.cellSize);
    if (gx < 0 || gx >= this.state.cols || gy < 0 || gy >= this.state.rows) {
      return null;
    }
    return { x: gx, y: gy };
  }

  // =========================================================================
  // 主帧绘制
  // =========================================================================

  renderFrame(nowMs: number, force = false): void {
    if (!force && this.host.isHidden?.()) return;
    if (!this.state) return;
    if (!this.layout) this.computeLayout();
    const layout = this.layout;
    if (!layout) return;

    if (this.lastFrameTimeMs <= 0) this.lastFrameTimeMs = nowMs;
    const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameTimeMs) / 1000));
    this.lastFrameTimeMs = nowMs;
    const timeSec = nowMs * 0.001;

    this.updateParticles(dtSec);
    this.pruneExpiredAnims(nowMs);
    this.ensureBackgroundCache();

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, layout.width, layout.height);

    if (this.bgCache) {
      ctx.drawImage(this.bgCache as CanvasImageSource, 0, 0, layout.width, layout.height);
    } else {
      this.drawStaticBackground(ctx, layout, this.state.cols, this.state.rows);
    }

    this.drawCandidateShelf(ctx, layout, this.state, timeSec, nowMs);
    this.drawPackingDocks(ctx, layout, this.state, timeSec, nowMs);
    this.drawBoardCats(ctx, layout, this.state, timeSec, nowMs);
    this.drawFlyingCats(ctx, timeSec, nowMs);
    this.drawStartleRings(ctx, nowMs);
    const gapPill = this.resolveGapPill(ctx, layout, nowMs);
    this.drawGuideAndMechanicOverlay(ctx, layout, this.state, nowMs, gapPill);
    this.drawGapPill(ctx, layout, gapPill);
    this.renderParticles(ctx, false);

    if (this.reserveDrawerOpen) {
      this.drawReservePopover(ctx, layout, this.state);
    }
    if (this.victoryCelebration) {
      this.drawVictoryCelebrationBadge(ctx, layout, nowMs);
    }

    ctx.restore();
  }

  private pruneExpiredAnims(nowMs: number): void {
    for (let i = this.bumpAnims.length - 1; i >= 0; i--) {
      const a = this.bumpAnims[i]!;
      if (nowMs >= a.startTimeMs + (a.blockerCatId ? BLOCKER_HIGHLIGHT_MS : a.durationMs)) {
        this.bumpAnims.splice(i, 1);
      }
    }
    for (let i = this.flyingAnims.length - 1; i >= 0; i--) {
      const a = this.flyingAnims[i]!;
      if (nowMs >= a.startTimeMs + a.durationMs) this.flyingAnims.splice(i, 1);
    }
    for (let i = this.divingButtAnims.length - 1; i >= 0; i--) {
      const a = this.divingButtAnims[i]!;
      if (nowMs >= a.startTimeMs + a.durationMs) this.divingButtAnims.splice(i, 1);
    }
    for (let i = this.sealingAnims.length - 1; i >= 0; i--) {
      const a = this.sealingAnims[i]!;
      if (nowMs >= a.startTimeMs + a.durationMs) this.sealingAnims.splice(i, 1);
    }
    for (let i = this.startleRings.length - 1; i >= 0; i--) {
      const a = this.startleRings[i]!;
      if (nowMs >= a.startTimeMs + a.durationMs) this.startleRings.splice(i, 1);
    }
    for (let i = this.dockBounces.length - 1; i >= 0; i--) {
      const a = this.dockBounces[i]!;
      if (nowMs >= a.startTimeMs + a.durationMs) this.dockBounces.splice(i, 1);
    }
    if (
      this.victoryCelebration &&
      nowMs >= this.victoryCelebration.startTimeMs + this.victoryCelebration.durationMs
    ) {
      this.victoryCelebration = null;
    }
    if (this.transientPill && nowMs >= this.transientPill.untilMs) {
      this.transientPill = null;
    }
  }

  private drawCandidateShelf(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    state: GameState,
    timeSec: number,
    nowMs: number
  ): void {
    const canOpen = state.docks.length < state.maxDocks && state.status === 'playing';
    const guide = this.tutorialTarget;

    for (let i = 0; i < layout.candidateRects.length; i++) {
      const rect = layout.candidateRects[i]!;
      const boxId = this.shelfSlotBoxIds[i];
      const candIdx = boxId ? state.candidates.findIndex((b) => b.id === boxId) : -1;
      const box = candIdx >= 0 ? state.candidates[candIdx] : undefined;
      if (!box) {
        roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
        ctx.strokeStyle = 'rgba(154, 118, 78, 0.24)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        continue;
      }

      const meta = BREED_META[box.color];
      const isFocus = Boolean(
        guide &&
          guide.moveType === 'box' &&
          (guide.candidateIndex === candIdx || (guide.boxId && guide.boxId === box.id))
      );

      ctx.save();
      if (isFocus) {
        const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.009);
        roundRectPath(ctx, rect.x - 3.5, rect.y - 3.5, rect.w + 7, rect.h + 7, 15);
        ctx.strokeStyle = `rgba(224, 109, 27, ${(0.55 + 0.45 * pulse).toFixed(2)})`;
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      if (!canOpen) {
        ctx.globalAlpha = 0.68;
      }

      drawCatContainerBox(ctx, {
        x: rect.x,
        y: rect.y,
        w: rect.w,
        h: rect.h,
        color: box.color,
        capacity: box.capacity,
        filled: 0,
        isActive: canOpen,
        sealProgress01: 0,
        skin: this.containerSkin,
        timeSec,
        phaseOffset: i * 1.3,
        variant: 'shelf',
      });

      // 货架顶部花色短标签贴（图标 + 品种名 + 座数）
      const barH = 18;
      roundRectPath(ctx, rect.x + 2, rect.y + 2, rect.w - 4, barH, 7);
      ctx.fillStyle = meta.vestHex;
      ctx.fill();
      drawVestIcon(ctx, meta.vestIcon, rect.x + 13, rect.y + 2 + barH * 0.5, 4.9, '#FFFFFF');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 10.5px "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.name, rect.x + 21, rect.y + 2 + barH * 0.5 + 0.5);
      ctx.font = '800 9.5px "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${box.capacity}座`, rect.x + rect.w - 6, rect.y + 2 + barH * 0.5 + 0.5);

      // 容量圆孔居中落在安全带内（零皮肤装饰撞车）
      const dotR = box.capacity === 4 ? 4.4 : 5.4;
      const dotGap = box.capacity === 4 ? 13.5 : 19;
      const startDotX = rect.x + rect.w * 0.5 - ((box.capacity - 1) * dotGap) * 0.5;
      const dotY = rect.y + barH + (rect.h - barH) * 0.5;
      for (let k = 0; k < box.capacity; k++) {
        ctx.beginPath();
        ctx.arc(startDotX + k * dotGap, dotY, dotR, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 250, 240, 0.95)';
        ctx.fill();
        ctx.strokeStyle = meta.vestDarkHex;
        ctx.lineWidth = 1.45;
        ctx.stroke();
      }
      ctx.restore();
    }

    if (layout.reserveBtnRect) {
      const rb = layout.reserveBtnRect;
      const hasReserveLeft = state.reserve.length > 0;
      ctx.save();
      if (!hasReserveLeft) {
        roundRectPath(ctx, rb.x, rb.y, rb.w, rb.h, 11);
        ctx.strokeStyle = 'rgba(154, 118, 78, 0.26)';
        ctx.lineWidth = 1.3;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(110, 72, 38, 0.42)';
        ctx.font = '800 10px "PingFang SC", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('余箱 0', rb.x + rb.w * 0.5, rb.y + rb.h * 0.5);
        ctx.restore();
      } else {
        roundRectPath(ctx, rb.x, rb.y + 2.5, rb.w, rb.h, 11);
        ctx.fillStyle = this.reserveDrawerOpen ? '#9C5A24' : '#B99264';
        ctx.fill();

        roundRectPath(ctx, rb.x, rb.y, rb.w, rb.h, 11);
        ctx.fillStyle = this.reserveDrawerOpen ? '#FFE7C2' : '#FAF0DF';
        ctx.fill();
        ctx.strokeStyle = this.reserveDrawerOpen ? '#B6500E' : '#8A5D30';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#6E4826';
        ctx.font = '900 11px "PingFang SC", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('后备箱', rb.x + rb.w * 0.5, rb.y + rb.h * 0.33);

        ctx.fillStyle = '#4A2E1B';
        ctx.font = '900 10.5px "PingFang SC", system-ui, sans-serif';
        ctx.fillText(`+${state.reserve.length}`, rb.x + rb.w * 0.5 - 4, rb.y + rb.h * 0.72);

        const cx = rb.x + rb.w - 11;
        const cy = rb.y + rb.h * 0.72;
        ctx.fillStyle = '#8A5A2B';
        ctx.beginPath();
        if (this.reserveDrawerOpen) {
          ctx.moveTo(cx - 3.2, cy + 1.8);
          ctx.lineTo(cx + 3.2, cy + 1.8);
          ctx.lineTo(cx, cy - 2.2);
        } else {
          ctx.moveTo(cx - 3.2, cy - 1.8);
          ctx.lineTo(cx + 3.2, cy - 1.8);
          ctx.lineTo(cx, cy + 2.2);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  private drawPackingDocks(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    state: GameState,
    timeSec: number,
    nowMs: number
  ): void {
    const shakeX =
      nowMs < this.rejectDockShakeUntilMs
        ? Math.sin(nowMs * 0.085) * 4
        : 0;

    for (let i = 0; i < layout.dockRects.length; i++) {
      const baseRect = layout.dockRects[i]!;
      const x = baseRect.x + shakeX;
      const y = baseRect.y;
      const w = baseRect.w;
      const h = baseRect.h;
      const dock = state.docks[i];

      if (!dock) {
        const isLastSlotHint =
          this.mechanicBanner?.kind === 'two_docks_last_slot' && i === state.docks.length;
        const isTwoDocksIntro = this.mechanicBanner?.kind === 'two_docks';
        const isGuideDest = Boolean(
          this.tutorialTarget?.moveType === 'box' &&
            (this.tutorialTarget.targetDockIndex ?? state.docks.length) === i
        );
        ctx.save();
        // 内凹暖木槽底
        roundRectPath(ctx, x, y, w, h, 13);
        ctx.fillStyle = isGuideDest
          ? 'rgba(255, 244, 220, 0.85)'
          : 'rgba(138, 96, 54, 0.09)';
        ctx.fill();

        const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.008);
        ctx.strokeStyle = isLastSlotHint || isGuideDest
          ? `rgba(224, 109, 27, ${(0.55 + 0.4 * pulse).toFixed(2)})`
          : 'rgba(146, 102, 58, 0.42)';
        ctx.lineWidth = isLastSlotHint || isGuideDest ? 2.2 : 1.5;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        // 槽内极淡压印小纸箱图标（Lv.2 叠加柔和 1 / 2 台位水印）
        const cx = x + w * 0.5;
        const cy = y + h * 0.5;
        ctx.strokeStyle = 'rgba(142, 98, 56, 0.28)';
        ctx.lineWidth = 1.4;
        roundRectPath(ctx, cx - 14, cy - 8, 28, 17, 4.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - 14, cy - 5);
        ctx.lineTo(cx - 18, cy - 11);
        ctx.lineTo(cx - 5, cy - 11);
        ctx.lineTo(cx - 4, cy - 8);
        ctx.moveTo(cx + 14, cy - 5);
        ctx.lineTo(cx + 18, cy - 11);
        ctx.lineTo(cx + 5, cy - 11);
        ctx.lineTo(cx + 4, cy - 8);
        ctx.stroke();

        if (isTwoDocksIntro || isLastSlotHint) {
          ctx.fillStyle = isLastSlotHint ? 'rgba(198, 90, 16, 0.72)' : 'rgba(142, 98, 56, 0.42)';
          ctx.font = '900 11px "PingFang SC", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(i + 1), cx, cy + 1);
        }
        ctx.restore();
        continue;
      }

      let squashX = 1;
      let squashY = 1;
      for (let bi = 0; bi < this.dockBounces.length; bi++) {
        const b = this.dockBounces[bi]!;
        if (b.dockIndex !== i) continue;
        const t = (nowMs - b.startTimeMs) / b.durationMs;
        if (t >= 0 && t < 1) {
          const amp = Math.sin(t * Math.PI) * (1 - t) * 0.14;
          squashX = 1 + amp;
          squashY = 1 - amp * 0.8;
        }
      }

      const inspected = this.inspectedDockIndex === i;
      const meta = BREED_META[dock.color];

      ctx.save();
      if (inspected) {
        roundRectPath(ctx, x - 3.5, y - 3.5, w + 7, h + 7, 16);
        ctx.strokeStyle = '#E06D1B';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      drawCatContainerBox(ctx, {
        x,
        y,
        w,
        h,
        color: dock.color,
        capacity: dock.capacity,
        filled: dock.filled,
        isActive: true,
        sealProgress01: 0,
        skin: this.containerSkin,
        timeSec,
        phaseOffset: i * 1.9,
        squashX,
        squashY,
        variant: 'dock',
      });

      // 上半区 (52%) 暗盒腔内：已装入猫头自然探出盒口 + 前墙上沿小圆爪扒边；空位画萌趣猫耳剪影
      const cavityTop = y + 3;
      const cavityH = Math.max(24, h * 0.52);
      const lipY = cavityTop + cavityH;
      const seatGap = dock.capacity === 4 ? Math.min(25, (w - 22) / 3) : Math.min(42, w * 0.36);
      const seatStartX = x + w * 0.5 - ((dock.capacity - 1) * seatGap) * 0.5;
      const headR = dock.capacity === 4 ? 11 : 13.5;
      const headCy = lipY - headR * 0.48;

      const guideTargetSeat =
        this.tutorialTarget?.moveType === 'cat' &&
        this.tutorialTarget.targetDockIndex === i
          ? (this.tutorialTarget.targetSeatIndex ?? dock.filled)
          : -1;

      for (let k = 0; k < dock.capacity; k++) {
        const sx = seatStartX + k * seatGap;
        if (k < dock.filled) {
          this.drawMiniPeekingCatHead(ctx, sx, headCy, headR, dock.color, lipY);
        } else {
          const isSeatLanding = k === guideTargetSeat;
          ctx.save();
          // 柔和带小猫耳的等待猫头剪影空位
          const silR = headR * 0.64;
          const silY = headCy + 1.5;
          ctx.fillStyle = isSeatLanding
            ? 'rgba(255, 240, 194, 0.46)'
            : 'rgba(255, 244, 224, 0.24)';
          ctx.beginPath();
          ctx.arc(sx, silY, silR, 0, Math.PI * 2);
          ctx.fill();
          for (const side of [-1, 1] as const) {
            ctx.beginPath();
            ctx.moveTo(sx + side * silR * 0.22, silY - silR * 0.72);
            ctx.quadraticCurveTo(
              sx + side * silR * 0.88,
              silY - silR * 1.42,
              sx + side * silR * 0.94,
              silY - silR * 0.28
            );
            ctx.closePath();
            ctx.fill();
          }
          if (isSeatLanding) {
            const p = 0.5 + 0.5 * Math.sin(nowMs * 0.01);
            ctx.strokeStyle = `rgba(255, 232, 148, ${(0.65 + 0.35 * p).toFixed(2)})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(sx, silY, silR * (1.16 + p * 0.16), 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 下半区 (46%) 箱体前墙：清晰品种彩色面单条（左图腾 + 品种短名，右 filled/capacity）
      const labelY = lipY + 3;
      const labelH = Math.max(18, y + h - labelY - 4);
      roundRectPath(ctx, x + 5, labelY, w - 10, labelH, 7);
      ctx.fillStyle = meta.vestHex;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();

      const labelMidY = labelY + labelH * 0.5;
      drawVestIcon(ctx, meta.vestIcon, x + 15, labelMidY, 4.8, '#FFFFFF');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 10.5px "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.name, x + 23, labelMidY + 0.5);

      const showMagnifier =
        dock.filled > 0 && dock.filled < dock.capacity && state.levelNumber >= 2;
      const countRightX = showMagnifier ? x + w - 27 : x + w - 10;
      ctx.font = '900 10.5px "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${dock.filled}/${dock.capacity}`, countRightX, labelMidY + 0.5);

      // 第 2 关起半满箱常驻小放大镜圆标（激活态切焦糖 ×）
      if (showMagnifier) {
        const bx = x + w - 14;
        const by = labelMidY;
        ctx.save();
        ctx.fillStyle = inspected ? '#4A2E1B' : '#FFFDF8';
        ctx.strokeStyle = inspected ? '#FFE08A' : 'rgba(74, 46, 27, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(bx, by, 7.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (inspected) {
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(bx - 2.6, by - 2.6);
          ctx.lineTo(bx + 2.6, by + 2.6);
          ctx.moveTo(bx + 2.6, by - 2.6);
          ctx.lineTo(bx - 2.6, by + 2.6);
          ctx.stroke();
        } else {
          ctx.strokeStyle = '#5C3B22';
          ctx.lineWidth = 1.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(bx - 1, by - 1, 2.7, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(bx + 1.1, by + 1.1);
          ctx.lineTo(bx + 3.4, by + 3.4);
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    // 钻箱肥臀微动效
    for (let i = 0; i < this.divingButtAnims.length; i++) {
      const a = this.divingButtAnims[i]!;
      const t = (nowMs - a.startTimeMs) / a.durationMs;
      if (t < 0 || t >= 1) continue;
      drawDivingCatButtWithPinkPaws(ctx, a.breed, a.x, a.y, 18, t);
    }

    // 封满贴胶带盖「发货」章飞走动效
    for (let i = 0; i < this.sealingAnims.length; i++) {
      const a = this.sealingAnims[i]!;
      const t = (nowMs - a.startTimeMs) / a.durationMs;
      if (t < 0 || t >= 1) continue;
      const lift = t * t * 52;
      const sc = 1 + Math.sin(t * Math.PI) * 0.08;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t * t);
      ctx.translate(a.x + a.w * 0.5, a.y + a.h * 0.5 - lift);
      ctx.scale(sc, sc);
      drawCatContainerBox(ctx, {
        x: -a.w * 0.5,
        y: -a.h * 0.5,
        w: a.w,
        h: a.h,
        color: a.breed,
        capacity: a.capacity,
        filled: a.capacity,
        isActive: true,
        sealProgress01: Math.min(1, t * 2.2),
        skin: this.containerSkin,
        timeSec,
      });
      ctx.restore();
    }
  }

  private drawMiniPeekingCatHead(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    breed: CatBreedId,
    lipY: number
  ): void {
    const meta = BREED_META[breed];
    ctx.save();

    // 先裁剪掉箱沿下方的下巴，营造真实钻在箱内探头的遮挡层次
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - r * 1.4, cy - r * 1.5, r * 2.8, lipY - (cy - r * 1.5));
    ctx.clip();

    ctx.translate(cx, cy);
    // 圆润贝塞尔猫耳 + 粉嫩内耳
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.24, -r * 0.58);
      ctx.quadraticCurveTo(side * r * 0.76, -r * 1.15, side * r * 0.86, -r * 0.22);
      ctx.closePath();
      ctx.fillStyle = meta.furBaseHex;
      ctx.fill();
      ctx.strokeStyle = '#3C291D';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(side * r * 0.38, -r * 0.52);
      ctx.quadraticCurveTo(side * r * 0.68, -r * 0.88, side * r * 0.72, -r * 0.34);
      ctx.closePath();
      ctx.fillStyle = '#FF9EBB';
      ctx.fill();
    }

    // 饱满小圆脸
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.9, r * 0.82, 0, 0, Math.PI * 2);
    ctx.fillStyle = meta.furBaseHex;
    ctx.fill();
    ctx.strokeStyle = '#3C291D';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // 品种标志斑纹（裁在脸部轮廓内）
    ctx.save();
    ctx.clip();
    if (breed === 'calico') {
      ctx.fillStyle = '#E67A32';
      ctx.beginPath();
      ctx.arc(-r * 0.42, -r * 0.32, r * 0.44, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#332C29';
      ctx.beginPath();
      ctx.arc(r * 0.52, -r * 0.3, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
    } else if (breed === 'cow') {
      ctx.fillStyle = meta.furAccentHex;
      ctx.beginPath();
      ctx.arc(-r * 0.45, -r * 0.38, r * 0.42, 0, Math.PI * 2);
      ctx.arc(r * 0.45, -r * 0.38, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
    } else if (breed === 'siamese') {
      ctx.fillStyle = meta.furAccentHex;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.08, r * 0.46, r * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (breed === 'orange') {
      ctx.strokeStyle = meta.furAccentHex;
      ctx.lineWidth = 1.25;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.72);
      ctx.lineTo(0, -r * 0.44);
      ctx.moveTo(-r * 0.24, -r * 0.68);
      ctx.lineTo(-r * 0.2, -r * 0.46);
      ctx.moveTo(r * 0.24, -r * 0.68);
      ctx.lineTo(r * 0.2, -r * 0.46);
      ctx.stroke();
    }
    ctx.restore();

    // 虹膜 + 纯白 catchlight 高光眼
    for (const side of [-1, 1] as const) {
      const ex = side * r * 0.32;
      const ey = -r * 0.08;
      ctx.fillStyle = breed === 'void' ? meta.eyeHex : '#2B1B12';
      ctx.beginPath();
      ctx.arc(ex, ey, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex - r * 0.05, ey - r * 0.05, r * 0.06, 0, Math.PI * 2);
      ctx.fill();
    }

    // 小粉鼻 + 极细短须
    ctx.fillStyle = '#F28B9C';
    ctx.beginPath();
    ctx.arc(0, r * 0.12, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(58, 40, 30, 0.45)';
    ctx.lineWidth = 0.85;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.5, r * 0.06);
      ctx.lineTo(side * r * 0.88, r * 0.02);
      ctx.stroke();
    }
    ctx.restore();

    // 扒在箱子前墙上沿的两只小圆爪（治愈点睛！）
    for (const side of [-1, 1] as const) {
      const px = cx + side * r * 0.48;
      ctx.fillStyle = meta.furBaseHex;
      ctx.strokeStyle = '#3C291D';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(px, lipY + 0.4, r * 0.24, r * 0.17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private resolveGapPill(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    nowMs: number
  ): ActiveGapPill | null {
    let text: string | null = null;
    let isTransientAlert = false;
    if (this.transientPill && nowMs < this.transientPill.untilMs) {
      text = this.transientPill.text;
      isTransientAlert = true;
    } else if (!this.tutorialTarget && !this.mechanicBanner && this.challengeBannerText) {
      text = this.challengeBannerText;
    }
    if (!text) return null;

    ctx.save();
    ctx.font = '900 11.5px "PingFang SC", system-ui, sans-serif';
    const textW = ctx.measureText(text).width;
    ctx.restore();

    const pillW = Math.min(layout.width - 28, Math.max(92, textW + 26));
    const pillH = 23;
    return {
      text,
      isTransientAlert,
      rect: {
        x: (layout.width - pillW) * 0.5,
        y: layout.gapCenterY - pillH * 0.5,
        w: pillW,
        h: pillH,
      },
    };
  }

  private drawGapPill(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    gapPill: ActiveGapPill | null
  ): void {
    if (!gapPill) return;
    const { text, isTransientAlert, rect } = gapPill;

    ctx.save();
    ctx.font = '900 11.5px "PingFang SC", system-ui, sans-serif';
    roundRectPath(ctx, rect.x, rect.y + 2, rect.w, rect.h, 11.5);
    ctx.fillStyle = isTransientAlert ? '#D8A286' : '#CFAF87';
    ctx.fill();

    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 11.5);
    ctx.fillStyle = isTransientAlert ? '#FFF3EC' : '#FFFBF2';
    ctx.fill();
    ctx.strokeStyle = isTransientAlert ? '#C85A2B' : '#6E4826';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = isTransientAlert ? '#9E3814' : '#4A2E1B';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, layout.width * 0.5, rect.y + rect.h * 0.5 + 0.5, rect.w - 14);
    ctx.restore();
  }

  private drawBoardCats(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    state: GameState,
    timeSec: number,
    nowMs: number
  ): void {
    // 1. 绘本化胆小闪电猫警戒格（暖琥珀微光底垫 + 缓流动琥珀细边 + 空格极淡闪电暗纹）
    const timidAlertCells = new Set<string>();
    const occupiedCells = new Set<string>();
    for (let i = 0; i < state.cats.length; i++) {
      const cat = state.cats[i]!;
      const cells = getCatCells(cat);
      for (let j = 0; j < cells.length; j++) {
        occupiedCells.add(`${cells[j]!.x},${cells[j]!.y}`);
      }
      if (!cat.timid) continue;
      for (let j = 0; j < cells.length; j++) {
        const p = cells[j]!;
        const neighbors: GridCell[] = [
          { x: p.x + 1, y: p.y },
          { x: p.x - 1, y: p.y },
          { x: p.x, y: p.y + 1 },
          { x: p.x, y: p.y - 1 },
        ];
        for (let k = 0; k < neighbors.length; k++) {
          const n = neighbors[k]!;
          if (n.x >= 0 && n.x < state.cols && n.y >= 0 && n.y < state.rows) {
            timidAlertCells.add(`${n.x},${n.y}`);
          }
        }
      }
    }

    if (timidAlertCells.size > 0) {
      const dashOffset = -(nowMs * 0.012) % 12;
      ctx.save();
      timidAlertCells.forEach((key) => {
        const parts = key.split(',');
        const cx = Number(parts[0]);
        const cy = Number(parts[1]);
        const gx = layout.gridOriginX + cx * layout.cellSize + 3;
        const gy = layout.gridOriginY + cy * layout.cellSize + 3;
        const gw = layout.cellSize - 6;
        const gh = layout.cellSize - 6;

        roundRectPath(ctx, gx, gy, gw, gh, 8);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.11)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(217, 119, 6, 0.44)';
        ctx.lineWidth = 1.35;
        ctx.setLineDash([4, 3]);
        ctx.lineDashOffset = dashOffset;
        ctx.stroke();

        // 空白警戒格中央压印极淡闪电暗纹，零悬停一眼识感应区
        if (!occupiedCells.has(key)) {
          const mx = gx + gw * 0.5;
          const my = gy + gh * 0.5;
          const r = Math.min(7, layout.cellSize * 0.16);
          ctx.fillStyle = 'rgba(217, 119, 6, 0.18)';
          ctx.beginPath();
          ctx.moveTo(mx + r * 0.2, my - r);
          ctx.lineTo(mx - r * 0.55, my + r * 0.08);
          ctx.lineTo(mx + r * 0.05, my + r * 0.08);
          ctx.lineTo(mx - r * 0.2, my + r);
          ctx.lineTo(mx + r * 0.55, my - r * 0.08);
          ctx.lineTo(mx - r * 0.05, my - r * 0.08);
          ctx.closePath();
          ctx.fill();
        }
      });
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
      ctx.restore();
    }

    // 2. 若点击了半满箱，计算目标色猫与直接挡路猫集合
    const inspectInfo =
      this.inspectedDockIndex !== null
        ? getDockInspectInfo(state, this.inspectedDockIndex)
        : null;
    const inspectTargets = inspectInfo ? new Set(inspectInfo.targetCatIds) : null;
    const inspectBlockers = inspectInfo ? new Set(inspectInfo.blockerCatIds) : null;

    const guide = this.tutorialTarget;

    for (let i = 0; i < state.cats.length; i++) {
      const cat = state.cats[i]!;
      const cells = getCatCells(cat);
      const center = this.cellsCenter(cells);
      const phaseSeed = (hashSeed(cat.id) % 1000) / 100;

      let offsetX = 0;
      let offsetY = 0;
      let airplaneEars = 0;
      let puffedUp = false;
      let flashAsBlocker = false;

      for (let bi = 0; bi < this.bumpAnims.length; bi++) {
        const b = this.bumpAnims[bi]!;
        const elapsed = nowMs - b.startTimeMs;
        if (b.catId === cat.id && elapsed >= 0 && elapsed < b.durationMs) {
          const t = elapsed / b.durationMs;
          const thrust = Math.sin(t * Math.PI) * layout.cellSize * 0.16;
          const d = getDirectionDelta(b.direction);
          offsetX += d.x * thrust;
          offsetY += d.y * thrust;
          airplaneEars = Math.sin(t * Math.PI);
          puffedUp = t < 0.65;
        }
        if (b.blockerCatId === cat.id && elapsed >= 0 && elapsed < BLOCKER_HIGHLIGHT_MS) {
          flashAsBlocker = true;
        }
      }

      const isFocus = Boolean(
        guide && guide.moveType === 'cat' && guide.catId === cat.id
      );
      const isClearPlayable = this.readyPlayableCatIds.has(cat.id);
      const isTarget = Boolean(inspectTargets && inspectTargets.has(cat.id));
      const isBlocker = Boolean(
        (inspectBlockers && inspectBlockers.has(cat.id)) || flashAsBlocker
      );
      const dimmedByInspect = Boolean(inspectTargets && !isTarget && !isBlocker);
      const gentleRecede = Boolean(
        !inspectTargets &&
          !isFocus &&
          state.docks.length > 0 &&
          findMatchingDockIndex(state, cat.color) === -1
      );

      // 惊吓掉头 240ms Q 弹翻转缩放微动效
      let flipScaleX = 1;
      let flipScaleY = 1;
      for (let si = 0; si < this.startleRings.length; si++) {
        const sr = this.startleRings[si]!;
        if (sr.catId !== cat.id) continue;
        const t = (nowMs - sr.startTimeMs) / 240;
        if (t >= 0 && t < 1) {
          const bounce = Math.sin(t * Math.PI);
          flipScaleX = 1 - bounce * 0.16;
          flipScaleY = 1 + bounce * 0.14;
        }
      }

      const minX = Math.min(...cells.map((c) => c.x));
      const maxX = Math.max(...cells.map((c) => c.x));
      const minY = Math.min(...cells.map((c) => c.y));
      const maxY = Math.max(...cells.map((c) => c.y));
      const rx = layout.gridOriginX + minX * layout.cellSize + 3;
      const ry = layout.gridOriginY + minY * layout.cellSize + 3;
      const rw = (maxX - minX + 1) * layout.cellSize - 6;
      const rh = (maxY - minY + 1) * layout.cellSize - 6;

      ctx.save();
      if (dimmedByInspect) ctx.globalAlpha = 0.34;
      else if (gentleRecede) ctx.globalAlpha = 0.85;

      if (isFocus) {
        const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.009);
        roundRectPath(ctx, rx - 3.5, ry - 3.5, rw + 7, rh + 7, 15);
        ctx.strokeStyle = `rgba(224, 109, 27, ${(0.6 + 0.4 * pulse).toFixed(2)})`;
        ctx.lineWidth = 3.2;
        ctx.stroke();
      } else if (isBlocker) {
        roundRectPath(ctx, rx - 2.5, ry - 2.5, rw + 5, rh + 5, 14);
        ctx.strokeStyle = '#C6374B';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (isTarget) {
        roundRectPath(ctx, rx - 2.5, ry - 2.5, rw + 5, rh + 5, 14);
        ctx.strokeStyle = '#268950';
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }

      const liftY = isClearPlayable && !puffedUp ? -1.5 : 0;
      const angle = directionToAngle(cat.direction);
      ctx.translate(center.x + offsetX, center.y + offsetY + liftY);
      ctx.rotate(angle);
      if (flipScaleX !== 1 || flipScaleY !== 1) {
        ctx.scale(flipScaleX, flipScaleY);
      }

      drawOrientedTrueCat(ctx, {
        breed: cat.color,
        bodyLengthPx: cat.length * layout.cellSize - 6,
        bodyWidthPx: layout.cellSize - 6,
        timeSec,
        phaseSeed,
        timid: Boolean(cat.timid),
        airplaneEarsAmount: airplaneEars,
        stretchScaleX: 1,
        buttWiggleOffsetPx: 0,
        pawTucked: true,
        puffedUp,
        rotationAngleRad: angle,
        isClearPlayable,
      });
      ctx.restore();

      if (puffedUp && airplaneEars > 0.35) {
        drawComicVectorFx(
          ctx,
          'anger_vein',
          center.x,
          center.y - layout.cellSize * 0.35,
          1 - airplaneEars
        );
      }
    }

    // 3. 半满箱反查激活时，在「被挡目标猫 -> 直接挡路猫」间补画短红虚线撞击箭头
    if (inspectInfo && inspectInfo.blockerCatIds.length > 0) {
      ctx.save();
      for (let i = 0; i < state.cats.length; i++) {
        const cat = state.cats[i]!;
        if (cat.color !== inspectInfo.color) continue;
        const rc = checkForwardRayBlock(state, cat);
        if (rc.clear || !rc.blockerCat || !rc.hitCell) continue;
        const fromPt = this.cellCenter(cat.head);
        const toPt = this.cellCenter(rc.hitCell);
        ctx.strokeStyle = 'rgba(198, 55, 75, 0.85)';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(fromPt.x, fromPt.y);
        ctx.lineTo(toPt.x, toPt.y);
        ctx.stroke();
        ctx.setLineDash([]);
        const ang = Math.atan2(toPt.y - fromPt.y, toPt.x - fromPt.x);
        this.drawSmallArrowHead(ctx, toPt.x, toPt.y, ang, '#C6374B', 6.5);
      }
      ctx.restore();
    }
  }

  private drawFlyingCats(
    ctx: CanvasRenderingContext2D,
    timeSec: number,
    nowMs: number
  ): void {
    const layout = this.layout;
    if (!layout) return;
    for (let i = 0; i < this.flyingAnims.length; i++) {
      const a = this.flyingAnims[i]!;
      const t = Math.max(0, Math.min(1, (nowMs - a.startTimeMs) / a.durationMs));
      const ease = 1 - Math.pow(1 - t, 3);
      const x = a.fromX + (a.toX - a.fromX) * ease;
      const y = a.fromY + (a.toY - a.fromY) * ease - Math.sin(t * Math.PI) * 34;
      const scale = 1 - 0.36 * t;
      const angle = Math.atan2(a.toY - a.fromY, a.toX - a.fromX);

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(scale, scale);
      drawOrientedTrueCat(ctx, {
        breed: a.breed,
        bodyLengthPx: a.length * layout.cellSize - 8,
        bodyWidthPx: layout.cellSize - 8,
        timeSec,
        phaseSeed: i,
        airplaneEarsAmount: 0,
        stretchScaleX: 1.15,
        buttWiggleOffsetPx: 0,
        pawTucked: false,
        puffedUp: false,
        rotationAngleRad: angle,
      });
      ctx.restore();
    }
  }

  private drawStartleRings(ctx: CanvasRenderingContext2D, nowMs: number): void {
    for (let i = 0; i < this.startleRings.length; i++) {
      const ring = this.startleRings[i]!;
      const t = (nowMs - ring.startTimeMs) / ring.durationMs;
      if (t < 0 || t >= 1) continue;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, 12 + t * 28, 0, Math.PI * 2);
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 3 * (1 - t);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawSmallArrowHead(
    ctx: CanvasRenderingContext2D,
    tipX: number,
    tipY: number,
    angleRad: number,
    color: string,
    size = 7.5
  ): void {
    ctx.save();
    ctx.translate(tipX, tipY);
    ctx.rotate(angleRad);
    ctx.fillStyle = color;
    ctx.strokeStyle = '#FFFDF7';
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-size, -size * 0.62);
    ctx.lineTo(-size * 0.72, 0);
    ctx.lineTo(-size, size * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /**
   * 暖绘本四原语引导层：
   * 1. 柔和暖焦糖聚光幕（仅 Lv.1 前 3 拍，绝不锁死点击）
   * 2. 因果贝塞尔流动虚线弧（源箱 -> 空台 / 源猫 -> 目标箱空圆坑）
   * 3. 微倾按压手绘小猫爪（避开座点与肚兜，双色涟漪）
   * 4. 锚定尾尖暖绘本语音气泡（同时承载 Lv.2 两段式台位引导 & Lv.21 闪电猫掉头微剧场）
   */
  private collectActiveBlockerRects(
    layout: StageLayoutMetrics,
    state: GameState,
    nowMs: number
  ): RectBox[] {
    const blockerIds = new Set<string>();
    for (let i = 0; i < this.bumpAnims.length; i++) {
      const b = this.bumpAnims[i]!;
      const elapsed = nowMs - b.startTimeMs;
      if (b.blockerCatId && elapsed >= 0 && elapsed < BLOCKER_HIGHLIGHT_MS) {
        blockerIds.add(b.blockerCatId);
      }
    }
    if (this.inspectedDockIndex !== null) {
      const info = getDockInspectInfo(state, this.inspectedDockIndex);
      if (info) {
        for (let i = 0; i < info.blockerCatIds.length; i++) {
          blockerIds.add(info.blockerCatIds[i]!);
        }
      }
    }
    if (blockerIds.size === 0) return [];

    const rects: RectBox[] = [];
    for (let i = 0; i < state.cats.length; i++) {
      const cat = state.cats[i]!;
      if (!blockerIds.has(cat.id)) continue;
      const cells = getCatCells(cat);
      const minX = Math.min(...cells.map((c) => c.x));
      const maxX = Math.max(...cells.map((c) => c.x));
      const minY = Math.min(...cells.map((c) => c.y));
      const maxY = Math.max(...cells.map((c) => c.y));
      rects.push({
        x: layout.gridOriginX + minX * layout.cellSize - 2,
        y: layout.gridOriginY + minY * layout.cellSize - 2,
        w: (maxX - minX + 1) * layout.cellSize + 4,
        h: (maxY - minY + 1) * layout.cellSize + 4,
      });
    }
    return rects;
  }

  private drawGuideAndMechanicOverlay(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    state: GameState,
    nowMs: number,
    gapPill: ActiveGapPill | null
  ): void {
    const activeBlockerRects = this.collectActiveBlockerRects(layout, state, nowMs);
    const avoidRects = gapPill
      ? [...activeBlockerRects, { ...gapPill.rect, h: gapPill.rect.h + 2 }]
      : activeBlockerRects;
    const guide = this.tutorialTarget;
    if (guide) {
      let srcRect: RectBox | null = null;
      let dstRect: RectBox | null = null;
      let arcFrom = { x: 0, y: 0 };
      let arcTo = { x: 0, y: 0 };
      let pawAnchor = { x: 0, y: 0 };
      let bubbleAnchor = { x: 0, y: 0 };
      let bubbleBelow = true;

      if (guide.moveType === 'box') {
        const idx =
          guide.candidateIndex !== undefined
            ? guide.candidateIndex
            : state.candidates.findIndex((b) => b.id === guide.boxId);
        const cRect = idx >= 0 ? (this.getCandidateSlotRect(idx) ?? undefined) : undefined;
        if (cRect) {
          srcRect = cRect;
          const dIdx = Math.min(
            layout.dockRects.length - 1,
            Math.max(0, guide.targetDockIndex ?? state.docks.length)
          );
          dstRect = layout.dockRects[dIdx] ?? null;
          arcFrom = { x: cRect.x + cRect.w * 0.5, y: cRect.y + cRect.h - 2 };
          arcTo = dstRect
            ? { x: dstRect.x + dstRect.w * 0.5, y: dstRect.y + dstRect.h * 0.5 }
            : { x: cRect.x + cRect.w * 0.5, y: cRect.y + cRect.h + 44 };
          pawAnchor = { x: cRect.x + cRect.w - 10, y: cRect.y + cRect.h - 4 };
          if (cRect.y >= 36) {
            bubbleAnchor = { x: cRect.x + cRect.w * 0.5, y: cRect.y - 6 };
            bubbleBelow = false;
          } else if (gapPill) {
            bubbleAnchor = { x: arcTo.x, y: gapPill.rect.y + gapPill.rect.h + 5 };
            bubbleBelow = true;
          } else {
            bubbleAnchor = { x: arcTo.x, y: (dstRect ? dstRect.y + dstRect.h : cRect.y + cRect.h) + 8 };
            bubbleBelow = true;
          }
        }
      } else if (guide.moveType === 'cat' && guide.catId) {
        const cat = state.cats.find((c) => c.id === guide.catId);
        if (cat) {
          const cells = getCatCells(cat);
          const minX = Math.min(...cells.map((c) => c.x));
          const maxX = Math.max(...cells.map((c) => c.x));
          const minY = Math.min(...cells.map((c) => c.y));
          const maxY = Math.max(...cells.map((c) => c.y));
          srcRect = {
            x: layout.gridOriginX + minX * layout.cellSize + 2,
            y: layout.gridOriginY + minY * layout.cellSize + 2,
            w: (maxX - minX + 1) * layout.cellSize - 4,
            h: (maxY - minY + 1) * layout.cellSize - 4,
          };
          const dIdx =
            guide.targetDockIndex !== undefined
              ? guide.targetDockIndex
              : findMatchingDockIndex(state, cat.color);
          dstRect = dIdx >= 0 ? (layout.dockRects[dIdx] ?? null) : null;
          if (dstRect) {
            const dock = state.docks[dIdx];
            const seatGap =
              dock && dock.capacity === 4
                ? Math.min(25, (dstRect.w - 22) / 3)
                : Math.min(42, dstRect.w * 0.36);
            const cap = dock?.capacity ?? 2;
            const seatIdx = Math.min(cap - 1, guide.targetSeatIndex ?? dock?.filled ?? 0);
            const seatX =
              dstRect.x + dstRect.w * 0.5 - ((cap - 1) * seatGap) * 0.5 + seatIdx * seatGap;
            arcTo = { x: seatX, y: dstRect.y + Math.max(13, dstRect.h * 0.25) };
          } else {
            arcTo = { x: layout.width * 0.5, y: layout.docksRect.y + layout.docksRect.h * 0.5 };
          }
          pawAnchor = {
            x: srcRect.x + srcRect.w - 10,
            y: srcRect.y + srcRect.h - 6,
          };

          const srcCenterX = srcRect.x + srcRect.w * 0.5;
          if (minY === 0 && !gapPill) {
            const arcOnLeft = arcTo.x <= srcCenterX;
            arcFrom = {
              x: srcRect.x + srcRect.w * (arcOnLeft ? 0.28 : 0.72),
              y: srcRect.y + 4,
            };
            bubbleAnchor = {
              x: srcRect.x + srcRect.w * (arcOnLeft ? 0.76 : 0.24),
              y: srcRect.y - 2,
            };
            bubbleBelow = false;
          } else {
            arcFrom = {
              x:
                minY === 0
                  ? srcRect.x + srcRect.w * (arcTo.x <= srcCenterX ? 0.28 : 0.72)
                  : srcCenterX,
              y: srcRect.y + 4,
            };
            if (srcRect.y + srcRect.h + 36 <= layout.height - 6) {
              bubbleAnchor = { x: srcCenterX, y: srcRect.y + srcRect.h + 5 };
              bubbleBelow = true;
            } else {
              bubbleAnchor = { x: srcCenterX, y: srcRect.y - 5 };
              bubbleBelow = false;
            }
          }
        }
      }

      if (srcRect) {
        if (guide.spotlightAlpha && guide.spotlightAlpha > 0.01) {
          this.drawWarmSpotlight(ctx, layout, srcRect, dstRect, guide.spotlightAlpha);
        }

        this.drawCausalFlowArc(
          ctx,
          arcFrom.x,
          arcFrom.y,
          arcTo.x,
          arcTo.y,
          nowMs,
          guide.moveType === 'cat' ? dstRect : null
        );

        if (guide.startledTimidCatIds && guide.startledTimidCatIds.length > 0) {
          for (let i = 0; i < guide.startledTimidCatIds.length; i++) {
            const tc = state.cats.find((c) => c.id === guide.startledTimidCatIds![i]);
            if (!tc) continue;
            const c = this.cellsCenter(getCatCells(tc));
            this.drawUturnHintBadge(ctx, c.x, c.y - layout.cellSize * 0.42, nowMs);
          }
        }

        this.drawTactilePawTapper(ctx, pawAnchor.x, pawAnchor.y, nowMs);

        this.drawAnchoredSpeechBubble(ctx, layout, {
          anchorX: bubbleAnchor.x,
          anchorY: bubbleAnchor.y,
          placeBelow: bubbleBelow,
          text: guide.badgeText,
          icon: guide.source === 'manual_hint' ? 'bulb' : 'paw',
          compact: !bubbleBelow && guide.moveType === 'cat',
          avoidRects,
        });
      }
      return;
    }

    if (!this.mechanicBanner || gapPill?.isTransientAlert) return;
    if (this.mechanicBanner.kind === 'two_docks' || this.mechanicBanner.kind === 'crux') {
      this.drawAnchoredSpeechBubble(ctx, layout, {
        anchorX: layout.docksRect.x + layout.docksRect.w * 0.5,
        anchorY: layout.docksRect.y + layout.docksRect.h - 1,
        placeBelow: true,
        text: this.mechanicBanner.text,
        icon: this.mechanicBanner.kind === 'crux' ? 'bolt' : 'dock',
        compact: true,
        avoidRects: activeBlockerRects,
      });
    } else if (this.mechanicBanner.kind === 'two_docks_last_slot') {
      const emptyRect = layout.dockRects[state.docks.length] ?? layout.docksRect;
      this.drawAnchoredSpeechBubble(ctx, layout, {
        anchorX: emptyRect.x + emptyRect.w * 0.5,
        anchorY: layout.docksRect.y + layout.docksRect.h - 1,
        placeBelow: true,
        text: this.mechanicBanner.text,
        icon: 'dock',
        compact: true,
        avoidRects: activeBlockerRects,
      });
    } else if (this.mechanicBanner.kind === 'timid') {
      const targetTimid =
        state.cats.find((c) => c.timid && !checkForwardRayBlock(state, c).clear) ??
        state.cats.find((c) => c.timid);
      if (targetTimid) {
        const cells = getCatCells(targetTimid);
        const center = this.cellsCenter(cells);
        const minX = Math.min(...cells.map((c) => c.x));
        const maxX = Math.max(...cells.map((c) => c.x));
        const minY = Math.min(...cells.map((c) => c.y));
        const maxY = Math.max(...cells.map((c) => c.y));

        const otherOcc = new Set<string>();
        for (let i = 0; i < state.cats.length; i++) {
          const c = state.cats[i]!;
          if (c.id === targetTimid.id) continue;
          const cc = getCatCells(c);
          for (let j = 0; j < cc.length; j++) {
            otherOcc.add(`${cc[j]!.x},${cc[j]!.y}`);
          }
        }
        let aboveBusy = 0;
        let belowBusy = 0;
        for (let gx = minX; gx <= maxX; gx++) {
          if (minY - 1 < 0 || otherOcc.has(`${gx},${minY - 1}`)) aboveBusy += 1;
          if (maxY + 1 >= state.rows || otherOcc.has(`${gx},${maxY + 1}`)) belowBusy += 1;
        }

        const placeBelow = belowBusy <= aboveBusy;
        const topY = layout.gridOriginY + minY * layout.cellSize;
        const bottomY = layout.gridOriginY + (maxY + 1) * layout.cellSize;
        this.drawUturnHintBadge(
          ctx,
          center.x,
          placeBelow ? bottomY - 1 : topY + 1,
          nowMs
        );
        this.drawAnchoredSpeechBubble(ctx, layout, {
          anchorX: center.x,
          anchorY: placeBelow
            ? bottomY + 10
            : Math.max(layout.docksRect.y + layout.docksRect.h + 4, topY - 10),
          placeBelow,
          text: this.mechanicBanner.text,
          icon: 'bolt',
          compact: true,
          avoidRects: activeBlockerRects,
        });
      }
    }
  }

  private drawWarmSpotlight(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    srcRect: RectBox,
    dstRect: RectBox | null,
    alpha: number
  ): void {
    ctx.save();
    const traceRRect = (r: RectBox, pad: number, rad: number): void => {
      const x = r.x - pad;
      const y = r.y - pad;
      const w = r.w + pad * 2;
      const h = r.h + pad * 2;
      ctx.moveTo(x + rad, y);
      ctx.lineTo(x + w - rad, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
      ctx.lineTo(x + w, y + h - rad);
      ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
      ctx.lineTo(x + rad, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
      ctx.lineTo(x, y + rad);
      ctx.quadraticCurveTo(x, y, x + rad, y);
      ctx.closePath();
    };

    const rectsOverlap = (a: RectBox, b: RectBox): boolean =>
      a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

    const dimRegionWithHoles = (region: RectBox, rad: number): void => {
      ctx.beginPath();
      traceRRect(region, 0, rad);
      if (rectsOverlap(region, srcRect)) traceRRect(srcRect, 5, 14);
      if (dstRect && rectsOverlap(region, dstRect)) traceRRect(dstRect, 5, 14);
      ctx.fillStyle = `rgba(54, 34, 18, ${alpha.toFixed(2)})`;
      ctx.fill('evenodd');
    };

    for (let i = 0; i < layout.candidateRects.length; i++) {
      if (!this.shelfSlotBoxIds[i]) continue;
      const cr = layout.candidateRects[i]!;
      if (rectsOverlap(cr, srcRect)) continue;
      dimRegionWithHoles(cr, 9);
    }
    dimRegionWithHoles(layout.docksRect, 16);
    dimRegionWithHoles(layout.boardRect, 18);

    // 柔和奶油光晕框
    ctx.strokeStyle = 'rgba(255, 246, 222, 0.85)';
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, srcRect.x - 5, srcRect.y - 5, srcRect.w + 10, srcRect.h + 10, 14);
    ctx.stroke();
    if (dstRect) {
      ctx.strokeStyle = 'rgba(255, 240, 200, 0.65)';
      ctx.lineWidth = 2;
      roundRectPath(ctx, dstRect.x - 5, dstRect.y - 5, dstRect.w + 10, dstRect.h + 10, 14);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawCausalFlowArc(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    nowMs: number,
    dstDockRect: RectBox | null = null
  ): void {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    if (dist < 14) return;
    const { from, ctrl, to } = computeGuideFlowArc(
      { x: x1, y: y1 },
      { x: x2, y: y2 },
      dstDockRect
    );

    const dashOffset = -(nowMs * 0.036) % 14;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255, 251, 242, 0.88)';
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.quadraticCurveTo(ctrl.x, ctrl.y, to.x, to.y);
    ctx.stroke();

    ctx.strokeStyle = '#E06D1B';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([7, 7]);
    ctx.lineDashOffset = dashOffset;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.quadraticCurveTo(ctrl.x, ctrl.y, to.x, to.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;

    const tangentAng = Math.atan2(to.y - ctrl.y, to.x - ctrl.x);
    this.drawSmallArrowHead(ctx, to.x, to.y, tangentAng, '#E06D1B', 8.5);
    ctx.restore();
  }

  private drawTactilePawTapper(
    ctx: CanvasRenderingContext2D,
    tipX: number,
    tipY: number,
    nowMs: number
  ): void {
    // 1.35s 关键帧循环：悬停蓄力 -> 下压 -> 双色涟漪 -> 弹性回弹 -> 呼吸
    const cycle = (nowMs % 1350) / 1350;
    let press01 = 0;
    if (cycle >= 0.2 && cycle < 0.42) {
      press01 = Math.sin(((cycle - 0.2) / 0.22) * Math.PI * 0.5);
    } else if (cycle >= 0.42 && cycle < 0.72) {
      press01 = Math.cos(((cycle - 0.42) / 0.3) * Math.PI * 0.5);
    }

    // 触点双色涟漪（外奶白 + 内焦糖橘，在任意猫色/箱色上都 100% 清晰）
    if (cycle >= 0.36 && cycle < 0.88) {
      const rt = (cycle - 0.36) / 0.52;
      const r = 6 + rt * 19;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - rt);
      ctx.strokeStyle = '#FFFDF7';
      ctx.lineWidth = 4.2 * (1 - rt * 0.4);
      ctx.beginPath();
      ctx.arc(tipX, tipY, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#E06D1B';
      ctx.lineWidth = 2.1 * (1 - rt * 0.4);
      ctx.beginPath();
      ctx.arc(tipX, tipY, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const lift = (1 - press01) * 7;
    const scaleX = 1 + press01 * 0.08;
    const scaleY = 1 - press01 * 0.1;

    ctx.save();
    ctx.translate(tipX + 6, tipY + 9 + lift * 0.65);
    ctx.rotate(-0.42);
    ctx.scale(scaleX, scaleY);

    // 柔和接地投影
    ctx.fillStyle = 'rgba(74, 46, 27, 0.2)';
    ctx.beginPath();
    ctx.ellipse(2, 7 + lift * 0.25, 11.5, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 暖奶油毛绒立体小猫爪轮廓（无白底硬币圆盘！）
    ctx.fillStyle = '#FFF5E1';
    ctx.strokeStyle = '#4A2E1B';
    ctx.lineWidth = 2.1;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.ellipse(0, 4, 11.5, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 顶部三颗绒爪小趾包
    const toePos: readonly [number, number][] = [
      [-7.5, -5.5],
      [0, -8.5],
      [7.5, -5.5],
    ];
    for (let i = 0; i < toePos.length; i++) {
      const [tx, ty] = toePos[i]!;
      ctx.fillStyle = '#FFF5E1';
      ctx.beginPath();
      ctx.arc(tx, ty, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 暖橘粉主肉垫 + 三颗小肉垫
    ctx.fillStyle = '#FF9068';
    ctx.beginPath();
    ctx.ellipse(0, 5.2, 5.4, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < toePos.length; i++) {
      const [tx, ty] = toePos[i]!;
      ctx.beginPath();
      ctx.arc(tx, ty, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawUturnHintBadge(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    nowMs: number
  ): void {
    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.008);
    ctx.save();
    ctx.translate(cx, cy - pulse * 2.5);
    ctx.fillStyle = '#FFFDF5';
    ctx.strokeStyle = '#C96D12';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 180° 环形掉头箭头
    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, -Math.PI * 0.8, Math.PI * 0.55, false);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4.8, 3.6);
    ctx.lineTo(-1.2, 5.2);
    ctx.lineTo(-2.6, 1.4);
    ctx.stroke();
    ctx.restore();
  }

  private drawAnchoredSpeechBubble(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    opts: {
      anchorX: number;
      anchorY: number;
      placeBelow: boolean;
      text: string;
      icon: 'paw' | 'bulb' | 'bolt' | 'dock';
      compact?: boolean;
      avoidRects?: readonly RectBox[];
    }
  ): void {
    const isCompact = Boolean(opts.compact);
    ctx.save();
    ctx.font = isCompact
      ? '900 11px "PingFang SC", system-ui, sans-serif'
      : '900 12px "PingFang SC", system-ui, sans-serif';
    const textW = ctx.measureText(opts.text).width;
    const iconW = isCompact ? 13 : 15;
    const padX = isCompact ? 9 : 11;
    const bw = Math.min(layout.width - 20, Math.max(82, padX * 2 + iconW + 4 + textW));
    const bh = isCompact ? 22 : 27;
    const tailH = isCompact ? 4.5 : 6;
    const rad = bh * 0.5;

    const placed = resolveNonOverlappingBubbleBox({
      layoutWidth: layout.width,
      layoutHeight: layout.height,
      gapCenterY: layout.gapCenterY,
      anchorX: opts.anchorX,
      anchorY: opts.anchorY,
      placeBelow: opts.placeBelow,
      bw,
      bh,
      tailH,
      avoidRects: opts.avoidRects,
    });
    const { bx, by, placeBelow, tailX } = placed;

    roundRectPath(ctx, bx, by + 2.2, bw, bh, rad);
    ctx.fillStyle = 'rgba(138, 87, 39, 0.26)';
    ctx.fill();

    ctx.fillStyle = '#FFFBF2';
    ctx.strokeStyle = '#8E5727';
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, bx, by, bw, bh, rad);
    ctx.fill();
    ctx.stroke();

    const tw = isCompact ? 4.8 : 5.5;
    ctx.beginPath();
    if (placeBelow) {
      ctx.moveTo(tailX - tw, by + 1);
      ctx.lineTo(tailX, by - tailH);
      ctx.lineTo(tailX + tw, by + 1);
    } else {
      ctx.moveTo(tailX - tw, by + bh - 1);
      ctx.lineTo(tailX, by + bh + tailH);
      ctx.lineTo(tailX + tw, by + bh - 1);
    }
    ctx.closePath();
    ctx.fillStyle = '#FFFBF2';
    ctx.fill();
    ctx.strokeStyle = '#8E5727';
    ctx.lineWidth = 1.7;
    ctx.stroke();
    ctx.fillStyle = '#FFFBF2';
    ctx.fillRect(tailX - tw + 0.8, placeBelow ? by + 0.5 : by + bh - 2.5, tw * 2 - 1.6, 2.5);

    // 左侧迷你彩绘矢量图标
    const iconCx = bx + padX + 5.5;
    const midY = by + bh * 0.5;
    if (opts.icon === 'bolt') {
      ctx.fillStyle = '#F59E0B';
      ctx.strokeStyle = '#4A2E1B';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(iconCx + 1, midY - 6);
      ctx.lineTo(iconCx - 4.2, midY + 0.6);
      ctx.lineTo(iconCx, midY + 0.6);
      ctx.lineTo(iconCx - 1, midY + 6);
      ctx.lineTo(iconCx + 4.2, midY - 0.6);
      ctx.lineTo(iconCx, midY - 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (opts.icon === 'bulb') {
      ctx.fillStyle = '#FFE066';
      ctx.strokeStyle = '#4A2E1B';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(iconCx, midY - 1.5, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#B89A78';
      ctx.fillRect(iconCx - 2.2, midY + 3, 4.4, 2.6);
    } else if (opts.icon === 'dock') {
      ctx.fillStyle = '#E6B97D';
      ctx.strokeStyle = '#4A2E1B';
      ctx.lineWidth = 1.2;
      roundRectPath(ctx, iconCx - 5.5, midY - 4.2, 11, 8.4, 2.2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = '#FF8C5A';
      ctx.beginPath();
      ctx.ellipse(iconCx, midY + 1.4, 3.6, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(iconCx - 3.6, midY - 2.4, 1.5, 0, Math.PI * 2);
      ctx.arc(iconCx, midY - 3.6, 1.5, 0, Math.PI * 2);
      ctx.arc(iconCx + 3.6, midY - 2.4, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#4A2B13';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.text, bx + padX + iconW + 3, midY + 0.5);
    ctx.restore();
  }

  private drawReservePopover(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    state: GameState
  ): void {
    const padX = 12;
    const popW = layout.width - padX * 2;
    const itemW = 76;
    const itemH = 26;
    const itemGap = 7;
    const perRow = Math.max(2, Math.floor((popW - 20 + itemGap) / (itemW + itemGap)));
    const rows = Math.max(1, Math.ceil(state.reserve.length / perRow));
    const popH = 36 + rows * (itemH + itemGap);
    const popY = layout.shelfRect.y + layout.shelfRect.h + 8;

    ctx.save();
    roundRectPath(ctx, padX, popY + 3, popW, popH, 14);
    ctx.fillStyle = 'rgba(58, 40, 30, 0.2)';
    ctx.fill();

    roundRectPath(ctx, padX, popY, popW, popH, 14);
    ctx.fillStyle = 'rgba(255, 251, 243, 0.98)';
    ctx.fill();
    ctx.strokeStyle = '#9A6836';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 指向 +N 叠箱按钮的顶部小三角尾尖
    if (layout.reserveBtnRect) {
      const tx = layout.reserveBtnRect.x + layout.reserveBtnRect.w * 0.5;
      ctx.beginPath();
      ctx.moveTo(tx - 6, popY + 1);
      ctx.lineTo(tx, popY - 6);
      ctx.lineTo(tx + 6, popY + 1);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 251, 243, 0.98)';
      ctx.fill();
      ctx.strokeStyle = '#9A6836';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 251, 243, 0.98)';
      ctx.fillRect(tx - 5, popY + 0.5, 10, 2.5);
    }

    ctx.fillStyle = '#684426';
    ctx.font = '800 11px "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`只有 ${state.maxDocks} 个台位，选箱后按顺序补入候选区`, padX + 12, popY + 15);

    for (let i = 0; i < state.reserve.length; i++) {
      const b = state.reserve[i]!;
      const meta = BREED_META[b.color];
      const row = Math.floor(i / perRow);
      const col = i % perRow;
      const ix = padX + 12 + col * (itemW + itemGap);
      const iy = popY + 26 + row * (itemH + itemGap);

      roundRectPath(ctx, ix, iy, itemW, itemH, 9);
      ctx.fillStyle = meta.vestHex;
      ctx.fill();

      // 左侧出箱顺序编号圆标 (1, 2, 3...)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.beginPath();
      ctx.arc(ix + 11, iy + itemH * 0.5, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = meta.vestDarkHex;
      ctx.font = '900 9.5px "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), ix + 11, iy + itemH * 0.5 + 0.5);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 10.5px "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${meta.name}·${b.capacity}`, ix + 21, iy + itemH * 0.5 + 0.5);
    }
    ctx.restore();
  }

  private drawVictoryCelebrationBadge(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    nowMs: number
  ): void {
    const celeb = this.victoryCelebration;
    if (!celeb) return;
    const t = Math.max(0, Math.min(1, (nowMs - celeb.startTimeMs) / celeb.durationMs));
    const alpha = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3);
    const scale = t < 0.22 ? 0.72 + (t / 0.22) * 0.34 : 1.06 - (t - 0.22) * 0.08;
    const cy = layout.boardRect.y + layout.boardRect.h * 0.42 - t * 14;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(layout.width * 0.5, cy);
    ctx.scale(scale, scale);

    roundRectPath(ctx, -86, -24, 172, 48, 24);
    ctx.fillStyle = 'rgba(60, 41, 29, 0.9)';
    ctx.fill();
    ctx.strokeStyle = '#F5B841';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = '#FFF9EC';
    ctx.font = '900 16px "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label =
      celeb.fishTreatsEarned && celeb.fishTreatsEarned > 0
        ? `封箱大吉 +${celeb.fishTreatsEarned} 小鱼干`
        : '封箱大吉！';
    ctx.fillText(label, 0, 1);
    ctx.restore();
  }
}
