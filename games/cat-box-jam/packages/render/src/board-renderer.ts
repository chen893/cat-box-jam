import {
  BREED_META,
  canPreUnlockSixthSlot,
  checkForwardRayBlock,
  getCatCells,
  getDirectionDelta,
  hashSeed,
  isWarningState,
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
  drawMysteryBlindBox,
  drawOrientedTrueCat,
  drawVectorGuideHand,
  roundRectPath,
} from './cat-art.ts';
import type { BoardCanvasHost, CanvasLike } from './host-types.ts';

function createDomBoardHost(canvas: HTMLCanvasElement): BoardCanvasHost {
  return {
    getLogicalSize: () => {
      const rect = canvas.getBoundingClientRect();
      return {
        width: rect.width || 375,
        height: rect.height || 580,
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
const MAX_SEALING_ANIMS = 4;
const ROLLER_TICK_STEP_PX = 18;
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

interface BumpAnim {
  catId: string;
  direction: Direction;
  startTimeMs: number;
  durationMs: number;
}

interface PulseFxTimer {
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
  startTimeMs: number;
  durationMs: number;
  skipWiggle?: boolean;
}

interface DivingButtAnim {
  breed: CatBreedId;
  x: number;
  y: number;
  startTimeMs: number;
  durationMs: number;
}

interface SealingBoxAnim {
  color: CatBreedId;
  capacity: number;
  startTimeMs: number;
  durationMs: number;
}

interface ConveyorSlideAnim {
  startTimeMs: number;
  durationMs: number;
  lastProgress: number;
}

interface BoardShakeAnim {
  dx: number;
  dy: number;
  amplitudePx: number;
  startTimeMs: number;
  durationMs: number;
}

interface ComboPopupAnim {
  comboCount: number;
  startTimeMs: number;
  durationMs: number;
}

interface DispatchBannerAnim {
  title: string;
  badgeLabel: string;
  accentHex: string;
  startTimeMs: number;
  fadeOutStartMs: number;
  endTimeMs: number;
}

interface ClutchBadgeAnim {
  startTimeMs: number;
  durationMs: number;
}

interface ComicFxAnim {
  kind: 'anger_vein' | 'wake_spark' | 'peek_star';
  x: number;
  y: number;
  startTimeMs: number;
  durationMs: number;
}

export interface TutorialGuideTarget {
  catId: string;
  destination: 'box' | 'slot';
  slotIndex?: number;
  bufferIndex?: number;
  badgeText?: string;
}

export interface MechanicHintBanner {
  kind: 'sleep' | 'tunnel' | 'paper_bag' | 'taped' | 'blind_conveyor' | 'crux';
  text: string;
}

export interface StageLayoutMetrics {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  conveyorRect: { x: number; y: number; w: number; h: number };
  activeBoxRect: { x: number; y: number; w: number; h: number };
  /** 传送带右侧零额外纵高 2 格临时缓冲槽热区（仅 bufferSlots 非空时亮起响应点击） */
  bufferRects: Array<{ x: number; y: number; w: number; h: number }>;
  slotsRect: { x: number; y: number; w: number; h: number };
  slotBoxes: Array<{ x: number; y: number; w: number; h: number }>;
  boardRect: { x: number; y: number; w: number; h: number };
  cellSize: number;
  gridOriginX: number;
  gridOriginY: number;
}

function easeOutBack(t: number): number {
  const c1 = 1.15;
  const c3 = c1 + 1;
  const x = t - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
}

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

function createEmptyParticle(): Particle {
  return {
    active: false,
    kind: 'puff',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    size: 4,
    color: '#FFF8EC',
    life: 0,
    maxLife: 0.2,
    rot: 0,
    vrot: 0,
  };
}

export class BoardRenderer {
  private readonly canvas: CanvasLike;
  private readonly host: BoardCanvasHost;
  private readonly ctx: CanvasRenderingContext2D;
  private state: GameState | null = null;
  private containerSkin: ContainerSkinId = 'standard_carton';
  private tutorialTarget: TutorialGuideTarget | null = null;
  private mechanicBanner: MechanicHintBanner | null = null;
  private challengeBannerText: string | null = null;
  private layout: StageLayoutMetrics | null = null;
  private rafId = 0;

  // 普通离屏画布静态底盘缓存（禁 OffscreenCanvas；若宿主创建失败自动回退主屏直绘）
  private staticBgCanvas: CanvasLike | null = null;
  private staticBgCacheKey = '';

  private lastLevelId: string | null = null;
  private lastFrameTimeMs = 0;
  private unsubscribeVisibility: (() => void) | null = null;

  private bumpAnims = new Map<string, BumpAnim>();
  private sleepShakeAnims = new Map<string, PulseFxTimer>();
  private tunnelTapAnims = new Map<string, PulseFxTimer>();
  private sixthSlotShake: PulseFxTimer | null = null;
  private transientPill: { text: string; untilMs: number } | null = null;
  private dispatchBanner: DispatchBannerAnim | null = null;
  private clutchBadge: ClutchBadgeAnim | null = null;
  private comboPopup: ComboPopupAnim | null = null;

  private flyingAnims: FlyingCatAnim[] = [];
  private divingAnims: DivingButtAnim[] = [];
  private sealingAnims: SealingBoxAnim[] = [];
  private conveyorSlideAnim: ConveyorSlideAnim | null = null;
  private conveyorRollerPhasePx = 0;
  private boxSquashAnim: PulseFxTimer | null = null;
  private boardShakeAnim: BoardShakeAnim | null = null;
  private comicFxAnims: ComicFxAnim[] = [];
  private safeRescueCatIds = new Set<string>();
  private clearPlayableCatIds = new Set<string>();
  private bufferShakeAnims = new Map<number, PulseFxTimer>();
  private victoryCelebration: {
    startTimeMs: number;
    durationMs: number;
    fishTreatsEarned: number;
  } | null = null;

  // 零 GC 固定容量粒子池（64 槽位预分配）
  private readonly particles: Particle[] = Array.from(
    { length: MAX_PARTICLES },
    createEmptyParticle
  );
  private particleCursor = 0;

  private readonly handleVisibilityChange = (): void => {
    if (!this.host.isHidden()) {
      this.resetFrameClock();
      if (this.state) {
        this.renderFrame(this.host.now());
      }
    }
  };

  /**
   * 重置内部帧时钟（供外层自管理渲染循环的宿主在切回前台时调用，避免首帧粒子时间步长跳变）
   */
  resetFrameClock(): void {
    this.lastFrameTimeMs = 0;
  }

  /**
   * 返回当前正在进行的收尾过渡动画（猫飞行、入箱翘臀、封箱）的最晚结束时间戳；无活动动画时返回 0。
   */
  getFinishingAnimEndTimeMs(nowMs = this.host.now()): number {
    let maxEnd = 0;
    for (let i = 0; i < this.flyingAnims.length; i++) {
      const end = this.flyingAnims[i]!.startTimeMs + this.flyingAnims[i]!.durationMs;
      if (end > nowMs && end > maxEnd) maxEnd = end;
    }
    for (let i = 0; i < this.divingAnims.length; i++) {
      const end = this.divingAnims[i]!.startTimeMs + this.divingAnims[i]!.durationMs;
      if (end > nowMs && end > maxEnd) maxEnd = end;
    }
    for (let i = 0; i < this.sealingAnims.length; i++) {
      const end = this.sealingAnims[i]!.startTimeMs + this.sealingAnims[i]!.durationMs;
      if (end > nowMs && end > maxEnd) maxEnd = end;
    }
    if (this.victoryCelebration) {
      const end = this.victoryCelebration.startTimeMs + this.victoryCelebration.durationMs;
      if (end > nowMs && end > maxEnd) maxEnd = end;
    }
    return maxEnd;
  }

  /**
   * 将当前存活的胜利彩带粒子叠加绘制到指定画布（例如微信壳终局弹窗上方，避免彩带被遮罩压暗或遮挡）
   */
  drawConfettiOverlay(
    targetCtx: CanvasRenderingContext2D,
    offsetX = 0,
    offsetY = 0
  ): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i]!;
      if (!p.active || p.kind !== 'confetti') continue;

      const t = p.life / p.maxLife;
      const alpha = t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1;
      const flipY = Math.cos(p.rot * 1.4);
      targetCtx.save();
      targetCtx.globalAlpha = alpha;
      targetCtx.translate(offsetX + p.x, offsetY + p.y);
      targetCtx.rotate(p.rot);
      targetCtx.scale(1, Math.abs(flipY) < 0.18 ? 0.18 : flipY);
      targetCtx.fillStyle = p.color;
      targetCtx.fillRect(-p.size, -p.size * 0.48, p.size * 2, p.size * 0.96);
      targetCtx.restore();
    }
  }

  constructor(canvas: CanvasLike, host?: BoardCanvasHost) {
    this.canvas = canvas;
    this.host = host ?? createDomBoardHost(canvas as HTMLCanvasElement);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    this.ctx = ctx;
  }

  setState(state: GameState, options?: { resetFx?: boolean }): void {
    const isLevelSwitchOrReset =
      Boolean(options?.resetFx) || this.lastLevelId !== state.levelId;

    if (isLevelSwitchOrReset) {
      this.resetTransientFx();
    }

    this.lastLevelId = state.levelId;
    this.state = state;
    this.recomputeSafeRescueCats(state);
    this.recomputeLayout();
    this.renderFrame(this.host.now(), true);
  }

  private recomputeSafeRescueCats(state: GameState): void {
    this.safeRescueCatIds.clear();
    this.clearPlayableCatIds.clear();
    const activeColor = state.boxes[state.activeBoxIndex]?.color;
    const warn = isWarningState(state);
    for (const cat of state.cats) {
      if (cat.sleeping || cat.taped) continue;
      if (checkForwardRayBlock(state, cat).clear) {
        if (!cat.paperBag) {
          this.clearPlayableCatIds.add(cat.id);
        }
        if (warn && activeColor && !cat.paperBag && cat.color === activeColor) {
          this.safeRescueCatIds.add(cat.id);
        }
      }
    }
  }

  setContainerSkin(skin: ContainerSkinId): void {
    this.containerSkin = skin;
    this.renderFrame(this.host.now(), true);
  }

  setTutorialTarget(target: TutorialGuideTarget | null): void {
    this.tutorialTarget = target;
    this.renderFrame(this.host.now(), true);
  }

  getTutorialTarget(): TutorialGuideTarget | null {
    return this.tutorialTarget;
  }

  setMechanicHintBanner(banner: MechanicHintBanner | null): void {
    this.mechanicBanner = banner;
    this.renderFrame(this.host.now(), true);
  }

  setChallengeBanner(text: string | null): void {
    this.challengeBannerText = text;
    this.renderFrame(this.host.now(), true);
  }

  triggerTransientPill(text: string, durationMs = 1550): void {
    const now = this.host.now();
    this.transientPill = { text, untilMs: now + durationMs };
    this.dismissDispatchBannerGracefully(now);
    this.renderFrame(now);
  }

  triggerTunnelTapFx(tunnelId: string, remaining: number): void {
    const now = this.host.now();
    this.tunnelTapAnims.set(tunnelId, { startTimeMs: now, durationMs: 360 });
    this.transientPill = {
      text: remaining > 0 ? '清空前方自动钻猫' : '洞口已空 · 仍挡路',
      untilMs: now + 1500,
    };
    this.dismissDispatchBannerGracefully(now);
    this.renderFrame(now);
  }

  triggerSixthSlotLockedHint(): void {
    const now = this.host.now();
    this.sixthSlotShake = { startTimeMs: now, durationMs: 300 };
    this.transientPill = {
      text: '猫垫 4/5 预警时可解锁第 6 垫',
      untilMs: now + 1650,
    };
    this.dismissDispatchBannerGracefully(now);
    this.renderFrame(now);
  }

  triggerComboPopup(comboCount: number): void {
    if (comboCount < 2) return;
    const now = this.host.now();
    this.comboPopup = {
      comboCount,
      startTimeMs: now,
      durationMs: 750,
    };
    this.renderFrame(now);
  }

  triggerDispatchBanner(
    title: string,
    badgeLabel: string,
    accentHex = '#E06D1B'
  ): void {
    const now = this.host.now();
    const durationMs = 1350;
    this.dispatchBanner = {
      title,
      badgeLabel,
      accentHex,
      startTimeMs: now,
      fadeOutStartMs: now + durationMs - 280,
      endTimeMs: now + durationMs,
    };
    this.renderFrame(now);
  }

  triggerVictoryConfetti(): void {
    this.triggerVictoryCelebration(0);
  }

  /**
   * 1.2s 通关多巴胺高潮演出：封箱合盖 → 拉胶带 → 朱砂红印章砸下 → 金色礼花炸开 → 画布内临时 +N 小鱼干计数器飞入淡出
   */
  triggerVictoryCelebration(fishTreatsEarned: number): void {
    if (!this.layout) this.recomputeLayout();
    const layout = this.layout;
    if (!layout) return;

    const now = this.host.now();
    this.victoryCelebration = {
      startTimeMs: now,
      durationMs: 1240,
      fishTreatsEarned: Math.max(0, Math.floor(fishTreatsEarned)),
    };

    const boardCx = layout.boardRect.x + layout.boardRect.w * 0.5;
    const boardCy = layout.boardRect.y + layout.boardRect.h * 0.42;
    const boxCx = layout.activeBoxRect.x + layout.activeBoxRect.w * 0.5;
    const boxCy = layout.activeBoxRect.y + layout.activeBoxRect.h * 0.36;

    this.spawnConfettiParticles(boardCx, boardCy, 24);
    this.spawnConfettiParticles(boxCx, boxCy, 14);
    this.spawnSparkParticles(boardCx, boardCy, 'orange', 14);
    this.renderFrame(now);
  }

  triggerClutchBadge(): void {
    const now = this.host.now();
    this.clutchBadge = {
      startTimeMs: now,
      durationMs: 1500,
    };
    this.dispatchBanner = null;
    this.renderFrame(now);
  }

  getLayout(): StageLayoutMetrics | null {
    return this.layout;
  }

  startLoop(): void {
    if (this.rafId) return;
    if (!this.unsubscribeVisibility) {
      this.unsubscribeVisibility = this.host.onVisibilityChange(
        this.handleVisibilityChange
      );
    }
    this.lastFrameTimeMs = 0;
    this.renderFrame(this.host.now());
    const tick = (): void => {
      this.rafId = this.host.requestAnimationFrame(tick);
      if (this.host.isHidden()) {
        return;
      }
      this.renderFrame(this.host.now());
    };
    this.rafId = this.host.requestAnimationFrame(tick);
  }

  stopLoop(): void {
    if (this.rafId) {
      this.host.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.unsubscribeVisibility) {
      this.unsubscribeVisibility();
      this.unsubscribeVisibility = null;
    }
  }

  resize(): void {
    this.recomputeLayout();
    this.renderFrame(this.host.now(), true);
  }

  private resetTransientFx(): void {
    this.sealingAnims.length = 0;
    this.conveyorSlideAnim = null;
    this.boxSquashAnim = null;
    this.boardShakeAnim = null;
    this.comboPopup = null;
    this.clutchBadge = null;
    this.dispatchBanner = null;
    this.transientPill = null;
    this.victoryCelebration = null;
    this.bufferShakeAnims.clear();
    this.flyingAnims.length = 0;
    this.divingAnims.length = 0;
    this.comicFxAnims.length = 0;
    this.bumpAnims.clear();
    this.sleepShakeAnims.clear();
    this.tunnelTapAnims.clear();
    this.sixthSlotShake = null;
    this.clearParticles();
  }

  private dismissDispatchBannerGracefully(nowMs: number): void {
    if (!this.dispatchBanner) return;
    this.dispatchBanner.fadeOutStartMs = Math.min(
      this.dispatchBanner.fadeOutStartMs,
      nowMs
    );
    this.dispatchBanner.endTimeMs = Math.min(
      this.dispatchBanner.endTimeMs,
      nowMs + 140
    );
  }

  private clearParticles(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i]!.active = false;
    }
  }

  private acquireParticle(): Particle {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const idx = (this.particleCursor + i) % MAX_PARTICLES;
      const p = this.particles[idx]!;
      if (!p.active) {
        this.particleCursor = (idx + 1) % MAX_PARTICLES;
        return p;
      }
    }
    const recycled = this.particles[this.particleCursor]!;
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    return recycled;
  }

  private spawnPuffParticles(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.acquireParticle();
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.7;
      const speed = 28 + Math.random() * 44;
      p.active = true;
      p.kind = 'puff';
      p.x = x + (Math.random() - 0.5) * 10;
      p.y = y + (Math.random() - 0.5) * 10;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.size = 5 + Math.random() * 4;
      p.color = i % 2 === 0 ? '#FFF9EE' : '#F3E7D3';
      p.life = 0;
      p.maxLife = 0.18;
      p.rot = 0;
      p.vrot = 0;
    }
  }

  private spawnSparkParticles(
    x: number,
    y: number,
    breed: CatBreedId,
    count: number
  ): void {
    const vestHex = BREED_META[breed].vestHex;
    for (let i = 0; i < count; i++) {
      const p = this.acquireParticle();
      const angle =
        -Math.PI * 0.92 + (Math.PI * 0.84 * i) / Math.max(1, count - 1) + (Math.random() - 0.5) * 0.35;
      const speed = 62 + Math.random() * 98;
      p.active = true;
      p.kind = 'spark';
      p.x = x + (Math.random() - 0.5) * 24;
      p.y = y + (Math.random() - 0.5) * 8;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 22;
      p.size = 3.8 + Math.random() * 3.0;
      p.color = i % 3 === 0 ? vestHex : i % 3 === 1 ? '#FFD166' : '#FFF4C2';
      p.life = 0;
      p.maxLife = 0.34;
      p.rot = Math.random() * Math.PI;
      p.vrot = (Math.random() - 0.5) * 10;
    }
  }

  private spawnConfettiParticles(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.acquireParticle();
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.45;
      const speed = 115 + Math.random() * 170;
      p.active = true;
      p.kind = 'confetti';
      p.x = x + (Math.random() - 0.5) * 34;
      p.y = y + (Math.random() - 0.5) * 18;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 65;
      p.size = 3.6 + Math.random() * 2.6;
      p.color = CONFETTI_COLORS[i % CONFETTI_COLORS.length]!;
      p.life = 0;
      p.maxLife = 0.85 + Math.random() * 0.2;
      p.rot = Math.random() * Math.PI * 2;
      p.vrot = (Math.random() - 0.5) * 13;
    }
  }

  private recomputeLayout(): void {
    const logical = this.host.getLogicalSize();
    const cssWidth = Math.max(300, Math.floor(logical.width || 375));
    const cssHeight = Math.max(320, Math.floor(logical.height || 580));
    const dpr = Math.min(this.host.getDevicePixelRatio() || 1, 2);

    const targetPhysW = Math.round(cssWidth * dpr);
    const targetPhysH = Math.round(cssHeight * dpr);
    if (this.canvas.width !== targetPhysW || this.canvas.height !== targetPhysH) {
      this.canvas.width = targetPhysW;
      this.canvas.height = targetPhysH;
    }

    const cols = this.state?.cols ?? 6;
    const rows = this.state?.rows ?? 7;

    const padX = Math.max(8, Math.round(cssWidth * 0.028));
    const minTopPad = 4;
    const bottomPad = 6;
    const conveyorH = Math.min(82, Math.max(66, Math.round(cssHeight * 0.132)));
    const slotsGapTop = 6;
    const slotsH = Math.min(60, Math.max(48, Math.round(cssHeight * 0.094)));
    const minSlotsToBoardGap = 16;

    const minBoardTop =
      minTopPad + conveyorH + slotsGapTop + slotsH + minSlotsToBoardGap;
    const availBoardH = Math.max(200, cssHeight - minBoardTop - bottomPad);
    const availBoardW = cssWidth - padX * 2;
    const boardInnerMargin = cssWidth < 340 ? 9 : 11;

    const cellSize = Math.floor(
      Math.min(
        (availBoardW - boardInnerMargin * 2) / cols,
        (availBoardH - boardInnerMargin * 2) / rows
      )
    );

    const gridPixelW = cellSize * cols;
    const gridPixelH = cellSize * rows;
    const boardW = gridPixelW + boardInnerMargin * 2;
    const boardH = gridPixelH + boardInnerMargin * 2;

    // 将「传送带 + 猫垫 + 棋盘」视为一个紧凑视觉整体，严控中段间距（16~30px），
    // 绝不把大屏/平板多余纵高倾倒在猫垫与棋盘之间造成视觉断层
    const extraH = Math.max(0, availBoardH - boardH);
    const slotsToBoardGap = Math.min(
      30,
      minSlotsToBoardGap + Math.round(extraH * 0.06)
    );
    const remainingAfterGap = Math.max(0, extraH - (slotsToBoardGap - minSlotsToBoardGap));
    const topPad = minTopPad + Math.min(40, Math.round(remainingAfterGap * 0.24));

    const conveyorRect = {
      x: padX,
      y: topPad,
      w: cssWidth - padX * 2,
      h: conveyorH,
    };

    const activeBoxW = Math.min(138, Math.round(conveyorRect.w * 0.39));
    const activeBoxRect = {
      x: conveyorRect.x + 10,
      y: conveyorRect.y + 8,
      w: activeBoxW,
      h: conveyorRect.h - 14,
    };

    // 零额外纵高 2 格临时缓冲槽：安置在传送带最右侧（每格热区 >= 44px，平时隐匿不抢视觉焦点）
    const bufSingleW = cssWidth >= 360 ? 50 : 44;
    const bufGap = 5;
    const bufH = Math.max(44, conveyorRect.h - 14);
    const bufTotalW = bufSingleW * 2 + bufGap;
    const bufStartX = conveyorRect.x + conveyorRect.w - bufTotalW - 8;
    const bufY = conveyorRect.y + Math.round((conveyorRect.h - bufH) * 0.5);
    const bufferRects = [
      { x: bufStartX, y: bufY, w: bufSingleW, h: bufH },
      { x: bufStartX + bufSingleW + bufGap, y: bufY, w: bufSingleW, h: bufH },
    ];

    const slotsRect = {
      x: padX,
      y: conveyorRect.y + conveyorRect.h + slotsGapTop,
      w: cssWidth - padX * 2,
      h: slotsH,
    };

    const slotBoxes: Array<{ x: number; y: number; w: number; h: number }> = [];
    const totalSlotCols = 6;
    const slotGap = 5;
    const slotInnerPad = 7;
    const singleSlotW =
      (slotsRect.w - slotInnerPad * 2 - slotGap * (totalSlotCols - 1)) / totalSlotCols;
    const singleSlotH = slotsRect.h - 12;
    for (let i = 0; i < totalSlotCols; i++) {
      slotBoxes.push({
        x: slotsRect.x + slotInnerPad + i * (singleSlotW + slotGap),
        y: slotsRect.y + 6,
        w: singleSlotW,
        h: singleSlotH,
      });
    }

    const boardX = Math.round((cssWidth - boardW) * 0.5);
    const boardY = Math.round(slotsRect.y + slotsRect.h + slotsToBoardGap);

    this.layout = {
      cssWidth,
      cssHeight,
      dpr,
      conveyorRect,
      activeBoxRect,
      bufferRects,
      slotsRect,
      slotBoxes,
      boardRect: { x: boardX, y: boardY, w: boardW, h: boardH },
      cellSize,
      gridOriginX: boardX + boardInnerMargin,
      gridOriginY: boardY + boardInnerMargin,
    };

    this.ensureStaticBgCache(this.layout, cols, rows);
  }

  private ensureStaticBgCache(
    layout: StageLayoutMetrics,
    cols: number,
    rows: number
  ): void {
    const key = `${layout.cssWidth}|${layout.cssHeight}|${layout.dpr}|${cols}|${rows}`;
    if (this.staticBgCanvas && this.staticBgCacheKey === key) return;

    const physW = Math.round(layout.cssWidth * layout.dpr);
    const physH = Math.round(layout.cssHeight * layout.dpr);

    if (!this.staticBgCanvas) {
      try {
        this.staticBgCanvas = this.host.createOffscreenCanvas(physW, physH);
      } catch {
        this.staticBgCanvas = null;
      }
    }
    if (!this.staticBgCanvas) return;

    if (this.staticBgCanvas.width !== physW || this.staticBgCanvas.height !== physH) {
      this.staticBgCanvas.width = physW;
      this.staticBgCanvas.height = physH;
    }

    const bgCtx = this.staticBgCanvas.getContext('2d');
    if (!bgCtx) {
      this.staticBgCanvas = null;
      return;
    }

    bgCtx.save();
    bgCtx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
    bgCtx.clearRect(0, 0, layout.cssWidth, layout.cssHeight);
    this.paintStaticBackground(bgCtx, layout, cols, rows);
    bgCtx.restore();
    this.staticBgCacheKey = key;
  }

  private paintStaticBackground(
    bgCtx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    cols: number,
    rows: number
  ): void {
    const { conveyorRect, slotsRect, slotBoxes, boardRect, cellSize, gridOriginX, gridOriginY } =
      layout;

    // 1. 传送带底槽：温润木质分拣台边框 + 顶缘微高光 + 凹槽阴影（不含动态滚动刻度）
    const conveyorGrad = bgCtx.createLinearGradient(
      0,
      conveyorRect.y,
      0,
      conveyorRect.y + conveyorRect.h
    );
    conveyorGrad.addColorStop(0, '#ECDBC2');
    conveyorGrad.addColorStop(1, '#DFC9A8');
    bgCtx.fillStyle = conveyorGrad;
    roundRectPath(
      bgCtx,
      conveyorRect.x,
      conveyorRect.y,
      conveyorRect.w,
      conveyorRect.h,
      15
    );
    bgCtx.fill();

    // 传送带内凹顶部轻阴影与滚轴槽带
    bgCtx.save();
    roundRectPath(
      bgCtx,
      conveyorRect.x + 1,
      conveyorRect.y + 1,
      conveyorRect.w - 2,
      conveyorRect.h - 2,
      14
    );
    bgCtx.clip();

    const grooveTopGrad = bgCtx.createLinearGradient(
      0,
      conveyorRect.y,
      0,
      conveyorRect.y + 12
    );
    grooveTopGrad.addColorStop(0, 'rgba(104, 72, 38, 0.14)');
    grooveTopGrad.addColorStop(1, 'rgba(104, 72, 38, 0)');
    bgCtx.fillStyle = grooveTopGrad;
    bgCtx.fillRect(conveyorRect.x, conveyorRect.y, conveyorRect.w, 12);

    bgCtx.fillStyle = 'rgba(116, 84, 48, 0.08)';
    bgCtx.fillRect(
      conveyorRect.x,
      conveyorRect.y + conveyorRect.h - 13,
      conveyorRect.w,
      13
    );

    // 顶缘微高光
    bgCtx.strokeStyle = 'rgba(255, 251, 242, 0.65)';
    bgCtx.lineWidth = 1;
    bgCtx.beginPath();
    bgCtx.moveTo(conveyorRect.x + 14, conveyorRect.y + 1.5);
    bgCtx.lineTo(conveyorRect.x + conveyorRect.w - 14, conveyorRect.y + 1.5);
    bgCtx.stroke();
    bgCtx.restore();

    bgCtx.strokeStyle = '#C4AA85';
    bgCtx.lineWidth = 1.6;
    roundRectPath(
      bgCtx,
      conveyorRect.x,
      conveyorRect.y,
      conveyorRect.w,
      conveyorRect.h,
      15
    );
    bgCtx.stroke();

    // 2. 非预警态猫垫底盘：柔和暖米框 + 5 个普通猫垫微内凹底色与细腻虚线毛毡压边
    bgCtx.fillStyle = '#F5ECDD';
    bgCtx.strokeStyle = '#D1BC9E';
    bgCtx.lineWidth = 1.5;
    roundRectPath(bgCtx, slotsRect.x, slotsRect.y, slotsRect.w, slotsRect.h, 13);
    bgCtx.fill();
    bgCtx.stroke();

    bgCtx.strokeStyle = 'rgba(255, 253, 248, 0.72)';
    bgCtx.lineWidth = 1;
    bgCtx.beginPath();
    bgCtx.moveTo(slotsRect.x + 12, slotsRect.y + 1.5);
    bgCtx.lineTo(slotsRect.x + slotsRect.w - 12, slotsRect.y + 1.5);
    bgCtx.stroke();

    for (let i = 0; i < 5; i++) {
      const sb = slotBoxes[i]!;
      this.drawNormalMatCard(bgCtx, sb.x, sb.y, sb.w, sb.h);
    }

    // 3. 温润微倒角棋盘托盘：柔和外投影仅在离屏烘焙一次（每帧零开销）+ 1px 顶缘内高光 + 极微弱内凹双色格子
    bgCtx.save();
    bgCtx.shadowColor = 'rgba(72, 48, 24, 0.14)';
    bgCtx.shadowBlur = 12;
    bgCtx.shadowOffsetX = 0;
    bgCtx.shadowOffsetY = 4;
    const trayGrad = bgCtx.createLinearGradient(
      0,
      boardRect.y,
      0,
      boardRect.y + boardRect.h
    );
    trayGrad.addColorStop(0, '#E4D4B8');
    trayGrad.addColorStop(1, '#D9C5A3');
    bgCtx.fillStyle = trayGrad;
    roundRectPath(bgCtx, boardRect.x, boardRect.y, boardRect.w, boardRect.h, 16);
    bgCtx.fill();
    bgCtx.restore();

    bgCtx.strokeStyle = '#B89B72';
    bgCtx.lineWidth = 2.0;
    roundRectPath(bgCtx, boardRect.x, boardRect.y, boardRect.w, boardRect.h, 16);
    bgCtx.stroke();

    // 低饱和暖木「喵急送分拣台」微木纹纹理（离屏一次性烘焙，每帧零性能损耗）
    bgCtx.save();
    roundRectPath(bgCtx, boardRect.x + 2, boardRect.y + 2, boardRect.w - 4, boardRect.h - 4, 14);
    bgCtx.clip();
    bgCtx.strokeStyle = 'rgba(128, 92, 54, 0.065)';
    bgCtx.lineWidth = 1.2;
    for (let wy = boardRect.y + 8; wy < boardRect.y + boardRect.h; wy += 16) {
      bgCtx.beginPath();
      bgCtx.moveTo(boardRect.x, wy);
      bgCtx.bezierCurveTo(
        boardRect.x + boardRect.w * 0.35,
        wy + ((wy % 32 === 0) ? 2.5 : -2.5),
        boardRect.x + boardRect.w * 0.7,
        wy + ((wy % 32 === 0) ? -2.0 : 2.0),
        boardRect.x + boardRect.w,
        wy
      );
      bgCtx.stroke();
    }
    bgCtx.restore();

    // 棋盘托盘 1px 顶缘内高光
    bgCtx.strokeStyle = 'rgba(255, 251, 242, 0.62)';
    bgCtx.lineWidth = 1;
    bgCtx.beginPath();
    bgCtx.moveTo(boardRect.x + 15, boardRect.y + 2);
    bgCtx.lineTo(boardRect.x + boardRect.w - 15, boardRect.y + 2);
    bgCtx.stroke();

    // 极微弱内凹双色格子
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const cx = gridOriginX + x * cellSize + 1.5;
        const cy = gridOriginY + y * cellSize + 1.5;
        const cw = cellSize - 3;
        const ch = cellSize - 3;

        bgCtx.fillStyle = (x + y) % 2 === 0 ? '#F7F0E2' : '#EFE5D2';
        roundRectPath(bgCtx, cx, cy, cw, ch, 7);
        bgCtx.fill();

        // 顶部微内凹暗缘
        bgCtx.strokeStyle = 'rgba(138, 108, 72, 0.09)';
        bgCtx.lineWidth = 1;
        bgCtx.beginPath();
        bgCtx.moveTo(cx + 6, cy + 0.75);
        bgCtx.lineTo(cx + cw - 6, cy + 0.75);
        bgCtx.stroke();

        // 底部微高光边
        bgCtx.strokeStyle = 'rgba(255, 252, 245, 0.45)';
        bgCtx.beginPath();
        bgCtx.moveTo(cx + 6, cy + ch - 0.75);
        bgCtx.lineTo(cx + cw - 6, cy + ch - 0.75);
        bgCtx.stroke();
      }
    }
  }

  private drawNormalMatCard(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    ctx.fillStyle = '#FCF9F2';
    ctx.strokeStyle = '#C9B292';
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();

    // 极微内凹顶缘
    ctx.strokeStyle = 'rgba(148, 118, 82, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 1.5);
    ctx.lineTo(x + w - 8, y + 1.5);
    ctx.stroke();

    // 极简毛毡细腻虚线压边
    ctx.save();
    ctx.strokeStyle = 'rgba(176, 148, 110, 0.44)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    roundRectPath(ctx, x + 4, y + 4, w - 8, h - 8, 7);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  private cellToCenterPx(cell: GridCell): { x: number; y: number } {
    if (!this.layout) return { x: 0, y: 0 };
    return {
      x: this.layout.gridOriginX + (cell.x + 0.5) * this.layout.cellSize,
      y: this.layout.gridOriginY + (cell.y + 0.5) * this.layout.cellSize,
    };
  }

  ingestEvents(events: readonly GameEvent[], prevState: GameState): void {
    if (!this.layout) this.recomputeLayout();
    const layout = this.layout;
    if (!layout) return;
    const now = this.host.now();

    const sealedBoxIds = new Set<string>();
    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      if (ev.type === 'box_sealed') {
        sealedBoxIds.add(ev.boxId);
      }
    }
    const hasBoxSealed = sealedBoxIds.size > 0;
    const displaySlots = prevState.slots.map((s) => ({ ...s }));
    let sealedIdx = 0;

    for (const ev of events) {
      switch (ev.type) {
        case 'cat_sleeping_tapped': {
          this.sleepShakeAnims.set(ev.catId, {
            startTimeMs: now,
            durationMs: 340,
          });
          this.transientPill = {
            text: '撞臀或移走邻猫即可唤醒',
            untilMs: now + 1650,
          };
          this.dismissDispatchBannerGracefully(now);
          break;
        }
        case 'cat_blocked_bump': {
          this.bumpAnims.set(ev.catId, {
            catId: ev.catId,
            direction: ev.direction,
            startTimeMs: now,
            durationMs: 420,
          });
          const { dx, dy } = getDirectionDelta(ev.direction);
          this.boardShakeAnim = {
            dx: -dx,
            dy: -dy,
            amplitudePx: 3.5,
            startTimeMs: now,
            durationMs: 140,
          };
          const bumpedCat = prevState.cats.find((c) => c.id === ev.catId);
          if (bumpedCat) {
            const p = this.cellToCenterPx(bumpedCat.head);
            this.comicFxAnims.push({
              kind: 'anger_vein',
              x: p.x,
              y: p.y - 12,
              startTimeMs: now,
              durationMs: 520,
            });
          }
          break;
        }
        case 'cat_taped_tapped': {
          this.sleepShakeAnims.set(ev.catId, {
            startTimeMs: now,
            durationMs: 360,
          });
          this.transientPill = {
            text: '先封满 1 箱撕开封条',
            untilMs: now + 1500,
          };
          this.dismissDispatchBannerGracefully(now);
          break;
        }
        case 'slots_full_need_match': {
          this.sleepShakeAnims.set(ev.catId, {
            startTimeMs: now,
            durationMs: 380,
          });
          this.transientPill = {
            text: '猫垫已满！点绿框同色猫直飞进箱',
            untilMs: now + 1700,
          };
          this.dismissDispatchBannerGracefully(now);
          break;
        }
        case 'cat_tape_peeled': {
          for (const catId of ev.catIds) {
            const target = this.state?.cats.find((c) => c.id === catId);
            if (target) {
              const p = this.cellToCenterPx(target.head);
              this.spawnSparkParticles(p.x, p.y, 'orange', 7);
              this.comicFxAnims.push({
                kind: 'wake_spark',
                x: p.x,
                y: p.y - 12,
                startTimeMs: now,
                durationMs: 560,
              });
            }
          }
          this.transientPill = {
            text: '封箱成功 · 封印胶带全部撕开！',
            untilMs: now + 1550,
          };
          this.dismissDispatchBannerGracefully(now);
          break;
        }
        case 'cat_woke_up': {
          const target =
            this.state?.cats.find((c) => c.id === ev.catId) ??
            prevState.cats.find((c) => c.id === ev.catId);
          if (target) {
            const p = this.cellToCenterPx(target.head);
            this.comicFxAnims.push({
              kind: 'wake_spark',
              x: p.x,
              y: p.y - 14,
              startTimeMs: now,
              durationMs: 560,
            });
          }
          break;
        }
        case 'paper_bag_revealed': {
          const target = this.state?.cats.find((c) => c.id === ev.catId);
          if (target) {
            const p = this.cellToCenterPx(target.head);
            this.comicFxAnims.push({
              kind: 'peek_star',
              x: p.x,
              y: p.y - 12,
              startTimeMs: now,
              durationMs: 620,
            });
          }
          break;
        }
        case 'cat_slid_out': {
          const first = ev.fromCells[0]!;
          const last = ev.fromCells[ev.fromCells.length - 1]!;
          const pHead = this.cellToCenterPx(first);
          const pTail = this.cellToCenterPx(last);
          const fromX = (pHead.x + pTail.x) * 0.5;
          const fromY = (pHead.y + pTail.y) * 0.5;

          this.spawnPuffParticles(fromX, fromY, 5);

          let toX = layout.activeBoxRect.x + layout.activeBoxRect.w * 0.5;
          let toY = layout.activeBoxRect.y + layout.activeBoxRect.h * 0.36;
          if (ev.destination === 'slot' && ev.slotIndex !== undefined) {
            const sb = layout.slotBoxes[ev.slotIndex] ?? layout.slotBoxes[0]!;
            toX = sb.x + sb.w * 0.5;
            toY = sb.y + sb.h * 0.5;
            displaySlots.push({
              id: ev.catId,
              color: ev.color,
              length: ev.length,
            });
          }

          this.flyingAnims.push({
            catId: ev.catId,
            breed: ev.color,
            length: ev.length,
            direction: ev.direction,
            fromX,
            fromY,
            toX,
            toY,
            startTimeMs: now,
            durationMs: 310,
          });
          break;
        }
        case 'cat_entered_box': {
          const boxMouthX = layout.activeBoxRect.x + layout.activeBoxRect.w * 0.5;
          const boxMouthY = layout.activeBoxRect.y + layout.activeBoxRect.h * 0.34;
          const slotStaggerMs = Math.max(0, sealedIdx - 1) * 95;

          if (ev.fromSlotIndex !== undefined) {
            const removed = displaySlots.splice(ev.fromSlotIndex, 1)[0];
            const sb = layout.slotBoxes[ev.fromSlotIndex] ?? layout.slotBoxes[0]!;
            this.flyingAnims.push({
              catId: ev.catId,
              breed: ev.color,
              length: removed?.length ?? 2,
              direction: 'up',
              fromX: sb.x + sb.w * 0.5,
              fromY: sb.y + sb.h * 0.5,
              toX: boxMouthX,
              toY: boxMouthY,
              startTimeMs: now + slotStaggerMs,
              durationMs: 150,
              skipWiggle: true,
            });
          }

          const isClosingSealedBox = sealedBoxIds.has(ev.boxId);
          this.divingAnims.push({
            breed: ev.color,
            x: boxMouthX,
            y: boxMouthY,
            startTimeMs: isClosingSealedBox
              ? now + 70 + sealedIdx * 95
              : now + (ev.fromSlotIndex !== undefined ? 120 + slotStaggerMs : 220),
            durationMs: isClosingSealedBox ? 190 : 320,
          });

          if (!hasBoxSealed) {
            this.boxSquashAnim = {
              startTimeMs: now,
              durationMs: 190,
            };
            this.spawnSparkParticles(boxMouthX, boxMouthY, ev.color, 8);
          }
          break;
        }
        case 'box_sealed': {
          const sealStartMs = now + sealedIdx * 95;
          sealedIdx += 1;

          if (this.sealingAnims.length >= MAX_SEALING_ANIMS) {
            this.sealingAnims.shift();
          }
          this.sealingAnims.push({
            color: ev.color,
            capacity: ev.capacity,
            startTimeMs: sealStartMs,
            durationMs: 280,
          });
          this.conveyorSlideAnim = {
            startTimeMs: sealStartMs,
            durationMs: 240,
            lastProgress: 0,
          };
          this.boardShakeAnim = {
            dx: 0,
            dy: 1,
            amplitudePx: 2.2,
            startTimeMs: sealStartMs,
            durationMs: 110,
          };
          this.spawnSparkParticles(
            layout.activeBoxRect.x + layout.activeBoxRect.w * 0.5,
            layout.activeBoxRect.y + layout.activeBoxRect.h * 0.32,
            ev.color,
            12
          );
          break;
        }
        case 'tray_evacuated': {
          ev.movedCats.forEach((cat, idx) => {
            const br = layout.bufferRects[idx];
            const sb = layout.slotBoxes[Math.min(idx, layout.slotBoxes.length - 1)]!;
            if (!br) return;
            this.flyingAnims.push({
              catId: cat.id,
              breed: cat.color,
              length: cat.length,
              direction: 'up',
              fromX: sb.x + sb.w * 0.5,
              fromY: sb.y + sb.h * 0.5,
              toX: br.x + br.w * 0.5,
              toY: br.y + br.h * 0.5,
              startTimeMs: now + idx * 60,
              durationMs: 220,
              skipWiggle: true,
            });
          });
          this.transientPill = {
            text: '已移至右上缓冲格 · 同色箱到时点它入箱',
            untilMs: now + 2000,
          };
          this.dismissDispatchBannerGracefully(now);
          break;
        }
        case 'buffer_cat_entered_box': {
          const br = layout.bufferRects[ev.bufferIndex] ?? layout.bufferRects[0];
          if (br) {
            this.flyingAnims.push({
              catId: ev.catId,
              breed: ev.color,
              length: 2,
              direction: 'left',
              fromX: br.x + br.w * 0.5,
              fromY: br.y + br.h * 0.5,
              toX: layout.activeBoxRect.x + layout.activeBoxRect.w * 0.5,
              toY: layout.activeBoxRect.y + layout.activeBoxRect.h * 0.34,
              startTimeMs: now,
              durationMs: 170,
              skipWiggle: true,
            });
          }
          break;
        }
        case 'buffer_cat_rejected': {
          this.bufferShakeAnims.set(ev.bufferIndex, {
            startTimeMs: now,
            durationMs: 320,
          });
          this.transientPill = {
            text: '仅与当前纸箱同色时可点入箱',
            untilMs: now + 1500,
          };
          this.dismissDispatchBannerGracefully(now);
          break;
        }
        case 'move_undone': {
          this.transientPill = {
            text: '已撤回上一步',
            untilMs: now + 1200,
          };
          this.dismissDispatchBannerGracefully(now);
          break;
        }
      }
    }
  }

  hitTestGridCell(clientX: number, clientY: number): GridCell | null {
    if (!this.layout || !this.state) return null;
    const { x, y } = this.host.clientToCanvasLogical(clientX, clientY);

    const gx = Math.floor((x - this.layout.gridOriginX) / this.layout.cellSize);
    const gy = Math.floor((y - this.layout.gridOriginY) / this.layout.cellSize);

    if (gx >= 0 && gx < this.state.cols && gy >= 0 && gy < this.state.rows) {
      return { x: gx, y: gy };
    }
    return null;
  }

  /**
   * 检测是否点击了第 6 格锁定猫垫区域（无论是否处于 4/5 预警态）
   */
  hitTestSixthSlotBounds(clientX: number, clientY: number): boolean {
    if (!this.layout || !this.state || this.state.maxSlots >= 6) return false;
    const { x, y } = this.host.clientToCanvasLogical(clientX, clientY);
    const sixth = this.layout.slotBoxes[5];
    if (!sixth) return false;
    const pad = 6;
    return (
      x >= sixth.x - pad &&
      x <= sixth.x + sixth.w + pad &&
      y >= sixth.y - pad &&
      y <= sixth.y + sixth.h + pad
    );
  }

  hitTestSixthSlotUnlock(clientX: number, clientY: number): boolean {
    if (!this.state || !canPreUnlockSixthSlot(this.state)) return false;
    return this.hitTestSixthSlotBounds(clientX, clientY);
  }

  /**
   * 检测是否点击了传送带右侧 2 格临时缓冲槽中的某只猫咪
   */
  hitTestBufferSlot(clientX: number, clientY: number): number | null {
    if (!this.layout || !this.state) return null;
    const buf = this.state.bufferSlots ?? [];
    if (buf.length === 0) return null;
    const { x, y } = this.host.clientToCanvasLogical(clientX, clientY);
    const pad = 4;
    for (let i = 0; i < buf.length && i < this.layout.bufferRects.length; i++) {
      const r = this.layout.bufferRects[i]!;
      if (
        x >= r.x - pad &&
        x <= r.x + r.w + pad &&
        y >= r.y - pad &&
        y <= r.y + r.h + pad
      ) {
        return i;
      }
    }
    return null;
  }

  renderFrame(nowMs: number, force = false): void {
    if (!force && this.host.isHidden()) return;
    if (!this.layout) this.recomputeLayout();
    const layout = this.layout;
    const state = this.state;
    if (!layout || !state) return;

    const rawDtSec =
      this.lastFrameTimeMs > 0 ? (nowMs - this.lastFrameTimeMs) / 1000 : 1 / 60;
    this.lastFrameTimeMs = nowMs;
    const dtSec = Math.min(0.05, Math.max(0, rawDtSec));

    this.ensureStaticBgCache(layout, state.cols, state.rows);
    this.stepParticles(dtSec);

    const ctx = this.ctx;
    const timeSec = nowMs / 1000;
    const shake = this.computeBoardShake(nowMs);
    const hasShake = Math.abs(shake.x) > 0.05 || Math.abs(shake.y) > 0.05;

    ctx.save();
    ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
    ctx.clearRect(0, 0, layout.cssWidth, layout.cssHeight);

    // 首步仅 1 次 drawImage 绘制离屏烘焙静态底盘；若宿主离屏不可用则优雅降级主屏直绘
    if (this.staticBgCanvas) {
      const bgSource = this.staticBgCanvas as unknown as CanvasImageSource;
      if (!hasShake) {
        ctx.drawImage(bgSource, 0, 0, layout.cssWidth, layout.cssHeight);
      } else {
        const splitY = Math.max(
          layout.slotsRect.y + layout.slotsRect.h + 2,
          layout.boardRect.y - 12
        );
        const srcSplitY = Math.round(splitY * layout.dpr);
        const srcW = this.staticBgCanvas.width;
        const srcH = this.staticBgCanvas.height;
        if (srcSplitY > 0 && srcSplitY < srcH) {
          ctx.drawImage(
            bgSource,
            0,
            0,
            srcW,
            srcSplitY,
            0,
            0,
            layout.cssWidth,
            srcSplitY / layout.dpr
          );
        }
      }
    } else {
      this.paintStaticBackground(ctx, layout, state.cols, state.rows);
    }

    this.drawConveyorSection(ctx, state, layout, nowMs, timeSec);
    this.drawCatMatsSection(ctx, state, layout, nowMs, timeSec);
    this.drawBoardSection(ctx, state, layout, nowMs, timeSec, shake, hasShake);
    this.drawMidGapBanner(ctx, layout, nowMs);
    this.drawTutorialGuideOverlay(ctx, state, layout, timeSec);
    this.drawFlyingCats(ctx, layout, nowMs, timeSec);
    this.drawDivingButts(ctx, nowMs);
    this.drawParticles(ctx);
    this.drawComicFxLayer(ctx, nowMs);
    this.drawVictoryCelebrationOverlay(ctx, layout, nowMs);

    ctx.restore();
  }

  private computeBoardShake(nowMs: number): { x: number; y: number } {
    if (!this.boardShakeAnim) return { x: 0, y: 0 };
    const elapsed = nowMs - this.boardShakeAnim.startTimeMs;
    if (elapsed >= this.boardShakeAnim.durationMs) {
      this.boardShakeAnim = null;
      return { x: 0, y: 0 };
    }
    if (elapsed < 0) return { x: 0, y: 0 };
    const t = elapsed / this.boardShakeAnim.durationMs;
    const wave = Math.sin(t * Math.PI * 2.5) * Math.pow(1 - t, 1.35);
    return {
      x: this.boardShakeAnim.dx * this.boardShakeAnim.amplitudePx * wave,
      y: this.boardShakeAnim.dy * this.boardShakeAnim.amplitudePx * wave,
    };
  }

  private computeBoxSquash(nowMs: number): { squashX: number; squashY: number } {
    if (!this.boxSquashAnim) return { squashX: 1, squashY: 1 };
    const elapsed = nowMs - this.boxSquashAnim.startTimeMs;
    if (elapsed >= this.boxSquashAnim.durationMs) {
      this.boxSquashAnim = null;
      return { squashX: 1, squashY: 1 };
    }
    if (elapsed < 0) return { squashX: 1, squashY: 1 };
    const t = elapsed / this.boxSquashAnim.durationMs;
    // 阻尼果冻回弹：约 scaleX 1.07 -> 1.0, scaleY 0.91 -> 1.0
    const spring = (Math.sin(t * Math.PI * 2.25) * Math.exp(-t * 3.1)) / 0.56;
    return {
      squashX: 1 + spring * 0.072,
      squashY: 1 - spring * 0.09,
    };
  }

  private drawConveyorSection(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    layout: StageLayoutMetrics,
    nowMs: number,
    timeSec: number
  ): void {
    const { conveyorRect, activeBoxRect } = layout;

    // 补位平滑滑动进度（仅补位瞬间驱动滚轴刻度向左滚动）
    let slideRemain = 0;
    if (this.conveyorSlideAnim) {
      const elapsed = nowMs - this.conveyorSlideAnim.startTimeMs;
      if (elapsed >= this.conveyorSlideAnim.durationMs) {
        const finalDelta = 1 - this.conveyorSlideAnim.lastProgress;
        this.conveyorRollerPhasePx =
          (this.conveyorRollerPhasePx + finalDelta * 54 + ROLLER_TICK_STEP_PX * 10) %
          ROLLER_TICK_STEP_PX;
        this.conveyorSlideAnim = null;
        slideRemain = 0;
      } else if (elapsed >= 0) {
        const rawT = elapsed / this.conveyorSlideAnim.durationMs;
        const eased = easeOutBack(rawT);
        const delta = eased - this.conveyorSlideAnim.lastProgress;
        this.conveyorSlideAnim.lastProgress = eased;
        this.conveyorRollerPhasePx =
          (this.conveyorRollerPhasePx + delta * 54 + ROLLER_TICK_STEP_PX * 10) %
          ROLLER_TICK_STEP_PX;
        slideRemain = 1 - eased;
      }
    }

    const hasBufferCats = (state.bufferSlots?.length ?? 0) > 0;
    const previewStartX = activeBoxRect.x + activeBoxRect.w + 10;
    const previewRightEdge = hasBufferCats
      ? (layout.bufferRects[0]?.x ?? conveyorRect.x + conveyorRect.w) - 8
      : conveyorRect.x + conveyorRect.w - 8;
    const availPreviewW = Math.max(44, previewRightEdge - previewStartX);
    const upcoming = state.boxes.slice(state.activeBoxIndex + 1);
    const remBoxes = Math.max(0, state.boxes.length - state.activeBoxIndex);
    const maxPreview = hasBufferCats
      ? 1
      : availPreviewW >= 220
        ? 3
        : availPreviewW >= 146
          ? 2
          : 1;
    const previewW = Math.min(
      hasBufferCats ? 74 : 104,
      Math.floor((availPreviewW - 8 * (maxPreview - 1)) / maxPreview)
    );
    const previewH = Math.max(44, activeBoxRect.h - 14);

    ctx.save();
    ctx.beginPath();
    ctx.rect(
      conveyorRect.x + 2,
      conveyorRect.y - 4,
      conveyorRect.w - 4,
      conveyorRect.h + 3
    );
    ctx.clip();

    // 底部滚轴刻度（静止轻绘，仅补位期间随 conveyorRollerPhasePx 向左滚动）
    ctx.strokeStyle = 'rgba(130, 98, 62, 0.16)';
    ctx.lineWidth = 2;
    const firstTickX = conveyorRect.x + 12 - this.conveyorRollerPhasePx;
    const maxTickX = conveyorRect.x + conveyorRect.w - 8;
    for (let rx = firstTickX; rx < maxTickX; rx += ROLLER_TICK_STEP_PX) {
      ctx.beginPath();
      ctx.moveTo(rx, conveyorRect.y + conveyorRect.h - 10);
      ctx.lineTo(rx + 8, conveyorRect.y + conveyorRect.h - 4);
      ctx.stroke();
    }

    // 新 activeBox 0ms 立即渲染，永不隐藏！补位时从右向左平滑滑入
    const activeBox = state.boxes[state.activeBoxIndex];
    if (activeBox) {
      const { squashX, squashY } = this.computeBoxSquash(nowMs);
      const activeSlideOffset = (previewStartX - activeBoxRect.x) * slideRemain;
      drawCatContainerBox(ctx, {
        x: activeBoxRect.x + activeSlideOffset,
        y: activeBoxRect.y,
        w: activeBoxRect.w,
        h: activeBoxRect.h,
        color: activeBox.color,
        capacity: activeBox.capacity,
        filled: activeBox.filled,
        isActive: true,
        sealProgress01: 0,
        skin: this.containerSkin,
        timeSec,
        phaseOffset: 0,
        squashX,
        squashY,
      });
    }

    // 预览箱随补位同步从右向左平滑滑动（盲盒传送带模式下仅亮出下一箱，第 3 箱起显示牛皮纸 ? 盲盒）
    const previewSlideOffset = (previewW + 8) * slideRemain;
    const visiblePreviewCount = slideRemain > 0.01 ? maxPreview + 1 : maxPreview;
    upcoming.slice(0, visiblePreviewCount).forEach((box, idx) => {
      const bx = previewStartX + idx * (previewW + 8) + previewSlideOffset;
      const by = conveyorRect.y + 24;
      ctx.save();
      ctx.globalAlpha = idx === 0 ? 0.95 : idx === 1 ? 0.76 : 0.48;
      if (state.blindConveyor && idx >= 1) {
        drawMysteryBlindBox(ctx, bx, by, previewW, previewH);
      } else {
        drawCatContainerBox(ctx, {
          x: bx,
          y: by,
          w: previewW,
          h: previewH,
          color: box.color,
          capacity: box.capacity,
          filled: 0,
          isActive: false,
          sealProgress01: 0,
          skin: this.containerSkin,
          timeSec,
          phaseOffset: (idx + 1) * 2.15,
        });
      }
      ctx.restore();
    });

    // 封箱滑出队列（最多 4 个），旧箱封胶带盖章并向左滑出（280ms）
    let writeIdx = 0;
    for (let i = 0; i < this.sealingAnims.length; i++) {
      const anim = this.sealingAnims[i]!;
      const elapsed = nowMs - anim.startTimeMs;
      if (elapsed >= anim.durationMs) continue;
      this.sealingAnims[writeIdx++] = anim;
      if (elapsed < 0) continue;

      const p = elapsed / anim.durationMs;
      const slideOutX = -(activeBoxRect.w + 24) * (1 - Math.pow(1 - p, 3.0));
      const alpha = p < 0.55 ? 1 : Math.max(0, 1 - (p - 0.55) / 0.45);
      ctx.save();
      ctx.translate(slideOutX, 0);
      ctx.globalAlpha = alpha;
      drawCatContainerBox(ctx, {
        x: activeBoxRect.x,
        y: activeBoxRect.y,
        w: activeBoxRect.w,
        h: activeBoxRect.h,
        color: anim.color,
        capacity: anim.capacity,
        filled: anim.capacity,
        isActive: true,
        sealProgress01: Math.min(1, 0.25 + p * 1.4),
        skin: this.containerSkin,
        timeSec,
        phaseOffset: 0,
      });
      ctx.restore();
    }
    this.sealingAnims.length = writeIdx;

    ctx.restore();

    // 剩余箱数角标（缓冲槽激活时左移避让，永不重叠）
    const badgeX = hasBufferCats
      ? Math.max(previewStartX, (layout.bufferRects[0]?.x ?? conveyorRect.x + conveyorRect.w) - 46)
      : conveyorRect.x + conveyorRect.w - 46;
    const badgeY = conveyorRect.y + 5;
    ctx.fillStyle = 'rgba(92, 63, 35, 0.14)';
    roundRectPath(ctx, badgeX, badgeY, 38, 16, 8);
    ctx.fill();

    ctx.fillStyle = '#B8834B';
    ctx.strokeStyle = '#5C3F23';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, badgeX + 6, badgeY + 4, 9, 8, 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#5C3F23';
    ctx.font = '800 10px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`×${remBoxes}`, badgeX + 18, badgeY + 8.5);

    // 零额外纵高 2 格临时缓冲槽：平时隐匿不抢视觉焦点，仅 bufferSlots 非空时亮起承接缓冲猫
    if (hasBufferCats) {
      this.drawActiveBufferSlots(ctx, state, layout, nowMs, timeSec);
    }

    // 主箱右上角暖金连击徽章（绝不遮挡棋盘）
    this.drawComboPopup(ctx, layout, nowMs);
  }

  private drawActiveBufferSlots(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    layout: StageLayoutMetrics,
    nowMs: number,
    timeSec: number
  ): void {
    const buf = state.bufferSlots ?? [];
    if (buf.length === 0 || layout.bufferRects.length < 2) return;
    const activeColor = state.boxes[state.activeBoxIndex]?.color;

    const r0 = layout.bufferRects[0]!;
    const r1 = layout.bufferRects[1]!;
    const trayX = r0.x - 4;
    const trayY = r0.y - 3;
    const trayW = r1.x + r1.w - r0.x + 8;
    const trayH = r0.h + 6;

    ctx.save();
    ctx.fillStyle = 'rgba(255, 248, 234, 0.92)';
    ctx.strokeStyle = '#D98C3E';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, trayX, trayY, trayW, trayH, 10);
    ctx.fill();
    ctx.stroke();

    for (let i = 0; i < 2; i++) {
      const r = layout.bufferRects[i]!;
      const cat = buf[i];
      const matchesActive = Boolean(cat && activeColor && cat.color === activeColor);

      let shakeX = 0;
      const shakeAnim = this.bufferShakeAnims.get(i);
      if (shakeAnim) {
        const el = nowMs - shakeAnim.startTimeMs;
        if (el >= shakeAnim.durationMs) {
          this.bufferShakeAnims.delete(i);
        } else if (el >= 0) {
          const t = el / shakeAnim.durationMs;
          shakeX = Math.sin(t * Math.PI * 5) * (1 - t) * 4;
        }
      }

      ctx.save();
      ctx.translate(shakeX, 0);
      ctx.fillStyle = matchesActive ? '#F0FAF2' : '#FBF4E6';
      ctx.strokeStyle = matchesActive
        ? `rgba(43, 158, 90, ${(0.72 + 0.28 * Math.sin(timeSec * 7)).toFixed(2)})`
        : '#D1B894';
      ctx.lineWidth = matchesActive ? 2.2 : 1.3;
      roundRectPath(ctx, r.x, r.y, r.w, r.h, 8);
      ctx.fill();
      ctx.stroke();

      if (cat) {
        const miniScale = (Math.min(r.w, r.h) / 52) * 0.86;
        ctx.save();
        ctx.translate(r.x + r.w * 0.5 + 1.5, r.y + r.h * 0.54);
        ctx.scale(miniScale, miniScale);
        drawOrientedTrueCat(ctx, {
          breed: cat.color,
          bodyLengthPx: 38,
          bodyWidthPx: 32,
          timeSec,
          phaseSeed: hashSeed(cat.id) % 100,
          sleeping: false,
          paperBag: false,
          airplaneEarsAmount: 0,
          stretchScaleX: 1,
          buttWiggleOffsetPx: 0,
          pawTucked: true,
          puffedUp: false,
          rotationAngleRad: 0,
          isClearPlayable: matchesActive,
        });
        ctx.restore();

        if (matchesActive) {
          ctx.fillStyle = '#2B9E5A';
          ctx.beginPath();
          ctx.arc(r.x + r.w - 6, r.y + 6, 3.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private drawComboPopup(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    nowMs: number
  ): void {
    if (!this.comboPopup) return;
    const elapsed = nowMs - this.comboPopup.startTimeMs;
    if (elapsed >= this.comboPopup.durationMs) {
      this.comboPopup = null;
      return;
    }
    if (elapsed < 0) return;

    const p = elapsed / this.comboPopup.durationMs;
    const popScale =
      p < 0.28
        ? 0.56 + 0.44 * easeOutBack(p / 0.28)
        : 1.0;
    const alpha = p > 0.68 ? Math.max(0, 1 - (p - 0.68) / 0.32) : 1;
    const floatY = -10 * easeOutCubic(p);

    const { activeBoxRect, conveyorRect } = layout;
    const cx = activeBoxRect.x + activeBoxRect.w - 4;
    const cy = Math.max(conveyorRect.y + 11, activeBoxRect.y + 8 + floatY);
    const label = `×${this.comboPopup.comboCount}`;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.scale(popScale, popScale);

    ctx.font = '900 12px "PingFang SC", system-ui, sans-serif';
    const textW = ctx.measureText(label).width;
    const pillW = Math.max(30, textW + 14);
    const pillH = 20;

    ctx.fillStyle =
      this.comboPopup.comboCount >= 4
        ? '#D9531E'
        : this.comboPopup.comboCount >= 3
          ? '#EA760B'
          : '#F59E0B';
    ctx.strokeStyle = '#FFF8E7';
    ctx.lineWidth = 2;
    roundRectPath(ctx, -pillW * 0.5, -pillH * 0.5, pillW, pillH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFDF8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0.5);
    ctx.restore();
  }

  private drawCatMatsSection(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    layout: StageLayoutMetrics,
    nowMs: number,
    timeSec: number
  ): void {
    const { slotsRect, slotBoxes } = layout;
    const isDangerSlots =
      isWarningState(state) ||
      (state.status === 'lost' && state.slots.length >= state.maxSlots);
    const canPreUnlock = canPreUnlockSixthSlot(state);

    // 非预警态猫垫底盘已烘焙在 staticBgCanvas；在 4/5 预警态与 5/5、6/6 爆仓死局态叠加动态红光脉动框
    if (isDangerSlots) {
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 9);
      ctx.save();
      ctx.fillStyle = `rgba(229, 57, 53, ${0.14 + pulse * 0.16})`;
      ctx.strokeStyle = `rgba(229, 57, 53, ${0.72 + pulse * 0.28})`;
      ctx.lineWidth = 2.4;
      roundRectPath(ctx, slotsRect.x, slotsRect.y, slotsRect.w, slotsRect.h, 13);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    for (let i = 0; i < 6; i++) {
      const sb = slotBoxes[i]!;
      const isSixthLocked = i === 5 && state.maxSlots === 5;

      ctx.save();
      if (isSixthLocked) {
        let shakeAngle = 0;
        if (canPreUnlock) {
          shakeAngle = Math.sin(timeSec * 22) * 0.09;
        } else if (this.sixthSlotShake) {
          const el = nowMs - this.sixthSlotShake.startTimeMs;
          if (el >= this.sixthSlotShake.durationMs) {
            this.sixthSlotShake = null;
          } else if (el >= 0) {
            const t = el / this.sixthSlotShake.durationMs;
            shakeAngle = Math.sin(t * Math.PI * 5) * (1 - t) * 0.14;
          }
        }
        if (shakeAngle !== 0) {
          ctx.translate(sb.x + sb.w * 0.5, sb.y + sb.h * 0.5);
          ctx.rotate(shakeAngle);
          ctx.translate(-(sb.x + sb.w * 0.5), -(sb.y + sb.h * 0.5));
        }

        ctx.fillStyle = canPreUnlock ? '#FFE8D2' : '#EAE0D0';
        ctx.strokeStyle = canPreUnlock ? '#E06D1B' : '#B5A38C';
        ctx.lineWidth = canPreUnlock ? 2.1 : 1.5;
        ctx.setLineDash([4, 3]);
        roundRectPath(ctx, sb.x, sb.y, sb.w, sb.h, 10);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);

        const cx = sb.x + sb.w * 0.5;
        const cy = sb.y + sb.h * 0.48;

        if (canPreUnlock) {
          ctx.strokeStyle = '#C64B00';
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cx - 6, cy - 4);
          ctx.lineTo(cx + 6, cy - 4);
          ctx.moveTo(cx, cy - 10);
          ctx.lineTo(cx, cy + 2);
          ctx.stroke();

          const pillW = 24;
          const pillH = 12;
          const px = cx - pillW * 0.5;
          const py = sb.y + sb.h - 15;
          ctx.fillStyle = '#E06D1B';
          roundRectPath(ctx, px, py, pillW, pillH, 6);
          ctx.fill();

          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.moveTo(cx - 2.5, py + 3.2);
          ctx.lineTo(cx + 3.8, py + 6);
          ctx.lineTo(cx - 2.5, py + 8.8);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.strokeStyle = '#8D7A64';
          ctx.fillStyle = '#D9C9B2';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(cx, cy - 4, 4.5, Math.PI, 0);
          ctx.stroke();
          roundRectPath(ctx, cx - 6.5, cy - 3.5, 13, 10, 2.5);
          ctx.fill();
          ctx.stroke();
        }

        ctx.restore();
        continue;
      }

      // 第 6 格解锁后动态绘制底卡；前 5 格已在 staticBgCanvas 中烘焙
      if (i === 5) {
        this.drawNormalMatCard(ctx, sb.x, sb.y, sb.w, sb.h);
      }

      // 预警态与爆仓死局态在猫垫卡片描红框
      if (isDangerSlots) {
        ctx.strokeStyle = '#EF5350';
        ctx.lineWidth = 1.8;
        roundRectPath(ctx, sb.x, sb.y, sb.w, sb.h, 10);
        ctx.stroke();
      }

      const occupant = state.slots[i];
      if (occupant) {
        // 预警/爆仓视觉收敛：炸毛与高频微颤集中在猫垫内的猫咪上
        const tremorX = isDangerSlots ? Math.sin(timeSec * 38 + i * 2.1) * 1.15 : 0;
        const tremorY = isDangerSlots ? Math.cos(timeSec * 34 + i * 1.7) * 0.7 : 0;
        ctx.save();
        ctx.translate(sb.x + sb.w * 0.5 + 2 + tremorX, sb.y + sb.h * 0.52 + tremorY);
        const miniScale = (Math.min(sb.w, sb.h) / 54) * 0.88;
        ctx.scale(miniScale, miniScale);
        drawOrientedTrueCat(ctx, {
          breed: occupant.color,
          bodyLengthPx: 40,
          bodyWidthPx: 34,
          timeSec,
          phaseSeed: hashSeed(occupant.id) % 100,
          sleeping: false,
          paperBag: false,
          airplaneEarsAmount: isDangerSlots ? 0.55 : 0,
          stretchScaleX: 1,
          buttWiggleOffsetPx: isDangerSlots ? Math.sin(timeSec * 32 + i) * 1.6 : 0,
          pawTucked: true,
          puffedUp: isDangerSlots,
          rotationAngleRad: 0,
        });
        ctx.restore();
      } else {
        ctx.fillStyle = 'rgba(186, 162, 132, 0.26)';
        ctx.beginPath();
        ctx.arc(sb.x + sb.w * 0.5, sb.y + sb.h * 0.52, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  /**
   * 猫垫区与棋盘区之间的中段留白带：
   * 优先级：transientPill > clutchBadge > mechanicBanner > dispatchBanner
   * （任意时刻至多绘制 1 条横幅，零叠加重影；Lv.1 首玩引导生效时隐藏 dispatchBanner）
   */
  private drawMidGapBanner(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    nowMs: number
  ): void {
    const midY = (layout.slotsRect.y + layout.slotsRect.h + layout.boardRect.y) * 0.5;

    if (this.transientPill && nowMs >= this.transientPill.untilMs) {
      this.transientPill = null;
    }
    if (
      this.clutchBadge &&
      nowMs - this.clutchBadge.startTimeMs >= this.clutchBadge.durationMs
    ) {
      this.clutchBadge = null;
    }
    if (this.dispatchBanner && nowMs >= this.dispatchBanner.endTimeMs) {
      this.dispatchBanner = null;
    }

    // 1. 最高优先级：transientPill
    if (this.transientPill) {
      this.drawSimpleMidPill(ctx, layout, midY, this.transientPill.text, '#FFB74D', 1);
      return;
    }

    // 2. 4/5 绝境反杀暖绿高亮胶囊「极限走钢丝！」
    if (this.clutchBadge) {
      const elapsed = nowMs - this.clutchBadge.startTimeMs;
      if (elapsed >= 0) {
        const p = elapsed / this.clutchBadge.durationMs;
        const popScale = p < 0.14 ? 0.84 + 0.16 * easeOutBack(p / 0.14) : 1;
        const alpha = p > 0.8 ? Math.max(0, 1 - (p - 0.8) / 0.2) : 1;
        this.drawClutchMidPill(ctx, layout, midY, popScale, alpha);
        return;
      }
    }

    // 3. 好友挑战 / 求助常驻目标条（存在时全程可见）
    if (this.challengeBannerText) {
      this.drawSimpleMidPill(ctx, layout, midY, this.challengeBannerText, '#F59E0B', 1);
      return;
    }

    // 4. 机关首遇极简轻胶囊（直接优先于开局派单条显示）
    if (this.mechanicBanner) {
      this.drawSimpleMidPill(
        ctx,
        layout,
        midY,
        this.mechanicBanner.text,
        this.getMechanicAccentHex(this.mechanicBanner.kind),
        1
      );
      return;
    }

    // 4. 开局派单小条（Lv.1 首玩引导生效时自动隐藏，避免橙色虚线横穿文字）
    if (this.dispatchBanner && !this.tutorialTarget) {
      const elapsed = nowMs - this.dispatchBanner.startTimeMs;
      if (elapsed < 0) return;

      let alpha = 1;
      let offsetY = 0;

      if (elapsed < 140) {
        const inT = easeOutCubic(elapsed / 140);
        alpha = inT;
        offsetY = (1 - inT) * 3;
      } else if (nowMs > this.dispatchBanner.fadeOutStartMs) {
        const fadeSpan = Math.max(
          1,
          this.dispatchBanner.endTimeMs - this.dispatchBanner.fadeOutStartMs
        );
        const outT = Math.min(1, (nowMs - this.dispatchBanner.fadeOutStartMs) / fadeSpan);
        alpha = 1 - outT;
        offsetY = -2.5 * outT;
      }

      this.drawDispatchMidPill(ctx, layout, midY + offsetY, this.dispatchBanner, alpha);
    }
  }

  private getMechanicAccentHex(kind: MechanicHintBanner['kind']): string {
    switch (kind) {
      case 'sleep':
        return '#9575CD';
      case 'tunnel':
        return '#FF8A65';
      case 'paper_bag':
        return '#FFD54F';
      case 'taped':
        return '#F57C00';
      case 'blind_conveyor':
        return '#D8A35D';
      case 'crux':
        return '#E06D1B';
    }
  }

  private drawSimpleMidPill(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    midY: number,
    text: string,
    accentHex: string,
    alpha: number
  ): void {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '800 11px "PingFang SC", system-ui, sans-serif';
    const textW = ctx.measureText(text).width;
    const pillW = Math.min(layout.cssWidth - 20, textW + 28);
    const pillH = 22;
    const px = (layout.cssWidth - pillW) * 0.5;
    const py = midY - pillH * 0.5;

    ctx.fillStyle = 'rgba(43, 33, 27, 0.88)';
    roundRectPath(ctx, px, py, pillW, pillH, 11);
    ctx.fill();

    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(px + 11, midY, 3.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFF8E7';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, px + 19, midY + 0.5);
    ctx.restore();
  }

  private drawDispatchMidPill(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    midY: number,
    banner: DispatchBannerAnim,
    alpha: number
  ): void {
    ctx.save();
    ctx.globalAlpha = alpha;

    ctx.font = '800 10px "PingFang SC", system-ui, sans-serif';
    const badgeTextW = ctx.measureText(banner.badgeLabel).width;
    const badgeW = Math.max(28, badgeTextW + 12);
    const badgeH = 16;

    ctx.font = '800 11px "PingFang SC", system-ui, sans-serif';
    const titleW = ctx.measureText(banner.title).width;

    const pillH = 22;
    const pillW = Math.min(layout.cssWidth - 20, badgeW + titleW + 22);
    const px = (layout.cssWidth - pillW) * 0.5;
    const py = midY - pillH * 0.5;

    ctx.fillStyle = 'rgba(54, 40, 29, 0.90)';
    ctx.strokeStyle = 'rgba(255, 240, 214, 0.24)';
    ctx.lineWidth = 1;
    roundRectPath(ctx, px, py, pillW, pillH, 11);
    ctx.fill();
    ctx.stroke();

    // 左侧胶囊 badgeLabel
    const bx = px + 3;
    const by = py + 3;
    ctx.fillStyle = banner.accentHex;
    roundRectPath(ctx, bx, by, badgeW, badgeH, 8);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 10px "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(banner.badgeLabel, bx + badgeW * 0.5, midY + 0.5);

    // 右侧标题 title
    ctx.fillStyle = '#FFF8E7';
    ctx.font = '800 11px "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(banner.title, bx + badgeW + 8, midY + 0.5);
    ctx.restore();
  }

  private drawClutchMidPill(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    midY: number,
    scale: number,
    alpha: number
  ): void {
    const text = '极限走钢丝！';
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(layout.cssWidth * 0.5, midY);
    ctx.scale(scale, scale);

    ctx.font = '800 11px "PingFang SC", system-ui, sans-serif';
    const textW = ctx.measureText(text).width;
    const pillW = textW + 28;
    const pillH = 22;

    ctx.fillStyle = '#1F8A50';
    ctx.strokeStyle = '#A7F3D0';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, -pillW * 0.5, -pillH * 0.5, pillW, pillH, 11);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFE082';
    ctx.beginPath();
    ctx.arc(-pillW * 0.5 + 11, 0, 3.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, -pillW * 0.5 + 19, 0.5);
    ctx.restore();
  }

  private drawBoardSection(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    layout: StageLayoutMetrics,
    nowMs: number,
    timeSec: number,
    shake: { x: number; y: number },
    hasShake: boolean
  ): void {
    const { cellSize, gridOriginX, gridOriginY } = layout;

    ctx.save();
    if (hasShake) {
      // 局部棋盘微震动：仅在 Canvas 棋盘绘制层平移，零 DOM 偏移、零露白、不影响 hitTestGridCell
      ctx.translate(shake.x, shake.y);
      if (this.staticBgCanvas) {
        const bgSource = this.staticBgCanvas as unknown as CanvasImageSource;
        const splitY = Math.max(
          layout.slotsRect.y + layout.slotsRect.h + 2,
          layout.boardRect.y - 12
        );
        const srcSplitY = Math.round(splitY * layout.dpr);
        const srcW = this.staticBgCanvas.width;
        const srcH = this.staticBgCanvas.height;
        if (srcSplitY >= 0 && srcSplitY < srcH) {
          const destY = srcSplitY / layout.dpr;
          ctx.drawImage(
            bgSource,
            0,
            srcSplitY,
            srcW,
            srcH - srcSplitY,
            0,
            destY,
            layout.cssWidth,
            layout.cssHeight - destY
          );
        }
      }
    }

    // 绘制猫隧道：出口方向脉动箭头 + ×0 木条封板态
    for (const tunnel of state.tunnels) {
      const tx = gridOriginX + tunnel.pos.x * cellSize;
      const ty = gridOriginY + tunnel.pos.y * cellSize;
      const center = this.cellToCenterPx(tunnel.pos);
      const rem = tunnel.queue.length;

      let tapShake = 0;
      const tapAnim = this.tunnelTapAnims.get(tunnel.id);
      if (tapAnim) {
        const el = nowMs - tapAnim.startTimeMs;
        if (el >= tapAnim.durationMs) {
          this.tunnelTapAnims.delete(tunnel.id);
        } else if (el >= 0) {
          const t = el / tapAnim.durationMs;
          tapShake = Math.sin(t * Math.PI * 5) * (1 - t) * 3.5;
        }
      }

      const tunnelAngle = directionToAngle(tunnel.direction);
      ctx.save();
      ctx.translate(center.x + tapShake, center.y);
      ctx.rotate(tunnelAngle);

      const r = cellSize * 0.45;
      ctx.fillStyle = rem > 0 ? '#5C4433' : '#7A6B5D';
      ctx.strokeStyle = '#2E1F14';
      ctx.lineWidth = 2.2;
      roundRectPath(ctx, -r, -r * 0.88, r * 2, r * 1.76, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#1E140E';
      ctx.beginPath();
      ctx.arc(r * 0.14, 0, r * 0.56, 0, Math.PI * 2);
      ctx.fill();

      if (rem > 0) {
        // 洞口上方暖米半掀门帘折檐，配合亮金箭头一眼辨认猫咪钻出方向
        ctx.fillStyle = '#F6E6CA';
        ctx.strokeStyle = '#3B281B';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(r * 0.42, -r * 0.62);
        ctx.quadraticCurveTo(r * 0.72, -r * 0.28, r * 0.48, 0);
        ctx.quadraticCurveTo(r * 0.72, r * 0.28, r * 0.42, r * 0.62);
        ctx.lineTo(r * 0.26, r * 0.54);
        ctx.lineTo(r * 0.26, -r * 0.54);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 洞内两只发光猫眼在世界水平坐标系左右并排绘制
        ctx.save();
        ctx.translate(r * 0.14, 0);
        ctx.rotate(-tunnelAngle);
        ctx.fillStyle = '#FFE082';
        ctx.beginPath();
        ctx.arc(-4, 0, 2.3, 0, Math.PI * 2);
        ctx.arc(4, 0, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 醒目四向出口发光指示箭（上/下/左/右均在洞口边沿清晰可辨）
        const arrowPulse = Math.sin(timeSec * 5.2) * 1.4 + (tapAnim ? 0.8 : 0);
        const tipX = Math.min(r + 2.2, r + 0.4 + arrowPulse);
        // 出口侧柔亮开口光边，强化方向朝向
        ctx.strokeStyle = 'rgba(255, 213, 128, 0.72)';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, r - 1.2, -0.52, 0.52);
        ctx.stroke();

        ctx.fillStyle = '#FFD166';
        ctx.strokeStyle = '#2E1F14';
        ctx.lineWidth = 1.6;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(tipX + 1.2, 0);
        ctx.lineTo(tipX - 6.8, -5.2);
        ctx.lineTo(tipX - 4.8, 0);
        ctx.lineTo(tipX - 6.8, 5.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#C9A87C';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.42, -r * 0.42);
        ctx.lineTo(r * 0.56, r * 0.42);
        ctx.moveTo(-r * 0.42, r * 0.42);
        ctx.lineTo(r * 0.56, -r * 0.42);
        ctx.stroke();
      }
      ctx.restore();

      // 朝上猫洞的出口箭头位于顶部，将 ×N 角标挪至左下/右下避让，确保出口方向 100% 清晰可见
      const countBadgeX = tx + cellSize - 24;
      const countBadgeY = tunnel.direction === 'up' ? ty + cellSize - 18 : ty + 2;
      ctx.fillStyle = rem > 0 ? '#E65100' : '#78909C';
      roundRectPath(ctx, countBadgeX, countBadgeY, 22, 16, 6);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`×${rem}`, countBadgeX + 11, countBadgeY + 8);
    }

    for (const cat of state.cats) {
      const cells = getCatCells(cat);
      const headPx = this.cellToCenterPx(cells[0]!);
      const tailPx = this.cellToCenterPx(cells[cells.length - 1]!);
      let midX = (headPx.x + tailPx.x) * 0.5;
      let midY = (headPx.y + tailPx.y) * 0.5;

      let airplaneEarsAmount = 0;
      let stretchScaleX = 1;
      let sleepJiggle = 0;

      const bump = this.bumpAnims.get(cat.id);
      if (bump) {
        const elapsed = nowMs - bump.startTimeMs;
        if (elapsed >= bump.durationMs) {
          this.bumpAnims.delete(cat.id);
        } else if (elapsed >= 0) {
          const t = elapsed / bump.durationMs;
          const { dx, dy } = getDirectionDelta(bump.direction);
          const lunge =
            t < 0.28
              ? Math.sin((t / 0.28) * (Math.PI * 0.5)) * (cellSize * 0.32)
              : Math.sin(((t - 0.28) / 0.72) * Math.PI * 2.5) *
                (1 - t) *
                (-cellSize * 0.16);
          midX += dx * lunge;
          midY += dy * lunge;
          airplaneEarsAmount = Math.min(1, (1 - t) * 1.4);
          stretchScaleX = t < 0.3 ? 0.84 : 1;
        }
      }

      const sleepShake = this.sleepShakeAnims.get(cat.id);
      if (sleepShake) {
        const elapsed = nowMs - sleepShake.startTimeMs;
        if (elapsed >= sleepShake.durationMs) {
          this.sleepShakeAnims.delete(cat.id);
        } else if (elapsed >= 0) {
          const t = elapsed / sleepShake.durationMs;
          sleepJiggle = Math.sin(t * Math.PI * 4) * (1 - t) * 4;
          midX += sleepJiggle;
        }
      }

      // 4/5 预警语义收敛：使用 setState 预计算缓存的 O(1) 救命猫集合
      const isSafeRescueCat = this.safeRescueCatIds.has(cat.id);

      if (isSafeRescueCat) {
        const xs = cells.map((c) => gridOriginX + c.x * cellSize);
        const ys = cells.map((c) => gridOriginY + c.y * cellSize);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        const maxX = Math.max(...xs) + cellSize;
        const maxY = Math.max(...ys) + cellSize;
        const glow = 0.55 + 0.45 * Math.sin(timeSec * 6.5);
        ctx.save();
        ctx.strokeStyle = `rgba(46, 158, 91, ${0.65 + glow * 0.35})`;
        ctx.fillStyle = `rgba(129, 199, 132, ${0.14 + glow * 0.1})`;
        ctx.lineWidth = 3;
        roundRectPath(ctx, minX + 1, minY + 1, maxX - minX - 2, maxY - minY - 2, 13);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      const phaseSeed = (hashSeed(cat.id) % 360) * 0.05;
      const pawTucked = Math.sin(timeSec * 0.45 + phaseSeed) > -0.2;
      const catAngle = directionToAngle(cat.direction);

      ctx.save();
      ctx.translate(midX, midY);
      ctx.rotate(catAngle);

      drawOrientedTrueCat(ctx, {
        breed: cat.color,
        bodyLengthPx: cat.length * cellSize - 8,
        bodyWidthPx: cellSize - 6,
        timeSec,
        phaseSeed,
        sleeping: cat.sleeping,
        paperBag: cat.paperBag,
        taped: Boolean(cat.taped),
        airplaneEarsAmount,
        stretchScaleX,
        buttWiggleOffsetPx: sleepJiggle * 0.4,
        pawTucked,
        puffedUp: false,
        rotationAngleRad: catAngle,
        isClearPlayable: this.clearPlayableCatIds.has(cat.id),
      });
      ctx.restore();

      if (cat.sleeping) {
        const zFloat = (timeSec * 14 + phaseSeed * 10) % 10;
        const zBoost = sleepShake ? 1.3 : 1;
        // 将 Zzz 紧贴在睡猫自身额头内上方，绝不漂移到相邻猫咪缝隙造成归属误读
        const zx = Math.max(
          layout.boardRect.x + 16,
          Math.min(layout.boardRect.x + layout.boardRect.w - 16, headPx.x + cellSize * 0.14)
        );
        const zy = headPx.y - cellSize * 0.18 - zFloat * 0.4;
        ctx.save();
        ctx.translate(zx, zy);
        ctx.scale(zBoost, zBoost);
        ctx.fillStyle = '#4A3B7A';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.5;
        ctx.font = '900 11.5px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeText('Zzz', 0, 0);
        ctx.fillText('Zzz', 0, 0);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private drawTutorialGuideOverlay(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    layout: StageLayoutMetrics,
    timeSec: number
  ): void {
    if (!this.tutorialTarget || state.status !== 'playing') return;

    // 缓冲槽引导：当单步提示指向 bufferSlots 中的同色猫时，直接高亮该缓冲格并指明飞向纸箱
    if (this.tutorialTarget.bufferIndex !== undefined) {
      const br = layout.bufferRects[this.tutorialTarget.bufferIndex];
      if (!br) return;
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 6.0);
      ctx.save();
      ctx.strokeStyle = `rgba(224, 109, 27, ${(0.75 + pulse * 0.25).toFixed(2)})`;
      ctx.fillStyle = `rgba(255, 224, 130, ${(0.18 + pulse * 0.14).toFixed(2)})`;
      ctx.lineWidth = 3;
      roundRectPath(ctx, br.x - 2, br.y - 2, br.w + 4, br.h + 4, 10);
      ctx.fill();
      ctx.stroke();
      const bx = br.x + br.w * 0.5;
      const by = br.y + br.h + 13;
      const label = this.tutorialTarget.badgeText || '点缓冲进箱';
      ctx.font = '800 10.5px "PingFang SC", system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 14;
      const pillX = Math.max(8, Math.min(layout.cssWidth - tw - 8, bx - tw * 0.5));
      ctx.fillStyle = 'rgba(43, 33, 27, 0.92)';
      roundRectPath(ctx, pillX, by - 9, tw, 18, 9);
      ctx.fill();
      ctx.fillStyle = '#FFF8E7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, pillX + tw * 0.5, by + 0.5);
      ctx.restore();
      return;
    }

    const cat = state.cats.find((c) => c.id === this.tutorialTarget!.catId);
    if (!cat) return;

    const cells = getCatCells(cat);
    const xs = cells.map((c) => layout.gridOriginX + c.x * layout.cellSize);
    const ys = cells.map((c) => layout.gridOriginY + c.y * layout.cellSize);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...xs) + layout.cellSize;
    const maxY = Math.max(...ys) + layout.cellSize;

    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5.2);
    ctx.save();
    ctx.strokeStyle = `rgba(224, 109, 27, ${0.68 + pulse * 0.32})`;
    ctx.fillStyle = `rgba(255, 224, 130, ${0.14 + pulse * 0.12})`;
    ctx.lineWidth = 3;
    roundRectPath(ctx, minX + 1, minY + 1, maxX - minX - 2, maxY - minY - 2, 14);
    ctx.fill();
    ctx.stroke();

    const headCenter = this.cellToCenterPx(cat.head);
    const { dx, dy } = getDirectionDelta(cat.direction);
    const ctrlX = headCenter.x + dx * layout.cellSize * 1.6;
    const ctrlY = headCenter.y + dy * layout.cellSize * 1.6;

    let destX = layout.activeBoxRect.x + layout.activeBoxRect.w * 0.5;
    let destY = layout.activeBoxRect.y + layout.activeBoxRect.h * 0.24;
    if (this.tutorialTarget.destination === 'slot') {
      const sIdx = this.tutorialTarget.slotIndex ?? state.slots.length;
      const sb = layout.slotBoxes[sIdx] ?? layout.slotBoxes[0]!;
      destX = sb.x + sb.w * 0.5;
      destY = sb.y + sb.h * 0.5;
    }

    ctx.lineCap = 'round';
    ctx.setLineDash([7, 7]);
    ctx.lineDashOffset = -timeSec * 44;

    ctx.strokeStyle = 'rgba(255, 250, 240, 0.68)';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(headCenter.x, headCenter.y);
    ctx.quadraticCurveTo(ctrlX, ctrlY, destX, destY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(224, 109, 27, 0.86)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(headCenter.x, headCenter.y);
    ctx.quadraticCurveTo(ctrlX, ctrlY, destX, destY);
    ctx.stroke();
    ctx.setLineDash([]);

    const endAngle = Math.atan2(destY - ctrlY, destX - ctrlX);
    ctx.fillStyle = '#E06D1B';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.save();
    ctx.translate(destX, destY);
    ctx.rotate(endAngle);
    ctx.beginPath();
    ctx.moveTo(4, 0);
    ctx.lineTo(-9, -6.5);
    ctx.lineTo(-9, 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    const cycle01 = (timeSec * 0.74) % 1;
    const tapX = (minX + maxX) * 0.5;
    const tapY = (minY + maxY) * 0.5;
    drawVectorGuideHand(ctx, tapX, tapY, cycle01, cat.direction);

    if (this.tutorialTarget.badgeText) {
      const text = this.tutorialTarget.badgeText;
      ctx.font = '800 11px "PingFang SC", system-ui, sans-serif';
      const tw = ctx.measureText(text).width + 16;
      const bx = Math.max(12, Math.min(layout.cssWidth - tw - 12, tapX - tw * 0.5));

      const minGridY = Math.min(...cells.map((c) => c.y));
      const catCols = new Set(cells.map((c) => c.x));
      let upperRowOccupied = false;
      if (minGridY > 0) {
        const upperY = minGridY - 1;
        for (const other of state.cats) {
          if (other.id === cat.id) continue;
          const otherCells = getCatCells(other);
          if (otherCells.some((oc) => oc.y === upperY && catCols.has(oc.x))) {
            upperRowOccupied = true;
            break;
          }
        }
      }

      const by = upperRowOccupied
        ? Math.min(layout.cssHeight - 24, maxY + 4)
        : Math.max(layout.boardRect.y + 4, minY - 24);

      ctx.fillStyle = 'rgba(43, 33, 27, 0.9)';
      roundRectPath(ctx, bx, by, tw, 20, 10);
      ctx.fill();

      ctx.fillStyle = '#FFF8E7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + tw * 0.5, by + 10.5);
    }

    ctx.restore();
  }

  private drawFlyingCats(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    nowMs: number,
    timeSec: number
  ): void {
    let writeIdx = 0;
    for (let i = 0; i < this.flyingAnims.length; i++) {
      const f = this.flyingAnims[i]!;
      const elapsed = nowMs - f.startTimeMs;
      if (elapsed >= f.durationMs) continue;
      this.flyingAnims[writeIdx++] = f;
      if (elapsed < 0) continue;

      const t = elapsed / f.durationMs;
      if (!f.skipWiggle && t < 0.28) {
        const wt = t / 0.28;
        const wiggle = Math.sin(wt * Math.PI * 4) * 5;
        const dirAngle = directionToAngle(f.direction);
        ctx.save();
        ctx.translate(f.fromX, f.fromY);
        ctx.rotate(dirAngle);
        drawOrientedTrueCat(ctx, {
          breed: f.breed,
          bodyLengthPx: f.length * layout.cellSize - 8,
          bodyWidthPx: layout.cellSize - 6,
          timeSec,
          phaseSeed: 0,
          sleeping: false,
          paperBag: false,
          airplaneEarsAmount: 0,
          stretchScaleX: 0.9,
          buttWiggleOffsetPx: wiggle,
          pawTucked: false,
          puffedUp: false,
          rotationAngleRad: dirAngle,
        });
        ctx.restore();
      } else {
        const ft = f.skipWiggle ? t : (t - 0.28) / 0.72;
        const ease = 1 - Math.pow(1 - ft, 2.2);
        const arcH = f.skipWiggle ? 16 : 26;
        const cx = f.fromX + (f.toX - f.fromX) * ease;
        const cy =
          f.fromY + (f.toY - f.fromY) * ease - Math.sin(ft * Math.PI) * arcH;
        const flyAngle = Math.atan2(f.toY - f.fromY, f.toX - f.fromX);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(flyAngle);
        const baseScale = f.skipWiggle ? 0.72 : 1;
        const shrinkNearEnd = baseScale * (1 - ft * 0.35);
        ctx.scale(shrinkNearEnd, shrinkNearEnd);
        drawOrientedTrueCat(ctx, {
          breed: f.breed,
          bodyLengthPx: f.length * layout.cellSize - 8,
          bodyWidthPx: layout.cellSize - 8,
          timeSec,
          phaseSeed: 0,
          sleeping: false,
          paperBag: false,
          airplaneEarsAmount: 0,
          stretchScaleX: f.skipWiggle ? 1.18 : 1.3,
          buttWiggleOffsetPx: 0,
          pawTucked: false,
          puffedUp: false,
          rotationAngleRad: flyAngle,
        });
        ctx.restore();
      }
    }
    this.flyingAnims.length = writeIdx;
  }

  private drawDivingButts(ctx: CanvasRenderingContext2D, nowMs: number): void {
    let writeIdx = 0;
    for (let i = 0; i < this.divingAnims.length; i++) {
      const d = this.divingAnims[i]!;
      const elapsed = nowMs - d.startTimeMs;
      if (elapsed >= d.durationMs) continue;
      this.divingAnims[writeIdx++] = d;
      if (elapsed < 0) continue;
      const p = elapsed / d.durationMs;
      drawDivingCatButtWithPinkPaws(ctx, d.breed, d.x, d.y, 17, p);
    }
    this.divingAnims.length = writeIdx;
  }

  private stepParticles(dtSec: number): void {
    if (dtSec <= 0) return;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i]!;
      if (!p.active) continue;

      p.life += dtSec;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }

      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.rot += p.vrot * dtSec;

      if (p.kind === 'puff') {
        const damp = Math.max(0, 1 - 4.2 * dtSec);
        p.vx *= damp;
        p.vy *= damp;
      } else if (p.kind === 'spark') {
        p.vy += 260 * dtSec;
        const damp = Math.max(0, 1 - 2.0 * dtSec);
        p.vx *= damp;
      } else {
        p.vy += 380 * dtSec;
        const damp = Math.max(0, 1 - 1.25 * dtSec);
        p.vx *= damp;
      }
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i]!;
      if (!p.active) continue;

      const t = p.life / p.maxLife;
      ctx.save();
      if (p.kind === 'puff') {
        const alpha = (1 - t) * 0.62;
        const r = p.size * (0.72 + t * 0.58);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'spark') {
        const alpha = t < 0.2 ? 1 : Math.max(0, 1 - (t - 0.2) / 0.8);
        const s = p.size * (1 - t * 0.45);
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.34, -s * 0.34);
        ctx.lineTo(s, 0);
        ctx.lineTo(s * 0.34, s * 0.34);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.34, s * 0.34);
        ctx.lineTo(-s, 0);
        ctx.lineTo(-s * 0.34, -s * 0.34);
        ctx.closePath();
        ctx.fill();
      } else {
        const alpha = t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1;
        const flipY = Math.cos(p.rot * 1.4);
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.abs(flipY) < 0.18 ? 0.18 : flipY);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size, -p.size * 0.48, p.size * 2, p.size * 0.96);
      }
      ctx.restore();
    }
  }

  private drawComicFxLayer(ctx: CanvasRenderingContext2D, nowMs: number): void {
    let writeIdx = 0;
    for (let i = 0; i < this.comicFxAnims.length; i++) {
      const fx = this.comicFxAnims[i]!;
      const elapsed = nowMs - fx.startTimeMs;
      if (elapsed >= fx.durationMs) continue;
      this.comicFxAnims[writeIdx++] = fx;
      if (elapsed < 0) continue;
      const p = elapsed / fx.durationMs;
      drawComicVectorFx(ctx, fx.kind, fx.x, fx.y, p);
    }
    this.comicFxAnims.length = writeIdx;
  }

  /**
   * 1.2s 通关高潮演出（纯 Canvas 内自包含，绝不跨画布侵入 DOM 顶栏）：
   * - 0.16s~0.42s：封箱胶带划过 + 朱砂红「全员已封箱」斜印章弹性砸下
   * - 0.44s~1.24s：金色星光扩散 + 临时 `+N 小鱼干` 暖金手账胶囊优雅飞起淡出
   */
  private drawVictoryCelebrationOverlay(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    nowMs: number
  ): void {
    if (!this.victoryCelebration) return;
    const elapsed = nowMs - this.victoryCelebration.startTimeMs;
    if (elapsed >= this.victoryCelebration.durationMs) {
      this.victoryCelebration = null;
      return;
    }
    if (elapsed < 0) return;

    const p = elapsed / this.victoryCelebration.durationMs;
    const cx = layout.boardRect.x + layout.boardRect.w * 0.5;
    const cy = layout.boardRect.y + layout.boardRect.h * 0.42;

    // 1. 拉胶带金光条（140ms ~ 420ms）
    if (p >= 0.11 && p <= 0.42) {
      const tp = (p - 0.11) / 0.31;
      const tapeW = Math.min(240, layout.boardRect.w * 0.78) * easeOutCubic(tp);
      const tapeAlpha = tp > 0.7 ? Math.max(0, 1 - (tp - 0.7) / 0.3) : 0.86;
      ctx.save();
      ctx.globalAlpha = tapeAlpha;
      ctx.translate(cx, cy);
      ctx.rotate(-0.08);
      ctx.fillStyle = '#F5A63B';
      roundRectPath(ctx, -tapeW * 0.5, -13, tapeW, 26, 5);
      ctx.fill();
      ctx.restore();
    }

    // 2. 朱砂红「全员已封箱」印章弹性砸下（240ms ~ 1180ms）
    if (p >= 0.20) {
      const sp = Math.min(1, (p - 0.20) / 0.22);
      const stampScale = sp < 1 ? 1.85 - 0.85 * easeOutBack(sp) : 1;
      const stampAlpha = p > 0.82 ? Math.max(0, 1 - (p - 0.82) / 0.18) : 1;
      ctx.save();
      ctx.globalAlpha = stampAlpha;
      ctx.translate(cx, cy);
      ctx.rotate(-0.12);
      ctx.scale(stampScale, stampScale);

      ctx.fillStyle = 'rgba(255, 250, 240, 0.94)';
      ctx.strokeStyle = '#C62828';
      ctx.lineWidth = 3.2;
      roundRectPath(ctx, -84, -30, 168, 60, 10);
      ctx.fill();
      ctx.stroke();

      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(198, 40, 40, 0.55)';
      roundRectPath(ctx, -78, -24, 156, 48, 7);
      ctx.stroke();

      ctx.fillStyle = '#C62828';
      ctx.font = '900 20px "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('全员已封箱', 0, -5);
      ctx.font = '800 10.5px monospace';
      ctx.fillText('PURR-FECT SEAL', 0, 13);
      ctx.restore();
    }

    // 3. 画布内临时 +N 小鱼干 暖金计数胶囊飞入淡出（420ms ~ 1240ms）
    if (this.victoryCelebration.fishTreatsEarned > 0 && p >= 0.34) {
      const fp = Math.min(1, (p - 0.34) / 0.66);
      const easeUp = easeOutCubic(fp);
      const fy = cy + 54 - easeUp * 42;
      const fAlpha =
        fp < 0.16
          ? fp / 0.16
          : fp > 0.72
            ? Math.max(0, 1 - (fp - 0.72) / 0.28)
            : 1;
      const label = `小鱼干 +${this.victoryCelebration.fishTreatsEarned}`;
      ctx.save();
      ctx.globalAlpha = fAlpha;
      ctx.font = '900 14px "PingFang SC", system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 38;
      const th = 30;
      const fx = cx - tw * 0.5;
      ctx.fillStyle = '#FFF8E6';
      ctx.strokeStyle = '#DF7B24';
      ctx.lineWidth = 2;
      roundRectPath(ctx, fx, fy - th * 0.5, tw, th, 15);
      ctx.fill();
      ctx.stroke();

      // 左侧矢量小鱼图标
      ctx.fillStyle = '#F5A63B';
      ctx.strokeStyle = '#7A4315';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(fx + 16, fy, 6.2, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(fx + 21, fy);
      ctx.lineTo(fx + 25.5, fy - 3.4);
      ctx.lineTo(fx + 25.5, fy + 3.4);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#8C4308';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, fx + 30, fy + 0.5);
      ctx.restore();
    }
  }
}
