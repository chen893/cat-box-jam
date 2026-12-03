import type { MapId } from '@goose-extract/core';
import { COPY_TITLES, type MinimapViewModel } from '@goose-extract/session';

const CANVAS_W = 320;
const CANVAS_H = 220;
const PAD = 16;

interface MinimapTransform {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly halfW: number;
  readonly halfD: number;
}

function getObstacleFill(kind: string): string {
  switch (kind) {
    case 'bus_teal':
      return '#3a8b86';
    case 'container_yellow':
      return '#c49032';
    case 'container_rust':
      return '#8e4432';
    case 'brick_wall':
      return '#834b3c';
    case 'concrete_wall':
    case 'gantry_pillar':
    case 'fuel_canopy':
      return '#6d737a';
    case 'pine_tree':
      return '#3e5e32';
    case 'campfire':
      return '#d97634';
    case 'sandbag':
    case 'cargo_stack':
      return '#8f7450';
    case 'chain_fence':
      return '#525b66';
    default:
      return '#636973';
  }
}

export interface MinimapViewElements {
  readonly overlay: HTMLElement;
  readonly title: HTMLElement;
  readonly btnClose: HTMLButtonElement;
  readonly canvas: HTMLCanvasElement;
}

export interface MinimapViewCallbacks {
  readonly onClose: () => void;
}

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required element #${id}`);
  }
  return el as T;
}

export function queryMinimapElements(): MinimapViewElements {
  return {
    overlay: getEl<HTMLElement>('minimap-overlay'),
    title: getEl<HTMLElement>('minimap-title'),
    btnClose: getEl<HTMLButtonElement>('btn-close-minimap'),
    canvas: getEl<HTMLCanvasElement>('minimap-canvas'),
  };
}

/**
 * On-demand translucent tactical minimap rendered with a single 2D <canvas>.
 * Static obstacle geometry is cached into an offscreen canvas keyed by mapId (zero 2nd Three.js camera!).
 */
export class MinimapView {
  private readonly el: MinimapViewElements;
  private readonly cb: MinimapViewCallbacks;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly staticCanvas: HTMLCanvasElement;
  private readonly staticCtx: CanvasRenderingContext2D | null;

  private open = false;
  private openedAtMs = -10000;
  private cachedMapId: MapId | null = null;
  private cachedWidth = 0;
  private cachedDepth = 0;
  private dpr = 1;
  private pulsePhase = 0;

  constructor(el: MinimapViewElements, cb: MinimapViewCallbacks) {
    this.el = el;
    this.cb = cb;

    this.el.title.textContent = COPY_TITLES.minimap;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.el.canvas.width = Math.round(CANVAS_W * this.dpr);
    this.el.canvas.height = Math.round(CANVAS_H * this.dpr);
    this.ctx = this.el.canvas.getContext('2d');

    this.staticCanvas = document.createElement('canvas');
    this.staticCanvas.width = this.el.canvas.width;
    this.staticCanvas.height = this.el.canvas.height;
    this.staticCtx = this.staticCanvas.getContext('2d');

    this.bindEvents();
  }

  public isOpen(): boolean {
    return this.open;
  }

  public setOpen(next: boolean): void {
    if (this.open === next) {
      return;
    }
    this.open = next;
    if (next) {
      this.openedAtMs = performance.now();
    }
    this.el.overlay.hidden = !next;
  }

  public invalidateCache(): void {
    this.cachedMapId = null;
  }

  public sync(vm: MinimapViewModel | null, dt: number): void {
    if (!this.open || vm === null) {
      if (this.open && vm === null) {
        this.setOpen(false);
      }
      return;
    }

    const ctx = this.ctx;
    if (!ctx) {
      return;
    }

    this.pulsePhase = (this.pulsePhase + Math.max(0, dt) * 2.8) % (Math.PI * 2);

    const tx = this.computeTransform(vm.width, vm.depth);
    if (
      this.cachedMapId !== vm.mapId ||
      this.cachedWidth !== vm.width ||
      this.cachedDepth !== vm.depth
    ) {
      this.rebuildStaticLayer(vm, tx);
    }

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.el.canvas.width, this.el.canvas.height);
    ctx.drawImage(this.staticCanvas, 0, 0);
    ctx.scale(this.dpr, this.dpr);

    // 1. Extraction points (emerald pulse ring + marker + live meter distance)
    const pulse = 0.5 + 0.5 * Math.sin(this.pulsePhase);
    ctx.font = '700 10px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < vm.extractions.length; i += 1) {
      const ex = vm.extractions[i]!;
      const sx = tx.offsetX + (ex.x + tx.halfW) * tx.scale;
      const sy = tx.offsetY + (ex.z + tx.halfD) * tx.scale;

      ctx.beginPath();
      ctx.arc(sx, sy, 6 + pulse * 3.5, 0, Math.PI * 2);
      ctx.strokeStyle = ex.active
        ? `rgba(79, 209, 139, ${(0.35 + 0.45 * (1 - pulse)).toFixed(2)})`
        : 'rgba(130, 145, 138, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = ex.active ? '#4fd18b' : '#7b8781';
      ctx.fillRect(sx - 3, sy - 3, 6, 6);
      ctx.strokeStyle = '#121814';
      ctx.lineWidth = 1;
      ctx.strokeRect(sx - 3, sy - 3, 6, 6);

      const label = `${ex.distanceMeters}m`;
      const alignRight = sx > CANVAS_W - 44;
      ctx.textAlign = alignRight ? 'right' : 'left';
      const lx = alignRight ? sx - 8 : sx + 8;
      ctx.fillStyle = 'rgba(14, 18, 22, 0.82)';
      const tw = ctx.measureText(label).width;
      ctx.fillRect(alignRight ? lx - tw - 3 : lx - 2, sy - 6.5, tw + 5, 13);
      ctx.fillStyle = ex.active ? '#9ef4c5' : '#9ca7a1';
      ctx.fillText(label, lx, sy + 0.5);
    }

    // 2. Vault doors (gold lock when locked, muted green when unlocked)
    for (let i = 0; i < vm.vaults.length; i += 1) {
      const v = vm.vaults[i]!;
      const vx = tx.offsetX + (v.x + tx.halfW) * tx.scale;
      const vy = tx.offsetY + (v.z + tx.halfD) * tx.scale;

      ctx.fillStyle = v.unlocked ? '#6da984' : '#f2c14e';
      ctx.strokeStyle = '#161412';
      ctx.lineWidth = 1.2;

      // Tiny padlock shackle + body
      ctx.beginPath();
      if (v.unlocked) {
        ctx.arc(vx + 1, vy - 3.5, 2.4, Math.PI, Math.PI * 1.85);
      } else {
        ctx.arc(vx, vy - 3.5, 2.4, Math.PI, 0);
      }
      ctx.strokeStyle = v.unlocked ? '#8ed4a7' : '#ffe082';
      ctx.lineWidth = 1.3;
      ctx.stroke();

      ctx.fillRect(vx - 3.5, vy - 2.5, 7, 5.5);
      ctx.strokeStyle = '#161412';
      ctx.lineWidth = 1;
      ctx.strokeRect(vx - 3.5, vy - 2.5, 7, 5.5);
    }

    // 3. Boss alert zones (red danger ring + skull dot + <=4 char boss name)
    ctx.font = '700 10px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    for (let i = 0; i < vm.bosses.length; i += 1) {
      const b = vm.bosses[i]!;
      const bx = tx.offsetX + (b.x + tx.halfW) * tx.scale;
      const by = tx.offsetY + (b.z + tx.halfD) * tx.scale;

      if (b.alive) {
        ctx.beginPath();
        ctx.arc(bx, by, 12 + pulse * 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(224, 62, 52, 0.16)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(240, 82, 68, 0.78)';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Compact skull/boss badge
        ctx.beginPath();
        ctx.arc(bx, by, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = '#e8483c';
        ctx.fill();
        ctx.strokeStyle = '#1b0c0c';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Eyes
        ctx.fillStyle = '#fff0ec';
        ctx.fillRect(bx - 2, by - 1, 1.3, 1.3);
        ctx.fillRect(bx + 0.7, by - 1, 1.3, 1.3);

        ctx.textAlign = 'center';
        const ny = by < 28 ? by + 16 : by - 14;
        const tw = ctx.measureText(b.name).width;
        ctx.fillStyle = 'rgba(28, 12, 14, 0.85)';
        ctx.fillRect(bx - tw * 0.5 - 3, ny - 6.5, tw + 6, 13);
        ctx.fillStyle = '#ffb4ab';
        ctx.fillText(b.name, bx, ny + 0.5);
      } else {
        ctx.strokeStyle = 'rgba(160, 166, 174, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(bx - 3.5, by - 3.5);
        ctx.lineTo(bx + 3.5, by + 3.5);
        ctx.moveTo(bx + 3.5, by - 3.5);
        ctx.lineTo(bx - 3.5, by + 3.5);
        ctx.stroke();
      }
    }

    // 4. Player facing cone & crisp arrow
    const px = tx.offsetX + (vm.playerX + tx.halfW) * tx.scale;
    const py = tx.offsetY + (vm.playerZ + tx.halfD) * tx.scale;
    const yaw = vm.playerYaw;

    // Facing FOV sector
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(yaw);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 22, -0.58, 0.58);
    ctx.closePath();
    const coneGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
    coneGrad.addColorStop(0, 'rgba(255, 236, 178, 0.42)');
    coneGrad.addColorStop(1, 'rgba(255, 236, 178, 0.02)');
    ctx.fillStyle = coneGrad;
    ctx.fill();

    // Player chevron arrow
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-4.5, -4.5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-4.5, 4.5);
    ctx.closePath();
    ctx.fillStyle = '#fff5d8';
    ctx.fill();
    ctx.strokeStyle = '#14161a';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  private computeTransform(width: number, depth: number): MinimapTransform {
    const safeW = Math.max(1, width);
    const safeD = Math.max(1, depth);
    const availW = CANVAS_W - PAD * 2;
    const availH = CANVAS_H - PAD * 2;
    const scale = Math.min(availW / safeW, availH / safeD);
    const drawnW = safeW * scale;
    const drawnH = safeD * scale;
    return {
      scale,
      offsetX: (CANVAS_W - drawnW) * 0.5,
      offsetY: (CANVAS_H - drawnH) * 0.5,
      halfW: safeW * 0.5,
      halfD: safeD * 0.5,
    };
  }

  private rebuildStaticLayer(vm: MinimapViewModel, tx: MinimapTransform): void {
    const sctx = this.staticCtx;
    if (!sctx) {
      return;
    }
    this.cachedMapId = vm.mapId;
    this.cachedWidth = vm.width;
    this.cachedDepth = vm.depth;

    sctx.save();
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, this.staticCanvas.width, this.staticCanvas.height);
    sctx.scale(this.dpr, this.dpr);

    // Outer tactical backdrop
    sctx.fillStyle = 'rgba(15, 18, 23, 0.92)';
    sctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Map bounds rectangle
    const mapX = tx.offsetX;
    const mapY = tx.offsetY;
    const mapW = vm.width * tx.scale;
    const mapH = vm.depth * tx.scale;

    sctx.fillStyle = 'rgba(28, 33, 40, 0.94)';
    sctx.fillRect(mapX, mapY, mapW, mapH);

    // Subtle tactical grid lines
    sctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    sctx.lineWidth = 1;
    const gridStep = 10 * tx.scale;
    if (gridStep >= 8) {
      sctx.beginPath();
      for (let gx = mapX + gridStep; gx < mapX + mapW - 1; gx += gridStep) {
        const px = Math.round(gx) + 0.5;
        sctx.moveTo(px, mapY);
        sctx.lineTo(px, mapY + mapH);
      }
      for (let gy = mapY + gridStep; gy < mapY + mapH - 1; gy += gridStep) {
        const py = Math.round(gy) + 0.5;
        sctx.moveTo(mapX, py);
        sctx.lineTo(mapX + mapW, py);
      }
      sctx.stroke();
    }

    // Static obstacles
    for (let i = 0; i < vm.obstacles.length; i += 1) {
      const o = vm.obstacles[i]!;
      const ox = tx.offsetX + (o.x - o.halfW + tx.halfW) * tx.scale;
      const oy = tx.offsetY + (o.z - o.halfD + tx.halfD) * tx.scale;
      const ow = Math.max(1.6, o.halfW * 2 * tx.scale);
      const oh = Math.max(1.6, o.halfD * 2 * tx.scale);

      sctx.fillStyle = getObstacleFill(o.kind);
      sctx.fillRect(ox, oy, ow, oh);
      if (ow >= 4 && oh >= 4) {
        sctx.strokeStyle = 'rgba(12, 14, 18, 0.65)';
        sctx.lineWidth = 0.75;
        sctx.strokeRect(ox, oy, ow, oh);
      }
    }

    // Crisp outer perimeter border
    sctx.strokeStyle = 'rgba(232, 169, 72, 0.42)';
    sctx.lineWidth = 1.2;
    sctx.strokeRect(mapX + 0.5, mapY + 0.5, mapW - 1, mapH - 1);

    sctx.restore();
  }

  private bindEvents(): void {
    const handleBackdropClose = (e: Event): void => {
      if (!this.open || e.target !== this.el.overlay) {
        return;
      }
      if (performance.now() - this.openedAtMs < 260) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      e.stopPropagation();
      this.cb.onClose();
    };

    this.el.overlay.addEventListener('pointerdown', handleBackdropClose);
    this.el.overlay.addEventListener('click', handleBackdropClose);

    this.el.btnClose.addEventListener('click', (e) => {
      e.stopPropagation();
      this.el.btnClose.blur();
      this.cb.onClose();
    });
  }
}
