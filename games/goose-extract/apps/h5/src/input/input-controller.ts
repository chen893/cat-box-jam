import type { PlayerInput, Vec2, WorldSnapshot } from '@goose-extract/core';
import type { AppScreen } from '@goose-extract/session';

const MOVE_STICK_RADIUS = 28;
const AIM_STICK_RADIUS = 34;
const MOVE_DEADZONE = 0.12;
const AIM_DEADZONE = 0.1;
const AIM_CANCEL_THRESHOLD = 0.14;
const AIM_PREAIM_THRESHOLD = 0.2;
const AIM_FIRE_THRESHOLD = 0.28;
const AUTO_FIRE_HOLD_MS = 120;
const AIM_ASSIST_MAX_DIST = 16;
const AIM_ASSIST_HALF_ANGLE_RAD = (30 * Math.PI) / 180;
const AIM_ASSIST_BLEND = 0.82;
const MOVE_FOLLOW_AIM_LERP = 0.28;
const MOVE_STICK_HALF_SIZE = 40;
const AIM_STICK_HALF_SIZE = 46;

export interface TouchAimGuideState {
  readonly active: boolean;
  readonly firing: boolean;
  readonly cancelled: boolean;
  readonly dirX: number;
  readonly dirZ: number;
  readonly lockedEnemyId: string | null;
}

interface StickOwner {
  readonly source: 'touch' | 'pointer';
  readonly id: number;
}

export interface InputControllerElements {
  readonly root: HTMLElement;
  readonly canvasHost: HTMLElement;
  readonly touchLayer: HTMLElement;
  readonly stickMove: HTMLElement;
  readonly stickMoveKnob: HTMLElement;
  readonly stickAim: HTMLElement;
  readonly stickAimKnob: HTMLElement;
  readonly btnRoll: HTMLButtonElement;
  readonly btnReload: HTMLButtonElement;
  readonly touchInteractBtn: HTMLButtonElement;
}

export interface InputControllerHooks {
  readonly screenToWorld: (clientX: number, clientY: number) => Vec2;
  readonly getSnapshot: () => WorldSnapshot;
  readonly getScreen: () => AppScreen;
  readonly isTitleCoverVisible: () => boolean;
  readonly isPaused: () => boolean;
  readonly isOverlayOpen: () => boolean;
  readonly onFirstUserGesture: () => void;
  readonly onTogglePause: () => void;
  readonly onToggleBag: () => void;
  readonly onToggleMinimap: () => void;
  readonly onCloseOverlay: () => void;
  readonly onInteract: () => void;
  readonly onQuickHeal: () => void;
  readonly onThrowGrenade: () => void;
  readonly onSettlementConfirm: () => void;
  readonly onTouchModeChange: (touchMode: boolean) => void;
  readonly onPointerChange: (x: number, y: number, inside: boolean) => void;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function isWeaponReady(snap: WorldSnapshot): boolean {
  return snap.player.fireCooldown <= 0.001 && !snap.player.reloading;
}

function trySetPointerCapture(el: EventTarget | null, pointerId: number): void {
  if (el && typeof (el as HTMLElement).setPointerCapture === 'function') {
    try {
      (el as HTMLElement).setPointerCapture(pointerId);
    } catch {
      // Synthetic PointerEvents or detached elements may reject pointer capture.
    }
  }
}

function tryReleasePointerCapture(el: EventTarget | null, pointerId: number): void {
  if (el && typeof (el as HTMLElement).releasePointerCapture === 'function') {
    try {
      if ((el as HTMLElement).hasPointerCapture?.(pointerId)) {
        (el as HTMLElement).releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore synthetic pointer capture release errors.
    }
  }
}

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required element #${id}`);
  }
  return el as T;
}

export function queryInputElements(): InputControllerElements {
  return {
    root: getEl<HTMLElement>('game-root'),
    canvasHost: getEl<HTMLElement>('canvas-host'),
    touchLayer: getEl<HTMLElement>('touch-layer'),
    stickMove: getEl<HTMLElement>('stick-move'),
    stickMoveKnob: getEl<HTMLElement>('stick-move-knob'),
    stickAim: getEl<HTMLElement>('stick-aim'),
    stickAimKnob: getEl<HTMLElement>('stick-aim-knob'),
    btnRoll: getEl<HTMLButtonElement>('btn-roll'),
    btnReload: getEl<HTMLButtonElement>('btn-reload'),
    touchInteractBtn: getEl<HTMLButtonElement>('touch-interact-btn'),
  };
}

export class InputController {
  private readonly el: InputControllerElements;
  private readonly hooks: InputControllerHooks;

  private initialized = false;
  private readonly keysDown = new Set<string>();
  private touchMode = false;
  private pointerX = 0;
  private pointerY = 0;
  private pointerInside = false;
  private hasSeenMouse = false;

  // PC firing state
  private mouseDown = false;
  private mousePointerId: number | null = null;
  private pendingTapFire = false;

  // One-shot action pulses
  private pendingRoll = false;
  private pendingReload = false;

  private moveOwner: StickOwner | null = null;
  private moveStartX = 0;
  private moveStartY = 0;
  private movePointerDragged = false;
  private moveOriginX = 0;
  private moveOriginY = 0;
  private moveStickX = 0;
  private moveStickZ = 0;

  private aimOwner: StickOwner | null = null;
  private aimStartX = 0;
  private aimStartY = 0;
  private aimPointerDragged = false;
  private aimOriginX = 0;
  private aimOriginY = 0;
  private aimDownTimeMs = 0;
  private aimPullRatio = 0;
  private aimDragged = false;
  private aimCrossedFire = false;
  private hasArmedAim = false;
  private aimCancelled = false;
  private aimAutoHoldActive = false;
  private aimRawDirX = 1;
  private aimRawDirZ = 0;
  private aimStickDirX = 1;
  private aimStickDirZ = 0;
  private aimStickFiring = false;
  private lockedEnemyId: string | null = null;

  private lastNativeTouchMs = -10000;
  private lastPointerOverlayCloseMs = -10000;

  private aimWorldX = 6;
  private aimWorldZ = 0;

  /**
   * Constructor MUST remain side-effect free: never trigger external callbacks
   * (such as onTouchModeChange -> syncUi) before the caller assigns `this.input`.
   * Call `init()` explicitly after assignment.
   */
  constructor(el: InputControllerElements, hooks: InputControllerHooks) {
    this.el = el;
    this.hooks = hooks;
  }

  public init(): void {
    if (this.initialized) {
      return;
    }
    this.initialized = true;

    const coarse =
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches) ||
      navigator.maxTouchPoints > 0;

    this.bindEvents();
    this.setTouchMode(coarse, false);
    if (!coarse) {
      this.pointerX = Math.round(window.innerWidth * 0.58);
      this.pointerY = Math.round(window.innerHeight * 0.48);
      this.pointerInside = true;
      this.hooks.onPointerChange(this.pointerX, this.pointerY, true);
    }
  }

  public isTouchMode(): boolean {
    return this.touchMode;
  }

  public isPointerInside(): boolean {
    return this.pointerInside;
  }

  public resetPointerInside(): void {
    this.mouseDown = false;
    this.mousePointerId = null;
    this.pendingTapFire = false;
    if (!this.touchMode) {
      if (!this.hasSeenMouse) {
        this.pointerX = Math.round(window.innerWidth * 0.58);
        this.pointerY = Math.round(window.innerHeight * 0.48);
      }
      this.pointerInside = true;
      this.hooks.onPointerChange(this.pointerX, this.pointerY, true);
    } else {
      this.pointerInside = false;
      this.hooks.onPointerChange(this.pointerX, this.pointerY, false);
    }
  }

  public getPointerPos(): { x: number; y: number } {
    return { x: this.pointerX, y: this.pointerY };
  }

  public requestReload(): void {
    this.pendingReload = true;
  }

  public resetAimFromPlayer(px: number, pz: number): void {
    this.aimWorldX = px + 6;
    this.aimWorldZ = pz;
    this.aimRawDirX = 1;
    this.aimRawDirZ = 0;
    this.aimStickDirX = 1;
    this.aimStickDirZ = 0;
    this.lockedEnemyId = null;
  }

  public getTouchAimGuide(): TouchAimGuideState | null {
    if (!this.touchMode || this.hooks.getScreen() !== 'raid') {
      return null;
    }
    if (
      this.hooks.isTitleCoverVisible() ||
      this.hooks.isPaused() ||
      this.hooks.isOverlayOpen() ||
      this.hooks.getSnapshot().phase !== 'playing'
    ) {
      return null;
    }
    if (this.aimOwner === null) {
      return null;
    }
    return {
      active: true,
      firing: this.aimStickFiring && !this.aimCancelled,
      cancelled: this.aimCancelled,
      dirX: this.aimStickDirX,
      dirZ: this.aimStickDirZ,
      lockedEnemyId: this.aimCancelled ? null : this.lockedEnemyId,
    };
  }

  public syncTouchLayout(): void {
    const screen = this.hooks.getScreen();
    const blocked =
      !this.touchMode ||
      this.hooks.isTitleCoverVisible() ||
      this.hooks.isPaused() ||
      this.hooks.isOverlayOpen() ||
      screen === 'settlement';

    this.el.touchLayer.hidden = blocked;
    if (blocked) {
      if (this.moveOwner !== null) {
        this.resetMoveStick();
      }
      if (this.aimOwner !== null) {
        this.resetAimStick(true);
      }
    }

    const showCombatControls = screen === 'raid';
    this.el.stickAim.hidden = !showCombatControls;
    this.el.btnRoll.hidden = !showCombatControls;
    this.el.btnReload.hidden = !showCombatControls;
  }

  public clearHeldInputs(): void {
    this.keysDown.clear();
    if (this.mousePointerId !== null) {
      tryReleasePointerCapture(this.el.canvasHost, this.mousePointerId);
    }
    this.mouseDown = false;
    this.mousePointerId = null;
    this.pendingTapFire = false;
    this.resetMoveStick();
    this.resetAimStick(true);
  }

  public buildInput(consumeEdges: boolean): PlayerInput {
    let moveX = 0;
    let moveZ = 0;

    if (!this.hooks.isTitleCoverVisible()) {
      if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) moveX -= 1;
      if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) moveX += 1;
      if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) moveZ -= 1;
      if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) moveZ += 1;

      if (moveX === 0 && moveZ === 0 && (this.moveStickX !== 0 || this.moveStickZ !== 0)) {
        moveX = this.moveStickX;
        moveZ = this.moveStickZ;
      }
    }

    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }

    const snap = this.hooks.getSnapshot();
    const p = snap.player;

    if (this.touchMode) {
      if (this.aimOwner !== null) {
        this.refreshActiveAimState(snap);
      } else {
        this.lockedEnemyId = null;
        if (len > MOVE_DEADZONE) {
          this.smoothTurnAimDir(moveX / len, moveZ / len, MOVE_FOLLOW_AIM_LERP);
        }
      }
      this.aimWorldX = p.x + this.aimStickDirX * 8;
      this.aimWorldZ = p.z + this.aimStickDirZ * 8;
    } else if (this.pointerInside) {
      // Single-pass coordinate projection: pass raw clientX/clientY directly
      const worldPt = this.hooks.screenToWorld(this.pointerX, this.pointerY);
      this.aimWorldX = worldPt.x;
      this.aimWorldZ = worldPt.z;
    } else {
      this.aimWorldX = p.x + Math.cos(p.aimYaw) * 6;
      this.aimWorldZ = p.z + Math.sin(p.aimYaw) * 6;
    }

    const canFire = this.canFireNow();
    const isHeldFire = this.touchMode ? this.aimStickFiring : this.mouseDown;

    // Never keep stale pendingTapFire when weapon is still on cooldown without held fire
    if (!isHeldFire && !isWeaponReady(snap)) {
      this.pendingTapFire = false;
    }

    const tapPulse =
      consumeEdges &&
      this.pendingTapFire &&
      canFire &&
      isWeaponReady(snap);

    const firing = canFire && (isHeldFire || tapPulse);

    const input: PlayerInput = {
      moveX,
      moveZ,
      aimX: this.aimWorldX,
      aimZ: this.aimWorldZ,
      firing,
      rollPressed: consumeEdges && !this.hooks.isTitleCoverVisible() ? this.pendingRoll : false,
      reloadPressed: consumeEdges && !this.hooks.isTitleCoverVisible() ? this.pendingReload : false,
      interactPressed: false,
      healPressed: false,
    };

    if (consumeEdges) {
      this.pendingRoll = false;
      this.pendingReload = false;
      this.pendingTapFire = false;
    }

    return input;
  }

  public dispose(): void {
    if (!this.initialized) {
      return;
    }
    this.initialized = false;
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    document.removeEventListener('mouseleave', this.handleDocumentMouseLeave);
    document.removeEventListener('gesturestart', this.handleGesturePrevent);
    document.removeEventListener('gesturechange', this.handleGesturePrevent);
    document.removeEventListener('gestureend', this.handleGesturePrevent);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointermove', this.handleWindowPointerMove);
    window.removeEventListener('pointerup', this.handleWindowPointerUp);
    window.removeEventListener('pointercancel', this.handleWindowPointerCancel);
    window.removeEventListener('lostpointercapture', this.handleWindowLostCapture);
    window.removeEventListener('mouseup', this.handleWindowMouseUp);
    window.removeEventListener('touchmove', this.handleWindowTouchMove);
    window.removeEventListener('touchend', this.handleWindowTouchEnd);
    window.removeEventListener('touchcancel', this.handleWindowTouchCancel);
    this.el.canvasHost.removeEventListener('touchstart', this.handleCanvasTouchStart);
    this.el.canvasHost.removeEventListener('pointerdown', this.handleCanvasPointerDown);
    this.el.canvasHost.removeEventListener('lostpointercapture', this.handleCanvasLostCapture);
    this.el.canvasHost.removeEventListener('pointerleave', this.handleCanvasPointerLeave);
    this.el.canvasHost.removeEventListener('contextmenu', this.handleContextMenu);
    this.el.stickMove.removeEventListener('touchstart', this.handleMoveStickTouchStart);
    this.el.stickMove.removeEventListener('pointerdown', this.handleMoveStickDown);
    this.el.stickAim.removeEventListener('touchstart', this.handleAimStickTouchStart);
    this.el.stickAim.removeEventListener('pointerdown', this.handleAimStickDown);
    this.el.btnRoll.removeEventListener('pointerdown', this.handleRollPress);
    this.el.btnReload.removeEventListener('pointerdown', this.handleReloadPress);
  }

  private bindEvents(): void {
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    document.addEventListener('mouseleave', this.handleDocumentMouseLeave);
    document.addEventListener('gesturestart', this.handleGesturePrevent, { passive: false });
    document.addEventListener('gesturechange', this.handleGesturePrevent, { passive: false });
    document.addEventListener('gestureend', this.handleGesturePrevent, { passive: false });
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('pointermove', this.handleWindowPointerMove);
    window.addEventListener('pointerup', this.handleWindowPointerUp);
    window.addEventListener('pointercancel', this.handleWindowPointerCancel);
    window.addEventListener('lostpointercapture', this.handleWindowLostCapture);
    window.addEventListener('mouseup', this.handleWindowMouseUp);

    // Native TouchEvents ({ passive: false }) for rock-solid multi-touch on iOS Safari & WeChat WebView
    window.addEventListener('touchmove', this.handleWindowTouchMove, { passive: false });
    window.addEventListener('touchend', this.handleWindowTouchEnd, { passive: false });
    window.addEventListener('touchcancel', this.handleWindowTouchCancel, { passive: false });

    this.el.canvasHost.addEventListener('touchstart', this.handleCanvasTouchStart, {
      passive: false,
    });
    this.el.canvasHost.addEventListener('pointerdown', this.handleCanvasPointerDown);
    this.el.canvasHost.addEventListener('lostpointercapture', this.handleCanvasLostCapture);
    this.el.canvasHost.addEventListener('pointerleave', this.handleCanvasPointerLeave);
    this.el.canvasHost.addEventListener('contextmenu', this.handleContextMenu);

    this.el.stickMove.addEventListener('touchstart', this.handleMoveStickTouchStart, {
      passive: false,
    });
    this.el.stickMove.addEventListener('pointerdown', this.handleMoveStickDown);
    this.el.stickAim.addEventListener('touchstart', this.handleAimStickTouchStart, {
      passive: false,
    });
    this.el.stickAim.addEventListener('pointerdown', this.handleAimStickDown);
    this.el.btnRoll.addEventListener('pointerdown', this.handleRollPress);
    this.el.btnReload.addEventListener('pointerdown', this.handleReloadPress);
  }

  private setTouchMode(enabled: boolean, notify = true): void {
    const unchanged =
      this.touchMode === enabled &&
      this.el.root.classList.contains('touch-mode') === enabled;
    if (unchanged) {
      return;
    }
    this.touchMode = enabled;
    this.el.root.classList.toggle('touch-mode', enabled);
    if (enabled) {
      this.pointerInside = false;
      this.mouseDown = false;
      this.mousePointerId = null;
    }
    this.syncTouchLayout();
    if (notify) {
      this.hooks.onTouchModeChange(enabled);
    }
  }

  private canFireNow(): boolean {
    return (
      this.hooks.getScreen() === 'raid' &&
      !this.hooks.isTitleCoverVisible() &&
      !this.hooks.isPaused() &&
      !this.hooks.isOverlayOpen() &&
      this.hooks.getSnapshot().phase === 'playing'
    );
  }

  private smoothTurnAimDir(targetX: number, targetZ: number, factor: number): void {
    const curYaw = Math.atan2(this.aimStickDirZ, this.aimStickDirX);
    const targetYaw = Math.atan2(targetZ, targetX);
    const diff = Math.atan2(Math.sin(targetYaw - curYaw), Math.cos(targetYaw - curYaw));
    const nextYaw = curYaw + diff * clamp(factor, 0, 1);
    this.aimStickDirX = Math.cos(nextYaw);
    this.aimStickDirZ = Math.sin(nextYaw);
    this.aimRawDirX = this.aimStickDirX;
    this.aimRawDirZ = this.aimStickDirZ;
  }

  private findNearestVisibleEnemy(
    snap: WorldSnapshot,
  ): { id: string; x: number; z: number } | null {
    const p = snap.player;
    let bestDist = AIM_ASSIST_MAX_DIST + 0.001;
    let bestId: string | null = null;
    let bestX = 0;
    let bestZ = 0;

    for (let i = 0; i < snap.enemies.length; i += 1) {
      const enemy = snap.enemies[i]!;
      if (!enemy.alive || !enemy.visibleToPlayer) {
        continue;
      }
      const dx = enemy.x - p.x;
      const dz = enemy.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.15 || dist > AIM_ASSIST_MAX_DIST || dist >= bestDist) {
        continue;
      }
      bestDist = dist;
      bestId = enemy.id;
      bestX = dx / dist;
      bestZ = dz / dist;
    }

    if (bestId === null) {
      return null;
    }
    return { id: bestId, x: bestX, z: bestZ };
  }

  private applySectorAimAssist(
    snap: WorldSnapshot,
    rawX: number,
    rawZ: number,
  ): { x: number; z: number; lockedEnemyId: string | null } {
    const p = snap.player;
    let bestAngle = AIM_ASSIST_HALF_ANGLE_RAD + 0.001;
    let bestSignedDiff = 0;
    let bestEnemyId: string | null = null;

    for (let i = 0; i < snap.enemies.length; i += 1) {
      const enemy = snap.enemies[i]!;
      if (!enemy.alive || !enemy.visibleToPlayer) {
        continue;
      }
      const dx = enemy.x - p.x;
      const dz = enemy.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.2 || dist > AIM_ASSIST_MAX_DIST) {
        continue;
      }
      const ex = dx / dist;
      const ez = dz / dist;
      const cross = rawX * ez - rawZ * ex;
      const dot = rawX * ex + rawZ * ez;
      const signedAngle = Math.atan2(cross, dot);
      const absAngle = Math.abs(signedAngle);
      if (absAngle <= AIM_ASSIST_HALF_ANGLE_RAD && absAngle < bestAngle) {
        bestAngle = absAngle;
        bestSignedDiff = signedAngle;
        bestEnemyId = enemy.id;
      }
    }

    if (bestEnemyId === null || bestAngle > AIM_ASSIST_HALF_ANGLE_RAD) {
      return { x: rawX, z: rawZ, lockedEnemyId: null };
    }

    const baseYaw = Math.atan2(rawZ, rawX);
    const assistedYaw = baseYaw + bestSignedDiff * AIM_ASSIST_BLEND;
    return {
      x: Math.cos(assistedYaw),
      z: Math.sin(assistedYaw),
      lockedEnemyId: bestEnemyId,
    };
  }

  private refreshActiveAimState(snap: WorldSnapshot): void {
    const canFire = this.canFireNow();

    // Drag-back-to-center safe cancel state: never fire while cancelled
    if (this.aimCancelled) {
      this.aimStickFiring = false;
      this.lockedEnemyId = null;
      this.el.stickAim.classList.remove('firing');
      this.el.stickAim.classList.add('cancelled');
      return;
    }

    // Un-dragged center hold / tap mode: auto-track nearest visible enemy (<= 16m)
    if (!this.aimDragged && this.aimPullRatio < AIM_PREAIM_THRESHOLD) {
      const nearest = this.findNearestVisibleEnemy(snap);
      if (nearest !== null) {
        this.aimStickDirX = nearest.x;
        this.aimStickDirZ = nearest.z;
        this.lockedEnemyId = nearest.id;
      } else {
        this.lockedEnemyId = null;
      }

      const heldMs = performance.now() - this.aimDownTimeMs;
      if (heldMs >= AUTO_FIRE_HOLD_MS && canFire) {
        if (!this.aimAutoHoldActive && isWeaponReady(snap)) {
          this.pendingTapFire = true;
        }
        this.aimAutoHoldActive = true;
        this.aimCrossedFire = true;
        this.hasArmedAim = true;
        this.aimStickFiring = true;
        this.el.stickAim.classList.add('firing');
      } else if (!canFire) {
        this.aimStickFiring = false;
        this.el.stickAim.classList.remove('firing');
      }
      return;
    }

    // Manual drag aim mode: continuously re-apply ±30° strong sector assist while held
    const assisted = this.applySectorAimAssist(snap, this.aimRawDirX, this.aimRawDirZ);
    this.aimStickDirX = assisted.x;
    this.aimStickDirZ = assisted.z;
    this.lockedEnemyId = assisted.lockedEnemyId;

    const shouldFire = this.aimPullRatio >= AIM_FIRE_THRESHOLD && canFire;
    if (shouldFire) {
      this.aimCrossedFire = true;
      this.hasArmedAim = true;
    }
    this.aimStickFiring = shouldFire;
    this.el.stickAim.classList.toggle('firing', shouldFire);
    this.el.stickAim.classList.remove('cancelled');
  }

  private startFloatingMoveStick(
    touchId: number,
    clientX: number,
    clientY: number,
    source: 'touch' | 'pointer',
  ): void {
    if (this.moveOwner !== null) {
      if (source === 'touch' && this.moveOwner.source === 'pointer' && !this.movePointerDragged) {
        this.moveOwner = { source: 'touch', id: touchId };
        this.updateMoveStick(clientX, clientY);
      }
      return;
    }
    if (
      this.hooks.isTitleCoverVisible() ||
      this.hooks.isPaused() ||
      this.hooks.getScreen() === 'settlement'
    ) {
      return;
    }
    if (this.hooks.isOverlayOpen()) {
      this.hooks.onCloseOverlay();
    }

    this.moveOwner = { source, id: touchId };
    this.moveStartX = clientX;
    this.moveStartY = clientY;
    this.movePointerDragged = false;

    const vw = Math.max(200, window.innerWidth);
    const vh = Math.max(200, window.innerHeight);
    this.moveOriginX = clamp(clientX, MOVE_STICK_HALF_SIZE + 8, vw * 0.5 - 16);
    this.moveOriginY = clamp(clientY, MOVE_STICK_HALF_SIZE + 44, vh - MOVE_STICK_HALF_SIZE - 8);

    this.el.stickMove.style.left = `${(this.moveOriginX - MOVE_STICK_HALF_SIZE).toFixed(1)}px`;
    this.el.stickMove.style.top = `${(this.moveOriginY - MOVE_STICK_HALF_SIZE).toFixed(1)}px`;
    this.el.stickMove.style.bottom = 'auto';
    this.el.stickMove.classList.add('floating-active');

    this.updateMoveStick(clientX, clientY);
  }

  private updateMoveStick(clientX: number, clientY: number): void {
    let dx = clientX - this.moveOriginX;
    let dy = clientY - this.moveOriginY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, MOVE_STICK_RADIUS);
    const ratio = clamped / MOVE_STICK_RADIUS;

    if (dist > 0.001) {
      dx = (dx / dist) * clamped;
      dy = (dy / dist) * clamped;
    }

    this.el.stickMoveKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;

    if (ratio < MOVE_DEADZONE) {
      this.moveStickX = 0;
      this.moveStickZ = 0;
    } else {
      if (this.hooks.isOverlayOpen()) {
        this.hooks.onCloseOverlay();
      }
      this.moveStickX = dx / MOVE_STICK_RADIUS;
      this.moveStickZ = dy / MOVE_STICK_RADIUS;
    }
  }

  private resetMoveStick(): void {
    this.moveOwner = null;
    this.movePointerDragged = false;
    this.moveStickX = 0;
    this.moveStickZ = 0;
    this.el.stickMoveKnob.style.transform = 'translate3d(0, 0, 0)';
    this.el.stickMove.classList.remove('floating-active');
    this.el.stickMove.style.left = '';
    this.el.stickMove.style.top = '';
    this.el.stickMove.style.bottom = '';
  }

  private isPointInsideActionButton(clientX: number, clientY: number, pad = 6): boolean {
    const buttons: readonly HTMLButtonElement[] = [
      this.el.btnRoll,
      this.el.btnReload,
      this.el.touchInteractBtn,
    ];
    for (let i = 0; i < buttons.length; i += 1) {
      const btn = buttons[i]!;
      if (btn.hidden) continue;
      const r = btn.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (
        clientX >= r.left - pad &&
        clientX <= r.right + pad &&
        clientY >= r.top - pad &&
        clientY <= r.bottom + pad
      ) {
        return true;
      }
    }
    return false;
  }

  private updateFloatingAimOcclusion(): void {
    const stickLeft = this.aimOriginX - AIM_STICK_HALF_SIZE - 8;
    const stickRight = this.aimOriginX + AIM_STICK_HALF_SIZE + 8;
    const stickTop = this.aimOriginY - AIM_STICK_HALF_SIZE - 26;
    const stickBottom = this.aimOriginY + AIM_STICK_HALF_SIZE + 8;

    const buttons: readonly HTMLButtonElement[] = [
      this.el.btnRoll,
      this.el.btnReload,
      this.el.touchInteractBtn,
    ];
    for (let i = 0; i < buttons.length; i += 1) {
      const btn = buttons[i]!;
      if (btn.hidden) {
        btn.classList.remove('touch-btn-occluded');
        continue;
      }
      const r = btn.getBoundingClientRect();
      const overlaps =
        r.width > 0 &&
        r.height > 0 &&
        r.left < stickRight &&
        r.right > stickLeft &&
        r.top < stickBottom &&
        r.bottom > stickTop;
      btn.classList.toggle('touch-btn-occluded', overlaps);
    }
  }

  private clearFloatingAimOcclusion(): void {
    this.el.btnRoll.classList.remove('touch-btn-occluded');
    this.el.btnReload.classList.remove('touch-btn-occluded');
    this.el.touchInteractBtn.classList.remove('touch-btn-occluded');
  }

  private startFloatingAimStick(
    touchId: number,
    clientX: number,
    clientY: number,
    source: 'touch' | 'pointer',
    fromStickEl = false,
  ): void {
    if (this.aimOwner !== null) {
      if (source === 'touch' && this.aimOwner.source === 'pointer' && !this.aimPointerDragged) {
        this.aimOwner = { source: 'touch', id: touchId };
        this.aimDownTimeMs = performance.now();
        this.updateAimStick(clientX, clientY);
      }
      return;
    }
    if (
      this.hooks.getScreen() !== 'raid' ||
      this.hooks.isTitleCoverVisible() ||
      this.hooks.isPaused()
    ) {
      return;
    }
    if (this.hooks.isOverlayOpen()) {
      this.hooks.onCloseOverlay();
      if (source === 'pointer') {
        this.lastPointerOverlayCloseMs = performance.now();
      }
      return;
    }
    if (!fromStickEl && this.isPointInsideActionButton(clientX, clientY, 6)) {
      return;
    }

    this.aimOwner = { source, id: touchId };
    this.aimStartX = clientX;
    this.aimStartY = clientY;
    this.aimPointerDragged = false;
    this.aimDownTimeMs = performance.now();
    this.aimPullRatio = 0;
    this.aimDragged = false;
    this.aimCrossedFire = false;
    this.hasArmedAim = false;
    this.aimCancelled = false;
    this.aimAutoHoldActive = false;
    this.aimStickFiring = false;

    const vw = Math.max(200, window.innerWidth);
    const vh = Math.max(200, window.innerHeight);
    this.aimOriginX = clamp(clientX, vw * 0.5 + 16, vw - AIM_STICK_HALF_SIZE - 8);
    this.aimOriginY = clamp(clientY, AIM_STICK_HALF_SIZE + 44, vh - AIM_STICK_HALF_SIZE - 8);

    this.el.stickAim.style.left = `${(this.aimOriginX - AIM_STICK_HALF_SIZE).toFixed(1)}px`;
    this.el.stickAim.style.top = `${(this.aimOriginY - AIM_STICK_HALF_SIZE).toFixed(1)}px`;
    this.el.stickAim.style.right = 'auto';
    this.el.stickAim.style.bottom = 'auto';
    this.el.stickAim.classList.remove('cancelled');
    this.el.stickAim.classList.add('floating-active', 'aiming');
    this.updateFloatingAimOcclusion();

    this.updateAimStick(clientX, clientY);
  }

  private updateAimStick(clientX: number, clientY: number): void {
    let dx = clientX - this.aimOriginX;
    let dy = clientY - this.aimOriginY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, AIM_STICK_RADIUS);
    const ratio = clamped / AIM_STICK_RADIUS;
    this.aimPullRatio = ratio;

    if (dist > 0.001) {
      dx = (dx / dist) * clamped;
      dy = (dy / dist) * clamped;
    }

    this.el.stickAimKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;

    const snap = this.hooks.getSnapshot();
    const canFire = this.canFireNow();

    if (ratio >= AIM_PREAIM_THRESHOLD) {
      this.hasArmedAim = true;
      this.aimCancelled = false;
    }

    // Dragged out into pre-aim zone (>= 0.20) and pulled back into center deadzone (< 0.14): safe cancel!
    if (this.hasArmedAim && ratio < AIM_CANCEL_THRESHOLD) {
      this.aimCancelled = true;
      this.aimStickFiring = false;
      this.pendingTapFire = false;
      this.lockedEnemyId = null;
      this.el.stickAim.classList.remove('firing');
      this.el.stickAim.classList.add('cancelled');
      return;
    }

    if (this.aimCancelled && ratio < AIM_PREAIM_THRESHOLD) {
      // Remain safely cancelled until pulled back into pre-aim/fire zone or released
      this.aimStickFiring = false;
      this.pendingTapFire = false;
      this.lockedEnemyId = null;
      this.el.stickAim.classList.remove('firing');
      this.el.stickAim.classList.add('cancelled');
      return;
    }

    this.el.stickAim.classList.remove('cancelled');

    if (ratio >= AIM_PREAIM_THRESHOLD) {
      this.aimDragged = true;
      this.aimAutoHoldActive = false;
    }

    if (!this.aimDragged && ratio < AIM_PREAIM_THRESHOLD) {
      // Un-dragged center zone: either pre-aim nearest enemy or hold >= 120ms for auto-lock rapid fire
      if (ratio >= AIM_DEADZONE && dist > 0.001) {
        const rawX = dx / clamped;
        const rawZ = dy / clamped;
        this.aimRawDirX = rawX;
        this.aimRawDirZ = rawZ;
      }
      this.refreshActiveAimState(snap);
      return;
    }

    if (ratio >= AIM_DEADZONE && dist > 0.001) {
      const rawX = dx / clamped;
      const rawZ = dy / clamped;
      this.aimRawDirX = rawX;
      this.aimRawDirZ = rawZ;
      const assisted = this.applySectorAimAssist(snap, rawX, rawZ);
      this.aimStickDirX = assisted.x;
      this.aimStickDirZ = assisted.z;
      this.lockedEnemyId = assisted.lockedEnemyId;
    }

    const shouldFire = ratio >= AIM_FIRE_THRESHOLD && canFire;
    if (shouldFire) {
      this.aimCrossedFire = true;
      this.hasArmedAim = true;
      if (!this.aimStickFiring && isWeaponReady(snap)) {
        this.pendingTapFire = true;
      }
    }
    this.aimStickFiring = shouldFire;
    this.el.stickAim.classList.toggle('firing', shouldFire);
  }

  private resetAimStick(forceCancelTap: boolean): void {
    if (forceCancelTap || !isWeaponReady(this.hooks.getSnapshot())) {
      this.pendingTapFire = false;
    }
    this.aimOwner = null;
    this.aimPointerDragged = false;
    this.aimPullRatio = 0;
    this.aimStickFiring = false;
    this.aimDragged = false;
    this.aimCrossedFire = false;
    this.hasArmedAim = false;
    this.aimCancelled = false;
    this.aimAutoHoldActive = false;
    this.lockedEnemyId = null;
    this.el.stickAimKnob.style.transform = 'translate3d(0, 0, 0)';
    this.el.stickAim.classList.remove('firing', 'aiming', 'floating-active', 'cancelled');
    this.el.stickAim.style.left = '';
    this.el.stickAim.style.top = '';
    this.el.stickAim.style.right = '';
    this.el.stickAim.style.bottom = '';
    this.clearFloatingAimOcclusion();
  }

  private isRecentNativeTouch(): boolean {
    return performance.now() - this.lastNativeTouchMs < 600;
  }

  private readonly handleGesturePrevent = (e: Event): void => {
    e.preventDefault();
  };

  private readonly handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly handleWindowBlur = (): void => {
    this.clearHeldInputs();
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearHeldInputs();
    }
  };

  private readonly handleDocumentMouseLeave = (): void => {
    if (!this.touchMode && !this.mouseDown) {
      this.pointerInside = false;
      this.hooks.onPointerChange(this.pointerX, this.pointerY, false);
    }
  };

  // =========================================================================
  // Native TouchEvent Multi-Touch Handlers (iOS Safari / WeChat WebView safe)
  // Strictly isolated by touch.identifier — never cancels another finger!
  // =========================================================================

  private readonly handleCanvasTouchStart = (e: TouchEvent): void => {
    this.lastNativeTouchMs = performance.now();
    this.hooks.onFirstUserGesture();

    if (this.hooks.isTitleCoverVisible()) {
      return;
    }

    e.preventDefault();
    this.setTouchMode(true);

    const halfWidth = window.innerWidth * 0.5;
    for (let i = 0; i < e.changedTouches.length; i += 1) {
      const t = e.changedTouches[i]!;
      if (t.clientX < halfWidth) {
        this.startFloatingMoveStick(t.identifier, t.clientX, t.clientY, 'touch');
      } else if (this.hooks.isOverlayOpen()) {
        this.hooks.onCloseOverlay();
      } else if (performance.now() - this.lastPointerOverlayCloseMs >= 80) {
        this.startFloatingAimStick(t.identifier, t.clientX, t.clientY, 'touch');
      }
    }
  };

  private readonly handleMoveStickTouchStart = (e: TouchEvent): void => {
    this.lastNativeTouchMs = performance.now();
    e.preventDefault();
    e.stopPropagation();
    this.hooks.onFirstUserGesture();
    this.setTouchMode(true);

    for (let i = 0; i < e.changedTouches.length; i += 1) {
      const t = e.changedTouches[i]!;
      this.startFloatingMoveStick(t.identifier, t.clientX, t.clientY, 'touch');
    }
  };

  private readonly handleAimStickTouchStart = (e: TouchEvent): void => {
    this.lastNativeTouchMs = performance.now();
    e.preventDefault();
    e.stopPropagation();
    this.hooks.onFirstUserGesture();
    this.setTouchMode(true);

    for (let i = 0; i < e.changedTouches.length; i += 1) {
      const t = e.changedTouches[i]!;
      this.startFloatingAimStick(t.identifier, t.clientX, t.clientY, 'touch', true);
    }
  };

  private readonly handleWindowTouchMove = (e: TouchEvent): void => {
    this.lastNativeTouchMs = performance.now();
    let handledStick = false;

    for (let i = 0; i < e.changedTouches.length; i += 1) {
      const t = e.changedTouches[i]!;
      if (this.moveOwner?.source === 'touch' && t.identifier === this.moveOwner.id) {
        this.updateMoveStick(t.clientX, t.clientY);
        handledStick = true;
      } else if (this.aimOwner?.source === 'touch' && t.identifier === this.aimOwner.id) {
        this.updateAimStick(t.clientX, t.clientY);
        handledStick = true;
      }
    }

    if (handledStick) {
      e.preventDefault();
    }
  };

  private readonly handleWindowTouchEnd = (e: TouchEvent): void => {
    this.lastNativeTouchMs = performance.now();

    for (let i = 0; i < e.changedTouches.length; i += 1) {
      const t = e.changedTouches[i]!;
      if (this.moveOwner?.source === 'touch' && t.identifier === this.moveOwner.id) {
        this.resetMoveStick();
      } else if (this.aimOwner?.source === 'touch' && t.identifier === this.aimOwner.id) {
        this.finishAimStickTapOrRelease();
      }
    }

    if (e.touches.length === 0) {
      if (this.moveOwner !== null) {
        this.resetMoveStick();
      }
      if (this.aimOwner !== null) {
        this.finishAimStickTapOrRelease();
      }
    }
  };

  private readonly handleWindowTouchCancel = (e: TouchEvent): void => {
    this.lastNativeTouchMs = performance.now();

    for (let i = 0; i < e.changedTouches.length; i += 1) {
      const t = e.changedTouches[i]!;
      if (this.moveOwner?.source === 'touch' && t.identifier === this.moveOwner.id) {
        this.resetMoveStick();
      } else if (this.aimOwner?.source === 'touch' && t.identifier === this.aimOwner.id) {
        this.resetAimStick(true);
      }
    }

    if (e.touches.length === 0) {
      if (this.moveOwner !== null) {
        this.resetMoveStick();
      }
      if (this.aimOwner !== null) {
        this.resetAimStick(true);
      }
    }
  };

  private readonly handleCanvasPointerDown = (e: PointerEvent): void => {
    this.hooks.onFirstUserGesture();

    if (this.hooks.isTitleCoverVisible()) {
      return;
    }

    if (e.pointerType === 'touch') {
      if (this.isRecentNativeTouch()) {
        return;
      }
      this.setTouchMode(true);
      if (e.clientX < window.innerWidth * 0.5) {
        e.preventDefault();
        this.startFloatingMoveStick(e.pointerId, e.clientX, e.clientY, 'pointer');
      } else {
        e.preventDefault();
        if (this.hooks.isOverlayOpen()) {
          this.hooks.onCloseOverlay();
          this.lastPointerOverlayCloseMs = performance.now();
        } else {
          this.startFloatingAimStick(e.pointerId, e.clientX, e.clientY, 'pointer');
        }
      }
      return;
    }

    this.setTouchMode(false);
    this.hasSeenMouse = true;
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
    this.pointerInside = true;
    this.hooks.onPointerChange(this.pointerX, this.pointerY, true);

    if (this.hooks.isPaused() || this.hooks.getScreen() === 'settlement') {
      return;
    }

    if (this.hooks.isOverlayOpen()) {
      this.hooks.onCloseOverlay();
      return;
    }

    if (e.button === 0 && this.canFireNow()) {
      this.mouseDown = true;
      this.mousePointerId = e.pointerId;
      trySetPointerCapture(this.el.canvasHost, e.pointerId);
      if (isWeaponReady(this.hooks.getSnapshot())) {
        this.pendingTapFire = true;
      }
    }
  };

  private readonly handleCanvasLostCapture = (e: PointerEvent): void => {
    if (e.pointerId === this.mousePointerId) {
      this.mouseDown = false;
      this.mousePointerId = null;
      this.pendingTapFire = false;
    }
  };

  private readonly handleCanvasPointerLeave = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      return;
    }
    if (!this.mouseDown && e.relatedTarget === null) {
      this.pointerInside = false;
      this.hooks.onPointerChange(this.pointerX, this.pointerY, false);
    }
  };

  private readonly handleMoveStickDown = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' && this.isRecentNativeTouch()) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    this.hooks.onFirstUserGesture();
    this.setTouchMode(true);
    this.startFloatingMoveStick(e.pointerId, e.clientX, e.clientY, 'pointer');
  };

  private readonly handleAimStickDown = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' && this.isRecentNativeTouch()) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    this.hooks.onFirstUserGesture();
    this.setTouchMode(true);
    this.startFloatingAimStick(e.pointerId, e.clientX, e.clientY, 'pointer', true);
  };

  private readonly handleRollPress = (e: PointerEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    this.hooks.onFirstUserGesture();
    this.setTouchMode(true);
    if (this.hooks.isOverlayOpen()) {
      this.hooks.onCloseOverlay();
    }
    this.pendingRoll = true;
  };

  private readonly handleReloadPress = (e: PointerEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    this.hooks.onFirstUserGesture();
    this.setTouchMode(true);
    this.pendingReload = true;
  };

  private readonly handleWindowPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      const ownsMove = this.moveOwner?.source === 'pointer' && e.pointerId === this.moveOwner.id;
      const ownsAim = this.aimOwner?.source === 'pointer' && e.pointerId === this.aimOwner.id;
      if (!ownsMove && !ownsAim) {
        if (!this.isRecentNativeTouch() && !this.touchMode) {
          this.setTouchMode(true);
        }
        return;
      }
      if (!this.touchMode) {
        this.setTouchMode(true);
      }
      if (ownsMove) {
        e.preventDefault();
        if (Math.hypot(e.clientX - this.moveStartX, e.clientY - this.moveStartY) > 6) {
          this.movePointerDragged = true;
        }
        this.updateMoveStick(e.clientX, e.clientY);
      } else if (ownsAim) {
        e.preventDefault();
        if (Math.hypot(e.clientX - this.aimStartX, e.clientY - this.aimStartY) > 6) {
          this.aimPointerDragged = true;
        }
        this.updateAimStick(e.clientX, e.clientY);
      }
      return;
    }

    if (this.touchMode) {
      this.setTouchMode(false);
    }
    this.hasSeenMouse = true;
    this.pointerX = e.clientX;
    this.pointerY = e.clientY;
    this.pointerInside = true;
    this.hooks.onPointerChange(this.pointerX, this.pointerY, true);
  };

  private readonly handleWindowPointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      if (this.moveOwner?.source === 'pointer' && e.pointerId === this.moveOwner.id) {
        this.resetMoveStick();
      } else if (this.aimOwner?.source === 'pointer' && e.pointerId === this.aimOwner.id) {
        this.finishAimStickTapOrRelease();
      }
      return;
    }

    if (e.pointerId === this.mousePointerId || e.pointerType === 'mouse') {
      this.mouseDown = false;
      this.mousePointerId = null;
      if (!isWeaponReady(this.hooks.getSnapshot())) {
        this.pendingTapFire = false;
      }
    }
  };

  private finishAimStickTapOrRelease(): void {
    const snap = this.hooks.getSnapshot();
    const cancelled = this.aimCancelled || this.hasArmedAim;
    const quickTapFire =
      !cancelled &&
      !this.aimCrossedFire &&
      !this.aimDragged &&
      !this.aimAutoHoldActive &&
      this.canFireNow() &&
      isWeaponReady(snap);
    if (quickTapFire) {
      const nearest = this.findNearestVisibleEnemy(snap);
      if (nearest !== null) {
        this.aimStickDirX = nearest.x;
        this.aimStickDirZ = nearest.z;
      }
      this.pendingTapFire = true;
    }
    this.resetAimStick(cancelled);
  }

  private readonly handleWindowPointerCancel = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      if (this.moveOwner?.source === 'pointer' && e.pointerId === this.moveOwner.id) {
        this.resetMoveStick();
      } else if (this.aimOwner?.source === 'pointer' && e.pointerId === this.aimOwner.id) {
        this.resetAimStick(true);
      }
      return;
    }

    if (e.pointerId === this.mousePointerId || e.pointerType === 'mouse') {
      this.mouseDown = false;
      this.mousePointerId = null;
      this.pendingTapFire = false;
    }
  };

  private readonly handleWindowLostCapture = (e: PointerEvent): void => {
    if (e.pointerId === this.mousePointerId) {
      this.mouseDown = false;
      this.mousePointerId = null;
      this.pendingTapFire = false;
    }
  };

  private readonly handleWindowMouseUp = (): void => {
    this.mouseDown = false;
    this.mousePointerId = null;
    if (!isWeaponReady(this.hooks.getSnapshot())) {
      this.pendingTapFire = false;
    }
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    this.hooks.onFirstUserGesture();
    const code = e.code;

    if (
      code === 'Space' ||
      code === 'Tab' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (this.hooks.isTitleCoverVisible()) {
      return;
    }

    const screen = this.hooks.getScreen();
    if (screen === 'settlement') {
      if (code === 'Enter' || code === 'Space') {
        this.hooks.onSettlementConfirm();
      }
      return;
    }

    if (code === 'Escape') {
      if (this.hooks.isOverlayOpen()) {
        this.hooks.onCloseOverlay();
      } else {
        this.hooks.onTogglePause();
      }
      return;
    }

    if (code === 'KeyP') {
      if (this.hooks.isOverlayOpen()) {
        this.hooks.onCloseOverlay();
      }
      this.hooks.onTogglePause();
      return;
    }

    if (this.hooks.isPaused()) {
      return;
    }

    if (screen === 'raid' && (code === 'Tab' || code === 'KeyB')) {
      this.mouseDown = false;
      this.hooks.onToggleBag();
      return;
    }

    if (screen === 'raid' && code === 'KeyM') {
      this.mouseDown = false;
      this.hooks.onToggleMinimap();
      return;
    }

    const isMoveKey =
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight';

    if (isMoveKey && this.hooks.isOverlayOpen()) {
      this.hooks.onCloseOverlay();
    }

    const firstPress = !this.keysDown.has(code);
    this.keysDown.add(code);

    if (!firstPress) {
      return;
    }

    if (code === 'Space') {
      if (this.hooks.isOverlayOpen()) {
        this.hooks.onCloseOverlay();
      }
      this.pendingRoll = true;
    } else if (code === 'KeyR' && screen === 'raid') {
      this.pendingReload = true;
    } else if (code === 'KeyE') {
      if (this.hooks.isOverlayOpen()) {
        this.hooks.onCloseOverlay();
      } else {
        this.hooks.onInteract();
      }
    } else if ((code === 'KeyH' || code === 'Digit2') && screen === 'raid') {
      this.hooks.onQuickHeal();
    } else if (code === 'KeyG' && screen === 'raid' && !this.hooks.isOverlayOpen()) {
      this.hooks.onThrowGrenade();
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };
}
