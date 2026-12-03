import { GooseAudioEngine } from '@goose-extract/audio';
import type { MapDef, MapId, PlayerInput, SimEvent, WeaponId, WorldSnapshot } from '@goose-extract/core';
import {
  ADAPTIVE_QUALITY_FPS_THRESHOLD,
  ADAPTIVE_QUALITY_HOLD_SEC,
  GooseRenderer,
  type AimGuideOptions,
  type OffscreenCanvasLike,
  type RenderQualityTier,
} from '@goose-extract/render';
import {
  COPY_BUTTONS,
  COPY_SHARE,
  GooseSessionController,
  createRollingOpIdGenerator,
} from '@goose-extract/session';
import {
  WxRuntimeMonitors,
  createWxAudioPlatform,
  createWxRenderPlatform,
  createWxStorageAdapter,
  ensureWxCanvasEventShim,
  ensureWxGlobalAnimationShim,
  logWxRuntimeError,
  readWxEnvInfo,
  registerWxNativeShare,
  resolveWxGlobalRoot,
  type WxMinigameApi,
  type WxTouch,
  type WxTouchEvent,
  type WxWindowResizeEvent,
} from './wx-host.ts';
import {
  WxHudCanvas,
  type WxCritFlashVisual,
  type WxDamageArcVisual,
  type WxDamageFloatVisual,
  type WxExtractionDirVisual,
  type WxHudCommand,
  type WxHudLayoutSnapshot,
  type WxStickVisual,
} from './wx-hud-canvas.ts';

export interface WechatTouchAimGuide {
  readonly active: boolean;
  readonly firing: boolean;
  readonly dirX: number;
  readonly dirZ: number;
  readonly lockedEnemyId: string | null;
  readonly cancelled?: boolean;
  readonly weaponId?: WeaponId;
  readonly spreadDeg?: number;
}

export interface WechatRendererLike {
  rebuildMap(map: MapDef): void;
  resize(width: number, height: number, dpr: number): void;
  sync(snapshot: WorldSnapshot, events: readonly SimEvent[], dt: number): void;
  render(): void;
  setHudOverlayCanvas(canvas: OffscreenCanvasLike | null): void;
  markHudOverlayDirty(): void;
  setTouchAimGuide?: (state: WechatTouchAimGuide | null) => void;
  setAimGuide?: (enabled: boolean, options?: AimGuideOptions) => void;
  getQualityTier?: () => RenderQualityTier;
  updateAdaptiveQuality?: (
    dtSec: number,
    activeRaid: boolean,
    measuredFps?: number,
  ) => RenderQualityTier;
  worldToScreen(wx: number, wy: number, wz: number): { x: number; y: number; visible: boolean };
  dispose(): void;
}

export interface WechatGameRuntimeOptions {
  readonly headless?: boolean;
  readonly renderer?: WechatRendererLike;
  readonly initialSeed?: number;
  readonly initialScreen?: 'hideout' | 'raid';
  readonly autoStartLoop?: boolean;
  readonly now?: () => number;
  readonly nowWallMs?: () => number;
}

export interface WechatGameRuntime {
  readonly session: GooseSessionController;
  readonly audio: GooseAudioEngine;
  readonly hud: WxHudCanvas;
  readonly monitors: WxRuntimeMonitors;
  stepFrame(dt: number): void;
  handleTouchStart(touches: readonly WxTouch[], changedTouches?: readonly WxTouch[]): void;
  handleTouchMove(touches: readonly WxTouch[], changedTouches?: readonly WxTouch[]): void;
  handleTouchEnd(touches: readonly WxTouch[], changedTouches?: readonly WxTouch[]): void;
  handleTouchCancel(touches: readonly WxTouch[], changedTouches?: readonly WxTouch[]): void;
  getLastHudLayout(): WxHudLayoutSnapshot;
  getQualityTier(): RenderQualityTier;
  isMinimapOpen(): boolean;
  dispose(): void;
}

interface InternalDamageFloat {
  id: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  offsetX: number;
  risePx: number;
  vy: number;
  text: string;
  crit: boolean;
  age: number;
  maxAge: number;
}

const STICK_RADIUS = 38;
const COMPACT_STICK_RADIUS = 33;
const COMPACT_VIEWPORT_MAX_W = 720;
const MOVE_DEADZONE = 0.12;
const AIM_DEADZONE = 0.1;
const AIM_PREAIM_CANCEL_ARM_THRESHOLD = 0.2;
const AIM_DRAG_THRESHOLD = 0.24;
const AIM_FIRE_THRESHOLD = 0.28;
const AIM_CANCEL_RETURN_THRESHOLD = 0.14;
const AUTO_FIRE_HOLD_SEC = 0.12;
const AIM_ASSIST_MAX_DIST = 16;
const AIM_ASSIST_HALF_ANGLE_RAD = (30 * Math.PI) / 180;
const AIM_ASSIST_BLEND = 0.82;
const MOVE_FOLLOW_TURN_RATE = 18;
const MOVE_CLOSE_LOOT_THRESHOLD = 0.25;
const DAMAGE_ARC_DURATION_SEC = 0.38;
const MAX_DAMAGE_FLOATS = 16;
const ECON_OP_WINDOW_MS = 320;
let launchNonceSeq = 0;

function computeStickRadius(viewportWidth: number): number {
  return viewportWidth <= COMPACT_VIEWPORT_MAX_W ? COMPACT_STICK_RADIUS : STICK_RADIUS;
}

function smoothTurnDir(
  curX: number,
  curZ: number,
  targetX: number,
  targetZ: number,
  factor: number,
): { x: number; z: number } {
  const curYaw = Math.atan2(curZ, curX);
  const targetYaw = Math.atan2(targetZ, targetX);
  const diff = Math.atan2(Math.sin(targetYaw - curYaw), Math.cos(targetYaw - curYaw));
  const nextYaw = curYaw + diff * clamp(factor, 0, 1);
  return { x: Math.cos(nextYaw), z: Math.sin(nextYaw) };
}

function findNearestVisibleEnemy(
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

function applySectorAimAssist(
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

function createHeadlessRendererStub(): WechatRendererLike {
  return {
    rebuildMap(): void {},
    resize(): void {},
    sync(): void {},
    render(): void {},
    setHudOverlayCanvas(): void {},
    markHudOverlayDirty(): void {},
    setTouchAimGuide(): void {},
    setAimGuide(): void {},
    worldToScreen(): { x: number; y: number; visible: boolean } {
      return { x: 0, y: 0, visible: false };
    },
    dispose(): void {},
  };
}

function createIdleStick(radius = STICK_RADIUS): WxStickVisual {
  return {
    active: false,
    originX: 0,
    originY: 0,
    knobX: 0,
    knobY: 0,
    radius,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function extractTouchCoords(t: WxTouch): { x: number; y: number } {
  const x = Number.isFinite(t.clientX) ? t.clientX : t.pageX ?? 0;
  const y = Number.isFinite(t.clientY) ? t.clientY : t.pageY ?? 0;
  return { x, y };
}

export function createWechatGameRuntime(
  wxApi: WxMinigameApi,
  options: WechatGameRuntimeOptions = {},
): WechatGameRuntime {
  const headless = options.headless === true;
  const storage = createWxStorageAdapter(wxApi);
  const renderPlatform = createWxRenderPlatform(wxApi);
  const audioPlatform = createWxAudioPlatform(wxApi);

  const session = new GooseSessionController({
    storage,
    initialSeed: options.initialSeed,
    initialScreen: options.initialScreen ?? 'hideout',
  });

  const audio = new GooseAudioEngine(audioPlatform);
  audio.setMuted(session.getProfile().muted);
  audio.setMediaUrls({
    hideoutBgm: 'assets/bgm-hideout.mp3',
    raidBgm: 'assets/bgm-raid.mp3',
    extractSfx: 'assets/sfx-extract.mp3',
  });

  const initialEnv = readWxEnvInfo(wxApi);
  const metrics = {
    width: initialEnv.windowWidth,
    height: initialEnv.windowHeight,
    dpr: Math.max(1, Math.min(initialEnv.pixelRatio || 1, 2)),
    offsetLeft: 0,
    offsetTop: 0,
  };
  const menuRect =
    typeof wxApi.getMenuButtonBoundingClientRect === 'function'
      ? wxApi.getMenuButtonBoundingClientRect()
      : null;

  ensureWxGlobalAnimationShim(wxApi);
  const mainCanvas = ensureWxCanvasEventShim(wxApi.createCanvas());
  mainCanvas.width = Math.floor(metrics.width * metrics.dpr);
  mainCanvas.height = Math.floor(metrics.height * metrics.dpr);

  const renderer: WechatRendererLike =
    options.renderer ??
    (headless
      ? createHeadlessRendererStub()
      : new GooseRenderer(
          {
            canvas: mainCanvas,
            width: metrics.width,
            height: metrics.height,
            dpr: metrics.dpr,
            platform: renderPlatform,
          },
          session.getWorld().map,
        ));

  const hud = new WxHudCanvas(
    (w, h) => renderPlatform.createOffscreenCanvas(w, h),
    metrics.width,
    metrics.height,
    metrics.dpr,
    menuRect,
    initialEnv.safeArea,
  );
  renderer.setHudOverlayCanvas(hud.getCanvas());
  const monitors = new WxRuntimeMonitors(wxApi, {
    isInRaid: () => session.getScreen() === 'raid',
  });
  const disposeShare = registerWxNativeShare(wxApi, COPY_SHARE);

  let disposed = false;
  let rafId: number | null = null;
  const nowFn = options.now ?? (() => renderPlatform.now());
  let lastFrameMs = nowFn();
  let pendingWallDtSec: number | null = null;
  let smoothedFps = 60;
  let runtimeQualityTier: RenderQualityTier = 'high';
  let lowFpsAccumSec = 0;
  let currentStickRadius = computeStickRadius(metrics.width);
  let lastMapId: MapId = session.getWorld().getMapId();
  let lastBgmMode: 'hideout' | 'raid' | null | undefined = undefined;
  let audioUnlocked = false;
  let bagOnlyOpen = false;
  let minimapOpen = false;

  // Dual-thumb touch state
  let moveTouchId: number | null = null;
  let aimTouchId: number | null = null;
  let moveStick: WxStickVisual = createIdleStick(currentStickRadius);
  let aimStick: WxStickVisual = createIdleStick(currentStickRadius);
  let moveX = 0;
  let moveZ = 0;
  let aimRawDirX = 1;
  let aimRawDirZ = 0;
  let aimDirX = 1;
  let aimDirZ = 0;
  let aimPullRatio = 0;
  let aimDragged = false;
  let aimArmedCancel = false;
  let aimCrossedFire = false;
  let aimCancelled = false;
  let aimAutoHoldActive = false;
  let aimHoldSec = 0;
  let lockedEnemyId: string | null = null;
  let stickFiring = false;
  let pendingTapFire = false;

  // One-frame action pulses
  let pulseRoll = false;
  let pulseReload = false;
  let pulseInteract = false;
  let pulseHeal = false;

  // Transient combat HUD visuals
  let critFlash: WxCritFlashVisual | null = null;
  let damageArc: WxDamageArcVisual | null = null;
  let nextDamageFloatId = 1;
  let damageFloats: InternalDamageFloat[] = [];

  // P1-05: Overlay generation & touch ownership tracking to block same-batch multi-touch bleed
  type TouchOwnerKind = 'move' | 'aim' | 'ui';
  interface TouchOwnership {
    readonly owner: TouchOwnerKind;
    readonly generation: number;
  }
  const touchOwners = new Map<number, TouchOwnership>();
  let overlayGeneration = 0;

  function computeOverlayStateKey(): string {
    const hudVm = session.getHudViewModel();
    const hideoutVm = session.getHideoutOverlayViewModel();
    return [
      hudVm.screen,
      hudVm.titleCoverVisible ? 'T' : '0',
      hudVm.paused ? 'P' : '0',
      minimapOpen ? 'M' : '0',
      bagOnlyOpen ? 'B' : '0',
      hudVm.openContainerId ?? '',
      hideoutVm?.kind ?? '',
    ].join('|');
  }

  let lastOverlayStateKey = computeOverlayStateKey();

  function syncOverlayGeneration(): boolean {
    const nextKey = computeOverlayStateKey();
    if (nextKey !== lastOverlayStateKey) {
      lastOverlayStateKey = nextKey;
      overlayGeneration += 1;
      return true;
    }
    return false;
  }

  // P1-01: Rolling 320ms opId generator immune to modulo bucket boundaries & cold-restart collisions
  launchNonceSeq += 1;
  const bootWallMs = options.nowWallMs ? options.nowWallMs() : renderPlatform.nowWallMs();
  const bootProfile = session.getProfile();
  const sessionNonce = `wx_${Math.max(0, Math.floor(bootWallMs)).toString(36)}_${bootProfile.nextRunSeq ?? 0}_${launchNonceSeq}`;
  const econOpIds = createRollingOpIdGenerator(sessionNonce, ECON_OP_WINDOW_MS);

  function makeEconOpId(actionKey: string): string {
    return econOpIds.next(actionKey, Math.max(0, nowFn()));
  }

  function releaseMoveStick(): void {
    if (moveTouchId !== null) {
      touchOwners.delete(moveTouchId);
    }
    moveTouchId = null;
    moveStick = createIdleStick(currentStickRadius);
    moveX = 0;
    moveZ = 0;
  }

  function releaseAimStick(cancelled: boolean): void {
    if (aimTouchId !== null) {
      touchOwners.delete(aimTouchId);
    }
    if (
      !cancelled &&
      !aimCancelled &&
      !aimDragged &&
      !aimArmedCancel &&
      !aimCrossedFire &&
      !aimAutoHoldActive &&
      session.getScreen() === 'raid'
    ) {
      const nearest = findNearestVisibleEnemy(session.getWorld().getSnapshot());
      if (nearest !== null) {
        aimDirX = nearest.x;
        aimDirZ = nearest.z;
      }
      pendingTapFire = true;
    }
    aimTouchId = null;
    aimStick = createIdleStick(currentStickRadius);
    aimPullRatio = 0;
    aimDragged = false;
    aimArmedCancel = false;
    aimCrossedFire = false;
    aimCancelled = false;
    aimAutoHoldActive = false;
    aimHoldSec = 0;
    lockedEnemyId = null;
    stickFiring = false;
  }

  function resetTouchInputs(): void {
    touchOwners.clear();
    moveTouchId = null;
    aimTouchId = null;
    moveStick = createIdleStick(currentStickRadius);
    aimStick = createIdleStick(currentStickRadius);
    moveX = 0;
    moveZ = 0;
    aimPullRatio = 0;
    aimDragged = false;
    aimArmedCancel = false;
    aimCrossedFire = false;
    aimCancelled = false;
    aimAutoHoldActive = false;
    aimHoldSec = 0;
    lockedEnemyId = null;
    stickFiring = false;
    pendingTapFire = false;
    renderer.setTouchAimGuide?.(null);
    renderer.setAimGuide?.(false, undefined);
  }

  function syncMapIfChanged(): void {
    const currentMap = session.getWorld().map;
    if (currentMap.id !== lastMapId) {
      lastMapId = currentMap.id;
      bagOnlyOpen = false;
      minimapOpen = false;
      critFlash = null;
      damageArc = null;
      damageFloats = [];
      resetTouchInputs();
      syncOverlayGeneration();
      renderer.rebuildMap(currentMap);
    }
  }

  function processCombatEvents(events: readonly SimEvent[]): void {
    const layout = hud.getLastLayout();
    const minFloatY = Math.ceil(layout.height * 0.165) + 8;
    const maxFloatY = Math.max(minFloatY, layout.height - 68);

    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i]!;
      if (ev.type === 'hit_enemy' && ev.isPlayer) {
        const proj = renderer.worldToScreen(ev.x, 1.12, ev.z);
        if (proj.visible && ev.crit) {
          const safeX = clamp(proj.x, 28, layout.width - 28);
          const safeY = clamp(proj.y, minFloatY, maxFloatY);
          critFlash = { x: safeX, y: safeY, alpha: 1.0 };
        }
        const dmgNum = Math.max(1, Math.round(ev.damage));
        if (damageFloats.length >= MAX_DAMAGE_FLOATS) {
          damageFloats.shift();
        }
        damageFloats.push({
          id: nextDamageFloatId,
          worldX: ev.x,
          worldY: 1.12,
          worldZ: ev.z,
          offsetX: ((nextDamageFloatId % 3) - 1) * 6,
          risePx: 0,
          vy: ev.crit ? -38 : -28,
          text: ev.crit ? `${dmgNum}!` : String(dmgNum),
          crit: ev.crit,
          age: 0,
          maxAge: ev.crit ? 0.68 : 0.52,
        });
        nextDamageFloatId += 1;
      } else if (ev.type === 'barrel_exploded' || ev.type === 'grenade_exploded') {
        // P2-8: World-anchored explosion boom float using single copy table source
        if (damageFloats.length >= MAX_DAMAGE_FLOATS) {
          damageFloats.shift();
        }
        damageFloats.push({
          id: nextDamageFloatId,
          worldX: ev.x,
          worldY: 1.35,
          worldZ: ev.z,
          offsetX: 0,
          risePx: 0,
          vy: -42,
          text: COPY_BUTTONS.boom,
          crit: true,
          age: 0,
          maxAge: 0.72,
        });
        nextDamageFloatId += 1;
      } else if (ev.type === 'hit_player') {
        const fromX = typeof ev.fromX === 'number' ? ev.fromX : ev.x;
        const fromZ = typeof ev.fromZ === 'number' ? ev.fromZ : ev.z;
        const dx = fromX - ev.x;
        const dz = fromZ - ev.z;
        const angleRad = Math.hypot(dx, dz) > 0.001 ? Math.atan2(dz, dx) : 0;
        damageArc = { angleRad, alpha: 1.0 };
      }
    }
  }

  function flushImmediateEvents(): void {
    const events = session.drainEvents();
    if (events.length === 0) return;
    const snap = session.getWorld().getSnapshot();
    audio.handleEvents(events, snap.player.x, snap.player.z);
    processCombatEvents(events);
    renderer.sync(snap, events, 0);
  }

  function computeExtractionDir(
    hudVm: ReturnType<GooseSessionController['getHudViewModel']>,
    snap: WorldSnapshot,
    viewW: number,
    viewH: number,
  ): WxExtractionDirVisual | null {
    const ext = hudVm.nearestExtraction;
    if (!ext || hudVm.screen !== 'raid') {
      return null;
    }
    const proj = renderer.worldToScreen(ext.worldX, 0.35, ext.worldZ);
    if (proj.visible) {
      const margin = 28;
      const inView =
        proj.x >= margin &&
        proj.x <= viewW - margin &&
        proj.y >= Math.ceil(viewH * 0.16) &&
        proj.y <= viewH - 64;
      return {
        dx: proj.x - viewW * 0.5,
        dy: proj.y - viewH * 0.5,
        distanceMeters: ext.distanceMeters,
        onScreen: inView,
      };
    }
    // Fallback to world-space top-down delta when headless renderer returns invisible
    return {
      dx: ext.worldX - snap.player.x,
      dy: ext.worldZ - snap.player.z,
      distanceMeters: ext.distanceMeters,
      onScreen: ext.distanceMeters < 3.5,
    };
  }

  function buildDamageFloatVisuals(): readonly WxDamageFloatVisual[] {
    if (damageFloats.length === 0) return [];
    const layout = hud.getLastLayout();
    const minFloatY = Math.ceil(layout.height * 0.165) + 8;
    const maxFloatY = Math.max(minFloatY, layout.height - 68);
    const out: WxDamageFloatVisual[] = [];
    for (let i = 0; i < damageFloats.length; i += 1) {
      const f = damageFloats[i]!;
      const ratio = 1 - f.age / f.maxAge;
      if (ratio <= 0.02) continue;
      // P2-8: Project world position every frame so floats track camera movement
      const proj = renderer.worldToScreen(f.worldX, f.worldY, f.worldZ);
      if (!proj.visible) continue;
      const sx = clamp(proj.x + f.offsetX, 28, layout.width - 28);
      const sy = clamp(proj.y + f.risePx, minFloatY, maxFloatY);
      out.push({
        id: f.id,
        x: sx,
        y: sy,
        text: f.text,
        crit: f.crit,
        alpha: Math.min(1, ratio * 1.4),
      });
    }
    return out;
  }

  function syncBgmMode(
    hudVm: ReturnType<GooseSessionController['getHudViewModel']>,
  ): void {
    const mode: 'hideout' | 'raid' | null = hudVm.paused
      ? null
      : hudVm.screen === 'raid'
        ? 'raid'
        : hudVm.screen === 'hideout'
          ? 'hideout'
          : null;
    if (mode === lastBgmMode) return;
    lastBgmMode = mode;
    audio.setBgmMode(mode);
  }

  function renderHud(force = false): void {
    const hudVm = session.getHudViewModel();
    syncBgmMode(hudVm);
    const snap = session.getWorld().getSnapshot();
    const layout = hud.getLastLayout();

    if (hudVm.screen !== 'raid') {
      minimapOpen = false;
    }

    const lootVm =
      hudVm.screen === 'raid' && (bagOnlyOpen || hudVm.openContainerId !== null)
        ? session.getLootOverlayViewModel(bagOnlyOpen && hudVm.openContainerId === null)
        : null;
    const minimapVm =
      minimapOpen && hudVm.screen === 'raid' && lootVm === null && !hudVm.paused
        ? session.getMinimapViewModel()
        : null;
    const hideoutVm = session.getHideoutOverlayViewModel();
    const settlementVm = session.getSettlementViewModel();
    const extractionDir = computeExtractionDir(hudVm, snap, layout.width, layout.height);
    const playerOverhead =
      hudVm.screen === 'raid' && snap.player.alive
        ? renderer.worldToScreen(snap.player.x, 1.95, snap.player.z)
        : null;

    const dirty = hud.render(
      {
        hud: hudVm,
        loot: lootVm,
        hideout: hideoutVm,
        settlement: settlementVm,
        minimap: minimapVm,
        muted: session.getProfile().muted,
        bagOnly: bagOnlyOpen,
        moveStick,
        aimStick,
        critFlash,
        damageArc,
        damageFloats: buildDamageFloatVisuals(),
        extractionDir,
        playerOverhead,
      },
      force,
    );
    if (dirty) {
      renderer.markHudOverlayDirty();
    }
  }

  function executeCommand(cmd: WxHudCommand): void {
    // P0-4: Backdrop interception silently absorbs clicks inside panel gaps/disabled slots
    if (cmd.type === 'noop') {
      return;
    }
    audio.playUiTick();
    let syncWorldVisuals = false;
    switch (cmd.type) {
      case 'dismiss_title':
        session.dismissTitleCover();
        break;
      case 'toggle_minimap':
        if (session.getScreen() === 'raid' && !session.getHudViewModel().paused) {
          minimapOpen = !minimapOpen;
          if (minimapOpen) {
            bagOnlyOpen = false;
            session.closeContainer();
            // P1-11: Entering modal minimap resets active joysticks & aim guide immediately
            resetTouchInputs();
          }
        }
        break;
      case 'toggle_mute': {
        const nextMuted = !session.getProfile().muted;
        session.setMuted(nextMuted);
        audio.setMuted(nextMuted);
        break;
      }
      case 'toggle_pause': {
        const nextPaused = !session.getHudViewModel().paused;
        session.setPaused(nextPaused);
        if (nextPaused) {
          minimapOpen = false;
          resetTouchInputs();
        }
        break;
      }
      case 'resume':
        session.setPaused(false);
        break;
      case 'restart_raid':
        minimapOpen = false;
        bagOnlyOpen = false;
        resetTouchInputs();
        session.deployRaid();
        syncMapIfChanged();
        break;
      case 'enter_hideout':
        minimapOpen = false;
        bagOnlyOpen = false;
        resetTouchInputs();
        session.enterHideout();
        syncMapIfChanged();
        break;
      case 'deploy_raid':
        minimapOpen = false;
        bagOnlyOpen = false;
        resetTouchInputs();
        session.deployRaid();
        syncMapIfChanged();
        break;
      case 'select_deploy_map':
        minimapOpen = false;
        bagOnlyOpen = false;
        resetTouchInputs();
        session.selectRaidMap(cmd.mapId);
        session.deployRaid(undefined, cmd.mapId);
        syncMapIfChanged();
        break;
      case 'open_station':
        session.openHideoutStation(cmd.kind);
        // P1-11: Opening any hideout station modal resets active touch sticks
        resetTouchInputs();
        syncMapIfChanged();
        break;
      case 'close_overlay':
        bagOnlyOpen = false;
        minimapOpen = false;
        session.closeContainer();
        session.closeHideoutOverlay();
        break;
      case 'toggle_bag':
        minimapOpen = false;
        if (session.getHudViewModel().openContainerId !== null) {
          session.closeContainer();
          bagOnlyOpen = false;
        } else {
          bagOnlyOpen = !bagOnlyOpen;
          if (bagOnlyOpen) {
            // P1-11: Opening bag overlay resets active touch sticks & aim guide
            resetTouchInputs();
          }
        }
        break;
      case 'quick_heal':
        session.useQuickHeal();
        break;
      case 'interact':
        bagOnlyOpen = false;
        minimapOpen = false;
        session.interactNearest();
        if (
          session.getHudViewModel().openContainerId !== null ||
          session.getHideoutOverlayViewModel() !== null
        ) {
          // P1-11: Opening a container or station via interact resets active joysticks
          resetTouchInputs();
        }
        syncMapIfChanged();
        break;
      case 'roll':
        pulseRoll = true;
        break;
      case 'reload':
        pulseReload = true;
        break;
      case 'throw_grenade':
        // Independent throw: never interrupts left-stick movement!
        session.throwGrenade();
        syncWorldVisuals = true;
        break;
      case 'take_loot':
        session.takeLootSlot(cmd.slotUid);
        break;
      case 'take_all_loot': {
        session.takeAllRevealedLoot();
        break;
      }
      case 'take_loot_to_safebox': {
        // P1-04: Strictly atomic safebox insertion — never fall back to regular bag when safebox is full
        session.takeLootSlotToSafebox(cmd.slotUid);
        break;
      }
      case 'move_bag_to_safebox':
        session.moveBagToSafebox(cmd.uid);
        break;
      case 'move_safebox_to_bag':
        session.moveSafeboxToBag(cmd.uid);
        break;
      case 'sell_stash':
        session.sellStashItem(cmd.uid, makeEconOpId(`sell:${cmd.uid}`));
        break;
      case 'clear_junk':
        session.clearJunkStash(makeEconOpId('clear_junk'));
        break;
      case 'buy_merchant_offer':
        session.buyMerchantOffer(cmd.offerId, makeEconOpId(`merchant:${cmd.offerId}`));
        syncWorldVisuals = true;
        break;
      case 'buy_upgrade':
        session.buyBagUpgrade(
          cmd.useCashFallback,
          makeEconOpId(`upg_bag:${cmd.useCashFallback ? 'cash' : 'mat'}`),
        );
        break;
      case 'buy_shotgun_upgrade':
        session.buyShotgunUpgrade(
          cmd.useCashFallback,
          makeEconOpId(`upg_shotgun:${cmd.useCashFallback ? 'cash' : 'mat'}`),
        );
        syncWorldVisuals = true;
        break;
      case 'buy_safebox_upgrade':
        session.buySafeboxUpgrade(
          cmd.useCashFallback,
          makeEconOpId(`upg_safebox:${cmd.useCashFallback ? 'cash' : 'mat'}`),
        );
        break;
      case 'buy_stash_upgrade':
        session.buyStashUpgrade(
          cmd.useCashFallback,
          makeEconOpId(`upg_stash:${cmd.useCashFallback ? 'cash' : 'mat'}`),
        );
        break;
      case 'equip_weapon':
        session.equipWeapon(cmd.weaponId);
        syncWorldVisuals = true;
        break;
      case 'toggle_mod':
        session.toggleWeaponMod(cmd.modId);
        syncWorldVisuals = true;
        break;
      case 'claim_goal':
        session.claimPrimaryGoal(makeEconOpId('claim_primary'));
        break;
      case 'claim_secondary_goal':
        session.claimSecondaryGoal(makeEconOpId('claim_secondary'));
        break;
      case 'claim_goal_by_id':
        session.claimGoal(cmd.goalId, makeEconOpId(`claim_goal:${cmd.goalId}`));
        break;
      case 'set_cosmetic':
        session.setCosmetic(cmd.cosmetic);
        syncWorldVisuals = true;
        break;
    }

    flushImmediateEvents();
    syncOverlayGeneration();
    if (syncWorldVisuals) {
      renderer.sync(session.getWorld().getSnapshot(), [], 0);
    }
    renderHud(true);
    monitors.tryApplyIfSafe(session.getScreen() === 'raid');
  }

  function handleTouchStart(
    touches: readonly WxTouch[],
    changedTouches?: readonly WxTouch[],
  ): void {
    if (disposed) return;
    if (!audioUnlocked) {
      audioUnlocked = true;
      audio.unlock();
      lastBgmMode = undefined;
      syncBgmMode(session.getHudViewModel());
    } else {
      audio.unlock();
    }

    syncOverlayGeneration();
    const batchStartGen = overlayGeneration;
    const batch = changedTouches ?? touches;
    const layout = hud.getLastLayout();
    const halfWidth = layout.width * 0.5;

    for (let i = 0; i < batch.length; i += 1) {
      // P1-05: If an earlier touch in this same batch changed overlayGeneration,
      // ignore all remaining touches in the same batch!
      if (overlayGeneration !== batchStartGen) {
        break;
      }

      const t = batch[i]!;
      const { x, y } = extractTouchCoords(t);
      // Recompute live overlay state BEFORE handling each touch in the batch
      const hudVm = session.getHudViewModel();
      const hasOverlay =
        bagOnlyOpen ||
        minimapOpen ||
        hudVm.openContainerId !== null ||
        session.getHideoutOverlayViewModel() !== null;

      // 1. HUD button hit-test first
      const hit = hud.hitTest(x, y);
      if (hit !== null) {
        touchOwners.set(t.identifier, { owner: 'ui', generation: overlayGeneration });
        executeCommand(hit.command);
        syncOverlayGeneration();
        if (overlayGeneration !== batchStartGen) {
          break;
        }
        continue;
      }

      // 2. Tap blank center area closes loot/hideout/minimap overlay immediately (V8)
      if (hasOverlay && !hudVm.paused && hudVm.screen !== 'settlement') {
        touchOwners.set(t.identifier, { owner: 'ui', generation: overlayGeneration });
        bagOnlyOpen = false;
        minimapOpen = false;
        session.closeContainer();
        session.closeHideoutOverlay();
        syncOverlayGeneration();
        renderHud(true);
        if (overlayGeneration !== batchStartGen) {
          break;
        }
        continue;
      }

      if (hudVm.paused || hudVm.screen === 'settlement' || hudVm.titleCoverVisible) {
        touchOwners.set(t.identifier, { owner: 'ui', generation: overlayGeneration });
        continue;
      }

      if (x < halfWidth && moveTouchId === null) {
        moveTouchId = t.identifier;
        touchOwners.set(t.identifier, { owner: 'move', generation: overlayGeneration });
        const r = currentStickRadius;
        const safe = layout.safeArea;
        const minOriginX = Math.min(halfWidth - 16, r + Math.max(8, safe.left + 6));
        const originX = clamp(x, minOriginX, halfWidth - 16);
        const originY = clamp(
          y,
          Math.ceil(layout.height * 0.16) + r,
          layout.height - r - Math.max(8, safe.bottom + 6),
        );
        moveStick = {
          active: true,
          originX,
          originY,
          knobX: originX,
          knobY: originY,
          radius: r,
        };
        moveX = 0;
        moveZ = 0;
        renderHud();
        continue;
      }

      if (hudVm.screen === 'raid' && x >= halfWidth && aimTouchId === null) {
        aimTouchId = t.identifier;
        touchOwners.set(t.identifier, { owner: 'aim', generation: overlayGeneration });
        const r = currentStickRadius;
        const safe = layout.safeArea;
        const maxOriginX = Math.max(
          halfWidth + 16,
          layout.width - r - Math.max(8, safe.right + 6),
        );
        const originX = clamp(x, halfWidth + 16, maxOriginX);
        const originY = clamp(
          y,
          Math.max(r + 44, Math.ceil(layout.height * 0.16) + r),
          layout.height - r - Math.max(8, safe.bottom + 6),
        );
        aimStick = {
          active: true,
          originX,
          originY,
          knobX: originX,
          knobY: originY,
          radius: r,
          firing: false,
          cancelled: false,
        };
        aimPullRatio = 0;
        aimDragged = false;
        aimArmedCancel = false;
        aimCrossedFire = false;
        aimCancelled = false;
        aimAutoHoldActive = false;
        aimHoldSec = 0;
        stickFiring = false;
        const nearest = findNearestVisibleEnemy(session.getWorld().getSnapshot());
        if (nearest !== null) {
          aimDirX = nearest.x;
          aimDirZ = nearest.z;
          lockedEnemyId = nearest.id;
        } else {
          lockedEnemyId = null;
        }
        renderHud();
      }
    }
  }

  function handleTouchMove(
    touches: readonly WxTouch[],
    changedTouches?: readonly WxTouch[],
  ): void {
    if (disposed) return;
    syncOverlayGeneration();
    const batch = changedTouches ?? touches;
    let changed = false;

    for (let i = 0; i < batch.length; i += 1) {
      const t = batch[i]!;
      const { x, y } = extractTouchCoords(t);
      const ownership = touchOwners.get(t.identifier);

      if (moveTouchId !== null && t.identifier === moveTouchId) {
        if (!ownership || ownership.owner !== 'move' || ownership.generation !== overlayGeneration) {
          releaseMoveStick();
          changed = true;
          continue;
        }
        const stickR = moveStick.radius > 0 ? moveStick.radius : currentStickRadius;
        const dx = x - moveStick.originX;
        const dy = y - moveStick.originY;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(dist, stickR);
        const ratio = dist > 0.001 ? clamped / dist : 0;
        const knobX = moveStick.originX + dx * ratio;
        const knobY = moveStick.originY + dy * ratio;
        const normX = (knobX - moveStick.originX) / stickR;
        const normZ = (knobY - moveStick.originY) / stickR;
        moveX = Math.abs(normX) < 0.08 ? 0 : normX;
        moveZ = Math.abs(normZ) < 0.08 ? 0 : normZ;
        moveStick = {
          active: true,
          originX: moveStick.originX,
          originY: moveStick.originY,
          knobX,
          knobY,
          radius: stickR,
        };

        // Pushing movement stick immediately closes loot overlay (V8)
        if (Math.hypot(moveX, moveZ) > MOVE_CLOSE_LOOT_THRESHOLD) {
          if (bagOnlyOpen || session.getHudViewModel().openContainerId !== null) {
            bagOnlyOpen = false;
            session.closeContainer();
            syncOverlayGeneration();
            touchOwners.set(t.identifier, { owner: 'move', generation: overlayGeneration });
          }
        }
        changed = true;
      } else if (aimTouchId !== null && t.identifier === aimTouchId) {
        if (!ownership || ownership.owner !== 'aim' || ownership.generation !== overlayGeneration) {
          releaseAimStick(true);
          changed = true;
          continue;
        }
        const aimR = aimStick.radius > 0 ? aimStick.radius : currentStickRadius;
        const dx = x - aimStick.originX;
        const dy = y - aimStick.originY;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(dist, aimR);
        const ratio = dist > 0.001 ? clamped / dist : 0;
        const knobX = aimStick.originX + dx * ratio;
        const knobY = aimStick.originY + dy * ratio;
        const pullRatio = clamped / aimR;
        aimPullRatio = pullRatio;

        // P2-7: Pulling >= 0.20 arms pre-aim cancel so sliding back < 0.14 enters gray cancel state
        if (pullRatio >= AIM_PREAIM_CANCEL_ARM_THRESHOLD) {
          aimArmedCancel = true;
          aimAutoHoldActive = false;
        }
        if (pullRatio >= AIM_DRAG_THRESHOLD) {
          aimDragged = true;
          aimAutoHoldActive = false;
        }

        if (pullRatio >= AIM_DEADZONE && dist > 0.001) {
          aimRawDirX = dx / dist;
          aimRawDirZ = dy / dist;
          if (aimDragged || aimArmedCancel) {
            const assisted = applySectorAimAssist(
              session.getWorld().getSnapshot(),
              aimRawDirX,
              aimRawDirZ,
            );
            aimDirX = assisted.x;
            aimDirZ = assisted.z;
            lockedEnemyId = assisted.lockedEnemyId;
          }
        }

        if (aimDragged || aimArmedCancel) {
          if (pullRatio >= AIM_FIRE_THRESHOLD) {
            aimCrossedFire = true;
            aimCancelled = false;
            stickFiring = true;
          } else if (pullRatio < AIM_CANCEL_RETURN_THRESHOLD) {
            // Dragged back into center cancel deadzone after pulling >= 0.20 -> cancel aim/fire!
            aimCancelled = true;
            stickFiring = false;
          } else {
            aimCancelled = false;
            stickFiring = false;
          }
        } else {
          aimCancelled = false;
          stickFiring = aimAutoHoldActive;
        }

        aimStick = {
          active: true,
          originX: aimStick.originX,
          originY: aimStick.originY,
          knobX,
          knobY,
          radius: aimR,
          firing: stickFiring,
          cancelled: aimCancelled,
        };
        changed = true;
      }
    }

    if (changed) {
      renderHud();
    }
  }

  function releaseTouches(
    touches: readonly WxTouch[],
    changedTouches: readonly WxTouch[] | undefined,
    cancelled: boolean,
  ): void {
    if (disposed) return;
    let changed = false;

    const endedList = changedTouches ?? touches;
    for (let i = 0; i < endedList.length; i += 1) {
      const id = endedList[i]!.identifier;
      touchOwners.delete(id);
      if (moveTouchId !== null && id === moveTouchId) {
        releaseMoveStick();
        changed = true;
      }
      if (aimTouchId !== null && id === aimTouchId) {
        releaseAimStick(cancelled);
        changed = true;
      }
    }

    // P1-05: Force-reset orphaned move/aim sticks whenever active `touches` is empty
    // or omits an active stick touch ID (guards against missing-identifier touchcancel).
    if (changedTouches !== undefined) {
      if (touches.length === 0) {
        if (moveTouchId !== null) {
          releaseMoveStick();
          changed = true;
        }
        if (aimTouchId !== null) {
          releaseAimStick(true);
          changed = true;
        }
        touchOwners.clear();
      } else {
        const remainingIds = new Set<number>();
        for (let i = 0; i < touches.length; i += 1) {
          remainingIds.add(touches[i]!.identifier);
        }
        for (const id of Array.from(touchOwners.keys())) {
          if (!remainingIds.has(id)) {
            touchOwners.delete(id);
          }
        }
        if (moveTouchId !== null && !remainingIds.has(moveTouchId)) {
          releaseMoveStick();
          changed = true;
        }
        if (aimTouchId !== null && !remainingIds.has(aimTouchId)) {
          releaseAimStick(true);
          changed = true;
        }
      }
    } else if (touches.length === 0) {
      if (moveTouchId !== null) {
        releaseMoveStick();
        changed = true;
      }
      if (aimTouchId !== null) {
        releaseAimStick(true);
        changed = true;
      }
      touchOwners.clear();
    }

    if (changed) {
      renderHud();
    }
  }

  function handleTouchEnd(
    touches: readonly WxTouch[],
    changedTouches?: readonly WxTouch[],
  ): void {
    releaseTouches(touches, changedTouches, false);
  }

  function handleTouchCancel(
    touches: readonly WxTouch[],
    changedTouches?: readonly WxTouch[],
  ): void {
    releaseTouches(touches, changedTouches, true);
  }

  function stepFrame(dt: number): void {
    if (disposed) return;
    const rawWallDt = pendingWallDtSec ?? dt;
    pendingWallDtSec = null;
    const safeDt = clamp(dt, 0, 0.05);
    if (rawWallDt > 0 && rawWallDt <= 0.25) {
      const instFps = clamp(1 / rawWallDt, 1, 144);
      smoothedFps += (instFps - smoothedFps) * 0.12;
    } else if (rawWallDt > 0.25) {
      lowFpsAccumSec = 0;
    }

    const snapBefore = session.getWorld().getSnapshot();
    const p = snapBefore.player;
    const inRaid = session.getScreen() === 'raid';

    if (aimTouchId !== null && inRaid) {
      if (!aimDragged && !aimArmedCancel && aimPullRatio < AIM_PREAIM_CANCEL_ARM_THRESHOLD) {
        aimHoldSec += safeDt;
        const nearest = findNearestVisibleEnemy(snapBefore);
        if (nearest !== null) {
          aimDirX = nearest.x;
          aimDirZ = nearest.z;
          lockedEnemyId = nearest.id;
        } else {
          lockedEnemyId = null;
        }
        if (aimHoldSec >= AUTO_FIRE_HOLD_SEC) {
          aimAutoHoldActive = true;
          aimCrossedFire = true;
          aimCancelled = false;
          stickFiring = true;
        }
      } else {
        const assisted = applySectorAimAssist(snapBefore, aimRawDirX, aimRawDirZ);
        aimDirX = assisted.x;
        aimDirZ = assisted.z;
        lockedEnemyId = aimCancelled ? null : assisted.lockedEnemyId;
        if (aimPullRatio >= AIM_FIRE_THRESHOLD) {
          aimCrossedFire = true;
          aimCancelled = false;
          stickFiring = true;
        } else if (aimPullRatio < AIM_CANCEL_RETURN_THRESHOLD) {
          aimCancelled = true;
          stickFiring = false;
        } else {
          aimCancelled = false;
          stickFiring = false;
        }
      }
      if (aimStick.firing !== stickFiring || aimStick.cancelled !== aimCancelled) {
        aimStick = {
          active: aimStick.active,
          originX: aimStick.originX,
          originY: aimStick.originY,
          knobX: aimStick.knobX,
          knobY: aimStick.knobY,
          radius: aimStick.radius,
          firing: stickFiring,
          cancelled: aimCancelled,
        };
      }
    } else {
      lockedEnemyId = null;
      const moveLen = Math.hypot(moveX, moveZ);
      if (moveLen > MOVE_DEADZONE) {
        const turned = smoothTurnDir(
          aimDirX,
          aimDirZ,
          moveX / moveLen,
          moveZ / moveLen,
          clamp(safeDt * MOVE_FOLLOW_TURN_RATE, 0.25, 1),
        );
        aimDirX = turned.x;
        aimDirZ = turned.z;
        aimRawDirX = turned.x;
        aimRawDirZ = turned.z;
      }
    }

    const input: PlayerInput = {
      moveX,
      moveZ,
      aimX: p.x + aimDirX * 8,
      aimZ: p.z + aimDirZ * 8,
      firing: (stickFiring && !aimCancelled) || pendingTapFire,
      rollPressed: pulseRoll,
      reloadPressed: pulseReload,
      interactPressed: pulseInteract,
      healPressed: pulseHeal,
    };

    // Consume one-frame pulses immediately (zero stuck firing / zero duplicate actions)
    pendingTapFire = false;
    pulseRoll = false;
    pulseReload = false;
    pulseInteract = false;
    pulseHeal = false;

    const events = session.step(safeDt, input);
    syncMapIfChanged();
    syncOverlayGeneration();

    const snapAfter = session.getWorld().getSnapshot();
    if (events.length > 0) {
      audio.handleEvents(events, snapAfter.player.x, snapAfter.player.z);
      processCombatEvents(events);
    }

    if (critFlash !== null) {
      const nextAlpha = critFlash.alpha - safeDt * 4.2;
      critFlash = nextAlpha > 0.02 ? { x: critFlash.x, y: critFlash.y, alpha: nextAlpha } : null;
    }

    if (damageArc !== null) {
      const nextAlpha = damageArc.alpha - safeDt / DAMAGE_ARC_DURATION_SEC;
      damageArc =
        nextAlpha > 0.02
          ? { angleRad: damageArc.angleRad, alpha: nextAlpha }
          : null;
    }

    if (damageFloats.length > 0) {
      const aliveFloats: InternalDamageFloat[] = [];
      for (let i = 0; i < damageFloats.length; i += 1) {
        const f = damageFloats[i]!;
        f.age += safeDt;
        if (f.age < f.maxAge) {
          f.risePx += f.vy * safeDt;
          aliveFloats.push(f);
        }
      }
      damageFloats = aliveFloats;
    }

    const hudVmNow = session.getHudViewModel();
    const hasModalOverlay =
      minimapOpen ||
      bagOnlyOpen ||
      hudVmNow.openContainerId !== null ||
      session.getHideoutOverlayViewModel() !== null ||
      hudVmNow.paused;
    const aimGuideEnabled =
      aimTouchId !== null &&
      session.getScreen() === 'raid' &&
      snapAfter.phase === 'playing' &&
      !hasModalOverlay;
    const effectiveFiring = stickFiring && !aimCancelled;
    const effectiveLocked = aimCancelled ? null : lockedEnemyId;

    const aimGuide: WechatTouchAimGuide | null = aimGuideEnabled
      ? {
          active: true,
          firing: effectiveFiring,
          dirX: aimDirX,
          dirZ: aimDirZ,
          lockedEnemyId: effectiveLocked,
          cancelled: aimCancelled,
          weaponId: hudVmNow.weaponId,
          spreadDeg: snapAfter.player.spreadDeg,
        }
      : null;

    renderer.setTouchAimGuide?.(aimGuide);
    renderer.setAimGuide?.(
      aimGuideEnabled,
      aimGuideEnabled
        ? {
            cancelled: aimCancelled,
            weaponId: hudVmNow.weaponId,
            spreadDeg: snapAfter.player.spreadDeg,
            firing: effectiveFiring,
            dirX: aimDirX,
            dirZ: aimDirZ,
            lockedEnemyId: effectiveLocked,
          }
        : undefined,
    );

    renderer.sync(snapAfter, events, hudVmNow.paused ? 0 : safeDt);

    const activeRaid =
      session.getScreen() === 'raid' && !hudVmNow.paused && snapAfter.phase === 'playing';
    if (runtimeQualityTier !== 'balanced') {
      if (!activeRaid || rawWallDt > 0.25) {
        lowFpsAccumSec = 0;
      } else if (rawWallDt > 0) {
        if (smoothedFps < ADAPTIVE_QUALITY_FPS_THRESHOLD) {
          lowFpsAccumSec += clamp(rawWallDt, 0, 0.25);
        } else {
          lowFpsAccumSec = Math.max(0, lowFpsAccumSec - rawWallDt * 2);
        }
      }
      const nextRendererTier =
        rawWallDt > 0 && rawWallDt <= 0.25
          ? renderer.updateAdaptiveQuality?.(rawWallDt, activeRaid, smoothedFps)
          : undefined;
      if (nextRendererTier === 'balanced' || lowFpsAccumSec >= ADAPTIVE_QUALITY_HOLD_SEC) {
        runtimeQualityTier = 'balanced';
        const lay = hud.getLastLayout();
        if (lay.dpr > 1) {
          const curMenu =
            typeof wxApi.getMenuButtonBoundingClientRect === 'function'
              ? wxApi.getMenuButtonBoundingClientRect()
              : null;
          mainCanvas.width = Math.floor(lay.width);
          mainCanvas.height = Math.floor(lay.height);
          if (!renderer.updateAdaptiveQuality) {
            renderer.resize(lay.width, lay.height, 1);
          }
          hud.resize(lay.width, lay.height, 1, curMenu, lay.safeArea);
          renderHud(true);
        }
      }
    }

    renderHud();
    renderer.render();
    monitors.tryApplyIfSafe(session.getScreen() === 'raid');
  }

  const onTouchStartListener = (ev: WxTouchEvent): void => {
    handleTouchStart(ev.touches ?? [], ev.changedTouches ?? ev.touches ?? []);
  };
  const onTouchMoveListener = (ev: WxTouchEvent): void => {
    handleTouchMove(ev.touches ?? [], ev.changedTouches ?? ev.touches ?? []);
  };
  const onTouchEndListener = (ev: WxTouchEvent): void => {
    handleTouchEnd(ev.touches ?? [], ev.changedTouches ?? []);
  };
  const onTouchCancelListener = (ev: WxTouchEvent): void => {
    handleTouchCancel(ev.touches ?? [], ev.changedTouches ?? []);
  };
  const onHideListener = (): void => {
    resetTouchInputs();
    minimapOpen = false;
    if (session.getScreen() === 'raid') {
      session.setPaused(true);
    }
    syncOverlayGeneration();
    renderHud(true);
  };
  const onShowListener = (): void => {
    if (disposed) return;
    monitors.tryApplyIfSafe(session.getScreen() === 'raid');
  };
  const onWindowResizeListener = (res: WxWindowResizeEvent): void => {
    if (disposed) return;
    const nextEnv = readWxEnvInfo(wxApi);
    const nextW = Math.max(320, Math.floor(res.windowWidth || nextEnv.windowWidth));
    const nextH = Math.max(240, Math.floor(res.windowHeight || nextEnv.windowHeight));
    const nextDpr =
      runtimeQualityTier === 'balanced' || renderer.getQualityTier?.() === 'balanced'
        ? 1
        : Math.max(1, Math.min(nextEnv.pixelRatio || 1, 2));
    const nextMenuRect =
      typeof wxApi.getMenuButtonBoundingClientRect === 'function'
        ? wxApi.getMenuButtonBoundingClientRect()
        : null;
    currentStickRadius = computeStickRadius(nextW);
    mainCanvas.width = Math.floor(nextW * nextDpr);
    mainCanvas.height = Math.floor(nextH * nextDpr);
    renderer.resize(nextW, nextH, nextDpr);
    hud.resize(nextW, nextH, nextDpr, nextMenuRect, nextEnv.safeArea);
    renderHud(true);
  };

  wxApi.onTouchStart(onTouchStartListener);
  wxApi.onTouchMove(onTouchMoveListener);
  wxApi.onTouchEnd(onTouchEndListener);
  wxApi.onTouchCancel(onTouchCancelListener);
  wxApi.onHide(onHideListener);
  wxApi.onShow(onShowListener);
  wxApi.onWindowResize?.(onWindowResizeListener);

  const initialSnap = session.getWorld().getSnapshot();
  renderer.sync(initialSnap, [], 0);
  renderHud(true);
  renderer.render();

  const shouldStartLoop = options.autoStartLoop ?? !headless;
  const globalRoot = resolveWxGlobalRoot();
  const globalRaf = globalRoot
    ? (globalRoot['requestAnimationFrame'] as ((cb: (t: number) => void) => number) | undefined)
    : undefined;
  const globalCancelRaf = globalRoot
    ? (globalRoot['cancelAnimationFrame'] as ((id: number) => void) | undefined)
    : undefined;
  const reqAnim =
    typeof wxApi.requestAnimationFrame === 'function'
      ? (cb: (t: number) => void) => wxApi.requestAnimationFrame!(cb)
      : typeof globalRaf === 'function'
        ? (cb: (t: number) => void) => globalRaf(cb)
        : null;
  const cancelAnim =
    typeof wxApi.cancelAnimationFrame === 'function'
      ? (id: number) => wxApi.cancelAnimationFrame!(id)
      : typeof globalCancelRaf === 'function'
        ? (id: number) => globalCancelRaf(id)
        : null;

  if (shouldStartLoop && reqAnim !== null) {
    const tick = (now: number): void => {
      if (disposed) return;
      rafId = reqAnim(tick);
      const rawSec = Math.max(0, (now - lastFrameMs) / 1000);
      pendingWallDtSec = rawSec;
      const dtSec = Math.min(0.05, rawSec);
      lastFrameMs = now;
      try {
        stepFrame(dtSec);
      } catch (err) {
        monitors.reportError('raf.stepFrame', err);
      }
    };
    rafId = reqAnim(tick);
  }

  let runtimeRef: WechatGameRuntime | null = null;

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    if (activeRuntime !== null && activeRuntime === runtimeRef) {
      activeRuntime = null;
    }
    if (rafId !== null) {
      cancelAnim?.(rafId);
      rafId = null;
    }
    monitors.dispose();
    disposeShare();
    wxApi.offTouchStart?.(onTouchStartListener);
    wxApi.offTouchMove?.(onTouchMoveListener);
    wxApi.offTouchEnd?.(onTouchEndListener);
    wxApi.offTouchCancel?.(onTouchCancelListener);
    wxApi.offHide?.(onHideListener);
    wxApi.offShow?.(onShowListener);
    wxApi.offWindowResize?.(onWindowResizeListener);
    renderer.setHudOverlayCanvas(null);
    hud.dispose();
    audio.dispose();
    renderer.dispose();
  }

  runtimeRef = {
    session,
    audio,
    hud,
    monitors,
    stepFrame,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleTouchCancel,
    getLastHudLayout: () => hud.getLastLayout(),
    getQualityTier: () => renderer.getQualityTier?.() ?? runtimeQualityTier,
    isMinimapOpen: () => minimapOpen,
    dispose,
  };
  return runtimeRef;
}

let activeRuntime: WechatGameRuntime | null = null;

export function bootWechatGame(): WechatGameRuntime | null {
  if (activeRuntime !== null) {
    return activeRuntime;
  }
  const g = resolveWxGlobalRoot();
  const maybeWx = g ? (g['wx'] as WxMinigameApi | undefined) : undefined;
  if (
    maybeWx &&
    typeof maybeWx.createCanvas === 'function' &&
    (typeof maybeWx.getWindowInfo === 'function' ||
      typeof maybeWx.getSystemInfoSync === 'function')
  ) {
    try {
      activeRuntime = createWechatGameRuntime(maybeWx);
      return activeRuntime;
    } catch (err) {
      logWxRuntimeError(maybeWx, 'bootWechatGame', err);
      return null;
    }
  }
  return null;
}

(() => {
  const g = resolveWxGlobalRoot();
  const maybeWx = g ? (g['wx'] as WxMinigameApi | undefined) : undefined;
  try {
    const proc = g ? (g['process'] as { env?: Record<string, unknown> } | undefined) : undefined;
    const isTestEnv = Boolean(
      proc && proc.env && (proc.env['VITEST'] || proc.env['NODE_ENV'] === 'test'),
    );
    if (!isTestEnv) {
      bootWechatGame();
    }
  } catch (err) {
    logWxRuntimeError(maybeWx, 'autoBoot', err);
  }
})();
