import {
  canPreUnlockSixthSlot,
  checkForwardRayBlock,
  getCatCells,
  getDirectionDelta,
  isWarningState,
} from '../core/engine.ts';
import { hashSeed } from '../core/rng.ts';
import type {
  CatBreedId,
  CatLength,
  ContainerSkinId,
  Direction,
  GameEvent,
  GameState,
  GridCell,
} from '../core/types.ts';
import {
  directionToAngle,
  drawCatContainerBox,
  drawComicVectorFx,
  drawDivingCatButtWithPinkPaws,
  drawOrientedTrueCat,
  drawVectorGuideHand,
  roundRectPath,
} from './cat-art.ts';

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
  badgeText?: string;
}

export interface MechanicHintBanner {
  kind: 'sleep' | 'tunnel' | 'paper_bag';
  text: string;
}

export interface StageLayoutMetrics {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  conveyorRect: { x: number; y: number; w: number; h: number };
  activeBoxRect: { x: number; y: number; w: number; h: number };
  slotsRect: { x: number; y: number; w: number; h: number };
  slotBoxes: Array<{ x: number; y: number; w: number; h: number }>;
  boardRect: { x: number; y: number; w: number; h: number };
  cellSize: number;
  gridOriginX: number;
  gridOriginY: number;
}

export class BoardRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private state: GameState | null = null;
  private containerSkin: ContainerSkinId = 'standard_carton';
  private tutorialTarget: TutorialGuideTarget | null = null;
  private mechanicBanner: MechanicHintBanner | null = null;
  private layout: StageLayoutMetrics | null = null;
  private rafId = 0;

  private bumpAnims = new Map<string, BumpAnim>();
  private sleepShakeAnims = new Map<string, PulseFxTimer>();
  private tunnelTapAnims = new Map<string, PulseFxTimer>();
  private sixthSlotShake: PulseFxTimer | null = null;
  private transientPill: { text: string; untilMs: number } | null = null;

  private flyingAnims: FlyingCatAnim[] = [];
  private divingAnims: DivingButtAnim[] = [];
  private sealingAnim: SealingBoxAnim | null = null;
  private comicFxAnims: ComicFxAnim[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    this.ctx = ctx;
  }

  setState(state: GameState): void {
    this.state = state;
    this.recomputeLayout();
    this.renderFrame(performance.now());
  }

  setContainerSkin(skin: ContainerSkinId): void {
    this.containerSkin = skin;
    this.renderFrame(performance.now());
  }

  setTutorialTarget(target: TutorialGuideTarget | null): void {
    this.tutorialTarget = target;
    this.renderFrame(performance.now());
  }

  getTutorialTarget(): TutorialGuideTarget | null {
    return this.tutorialTarget;
  }

  setMechanicHintBanner(banner: MechanicHintBanner | null): void {
    this.mechanicBanner = banner;
    this.renderFrame(performance.now());
  }

  triggerTransientPill(text: string, durationMs = 1550): void {
    this.transientPill = { text, untilMs: performance.now() + durationMs };
    this.renderFrame(performance.now());
  }

  triggerTunnelTapFx(tunnelId: string, remaining: number): void {
    const now = performance.now();
    this.tunnelTapAnims.set(tunnelId, { startTimeMs: now, durationMs: 360 });
    this.transientPill = {
      text: remaining > 0 ? '清空前方自动钻猫' : '洞口已空 · 仍挡路',
      untilMs: now + 1500,
    };
    this.renderFrame(now);
  }

  triggerSixthSlotLockedHint(): void {
    const now = performance.now();
    this.sixthSlotShake = { startTimeMs: now, durationMs: 300 };
    this.transientPill = {
      text: '猫垫 4/5 预警时可解锁第 6 垫',
      untilMs: now + 1650,
    };
    this.renderFrame(now);
  }

  getLayout(): StageLayoutMetrics | null {
    return this.layout;
  }

  startLoop(): void {
    if (this.rafId) return;
    this.renderFrame(performance.now());
    const tick = (nowMs: number): void => {
      this.renderFrame(nowMs);
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  stopLoop(): void {
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  resize(): void {
    this.recomputeLayout();
    this.renderFrame(performance.now());
  }

  private recomputeLayout(): void {
    const rect = this.canvas.getBoundingClientRect();
    const cssWidth = Math.max(300, Math.floor(rect.width || 375));
    const cssHeight = Math.max(420, Math.floor(rect.height || 580));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const targetPhysW = Math.round(cssWidth * dpr);
    const targetPhysH = Math.round(cssHeight * dpr);
    if (this.canvas.width !== targetPhysW || this.canvas.height !== targetPhysH) {
      this.canvas.width = targetPhysW;
      this.canvas.height = targetPhysH;
    }

    const cols = this.state?.cols ?? 6;
    const rows = this.state?.rows ?? 7;

    const padX = Math.max(10, Math.round(cssWidth * 0.032));
    const topPad = 6;
    const conveyorH = Math.min(94, Math.max(76, Math.round(cssHeight * 0.14)));
    const conveyorRect = {
      x: padX,
      y: topPad,
      w: cssWidth - padX * 2,
      h: conveyorH,
    };

    const activeBoxW = Math.min(148, Math.round(conveyorRect.w * 0.43));
    const activeBoxRect = {
      x: conveyorRect.x + 10,
      y: conveyorRect.y + 10,
      w: activeBoxW,
      h: conveyorRect.h - 16,
    };

    const slotsGapTop = 8;
    const slotsH = Math.min(68, Math.max(54, Math.round(cssHeight * 0.098)));
    const slotsRect = {
      x: padX,
      y: conveyorRect.y + conveyorRect.h + slotsGapTop,
      w: cssWidth - padX * 2,
      h: slotsH,
    };

    const slotBoxes: Array<{ x: number; y: number; w: number; h: number }> = [];
    const totalSlotCols = 6;
    const slotGap = 6;
    const slotInnerPad = 8;
    const singleSlotW =
      (slotsRect.w - slotInnerPad * 2 - slotGap * (totalSlotCols - 1)) / totalSlotCols;
    const singleSlotH = slotsRect.h - 14;
    for (let i = 0; i < totalSlotCols; i++) {
      slotBoxes.push({
        x: slotsRect.x + slotInnerPad + i * (singleSlotW + slotGap),
        y: slotsRect.y + 7,
        w: singleSlotW,
        h: singleSlotH,
      });
    }

    const boardTop = slotsRect.y + slotsRect.h + 26;
    const availBoardH = Math.max(200, cssHeight - boardTop - 8);
    const availBoardW = cssWidth - padX * 2;
    const boardInnerMargin = 10;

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
    const boardX = Math.round((cssWidth - boardW) * 0.5);
    const boardY = Math.round(boardTop + (availBoardH - boardH) * 0.5);

    this.layout = {
      cssWidth,
      cssHeight,
      dpr,
      conveyorRect,
      activeBoxRect,
      slotsRect,
      slotBoxes,
      boardRect: { x: boardX, y: boardY, w: boardW, h: boardH },
      cellSize,
      gridOriginX: boardX + boardInnerMargin,
      gridOriginY: boardY + boardInnerMargin,
    };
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
    const now = performance.now();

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
          break;
        }
        case 'cat_blocked_bump': {
          this.bumpAnims.set(ev.catId, {
            catId: ev.catId,
            direction: ev.direction,
            startTimeMs: now,
            durationMs: 420,
          });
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

          let toX = layout.activeBoxRect.x + layout.activeBoxRect.w * 0.5;
          let toY = layout.activeBoxRect.y + layout.activeBoxRect.h * 0.36;
          if (ev.destination === 'slot' && ev.slotIndex !== undefined) {
            const sb = layout.slotBoxes[ev.slotIndex] ?? layout.slotBoxes[0]!;
            toX = sb.x + sb.w * 0.5;
            toY = sb.y + sb.h * 0.5;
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
          this.divingAnims.push({
            breed: ev.color,
            x: layout.activeBoxRect.x + layout.activeBoxRect.w * 0.5,
            y: layout.activeBoxRect.y + layout.activeBoxRect.h * 0.34,
            startTimeMs: now + (ev.fromSlotIndex !== undefined ? 120 : 220),
            durationMs: 320,
          });
          break;
        }
        case 'box_sealed': {
          this.sealingAnim = {
            color: ev.color,
            capacity: ev.capacity,
            startTimeMs: now + 180,
            durationMs: 420,
          };
          break;
        }
      }
    }
  }

  hitTestGridCell(clientX: number, clientY: number): GridCell | null {
    if (!this.layout || !this.state) return null;
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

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
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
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

  renderFrame(nowMs: number): void {
    if (!this.layout) this.recomputeLayout();
    const layout = this.layout;
    const state = this.state;
    if (!layout || !state) return;

    const ctx = this.ctx;
    const timeSec = nowMs / 1000;

    ctx.save();
    ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
    ctx.clearRect(0, 0, layout.cssWidth, layout.cssHeight);

    this.drawConveyorSection(ctx, state, layout, nowMs, timeSec);
    this.drawCatMatsSection(ctx, state, layout, nowMs, timeSec);
    this.drawMidGapBanner(ctx, layout, nowMs);
    this.drawBoardSection(ctx, state, layout, nowMs, timeSec);
    this.drawTutorialGuideOverlay(ctx, state, layout, timeSec);
    this.drawFlyingCats(ctx, layout, nowMs, timeSec);
    this.drawDivingButts(ctx, nowMs);
    this.drawComicFxLayer(ctx, nowMs);

    ctx.restore();
  }

  private drawConveyorSection(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    layout: StageLayoutMetrics,
    nowMs: number,
    timeSec: number
  ): void {
    const { conveyorRect, activeBoxRect } = layout;

    ctx.fillStyle = '#E5D5BC';
    ctx.strokeStyle = '#C5AD8B';
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, conveyorRect.x, conveyorRect.y, conveyorRect.w, conveyorRect.h, 15);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(130, 98, 62, 0.14)';
    ctx.lineWidth = 2;
    for (let rx = conveyorRect.x + 18; rx < conveyorRect.x + conveyorRect.w - 14; rx += 18) {
      ctx.beginPath();
      ctx.moveTo(rx, conveyorRect.y + conveyorRect.h - 10);
      ctx.lineTo(rx + 8, conveyorRect.y + conveyorRect.h - 4);
      ctx.stroke();
    }

    if (this.sealingAnim) {
      const elapsed = nowMs - this.sealingAnim.startTimeMs;
      if (elapsed >= this.sealingAnim.durationMs) {
        this.sealingAnim = null;
      } else if (elapsed >= 0) {
        const p = elapsed / this.sealingAnim.durationMs;
        ctx.save();
        ctx.translate(-p * 28, 0);
        ctx.globalAlpha = 1 - p * 0.45;
        drawCatContainerBox(ctx, {
          x: activeBoxRect.x,
          y: activeBoxRect.y,
          w: activeBoxRect.w,
          h: activeBoxRect.h,
          color: this.sealingAnim.color,
          capacity: this.sealingAnim.capacity,
          filled: this.sealingAnim.capacity,
          isActive: true,
          sealProgress01: Math.min(1, p * 1.35),
          skin: this.containerSkin,
          timeSec,
        });
        ctx.restore();
      }
    }

    const activeBox = state.boxes[state.activeBoxIndex];
    if (activeBox && !this.sealingAnim) {
      drawCatContainerBox(ctx, {
        x: activeBoxRect.x,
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
      });
    }

    const previewStartX = activeBoxRect.x + activeBoxRect.w + 14;
    const availPreviewW = conveyorRect.x + conveyorRect.w - previewStartX - 8;
    const upcoming = state.boxes.slice(state.activeBoxIndex + 1);
    const remBoxes = Math.max(0, state.boxes.length - state.activeBoxIndex);

    const badgeX = conveyorRect.x + conveyorRect.w - 46;
    const badgeY = conveyorRect.y + 6;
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

    const maxPreview = availPreviewW >= 156 ? 2 : 1;
    const previewW = Math.min(82, Math.floor((availPreviewW - 8) / maxPreview));
    const previewH = Math.max(46, activeBoxRect.h - 16);

    upcoming.slice(0, maxPreview).forEach((box, idx) => {
      const bx = previewStartX + idx * (previewW + 8);
      const by = conveyorRect.y + 24;
      ctx.save();
      ctx.globalAlpha = idx === 0 ? 0.95 : 0.76;
      // 同步使用玩家已装备的奇葩容器皮肤（消除主箱与预览箱视觉割裂）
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
      });
      ctx.restore();
    });
  }

  private drawCatMatsSection(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    layout: StageLayoutMetrics,
    nowMs: number,
    timeSec: number
  ): void {
    const { slotsRect, slotBoxes } = layout;
    const warning = isWarningState(state);
    const canPreUnlock = canPreUnlockSixthSlot(state);

    const pulse = warning ? 0.5 + 0.5 * Math.sin(timeSec * 9) : 0;
    ctx.fillStyle = warning
      ? `rgba(229, 57, 53, ${0.15 + pulse * 0.16})`
      : '#F5ECDD';
    ctx.strokeStyle = warning ? '#E53935' : '#D1BC9E';
    ctx.lineWidth = warning ? 2.4 : 1.5;
    roundRectPath(ctx, slotsRect.x, slotsRect.y, slotsRect.w, slotsRect.h, 13);
    ctx.fill();
    ctx.stroke();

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
          } else {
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
          // 4/5 预警态：高亮 + 号与橙色播放三角胶囊，暗示立即可点解锁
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
          // 常规态：简洁矢量小锁标（点击时轻抖并浮出“4/5 时可解锁”提示）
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

      ctx.fillStyle = '#FFFDF8';
      ctx.strokeStyle = warning ? '#EF5350' : '#C7B090';
      ctx.lineWidth = 1.8;
      roundRectPath(ctx, sb.x, sb.y, sb.w, sb.h, 10);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(181, 154, 118, 0.35)';
      ctx.lineWidth = 1;
      roundRectPath(ctx, sb.x + 4, sb.y + 4, sb.w - 8, sb.h - 8, 7);
      ctx.stroke();

      const occupant = state.slots[i];
      if (occupant) {
        ctx.save();
        ctx.translate(sb.x + sb.w * 0.5, sb.y + sb.h * 0.52);
        const miniScale = Math.min(sb.w, sb.h) / 54;
        ctx.scale(miniScale, miniScale);
        drawOrientedTrueCat(ctx, {
          breed: occupant.color,
          bodyLengthPx: 40,
          bodyWidthPx: 34,
          timeSec,
          phaseSeed: hashSeed(occupant.id) % 100,
          sleeping: false,
          paperBag: false,
          airplaneEarsAmount: warning ? 0.55 : 0,
          stretchScaleX: 1,
          buttWiggleOffsetPx: warning ? Math.sin(timeSec * 28 + i) * 1.5 : 0,
          pawTucked: true,
          puffedUp: warning,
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
   * 巧妙利用猫垫区与棋盘区之间的留白带：
   * 优先显示交互微提示（如点睡猫/点暗洞/点第6锁垫）；其次显示新机关首遇极简轻胶囊（触发即淡出）。
   */
  private drawMidGapBanner(
    ctx: CanvasRenderingContext2D,
    layout: StageLayoutMetrics,
    nowMs: number
  ): void {
    let text: string | null = null;
    let accentHex = '#E06D1B';

    if (this.transientPill) {
      if (nowMs >= this.transientPill.untilMs) {
        this.transientPill = null;
      } else {
        text = this.transientPill.text;
        accentHex = '#FFB74D';
      }
    }

    if (!text && this.mechanicBanner) {
      text = this.mechanicBanner.text;
      accentHex =
        this.mechanicBanner.kind === 'sleep'
          ? '#9575CD'
          : this.mechanicBanner.kind === 'tunnel'
            ? '#FF8A65'
            : '#FFD54F';
    }

    if (!text) return;

    const midY = (layout.slotsRect.y + layout.slotsRect.h + layout.boardRect.y) * 0.5;
    ctx.save();
    ctx.font = '800 11px "PingFang SC", system-ui, sans-serif';
    const textW = ctx.measureText(text).width;
    const pillW = textW + 28;
    const pillH = 22;
    const px = (layout.cssWidth - pillW) * 0.5;
    const py = midY - pillH * 0.5;

    ctx.fillStyle = 'rgba(43, 33, 27, 0.88)';
    roundRectPath(ctx, px, py, pillW, pillH, 11);
    ctx.fill();

    // 左侧小圆点装饰标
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

  private drawBoardSection(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    layout: StageLayoutMetrics,
    nowMs: number,
    timeSec: number
  ): void {
    const { boardRect, cellSize, gridOriginX, gridOriginY } = layout;

    ctx.fillStyle = '#DFCDAE';
    ctx.strokeStyle = '#B89B72';
    ctx.lineWidth = 2.2;
    roundRectPath(ctx, boardRect.x, boardRect.y, boardRect.w, boardRect.h, 16);
    ctx.fill();
    ctx.stroke();

    for (let y = 0; y < state.rows; y++) {
      for (let x = 0; x < state.cols; x++) {
        const cx = gridOriginX + x * cellSize;
        const cy = gridOriginY + y * cellSize;
        ctx.fillStyle = (x + y) % 2 === 0 ? '#F7F0E2' : '#EFE5D2';
        roundRectPath(ctx, cx + 1.5, cy + 1.5, cellSize - 3, cellSize - 3, 7);
        ctx.fill();
      }
    }

    // 绘制猫隧道：强化出口方向脉动箭头 + ×0 木条封板态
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
        } else {
          const t = el / tapAnim.durationMs;
          tapShake = Math.sin(t * Math.PI * 5) * (1 - t) * 3.5;
        }
      }

      ctx.save();
      ctx.translate(center.x + tapShake, center.y);
      ctx.rotate(directionToAngle(tunnel.direction));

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
        // 待出猫发光双眸
        ctx.fillStyle = '#FFE082';
        ctx.beginPath();
        ctx.arc(r * 0.1, -4, 2.3, 0, Math.PI * 2);
        ctx.arc(r * 0.1, 4, 2.3, 0, Math.PI * 2);
        ctx.fill();

        // 清晰出口方向脉动小三角（位于 +X 朝向侧边缘，一目了然！）
        const arrowPulse = Math.sin(timeSec * 5.5) * 2 + (tapAnim ? 3 : 0);
        ctx.fillStyle = '#FFB74D';
        ctx.strokeStyle = '#2E1F14';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(r + 3.5 + arrowPulse, 0);
        ctx.lineTo(r - 4 + arrowPulse, -5.5);
        ctx.lineTo(r - 4 + arrowPulse, 5.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // 已吐空 ×0：斜交深棕木条封死洞口，明确提示“已空但仍为实体障碍”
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

      ctx.fillStyle = rem > 0 ? '#E65100' : '#78909C';
      roundRectPath(ctx, tx + cellSize - 24, ty + 2, 22, 16, 6);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`×${rem}`, tx + cellSize - 13, ty + 10);
    }

    const warning = isWarningState(state);
    const activeColor = state.boxes[state.activeBoxIndex]?.color;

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
        } else {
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
        } else {
          const t = elapsed / sleepShake.durationMs;
          sleepJiggle = Math.sin(t * Math.PI * 4) * (1 - t) * 4;
          midX += sleepJiggle;
        }
      }

      // 4/5 预警语义分流：同色且可直接入箱的救命猫画柔和翠绿安全光环，绝不套红边！
      const isSafeRescueCat =
        warning &&
        !cat.sleeping &&
        !cat.paperBag &&
        cat.color === activeColor &&
        checkForwardRayBlock(state, cat).clear;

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
      const showDangerPuff = warning && !cat.sleeping && !isSafeRescueCat;

      ctx.save();
      ctx.translate(midX, midY);
      ctx.rotate(directionToAngle(cat.direction));

      drawOrientedTrueCat(ctx, {
        breed: cat.color,
        bodyLengthPx: cat.length * cellSize - 8,
        bodyWidthPx: cellSize - 6,
        timeSec,
        phaseSeed,
        sleeping: cat.sleeping,
        paperBag: cat.paperBag,
        airplaneEarsAmount,
        stretchScaleX,
        buttWiggleOffsetPx: sleepJiggle * 0.4,
        pawTucked,
        puffedUp: showDangerPuff,
      });
      ctx.restore();

      if (cat.sleeping) {
        const zFloat = (timeSec * 18 + phaseSeed * 10) % 18;
        const zBoost = sleepShake ? 1.35 : 1;
        ctx.save();
        ctx.translate(headPx.x + 8, headPx.y - 8 - zFloat * 0.65);
        ctx.scale(zBoost, zBoost);
        ctx.fillStyle = '#4A3B7A';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.5;
        ctx.font = '900 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeText('Zzz', 0, 0);
        ctx.fillText('Zzz', 0, 0);
        ctx.restore();
      }
    }
  }

  private drawTutorialGuideOverlay(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    layout: StageLayoutMetrics,
    timeSec: number
  ): void {
    if (!this.tutorialTarget || state.status !== 'playing') return;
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
    let destY = layout.activeBoxRect.y + layout.activeBoxRect.h * 0.42;
    if (this.tutorialTarget.destination === 'slot') {
      const sIdx = this.tutorialTarget.slotIndex ?? state.slots.length;
      const sb = layout.slotBoxes[sIdx] ?? layout.slotBoxes[0]!;
      destX = sb.x + sb.w * 0.5;
      destY = sb.y + sb.h * 0.5;
    }

    ctx.lineCap = 'round';
    ctx.setLineDash([8, 7]);
    ctx.lineDashOffset = -timeSec * 52;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(headCenter.x, headCenter.y);
    ctx.quadraticCurveTo(ctrlX, ctrlY, destX, destY);
    ctx.stroke();

    ctx.strokeStyle = '#E06D1B';
    ctx.lineWidth = 3;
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
      const by = Math.max(layout.boardRect.y + 4, minY - 24);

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
    this.flyingAnims = this.flyingAnims.filter(
      (f) => nowMs - f.startTimeMs < f.durationMs
    );

    for (const f of this.flyingAnims) {
      const t = Math.max(0, (nowMs - f.startTimeMs) / f.durationMs);
      if (t < 0.28) {
        const wt = t / 0.28;
        const wiggle = Math.sin(wt * Math.PI * 4) * 5;
        ctx.save();
        ctx.translate(f.fromX, f.fromY);
        ctx.rotate(directionToAngle(f.direction));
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
        });
        ctx.restore();
      } else {
        const ft = (t - 0.28) / 0.72;
        const ease = 1 - Math.pow(1 - ft, 2.2);
        const cx = f.fromX + (f.toX - f.fromX) * ease;
        const cy =
          f.fromY + (f.toY - f.fromY) * ease - Math.sin(ft * Math.PI) * 26;
        const flyAngle = Math.atan2(f.toY - f.fromY, f.toX - f.fromX);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(flyAngle);
        const shrinkNearEnd = 1 - ft * 0.35;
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
          stretchScaleX: 1.3,
          buttWiggleOffsetPx: 0,
          pawTucked: false,
          puffedUp: false,
        });
        ctx.restore();
      }
    }
  }

  private drawDivingButts(ctx: CanvasRenderingContext2D, nowMs: number): void {
    this.divingAnims = this.divingAnims.filter(
      (d) => nowMs - d.startTimeMs < d.durationMs
    );

    for (const d of this.divingAnims) {
      if (nowMs < d.startTimeMs) continue;
      const p = (nowMs - d.startTimeMs) / d.durationMs;
      drawDivingCatButtWithPinkPaws(ctx, d.breed, d.x, d.y, 17, p);
    }
  }

  private drawComicFxLayer(ctx: CanvasRenderingContext2D, nowMs: number): void {
    this.comicFxAnims = this.comicFxAnims.filter(
      (fx) => nowMs - fx.startTimeMs < fx.durationMs
    );

    for (const fx of this.comicFxAnims) {
      if (nowMs < fx.startTimeMs) continue;
      const p = (nowMs - fx.startTimeMs) / fx.durationMs;
      drawComicVectorFx(ctx, fx.kind, fx.x, fx.y, p);
    }
  }
}
